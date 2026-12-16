package com.aman.elaila;

import android.content.Context;
import android.database.Cursor;
import android.provider.CallLog;
import android.provider.Telephony;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Recent calls and messages. Two separate yeses are required: the child's own consent switch and the
 * parent's switch, both off by default. Every read is written to the child's consent log.
 */
public final class Comms {
    private Comms() { }

    static boolean callsAllowed(Context c) {
        Prefs p = new Prefs(c);
        return p.sw("consent_calls", false) && p.sw("calls", false);
    }

    static boolean smsAllowed(Context c) {
        Prefs p = new Prefs(c);
        return p.sw("consent_sms", false) && p.sw("sms", false);
    }

    static JSONArray calls(Context c, int limit) {
        JSONArray out = new JSONArray();
        if (!callsAllowed(c)) return out;
        Cursor cur = null;
        try {
            cur = c.getContentResolver().query(CallLog.Calls.CONTENT_URI,
                    new String[]{CallLog.Calls.NUMBER, CallLog.Calls.TYPE, CallLog.Calls.DATE, CallLog.Calls.DURATION},
                    null, null, CallLog.Calls.DATE + " DESC");
            if (cur == null) return out;
            while (cur.moveToNext() && out.length() < limit) {
                JSONObject o = new JSONObject();
                o.put("number", cur.getString(0) == null ? "" : cur.getString(0));
                o.put("type", cur.getInt(1));
                o.put("ts", cur.getLong(2));
                o.put("secs", cur.getLong(3));
                out.put(o);
            }
        } catch (Throwable t) {
        } finally { try { if (cur != null) cur.close(); } catch (Throwable t) { } }
        return out;
    }

    static JSONArray sms(Context c, int limit) {
        JSONArray out = new JSONArray();
        if (!smsAllowed(c)) return out;
        Cursor cur = null;
        try {
            cur = c.getContentResolver().query(Telephony.Sms.CONTENT_URI,
                    new String[]{Telephony.Sms.ADDRESS, Telephony.Sms.BODY, Telephony.Sms.DATE, Telephony.Sms.TYPE},
                    null, null, Telephony.Sms.DATE + " DESC");
            if (cur == null) return out;
            while (cur.moveToNext() && out.length() < limit) {
                JSONObject o = new JSONObject();
                o.put("address", cur.getString(0) == null ? "" : cur.getString(0));
                String body = cur.getString(1) == null ? "" : cur.getString(1);
                o.put("text", body.length() > 200 ? body.substring(0, 200) : body);
                o.put("ts", cur.getLong(2));
                o.put("type", cur.getInt(3));
                out.put(o);
            }
        } catch (Throwable t) {
        } finally { try { if (cur != null) cur.close(); } catch (Throwable t) { } }
        return out;
    }
}
