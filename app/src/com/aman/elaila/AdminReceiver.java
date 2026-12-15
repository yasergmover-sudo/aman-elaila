package com.aman.elaila;

import android.app.admin.DeviceAdminReceiver;
import android.content.Context;
import android.content.Intent;
import android.widget.Toast;

/** Device-admin side of anti-uninstall. Deactivating it is the one step a child can still do by hand. */
public class AdminReceiver extends DeviceAdminReceiver {
    @Override
    public CharSequence onDisableRequested(Context c, Intent i) {
        new Prefs(c).put("admin_disabled_at", String.valueOf(System.currentTimeMillis()));
        return "لو قفلت الحماية دي، التطبيق يبقى ممكن يتشال من الجهاز.";
    }

    @Override
    public void onDisabled(Context c, Intent i) {
        new Prefs(c).put("admin_off", "1");
        Toast.makeText(c, "الحماية اتفصلت", Toast.LENGTH_LONG).show();
    }

    @Override
    public void onEnabled(Context c, Intent i) {
        new Prefs(c).put("admin_off", "0");
    }
}
