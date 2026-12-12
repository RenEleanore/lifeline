---
name: lifeline
description: 帮助用户用纯文本/聊天维护个人账号关系图（lifeline-profile/0.1），基于带来源与证据等级的知识包（20 平台、948 条事实）查风控与急救方案，并调用确定性图谱引擎推演单点死穴与连带影响。
---

# Lifeline（生命线）：个人账号家底图管家 Skill

> 核心原则：**图是主体，AI 是录入秘书与风控顾问。**
> - **隐私红线**：绝不向用户索取密码、完整银行卡号、完整手机号或私钥；向云端模型传递档案时，默认要求使用 `masked`（脱敏，邮箱/手机/卡号只留掩码或尾号）或 `structure`（纯拓扑）级别。
> - **防幻觉红线**：任何平台规则、风控限制、解封/换绑结论，必须先读取 `knowledge-pack/platforms/<platform>.json` 中的 `facts` / `playbooks`，回答时标明 `factId` 与 `evidence`（官方写明 / 社区实测 / 个别说法）。知识库写 `"unknown"` 或未收录时，**必须直说“说不准，知识库暂未核实”**，严禁靠记忆瞎编。
> - **确定性推演**：凡是算“谁绑着谁”“某张卡/某个邮箱没了会连带死几个号”“换绑先解绑哪个”，**必须调用本地脚本 `node engine/analyze.mjs <profile.json> [nodeId]`**，不要自己靠肉眼猜图谱。

---

## 工作流一：聊天录入 / 维护个人账号家底图（替代手填表单）

当用户口头描述自己的账号、邮箱、手机号、银行卡、梯子或备忘录列表时：
1. 参考 `docs/10-档案与知识包格式.md` 中的 `lifeline-profile/0.1` 结构，帮用户拆成 `accounts`、`assets`、`links` 三部分。
2. 所有新记录默认生成 `privacy: "masked"` 格式（邮箱脱敏如 `m***@gmail.com`，手机号/卡号只留 `tail` 后 4 位）。
3. 将生成的 `.lifeline.json` 交给用户保存本地，并提示他：**直接拖进 `demo/index.html`（纯本地离线网页），就能立刻看到完整的账号关系图、命门大小与推演面板。**

---

## 工作流二：按证据排查单点风险 & 多米诺推演

当用户拿到一份 `.lifeline.json`（脱敏版），问“我这堆号哪最危险 / 如果主力 Gmail 被封会死几个号 / 想换掉旧手机号怎么搬”：
1. 在终端运行：
   ```bash
   node engine/analyze.mjs <用户的档案路径.json> [要模拟的节点id]
   ```
2. 根据脚本输出的 `hubs`（命门节点）、`issues`（带 `factId` 的规则冲突）和 `simulate` 结果，用大白话按优先级列出：
   - **今天最该先处理的 1~3 件事**（例如：单点登录无备用路、超过一机多号上限、误复用已封邮箱）；
   - **每条建议后面附上真实 `factId` 依据**。

---

## 工作流三：查平台风控规则与出事急救

当用户问具体平台问题（如“Claude 封号了怎么办”“Cursor 能换邮箱吗”“Apple ID 付款失败”）：
1. 读取 `knowledge-pack/manifest.json` 找到对应平台文件 `knowledge-pack/platforms/<id>.json`。
2. 优先从 `playbooks`（`banned` / `lostLogin` / `payFail`）和 `facts` 中提取经过核验的步骤与证据等级。
3. 严禁把 `impossible` 规则禁止的动作（例如：拿因违规被停用的 Claude 邮箱去重注册）写进建议里。

---

## 补充规范（防路径失效 & 提升建图一次通过率）

### 1. 路径定位
- 若本 Skill 被安装到全局目录而在其他项目中唤醒，请先检查 `<skill_dir>/engine/analyze.mjs` 与 `<skill_dir>/knowledge-pack/` 是否存在；若无，再向上一级查找 `<skill_dir>/../engine/analyze.mjs` 与 `<skill_dir>/../knowledge-pack/`（仓库内结构）。

### 2. 增量修改已有档案
- 当用户说“帮我改下 Claude 的付款方式 / 加个新号”时，**先读取用户已有的 `.lifeline.json`**，只做最小增量修改并更新 `updatedAt`，改完后**重跑一遍 `analyze.mjs`** 确认无新冲突再交回给用户。

### 3. 最小合法 `lifeline-profile/0.1` 骨架与枚举速查
```json
{
  "format": "lifeline-profile/0.1",
  "updatedAt": "2026-12-12T00:00:00Z",
  "owner": { "home": "CN", "note": "" },
  "privacy": "masked",
  "accounts": [
    { "id": "a_1", "platform": "anthropic", "label": "Claude Pro", "login": "m***@gmail.com", "status": "active", "region": "US" }
  ],
  "assets": [
    { "id": "m_1", "kind": "email", "label": "主力 Gmail", "account": "a_google_1" }
  ],
  "links": [
    { "from": "m_1", "to": "a_1", "rel": "loginEmail" }
  ]
}
```
- `accounts[].status`：`active` | `banned` | `closed` | `abandoned` | `unsure`
- `assets[].kind`：`email` | `phone` | `card` | `payChannel` | `network` | `device` | `authenticator` | `recoveryCodes` | `id` | `person`
- `links[].rel`：`loginVia` | `loginEmail` | `loginPhone` | `verifyPhone` | `twofa` | `recover` | `pays` | `network` | `device`（需多条件同时满足才能登录时，在同一组连线上标相同 `"group": "g1"`）
