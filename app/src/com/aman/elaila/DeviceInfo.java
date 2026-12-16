package com.aman.elaila;

import android.app.ActivityManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.BatteryManager;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;

/** Facts about this phone that the UI shows (battery, online, permission states). */
public class DeviceInfo {
    private final Context c;
    public DeviceInfo(Context c) { this.c = c; }

    public int batteryPct() {
        IntentFilter f = new IntentFilter(Intent.ACTION_BATTERY_CHANGED);
        Intent i = c.registerReceiver(null, f);
        if (i == null) return -1;
        int lvl = i.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
        int scale = i.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
        if (lvl < 0 || scale <= 0) return -1;
        return (int) (lvl * 100f / scale);
    }

    public boolean charging() {
        Intent i = c.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
        if (i == null) return false;
        int s = i.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
        return s == BatteryManager.BATTERY_STATUS_CHARGING || s == BatteryManager.BATTERY_STATUS_FULL;
    }

    public boolean batterySaverOn() {
        PowerManager pm = (PowerManager) c.getSystemService(Context.POWER_SERVICE);
        return pm != null && pm.isPowerSaveMode();
    }

    /** phone, tablet or computer - the role is separate and chosen by the family. */
    public String kind() {
        try {
            String m = model() == null ? "" : model().toLowerCase();
            if (m.contains("tablet") || m.contains("tab")) return "tablet";
            return "phone";
        } catch (Throwable t) { return "phone"; }
    }

    public String model() { return Build.MANUFACTURER + " " + Build.MODEL; }
    public int sdk() { return Build.VERSION.SDK_INT; }

    /** true when this app is exempt from battery optimisation, which background tracking needs. */
    public boolean ignoringBatteryOptimizations() {
        // before Android 6 there is no doze and nothing to be exempt from
        if (Build.VERSION.SDK_INT < 23) return true;
        try {
            PowerManager pm = (PowerManager) c.getSystemService(Context.POWER_SERVICE);
            return pm != null && pm.isIgnoringBatteryOptimizations(c.getPackageName());
        } catch (Throwable t) { return true; }
    }

    /** true when the child granted usage access (needed to see the foreground app). */
    public boolean hasUsageAccess() {
        try {
            android.app.AppOpsManager aom = (android.app.AppOpsManager) c.getSystemService(Context.APP_OPS_SERVICE);
            int mode = aom.checkOpNoThrow(android.app.AppOpsManager.OPSTR_GET_USAGE_STATS,
                    android.os.Process.myUid(), c.getPackageName());
            return mode == android.app.AppOpsManager.MODE_ALLOWED;
        } catch (Throwable t) { return false; }
    }

    /** true when notification access is granted to this app. */
    public boolean hasNotificationAccess() {
        String flat = Settings.Secure.getString(c.getContentResolver(), "enabled_notification_listeners");
        return flat != null && flat.contains(c.getPackageName());
    }

    public boolean canDrawOverlays() {
        return Build.VERSION.SDK_INT < 23 || Settings.canDrawOverlays(c);
    }
}
