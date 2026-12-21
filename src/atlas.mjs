// Public data only. The browser and offline reviewer use the same contract.
export const atlasAnswers = { yes: '可以', conditional: '有条件', no: '不可以', unknown: '证据不足' };

export function atlasTasks(catalog, cards, version) {
  return catalog.tasks.map(({ factId, question, scope, exception, url }) => {
    const card = cards[factId.split('.')[0]];
    const fact = card.facts.find(f => f.id === factId);
    if (!url.startsWith('https://') || fact?.sources?.[0]?.url !== url)
      throw Error('请单独复核来源登记 ' + factId);
    return { factId, platform: card.name, question, scope, exception, url,
      baseRevision: version + '/' + catalog.revision, sourceId: factId + ':1' };
  });
}

export function atlasTemplate(task, date) {
  return { type: 'lifeline-atlas/1', factId: task.factId, baseRevision: task.baseRevision,
    sourceId: task.sourceId, observedOn: date, claim: 'unknown', exceptionClaim: 'unknown' };
}

export function checkAtlas(input, tasks, today) {
  const task = tasks.find(t => t.factId === input?.factId);
  if (!task) throw Error('请选择登记过的公开问题');
  const clean = atlasTemplate(task, input.observedOn);
  if (Object.keys(input).length !== Object.keys(clean).length ||
      Object.keys(clean).some(k => typeof input[k] !== 'string')) throw Error('字段不符，请只提交模板字段');
  if (input.baseRevision !== task.baseRevision) throw Error('基准已变，请重新核对');
  if (input.sourceId !== task.sourceId || input.type !== clean.type) throw Error('来源或格式没有登记');
  const date = input.observedOn;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date || date > today) throw Error('请填写实际查阅日期');
  for (const k of ['claim', 'exceptionClaim']) {
    if (!Object.hasOwn(atlasAnswers, input[k])) throw Error('请按模板分别回答两种情形');
    clean[k] = input[k];
  }
  return clean;
}

export function atlasReview(p, today) {
  if (Date.parse(today) - Date.parse(p.observedOn) >= 30 * 86400000) return '待补证 · 查阅已满 30 天';
  if (p.claim === 'unknown' || p.exceptionClaim === 'unknown') return '待补证 · 仍有情形未核实';
  if (p.exceptionClaim === 'yes') return '待复核 · 可能扩大范围，请核对例外';
  return '待复核 · 核对原文与反例';
}

export function atlasKey(p) {
  return [p.baseRevision, p.factId, p.sourceId, p.claim, p.exceptionClaim].join('|');
}
