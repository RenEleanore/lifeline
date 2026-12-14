# 11 Skill 与网页版协作及真实场景需求评审（含全链路实测与 P0–P2 改造清单）

> 评审范围：`D:\Project\Formal\Lifeline\lifeline1.0`（HEAD `f385b16`，未改产品代码、未 push）  
> 评审日期：2026-12-14  
> 评审方法：源码核对 + `engine/analyze.mjs` 实跑 + `engine/serve.mjs` 双向同步实测 + Edge Headless CDP（1440×900 桌面 / 390×844 手机窄屏）全链路走查

---

## 一、核心拷问：现在这套做法，合理吗？方便吗？能达到目的吗？

先给直白的结论：**方向非常对，但现在的落地状态是“名义一体、实质分裂”的半成品**。如果用户真的按现在的设计去日常管理 30–50 个账号，会在**数据互通**、**结论一致性**和**手机端反复搬运**三个环节明显受阻，甚至被网页端给出**误导性安全判断**。

| 维度 | 现状判定 | 真实原因（全部经本轮实测确认） |
|---|---|---|
| **合不合理** | 架构理念合理，**双引擎双数据实现不合理** | 理论上“网页 + Skill + 推演引擎 + 知识包”共用 `lifeline-profile/0.1`；实际上网页（`demo/index.html`）运行着一套历史演进的内部数据结构与规则引擎，和 `engine/analyze.mjs` **结论互相打架**。 |
| **方不方便** | 电脑本地联动雏形好，**手机端与冷启动不顺手** | ① 电脑端 `serve.mjs` 支持双向自动同步；但手机/纯聊天 Bot 每次改动都要人工复制上万字符 JSON 来回粘贴，且直达链接 `>12KB` 直接不可用；② 页面默认先塞 40 号重度示例，和新手引导、本地初始化的 7 号示例打架。 |
| **能不能达到目的** | **部分达成，但存在“假安全”风险** | 查平台风控、看依赖拓扑已可用；但实测同一份 `lifeline-profile.example.json` 在模拟「Google 主力号失效」时，`analyze.mjs` 报 **4 个号失联**，网页端却判其中 3 个为 **ok（没事）**；网页删掉的连线在同步/导出后还会**僵尸复活**。 |

---

## 二、理顺关系：Skill 与网页版到底谁主谁辅？

当前 `skill/SKILL.md` 的一句定位是对的：**「图是主体，AI 是录入秘书与风控顾问」**。但这句话没有落到工程边界上。要把两者真正配合好，必须把各自最擅长的活切清楚，并用**同一份数据协议 + 同一套计算引擎**底座锁死：

### 2.1 角色分工矩阵（不抢活、不重复造轮子）

| 能力项 | 网页版（`demo/index.html`）负责什么 | AI Skill（`skill/SKILL.md`）负责什么 |
|---|---|---|
| **第一定位** | **可视化工作台与离线应急底盘**（人眼看全景、点选聚焦、桌面/手机随时离线打开） | **智能录入秘书与定制急救顾问**（把人的大白话/碎笔记变成图，结合现状出今晚的行动剧本） |
| **冷启动录入** | 点选常用软件、导入浏览器密码 CSV、小规模手动加号 | 接收杂乱文本/备忘录/多段截图描述，清洗生成脱敏 `lifeline-profile/0.1` |
| **日常维护** | 改单条状态、勾选“已备份”、点抽屉调整个别连线 | **批量修改**（例如“把这 6 个号从旧卡改到港卡”“批量补上这周用过的日本节点”） |
| **体检与推演** | 直观画红线、多米诺可视化分组、进度勾选型换绑清单 | 按 `analyze.mjs` 输出优先排序的「今天先改哪 1~3 件事」并引用 `factId` 讲清为什么 |
| **出事急救** | 按平台查询标准风控规矩、步骤、报错原文 | 结合用户实际关联的设备/邮箱/卡/地区，生成**贴合当前档案的个性化急救顺序** |
| **隐私边界** | 在本地持有 `full` 全量档案，按需导出 `masked` / `structure` | **默认只接触 `masked` 或 `structure` 档案**，不碰密码、完整卡号、完整手机号 |

### 2.2 必须守住的三条工程铁律（解决“两张皮”根因）

1. **同一份数据模型无损往返**：网页内部数据结构（`CUR`）与 `lifeline-profile/0.1` 互转必须做到 **0 业务字段丢失**（订阅金额/周期、节点使用记录 `env.nodes`、漫游停卡标记 `longAbroad`、宿主账号 `asset.account`、设备归属、本地工具清单）。
2. **同一套推演与校验逻辑**：网页的 `simulateLoss` / `accIssues` 与 `engine/analyze.mjs` 不能各算各的。理想形态是通过构建脚本把 `engine/analyze.mjs` 的核心纯函数逻辑和 `knowledge-pack` 打包进 `demo/index.html`，**确保“网页算的 = Skill 算的”**。
3. **明确的档案主权与只读边界**：
   - `privacy: "masked"` / `"structure"` 定位是**传阅/喂 AI 的视图快照**；网页导入后若用户尝试直接当主档案修改，必须明确提示或另存为本地主档案（否则用脱敏版覆写掉了自己原本的 `full` 本地档案，真实备注和未脱敏标识就丢了）。

---

## 三、五大真实场景全链路拆解（现在怎么用 vs 问题在哪 vs 怎么改才顺手）

### 场景 1：首次冷启动建图（用户手里有 30–50 个号，第一次打开）

- **用户现在怎么操作**：
  - *路径 A（纯网页）*：打开网站 → 默认看到虚构人物「阿杰（40 个号）」→ 点「+ 录入」选择「两步建档 / 导入密码表 CSV / 粘贴笔记」→ 录入后左侧切换成「我的档案」。
  - *路径 B（有电脑 Agent）*：装好 Skill → 对 AI 说“帮我建生命线档案” → AI 本地跑 `node engine/serve.mjs` → 自动初始化 `my-accounts.lifeline.json`（复制了 **7 号示例**）并打开网页 → 用户把备忘录或密码表丢给 AI 清洗 → 网页 2.5 秒刷新出图。
  - *路径 C（手机/纯网页 Bot）*：打开网页点左下角/更多里的 `⇅` → 点「复制脱敏 JSON 给 AI」→ 贴给 ChatGPT/Claude → 发现复制出去的是示例阿杰，只好口述删改 → 再复制 AI 回的长 JSON 贴回网页。
- **哪里不合理 / 不方便 / 达不到目的**：
  1. **示例认知打架**：网页默认是 **39 个在用号（阿杰）**，指南页第 1 步也写死了“示例档案（39 个号），停用中国移动连带 13 个号”；但 `serve.mjs` 初始化却复制 **7 号示例**，导致用户按指南点进去完全对不上。
  2. **手机冷启动逻辑反了**：`SKILL.md` 和网页指南让手机用户“复制脱敏 JSON 给 AI”，但新手一开始**根本没有自己的档案**，复制示例反而增加了让 AI 删 40 个假号的麻烦。
  3. **密码 CSV 入口在手机上几乎无效**：手机浏览器/App 很少能方便地导出 Chrome 密码明文 CSV，手机端冷启动最自然的方式是**“语音/备忘录碎文本 → AI 清洗 → 导入”**或**“极简模板勾选”**。
  4. **图与文档失真**：AI 按 `lifeline-profile/0.1` 建好 `a_google_main` + `m_gmail_main (account: a_google_main)` 拖进网页后，网页没识别 `asset.account` 的宿主归属，导致图上 Gmail 和 Google 断了血缘关系。
- **改造建议**：
  - 区分 **「示例体验模式」** 与 **「我的空白/引导档案」**，新手冷启动优先给“带常见底子骨架的轻量模板（仅 1 个主力邮箱 + 1 个手机号 + 1 张卡）”，不再逼 AI 在 40 个假号上做减法；
  - 在 `⇅` 弹窗和「指南」里增加**「给 AI 的一键建图提示词模板（复制即发）」**，手机用户不用自己解释格式，贴一段话 + 自己的备忘录给任意 AI 就能吐出合法 JSON。

---

### 场景 2：日常增量维护（换了港卡、新开一个 Cursor、旧手机号注销）

- **用户现在怎么操作**：
  - *网页单改*：关系图点中节点 → 右侧边栏点「+ 添加 / 更换 / 全部编辑」修改。
  - *本地联动*：直接跟电脑上的 Agent 说“Cursor 改用港卡付款”，Agent 改完磁盘 `.lifeline.json`，网页 2.5 秒自动重载。
  - *手机配 AI 改*：打开网页 `⇅` → 复制脱敏 JSON（40 号约 1.5 万字符）→ 切去 AI App 粘贴并提要求 → AI 吐出完整新 JSON（经常被聊天框截断或中途偷懒省略部分账号！）→ 切回网页 `⇅` 粘贴解析。
- **哪里不合理 / 不方便 / 达不到目的**：
  1. **致命 Bug：网页删线后同步会“僵尸复活”**（实测确认）：在网页删掉 `a_claude_pro` 的 `m_gmail_main` 登录路，同步写回本地 JSON 后，该连线依然存在于 `links[]`（因为 `_profileMeta.links` 无脑保留所有历史连线）。
  2. **双向导出漏字段**（实测确认）：网页「阿杰」一旦通过 `lifeline-profile/0.1` 导出再导回，**订阅金额（每月总花费）、近期节点国家（`env.nodes`）、漫游停卡预警（`longAbroad`）全部丢失**，问题数从 33 跳变成 40。
  3. **手机端“整包来回搬运”极容易被 AI 截断丢号**：40 个号完整输出接近大模型单次输出舒服区上限，手机聊天 Bot 经常偷懒写 `// 其余账号同上`，用户粘回网页后**直接丢失 30 个号**！
  4. **无并发保护与状态标识**：`serve.mjs` 每 2.5 秒覆盖拉取，若网页刚打开弹窗编辑、AI 同时改磁盘，会静默覆盖；且用户不知道本地文件是不是最新。
- **改造建议**：
  - **支持增量补丁（`lifeline-patch/0.1` 或最小操作指令）**：在手机/网页对话场景下，AI 只需回 10 行 JSON 补丁（如 `{ "op": "updateAccount", "id": "a_cursor", ... }` 或只带修改的账号），网页端自动与本地现有档案合并、且在覆盖前显示**清晰变更预览（+1 新增 / ~2 修改 / -1 删除）**，彻底消灭“AI 偷懒截断丢全库”的隐患！
  - 修复 `internalDSToProfile` / `profileToInternalDS` 双向无损映射并移除僵尸 `_profileMeta.links` 逻辑。

---

### 场景 3：事前体检 & 换绑规划（换手机号、销卡、换邮箱之前）

- **用户现在怎么操作**：
  - 打开「我的账号 → 待处理」看红/橙风险；或打开「假如出事 → 换绑清单」，选定要停掉的手机号/卡/邮箱，按列表打钩、最后点同步到新项。
- **哪里不合理 / 不方便 / 达不到目的**：
  1. **网页体检 vs `analyze.mjs` 两套标准打架**：例如 `example.json` 上，网页不报 ChatGPT CN 地区与共享节点问题、不报 Cursor 单登录路问题，却因 `backup` 字段空给 5 个号报“没备份”；而 `analyze.mjs` 却把使用密码登录的主 Google 号误报成“只有 0 条登录路”。
  2. **换绑顺序缺“防踩死拦截”**：换手机号/换邮箱最怕“改一半卡死”（如先注销旧卡导致收不到原平台解绑验证码；或者像 Claude/Anthropic 根本**不支持改邮箱、不支持改验证手机**，清单却提示去平台改绑）。`knowledge-pack` 里明明已经有 `canChangeEmail`、`canChangePhone` 布尔值，但 `analyze.mjs` 的 `migrate()` 完全没用上！
  3. **手机端换绑列表空间拥挤**：实测 390px 下，换绑行左侧账号名被截断成 `Google 大号 ·…`，右侧按钮「同步到「英国 giffgaff」」重复占掉过半宽度。
- **改造建议**：
  - 在 `migrate()` 和网页「换绑清单」里接入 `canChangeEmail` / `canChangePhone`：**改不了的直接标红置顶为“不可直接换绑，需备用登录/新开迁移数据”**，而不是混在普通列表里；
  - 换绑列表行右侧在窄屏简写为「标为已换」或小图标按钮，留足空间显示账号名与具体的“依赖关系（登录 / 验证手机 / 找回）”。

---

### 场景 4：突发出事急救（半夜号被封 / 手机丢了 / 节点全挂）

- **用户现在怎么操作**：
  - 在「假如出事」选事由（号被封了 / 手机号没了 / 卡不能用了 / 梯子断了 / 邮箱进不去 / 设备丢了）→ 点受影响红/橙色卡片 → 看右侧“怎么办”；或去「查平台 → 号出事了」点报错排查。
- **哪里不合理 / 不方便 / 达不到目的**：
  1. **“设备丢失”时浏览器本地存储跟着设备没了**：指南虽说要导出存网盘，但网页端没有任何**“未备份变更计数提醒”**（例如“你已新建/修改 6 处，尚未导出备份”），真丢手机时用户在新设备上打开网页往往是空的或停在半年前。
  2. **出事演练中主链条传播断档**：实测 `example.json` 中，`a_google_main` 出事时网页 `simulateLoss` 漏掉了由其托管的 Gmail 邮箱（`m_gmail_main`）和 Google Play（`p_play`），把靠 Gmail 登录的 Cursor、GitHub 和靠 Google Play 付钱的 Claude 误判为“没事”，**最需要救的号反而没出现在“进不去”清单里**。
  3. **「假如出事」与「查平台急救包」联动偏弱**：用户演练或真出事时，通常先知道“我的某个手机号没了，影响 5 个号”，紧接着就要看“这 5 个号各自怎么救”。现在除了部分平台按钮跳转外，无法直接把当前出事节点 + 受影响清单**一键生成“给 AI 求助的脱敏急救包”**。
- **改造建议**：
  - 增加**“未备份变更提醒条”**（记录本地编辑次数/上次导出时间，超过阈值轻量提示一键导出或复制）；
  - 修复 `asset.account` 与 `payChannel` 的因果传播链；
  - 在「假如出事」结果底部增加**「📋 复制本次出事急救上下文给 AI」**按钮，直接把出事节点 + 受影响的脱敏列表 + 对应 `factId` 拼成一小段文本，手机上直接丢给 AI 出定制步骤。

---

### 场景 5：多设备接力与匿名求助（电脑整理完，手机看；或发帖问网友）

- **用户现在怎么操作**：
  - 导出 `full` 存网盘、在另一个设备打开网页拖入/选择文件；或导出 `structure` / 点「复制脱敏直达链接」发给别人看。
- **哪里不合理 / 不方便 / 达不到目的**：
  1. **直达链接 12KB 上限形同虚设**：实测 `bkCopyLink` 写死 `encoded.length > 12000` 就拒绝复制。40 个号的 `masked` JSON 约 18–22KB，Base64Url 编码后轻松突破 25KB——**重度用户最需要分享时恰恰复制不出来**。若先经浏览器原生 `CompressionStream('deflate-raw')` 压缩再编码，体积通常可压到 25%–30%，轻松装进 URL。
  2. **文档规则与代码冲突（只读/脱敏误覆盖风险）**：`docs/10-档案与知识包格式.md` 规定读入 `masked` / `structure` 时“只读不改”；但实际网页导入脱敏或纯拓扑档案后，不仅直接覆盖本地 `CUR`，还允许用户继续当真档案编辑并再导出 `full`，容易把真实标签和登录名洗成空白或脱敏星号。
  3. **`masked` 模式存在敏感词漏脱敏边界**：`internalDSToProfile` 只对 `account.login` 和 `asset.label(email/phone/card)` 做了脱敏，**没有对 `account.label`（即用户在“小号标签”里顺手填的邮箱/手机号，如“美区 13800001111”或“备用 abc@gmail.com”）脱敏**。

---

## 四、全链路实测摸底报告（纯实证，含命令、报错与对比数据）

### 4.1 昨晚未推提交 `f385b16`（及近期 `3cbffd6`–`50830a0`）专项核查

1. **「指南」页（`#vHelp`，`demo/index.html` L9742–9998）**：
   - **可用性**：桌面与 390px 手机端均正常渲染，TOC 锚点跳转、13 个手风琴折叠块、`名词解释`、GitHub Issues 外链、一键复制 `node engine/serve.mjs` 命令均可用，0 个运行时 JS 异常。
   - **发现问题**：
     - 「新手第 1 步」写死示例数据“39 个号、停用中国移动连带 13 个号”，与 `serve.mjs` 自动生成的 7 号示例不一致；
     - 只要点击切换进 `假如出事` tab 就立即把步骤 1 标为完成（`guideMark('drill')`），哪怕用户没实际做过演练；
     - 第 2、3 步指引写“左下角档案切换”，在手机端（顶部下拉切换）位置对不上。
2. **PWA Service Worker（`demo/sw.js`）**：
   - `CACHE_NAME` 已升至 `'lifeline-v0.1-10'`，HTML 采用 network-first 回退 cache，静态资源采用 stale-while-revalidate，已跳过 `/api/`。
   - 注册状态在 HTTP 静态服务下正常（`navigator.serviceWorker.controller === true`）。
   - **注意**：在非 `serve.mjs` 的普通静态 HTTP 服务（如 `python -m http.server` / GitHub Pages 本地调试 `127.0.0.1`）打开时，因 `startLocalSyncIfAvailable`（L9704）无条件在 `127.0.0.1`/`localhost` 发起 `fetch('/api/profile')`，导致浏览器控制台稳定产生 1 条 `404 (Not Found)` 红字报错（在 `serve.mjs` 下无此报错）。

### 4.2 桌面（1440×900）与手机窄屏（390×844）真浏览器走查

实测范围：Edge Headless CDP 分别在 `1440×900` 与 `390×844` 遍历 `graph`、`me`、`drill`、`kb`（含 `anthropic` 详情与开新号子页）、`help`、换绑清单、`dlgBackup`、`dlgAdd`、手机 `⋯` 更多菜单。

- **硬指标结果**：
  - JS 未捕获异常（`pageerror` / `console.error`）：**0 条**；
  - 断图（`naturalWidth === 0`）：**0 张**；
  - 手机 390px 整体横向溢出（`scrollWidth > innerWidth`）：5 个主 tab 及 KB 详情、换绑清单均 **390 === 390（无整页横向撑破）**；底部导航 `.rail / #navTabs` 正常悬浮在底部（`top: 784, height: 60`），5 个图标文字无换行挤压。
- **真实视觉与交互缺陷**：
  1. **【手机端】关系图悬浮操作条（`.lf-qbar`）遮挡左下缩放控件**：实测截图 `mob-graph.png` 显示，选中节点后出现的胶囊「已选：Google … 聚焦 编辑」直接压在 `36% +` 缩放条上方（均处于画布左下角），且上面两层工具栏把画布压缩得较扁。
  2. **【手机端】「假如出事」服务范围分段控件折行畸形**：`mob-drill.png` 中选中 `Google 大号` 后，「Google 整个停用 / 仅 YouTube 受限 / 仅 Gmail 受限」三个选项在窄屏下把文字强行折成两行（最后一个字“用 / 限”孤立掉在第二行），高度失调。
  3. **【手机端】「换绑清单」行内文字重度截断**：`mob-drill-migrate.png` 中列表左侧账号名被挤到仅剩 `Google 大号 ·…`，右侧「同步到「英国 giffgaff」」按钮宽度过长。
  4. **【平台详情页】已封账号副标题拼接语义错乱**：点击 `Claude` 平台详情时，已封账号行显示 `Claude 旧号（曾被封） 被封于 已封 ›`（因导入数据时缺少封禁日期字段，回退渲染出“被封于 已封”）。

### 4.3 引擎、同步与数据往返核对（核心实证）

1. **知识包与内嵌数据一致性（实跑自检脚本）**：
   - `knowledge-pack/manifest.json` 声明 `20` 平台、`948` 条 facts；实际加载 20 个 `.json` 与 20 个 `.md`，共 `948` 条 facts，**0 条重复 factId，0 条空答复**。
   - `demo/index.html` 内嵌 `window.DIGEST` 同为 `20` 平台、`948` 条 facts。
   - 20 个平台全部有 `playbooks`；`facts` 等级分布：`impossible: 32`、`will: 180`、`may: 116`、`info: 510`、`unknown: 110`；结构化 `machine` 字段共 `36` 条（涉及 8 个键：`canChangePhone`、`mergeSameEmail`、`canChangeEmail`、`accountsPerPhone`、`unsupportedCountries`、`forbidReuseBannedEmail`、`regionCheckBy`、`acceptVirtualCard`）。
2. **`DEMO_HEAVY`（40 号）经网页导出 `lifeline-profile/0.1` 再导回的损失**：
   - 导回前待处理问题：**33 条** → 导回后：**40 条**（多出 7 条假问题/漏报变化）；
   - **丢失字段**：`plan.cost`（订阅金额）、`plan.cycle`（计费周期）、`env.nodes`（近期多国节点记录）、`attrs.longAbroad`（长期漫游停卡标记）。
3. **网页编辑 + `serve.mjs` 双向同步实测**：
   - 真实 UI 修改 `Google 主力号` 备注 → 900ms 内通过 `POST /api/profile` 正确写回磁盘 JSON；
   - 外部修改磁盘 JSON 新增 `a_deepseek_test` → 3.2 秒内自动同步进网页 `CUR`；
   - **严重 Bug（删线复活）**：在网页 UI 将 `a_claude_pro` 的 `loginPaths` 删去 `m_gmail_main` 后，`serve.mjs` 写回磁盘的 JSON 里 `{ from: "m_gmail_main", to: "a_claude_pro", rel: "loginEmail" }` **依然存在**（L9134 无条件遍历 `_profileMeta.links` 导致）。
   - **隐藏隐患（外部调用绑定旧引用）**：L8747 将最初的 `commit` 绑定到 `window.__LF_V27__.commit`，而 L9243 才覆写词法变量 `commit` 加入 `pushLocalSync()`，导致通过测试钩子调用 `commit` 不会触发同步（页面 UI 正常走新 `commit`）。
4. **前端网页引擎 vs `engine/analyze.mjs` 实跑对比（统一使用 `schema/lifeline-profile.example.json`）**：

| 对比项目 | `engine/analyze.mjs` 实跑结果 | 网页版（`demo/index.html`）实跑结果 | 差异与原因分析 |
|---|---|---|---|
| **体检问题总数** | **11 条**（含 1 条 `impossible`） | **9 条**（含 1 条 `impossible`） | 两者各自套用完全不同的规则集 |
| **示例 `impossible` 冲突** | 命中 1 条（`a_claude_retry` 复用旧邮箱） | 命中 1 条（同上） | 两者均违反 `docs/10` 第 3.2 节“示例档案不能命中 impossible”的规定 |
| **主号用密码登录判断** | 误报 `a_google_main` “只有 0 条登录路” | 报“还没填登录方式”（orange） | `lifeline-profile/0.1` 缺少“独立密码/主号自带登录”的表达，两者皆把自管主号当成缺登录路 |
| **CN 地区 + 共享节点风险** | 报出 `Claude Pro`、`ChatGPT Plus` 等（共 6 条地区/手机提醒） | 仅报 `Claude 新试号` 未配梯子，**未报 `ChatGPT Plus` 和 `Claude Pro`** | 网页端规则认为只要配了梯子就不报，无视 `shared: true` 共享节点标记与 `CN` 不可用提示 |
| **未备份提醒** | 不检查（0 条） | 报 5 条（全部活跃号） | `analyze.mjs` 未实现 `backup.exportedOn` 检查 |
| **模拟「Google 主力号」失效** | **4 个号失联**（Claude Pro、ChatGPT Plus、Cursor Pro、GitHub） | **仅 1 个号失联**（ChatGPT Plus）；Claude Pro、Cursor、GitHub 全判 **ok** | **致命级分歧**：网页 `profileToInternalDS` 未建立 `m_gmail_main.account -> a_google_main` 的 `host` 边 |
| **模拟「港卡 `c_hk`」失效** | 列出节点相关中断，但 `p_play` 中介断联归类较粗糙 | `ChatGPT`/`Cursor` 判 `payfail`，**`Claude Pro` 判 `ok`** | **致命级分歧**：网页将 `c_hk -> p_play` 错塞成 `bind` 边，断卡后不沿 `payChannel` 传播到 `Claude Pro` |
| **知识卡 `machine` 规则利用** | 仅用到 `forbidReuseBannedEmail`、`accountsPerPhone`、`regions`（3/8） | 用到 `forbidReuseBannedEmail`、`acceptVirtualCard` 等（分散在 4 套旧表） | `canChangeEmail`/`canChangePhone` 未进入 `analyze.mjs` 的 `migrate()` |

### 4.4 开源门面、文档一致性与求职视角短板

1. **零自动化测试（求职 & 开源最大技术短板）**：仓库没有 `package.json` 或 `test/` 目录，既无引擎单元测试，也无往返保真测试和知识库一致性校验，与文档/简历宣称的“确定性图谱引擎 + 948 条事实一致性校验”不匹配。
2. **文档与目录现状不符**：
   - `docs/10-档案与知识包格式.md` 第 2.1 节描述了 `knowledge-pack/shared/{relations,regions,glossary}.json`，但仓库中**并无 `shared/` 目录**；
   - `README.md` 快速体验小节编号重复（`1. 2. 3. 3.`）、未介绍已上线的 `engine/serve.mjs` 本地双向同步和「指南」页、发布命令仍写旧文件夹 `cd lifeline-open`、6 张截图停留在无「指南」页的旧版。
3. **知识包时效风险**：20 个平台 `verifiedAt` 全部停留在 `2026-11-29`（截至 2026-12-14 已过两周），其中包含变动极快的 AI 服务（Cursor / Claude / Meta Muse / WorkBuddy），需补充“最后核对日期提醒”或按月校验机制。

---

## 五、P0 / P1 / P2 改造建议清单（待决策后进 worktree 实施）

### 🔴 P0：必修（逻辑断档 / 误导结论 / 数据丢失）

1. **修复 `profileToInternalDS` 宿主与付款中介传播链，统一“Google/卡失效”推演结论**
   - 把 `assets[].account`（Gmail 依附于 Google、Google Play 依附于 Google）正确建为图谱宿主因果边；修复 `card -> payChannel -> account` 的 `pays` 传递失效链路；确保 `simulateLoss(['a_google_main'])` 与 `analyze.mjs` 均能准确标出受影响的 4 个号及付款中断。
2. **修复 `internalDSToProfile` 双向无损转换与“删线僵尸复活” Bug**
   - 补全 `plan.cost`、`plan.cycle`、`env.nodes`、`attrs.longAbroad`、`localTools` 在标准协议中的规范字段与双向转换；
   - 清理 `_profileMeta.links` 无脑全量合并的逻辑（仅保留当前 `CUR` 依然存在的连线的原始附加元数据如 `rel` 类型/分组，已删除的连线绝不复活）。
3. **对齐前端与 `engine/analyze.mjs` 两套规则判定，消除同一份档案两套结论**
   - 在 `analyze.mjs` 中补全：① 主邮箱/自主账号用密码登录时，若已配 2FA/找回则不误报“0 条登录路”；② `shared: true` 共享代理提醒；③ `acceptVirtualCard` 检查；④ `migrate()` 接入 `canChangeEmail`/`canChangePhone` 阻塞警告；
   - 在 `demo/index.html` 中统一消费 `DIGEST` 事实与同一套判定口径。
4. **明确 `schema/lifeline-profile.example.json` 与一致性门禁规则的定位**
   - 拆分成两份或修正文档：要么在 `example.json` 保留正常演示、另建一个 `conflict-demo.json` 专门测 `impossible`，要么在 `docs/10` 区分“演示用冲突案例”与“健康基线示例”，不再让官方示例自己违反规范。
5. **补齐 `masked` 导出对 `account.label`（及笔记字段）的正则脱敏，加“导入脱敏档提示”**
   - 防止用户在小号名里顺手写了邮箱/手机号导致 `masked` 漏脱敏；网页读入 `masked`/`structure` 档时弹出明确横幅提示“当前为脱敏/只读快照，避免覆盖原有全量本地档案”。

### 🟡 P1：体验优化（手机顺手度、Skill 协作闭环与 UI 修复）

6. **落地「Skill + 手机端」增量协作与一键 Prompt 模板**
   - 支持最小增量更新（粘贴局部 JSON 补丁合并到当前档案，带改动 diff 确认弹窗），解决手机端 AI 输出完整 40 号 JSON 易被截断丢号的问题；
   - 指南/备份弹窗增加「复制 AI 建图提示词」和「复制本次出事急救上下文」两个一键按钮。
7. **用压缩编码突破直达链接 12KB 限制**
   - `encodeProfileBase64Url` 优先使用浏览器原生 `CompressionStream('deflate-raw')`（带向后兼容前缀，如 `#pz=`），让 40 号重度档案也能正常生成与打开直达链接。
8. **修复 390px 手机端 4 处细节瑕疵 + 未备份提醒**
   - 把关系图悬浮选中条 `.lf-qbar` 移到画布顶部或避开左下角缩放栏；
   - 修复「假如出事」`.seg` 窄屏文本换行畸形与「换绑清单」行文字截断；
   - 修复 `Claude` 详情页已封账号“被封于 已封”错位文案；
   - 指南页第 1 步文案动态读取当前数据集账号数，而非写死“39 个号 / 13 个号”，且真运行过推演才打勾；
   - `127.0.0.1` 非 `serve.mjs` 环境下先温和探测或静默处理，避免误报 404 红字；新增“未备份变更提示”。

### 🟢 P2：开源门面与求职加分项

9. **建立零依赖 Node 自动化测试套件（`node --test`）**
   - 覆盖：`knowledge-pack` 948 条事实完整性与 `machine` 一致性校验、`analyze.mjs` 核心拓扑/防连坐/换绑单元测试、`profile` 双向往返无损测试、核心场景端到端冒烟测试。
10. **构建脚本统一生成 + 更新 README 与截图**
    - 用脚本把 `knowledge-pack/`、`engine/analyze.mjs` 规则同步打包进 `demo/index.html`，消除手工双份维护；
    - 修正 `README.md` 序号错误、补上 `serve.mjs` 双向同步与「指南」页说明、把截图刷新为 5 页签最新版，并修正 `docs/10` 中不存在 `shared/` 目录的过时描述。

---

## 六、需 Eleanore 拍板的 4 个小决策

1. **网页与引擎同源方式**：下一轮改造是否把 `demo/index.html` 的静态内嵌拆成 `src/` + 零依赖构建脚本（仍输出单文件 `demo/index.html` 保持纯静态 PWA 零部署不变），还是继续手改单文件？
2. **手机端“增量更新”协议边界**：是否同意给 `lifeline-profile/0.1` 配套一个轻量的 `lifeline-patch/0.1`（或让网页端粘贴导入自动识别“完整档案 vs 局部补丁合并”）？
3. **官方示例 `example.json` 的处理**：要把目前内置在 `example.json` 里故意演示违规的 `a_claude_retry` 保留为“演示冲突”（修改 `docs/10` 规范说明），还是把它拆到单独测试夹具、让 `example.json` 保持 0 `impossible`？
4. **首屏默认数据集**：首次打开网页（无本地档案时），继续默认展示 40 号重度「阿杰」，还是改为“轻量干净起手包 + 右上角一键切换重度示例”？
