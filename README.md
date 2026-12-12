# Lifeline（生命线）— 懂平台风控规矩的个人账号家底图

> **起源很简单**：我手里海外账号、邮箱、手机号、付款卡、代理节点太多，人脑根本理不清谁绑着谁——一旦某个主邮箱或手机号出事，连着挂掉一串号。所以才做了这样一张**能看懂平台风控规矩、还能模拟多米诺倒塌的个人账号图**。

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

1. **看离线关系图 / PWA 安装**：直接用浏览器打开 [demo/index.html](demo/index.html)（或 GitHub Pages 在线地址）。纯前端本地运行，支持浏览器地址栏一键「安装应用」离线使用；把 `.lifeline.json` 拖进页面任意位置即可出图。
2. **三档隐私无痛导入导出**：点击左下角「网盘备份 / 协议导入」按钮（`⇅`），支持导出 `full`（全量存个人网盘）、`masked`（脱敏版喂给 AI）、`structure`（纯拓扑）三种 `.lifeline.json`，也支持把 AI Skill 生成的档案直接拖回网页还原整张图。
3. **跑一遍确定性图谱推演**（需 Node.js >= 18）：
   ```bash
   node engine/analyze.mjs schema/lifeline-profile.example.json
   ```
   也可以指定模拟某个节点出事（例如主力 Gmail `m_gmail_main`）：
   ```bash
   node engine/analyze.mjs schema/lifeline-profile.example.json m_gmail_main
   ```
3. **作为 Agent Skill 使用**：将 `skill/SKILL.md` 及本仓库目录挂载到支持 SKILL.md 的编码/助理 Agent（如 Claude Code、Codex、Antigravity 等），即可边聊天边生成你的脱敏账号档案图并按证据查风控。

---

## 目录说明

- `demo/index.html`：单文件离线关系图应用（v29 设计稿，零服务端依赖）。
- `knowledge-pack/`：20 个核心平台（Claude、OpenAI、Cursor、Google、Apple、GitHub、PayPal、Telegram、X 等）共 948 条结构化事实、证据等级（`official` / 社区 / `unknown`）与裁决日志 `_rulings.md`。
- `engine/analyze.mjs`：纯函数确定性推演引擎（命门识别、`impossible` 冲突拦截、多米诺骨牌失效推演 `simulate`、安全换绑清单 `migrate`）。
- `schema/lifeline-profile.example.json`：脱敏示例档案（`lifeline-profile/0.1`）。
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
