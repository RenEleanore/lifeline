export const AC_INIT = (id, fam, platform, o = {}) => Object.assign({
  id, fam, platform, isIdp: false, starred: false, tag: '', alias: '',
  region: 'gl', src: 'self', svc: [], loginName: '', regDate: '', pwPlace: '密码管理器',
  note: '', loginPaths: [], devIds: [], recIds: [], regId: null, pays: [], netId: null,
  plan: { type: '免费' }, lifecycle: 'active', env: {}
}, o);
export const BS_INIT = (id, cat, name, sub, country, attrs = {}, note = '', status = 'ok') => ({ id, cat, name, sub, country, attrs, note, status });
