import { AC_INIT, BS_INIT } from './defaults.mjs';
import { linkKey, loginPathGroups } from '../engine/core.mjs';

const PLAT_NAMES_01 = {
  google: 'Google',
  anthropic: 'Claude',
  openai: 'ChatGPT',
  cursor: 'Cursor',
  github: 'GitHub',
  apple: 'Apple ID',
  microsoft: '微软',
  paypal: 'PayPal',
  telegram: 'Telegram',
  x: 'X',
  meta: 'Meta',
  alipay: '支付宝',
  wechat: '微信',
  deepseek: 'DeepSeek',
  grok: 'Grok',
  gemini: 'Gemini',
  'google-play': 'Google Play',
  'meta-muse': 'Meta Muse',
};

const KIND_TO_CAT_01 = {
  phone: 'phone',
  email: 'mail',
  card: 'pay',
  payChannel: 'pay',
  network: 'net',
  device: 'dev',
  authenticator: 'otp',
  recoveryCodes: 'otp',
  id: 'id',
  person: 'ext',
};

const IDP_PLAT_SET_01 = new Set([
  'google', 'apple', 'microsoft', 'github', 'wechat', 'alipay', 'qq', 'x',
]);

const LOGIN = ['loginVia', 'loginEmail', 'loginPhone'];

export function isLifelineProfile(obj) {
  if (obj?.format !== 'lifeline-profile/0.1' || !Array.isArray(obj.accounts) || !Array.isArray(obj.assets) || !Array.isArray(obj.links)) return false;
  const nodes = [...obj.accounts, ...obj.assets];
  const ids = new Set(nodes.map(node => node?.id));
  const validId = id => typeof id === 'string' && id.trim() && !Object.hasOwn(Object.prototype, id) && id !== 'prototype';
  return (obj.privacy === undefined || ['full', 'masked', 'structure'].includes(obj.privacy)) &&
    ids.size === nodes.length && nodes.every(node => validId(node?.id)) &&
    obj.accounts.every(node => typeof node.platform === 'string' && (!node.env?.nodes || Array.isArray(node.env.nodes))) &&
    obj.assets.every(node => typeof node.kind === 'string') &&
    obj.links.every(link => link && ids.has(link.from) && ids.has(link.to) && link.from !== link.to && typeof link.rel === 'string' &&
      (link.group == null || typeof link.group === 'string' || Number.isFinite(link.group)));
}

export function maskText(value) {
  return String(value ?? '')
    .replace(/[\p{L}\p{N}._%+*\-]+@[\p{L}\p{N}.\-]+\.[\p{L}]{2,}/gu, email => `${email.split('@')[0].replace(/\*+$/, '').slice(0, 2)}***@${email.split('@')[1]}`)
    .replace(/\b\d{7,}\b/g, digits => `****${digits.slice(-4)}`)
    .replace(/\+?\d(?:[ .()\-]*\d){6,}/g, digits => `****${digits.replace(/\D/g, '').slice(-4)}`);
}

function sanitize(value, key = '') {
  if (key === 'backupHow') return '';
  if (Array.isArray(value)) return value.map(item => sanitize(item));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, sanitize(v, k)]));
  if (typeof value !== 'string') return value;
  if (/^(id|from|to|rel|group|platform|kind|account|device|ref|via|.*Id|updatedAt|date|exportedOn|renewOn|renewDay|keepalive|nextKeepalive)$/i.test(key)) return value;
  if (key === 'tail') return value.replace(/\D/g, '').slice(-4);
  return maskText(value);
}

function detectKind(b) {
  if (b._asset?.kind || b.attrs?._origAsset?.kind) return b._asset?.kind || b.attrs._origAsset.kind;
  if (b.cat === 'pay') {
    if (/银行卡|借记卡|信用卡|礼品卡|虚拟卡/.test(b.attrs?.kind || b.name)) return 'card';
    return /Google Play|App Store|余额|代扣|渠道|PayPal|支付宝|微信支付/i.test(b.attrs?.kind || b.name) ? 'payChannel' : 'card';
  }
  if (b.cat === 'otp') return /恢复/.test(`${b.attrs?.kind} ${b.name}`) ? 'recoveryCodes' : 'authenticator';
  return Object.keys(KIND_TO_CAT_01).find(kind => KIND_TO_CAT_01[kind] === b.cat) || 'person';
}

export function profileToInternalDS(profile) {
  const { accounts, assets, links } = profile;
  const idps = new Set([...links.filter(l => l.rel === 'loginVia').map(l => l.from), ...assets.map(a => a.account)]);
  const linksTo = id => links.filter(l => l.to === id);
  const from = (items, ...rels) => [...new Set(items.filter(l => rels.includes(l.rel)).map(l => l.from))];
  const kinds = new Map(assets.map(a => [a.id,a.kind]));
  const bases = assets.map(ast => {
    const rels = linksTo(ast.id);
    const cat = KIND_TO_CAT_01[ast.kind] || 'ext';
    const attrs = { ...ast.attrs };
    attrs.account = ast.account;
    attrs.devId = from(rels, 'device')[0] ?? ast.device;
    attrs.phoneId = from(rels, 'verifyPhone')[0];
    const rec = from(rels, 'recover');
    attrs.recPhoneId = rec.find(id => kinds.get(id) === 'phone');
    attrs.recMailId = rec.find(id => kinds.get(id) === 'email');
    if (cat === 'mail') attrs.otpId = from(rels, 'twofa')[0];
    if (ast.shared !== undefined) attrs.shared = ast.shared;
    if (ast.keepalive !== undefined) attrs.nextKeepalive = ast.keepalive;
    if (attrs.kind === undefined && ast.type === 'virtual') attrs.kind = '虚拟卡';
    const sub = [ast.tail && `尾号 ${ast.tail}`, ast.keepalive && `保号 ${ast.keepalive}`].filter(Boolean).join(' · ');
    const { sub: internalSub, status } = ast.ui ?? {};
    return { ...BS_INIT(ast.id, cat, ast.label ?? ast.id, internalSub ?? (sub || ast.country || ''), ast.country || '', attrs, ast.note || '', status || (ast.keepalive ? 'warn' : 'ok')), _asset: ast };
  });
  const accs = accounts.map(acc => {
    const rels = linksTo(acc.id);
    const fam = acc.platform.startsWith('other:') ? 'other' : acc.platform;
    const defaultPlatform = PLAT_NAMES_01[fam] || acc.platform.replace(/^other:/, '');
    const label = acc.label || defaultPlatform;
    const platform = label.toLowerCase().includes(defaultPlatform.toLowerCase()) ? label : defaultPlatform;
    const paths = loginPathGroups(acc, rels).filter(path => path.links.length);
    const standalone = rels.filter(link => link.group == null);
    const plan = { ...acc.plan };
    if (plan.via && !rels.some(l => l.rel === 'pays')) rels.push({ rel: 'pays', from: plan.via });
    delete plan.via;
    if (plan.type === 'paid') plan.type = '付费';
    else if (!plan.type || plan.type === 'free') plan.type = '免费';
    if (!plan.renewDay && plan.renewOn) plan.renewDay = plan.renewOn.slice(5, 10);
    return AC_INIT(acc.id, fam, platform, {
      isIdp: idps.has(acc.id) || IDP_PLAT_SET_01.has(fam),
      tag: platform === label ? '' : label,
      region: acc.region === 'CN' ? 'cn' : 'gl', svc: [...(acc.services || [])],
      loginName: acc.login || '', loginMethod: acc.loginMethod,
      pwPlace: acc.passwordStoredIn ?? '密码管理器', note: acc.note || '', lifecycle: acc.status || 'active',
      plan, env: { ...acc.env, ...(acc.backup?.exportedOn ? { lastBackup: acc.backup.exportedOn } : {}) },
      loginPaths: paths.map(path => [...new Set(path.links.map(link => link.from))]), recIds: from(standalone, 'recover', 'twofa'),
      regId: from(standalone, 'verifyPhone')[0] ?? null, netId: from(rels, 'network')[0] ?? null,
      devIds: from(standalone, 'device'), pays: [...from(rels, 'pays').map(ref => ({ ...(acc.ui?.paymentDetails?.[ref] || {}), ref, cur: true })), ...(acc.ui?.pastPayments || [])],
      ...Object.fromEntries(ACCOUNT_UI.filter(key => Object.hasOwn(acc.ui ?? {}, key)).map(key => [key, acc.ui[key]])),
      _account: acc,
    });
  });
  const { accounts: _accounts, assets: _assets, localTools, events, ...meta } = profile;
  const ds = { version: 27, home: profile.owner?.home === 'CN' || !profile.owner?.home ? '中国大陆' : profile.owner.home,
    bases, accs, localTools: structuredClone(localTools ?? []), events: structuredClone(events ?? []), _profileMeta: structuredClone(meta) };
  const represented = new Set(internalDSToProfile(ds, 'full').links.map(linkKey));
  ds.extraLinks = links.filter(link => !represented.has(linkKey(link)));
  return ds;
}

const ACCOUNT_UI = ['platform', 'tag', 'isIdp', 'starred', 'alias', 'src', 'regDate', 'renewIntent', 'pendingCheck', 'dismissedIssues', 'bannedAt', 'banDate', 'banReason', 'lastUse', 'lifecycleNote', 'lifecycleDate'];

export function internalDSToProfile(ds, privacy = ds._profileMeta?.privacy || 'full') {
  const { accs = [], bases = [] } = ds;
  const nodes = new Map([...bases, ...accs].map(node => [node.id, node]));
  const links = [];
  const keys = new Set();
  const original = ds._profileMeta?.links || [];
  const push = (from, to, rel, group, compatible = [rel]) => {
    if (!nodes.has(from) || !nodes.has(to) || from === to) return;
    const old = original.find(l => l.from === from && l.to === to && compatible.includes(l.rel) &&
      (l.group ?? null) === (group ?? null));
    const link = old || { from, to, rel, ...(group == null ? {} : { group }) };
    const key = linkKey(link);
    if (!keys.has(key)) { keys.add(key); links.push(link); }
  };
  const accounts = accs.map(a => {
    const { env = {}, plan = {}, pays = [] } = a;
    const old = a._account || a._origAcc || {};
    const platform = a.fam === 'other' ? `other:${a.platform}` : a.fam || old.platform || 'other';
    const outPlan = { ...plan, type: plan.type === '付费' ? 'paid' : plan.type === '免费' || !plan.type ? 'free' : plan.type };
    const current = pays.find(p => p.cur);
    if (current) outPlan.via = current.ref;
    else delete outPlan.via;
    const previous = loginPathGroups(old, original.filter(link => link.to === a.id)).filter(path => path.links.length);
    const reserved = new Set(previous.map(path => path.group));
    const used = new Set();
    for (const [index, path] of (a.loginPaths || []).entries()) {
      const sameMembers = previous.find(item => !used.has(item) && new Set(item.links.map(link => link.from)).size === path.length &&
        item.links.every(link => path.includes(link.from)));
      const existing = sameMembers ?? previous.find(item => item.group != null && !used.has(item) &&
        item.links.some(link => path.includes(link.from)));
      if (existing) used.add(existing);
      let group = existing?.group;
      if (group == null && path.length > 1) {
        group = `g_${a.id}_${index + 1}`;
        while (reserved.has(group)) group += '_';
        reserved.add(group);
      }
      for (const id of path) {
        const prior = existing?.links.filter(link => link.from === id) ?? [];
        if (prior.length) prior.forEach(link => push(id, a.id, link.rel, group));
        else push(id, a.id, nodes.get(id)?.fam ? 'loginVia' : nodes.get(id)?.cat === 'phone' ? 'loginPhone' : 'loginEmail', group, LOGIN);
      }
    }
    for (const id of a.recIds || []) {
      const prior = original.filter(l => l.from === id && l.to === a.id && l.group == null && ['recover', 'twofa'].includes(l.rel));
      if (prior.length) prior.forEach(l => push(id, a.id, l.rel, l.group));
      else push(id, a.id, nodes.get(id)?.cat === 'otp' ? 'twofa' : 'recover');
    }
    push(a.regId, a.id, 'verifyPhone');
    push(a.netId, a.id, 'network');
    (a.devIds || []).forEach(id => push(id, a.id, 'device'));
    pays.filter(p => p.cur).forEach(p => push(p.ref, a.id, 'pays'));
    const currentLabel = [a.platform || a.fam, a.tag].filter(Boolean).join(' ');
    const untouchedLabel = old.ui?.platform === a.platform && old.ui?.tag === a.tag;
    const ui = Object.fromEntries(ACCOUNT_UI.filter(key => a[key] !== undefined).map(key => [key, a[key]]));
    ui.pastPayments = pays.filter(p => !p.cur);
    ui.paymentDetails = Object.fromEntries(pays.filter(p => p.cur).map(({ ref, cur, ...details }) => [ref, details]));
    return { ...old, id: a.id, platform, label: untouchedLabel ? old.label || currentLabel : currentLabel, login: a.loginName ?? '',
      loginMethod: a.loginMethod || old.loginMethod || (!a._account && !(a.loginPaths || []).length && a.pwPlace && a.pwPlace !== '没填' && a.loginName ? 'password' : undefined),
      passwordStoredIn: a.pwPlace, status: a.lifecycle || 'active', region: a.region === 'cn' ? 'CN' : old.region && old.region !== 'CN' ? old.region : 'GLOBAL',
      note: a.note || '', services: a.svc ?? [], plan: outPlan, env,
      backup: { ...old.backup, exportedOn: env.lastBackup }, ui };
  });
  const assets = bases.map(b => {
    const { _origAsset, account, devId, phoneId, recPhoneId, recMailId, otpId, nextKeepalive, _payFrom, ...attrs } = b.attrs ?? {};
    const old = b._asset || _origAsset || {};
    const kind = detectKind(b);
    const host = account ?? (_origAsset && _origAsset.account);
    push(devId, b.id, 'device');
    push(phoneId, b.id, nodes.get(phoneId)?.cat === 'pay' ? 'pays' : 'verifyPhone');
    push(recPhoneId, b.id, 'recover');
    push(recMailId, b.id, 'recover');
    push(otpId, b.id, 'twofa');
    const detail = (b.sub || '').replace(/\b\d{4}[-/.]\d{1,2}[-/.]\d{1,2}\b/g, '');
    const tail = /\d{4}(?!\d)/.exec(detail)?.[0];
    return { ...old, id: b.id, kind, label: b.name || b.id, country: b.country || undefined, note: b.note || '',
      account: nodes.has(host) ? host : undefined, device: nodes.has(devId) ? devId : undefined, shared: attrs.shared, keepalive: nextKeepalive,
      tail: ['phone', 'card'].includes(kind) ? tail ?? (old.ui?.sub === b.sub ? old.tail : undefined) : old.tail, type: attrs.kind === '虚拟卡' ? 'virtual' : old.type,
      attrs, ui: { ...old.ui, sub: b.sub, status: b.status } };
  });
  // Unsupported or extra parallel relations remain explicit in the live model.
  for (const l of ds.extraLinks || []) push(l.from, l.to, l.rel, l.group);
  const { accounts: _accounts, assets: _assets, links: _links, ...meta } = ds._profileMeta || {};
  const profile = { ...meta, format: 'lifeline-profile/0.1', updatedAt: new Date().toISOString(),
    owner: { ...meta.owner, home: ds.home === '中国大陆' || !ds.home ? 'CN' : ds.home }, privacy,
    accounts, assets, links, localTools: ds.localTools || [], events: ds.events || [] };
  if (privacy === 'full') return profile;
  if (privacy === 'masked') return sanitize(profile);
  return { format: profile.format, updatedAt: profile.updatedAt, privacy, owner: { home: profile.owner.home },
    accounts: accounts.map(({ id, platform, status }, i) => ({ id, platform, status, note: '', label: `账号 ${i + 1}` })),
    assets: assets.map(({ id, kind, account, device }, i) => ({ id, kind, account, device, label: `底子 ${i + 1}` })),
    links: links.map(({ from, to, rel, group, status, confirmed, confirmation, verification }) => ({ from, to, rel, group, status, confirmed, confirmation, verification })) };
}
