# 安全与可靠性修改说明

日期：2026-12-22

本次修改依据项目代码审查清单完成。未改变数据库结构，未删除现有功能；网页版与桌面版的数据仍各自独立。

## 修改文件清单

| 文件 | 修改内容 |
| --- | --- |
| `index.html` | 图片数据白名单校验、错题照片安全渲染、备份导入校验与事务导入、写入队列与错误提示、同步密码改为仅内存保存、旧明文凭据清理 |
| `src-tauri/desktop.js` | SQLite 写入等待、写入失败提示、批量导入事务调用、图片数据校验、读取队列 |
| `src-tauri/main.rs` | SQLite WAL / synchronous=FULL / busy_timeout、`import_items` 事务命令、输入校验 |
| `src-tauri/prepare.mjs` | 适配桌面打包脚本，保留备份校验函数，更新同步凭据说明文本 |
| `.github/workflows/desktop.yml` | 自动版本号、标签冲突检查、拒绝覆盖旧发布、构建失败不发布 |
| `README.md`、`docs/cloudbase.md`、`docs/faq.md`、`src-tauri/README.md` | 同步凭据与备份导入说明同步更新 |

## 问题修复说明

### 1. 备份导入 XSS

- 新增 `isSafePhotoData()`：只接受 `data:image/jpeg|png|webp|gif;base64,...`，限制字符串长度不超过 12MB，并检查图片文件头（JPEG / PNG / GIF / WebP）。
- 拒绝 SVG、HTML、JavaScript、伪装成图片的脚本和非法 Base64。
- 备份导入不再用 `startsWith("data:image/")` 放行。
- 错题详情改为 `document.createElement("img")`、`img.src`、`replaceChildren()`，不再把图片数据拼进 `innerHTML`。
- 错题卡片、照片查看、背景照片、错题本 PDF/HTML 导出同样只使用通过校验的图片数据。

### 2. 备份导入数据验证

- 新增 `validateBackup()`：检查备份结构、记录是否为对象、ID、`createdAt` / `updatedAt`、字段类型、长度、嵌套深度、数组上限，拒绝 `__proto__` / `constructor` / `prototype` / `then` 等保留键。
- 单条记录上限 1MB，单次导入记录上限 50000 条、图片上限 5000 张、文件上限 256MB。
- 导入前先完整校验，再写入；写入时使用 IndexedDB 多表事务或 SQLite 事务。
- 校验失败或事务失败时整份拒绝，原有数据不变。
- 导入仍按 `updatedAt` 合并，不会用旧备份覆盖较新的本机记录。
- 导入时跳过 `syncCfg` / `syncState`，旧备份里的同步密码不会被恢复。

### 3. SQLite / IndexedDB 写入可靠性

- 网页版和桌面版都增加串行写入队列，所有新增、修改、删除按顺序等待完成。
- 写入失败不再静默忽略：桌面端调用 `failure()` 显示红色错误条并记录 `persistent = false`；网页端监听 IndexedDB 事务错误并显示明确提示。
- 调用方可以通过 `DB.flush()` 或 `await DB.put()` 判断写入结果。
- SQLite 开启 WAL、`synchronous=FULL` 和 `busy_timeout=5000`。
- 备份导入在 SQLite 中使用单事务 `import_items`。

### 4. 同步账号和密码

- 同步密码和可选加密口令改为只保存在当前页面内存，不写入本机数据库、备份、`localStorage` 或 `sessionStorage`。
- 启动时清理旧版本 `syncCfg` 中的 `pass` / `secret` 字段，并提示用户重新输入。
- 同步卡片不再回填密码或加密口令，只保留用户名、环境 ID、Publishable Key 和自动同步开关。
- 重启或刷新后，同步状态区显示「需要重新输入同步密码」。
- 现有日志代码未输出密码、令牌或密钥。

### 5. 桌面端自动发布

- 新增 `version` 作业：未指定版本时从 `package.json` 读取版本；若标签已存在，则取最新标签自动递增补丁号。
- 发布前检查远端标签和 GitHub Release 是否已存在，存在则失败退出。
- 构建作业失败时，`publish` 作业因 `needs` 不会运行。
- 发布标签、Release 标题和构建中的 package / Tauri 配置版本使用同一个计算出的版本号。

## 测试结果

测试环境：Android 上的 Ubuntu 24.04 proot，Node v24.22.3，Playwright Chromium 141 headless。

已执行并通过：

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run build
node src-tauri/prepare.mjs
```

- 网页版脚本语法检查：通过。
- 桌面版 `app.js` 语法检查：通过。
- 安全与功能测试（Playwright）：通过。
  - 正常 PNG / GIF / WebP 通过；SVG、HTML、伪装的 JPEG、非法 Base64、超长数据被拒绝。
  - 恶意备份导入被拒绝，现有记录未变化，未执行脚本。
  - 正常备份导入记录和照片成功。
  - 错题详情用 `<img>` 显示正常图片；无效图片显示「图片不可用」。
  - 模拟事务失败时不写入数据，提示导入失败。
  - 新增、修改记录在刷新后仍存在。
  - 旧明文同步密码在重启后被清理，备份导出不包含同步配置。
- 桌面桥接测试（Playwright + 模拟 Tauri invoke）：通过。
  - 写入等待并落库。
  - 写出失败时 `await DB.put()` / `DB.flush()` 收到错误，显示错误条，数据未落库。
  - 桌面端备份导入和图片校验通过。
- GitHub Actions YAML 解析：通过；版本计算 shell 逻辑在临时 Git 仓库中验证通过。

未能在本环境执行：

- `cargo test`：环境未安装 Rust 工具链及 Linux 下 Tauri 构建依赖。
- 桌面端 NSIS / DMG 构建：项目脚本只支持在 macOS / Windows 上执行。
- GitHub Actions 真实触发：需要仓库权限和远端运行环境。
- `rustfmt --edition 2021 --check src-tauri/main.rs` 可解析语法，但仓库原有代码未统一格式化，存在格式差异。

## 未解决问题

- 尚未接入操作系统安全凭据库（Windows Credential Manager、macOS Keychain、Android Keystore）。当前采用更保守的「不落盘、仅内存」方案；如需自动恢复同步，需要新增 Tauri 凭据插件并在三端构建验证。
- 重启后自动同步不会自动恢复，必须先手动输入同步密码并点「保存并同步」。
- 旧版本已经写入本机数据库或旧备份中的明文密码无法被本次修改追溯删除；用户应删除旧备份并更换云服务密码。
- 旧的 `data:image/svg+xml`、`data:image/jpg` 等图片会被新的白名单拒绝，需要重新导入符合要求的图片。
- 网页版在无 IndexedDB 的纯内存降级模式下仍无法跨重启保存数据，这是原有行为。
- 桌面安装包和真实 GitHub Release 未在本环境验证，需在 CI 触发后复核。
