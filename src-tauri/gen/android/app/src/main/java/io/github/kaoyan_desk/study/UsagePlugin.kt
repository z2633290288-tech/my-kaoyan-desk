package io.github.kaoyan_desk.study

import android.app.Activity
import android.app.AppOpsManager
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.net.Uri
import android.os.Build
import android.os.Process
import android.provider.Settings
import android.util.Base64
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import app.tauri.plugin.PluginManager
import java.io.ByteArrayOutputStream
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale

// 屏幕时间 / App 前台运行时间（V1.6.31）：
// 读取系统「使用情况访问」记录，返回某一天各 App 的前台运行时长（daily）与单个 App 近 7 天趋势（week）。
// 需要用户在系统设置里给本应用开启「使用情况访问」：permission 检查、openSettings 跳到系统设置页。
// 数据只在手机本地读取，不上传；JS 侧通过 plugin:usage|permission / openSettings / daily / week 调用（见 index.html 的 USAGE 模块）。
@TauriPlugin
class UsagePlugin(private val host: Activity) : Plugin(host) {
  private val ctx: Activity get() = PluginManager.activity ?: host
  private val iconCache = HashMap<String, String>()

  companion object {
    private val DATE_RE = Regex("^\\d{4}-\\d{2}-\\d{2}$")
    private val PKG_RE = Regex("^[A-Za-z0-9_]+(\\.[A-Za-z0-9_]+)+$")
    private const val MIN_MS = 60_000L // 少于 1 分钟不列出（和界面上的「1 分钟」对齐）
    private const val MAX_ITEMS = 24
  }

  private fun hasUsageAccess(): Boolean {
    return try {
      val appOps = ctx.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
      val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        appOps.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), ctx.packageName)
      } else {
        appOps.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), ctx.packageName)
      }
      if (mode == AppOpsManager.MODE_DEFAULT) {
        ctx.checkCallingOrSelfPermission(android.Manifest.permission.PACKAGE_USAGE_STATS) == PackageManager.PERMISSION_GRANTED
      } else {
        mode == AppOpsManager.MODE_ALLOWED
      }
    } catch (e: Throwable) {
      false
    }
  }

  private fun parseDate(date: String): Calendar? {
    if (!DATE_RE.matches(date)) return null
    val fmt = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { isLenient = false }
    val d = try {
      fmt.parse(date) ?: return null
    } catch (e: Throwable) {
      return null
    }
    val cal = Calendar.getInstance()
    cal.time = d
    cal.set(Calendar.HOUR_OF_DAY, 0)
    cal.set(Calendar.MINUTE, 0)
    cal.set(Calendar.SECOND, 0)
    cal.set(Calendar.MILLISECOND, 0)
    return cal
  }

  // 返回 [当天 00:00, 次日 00:00) 的时间戳
  private fun dayBounds(date: String): Pair<Long, Long>? {
    val cal = parseDate(date) ?: return null
    val start = cal.timeInMillis
    cal.add(Calendar.DAY_OF_YEAR, 1)
    return Pair(start, cal.timeInMillis)
  }

  private fun shiftDate(date: String, deltaDays: Int): String? {
    val cal = parseDate(date) ?: return null
    cal.add(Calendar.DAY_OF_YEAR, deltaDays)
    return SimpleDateFormat("yyyy-MM-dd", Locale.US).format(cal.time)
  }

  private fun iconDataUrl(pkg: String): String {
    iconCache[pkg]?.let { return it }
    val url = try {
      val pm = ctx.packageManager
      val drawable = pm.getApplicationIcon(pkg)
      val size = 96
      val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
      val canvas = Canvas(bmp)
      drawable.setBounds(0, 0, size, size)
      drawable.draw(canvas)
      val out = ByteArrayOutputStream()
      bmp.compress(Bitmap.CompressFormat.PNG, 100, out)
      bmp.recycle()
      "data:image/png;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
    } catch (e: Throwable) {
      ""
    }
    iconCache[pkg] = url
    return url
  }

  @Command
  fun permission(invoke: Invoke) {
    val o = JSObject()
    o.put("granted", hasUsageAccess())
    invoke.resolve(o)
  }

  @Command
  fun openSettings(invoke: Invoke) {
    try {
      val specific = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS, Uri.parse("package:" + ctx.packageName))
      specific.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      try {
        ctx.startActivity(specific)
      } catch (e: Throwable) {
        val all = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)
        all.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        ctx.startActivity(all)
      }
      val o = JSObject()
      o.put("opened", true)
      invoke.resolve(o)
    } catch (e: Throwable) {
      invoke.reject("无法打开系统设置：" + (e.message ?: ""))
    }
  }

  @Command
  fun daily(invoke: Invoke) {
    try {
      val args = invoke.getArgs()
      val date = args.getString("date", "") ?: ""
      val bounds = dayBounds(date)
      if (bounds == null) {
        invoke.reject("日期格式应为 YYYY-MM-DD")
        return
      }
      val o = JSObject()
      if (!hasUsageAccess()) {
        o.put("granted", false)
        o.put("items", JSArray())
        invoke.resolve(o)
        return
      }
      val usm = ctx.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
      val stats = usm.queryAndAggregateUsageStats(bounds.first, bounds.second)
      val pm = ctx.packageManager
      val rows = ArrayList<Triple<String, Long, String>>()
      for ((pkg, st) in stats) {
        val ms = st.totalTimeInForeground
        if (ms < MIN_MS) continue
        if (pkg == "android" || pkg == "com.android.systemui") continue
        // 只保留能从桌面打开的 App（过滤掉系统服务、输入法等），本应用始终保留
        val visible = pkg == ctx.packageName || try {
          pm.getLaunchIntentForPackage(pkg) != null
        } catch (e: Throwable) {
          false
        }
        if (!visible) continue
        val label = try {
          pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString()
        } catch (e: Throwable) {
          pkg
        }
        rows.add(Triple(pkg, ms, label))
      }
      rows.sortWith(Comparator { a, b -> b.second.compareTo(a.second) })
      val arr = JSArray()
      var total = 0L
      for ((pkg, ms, label) in rows.take(MAX_ITEMS)) {
        total += ms
        val it = JSObject()
        it.put("pkg", pkg)
        it.put("name", label)
        it.put("ms", ms)
        it.put("icon", iconDataUrl(pkg))
        arr.put(it)
      }
      o.put("granted", true)
      o.put("date", date)
      o.put("total", total)
      o.put("items", arr)
      invoke.resolve(o)
    } catch (e: Throwable) {
      invoke.reject("读取使用记录失败：" + (e.message ?: ""))
    }
  }

  @Command
  fun week(invoke: Invoke) {
    try {
      val args = invoke.getArgs()
      val pkg = args.getString("packageName", "") ?: ""
      val date = args.getString("date", "") ?: ""
      if (!PKG_RE.matches(pkg)) {
        invoke.reject("应用包名不正确")
        return
      }
      if (dayBounds(date) == null) {
        invoke.reject("日期格式应为 YYYY-MM-DD")
        return
      }
      val o = JSObject()
      if (!hasUsageAccess()) {
        o.put("granted", false)
        o.put("days", JSArray())
        invoke.resolve(o)
        return
      }
      val usm = ctx.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
      val arr = JSArray()
      for (i in 6 downTo 0) {
        val d = shiftDate(date, -i) ?: continue
        val b = dayBounds(d) ?: continue
        val ms = try {
          usm.queryAndAggregateUsageStats(b.first, b.second)[pkg]?.totalTimeInForeground ?: 0L
        } catch (e: Throwable) {
          0L
        }
        val it = JSObject()
        it.put("date", d)
        it.put("ms", ms)
        arr.put(it)
      }
      o.put("granted", true)
      o.put("packageName", pkg)
      o.put("days", arr)
      invoke.resolve(o)
    } catch (e: Throwable) {
      invoke.reject("读取一周趋势失败：" + (e.message ?: ""))
    }
  }
}
