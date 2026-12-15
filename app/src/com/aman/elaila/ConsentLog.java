package com.aman.elaila;

import android.content.Context;

/** The visible record on the child's phone of every consent and every protection change. */
public final class ConsentLog {
    private ConsentLog() { }

    static void add(Context c, String what) {
        try {
            Prefs p = new Prefs(c);
            String cur = p.get("consent_log", "");
            String line = "{\"t\":" + System.currentTimeMillis() + ",\"what\":\"" +
                    (what == null ? "" : what.replace("\"", "")) + "\"}";
            p.put("consent_log", cur.isEmpty() ? "[" + line + "]" : cur.substring(0, cur.length() - 1) + "," + line + "]");
        } catch (Throwable t) { }
    }
}
