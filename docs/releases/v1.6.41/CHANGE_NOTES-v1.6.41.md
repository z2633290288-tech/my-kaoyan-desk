# V1.6.41 专注守护 · 无障碍拦截（适配联想 ZUI）

## 问题（用户真机反馈）

联想 ZUI 平板的「应用详情」页只有「读取应用列表」「应用自启」，没有悬浮窗 / 显示在其他应用上层的授权入口，系统搜索也搜不到——原生 `ACTION_MANAGE_OVERLAY_PERMISSION` 页被厂商拿掉，V1.6.40 的适配链（原生页 → 应用详情兜底）都找不到可授权的开关。

## 修复：新增「无障碍守护」路径

- 新增 `GuardAccessibilityService`（无障碍服务，所有品牌系统都在 设置 → 无障碍 里有入口）：
  - 只监听窗口切换事件（`typeWindowStateChanged`），`canRetrieveWindowContent=false`，**不读取屏幕内容、不收集数据**；
  - 专注守护激活时（`GuardStore.isActive`），前台窗口属于非白名单、非系统包（自身 / 桌面 / systemui / 输入法）→ 立即把「上岸工作台」拉回前台并提示被拦下的 App；
  - 无障碍服务是系统绑定的，属于 Android 10+ 后台启动 Activity 的豁免场景——**不需要悬浮窗权限**；原有前台轮询服务（GuardService）照常保留，悬浮窗与无障碍任一授权即可生效。
- 新增 `GuardStore`：SharedPreferences 共享「守护是否激活 + 白名单包名」，GuardService 与无障碍服务都从它读。
- `GuardPlugin` 新增 `a11yEnabled`（查 `Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES` 是否含本服务）与 `openA11y`（打开系统无障碍设置）；`startGuard/stopGuard` 同步写共享状态。
- 前端：拦截开关打开时若悬浮窗、无障碍都没授权 → 弹出双路径引导层（**方式一 · 无障碍守护（推荐）** → 去开启；方式二 · 悬浮窗授权 → 去开），已开无障碍则直接提示生效不再弹层；设置卡说明同步更新。

## 验证

- `tests/phase6-focus-guard.test.mjs` 扩展：无悬浮窗权限时弹权限引导层、点「无障碍守护」调用 `openA11y`、已开无障碍（a11yEnabled=true）时再开拦截不弹层并提示生效；原有开关/白名单/专注启停钩子断言全部保留；全套 55 套通过。
- 打包产物核对：无障碍服务声明、`res/xml/guard_accessibility.xml`、`GuardAccessibilityService` dex、versionName 1.6.41。

## 说明

- 版本：1.6.40 → 1.6.41（versionCode 1006041）；覆盖安装不会清除学习记录。
- 联想设备开启路径：设置 → 专注守护 开「拦截」→ 引导层点「去开启无障碍守护」→ 系统无障碍页找到「上岸工作台 · 专注守护」开启 → 返回。之后专注开始时切走其他 App 会被立即拉回。
- 无障碍授权由系统管理；关闭该服务或在专注里结束计时，守护立即失效。
