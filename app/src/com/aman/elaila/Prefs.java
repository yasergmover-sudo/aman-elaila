package com.aman.elaila;

import android.content.Context;
import android.content.SharedPreferences;

/** Small typed wrapper over SharedPreferences: role, switches and the last known fix. */
public class Prefs {
    private static final String FILE = "aman";
    private final SharedPreferences sp;

    public Prefs(Context c) {
        sp = c.getApplicationContext().getSharedPreferences(FILE, Context.MODE_PRIVATE);
    }

    /** The child's own yes to location sharing. Nothing starts tracking without it, and every
     *  path that could start it asks this one question. */
    public boolean trackingConsented() { return sp.getBoolean("sw_consent_location", false); }

    public String role() { return sp.getString("role", ""); }
    public void setRole(String r) { sp.edit().putString("role", r).apply(); }

    public String name() { return sp.getString("name", ""); }
    public void setName(String n) { sp.edit().putString("name", n).apply(); }

    public boolean sw(String key, boolean def) { return sp.getBoolean("sw_" + key, def); }
    public void setSw(String key, boolean v) { sp.edit().putBoolean("sw_" + key, v).apply(); }

    public void put(String k, String v) { sp.edit().putString(k, v).apply(); }
    public String get(String k, String def) { return sp.getString(k, def); }

    public SharedPreferences raw() { return sp; }
}
