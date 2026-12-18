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
