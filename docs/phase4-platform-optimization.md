# 第四阶段优化：平台成熟化与生态扩展

日期：2026-12-22  
分支：`optimize/phase-4-platform`

本阶段在第四阶段前三个版本基础上增加自动化、报告、通知、设备信息、PWA 元数据和发布前检查；不改变 SQLite / IndexedDB 表或 Store 结构。

## 修改文件清单

| 文件 | 修改 |
| --- | --- |
| `index.html` | 自动化学习安排、通知中心、日/周/月/阶段报告、PWA/设备信息、备份提醒、活动记录、主题和偏好设置 |
| `manifest.json` | 完善 PWA 安装元数据 |
| `sw.js` | 离线缓存版本更新 |
| `.github/workflows/verify.yml` | 新增构建与桌面资源检查工作流 |
| `tests/phase4-platform.test.mjs` | 自动化、通知、报告、导出、设备、PWA、隐私和压力测试 |
| `tests/phase4-desktop.test.mjs` | 桌面构建对应功能测试 |
| `tests/README.md` | 补充第四阶段测试命令 |
| `docs/images/phase4-*.png` | 第四阶段界面截图 |
| `docs/phase4-platform-optimization.md` | 本说明 |

## 一、自动化学习管理

- 新增 `meta/autoCfg` 设置：总开关、每日提醒时间、是否自动生成复习任务、逾期提醒、今日提醒、周报提醒、月报提醒。
- `autoReviewTodos()` 根据到期知识点和错题生成待复习任务，标题带「复习：」。
- 自动任务通过 `sourceKey` 防止同一来源的未完成任务重复生成。
- `autoCheckReminders()` 生成通知：待复习、逾期任务、今日任务、周报/月报和备份提醒。
- 自动化总开关默认关闭；所有自动任务都是普通 todo，可编辑、完成或删除。
- 每日自动安排卡片展示待复习、逾期和今日未完成任务数量，并提供手动生成按钮。

数据变化：

- `meta/autoCfg?: { enabled, reminderTime, autoReview, overdueReminder, dailyPlan, weekly, monthly }`
- 自动任务字段：`auto: true`、`autoKind: "review"`、`sourceKey`
- `meta/notifications.items`

## 二、多设备与跨平台

- 保留并完善手机/桌面响应式布局，复用已有移动端按钮、输入框、底部导航和溢出处理。
- 完善 PWA manifest 元数据：`id`、`scope`、`description`、`categories`、maskable 图标。
- Service Worker 缓存版本升级为 `v4`，继续使用网络优先、离线回退缓存的策略。
- 增加本机设备标识 `meta/device`，显示当前设备名称。
- 同步时在云端数据中携带设备信息，并在本机 `syncState.devices` 记录最近同步设备。
- 同步卡片显示当前网络状态和最近同步设备。
- 保留离线/恢复联网提示，离线时继续使用本机数据。

## 三、学习报告与成果展示

新增报告中心：

- 日报：学习时长、完成/未完成任务、新增错题、各科时间、当天复习。
- 周报：保留原有周报、规划完成、错题/真题、学长留言/学长视图。
- 月报：学习小时、学习天数、任务完成率、各科时间、新增/弄懂错题、套卷、阶段目标。
- 阶段总结：当前阶段时间、学习小时、任务完成率、新增错题、知识点掌握数、阶段目标。
- 报告导出：HTML、PDF；PDF 使用现有 html2canvas + jsPDF；打印样式沿用界面打印规则。
- 报告内容全部来自本机真实记录，不补造数据。

## 四、资料与笔记高级管理

第四阶段前已有资料/笔记中心、搜索、知识点/错题/任务关联、备份和存储占用检查。

本阶段保留这些能力，未新增：

- 资料标签管理
- 资料收藏
- 笔记版本历史
- 批量管理
- 附件统一预览

这些功能留待后续版本，当前界面不提供虚假入口。

## 五、通知中心

- 新增「通知」页面，统一展示今日、复习、逾期、同步、报告、备份通知。
- 支持未读/已读、分类筛选、单条删除、全部已读、清理通知并撤销。
- 同步失败会生成同步失败通知。
- 自动化提醒只写入本机通知，不调用系统通知权限；系统通知被拒绝不影响使用。

## 六、个性化与主题系统

- 保留原有院校主题，新增浙江大学、中国科学技术大学主题。
- 优化深色模式和浅色主题变量。
- 新增默认首页、常用科目、字体大小设置。
- 首页模块顺序和隐藏设置继续使用 `meta/homeCfg`。
- 新增「今日自动安排」首页模块。
- 主题和偏好随备份保存，不改变学习数据。

## 七、测试与稳定性

- 保留前四套安全/功能/桌面测试。
- 新增自动化、通知、报告导出、PDF、设备信息、PWA 元数据、压力测试和桌面构建测试。
- 新增 `verify.yml`：Node 22、`npm ci`、`npm run build`、`node src-tauri/prepare.mjs`、桌面 `app.js` 语法检查。
- 发布工作流继续在构建失败时阻止发布。

## 八、性能与资源

- 继续使用图片懒加载、异步解码和并行照片加载。
- 任务实际时长使用一次性地图统计，避免逐任务重复扫描。
- 报告按当前周期即时汇总，不持久化整份报告 JSON，减少长期占用。
- 自动任务通过来源键去重，避免重复任务。
- 通知最多保留 100 条，冲突记录最多 10 条。

## 九、数据安全与隐私

- 同步密码/加密口令仍仅保存在内存，不写入数据库或备份。
- 同步只上传学习记录和照片；设备标识、通知、活动日志和同步凭据不进入云端。
- 新增 `meta/activityLog` 记录备份导出、导入等操作。
- 新增 `meta/backupState`，距离上次备份超过 7 天时在通知中心提醒。
- AI 默认关闭且不发起网络请求；密钥只在内存中，外部 AI 边界未启用。
- 清除全部数据仍保留二次确认和导出备份提示。
- 日志检查未发现新增的密码、令牌或密钥输出。

## 十、工程化与维护

- 设置页显示应用版本和数据版本。
- 数据版本升级为 `DATA_SCHEMA_VERSION = 4`，迁移记录写入 `meta/schema.history`。
- 新增 GitHub Actions 验证工作流。
- 保留现有 `index.html` 单文件结构；拆分 JS/CSS 仍为后续工作，未在本阶段冒险改变构建链路。

## 数据兼容性

- SQLite / IndexedDB 表结构未变化。
- 新增字段和 meta 记录均为可选。
- 旧版本数据可以直接读取；旧设置缺少 `homeView`、`fontScale` 等字段时使用默认值。
- 备份导入仍保留旧数据兼容检查。

## 测试结果

已执行并通过：

```sh
node tests/phase1-security.test.mjs
node tests/phase1-desktop-bridge.test.mjs
node tests/phase2-features.test.mjs
node tests/phase2-desktop.test.mjs
node tests/phase3-intelligence.test.mjs
node tests/phase3-desktop.test.mjs
node tests/phase4-platform.test.mjs
node tests/phase4-desktop.test.mjs
npm run build
node src-tauri/prepare.mjs
```

第四阶段测试覆盖：

- 自动复习任务生成与防重复。
- 自动提醒时间、待复习/逾期/今日/备份通知。
- 通知已读、全部已读、备份提醒。
- 日/周/月/阶段报告。
- 报告 HTML 与 PDF 导出（Playwright 下载验证）。
- 设备标识稳定、最近同步设备展示。
- PWA manifest、Service Worker 元数据。
- AI 关闭回退、设置页隐私说明。
- 100 次页面切换压力测试。
- 桌面构建版对应功能。

## 已知问题

- 真实腾讯云 CloudBase 多设备同步仍未在真实云环境测试；最近同步设备仅验证了本机记录和模拟云数据。
- 设备信息通过云端数据文档携带，不是独立设备表；多设备同时在线时的设备管理能力有限。
- 资料标签、收藏、版本记录、批量管理和统一附件预览未实现。
- 通知中心是应用内通知，未接入浏览器系统通知权限流程。
- 自动化周报/月报目前只生成通知，报告内容由报告中心按需计算。
- 未执行完整 Tauri `cargo test`、Windows/macOS 安装包构建。
- 没有真实手机软键盘和长时间真实用户使用测试。
- 页面 JS/CSS 仍未拆分为独立模块。

## 关键截图

- [首页自动安排](/root/workspace/my-kaoyan-desk/docs/images/phase4-home-auto.png)
- [学习报告](/root/workspace/my-kaoyan-desk/docs/images/phase4-reports.png)
- [通知中心](/root/workspace/my-kaoyan-desk/docs/images/phase4-notices.png)
- [自动化设置](/root/workspace/my-kaoyan-desk/docs/images/phase4-automation.png)
