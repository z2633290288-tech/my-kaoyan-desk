package io.github.kaoyan_desk.study

import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.enableEdgeToEdge

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    // Android 17 (API 37) 起访问局域网需要运行时权限：同一 Wi-Fi 互传依赖它。
    // 旧系统没有这个权限，不需要请求，也不应该弹窗。
    if (Build.VERSION.SDK_INT >= 37 &&
      checkSelfPermission("android.permission.ACCESS_LOCAL_NETWORK") != PackageManager.PERMISSION_GRANTED
    ) {
      requestPermissions(arrayOf("android.permission.ACCESS_LOCAL_NETWORK"), 4701)
    }
  }
}
