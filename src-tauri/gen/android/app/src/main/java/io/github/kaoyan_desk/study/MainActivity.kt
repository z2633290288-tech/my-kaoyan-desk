package io.github.kaoyan_desk.study

import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.view.View
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    // Android 15+ 强制贴边显示：给根内容留出状态栏 / 刘海 / 导航栏的安全距离，
    // 否则顶部导航会钻到状态栏下面、底部 tab 会被手势条压住。
    val root = findViewById<View>(android.R.id.content)
    ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
      val bars = insets.getInsets(
        WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
      )
      v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
      insets
    }
    ViewCompat.requestApplyInsets(root)
    // Android 17 (API 37) 起访问局域网需要运行时权限：同一 Wi-Fi 互传依赖它。
    // 旧系统没有这个权限，不需要请求，也不应该弹窗。
    if (Build.VERSION.SDK_INT >= 37 &&
      checkSelfPermission("android.permission.ACCESS_LOCAL_NETWORK") != PackageManager.PERMISSION_GRANTED
    ) {
      requestPermissions(arrayOf("android.permission.ACCESS_LOCAL_NETWORK"), 4701)
    }
  }
}
