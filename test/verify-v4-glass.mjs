import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const shotDir = process.env.LIFELINE_V4_SHOTS || join(root, '.scratch', 'v4-lifeline-refresh');
mkdirSync(shotDir, { recursive: true });

const edge = process.env.LIFELINE_EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const scratch = mkdtempSync(join(tmpdir(), 'lifeline-v4-edge-'));
const child = spawn(edge, [
  '--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
  '--remote-debugging-port=0', '--user-data-dir=' + scratch, 'about:blank',
], { stdio: 'ignore', windowsHide: true });
const exited = once(child, 'exit');

const EXPECTED_PALETTES = {
  'apple-mint':   { lightBg: 'rgb(239, 250, 247)', lightAccent: '#00b8a9', darkAccent: '#12d6c5', lightAlt: '#34c759', darkAlt: '#30d158' },
  'glacial-blue': { lightBg: 'rgb(243, 247, 253)', lightAccent: '#007aff', darkAccent: '#3b9eff', lightAlt: '#38bdf8', darkAlt: '#60d0ff' },
  'berry-rose':   { lightBg: 'rgb(253, 243, 245)', lightAccent: '#e11d48', darkAccent: '#ff456d', lightAlt: '#fb7185', darkAlt: '#ff859f' },
  'lilac-mist':   { lightBg: 'rgb(247, 245, 251)', lightAccent: '#7c5cfa', darkAccent: '#a78bfa', lightAlt: '#b794f4', darkAlt: '#ddd6fe' },
  'titanium-pro': { lightBg: 'rgb(244, 244, 245)', lightAccent: '#18181b', darkAccent: '#f4f4f5', lightAlt: '#71717a', darkAlt: '#a1a1aa' },
  'blush-quartz': { lightBg: 'rgb(250, 246, 247)', lightAccent: '#c94b6d', darkAccent: '#f06e92', lightAlt: '#ee8aa4', darkAlt: '#f9b4c7' },
  'apricot-glow': { lightBg: 'rgb(251, 247, 245)', lightAccent: '#df6449', darkAccent: '#f28b72', lightAlt: '#f4a288', darkAlt: '#f8b9a8' },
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
    const url = (/^(?:file|http):/.test(file) ? file : pathToFileURL(join(root, 'demo', file)).href) + query;
    await send('Page.navigate', { url });
    for (let i = 0; i < 120; i++) {
      const ok = await evaluate(url => location.href.split('#')[0] === url.split('#')[0] && document.readyState === 'complete' && !!window.__LF_V27__,url);
      if (ok) return;
      await delay(50);
    }
    throw new Error('Timeout loading ' + url);
  }
  async function screenshot(name, settle = 350) {
    if (settle) await delay(settle);
    const { data } = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
    const out = join(shotDir, name);
    writeFileSync(out, Buffer.from(data, 'base64'));
    console.log('Saved screenshot:', out);
  }

  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');

  await open('index.html', 360, 740, true);
  await delay(400);
  await screenshot('360-start-here.png', 0);
  assert.deepEqual(await evaluate(() => {
    const app = window.__LF_V27__, el = id => document.getElementById(id);
    const start = [app.APP.tab, !!document.querySelector('dialog[open]'),document.documentElement.scrollWidth <= innerWidth];
    const before = JSON.stringify(app.CUR);
    el('tourNext').click();
    start.push(document.querySelectorAll('#g .gnode.cut').length);
    el('tourNext').click();
    start.push(el('g').textContent.includes('备用邮箱'), before === JSON.stringify(app.CUR));
    el('mapStart').click(); el('onboardAssistant').click();
    return start;
  }), ['graph',false,true,4,true,true]);
  await screenshot('360-ask-assistant.png', 300);
  const assistant = await evaluate(async () => {
    const el = id => document.getElementById(id), app = window.__LF_V27__;
    const fit = el('dlgBackup').scrollWidth <= el('dlgBackup').clientWidth;
    if (el('bkPasteGo').getClientRects().length) throw Error('Redundant preview action visible');
    const reply = operations => {
      el('bkPasteInp').value = '我整理好了。\n```json\n' + JSON.stringify({ format: 'lifeline-patch/0.1', operations }) + '\n```';
      el('bkPasteInp').dispatchEvent(new Event('input'));
    };
    reply([{ op: 'addAsset', asset: { id: 'old', kind: 'phone', label: '私人旧号' } },
      { op: 'addAccount', account: { id: 'privateAccount', platform: 'github', label: '私人账号' } },
      { op: 'addLink', from: 'old', to: 'privateAccount', rel: 'loginPhone' }]);
    const before = app.CUR.accs.length;
    if (!el('bkApplyPatch')) throw Error(el('bkPatchPreview').textContent);
    el('bkApplyPatch').click();
    const built = app.APP.tab === 'graph' && app.CUR.accs[0].loginPaths[0][0] === 'old';
    el('addBtn').click();
    el('addAssistant').click();
    const prompt = document.querySelector('#dlgBackup textarea[readonly]').value;
    document.querySelector('#dlgBackup textarea[readonly]').dispatchEvent(new Event('copy'));
    el('bkX').click();
    el('resumeAssistant').click();
    const ctx = JSON.parse(prompt.split('\n').at(-1));
    const safe = !/私人旧号|私人账号|privateAccount|"old"/.test(prompt) && ctx.links[0].to === ctx.accounts[0].id;
    const changes = [{ op: 'addAsset', asset: { id: 'other', kind: 'email', label: '备用邮箱' } },
      { op: 'addLink', from: 'other', to: ctx.accounts[0].id, rel: 'recover' }];
    reply(changes);
    const named = el('bkPatchPreview').textContent.includes('找回');
    reply([{ op: 'removeAccount', id: ctx.accounts[0].id }]);
    const blocked = !el('bkApplyPatch') && app.CUR.accs.length === 1;
    reply(changes);
    el('bkApplyPatch').click();
    const updated = app.CUR.accs[0].recIds[0] === 'other' && !el('resumeAssistant');
    el('backupBtn').click();
    el('bkCopyPrompt').click();
    reply(changes);
    const stale = !el('bkApplyPatch') && el('bkPatchPreview').textContent.includes('不匹配');
    el('bkX').click();
    app.undoLast();
    return { fit, before, built, safe, named, blocked, updated, stale, undone: !app.CUR.accs[0].recIds.length };
  });
  assert.deepEqual(assistant, { fit: true, before: 0, built: true, safe: true, named: true, blocked: true,
    updated: true, stale: true, undone: true });
  await evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await open('index.html', 360, 740, true, '?fresh=1');
  await delay(400);
  console.log('First-time assistant and private update passed');
  const firstRun = await evaluate(() => {
    const app = window.__LF_V27__;
    const dlg = document.querySelector('#dlgOnboarding');
    document.getElementById('mapStart').click();
    const fits = dlg.open && dlg.scrollWidth <= dlg.clientWidth;
    document.querySelector('#firstService').value = '工作邮箱';
    document.querySelector('#firstRole').value = 'login';
    document.querySelector('#firstLink').requestSubmit();
    const before = JSON.stringify(app.CUR);
    document.querySelector('#gSimulate').click();
    if (!document.getElementById('mapNote').textContent.includes('1 个登录中断')) throw Error('In-place loss preview');
    const picks = [...app.G.losses];
    document.getElementById('lossExit').click();
    if (app.G.losses.length) throw Error('Impact preview did not reset');
    const csv = app.analyzeBrowserCsv('url,username\nhttps://github.com,one\nhttps://github.com,two');
    const bad = app.analyzeBrowserCsv('url,username,password\nhttps://github.com,one,SECRET');
    return { fits, tab: app.APP.tab, picks, accounts: app.CUR.accs.length,
      saved: JSON.parse(localStorage.getItem('lf27.data.mine')).accs[0].loginPaths,
      unchanged: before === JSON.stringify(app.CUR), users: csv.items.map(x => x.selUser),
      rejected: !!bad.error && !JSON.stringify(bad).includes('SECRET') };
  });
  assert.deepEqual(firstRun, { fits: true, tab: 'graph', picks: ['first_source'], accounts: 1,
    saved: [['first_source']], unchanged: true, users: ['one', 'two'], rejected: true });
  const backup = await evaluate(async () => {
    const get = id => document.getElementById(id);
    const original = localStorage.getItem('lf27.data.mine');
    const pass = 'temporary-test-only';
    const submit = id => get(id).onsubmit({ preventDefault() {} });
    get('backupBtn').click();
    get('bkEncrypt').click();
    get('sealKey').value = get('sealRepeat').value = pass;
    const click = HTMLAnchorElement.prototype.click;
    let download;
    HTMLAnchorElement.prototype.click = function () { download = fetch(this.href).then(r => r.json()); };
    try { await submit('sealForm'); } finally { HTMLAnchorElement.prototype.click = click; }
    if (!download) throw Error(get('sealForm').textContent);
    const file = await download;
    const unlock = async (data, key) => {
      if (!get('bkPasteInp')) {
        get('dlgBackup').close();
        get('backupBtn').click();
      }
      get('bkPasteInp').value = JSON.stringify(data);
      get('bkPasteGo').click();
      get('unlockKey').value = key;
      await submit('restoreBackup');
      return get('restoreBackup').textContent.includes('解锁失败');
    };
    const damaged = await unlock({ ...file, data: file.data.slice(4) }, pass);
    const wrong = await unlock(file, 'incorrect');
    get('unlockKey').value = pass;
    await submit('restoreBackup');
    get('restoreBackup').querySelector('button').click();
    return { damaged, wrong, privateFile: !JSON.stringify(file).includes('工作邮箱'),
      readonly: !!get('snapshotCopy'), paths: window.__LF_V27__.CUR.accs[0].loginPaths,
      kept: original === localStorage.getItem('lf27.data.mine') };
  });
  assert.deepEqual(backup, { damaged: true, wrong: true, privateFile: true, readonly: true,
    paths: [['first_source']], kept: true });
  console.log('Encrypted backup and read-only restore passed');
  const paths = await evaluate(() => {
    const app = window.__LF_V27__;
    document.getElementById('restoreMine').click();
    document.getElementById('confirmRestore').click();
    if (document.getElementById('dswSel').value !== 'mine' || !app.CUR.accs.length) throw Error('Restore to personal profile');
    app.undoLast();
    const key = 'lf27.data.mine', original = localStorage.getItem(key);
    const historyBefore = localStorage.getItem('lf27.hist.mine');
    const write = Storage.prototype.setItem;
    try {
      Storage.prototype.setItem = function(k,v) {
        if (k===key) throw new DOMException('No space','QuotaExceededError');
        return write.call(this,k,v);
      };
      if (app.commit('空间不足',ds=>ds.accs.pop()) || !app.CUR.accs.length || localStorage.getItem(key)!==original || localStorage.getItem('lf27.hist.mine')!==historyBefore) throw Error('Save rollback');
    } finally { Storage.prototype.setItem = write; }
    const newer = JSON.parse(original);
    newer.accs[0].note = '另一页面的更新';
    localStorage.setItem(key,JSON.stringify(newer));
    if (app.commit('过期修改', ds => ds.accs.pop()) || !app.CUR.accs.length || JSON.parse(localStorage.getItem(key)).accs[0].note !== newer.accs[0].note) throw Error('Stale write');
    localStorage.setItem(key,original);
    app.useData('mine');
    app.commit('测试两条路径', d => {
      Object.assign(d.accs[0], { fam: 'google', platform: 'Google', loginPaths: [['first_source'], ['other']] });
      d.bases.push({ id: 'other', cat: 'mail', name: '另一个', attrs: {}, status: 'ok', sub: '' },
        { id: 'otp', cat: 'otp', name: '验证器', attrs: {}, status: 'ok', sub: '' });
    });
    app.openAccountDrawer('first_account');
    document.querySelector('#drAddAndBtn').click();
    document.querySelector('#drAndPop [data-pktab="1"]').click();
    document.querySelector('#drAndPop [data-pickid="otp"]').click();
    return app.CUR.accs[0].loginPaths;
  });
  assert.deepEqual(paths, [['first_source'], ['other', 'otp']]);
  const imported = await evaluate(async () => {
    const app = window.__LF_V27__;
    document.querySelector('dialog[open]')?.close();
    app.openAddDialog('csv');
    const input = document.getElementById('csvFileInp');
    const dt = new DataTransfer();
    dt.items.add(new File(['url,username\nhttps://github.com,one\nhttps://github.com,two'], 'sites.csv'));
    input.files = dt.files;
    input.dispatchEvent(new Event('change'));
    for (let i = 0; i < 50 && !document.querySelector('[data-csvchk]'); i++) await new Promise(r => setTimeout(r, 20));
    for (const n of [0, 1]) {
      const box = document.querySelector('[data-csvchk="' + n + '"]');
      if (!box.checked) box.click();
    }
    document.getElementById('csvImportBtn').click();
    const rows = app.CUR.accs.filter(a => a.id.startsWith('csv_'));
    return [new Set(rows.map(a => a.id)).size, ...rows.map(a => a.loginName)];
  });
  assert.deepEqual(imported, [2, 'one', 'two']);
  await evaluate(() => document.querySelector('dialog[open]')?.close());
  const atlas = await evaluate(() => {
    const app = window.__LF_V27__;
    app.switchMainTab('kb');
    const before = JSON.stringify(app.CUR);
    const el = id => document.getElementById(id);
    el('atlasOpen').click();
    const count = document.querySelectorAll('[data-atlas]').length;
    document.querySelector('[data-atlas="3"]').click();
    const sheet = el('sheet29');
    const prompt = sheet.querySelector('textarea').value;
    const p = JSON.parse(prompt.split('\n').at(-1));
    if (!prompt.includes('https://help.openai.com/') || !prompt.includes('exceptionClaim 对应') ||
        prompt.includes('查到的线索')) throw Error('Task is not self-contained or reveals a previous answer');
    const preview = obj => {
      el('atlasInput').value = '以下是核查结果：\n```json\n' + JSON.stringify(obj) + '\n```';
      el('atlasCheck').click();
      return el('atlasResult');
    };
    const rejected = !preview({ ...p, email: 'PRIVATE' }).querySelector('button');
    const result = preview({ ...p, claim: 'conditional', exceptionClaim: 'no' });
    const button = result.querySelector('button');
    const gated = button.disabled;
    result.querySelector('input').click();
    const enabled = !button.disabled;
    const open = window.open;
    let url;
    window.open = href => { url = new URL(href); };
    try { button.click(); } finally { window.open = open; }
    if (url.href.split('?')[0] !== 'https://github.com/RenEleanore/lifeline/issues/new' ||
        url.searchParams.get('title') !== '[Atlas] ' + p.factId ||
        JSON.stringify(JSON.parse(url.searchParams.get('body'))) !== JSON.stringify({ ...p, claim: 'conditional', exceptionClaim: 'no' }))
      throw Error('Unexpected public proposal');
    el('atlasInput').dispatchEvent(new Event('input'));
    const cleared = !button.isConnected;
    el('atlasScope').value = 'conditional';
    el('atlasExcept').value = 'no';
    el('atlasFill').click();
    const manual = JSON.parse(el('atlasInput').value);
    if (manual.claim !== 'conditional' || manual.exceptionClaim !== 'no') throw Error('Manual input failed');
    el('atlasCheck').click();
    const fits = sheet.scrollWidth <= sheet.clientWidth;
    sheet.close();
    return { count, rejected, gated, enabled, cleared, fits,
      private: !prompt.includes('工作邮箱') && !prompt.includes('first_source'), unchanged: before === JSON.stringify(app.CUR) };
  });
  assert.deepEqual(atlas, { count: 5, rejected: true, gated: true, enabled: true, cleared: true,
    fits: true, private: true, unchanged: true });
  console.log('Atlas offline task, proposal validation and consent passed');
  assert.deepEqual(await evaluate(() => {
    const app = window.__LF_V27__;
    const go = name => document.querySelector('#vHelp [data-go="' + name + '"]').click();
    app.switchMainTab('help');
    const fits = document.querySelector('.gd').scrollWidth <= document.querySelector('.gd').clientWidth + 1;
    go('atlas');
    const opened = document.querySelectorAll('[data-atlas]').length;
    document.getElementById('sheet29').close();
    go('change');
    const mode = app.DRILL_STATE.mode;
    app.switchMainTab('help');
    go('mine');
    return [fits, opened, mode, app.APP.tab, app.CUR.accs.length];
  }), [true, 5, 'change', 'graph', 3]);
  await evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  console.log('First graph, loss simulation, CSV privacy and multi-account import passed');

  await open('index.html',418,889,true,'?bills=418');
  await evaluate(()=>{localStorage.setItem('lf27.subCollapsed','1');let a=window.__LF_V27__;a.useData('mine');document.querySelector('[data-tab="subs"]').click()});
  await screenshot('empty418.png');
  assert.ok(await evaluate(()=>!!document.querySelector('.sub-cal-live .sub-grid')),'Empty calendar');
  await delay(400);
  assert.ok(await evaluate(()=>{
    const r=document.querySelector('.route-light').getBoundingClientRect(),t=document.querySelector('#navTabs .on').getBoundingClientRect();
    const add=getComputedStyle(document.querySelector('#addBtn'));
    return Math.abs(r.x-t.x)<1 && Math.abs(r.y-t.y)<1 && add.backgroundColor!==add.color && add.backgroundColor!=='rgba(0, 0, 0, 0)';
  }),'Rightmost tab aligned and add button visible');
  await evaluate(()=>{document.querySelector('#subAddBtn').click();let x=document.querySelector('#billText');x.value='Netflix ¥45 每月 15日\nChatGPT $20 月 8日\n云盘 98 年 12-03\nNetflix ¥45 每月 15日';x.dispatchEvent(new Event('input'))});
  await screenshot('import418.png');
  assert.equal(await evaluate(()=>document.querySelectorAll('#billPreview input:checked').length),3);
  await evaluate(()=>document.querySelector('#billSave').click());
  await screenshot('added418.png',600);
  await evaluate(()=>document.getElementById('mobMoreBtn').click());await screenshot('options418.png',510);

  assert.equal(await evaluate(()=>document.querySelector('#navTabs').getBoundingClientRect().height>30),true);
  assert.deepEqual(await evaluate(()=>window.__LF_V27__.CUR.accs.map(a=>a.plan.cycle)),['月','月','年']);
  const totalBefore=await evaluate(()=>document.querySelector('.bill-heading strong').textContent);
  await evaluate(()=>{document.querySelector('[data-cost="list"]').click();document.querySelector('.manage-bill').click();const stop=document.querySelector('[data-rk-stopsub]');if(!stop.offsetWidth)throw Error('Hidden subscription action');stop.click();document.querySelector('#stopLocal').click()});
  await delay(380);
  assert.deepEqual(await evaluate(()=>[window.__LF_V27__.CUR.accs.length,document.querySelectorAll('[data-rk-stopsub]').length]),[3,2]);
  assert.notEqual(await evaluate(()=>document.querySelector('.bill-heading strong').textContent),totalBefore);
  await evaluate(()=>{window.__LF_V27__.undoLast();document.querySelector('[data-cost="calendar"]').click()});
  assert.equal(await evaluate(()=>document.querySelector('.bill-heading strong').textContent),totalBefore);
  await evaluate(()=>{
    document.getElementById('mobMoreBtn').click();
    document.querySelector('#subAddBtn').click();
    const dt=new DataTransfer(), input=document.querySelector('#billFile');
    dt.items.add(new File(['名称,金额,币种,周期,扣费日\nMusic,5,USD,monthly,31'],'plan.csv'));
    input.files=dt.files;
    input.dispatchEvent(new Event('change'));
  });
  await delay(350);
  assert.equal(await evaluate(()=>document.querySelectorAll('#billPreview input:checked').length),1);
  await evaluate(()=>{
    const x=document.querySelector('#billText');
    x.value=['Spotify 10','YouTube 20','GitHub 30','Claude 40','Notion 5','Steam 6','Apple 7','Figma 8','Zoom 9','Discord 10'].map((v,i)=>v+' 每月 '+(i<4?16:17)+'日').join('\n');
    x.dispatchEvent(new Event('input'));
    document.querySelector('#billSave').click();
  });
  await screenshot('same-day.png',5300);
  for(const [day,count,total] of [[16,4,'100'],[17,6,'45']]){
    const result=await evaluate(day=>{
      const btn=document.querySelector('[data-subday="'+day+'"]');
      const icons=btn.querySelectorAll('.sub-cluster > svg').length;
      const more=btn.querySelector('.sub-extra')?.textContent||'';
      btn.click();
      return [icons,more,document.querySelectorAll('.sub-day-focus .sub-row').length,document.querySelector('.sub-day-focus h3').textContent];
    },day);
    assert.deepEqual(result.slice(0,3),count===4?[4,'',4]:[3,'+3',6]);
    assert.ok(result[3].includes('¥'+total),result[3]);
    await screenshot('charges-'+day+'.png',650);
    await evaluate(()=>document.querySelector('#subClearDayBtn').click());
    await delay(450);
  }
  await evaluate(()=>{localStorage.clear();sessionStorage.clear()});
  await open('index.html',390,844,true,'?chains=1');
  await evaluate(()=>{
    const app=window.__LF_V27__;
    app.useData('heavy');
    app.switchMainTab('me');
    const tabTop=()=>document.querySelector('[data-mesub="accs"]').getBoundingClientRect().top;
    const top=tabTop();
    document.querySelector('[data-mesub="risks"]').click();
    if(Math.abs(tabTop()-top)>1)throw Error('Account tabs shifted');
    const count=Number(document.querySelector('#dueSoon b').textContent);
    document.querySelector('#dueSoon').click();
    if(document.querySelectorAll('#subCalPage .sub-row').length!==count)throw Error('Renewal count mismatch');
    document.querySelector('[data-cost="calendar"]').click();
    if(!document.querySelector('[data-cost="soon"]'))throw Error('Missing return path to upcoming bills');
    const next=document.querySelector('#nextBill');
    if(next){
      next.click();
      if(!document.querySelector('.sub-day-focus')||document.querySelector('.sub-day-btn.is-selected').dataset.subday!==next.dataset.day)throw Error('Wrong next charge');
      document.querySelector('#subClearDayBtn').click();
    }
    app.switchMainTab('graph');
    document.querySelector('#cmdKBtn').click();
    const input=document.querySelector('#cmdInp');
    input.value='Google';
    input.dispatchEvent(new Event('input'));
  });
  await delay(350);
  await evaluate(()=>document.querySelector('[data-cmdacc="g1"]').click());
  await screenshot('google.png');
  assert.ok(await evaluate(()=>{
    const at=id=>document.querySelector('#g [data-gid="'+id+'"]').getBoundingClientRect().left;
    return !document.querySelector('#g [data-gid="g1"]').textContent.includes('…') && at('cm')<at('g1') && at('g1')<at('g2') && !!document.querySelector('#g path[data-ea][d*="C"]');
  }),'Classic focus has left inputs, center account and right dependents');
  await evaluate(()=>document.querySelector('#chainMode').click());
  const chain=await evaluate(()=>{
    const ids=()=>Array.from(document.querySelectorAll('#g .chain-node'),e=>e.dataset.gid).sort();
    const count=()=>document.querySelectorAll('#g path[data-ea]').length;
    const before=ids(),primary=count();
    document.querySelector('#crossLinks').click();
    return [before,ids(),primary,count()];
  });
  assert.ok(chain[0].length>10 && chain[3]>chain[2]);
  assert.deepEqual(chain[0],chain[1]);
  await evaluate(()=>{localStorage.clear();sessionStorage.clear()});
  await open('index.html',750,889,true,'?mobile=750');
  await evaluate(()=>{
    const app = window.__LF_V27__;
    app.useData('heavy');
    app.switchMainTab('kb');
    const now = Date.now;
    try {
      Date.now = () => Date.parse('2026-12-27T12:00:00Z');
      document.querySelector('[data-plat="anthropic"]').click();
    } finally { Date.now = now; }
  });
  assert.ok(await evaluate(()=>{
    const view = document.querySelector('#vKb');
    return view.querySelectorAll('.reference-row a[href^="https://"]').length >= 5 &&
      !/绑死|唯一一个长期可控|内购最稳|Ultra 按官网/.test(view.innerText) &&
      document.documentElement.scrollWidth <= innerWidth;
  }), 'Platform overview shows dated references without legacy onboarding claims');
  await screenshot('reference750.png',300);
  assert.ok(await evaluate(()=>{
    const now = Date.now;
    try {
      Date.now = () => Date.parse('2027-02-01T12:00:00Z');
      window.__LF_V27__.renderKbView();
      const view = document.querySelector('#vKb');
      return !view.innerText.includes('最多用于 3 个 Claude') && view.innerText.includes('待核实');
    } finally { Date.now = now; }
  }), 'Expired phone reference returns to review without an asserted quota');
  await evaluate(()=>window.__LF_V27__.switchMainTab('me'));
  await screenshot('me750.png',300);
  assert.deepEqual(await evaluate(()=>{
    const app=window.__LF_V27__;
    app.switchMainTab('kb');app.KB_STATE.plat='anthropic';app.KB_STATE.open='anthropic';app.renderKbView();
    const tap=sel=>document.querySelector(sel).click();
    tap('[data-gs="1"]');tap('[data-oid="__new"]');
    tap('[data-gs="2"]');
    const phone=document.querySelector('[data-og="phone"]:not(.no)');
    phone.click();
    tap('[data-gs="5"]');tap('[data-oid="__free"]');tap('[data-gs="6"]');tap('#g29Save');
    document.querySelector('#dlgGuard[open] #guardForceGo')?.click();
    const acc=app.CUR.accs.at(-1);
    return [phone.dataset.oid,acc.fam,acc.regId,acc.loginPaths,acc.recIds,app.EDGES.filter(e=>e.a===acc.id||e.b===acc.id).map(e=>e.k)];
}), ['gg','anthropic','gg',[],[],['reg']], 'Registration is never inferred as login, SMS 2FA or recovery');

  await open('index.html',442,889,true,'?mobile=442');
  await evaluate(()=>window.__LF_V27__.useData('heavy'));
  for(const tab of ['me','drill','graph','help']){
    await evaluate(tab=>{window.__LF_V27__.switchMainTab(tab);scrollTo(0,0)},tab);
    await screenshot('442-'+tab+'.png',600);
    assert.ok(await evaluate(tab=>{
      const nav = document.querySelector('#navTabs');
      const center = el => el.getBoundingClientRect().left + el.getBoundingClientRect().width/2;
      return document.documentElement.scrollWidth<=innerWidth &&
        document.querySelector('button.dsw-sel').offsetWidth===40 &&
        (!["me","graph"].includes(tab) ? !nav.querySelector(".on") : Math.abs(center(nav.querySelector('button.on'))-center(nav.querySelector('.route-light')))<2);
    },tab), 'Mobile layout and dock alignment: '+tab);
  }
  await evaluate(()=>{window.__LF_V27__.switchMainTab('graph'); document.querySelector('[data-gm="full"]').click()});
  await screenshot('442-tip.png');
  assert.ok(await evaluate(()=>{
    const app=window.__LF_V27__;
    app.openAddDialog('2step');
    document.querySelector('#wNextBtn').click();
    const empty = document.querySelector('#wSaveBtn').disabled && !document.querySelector('[data-idel]');
    document.querySelector('#dlgAdd').close();
    return empty;
  }), 'Batch entry must start empty');
  assert.deepEqual(await evaluate(()=>{
    const app=window.__LF_V27__;
    app.openAddDialog('single');
    const name=document.querySelector('#sgName');
    name.value='Gmail';
    name.dispatchEvent(new Event('input'));
    const parents=document.querySelector('#sgParent');
    const res=[document.querySelectorAll('[data-sgl].on').length,parents.value,parents.options.length];
    document.querySelector('#dlgAdd').close();
    const csv=app.analyzeBrowserCsv('url,username\nhttps://mail.google.com,one\nhttps://gemini.google.com,one');
    return [...res,csv.items[0].svc.sort()];
  }),[0,'',4,['Gemini','Gmail']]);
  await evaluate(()=>{document.querySelector('#closeMapTip').click();document.querySelector('[data-gm="full"]').click()});
  await screenshot('442-full.png');
  assert.ok(await evaluate(()=>new Set([...document.querySelectorAll('#g path[data-trace="all"]:not(.edge-hit)')].map(p=>getComputedStyle(p).stroke)).size>=4),'Keep relation colors at overview zoom');
  assert.deepEqual(await evaluate(() => {
    const icon = id => document.querySelector('#g [data-gid="'+id+'"] .node-mini [data-icon]')?.dataset.icon;
    return ['gk','x1','qq','wx','hf','owner','codes','nA','cm','store:g3','store:ap2'].map(icon);
  }), ['Grok','X','qq.com','微信','huggingface.co','他人','恢复码','网络','手机号','Google Play','App Store']);
  assert.ok(await evaluate(()=>!document.querySelector('#mapNote').textContent && document.querySelector('#g path[data-compact]').getAttribute('d')===document.querySelector('#g path[data-compact]').dataset.compact));
  assert.ok(await evaluate(()=>{
    const node=document.querySelector('#g .gnode');
    return getComputedStyle(node.querySelector('rect')).opacity==='0' && getComputedStyle(node.querySelector('.node-mini')).opacity==='1';
  }));
  await evaluate(()=>document.querySelector('#g [data-gid="cm"]').dispatchEvent(new MouseEvent('click',{bubbles:true})));
  await screenshot('442-trace.png');
  assert.ok(await evaluate(()=>{
    const app=window.__LF_V27__, nodes=[...document.querySelectorAll('#g [data-gid]')].map(el=>el.dataset.gid);
    const direct=app.EDGES.filter(e=>e.a==='cm'||e.b==='cm').map(e=>e.a==='cm'?e.b:e.a);
    return app.G.mode==='mm' && nodes.length===new Set(direct).size+1 && direct.every(id=>nodes.includes(id)) && new Set(nodes).size===nodes.length;
  }), 'One tap shows every direct dependency once in classic focus');
  assert.ok(await evaluate(()=>{
    const view=document.querySelector('#g').getAttribute('viewBox');
    document.querySelector('#g [data-gid="g1"]').dispatchEvent(new MouseEvent('click',{bubbles:true}));
    document.querySelector('#traceBack').click();
    return document.querySelector('#g').getAttribute('viewBox')===view && window.__LF_V27__.G.center==='cm';
  }),'Back restores the previous chain and zoom');
  await evaluate(()=>{document.querySelector('#clearMapPick').click();localStorage.removeItem('lf27.mapTips');document.querySelector('button.dsw-sel').click()});
  await screenshot('442-avatar.png',500);
  await evaluate(()=>{
    const app=window.__LF_V27__;
    app.APP.meSub='table'; app.switchMainTab('me');
    app.openAccountDrawer('g1','rel');
    document.querySelector('#drPlanPrice').scrollIntoView({block:'center'});
  });
  await screenshot('442-plan.png',450);
  assert.ok(await evaluate(()=>{
    const app=window.__LF_V27__, el=id=>document.getElementById(id);
    const before=JSON.stringify(app.CUR);
    el('drPlanDay').value='13-32'; el('drPlanDay').onchange();
    const blocked=before===JSON.stringify(app.CUR) && el('planHint').textContent.includes('未保存');
    el('drPlanDay').value='12-31'; el('drPlanPrice').value='-5'; el('drPlanPrice').onchange();
    if (before!==JSON.stringify(app.CUR)) return false;
    el('drPlanPrice').value='18';
    el('drPlanDay').value='31'; el('drPlanCycle').value='月'; el('drPlanDay').onchange();
    const saved=app.CUR.accs.find(a=>a.id==='g1').plan.renewDay==='01-31';
    el('accDrawer').close(); app.undoLast();
    return blocked && saved;
  }), 'Reject invalid schedules and support month-end entry');
  await evaluate(()=>{const inv=document.querySelector('#inventory');inv.value='bases';inv.dispatchEvent(new Event('change'));document.querySelector('#tblQ').value='6610';document.querySelector('#tblQ').dispatchEvent(new Event('input'))});
  await screenshot('442-search.png',300);
  assert.ok(await evaluate(()=>document.querySelector('.data-tbl tbody')?.textContent.includes('6610')),'Search by phone suffix');
  await evaluate(()=>{window.__LF_V27__.TBL_STATE.sub='login';window.__LF_V27__.TBL_STATE.q=''});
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
          alt: getComputedStyle(root).getPropertyValue('--accent-2').trim().toLowerCase(),
          raised: getComputedStyle(root).getPropertyValue('--card-elevated').trim().toLowerCase(),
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
      assert.equal(res.alt, mode === 'light' ? exp.lightAlt : exp.darkAlt, `${pal}/${mode} secondary accent`);
      assert.equal(res.overflow, 0, `${pal}/${mode} desktop overflow`);
      if (mode === 'dark') {
        assert.equal(res.bodyBg, 'rgb(11, 12, 16)', `${pal}/dark body must be pure OLED #0B0C10`);
        assert.equal(res.cardBg, 'rgb(22, 22, 24)', `${pal}/dark card must be neutral #161618`);
        assert.equal(res.raised, '#1e1e22', `${pal}/dark elevated surface`);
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
    const navBtn = document.querySelector('button[data-tab="me"]');
    navBtn.focus();
    const navOutline = getComputedStyle(navBtn).outlineStyle;
    const navOutlineWidth = getComputedStyle(navBtn).outlineWidth;
    navBtn.click();
    const hasThumb = !!document.querySelector('#navTabs .route-light');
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

  const point = selector => evaluate(selector => {
    const rect = document.querySelector(selector).getBoundingClientRect();
    return { x: Math.round(rect.x + rect.width / 2), y: Math.round(rect.y + rect.height / 2) };
  }, selector);
  const click = selector => evaluate(selector => document.querySelector(selector).click(), selector);
  const touch = (type, position) => send('Input.dispatchTouchEvent', {
    type, touchPoints: position ? [position] : [],
  });
  const mouse = (type, position) => send('Input.dispatchMouseEvent', {
    type, ...position, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: type === 'mouseMoved' ? 0 : 1,
  });
  async function assertLens(group) {
    const state = await evaluate(group => {
      const root = document.querySelector(group);
      const thumb = root.querySelector(group==='#navTabs'?'.route-light':'.lg-thumb');
      const label = root.querySelector(group==='#navTabs'?'.route-target':'.lg-over');
      const lens = getComputedStyle(thumb,group==='#navTabs'?'::before':null);
      const ink = label && getComputedStyle(label);
      return {
        held: group==='#navTabs'?root.classList.contains('tracking'):thumb.classList.contains('is-dragging'),
        filter: lens.backdropFilter,
        inset: lens.top,
        map: document.querySelector('#lf-lens-map').getAttribute('href')?.startsWith('data:image/png'),
        readable: group==='#navTabs'?!!ink&&ink.filter==='none':ink?.color === 'rgb(245, 245, 247)' && ink.filter === 'none' && Number(ink.zIndex) > Number(lens.zIndex),
      };
    }, group);
    assert.equal(state.held, true, 'Lens activates on pointerdown');
    assert.match(state.filter, /url\(.*lf-lens/, 'Held thumb must use the local refraction filter');
    if(group==='#navTabs')assert.ok(parseFloat(state.inset)>=5,'Lens samples inside the dock rim');
    assert.equal(state.map, true, 'Offline displacement map must be present');
    assert.equal(state.readable, true, 'Dark label stays opaque, unfiltered and above refraction');
  }

  await open('index.html', 390, 844, true, '?theme=dark&palette=berry-rose');
  await delay(250);
  const from = await point('#navTabs [data-tab="graph"]');
  const to = await point('#navTabs [data-tab="me"]');
  await evaluate(()=>{window.__LF_V27__.useData('heavy'); document.querySelector('[data-gm="full"]').click()});
  await delay(500);
  const apple = '#g .gnode[aria-label*="Apple ID 美区"] .node-mini rect';
  await touch('touchStart',await point(apple));
  await touch('touchEnd');
  await screenshot('390-apple.png',400);
  assert.ok(await evaluate(()=>[...document.querySelectorAll('#g [data-compact]')].every(p=>!/(NaN|Infinity)/.test(p.getAttribute('d')))));
  assert.match(await evaluate(()=>document.querySelector('#pullMap')?.textContent || ''),/Apple ID 美区/);
  await evaluate(()=>document.querySelector('#clearMapPick').click());
  const beforePan = await evaluate(()=>document.querySelector('#g').getAttribute('viewBox'));
  await touch('touchStart',{x:87,y:390});
  for(let i=1;i<=12;i++) await touch('touchMove',{x:87+i*4,y:390+i*4});
  await touch('touchEnd');
  await delay(150);
  assert.notEqual(await evaluate(()=>document.querySelector('#g').getAttribute('viewBox')),beforePan);
  await evaluate(()=>document.querySelector('#zfit').click());
  await touch('touchStart', from);
  await delay(250);
  await touch('touchEnd');
  await delay(750);
  assert.ok(await evaluate(()=>{
    const lens=document.querySelector('#navTabs .route-light').getBoundingClientRect();
    const tab=document.querySelector('#navTabs .on').getBoundingClientRect();
    return Math.abs(lens.height-tab.height)<1 && Math.abs(lens.width-tab.width)<1;
  }), 'Pressing the active tab must release the lens');
  await touch('touchStart', from);
  await assertLens('#navTabs');
  await screenshot('390-dock-1-press.png', 0);
  const between = { x: Math.round((from.x + to.x) / 2), y: from.y };
  await touch('touchMove', between);
  await delay(240);
  const track = await evaluate(() => {
    const rect = document.querySelector('#navTabs .route-light').getBoundingClientRect();
    const base=document.querySelector('#navTabs').getBoundingClientRect();
    if(Math.abs(rect.y+rect.height/2-base.y-base.height/2)>.5)throw Error('Lens slipped vertically');
    const labels=[...document.querySelectorAll('#navTabs span[aria-hidden]')].filter(el=>{
      const r=el.getBoundingClientRect();
      return r.x+r.width/2>rect.left && r.x+r.width/2<rect.right;
    });
    if(labels.length!==2 || labels.some(el=>getComputedStyle(el).clipPath==='none'||parseFloat(getComputedStyle(el.querySelector('svg')).scale)<=1))throw Error('Both labels should magnify under the lens');
    return rect.x + rect.width / 2;
  });
  assert.ok(Math.abs(track - between.x) < 4, `Mobile lens follows finger: ${track} vs ${between.x}`);
  console.log(`Dark mobile refraction: pressed label readable, lens center ${track.toFixed(2)} px, finger ${between.x} px`);
  await screenshot('390-dock-2-drag.png', 0);
  await touch('touchMove', to);
  await assertLens('#navTabs');
  await delay(250);
  const checkRim=side=>evaluate(side=>{
    const dock=document.querySelector('#navTabs'), base=dock.getBoundingClientRect();
    const lens=dock.querySelector('.route-light').getBoundingClientRect();
    const gaps=[lens.top-base.top,base.bottom-lens.bottom,side==='left'?lens.left-base.left:base.right-lens.right];
    if(Math.min(...gaps)<0 || Math.max(...gaps)-Math.min(...gaps)>2)throw Error('Uneven lens inset '+gaps);
  },side);
  await checkRim('left');
  await touch('touchEnd');
  assert.equal(await evaluate(() => window.__LF_V27__.APP.tab), 'me', 'Release commits the nearest tab');
  await screenshot('390-dock-3-release.png');
  await click('[data-tab="subs"]');
  await screenshot('390-subscriptions.png',420);
  const right=await point('#navTabs [data-tab="subs"]');
  await touch('touchStart',right);
  await delay(260);
  await checkRim('right');
  await touch('touchEnd');
  const month = () => evaluate(() => document.querySelector('.sub-cal-live .sub-cal-ym').textContent);
  const initial = await month();
  const pt = await point('.sub-grid');
  await touch('touchStart', pt);
  await touch('touchMove',{x:pt.x-32,y:pt.y});
  await delay(130);
  assert.equal(await month(),initial);
  assert.ok(await evaluate(() => !!document.querySelector('.sub-curl-overlay polygon[points]')));
  await touch('touchEnd');
  await delay(370);
  assert.equal(await month(),initial);
  await touch('touchStart', {x:pt.x+85,y:pt.y});
  await touch('touchMove',{x:pt.x-80,y:pt.y});
  await screenshot('390-turn.png',30);
  await touch('touchEnd');
  await delay(650);
  await screenshot('390-ended.png',0);
  assert.equal(errors.length,0,JSON.stringify(errors));
  assert.notEqual(await month(),initial);
  await evaluate(() => document.getElementById('subPrevBtn').click());
  await delay(700);
  assert.equal(await month(),initial);
  assert.deepEqual(await evaluate(() => {
    const before = JSON.stringify(window.__LF_V27__.CUR);
    const cost = () => document.querySelector('.cost-receipt strong').textContent;
    document.querySelector('[data-cost="receipt"]').click();
    const total = cost();
    document.querySelector('[data-skip]:enabled').click();
    const different = total !== cost();
    document.getElementById('resetCost').click();
    return [different,total === cost(),before === JSON.stringify(window.__LF_V27__.CUR)];
  }),[true,true,true]);
  await screenshot('390-receipt.png');
  await click('[data-tab="me"]');
  await click('[data-openacc="g1"]');
  await delay(650);
  const account=await evaluate(()=>window.__LF_V27__.DRAWER.id);
  await touch('touchStart',{x:245,y:280});
  await touch('touchMove',{x:108,y:280});
  await touch('touchEnd');
  await delay(240);
  assert.notEqual(await evaluate(()=>window.__LF_V27__.DRAWER.id),account,'Swipe between visible accounts');
  await click('#drTrace');
  await click('#cmdKBtn');
  await evaluate(()=>{const input=document.querySelector('#cmdInp');input.value='Google';input.dispatchEvent(new Event('input'))});
  assert.ok(await evaluate(()=>['[data-cmdacc="g1"]','[data-cmdplat]','[data-bill="true"]'].every(s=>document.querySelector(s))));
  await click('[data-cmdacc="g1"]');
  await screenshot('390-google-chain.png');
  await click('.zoom-tools summary');
  await click('#zin');
  await click('#zfit');
  await click('[data-gm="full"]');
  await evaluate(() => { const app=window.__LF_V27__; app.useData('heavy'); app.switchMainTab('graph'); });
  await delay(320);
  await screenshot('390-overview.png');
  assert.equal(await evaluate(() => {
    const bar = document.querySelector('.g-bar');
    return bar.scrollWidth <= bar.clientWidth + 1;
  }),true,'Mobile controls fit the viewport');
  assert.deepEqual(await evaluate(() => {
    const paths = [...document.querySelectorAll('#g path[data-ea]:not(.edge-hit)')];
    const edges = window.__LF_V27__.EDGES;
    return [paths.length > 1,paths.every(p => edges.some(e => e.a === p.dataset.ea && e.b === p.dataset.eb && e.k === p.dataset.rel))];
  }),[true,true]);
  const cmPoint = await point('#g [data-gid="cm"]');
  assert.equal(await evaluate(pt=>document.elementFromPoint(pt.x,pt.y)?.closest('[data-gid]')?.dataset.gid,cmPoint),'cm');
  await touch('touchStart',cmPoint);
  await touch('touchEnd');
  await delay(400);
  await screenshot('390-selected.png');
  const linkStart=await point('#mapLink'), linkEnd=await point('#g [data-gid="g1"]');
  await touch('touchStart',linkStart);
  await touch('touchMove',{x:linkStart.x,y:linkStart.y-40});
  await touch('touchMove',linkEnd);
  await touch('touchEnd');
  await delay(130);
  assert.ok(await evaluate(()=>!!document.querySelector('#mapNote [data-remove]')), 'Drag to inspect existing relation');
  await click('#relEnd');
  await evaluate(() => document.getElementById('gSimulate').click());
  await screenshot('390-impact.png');
  assert.equal(await evaluate(()=>window.__LF_V27__.G.mode),'mm');
  await screenshot('390-focused.png');
  assert.deepEqual(await evaluate(() => {
    const app = window.__LF_V27__, before = JSON.stringify(app.CUR);
    const click = el => el.dispatchEvent(new MouseEvent('click',{bubbles:true}));
    const el = id => document.getElementById(id);
    el('lossExit').click();
    document.querySelector('[data-gm="full"]').click();
    el('tryBackup').click();
    const computed = el('mapNote').textContent.includes('少影响');
    el('lossExit').click();
    document.querySelector('[data-gm="full"]').click();
    click(document.querySelector('#g [data-gid="cm"]'));
    el('gSimulate').click();
    click(document.querySelector('#g [data-gid]:not([data-gid="cm"])'));
    el('gSimulate').click();
    const count = app.G.losses.length;
    el('lossUndo').click();
    const undo = app.G.losses.length;
    el('lossExit').click();
    return [computed,count,undo,JSON.stringify(app.CUR) === before];
  }),[true,2,1,true]);
  assert.deepEqual(await evaluate(() => {
    const app = window.__LF_V27__;
    const before = JSON.stringify(app.CUR);
    const click = el => el.dispatchEvent(new MouseEvent('click',{bubbles:true}));
    const id = name => document.getElementById(name);
    document.querySelector('[data-gm="full"]').click();
    const pick = key => click(document.querySelector('#g [data-gid="'+key+'"]'));
    pick('cm'); id('mapMove').click();
    const move = app.DRILL_STATE.cSrc === 'cm' && app.DRILL_STATE.mode === 'change';
    app.switchMainTab('graph');
    id('mapLink').click();
    pick('g1');
    const choices = !document.querySelector('dialog[open]') && document.querySelectorAll('#mapNote [data-remove]').length > 0;
    id('relEnd').click();
    return [move, choices, JSON.stringify(app.CUR) === before];
  }), [true,true,true]);
  assert.deepEqual(await evaluate(() => {
    const app = window.__LF_V27__;
    app.useData('light');
    app.commit('月末测试',ds => {
      ds.accs[0].plan = { type:'付费', price:'30', currency:'¥', cycle:'月',renewDay:'01-31' };
      ds.accs[1].plan = { type:'付费', price:'100', currency:'¥', cycle:'年',renewDay:'02-29' };
      ds.accs[2].plan = { type:'付费', price:'20', currency:'¥', cycle:'次',renewDay:'01-01' };
    });
    app.switchMainTab('me');
    document.querySelector('[data-tab="subs"]').click();
    document.querySelector('[data-cost="receipt"]').click();
    const total = document.querySelector('.cost-receipt strong').textContent;
    const rows = document.querySelectorAll('[data-skip]').length;
    document.querySelector('[data-cost="calendar"]').click();
    app.undoLast();
    return [total,rows];
  }),['¥460',2]);

  await open('index.html', 1440, 900, false, '?theme=dark&palette=apricot-glow#tab=graph');
  await delay(250);
  const glob = '#vGraph [data-gm="full"]';
  const focus = '#vGraph [data-gm="mm"]';
  await mouse('mousePressed', await point(glob));
  await assertLens('#vGraph .g-bar > .seg');
  await mouse('mouseMoved', await point(focus));
  await screenshot('1440-segment-drag.png', 0);
  await mouse('mouseReleased', await point(focus));
  assert.equal(await evaluate(() => window.__LF_V27__.G.mode), 'mm', 'Dragging a segment selects the focused graph');
  await screenshot('1440-graph-focus-dark.png');
  await mouse('mousePressed', await point('#navTabs [data-tab="graph"]'));
  await mouse('mouseMoved', await point('#navTabs [data-tab="me"]'));
  await mouse('mouseReleased', await point('#navTabs [data-tab="me"]'));
  assert.equal(await evaluate(() => window.__LF_V27__.APP.tab),'me','Horizontal desktop navigation');
  assert.ok(await evaluate(()=>document.querySelector('#navTabs').getBoundingClientRect().bottom<80 && document.querySelector('main').getBoundingClientRect().left===0));
  await screenshot('desktop-overview.png');

  await open('index.html', 390, 844, true, '?theme=dark&palette=berry-rose#tab=kb');
  await delay(180);
  await click('#mobMoreBtn');
  assert.equal(await evaluate(()=>getComputedStyle(document.getElementById('navTabs')).opacity),'1','Tools do not hide mobile navigation');
  await screenshot('390-menu-1-opening.png', 0);
  await delay(410);
  await click('#mobMoreBtn');
  await delay(340);
  const reversal = await evaluate(() => {
    const button = document.querySelector('#mobMoreBtn');
    button.click();
    const pop = document.querySelector('#mobMorePop');
    const sample = () => ({
      progress: Number(getComputedStyle(pop).getPropertyValue('--pop-progress')),
      opacity: Number(getComputedStyle(pop.firstElementChild).opacity),
      filter: getComputedStyle(pop.firstElementChild).filter,
    });
    // Seek the real CSS transitions so a slow screenshot or dropped frame cannot skip the reversal window.
    function seek(progressMs) {
      const motion = pop.getAnimations().find(animation => animation.transitionProperty === '--pop-progress');
      if (!motion) return;
      motion.pause();
      if (progressMs !== undefined) motion.currentTime = progressMs;
    }
    sample();
    seek(105);
    const beforeClose = sample();
    button.click();
    const afterClose = sample();
    seek(20);
    const beforeReopen = sample();
    button.click();
    const afterReopen = sample();
    seek();
    return { beforeClose, afterClose, beforeReopen, afterReopen };
  });
  assert.ok(reversal.beforeClose.progress > .4 && reversal.beforeClose.progress < 1, JSON.stringify(reversal));
  assert.ok(reversal.beforeReopen.progress < reversal.beforeClose.progress && reversal.beforeReopen.opacity > 0, JSON.stringify(reversal));
  for (const [before, after] of [[reversal.beforeClose, reversal.afterClose], [reversal.beforeReopen, reversal.afterReopen]]) {
    assert.ok(Math.abs(after.progress - before.progress) < .02, 'Menu reverses from the current shape');
    assert.ok(Math.abs(after.opacity - before.opacity) < .04, 'Menu text tracks the same continuous progress');
    assert.equal(after.filter, 'none', 'Menu text is never blurred');
  }
  console.log('Menu reversal samples:', JSON.stringify(reversal));
  await screenshot('390-menu-2-reversed.png', 0);
  await evaluate(() => document.querySelector('#mobMorePop').getAnimations().forEach(animation => animation.play()));
  await screenshot('390-menu-3-open.png', 430);
  assert.equal(await evaluate(() => document.querySelector('#mobMorePop').getAnimations().length), 0, 'Menu stops at rest');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await delay(380);
  assert.equal(await evaluate(() => document.querySelector('#mobMorePop')), null);
  assert.equal(await evaluate(() => document.activeElement.id), 'mobMoreBtn', 'Escape restores trigger focus');
  await click('#mobMoreBtn');
  await click('[data-mm="pal"]');
  await delay(460);
  assert.deepEqual(await evaluate(() => [...document.querySelectorAll('.pal-meta')].map(el => el.textContent.trim())),
    ['01 晴空冰蓝', '苹果青柠', '05 树莓玫瑰', '08 丁香冰雾', '10 极简钛灰', '15 樱花石英', '18 暖杏蜜柚']);
  await screenshot('390-appearance-dark.png', 0);
  await click('[data-amode="light"]');
  await screenshot('390-appearance-light.png', 0);
  await click('[data-amode="system"]');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  await delay(80);
  assert.deepEqual(await evaluate(() => [window.__LF_V27__.getAppearance().mode, document.documentElement.dataset.theme]), ['system', 'dark']);
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await click('#mobMoreBtn');
  assert.equal(await evaluate(() => document.querySelector('#mobMorePop').getAnimations().length), 0, 'Reduced motion skips menu morph');
  await send('Emulation.setEmulatedMedia', { features: [] });

  for (const mode of ['light', 'dark']) {
    await open('index.html', 360, 800, true, `?theme=${mode}&palette=lilac-mist`);
    await delay(180);
    for (const [tab, sub, slug] of [
      ['graph', null, 'graph'], ['me', 'accs', 'accounts'], ['me', 'risks', 'checkup-reminders'],
      ['me', 'table', 'inventory'], ['drill', null, 'simulation'], ['help', null, 'guide'], ['kb', null, 'knowledge'],
    ]) {
      await evaluate((tab, sub) => {
        const app = window.__LF_V27__;
        if (sub) app.APP.meSub = sub;
        app.switchMainTab(tab);
        scrollTo(0, 0);
      }, tab, sub);
      assert.equal(await evaluate(()=>window.__LF_V27__.APP.tab),tab);
      assert.equal(await evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, `360 ${mode} ${slug} overflow`);
      if (slug === 'accounts') {
        await click('#accountFilters');
        await screenshot(`360-filters-${mode}.png`,250);
      }
      if (slug === 'accounts') assert.ok(await evaluate(() => {
        const filters = document.querySelector('.fb29');
        const { left, right } = filters.getBoundingClientRect();
        return [...filters.children].every(control => {
          if (!control.getClientRects().length) return true;
          const bounds = control.getBoundingClientRect();
          return bounds.left >= left && bounds.right <= right + 1;
        });
      }), 'Account controls fit the mobile grid without clipping');
      if (slug==='accounts') await click('#accountFilters');
      await screenshot(`360-${slug}-${mode}.png`, 80);
      if (slug==='accounts') {
        await click('[data-tab="subs"]');
        await screenshot(`360-subscriptions-${mode}.png`,250);
      }
    }
    await click('#cmdKBtn'); await click('#dlgCmd [data-go="drill"]');
    await click('[data-dmode="change"]');
    assert.equal(await evaluate(() => window.__LF_V27__.DRILL_STATE.mode), 'change');
    await screenshot(`360-migration-${mode}.png`, 100);
  }
  await click('#cmdKBtn'); await click('#dlgCmd [data-go="help"]');
  await evaluate(() => scrollTo(0, 410));
  await delay(100);
  assert.deepEqual(await evaluate(() => [
    document.querySelector('#mast').getBoundingClientRect().top,
    getComputedStyle(document.documentElement).backgroundColor,
  ]), [0, 'rgb(11, 12, 16)'], 'Dark scrolled guide keeps the native backdrop and fixed top bar');
  await screenshot('360-guide-scrolled-dark.png', 0);
  await click('#cmdKBtn'); await click('#dlgCmd [data-go="kb"]');
  await click('#vKb [data-plat="google"]');
  await click('#vKb [data-allfacts]');
  assert.ok(await evaluate(() => document.querySelector('#sheet29[open] .f29 a[href^="http"]')), 'Knowledge references retain source links');
  await screenshot('360-evidence-sheet-1-opening.png', 0);
  await screenshot('360-evidence-sheet-2-open.png', 300);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  assert.equal(await evaluate(() => document.querySelector('#sheet29').open), false, 'Native sheet closes by Escape');

  // Use the actual legacy fixture and browser download/file input in offline file mode.
  const standalone = pathToFileURL(join(scratch, 'standalone.html')).href;
  writeFileSync(fileURLToPath(standalone), readFileSync(join(root, 'demo', 'index.html')));
  await send('Network.enable');
  await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await open(standalone, 1440, 900, false, '?theme=light&palette=glacial-blue#tab=graph');
  await evaluate(() => {
    document.querySelector('#dlgOnboarding')?.close();
    window.__LF_V27__.useData('mine');
    document.querySelector('#navTabs [data-tab="me"]').click();
  });
  assert.equal(await evaluate(() => window.__LF_V27__.CUR.accs.length), 0);
  assert.equal(await evaluate(() => document.querySelector('#emptySingleBtn').getBoundingClientRect().width > 0), true);
  await screenshot('1440-empty-accounts.png');
  await click('#navTabs [data-tab="graph"]');
  await delay(250);
  const legacy = await evaluate(() => {
    window.__LF_V27__.useData('heavy');
    return window.__LF_V27__.CUR;
  });
  const legacyFile = join(scratch, 'legacy-example.json');
  writeFileSync(legacyFile, JSON.stringify(legacy));
  const downloads = join(scratch, 'downloads');
  mkdirSync(downloads);
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
  async function importFile(file) {
    await click('#backupBtn');
    const { root: doc } = await send('DOM.getDocument');
    const { nodeId } = await send('DOM.querySelector', { nodeId: doc.nodeId, selector: '#bkImportInp' });
    await send('DOM.setFileInputFiles', { nodeId, files: [file] });
    for (let i = 0; i < 40 && await evaluate(() => document.querySelector('#dlgBackup').open); i++) await delay(50);
    assert.equal(await evaluate(() => document.querySelector('#dlgBackup').open), false, 'Import closes the backup drawer');
  }
  await click('#backupBtn');
  await evaluate(() => { document.querySelector('#bkPasteInp').value = '{bad json'; });
  await click('#bkPasteGo');
  assert.ok(await evaluate(() => document.querySelector('#bkPatchPreview').textContent.trim()));
  await screenshot('1440-import-error.png', 120);
  await click('#bkX');
  await importFile(legacyFile);
  const oldId = legacy.accs[0].id;
  const graph = await evaluate(() => {
    const app = window.__LF_V27__;
    return { accounts: app.CUR.accs.length, edges: app.EDGES.length, view: document.querySelector('#g').getAttribute('viewBox') };
  });
  assert.equal(graph.accounts, legacy.accs.length);
  assert.ok(graph.edges > 30, 'Heavy graph has its original relations');
  const canvas = await point('#g');
  await mouse('mousePressed', canvas);
  await mouse('mouseMoved', { x: canvas.x + 40, y: canvas.y + 20 });
  await mouse('mouseReleased', { x: canvas.x + 40, y: canvas.y + 20 });
  assert.notEqual(await evaluate(() => document.querySelector('#g').getAttribute('viewBox')), graph.view, 'Graph pans');
  const panned = await evaluate(() => document.querySelector('#g').getAttribute('viewBox'));
  await click('#zin');
  assert.notEqual(await evaluate(() => document.querySelector('#g').getAttribute('viewBox')), panned, 'Graph zooms');
  await click('#gFilterBtn');
  await click('#gfBase');
  assert.equal(await evaluate(() => window.__LF_V27__.G.showBaseLinks), true);
  await click('#gFilterBtn');
  await evaluate(id => window.__LF_V27__.openAccountDrawer(id, 'info'), oldId);
  await screenshot('1440-drawer-1-opening.png', 0);
  await screenshot('1440-drawer-2-open.png', 300);
  await evaluate(() => {
    const input = document.querySelector('#drTagInp');
    input.value = '离线回归示例';
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await click('#drCloseBtn');
  await click('#backupBtn');
  await screenshot('1440-export-light.png', 280);
  await click('#bkMore summary');
  async function exportFile(selector, masked) {
    const center = await point(selector);
    await mouse('mousePressed', center);
    await mouse('mouseReleased', center);
    const expires = Date.now() + 20000;
    do {
      const file = readdirSync(downloads).find(name => name.endsWith('.json') && name.includes('.masked.') === masked);
      if (file) return file;
      await delay(100);
    } while (Date.now() < expires);
    assert.fail(`Download did not complete for ${selector}: ${JSON.stringify(readdirSync(downloads))}`);
  }
  const full = await exportFile('#bkExpFull', false);
  const masked = await exportFile('#bkExpMasked', true);
  const exported = JSON.parse(readFileSync(join(downloads, full), 'utf8'));
  const redacted = JSON.parse(readFileSync(join(downloads, masked), 'utf8'));
  assert.equal(exported.accounts.length, legacy.accs.length);
  assert.equal(exported.accounts.find(acc => acc.id === oldId).label.includes('离线回归示例'), true);
  assert.equal(redacted.privacy, 'masked');
  assert.equal(redacted.links.length, exported.links.length);
  const snapshot = await evaluate(async profile => window.__LF_V27__.encodeProfileBase64Url(profile), redacted);
  await click('#bkX');
  await importFile(join(downloads, full));
  assert.equal(await evaluate(id => window.__LF_V27__.CUR.accs.find(acc => acc.id === id).tag, oldId), '离线回归示例');
  await evaluate(() => { window.__LF_V27__.useData('mine'); });
  await click('#addBtn');
  await click('[data-at="single"]');
  await evaluate(() => { document.querySelector('#sgName').value = '示例临时账号'; });
  await click('#sgSaveBtn');
  const added = await evaluate(() => window.__LF_V27__.CUR.accs.find(acc => acc.platform === '示例临时账号')?.id);
  assert.ok(added, 'Account creation in the recording sheet');
  await evaluate(id => window.__LF_V27__.openAccountDrawer(id), added);
  await click('#drStateBtn');
  await click('#lcDelRealBtn');
  assert.equal(await evaluate(id => window.__LF_V27__.CUR.accs.some(acc => acc.id === id), added), false);
  await click('#undoBtn');
  assert.equal(await evaluate(id => window.__LF_V27__.CUR.accs.some(acc => acc.id === id), added), true);
  await click('#redoBtn');
  assert.equal(await evaluate(id => window.__LF_V27__.CUR.accs.some(acc => acc.id === id), added), false);
  await open(standalone, 1440, 900, false, `?theme=dark#${snapshot}`);
  await delay(240);
  assert.equal(await evaluate(() => document.querySelector('#dswSel').value), 'snapshot');
  assert.equal(await evaluate(() => location.protocol), 'file:');
  await click('#addBtn');
  assert.equal(await evaluate(() => document.querySelector('#dlgAdd').open), false, 'Read-only snapshot blocks recording');
  await screenshot('1440-readonly-snapshot.png', 0);
  console.log('Standalone file offline: legacy import, heavy graph pan/zoom/filter, account CRUD, undo/redo, export, reopen and masked snapshot passed');

  await send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  const linkedPath = join(scratch, 'linked.lifeline.json');
  writeFileSync(linkedPath, JSON.stringify(exported));
  const linked = spawn(process.execPath, [join(root, 'engine', 'serve.mjs'), linkedPath, '0'], { windowsHide: true });
  const linkedExit = once(linked, 'exit');
  try {
    const [chunk] = await once(linked.stdout, 'data');
    const url = chunk.toString().match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];
    assert.ok(url, 'Local linkage starts on loopback');
    await open(url, 1440, 900);
    const loaded = () => evaluate(id => window.__LF_V27__.CUR.accs.find(acc => acc.id === id)?.tag, oldId);
    for (let i = 0; i < 60 && await loaded() !== '离线回归示例'; i++) await delay(50);
    assert.equal(await loaded(), '离线回归示例', 'Browser loads the linked example from disk');
    await evaluate(id => {
      window.__LF_V27__.openAccountDrawer(id, 'info');
      const input = document.querySelector('#drTagInp');
      input.value = '网页联动';
      input.dispatchEvent(new Event('change', { bubbles: true }));
      document.querySelector('#accDrawer').close();
    }, oldId);
    const saved = () => JSON.parse(readFileSync(linkedPath, 'utf8'));
    for (let i = 0; i < 60 && !saved().accounts.find(acc => acc.id === oldId).label.includes('网页联动'); i++) await delay(50);
    const changed = saved();
    const account = changed.accounts.find(acc => acc.id === oldId);
    assert.ok(account.label.includes('网页联动'), 'Browser edit writes to the linked file ' + JSON.stringify([errors,await evaluate(() => document.querySelector('.toast').innerText)]));
    account.label = account.label.replace('网页联动', '磁盘联动');
    account.ui.tag = '磁盘联动';
    writeFileSync(linkedPath, JSON.stringify(changed));
    for (let i = 0; i < 80 && await loaded() !== '磁盘联动'; i++) await delay(50);
    assert.equal(await loaded(), '磁盘联动', 'Disk edit refreshes the browser');
    await evaluate(id=>window.__LF_V27__.openAccountDrawer(id,'info'),oldId);
    const beforeConflict = errors.length;
    account.ui.tag='保留外部改动';
    writeFileSync(linkedPath, JSON.stringify(changed));
    await evaluate(()=>{
      const input=document.querySelector('#drTagInp');
      input.value='浏览器待备份';
      input.dispatchEvent(new Event('change',{bubbles:true}));
      document.querySelector('#accDrawer').close();
    });
    for(let i=0;i<60 && !await evaluate(()=>!!document.getElementById('keepBrowser'));i++) await delay(50);
    assert.equal(await evaluate(()=>!!document.getElementById('keepBrowser')),true);
    // Chrome logs the intentional stale-write rejection as a network error.
    const conflict = errors[beforeConflict]?.entry;
    if (conflict?.url === url+'api/profile' && conflict.source==='network' && conflict.text.includes('409')) errors.splice(beforeConflict,1);
    await open(url,1440,900);
    await delay(500);
    assert.equal(await loaded(),'浏览器待备份');
    assert.equal(saved().accounts.find(acc=>acc.id===oldId).ui.tag,'保留外部改动');
  } finally {
    if (linked.exitCode === null) linked.kill();
    await linkedExit;
  }
  console.log('Live browser: two-way local file linkage passed');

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
  await rm(scratch, { recursive: true, force: true, maxRetries: 8 });
}
