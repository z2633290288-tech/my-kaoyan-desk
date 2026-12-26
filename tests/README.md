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
node tests/phase5-v143-final.test.mjs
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
node tests/phase5-cards.test.mjs
node tests/phase5-acceptance.test.mjs
node tests/phase5-study-plans.test.mjs
node tests/phase5-smart-review-tasks.test.mjs
node tests/phase5-plan-task-edge.test.mjs
node tests/phase5-learning-calendar.test.mjs
node tests/phase5-study-goals.test.mjs
node tests/phase5-analytics.test.mjs
node tests/phase5-exam-mode.test.mjs
node tests/phase5-knowledge-tree.test.mjs
node tests/phase5-knowledge-mastery.test.mjs
node tests/phase5-knowledge-outline.test.mjs
node tests/phase5-knowledge-import-validation.test.mjs
node tests/phase5-knowledge-final.test.mjs
node tests/phase5-electronic-course.test.mjs
node tests/phase5-electronic-lessons.test.mjs
node tests/phase5-electronic-content-validation.test.mjs
node tests/phase5-electronic-dc-lessons.test.mjs
node tests/phase5-electronic-semiconductor-lessons.test.mjs
node tests/phase5-electronic-diode-transistor-lessons.test.mjs
node tests/phase5-electronic-amplifier-lessons.test.mjs
node tests/phase5-electronic-opamp-lessons.test.mjs
node tests/phase5-electronic-digital-lessons.test.mjs
node tests/phase5-electronic-combinational-lessons.test.mjs
node tests/phase5-electronic-sequential-lessons.test.mjs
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
- `phase5-v143-final.test.mjs`：V1.4.3 最终验收，覆盖迁移幂等、真实文件选择导入、迁移失败保护、完整备份恢复、无效备份拒绝、重复导入、模块隔离、旧考研数据兼容和手机布局。
- `phase5-v15-1-wrong-efficiency.test.mjs`：V1.5.1 错题复习效率，覆盖科目/知识点筛选、排序、重点错题、批量选择、四档掌握程度、错题统计、专项练习和详细解析。
- `phase5-v15-2-weak-analysis.test.mjs`：V1.5.2 薄弱知识点分析，覆盖薄弱指数、四科排行、数据不足、针对性练习、历史趋势和练习后重算。
- `phase5-v15-3-smart-plan.test.mjs`：V1.5.3 学习计划智能调整，覆盖学习情况分析、智能建议、计划预览、一键应用、避免重复、降低过重任务、撤销、后续手动修改保护和手动设置。
- `phase5-v15-4-mock-exam.test.mjs`：V1.5.4 模拟考试优化，覆盖四科单科/综合、分科成绩、答题用时、主观题自评、刷新恢复、自动交卷单次执行、重复交卷保护、不同满分得分率对比、趋势图和删除二次确认。
- `phase5-v15-5-1-overall.test.mjs`：V1.5.5.1 四科综合数据面板，覆盖四科学习时长、任务、练习、错题、知识点、模拟考试成绩、暂无数据和数据隔离。
- `phase5-v15-5-2-1-time.test.mjs`：V1.5.5.2.1 四科学习时间对比，覆盖累计/7天/30天/90天、占比、负时长、Infinity、NaN、单科详情和周期切换。
- `phase5-v16-2-navigation.test.mjs`：V1.6.2 导航菜单精简，覆盖更多页分组、计划入口合并、错题入口合并、两套错题数据和手机布局。
- `phase6-v16-3-simplification.test.mjs`：V1.6.3.1 错题页面操作简化、V1.6.3.2 知识体系浏览/编辑模式和 V1.6.3.3 模拟考试设置简化，覆盖核心按钮、筛选排序、批量操作、两套错题数据、浏览/编辑模式、未保存提醒、默认/高级设置、刷新保留、开始确认、配置变化失效和失败确认保护。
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
- `phase5-knowledge-tree.test.mjs`：四科知识体系、三级结构、章节/知识点增删改、排序、搜索、展开折叠、进度、备份、刷新持久化和手机布局。
- `phase5-knowledge-mastery.test.mjs`：章节四状态、知识点四档掌握程度、筛选、进度统计、学习笔记、卡片/错题/学习记录关联、跳转、删除知识点和刷新持久化。
- `phase5-knowledge-outline.test.mjs`：知识点难度/重要程度/标签/前置知识点/预计时长/零基础标记、章节前置、大纲版本新建/切换/差异/导入、进度保留、备份和刷新持久化。
- `phase5-knowledge-import-validation.test.mjs`：大纲导入 JSON、顶层结构、四科完整性、章节/知识点类型、重复 ID、前置知识点有效性和失败不改原数据。
- `phase5-knowledge-final.test.mjs`：旧知识树迁移、旧进度关联、版本快照、无效版本 ID、完整备份恢复、元数据/笔记/关联完整性和错误备份保护。
- `phase5-electronic-course.test.mjs`：电子技术基础独立课程页、章节展开折叠、搜索、章节进度、零基础标记、难度/重要程度展示和刷新持久化。
- `phase5-electronic-lessons.test.mjs`：电路基础解释、公式、例题步骤、练习题答案解析、掌握程度、收藏、笔记、章节切换、示意图、备份和刷新持久化。
- `phase5-electronic-content-validation.test.mjs`：课程解释/公式/符号/例题/练习结构、diagramKey、课程与知识点 ID/章节匹配、无效导入保护、缺失默认内容补充和异常数据友好提示。
- `phase5-electronic-dc-lessons.test.mjs`：KCL、KVL、节点电压法、网孔电流法、叠加定理、戴维南定理的解释、公式、电路图、例题答案、练习答案和手机布局。
- `phase5-electronic-semiconductor-lessons.test.mjs`：导体/绝缘体/半导体、本征半导体、载流子、N/P 型半导体、PN 结形成、偏置与伏安特性，以及章节顺序、示意图和手机布局。
- `phase5-electronic-diode-transistor-lessons.test.mjs`：二极管结构模型、伏安特性、应用、整流、稳压钳位、三极管结构、电流关系、工作状态、放大 Q 点和偏置电路，以及笔记/收藏/掌握程度持久化。
- `phase5-electronic-amplifier-lessons.test.mjs`：共射、共集、共基放大电路、Q 点、动态分析、三种电路比较、直流通路/交流通路、耦合旁路电容、失真和工作点调整。
- `phase5-electronic-opamp-lessons.test.mjs`：运算放大器结构、理想运放、虚短虚断、比例/加减/积分微分电路、反馈概念/类型/影响，以及所有知识点页面、图示和持久化。
- `phase5-electronic-digital-lessons.test.mjs`：数字/模拟信号、进制转换、二进制加减、原码反码补码、逻辑门真值表、逻辑代数定律、化简、卡诺图和表达式电路转换。
- `phase5-electronic-combinational-lessons.test.mjs`：组合逻辑特点与设计、分析、编码器、优先编码器、3线-8线译码器、七段译码器、4/8选1选择器、数据分配器和用选择器实现函数。
- `phase5-electronic-sequential-lessons.test.mjs`：时序逻辑基础、RS/D/JK/T触发器、寄存器、移位寄存器、二进制/异步/同步/十进制/模N计数器和计数时序图。
- `phase6-mode-isolation.test.mjs`：考研与专升本数据隔离（同为 math/cs 的记录分别统计与保存、相同 ID 进度/资料/快照互不覆盖、知识树/目标/笔记/计划独立、刷新与切模式保持、备份恢复两模式隔离、旧版无模式标记数据升级）。
- Rust 后端参数校验和 SQLite 读写测试在 `src-tauri/main.rs` 的 `#[cfg(test)]` 模块中；`verify.yml` 会安装 Linux Tauri 依赖并运行 `cargo test --locked --manifest-path src-tauri/Cargo.toml`。

这两个 Playwright 测试会启动本机临时 HTTP 服务，不会修改项目数据文件；桌面桥接测试会先生成被 `.gitignore` 忽略的 `src-tauri/web/`。

GitHub Actions 的 `verify.yml` 会安装 `playwright` 包并使用系统 Chrome（`PLAYWRIGHT_CHANNEL=chrome`）运行全部五十二套测试，避免在 CI 中额外下载 Chromium。
