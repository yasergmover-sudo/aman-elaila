package com.aman.elaila;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

/**
 * Brings the child's tracking back after a reboot or an update.
 *
 * From Android 12 a background app may not start a foreground service - the system throws
 * ForegroundServiceStartNotAllowedException. That is not a crash we get to ignore: we catch it,
 * write it down, and let the next time the app is opened start the service properly.
 */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        Prefs p = new Prefs(c);
        if (!"child".equals(p.role())) return;
        if (!p.trackingConsented()) return;   // a reboot is not consent
        Intent s = new Intent(c, ChildService.class);
        try {
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(s); else c.startService(s);
            p.put("boot_start", String.valueOf(System.currentTimeMillis()));
        } catch (Throwable t) {
            p.put("boot_error", String.valueOf(t));
            ConsentLog.add(c, "boot_blocked");
        }
    }
}
