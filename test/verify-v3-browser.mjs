import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { analyze } from '../engine/analyze.mjs';
import { groupedProfile, oldRuleCard, sharedUpstream } from './v3-cases.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const edge = process.env.LIFELINE_EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const scratch = mkdtempSync(join(tmpdir(), 'lifeline-v3-edge-'));
const child = spawn(edge, ['--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--remote-debugging-port=0',
  '--user-data-dir=' + scratch, 'about:blank'], { stdio: 'ignore', windowsHide: true });
const exited = once(child, 'exit');
let socket;
let send;
try {
  const portFile = join(scratch, 'DevToolsActivePort');
  for (let i = 0; i < 100 && !existsSync(portFile); i++) await delay(100);
  const port = readFileSync(portFile, 'utf8').split(/\r?\n/)[0];
  const pages = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
  const target = pages.find(page => page.type === 'page' && page.url === 'about:blank');
  assert.ok(target, JSON.stringify(pages));
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await once(socket, 'open');
  const pending = new Map();
  const errors = [];
  let next = 0;
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    const request = pending.get(message.id);
    if (request) {
      pending.delete(message.id);
      request(message);
    } else if (message.method === 'Runtime.exceptionThrown' ||
        (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') ||
        (message.method === 'Log.entryAdded' && message.params.entry.level === 'error')) {
      errors.push(message.params);
    }
  });
  send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++next;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(method + ' timed out')); }, 10000);
    pending.set(id, result => {
      clearTimeout(timer);
      if (result.error) reject(new Error(JSON.stringify(result.error)));
      else resolve(result.result);
    });
    socket.send(JSON.stringify({ id, method, params }));
  });

  const evaluate = async (fn, ...args) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', {
      expression: '(' + fn + ')(...' + JSON.stringify(args) + ')', returnByValue: true, awaitPromise: true,
    });
    assert.equal(exceptionDetails, undefined, JSON.stringify(exceptionDetails));
    return result.value;
  };
  async function open(file, width, height, mobile = false) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    await send('Emulation.setTouchEmulationEnabled', { enabled: mobile });
    const url = pathToFileURL(join(root, 'demo', file)).href;
    const navigation = await send('Page.navigate', { url });
    for (let i = 0; i < 100; i++) {
      if (await evaluate(url => location.href.toLowerCase() === url.toLowerCase() && document.readyState === 'complete', url)) return;
      await delay(50);
    }
    throw Error(JSON.stringify({ url, navigation, page: await evaluate(() => [location.href, document.readyState, document.title]) }));
  }

  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.addEventListener('DOMContentLoaded', () => {
      window.lensHiddenAtStartup = document.querySelector('#lens-option')?.hidden;
    }, { once: true });`,
  });
  async function screenshot(label) {
    if (!process.env.LIFELINE_SCREENSHOTS) return;
    const { data } = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
    writeFileSync(join(root, '.v3-' + label + '.png'), Buffer.from(data, 'base64'));
  }
  async function mouse(type, x, y) {
    await send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left',
      buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
  }

  for (const [width, height] of [[1440, 900], [360, 780], [390, 844]]) {
    await open('glass-preview.html', width, height, width < 720);
    for (const brand of ['blue', 'mint']) {
      for (const mode of ['light', 'dark']) {
        const { layout, colors, primary, radius, innerWithPadding } = await evaluate((brand, mode) => {
          const dock = document.querySelector('.dock');
          dock.getBoundingClientRect();
          document.querySelector('button[data-brand=' + brand + ']').click();
          document.querySelector('button[data-mode=' + mode + ']').click();
          const root = document.documentElement;
          const card = getComputedStyle(document.querySelector('main .card'));
          const bounds = dock.getBoundingClientRect();
          const dockStyle = getComputedStyle(dock);
          const capsules = [...dock.querySelectorAll('.capsule[aria-pressed]')];
          return {
            layout: [root.dataset.brand, root.dataset.mode, getComputedStyle(root).getPropertyValue('--accent').trim(),
              root.scrollWidth - root.clientWidth, card.backdropFilter, bounds.left >= 0 && bounds.right <= root.clientWidth],
            colors: capsules.map(button => [button.getAttribute('aria-pressed'), getComputedStyle(button).backgroundColor]),
            primary: getComputedStyle(dock.querySelector('.primary')).backgroundColor,
            radius: parseFloat(dockStyle.borderTopLeftRadius),
            innerWithPadding: parseFloat(getComputedStyle(capsules[0]).borderTopLeftRadius) + parseFloat(dockStyle.paddingTop),
          };
        }, brand, mode);
        assert.deepEqual(layout, [brand, mode, brand === 'blue' ? '#0071E3' : '#08695F', 0, 'none', true]);
        const card = mode === 'light' ? 'rgb(255, 255, 255)' : brand === 'blue' ? 'rgb(18, 34, 57)' : 'rgb(18, 46, 44)';
        assert.deepEqual(colors, ['blue', 'mint', 'light', 'dark'].map(key => key === brand || key === mode
          ? ['true', card] : ['false', 'rgba(0, 0, 0, 0)']), `${width}px ${brand}/${mode} capsule colors must update immediately`);
        assert.equal(primary, brand === 'blue' ? 'rgb(0, 113, 227)' : 'rgb(8, 105, 95)', 'primary color must update immediately');
        if (width === 1440) assert.equal(radius, 32);
        else {
          assert.ok(radius < 32, `${width}px dock radius must be smaller than on desktop`);
          assert.equal(radius, innerWithPadding, 'mobile dock and capsules must have concentric corners');
        }
        if ((width === 1440 && brand === 'blue' && mode === 'light') ||
            (width === 390 && brand === 'mint' && mode === 'dark')) await screenshot(String(width));
      }
    }
    assert.equal(await evaluate(() => window.lensHiddenAtStartup), width !== 1440, 'lens visibility at DOMContentLoaded');
    const interaction = await evaluate(() => {
      document.querySelector('[data-view=checks]').click();
      document.querySelector('#open-sheet').click();
      const dialog = document.querySelector('dialog');
      const card = document.querySelector('.sheet .card');
      const radius = element => parseFloat(getComputedStyle(element).borderRadius);
      return [document.querySelector('#card-title').textContent, dialog.open,
        radius(dialog) === radius(card) + parseFloat(getComputedStyle(dialog).padding),
        document.querySelector('#lens-option').hidden, document.activeElement.textContent];
    });
    assert.deepEqual(interaction, ['待核实条件', true, true, width !== 1440, '关闭']);
    assert.deepEqual(await evaluate(() => {
      const dock = getComputedStyle(document.querySelector('.dock'));
      const sheet = getComputedStyle(document.querySelector('.sheet'));
      return [dock.opacity, dock.pointerEvents, sheet.opacity];
    }), ['0', 'none', '1'], 'the open sheet must immediately hide the dock and keep the sheet opaque');
    if (width === 1440) {
      assert.equal(await evaluate(() => {
        document.querySelector('#lens').click();
        return document.querySelector('.dock').classList.contains('refract') &&
          document.querySelector('#lens-map').getAttribute('href').startsWith('data:image/png');
      }), true);
      await screenshot('sheet');
      await delay(320);
      const [x, y] = await evaluate(() => {
        const rect = document.querySelector('.grab').getBoundingClientRect();
        return [rect.x + rect.width / 2, rect.y + rect.height / 2];
      });
      await mouse('mousePressed', x, y);
      await mouse('mouseMoved', x, y + 35);
      const drag = Number.parseFloat(await evaluate(() => document.querySelector('dialog').style.getPropertyValue('--drag')));
      assert.ok(drag > 0 && drag < 35, 'short drag should apply damping');
      await mouse('mouseReleased', x, y + 35);
      assert.equal(await evaluate(() => document.querySelector('dialog').open), true);
      await delay(300);
      await mouse('mousePressed', x, y);
      await mouse('mouseMoved', x, y + 125);
      await mouse('mouseReleased', x, y + 125);
      assert.equal(await evaluate(() => document.querySelector('dialog').open), false);
      await evaluate(() => document.querySelector('#open-sheet').click());
      await mouse('mousePressed', 20, 100);
      await mouse('mouseReleased', 20, 100);
      assert.equal(await evaluate(() => document.querySelector('dialog').open), false);

      const [bx, by] = await evaluate(() => {
        const rect = document.querySelector('button[data-brand=blue]').getBoundingClientRect();
        return [rect.x + rect.width / 2, rect.y + rect.height / 2];
      });
      await mouse('mousePressed', bx, by);
      assert.deepEqual(await evaluate(() => {
        const button = document.querySelector('button[data-brand=blue]');
        return [getComputedStyle(button, '::before').transitionDuration,
          button.nextElementSibling.classList.contains('give-right')];
      }), ['0.12s', true]);
      await mouse('mouseReleased', bx, by);
      assert.equal(await evaluate(() => getComputedStyle(document.querySelector('button[data-brand=blue]'), '::before').transitionDuration), '0.36s');
    } else {
      await evaluate(() => document.querySelector('form[method=dialog] button').click());
      assert.equal(await evaluate(() => document.querySelector('dialog').open), false);
    }
    assert.equal(await evaluate(() => getComputedStyle(document.querySelector('.dock')).opacity), '1', 'closing the sheet restores the dock');
    console.log('Glass ' + width + 'px: 4 themes, 0px overflow, solid data card, segment + sheet OK');
  }
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  assert.deepEqual(await evaluate(() => {
    document.querySelector('[data-view=backup]').click();
    return [document.querySelector('.thumb').getAnimations().length, getComputedStyle(document.querySelector('.ambient'), '::before').animationName];
  }), [0, 'none']);
  assert.deepEqual(errors, []);
  console.log('Glass: reduced motion, dock refraction and fallback, magnetic press, damped drag; 0 console errors');

  await open('index.html', 1440, 900);
  const cli = fileURLToPath(new URL('../engine/analyze.mjs', import.meta.url));
  for (const [profile, picks] of [[groupedProfile, ['x']], [groupedProfile, ['x', 'z']], [sharedUpstream, ['d']]]) {
    const actual = await evaluate((profile, picks) => {
      document.querySelector('#dlgOnboarding')?.close();
      const app = window.__LF_V27__;
      app.importLifelineJsonText(JSON.stringify(profile), { quietSync: true });
      const first = app.simulateLoss(picks, app.CUR);
      const exported = JSON.parse(JSON.stringify(app.internalDSToProfile(app.CUR, 'full')));
      app.importLifelineJsonText(JSON.stringify(exported), { quietSync: true });
      const reopened = app.simulateLoss(picks, app.CUR);
      return { paths: first.loginPaths, reopened: reopened.loginPaths, state: reopened.res.a.lv, exported };
    }, profile, picks);
    const expected = analyze(profile, new Map()).simulate(picks);
    assert.deepEqual(actual.paths, expected.loginPaths);
    assert.deepEqual(actual.reopened, expected.loginPaths);
    assert.equal(actual.state, expected.lost.some(({ id }) => id === 'a') ? 'lost' : 'affected');
    const file = join(scratch, 'fixture.lifeline.json');
    writeFileSync(file, JSON.stringify(actual.exported));
    const output = execFileSync(process.execPath, [cli, 'simulate', file, ...picks], { encoding: 'utf8' });
    const lostLine = output.split('\n').find(line => line.startsWith('- 彻底失联'));
    assert.ok(lostLine.includes('(' + expected.lost.length + '): '));
    assert.equal(lostLine.includes('Example (other:Example)'), actual.state === 'lost');
    assert.ok(output.includes('- a 已知可用登录组：' + (actual.state === 'lost' ? '无' : 'Z')));
    assert.match(output, /资料整理日期/);
    console.log('T36: CLI and actual webpage after export/reopen match for ' + picks.join(' + '));
  }
  for (const evidence of [undefined, 'rumor', 'official']) {
    const fixture = structuredClone(oldRuleCard);
    Object.assign(fixture.facts[0], { evidence, ...(evidence === 'official' && {
      conflict: { status: 'open' }, sources: [{ url: 'https://example.invalid/old-policy' }],
    }) });
    const tiles = await evaluate(card => {
      const app = window.__LF_V27__;
      card.name = 'Policy fixture';
      card.kind = '账号';
      window.DIGEST[card.id] = card;
      app.KB_STATE.plat = card.id;
      app.renderKbView();
      return document.querySelector('#vKb').innerText;
    }, fixture);
    assert.match(tiles, /待核实/);
    assert.match(tiles, /资料整理于 2020-01-01，未逐条核实/);
    assert.doesNotMatch(tiles, /手机不能改|US不支持|官方写明/);
  }
  assert.deepEqual(errors, []);
  console.log('T37: actual webpage summary shows review; 0 console errors');
} finally {
  if (send && socket?.readyState === WebSocket.OPEN) {
    const browser = await (await fetch('http://127.0.0.1:' + readFileSync(join(scratch, 'DevToolsActivePort'), 'utf8').split(/\r?\n/)[0] + '/json/version')).json().catch(() => null);
    if (browser) {
      const control = new WebSocket(browser.webSocketDebuggerUrl);
      await once(control, 'open');
      control.send(JSON.stringify({ id: 1, method: 'Browser.close' }));
      await Promise.race([exited, delay(3000)]);
      control.close();
    }
    socket.close();
  }
  if (child.exitCode === null) { child.kill(); await exited; }
  await rm(scratch, { recursive: true, force: true, maxRetries: 8 });
}
