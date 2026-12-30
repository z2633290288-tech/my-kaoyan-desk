# V1.6.30 平板顶部空白与专注页间距修复

## 版本信息

- 版本号：1.6.30（versionCode 1006030）
- 安装包：`Kaoyan-Desk-Android-arm64-v1.6.30.apk`
- 架构：arm64-v8a，targetSdk 37，minSdk 24
- 大小：8,006,230 字节
- SHA-256：`5459521a89352236b0d1d876f593973710fe06be2598f0f1e0bb16f7505dc2c4`
- 签名：沿用既有 keystore，v2 / v3 签名校验通过

## 本次修复

### 1. 平板（及手机安装版）顶部多出一大片空白

**原因**：V1.6.26 给原生 `MainActivity` 的根内容加了系统栏安全区内边距（顶部 = 状态栏高度）；网页里 `.topnav` 的 `padding-top: calc(10px + env(safe-area-inset-top))` 与 `:root` 的 `padding-top: env(safe-area-inset-top)` 也在读取安全区。在 Android 15+ 的 edge-to-edge WebView（Chrome 130+）中 `env(safe-area-inset-top)` 同样是状态栏高度，**同一份安全区被叠加了两次**（原生一次 + 网页一次），顶部因此空出一整条状态栏高度的空白。平板屏幕大、状态栏高，所以特别明显。

**修复**：

- 网页内所有 `env(safe-area-inset-*)` 统一改为 CSS 变量 `--sa-t / --sa-r / --sa-b / --sa-l`（定义在头部第一个 `<style>` 的 `:root`，值仍来自 `env()`）。
- 脚本开头新增 `markNative()`：检测到 `window.__TAURI__`（安卓 / 桌面安装版）时给 `<html>` 加 `native` 类，`html.native` 把四个变量归零为 `0px`，安全区只由原生 `MainActivity` 的根内容 padding 留一次。
- 网页版（浏览器 / PWA）不加 `native` 类，`env()` 行为与之前一致。

### 2. 专注页「番茄 25」模式行与「高等数学」科目行贴在一起

**原因**：V1.6.25 为休息倒计时把专注页内容包了一层 `<div class="focus-normal">`，但该层没有 flex 布局，原本 `.focus-page` 的 `gap: 22px`（窄屏 12px）失效，两行按钮直接相邻。

**修复**：

- `.focus-normal` 恢复 `display:flex; flex-direction:column; align-items:center; gap:22px; width:100%`，窄屏（≤860px）`gap:12px`。
- `.focus-normal > .subj-pick` 增加 `margin-top:6px`（窄屏 4px）：模式行与科目行间距为平板 28px、手机 16px。
- 专注页圆环、控制按钮、休息入口等元素之间也一并恢复原有行间距。

## 验证

- 新增 `tests/phase6-tablet-focus-layout.test.mjs`：静态检查 + 平板 1100×720 模拟原生容器（`window.__TAURI__`）注入 30px 顶部 / 40px 左侧安全区 → `.topnav` padding-top 10px、`html` padding-top 0、`main` 左边距 28px；网页版对照仍为 40 / 30 / 40；专注页模式行与科目行间距平板 28px、手机 16px；390px 与 1100px 均无横向溢出。
- 本地全部 50 套 Playwright 测试通过。
- APK 内嵌资源已解压确认：`APP_VERSION = "1.6.30"`、含 `markNative`、`html.native` 归零规则与 `.focus-normal` 新样式；`aapt2` 确认 versionName 1.6.30 / versionCode 1006030 / arm64-v8a / REQUEST_INSTALL_PACKAGES。
- `update.json` 已更新为 1.6.30 并随 `download/kaoyan-desk-arm64-1.6.30.apk` 发布，V1.6.27+ 可在应用内「设置 → 应用更新」直接升级。

## 说明

- 真机 / 平板未复测（本机无 adb 设备）：安装后请确认顶部空白是否消失、专注页两行间距是否合适；如仍有异常请截图反馈。
- 数据完全兼容，覆盖安装不会清除学习记录。
