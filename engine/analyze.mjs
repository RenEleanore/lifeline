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
  const args = process.argv.slice(2);
  const subcommand = args.length >= 3 && ['simulate', 'migrate'].includes(args[0]) ? args.shift() : null;
  const [profilePath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../schema/lifeline-profile.example.json'), simTarget, ...extraTargets] = args;
  const kbDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../knowledge-pack');

  const profile = JSON.parse(readFileSync(profilePath, 'utf8'));
  const kb = loadKnowledgePack(kbDir);
  const report = analyze(profile, kb);

  const dates = Array.from(kb.values()).map((c) => c.verifiedAt).filter(Boolean).sort();
  const oldestDate = dates[0] || '未知';
  console.log(`=== Lifeline 确定性图谱推演报告 ===`);
  console.log(`已加载知识包：${kb.size} 个平台（资料整理日期：${oldestDate}，仅作排雷参考，请以官网最新条款为准）`);
  console.log(`档案概览：账号 ${report.summary.accountCount} 个（活跃 ${report.summary.activeAccountCount}）｜ 底子 ${report.summary.assetCount} 个 ｜ 关系线 ${report.summary.linkCount} 条`);
  console.log(`\n[命门节点 TOP]`);
  for (const h of report.hubs) {
    console.log(`- ${h.title} (${h.id}): 一旦失效将导致 ${h.lostCount} 个号失联、${h.recoverableCount} 个有备用找回、${h.degradedCount} 个受影响、${h.paymentCount} 个付款中断`);
  }
  console.log(`\n[风控与规则排查 (${report.issues.length} 条)]`);
  for (const issue of report.issues) {
    console.log(`- [${issue.level}] ${issue.accountLabel}: ${issue.text} (依据: ${issue.factId} | ${issue.evidence})`);
  }

  const targetId = simTarget || report.hubs[0]?.id;
  const targetIds = targetId ? [targetId, ...extraTargets] : [];
  const profileIds = new Set([...(profile.accounts ?? []), ...(profile.assets ?? [])].map(({ id }) => id));
  const invalid = targetIds.find(id => !profileIds.has(id));
  if (invalid) {
    console.error(`档案中找不到节点：${invalid}`);
    process.exitCode = 1;
  } else if (subcommand === 'migrate') {
    const plan = report.migrate(targetId);
    console.log(`\n[「${plan.asset}」换绑清单：${plan.totalSteps} 步，${plan.blockedCount} 项阻塞]`);
    for (const step of plan.steps) console.log(`- [${step.priority}] ${step.action}`);
  } else if (targetId) {
    const sim = report.simulate(targetIds);
    console.log(`\n[假如「${sim.target}」出事推演]`);
    console.log(`- 彻底失联（无备用找回/设备） (${sim.lost.length}): ${sim.lost.map((x) => x.title).join('、') || '无'}`);
    console.log(`- 登录断开但可救回 (${sim.recoverable.length}): ${sim.recoverable.map((x) => `${x.title}（靠 ${x.via.join('、')}）`).join('；') || '无'}`);
    console.log(`- 降级/风控受影响 (${sim.degraded.length}): ${sim.degraded.map((x) => x.reason).join('；') || '无'}`);
    if (sim.unverified.length) console.log(`- 登录待核实 (${sim.unverified.length}): ${sim.unverified.map(x => x.title).join('、')}`);
    const impacted = new Set([...sim.lost, ...sim.recoverable, ...sim.degraded, ...sim.unverified].map(({ id }) => id));
    for (const id of impacted) {
      const paths = sim.loginPaths[id].filter(path => path.status === 'available');
      const names = paths.map(path => path.group ?? (path.conditions.join(' + ') || '密码'));
      console.log(`- ${id} 已知可用登录组：${names.join('、') || '无'}`);
    }
    console.log(`- 付款中断 (${sim.paymentDisrupted.length}): ${sim.paymentDisrupted.map((x) => x.reason).join('；') || '无'}`);
  }
}
