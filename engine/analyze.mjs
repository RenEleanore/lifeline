import { readFileSync, readdirSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { analyze } from './core.mjs';
export { analyze };

/**
 * Load all platform knowledge cards from a knowledge-pack directory.
 * @param {string} kbDir
 * @returns {Map<string, object>}
 */
export function loadKnowledgePack(kbDir) {
  const platformsDir = path.join(kbDir, 'platforms');
  const kb = new Map();
  for (const file of readdirSync(platformsDir)) {
    if (!file.endsWith('.json')) continue;
    const card = JSON.parse(readFileSync(path.join(platformsDir, file), 'utf8'));
    if (card?.id) kb.set(card.id, card);
  }
  return kb;
}

// CLI execution when invoked directly
function isExecutedDirectly() {
  if (!process.argv[1]) return false;
  try {
    const selfReal = realpathSync(fileURLToPath(import.meta.url));
    const argReal = realpathSync(path.resolve(process.argv[1]));
    return process.platform === 'win32'
      ? selfReal.toLowerCase() === argReal.toLowerCase()
      : selfReal === argReal;
  } catch {
    return import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
  }
}

const isMain = isExecutedDirectly();
if (isMain) {
  const profilePath = process.argv[2] || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../schema/lifeline-profile.example.json');
  const simTarget = process.argv[3];
  const kbDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../knowledge-pack');

  const profile = JSON.parse(readFileSync(profilePath, 'utf8'));
  const kb = loadKnowledgePack(kbDir);
  const report = analyze(profile, kb);

  console.log(`=== Lifeline 确定性图谱推演报告 ===`);
  console.log(`已加载知识包：${kb.size} 个平台`);
  console.log(`档案概览：账号 ${report.summary.accountCount} 个（活跃 ${report.summary.activeAccountCount}）｜ 底子 ${report.summary.assetCount} 个 ｜ 关系线 ${report.summary.linkCount} 条`);
  console.log(`\n[命门节点 TOP]`);
  for (const h of report.hubs) {
    console.log(`- ${h.title} (${h.id}): 一旦失效将导致 ${h.lostCount} 个号失联、${h.degradedCount} 个受影响、${h.paymentCount} 个付款中断`);
  }
  console.log(`\n[风控与规则排查 (${report.issues.length} 条)]`);
  for (const issue of report.issues) {
    console.log(`- [${issue.level}] ${issue.accountLabel}: ${issue.text} (依据: ${issue.factId} | ${issue.evidence})`);
  }

  const targetId = simTarget || report.hubs[0]?.id;
  if (targetId) {
    const sim = report.simulate(targetId);
    console.log(`\n[假如「${sim.target}」出事推演]`);
    console.log(`- 直接失联账号 (${sim.lost.length}): ${sim.lost.map((x) => x.title).join('、') || '无'}`);
    console.log(`- 降级/风控受影响 (${sim.degraded.length}): ${sim.degraded.map((x) => x.reason).join('；') || '无'}`);
    console.log(`- 付款中断 (${sim.paymentDisrupted.length}): ${sim.paymentDisrupted.map((x) => x.reason).join('；') || '无'}`);
  }
}
