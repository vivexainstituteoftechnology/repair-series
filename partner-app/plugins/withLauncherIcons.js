const { withAndroidManifest } = require("@expo/config-plugins");

const ALIASES = [
  { name: ".MainActivityDefault", key: "default", enabled: true },
  { name: ".MainActivityDark", key: "dark", enabled: false },
  { name: ".MainActivityFestive", key: "festive", enabled: false },
  { name: ".MainActivityMinimal", key: "minimal", enabled: false },
];

/**
 * Expo config plugin that ensures AndroidManifest.xml keeps the 4
 * <activity-alias> launcher icon entries after `npx expo prebuild`.
 */
module.exports = function withLauncherIcons(config) {
  return withAndroidManifest(config, (modConfig) => {
    const app = modConfig.modResults.manifest.application?.[0];
    if (!app) return modConfig;

    // Strip LAUNCHER intent-filter from MainActivity
    const mainActivity = (app.activity || []).find(
      (a) => a.$?.["android:name"] === ".MainActivity",
    );
    if (mainActivity && Array.isArray(mainActivity["intent-filter"])) {
      mainActivity["intent-filter"] = mainActivity["intent-filter"].filter((f) => {
        const categories = f.category || [];
        return !categories.some(
          (c) => c.$?.["android:name"] === "android.intent.category.LAUNCHER",
        );
      });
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
          category: [{ $: { "android:name": "android.intent.category.LAUNCHER" } }],
        },
      ],
    }));

    app["activity-alias"] = [...existing, ...generated];
    return modConfig;
  });
};
