import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const shotDir = join(root, '.scratch', 'v4-glass-check');
mkdirSync(shotDir, { recursive: true });

const edge = process.env.LIFELINE_EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const scratch = mkdtempSync(join(root, '.v4-edge-'));
const child = spawn(edge, [
  '--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
  '--remote-debugging-port=0', '--user-data-dir=' + scratch, 'about:blank',
], { stdio: 'ignore', windowsHide: true });
const exited = once(child, 'exit');

const EXPECTED_PALETTES = {
  'apple-mint':   { lightBg: 'rgb(239, 250, 247)', lightAccent: '#00b8a9', darkAccent: '#12d6c5' },
  'glacial-blue': { lightBg: 'rgb(243, 247, 253)', lightAccent: '#007aff', darkAccent: '#3b9eff' },
  'berry-rose':   { lightBg: 'rgb(253, 243, 245)', lightAccent: '#e11d48', darkAccent: '#ff456d' },
  'lilac-mist':   { lightBg: 'rgb(247, 245, 251)', lightAccent: '#7c5cfa', darkAccent: '#a78bfa' },
  'titanium-pro': { lightBg: 'rgb(244, 244, 245)', lightAccent: '#18181b', darkAccent: '#f4f4f5' },
  'blush-quartz': { lightBg: 'rgb(250, 246, 247)', lightAccent: '#c94b6d', darkAccent: '#f06e92' },
  'apricot-glow': { lightBg: 'rgb(251, 247, 245)', lightAccent: '#df6449', darkAccent: '#f28b72' },
};

let socket;
let send;
try {
  const portFile = join(scratch, 'DevToolsActivePort');
  for (let i = 0; i < 100 && !existsSync(portFile); i++) await delay(100);
  const port = readFileSync(portFile, 'utf8').split(/\r?\n/)[0];
  const pages = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
  const target = pages.find(p => p.type === 'page' && p.url === 'about:blank');
  assert.ok(target, JSON.stringify(pages));
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await once(socket, 'open');

  const pending = new Map();
  const errors = [];
  let next = 0;
  socket.addEventListener('message', event => {
    const msg = JSON.parse(event.data);
    const req = pending.get(msg.id);
    if (req) { pending.delete(msg.id); req(msg); }
    else if (
      msg.method === 'Runtime.exceptionThrown' ||
      (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') ||
      (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error')
    ) errors.push(msg.params);
  });
  send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++next;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(method + ' timed out')); }, 15000);
    pending.set(id, res => {
      clearTimeout(timer);
      if (res.error) reject(new Error(JSON.stringify(res.error)));
      else resolve(res.result);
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
  async function open(file, width, height, mobile = false, query = '') {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    await send('Emulation.setTouchEmulationEnabled', { enabled: mobile });
    const url = pathToFileURL(join(root, 'demo', file)).href + query;
    await send('Page.navigate', { url });
    for (let i = 0; i < 120; i++) {
      const ok = await evaluate(() => document.readyState === 'complete' && !!window.__LF_V27__);
      if (ok) return;
      await delay(50);
    }
    throw new Error('Timeout loading ' + url);
  }
  async function screenshot(name) {
    await delay(350);
    const { data } = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
    const out = join(shotDir, name);
    writeFileSync(out, Buffer.from(data, 'base64'));
    console.log('Saved screenshot:', out);
  }

  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');

  // 1. Desktop 1440x900: verify all 7 palettes x light/dark
  await open('index.html', 1440, 900, false);
  await evaluate(() => {
    document.querySelector('#dlgOnboarding')?.close();
    window.__LF_V27__.useData('heavy');
    window.__LF_V27__.switchMainTab('me');
  });
  await delay(250);

  for (const [pal, exp] of Object.entries(EXPECTED_PALETTES)) {
    for (const mode of ['light', 'dark']) {
      const res = await evaluate((pal, mode) => {
        const app = window.__LF_V27__;
        app.applyPalette(pal, false, false);
        app.applyTheme(mode, false, false);
        const root = document.documentElement;
        const bodyStyle = getComputedStyle(document.body);
        const card = document.querySelector('.sc29, .acc-card, .glass-box');
        const cardBg = card ? getComputedStyle(card).backgroundColor : '';
        const primaryBtn = document.getElementById('addBtn');
        const btnColor = primaryBtn ? getComputedStyle(primaryBtn).color : '';
        const meta = document.querySelector('meta[name="theme-color"]')?.getAttribute('content');
        return {
          theme: root.dataset.theme,
          palette: root.dataset.palette,
          accent: getComputedStyle(root).getPropertyValue('--accent').trim().toLowerCase(),
          bodyBg: bodyStyle.backgroundColor,
          cardBg,
          btnColor,
          overflow: root.scrollWidth - root.clientWidth,
          meta,
        };
      }, pal, mode);

      assert.equal(res.theme, mode, `${pal}/${mode} theme`);
      assert.equal(res.palette, pal, `${pal}/${mode} palette`);
      assert.equal(res.accent, mode === 'light' ? exp.lightAccent : exp.darkAccent, `${pal}/${mode} accent`);
      assert.equal(res.overflow, 0, `${pal}/${mode} desktop overflow`);
      if (mode === 'dark') {
        assert.equal(res.bodyBg, 'rgb(11, 12, 16)', `${pal}/dark body must be pure OLED #0B0C10`);
        assert.equal(res.cardBg, 'rgb(22, 22, 24)', `${pal}/dark card must be neutral #161618`);
        assert.equal(res.meta, '#0B0C10', `${pal}/dark meta theme-color`);
        if (pal === 'titanium-pro') {
          assert.equal(res.btnColor, 'rgb(11, 12, 16)', 'titanium-pro dark primary button text must be dark #0B0C10');
        }
      } else {
        assert.equal(res.bodyBg, exp.lightBg, `${pal}/light body bg`);
      }
    }
  }
  console.log('Desktop 1440x900: all 7 palettes x light/dark verified (pure OLED #0B0C10 + #161618 cards, 0 overflow)');

  // 2. Verify no black focus outline on clicking nav / seg buttons
  const focusCheck = await evaluate(() => {
    const navBtn = document.querySelector('.nav-tab[data-tab="kb"]');
    navBtn.focus();
    const navOutline = getComputedStyle(navBtn).outlineStyle;
    const navOutlineWidth = getComputedStyle(navBtn).outlineWidth;
    navBtn.click();
    const hasThumb = !!document.querySelector('#navTabs .lg-thumb');
    return { navOutline, navOutlineWidth, hasThumb };
  });
  assert.ok(focusCheck.navOutline === 'none' || focusCheck.navOutlineWidth === '0px', 'No focus outline on nav button');
  assert.equal(focusCheck.hasThumb, true, 'Liquid glass sliding thumb mounted on #navTabs');
  console.log('Focus outline removed & liquid glass sliding thumb mounted OK');

  // 3. Verify URL query override (?theme=dark&palette=apricot-glow)
  await open('index.html', 1440, 900, false, '?theme=dark&palette=apricot-glow');
  const queryState = await evaluate(() => {
    document.querySelector('#dlgOnboarding')?.close();
    return {
      theme: document.documentElement.dataset.theme,
      palette: document.documentElement.dataset.palette,
      bodyBg: getComputedStyle(document.body).backgroundColor,
    };
  });
  assert.deepEqual(queryState, { theme: 'dark', palette: 'apricot-glow', bodyBg: 'rgb(11, 12, 16)' });
  console.log('URL query preview ?theme=dark&palette=apricot-glow OK');

  // 4. Desktop screenshots: light (glacial-blue) & dark (apricot-glow)
  await open('index.html', 1440, 900, false, '?theme=light&palette=glacial-blue');
  await evaluate(() => {
    document.querySelector('#dlgOnboarding')?.close();
    window.__LF_V27__.useData('heavy');
    window.__LF_V27__.switchMainTab('me');
  });
  await screenshot('desktop-light-glacial-blue.png');

  await open('index.html', 1440, 900, false, '?theme=dark&palette=apricot-glow');
  await evaluate(() => {
    document.querySelector('#dlgOnboarding')?.close();
    window.__LF_V27__.useData('heavy');
    window.__LF_V27__.switchMainTab('me');
  });
  await screenshot('desktop-dark-apricot-glow.png');

  // 5. Mobile 390x844 checks + screenshots: light (glacial-blue) & dark (berry-rose)
  await open('index.html', 390, 844, true, '?theme=light&palette=glacial-blue');
  const mobLight = await evaluate(() => {
    document.querySelector('#dlgOnboarding')?.close();
    window.__LF_V27__.useData('heavy');
    window.__LF_V27__.switchMainTab('me');
    const nav = document.getElementById('navTabs');
    const navStyle = getComputedStyle(nav);
    const navRect = nav.getBoundingClientRect();
    const overflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    return {
      overflow,
      position: navStyle.position,
      bottomInViewport: navRect.bottom <= window.innerHeight + 1,
      leftOk: navRect.left >= 0,
      rightOk: navRect.right <= window.innerWidth + 1,
    };
  });
  assert.equal(mobLight.overflow, 0, 'Mobile 390px light overflow must be 0');
  assert.equal(mobLight.position, 'fixed', 'Mobile bottom dock must be fixed (not trapped by rail backdrop-filter)');
  assert.equal(mobLight.bottomInViewport && mobLight.leftOk && mobLight.rightOk, true, 'Mobile bottom dock must sit inside viewport');
  await screenshot('mobile-light-glacial-blue.png');

  // Verify dialog hides mobile bottom dock (no bleed-through)
  const mobDialog = await evaluate(() => {
    document.getElementById('addBtn').click();
    const dlg = document.getElementById('dlgAdd');
    const navOpacity = getComputedStyle(document.getElementById('navTabs')).opacity;
    const navPe = getComputedStyle(document.getElementById('navTabs')).pointerEvents;
    const open = dlg.open;
    dlg.close();
    return { open, navOpacity, navPe };
  });
  assert.equal(mobDialog.open, true, 'Mobile add dialog should open');
  assert.equal(mobDialog.navOpacity, '0', 'Mobile bottom dock must hide when dialog is open');
  assert.equal(mobDialog.navPe, 'none', 'Mobile bottom dock must disable pointer events when dialog is open');
  console.log('Mobile 390px: 0 overflow, fixed floating dock, dialog hides dock OK');

  // Mobile dark (berry-rose) screenshot
  await open('index.html', 390, 844, true, '?theme=dark&palette=berry-rose');
  await evaluate(() => {
    document.querySelector('#dlgOnboarding')?.close();
    window.__LF_V27__.useData('heavy');
    window.__LF_V27__.switchMainTab('kb');
  });
  const mobDarkOverflow = await evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.equal(mobDarkOverflow, 0, 'Mobile 390px dark overflow must be 0');
  await screenshot('mobile-dark-berry-rose.png');

  assert.deepEqual(errors, [], 'Must have 0 console/page errors: ' + JSON.stringify(errors));
  console.log('V4 Glass browser verification PASSED: 0 console/page errors!');
} finally {
  if (send && socket?.readyState === WebSocket.OPEN) {
    const portFile = join(scratch, 'DevToolsActivePort');
    if (existsSync(portFile)) {
      const port = readFileSync(portFile, 'utf8').split(/\r?\n/)[0];
      const browser = await (await fetch('http://127.0.0.1:' + port + '/json/version')).json().catch(() => null);
      if (browser) {
        const control = new WebSocket(browser.webSocketDebuggerUrl);
        await once(control, 'open');
        control.send(JSON.stringify({ id: 1, method: 'Browser.close' }));
        await Promise.race([exited, delay(3000)]);
        control.close();
      }
    }
    socket.close();
  }
  if (child.exitCode === null) { child.kill(); await exited; }
  rmSync(scratch, { recursive: true, force: true, maxRetries: 8 });
}
