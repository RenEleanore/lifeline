import { readFileSync, writeFileSync } from 'node:fs';
import { buildDigestFromPack } from './sync-pack.mjs';
import { atlasTasks, atlasTemplate, checkAtlas, atlasReview, atlasKey, atlasAnswers } from '../src/atlas.mjs';

const read = name => JSON.parse(readFileSync(new URL('../knowledge-pack/' + name + '.json', import.meta.url), 'utf8'));
const cards = buildDigestFromPack(), catalog = read('atlas');
const tasks = atlasTasks(catalog, cards, read('manifest').version);
const today = new Date().toISOString().slice(0, 10);
const [cmd, ...args] = process.argv.slice(2);
const print = data => console.log(JSON.stringify(data, null, 2));

if (cmd === 'list') print(tasks);
else if (cmd === 'status') print(catalog.receipts);
else if (cmd === 'task') {
  const t = tasks.find(t => t.factId === args[0]);
  if (!t) throw Error('请用 list 查看已登记的问题');
  print({ ...t, answers: atlasAnswers, template: atlasTemplate(t, today) });
} else if (cmd === 'audit') {
  const facts = Object.values(cards).flatMap(c => c.facts);
  const ids = new Set(facts.map(f => f.id));
  const rules = facts.filter(f => Object.keys(f.machine || {}).length);
  print({ platforms: Object.keys(cards).length, facts: facts.length, duplicateIds: facts.length - ids.size,
    missingSource: facts.filter(f => !f.sources?.some(s => /^https?:\/\//.test(s.url))).length,
    missingVerification: facts.filter(f => !f.verifiedAt).length,
    machineRules: rules.map(f => f.id) });
} else if ((cmd === 'review' && args.length) || cmd === 'inbox') {
  const inbox = cmd === 'inbox';
  const groups = new Map(), issueIds = new Map();
  const items = inbox ? readFileSync(0, 'utf8').split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line))
    .filter(i => !i.pull_request && Number.isSafeInteger(i.number) && i.title?.startsWith('[Atlas] ')) : args;
  let invalid = 0;
  for (const [index, item] of items.entries()) {
    try {
      const raw = inbox ? item.body : readFileSync(item, 'utf8');
      if (typeof raw !== 'string' || raw.length > 4096) throw Error();
      const p = checkAtlas(JSON.parse(raw), tasks, today);
      if (inbox && item.title !== '[Atlas] ' + p.factId) throw Error();
      const key = atlasKey(p), old = groups.get(key);
      if (inbox) {
        if (!issueIds.has(key)) issueIds.set(key, []);
        issueIds.get(key).push(item.number);
      }
      if (!old || old.observedOn < p.observedOn) groups.set(key, p);
    } catch {
      invalid++;
      if (inbox) continue;
      console.error('第 ' + (index + 1) + ' 份不合规文件已拒绝，未回显内容');
      process.exitCode = 1;
    }
  }
  const queue = [...groups.values()].map(p => {
    const t = tasks.find(t => t.factId === p.factId);
    const fact = cards[p.factId.split('.')[0]].facts.find(f => f.id === p.factId);
    const conflict = [...groups.values()].some(other => other !== p && other.factId === p.factId &&
      ['claim', 'exceptionClaim'].some(k => other[k] !== p[k] && ![other[k], p[k]].includes('unknown')));
    const receipt = catalog.receipts.findLast(r => r.key === atlasKey(p));
    return { issues: issueIds.get(atlasKey(p)), factId: p.factId, key: atlasKey(p), risk: 'L3', status: conflict ? '互相矛盾，挂起' : receipt && receipt.status !== 'AI线索' ? '已归并 · ' + receipt.status : atlasReview(p, today),
      observedOn: p.observedOn, source: t.url, question: t.question, historical: fact.a,
      scope: [t.scope, atlasAnswers[p.claim]], exception: [t.exception, atlasAnswers[p.exceptionClaim]],
      machineFields: Object.keys(fact.machine || {}), impact: '仅候选，未写入推演。须独立核对原文、例外及回归测试。' };
  });
  const review = [], held = [];
  for (const item of queue) {
    if (item.status.startsWith('待复核') && review.length < 3) review.push(item);
    else held.push(item);
  }
  if (inbox && process.env.ATLAS_DECISION) {
    const status = process.env.ATLAS_DECISION;
    const matches = r => r.key + '@' + r.observedOn === process.env.ATLAS_KEY;
    const row = status === '撤回' ? catalog.receipts.findLast(r => ['参考', 'AI线索'].includes(r.status) && matches(r)) : queue.find(matches);
    const contributes = ['AI线索', '参考'].includes(status);
    if (!row || !['AI线索', '参考', '未采纳', '有争议', '撤回'].includes(status) ||
        (contributes && !review.includes(row)) ||
        (status === 'AI线索' && catalog.receipts.some(r => r.key === row.key && r.observedOn === row.observedOn))) throw Error('基准或证据有变，请从最新审核清单重新选择');
    const factId = row.factId;
    catalog.receipts.push({ key: row.key, factId, status, version: today + '/' + (catalog.receipts.length + 1),
      observedOn: row.observedOn, issues: row.issues, reason: contributes ? row.scope.join(' · ') + ' / ' + row.exception.join(' · ') : '维护者复核' });
    writeFileSync(new URL('../knowledge-pack/atlas.json', import.meta.url), JSON.stringify(catalog, null, 2) + '\n');
  }
  print({ rejected: invalid, merged: items.length - invalid - groups.size,
    sources: new Set(queue.map(x => x.source)).size, review, held });
} else {
  console.error('node scripts/atlas.mjs list | task <factId> | review <提案文件...> | audit | status');
  process.exitCode = 1;
}
