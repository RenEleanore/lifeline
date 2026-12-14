# Lifeline（生命线）— 懂平台风控规矩的个人账号家底图

> **起源很简单**：我手里海外账号、邮箱、手机号、付款卡、代理节点太多，人脑根本理不清谁绑着谁——一旦某个主邮箱或手机号出事，连着挂掉一串号。所以才做了这样一张**能看懂平台风控规矩、还能模拟多米诺倒塌的个人账号图**。

🌐 **在线立即体验（PWA，纯本地运行、绝不上传任何数据）**：[https://reneleanore.github.io/lifeline/](https://reneleanore.github.io/lifeline/)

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

- **5. 查平台风控知识库（20 平台 · 948 条带出处事实）**：不靠模型猜，每条平台规则均带证据等级（官方写明 / 社区实测 / 传言）与来源链接：

  ![查平台风控知识库](docs/images/05-kb-platform.png)

- **6. 网盘备份 & AI Skill 三档隐私互通**：支持将 `.lifeline.json` 直接拖进页面出图，导出可选 `full`（全量存个人网盘）、`masked`（脱敏喂给 AI）、`structure`（纯拓扑求助）：

  ![三档隐私导入导出弹窗](docs/images/06-backup-io.png)

---

## 为什么不只是一个普通思维导图？

| 痛点 | 传统工具的局限 | Lifeline 的解法 |
|---|---|---|
| **号多理不清** | 密码管理器只存账号密码，看不出“A 依赖 B”的拓扑 | **纯本地离线关系图**（`demo/index.html`），一眼看出谁是牵一发动全身的“命门” |
| **死图不懂规矩** | XMind 只会画线，不知道“Claude 不能改邮箱” | 注入 **20 平台 / 948 条带证据等级的风控事实库**（`lifeline-kb`），自动标红矛盾和单点死穴 |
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
                             20 个核心平台 · 948 条带出处事实
```

---

## 快速体验（无需安装任何依赖）

1. **看离线关系图 / PWA 安装**：直接用浏览器打开 [demo/index.html](demo/index.html)（或 GitHub Pages 在线地址）。纯前端本地运行，支持浏览器地址栏一键「安装应用」离线使用；内含「指南」页签新手引导，把 `.lifeline.json` 拖进页面任意位置即可出图。
2. **三档隐私无痛导入导出 & 增量补丁**：点击左下角「网盘备份 / 协议导入」按钮（`⇅`），支持导出 `full`（全量存个人网盘）、`masked`（脱敏版喂 AI）、`structure`（纯拓扑）和压缩直达链接（`#pz=`），也支持粘贴 AI 回复的 `lifeline-patch/0.1` 局部增量补丁直接预览合并。
3. **本地双向自动同步（推荐电脑端配合 AI 使用）**（需 Node.js >= 18）：
   ```bash
   node engine/serve.mjs
   ```
   自动初始化档案并打开 `http://127.0.0.1:18790/`：你在网页里修改会自动写回磁盘，AI 改完本地 JSON 后网页 2.5 秒内自动同步刷新。
4. **跑一遍确定性图谱推演**：
   ```bash
   node engine/analyze.mjs schema/lifeline-profile.example.json
   ```
   也可以指定模拟某个节点出事（例如 Google 主力号 `a_google_main`）：
   ```bash
   node engine/analyze.mjs schema/lifeline-profile.example.json a_google_main
   ```
5. **运行自动化测试与知识包同源校验**：
   ```bash
   npm test
   npm run sync-pack:check
   ```
6. **作为 Agent Skill 使用**：将 `skill/SKILL.md` 及本仓库目录挂载到支持 SKILL.md 的编码/助理 Agent（如 Claude Code、Codex、Antigravity 等），即可边聊天边生成你的脱敏账号档案图并按证据查风控。

---

## 目录说明

- `demo/index.html`：单文件离线关系图应用（PWA，零服务端依赖，含「指南」页）。
- `knowledge-pack/`：20 个核心平台（Claude、OpenAI、Cursor、Google、Apple、GitHub、PayPal、Telegram、X 等）共 948 条结构化事实、证据等级（`official` / 社区 / `unknown`）与裁决日志 `_rulings.md`。
- `engine/analyze.mjs`：纯函数确定性推演引擎（命门识别、`impossible` 冲突拦截、多米诺骨牌失效推演 `simulate`、安全换绑清单 `migrate`）。
- `engine/serve.mjs`：零依赖本地双向同步服务器（自动注入本地同步标记，支持实时读写 `.lifeline.json`）。
- `scripts/sync-pack.mjs`：零依赖同源同步与校验脚本（确保 `knowledge-pack/` 与 `demo/index.html` 内嵌 `window.DIGEST` 一致）。
- `schema/`：`lifeline-profile.example.json`（健康基线示例）与 `lifeline-profile.conflict-demo.json`（冲突演示档案）。
- `test/`：零依赖 `node --test` 自动化测试套件。
- `skill/SKILL.md`：AI 助手接入说明（聊天建图 + `lifeline-patch/0.1` 增量补丁 + 强制调引擎 + 强制按 `factId` 溯源）。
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
