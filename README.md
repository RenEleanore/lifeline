# Lifeline（生命线）— 懂平台风控规矩的个人账号家底图

> **起源很简单**：我手里海外账号、邮箱、手机号、付款卡、代理节点太多，人脑根本理不清谁绑着谁——一旦某个主邮箱或手机号出事，连着挂掉一串号。所以才做了这样一张**能看懂平台风控规矩、还能模拟多米诺倒塌的个人账号图**。

🌐 **在线立即体验（PWA，纯本地运行、绝不上传任何数据）**：[https://reneleanore.github.io/lifeline/](https://reneleanore.github.io/lifeline/)

**Atlas 协作试点**　从「查平台 → Atlas · 核实资料」选择一道公开问题。可自行查原文，也可复制给独立 Agent。本机检查通过后可直接打开 GitHub 预填提案，由本人确认提交。每天自动归并，人工复核后的公共参考随应用更新。详见[贡献与审核流程](docs/14-Atlas与Agent协作.md)和[独立公共核查 Skill](atlas-skill/SKILL.md)。

![Lifeline 全局账号家底关系图](docs/images/01-graph-overview.png)

---

## 产品界面一览（6 大核心模块，全脱敏示例数据）

- **1. 全局关系图（命门一目了然）**：一张图看清「手机/邮箱/设备 → 主账号 → 各平台账号 → 付款与梯子」四层拓扑，红色连线直接标出单点死穴（见上方封面图）。
- **2. 单点聚焦导图（拆清上下游依赖）**：双击或点击顶部「🎯 聚焦」，把任意核心账号放正中间，左侧列出「靠谁登录与找回」、右侧列出「谁靠着它」，换绑、排雷不用翻来翻去：

  ![聚焦导图视图](docs/images/02-graph-focus.png)

- **3. 我的账号仪表盘（健康度与花费盘点）**：自动汇总账号健康状况、平台严格度分布、最牵动全局的账号 TOP，以及每月订阅总花费：

  ![我的账号仪表盘](docs/images/03-my-accounts.png)

- **4. 假如出事 · 多米诺推演（事前演练与急救）**：假设某个手机号没了、卡失效或主号被封，立即算出几个人失联、几个能靠备用路救回、影响多少月费，并附带可直接操作的处置步骤：

  ![假如出事多米诺推演](docs/images/04-drill-simulate.png)

- **5. 查平台知识库（20 平台 · 948 条历史资料）**　初始盘点有 101 条缺少 HTTP(S) 出处。平台整理日期不能替代单条核验。缺证据、过期或有争议的规则仅供核实。

  ![查平台风控知识库](docs/images/05-kb-platform.png)

- **6. 网盘备份 & AI Skill 三档隐私互通**：支持将 `.lifeline.json` 直接拖进页面出图，导出可选 `full`（全量存个人网盘）、`masked`（脱敏喂给 AI）、`structure`（纯拓扑求助）：

  ![三档隐私导入导出弹窗](docs/images/06-backup-io.png)

---

## 为什么不只是一个普通思维导图？

| 痛点 | 传统工具的局限 | Lifeline 的解法 |
|---|---|---|
| **号多理不清** | 密码管理器只存账号密码，看不出“A 依赖 B”的拓扑 | **纯本地离线关系图**（`demo/index.html`），一眼看出谁是牵一发动全身的“命门” |
| **平台条件随时变化** | 换绑邮箱有哪些前提？ | 查看历史资料和公开来源，在停用旧入口前核实账号类型、登录方式和例外 |
| **号多录图太累** | 手填几十个账号表单很痛苦，出事时更没空画 | 把 **AI Skill** 当作图的“录入秘书”：聊天说两句自动生成 `.lifeline.json`，拖进网页立刻出图 |
| **怕隐私泄露** | 把全部账号家底喂给云端 AI 极不安全 | **数据与知识彻底解耦 + 三档隐私协议**（`full` 仅本地、`masked` 脱敏给 AI、`structure` 纯拓扑） |

---

## 整体架构

```text
  [ 纯本地离线关系图 (demo/index.html) ]  <─── 拖入/导出 ───>  [ 个人档案 lifeline-profile (.json) ]
             │                                                     ▲  (full / masked / structure)
             ▼                                                     │  聊天录入 & 维护
  [ 确定性推演引擎 (engine/analyze.mjs) ]                   [ AI 录入秘书 & 风控管家 (skill/SKILL.md) ]
             ▲                                                     │
             └────────────── 按 factId 溯源（防模型幻觉） ──────────┘
                                       │
                        [ 开源平台风控知识包 (knowledge-pack/) ]
                             20 个核心平台 · 948 条历史资料
```

---

## 快速体验（无需安装任何依赖）

1. **看离线关系图 / PWA 安装**：直接用浏览器打开 [demo/index.html](demo/index.html)（或 GitHub Pages 在线地址）。首屏可以选择轻量起手包、40 号示例或导入档案。「指南」包含推演、录入和备份三个步骤。纯前端本地运行，支持浏览器地址栏一键「安装应用」离线使用；把 `.lifeline.json` 拖进页面任意位置即可出图。
2. **三档隐私无痛导入导出**：点击侧栏 `⇅`（手机在顶部右侧「⋯」中），支持导出 `full`（全量存个人网盘）、`masked`（脱敏版喂给 AI）、`structure`（纯拓扑）三种 `.lifeline.json`，也支持把 AI Skill 生成的档案直接拖回网页还原整张图。脱敏和纯拓扑档案以只读快照打开，可另存为可编辑副本。备份弹窗可复制建图提示词和脱敏直达链接。
3. **跑一遍确定性图谱推演**（需 Node.js >= 18）：
   ```bash
   node engine/analyze.mjs schema/lifeline-profile.example.json
   ```
   也可以指定模拟某个节点出事（例如主力 Gmail `m_gmail_main`）：
   ```bash
   node engine/analyze.mjs schema/lifeline-profile.example.json m_gmail_main
   ```
4. **与本地 Agent 联动**：运行 `node engine/serve.mjs [档案路径]`。打开终端显示的地址，网页编辑与本地 JSON 双向同步，写入前会在档案旁的 `.lifeline-history` 保存快照。
5. **在手机上用 AI 批量修改**：请 AI 返回 `lifeline-patch/0.1`，粘贴到备份弹窗，核对新增、修改和删除预览后确认合并。
6. **作为 Agent Skill 使用**：将 `skill/SKILL.md` 及本仓库目录挂载到支持 SKILL.md 的编码/助理 Agent（如 Claude Code、Codex、Antigravity 等），即可边聊天边生成你的脱敏账号档案图并按证据查风控。

---

独立交互样板见 [液态玻璃预览](demo/glass-preview.html)。

## 构建与测试

使用 Node.js 18 或更新版本，在仓库根目录运行 `npm run build` 和 `npm test`。构建会根据 `src/`、示例档案和知识包重新生成 `demo/index.html`。运行 `npm run sync-pack:check` 核对内嵌知识包。

## 目录说明

- `demo/index.html`：单文件离线关系图应用（v29 设计稿，零服务端依赖）。
- `knowledge-pack/`：20 个核心平台（Claude、OpenAI、Cursor、Google、Apple、GitHub、PayPal、Telegram、X 等）共 948 条历史资料、证据等级（`official` / 社区 / `unknown`）与裁决日志 `_rulings.md`。
- `engine/core.mjs` 与 `src/profile.mjs`：网页和 Node 共用的推演、规则和档案转换。`engine/analyze.mjs` 是命令行入口，`engine/serve.mjs` 提供本地联动。
- `schema/lifeline-profile.example.json`：无 `impossible` 冲突的脱敏标准档案。`schema/lifeline-profile.conflict.example.json` 演示 Claude 已封邮箱复用冲突。
- `skill/SKILL.md`：AI 助手接入说明（聊天建图 + 强制调引擎 + 强制按 `factId` 溯源）。
- `docs/10-档案与知识包格式.md`：完整数据协议与一致性校验规范。

---

## 3 步发布到你的 GitHub（含免费在线演示页）

```bash
cd lifeline-open
git init
git add .
git commit -m "init: Lifeline v0.1 (offline graph + 20-platform KB + deterministic engine + skill)"
# 在 GitHub 新建空仓库 lifeline 后执行：
git branch -M main
git remote add origin https://github.com/<你的用户名>/lifeline.git
git push -u origin main
```
推上去后，在 GitHub 仓库的 **Settings → Pages → Source** 选 `main` 分支根目录，或把 `demo/` 配成静态站点，别人就能直接点开网页看图。

---

## License
MIT
