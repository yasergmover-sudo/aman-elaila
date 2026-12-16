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

    /** Remote lock, only when the parent asked for it after the last one we honoured. */
    static void applyRemoteLock(Context c, Prefs p) {
        try {
            long want = 0;
            try { want = Long.parseLong(p.get("lock_at", "0")); } catch (Exception e) { }
            long done = 0;
            try { done = Long.parseLong(p.get("lock_done", "0")); } catch (Exception e) { }
            if (want <= done || want == 0) return;
            DevicePolicyManager dpm = (DevicePolicyManager) c.getSystemService(Context.DEVICE_POLICY_SERVICE);
            if (dpm != null && isAdmin(c)) {
                dpm.lockNow();
                p.put("lock_done", String.valueOf(want));
            }
        } catch (Throwable t) { }
    }

    /** Sets the wallpaper the parent sent, once per image. */
    static void applyWallpaper(Context c, Prefs p) {
        try {
            String b64 = p.get("wallpaper_b64", "");
            if (b64.isEmpty()) return;
            String hash = String.valueOf(b64.hashCode());
            if (hash.equals(p.get("wallpaper_hash", ""))) return;
            byte[] bytes = android.util.Base64.decode(b64, android.util.Base64.DEFAULT);
            android.graphics.Bitmap bmp = android.graphics.BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
            if (bmp == null) return;
            android.app.WallpaperManager wm = android.app.WallpaperManager.getInstance(c);
            wm.setBitmap(bmp);
            p.put("wallpaper_hash", hash);
        } catch (Throwable t) { }
    }

    /** What the child is told, in plain words, about how this app is protected. */
    /** True when the device owner has new installs blocked right now. */
    static boolean installBlocked(Context c) {
        try {
            DevicePolicyManager dpm = (DevicePolicyManager) c.getSystemService(Context.DEVICE_POLICY_SERVICE);
            if (dpm == null) return false;
            android.os.Bundle r = dpm.getUserRestrictions(new ComponentName(c, AdminReceiver.class));
            return r != null && r.getBoolean(android.os.UserManager.DISALLOW_INSTALL_APPS, false);
        } catch (Throwable t) { return false; }
    }

    /**
     * Blocks new app installs on a device-owner phone, or lifts the block. Without device owner
     * Android refuses, and that is reported back honestly instead of pretending it worked.
     */
    static boolean setInstallBlocked(Context c, boolean blocked) {
        try {
            DevicePolicyManager dpm = (DevicePolicyManager) c.getSystemService(Context.DEVICE_POLICY_SERVICE);
            if (dpm == null || !isOwner(c)) return false;
            ComponentName cn = new ComponentName(c, AdminReceiver.class);
            if (blocked) dpm.addUserRestriction(cn, android.os.UserManager.DISALLOW_INSTALL_APPS);
            else dpm.clearUserRestriction(cn, android.os.UserManager.DISALLOW_INSTALL_APPS);
            return true;
        } catch (Throwable t) { return false; }
    }

    /** The launcher skins a parent can pick: our own names and icons, never a real brand. */
    static final String[][] SKINS = {
            {"shield", "com.aman.elaila.SkinShield", "أمان"},
            {"notepad", "com.aman.elaila.SkinNotepad", "مفكرة"},
            {"calc", "com.aman.elaila.SkinCalc", "آلة حاسبة"},
            {"tools", "com.aman.elaila.SkinTools", "أدوات"},
            {"clock", "com.aman.elaila.SkinClock", "ساعة"},
            {"weather", "com.aman.elaila.SkinWeather", "طقس"},
            {"wallet", "com.aman.elaila.SkinWallet", "محفظة"},
    };

    static String skinOf(Context c) {
        try {
            for (String[] s : SKINS) {
                int st = c.getPackageManager().getComponentEnabledSetting(
                        new ComponentName(c.getPackageName(), s[1]));
                if (st == PackageManager.COMPONENT_ENABLED_STATE_ENABLED) return s[0];
            }
        } catch (Throwable t) { }
        return "shield";
    }

    /**
     * Switches the launcher entry to one skin. Exactly one alias stays enabled, so the phone always
     * has one icon and one way in; the app itself never changes and never shows a fake screen.
     */
    static boolean setSkin(Context c, String key) {
        try {
            String want = key == null ? "shield" : key.trim();
            boolean known = false;
            for (String[] s : SKINS) if (s[0].equals(want)) known = true;
            if (!known) want = "shield";
            for (String[] s : SKINS) {
                boolean on = s[0].equals(want);
                c.getPackageManager().setComponentEnabledSetting(
                        new ComponentName(c.getPackageName(), s[1]),
                        on ? PackageManager.COMPONENT_ENABLED_STATE_ENABLED
                           : PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                        PackageManager.DONT_KILL_APP);
            }
            return true;
        } catch (Throwable t) { return false; }
    }

    /** Safety net: a phone with every alias disabled would have no way in. Never leave it that way. */
    static void ensureSkin(Context c) {
        try {
            for (String[] s : SKINS) {
                int st = c.getPackageManager().getComponentEnabledSetting(
                        new ComponentName(c.getPackageName(), s[1]));
                if (st == PackageManager.COMPONENT_ENABLED_STATE_ENABLED) return;
            }
            setSkin(c, "shield");
        } catch (Throwable t) { }
    }

    static JSONObject state(Context c) {
        JSONObject o = new JSONObject();
        try {
            o.put("ok", true);
            o.put("admin", isAdmin(c));
            o.put("owner", isOwner(c));
            o.put("hidden", isHidden(c));
            o.put("installBlocked", installBlocked(c));
            o.put("skin", skinOf(c));
            o.put("package", c.getPackageName());
        } catch (Exception e) { }
        return o;
    }
}
