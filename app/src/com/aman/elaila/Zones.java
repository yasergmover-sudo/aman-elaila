package com.aman.elaila;

import android.content.Context;
import android.location.Location;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Safe zones: a name, a centre and a radius. The child's phone compares every fix against them and
 * sends one alert when the child arrives and one when the child leaves - never a stream of alerts.
 */
public final class Zones {
    private Zones() { }

    static void check(Context c, Prefs p, double lat, double lon) {
        try {
            if (!p.sw("zones", true)) return;
            JSONArray list = new JSONArray(p.get("zones_json", "[]"));
            if (list.length() == 0) return;
            JSONObject was = new JSONObject(p.get("zones_in", "{}"));
            JSONObject now = new JSONObject();
            for (int i = 0; i < list.length(); i++) {
                JSONObject z = list.optJSONObject(i);
                if (z == null) continue;
                String name = z.optString("name", "");
                if (name.isEmpty()) continue;
                double zlat = z.optDouble("lat", 0), zlon = z.optDouble("lon", 0);
                int r = z.optInt("r", 300);
                float[] out = new float[1];
                Location.distanceBetween(lat, lon, zlat, zlon, out);
                boolean in = out[0] <= r;
                boolean before = was.optBoolean(name, in);
                now.put(name, in);
                String at = new java.text.SimpleDateFormat("h:mm a", new java.util.Locale("ar", "EG"))
                        .format(new java.util.Date());
                if (in && !before) Store.sendAlert(p, "zone", "وصلت: " + name + " — " + at);
                else if (!in && before) Store.sendAlert(p, "zone", "خرجت من: " + name + " — " + at);
            }
            p.put("zones_in", now.toString());
        } catch (Throwable t) { }
    }
}
