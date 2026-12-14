import { isLifelineProfile } from './profile.mjs';

export const extractJsonText = raw => {
  const text = String(raw ?? '').trim();
  return text.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1].trim() ?? text;
};

export function parseProfilePatch(raw) {
  const input = typeof raw === 'string' ? JSON.parse(extractJsonText(raw)) : raw;
  const operations = input?.format === 'lifeline-patch/0.1' ? input.operations : Array.isArray(input) ? input : input?.op ? [input] : null;
  if (!Array.isArray(operations) || !operations.length) throw new Error('请输入有效的补丁操作');
  return operations;
}

export function previewProfilePatch(profile, raw) {
  if (!isLifelineProfile(profile)) throw new Error('当前档案格式无效');
  const next = structuredClone(profile);
  const changes = [];
  const sameLink = (a, b) => a.from === b.from && a.to === b.to && a.rel === b.rel && (a.group || '') === (b.group || '');
  const record = (type, collection, before, after) => changes.push({ type, collection, before, after });
  for (const command of parseProfilePatch(raw)) {
    const { op, id, changes: fields } = command ?? {};
    const match = /^(add|update|remove)(Account|Asset|Link)$/.exec(op);
    if (!match || op === 'updateLink') throw new Error(`不支持的操作：${op ?? ''}`);
    const [, type, kind] = match;
    const collection = { Account: 'accounts', Asset: 'assets', Link: 'links' }[kind];
    const items = next[collection];
    const value = command[kind.toLowerCase()] ?? (kind === 'Link' ? Object.fromEntries(Object.entries(command).filter(([key]) => key !== 'op')) : fields);
    const key = id ?? value?.id;
    const index = items.findIndex(item => kind === 'Link' ? value && sameLink(item, value) : item.id === key);
    if (type === 'add') {
      if (!value || index >= 0 || (kind !== 'Link' && value.id !== key)) throw new Error(`${op} 缺少有效对象或目标已存在`);
      items.push(value);
      record(type, collection, undefined, value);
      continue;
    }
    if (index < 0) throw new Error(`${op} 找不到目标：${key ?? value?.from ?? ''}`);
    const before = items[index];
    if (type === 'update') {
      if (!value || Array.isArray(value) || typeof value !== 'object' || (value.id !== undefined && value.id !== key)) throw new Error(`${op} 的修改字段无效`);
      const after = { ...before, ...value, id: key };
      for (const field of ['plan', 'env', 'backup', 'attrs', 'ui']) {
        if (after[field] && typeof value[field] === 'object') after[field] = { ...before[field], ...value[field] };
      }
      items[index] = after;
      if (JSON.stringify(before) !== JSON.stringify(after)) record(type, collection, before, after);
    } else {
      items.splice(index, 1);
      record(type, collection, before);
      if (kind === 'Link' && before.rel === 'pays') {
        const account = next.accounts.find(a => a.id === before.to && a.plan?.via === before.from);
        if (account) {
          const previous = structuredClone(account);
          delete account.plan.via;
          record('update', 'accounts', previous, structuredClone(account));
        }
      }
      if (kind !== 'Link') {
        next.links = next.links.filter(link => {
          if (link.from !== key && link.to !== key) return true;
          record('remove', 'links', link);
          return false;
        });
        for (const asset of next.assets) {
          if (asset.account !== key && asset.device !== key) continue;
          const previous = { ...asset };
          if (asset.account === key) delete asset.account;
          if (asset.device === key) delete asset.device;
          record('update', 'assets', previous, { ...asset });
        }
        for (const account of next.accounts) {
          if (account.plan?.via !== key) continue;
          const previous = structuredClone(account);
          delete account.plan.via;
          record('update', 'accounts', previous, structuredClone(account));
        }
      }
    }
  }
  if (!isLifelineProfile(next)) throw new Error('补丁会产生无效或重复的节点 ID，或连线端点不存在');
  next.updatedAt = new Date().toISOString();
  const counts = Object.fromEntries(['add', 'update', 'remove'].map(type => [type, changes.filter(change => change.type === type).length]));
  return { profile: next, changes, counts };
}
