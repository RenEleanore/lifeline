import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { analyze, loadKnowledgePack } from '../engine/analyze.mjs';
import { dependencyGraph, traceLoss } from '../engine/core.mjs';
import { internalDSToProfile, profileToInternalDS } from '../src/profile.mjs';
import { parseProfilePatch, previewProfilePatch } from '../src/patch.mjs';

test('asset types, tails and recovery slots survive editing without guessed links', () => {
  const profile = { accounts: [], assets: [
    { id:'p', kind:'phone', label:'SIM', tail:'5678', keepalive:'2027-01-04' },
    { id:'m', kind:'email' }, { id:'backup', kind:'email' }, { id:'codes', kind:'recoveryCodes', label:'纸质备份' }
  ], links: [{from:'backup',to:'m',rel:'recover'}, {from:'p',to:'m',rel:'recover'}] };
  const ds = profileToInternalDS(profile);
  assert.equal(ds.bases[1].attrs.recMailId, 'backup');
  assert.equal(ds.bases[1].attrs.recPhoneId, 'p');
  ds.bases.push({ id:'gift', cat:'pay', name:'Google Play 礼品卡' }, { id:'wallet', cat:'pay', name:'微信支付' });
  ds.bases[0].sub = '13800001123 · 保号 2027-01-04';
  const result = internalDSToProfile(ds);
  assert.equal(result.assets[0].tail,'1123');
  assert.deepEqual(result.assets.slice(3).map(a=>a.kind), ['recoveryCodes','card','payChannel']);
  ds.bases[0].sub = '保号 2027-01-04';
  assert.equal(internalDSToProfile(ds).assets[0].tail, undefined);
});

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const example = JSON.parse(read('../schema/lifeline-profile.example.json'));
const conflict = JSON.parse(read('../schema/lifeline-profile.conflict.example.json'));
const kb = loadKnowledgePack(fileURLToPath(new URL('../knowledge-pack/', import.meta.url)));
const wire = value => JSON.parse(JSON.stringify(value));

function heavyExample() {
  const source = read('../src/defaults.mjs').replace(/^export /gm, '') + read('../src/examples.js');
  return JSON.parse(runInNewContext(`${source}\nJSON.stringify(DEMO_HEAVY)`));
}

test('知识包有 20 平台和 948 条有效事实，machine 符合字段类型', () => {
  const manifest = JSON.parse(read('../knowledge-pack/manifest.json'));
  assert.equal(kb.size, 20);
  assert.equal(manifest.platformCount, 20);
  assert.equal(manifest.totalFacts, 948);
  assert.deepEqual([...kb.keys()].sort(), manifest.platforms.map(p => p.id).sort());
  const ids = new Set();
  const booleans = new Set(['canChangePhone', 'mergeSameEmail', 'canChangeEmail', 'forbidReuseBannedEmail', 'acceptVirtualCard']);
  for (const platform of manifest.platforms) {
    const card = kb.get(platform.id);
    assert.equal(card.facts.length, platform.factsCount);
    for (const fact of card.facts) {
      assert.ok(fact.id.startsWith(`${card.id}.`), fact.id);
      assert.ok(!ids.has(fact.id), `重复 ID ${fact.id}`);
      assert.ok(fact.a.trim(), `空答复 ${fact.id}`);
      ids.add(fact.id);
      if (fact.machine == null) continue;
      assert.equal(Object.getPrototypeOf(fact.machine), Object.prototype);
      for (const [key, value] of Object.entries(fact.machine)) {
        if (booleans.has(key)) assert.equal(typeof value, 'boolean', fact.id);
        else if (key === 'accountsPerPhone') assert.ok(Number.isInteger(value) && value > 0, fact.id);
        else if (['unsupportedCountries', 'regionCheckBy'].includes(key)) {
          assert.ok(Array.isArray(value) && value.every(v => typeof v === 'string' && v.trim()), fact.id);
          if (key === 'unsupportedCountries') assert.ok(value.every(v => /^[A-Z]{2}$/.test(v)), fact.id);
        } else assert.fail(`未定义的 machine 字段 ${key}`);
      }
    }
  }
  assert.equal(ids.size, 948);
});

test('干净示例无 impossible，冲突示例命中 Claude 复用', () => {
  assert.deepEqual(analyze(example, kb).issues.filter(i => i.level === 'impossible'), []);
  const reuse = analyze(conflict, kb).issues.find(i => i.rule === 'graph.banned_reuse' && i.account === 'a_claude_retry');
  assert.equal(reuse.level, 'may');
  assert.equal(reuse.evidence, 'unknown');
  assert.match(reuse.text, /待核实/);
});

test('宿主和付款中介传播，网页转换后的协议与 CLI 推演一致', () => {
  const roundTrip = internalDSToProfile(profileToInternalDS(example), 'full');
  const graph = dependencyGraph(roundTrip);
  for (const to of ['m_gmail_main', 'p_play']) assert.ok(graph.links.some(l => l.from === 'a_google_main' && l.to === to && l.rel === 'host'));
  const result = analyze(example, kb);
  const { lost, recoverable } = result.simulate('a_google_main');
  assert.deepEqual(recoverable.map(x => x.id), ['a_github']);
  assert.deepEqual([...lost, ...recoverable].map(x => x.id).sort(), ['a_claude_pro', 'a_cursor', 'a_github', 'a_openai_plus']);
  for (const target of ['a_google_main', 'c_hk', 'd_phone']) {
    const expected = result.simulate(target);
    const actual = analyze(roundTrip, kb).simulate(target);
    assert.deepEqual(actual.lost.map(l => l.id).sort(), expected.lost.map(l => l.id).sort());
    assert.deepEqual(actual.paymentDisrupted.map(l => l.id).sort(), expected.paymentDisrupted.map(l => l.id).sort());
  }
  assert.equal(traceLoss(roundTrip, ['c_hk']).payment.get('a_claude_pro').from, 'p_play');
  assert.ok(!traceLoss(roundTrip, ['c_hk']).lost.has('a_claude_pro'));
});

test('统一账号规则、虚拟卡、备份日期和换绑复核', () => {
  const profile = structuredClone(example);
  const latest = new Date().toISOString().slice(0, 10);
  profile.accounts.find(a => a.id === 'a_google_main').backup = { exportedOn: latest };
  profile.assets.find(a => a.id === 'c_hk').type = 'virtual';
  profile.owner.home = 'US';
  const report = analyze(profile, kb);
  assert.ok(!report.issues.some(i => i.account === 'a_google_main' && ['graph.single_point_login', 'graph.backup'].includes(i.rule)));
  assert.ok(report.issues.some(i => i.rule === 'graph.shared_network' && i.account === 'a_claude_pro'));
  assert.ok(report.issues.some(i => i.rule === 'graph.backup' && i.account === 'a_claude_pro'));
  assert.ok(report.issues.some(i => i.rule === 'graph.virtual_card' && i.account === 'a_claude_pro' && i.level === 'may' && i.evidence === 'unknown'));
  for (const source of ['m_gmail_main', 'ph_cn_main']) {
    const { steps } = report.migrate(source);
    const step = steps.find(s => s.targetId === 'a_claude_pro');
    assert.equal(step.priority, 'review');
    assert.match(step.action, /待核实，保留旧入口/);
    assert.ok(step.factId);
  }
  const copy = structuredClone(profile);
  copy.links = copy.links.filter(l => !(l.to === 'a_google_main' && l.rel === 'twofa'));
  assert.match(analyze(copy, kb).issues.find(i => i.account === 'a_google_main' && i.rule === 'graph.single_point_login').text, /只有 1 条/);
});

test('40 号重度示例经 JSON 传输后保留所有原始业务字段与问题数', () => {
  const ds = heavyExample();
  const profile = wire(internalDSToProfile(ds, 'full'));
  const ds2 = wire(profileToInternalDS(profile));
  assert.equal(ds2.accs.length, 40);
  for (const key of ['accs', 'bases']) {
    for (const [i, item] of ds[key].entries()) {
      for (const field of Object.keys(item)) assert.deepEqual(ds2[key][i][field], item[field], `${item.id}.${field}`);
    }
  }
  assert.deepEqual(ds2.localTools, ds.localTools);
  assert.deepEqual(ds2.events, ds.events);
  assert.deepEqual(analyze(internalDSToProfile(ds2), kb).issues, analyze(profile, kb).issues);
});

test('往返保留同端点多种关系和登录分组，已删除连线无法复活', () => {
  const profile = structuredClone(example);
  const member = profile.links.find(l => l.from === 'm_gmail_main' && l.to === 'a_claude_pro');
  member.group = 'both';
  member.annotation = '示例';
  profile.links.push({ from: 'ph_cn_main', to: 'a_claude_pro', rel: 'loginPhone', group: 'both' });
  const before = profileToInternalDS(profile);
  assert.deepEqual(internalDSToProfile(before).links.find(l => l.annotation), member);
  assert.equal(internalDSToProfile(before).links.filter(l => l.from === 'ph_cn_main' && l.to === 'a_claude_pro').length, 2);
  before.accs.find(a => a.id === 'a_claude_pro').loginPaths = [['a_google_main']];
  assert.ok(!internalDSToProfile(before).links.some(l => l.from === member.from && l.to === member.to));
});

test('脱敏覆盖标签、备注和扩展文本，纯拓扑去掉个人细节', () => {
  const ds = heavyExample();
  ds.accs[0].tag = '测试 owner@example.invalid +1 (202) 555-0100 123456789012';
  ds.accs[0].env.backupHow = '敏感备份地点';
  ds.bases[0].name = 'primary@example.invalid 2025550199';
  ds.events.push({ id: 'demo_event', text: 'event@example.invalid' });
  ds.localTools.push({ id: 'demo_tool', label: 'tool@example.invalid' });
  const full = internalDSToProfile(ds, 'full');
  const masked = internalDSToProfile(ds, 'masked');
  assert.match(full.accounts[0].label, /owner@example\.invalid/);
  assert.match(masked.accounts[0].label, /ow\*\*\*@example\.invalid \*\*\*\*0100 \*\*\*\*9012/);
  assert.match(masked.assets[0].label, /pr\*\*\*@example\.invalid \*\*\*\*0199/);
  assert.match(masked.events.at(-1).text, /ev\*\*\*@example\.invalid/);
  assert.match(masked.localTools.at(-1).label, /to\*\*\*@example\.invalid/);
  assert.equal(masked.accounts[0].env.backupHow, '');
  assert.equal(internalDSToProfile(ds, 'structure').accounts[0].login, undefined);
});

test('补丁识别单操作与代码块，预览完整、新增修改删除及级联，应用前不修改原档', () => {
  assert.equal(parseProfilePatch({ op: 'removeAsset', id: 'p_play' }).length, 1);
  const input = structuredClone(example);
  const raw = { format: 'lifeline-patch/0.1', operations: [
    { op: 'addAccount', account: { id: 'a_test', platform: 'other:Test' } },
    { op: 'addAsset', asset: { id: 'm_test', kind: 'email' } },
    { op: 'addLink', link: { from: 'm_test', to: 'a_test', rel: 'loginEmail' } },
    { op: 'updateAccount', id: 'a_claude_pro', changes: { plan: { price: 12 } } },
    { op: 'updateAsset', id: 'm_test', changes: { label: '测试邮箱' } },
    { op: 'removeAsset', id: 'p_play' },
    { op: 'removeLink', link: { from: 'm_test', to: 'a_test', rel: 'loginEmail' } },
    { op: 'removeAccount', id: 'a_test' },
  ] };
  const diff = previewProfilePatch(input, `\`\`\`json\n${JSON.stringify(raw)}\n\`\`\``);
  assert.deepEqual(diff.counts, { add: 3, update: 3, remove: 5 });
  assert.deepEqual(input, example);
  assert.equal(diff.profile.accounts.find(a => a.id === 'a_claude_pro').plan.name, 'Pro');
  assert.equal(diff.profile.accounts.find(a => a.id === 'a_claude_pro').plan.price, 12);
  assert.ok(!diff.profile.links.some(l => l.from === 'p_play' || l.to === 'p_play'));
  assert.ok(diff.changes.some(c => c.before?.id === 'p_play' && c.type === 'remove'));
  assert.throws(() => previewProfilePatch(input, [{ op: 'addLink', from: 'missing', to: 'a_github', rel: 'recover' }]), /无效/);
  assert.throws(() => previewProfilePatch(input, { op: 'removeAccount', id: 'missing' }), /找不到/);
});

test('serve.mjs 注入联动标记，API 读写、删线持久化和并发保护', { timeout: 15000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lifeline-test-'));
  const file = join(dir, 'test.lifeline.json');
  const child = spawn(process.execPath, [fileURLToPath(new URL('../engine/serve.mjs', import.meta.url)), file, '0']);
  try {
    let output = '';
    let url;
    for await (const chunk of child.stdout) {
      output += chunk;
      url = output.match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];
      if (url) break;
    }
    assert.ok(url, output);
    const page = await fetch(url);
    assert.match(await page.text(), /window\.__LIFELINE_LOCAL_SYNC__=true;/);
    const api = new URL('api/profile', url);
    const { profile, mtimeMs } = await (await fetch(api)).json();
    assert.equal(profile.privacy, 'full');
    const ds = profileToInternalDS(profile);
    ds.accs.find(a => a.id === 'a_claude_pro').loginPaths = [['a_google_main']];
    const payload = internalDSToProfile(ds, 'full');
    const headers = { 'Content-Type': 'application/json', 'If-Match': String(mtimeMs) };
    const post = await fetch(api, { method: 'POST', headers, body: JSON.stringify(payload) });
    assert.equal(post.status, 200);
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    assert.deepEqual(saved, (await (await fetch(api)).json()).profile);
    assert.ok(!saved.links.some(l => l.from === 'm_gmail_main' && l.to === 'a_claude_pro'));
    assert.ok(saved.links.some(l => l.from === 'm_gmail_main' && l.to === 'a_cursor'));
    assert.equal((await fetch(api, { method: 'POST', headers, body: JSON.stringify(profile) })).status, 409);
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), saved);
  } finally {
    if (child.exitCode === null) { child.kill(); await once(child, 'exit'); }
    rmSync(dir, { recursive: true, force: true });
  }
});

test('已提交的网页和纯静态幂等构建一致', () => {
  const builder = fileURLToPath(new URL('../scripts/build.mjs', import.meta.url));
  execFileSync(process.execPath, [builder, '--check']);
  const sync = fileURLToPath(new URL('../scripts/sync-pack.mjs', import.meta.url));
  assert.match(execFileSync(process.execPath, [sync, '--check'], { encoding: 'utf8' }), /20 个平台完全一致/);
  assert.ok(!read('../demo/index.html').includes('window.__LIFELINE_LOCAL_SYNC__=true;'));
});
