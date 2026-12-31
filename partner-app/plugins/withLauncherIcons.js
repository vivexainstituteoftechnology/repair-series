const fs = require("fs");
const path = require("path");
const {
  withAndroidManifest,
  withDangerousMod,
  withMainApplication,
} = require("@expo/config-plugins");

const ALIASES = [
  { name: ".MainActivityDefault", key: "default", enabled: true },
  { name: ".MainActivityDark", key: "dark", enabled: false },
  { name: ".MainActivityFestive", key: "festive", enabled: false },
  { name: ".MainActivityMinimal", key: "minimal", enabled: false },
];

const DENSITIES = ["mdpi", "hdpi", "xhdpi", "xxhdpi", "xxxhdpi"];

function buildLauncherIconModuleKt(pkg) {
  return `package ${pkg}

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
`;
}

function buildLauncherIconPackageKt(pkg) {
  return `package ${pkg}

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class LauncherIconPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
    listOf(LauncherIconModule(reactContext))

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
    emptyList()
}
`;
}

/**
 * Copy all pre-generated launcher icon PNGs + Kotlin native module into android/
 * during Expo Prebuild (CNG) so cloud builds (EAS) have every mipmap resource even
 * when /partner-app/android is excluded in .easignore.
 */
function withLauncherIconResources(config) {
  return withDangerousMod(config, [
    "android",
    async (modConfig) => {
      const projectRoot = modConfig.modRequest.projectRoot;
      const platformRoot = modConfig.modRequest.platformProjectRoot;
      const sourceBase = path.join(projectRoot, "assets", "launcher-icons");
      const resBase = path.join(platformRoot, "app", "src", "main", "res");

      for (const density of DENSITIES) {
        const srcDir = path.join(sourceBase, `mipmap-${density}`);
        if (!fs.existsSync(srcDir)) {
          throw new Error(
            `[withLauncherIcons] Missing launcher icon directory: ${srcDir}`,
          );
        }
        const dstDir = path.join(resBase, `mipmap-${density}`);
        fs.mkdirSync(dstDir, { recursive: true });
        for (const preset of ALIASES) {
          for (const suffix of ["", "_round"]) {
            const fileName = `ic_launcher_${preset.key}${suffix}.png`;
            const srcFile = path.join(srcDir, fileName);
            if (!fs.existsSync(srcFile)) {
              throw new Error(
                `[withLauncherIcons] Missing launcher icon asset: ${srcFile}`,
              );
            }
            fs.copyFileSync(srcFile, path.join(dstDir, fileName));
          }
        }
      }

      const androidPkg =
        modConfig.android?.package || "com.repairseries.partner";
      const javaDir = path.join(
        platformRoot,
        "app",
        "src",
        "main",
        "java",
        ...androidPkg.split("."),
      );
      fs.mkdirSync(javaDir, { recursive: true });
      fs.writeFileSync(
        path.join(javaDir, "LauncherIconModule.kt"),
        buildLauncherIconModuleKt(androidPkg),
        "utf8",
      );
      fs.writeFileSync(
        path.join(javaDir, "LauncherIconPackage.kt"),
        buildLauncherIconPackageKt(androidPkg),
        "utf8",
      );

      return modConfig;
    },
  ]);
}

function withLauncherIconPackageRegistration(config) {
  return withMainApplication(config, (modConfig) => {
    const src = modConfig.modResults.contents;
    if (src.includes("LauncherIconPackage()")) {
      return modConfig;
    }
    const marker = "PackageList(this).packages.apply {";
    if (src.includes(marker)) {
      modConfig.modResults.contents = src.replace(
        marker,
        `${marker}\n          add(LauncherIconPackage())`,
      );
    } else if (src.includes("PackageList(this).packages")) {
      modConfig.modResults.contents = src.replace(
        "PackageList(this).packages",
        "PackageList(this).packages.apply { add(LauncherIconPackage()) }",
      );
    }
    return modConfig;
  });
}

/**
 * Expo config plugin that ensures AndroidManifest.xml keeps the 4
 * <activity-alias> launcher icon entries, copies all mipmap icon PNGs from
 * assets/launcher-icons/, and installs LauncherIconModule on clean prebuilds.
 */
module.exports = function withLauncherIcons(config) {
  config = withLauncherIconResources(config);
  config = withLauncherIconPackageRegistration(config);
  return withAndroidManifest(config, (modConfig) => {
    const app = modConfig.modResults.manifest.application?.[0];
    if (!app) return modConfig;

    // Strip LAUNCHER intent-filter from MainActivity
    const mainActivity = (app.activity || []).find(
      (a) => a.$?.["android:name"] === ".MainActivity",
    );
    if (mainActivity && Array.isArray(mainActivity["intent-filter"])) {
      mainActivity["intent-filter"] = mainActivity["intent-filter"].filter(
        (f) => {
          const categories = f.category || [];
          return !categories.some(
            (c) =>
              c.$?.["android:name"] === "android.intent.category.LAUNCHER",
          );
        },
      );
    }

    // Replace/ensure activity-alias entries
    const existing = (app["activity-alias"] || []).filter(
      (a) => !ALIASES.some((preset) => preset.name === a.$?.["android:name"]),
    );

    const generated = ALIASES.map((preset) => ({
      $: {
        "android:name": preset.name,
        "android:enabled": String(preset.enabled),
        "android:exported": "true",
        "android:icon": `@mipmap/ic_launcher_${preset.key}`,
        "android:roundIcon": `@mipmap/ic_launcher_${preset.key}_round`,
        "android:label": "@string/app_name",
        "android:targetActivity": ".MainActivity",
      },
      "intent-filter": [
        {
          action: [{ $: { "android:name": "android.intent.action.MAIN" } }],
          category: [
            { $: { "android:name": "android.intent.category.LAUNCHER" } },
          ],
        },
      ],
    }));

    app["activity-alias"] = [...existing, ...generated];
    return modConfig;
  });
};
