# 安卓 APK 构建说明（V1.6.16 起）

## 产物

- 文件名：`Kaoyan-Desk-Android-arm64-v1.6.16.apk`
- 应用名：**上岸工作台**（包名 `io.github.kaoyan_desk.study`）
- 架构：`arm64-v8a`（仅 64 位 ARM，Android 7.0+ / minSdk 24，targetSdk 37）
- 签名：release 自签名（v2/v3 方案）
- 签名密钥：`数据隔离修复_2026-12-26/android-signing/kaoyan-desk.jks`（alias `kaoyan-desk`，store/key 密码 `kaoyan-desk-2026`）。**请私下保管**，后续升级 APK 必须使用同一密钥才能覆盖安装；该文件不提交到仓库。

## 工程结构

- `src-tauri/gen/android`：Tauri 生成的 Gradle 工程（已纳入版本管理，镜像、应用名等改动已保留）。
- Rust 端拆成 `src-tauri/lib.rs`（`#[cfg_attr(mobile, tauri::mobile_entry_point)] pub fn run()`）与 `src-tauri/main.rs`（桌面入口），桌面行为不变。
- `rfd` 依赖仅在非 Android 目标启用；Android 上的 `export_file` 命令暂返回不支持。

## 构建环境

- JDK 17：`C:\dev\jdk17\jdk-17.0.21.0.2+1`
- Android SDK：`C:\Android\Sdk`（Platform 37.0、Build-Tools 36.0.0、NDK 28.2.13676358）
- Rust target：`aarch64-linux-android`
- Tauri CLI 2.13.1：`repo/.desktop-tools/node_modules/@tauri-apps/cli`
- Gradle 9.9.2（wrapper 已指向腾讯镜像）；Maven 仓库在 `build.gradle.kts` / `buildSrc/build.gradle.kts` 增加阿里云镜像；本机 `~/.gradle/gradle.properties` 配了 `127.0.0.1:60059` 代理。

## 构建与签名

```sh
export JAVA_HOME='C:\dev\jdk17\jdk-17.0.21.0.2+1'
export ANDROID_HOME='C:\Android\Sdk'
export ANDROID_SDK_ROOT='C:\Android\Sdk'
export NDK_HOME='C:\Android\Sdk\ndk\28.2.13676358'
export PATH="$HOME/.cargo/bin:$PATH"

# 1) 构建未签名 arm64 release APK
node .desktop-tools/node_modules/@tauri-apps/cli/tauri.js android build --apk --target aarch64 --ci

# 2) 对齐并签名
BT=/c/Android/Sdk/build-tools/36.0.0
$BT/zipalign.exe -f -p 4 \
  src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release-unsigned.apk \
  ../android-aligned.apk
$BT/apksigner.bat sign \
  --ks ../数据隔离修复_2026-12-26/android-signing/kaoyan-desk.jks \
  --ks-key-alias kaoyan-desk \
  --ks-pass pass:kaoyan-desk-2026 --key-pass pass:kaoyan-desk-2026 \
  --out ../平板布局修复_2026-12-30/Kaoyan-Desk-Android-arm64-v1.6.30.apk ../android-aligned.apk

# 3) 生成自动更新清单 update.json 并把安装包放进 download/（随 Pages 一起发布）
node scripts/update-feed.mjs --apk ../平板布局修复_2026-12-30/Kaoyan-Desk-Android-arm64-v1.6.30.apk --notes ../平板布局修复_2026-12-30/更新说明.txt
```

> Tauri CLI 内部会同时启动 Gradle 与本地 IPC 供 `rustBuild*` 调用；不要直接单独跑 `gradlew assemble*Release`，否则会报 `failed to connect to the Tauri CLI`。

## 已知限制

- **备份/报告导出**：Android 上的 `export_file`（原桌面 `rfd` 弹窗）暂不可用，点击导出会提示失败；备份仍保存在本机 SQLite，换机/升级前请先使用网页版导出，或等待后续用 Android 文件保存/分享能力补齐。
- 只有 arm64 APK，未构建 `armeabi-v7a` / `x86_64`；未上架 Google Play（自签名安装包，需允许「安装未知来源应用」）。
- 真机上的文件选择器（拍照/相册）与键盘避让需在安装后复测；网页版这两项已由用户真机自测通过。
- **局域网互传**：只在同一 Wi-Fi / 手机热点下可用；首次配对需在设置页操作，配对后只要两台都打开应用（前台）并连同一 Wi-Fi 就会自动同步，切后台/锁屏停止监听。Android 17（API 37）及以上首次启动会询问「本地网络」权限（`ACCESS_LOCAL_NETWORK`），需允许；Android 16 及以下不弹窗。数据为局域网明文直传。
