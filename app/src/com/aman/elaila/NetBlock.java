package com.aman.elaila;

import android.app.Notification;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.VpnService;
import android.os.Build;
import android.os.ParcelFileDescriptor;

/**
 * «اقفل النت»: a local VPN that takes every app's traffic and drops it. Our own app is excluded,
 * so the family connection keeps working and the parent can turn it back on.
 * Android asks the child once for permission; the key icon in the status bar is always visible,
 * so this is never silent.
 */
public class NetBlock extends VpnService {
    static final String ACT_START = "start";
    static final String ACT_STOP = "stop";
    private static final int NOTIF = 7101;
    private ParcelFileDescriptor tun;

    static boolean isRunning(Context c) {
        return new Prefs(c).get("vpn_on", "0").equals("1");
    }

    static void start(Context c) {
        Intent i = new Intent(c, NetBlock.class).setAction(ACT_START);
        if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
    }

    static void stop(Context c) {
        c.startService(new Intent(c, NetBlock.class).setAction(ACT_STOP));
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        String act = intent == null || intent.getAction() == null ? ACT_START : intent.getAction();
        Prefs p = new Prefs(this);
        if (ACT_STOP.equals(act)) {
            closeTun();
            p.put("vpn_on", "0");
            stopForeground(true);
            stopSelf();
            return START_NOT_STICKY;
        }
        try {
            Builder b = new Builder();
            b.setSession("طيب — النت مقفول");
            b.addAddress("10.71.0.2", 30);
            b.addRoute("0.0.0.0", 0);
            b.addRoute("::", 0);
            try { b.addDisallowedApplication(getPackageName()); } catch (Throwable t) { }
            if (Build.VERSION.SDK_INT >= 29) b.setMetered(false);
            tun = b.establish();
        } catch (Throwable t) {
            tun = null;
        }
        if (tun == null) {
            p.put("vpn_on", "0");
            stopSelf();
            return START_NOT_STICKY;
        }
        p.put("vpn_on", "1");
        startForeground(NOTIF, note());
        return START_STICKY;
    }

    private Notification note() {
        Intent open = new Intent(this, MainActivity.class);
        int fl = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) fl |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, fl);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(this, ChildService.CH)
                : new Notification.Builder(this);
        return b.setSmallIcon(android.R.drawable.ic_lock_lock)
                .setContentTitle("النت مقفول دلوقتي")
                .setContentText("ولي أمرك قفل النت. المحادثة معاه شغالة.")
                .setOngoing(true)
                .setContentIntent(pi)
                .build();
    }

    private void closeTun() {
        try { if (tun != null) tun.close(); } catch (Throwable t) { }
        tun = null;
    }

    @Override public void onRevoke() {
        closeTun();
        new Prefs(this).put("vpn_on", "0");
        stopForeground(true);
        stopSelf();
    }

    @Override public void onDestroy() {
        closeTun();
        super.onDestroy();
    }
}
