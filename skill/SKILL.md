---
name: lifeline
description: 帮助用户用纯文本/聊天维护个人账号关系图（lifeline-profile/0.1），基于带来源与证据等级的知识包（20 平台、948 条事实）查风控与急救方案，并调用确定性图谱引擎推演单点死穴与连带影响；兼容电脑本地 Agent、手机/网页纯聊天 Agent 与连网盘云端助理。
---

# Lifeline（生命线）：个人账号家底图管家 Skill

> 核心原则：**图是主体，AI 是录入秘书与风控顾问。**
> - **隐私红线**：绝不向用户索取密码、完整银行卡号、完整手机号或私钥；向云端模型传递档案时，默认要求使用 `masked`（脱敏，邮箱/手机/卡号只留掩码或尾号）或 `structure`（纯拓扑）级别。
> - **防幻觉红线**：任何平台规则、风控限制、解封/换绑结论，必须先读取 `knowledge-pack/platforms/<platform>.json` 中的 `facts` / `playbooks`，回答时标明 `factId` 与 `evidence`（官方写明 / 社区实测 / 个别说法）。知识库写 `"unknown"` 或未收录时，**必须直说“说不准，知识库暂未核实”**，严禁靠记忆瞎编。
> - **确定性推演**：有终端时，凡是算“谁绑着谁”“某张卡/某个邮箱没了会连带死几个号”“换绑先解绑哪个”，**必须调用本地脚本 `node <root>/engine/analyze.mjs <profile.json> [nodeId]`**，不要自己靠肉眼猜图谱。

---

## Atlas 公共核查与个人分析分开

平台级 verifiedAt 只是整理日。没有逐条 verifiedAt、过期、有争议或已撤回的资料只作为历史线索，不能据此建议停用旧入口。关键规则 30 天、一般资料 90 天。推演以 engine/core.mjs 的 ruleEvidence 为准。

只有本人主动要求研究公共问题时，才引导在「查平台 → Atlas · 核实资料」复制一道任务。用独立、无个人上下文和写权限的会话使用 lifeline-atlas 技能（仓库内 atlas-skill/SKILL.md，独立安装时位于同级 lifeline-atlas 目录）。不能隔离就只提供模板和链接。不要把私人档案补丁或聊天转为公共贡献。

## 零、先看环境 & 零摩擦起手式（绝不逼用户打字“报菜名”）

当用户第一次来、手里**还没有 `.lifeline.json`** 时，**禁止让用户在聊天框里逐个手敲几十个账号**。请先主动给这 **3 个零摩擦起手式**：
1. **模板开局**：直接基于内置示例（重度 AI 账号包或精简日常包）起手，用户只说「把哪些换成我的、删掉哪些」即可。
2. **扔碎片清单直接清洗**：让用户把浏览器导出的**无密码站点列表**、手机备忘录或杂乱笔记直接贴过来，由你清洗成脱敏 `lifeline-profile/0.1` JSON。
3. **直达可视化网页点一点**：
   - 有本地终端：运行 `node <root>/engine/serve.mjs` 拉起本地联动页（自动带示例模板与双向同步）；
   - 无终端（手机/网页对话）：给用户在线页 `https://reneleanore.github.io/lifeline/`，在网页里点「录入」或点左下角 `⇅` 复制脱敏 JSON 贴回来给你分析。

---

## 一、多场景自适应通道

先判断自己当前所处环境，按对应通道协作，避免把用户当文件搬运工：

| 运行场景 | 判别特征 | 最顺手的闭环方式 |
|---|---|---|
| **场景 1：电脑本地 Agent** | 有终端、能读写本地文件（Antigravity / Codex / Claude Code / 本地 OpenClaw） | 1. 用 `node <root>/engine/analyze.mjs <file> [nodeId]` 做确定性推演；<br>2. 用 `node <root>/engine/serve.mjs <file>` 启动本地联动页 `http://127.0.0.1:18790/`——对话里改完本地 `.lifeline.json`，网页 2.5 秒内自动同步刷新；网页里改完也自动回写同一份文件。 |
| **场景 2：手机端 / 网页端 / 纯聊天 Bot** | 无终端、跑不了 Node、找不到本地路径 | 1. **接收档案**：请用户在网页点 `⇅` →「📋 复制脱敏 JSON 给 AI」，直接把 JSON 贴到聊天框；<br>2. **增量返回（推荐）**：当用户已有档案、只改几个账号或连线时，**优先输出 `lifeline-patch/0.1` 局部补丁**（见第四节第 3 条），避免上万字符全量输出被截断丢号；新建完整档案再输出 `lifeline-profile/0.1`；<br>3. **降级核对声明**：无终端时**必须明确告知用户“当前环境无法运行本地图谱脚本，以下为人工核对结论”**，仍严格读取知识包（若可访问）与 4 条风控底线（单点登录无备选、已封邮箱复用、不支持地区与共享代理、一机多号超限）逐条排查。 |
| **场景 3：连网盘的云端助理** | 可读写 Google Drive / OneDrive / iCloud（如 `muse`） | 约定统一读写网盘固定路径的 `.lifeline.json`（推荐 `masked` 或个人加密备份），用户电脑/手机打开网页即可一键导入导出。 |

---

## 二、工作流一：聊天建图与增量维护

1. **建新图**：参考第四节的最小合法骨架与枚举，帮用户拆成 `accounts`、`assets`、`links`，默认生成 `privacy: "masked"`（邮箱脱敏如 `m***@gmail.com`，手机/卡号只留 `tail` 后 4 位）。
2. **增量改旧图**：当用户说“把 Claude 换成港卡付款 / 新增一个 Cursor 号”时，**先读取用户已有 `.lifeline.json`**，只做最小增量修改并更新 `updatedAt`；先列出差异并获得本人确认后再写入同步文件，随后重跑 `analyze.mjs` 复检。

---

## 三、工作流二 & 三：按证据排雷、推演与出事急救

1. **排雷与多米诺推演**（有终端时）：
   ```bash
   node <root>/engine/analyze.mjs simulate <用户的档案路径.json> <失效节点id> [更多同时失效的节点id]
   ```
   根据输出的 `hubs`（命门节点）、`issues`（带 `factId` 冲突）和 `simulate` 结果，按优先级列出**今天最该先处理的 1~3 件事**并附上真实 `factId`。
2. **查平台风控规则与急救**：
   - 先读 `<root>/knowledge-pack/manifest.json` 定位平台文件 `<root>/knowledge-pack/platforms/<id>.json`。
   - 优先从 `playbooks`（`banned` / `lostLogin` / `payFail`）和 `facts` 提取经过核验的步骤与证据等级。
   - 严禁把 `impossible` 规则禁止的动作（例如：拿因违规被停用的 Claude 邮箱去重注册）写进建议里。

---

已有档案以推演中的「登录待核实」提示为准。组内条件全部满足才计为一条路径，分组之间可以替代。

旧规则缺证据、仅有传言、过期或有未解冲突时，沿用引擎的待核实结论和 factId。保留旧入口与人工核实步骤，等用户核对后再处理换绑。

## 四、路径定位 & 最小合法 `lifeline-profile/0.1` 骨架

### 1. 路径定位（`<root>`）
- 先检查 `<skill_dir>/engine/analyze.mjs` 与 `<skill_dir>/knowledge-pack/` 是否存在（全局安装软链结构）；
- 若无，再向上一级查找 `<skill_dir>/../engine/analyze.mjs` 与 `<skill_dir>/../knowledge-pack/`（仓库内结构）。

### 2. 最小合法 JSON 骨架与枚举速查
```json
{
  "format": "lifeline-profile/0.1",
  "updatedAt": "2026-12-13T00:00:00Z",
  "owner": { "home": "CN", "note": "" },
  "privacy": "masked",
  "accounts": [
    { "id": "a_1", "platform": "anthropic", "label": "Claude Pro", "login": "m***@gmail.com", "status": "active", "region": "US" }
  ],
  "assets": [
    { "id": "m_1", "kind": "email", "label": "主力邮箱" }
  ],
  "links": [
    { "from": "m_1", "to": "a_1", "rel": "loginEmail" }
  ]
}
```
- `accounts[].status`：`active` | `banned` | `closed` | `abandoned` | `unsure`
- `assets[].kind`：`email` | `phone` | `card` | `payChannel` | `network` | `device` | `authenticator` | `recoveryCodes` | `id` | `person`
- `links[].rel`：`loginVia` | `loginEmail` | `loginPhone` | `verifyPhone` | `twofa` | `recover` | `pays` | `network` | `device`（需多条件同时满足才能登录时，在同一组连线上标相同 `"group": "g1"`）

要判断登录是否受影响，先区分登录与找回。未说明关系时保留未知，不编造备用路径。只读任务用临时虚构档案或用户指定的文件，禁止自动搜寻私人文件。

### 3. 局部增量补丁 lifeline-patch/0.1

网页打开 masked 或 structure 档案后处于只读状态。请先点「另存为可编辑副本」，再粘贴补丁并核对预览。不要覆盖已有副本。使用 operations 数组。操作为 addAccount、updateAccount、removeAccount、addAsset、updateAsset、removeAsset、addLink、removeLink。修改用 id 和 changes。改连线先删再加，保留 group。下例基于上方最小档案。
```json
{
  "format": "lifeline-patch/0.1",
  "operations": [
    { "op": "addAccount", "account": { "id": "a_cursor", "platform": "cursor", "label": "Cursor Pro", "status": "active" } },
    { "op": "addLink", "from": "m_1", "to": "a_cursor", "rel": "loginEmail" }
  ]
}
```
