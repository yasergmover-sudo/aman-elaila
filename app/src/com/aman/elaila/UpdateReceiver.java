package com.aman.elaila;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Daily wake: ask GitHub whether there is a newer build, and say so once. */
public class UpdateReceiver extends BroadcastReceiver {
    @Override public void onReceive(final Context c, Intent i) {
        final Prefs p = new Prefs(c);
        if (!p.sw("autoupdate", true)) return;
        new Thread(new Runnable() {
            @Override public void run() {
                try {
                    Updater.Info info = Updater.check(c, p);
                    if (info.newer) Updater.notifyUpdate(c, info.version);
                } catch (Throwable t) { }
            }
        }).start();
    }
}
