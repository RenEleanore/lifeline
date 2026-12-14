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
  const backupReminders = [];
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
    const outgoing = outgoingBySource.get(acc.id) ?? [];
    const loginLinks = incoming.filter((l) => LOGIN_RELS.has(l.rel));
    const recoverLinks = incoming.filter((l) => l.rel === 'recover');
    const twofaLinks = incoming.filter((l) => l.rel === 'twofa');
    const verifyPhoneLinks = incoming.filter((l) => l.rel === 'verifyPhone');
    const card = kb.get(acc.platform);

    const isRootProvider =
      outgoing.some((l) => l.rel === 'loginVia') ||
      (backedAssetsByAccount.get(acc.id)?.length ?? 0) > 0 ||
      new Set(['google', 'apple', 'microsoft', 'qq', 'netease']).has(acc.platform);
    const hasOwnRecovery = recoverLinks.length > 0 || twofaLinks.length > 0 || (isRootProvider && verifyPhoneLinks.length > 0);

    if (loginLinks.length === 1 && recoverLinks.length === 0) {
      const lostLoginFact = findFact(card, (f) => f.id?.includes('login') || f.field === 'A3' || f.field === 'F1');
      issues.push({
        account: acc.id,
        accountLabel: acc.label || acc.platform,
        factId: lostLoginFact?.id ?? 'graph.single_point_login',
        evidence: lostLoginFact?.evidence ?? 'graph-analysis',
        level: 'will',
        text: `只有 1 条登录路且未登记备用找回方式，唯一入口失效就会失去账号访问权。`,
        fix: '补充备用邮箱/备用码或登记第二条登录入口。',
      });
    } else if (loginLinks.length === 0 && !hasOwnRecovery) {
      const lostLoginFact = findFact(card, (f) => f.id?.includes('login') || f.field === 'A3' || f.field === 'F1');
      issues.push({
        account: acc.id,
        accountLabel: acc.label || acc.platform,
        factId: lostLoginFact?.id ?? 'graph.missing_recovery',
        evidence: lostLoginFact?.evidence ?? 'graph-analysis',
        level: isRootProvider ? 'will' : 'may',
        text: isRootProvider
          ? '自管主账号尚未登记备用找回邮箱/手机号或 2FA，密码或设备丢失时难救回。'
          : '尚未登记登录入口与备用找回方式，请补充依赖关系。',
        fix: '补充备用邮箱、备用手机号或 2FA 验证器。',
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
    const netLinks = incoming.filter((l) => l.rel === 'network').map((l) => nodes.get(l.from)).filter(Boolean);
    const sharedNets = netLinks.filter((n) => n.shared === true);
    if (homeCountry && unsupported.includes(homeCountry)) {
      const regionFact = findFact(card, (f) => f.id?.includes('region') || f.field === 'D1');
      issues.push({
        account: acc.id,
        accountLabel: acc.label || acc.platform,
        factId: regionFact?.id ?? `${acc.platform}.D1.region`,
        evidence: regionFact?.evidence ?? 'official',
        level: card?.strictness?.level >= 4 ? 'will' : 'may',
        text: `常驻地区（${homeCountry}）不在 ${card.name} 支持名单内${sharedNets.length ? '，且当前绑定共享代理节点' : ''}。`,
        fix: card.regions?.note || '保持稳定合规网络环境并及时导出重要数据备份。',
      });
    } else if (sharedNets.length > 0 && card && card.strictness?.level >= 3) {
      const netFact = findFact(card, (f) => f.field === 'D2' || f.id?.includes('ip') || f.id?.includes('proxy'));
      issues.push({
        account: acc.id,
        accountLabel: acc.label || acc.platform,
        factId: netFact?.id ?? `${acc.platform}.D2.shared_proxy`,
        evidence: netFact?.evidence ?? 'community',
        level: 'may',
        text: `当前绑定共享代理节点（${sharedNets.map((n) => n.label).join('、')}），多人共用 IP 易触发连坐风控或验证码。`,
        fix: '高敏账号尽量改用独享固定地区 IP，避免频繁切区。',
      });
    }

    // Check virtual card acceptance (machine.acceptVirtualCard === false)
    const payCheckCard = acc.platform === 'google' ? (kb.get('google-play') ?? card) : card;
    const rejectVirtualFact = findFact(payCheckCard, (f) => f.machine?.acceptVirtualCard === false);
    if (rejectVirtualFact) {
      for (const l of incoming.filter((x) => x.rel === 'pays')) {
        const payNode = nodes.get(l.from);
        if (payNode?.kind === 'card' && (payNode.type === 'virtual' || /虚拟/.test(payNode.label || ''))) {
          issues.push({
            account: acc.id,
            accountLabel: acc.label || acc.platform,
            factId: rejectVirtualFact.id,
            evidence: rejectVirtualFact.evidence ?? 'official',
            level: 'impossible',
            text: `记着用虚拟卡「${payNode.label}」付款，但 ${payCheckCard.name} 不接收虚拟卡。`,
            fix: rejectVirtualFact.a || '请核对付款卡，改用实体银行卡或正规商店代扣。',
          });
        }
      }
    }
    // Also check virtual card -> payChannel (e.g. Google Play)
    for (const l of incoming.filter((x) => x.rel === 'pays')) {
      const ch = nodes.get(l.from);
      if (ch?.kind === 'payChannel' && ch.platform) {
        const chCard = kb.get(ch.platform);
        const chReject = findFact(chCard, (f) => f.machine?.acceptVirtualCard === false);
        if (chReject) {
          for (const cl of incomingByTarget.get(ch.id) ?? []) {
            const cNode = nodes.get(cl.from);
            if (cl.rel === 'pays' && cNode?.kind === 'card' && (cNode.type === 'virtual' || /虚拟/.test(cNode.label || ''))) {
              issues.push({
                account: acc.id,
                accountLabel: `${acc.label || acc.platform} (${ch.label})`,
                factId: chReject.id,
                evidence: chReject.evidence ?? 'official',
                level: 'impossible',
                text: `记着用虚拟卡「${cNode.label}」给 ${ch.label} 付款，但 ${chCard.name} 不接收虚拟卡。`,
                fix: chReject.a || '请核对付款卡，改用实体银行卡。',
              });
            }
          }
        }
      }
    }

    // Check data backup freshness (kept separate from rule/risk issues)
    if (acc.plan?.type === 'paid' || new Set(['openai', 'anthropic', 'cursor', 'github', 'google']).has(acc.platform)) {
      if (!acc.backup?.exportedOn) {
        backupReminders.push({ account: acc.id, accountLabel: acc.label || acc.platform });
      }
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
    backupReminders,
    simulate: (nodeId) => simulateNode(nodeId, nodes, outgoingBySource, incomingByTarget, backedAssetsByAccount),
    migrate: (assetId) => buildMigrationPlan(assetId, nodes, outgoingBySource, kb),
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
  const recoverable = [];
  for (const id of downNodes) {
    if (id === startId) continue;
    const node = nodes.get(id);
    if (node?.nodeType === 'account') {
      const incoming = incomingByTarget.get(id) ?? [];
      const via = incoming
        .filter((l) => (l.rel === 'recover' || l.rel === 'twofa' || l.rel === 'device') && !downNodes.has(l.from))
        .map((l) => nodes.get(l.from)?.title ?? l.from);
      if (via.length > 0) {
        recoverable.push({ id, title: node.title, via: [...new Set(via)] });
      } else {
        lost.push({ id, title: node.title });
      }
    }
    degradedMap.delete(id);
  }

  const degraded = Array.from(degradedMap.entries()).map(([id, reason]) => ({ id, reason }));
  const paymentDisrupted = Array.from(paymentMap.entries())
    .filter(([id]) => !downNodes.has(id) && nodes.get(id)?.nodeType === 'account')
    .map(([id, reason]) => ({ id, reason }));

  const activeAccountTotal = Array.from(nodes.values()).filter((n) => n.nodeType === 'account' && n.id !== startId).length;
  const affectedAccounts = new Set([
    ...lost.map((x) => x.id),
    ...recoverable.map((x) => x.id),
    ...degraded.filter((x) => nodes.get(x.id)?.nodeType === 'account').map((x) => x.id),
  ]);

  return {
    target: nodes.get(startId)?.title ?? startId,
    lost,
    recoverable,
    degraded,
    paymentDisrupted,
    safeCount: Math.max(0, activeAccountTotal - affectedAccounts.size),
  };
}

function buildMigrationPlan(assetId, nodes, outgoingBySource, kb = new Map()) {
  const asset = nodes.get(assetId);
  const outgoing = outgoingBySource.get(assetId) ?? [];
  const steps = outgoing.map((l) => {
    const target = nodes.get(l.to);
    const card = target?.platform ? kb.get(target.platform) : null;
    const isPhoneRel = asset?.kind === 'phone' || l.rel === 'verifyPhone' || l.rel === 'loginPhone';
    const isEmailRel = asset?.kind === 'email' || l.rel === 'loginEmail';
    const phoneBlocked = isPhoneRel && card?.facts?.some((f) => f.machine?.canChangePhone === false);
    const emailBlocked = isEmailRel && card?.facts?.some((f) => f.machine?.canChangeEmail === false);
    const blocked = Boolean(phoneBlocked || emailBlocked);
    const priority = blocked
      ? 'blocked'
      : LOGIN_RELS.has(l.rel) || l.rel === 'twofa'
        ? 'high'
        : 'normal';
    const action = blocked
      ? `⚠️ ${target?.title ?? l.to} 官方不支持直接换绑${phoneBlocked ? '手机号' : '邮箱'}（关系：${l.rel}）：请先添加其他备用登录方式，或导出数据后重开新号。`
      : `在「${target?.title ?? l.to}」中解绑或替换 ${asset?.label ?? assetId}（关系：${l.rel}）`;
    return {
      priority,
      blocked,
      targetId: l.to,
      targetTitle: target?.title ?? l.to,
      rel: l.rel,
      action,
    };
  });
  const rank = { blocked: 0, high: 1, normal: 2 };
  steps.sort((a, b) => (rank[a.priority] ?? 9) - (rank[b.priority] ?? 9));
  return { asset: asset?.title ?? assetId, totalSteps: steps.length, blockedCount: steps.filter((s) => s.blocked).length, steps };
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
  const subcommand = args.length === 3 && ['simulate', 'migrate'].includes(args[0]) ? args.shift() : null;
  const [profilePath = path.resolve(import.meta.dirname, '../schema/lifeline-profile.example.json'), simTarget] = args;
  const kbDir = path.resolve(import.meta.dirname, '../knowledge-pack');

  const profile = JSON.parse(readFileSync(profilePath, 'utf8'));
  const kb = loadKnowledgePack(kbDir);
  const report = analyze(profile, kb);

  const dates = Array.from(kb.values()).map((c) => c.verifiedAt).filter(Boolean).sort();
  const oldestDate = dates[0] || '未知';
  console.log(`=== Lifeline 确定性图谱推演报告 ===`);
  console.log(`已加载知识包：${kb.size} 个平台（规则核对日期：${oldestDate}，仅作排雷参考，请以官网最新条款为准）`);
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
  if (subcommand === 'migrate') {
    const plan = report.migrate(targetId);
    console.log(`\n[「${plan.asset}」换绑清单：${plan.totalSteps} 步，${plan.blockedCount} 项阻塞]`);
    for (const step of plan.steps) console.log(`- [${step.priority}] ${step.action}`);
  } else if (targetId) {
    const sim = report.simulate(targetId);
    console.log(`\n[假如「${sim.target}」出事推演]`);
    console.log(`- 彻底失联（无备用找回/设备） (${sim.lost.length}): ${sim.lost.map((x) => x.title).join('、') || '无'}`);
    console.log(`- 登录断开但可救回 (${sim.recoverable.length}): ${sim.recoverable.map((x) => `${x.title}（靠 ${x.via.join('、')}）`).join('；') || '无'}`);
    console.log(`- 降级/风控受影响 (${sim.degraded.length}): ${sim.degraded.map((x) => x.reason).join('；') || '无'}`);
    console.log(`- 付款中断 (${sim.paymentDisrupted.length}): ${sim.paymentDisrupted.map((x) => x.reason).join('；') || '无'}`);
  }
}
