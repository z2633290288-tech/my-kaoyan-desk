package io.github.kaoyan_desk.study

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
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

// 应用内更新（V1.6.27）：下载新版本 APK → 校验 SHA-256 → 通过 FileProvider 调起系统安装程序覆盖安装。
// JS 侧通过 plugin:updater|download / status / install 调用（见 index.html 的 UPD 模块）。
// 安装包保存在应用私有缓存目录 cache/updates/，不需要存储权限；FileProvider 已映射 cache-path。
@TauriPlugin
class UpdaterPlugin(private val host: Activity) : Plugin(host) {
  private val ctx: Activity get() = PluginManager.activity ?: host

  @Volatile private var state = "idle" // idle / downloading / done / error
  @Volatile private var loaded = 0L
  @Volatile private var total = 0L
  @Volatile private var error = ""
  @Volatile private var version = ""
  @Volatile private var pendingUrl = ""
  @Volatile private var pendingSha = ""
  @Volatile private var apkFile: File? = null

  private fun canInstall(): Boolean =
    Build.VERSION.SDK_INT < Build.VERSION_CODES.O || ctx.packageManager.canRequestPackageInstalls()

  private fun snapshot(): JSObject {
    val o = JSObject()
    o.put("state", state)
    o.put("loaded", loaded)
    o.put("total", total)
    o.put("error", error)
    o.put("version", version)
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
    val url = args.optString("url", "")
    val ver = args.optString("version", "").ifEmpty { "latest" }.replace(Regex("[^0-9A-Za-z._-]"), "_")
    val sha = args.optString("sha256", "").trim().lowercase()
    if (!url.startsWith("https://")) {
      invoke.reject("更新地址无效，只支持 HTTPS")
      return
    }
    val dir = File(ctx.cacheDir, "updates").apply { mkdirs() }
    val target = File(dir, "kaoyan-desk-$ver.apk")
    // 同一个地址重复点击不重复下载；已下载好的同一版本直接复用
    if (state == "downloading" && pendingUrl == url) {
      invoke.resolve(snapshot())
      return
    }
    if (state == "done" && pendingUrl == url && target.exists() && apkFile?.absolutePath == target.absolutePath) {
      invoke.resolve(snapshot())
      return
    }
    dir.listFiles()?.forEach { f -> if (f.name != target.name && !f.name.startsWith(target.name + ".")) f.delete() }
    pendingUrl = url
    pendingSha = sha
    version = ver
    loaded = 0
    total = 0
    error = ""
    apkFile = null
    state = "downloading"
    Thread {
      var conn: HttpURLConnection? = null
      try {
        conn = (URL(url).openConnection() as HttpURLConnection).apply {
          connectTimeout = 15000
          readTimeout = 20000
          instanceFollowRedirects = true
          setRequestProperty("User-Agent", "KaoyanDesk-Updater")
          setRequestProperty("Accept", "application/octet-stream")
        }
        val code = conn.responseCode
        if (code !in 200..299) throw IllegalStateException("下载失败（HTTP $code）")
        total = conn.contentLengthLong.coerceAtLeast(0L)
        val tmp = File(dir, target.name + ".part")
        val md = MessageDigest.getInstance("SHA-256")
        conn.inputStream.use { input ->
          tmp.outputStream().use { out ->
            val buf = ByteArray(64 * 1024)
            while (true) {
              val n = input.read(buf)
              if (n < 0) break
              out.write(buf, 0, n)
              md.update(buf, 0, n)
              loaded += n
            }
          }
        }
        if (pendingSha.isNotEmpty()) {
          val got = md.digest().joinToString("") { "%02x".format(it.toInt() and 0xff) }
          if (got != pendingSha) {
            tmp.delete()
            throw IllegalStateException("安装包校验失败，请稍后重试")
          }
        }
        if (target.exists()) target.delete()
        if (!tmp.renameTo(target)) {
          tmp.copyTo(target, overwrite = true)
          tmp.delete()
        }
        apkFile = target
        state = "done"
      } catch (e: Exception) {
        error = e.message ?: "下载失败"
        state = "error"
      } finally {
        try {
          conn?.disconnect()
        } catch (_: Exception) {
        }
      }
    }.apply {
      isDaemon = true
      start()
    }
    invoke.resolve(snapshot())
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
