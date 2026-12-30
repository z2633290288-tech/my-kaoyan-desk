package io.github.kaoyan_desk.study

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import androidx.core.content.FileProvider
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import app.tauri.plugin.PluginManager
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

// 应用内更新（V1.6.27 引入 / V1.6.29 多线路测速与实时速度）：
// 下载新版本 APK → 校验 SHA-256 → 通过 FileProvider 调起系统安装程序覆盖安装。
// JS 侧通过 plugin:updater|download / status / install 调用（见 index.html 的 UPD 模块）。
//
// 多线路下载：清单里的主线路与 mirrors 依次尝试。每条线路先试读前 256 KB / 1.5 秒测速：
// 达到 MIN_ACCEPT_SPEED 就直接用这条连接下完；否则立刻放弃换下一条；全都不够快时
// 用测到最快的那条重新下完。无论用哪条线路，最终都要通过清单里的 SHA-256 校验。
// 安装包保存在应用私有缓存目录 cache/updates/，不需要存储权限；FileProvider 已映射 cache-path。
@TauriPlugin
class UpdaterPlugin(private val host: Activity) : Plugin(host) {
  private val ctx: Activity get() = PluginManager.activity ?: host

  @Volatile private var state = "idle" // idle / downloading / done / error
  @Volatile private var loaded = 0L
  @Volatile private var total = 0L
  @Volatile private var speed = 0L // 字节/秒，最近一段时间窗口的平均速度
  @Volatile private var error = ""
  @Volatile private var version = ""
  @Volatile private var source = "" // 正在使用的下载线路域名
  @Volatile private var pendingKey = ""
  @Volatile private var pendingSha = ""
  @Volatile private var apkFile: File? = null

  private class Attempt(val ok: Boolean, val speed: Long, val error: String)

  companion object {
    // 试读阶段：读到这些数据或过了这么久就判断速度；低于 MIN_ACCEPT_SPEED 的线路放弃
    private const val MIN_ACCEPT_SPEED = 400L * 1024L
    private const val PROBE_BYTES = 256L * 1024L
    private const val PROBE_MS = 1500L
    private const val CONNECT_TIMEOUT_MS = 8000
    private const val READ_TIMEOUT_MS = 12000
  }

  private fun canInstall(): Boolean =
    Build.VERSION.SDK_INT < Build.VERSION_CODES.O || ctx.packageManager.canRequestPackageInstalls()

  private fun snapshot(): JSObject {
    val o = JSObject()
    o.put("state", state)
    o.put("loaded", loaded)
    o.put("total", total)
    o.put("speed", speed)
    o.put("error", error)
    o.put("version", version)
    o.put("source", source)
    o.put("canInstall", canInstall())
    return o
  }

  @Command
  fun status(invoke: Invoke) {
    invoke.resolve(snapshot())
  }

  @Command
  fun download(invoke: Invoke) {
    val args = invoke.getArgs()
    val ver = args.optString("version", "").ifEmpty { "latest" }.replace(Regex("[^0-9A-Za-z._-]"), "_")
    val sha = args.optString("sha256", "").trim().lowercase()
    val urls = ArrayList<String>()
    val arr = args.optJSONArray("urls")
    if (arr != null) {
      for (i in 0 until arr.length()) {
        val u = arr.optString(i, "")
        if (u.startsWith("https://") && !urls.contains(u) && urls.size < 8) urls.add(u)
      }
    }
    if (urls.isEmpty()) {
      val u = args.optString("url", "")
      if (u.startsWith("https://")) urls.add(u)
    }
    if (urls.isEmpty()) {
      invoke.reject("更新地址无效，只支持 HTTPS")
      return
    }
    val dir = File(ctx.cacheDir, "updates").apply { mkdirs() }
    val target = File(dir, "kaoyan-desk-$ver.apk")
    val key = urls.joinToString("|")
    // 同一个任务重复点击不重复下载；已经下好并校验过的同一版本直接复用
    if (state == "downloading") {
      invoke.resolve(snapshot())
      return
    }
    if (state == "done" && pendingKey == key && target.exists() && apkFile?.absolutePath == target.absolutePath) {
      invoke.resolve(snapshot())
      return
    }
    dir.listFiles()?.forEach { f -> if (f.name != target.name && !f.name.startsWith(target.name + ".")) f.delete() }
    pendingKey = key
    pendingSha = sha
    version = ver
    source = ""
    loaded = 0
    total = 0
    speed = 0
    error = ""
    apkFile = null
    state = "downloading"
    Thread { runDownload(urls, dir, target) }.apply {
      isDaemon = true
      start()
    }
    invoke.resolve(snapshot())
  }

  private fun runDownload(urls: List<String>, dir: File, target: File) {
    val measured = ArrayList<Pair<String, Long>>() // 线路 → 试读速度（字节/秒）
    var lastError = ""
    // 1) 按顺序试：达标就直接下完
    for (u in urls) {
      val r = fetch(u, dir, target, cutoffSpeed = MIN_ACCEPT_SPEED, sha = pendingSha)
      if (r.ok) {
        finishOk(u, target)
        return
      }
      if (r.speed > 0) measured.add(u to r.speed)
      if (r.error.isNotEmpty()) lastError = r.error
    }
    // 2) 没有线路达到阈值：用测到最快的那条放宽阈值下完
    measured.sortByDescending { it.second }
    for ((u, _) in measured) {
      val r = fetch(u, dir, target, cutoffSpeed = 0L, sha = pendingSha)
      if (r.ok) {
        finishOk(u, target)
        return
      }
      if (r.error.isNotEmpty()) lastError = r.error
    }
    speed = 0
    error = lastError.ifEmpty { "下载失败，请检查网络后重试" }
    state = "error"
  }

  private fun finishOk(url: String, target: File) {
    source = runCatching { URL(url).host }.getOrDefault("")
    apkFile = target
    total = target.length()
    loaded = total
    speed = 0
    error = ""
    state = "done"
  }

  // 下载一条线路到临时文件并校验（可选）SHA-256；cutoffSpeed>0 时做试读测速，过慢则提前放弃。
  private fun fetch(url: String, dir: File, target: File, cutoffSpeed: Long, sha: String): Attempt {
    val host = runCatching { URL(url).host }.getOrDefault("")
    val tmp = File(dir, target.name + ".part")
    tmp.delete()
    var conn: HttpURLConnection? = null
    var got = 0L
    loaded = 0
    total = 0
    speed = 0
    source = host
    try {
      conn = (URL(url).openConnection() as HttpURLConnection).apply {
        connectTimeout = CONNECT_TIMEOUT_MS
        readTimeout = READ_TIMEOUT_MS
        instanceFollowRedirects = true
        setRequestProperty("User-Agent", "KaoyanDesk-Updater")
        setRequestProperty("Accept", "application/octet-stream")
      }
      val code = conn.responseCode
      if (code !in 200..299) return Attempt(false, 0, "下载失败（HTTP $code）")
      val len = conn.contentLengthLong.coerceAtLeast(0L)
      val md = MessageDigest.getInstance("SHA-256")
      val t0 = SystemClock.elapsedRealtime()
      var lastTick = t0
      var lastBytes = 0L
      var lastAvg = 0L
      conn.inputStream.use { input ->
        tmp.outputStream().use { out ->
          val buf = ByteArray(64 * 1024)
          while (true) {
            val n = input.read(buf)
            if (n < 0) break
            out.write(buf, 0, n)
            md.update(buf, 0, n)
            got += n
            loaded = got
            total = len
            val now = SystemClock.elapsedRealtime()
            val dt = now - lastTick
            if (dt >= 400) {
              lastAvg = (got - lastBytes) * 1000L / dt
              speed = if (speed <= 0) lastAvg else (speed + lastAvg) / 2
              lastTick = now
              lastBytes = got
              if (cutoffSpeed > 0) {
                val elapsed = (now - t0).coerceAtLeast(1L)
                if (got >= PROBE_BYTES || elapsed >= PROBE_MS) {
                  val avg = got * 1000L / elapsed
                  if (avg < cutoffSpeed) return Attempt(false, avg, "")
                }
              }
            }
          }
        }
      }
      if (got <= 0L) return Attempt(false, 0, "下载内容为空")
      if (sha.isNotEmpty()) {
        val cert = md.digest().joinToString("") { "%02x".format(it.toInt() and 0xff) }
        if (cert != sha) {
          tmp.delete()
          return Attempt(false, 0, "安装包校验失败")
        }
      }
      if (target.exists()) target.delete()
      if (!tmp.renameTo(target)) {
        tmp.copyTo(target, overwrite = true)
        tmp.delete()
      }
      return Attempt(true, 0, "")
    } catch (e: Exception) {
      return Attempt(false, 0, e.message ?: "下载失败")
    } finally {
      try {
        tmp.delete()
      } catch (_: Exception) {
      }
      try {
        conn?.disconnect()
      } catch (_: Exception) {
      }
    }
  }

  @Command
  fun install(invoke: Invoke) {
    val f = apkFile
    if (state != "done" || f == null || !f.exists()) {
      invoke.reject("还没有下载完成的安装包")
      return
    }
    if (!canInstall()) {
      // Android 8+ 需要用户允许「安装未知应用」：把用户带到本应用的开关页面，返回后由前端再次调用 install
      try {
        val i = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + ctx.packageName))
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        ctx.startActivity(i)
      } catch (_: Exception) {
      }
      val o = snapshot()
      o.put("state", "need_permission")
      invoke.resolve(o)
      return
    }
    try {
      val uri = FileProvider.getUriForFile(ctx, ctx.packageName + ".fileprovider", f)
      val i = Intent(Intent.ACTION_VIEW).apply {
        setDataAndType(uri, "application/vnd.android.package-archive")
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      ctx.startActivity(i)
      val o = snapshot()
      o.put("state", "installing")
      invoke.resolve(o)
    } catch (e: Exception) {
      error = "无法打开安装程序：" + (e.message ?: "")
      state = "error"
      invoke.reject(error)
    }
  }
}
