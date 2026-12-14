package expo.modules.launchintent

import android.content.Intent
import android.os.Bundle
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Health Connect öffnet Grow mit einer eigenen Intent-Action, wenn Nutzer im
 * Berechtigungsdialog auf den Datenschutz-Link tippen. Expo/React Native geben nur
 * die URL eines Intents weiter, nicht die Action. Dieses Modul reicht sie an JS durch.
 */
class LaunchIntentModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("GrowLaunchIntent")

    Events("onIntent")

    Function("getInitialAction") {
      appContext.currentActivity?.intent?.action
    }

    OnNewIntent { intent: Intent ->
      val body = Bundle()
      body.putString("action", intent.action)
      sendEvent("onIntent", body)
    }
  }
}
