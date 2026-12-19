# V4 液态玻璃与 7 套定稿色卡融合验收

- 分支：`feat/v4-theme-and-glass`（基于 `feat/v3-merge-and-glass` `8faeffe`）。
- 范围：将 V4 纯 OLED 深色规范（`#0B0C10` 画布 / `#161618` 卡片 / `#1E1E22` 抬升层 / 中性灰字阶）、7 套定稿色卡（Light + Dark 双态，默认 `light` + `glacial-blue`）、外观切换器（`localStorage` 持久化 + 浅色/纯黑深色/跟随系统 + URL `?theme=&palette=` 预览）、动态 `<meta name="theme-color">`、去焦点黑框（`:focus { outline: none; }` + `:focus-visible` 主色微光环）、以及桌面左栏/窄屏悬浮底栏/分段切换器的液态玻璃滑块交互融合进 `src/template.html`、`src/styles.css`、`src/app.js`、`src/profile-ui.js`。
- 红线核对：保留零依赖原生 ESM + 单文件离线构建；未改动 `engine/core.mjs`、`engine/analyze.mjs`、`engine/serve.mjs`、`knowledge-pack/` 与 `demo/glass-preview.html`；未合并 `main`、未 `git push`。

## 实跑结果

- `npm run sync-pack:check`：20 个平台完全一致。
- `npm test`：23 通过，0 失败，0 跳过。
- 连续两次 `npm run build`：`demo/index.html` SHA256 完全一致（`121DFE4C33A80999DF6840D68320DBB26B965064BFAE9B57DAC48C8DCDECA4A9`）。
- `node test/verify-v3-browser.mjs`：全部通过（Glass 1440/360/390、reduced motion、T36/T37 实测逻辑、0 console errors）。
- `node test/verify-v4-glass.mjs`：全部通过（桌面 1440×900 7 套色卡 × 浅色/纯黑深色校验、`titanium-pro` 深色主按钮 `#0B0C10` 文字对比度、去焦点黑框、液态玻璃滑块、URL 参数预览、手机 390×844 0 横向溢出与固定悬浮底栏、弹窗打开时底栏隐藏不穿帮、0 console/page errors）。
- 实拍截图：`.scratch/v4-glass-check/`（`desktop-light-glacial-blue.png`、`desktop-dark-apricot-glow.png`、`mobile-light-glacial-blue.png`、`mobile-dark-berry-rose.png`），已逐张读图核验。

---

# V3 合拢与液态玻璃验收

- 目标：统一组合登录判定，保住主线知识包、历史快照和时效提示，并交付独立双主题样板。
- 顺序：从 b07007f 建隔离工作区，对照 6b4806b；先测基线，再合拢、复现、修复、做样板及验收。
- 最大风险：分支同改推演、知识摘要和本地联动，容易在换用生成页面时丢失行为。
- 主线实测：npm test 11/11，0 跳过；sync-pack:check 20 个平台通过。
- Node 原生覆盖率（行 / 分支 / 函数）：91.82% / 73.68% / 89.29%。

## 实跑结果

| 验收 | 主线基线 `b07007f` | 合拢后 |
|---|---:|---:|
| `npm test` | 11 通过，0 失败，0 跳过 | 23 通过，0 失败，0 跳过 |
| Node 原生覆盖率（行） | 91.82% | 95.59% |
| Node 原生覆盖率（分支） | 73.68% | 86.27% |
| Node 原生覆盖率（函数） | 89.29% | 95.77% |
| `npm run sync-pack:check` | 20 个平台通过 | 20 个平台通过，948 条事实 |
| 连续两次 `npm run build` | — | 两次退出码 0，`demo/index.html` SHA256 一致 |

覆盖率命令为 `node --experimental-test-coverage --test test/*.test.mjs`。两次构建的 SHA256 均为 `D19FB9F3EB0F1528BF233D83A0666801FF7BB5A347D8E91B169DCA4711B5C080`。与 `b07007f` 对照，`knowledge-pack/` 无差异。构建和同步检查使用同一份知识卡和摘要输入。

### T36 与 T37

- 反向验证。在接入修复前运行 `node --test --test-name-pattern='T3[67]' test/analyze.test.mjs`，两项均失败。T36 停共同上游 D 后漏判目标账号登录组中断。T37 缺证据时给出 `blocked`，预期为 `review`。修复后同一命令两项均通过。
- T36。X 和 Y 同组，Z 独立。仅停 X 时，唯一已知可用组是 Z。同时停 X 和 Z，或停二者共同上游 D，所有已登记组中断。Y 单独存活无法登录或找回目标账号。字符串分组 `"0"`、数字分组 `0` 和待核实标记通过完整导出与重开。空字符串分组和无独立入口的循环也有回归断言。
- T37。合成规则分别验证缺证据、仅传言、过期且有未解冲突。引擎与网页摘要保留待核实提示，换绑须先保留旧入口并复核。新规则结论需要有出处和近期核对日期，180 天为当前时效门槛。
- 兼容性。旧 CLI 调用和 `simulate`、`migrate` 子命令均实跑。GitHub 的登录断开和备用找回分别记录。旧版联动接口仍支持时间戳校验，网页使用内容签名。服务端测试确认同一时间戳下的外部编辑能被识别，过期签名返回 409，成功写入前会保留上一版档案快照。

### Edge 159.0.4402.55

`node test/verify-v3-browser.mjs` 退出码 0。脚本用实际填写档案的生成网页和 CLI 对照，也从浏览器直接打开独立样板。

```text
Glass 1440px: 4 themes, 0px overflow, solid data card, segment + sheet OK
Glass 360px: 4 themes, 0px overflow, solid data card, segment + sheet OK
Glass 390px: 4 themes, 0px overflow, solid data card, segment + sheet OK
Glass: reduced motion, dock refraction and fallback, magnetic press, damped drag; 0 console errors
T36: CLI and actual webpage after export/reopen match for x
T36: CLI and actual webpage after export/reopen match for x + z
T36: CLI and actual webpage after export/reopen match for d
T37: actual webpage summary shows review; 0 console errors
```

样板含四套组合、双层镜面边缘的悬浮底栏、桌面可选 SVG 折射、拉伸分段滑块、120 ms 亮起和 360 ms 淡出的磁吸胶囊，以及同心圆角 Sheet。实测短拖回弹、长拖关闭、点击外侧关闭和实底卡片。样板的效果由原生 HTML、CSS、JS 和 SVG 实现。本轮采用自动化浏览器验收，未进行真机触感评估。

### 改动文件

- 推演和联动在 `engine/core.mjs`、`engine/analyze.mjs`、`engine/serve.mjs`、`src/profile.mjs`、`src/app.js` 和 `src/profile-ui.js`。
- 构建和知识同源在 `package.json`、`scripts/build.mjs`、`scripts/sync-pack.mjs`、`src/template.html`、`src/digest-summaries.json` 和生成的 `demo/index.html`，一并合入原打磨分支的样式、引用、示例和补丁模块。
- 独立样板在 `demo/glass-preview.html`。回归与验收在 `test/analyze.test.mjs`、`test/lifeline.test.mjs`、`test/masked.test.mjs`、`test/serve.test.mjs`、`test/v3-cases.mjs` 和 `test/verify-v3-browser.mjs`。
- `README.md`、档案格式文档和仓库内 Agent Skill 补充入口与分组语义，保留原打磨分支的示例档案和既有功能截图。

## 原打磨分支交接记录

# Lifeline 1.0 打磨进度

- [x] 一、同源架构、零依赖幂等构建
- [x] 二、宿主与付款传播、账号和迁移规则
- [x] 三、重度档案往返、删线与联动提交
- [x] 四、干净与冲突示例、格式文档
- [x] 五、脱敏文本与只读快照
- [x] 六、首屏引导、增量补丁、AI 上下文与压缩链接
- [x] 七、窄屏、指南、静态联动边界与备份提醒
- [x] 八、自动化测试、README、Edge 截图与验证
- [x] 删除任务书并在 `feat/polish-v1` 提交

## 实跑输出

```text
node scripts/build.mjs                         退出码 0
node --check engine/core.mjs                   退出码 0
node engine/analyze.mjs schema/lifeline-profile.example.json c_hk
- 直接失联账号 (0): 无
- 付款中断 (3): ChatGPT Plus、Cursor Pro、Claude Pro（经 Google Play）
```

```text
npm run build × 2
Build SHA256 8445C6A943E9FA0D1DE1DFC7F8A2B938723E87440855DFED14887AFB24F76C2A
node --test
ℹ tests 10
ℹ pass 10
ℹ fail 0
ℹ skipped 0
Edge 1440×900 / 390×844：6 张截图，重度问题数 55 → 55，压缩链接 5250 字符，静态 API 请求 0，横向溢出 0，胶囊与缩放重叠 0
Edge + serve.mjs：付款链 payfail，网页删线落盘，磁盘改动刷新；控制台错误 0，HTTP 4xx/5xx 0
Edge：旧 #p 链接有效，轻量起手包保留邮箱、手机和卡
```

## V3 玻璃样板补修验收

- 胶囊切换即时使用当前主题的背景色，保留按压回弹和 120 ms 亮起、360 ms 退去的高光。新增断言在旧版复现了切到深色时胶囊仍显示白色的现象。
- 窄屏底栏外圆角收至 22 px，胶囊圆角 16 px、内边距 6 px。桌面底栏仍为 32 px。
- Sheet 进场只做位移。打开时底栏立即隐藏，关闭时恢复。提高渐变遮罩的不透明度，外圈继续呈现背景光斑。
- 脚本启动时同步执行 `updateLens()`。Edge 回归在 `DOMContentLoaded` 记录折射选项状态，桌面显示、窄屏隐藏。

| 实跑命令 | 第一次 | 第二次 |
|---|---|---|
| `node test/verify-v3-browser.mjs` | 退出码 0 | 退出码 0 |
| `npm test` | 23 通过、0 失败、0 跳过 | 23 通过、0 失败、0 跳过 |
| `npm run sync-pack:check` | 20 个平台完全一致 | 20 个平台完全一致 |
| `npm run build` | 退出码 0 | 退出码 0 |

两次浏览器验收均在 1440、360、390 px 下通过四组主题计算颜色、底栏圆角和 Sheet 开关时的底栏显隐断言，横向溢出 0 px、控制台错误 0。既有 T36、T37 验收同时通过。连续两次构建的 `demo/index.html` SHA256 均为 `D19FB9F3EB0F1528BF233D83A0666801FF7BB5A347D8E91B169DCA4711B5C080`。

额外以 `LIFELINE_SCREENSHOTS=1` 运行浏览器验收，退出码 0。逐张复核 `.v3-1440.png`、`.v3-390.png`、`.v3-sheet.png`。桌面苹果蓝配色一致，390 px 薄荷青深色底栏没有旧主题残色，折行圆角收紧，Sheet 实底卡和玻璃外圈均无底栏文字透出。三张临时截图已删除。

补修涉及 `demo/glass-preview.html` 和 `test/verify-v3-browser.mjs`。

## V4 生命线前端重构开工回执

- 当前会话 GPT-6.2-Sol medium 已核实，工作树 `v4-glass`、分支 `feat/v4-theme-and-glass`、基线 `9a0a0fd`，原 `.scratch/v4-glass-check` 四张截图已核对并保留。
- 已对照盐有数 `d2b3f93` 返修记录、实测图及共享 Menu、Segmented、TabBar、Sidebar、Sheet、动效和令牌。现版滑块仅逐项跳转，菜单无连续反向，移动账号首屏被统计占据。
- 基线 23 通过、0 跳过，行/分支/函数覆盖率 95.59%/86.27%/95.77%，知识包 20 平台一致。构建、V3 和 V4 浏览器门禁通过，V4 使用临时基线副本保留原图。
- 先统一主题、导航和浮层，再按页面梳理主要任务，最后核验离线成品、反向断言和实拍。最大风险是手势重复触发及图谱和旧档往返回归，使用重度示例和临时档案覆盖。

### V4 交付验收

- 继续使用原有页面与入口。账号筛选和卡片置于首屏，档案统计可展开，体检逐项支持键盘展开。保留关系图详情、筛选和推演，收紧手机端工具栏与迁移表单。调整知识库、指南、提醒及导入导出层级。
- 对齐七套色卡可见名称和主辅色，保留原外观键、系统跟随和 URL 预览。深色沿用 `#0B0C10`、`#161618`、`#1E1E22`。底栏和分段按住即局部折射，拖过选项时跟手，松手吸附。桌面侧栏支持纵向拖选和折叠。
- 菜单沿触发位置形变，文字和形面共用一个 CSS 插值。进场和退场快速反向均从当前进度续接，停稳后无运行中的过渡。账号抽屉横向滑动，手机 Sheet 垂直进出，原生对话框处理焦点和 Esc，浮层期间隐藏底栏。数据卡和图谱保持实底。
- Windows Edge 159.0.4402.55，桌面 1440×900，触屏模拟 390×844、360×800。覆盖浅深模式、七色卡、重度档案关键页面、菜单、抽屉和拖动中间帧。页面错误 0，受测页面横向溢出 0。现场无 ADB 手机连接，手机硬件、Safari 和系统级返回手势未实测。
- 浏览器断网后直接打开单独复制的 HTML。重度旧档通过文件选择器导入，走通关系图拖动、缩放、筛选、账号增改删、撤销恢复、完整和脱敏导出、文件重开，以及只读快照。另用临时档案验证网页写盘和磁盘改动回显。
- `npm test` 与覆盖率门禁均为 23 通过、0 失败、0 跳过，行/分支/函数覆盖率 95.59%/86.27%/95.77%。同源校验 20 平台一致。连续两次构建 SHA-256 相同。V3 和 V4 浏览器门禁串行通过，包含 T36 CLI/网页结果对照和 T37 待核实显示。V3 早先与其他浏览器并发运行时有一次既有样板拖动断言失败，串行复跑通过。
- 隔离副本分别禁用按住折射和菜单进度过渡，两次均命中新增断言，验证器退出 1。菜单回归定位到实际 CSS 过渡的中间帧，避免宿主掉帧跳过采样窗口。[折射失败输出](.scratch/v4-lifeline-refresh/negative-refraction.log) · [反向续接失败输出](.scratch/v4-lifeline-refresh/negative-reversal.log)
- [离线成品](demo/index.html) · [构建哈希](.scratch/v4-lifeline-refresh/build-sha256.txt) · [覆盖率](.scratch/v4-lifeline-refresh/coverage.log) · [V3 对照记录](.scratch/v4-lifeline-refresh/v3-browser.log) · [V4 实测记录和截图路径](.scratch/v4-lifeline-refresh/browser.log) · [交互多帧](.scratch/v4-lifeline-refresh/interaction-frames.jpg)
