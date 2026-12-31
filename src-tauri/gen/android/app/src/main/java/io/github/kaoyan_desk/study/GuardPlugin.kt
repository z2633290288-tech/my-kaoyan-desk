package io.github.kaoyan_desk.study

import android.app.Activity
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import app.tauri.plugin.PluginManager
import org.json.JSONArray

// 专注守护（V1.6.39）：
// ① 勿扰：专注开始后静音其他 App 的通知（需要「勿扰」特殊权限 ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS），
//    专注结束 / 休息开始时恢复之前的打断模式；
// ② 应用拦截：GuardService 前台服务轮询 UsageEvents，前台不是自己且不在白名单时把本应用拉回前台，
//    需要用户授予「显示在其他应用上层」（Settings.canDrawOverlays，Android 10+ 后台启动 Activity 的豁免通道）；
// ③ 全局白名单：JS 传入包名列表，白名单里的 App 不拦截。
// JS 侧通过 plugin:guard|policyAccess / openPolicyAccess / overlayGranted / openOverlay / dnd /
// installedApps / startGuard { apps: [包名] } / stopGuard 调用。
@TauriPlugin
class GuardPlugin(private val host: Activity) : Plugin(host) {
  private val ctx: Activity get() = PluginManager.activity ?: host
  private var savedFilter = -1

  private fun nm(): NotificationManager? = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager

  @Command
  fun policyAccess(invoke: Invoke) {
    val o = JSObject()
    o.put("granted", nm()?.isNotificationPolicyAccessGranted ?: false)
    invoke.resolve(o)
  }

  @Command
  fun openPolicyAccess(invoke: Invoke) {
    try {
      ctx.startActivity(
        Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS)
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      )
      invoke.resolve(JSObject())
    } catch (e: Throwable) {
      invoke.reject("打开勿扰授权页失败：" + (e.message ?: ""))
    }
  }

  @Command
  fun overlayGranted(invoke: Invoke) {
    val o = JSObject()
    o.put("granted", Settings.canDrawOverlays(ctx))
    invoke.resolve(o)
  }

  @Command
  fun openOverlay(invoke: Invoke) {
    val via = openOverlayPage()
    val o = JSObject()
    o.put("via", via)
    invoke.resolve(o)
  }

  // 打开「显示悬浮窗 / 后台弹出界面」相关授权页，按系统适配：
  // 1) MIUI / HyperOS 的应用权限编辑页（悬浮窗 + 后台弹出界面两个开关都在这）；
  // 2) 原生安卓悬浮窗授权页（定位到本应用）；
  // 3) 兜底：应用详情页（所有系统都有，用户从「权限」里手动开）。
  private fun openOverlayPage(): String {
    try {
      val miui = Intent("miui.intent.action.APP_PERM_EDITOR")
      miui.setClassName("com.miui.securitycenter", "com.miui.permcenter.permissions.PermissionsEditorActivity")
      miui.putExtra("extra_pkgname", ctx.packageName)
      miui.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      if (miui.resolveActivity(ctx.packageManager) != null) {
        ctx.startActivity(miui)
        return "miui"
      }
    } catch (e: Throwable) {}
    try {
      val aosp = Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + ctx.packageName))
      aosp.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      if (aosp.resolveActivity(ctx.packageManager) != null) {
        ctx.startActivity(aosp)
        return "aosp"
      }
    } catch (e: Throwable) {}
    try {
      val details = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + ctx.packageName))
      details.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      ctx.startActivity(details)
      return "details"
    } catch (e: Throwable) {}
    return "none"
  }

  @Command
  fun dnd(invoke: Invoke) {
    val on = invoke.getArgs().optBoolean("on", true)
    val manager = nm()
    if (manager == null || !manager.isNotificationPolicyAccessGranted) {
      invoke.reject("还没有「勿扰」授权：设置 → 专注守护 里开启一次勿扰即可引导授权")
      return
    }
    try {
      if (on) {
        savedFilter = manager.currentInterruptionFilter
        manager.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_NONE)
      } else {
        val restore = if (savedFilter >= NotificationManager.INTERRUPTION_FILTER_ALL) savedFilter else NotificationManager.INTERRUPTION_FILTER_ALL
        manager.setInterruptionFilter(restore)
        savedFilter = -1
      }
      val o = JSObject()
      o.put("on", on)
      invoke.resolve(o)
    } catch (e: Throwable) {
      invoke.reject("勿扰切换失败：" + (e.message ?: ""))
    }
  }

  @Command
  fun installedApps(invoke: Invoke) {
    try {
      val pm = ctx.packageManager
      val query = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
      val ris = if (Build.VERSION.SDK_INT >= 33) {
        pm.queryIntentActivities(query, android.content.pm.PackageManager.ResolveInfoFlags.of(0))
      } else {
        @Suppress("DEPRECATION")
        pm.queryIntentActivities(query, 0)
      }
      val arr = JSONArray()
      val seen = HashSet<String>()
      for (ri in ris) {
        val pkg = ri.activityInfo?.packageName ?: continue
        if (pkg == ctx.packageName || !seen.add(pkg)) continue
        val item = JSObject()
        item.put("pkg", pkg)
        item.put("label", try { ri.loadLabel(pm).toString() } catch (e: Throwable) { pkg })
        arr.put(item)
      }
      val o = JSObject()
      o.put("apps", arr)
      invoke.resolve(o)
    } catch (e: Throwable) {
      invoke.reject("读取应用列表失败：" + (e.message ?: ""))
    }
  }

  @Command
  fun startGuard(invoke: Invoke) {
    try {
      val apps = ArrayList<String>()
      val raw = invoke.getArgs().optJSONArray("apps")
      if (raw != null) {
        for (i in 0 until raw.length()) {
          val p = raw.optString(i, "")
          if (p.isNotEmpty() && !apps.contains(p) && apps.size < 64) apps.add(p)
        }
      }
      // 兜底（V1.6.42）：数组参数万一在桥接上丢失，用逗号分隔字符串补一枪（字符串参数已在真机验证可用）。
      if (apps.isEmpty()) {
        val csv = invoke.getArgs().optString("appsCsv", "")
        if (csv.isNotBlank()) {
          for (p in csv.split(",")) {
            val t = p.trim()
            if (t.isNotEmpty() && !apps.contains(t) && apps.size < 64) apps.add(t)
          }
        }
      }
      GuardStore.setActive(ctx, apps)
      val intent = Intent(ctx, GuardService::class.java).putExtra("apps", apps.toTypedArray())
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) ctx.startForegroundService(intent) else ctx.startService(intent)
      val o = JSObject()
      o.put("apps", apps.size)
      invoke.resolve(o)
    } catch (e: Throwable) {
      invoke.reject("启动守护失败：" + (e.message ?: ""))
    }
  }

  @Command
  fun stopGuard(invoke: Invoke) {
    try {
      GuardStore.setInactive(ctx)
      ctx.stopService(Intent(ctx, GuardService::class.java))
      invoke.resolve(JSObject())
    } catch (e: Throwable) {
      invoke.reject("停止守护失败：" + (e.message ?: ""))
    }
  }

  // 无障碍守护是否已开启（V1.6.41：联想等没有悬浮窗授权页的系统用无障碍服务拦截）
  private fun isA11yEnabled(): Boolean {
    return try {
      val enabled = Settings.Secure.getString(ctx.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES) ?: ""
      val full = ctx.packageName + "/" + GuardAccessibilityService::class.java.name
      val short = ctx.packageName + "/." + GuardAccessibilityService::class.java.simpleName
      enabled.split(':').any { val t = it.trim(); t.equals(full, true) || t.equals(short, true) }
    } catch (e: Throwable) {
      false
    }
  }

  @Command
  fun a11yEnabled(invoke: Invoke) {
    val o = JSObject()
    o.put("enabled", isA11yEnabled())
    invoke.resolve(o)
  }

  @Command
  fun openA11y(invoke: Invoke) {
    try {
      ctx.startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      invoke.resolve(JSObject())
    } catch (e: Throwable) {
      invoke.reject("打开无障碍设置失败：" + (e.message ?: ""))
    }
  }
}
