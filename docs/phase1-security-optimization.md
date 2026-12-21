# 第一阶段优化：安全与基础稳定性

日期：2026-12-22  
分支：`optimize/phase-1-security`

## 修改文件清单

| 文件 | 修改 |
| --- | --- |
| `src-tauri/README.md` | 移除错误仓库的桌面版下载链接，改为当前仓库 Releases 页并说明尚未发布安装包 |
| `index.html` | 收紧记录 ID 校验、补全字段类型校验、修复动态属性/文本拼接、补充知识库和设置数据的转义 |
| `src-tauri/main.rs` | 后端参数与数据校验、单条/批量大小限制、照片白名单、SQLite 事务导入、Rust 单元测试 |
| `src-tauri/Cargo.toml` | 新增 `serde_json` 直接依赖 |
| `src-tauri/Cargo.lock` | 同步根包依赖列表 |
| `src-tauri/prepare.mjs` | 适配桌面构建中的备份校验函数和发布文本 |
| `tests/phase1-security.test.mjs` | 阶段一浏览器自动化安全测试 |
| `tests/phase1-desktop-bridge.test.mjs` | 桌面 Tauri invoke 桥接自动化测试 |
| `tests/README.md` | 测试运行说明 |

## 任务 1：桌面版下载地址

核查结果：

- 当前项目仓库 `z2633290288-tech/my-kaoyan-desk` 的 Releases 数量为 0。
- 原文档中的 `wyyyy0207-ai/kaoyan-desk` Releases 数量也为 0。
- 桌面发布工作流 `desktop.yml` 只会发布到当前仓库。

因此没有把其他仓库的安装包当作当前项目发布物，也没有保留虚假的“下载最新版本”入口。`src-tauri/README.md` 现在链接当前仓库的 Releases 页，并明确说明当前尚未发布安装包，安装包名称只是构建产物说明。

## 任务 2：SQLite 参数验证

Rust 后端新增 `valid_record_id`、`valid_docs_id`、`valid_json_value`、`valid_photo_data`、`validate_item`、`validate_import_items`：

- 只允许 `docs`、`photos` 两个 bucket。
- docs 记录 ID 必须以允许的集合名开头，集合名白名单为：
  `progress`、`customKp`、`mistakes`、`exams`、`sessions`、`materials`、`schools`、`todos`、`meta`、`mentor`。
- ID 长度限制 128 字符；拒绝空 ID、控制字符、反斜杠、引号、尖括号、`&`、`..`、`__proto__`、`constructor`、`prototype`、`then`。
- 单条 docs 记录最大 2MB；单条照片数据最大 12MB，照片 JSON 最大 13MB。
- 单次导入最多 55000 条，总数据量最大 256MB。
- docs 数据必须是 JSON 对象，包含正确的 `col`、`data.id`，嵌套深度、数组长度、对象键数量、单字符串长度都有上限。
- 照片必须匹配 JPEG / PNG / WebP / GIF 的 data URL 前缀、Base64 字符集和文件头。
- `write_item`、`import_items`、`list_items`、`read_photo` 都执行校验；错误返回明确字符串。
- `import_items` 在 SQLite 事务中执行，失败回滚。

关键对比：

```rust
// 修改前
if !matches!(bucket.as_str(), "docs" | "photos") || id.is_empty() {
    return Err("Invalid record".into());
}

// 修改后
validate_item(&bucket, &id, &item)?;
```

## 任务 3：innerHTML 审计

已逐个检查 `index.html` 中的 23 处 `innerHTML`。结论：

- 静态模板和由受控常量生成的 HTML 保留。
- 数据库/导入/同步数据进入 HTML 前统一经过 `esc()` 或 `textContent`。
- 图片、按钮等元素继续使用 DOM API。
- 错题照片仍不使用原始数据拼 `innerHTML`，而是创建 `img` 后设置 `src`。
- 修复了此前遗漏的动态位置：
  - 记录 ID 写入 `data-id` / `data-sid` / `data-photo` 时全部转义。
  - 记录 `subj` 写入 class 时转义，并限制导入的 `subj` 必须是已知科目。
  - 错题日志、错题错因、套卷类型、记录开始时间、设置日期、计划单位等文本转义。
  - `sheetSimple` 的标题、字段标签、字段 ID、占位符和动作名转义。
  - 导出备份时过滤不合规图片。
- 备份导入增加记录字段类型校验：progress 状态/阶段/日期、错题重要程度/重做次数/掌握状态/日志、套卷分数/用时/日期、学习记录时长/日期、待办完成状态、资料状态、院校分数线等。
- 导入的 `photoId`、`kpId` 必须是合法 ID；不合法时整份备份拒绝。

## 任务 4：测试结果

### 自动化测试

已执行并通过：

```sh
node tests/phase1-security.test.mjs
node tests/phase1-desktop-bridge.test.mjs
```

覆盖：

- 正常 PNG / GIF / WebP 图片通过；SVG、HTML、伪装 JPEG、非法 Base64、超长图片被拒绝。
- 损坏 JSON、非法 ID、超大记录、非法集合、非法图片的备份被拒绝。
- 正常备份导入、导出成功。
- 恶意 HTML/脚本字段导入后在总览、专注、今日、进度、周报、总结、统计、知识库、错题本、规划、套卷、资料、图谱、院校、设置、更多以及详情弹层中均不执行。
- 错题标题、备注中的 HTML 标签按普通文本显示。
- 图片无法加载时显示「图片不可用」。
- 导入失败不写入数据。
- 新增、修改、删除记录；刷新后记录和照片仍在。
- 桌面桥接写入等待、写入失败提示、导入回滚、图片校验。

Rust 校验函数另外在独立测试 crate 中编译并运行 3 个测试，全部通过。`cargo metadata --no-deps --locked` 和 `rustfmt --edition 2021 --check` 均能解析当前 `main.rs`（格式化检查存在项目原有的排版差异）。

### 构建

- `npm run build`：成功，输出 `10 bundled packages, 22 license entries`。
- `node src-tauri/prepare.mjs`：成功。
- 桌面版 `app.js` 语法检查：成功。

### 未能执行的测试

- 完整 `cargo test`：本环境缺少 Tauri 所需的 Linux 系统依赖和桌面构建环境。
- Windows NSIS / macOS DMG 实际构建：构建脚本只支持 macOS / Windows。
- GitHub Actions 实际发布：未在本环境触发。

## 未解决问题

- 当前仓库尚无已发布桌面安装包，文档已改为如实说明；需要在 Windows/macOS CI 执行发布工作流后，Releases 才会出现下载项。
- 只配置了 Windows 与 macOS 发布目标，没有 Linux 安装包；文档没有提供 Linux 下载入口。
- 本环境为 Android 上的 Ubuntu proot，无法完成 Tauri 桌面安装包的全量编译验证。
- 同步凭据仍采用仅内存保存，没有接入系统安全凭据库；这是上一阶段的既定限制。
- Rust 完整 `cargo test` 需要在安装 Tauri 系统依赖的 Windows/macOS 或 Linux 桌面上补跑。

## 版本更新说明

版本号仍为 `1.0.0`，没有主动修改 `main` 分支。发布工作流会根据仓库标签自动计算下一个版本；本次修改不改变数据库结构，也不清空用户数据。
