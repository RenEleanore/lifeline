import { readFileSync, readdirSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const LOGIN_RELS = new Set(['loginVia', 'loginEmail', 'loginPhone']);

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

function buildNodeMap(profile) {
  const nodes = new Map();
  for (const acc of profile.accounts ?? []) {
    nodes.set(acc.id, { ...acc, nodeType: 'account', title: `${acc.label || acc.platform} (${acc.platform})` });
  }
  for (const asset of profile.assets ?? []) {
    nodes.set(asset.id, { ...asset, nodeType: 'asset', title: `${asset.label} [${asset.kind}]` });
  }
  return nodes;
}

function findFact(card, predicate) {
  if (!card?.facts) return null;
  return card.facts.find(predicate) ?? null;
}

/**
 * Deterministic graph + knowledge-pack analysis. Pure function: no DOM, no storage writes.
 * @param {object} profile - lifeline-profile/0.1 JSON
 * @param {Map<string, object>} kb - loaded platform cards
 */
export function analyze(profile, kb) {
  const nodes = buildNodeMap(profile);
  const accounts = profile.accounts ?? [];
  const assets = profile.assets ?? [];
  const links = profile.links ?? [];

  const issues = [];
  const hubs = [];
  const homeCountry = profile.owner?.home ?? null;

  // 1. Incoming links per account & outgoing dependency reach per node
  const incomingByTarget = new Map();
  const outgoingBySource = new Map();
  for (const link of links) {
    if (!incomingByTarget.has(link.to)) incomingByTarget.set(link.to, []);
    incomingByTarget.get(link.to).push(link);
    if (!outgoingBySource.has(link.from)) outgoingBySource.set(link.from, []);
    outgoingBySource.get(link.from).push(link);
  }

  // Note: email assets backed by an account (assets[].account) inherit account outages.
  const backedAssetsByAccount = new Map();
  for (const asset of assets) {
    if (asset.account) {
      if (!backedAssetsByAccount.has(asset.account)) backedAssetsByAccount.set(asset.account, []);
      backedAssetsByAccount.get(asset.account).push(asset.id);
    }
  }

  // 2. Hub & Single-Point-of-Failure detection
  for (const [id, node] of nodes.entries()) {
    const sim = simulateNode(id, nodes, outgoingBySource, incomingByTarget, backedAssetsByAccount);
    const affectedCount = sim.lost.length + sim.degraded.length;
    if (affectedCount >= 2) {
      hubs.push({
        id,
        title: node.title,
        lostCount: sim.lost.length,
        degradedCount: sim.degraded.length,
        paymentCount: sim.paymentDisrupted.length,
      });
    }
  }
  hubs.sort((a, b) => (b.lostCount * 2 + b.degradedCount) - (a.lostCount * 2 + a.degradedCount));

  // 3. Account-level single login path / no recovery / KB rule checks
  const bannedLoginsByPlatform = new Map();
  for (const acc of accounts) {
    if (acc.status === 'banned' && acc.login) {
      if (!bannedLoginsByPlatform.has(acc.platform)) bannedLoginsByPlatform.set(acc.platform, new Set());
      bannedLoginsByPlatform.get(acc.platform).add(acc.login);
    }
  }

  for (const acc of accounts) {
    if (acc.status === 'banned' || acc.status === 'closed') continue;
    const incoming = incomingByTarget.get(acc.id) ?? [];
    const loginLinks = incoming.filter((l) => LOGIN_RELS.has(l.rel));
    const recoverLinks = incoming.filter((l) => l.rel === 'recover');
    const card = kb.get(acc.platform);

    if (loginLinks.length <= 1 && recoverLinks.length === 0) {
      const lostLoginFact = findFact(card, (f) => f.id?.includes('login') || f.field === 'A3' || f.field === 'F1');
      issues.push({
        account: acc.id,
        accountLabel: acc.label || acc.platform,
        factId: lostLoginFact?.id ?? 'graph.single_point_login',
        evidence: lostLoginFact?.evidence ?? 'graph-analysis',
        level: 'will',
        text: `只有 ${loginLinks.length} 条登录路且未登记备用找回方式，唯一入口失效就会失去账号访问权。`,
        fix: '补充备用邮箱/备用码或登记第二条登录入口。',
      });
    }

    // Check banned email reuse against KB facts
    if (acc.login && bannedLoginsByPlatform.get(acc.platform)?.has(acc.login)) {
      const reuseFact = findFact(card, (f) => f.id?.includes('banned_email') || f.field === 'F5');
      issues.push({
        account: acc.id,
        accountLabel: acc.label || acc.platform,
        factId: reuseFact?.id ?? `${acc.platform}.banned_reuse`,
        evidence: reuseFact?.evidence ?? 'community',
        level: reuseFact?.level === 'impossible' ? 'impossible' : 'will',
        text: `与同平台已封禁账号共用登录标识（${acc.login}），存在明确封禁或无法重注册冲突。`,
        fix: reuseFact?.a ?? '请核对是否误填档案；被违规停用的邮箱切勿直接重开新号。',
      });
    }

    // Check region & home country against platform unsupported regions
    const unsupported = card?.regions?.unsupported ?? [];
    if (homeCountry && unsupported.includes(homeCountry)) {
      const regionFact = findFact(card, (f) => f.id?.includes('region') || f.field === 'D1');
      const netLinks = incoming.filter((l) => l.rel === 'network').map((l) => nodes.get(l.from));
      const hasSharedProxy = netLinks.some((n) => n?.shared === true);
      issues.push({
        account: acc.id,
        accountLabel: acc.label || acc.platform,
        factId: regionFact?.id ?? `${acc.platform}.D1.region`,
        evidence: regionFact?.evidence ?? 'official',
        level: card?.strictness?.level >= 4 ? 'will' : 'may',
        text: `常驻地区（${homeCountry}）不在 ${card.name} 支持名单内${hasSharedProxy ? '，且当前绑定共享代理节点' : ''}。`,
        fix: card.regions?.note || '保持稳定合规网络环境并及时导出重要数据备份。',
      });
    }

    // Check verifyPhone country mismatch or phone account cap
    for (const l of incoming.filter((x) => x.rel === 'verifyPhone')) {
      const phone = nodes.get(l.from);
      if (phone?.country && unsupported.includes(phone.country)) {
        const phoneFact = findFact(card, (f) => f.id?.includes('phone') || f.field === 'D3');
        issues.push({
          account: acc.id,
          accountLabel: acc.label || acc.platform,
          factId: phoneFact?.id ?? `${acc.platform}.D1.region`,
          evidence: phoneFact?.evidence ?? 'official',
          level: 'may',
          text: `验证手机号归属地（${phone.country}）属于 ${card.name} 不支持地区，可能触发风控。`,
          fix: '留意换绑政策，避免用同一不支持地区手机号批量注册。',
        });
      }
    }
  }

  // 4. Phone account limit checks (limits.accountsPerPhone)
  for (const asset of assets.filter((a) => a.kind === 'phone')) {
    const linkedAccounts = (outgoingBySource.get(asset.id) ?? [])
      .filter((l) => l.rel === 'verifyPhone' || l.rel === 'loginPhone')
      .map((l) => nodes.get(l.to))
      .filter(Boolean);
    const byPlatform = new Map();
    for (const acc of linkedAccounts) {
      if (!byPlatform.has(acc.platform)) byPlatform.set(acc.platform, []);
      byPlatform.get(acc.platform).push(acc);
    }
    for (const [platform, list] of byPlatform.entries()) {
      const card = kb.get(platform);
      const maxPerPhone = card?.limits?.accountsPerPhone;
      if (typeof maxPerPhone === 'number' && list.length > maxPerPhone) {
        const limitFact = findFact(card, (f) => f.field === 'B1' || f.id?.includes('phone'));
        issues.push({
          account: list[0].id,
          accountLabel: `${asset.label} → ${card.name}`,
          factId: limitFact?.id ?? `${platform}.B1.accounts_per_phone`,
          evidence: limitFact?.evidence ?? 'official',
          level: 'will',
          text: `手机号「${asset.label}」在 ${card.name} 已关联 ${list.length} 个账号，超过平台上限（${maxPerPhone} 个）。`,
          fix: '停止继续用该号码注册新号，核查历史废弃号关联情况。',
        });
      }
    }
  }

  return {
    summary: {
      accountCount: accounts.length,
      activeAccountCount: accounts.filter((a) => a.status === 'active').length,
      assetCount: assets.length,
      linkCount: links.length,
      issueCount: issues.length,
      hubCount: hubs.length,
    },
    hubs,
    issues,
    simulate: (nodeId) => simulateNode(nodeId, nodes, outgoingBySource, incomingByTarget, backedAssetsByAccount),
    migrate: (assetId) => buildMigrationPlan(assetId, nodes, outgoingBySource),
  };
}

function simulateNode(startId, nodes, outgoingBySource, incomingByTarget, backedAssetsByAccount) {
  if (!nodes.has(startId)) {
    return { target: startId, lost: [], degraded: [], paymentDisrupted: [], safeCount: 0, steps: [] };
  }

  const downNodes = new Set([startId]);
  const queue = [startId];
  const degradedMap = new Map();
  const paymentMap = new Map();

  while (queue.length > 0) {
    const curr = queue.shift();

    // If an account goes down, any email/payChannel asset backed by it also goes down
    for (const backedAssetId of backedAssetsByAccount.get(curr) ?? []) {
      if (!downNodes.has(backedAssetId)) {
        downNodes.add(backedAssetId);
        queue.push(backedAssetId);
      }
    }

    for (const link of outgoingBySource.get(curr) ?? []) {
      const targetNode = nodes.get(link.to);
      if (!targetNode) continue;

      if (LOGIN_RELS.has(link.rel)) {
        const incoming = incomingByTarget.get(link.to) ?? [];
        const remainingLoginPaths = incoming.filter((l) => LOGIN_RELS.has(l.rel) && !downNodes.has(l.from));
        if (remainingLoginPaths.length === 0) {
          if (!downNodes.has(link.to)) {
            downNodes.add(link.to);
            queue.push(link.to);
          }
        } else {
          degradedMap.set(link.to, `${targetNode.title} 失去登录路「${link.rel}」，还剩 ${remainingLoginPaths.length} 条入口`);
        }
      } else if (link.rel === 'pays') {
        paymentMap.set(link.to, `${targetNode.title} 付款链路中断（${link.from} 失效）`);
        if (targetNode.nodeType === 'asset' && targetNode.kind === 'payChannel' && !downNodes.has(link.to)) {
          downNodes.add(link.to);
          queue.push(link.to);
        }
      } else if (link.rel === 'device' && targetNode.kind === 'authenticator') {
        if (!downNodes.has(link.to)) {
          downNodes.add(link.to);
          queue.push(link.to);
        }
      } else if (link.rel === 'twofa' || link.rel === 'recover' || link.rel === 'network' || link.rel === 'verifyPhone') {
        degradedMap.set(link.to, `${targetNode.title} 受影响（依赖 ${link.rel}）`);
      }
    }
  }

  const lost = [];
  for (const id of downNodes) {
    if (id === startId) continue;
    const node = nodes.get(id);
    if (node?.nodeType === 'account') lost.push({ id, title: node.title });
    degradedMap.delete(id);
  }

  const degraded = Array.from(degradedMap.entries()).map(([id, reason]) => ({ id, reason }));
  const paymentDisrupted = Array.from(paymentMap.entries())
    .filter(([id]) => !downNodes.has(id) && nodes.get(id)?.nodeType === 'account')
    .map(([id, reason]) => ({ id, reason }));

  const activeAccountTotal = Array.from(nodes.values()).filter((n) => n.nodeType === 'account' && n.id !== startId).length;
  const affectedAccounts = new Set([...lost.map((x) => x.id), ...degraded.filter((x) => nodes.get(x.id)?.nodeType === 'account').map((x) => x.id)]);

  return {
    target: nodes.get(startId)?.title ?? startId,
    lost,
    degraded,
    paymentDisrupted,
    safeCount: Math.max(0, activeAccountTotal - affectedAccounts.size),
  };
}

function buildMigrationPlan(assetId, nodes, outgoingBySource) {
  const asset = nodes.get(assetId);
  const outgoing = outgoingBySource.get(assetId) ?? [];
  const steps = outgoing.map((l) => {
    const target = nodes.get(l.to);
    const priority = LOGIN_RELS.has(l.rel) || l.rel === 'twofa' ? 'high' : 'normal';
    return {
      priority,
      targetId: l.to,
      targetTitle: target?.title ?? l.to,
      rel: l.rel,
      action: `在「${target?.title ?? l.to}」中解绑或替换 ${asset?.label ?? assetId}（关系：${l.rel}）`,
    };
  });
  steps.sort((a, b) => (a.priority === b.priority ? 0 : a.priority === 'high' ? -1 : 1));
  return { asset: asset?.title ?? assetId, totalSteps: steps.length, steps };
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
  const profilePath = process.argv[2] || path.resolve(import.meta.dirname, '../schema/lifeline-profile.example.json');
  const simTarget = process.argv[3];
  const kbDir = path.resolve(import.meta.dirname, '../knowledge-pack');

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
