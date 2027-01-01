# 第一阶段安全测试

测试需要 Node.js 22+ 和 Playwright。Playwright 不是项目运行时依赖，可按需临时安装：

```sh
npm install --no-save --package-lock=false playwright@1.56.1
npx playwright install chromium
```

运行：

```sh
node tests/phase1-security.test.mjs
node tests/phase1-desktop-bridge.test.mjs
node tests/phase2-features.test.mjs
node tests/phase2-desktop.test.mjs
node tests/phase3-intelligence.test.mjs
node tests/phase3-desktop.test.mjs
node tests/phase4-platform.test.mjs
node tests/phase4-desktop.test.mjs
node tests/phase5-qbank.test.mjs
node tests/phase5-qbank-desktop.test.mjs
node tests/phase5-electronic-qbank.test.mjs
node tests/phase5-electronic-practice.test.mjs
node tests/phase5-electronic-practice-isolation.test.mjs
node tests/phase5-electronic-grading.test.mjs
node tests/phase5-electronic-wrong-review.test.mjs
node tests/phase5-electronic-exam.test.mjs
node tests/phase5-v15-1-wrong-efficiency.test.mjs
node tests/phase5-v15-2-weak-analysis.test.mjs
node tests/phase5-v15-3-smart-plan.test.mjs
node tests/phase5-v15-4-mock-exam.test.mjs
node tests/phase5-v15-5-1-overall.test.mjs
node tests/phase5-v15-5-2-1-time.test.mjs
node tests/phase5-v16-2-navigation.test.mjs
node tests/phase6-v16-3-simplification.test.mjs
node tests/phase6-v16-4-final-regression.test.mjs
node tests/phase6-mode-isolation.test.mjs
node tests/phase6-data-safety.test.mjs
node tests/phase5-cards.test.mjs
node tests/phase5-acceptance.test.mjs
node tests/phase5-study-plans.test.mjs
node tests/phase5-smart-review-tasks.test.mjs
node tests/phase5-plan-task-edge.test.mjs
node tests/phase5-learning-calendar.test.mjs
node tests/phase5-study-goals.test.mjs
node tests/phase5-analytics.test.mjs
node tests/phase5-exam-mode.test.mjs
node tests/phase5-knowledge-final.test.mjs
node tests/phase5-electronic-course.test.mjs
node tests/phase5-electronic-content-validation.test.mjs
node tests/phase5-kb-course.test.mjs
node tests/phase6-zsb-blueprint.test.mjs
node tests/phase6-focus-rest.test.mjs
node tests/phase6-mobile-ui-repair.test.mjs
node tests/phase6-auto-update.test.mjs
node tests/phase6-csp-inline-style.test.mjs
node tests/phase6-tablet-focus-layout.test.mjs
node tests/phase6-screen-time.test.mjs
node tests/phase6-haptics.test.mjs
node tests/phase6-zen-center.test.mjs
```

- `phase1-security.test.mjs`：图片白名单、备份校验、恶意导入、页面渲染、页面切换、刷新后数据、导入失败回滚。
- `phase1-desktop-bridge.test.mjs`：桌面版 Tauri invoke 桥接、写入等待、写入失败提示、删除、批量导入回滚、图片校验。
- `phase2-features.test.mjs`：任务创建/编辑/完成/删除/顺延/筛选、错题编辑/复习/筛选/删除、日周月统计、计划与实际、重复计时去重、移动端布局、离线提示、大列表渲染性能。
- `phase2-desktop.test.mjs`：桌面构建中的任务、错题、统计、计划字段和同步冲突辅助逻辑。
- `phase3-intelligence.test.mjs`：知识点复习历史与日期调整、阶段目标、学习分析依据、笔记搜索与关联、学习日历、首页模块设置、深色模式、数据迁移、AI 关闭回退。
- `phase3-desktop.test.mjs`：桌面构建中的知识点、分析、日历、首页、深色模式、目标、笔记和 AI 回退。
- `phase4-platform.test.mjs`：自动学习安排与去重、通知中心、备份提醒、日/月/阶段报告、报告导出、设备标识、PWA 元数据、隐私边界。
- `phase4-desktop.test.mjs`：桌面构建中的自动化、报告、通知、设备和 AI 回退。
- `phase5-qbank.test.mjs`：题库增删改、题目筛选搜索、刷题答题、自动判分、错题自动记录、错题笔记与掌握状态、收藏、间隔复习评分和刷新后持久化。
- `phase5-qbank-desktop.test.mjs`：桌面构建中的题库新增/修改/删除/读取、答题记录、错题记录和复习进度重启后持久化。
- `phase5-electronic-qbank.test.mjs`：电子技术基础八个模块、六种题型、题目校验、搜索筛选、收藏/标记不会、增删改、删除后错题历史保留、真实 doExport 导出、真实 doImport 导入恢复、无效备份拒绝和刷新持久化。
- `phase5-electronic-practice.test.mjs`：七种电子练习模式、题量选择、上下题、答题进度、退出继续、答案不泄露、题目快照、客观题初步统计、标记不会/重点、重复提交保护和练习会话备份恢复。
- `phase5-electronic-practice-isolation.test.mjs`：普通刷题与电子练习记录隔离、普通刷题统计不受电子练习影响、电子练习结果和备份恢复正常、普通刷题数据保留。
- `phase5-electronic-grading.test.mjs`：计算题数值误差和单位换算、多答案填空、详细逐题解析、上一题/下一题、简答题人工自评。
- `phase5-electronic-wrong-review.test.mjs`：错题自动收集、连续答对、错题筛选排序、反复错题/标记不会练习、错题快照隔离、重新加入复习和错题历史备份恢复。
- `phase5-electronic-exam.test.mjs`：模拟考试自动组卷、手动选题、章节/知识点筛选、倒计时、题号跳转、待检查、交卷确认、自动交卷、成绩报告、简答题自评、历史趋势和考试备份恢复。
- `phase5-v15-1-wrong-efficiency.test.mjs`：V1.5.1 错题复习效率，覆盖科目/知识点筛选、排序、重点错题、批量选择、四档掌握程度、错题统计、专项练习和详细解析。
- `phase5-v15-2-weak-analysis.test.mjs`：V1.5.2 薄弱知识点分析，覆盖薄弱指数、四科排行、数据不足、针对性练习、历史趋势和练习后重算。
- `phase5-v15-3-smart-plan.test.mjs`：V1.5.3 学习计划智能调整，覆盖学习情况分析、智能建议、计划预览、一键应用、避免重复、降低过重任务、撤销、后续手动修改保护和手动设置。
- `phase5-v15-4-mock-exam.test.mjs`：V1.5.4 模拟考试优化，覆盖四科单科/综合、分科成绩、答题用时、主观题自评、刷新恢复、自动交卷单次执行、重复交卷保护、不同满分得分率对比、趋势图和删除二次确认。
- `phase5-v15-5-1-overall.test.mjs`：V1.5.5.1 四科综合数据面板，覆盖四科学习时长、任务、练习、错题、知识点、模拟考试成绩、暂无数据和数据隔离。
- `phase5-v15-5-2-1-time.test.mjs`：V1.5.5.2.1 四科学习时间对比，覆盖累计/7天/30天/90天、占比、负时长、Infinity、NaN、单科详情和周期切换。
- `phase5-v16-2-navigation.test.mjs`：V1.6.2 导航菜单精简，覆盖更多页分组、计划入口合并、错题入口合并、两套错题数据和手机布局。
- `phase6-v16-3-simplification.test.mjs`：V1.6.3.1 错题页面操作简化、V1.6.3.2 知识体系页面移除校验（旧链接回首页、不再存在 ks 操作）和 V1.6.3.3 模拟考试设置简化，覆盖核心按钮、筛选排序、批量操作、两套错题数据、默认/高级设置、刷新保留、开始确认、配置变化失效和失败确认保护。
- `phase6-v16-4-final-regression.test.mjs`：V1.6.4 收尾回归，覆盖主要页面、题库页签、计划页签、错题双页签、更多页分组、首页当前考试卡片移除和 390px 窄屏无横向溢出。
- `phase5-cards.test.mjs`：记忆卡片新增/编辑/删除、分类搜索、随机抽卡、正反面翻转、连续学习、只学未掌握、掌握筛选、卡片独立历史、四档复习、间隔复习、备份和刷新后持久化。
- `phase5-acceptance.test.mjs`：损坏/不完整备份不破坏现有数据、旧版本备份迁移兼容、手机视口卡片学习/翻转/评分/刷新/备份恢复。
- `phase5-study-plans.test.mjs`：每日学习计划新增/编辑/删除、每天/每周重复、自动生成任务、去重、计划更新同步任务、任务备注/完成时间、手机布局、备份恢复和刷新后持久化。
- `phase5-smart-review-tasks.test.mjs`：到期错题/卡片生成复习任务、来源标记、优先级、去重、延期不重复、普通任务完成不影响复习、完成后同步复习状态和手机布局。
- `phase5-plan-task-edge.test.mjs`：删除生成任务后刷新不复活、已完成任务不被计划修改覆盖、延期任务刷新后不重复生成。
- `phase5-learning-calendar.test.mjs`：学习日历月视图、每日计划/任务/复习展示、日期详情、月份切换和手机布局。
- `phase5-study-goals.test.mjs`：每日/每周时长目标、四科目标、刷题/卡片目标、完成率、连续达成天数、保存、备份和刷新后持久化。
- `phase5-analytics.test.mjs`：统计分析页的任务完成率、各科学习时长、计划与实际用时、未完成任务、逾期统计和学习计划历史。
- `phase5-exam-mode.test.mjs`：考研/广东专升本模式切换、默认考试信息、科目增删改、总分、目标比例、首页显示、考试日期待公布、内部规划参考标注、动态距离文案、院校时间表适配、备份、刷新持久化、旧数据迁移和原数据保留。
- `phase5-knowledge-final.test.mjs`：旧知识树迁移、旧进度关联、版本快照、无效版本 ID、完整备份恢复、元数据/笔记/关联完整性和错误备份保护。
- `phase5-electronic-course.test.mjs`：电子技术基础独立课程页、章节展开折叠、搜索、章节进度、零基础标记、难度/重要程度展示和刷新持久化。
- `phase5-electronic-content-validation.test.mjs`：课程解释/公式/符号/例题/练习结构、diagramKey、课程与知识点 ID/章节匹配、无效导入保护、缺失默认内容补充和异常数据友好提示。
- `phase5-kb-course.test.mjs`：电子技术基础课程直接使用知识库（专升本 cs）17 章 78 个知识点（V1.6.21 起）；章节/知识点/模块归属、知识库进度双向同步、课堂讲义/笔记/收藏、备份恢复校验、旧版 9 章 74 点课程树迁移和旧讲义清理。
- `phase6-mode-isolation.test.mjs`：考研与专升本数据隔离（同为 math/cs 的记录分别统计与保存、相同 ID 进度/资料/快照互不覆盖、知识树/目标/笔记/计划独立、刷新与切模式保持、备份恢复两模式隔离、旧版无模式标记数据升级）。
- `phase6-kb-textbook.test.mjs`：V1.6.21 教材目录导入 + V1.6.22 修正 + V1.6.23 考纲补齐——考研高数保持原大纲（9 章 + 线代 + 概率，无专升本考频章节）、考研政治/英语保持原大纲且不含专升本内容；专升本高数按考频表 12 章 58 个考点、21 个高频点、无重复 ID；电子技术基础 17 章 78 个知识点与部分归属、22 个高频点、课程树与知识库一致、78 份讲义全部有效（含新编 MOSFET/时序设计/复用别名）、21 道内置题全部合法且落在模块章节范围、课程页 390px 无溢出、打开新编讲义无「待补充」；专升本政治理论 29 章 97 点（毛概 9 章、习概 18 章、时政与冲刺 2 章，无高频误标）、英语 8 章 34 点（考试范围总览、基础能力、5 个题型章，不含翻译/听力/大作文）、知识库页显示考纲来源说明且手机无溢出、设置页「考试大纲参考（2026 版）」默认收起含四科时间/满分/书目/试卷结构与提示、展开后无横向溢出、考研模式不显示该卡片；另外 `phase5-kb-course` 验证旧进度/课程笔记/旧内置题重置与旧讲义替换。
- `phase6-focus-custom.test.mjs`：V1.6.20 专注自定义时长——模式栏出现「自定义」、默认 45 分钟与 8 个快捷时长、非法输入（0/601/空/小数）不保存且弹层不关闭、保存后按钮显示「37 分钟」与倒计时 37:00、刷新后保留、开始后所有模式按钮禁用、暂停/放弃/提前完成保留自定义设置、切换模式再切回仍记住上次分钟数、倒计时到点自动保存并回到准备状态、手机 390px 不溢出。
- `phase6-form-controls.test.mjs`：V1.6.19 表单控件样式统一——无 type 输入框、密码/时间/禁用输入框与下拉框的边框、圆角、高度、底色一致，手账风复选框替代浏览器默认样式，阶段目标输入/日期/按钮同行对齐，题目列表筛选两列对齐且搜索框占满整行，收藏搜索框与卡片间距，电子技术模拟考试禁用字段样式，手机 390px 不横向溢出，深色模式输入框对比度。
- `phase6-lan-sync.test.mjs`：局域网互传（两台模拟安装版设备）——设备发现、首次拒绝不合并、首次允许后双向合并记录与软删除、照片互相补齐、考研/专升本记录同时传输且保持隔离、记住配对后自动通过、冲突保留与查看、关闭自动同步时离开设置页停止查找、开启自动同步后两台都打开应用即自动合并（发起方/非发起方两种改动方向、无需点击、不弹确认框）、关闭自动同步后停止后台监听、网页版禁用提示，以及 `lanCfg` 不进入备份与云同步。
- `phase6-data-safety.test.mjs`：数据安全/迁移总回归（真实 `test-data/zsb-demo-*.json` 导入与关键页面、过期旧 74 点题/结构错误/危险 ID/非法图片备份拒绝且原数据不变、旧版无模式备份归入当前模式并随模式隔离、迁移幂等、真实导出后新设备再导入、主要页面 390px 无溢出、隐藏知识体系链接回首页、清除全部数据保留隔离标记）。
- `phase6-zsb-blueprint.test.mjs`：V1.6.24 专升本 2028 总规划——专升本规划页默认打开「2028 总规划」（倒计时、四科目标与失分线、基础/强化/冲刺三阶段、每周作息、四科做法、资料与启动清单）；写入前不改考试信息；确认层后写入 2028-03-25、四科目标 80/80/85/180、学习目标 165 分/天 · 1245 分/周、7 个阶段目标与 9 条每周计划（合计 1245 分）、当天生成对应任务且保留用户自己的计划与阶段目标；重复同步幂等并保持已完成状态；390px 总规划页与确认层无横向溢出；考研模式默认仍为本周安排、看不到专升本数据、写入被拦截且不改数据。
- `phase6-focus-rest.test.mjs`：V1.6.25 专注到点提醒 + 休息倒计时——专注页空闲休息入口（5/10/15 分钟）、手动休息页与 +5 分钟延长、提前结束清除且不写学习记录；专注倒计时到点保存记录、计时器复位、自动进入 5 分钟休息并记录完成时间、显示「专注完成于 HH:MM · 休息到 HH:MM」、提示音 3 轮 + 震动多轮后停止；休息到点记录 `done/finishedAt/acc`、显示「休息结束于 HH:MM」、提示音 2 轮；手动完成并保存不自动切休息且 toast 带结束时间；刷新后休息倒计时继续、过期休息提示启动清理；390px 无横向溢出。
- `phase6-mobile-ui-repair.test.mjs`：V1.6.26 手机端显示与专升本科目修复——被写成考研科目/满分的 `examConfigs.zsb` 重载后自动改回 政治理论/英语/高等数学/电子技术基础（100/100/100/200），目标分保留、幂等、不覆盖自定义科目，`applyZsbPlan()` 先修复再写入；360px 设置页考试科目两行网格、输入框 ≥80px、标签单行、比例不换行、无 57%/120%；标题下划线与版本文字/日期行不重叠；主题卡片行内背景与白色标题；今天页科目标签单行横向滚动且都在白框内、无 英语一/数学一/408、计划待办不重复 plan.goal 备注、普通备注仍显示、科目筛选正常。
- `phase6-auto-update.test.mjs`：V1.6.27 自动更新——网页版启动自动检查 update.json（提示条 / 设置页卡片 / 更新弹层显示版本、大小、更新说明与刷新按钮）、稍后提醒、6 小时内不重复检查、关闭自动检查后不请求、重新打开立即检查、同版本 / HTTP 500 / 格式错误静默或给出原因、版本比较；390px 提示条与弹层无横向溢出；安卓安装版（模拟 Tauri 桥）读取固定 Pages 更新源、`url + mirrors` 合并为多线路 `urls`（过滤非 https、去重）、下载失败可重试、下载参数含 url / urls / version / sha256、下载中显示 `已下载 / 总量 · 百分比 · 实时速度`（如 `5.0 MB / 10.0 MB · 50% · 2.0 MB/s`）、轮询进度并自动 install、未授权时引导「去设置允许安装」、授权返回后自动续装、流程结束停止轮询、未授权不反复弹设置、已下载包不重复下载。
- `phase6-csp-inline-style.test.mjs`：V1.6.28 安装版行内样式 CSP 修复——`tauri.conf.json` 保留 `style-src 'self' 'unsafe-inline'` 且 `dangerousDisableAssetCspModification` 含 `style-src`、不动 `script-src`；真实 `index.html` + Tauri 式 `<style nonce>` + 修复后 CSP 头下控制台无 `Refused to apply inline style`、主题卡片封面为 `linear-gradient` 渐变、标题白色、高 96px、行内 `display:none` 生效；对照旧 CSP（`style-src` 含 nonce/hash）复现封面渐变消失（`background-image` 为 `none`，白底白字）与行内 `display:none` 失效。
- `phase6-tablet-focus-layout.test.mjs`：V1.6.30 平板显示与专注页间距——`html.native` 安全区归零规则与 `:root` 变量定义、页面内只有 4 处 `env(safe-area-inset*)`；平板 1100×720 模拟原生 `__TAURI__` + 30px 顶部 / 40px 左侧安全区时 `.topnav` padding-top 为 10px、`html` 为 0、`main` 左边距 28px（不再叠加），网页版同样变量下仍为 40 / 30 / 40（env 路径保留）；`.focus-normal` 宽屏 gap 22px、手机 12px，模式行与科目行间距平板 28px / 手机 16px；390px 无横向溢出、首屏可见科目行，全程无页面错误。
- `phase6-screen-time.test.mjs`：V1.6.31 屏幕时间（App 前台运行时间）——静态检查 `VIEWS`/更多页入口/`plugin:usage|`/AndroidManifest（`PACKAGE_USAGE_STATS`、`<queries>` MAIN/LAUNCHER、`xmlns:tools`）/`build.rs` 四个命令/`capabilities` 的 `usage:default`/`lib.rs` 注册 `UsagePlugin`/Kotlin 关键 API；安卓 390px 模拟原生桥：更多页入口进入、5 行按降序与时长文案、条宽比例与最小宽度、刻度 0…480、合计、今天禁用右箭头、只请求一次当天数据；切换前一天/回到今天；点击打开一周趋势弹层（7 列、当天高亮、100% 柱高、「—」、合计/最高、`week` 参数、关闭）；未授权卡片文案、不请求 daily、`openSettings` 调用、授权后 `visibilitychange` 自动加载；读取失败显示原因并可重试；平板 1100 无溢出、网页版显示「仅安卓安装版支持」；V1.6.33 起还覆盖**统计页（vStats）内嵌屏幕时间卡片**：卡片标题「屏幕时间」、5 行按降序、只请求一次当天数据、统计页无横向溢出、原有统计内容保留、统计页内切换日期仍留在统计页、点行打开一周趋势弹层并关闭；最近 7 天快捷按钮（今天/昨天/周几，一点即切、高亮跟随）、所选日期写入 `meta.usageSel` 后刷新（退出重进）仍停在上次选的日期（独立页与统计页都一样）、点今天回今天并清空保存、未来日期被拒绝并提示。
- `phase6-haptics.test.mjs`：V1.6.32 原生震动——静态检查 `HAPTIC` 模块、`plugin:haptics|vibrate / cancel`、`alarm` 不再直接依赖 `navigator.vibrate`、`build.rs`/`capabilities`/`lib.rs` 注册与 `HapticsPlugin.kt` 关键 API；安卓模拟桥：专注到点立即调用原生震动 `{pattern:[500,200,500,200,500], alarm:true}`、不调用 `navigator.vibrate` 震动、进入休息页、1.7 秒后第 2 轮、`stopAlarm` 调用 `cancel` 后不再震动、休息结束 `{pattern:[300,150,300,150,300], alarm:true}`、原生失败回退 `navigator.vibrate`；网页版仍用 `navigator.vibrate` 与 `vibrate(0)`。
- `phase6-zen-center.test.mjs`：V1.6.34 沉浸模式整屏居中——手机 390×844：沉浸前窄屏布局为贴顶（flex-start），进入沉浸后 `.focus-page` 占满整屏可用高度（top=14、bottom≥vh-17）、内容块整体垂直居中（偏移≤8px）、main 底部内边距 16px、无纵向/横向滚动，退出沉浸恢复贴顶布局；平板 1100×720：沉浸下 bottom≥vh-23、底部内边距 22px、内容块居中。
- Rust 后端参数校验、SQLite 读写和局域网传输层测试（含发现回环、照片列表、/nudge 路径白名单）在 `src-tauri/lib.rs`、`src-tauri/lan.rs` 的 `#[cfg(test)]` 模块中；`verify.yml` 会安装 Linux Tauri 依赖并运行 `cargo test --locked --manifest-path src-tauri/Cargo.toml`。

这两个 Playwright 测试会启动本机临时 HTTP 服务，不会修改项目数据文件；桌面桥接测试会先生成被 `.gitignore` 忽略的 `src-tauri/web/`。

GitHub Actions 的 `verify.yml` 会安装 `playwright` 包并使用系统 Chrome（`PLAYWRIGHT_CHANNEL=chrome`）运行全部五十七套测试，避免在 CI 中额外下载 Chromium。
