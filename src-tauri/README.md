# 考研工作台桌面版

[桌面版发布页](https://github.com/z2633290288-tech/my-kaoyan-desk/releases) · [网页版使用手册](../docs/guide.md)

当前仓库的 Releases 还没有发布桌面安装包。下面的文件名是构建产物的名称说明，发布后才会出现在上面的发布页；需要现在安装时请从源码构建。Source code 仅供开发，安装桌面版无需 Python、Node.js、腾讯云或 GitHub 账号。

- Windows 10/11 x64 选择 Windows-x64-Setup.exe，按安装向导操作。若尚未安装 WebView2 Runtime，首次安装需联网下载微软运行时。
- macOS 12 及以上选择 macOS-Universal.dmg，打开磁盘映像，将 Kaoyan Desk 拖入「应用程序」。兼容 Apple 芯片和 Intel Mac。
- 本版没有 Microsoft 认可的发布者证书或 Apple Developer ID 公证。系统可能提示未知发布者或阻止运行。请核对来源与 SHA256SUMS.txt，不要关闭系统安全保护。如无法安装，可使用[网页版](../README.md#快速开始)。

## 从网页迁移

桌面版首次运行使用独立 SQLite 数据库。它不会读取浏览器历史、已有备份或网页版的数据库。要迁移时，在网页「设置 → 备份与迁移」导出 JSON，再在桌面版同一位置导入。检查待办、照片与进度，保留原备份。桌面版导出 PDF、网页和 JSON 时会弹出保存对话框。JSON 未加密，请勿上传到仓库。

本机记录和照片保存在应用数据目录的 study.sqlite3 中。更新、卸载或换设备前请手动导出。默认离线，不预置任何云环境和账号。可选同步仅使用自行配置的环境；同步密码和可选加密口令只保存在当前内存中，重启后需要重新输入，不会写入本机数据库或备份。桌面内嵌浏览器的来源与网页不同，如果 CloudBase 拒绝来源，请保留安全域名限制并改用网页版同步或 JSON 迁移。

## 从源码构建

在对应操作系统准备 [Tauri 编译环境](https://v2.tauri.app/start/prerequisites/)、Node.js 22+ 和稳定版 Rust。在仓库根目录操作。macOS 需先执行 `rustup target add aarch64-apple-darwin x86_64-apple-darwin`。

```sh
npm install --prefix .desktop-tools --ignore-scripts --no-audit --no-fund @tauri-apps/cli@2.13.1
node src-tauri/run-build.mjs .desktop-tools/node_modules/@tauri-apps/cli/tauri.js
```

构建脚本只读取根目录的静态文件，在 src-tauri/web 组装桌面资源并汇总 Rust 依赖许可。桌面数据库和保存对话框由 main.rs 提供。Windows 产出 NSIS 安装程序，macOS 产出通用 .app。制作磁盘映像与发布步骤见[手动工作流](../.github/workflows/desktop.yml)。
