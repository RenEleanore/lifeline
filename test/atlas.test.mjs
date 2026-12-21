import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { previewProfilePatch } from '../src/patch.mjs';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkAtlas, atlasReview } from '../src/atlas.mjs';
import { ruleEvidence, machineFact } from '../engine/core.mjs';

const cli = fileURLToPath(new URL('../scripts/atlas.mjs', import.meta.url));
const run = (...args) => JSON.parse(execFileSync(process.execPath, [cli, ...args], { encoding: 'utf8' }));
const tasks = run('list');
const { template } = run('task', 'openai.A7.email_change');
const proposal = { ...template, claim: 'conditional', exceptionClaim: 'no' };

test('独立任务包与 CLI 一致，个人技能示例补丁能直接预览', () => {
  const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  const bundle = JSON.parse(read('atlas-skill/tasks.json'));
  assert.deepEqual(bundle.map(({ template, ...t }) => t), tasks);
  for (const t of bundle) checkAtlas({ ...t.template, observedOn: template.observedOn }, [t], template.observedOn);
  const [profile, patch] = [...read('skill/SKILL.md').matchAll(/```json\s+([\s\S]*?)```/g)].slice(-2).map(m => JSON.parse(m[1]));
  assert.equal(previewProfilePatch(profile, patch).changes.length, 2);
});

test('公共任务无档案、历史答案或任意来源，严格校验身份、范围、日期', () => {
  assert.equal(tasks.length, 5);
  assert.ok(tasks.every(t => !('a' in t) && !('accounts' in t) && t.url.startsWith('https://')));
  const check = obj => checkAtlas(obj, tasks, template.observedOn);
  assert.deepEqual(check(proposal), proposal);
  for (const fields of [{ login: 'PRIVATE' }, { claim: '<script>' }, { sourceId: 'https://example.org/?token=PRIVATE' },
    { baseRevision: 'old' }, { observedOn: '2025-02-30' }, { observedOn: '2999-01-01' }, { exceptionClaim: undefined }])
    assert.throws(() => check({ ...proposal, ...fields }));
  assert.match(atlasReview(template, template.observedOn), /待补证/);
  assert.match(atlasReview(proposal, '2999-01-01'), /待补证/);
});

test('同一来源五次复述只进队一次，有矛盾时挂起，不能修改规则', () => {
  const dir = mkdtempSync(join(tmpdir(), 'atlas-'));
  try {
    const a = join(dir, 'a.json'), b = join(dir, 'b.json');
    writeFileSync(a, JSON.stringify(proposal));
    writeFileSync(b, JSON.stringify({ ...proposal, claim: 'yes' }));
    const same = run('review', a, a, a, a, a);
    assert.deepEqual([same.sources, same.merged, same.review.length + same.held.length], [1, 4, 1]);
    if (same.held.length) assert.match(same.held[0].status, /已归并/);
    const conflict = run('review', a, b);
    assert.equal(conflict.review.length, 0);
    assert.equal(conflict.held.length, 2);
    assert.ok(conflict.held.every(c => c.status.includes('矛盾')));
    assert.deepEqual(run('list'), tasks);
  } finally { rmSync(dir, { recursive: true }); }
});

test('GitHub 收件只使用受控字段，排除 PR、无关问题并归并相同证据', () => {
  const item = { number: 1, title: '[Atlas] ' + proposal.factId, body: JSON.stringify(proposal) };
  const input = [item, { ...item, number: 2 }, { ...item, title: 'ordinary' }, { ...item, pull_request: {} },
    { ...item, body: 'PRIVATE' }, { ...item, body: JSON.stringify({ ...proposal, login: 'PRIVATE' }) }]
    .map(i => JSON.stringify(i)).join('\n');
  const output = execFileSync(process.execPath, [cli, 'inbox'], { input, encoding: 'utf8', env: { ...process.env, ATLAS_DECISION: '' } });
  const result = JSON.parse(output);
  assert.deepEqual([...result.review, ...result.held][0].issues, [1, 2]);
  assert.equal(result.rejected, 2);
  assert.equal(result.merged, 1);
  assert.ok(!output.includes('PRIVATE'));
});

test('整包日期不能代替单条核实，过期、撤回、争议立即停用机器规则', () => {
  const date = '2026-01-01', now = Date.parse(date);
  const f = { evidence: 'official', sources: [{ url: 'https://example.org/' }], machine: { canChangeEmail: false } };
  const card = { verifiedAt: date, facts: [f] };
  assert.equal(ruleEvidence(card, f, now), 'unknown');
  f.verifiedAt = date;
  assert.equal(ruleEvidence(card, f, now), 'official');
  assert.equal(ruleEvidence(card, f, now + 30 * 86400000), 'unknown');
  f.verifiedAt = new Date().toISOString();
  assert.equal(machineFact(card, 'canChangeEmail'), f);
  for (const field of ['withdrawn', 'disputed', 'conflict']) {
    f[field] = true;
    assert.equal(machineFact(card, 'canChangeEmail'), undefined);
    delete f[field];
  }
});
