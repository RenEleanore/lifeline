const LOGIN_RELS = new Set(['loginVia', 'loginEmail', 'loginPhone']);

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
export function analyze(profile, kb, { includeHubs = true } = {}) {
  const nodes = buildNodeMap(profile);
  const accounts = profile.accounts ?? [];
  const assets = profile.assets ?? [];
  const links = profile.links ?? [];

  const issues = [];
  const hubs = [];
  const homeCountry = profile.owner?.home ?? null;

  const graph = dependencyGraph(profile);
  const { incomingByTarget, outgoingBySource } = graph;
  const simulate = picks => summarizeLoss(picks, nodes, graph);

  // 2. Hub & Single-Point-of-Failure detection
  for (const [id, node] of includeHubs ? nodes : []) {
    const sim = simulate([id]);
    const affectedCount = new Set([...sim.lost, ...sim.degraded, ...sim.paymentDisrupted].map(item => item.id)).size;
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
    const recoverLinks = incoming.filter(l => ['recover', 'twofa'].includes(l.rel));
    const card = kb.get(acc.platform);

    const paths = loginPathsFor(loginLinks);
    const pathCount = paths.length + Number(acc.loginMethod === 'password');
    if (pathCount <= 1 && !recoverLinks.length) {
      const lostLoginFact = findFact(card, (f) => f.id?.includes('login') || f.field === 'A3' || f.field === 'F1');
      issues.push({
        account: acc.id,
        accountLabel: acc.label || acc.platform,
        factId: lostLoginFact?.id ?? 'graph.single_point_login',
        rule: 'graph.single_point_login',
        evidence: lostLoginFact?.evidence ?? 'graph-analysis',
        level: 'will',
        text: `只有 ${pathCount} 条登录路且未登记备用找回方式，唯一入口失效就会失去账号访问权。`,
        fix: '补充备用邮箱/备用码或登记第二条登录入口。',
      });
    }

    // Check banned email reuse against KB facts
    if (acc.login && bannedLoginsByPlatform.get(acc.platform)?.has(acc.login)) {
      const reuseFact = findFact(card, f => f.machine?.forbidReuseBannedEmail)
        || findFact(card, f => f.field === 'F5');
      issues.push({
        account: acc.id,
        accountLabel: acc.label || acc.platform,
        factId: reuseFact?.id ?? `${acc.platform}.banned_reuse`,
        rule: 'graph.banned_reuse',
        evidence: reuseFact?.evidence ?? 'community',
        level: reuseFact?.level === 'impossible' ? 'impossible' : 'will',
        text: `与同平台已封禁账号共用登录标识，存在明确封禁或无法重注册冲突。`,
        fix: reuseFact?.a ?? '请核对是否误填档案；被违规停用的邮箱切勿直接重开新号。',
      });
    }

    // Check region & home country against platform unsupported regions
    const unsupported = card?.regions?.unsupported ?? [];
    const shared = incoming.some(l => l.rel === 'network' && nodes.get(l.from)?.shared === true);
    const push = (rule, level, text, fix, fact) => issues.push({ account: acc.id, accountLabel: acc.label || acc.platform,
      rule, factId: fact?.id || rule, evidence: fact?.evidence || 'graph-analysis', level, text, fix });
    if (shared) push('graph.shared_network', 'may', '使用了共享代理节点，出口可能受其他用户影响。', '核对平台地区政策，优先使用稳定合规的线路。', findFact(card, f => f.field === 'D4'));
    if (['google', 'apple', 'openai', 'anthropic', 'github', 'notion'].includes(acc.platform)) {
      const exportedOn = acc.backup?.exportedOn;
      const days = Math.floor((Date.now() - Date.parse(exportedOn)) / 86400000);
      if (!exportedOn || days > 60) push('graph.backup', 'may', !exportedOn ? '从没备份过数据' : `${days} 天没备份了`, '去平台设置导出数据后登记备份日期。', findFact(card, f => f.field === 'H1'));
    }
    const checkedPayment = new Set();
    const payments = incoming.filter(l => l.rel === 'pays').map(l => [l.from, acc.platform]);
    for (const [id, platform] of payments) {
      if (checkedPayment.has(id)) continue;
      checkedPayment.add(id);
      const source = nodes.get(id);
      const fact = findFact(kb.get(platform), f => f.machine?.acceptVirtualCard === false);
      if ((source?.type === 'virtual' || source?.attrs?.kind === '虚拟卡') && fact) {
        push('graph.virtual_card', 'impossible', `「${source.label}」为虚拟卡，${kb.get(platform).name} 不接受虚拟卡付款。`, '核对付款记录并更换受支持的付款方式。', fact);
      }
      if (source?.kind === 'payChannel') {
        for (const l of incomingByTarget.get(id) ?? []) if (l.rel === 'pays') payments.push([l.from, source.platform || platform]);
      }
    }
    if (homeCountry && unsupported.includes(homeCountry)) {
      const regionFact = findFact(card, (f) => f.id?.includes('region') || f.field === 'D1');
      issues.push({
        account: acc.id,
        accountLabel: acc.label || acc.platform,
        factId: regionFact?.id ?? `${acc.platform}.D1.region`,
        rule: 'graph.region',
        evidence: regionFact?.evidence ?? 'official',
        level: card?.strictness?.level >= 4 ? 'will' : 'may',
        text: `常驻地区（${homeCountry}）不在 ${card.name} 支持名单内。`,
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
    const linkedAccounts = [...new Set((outgoingBySource.get(asset.id) ?? [])
      .filter((l) => l.rel === 'verifyPhone' || l.rel === 'loginPhone')
      .map(l => nodes.get(l.to)))].filter(n => n?.nodeType === 'account');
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
    simulate: nodeId => simulate([nodeId]),
    migrate: assetId => migrationPlan(assetId, nodes, outgoingBySource, kb),
  };
}

const PAY_MEDIATORS = new Set(['google', 'apple', 'alipay', 'wechat', 'paypal']);
const migrationFields = { email: 'canChangeEmail', phone: 'canChangePhone' };

function loginPathsFor(links) {
  const paths = new Map();
  links.filter(l => LOGIN_RELS.has(l.rel)).forEach((l, i) => {
    const key = l.group || i;
    if (!paths.has(key)) paths.set(key, []);
    paths.get(key).push(l.from);
  });
  return [...paths.values()];
}

export function dependencyGraph(profile) {
  const incomingByTarget = new Map(), outgoingBySource = new Map();
  const ids = new Set([...(profile.accounts || []), ...(profile.assets || [])].map(n => n.id));
  const links = [], seen = new Set();
  const add = link => {
    if (!ids.has(link.from) || !ids.has(link.to)) return;
    const key = JSON.stringify([link.from, link.to, link.rel, link.group]);
    if (seen.has(key)) return;
    seen.add(key);
    links.push(link);
    if (!incomingByTarget.has(link.to)) incomingByTarget.set(link.to, []);
    if (!outgoingBySource.has(link.from)) outgoingBySource.set(link.from, []);
    incomingByTarget.get(link.to).push(link);
    outgoingBySource.get(link.from).push(link);
  };
  (profile.links || []).forEach(add);
  for (const asset of profile.assets || []) {
    if (asset.account) add({ from: asset.account, to: asset.id, rel: 'host' });
    if (asset.device) add({ from: asset.device, to: asset.id, rel: 'device' });
  }
  for (const acc of profile.accounts || []) {
    if (acc.plan?.via && !(incomingByTarget.get(acc.id) || []).some(l => l.rel === 'pays')) add({ from: acc.plan.via, to: acc.id, rel: 'pays' });
  }
  return { links, incomingByTarget, outgoingBySource };
}

export function traceLoss(profile, picks, graph = dependencyGraph(profile)) {
  const { incomingByTarget: incoming, outgoingBySource: outgoing } = graph;
  const nodes = buildNodeMap(profile);
  const targets = new Set(picks.filter(id => nodes.has(id)));
  const down = new Set(targets), lost = new Map(), payment = new Map(), degraded = new Map();
  const paths = new Map((profile.accounts || []).map(acc => [acc.id, loginPathsFor(incoming.get(acc.id) || [])]));
  const active = node => node.nodeType === 'asset' || !node.status || node.status === 'active' || node.status === 'unsure';
  const pending = [...targets];
  const cut = id => { if (!down.has(id)) { down.add(id); pending.push(id); } };
  for (let i = 0; i < pending.length; i++) {
    const id = pending[i];
    for (const link of outgoing.get(id) || []) {
      const node = nodes.get(link.to);
      if (!active(node)) continue;
      if (link.rel === 'host' || (link.rel === 'device' && node.nodeType === 'asset')) cut(node.id);
      if (node.nodeType === 'account' && LOGIN_RELS.has(link.rel) && !down.has(node.id)) {
        const routes = paths.get(node.id);
        if (node.loginMethod !== 'password' && routes.length && routes.every(path => path.some(ref => down.has(ref)))) {
          lost.set(node.id, link);
          cut(node.id);
        } else degraded.set(node.id, link);
      }
      if (['twofa', 'recover', 'network', 'verifyPhone', 'device'].includes(link.rel) && node.nodeType === 'account') degraded.set(node.id, link);
    }
  }
  const payBroken = new Set(down);
  const payQueue = [...payBroken];
  for (let i = 0; i < payQueue.length; i++) {
    for (const link of outgoing.get(payQueue[i]) || []) {
      if (link.rel !== 'pays') continue;
      const node = nodes.get(link.to);
      if (!active(node)) continue;
      if (node.nodeType === 'account' && !down.has(node.id)) payment.set(node.id, link);
      if ((node.kind === 'payChannel' || PAY_MEDIATORS.has(node.platform)) && !payBroken.has(node.id)) {
        payBroken.add(node.id);
        payQueue.push(node.id);
      }
    }
  }
  for (const id of down) degraded.delete(id);
  return { targets, down, lost, payment, degraded };
}

function summarizeLoss(picks, nodes, graph) {
  const profile = { accounts: [], assets: [] };
  for (const node of nodes.values()) profile[node.nodeType === 'account' ? 'accounts' : 'assets'].push(node);
  const { targets, lost, degraded, payment } = traceLoss(profile, picks, graph);
  const impacted = new Set([...targets, ...lost.keys(), ...degraded.keys(), ...payment.keys()]);
  return {
    target: picks.map(id => nodes.get(id)?.title ?? id).join(' + '),
    lost: [...lost.keys()].map(id => ({ id, title: nodes.get(id).title })),
    degraded: [...degraded].map(([id, l]) => ({ id, reason: `${nodes.get(id).title} 受影响（依赖 ${l.rel}）` })),
    paymentDisrupted: [...payment].map(([id, l]) => ({ id, reason: `${nodes.get(id).title} 付款链路中断（${l.from} 失效）` })),
    safeCount: [...nodes.values()].filter(n => n.nodeType === 'account' && (!n.status || n.status === 'active') && !impacted.has(n.id)).length,
  };
}

function migrationPlan(assetId, nodes, outgoing, kb) {
  const asset = nodes.get(assetId);
  const sources = [assetId];
  for (const l of outgoing.get(assetId) || []) if (l.rel === 'host') sources.push(l.to);
  const steps = sources.flatMap(source => (outgoing.get(source) || []).filter(l => l.rel !== 'host').map(l => {
    const target = nodes.get(l.to);
    const sourceNode = nodes.get(source);
    const field = migrationFields[sourceNode?.kind];
    const relevant = LOGIN_RELS.has(l.rel) || ['verifyPhone', 'recover', 'twofa'].includes(l.rel);
    const fact = relevant && field && findFact(kb.get(target?.platform), f => f.machine?.[field] === false);
    const blocked = Boolean(fact);
    return { priority: blocked ? 'blocked' : LOGIN_RELS.has(l.rel) || l.rel === 'twofa' ? 'high' : 'normal',
      blocked, factId: fact?.id, sourceId: source, targetId: l.to, targetTitle: target?.title ?? l.to, rel: l.rel,
      action: blocked ? `无法直接换绑${field === 'canChangeEmail' ? '邮箱' : '手机号'}，请先准备备用登录方式或迁移数据。`
        : `在「${target?.title ?? l.to}」中解绑或替换 ${sourceNode?.label ?? source}（关系：${l.rel}）` };
  }));
  const order = ['blocked', 'high', 'normal'];
  steps.sort((a, b) => order.indexOf(a.priority) - order.indexOf(b.priority));
  return { asset: asset?.title ?? assetId, totalSteps: steps.length, steps };
}
