package io.github.kaoyan_desk.study

import android.content.Context

// 专注守护的跨组件共享状态（GuardPlugin 写 / GuardService 与 GuardAccessibilityService 读）。
// 用 SharedPreferences 保存「守护是否激活 + 白名单包名」，进程被杀后恢复服务也能拿到最新白名单。
object GuardStore {
  private const val PREFS = "guard_prefs"
  private const val KEY_ACTIVE = "active"
  private const val KEY_APPS = "apps"

  fun setActive(ctx: Context, whitelist: List<String>) {
    try {
      ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
        .putBoolean(KEY_ACTIVE, true)
        .putStringSet(KEY_APPS, HashSet(whitelist))
        .apply()
    } catch (e: Throwable) {
    }
  }

  fun setInactive(ctx: Context) {
    try {
      ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(KEY_ACTIVE, false).apply()
    } catch (e: Throwable) {
    }
  }

  fun isActive(ctx: Context): Boolean =
    ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(KEY_ACTIVE, false)

  fun whitelist(ctx: Context): Set<String> =
    ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getStringSet(KEY_APPS, HashSet()) ?: HashSet()
}
