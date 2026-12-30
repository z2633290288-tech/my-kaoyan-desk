package io.github.kaoyan_desk.study

import android.app.Activity
import android.content.Context
import android.os.Build
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import app.tauri.plugin.PluginManager

// 原生震动（V1.6.32）：
// 番茄钟到点 / 休息结束 / 轻触反馈使用系统 Vibrator，不依赖 WebView 的 navigator.vibrate（安卓 WebView 上经常不生效）。
// JS 侧通过 plugin:haptics|vibrate { pattern: [震, 停, 震, …], alarm: true|false } 与 plugin:haptics|cancel 调用。
// pattern 采用 Web Vibration API 语义（第一个数字就是震动时长）；Android Waveform 第一个数字是开始前等待，所以在前面补 0。
@TauriPlugin
class HapticsPlugin(private val host: Activity) : Plugin(host) {
  private val ctx: Activity get() = PluginManager.activity ?: host

  private fun vibrator(): Vibrator? {
    return try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val vm = ctx.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager
        vm.defaultVibrator
      } else {
        @Suppress("DEPRECATION")
        ctx.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
      }
    } catch (e: Throwable) {
      null
    }
  }

  @Command
  fun vibrate(invoke: Invoke) {
    try {
      val args = invoke.getArgs()
      val raw = args.optJSONArray("pattern")
      val timings = ArrayList<Long>()
      timings.add(0L) // 立即开始，不等待
      if (raw != null) {
        if (raw.length() > 16) {
          invoke.reject("震动节奏过长")
          return
        }
        for (i in 0 until raw.length()) {
          val v = raw.optLong(i, -1L)
          if (v < 0 || v > 5000L) {
            invoke.reject("震动时长参数不正确")
            return
          }
          timings.add(v)
        }
      }
      if (timings.size == 1) timings.add(300L)
      val alarm = args.optBoolean("alarm", false)
      val v = vibrator()
      if (v == null || !v.hasVibrator()) {
        val o = JSObject()
        o.put("vibrated", false)
        invoke.resolve(o)
        return
      }
      val arr = timings.toLongArray()
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val effect = VibrationEffect.createWaveform(arr, -1)
        var done = false
        // Android 13+：提醒类震动用 USAGE_ALARM（静音/勿扰下更容易按闹钟规则放行）
        if (alarm && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          try {
            val attrs = VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM)
            v.vibrate(effect, attrs)
            done = true
          } catch (e: Throwable) {
            done = false
          }
        }
        if (!done) v.vibrate(effect)
      } else {
        @Suppress("DEPRECATION")
        v.vibrate(arr, -1)
      }
      val o = JSObject()
      o.put("vibrated", true)
      invoke.resolve(o)
    } catch (e: Throwable) {
      invoke.reject("震动失败：" + (e.message ?: ""))
    }
  }

  @Command
  fun cancel(invoke: Invoke) {
    try {
      val v = vibrator()
      if (v != null && v.hasVibrator()) v.cancel()
      val o = JSObject()
      o.put("cancelled", true)
      invoke.resolve(o)
    } catch (e: Throwable) {
      invoke.reject("停止震动失败：" + (e.message ?: ""))
    }
  }
}
