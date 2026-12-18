/* ---------- 脱敏示例数据（零真实隐私、含中介代扣及合规提醒演示） ---------- */
const DEMO_LIGHT = {
  version: 27, home: '中国大陆',
  bases: [
    BS_INIT('cm', 'phone', '中国移动', '+86 · 8821', 'CN', { devId: 'ip', restore: true }, '实名主号'),
    BS_INIT('ip', 'dev', 'iPhone 13', '主力机', ''),
    BS_INIT('cmb', 'pay', '招行卡', '尾号 0417', 'CN', { kind: '银行卡', phoneId: 'cm', origin: '官方渠道' }),
    BS_INIT('vA', 'net', '机场', '日本 · 东京', 'JP', { shared: true }),
    BS_INIT('idc', 'id', '身份证', '中国', 'CN')
  ],
  accs: [
    AC_INIT('wx', 'wechat', '微信', { isIdp: true, starred: true, region: 'cn', svc: ['微信支付'], loginName: '138****8821', loginPaths: [['cm']], devIds: ['ip'], recIds: ['cm', 'idc'], pays: [{ ref: 'cmb', cur: true }], pwPlace: '记在脑子里' }),
    AC_INIT('ali', 'alipay', '支付宝', { isIdp: true, region: 'cn', loginName: '138****8821', loginPaths: [['cm']], devIds: ['ip'], recIds: ['cm', 'idc'], pays: [{ ref: 'cmb', cur: true }] }),
    AC_INIT('tb', 'taobao', '淘宝', { region: 'cn', loginName: '138****8821', loginPaths: [['cm'], ['ali']], recIds: ['cm'] }),
    AC_INIT('qq', 'qq', 'QQ', { isIdp: true, region: 'cn', svc: ['QQ 邮箱'], loginName: '24****', loginPaths: [['cm']], devIds: ['ip'], recIds: ['cm'] }),
    AC_INIT('bili', 'bilibili', 'B站', { region: 'cn', loginName: '138****8821', loginPaths: [['cm']], recIds: ['cm'] }),
    AC_INIT('jd', 'jd', '京东', { region: 'cn', loginName: '138****8821', loginPaths: [['cm']], recIds: ['cm'], pays: [{ ref: 'cmb', cur: true }] }),
    AC_INIT('g1', 'google', 'Google', { isIdp: true, starred: true, svc: ['Gmail', 'YouTube'], loginName: 'x***@gmail.com', loginPaths: [['cm']], devIds: ['ip'], recIds: [], netId: 'vA', note: '注册 ChatGPT 用的；只绑了手机号，没设辅助邮箱和备用码', env: { nodes: ['JP'] } }),
    AC_INIT('o1', 'openai', 'ChatGPT', { starred: true, svc: ['ChatGPT'], loginName: '用 Google 登录', loginPaths: [['g1']], netId: 'vA', note: '免费版，日常常用；还没导出过对话', env: { nodes: ['JP'], lastBackup: '' } })
  ],
  localTools: [],
  events: [{ id: 'e1', date: '2026-11-10', who: 'o1', kind: '注册', text: '用 Google 登录注册了 ChatGPT' }]
};

const DEMO_HEAVY = {
  version: 27, home: '中国大陆',
  bases: [
    BS_INIT('cm', 'phone', '中国移动', '+86 · 6610', 'CN', { devId: 'ip', restore: true }, '实名主号'),
    BS_INIT('cu', 'phone', '联通旧号', '+86 · 3392（已停用）', 'CN', { retired: true }, '2024 年已停用，B站还绑着', 'bad'),
    BS_INIT('gg', 'phone', '英国 giffgaff', '+44 · 4821', 'GB', { devId: 'px', keepalive: '半年充值', nextKeepalive: '2026-12-20', longAbroad: true }, '6 个月内需有主动发短信/通话/流量或充值（只收短信不算）', 'warn'),
    BS_INIT('us', 'phone', '美国 eSIM', '+1 · 3355', 'US', { devId: 'ip' }),
    BS_INIT('ip', 'dev', 'iPhone 15 Pro', '主力机', ''),
    BS_INIT('px', 'dev', 'Pixel 7', '备用机', ''),
    BS_INIT('mb', 'dev', 'MacBook Pro', '工作电脑', ''),
    BS_INIT('wp', 'dev', 'Windows 台式机', '', ''),
    BS_INIT('auth', 'otp', '验证器 App', '在 iPhone 上，未开云备份', '', { kind: '验证器', devId: 'ip', cloudBackup: false }, '', 'warn'),
    BS_INIT('codes', 'otp', '备用恢复码', '抄在笔记本', '', { kind: '恢复码' }),
    BS_INIT('pr', 'mail', 'Proton', 'j***@proton.me', '', { recPhoneId: 'us' }),
    BS_INIT('cmb', 'pay', '招行卡', '尾号 5546', 'CN', { kind: '银行卡', phoneId: 'cm', origin: '官方渠道' }),
    BS_INIT('hk', 'pay', '香港借记卡', '尾号 3018', 'HK', { kind: '银行卡', phoneId: 'cm', origin: '官方渠道' }),
    BS_INIT('vc1', 'pay', '虚拟卡 A', '尾号 7702 · 美国', 'US', { kind: '虚拟卡', origin: '官方渠道' }),
    BS_INIT('vc2', 'pay', '虚拟卡 B', '尾号 1190 · 美国', 'US', { kind: '虚拟卡', origin: '官方渠道' }),
    BS_INIT('usc', 'pay', '美国借记卡', '尾号 5521', 'US', { kind: '银行卡', origin: '官方渠道' }),
    BS_INIT('gift', 'pay', '礼品卡余额', 'US$45', 'US', { kind: '礼品卡', origin: '来源不明' }, '非官方渠道低价购买', 'warn'),
    BS_INIT('nA', 'net', '机场 A', '美国 · 洛杉矶', 'US', { shared: true }),
    BS_INIT('nB', 'net', '机场 B', '日本 · 东京', 'JP', { shared: true }),
    BS_INIT('nC', 'net', '机场 C', '新加坡', 'SG', { shared: true }),
    BS_INIT('vps', 'net', '自建节点', '美国 · 住宅 IP', 'US', {}),
    BS_INIT('idc', 'id', '身份证', '中国', 'CN'),
    BS_INIT('owner', 'ext', '车主', 'Netflix 合租', '', {}, '', 'warn')
  ],
  accs: [
    AC_INIT('g1', 'google', 'Google', { isIdp: true, starred: true, tag: '大号', svc: ['Gmail', 'YouTube', 'Gemini', 'Google Play'], loginName: 'a***@gmail.com', loginPaths: [['cm', 'auth']], devIds: ['ip', 'mb'], recIds: ['cm', 'codes'], netId: 'vps', env: { nodes: ['US'], lastBackup: '2026-09-01', backupHow: 'Takeout 导出到移动硬盘' } }),
    AC_INIT('g2', 'google', 'Google', { isIdp: true, tag: '小号', alias: '注册小号用', loginName: 'b***@gmail.com', loginPaths: [['g1']], recIds: ['g1'], netId: 'nB', note: '只靠大号找回' }),
    AC_INIT('g3', 'google', 'Google', { isIdp: true, tag: '工作', svc: ['Gmail', 'Google 云盘', 'Google Play'], loginName: 'dev***@gmail.com', loginPaths: [['us']], recIds: ['us'], pays: [{ ref: 'usc', cur: true }], netId: 'nA' }),
    AC_INIT('ms1', 'microsoft', '微软', { isIdp: true, tag: '主号', svc: ['Outlook', 'GitHub Copilot'], loginName: 'j***@outlook.com', loginPaths: [['cm']], recIds: ['cm', 'pr'], netId: 'nA' }),
    AC_INIT('ms2', 'microsoft', '微软', { isIdp: true, tag: '小号', loginName: 'k***@outlook.com', loginPaths: [['ap2']], recIds: ['ap2'], regId: 'ap2', note: '注册时填的美区 Apple 的 iCloud 邮箱' }),
    AC_INIT('ap1', 'apple', 'Apple ID', { isIdp: true, tag: '国区', region: 'cn', svc: ['iCloud', 'App Store'], loginName: '138****6610', loginPaths: [['cm', 'ip']], devIds: ['ip', 'mb'], recIds: ['cm', 'idc'], pays: [{ ref: 'cmb', cur: true }] }),
    AC_INIT('ap2', 'apple', 'Apple ID', { isIdp: true, tag: '美区', src: 'bought', svc: ['iCloud 邮箱', 'App Store'], loginName: 'm***@icloud.com', loginPaths: [['px']], devIds: ['px'], recIds: [], pays: [{ ref: 'gift', cur: true }], note: '之前从别人手里买的美区号，原主可能有初始资料', plan: { type: '余额', price: '45', currency: 'US$' } }),
    AC_INIT('ap3', 'apple', 'Apple ID', { isIdp: true, tag: '港区', svc: ['App Store'], loginName: 'h***@proton.me', loginPaths: [['pr']], recIds: ['pr'], pays: [{ ref: 'hk', cur: true }] }),
    AC_INIT('wx', 'wechat', '微信', { isIdp: true, starred: true, region: 'cn', svc: ['微信支付'], loginName: '138****6610', loginPaths: [['cm']], devIds: ['ip'], recIds: ['cm', 'idc'], pays: [{ ref: 'cmb', cur: true }], pwPlace: '记在脑子里' }),
    AC_INIT('ali', 'alipay', '支付宝', { isIdp: true, region: 'cn', loginName: '138****6610', loginPaths: [['cm']], devIds: ['ip'], recIds: ['cm', 'idc'], pays: [{ ref: 'cmb', cur: true }] }),
    AC_INIT('tb', 'taobao', '淘宝', { region: 'cn', loginName: '138****6610', loginPaths: [['cm'], ['ali']], recIds: ['cm'] }),
    AC_INIT('qq', 'qq', 'QQ', { isIdp: true, region: 'cn', loginName: '88****', loginPaths: [['cm']], recIds: ['cm'] }),
    AC_INIT('jd', 'jd', '京东', { region: 'cn', loginName: '138****6610', loginPaths: [['cm']], recIds: ['cm'], pays: [{ ref: 'cmb', cur: true }] }),
    AC_INIT('pdd', 'pinduoduo', '拼多多', { region: 'cn', loginName: '138****6610', loginPaths: [['cm']], recIds: ['cm'] }),
    AC_INIT('mt', 'meituan', '美团', { region: 'cn', loginName: '138****6610', loginPaths: [['cm']], recIds: ['cm'] }),
    AC_INIT('bili', 'bilibili', 'B站', { region: 'cn', loginName: '139****3392', loginPaths: [['cu']], recIds: [], pays: [{ ref: 'cmb', cur: true }], plan: { type: '付费', name: '大会员', price: '25', currency: '¥', cycle: '月', renewDay: '12-02' }, renewIntent: 'auto' }),
    AC_INIT('xhs', 'xiaohongshu', '小红书', { region: 'cn', loginName: '138****6610', loginPaths: [['cm']], recIds: ['cm'] }),
    AC_INIT('dy', 'douyin', '抖音', { region: 'cn', loginName: '138****6610', loginPaths: [['cm']], recIds: ['cm'] }),
    AC_INIT('ding', 'dingtalk', '钉钉', { region: 'cn', loginName: '138****6610', loginPaths: [['cm']], recIds: ['cm'] }),
    AC_INIT('o1', 'openai', 'ChatGPT', { starred: true, tag: 'Plus', svc: ['ChatGPT', 'OpenAI API'], loginName: '用 Google 登录', loginPaths: [['g1']], netId: 'nA', pays: [{ ref: 'vc1', cur: true }], plan: { type: '付费', name: 'Plus', price: '20', currency: 'US$', cycle: '月', renewDay: '11-30' }, renewIntent: 'auto', env: { nodes: ['US'], lastBackup: '' } }),
    AC_INIT('o2', 'openai', 'ChatGPT', { tag: 'Team', loginName: 'dev***@gmail.com', loginPaths: [['g3']], pays: [{ ref: 'g3', cur: true }], plan: { type: '付费', name: 'Team', price: '30', currency: 'US$', cycle: '月', renewDay: '12-03' }, renewIntent: 'auto', env: { lastBackup: '2026-10-15' }, note: '还没登记用的哪条梯子，建议绑一个支持地区线路' }),
    AC_INIT('c1', 'anthropic', 'Claude', { starred: true, tag: '主号', loginName: 'j***@outlook.com', loginPaths: [['ms1']], devIds: ['mb'], netId: 'nA', pays: [{ ref: 'ap2', cur: true }, { ref: 'gift', cur: false, until: '2026-10-01' }], plan: { type: '付费', name: 'Max', price: '100', currency: 'US$', cycle: '月', renewDay: '12-14' }, renewIntent: 'auto', note: '这周节点换了 4 个国家', env: { nodes: ['US', 'JP', 'SG', 'HK'], lastBackup: '' } }),
    AC_INIT('c2', 'anthropic', 'Claude', { tag: '小号', loginName: 'b***@gmail.com', loginPaths: [['g2']], netId: 'nB', plan: { type: '免费试用', name: '新号额度' }, note: '与已封旧 Claude 号同邮箱' }),
    AC_INIT('c_old', 'anthropic', 'Claude', { tag: '已封', loginName: 'b***@gmail.com', loginPaths: [['g2']], lifecycle: 'banned', lifecycleDate: '2026-08-20', lifecycleNote: '地区政策停用', netId: 'nB' }),
    AC_INIT('gk', 'xai', 'Grok', { loginName: '用 X 登录', loginPaths: [['x1']], netId: 'nA' }),
    AC_INIT('x1', 'x', 'X', { isIdp: true, tag: '大号', loginName: '@demo_main', loginPaths: [['g1']], devIds: ['ip'], recIds: [], netId: 'nA' }),
    AC_INIT('x2', 'x', 'X', { isIdp: true, tag: '小号', loginName: '@demo_alt', loginPaths: [['gg']], recIds: ['gg'], netId: 'nB' }),
    AC_INIT('gh', 'github', 'GitHub', { starred: true, loginName: 'demo_dev', loginPaths: [['g3', 'auth']], devIds: ['mb'], recIds: ['codes'], env: { lastBackup: '2026-11-01', backupHow: '代码都在本地有克隆' } }),
    AC_INIT('cur', 'cursor', 'Cursor', { loginName: '用 GitHub 登录', loginPaths: [['gh']], netId: 'nA', pays: [{ ref: 'vc1', cur: true }], plan: { type: '付费', name: 'Pro', price: '20', currency: 'US$', cycle: '月', renewDay: '12-05' }, renewIntent: 'auto' }),
    AC_INIT('tg', 'telegram', 'Telegram', { loginName: '+44 ****4821', loginPaths: [['gg']], devIds: ['ip'], recIds: [], netId: 'nC' }),
    AC_INIT('dc', 'discord', 'Discord', { loginName: 'a***@gmail.com', loginPaths: [['g1']], netId: 'nA' }),
    AC_INIT('steam', 'steam', 'Steam', { loginName: 'demo_steam', loginPaths: [['ip']], recIds: ['g1'], pays: [{ ref: 'cmb', cur: true }] }),
    AC_INIT('nf', 'netflix', 'Netflix', { src: 'shared', tag: '合租', loginName: '车主邮箱', loginPaths: [['owner']], pays: [{ ref: 'cmb', cur: true }], plan: { type: '共享车', price: '35', currency: '¥', cycle: '月', renewDay: '12-01' }, renewIntent: 'auto' }),
    AC_INIT('sp', 'spotify', 'Spotify', { tag: '港区', loginName: 'h***@proton.me', loginPaths: [['pr']], pays: [{ ref: 'hk', cur: true }], plan: { type: '付费', name: 'Premium', price: '68', currency: 'HK$', cycle: '月', renewDay: '12-09' }, renewIntent: 'auto' }),
    AC_INIT('pp_acc', 'paypal', 'PayPal', { isIdp: false, loginName: 'a***@gmail.com', loginPaths: [['g1', 'us']], recIds: ['us'] }),
    AC_INIT('notion', 'notion', 'Notion', { loginName: '用 Google 登录', loginPaths: [['g3']] }),
    AC_INIT('figma', 'figma', 'Figma', { loginName: '用 Google 登录', loginPaths: [['g3']] }),
    AC_INIT('hf', 'huggingface', 'Hugging Face', { loginName: 'demo', loginPaths: [['gh']] }),
    AC_INIT('vercel', 'vercel', 'Vercel', { loginName: '用 GitHub 登录', loginPaths: [['gh']] }),
    AC_INIT('cf', 'cloudflare', 'Cloudflare', { loginName: 'dev***@gmail.com', loginPaths: [['g3']], recIds: [] })
  ],
  localTools: [
    { id: 'lt1', name: 'ccSwitch', devId: 'mb', note: '本地切换 Claude / Codex 接口配置，无账号登录' },
    { id: 'lt2', name: 'Magpie', devId: 'wp', note: 'Windows 窗口放大工具，纯本地运行无账号' }
  ],
  events: [
    { id: 'e1', date: '2026-10-01', who: 'c1', kind: '换付款', text: 'Claude 主号改为美区 Apple ID 内购' },
    { id: 'e2', date: '2026-11-25', who: 'c1', kind: '换节点', text: 'Claude 主号这周连续用了美国、日本、新加坡、香港节点' }
  ]
};
const DEMOS = { light: DEMO_LIGHT, heavy: DEMO_HEAVY };
