package io.github.kaoyan_desk.study

import android.accessibilityservice.AccessibilityService
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.view.accessibility.AccessibilityEvent
import android.view.inputmethod.InputMethodManager
import android.widget.Toast

// 专注守护 · 无障碍拦截（V1.6.41）：
// 部分国产系统没有「显示在其他应用上层 / 悬浮窗」授权页（如联想 ZUI），用无障碍服务实现「切走其他 App 自动拉回」：
// 只监听窗口切换事件（typeWindowStateChanged），不读取屏幕内容（canRetrieveWindowContent=false）、不收集任何数据。
// 专注守护激活（GuardStore.isActive）时，前台窗口属于非白名单、非系统包（桌面 / 系统界面 / 输入法 / 本应用）→ 把本应用拉回前台。
// 无障碍服务由系统绑定，属于 Android 10+ 后台启动 Activity 的豁免场景，不需要悬浮窗权限。
class GuardAccessibilityService : AccessibilityService() {

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    try {
      if (event == null || event.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
      if (!GuardStore.isActive(this)) return
      val pkg = event.packageName?.toString() ?: return
      if (pkg == packageName) return
      if (isSystemPkg(pkg)) return
      if (GuardStore.whitelist(this).contains(pkg)) return
      bounce(pkg)
    } catch (e: Throwable) {
    }
  }

  private fun isSystemPkg(pkg: String): Boolean {
    if (pkg == "android" || pkg == "com.android.systemui") return true
    try {
      val home = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
      val homePkg = packageManager.resolveActivity(home, PackageManager.MATCH_DEFAULT_ONLY)?.activityInfo?.packageName
      if (pkg == homePkg) return true
    } catch (e: Throwable) {
    }
    try {
      val ime = getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager
      if (ime.enabledInputMethodList.any { it.packageName == pkg }) return true
    } catch (e: Throwable) {
    }
    return false
  }

  private fun bounce(pkg: String) {
    try {
      val launch = packageManager.getLaunchIntentForPackage(packageName)
      if (launch != null) {
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        startActivity(launch)
      }
    } catch (e: Throwable) {
    }
    val label = try {
      packageManager.getApplicationLabel(packageManager.getApplicationInfo(pkg, 0)).toString()
    } catch (e: Throwable) {
      pkg
    }
    try {
      Toast.makeText(this, "专注中，已拉回「" + label + "」· 白名单可在 设置 → 专注守护 调整", Toast.LENGTH_SHORT).show()
    } catch (e: Throwable) {
    }
  }

  override fun onInterrupt() {}
}
