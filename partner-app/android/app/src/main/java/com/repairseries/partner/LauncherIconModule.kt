package com.repairseries.partner

import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class LauncherIconModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  companion object {
    private const val PREFS_NAME = "rs_partner_launcher_icon_prefs"
    private const val PREFS_KEY_ACTIVE = "active_icon"
    private val ALIAS_MAP = linkedMapOf(
      "default" to ".MainActivityDefault",
      "dark" to ".MainActivityDark",
      "festive" to ".MainActivityFestive",
      "minimal" to ".MainActivityMinimal",
    )
  }

  override fun getName(): String = "LauncherIconModule"

  @ReactMethod
  fun getIcon(promise: Promise) {
    val prefs = reactContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    val current = prefs.getString(PREFS_KEY_ACTIVE, "default") ?: "default"
    promise.resolve(current)
  }

  @ReactMethod
  fun setIcon(rawName: String?, promise: Promise) {
    val target = rawName?.trim()?.lowercase() ?: "default"
    val aliasSuffix = ALIAS_MAP[target]
    if (aliasSuffix == null) {
      promise.reject("INVALID_ICON", "Invalid launcher icon preset: $target")
      return
    }

    val prefs = reactContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    val current = prefs.getString(PREFS_KEY_ACTIVE, "default") ?: "default"
    if (target == current) {
      val result = Arguments.createMap().apply {
        putBoolean("changed", false)
        putString("name", target)
      }
      promise.resolve(result)
      return
    }

    try {
      val pm = reactContext.packageManager
      val pkg = reactContext.packageName

      // Enable the new alias first so the app always keeps at least one launcher entry
      pm.setComponentEnabledSetting(
        ComponentName(pkg, "$pkg$aliasSuffix"),
        PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
        PackageManager.DONT_KILL_APP,
      )

      for ((key, suffix) in ALIAS_MAP) {
        if (key == target) continue
        pm.setComponentEnabledSetting(
          ComponentName(pkg, "$pkg$suffix"),
          PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
          PackageManager.DONT_KILL_APP,
        )
      }

      prefs.edit().putString(PREFS_KEY_ACTIVE, target).apply()

      val result = Arguments.createMap().apply {
        putBoolean("changed", true)
        putString("name", target)
      }
      promise.resolve(result)
    } catch (err: Exception) {
      promise.reject("ICON_SWITCH_FAILED", err.message, err)
    }
  }
}
