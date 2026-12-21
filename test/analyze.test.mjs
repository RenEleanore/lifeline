import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyze, loadKnowledgePack } from '../engine/analyze.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const kb = loadKnowledgePack(path.join(ROOT, 'knowledge-pack'));
const example = JSON.parse(readFileSync(path.join(ROOT, 'schema', 'lifeline-profile.example.json'), 'utf8'));
const conflictDemo = JSON.parse(readFileSync(path.join(ROOT, 'schema', 'lifeline-profile.conflict-demo.json'), 'utf8'));

test('example.json 保持 0 条 impossible 且不误报 Google 主号 0 登录路', () => {
  const report = analyze(example, kb);
  const impossibles = report.issues.filter((i) => i.level === 'impossible');
  assert.equal(impossibles.length, 0, '官方健康示例不应命中 impossible');

  const googleFalseLogin = report.issues.find(
    (i) => i.account === 'a_google_main' && i.text.includes('0 条登录路')
  );
  assert.equal(googleFalseLogin, undefined, '已配验证手机和 2FA 的主号不应误报 0 条登录路');
});

// Deliberately synthetic, never attest the bundled historical claims.
const synthetic = new Map();
for (const [platform, field] of [['anthropic', 'forbidReuseBannedEmail'], ['anthropic', 'canChangePhone'], ['google-play', 'acceptVirtualCard']]) {
  if (!synthetic.has(platform)) synthetic.set(platform, { id: platform, name: platform, facts: [] });
  synthetic.get(platform).facts.push({ id: platform + '.' + field, machine: { [field]: field === 'forbidReuseBannedEmail' },
    verifiedAt: new Date().toISOString(), evidence: 'official', sources: [{ url: 'https://example.invalid/test' }] });
}

test('合成已核实规则命中 impossible（复用已封邮箱）', () => {
  const report = analyze(conflictDemo, synthetic);
  const hit = report.issues.find((i) => i.level === 'impossible' && i.account === 'a_claude_retry');
  assert.ok(hit, '应命中 anthropic 复用被封邮箱的 impossible 冲突');
});

test('simulate(a_google_main) 准确区分彻底失联与有退路可救回账号', () => {
  const report = analyze(example, kb);
  const sim = report.simulate('a_google_main');
  const lostIds = sim.lost.map((x) => x.id).sort();
  const recoverableIds = sim.recoverable.map((x) => x.id).sort();
  assert.deepEqual(lostIds, ['a_claude_pro', 'a_cursor', 'a_openai_plus']);
  assert.deepEqual(recoverableIds, ['a_github']);
});

test('simulate(c_hk) 通过 Google Play 中介传递付款中断到 Claude Pro', () => {
  const report = analyze(example, kb);
  const sim = report.simulate('c_hk');
  const payIds = sim.paymentDisrupted.map((x) => x.id).sort();
  assert.deepEqual(payIds, ['a_claude_pro', 'a_cursor', 'a_openai_plus']);
});

test('migrate(ph_cn_main) 按合成规则标出不可直接换绑阻塞警告', () => {
  const report = analyze(example, synthetic);
  const plan = report.migrate('ph_cn_main');
  const claudeStep = plan.steps.find((s) => s.targetId === 'a_claude_pro');
  assert.ok(claudeStep, '应包含 a_claude_pro 迁移步骤');
  assert.equal(claudeStep.blocked, true, '合成规则应标为 blocked');
  assert.equal(claudeStep.priority, 'blocked');
});

test('acceptVirtualCard === false 规则拦截虚拟卡付款', () => {
  const profile = structuredClone(example);
  profile.assets.push({ id: 'c_virt', kind: 'card', label: '某虚拟卡', country: 'US', type: 'virtual' });
  profile.links.push({ from: 'c_virt', to: 'p_play', rel: 'pays' });
  const report = analyze(profile, synthetic);
  const virtIssue = report.issues.find((i) => i.level === 'impossible' && i.text.includes('虚拟卡'));
  assert.ok(virtIssue, '应报出虚拟卡与 Google Play 规则冲突的 impossible');
});

test('CLI 支持 simulate、migrate 与两种旧式调用', () => {
  const cli = path.join(ROOT, 'engine', 'analyze.mjs');
  const profile = path.join(ROOT, 'schema', 'lifeline-profile.example.json');
  const run = (...args) => execFileSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
  const legacy = run(profile, 'a_google_main');
  assert.match(legacy, /彻底失联（无备用找回\/设备） \(3\)/);
  assert.match(legacy, /登录断开但可救回 \(1\): GitHub 主力/);
  assert.equal(run('simulate', profile, 'a_google_main'), legacy);
  assert.match(run(profile), /假如「.+」出事推演/);
  const migration = run('migrate', profile, 'ph_cn_main');
  assert.match(migration, /换绑清单/);
  assert.match(migration, /\[review\].*Claude.*待核实/);
});

import { groupedProfile, sharedUpstream, oldRuleCard } from './v3-cases.mjs';
import { internalDSToProfile, profileToInternalDS } from '../src/profile.mjs';

test('T36 组合登录、密码附加条件、共同上游与导出重开', () => {
  assert.ok(analyze(sharedUpstream, new Map()).simulate('d').lost.some(({ id }) => id === 'a'), '共同上游 D 停用后，Y 不能单独登录');
  const keys = (paths, status) => paths.filter(path => path.status === status).map(path => path.group);
  const roundTrip = JSON.parse(JSON.stringify(internalDSToProfile(profileToInternalDS(groupedProfile), 'full')));
  for (const profile of [groupedProfile, roundTrip]) {
    const report = analyze(profile, new Map());
    const onlyX = report.simulate('x');
    assert.deepEqual(keys(onlyX.loginPaths.a, 'available'), ['Z']);
    assert.deepEqual(keys(onlyX.loginPaths.a, 'down'), ['0']);
    const both = report.simulate(['x', 'z']);
    assert.ok(both.lost.some(({ id }) => id === 'a'));
    assert.ok(!both.recoverable.some(({ id }) => id === 'a'), '同组 Y 仍在，不能单独作为登录或找回方式');
    assert.deepEqual(keys(both.loginPaths.a, 'down'), ['0', 'Z']);
    assert.deepEqual(keys(report.simulate('d').loginPaths.c, 'unverified'), [null]);
    assert.deepEqual(keys(report.simulate('d').loginPaths.b, 'down'), [0]);
    assert.deepEqual(keys(report.simulate('z').loginPaths.b, 'unverified'), [0]);
    assert.ok(both.unverified.some(({ id }) => id === 'c'));
  }
  const grouped = links => links.filter(link => link.group !== undefined).map(link => JSON.stringify(link)).sort();
  assert.deepEqual(grouped(roundTrip.links), grouped(groupedProfile.links));
  const cycle = structuredClone(groupedProfile);
  cycle.links.push(
    { from: 'b', to: 'c', rel: 'loginVia', group: '' },
    { from: 'c', to: 'b', rel: 'loginVia', group: '' },
  );
  assert.deepEqual(keys(analyze(cycle, new Map()).simulate('z').loginPaths.c, 'unverified'), ['']);
  assert.ok(!analyze(cycle, new Map()).simulate('z').loginPaths.b.some(path => path.status === 'available'));
  const shared = analyze(sharedUpstream, new Map()).simulate('d');
  assert.ok(shared.lost.some(({ id }) => id === 'a'));
  assert.deepEqual(keys(shared.loginPaths.a, 'down'), ['0', 'Z']);
});

test('T37 旧规则缺证据、传言或过期冲突只保留待核实提示', () => {
  for (const evidence of [undefined, 'rumor', 'official']) {
    const card = structuredClone(oldRuleCard);
    Object.assign(card.facts[0], { evidence, ...(evidence === 'official' && {
      conflict: { status: 'open' }, sources: [{ url: 'https://example.invalid/old-policy' }],
    }) });
    const report = analyze(groupedProfile, new Map([[card.id, card]]));
    const migration = report.migrate('x').steps.find(({ targetId }) => targetId === 'a');
    assert.equal(migration.priority, 'review');
    assert.equal(migration.blocked, false);
    assert.equal(migration.evidence, evidence === 'rumor' ? 'rumor' : 'unknown');
    assert.match(migration.action, /待核实/);
    const region = report.issues.find(({ rule }) => rule === 'graph.region');
    assert.equal(region.evidence, 'rumor');
    assert.equal(region.level, 'may');
    assert.match(region.text, /待核实/);
    assert.ok(report.simulate(['x', 'z']).lost.some(({ id }) => id === 'a'));
  }
});
