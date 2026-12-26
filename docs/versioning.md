# 版本号规则

从 V1.6.15 起，项目只维护**一个对外版本号**，安装包、桌面后端、Web 应用与产品迭代记录保持一致：

| 位置 | 字段 | 当前值 |
|---|---|---|
| `package.json` | `version` | `1.6.15` |
| `package-lock.json` | 根包 `version` | `1.6.15` |
| `src-tauri/tauri.conf.json` | `version`（安装包版本） | `1.6.15` |
| `src-tauri/Cargo.toml` / `Cargo.lock` | `kaoyan-desk` 包版本 | `1.6.15` |
| `index.html` | `APP_VERSION`（设置页显示） | `1.6.15` |
| `README.md` | `版本记录` 最新条目 | `V1.6.15` |

## 与数据结构版本的区别

- `DATA_SCHEMA_VERSION`（当前 `17`）只表示本机 IndexedDB / SQLite 的数据结构与迁移版本，不是产品版本号，不要随功能发版随意改动。
- `KB_COURSE_TREE_VERSION`、`meta.modeIsolation.version` 等是各自数据迁移的版本标记，同样独立于产品版本。

## 发版检查

1. 同步修改上表 6 处版本号（含 `Cargo.lock` 中 `kaoyan-desk` 包版本，避免 `--locked` 构建失败）。
2. 在 `README.md` 的「版本记录」增加一条，并在 `docs/` 写明本版改动。
3. 运行 `node scripts/generate-zsb-demo.mjs` 重新生成演示测试数据（若课程树、题型或校验规则有变化）。
4. 重新构建 Windows 安装包；产物文件名会带新版本号（如 `Kaoyan Desk_1.6.15_x64-setup.exe`）。
