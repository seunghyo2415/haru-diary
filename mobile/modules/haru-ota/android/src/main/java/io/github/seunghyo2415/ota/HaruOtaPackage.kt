package io.github.seunghyo2415.ota

import android.content.Context
import android.os.Build
import android.util.Log
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactNativeHostHandler
import java.io.File

/**
 * 앱을 켤 때 내려받은 새 앱 코드(files/ota/current/index.android.bundle)가 있으면 그걸로 시작한다.
 *  - APK 가 바뀌었으면(빌드 번호 다름) 내려받은 코드는 버린다.
 *  - 새 코드가 두 번 연속 "잘 켜졌어요" 확인을 못 받으면 이전 코드로 되돌린다.
 */
class HaruOtaPackage : Package {
  override fun createReactNativeHostHandlers(context: Context): List<ReactNativeHostHandler> {
    val app = context.applicationContext
    return listOf(object : ReactNativeHostHandler {
      override fun getJSBundleFile(useDeveloperSupport: Boolean): String? =
        if (useDeveloperSupport) null else OtaLoader.bundlePath(app)
    })
  }
}

object OtaLoader {
  private const val TAG = "HaruOta"

  fun bundlePath(ctx: Context): String? {
    return try {
      val dir = File(ctx.filesDir, "ota")
      val cur = File(dir, "current")
      val bundle = File(cur, "index.android.bundle")
      if (!bundle.exists()) return null
      val build = File(cur, "build").takeIf { it.exists() }?.readText()?.trim()
      if (build != versionCode(ctx).toString()) {
        Log.i(TAG, "APK changed ($build -> ${versionCode(ctx)}), dropping downloaded update")
        dir.deleteRecursively()
        return null
      }
      val pending = File(dir, "pending")
      if (pending.exists()) {
        val tries = File(dir, "tries")
        val n = tries.takeIf { it.exists() }?.readText()?.trim()?.toIntOrNull() ?: 0
        if (n >= 2) {
          Log.w(TAG, "update failed to start twice, rolling back")
          cur.deleteRecursively()
          val prev = File(dir, "previous")
          if (prev.exists()) prev.renameTo(cur)
          pending.delete(); tries.delete()
          val b = File(cur, "index.android.bundle")
          return if (b.exists()) b.absolutePath else null
        }
        tries.writeText((n + 1).toString())
      }
      Log.i(TAG, "launching downloaded update ${File(cur, "id").takeIf { it.exists() }?.readText()}")
      bundle.absolutePath
    } catch (e: Throwable) {
      Log.e(TAG, "loader error", e)
      null
    }
  }

  @Suppress("DEPRECATION")
  private fun versionCode(ctx: Context): Long {
    val pi = ctx.packageManager.getPackageInfo(ctx.packageName, 0)
    return if (Build.VERSION.SDK_INT >= 28) pi.longVersionCode else pi.versionCode.toLong()
  }
}
