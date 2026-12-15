package com.aman.elaila;

import android.app.Activity;
import android.app.admin.DevicePolicyManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;

import org.json.JSONObject;

/**
 * The three removal protections, each one a choice the parent makes and the child can see:
 * device admin (uninstall asks first), hidden launcher icon (still listed in Settings > Apps),
 * and device owner (real anti-uninstall, set once over USB).
 */
public final class Protection {
    static final String ALIAS = "com.aman.elaila.Launcher";
    private Protection() { }

    static boolean isOwner(Context c) {
        try {
            DevicePolicyManager dpm = (DevicePolicyManager) c.getSystemService(Context.DEVICE_POLICY_SERVICE);
            return dpm != null && dpm.isDeviceOwnerApp(c.getPackageName());
        } catch (Throwable t) { return false; }
    }

    static boolean isAdmin(Context c) {
        try {
            DevicePolicyManager dpm = (DevicePolicyManager) c.getSystemService(Context.DEVICE_POLICY_SERVICE);
            ComponentName cn = new ComponentName(c, AdminReceiver.class);
            return dpm != null && dpm.isAdminActive(cn);
        } catch (Throwable t) { return false; }
    }

    static void askAdmin(Activity a) {
        try {
            ComponentName cn = new ComponentName(a, AdminReceiver.class);
            Intent i = new Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN);
            i.putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN, cn);
            i.putExtra(DevicePolicyManager.EXTRA_ADD_EXPLANATION,
                    "ده بيمنع حد يشيل التطبيق من غير كلمة سر ولي الأمر. تقدر تقفله في أي وقت من إعدادات الجهاز.");
            a.startActivity(i);
        } catch (Throwable t) { }
    }

    static boolean isHidden(Context c) {
        try {
            int state = c.getPackageManager().getComponentEnabledSetting(new ComponentName(c.getPackageName(), ALIAS));
            return state == PackageManager.COMPONENT_ENABLED_STATE_DISABLED
                    || state == PackageManager.COMPONENT_ENABLED_STATE_DISABLED_USER;
        } catch (Throwable t) { return false; }
    }

    static void setHidden(Context c, boolean hidden) {
        try {
            c.getPackageManager().setComponentEnabledSetting(
                    new ComponentName(c.getPackageName(), ALIAS),
                    hidden ? PackageManager.COMPONENT_ENABLED_STATE_DISABLED
                           : PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
                    PackageManager.DONT_KILL_APP);
            new Prefs(c).setSw("hidden", hidden);
            new Prefs(c).put("hidden_ts", String.valueOf(System.currentTimeMillis()));
        } catch (Throwable t) { }
    }

    /** What the child is told, in plain words, about how this app is protected. */
    static JSONObject state(Context c) {
        JSONObject o = new JSONObject();
        try {
            o.put("ok", true);
            o.put("admin", isAdmin(c));
            o.put("owner", isOwner(c));
            o.put("hidden", isHidden(c));
            o.put("package", c.getPackageName());
        } catch (Exception e) { }
        return o;
    }
}
