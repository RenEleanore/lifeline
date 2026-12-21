const LOGIN_RELS = new Set(['loginVia', 'loginEmail', 'loginPhone']);
const UNAVAILABLE = new Set(['banned', 'closed', 'deleted', 'archived', 'retired', 'inactive', 'unavailable', 'failed']);
const LOGIN_FACTORS = new Set([...LOGIN_RELS, 'verifyPhone', 'twofa', 'device']);
const RECOVERY_RELS = new Set(['recover', 'twofa', 'device']);
const UNVERIFIED = new Set(['unknown', 'unverified', 'unconfirmed', 'pending', 'pendingCheck', 'needsReview', 'needs_review', 'unsure', '未核对', '待核实']);

export function ruleEvidence(card, fact, now = Date.now()) {
  if (fact?.withdrawn || fact?.disputed) return 'unknown';
  if (fact?.evidence === 'rumor') return 'rumor';
  if (!fact || !['official', 'tested'].includes(fact.evidence) || fact.conflict ||
      !fact.sources?.some(source => /^https?:\/\//i.test(source.url || ''))) return 'unknown';
  const verified = Date.parse(fact.verifiedAt);
  const maxDays = Object.keys(fact.machine ?? {}).length || fact.level !== 'info' || /^[A-F]/.test(fact.field) ? 30 : 90;
  const expires = Date.parse(fact.expiresAt ?? card?.expiresAt);
  if (!Number.isFinite(verified) || verified > now || now - verified >= maxDays * 86400000 || expires <= now ||
      ((fact.expiresAt ?? card?.expiresAt) != null && !Number.isFinite(expires))) return 'unknown';
  return fact.evidence;
}

function usableRule(card, fact) {
  return ['official', 'tested'].includes(ruleEvidence(card, fact));
}

export function machineFact(card, key) {
  const candidates = (card?.facts ?? []).filter(fact => Object.hasOwn(fact.machine ?? {}, key));
  const supported = candidates.filter(fact => usableRule(card, fact));
  return supported.every(fact => JSON.stringify(fact.machine[key]) === JSON.stringify(supported[0].machine[key]))
    ? supported[0] : undefined;
}

export const linkKey = ({ from, to, rel, group }) => JSON.stringify([from, to, rel, group ?? null]);

export function loginPathGroups(account, links) {
  const groups = new Map();
  const paths = [];
  const ambiguous = links.some(link => link.group == null && (link.rel === 'twofa' || link.required === true && LOGIN_FACTORS.has(link.rel)));
  for (const link of links) {
    if (link.group == null) {
      if (LOGIN_RELS.has(link.rel)) paths.push({ group: null, links: [link], uncertain: ambiguous });
    } else if (!['recover', 'pays', 'network', 'host', 'notify', 'register'].includes(link.rel)) {
      if (!groups.has(link.group)) groups.set(link.group, []);
      groups.get(link.group).push(link);
    }
  }
  for (const [group, members] of groups) paths.push({ group, links: members, uncertain: false });
  if (account.loginMethod === 'password' && !groups.size) paths.push({ group: null, links: [], uncertain: ambiguous });
  return paths;
}

function unavailable(node) {
  return UNAVAILABLE.has(node?.status) || UNAVAILABLE.has(node?.availability) ||
    node?.available === false || node?.attrs?.retired === true;
}

function unknownCondition(link, node) {
  return !node || link.pendingCheck === true || link.confirmed === false || node.confirmed === false ||
    [link.status, link.verification, link.confirmation, link.evidence, node.status, node.availability].some(value => UNVERIFIED.has(value));
}

function pathStates(paths, down, nodes) {
  return paths.map(({ group, links, uncertain }) => ({
    group,
    conditions: links.map(link => link.from),
    status: links.some(link => down.has(link.from) || unavailable(nodes.get(link.from))) ? 'down'
      : uncertain || links.some(link => !LOGIN_FACTORS.has(link.rel) || unknownCondition(link, nodes.get(link.from))) ? 'unverified' : 'available',
  }));
}

function confirmPaths(paths, nodes, incoming, down) {
  const requirements = new Map();
  const available = new Set();
  const queue = [];
  const offer = (id, dependencies) => {
    const needed = new Set(dependencies);
    if (!needed.size) {
      if (!available.has(id)) { available.add(id); queue.push(id); }
      return;
    }
    for (const source of needed) {
      if (!requirements.has(source)) requirements.set(source, []);
      requirements.get(source).push({ id, needed });
    }
  };
  const states = new Map();
  for (const [id, node] of nodes) {
    if (node.nodeType === 'account') {
      const routes = pathStates(paths.get(id), down, nodes);
      states.set(id, routes);
      if (!down.has(id) && !unavailable(node)) {
        for (const route of routes) if (route.status === 'available') offer(id, route.conditions);
      }
    } else if (!down.has(id) && !unavailable(node) && !unknownCondition({}, node)) {
      const hosts = (incoming.get(id) ?? []).filter(link => ['host', 'device'].includes(link.rel));
      if (hosts.every(link => !unknownCondition(link, nodes.get(link.from)))) offer(id, hosts.map(link => link.from));
    }
  }
  for (let i = 0; i < queue.length; i++) {
    for (const { id, needed } of requirements.get(queue[i]) ?? []) {
      needed.delete(queue[i]);
      if (!needed.size) offer(id, []);
    }
  }
  for (const routes of states.values()) for (const route of routes) {
    if (route.status === 'available' && !route.conditions.every(id => available.has(id))) route.status = 'unverified';
  }
  return Object.fromEntries(states);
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
  const backupReminders = [];
  const knownPaths = new Map(accounts.map(acc => [acc.id, loginPathGroups(acc, incomingByTarget.get(acc.id) ?? [])]));
  const baseline = confirmPaths(knownPaths, nodes, incomingByTarget, new Set());
  const simulate = picks => summarizeLoss(Array.isArray(picks) ? picks : [picks], profile, nodes, graph);

  // 2. Hub & Single-Point-of-Failure detection
  for (const [id, node] of includeHubs ? nodes : []) {
    const sim = simulate([id]);
    const affectedCount = new Set([...sim.lost, ...sim.recoverable, ...sim.degraded, ...sim.paymentDisrupted].map(item => item.id)).size;
    if (affectedCount >= 2) {
      hubs.push({
        id,
        title: node.title,
        lostCount: sim.lost.length,
        recoverableCount: sim.recoverable.length,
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
    const recoverLinks = incoming.filter(l => l.group == null && RECOVERY_RELS.has(l.rel));
    const card = kb.get(acc.platform);
    const paths = baseline[acc.id];
    const pathCount = paths.filter(path => path.status === 'available').length;
    if (paths.some(path => path.status === 'unverified') || !paths.length) {
      issues.push({ account: acc.id, accountLabel: acc.label || acc.platform, factId: 'graph.unverified_login',
        rule: 'graph.unverified_login', evidence: 'graph-analysis', level: 'may',
        text: '登录条件待核实，需确认哪些条件必须同时满足。', fix: '按实际登录过程核对并登记完整条件组。' });
    } else if (pathCount <= 1 && !recoverLinks.length) {
      const lostLoginFact = findFact(card, (f) => f.id?.includes('login') || f.field === 'A3' || f.field === 'F1');
      issues.push({
        account: acc.id,
        accountLabel: acc.label || acc.platform,
        factId: lostLoginFact?.id ?? 'graph.single_point_login',
        rule: 'graph.single_point_login',
        evidence: lostLoginFact ? ruleEvidence(card, lostLoginFact) : 'graph-analysis',
        level: 'will',
        text: `只有 ${pathCount} 条登录路且未登记备用找回方式，唯一入口失效就会失去账号访问权。`,
        fix: '补充备用邮箱/备用码或登记第二条登录入口。',
      });
    }

    if ((acc.plan?.type === 'paid' || ['openai', 'anthropic', 'cursor', 'github', 'google'].includes(acc.platform)) && !acc.backup?.exportedOn) {
      backupReminders.push({ account: acc.id, accountLabel: acc.label || acc.platform });
    }

    // Check banned email reuse against KB facts
    if (acc.login && bannedLoginsByPlatform.get(acc.platform)?.has(acc.login)) {
      const confirmed = machineFact(card, 'forbidReuseBannedEmail')?.machine.forbidReuseBannedEmail === true;
      const reuseFact = machineFact(card, 'forbidReuseBannedEmail') ?? findFact(card, f => f.field === 'F5');
      issues.push({
        account: acc.id,
        accountLabel: acc.label || acc.platform,
        factId: reuseFact?.id ?? `${acc.platform}.banned_reuse`,
        rule: 'graph.banned_reuse',
        evidence: ruleEvidence(card, reuseFact),
        level: confirmed ? 'impossible' : 'may',
        text: confirmed ? '与同平台已封禁账号共用登录标识，知识包规则标记为不可重注册。' : '与同平台已封禁账号共用登录标识，平台规则待核实。',
        fix: (confirmed && reuseFact?.a) || '请核对档案与平台现行条款。',
      });
    }

    // Check region & home country against platform unsupported regions
    const regionRule = machineFact(card, 'unsupportedCountries');
    const unsupported = regionRule?.machine.unsupportedCountries ?? card?.regions?.unsupported ?? [];
    const shared = incoming.some(l => l.rel === 'network' && nodes.get(l.from)?.shared === true);
    const push = (rule, level, text, fix, fact, ruleCard = card) => issues.push({ account: acc.id, accountLabel: acc.label || acc.platform,
      rule, factId: fact?.id || rule, evidence: fact ? ruleEvidence(ruleCard, fact) : 'graph-analysis', level, text, fix });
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
      const payCard = kb.get(platform === 'google' ? 'google-play' : platform);
      const checked = machineFact(payCard, 'acceptVirtualCard');
      const fact = checked ?? findFact(payCard, f => f.machine?.acceptVirtualCard === false);
      if (source?.kind === 'card' && (source.type === 'virtual' || /虚拟/.test(source.attrs?.kind || source.label || '')) && fact?.machine.acceptVirtualCard === false) {
        push('graph.virtual_card', checked ? 'impossible' : 'may', checked
          ? `「${source.label}」为虚拟卡，${payCard.name} 的规则不接受虚拟卡付款。`
          : `「${source.label}」为虚拟卡，${payCard.name} 是否接受待核实。`,
        '核对付款记录并更换受支持的付款方式。', fact, payCard);
      }
      if (source?.kind === 'payChannel') {
        for (const l of incomingByTarget.get(id) ?? []) if (l.rel === 'pays') payments.push([l.from, source.platform || platform]);
      }
    }
    if (homeCountry && unsupported.includes(homeCountry)) {
      const regionFact = regionRule ?? findFact(card, f => f.field === 'D1');
      issues.push({
        account: acc.id,
        accountLabel: acc.label || acc.platform,
        factId: regionFact?.id ?? `${acc.platform}.D1.region`,
        rule: 'graph.region',
        evidence: ruleEvidence(card, regionFact),
        level: regionRule && card.strictness?.level >= 4 ? 'will' : 'may',
        text: regionRule ? `常驻地区（${homeCountry}）不在 ${card.name} 支持名单内。` : `常驻地区（${homeCountry}）的 ${card.name} 支持情况待核实。`,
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
          evidence: ruleEvidence(card, regionRule ?? phoneFact),
          level: 'may',
          text: regionRule ? `验证手机号归属地（${phone.country}）属于 ${card.name} 不支持地区，可能触发风控。` : `验证手机号归属地（${phone.country}）是否适用 ${card.name} 的规则待核实。`,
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
      const confirmedLimit = machineFact(card, 'accountsPerPhone');
      const maxPerPhone = confirmedLimit?.machine.accountsPerPhone ?? card?.limits?.accountsPerPhone;
      if (typeof maxPerPhone === 'number' && list.length > maxPerPhone) {
        const limitFact = findFact(card, (f) => f.field === 'B1' || f.id?.includes('phone'));
        issues.push({
          account: list[0].id,
          accountLabel: `${asset.label} → ${card.name}`,
          factId: limitFact?.id ?? `${platform}.B1.accounts_per_phone`,
          evidence: ruleEvidence(card, confirmedLimit ?? limitFact),
          level: confirmedLimit ? 'will' : 'may',
          text: `手机号「${asset.label}」在 ${card.name} 已关联 ${list.length} 个账号，${confirmedLimit ? `超过平台上限（${maxPerPhone} 个）` : '号码关联上限待核实'}。`,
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
    simulate,
    migrate: assetId => migrationPlan(assetId, nodes, outgoingBySource, kb, simulate(assetId)),
  };
}

const PAY_MEDIATORS = new Set(['google', 'apple', 'alipay', 'wechat', 'paypal']);
const migrationFields = { email: 'canChangeEmail', phone: 'canChangePhone' };

export function dependencyGraph(profile) {
  const incomingByTarget = new Map(), outgoingBySource = new Map();
  const ids = new Set([...(profile.accounts || []), ...(profile.assets || [])].map(n => n.id));
  const links = [], seen = new Set();
  const add = link => {
    if (!ids.has(link.to) || !ids.has(link.from) && link.group == null) return;
    const key = linkKey(link);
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
  const paths = new Map((profile.accounts || []).map(acc => [acc.id, loginPathGroups(acc, incoming.get(acc.id) || [])]));
  const active = node => !unavailable(node);
  const pending = [...targets];
  const cut = id => { if (!down.has(id)) { down.add(id); pending.push(id); } };
  for (let i = 0; i < pending.length; i++) {
    const id = pending[i];
    for (const link of outgoing.get(id) || []) {
      const node = nodes.get(link.to);
      if (!active(node)) continue;
      if (link.rel === 'host' || (link.rel === 'device' && node.nodeType === 'asset')) cut(node.id);
      if (node.nodeType === 'account' && !down.has(node.id) && paths.get(node.id).some(path => path.links.includes(link))) {
        const routes = pathStates(paths.get(node.id), down, nodes);
        if (routes.every(path => path.status === 'down')) {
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
  const loginPaths = confirmPaths(paths, nodes, incoming, down);
  const recoveries = new Map([...lost.keys()].map(id => [id, (incoming.get(id) ?? []).filter(link => {
    const source = nodes.get(link.from);
    return link.group == null && RECOVERY_RELS.has(link.rel) && !down.has(link.from) && !unavailable(source) &&
      (link.rel !== 'twofa' || source?.kind === 'recoveryCodes') && !unknownCondition(link, source);
  })]));
  return { targets, down, lost, payment, degraded, loginPaths, recoveries };
}

function summarizeLoss(picks, profile, nodes, graph) {
  const { targets, lost, degraded, payment, loginPaths, recoveries } = traceLoss(profile, picks, graph);
  const impacted = new Set([...targets, ...lost.keys(), ...degraded.keys(), ...payment.keys()]);
  const unverified = (profile.accounts ?? []).filter(acc => !targets.has(acc.id) && !lost.has(acc.id) && !unavailable(acc) &&
    !loginPaths[acc.id].some(path => path.status === 'available'));
  for (const acc of unverified) impacted.add(acc.id);
  return {
    target: picks.map(id => nodes.get(id)?.title ?? id).join(' + '),
    lost: [...lost.keys()].filter(id => !recoveries.get(id).length).map(id => ({ id, title: nodes.get(id).title })),
    recoverable: [...lost.keys()].filter(id => recoveries.get(id).length).map(id => ({
      id, title: nodes.get(id).title, via: [...new Set(recoveries.get(id).map(link => nodes.get(link.from).title))],
    })),
    loginPaths,
    unverified: unverified.map(({ id }) => ({ id, title: nodes.get(id).title })),
    degraded: [...degraded].map(([id, l]) => ({ id, reason: `${nodes.get(id).title} 受影响（依赖 ${l.rel}）` })),
    paymentDisrupted: [...payment].map(([id, l]) => ({ id, reason: `${nodes.get(id).title} 付款链路中断（${l.from} 失效）` })),
    safeCount: [...nodes.values()].filter(n => n.nodeType === 'account' && (!n.status || n.status === 'active') && !impacted.has(n.id)).length,
  };
}

function migrationPlan(assetId, nodes, outgoing, kb, impact) {
  const asset = nodes.get(assetId);
  const sources = [assetId];
  for (const l of outgoing.get(assetId) || []) if (l.rel === 'host') sources.push(l.to);
  const steps = sources.flatMap(source => (outgoing.get(source) || []).filter(l => l.rel !== 'host').map(l => {
    const target = nodes.get(l.to);
    const sourceNode = nodes.get(source);
    const field = migrationFields[sourceNode?.kind];
    const relevant = LOGIN_FACTORS.has(l.rel) || l.rel === 'recover';
    const card = kb.get(target?.platform);
    const checked = relevant && field && machineFact(card, field);
    const fact = relevant && field && findFact(card, f => Object.hasOwn(f.machine ?? {}, field));
    const blocked = checked?.machine[field] === false;
    const review = !blocked && Boolean(fact) && (fact.conflict || checked?.machine[field] !== true);
    const evidence = ruleEvidence(card, blocked ? checked : fact);
    const losesLogin = [...impact.lost, ...impact.recoverable].some(item => item.id === l.to);
    const noun = field === 'canChangeEmail' ? '邮箱' : '手机号';
    return { priority: blocked ? 'blocked' : review ? 'review' : losesLogin || LOGIN_RELS.has(l.rel) || l.rel === 'twofa' ? 'high' : 'normal',
      blocked, evidence, factId: (blocked ? checked : fact)?.id, sourceId: source, targetId: l.to, targetTitle: target?.title ?? l.to, rel: l.rel,
      action: blocked ? `无法直接换绑${noun}，请先准备备用登录方式或迁移数据。（${target?.title ?? l.to} 的规则不支持直接换绑${noun}）`
        : review ? `「${target?.title ?? l.to}」能否直接换绑${noun}待核实，保留旧入口，核实后再操作。`
          : `在「${target?.title ?? l.to}」中解绑或替换 ${sourceNode?.label ?? source}（关系：${l.rel}）` };
  }));
  const order = ['blocked', 'review', 'high', 'normal'];
  steps.sort((a, b) => order.indexOf(a.priority) - order.indexOf(b.priority));
  return { asset: asset?.title ?? assetId, totalSteps: steps.length, blockedCount: steps.filter(step => step.blocked).length, steps };
}
