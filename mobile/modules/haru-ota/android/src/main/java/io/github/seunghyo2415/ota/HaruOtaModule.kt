package io.github.seunghyo2415.ota

import android.content.Intent
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** 새 코드를 바로 적용하려고 앱을 다시 시작한다 */
class HaruOtaModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("HaruOta")

    Function("restart") {
      val activity = appContext.currentActivity ?: return@Function false
      val intent = activity.packageManager.getLaunchIntentForPackage(activity.packageName) ?: return@Function false
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
      activity.startActivity(intent)
      activity.finishAffinity()
      Runtime.getRuntime().exit(0)
      true
    }
  }
}
