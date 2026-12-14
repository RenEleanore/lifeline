import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PACK_DIR = path.join(ROOT, 'knowledge-pack');
const PLATFORMS_DIR = path.join(PACK_DIR, 'platforms');

test('knowledge-pack manifest 与平台 JSON/MD 完全对齐，无重复 factId 或空答复', () => {
  const manifest = JSON.parse(readFileSync(path.join(PACK_DIR, 'manifest.json'), 'utf8'));
  const jsonFiles = readdirSync(PLATFORMS_DIR).filter((f) => f.endsWith('.json')).sort();
  const mdFiles = readdirSync(PLATFORMS_DIR).filter((f) => f.endsWith('.md')).sort();

  assert.equal(jsonFiles.length, manifest.platformCount, 'JSON 平台数应与 manifest 一致');
  assert.equal(mdFiles.length, manifest.platformCount, 'MD 平台数应与 manifest 一致');

  const seenFactIds = new Set();
  let totalFacts = 0;

  for (const file of jsonFiles) {
    const card = JSON.parse(readFileSync(path.join(PLATFORMS_DIR, file), 'utf8'));
    assert.ok(card.id, `${file} 缺少 id`);
    assert.ok(card.name, `${file} 缺少 name`);
    assert.ok(Array.isArray(card.facts) && card.facts.length > 0, `${file} facts 为空`);
    assert.ok(card.playbooks && typeof card.playbooks === 'object' && Object.keys(card.playbooks).length > 0, `${file} playbooks 为空`);
    assert.ok(existsSync(path.join(PLATFORMS_DIR, `${card.id}.md`)), `缺少 ${card.id}.md`);

    for (const fact of card.facts) {
      assert.ok(fact.id, `${file} 存在空 fact.id`);
      assert.ok(!seenFactIds.has(fact.id), `存在重复 factId: ${fact.id}`);
      seenFactIds.add(fact.id);
      assert.ok(typeof fact.a === 'string' && fact.a.trim().length > 0, `${fact.id} 答复为空`);
      totalFacts++;
    }
  }

  assert.equal(totalFacts, manifest.totalFacts, '总 facts 数应与 manifest 一致');
});

test('demo/index.html 内嵌 window.DIGEST 与 knowledge-pack 同源一致', () => {
  const html = readFileSync(path.join(ROOT, 'demo', 'index.html'), 'utf8');
  const marker = '<script>window.DIGEST=';
  const start = html.indexOf(marker);
  assert.ok(start >= 0, 'demo/index.html 应内嵌 window.DIGEST');
  const end = html.indexOf('</script>', start);
  let jsonStr = html.slice(start + marker.length, end).trim();
  while (jsonStr.endsWith(';')) jsonStr = jsonStr.slice(0, -1);
  const embedded = JSON.parse(jsonStr);

  const jsonFiles = readdirSync(PLATFORMS_DIR).filter((f) => f.endsWith('.json')).sort();
  assert.equal(Object.keys(embedded).length, jsonFiles.length);

  for (const file of jsonFiles) {
    const card = JSON.parse(readFileSync(path.join(PLATFORMS_DIR, file), 'utf8'));
    const emb = { ...embedded[card.id] };
    delete emb.oneLine;
    delete emb.topRisks;
    delete emb.todo;
    assert.deepEqual(emb, card, `${card.id} 核心字段与知识包不一致`);
  }
});
