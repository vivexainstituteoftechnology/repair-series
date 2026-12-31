package com.repairseries.app;

import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.LinkedHashMap;
import java.util.Map;

@CapacitorPlugin(name = "LauncherIcon")
public class LauncherIconPlugin extends Plugin {
    private static final String PREFS_NAME = "rs_launcher_icon_prefs";
    private static final String PREFS_KEY_ACTIVE = "active_icon";
    private static final Map<String, String> ALIAS_MAP = new LinkedHashMap<>();

    static {
        ALIAS_MAP.put("default", ".MainActivityDefault");
        ALIAS_MAP.put("diwali", ".MainActivityDiwali");
        ALIAS_MAP.put("xmas", ".MainActivityXmas");
        ALIAS_MAP.put("republic_day", ".MainActivityRepublicDay");
    }

    @PluginMethod
    public void getIcon(PluginCall call) {
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String current = prefs.getString(PREFS_KEY_ACTIVE, "default");
        if (!ALIAS_MAP.containsKey(current)) {
            current = "default";
        }
        JSObject ret = new JSObject();
        ret.put("name", current);
        call.resolve(ret);
    }

    @PluginMethod
    public void setIcon(PluginCall call) {
        String rawName = call.getString("name", "default");
        String target = rawName == null ? "default" : rawName.trim().toLowerCase();
        if (!ALIAS_MAP.containsKey(target)) {
            target = "default";
        }

        Context ctx = getContext();
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String current = prefs.getString(PREFS_KEY_ACTIVE, "default");

        // Skip calling setComponentEnabledSetting when already active to avoid launcher reload
        if (target.equals(current)) {
            JSObject ret = new JSObject();
            ret.put("changed", false);
            ret.put("name", target);
            call.resolve(ret);
            return;
        }

        PackageManager pm = ctx.getPackageManager();
        String pkg = ctx.getPackageName();

        try {
            // Enable the target alias first so there is always at least one active launcher icon
            String targetAlias = pkg + ALIAS_MAP.get(target);
            pm.setComponentEnabledSetting(
                new ComponentName(pkg, targetAlias),
                PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
                PackageManager.DONT_KILL_APP
            );

            for (Map.Entry<String, String> entry : ALIAS_MAP.entrySet()) {
                if (entry.getKey().equals(target)) {
                    continue;
                }
                pm.setComponentEnabledSetting(
                    new ComponentName(pkg, pkg + entry.getValue()),
                    PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                    PackageManager.DONT_KILL_APP
                );
            }

            prefs.edit().putString(PREFS_KEY_ACTIVE, target).apply();

            JSObject ret = new JSObject();
            ret.put("changed", true);
            ret.put("name", target);
            call.resolve(ret);
        } catch (Exception err) {
            call.reject("Failed to switch launcher icon: " + err.getMessage(), err);
        }
    }
}
