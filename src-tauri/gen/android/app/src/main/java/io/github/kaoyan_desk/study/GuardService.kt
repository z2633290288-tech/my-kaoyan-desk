package io.github.kaoyan_desk.study

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.view.inputmethod.InputMethodManager
import android.widget.Toast

// 专注守护前台服务（V1.6.39）：
// 每 1.5 秒轮询 UsageEvents 的最新前台包；前台不是本应用且不在白名单 →
// 把本应用拉回前台（FLAG_ACTIVITY_NEW_TASK | REORDER_TO_FRONT），并弹 Toast 提示被拦下的 App。
// 以 specialUse 前台服务类型运行（通知栏常驻一条低优先级通知）；最长守护 3 小时自动停止，避免忘记关闭。
// Android 10+ 后台启动 Activity 依赖「显示在其他应用上层」权限（canDrawOverlays），由设置页引导用户授予。
class GuardService : Service() {
  private val handler = Handler(Looper.getMainLooper())
  private var startedAt = 0L
  private var bouncedPkg = ""
  private var bouncedAt = 0L
  private var homePkg: String? = null
  private var imePkgs: HashSet<String>? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    startedAt = System.currentTimeMillis()
    val n = buildNotification()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
      startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
    } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      @Suppress("DEPRECATION")
      startForeground(1, n, 0)
    } else {
      @Suppress("DEPRECATION")
      startForeground(1, n)
    }
    handler.removeCallbacks(poll)
    handler.postDelayed(poll, 1200)
    handler.postDelayed({ stopSelf() }, GUARD_MAX_MS)
    return START_STICKY
  }

  override fun onDestroy() {
    handler.removeCallbacksAndMessages(null)
    super.onDestroy()
  }

  private val poll = object : Runnable {
    override fun run() {
      try {
        val now = System.currentTimeMillis()
        if (now - startedAt >= GUARD_MAX_MS || !GuardStore.isActive(this@GuardService)) {
          stopSelf()
          return
        }
        // 每次轮询实时读白名单（V1.6.42）：专注中途在设置页增删白名单立即生效。
        val whitelist = GuardStore.whitelist(this@GuardService)
        val usm = getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager
        if (usm != null) {
          val events = usm.queryEvents(now - 5000, now)
          var fg = ""
          val ev = UsageEvents.Event()
          while (events.hasNextEvent()) {
            events.getNextEvent(ev)
            // ACTIVITY_RESUMED = 1（旧系统上的 ACTIVITY_FOREGROUND 同值，编译期常量可安全用于所有 API）
            if (ev.eventType == UsageEvents.Event.ACTIVITY_RESUMED) fg = ev.packageName ?: ""
          }
          if (fg.isNotEmpty() && fg != packageName && !isSystemish(fg) && !whitelist.contains(fg)) bounce(fg, now)
        }
        handler.postDelayed(this, POLL_MS)
      } catch (e: Throwable) {
        handler.postDelayed(this, POLL_MS * 2)
      }
    }
  }

  // 桌面 / 系统界面 / 输入法不属于「偷跑」，切过去不该被拉回（与无障碍拦截的过滤一致）。
  private fun isSystemish(pkg: String): Boolean {
    if (pkg == "android" || pkg == "com.android.systemui") return true
    if (homePkg == null) {
      try {
        val home = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
        homePkg = packageManager.resolveActivity(home, PackageManager.MATCH_DEFAULT_ONLY)?.activityInfo?.packageName
      } catch (e: Throwable) {
        homePkg = ""
      }
    }
    if (pkg == homePkg) return true
    if (imePkgs == null) {
      imePkgs = HashSet()
      try {
        val ime = getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager
        ime.enabledInputMethodList.forEach { imePkgs?.add(it.packageName) }
      } catch (e: Throwable) {
      }
    }
    return imePkgs?.contains(pkg) ?: false
  }

  private fun bounce(pkg: String, now: Long) {
    if (pkg == bouncedPkg && now - bouncedAt < 6000) return // 同一个 App 短时间内别反复弹
    bouncedPkg = pkg
    bouncedAt = now
    val launch = packageManager.getLaunchIntentForPackage(packageName)
    if (launch != null) {
      launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT or Intent.FLAG_ACTIVITY_SINGLE_TOP)
      try {
        startActivity(launch)
      } catch (e: Throwable) {
      }
    }
    val label = try {
      packageManager.getApplicationLabel(packageManager.getApplicationInfo(pkg, 0)).toString()
    } catch (e: Throwable) {
      pkg
    }
    Toast.makeText(this, "专注中，已拉回「" + label + "」· 白名单可在 设置 → 专注守护 调整", Toast.LENGTH_SHORT).show()
  }

  private fun buildNotification(): Notification {
    val channelId = "kaoyan_guard"
    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      nm.createNotificationChannel(NotificationChannel(channelId, "专注守护", NotificationManager.IMPORTANCE_LOW))
    }
    val contentIntent = PendingIntent.getActivity(
      this, 0,
      packageManager.getLaunchIntentForPackage(packageName),
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0
    )
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(this, channelId)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(this)
    }
    builder
      .setContentTitle("专注守护进行中")
      .setContentText("切到其他 App 会被拉回；白名单里的不受影响")
      .setSmallIcon(R.mipmap.ic_launcher)
      .setContentIntent(contentIntent)
      .setOngoing(true)
    return builder.build()
  }

  companion object {
    private const val POLL_MS = 1500L
    private const val GUARD_MAX_MS = 3 * 60 * 60 * 1000L
  }
}
