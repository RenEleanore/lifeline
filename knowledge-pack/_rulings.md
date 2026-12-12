# K-002 试点裁决日志（anthropic / openai）

- 范围：只做 Claude（`anthropic`）与 ChatGPT（`openai`），其余平台未动。
- 原料：`workplace/knowledge/research/R-006-结果/R-006-整合版/平台/anthropic.md`、`platform/openai.md`、同目录 `冲突与更正-整合.md`。
- 查于日期：原料条目标注 2026-11-29，部分 R-005 沿用条目为 2026-11-27。
- 全程未上网补查；原料没有的写进 `unknowns`。
- 证据等级对应：原料“官方写明”→`official`；“很多人遇到过”→`tested`；“个别说法”→`rumor`；“还没查到”→`unknown`。
- 结论等级：`impossible`（平台硬性不允许）/ `will`（会出事）/ `may`（可能出事）/ `info`（中性事实）/ `unknown`（说不准）。

## 一、裁决条目

### 第 1 条：Claude 能不能用 Apple 登录
- 两边说法：官方帮助只列 Google 和邮箱（Continue with Google / Continue with email）；第三方 Coyeb（2026-11-17 核查）称登录页实测有 Continue with Apple。
- 判定：以官方帮助为准，登录方式只记 Google 和邮箱；Apple 单列一条 `unknown`/`rumor`，不放进 `loginPaths`，也不让任何处置步骤依赖 Apple。
- 理由：规则 1（官方写明 > 个别说法）；规则 4（判不了就写说不准，不编）。
- 对应：`anthropic.A3.apple_login`、`anthropic.A3.login_methods`。

### 第 2 条：Claude“只能挂 1 条登录路 / 只能 1 个邮箱或 Google”
- 两边说法：旧内置写“只能挂 1 条登录路”“只能 1 个邮箱或 Google，二选一”；官方登录页与邮箱变更页实际写明：账号按 1 个邮箱锚定，该邮箱既可用邮件链接、也可用同邮箱的 Google 登录，两条路进同一个号；不能设密码。
- 判定：改为“1 个邮箱 + 两条进法 + 无密码 + 无辅助邮箱”；`A4`、`A5` 两条 fact 都保留，并在 `conflict` 里记旧说法。
- 理由：规则 1。
- 对应：`anthropic.A4.login_paths_count`、`anthropic.A5.one_email`、`anthropic.A6.same_email_same_account`。

### 第 3 条：Claude 用 QQ / 163 邮箱注册
- 两边说法：旧内置写“QQ/163 不能注册”；官方帮助中心没有公布任何邮箱域名禁用名单（只提到企业/政府/.edu 邮箱可能拦截登录邮件）；2026 年多名用户报告用 QQ/163/126 注册会提示 “Unfortunately, Claude is not available to new users right now”，换 Gmail 可继续；另有 2024-09 论坛帖称直接拒绝（已超 6 个月，可能过时）。
- 判定：不写死为“不能注册”，记 `may`/`tested`：官方无规则，但用户多次遇到，建议别当主邮箱。超 6 个月的旧帖不作为主证据，等级最高只到 `tested`。
- 理由：规则 1、规则 2（对用户更安全：提示风险）、规则 3（旧来源降级）、规则 4（不编）。
- 对应：`anthropic.A9.qq163_email`。

### 第 4 条：Claude“不支持两步验证”
- 两边说法：旧内置写“不支持两步验证”；官方手机验证页（2026-11-24 更新）写明开启短信两步验证后会向所设号码发码；但帮助中心没有设置说明页，验证器 App、Passkey、硬件密钥、备用码均未出现。
- 判定：改写为“有两步验证，只看到短信一种；设置入口是否所有人可见还没查到”；不写“支持验证器/Passkey”，也不写“完全没有”。
- 理由：规则 1、规则 4。
- 对应：`anthropic.C1.sms_2fa`、`anthropic.C1.setup_availability_unknown`、`anthropic.C2.backup_codes_unknown`。

### 第 5 条：Claude 价格
- 两边说法：第三方指南写 Pro 20 美元/月、Max 100 或 200 美元/月、Team 30 美元/席/月；官方定价页写明 Pro 年付约 17 美元/月（月付 20）、Max 100、Ultra 200、Team 年付 20/月付 25 美元每席，App 内价格可能更高。
- 判定：以官方定价页为准；旧第三方数字只留在 `conflict`。
- 理由：规则 1。
- 对应：`anthropic.E3.prices`。

### 第 6 条：Claude 用机房网络会不会出事
- 两边说法：官方没有任何关于网络类型、换网络频率的规则；用户亲历两边都有——至少两人说用机房网络后被停，也有反例说长期用没事。
- 判定：按“对用户更安全”的方向记 `may`，`conflict` 里保留反例；不写 `will`，也不写“安全”。
- 理由：规则 2（同等级冲突取更保守结论并降级）、规则 4。
- 对应：`anthropic.D4.datacenter_ip`。

### 第 7 条：Claude 个人号与 Team/Enterprise 号
- 两边说法：一份调研写“个人号与团队身份可并存”，容易被理解成同一个号；官方登录页写明同一邮箱的个人号与 Team/Enterprise 号是两个账号，可在左下角切换；导出数据不能导入另一个个人号。
- 判定：按“两个号”记，`kind` 仍是账号，不合并。
- 理由：规则 1。
- 对应：`anthropic.A8.team_separate`。

### 第 8 条：Claude 被封邮箱 vs 正常删号
- 两边说法：官方 12109679 写明因违规被停用的号，其邮箱等多久都不能再注册新号；另一条官方删号说明写到正常删号后同邮箱 30 天内反复注册会被拒。两者容易被混成“等 30 天就能重注册”。
- 判定：拆成两条事实：`F5` 记 `impossible`（被封邮箱永不再用，`forbidReuseBannedEmail: true`）；`H2` 记正常删号的 30 天限制，并在答案里明确“只针对自己正常删号”。处置步骤只允许正常删号者重注册，绝不让被封者用原邮箱或新邮箱绕封。
- 理由：规则 1、规则 4、自检“不自相矛盾”。
- 对应：`anthropic.F5.banned_email_reuse`、`anthropic.H2.delete`。

### 第 9 条：ChatGPT“一个手机最多 2 个号”
- 两边说法：旧资料写死 2，来源是社区转述的旧版手机验证问答（超 6 个月，可能过时）；官方现行页分场景：首次创建开发者密钥的手机验证，一个号码一生最多用 3 次；只用手机号注册的号，号码还关联现有账号时不能再注册；正常删除（非违规）的消费者号，30 天后号码从系统移除。
- 判定：拆成三条 fact，分别记 3 次、不能复用、30 天释放；不把“2”写进任何当前结论。
- 理由：规则 1、规则 3、规则 4。
- 对应：`openai.B1.api_key_phone`、`openai.B1.phone_only_signup`、`openai.B1.release_after_delete`。

### 第 10 条：ChatGPT 邮箱能不能改
- 两边说法：旧资料与 R-005 写“不能改”；官方 4936827 现行页写明现在可在网页设置里自助改邮箱（页面标注 Updated: 6 days ago），条件是能进新旧两个邮箱、新邮箱未被占用；Business/Enterprise/Edu 或统一登录的号不能自改，手机应用里不能改，社交登录注册的号要先加密码。
- 判定：改为“可改”，`canChangeEmail: true`；把限制条件写进答案。
- 理由：规则 1；更新更近的官方页优先。
- 对应：`openai.A7.email_change`。

### 第 11 条：ChatGPT 两步验证有没有备用码
- 两边说法：官方 MFA 页只列验证器 App、推送、短信/WhatsApp、Passkey 四种方式，以及“所有方式都丢了找客服核验，给一次性邮箱恢复登录”，没有备用码；多篇第三方指南称设置时会发 10 个备用码。
- 判定：以官方页为准，记“没有备用码”；`conflict` 保留第三方说法，成品和处置步骤不按“存过 10 个码”设计。
- 理由：规则 1、规则 2（更保守，避免用户以为有备用码而放松）。
- 对应：`openai.C2.no_backup_codes`。

### 第 12 条：港澳台地区与香港号码
- 两边说法：部分用户以为香港地区或香港号码可用；Anthropic 支持地区页与 OpenAI 支持国家页的名单都不含中国大陆、香港、澳门，台湾在列；Anthropic 还要求手机号来自支持地区。
- 判定：两家都记 `unsupportedCountries: ["CN","HK","MO"]`；不写“香港号码可用”。
- 理由：规则 1。
- 对应：`anthropic.D1.region`、`openai.D1.region`。

### 第 13 条：ChatGPT 自动合并登录方式 vs 开了两步验证后不能换
- 两边说法：官方 4936824 一边写“同邮箱的社交登录会自动合并成一个号”，一边写“开了 MFA 后必须继续用当前登录方式，关掉 MFA 才能换”。
- 判定：`A6` 主结论仍是“会合并”，但把“开两步验证后不能换”写进同一条答案；处置步骤不教用户开着两步验证去换登录方式。
- 理由：规则 1、自检“不自相矛盾”。
- 对应：`openai.A6.merge`。

### 第 14 条：ChatGPT 因违规被封后，邮箱还能不能重注册
- 两边说法：官方 9019931 只写“等 30 天不会重新激活”“因违规停用的号码 30 天后不会释放”；6378407 写“完全删除（不是停用）的号，30 天后可同邮箱重注册”。没有官方原句直接回答“被封邮箱能不能重注册”。
- 判定：记 `unknown`/`unknown`，不填 `forbidReuseBannedEmail`（布尔值表达不了“说不准”）；处置步骤写“不要拿原邮箱反复去试”。
- 理由：规则 4（不编）、规则 2（保守提示）。
- 对应：`openai.F5.banned_email`、`openai.F5.deleted_email`。

### 第 15 条：ChatGPT 24 小时临时停用 vs 30 天不恢复
- 两边说法：官方 20001424 的 24 小时停用是涉及暴力/伤害他人担忧的临时措施；9019931 的“等 30 天不会重新激活”指被停用（deactivated）的账号。两处容易被混成“停 24 小时后 30 天恢复”。
- 判定：拆成 `F2.suspension_24h` 与 `F5.deactivated` 两条；成品分别写“临时停 24 小时”和“等 30 天不会恢复”。
- 理由：规则 1、自检“不自相矛盾”。
- 对应：`openai.F2.suspension_24h`、`openai.F5.deactivated`。

### 第 16 条：ChatGPT 客服能救一次 vs 高级账户安全客服不能救
- 两边说法：普通两步验证全丢时，客服核验后可给一次性邮箱恢复登录，只给一次；开启“高级账户安全”后，客服不能恢复，只能靠恢复密钥，用密钥后还要等 48 小时解锁。
- 判定：`C4` 主条写普通流程；`C2.advanced_security` 单列高级模式；处置步骤明确“开了高级账户安全的号不能用找客服这条”。
- 理由：规则 1、自检“不自相矛盾”。
- 对应：`openai.C4.support_recovery`、`openai.C2.advanced_security`。

### 第 17 条：ChatGPT 手机号不能改的旧证据
- 两边说法：旧社区帖转述“手机号不能改、工作人员也不能改”（可能过时）；本轮官方 9135134 明文写“OpenAI does not offer the option to change or update the phone number”。
- 判定：结论不变（不能改、不能解绑），证据等级升为 `official`。
- 理由：规则 1。
- 对应：`openai.A7.phone_locked`。

## 二、`machine` 字段使用说明与缺口

允许的键：`maxLoginPaths`、`canChangeEmail`、`canChangePhone`、`accountsPerPhone`、`forbidReuseBannedEmail`、`mergeSameEmail`、`unsupportedCountries`、`acceptVirtualCard`、`regionCheckBy`。本试点只用这些键，没有自造键。

- Anthropic：`canChangeEmail:false`、`canChangePhone:false`、`accountsPerPhone:3`、`forbidReuseBannedEmail:true`、`mergeSameEmail:true`、`unsupportedCountries:["CN","HK","MO"]`。
- OpenAI：`canChangeEmail:true`、`canChangePhone:false`、`mergeSameEmail:true`、`unsupportedCountries:["CN","HK","MO"]`、`regionCheckBy:["access_location","card_issuer_country"]`。
- **缺口 1：`accountsPerPhone` 表达不了 OpenAI 的分场景规则。** 3 次只适用于“首次开发者密钥的手机验证”；手机号注册是“号码仍关联现有账号就不能再注册”；删除后 30 天释放。硬填一个整数会误导，故 OpenAI 不填此键，改由三条 fact 说明。建议以后允许结构化字段（如 `phoneVerificationUsesLifetime` + `phoneReleaseAfterDeleteDays`）。
- **缺口 2：`forbidReuseBannedEmail` 只有布尔值。** OpenAI 官方没有直接写明被封邮箱能否重注册，应允许 `"unknown"`；本次先不填，避免把“说不准”写成“可以”或“不可以”。
- **缺口 3：`maxLoginPaths` 两家官方都没写上限。** 不填，不猜数字。
- **缺口 4：`acceptVirtualCard` 两家都没查到明确态度。** 不填。
- **缺口 5：`regionCheckBy` 的取值没有约定词表。** OpenAI 官方明写看访问所在地与发卡银行所在地，故填 `access_location`、`card_issuer_country`；Anthropic 官方只写“人实际所在地 + 手机号来自支持地区”，没写具体检测手段，故不填，避免把“要求”当成“检测方式”。建议在 schema 里固定这几个枚举值。
- **`mergeSameEmail` 的例外**：OpenAI 填 `true`，但事实里写明 Apple“隐藏邮件地址”注册的是另一个中继地址、会打开另一个号；下游展示时不要只读 machine 值而忽略 fact。

## 三、第 5 节自检结果

### 1. 每条 fact 都有 id、level、evidence，且至少有 1 个 source（unknown 除外）
- 已用脚本校验：两卡共 105 条 fact，id 唯一、前缀正确；`level`/`evidence` 都在枚举内；`evidence` 非 `unknown` 的 93 条 fact 均有至少 1 个 `{url, quote, date}` source；`evidence` 为 `unknown` 的 12 条按规则允许不带 source。
- Anthropic：50 条。其中 `evidence` 为 `unknown` 的 7 条（`B2.card_limit_unknown`、`B3.device_limit_unknown`、`C1.setup_availability_unknown`、`C2.backup_codes_unknown`、`F4.collateral_unknown`、`I3.training_unknown`、`D7.app_store_unknown`）；另有 1 条 `level` 为 `unknown`、`evidence` 为 `rumor` 的 `A3.apple_login`（有第三方来源）。
- OpenAI：55 条。其中 `evidence` 为 `unknown` 的 5 条（`F5.banned_email`、`F6.export_after_ban_unknown`、`B5.multi_account_risk_unknown`、`I2.offline_unknown`、`D7.app_store_unknown`），这 5 条的 `level` 也都是 `unknown`。
- 结果：**通过**。

### 2. 成品里每一句都能对上某个 fact id
#### Claude（`anthropic.md`）
| 成品句子（摘要） | 对应 fact |
|---|---|
| 一句话：只认一个邮箱、邮箱不能改、邮箱丢了救不回 | `anthropic.A5.one_email`、`anthropic.A7.email_locked`、`anthropic.C3.no_aux_recovery`、`anthropic.C4.support_recovery` |
| 登录只有邮箱链接和 Google 两条；不能设密码 | `anthropic.A3.login_methods` |
| 组织号另有统一登录入口 | `anthropic.A3.login_methods` |
| 两条路进同一个号 | `anthropic.A6.same_email_same_account` |
| 一个号只绑一个邮箱，没有辅助邮箱 | `anthropic.A5.one_email` |
| 找回全押邮箱；邮箱丢只能找客服、抄送原邮箱；只帮取消订阅/解绑手机；原号救不回 | `anthropic.C3.no_aux_recovery`、`anthropic.C4.support_recovery` |
| 可以开两步验证，只看到短信一种 | `anthropic.C1.sms_2fa` |
| 手机号验证后不能改 | `anthropic.A7.phone_locked` |
| 一个手机号最多验证 3 个号 | `anthropic.B1.accounts_per_phone` |
| 被停用后同一邮箱永不能再注册 | `anthropic.F5.banned_email_reuse` |
| 大陆、香港、澳门使用违反地区规定，可能被封 | `anthropic.D1.region` |
| Google 号出事 Claude 也进不去；邮件链接还得能收邮箱 | `anthropic.G2.google_banned` |
| 换长期收信的独立邮箱，别用临时邮箱 | `anthropic.C4.support_recovery` |
| QQ/163 有人反映被提示“不向新用户开放” | `anthropic.A9.qq163_email` |
| 把 Google 号当成 Claude 的一部分保住；Gmail 和 Google 登录一起坏，两条路都会断 | `anthropic.G2.google_banned` |
| 开两步验证、手机号不能改、一个号最多验证 3 个 | `anthropic.C1.sms_2fa`、`anthropic.A7.phone_locked`、`anthropic.B1.accounts_per_phone` |
| 别把号借给别人用 | `anthropic.B6.sharing` |
| 别长期挂机房网络（有人出事、有人没事） | `anthropic.D4.datacenter_ip` |
| 被封后先导出数据，链接 24 小时过期、可能只能用一次 | `anthropic.F6.export_after_ban`、`anthropic.H1.export` |
| 在受限页面填申诉表；回复慢；推翻率约一成 | `anthropic.F3.appeal` |
| 不要用原邮箱或新邮箱马上重注册；原邮箱永不能再注册；绕封违反规定 | `anthropic.F5.banned_email_reuse`、`anthropic.B5.multiple_accounts` |
| 登不进先确认邮箱能收信、重发登录链接、换设备给验证码 | `anthropic.A3.login_methods` |
| Google 登录的去看 Google 号，能收信改邮件链接 | `anthropic.G2.google_banned` |
| 邮箱也进不去：另一个邮箱找客服抄送原邮箱；取消订阅、解绑手机、删号重开 | `anthropic.C3.no_aux_recovery`、`anthropic.C4.support_recovery` |
| 账单地址与发卡国一致、街道邮编别错、不收 PayPal | `anthropic.E2.billing_address`、`anthropic.E1.payment_methods` |
| 换卡或用 Apple/Google 应用内购买 | `anthropic.E1.payment_methods` |
| 关自动续费提前 24 小时；违规停用不退款 | `anthropic.E5.cancel_refund` |
| 一张卡最多几个号、一台设备最多几个号 | `anthropic.B2.card_limit_unknown`、`anthropic.B3.device_limit_unknown` |
| 两步验证入口是否所有人可见、有没有备用码 | `anthropic.C1.setup_availability_unknown`、`anthropic.C2.backup_codes_unknown` |
| 被封是否牵连同邮箱开发者号、同卡、同设备 | `anthropic.F4.collateral_unknown` |
| 数据是否用于训练、能否关 | `anthropic.I3.training_unknown` |
| 大陆应用商店有没有上架 | `anthropic.D7.app_store_unknown` |

#### ChatGPT（`openai.md`）
| 成品句子（摘要） | 对应 fact |
|---|---|
| 一句话：ChatGPT 和开发者平台共用一个号 | `openai.A1.one_account` |
| 邮箱能改、手机号永远不能改 | `openai.A7.email_change`、`openai.A7.phone_locked` |
| 两步验证全丢：普通号客服救一次，高级账户安全可能永久丢号 | `openai.C2.no_backup_codes`、`openai.C2.advanced_security` |
| 注册和登录：邮箱+密码、Google/Microsoft/Apple、手机号、Passkey、邮件/短信码、统一登录 | `openai.A2.signup_methods`、`openai.A3.login_methods` |
| 同邮箱社交登录自动合并；Apple 隐藏邮件地址另开一个号 | `openai.A6.merge` |
| 邮箱可自助改（能进新旧邮箱）；手机号不能改、不能解绑 | `openai.A7.email_change`、`openai.A7.phone_locked` |
| 两步验证可选验证器、推送、短信/WhatsApp、Passkey；邮箱不能当第二步 | `openai.C1.mfa_types` |
| 普通两步验证无备用码；全丢找客服核验、只给一次邮箱恢复 | `openai.C2.no_backup_codes`、`openai.C4.support_recovery` |
| 高级账户安全全丢后客服不能恢复 | `openai.C2.advanced_security` |
| 大陆、香港、澳门不支持，从这些地区访问可能被封 | `openai.D1.region` |
| 同卡/同设备订阅太多会被拦、可能被登出；名单外国家的卡付款会被封 | `openai.B2.subscription_limit`、`openai.B3.device_limit`、`openai.E2.card_country` |
| 手机号不可更换，别用临时号码 | `openai.A7.phone_locked` |
| 别只留一种两步验证方式，至少两种 | `openai.C1.mfa_types`、`openai.C2.no_backup_codes` |
| 确认能进账号邮箱 | `openai.C3.no_aux` |
| 高级账户安全要先备两个 Passkey/硬件密钥和恢复密钥 | `openai.C2.advanced_security` |
| 被封先看邮件：暴力相关临时停用 24 小时；永久关停按邮件申诉 | `openai.F2.suspension_24h`、`openai.F3.appeal` |
| 能登录先导出聊天记录；公司/企业工作区不能自助导出 | `openai.H1.export` |
| 被停用等 30 天不恢复；违规手机号 30 天不释放，别拿去注册 | `openai.F5.deactivated`、`openai.F5.violation_phone` |
| 被封邮箱能否重注册官方没写，别拿原邮箱反复试 | `openai.F5.banned_email` |
| 登不进换另一种两步验证方式 | `openai.C1.mfa_types` |
| 高级账户安全只能用恢复密钥，48 小时后解锁，客服不能代为恢复 | `openai.C2.advanced_security` |
| 全丢找客服核验，可能几天，只给一次邮箱恢复 | `openai.C2.no_backup_codes`、`openai.C4.support_recovery` |
| 原来是社交登录、加过密码的改用邮箱+密码 | `openai.A4.multi_login`、`openai.G2.social_banned` |
| 卡须支持地区银行发行、账单地址邮编正确、开发者额度不收预付卡 | `openai.E2.card_country`、`openai.E1.payment_methods` |
| 订阅太多先取消旧的；设备上限到了换设备或退掉不用的付费号 | `openai.B2.subscription_limit`、`openai.B3.device_limit`、`openai.E4.payment_errors` |
| 应用内订阅去 Apple/Google 取消；删号不取消 Apple 订阅 | `openai.E5.cancel` |
| 被封邮箱能否重注册 | `openai.F5.banned_email` |
| 被封后能否导出数据 | `openai.F6.export_after_ban_unknown` |
| 同一人多号会不会被当成违规；2026-11-07 那波有人把它当成可能原因，官方未确认 | `openai.B5.multi_account_risk_unknown` |
| 机房网络会不会被停，只有零散亲历 | `openai.D4.datacenter_ip` |
| 网页不登录能用到什么程度、能否离线 | `openai.I2.offline_unknown` |
| 大陆应用商店有没有上架 | `openai.D7.app_store_unknown` |

- 结果：**通过**（成品中的品牌名、操作名和“建议”均由上表事实支撑；没有新增未经事实支撑的结论）。

### 3. 没有自相矛盾
- Anthropic `F5` 是 `impossible`（被封邮箱永不能再注册），`playbooks.banned` 明确写“不要用原邮箱或新邮箱马上重注册”，没有教用户去做被禁止的事。
- Anthropic `H2` 的“正常删号 30 天内反复注册受限”在答案里明确写了“只针对自己正常删号”，并指向 `F5`；处置步骤只对正常删号者给重注册路径。
- OpenAI `F5.violation_phone` 是 `impossible`（违规号码 30 天不释放），`playbooks.banned` 明确写“不要拿它去注册新号”。
- OpenAI `F5.banned_email` 是 `unknown`，`playbooks.banned` 写“不要拿原邮箱反复去试”，没有把“说不准”当成“可以”。
- OpenAI `C2.advanced_security` 写“客服不能恢复”，`C4` 写普通号“客服可给一次性恢复”；`playbooks.lostLogin` 和成品的登录段都把高级账户安全单列为例外，不互相打架。
- OpenAI `F2.suspension_24h` 与 `F5.deactivated` 已拆开：一个是暴力相关的 24 小时临时停用，一个是“等 30 天不会恢复”，成品分别表述。
- Anthropic `D4` 记 `may` 并保留反例，成品写“有人出事、有人没事，说不准”，没有把 `may` 写成必然。
- Anthropic `A3.apple_login` 是 `unknown`，`loginPaths` 没有 Apple，处置步骤也不依赖 Apple。
- 结果：**通过**。

### 4. `_裁决日志.md` 里每条冲突都有记录
- 带 `conflict` 的 fact 共 14 条，分别指向第 1～12、16 条，均有对应条目：
  - Anthropic：`A3.apple_login`→第 1；`A4`/`A5`→第 2；`A8`→第 7；`A9`→第 3；`C1`→第 4；`D4`→第 6；`E3`→第 5；`H2`→第 8。
  - OpenAI：`A7.email_change`→第 10；`B1.api_key_phone`→第 9；`C2.no_backup_codes`→第 11；`C4.support_recovery`→第 16；`D1.region`→第 12。
- 第 13、14、15、17 条是“同一官方页内两组说法容易混用”或“旧证据替换”，虽未写进 `conflict` 字段，也一并记录，避免下游误读。
- 结果：**通过**。

### 5. 成品里没有内部词、没有英文缩写黑话
- 已扫描：成品中无 Muse、Grok、T17、“组 1”、文件路径、R-00x 等内部词；无 SSO、2FA、KYC、风控、节点、API、SDK、TOTP、FIDO、VoIP 等缩写。
- 保留的英文仅为品牌或产品名（Google、Apple、Microsoft、Gmail、WhatsApp、PayPal、Passkey）；`Passkey` 第一次出现时已用括号解释为“用指纹、人脸或设备锁代替密码”，`两步验证` 也已在第一次出现时解释。
- 结果：**通过**。

## 四、其他说明

- 原料里“多人遇到过”的事实都按 `tested` 记，至少保留 2 条独立来源；只有单一来源或存在相反报告的记 `rumor` 或降为 `unknown`。
- 部分原料条目只给了链接、没有抄英文原句（尤其是社交平台亲历帖和第三方核查），`sources.quote` 使用原料中已有的中文结论/转述，未改写结论、未补造原文；链接与查于日期保留，便于 Alma 抽样回查。
- 成品中的建议（如“别只留一种两步验证方式”“别长期挂机房网络”）都不是新事实，是从对应事实推出的保守做法；每条都能在上表找到依据。
- 本轮没有修改任务卡、契约、fixture 或 `workplace/knowledge/schema.ts`；只在 `workplace/knowledge/digest/` 下产出 5 个文件。

## 五、第一批扩展自检（2026-11-29）

- 范围：第一批 13 个平台全部完成，加上试点 2 个，共 20 张卡、948 条事实（Google 拆 gemini / google-play，x-grok 拆 x / grok / x-grok，meta-muse 拆 meta / meta-muse，workbuddy 并入 codebuddy）。
- 自检 1（结构）：20 个 JSON 全部可解析；顶层字段齐全；fact id 全局唯一（948 条无重复）；非 unknown 事实都有至少 1 条 source；source 均为 `{url, quote, date}`。
- 自检 2（证据）：`sources.quote` 里带「（转述）」的事实，`evidence` 一律不高于 `tested`；剩下 `official` 的引文都是逐字原文。原料里只有单一来源的，按 `rumor` 或 `unknown` 记。
- 自检 3（词表）：`loginPaths` / `recovery` / `twofa` / `payVia` / `upstream` 同一含义统一 token；`backup_codes`、`recovery_codes` 统一为 `recovery_codes`；`authenticator_app`、`totp` 统一为 `authenticator`；`phone_number` 统一为 `phone`；`wechat_id` 统一为 `wechat`。
- 自检 4（strictness）：20 张卡都有 `level` / `why` / `factIds` / `signals`；`factIds` 均能在本卡内找到；`signals` 只使用 `region`、`ip`、`device`、`phone`、`payment`、`content`、`multiAccount`。产品面与上游不同档的已在 `why` 里说明（gemini、google-play、x-grok、meta-muse）。
- 自检 5（成品）：20 个 MD 都具备五段固定结构；没有内部代号、文件路径、R-00x；没有 SSO、2FA、KYC、风控、节点、API、SDK、TOTP、FIDO、VoIP 等缩写；英文只保留品牌和产品名。
- 自检 6（不自相矛盾）：封禁后不提供绕封路径；`strictness` 等级与卡内封禁事实方向一致；地区限制与登录方式、付款步骤互相印证。
- 本轮仍未修改任务卡、契约、fixture 或 `workplace/knowledge/schema.ts`；只在 `workplace/knowledge/digest/` 下产出卡片与日志。
