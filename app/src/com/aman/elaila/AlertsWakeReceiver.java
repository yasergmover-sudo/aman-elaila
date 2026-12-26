package com.aman.elaila;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * The watchdog behind AlertsService. Android may take a background process back at any time; the
 * alarm is the one thing that still fires when nothing else is running, so the parent's phone
 * starts watching again instead of quietly stopping the day the system cleaned house.
 */
public class AlertsWakeReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
        Prefs p = new Prefs(c);
        if (!"parent".equals(p.role()) || Store.fam(p).isEmpty()) return;
        if (!AlertsService.wanted(p)) return;   // the parent turned it off: do not bring it back
        AlertsService.start(c);
    }
}
