package com.aman.elaila;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.UUID;

/**
 * The family data model over Firestore's REST API.
 *
 * families/{fam}                  owner, code, name
 * families/{fam}/members/{uid}    role parent|child, code (only needed when joining)
 * families/{fam}/devices/{dev}    lat, lon, acc, battery, online, ts, model
 * families/{fam}/messages/{id}    sender, text, ts
 * families/{fam}/settings/{uid}   the switches the parent sets for that child
 * families/{fam}/alerts/{id}      kind, text, ts, from
 */
public final class Store {
    private static final long TOKEN_TTL = 50L * 60L * 1000L;

    private Store() { }

    // ---------- small JSON helpers ----------
    static JSONObject str(String v) { JSONObject o = new JSONObject(); try { o.put("stringValue", v); } catch (Exception e) { } return o; }
    static JSONObject num(long v) { JSONObject o = new JSONObject(); try { o.put("integerValue", String.valueOf(v)); } catch (Exception e) { } return o; }
    static JSONObject dbl(double v) { JSONObject o = new JSONObject(); try { o.put("doubleValue", v); } catch (Exception e) { } return o; }
    static JSONObject bool(boolean v) { JSONObject o = new JSONObject(); try { o.put("booleanValue", v); } catch (Exception e) { } return o; }

    private static String ok() {
        try { return new JSONObject().put("ok", true).toString(); } catch (Exception e) { return "{\"ok\":true}"; }
    }
    private static String err(String what, Net.Res r) {
        try {
            JSONObject o = new JSONObject().put("ok", false).put("error", what);
            if (r != null) o.put("code", r.code).put("detail", r.body);
            return o.toString();
        } catch (Exception e) { return "{\"ok\":false,\"error\":\"" + what + "\"}"; }
    }

    // ---------- identity ----------
    static String uid(Prefs p) { return p.get("uid", ""); }
    static String fam(Prefs p) { return p.get("fam", ""); }
    static String code(Prefs p) { return p.get("code", ""); }

    static String deviceId(Prefs p) {
        String d = p.get("device_id", "");
        if (d.isEmpty()) {
            d = UUID.randomUUID().toString().replace("-", "").substring(0, 16);
            p.put("device_id", d);
        }
        return d;
    }

    /** Signs in anonymously once; the uid and tokens stay in Prefs. */
    static String signIn(Prefs p) {
        Net.Res r = null;
        try {
            r = Net.call("POST", Net.SIGNUP, null, "{\"returnSecureToken\":true}");
            if (!r.ok()) return err("signin", r);
            JSONObject o = new JSONObject(r.body);
            p.put("uid", o.optString("localId", ""));
            p.put("token", o.optString("idToken", ""));
            p.put("refresh", o.optString("refreshToken", ""));
            p.put("token_ts", String.valueOf(System.currentTimeMillis()));
            return ok();
        } catch (Exception e) { return err("signin", r); }
    }

    /** A valid id token, refreshed when it is close to expiring. */
    static String token(Prefs p) {
        String tok = p.get("token", "");
        long ts = 0;
        try { ts = Long.parseLong(p.get("token_ts", "0")); } catch (Exception e) { }
        if (!tok.isEmpty() && System.currentTimeMillis() - ts < TOKEN_TTL) return tok;
        String rt = p.get("refresh", "");
        if (rt.isEmpty()) return "";
        try {
            JSONObject b = new JSONObject().put("grant_type", "refresh_token").put("refresh_token", rt);
            Net.Res r = Net.call("POST", Net.REFRESH, null, b.toString());
            if (!r.ok()) return "";
            JSONObject o = new JSONObject(r.body);
            String t = o.optString("id_token", "");
            if (t.isEmpty()) return "";
            p.put("token", t);
            p.put("token_ts", String.valueOf(System.currentTimeMillis()));
            return t;
        } catch (Exception e) { return ""; }
    }

    private static String ready(Prefs p) {
        if (uid(p).isEmpty() || token(p).isEmpty()) return signIn(p);
        return "";
    }

    // ---------- firestore calls ----------
    /**
     * Writes a document IN FULL. The REST API replaces the whole document when no updateMask is
     * given, so this is only for a create, or for a document whose every field is in `fields`.
     * A partial write goes through patchFields() below - using this one is what silently wiped a
     * member's role on approval and the child's trail on every location fix.
     */
    private static Net.Res replaceWholeDoc(Prefs p, String path, JSONObject fields) throws Exception {
        JSONObject body = new JSONObject().put("fields", fields);
        return Net.call("PATCH", Net.DOCS + path + "?key=" + Net.KEY, token(p), body.toString());
    }

    private static Net.Res post(Prefs p, String path, JSONObject fields) throws Exception {
        JSONObject body = new JSONObject().put("fields", fields);
        return Net.call("POST", Net.DOCS + path + "?key=" + Net.KEY, token(p), body.toString());
    }

    /** A partial write: only the named fields change, everything else in the doc stays. */
    private static Net.Res patchMask(Prefs p, String path, JSONObject fields, String mask) throws Exception {
        JSONObject body = new JSONObject().put("fields", fields);
        StringBuilder u = new StringBuilder(Net.DOCS + path + "?key=" + Net.KEY);
        for (String m : mask.split(",")) u.append("&updateMask.fieldPaths=").append(m.trim());
        return Net.call("PATCH", u.toString(), token(p), body.toString());
    }

    /**
     * A partial write that keeps every field it does not name.
     *
     * The REST API replaces the WHOLE document when no updateMask is given. That is how a parent
     * approving a waiting phone wiped the row's role and name (the rules then refused every write
     * that phone made), and how a location fix wiped the child's trail, calls and gallery.
     * Anything that writes some fields of an existing document goes through here.
     */
    private static Net.Res patchFields(Prefs p, String path, JSONObject fields) throws Exception {
        StringBuilder mask = new StringBuilder();
        java.util.Iterator<String> it = fields.keys();
        while (it.hasNext()) {
            if (mask.length() > 0) mask.append(',');
            mask.append(it.next());
        }
        return patchMask(p, path, fields, mask.toString());
    }

    private static Net.Res read(Prefs p, String path) throws Exception {
        return Net.call("GET", Net.DOCS + path + "?key=" + Net.KEY, token(p), null);
    }

    // ---------- family ----------
    static String createFamily(Prefs p, String name, String joinCode) {
        Net.Res r = null;
        try {
            String e = ready(p); if (!e.isEmpty()) return e;
            String f = "f" + joinCode.trim().toUpperCase();
            JSONObject fields = new JSONObject()
                    .put("owner", str(uid(p)))
                    .put("code", str(joinCode.trim().toUpperCase()))
                    .put("codeUntil", num(System.currentTimeMillis() + CODE_DAYS * 24L * 3600L * 1000L))
                    .put("name", str(name))
                    .put("created", num(System.currentTimeMillis()));
            r = replaceWholeDoc(p, "families/" + f, fields);
            if (!r.ok()) return err("createFamily", r);
            JSONObject m = new JSONObject()
                    .put("role", str("parent"))
                    .put("name", str(name))
                    .put("approved", bool(true))
                    .put("joined", num(System.currentTimeMillis()));
            r = replaceWholeDoc(p, "families/" + f + "/members/" + uid(p), m);
            if (!r.ok()) return err("createOwnerMember", r);
            // the code index, so this family can change its code later without changing its id,
            // and so a joining phone can find the family without reading the family document.
            // Checked: an index write that fails silently leaves a family nobody can join.
            Net.Res idx = replaceWholeDoc(p, "codes/" + joinCode.trim().toUpperCase(),
                    new JSONObject().put("fam", str(f))
                            .put("until", num(System.currentTimeMillis() + CODE_DAYS * 24L * 3600L * 1000L)));
            if (!idx.ok()) return err("createFamilyIndex", idx);
            // A family that was written but has no id is a bug in this method, and it must not
            // reach the screen as success: the page refuses an ok without a fam, and this is the
            // other half of that - the handler never emits one.
            if (f == null || f.trim().isEmpty() || joinCode == null || joinCode.trim().isEmpty()) {
                p.put("last_error", "createFamilyNoId");
                return err("createFamilyNoId", null);
            }
            p.put("fam", f);
            p.put("code", joinCode);
            JSONObject res = new JSONObject(ok());
            res.put("fam", f);
            return res.toString();
        } catch (Exception ex) { return err("createFamily", r); }
    }

    /** How long a family code may be used to pair a new phone. */
    static final int CODE_DAYS = 30;

    static String joinFamily(Prefs p, String f, String joinCode, String name) {
        Net.Res r = null;
        try {
            String e = ready(p); if (!e.isEmpty()) return e;
            String typed = joinCode.trim().toUpperCase();
            if (f == null || f.isEmpty()) {
                // a family that has rotated its code is found through the index; a family from
                // before 0.7.9 is still found by its id, which is "f" + its first code
                Net.Res idx = read(p, "codes/" + typed);
                f = "f" + typed;
                if (idx.ok()) {
                    JSONObject fl = new JSONObject(idx.body).optJSONObject("fields");
                    JSONObject fr = fl == null ? null : fl.optJSONObject("fam");
                    if (fr != null && !fr.optString("stringValue", "").isEmpty())
                        f = fr.optString("stringValue");
                }
            }
            // No read of families/{fam} on purpose: a non-member may not read it (its id is the
            // family's first code, so a readable document would give the current code back to
            // whoever knew the old one), and the join does not need it. The rules compare the code
            // we send with the family's current one and refuse a wrong or retired code at the
            // write. A squatted index entry cannot lock the real family out either: if the family
            // the index points at refuses the write, the "f"+code id is tried once.
            JSONObject m = new JSONObject()
                    .put("role", str("child"))
                    .put("code", str(typed))
                    .put("name", str(name))
                    .put("approved", bool(false))
                    .put("joined", num(System.currentTimeMillis()));
            r = replaceWholeDoc(p, "families/" + f + "/members/" + uid(p), m);
            if (!r.ok() && r.code == 403 && !f.equals("f" + typed)) {
                Net.Res alt = replaceWholeDoc(p, "families/" + ("f" + typed) + "/members/" + uid(p), m);
                if (alt.ok()) { f = "f" + typed; r = alt; }
            }
            // A waiting row left over from before a rotation is dead: the update branch wants the
            // stored code to be the family's current one, so re-joining with the right code is
            // refused as an update. Delete our own dead row and create it again with the current
            // code - a waiting row only, never an approved member's.
            if (!r.ok() && r.code == 403) {
                Net.Res cur = read(p, "families/" + f + "/members/" + uid(p));
                boolean waiting = false, approvedAlready = false;
                if (cur.ok()) {
                    JSONObject cf = new JSONObject(cur.body).optJSONObject("fields");
                    JSONObject ap = cf == null ? null : cf.optJSONObject("approved");
                    approvedAlready = ap != null && ap.optBoolean("booleanValue", false);
                    waiting = !approvedAlready;
                }
                if (approvedAlready) {
                    // already in the family: that is not a wrong code. Keep the family and the
                    // code on the phone too: an answer that says joined while the phone holds no
                    // fam leaves it outside the family it was just told it is in.
                    p.put("fam", f);
                    p.put("code", joinCode);
                    JSONObject in = new JSONObject(ok());
                    in.put("fam", f);
                    in.put("approved", true);
                    in.put("joined", true);
                    return in.toString();
                }
                if (waiting) {
                    Net.Res del = Net.call("DELETE",
                            Net.DOCS + "families/" + f + "/members/" + uid(p) + "?key=" + Net.KEY, token(p), null);
                    if (del.ok() || del.code == 404) {
                        Net.Res again = replaceWholeDoc(p, "families/" + f + "/members/" + uid(p), m);
                        if (again.ok()) r = again;
                    }
                }
            }
            if (!r.ok()) {
                if (r.code == 403) return "{\"ok\":false,\"error\":\"codeRefused\"}";
                return err("joinFamily", r);
            }
            // A status code is not a membership. Read the row back and only then tell the phone
            // it is in the family: «انضميت» on a write that did not land is the same lie as
            // «العيلة اتعملت» on a family that was never written.
            Net.Res back = read(p, "families/" + f + "/members/" + uid(p));
            if (!back.ok()) return err("joinNotStored", back);
            p.put("fam", f);
            p.put("code", joinCode);
            p.put("pending", "1");
            JSONObject res = new JSONObject(ok());
            res.put("fam", f);
            res.put("pending", true);
            return res.toString();
        } catch (Exception ex) { return err("joinFamily", r); }
    }

    /** Parent action: a new family code, with a new 30-day life, without changing the family id. */
    static String rotateCode(Prefs p, String newCode) {
        Net.Res r = null;
        try {
            String e = ready(p); if (!e.isEmpty()) return e;
            String f = fam(p);
            if (f.isEmpty()) return err("noFamily", null);
            if (newCode == null || newCode.length() < 6) return err("badCode", null);
            String code = newCode.toUpperCase();
            long until = System.currentTimeMillis() + 30L * 24 * 60 * 60 * 1000;
            // the index first, and its answer checked: a rotate that reports success while the
            // index write failed leaves a family nobody can join
            Net.Res idx = replaceWholeDoc(p, "codes/" + code, new JSONObject().put("fam", str(f)).put("until", num(until)));
            if (!idx.ok()) return err("rotateIndex", idx);
            r = patchMask(p, "families/" + f,
                    new JSONObject().put("code", str(code)).put("codeUntil", num(until)), "code,codeUntil");
            if (!r.ok()) return err("rotateCode", r);
            // The old code's index entry no longer proves anything (the member rule compares the
            // family's current code), but leaving it invites a later bug. Delete it and read it
            // back: a delete whose answer nobody checks is not a delete.
            boolean oldCleared = true;
            String prev = p.get("code", "");
            if (!prev.isEmpty() && !prev.equalsIgnoreCase(code)) {
                try {
                    Net.call("DELETE", Net.DOCS + "codes/" + prev.toUpperCase() + "?key=" + Net.KEY, token(p), null);
                    Net.Res chk = read(p, "codes/" + prev.toUpperCase());
                    oldCleared = (chk.code == 404);
                } catch (Exception ex) { oldCleared = false; }
            }
            // Rotation invalidates the requests made with the old code: drop the waiting rows, so
            // a parent is never shown a request that the rules will refuse to approve.
            int pendingCleared = 0;
            boolean swept = false;
            try {
                Net.Res list = read(p, "families/" + f + "/members");
                swept = list.ok();
                if (list.ok()) {
                    JSONArray docs = new JSONObject(list.body).optJSONArray("documents");
                    for (int i = 0; docs != null && i < docs.length(); i++) {
                        JSONObject d = docs.getJSONObject(i);
                        JSONObject fl = d.optJSONObject("fields");
                        if (fl == null) continue;
                        JSONObject ap = fl.optJSONObject("approved");
                        if (ap != null && ap.optBoolean("booleanValue", false)) continue;
                        String nm = d.optString("name", "");
                        int cut = nm.lastIndexOf('/');
                        if (cut <= 0) continue;
                        String muid = nm.substring(cut + 1);
                        Net.Res del = Net.call("DELETE",
                                Net.DOCS + "families/" + f + "/members/" + muid + "?key=" + Net.KEY, token(p), null);
                        if (del.ok() || del.code == 404) pendingCleared++;
                    }
                }
            } catch (Exception ex) { }
            p.put("code", code);
            JSONObject res = new JSONObject(ok());
            res.put("oldIndexCleared", oldCleared);
            res.put("pendingCleared", pendingCleared);
            // a rotation that could not sweep the old requests is not a clean success: the code
            // changed, but the waiting rows it was supposed to kill are still there
            res.put("sweep", swept ? "ok" : "failed");
            return res.toString();
        } catch (Exception ex) { return err("rotateCode", r); }
    }

    /** A pending phone asks: did a parent say yes yet? Reads only its own member doc. */
    static String joinState(Prefs p) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty()) return err("noFamily", null);
            r = read(p, "families/" + f + "/members/" + uid(p));
            if (r.code == 404) return "{\"ok\":true,\"approved\":false}";
            if (!r.ok()) return err("joinState", r);
            JSONObject fl = new JSONObject(r.body).optJSONObject("fields");
            JSONObject ap = fl == null ? null : fl.optJSONObject("approved");
            boolean approved = ap != null && ap.optBoolean("booleanValue", false);
            if (approved) p.put("pending", "");
            return new JSONObject().put("ok", true).put("approved", approved).toString();
        } catch (Exception ex) { return err("joinState", r); }
    }

    /** Parent action: make an approved member a parent too, or take that away. */
    static String setMemberRole(Prefs p, String memberUid, String role) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty()) return err("noFamily", null);
            if (memberUid == null || memberUid.isEmpty()) return err("noUid", null);
            if (!"parent".equals(role) && !"child".equals(role)) return err("badRole", null);
            // the owner row must stay a parent: demoting it leaves the family with nobody who can
            // administer it, and the rules refuse it anyway - refuse here so the screen can say why
            Net.Res famRes = read(p, "families/" + f);
            if (famRes.ok()) {
                JSONObject ff = new JSONObject(famRes.body).optJSONObject("fields");
                JSONObject ow = ff == null ? null : ff.optJSONObject("owner");
                String ownerUid = ow == null ? "" : ow.optString("stringValue", "");
                if (ownerUid.equals(memberUid) && !"parent".equals(role)) return err("ownerRole", null);
            }
            JSONObject fields = new JSONObject().put("role", str(role));
            r = patchFields(p, "families/" + f + "/members/" + memberUid, fields);
            // a child promoted to parent is no longer a child: the cached choice would point at
            // someone the switcher no longer lists, and every screen would show the wrong child
            if (r.ok()) forgetChild();
            return r.ok() ? ok() : err("setMemberRole", r);
        } catch (Exception ex) { return err("setMemberRole", r); }
    }

    /** Parent action: let a waiting device in. */
    static String approveMember(Prefs p, String memberUid, boolean on) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty()) return err("noFamily", null);
            if (memberUid == null || memberUid.isEmpty()) return err("noUid", null);
            // the pending row says what it is asking to be; the screen shows it, and approving a
            // row that asks to be a parent is not something the approve button may do
            Net.Res m = read(p, "families/" + f + "/members/" + memberUid);
            if (m.ok()) {
                JSONObject mf = new JSONObject(m.body).optJSONObject("fields");
                JSONObject role = mf == null ? null : mf.optJSONObject("role");
                String rv = role == null ? "" : role.optString("stringValue", "");
                if (!rv.isEmpty() && !"child".equals(rv)) return err("notAChild", m);
                // a rotation invalidates the requests made with the old code: the rules refuse
                // this too, but saying it here lets the screen explain instead of doing nothing
                JSONObject cd = mf == null ? null : mf.optJSONObject("code");
                String rowCode = cd == null ? "" : cd.optString("stringValue", "");
                if (on && !rowCode.isEmpty()) {
                    Net.Res fdoc = read(p, "families/" + f);
                    if (fdoc.ok()) {
                        JSONObject ff = new JSONObject(fdoc.body).optJSONObject("fields");
                        JSONObject fc = ff == null ? null : ff.optJSONObject("code");
                        String famCode = fc == null ? "" : fc.optString("stringValue", "");
                        if (!famCode.isEmpty() && !famCode.equalsIgnoreCase(rowCode)) return err("codeRotated", m);
                    }
                }
            }
            JSONObject fields = new JSONObject().put("approved", bool(on));
            r = patchFields(p, "families/" + f + "/members/" + memberUid, fields);
            forgetChild();
            return r.ok() ? ok() : err("approveMember", r);
        } catch (Exception ex) { return err("approveMember", r); }
    }

    /** Parent action: throw out a waiting request. Deletes the row; the phone can join again. */
    static String removeMember(Prefs p, String memberUid) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty()) return err("noFamily", null);
            if (memberUid == null || memberUid.isEmpty()) return err("noUid", null);
            // never the owner, and never an approved member: this is for the waiting room only.
            // Both guards fail closed: a read that does not answer is not permission to delete. A
            // 404 on the row is different - it means already gone, which is the outcome we want.
            Net.Res famRes = read(p, "families/" + f);
            if (!famRes.ok()) return err("removeMemberNoFamily", famRes);
            JSONObject ff = new JSONObject(famRes.body).optJSONObject("fields");
            JSONObject ow = ff == null ? null : ff.optJSONObject("owner");
            String ownerUid = ow == null ? "" : ow.optString("stringValue", "");
            if (ownerUid.equals(memberUid)) return err("ownerRow", famRes);
            Net.Res m = read(p, "families/" + f + "/members/" + memberUid);
            if (m.code == 404) { forgetChild(); return ok(); }   // already gone
            if (!m.ok()) return err("removeMemberNoRow", m);
            JSONObject mf = new JSONObject(m.body).optJSONObject("fields");
            JSONObject ap = mf == null ? null : mf.optJSONObject("approved");
            if (ap != null && ap.optBoolean("booleanValue", false)) return err("notPending", m);
            r = Net.call("DELETE", Net.DOCS + "families/" + f + "/members/" + memberUid + "?key=" + Net.KEY, token(p), null);
            if (r.code == 404) { forgetChild(); return ok(); }   // already gone is the same outcome
            if (r.ok()) forgetChild();
            return r.ok() ? ok() : err("removeMember", r);
        } catch (Exception ex) { return err("removeMember", r); }
    }

    // ---------- device / location ----------
    static String pushFix(Prefs p, double lat, double lon, double acc, int battery, String model) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty()) return err("noFamily", null);
            if (token(p).isEmpty()) return err("noToken", null);
            JSONObject fields = new JSONObject()
                    .put("lat", dbl(lat))
                    .put("lon", dbl(lon))
                    .put("acc", dbl(acc))
                    .put("battery", num(battery))
                    .put("online", bool(true))
                    .put("ts", num(System.currentTimeMillis()))
                    .put("deviceName", str(p.get("device_name", model)))
                    .put("kind", str(p.get("device_kind", "phone")))
                    .put("role", str(p.role()))
                    .put("memberUid", str(uid(p)))
                    .put("model", str(model == null ? "" : model));
            r = patchFields(p, "families/" + f + "/devices/" + deviceId(p), fields);
            return r.ok() ? ok() : err("pushFix", r);
        } catch (Exception ex) { return err("pushFix", r); }
    }

    static String readDevices(Prefs p) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty()) return err("noFamily", null);
            r = read(p, "families/" + f + "/devices");
            if (!r.ok()) return err("readDevices", r);
            return r.body;
        } catch (Exception ex) { return err("readDevices", r); }
    }

    // ---------- messages ----------
    static String sendMessage(Prefs p, String text) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty()) return err("noFamily", null);
            JSONObject fields = new JSONObject()
                    .put("sender", str(uid(p)))
                    .put("to", str("all"))
                    .put("text", str(text))
                    .put("ts", num(System.currentTimeMillis()));
            r = post(p, "families/" + f + "/messages", fields);
            return r.ok() ? ok() : err("sendMessage", r);
        } catch (Exception ex) { return err("sendMessage", r); }
    }

    /** Longest clip we accept, and the largest base64 we will put in one document. */
    static final int VOICE_MAX_MS = 60_000;
    static final int VOICE_MAX_B64 = 700_000;

    /**
     * A voice note is two documents: a small message row the chat reads on every poll, and the
     * clip itself under families/{fam}/voices, fetched only when somebody presses play. Keeping
     * the audio out of the message row is what stops every refresh pulling megabytes.
     */
    static String sendVoice(Prefs p, JSONObject a) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty()) return err("noFamily", null);
            String b64 = a.optString("b64", "");
            String mime = a.optString("mime", "audio/webm");
            int dur = a.optInt("dur", 0);
            if (b64.isEmpty()) return err("emptyVoice", null);
            // The rule says "audio.size() < 700000", so the client has to refuse at the same
            // boundary: with a plain ">" a clip of exactly 700,000 got past here and was then
            // refused by the server with a generic error the screen could not explain.
            if (b64.length() >= VOICE_MAX_B64) return err("voiceTooLong", null);
            if (dur <= 0 || dur > VOICE_MAX_MS + 2000) return err("voiceTooLong", null);
            if (!(mime.startsWith("audio/webm") || mime.startsWith("audio/mp4")
                    || mime.startsWith("audio/ogg") || mime.startsWith("audio/aac"))) return err("voiceType", null);
            JSONObject voice = new JSONObject()
                    .put("sender", str(uid(p)))
                    .put("to", str("all"))
                    .put("mime", str(mime))
                    .put("dur", num(dur))
                    .put("audio", str(b64))
                    .put("ts", num(System.currentTimeMillis()));
            r = post(p, "families/" + f + "/voices", voice);
            if (!r.ok()) return err("sendVoice", r);
            String id = docId(r.body);
            if (id.isEmpty()) return err("sendVoice", r);
            JSONObject fields = new JSONObject()
                    .put("sender", str(uid(p)))
                    .put("to", str("all"))
                    .put("text", str(""))
                    .put("kind", str("voice"))
                    .put("voice", str(id))
                    .put("dur", num(dur))
                    .put("ts", num(System.currentTimeMillis()));
            // The clip is written first, because the message row has to name an id that exists.
            // That leaves one hole: if this second write fails, the clip stays behind with no
            // message pointing at it, and the rules forbid update and delete, so nothing can
            // clean it up. It is invisible and unreadable (nobody ever learns its id), and the
            // only way to close the hole is to let the writer delete its own clip - a rules
            // change, which this release does not make. What is done here is the cheap part:
            // try the message write twice, and if it still fails say so in a way the screen can
            // show, instead of reporting a generic send failure over a clip that did go up.
            r = post(p, "families/" + f + "/messages", fields);
            if (!r.ok()) {
                Thread.sleep(400);
                r = post(p, "families/" + f + "/messages", fields);
            }
            if (r.ok()) return ok();
            return err("voiceOrphaned", r);
        } catch (Exception ex) { return err("sendVoice", r); }
    }

    /** One clip, by the id the message row carries. Read only when somebody presses play. */
    static String readVoice(Prefs p, String id) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty()) return err("noFamily", null);
            if (id == null || !id.matches("[A-Za-z0-9_-]{1,64}")) return err("badId", null);
            r = read(p, "families/" + f + "/voices/" + id);
            if (!r.ok()) return err("readVoice", r);
            return r.body;
        } catch (Exception ex) { return err("readVoice", r); }
    }

    /** The id of a document just created, taken from the "name" the REST API returns. */
    private static String docId(String body) {
        try {
            String name = new JSONObject(body).optString("name", "");
            int i = name.lastIndexOf('/');
            return i < 0 ? "" : name.substring(i + 1);
        } catch (Exception e) { return ""; }
    }

    static String readMessages(Prefs p) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty()) return err("noFamily", null);
            if (!"child".equals(p.role())) {
                // A collection with no orderBy comes back in document-id order, which for an
                // auto-id collection is no order at all: newest 50 by timestamp.
                r = read(p, "families/" + f + "/messages?pageSize=50&orderBy=ts%20desc");
                if (!r.ok()) return err("readMessages", r);
                return r.body;
            }
            // 1.2.1: the deployed rules let a child read only what it sent or what is addressed to
            // it, and a rule is not a filter - an unconstrained list is refused for the whole
            // query, which left the child's chat empty and its screen looking broken. A child asks
            // twice, for exactly what the rule allows, and the two answers are merged.
            JSONArray mine = runQuery(p, f, "messages", "sender", uid(p), "ts");
            JSONArray all = runQuery(p, f, "messages", "to", "all", "ts");
            return merged(mine, all, "ts").toString();
        } catch (Exception ex) { return err("readMessages", r); }
    }

    /**
     * One structured query: field == value, newest first. The REST list endpoint cannot filter,
     * and a child's chat and alerts are both filtered by the rules, so those reads go through
     * runQuery with the same constraint the rule asks for.
     */
    private static JSONArray runQuery(Prefs p, String fam, String collection, String field, String value, String orderField) {
        JSONArray out = new JSONArray();
        try {
            JSONObject q = new JSONObject()
                    .put("from", new JSONArray().put(new JSONObject().put("collectionId", collection)))
                    .put("where", new JSONObject().put("fieldFilter", new JSONObject()
                            .put("field", new JSONObject().put("fieldPath", field))
                            .put("op", "EQUAL")
                            .put("value", str(value))))
                    .put("orderBy", new JSONArray().put(new JSONObject()
                            .put("field", new JSONObject().put("fieldPath", orderField))
                            .put("direction", "DESCENDING")))
                    .put("limit", 50);
            JSONObject body = new JSONObject().put("structuredQuery", q);
            Net.Res r = Net.call("POST", Net.DOCS + "families/" + fam + ":runQuery?key=" + Net.KEY, token(p), body.toString());
            if (!r.ok()) return out;
            JSONArray rows = new JSONArray(r.body);
            for (int i = 0; i < rows.length(); i++) {
                JSONObject row = rows.optJSONObject(i);
                JSONObject doc = row == null ? null : row.optJSONObject("document");
                if (doc != null) out.put(doc);
            }
        } catch (Exception ex) { }
        return out;
    }

    /** Two answer sets into the {"documents":[...]} shape the screens already read, newest first. */
    private static JSONObject merged(JSONArray a, JSONArray b, String orderField) {
        JSONObject res = new JSONObject();
        try {
            java.util.LinkedHashMap<String, JSONObject> byId = new java.util.LinkedHashMap<String, JSONObject>();
            for (int i = 0; i < a.length(); i++) { JSONObject d = a.optJSONObject(i); if (d != null) byId.put(d.optString("name", "a" + i), d); }
            for (int i = 0; i < b.length(); i++) { JSONObject d = b.optJSONObject(i); if (d != null) byId.put(d.optString("name", "b" + i), d); }
            java.util.List<JSONObject> list = new java.util.ArrayList<JSONObject>(byId.values());
            java.util.Collections.sort(list, new java.util.Comparator<JSONObject>() {
                public int compare(JSONObject x, JSONObject y) { return Long.compare(tsOf(y, orderField), tsOf(x, orderField)); }
            });
            JSONArray docs = new JSONArray();
            for (int i = 0; i < list.size() && i < 50; i++) docs.put(list.get(i));
            res.put("documents", docs);
        } catch (Exception e) { }
        return res;
    }

    private static long tsOf(JSONObject doc, String field) {
        try {
            JSONObject fl = doc.optJSONObject("fields");
            JSONObject f = fl == null ? null : fl.optJSONObject(field);
            return f == null ? 0 : Long.parseLong(f.optString("integerValue", "0"));
        } catch (Exception e) { return 0; }
    }

    // ---------- switches ----------
    static String readSettings(Prefs p) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty()) return err("noFamily", null);
            r = read(p, "families/" + f + "/settings/" + uid(p));
            if (r.code == 404) return "{\"ok\":true,\"none\":true}";
            if (!r.ok()) return err("readSettings", r);
            return r.body;
        } catch (Exception ex) { return err("readSettings", r); }
    }

    /** The member uid behind a device id, so a write can serve both the old and the new key. */
    static String memberOfDevice(Prefs p, String deviceId) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty()) return "";
            r = read(p, "families/" + f + "/devices/" + deviceId);
            if (!r.ok()) return "";
            JSONObject fl = new JSONObject(r.body).optJSONObject("fields");
            if (fl == null || fl.optJSONObject("memberUid") == null) return "";
            return fl.optJSONObject("memberUid").optString("stringValue", "");
        } catch (Exception e) { return ""; }
    }

    static String writeSettings(Prefs p, String childUid, JSONObject fields) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty()) return err("noFamily", null);
            r = patchFields(p, "families/" + f + "/settings/" + childUid, fields);
            // mirror the write on the member uid, so an older install keeps working
            String member = memberOfDevice(p, childUid);
            if (!member.isEmpty() && !member.equals(childUid)) {
                try { patchFields(p, "families/" + f + "/settings/" + member, fields); } catch (Exception e) { }
            }
            return r.ok() ? ok() : err("writeSettings", r);
        } catch (Exception ex) { return err("writeSettings", r); }
    }

    static String readMembers(Prefs p) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty()) return err("noFamily", null);
            r = read(p, "families/" + f + "/members");
            if (!r.ok()) return err("readMembers", r);
            return r.body;
        } catch (Exception ex) { return err("readMembers", r); }
    }

    // ---------- alerts ----------
    static String sendAlert(Prefs p, String kind, String text) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty()) return err("noFamily", null);
            JSONObject fields = new JSONObject()
                    .put("kind", str(kind))
                    .put("text", str(text == null ? "" : text))
                    .put("from", str(uid(p)))
                    .put("ts", num(System.currentTimeMillis()));
            r = post(p, "families/" + f + "/alerts", fields);
            return r.ok() ? ok() : err("sendAlert", r);
        } catch (Exception ex) { return err("sendAlert", r); }
    }


    /** Pulls this child's switches and blocking rules from the family and applies them locally. */
    static String pullSettings(Prefs p) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty()) return err("noFamily", null);
            r = read(p, "families/" + f + "/settings/" + deviceId(p));
            if (r.code == 404) r = read(p, "families/" + f + "/settings/" + uid(p));
            if (r.code == 404) return ok();
            if (!r.ok()) return err("pullSettings", r);
            JSONObject doc = new JSONObject(r.body);
            JSONObject fields = doc.optJSONObject("fields");
            if (fields == null) return ok();
            applySettings(p, fields);
            return ok();
        } catch (Exception ex) { return err("pullSettings", r); }
    }

    private static int intOf(String v) {
        try { return Integer.parseInt(v.trim()); } catch (Exception e) { return 120; }
    }

    private static void applySettings(Prefs p, JSONObject fields) throws Exception {
        String[] switches = {"location","bedtime","notif","gallery","history","zones",
                             "gpsalert","netalert","weekly","appblock","limit","netpause","dnsfilter","school","calls","sms",
                             "applimits"};
        for (String k : switches) {
            JSONObject f = fields.optJSONObject(k);
            if (f != null) p.setSw(k, f.optBoolean("booleanValue", p.sw(k, true)));
        }
        JSONObject ret = fields.optJSONObject("retentionDays");
        if (ret != null) p.put("retention_days", ret.optString("integerValue", "7"));
        JSONObject wip = fields.optJSONObject("wipeAt");
        if (wip != null) p.put("wipe_at", wip.optString("integerValue", "0"));
        JSONObject sch = fields.optJSONObject("schoolOn");
        if (sch != null) p.setSw("school", sch.optBoolean("booleanValue", false));
        JSONObject schs = fields.optJSONObject("schoolStart");
        if (schs != null) p.put("school_start", schs.optString("integerValue", "8"));
        JSONObject sche = fields.optJSONObject("schoolEnd");
        if (sche != null) p.put("school_end", sche.optString("integerValue", "14"));
        JSONObject schd = fields.optJSONObject("schoolDays");
        if (schd != null) p.put("school_days", schd.optString("stringValue", "0,1,2,3,4"));
        JSONObject mt = fields.optJSONObject("msgText");
        if (mt != null) p.put("msg_text", mt.optString("stringValue", ""));
        JSONObject ma = fields.optJSONObject("msgAt");
        if (ma != null) p.put("msg_at", ma.optString("integerValue", "0"));
        JSONObject ms = fields.optJSONObject("msgSecs");
        if (ms != null) p.put("msg_secs", ms.optString("integerValue", "30"));
        JSONObject ctype = fields.optJSONObject("cmdType");
        if (ctype != null) p.put("cmd_type", ctype.optString("stringValue", ""));
        JSONObject carg = fields.optJSONObject("cmdArg");
        if (carg != null) p.put("cmd_arg", carg.optString("stringValue", ""));
        JSONObject cat = fields.optJSONObject("cmdAt");
        if (cat != null) p.put("cmd_at", cat.optString("integerValue", "0"));
        JSONObject skn = fields.optJSONObject("skinName");
        if (skn != null) p.put("skin_name", skn.optString("stringValue", ""));
        JSONObject sk = fields.optJSONObject("skin");
        if (sk != null) p.put("skin", sk.optString("stringValue", "shield"));
        JSONObject ib = fields.optJSONObject("installBlock");
        if (ib != null) p.setSw("installblock", ib.optBoolean("booleanValue", false));
        JSONObject au = fields.optJSONObject("allowUntil");
        if (au != null) p.put("allow_until", au.optString("integerValue", "0"));
        JSONObject gm = fields.optJSONObject("grantMin");
        if (gm != null) p.put("grant_min", gm.optString("integerValue", "0"));
        JSONObject ga = fields.optJSONObject("grantAt");
        if (ga != null) p.put("grant_at", ga.optString("integerValue", "0"));
        JSONObject zl = fields.optJSONObject("zoneList");
        if (zl != null) p.put("zones_json", zl.optString("stringValue", "[]"));
        JSONObject lm = fields.optJSONObject("limitMin");
        if (lm != null) p.put("limit_min", lm.optString("integerValue", "120"));
        JSONObject bed = fields.optJSONObject("bedtime");
        if (bed != null) p.setSw("bedtime", bed.optBoolean("booleanValue", false));
        JSONObject start = fields.optJSONObject("winStart");
        if (start != null) p.put("win_start", start.optString("integerValue", "22"));
        JSONObject end = fields.optJSONObject("winEnd");
        if (end != null) p.put("win_end", end.optString("integerValue", "7"));
        JSONObject ntf = fields.optJSONObject("notif");
        if (ntf != null) p.setSw("notif", ntf.optBoolean("booleanValue", false));
        JSONObject gal = fields.optJSONObject("gallery");
        if (gal != null) p.setSw("gallery", gal.optBoolean("booleanValue", false));
        JSONObject ping = fields.optJSONObject("pingAt");
        if (ping != null) p.put("ping_at", ping.optString("integerValue", "0"));
        JSONObject greq = fields.optJSONObject("galleryReq");
        if (greq != null) p.put("gallery_req", greq.optString("stringValue", ""));
        JSONObject loc = fields.optJSONObject("location");
        if (loc != null) p.setSw("location", loc.optBoolean("booleanValue", true));
        JSONObject hide = fields.optJSONObject("hide");
        if (hide != null) p.setSw("hide", hide.optBoolean("booleanValue", false));
        JSONObject admin = fields.optJSONObject("admin");
        if (admin != null) p.setSw("admin", admin.optBoolean("booleanValue", false));
        JSONObject lock = fields.optJSONObject("lockAt");
        if (lock != null) p.put("lock_at", lock.optString("integerValue", "0"));
        JSONObject wp = fields.optJSONObject("wallpaper");
        if (wp != null) p.put("wallpaper_b64", wp.optString("stringValue", ""));
        JSONObject al = fields.optJSONObject("appLimits");
        if (al != null) {
            JSONObject mf = al.optJSONObject("mapValue") == null
                    ? null : al.optJSONObject("mapValue").optJSONObject("fields");
            JSONObject caps = new JSONObject();
            if (mf != null) {
                java.util.Iterator<String> it = mf.keys();
                while (it.hasNext()) {
                    String k = it.next();
                    long v = longOf(mf.optJSONObject(k));
                    if (v > 0) caps.put(k, v);
                }
            }
            p.put("app_limits", caps.toString());
        }
        p.put("block_list", joinArray(fields.optJSONObject("blocked")));
        p.put("allow_list", joinArray(fields.optJSONObject("allow")));
        p.put("settings_ts", String.valueOf(System.currentTimeMillis()));
    }

    private static String joinArray(JSONObject field) {
        if (field == null) return "";
        JSONObject arr = field.optJSONObject("arrayValue");
        if (arr == null) return "";
        JSONArray values = arr.optJSONArray("values");
        if (values == null) return "";
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < values.length(); i++) {
            String v = values.optJSONObject(i) == null ? "" : values.optJSONObject(i).optString("stringValue", "");
            if (v.isEmpty()) continue;
            if (sb.length() > 0) sb.append(",");
            sb.append(v);
        }
        return sb.toString();
    }

    /** Today's usage goes to the family so the parent's screen-time screen has real numbers. */
    static String pushUsage(Prefs p, org.json.JSONObject summary) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty()) return err("noFamily", null);
            JSONObject fields = new JSONObject()
                    .put("totalMinutes", num(summary.optLong("totalMinutes", 0)))
                    .put("top", str(summary.optString("top", "")))
                    .put("apps", str(summary.optJSONArray("apps") == null ? "[]" : summary.optJSONArray("apps").toString()))
                    .put("installed", str(summary.optJSONArray("installed") == null ? "[]" : summary.optJSONArray("installed").toString()))
                    .put("usageAccess", bool(summary.optBoolean("usageAccess", false)))
                    .put("dataMb", num(summary.optLong("dataMb", 0)))
                    .put("ts", num(System.currentTimeMillis()));
            r = replaceWholeDoc(p, "families/" + f + "/usage/" + uid(p), fields);
            return r.ok() ? ok() : err("pushUsage", r);
        } catch (Exception ex) { return err("pushUsage", r); }
    }


    /** The trail and the week's minutes ride on the device doc too. */
    static String pushHistory(Prefs p, String trail, String week) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty()) return err("noFamily", null);
            JSONObject fields = new JSONObject()
                    .put("trail", str(trail == null ? "[]" : trail))
                    .put("week", str(week == null ? "{}" : week))
                    .put("historyTs", num(System.currentTimeMillis()));
            r = patchMask(p, "families/" + f + "/devices/" + deviceId(p), fields, "trail,week,historyTs");
            return r.ok() ? ok() : err("pushHistory", r);
        } catch (Exception ex) { return err("pushHistory", r); }
    }

    /** Any device can be a controller or a controlled device; the role is per device, not per kind. */
    static String setDeviceRole(Prefs p, String deviceId, String role) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty()) return err("noFamily", null);
            if (deviceId == null || deviceId.isEmpty()) return err("noDevice", null);
            JSONObject fields = new JSONObject().put("role", str(role));
            r = patchFields(p, "families/" + f + "/devices/" + deviceId, fields);
            return r.ok() ? ok() : err("setDeviceRole", r);
        } catch (Exception ex) { return err("setDeviceRole", r); }
    }

    /** Marks a family member as a controller, or takes that away. Only a parent can do this. */
    static String setController(Prefs p, String uid, boolean on) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty()) return err("noFamily", null);
            if (uid == null || uid.isEmpty()) return err("noUid", null);
            JSONObject fields = new JSONObject().put("controller", bool(on));
            r = patchFields(p, "families/" + f + "/members/" + uid, fields);
            return r.ok() ? ok() : err("setController", r);
        } catch (Exception ex) { return err("setController", r); }
    }

    /** Calls and messages, as the child agreed to share them. */
    static String pushComms(Prefs p, String calls, String sms) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty()) return err("noFamily", null);
            JSONObject fields = new JSONObject()
                    .put("calls", str(calls == null ? "[]" : calls))
                    .put("sms", str(sms == null ? "[]" : sms))
                    .put("commsTs", num(System.currentTimeMillis()));
            r = patchMask(p, "families/" + f + "/devices/" + deviceId(p), fields, "calls,sms,commsTs");
            return r.ok() ? ok() : err("pushComms", r);
        } catch (Exception ex) { return err("pushComms", r); }
    }

    /** The parent side: the newest calls and messages any child phone sent. */
    static String readComms(Prefs p) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty()) return err("noFamily", null);
            r = read(p, "families/" + f + "/devices");
            if (!r.ok()) return err("readComms", r);
            JSONArray docs = new JSONObject(r.body).optJSONArray("documents");
            String child = selectedChild(p);
            String calls = "[]", sms = "[]";
            long best = -1;
            if (docs != null) {
                for (int i = 0; i < docs.length(); i++) {
                    JSONObject fl = docs.getJSONObject(i).optJSONObject("fields");
                    if (fl == null || !isChildDoc(fl, child)) continue;
                    long ts = longOf(fl.optJSONObject("commsTs"));
                    if (ts > best) {
                        best = ts;
                        calls = fl.optJSONObject("calls") == null ? "[]" : fl.optJSONObject("calls").optString("stringValue", "[]");
                        sms = fl.optJSONObject("sms") == null ? "[]" : fl.optJSONObject("sms").optString("stringValue", "[]");
                    }
                }
            }
            JSONObject o = new JSONObject();
            o.put("ok", true);
            o.put("calls", new JSONArray(calls));
            o.put("sms", new JSONArray(sms));
            o.put("child", child);
            o.put("childName", childName(p, child));
            return o.toString();
        } catch (Exception ex) { return err("readComms", r); }
    }

    /** The parent side: today's minutes per app on the child's phone. */
    static String readUsage(Prefs p) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty()) return err("noFamily", null);
            String child = selectedChild(p);
            if (child.isEmpty()) return err("noChild", null);
            r = read(p, "families/" + f + "/usage/" + child);
            if (r.code == 404) return "{\"ok\":true,\"apps\":[],\"totalMinutes\":0}";
            if (!r.ok()) return err("readUsage", r);
            JSONObject fl = new JSONObject(r.body).optJSONObject("fields");
            JSONObject o = new JSONObject();
            o.put("ok", true);
            o.put("totalMinutes", fl == null ? 0 : longOf(fl.optJSONObject("totalMinutes")));
            String apps = fl == null || fl.optJSONObject("apps") == null ? "[]" : fl.optJSONObject("apps").optString("stringValue", "[]");
            o.put("apps", new JSONArray(apps));
            String inst = fl == null || fl.optJSONObject("installed") == null ? "[]" : fl.optJSONObject("installed").optString("stringValue", "[]");
            o.put("installed", new JSONArray(inst));
            o.put("usageAccess", fl != null && fl.optJSONObject("usageAccess") != null
                    && fl.optJSONObject("usageAccess").optBoolean("booleanValue", false));
            o.put("dataMb", fl == null ? 0 : longOf(fl.optJSONObject("dataMb")));
            o.put("child", child);
            o.put("childName", childName(p, child));
            return o.toString();
        } catch (Exception ex) { return err("readUsage", r); }
    }

    /** The parent side: the newest trail and week any child phone sent. */
    static String readHistory(Prefs p) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty()) return err("noFamily", null);
            r = read(p, "families/" + f + "/devices");
            if (!r.ok()) return err("readHistory", r);
            JSONArray docs = new JSONObject(r.body).optJSONArray("documents");
            String child = selectedChild(p);
            String trail = "[]", week = "{}";
            long best = -1;
            if (docs != null) {
                for (int i = 0; i < docs.length(); i++) {
                    JSONObject fl = docs.getJSONObject(i).optJSONObject("fields");
                    if (fl == null || !isChildDoc(fl, child)) continue;
                    long ts = longOf(fl.optJSONObject("historyTs"));
                    if (ts > best && fl.optJSONObject("trail") != null) {
                        best = ts;
                        trail = fl.optJSONObject("trail").optString("stringValue", "[]");
                        week = fl.optJSONObject("week") == null ? "{}" : fl.optJSONObject("week").optString("stringValue", "{}");
                    }
                }
            }
            JSONObject o = new JSONObject();
            o.put("ok", true);
            o.put("trail", new JSONArray(trail));
            o.put("week", new JSONObject(week));
            o.put("child", child);
            o.put("childName", childName(p, child));
            return o.toString();
        } catch (Exception ex) { return err("readHistory", r); }
    }

    /** The newest fix any child phone has sent: "lat,lon" or "" when there is none. */
    static String childFix(Prefs p) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty()) return "";
            r = read(p, "families/" + f + "/devices");
            if (!r.ok()) return "";
            JSONArray docs = new JSONObject(r.body).optJSONArray("documents");
            if (docs == null) return "";
            String child = selectedChild(p);
            String best = "";
            long bestTs = -1;
            for (int i = 0; i < docs.length(); i++) {
                JSONObject fl = docs.getJSONObject(i).optJSONObject("fields");
                if (fl == null || !isChildDoc(fl, child)) continue;
                long ts = longOf(fl.optJSONObject("ts"));
                if (ts > bestTs && fl.optJSONObject("lat") != null) {
                    bestTs = ts;
                    best = fl.optJSONObject("lat").optString("doubleValue", "") + "," +
                           (fl.optJSONObject("lon") == null ? "" : fl.optJSONObject("lon").optString("doubleValue", ""));
                }
            }
            return best;
        } catch (Exception ex) { return ""; }
    }

    /** The parent side: the family's newest alerts (keyword hits, tamper warnings, check-ins). */
    static String readAlerts(Prefs p) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty()) return err("noFamily", null);
            // newest first, for the same reason as the messages above
      if ("child".equals(p.role())) {
          // the same constraint the rules put on a child: its own alerts, nothing else
          r = new Net.Res(200, merged(runQuery(p, f, "alerts", "from", uid(p), "ts"), new JSONArray(), "ts").toString());
      } else {
          r = read(p, "families/" + f + "/alerts?pageSize=30&orderBy=ts%20desc");
      }
            if (!r.ok()) return err("readAlerts", r);
            JSONArray docs = new JSONObject(r.body).optJSONArray("documents");
            JSONArray items = new JSONArray();
            if (docs != null) {
                for (int i = 0; i < docs.length(); i++) {
                    JSONObject fl = docs.getJSONObject(i).optJSONObject("fields");
                    if (fl == null) continue;
                    JSONObject o = new JSONObject();
                    o.put("kind", fl.optJSONObject("kind") == null ? "" : fl.optJSONObject("kind").optString("stringValue", ""));
                    o.put("text", fl.optJSONObject("text") == null ? "" : fl.optJSONObject("text").optString("stringValue", ""));
                    o.put("ts", longOf(fl.optJSONObject("ts")));
                    items.put(o);
                }
            }
            JSONObject o = new JSONObject();
            o.put("ok", true);
            o.put("items", items);
            return o.toString();
        } catch (Exception ex) { return err("readAlerts", r); }
    }

    // ---------- what the parent's phone has not seen yet (AlertsService) ----------
    /**
     * One range query: ts > since, oldest first. The filter and the orderBy sit on the SAME field,
     * which Firestore indexes by itself. An equality filter beside it (to == 'all' on messages)
     * would need a composite index, and this project cannot create one from the app - on the free
     * plan an index is a console click nobody in the app can make. So the service asks for
     * "everything newer than my watermark" and throws away its own writes afterwards.
     *
     * Returns null when the call failed, which is not the same answer as an empty list: a parent
     * whose network is down must not be told that nothing happened.
     */
    private static JSONArray docsSince(Prefs p, String collection, long since, int limit) {
        try {
            String f = fam(p);
            if (f.isEmpty()) return new JSONArray();
            JSONObject q = new JSONObject()
                    .put("from", new JSONArray().put(new JSONObject().put("collectionId", collection)))
                    .put("where", new JSONObject().put("fieldFilter", new JSONObject()
                            .put("field", new JSONObject().put("fieldPath", "ts"))
                            .put("op", "GREATER_THAN")
                            .put("value", num(since))))
                    .put("orderBy", new JSONArray().put(new JSONObject()
                            .put("field", new JSONObject().put("fieldPath", "ts"))
                            .put("direction", "ASCENDING")))
                    .put("limit", limit);
            JSONObject body = new JSONObject().put("structuredQuery", q);
            Net.Res r = Net.call("POST", Net.DOCS + "families/" + f + ":runQuery?key=" + Net.KEY,
                    token(p), body.toString());
            if (!r.ok()) return null;
            JSONArray rows = new JSONArray(r.body);
            JSONArray out = new JSONArray();
            for (int i = 0; i < rows.length(); i++) {
                JSONObject row = rows.optJSONObject(i);
                JSONObject doc = row == null ? null : row.optJSONObject("document");
                if (doc != null) out.put(doc);
            }
            return out;
        } catch (Exception ex) { return null; }
    }

    private static String idOf(JSONObject doc) {
        String name = doc == null ? "" : doc.optString("name", "");
        int cut = name.lastIndexOf('/');
        return cut < 0 ? name : name.substring(cut + 1);
    }

    private static String strOf(JSONObject fields, String key) {
        JSONObject f = fields == null ? null : fields.optJSONObject(key);
        return f == null ? "" : f.optString("stringValue", "");
    }

    /** Alerts newer than `since`, as {id, kind, text, from, ts}. Null when the read failed. */
    static String newAlerts(Prefs p, long since) {
        JSONArray docs = docsSince(p, "alerts", since, 25);
        if (docs == null) return "{\"ok\":false,\"error\":\"read\"}";
        JSONArray items = new JSONArray();
        try {
            for (int i = 0; i < docs.length(); i++) {
                JSONObject d = docs.getJSONObject(i);
                JSONObject fl = d.optJSONObject("fields");
                if (fl == null) continue;
                items.put(new JSONObject()
                        .put("id", idOf(d))
                        .put("kind", strOf(fl, "kind"))
                        .put("text", strOf(fl, "text"))
                        .put("from", strOf(fl, "from"))
                        .put("ts", longOf(fl.optJSONObject("ts"))));
            }
            return new JSONObject().put("ok", true).put("items", items).toString();
        } catch (Exception ex) { return "{\"ok\":false,\"error\":\"parse\"}"; }
    }

    /** Chat messages newer than `since`, as {id, sender, text, voice, dur, ts}. Null when it failed. */
    static String newMessages(Prefs p, long since) {
        JSONArray docs = docsSince(p, "messages", since, 25);
        if (docs == null) return "{\"ok\":false,\"error\":\"read\"}";
        JSONArray items = new JSONArray();
        try {
            for (int i = 0; i < docs.length(); i++) {
                JSONObject d = docs.getJSONObject(i);
                JSONObject fl = d.optJSONObject("fields");
                if (fl == null) continue;
                items.put(new JSONObject()
                        .put("id", idOf(d))
                        .put("sender", strOf(fl, "sender"))
                        .put("text", strOf(fl, "text"))
                        .put("voice", strOf(fl, "kind"))
                        .put("dur", longOf(fl.optJSONObject("dur")))
                        .put("ts", longOf(fl.optJSONObject("ts"))));
            }
            return new JSONObject().put("ok", true).put("items", items).toString();
        } catch (Exception ex) { return "{\"ok\":false,\"error\":\"parse\"}"; }
    }

    /** The child's recent notifications ride on its device doc, so no new collection or rule is needed. */
    static String pushNotifs(Prefs p, String json) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty()) return err("noFamily", null);
            JSONObject fields = new JSONObject()
                    .put("notifs", str(json == null ? "[]" : json))
                    .put("notifTs", num(System.currentTimeMillis()));
            r = patchMask(p, "families/" + f + "/devices/" + deviceId(p), fields, "notifs,notifTs");
            return r.ok() ? ok() : err("pushNotifs", r);
        } catch (Exception ex) { return err("pushNotifs", r); }
    }

    /** The parent side: the newest notification buffer any child phone has sent. */
    static String readNotifs(Prefs p) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty()) return err("noFamily", null);
            r = read(p, "families/" + f + "/devices");
            if (!r.ok()) return err("readNotifs", r);
            JSONArray docs = new JSONObject(r.body).optJSONArray("documents");
            String child = selectedChild(p);
            String best = "[]";
            long bestTs = -1;
            if (docs != null) {
                for (int i = 0; i < docs.length(); i++) {
                    JSONObject fl = docs.getJSONObject(i).optJSONObject("fields");
                    if (fl == null) continue;
                    JSONObject nf = fl.optJSONObject("notifs");
                    if (nf == null || !isChildDoc(fl, child)) continue;
                    JSONObject tf = fl.optJSONObject("notifTs");
                    long ts = 0;
                    try { ts = Long.parseLong(tf == null ? "0" : tf.optString("integerValue", "0")); } catch (Exception e) { }
                    if (ts > bestTs) { bestTs = ts; best = nf.optString("stringValue", "[]"); }
                }
            }
            JSONObject o = new JSONObject();
            o.put("ok", true);
            o.put("ts", bestTs);
            o.put("items", new JSONArray(best));
            o.put("child", child);
            o.put("childName", childName(p, child));
            return o.toString();
        } catch (Exception ex) { return err("readNotifs", r); }
    }

    /** The child's photo list (thumbnails only) rides on its device doc, same as the notifications. */
    static String pushGallery(Prefs p, String json) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty()) return err("noFamily", null);
            JSONObject fields = new JSONObject()
                    .put("gallery", str(json == null ? "[]" : json))
                    .put("galleryTs", num(System.currentTimeMillis()));
            r = patchMask(p, "families/" + f + "/devices/" + deviceId(p), fields, "gallery,galleryTs");
            return r.ok() ? ok() : err("pushGallery", r);
        } catch (Exception ex) { return err("pushGallery", r); }
    }

    /** One photo the parent asked for, as base64 JPEG. */
    static String pushPhoto(Prefs p, String id, String b64) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty()) return err("noFamily", null);
            JSONObject fields = new JSONObject()
                    .put("photo", str(b64 == null ? "" : b64))
                    .put("photoId", str(id == null ? "" : id))
                    .put("photoTs", num(System.currentTimeMillis()));
            r = patchMask(p, "families/" + f + "/devices/" + deviceId(p), fields, "photo,photoId,photoTs");
            return r.ok() ? ok() : err("pushPhoto", r);
        } catch (Exception ex) { return err("pushPhoto", r); }
    }

    /** The parent side: the newest gallery list and the newest photo any child phone sent. */
    static String readGallery(Prefs p) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty()) return err("noFamily", null);
            r = read(p, "families/" + f + "/devices");
            if (!r.ok()) return err("readGallery", r);
            JSONArray docs = new JSONObject(r.body).optJSONArray("documents");
            String child = selectedChild(p);
            String list = "[]", photo = "", photoId = "";
            long bestList = -1, bestPhoto = -1;
            if (docs != null) {
                for (int i = 0; i < docs.length(); i++) {
                    JSONObject fl = docs.getJSONObject(i).optJSONObject("fields");
                    if (fl == null || !isChildDoc(fl, child)) continue;
                    long lt = longOf(fl.optJSONObject("galleryTs"));
                    if (fl.optJSONObject("gallery") != null && lt > bestList) {
                        bestList = lt;
                        list = fl.optJSONObject("gallery").optString("stringValue", "[]");
                    }
                    long pt = longOf(fl.optJSONObject("photoTs"));
                    if (fl.optJSONObject("photo") != null && pt > bestPhoto) {
                        bestPhoto = pt;
                        photo = fl.optJSONObject("photo").optString("stringValue", "");
                        photoId = fl.optJSONObject("photoId") == null ? "" : fl.optJSONObject("photoId").optString("stringValue", "");
                    }
                }
            }
            JSONObject o = new JSONObject();
            o.put("ok", true);
            o.put("items", new JSONArray(list));
            o.put("photo", photo);
            o.put("photoId", photoId);
            o.put("photoTs", bestPhoto);
            o.put("child", child);
            o.put("childName", childName(p, child));
            return o.toString();
        } catch (Exception ex) { return err("readGallery", r); }
    }

    /** True when this device document belongs to the child the parent is looking at. */
    private static boolean isChildDoc(JSONObject fields, String childUid) {
        if (childUid == null || childUid.isEmpty()) return true;   // one child, or none: no mixing to prevent
        JSONObject mu = fields.optJSONObject("memberUid");
        return mu != null && childUid.equals(mu.optString("stringValue", ""));
    }

    private static long longOf(JSONObject f) {
        if (f == null) return 0;
        try { return Long.parseLong(f.optString("integerValue", "0")); } catch (Exception e) { return 0; }
    }

    private static JSONObject arr(String csv) {
        JSONArray values = new JSONArray();
        if (csv != null && !csv.isEmpty()) {
            for (String part : csv.split(",")) {
                String v = part.trim();
                if (!v.isEmpty()) values.put(str(v));
            }
        }
        JSONObject a = new JSONObject();
        try { a.put("arrayValue", new JSONObject().put("values", values)); } catch (Exception e) { }
        return a;
    }


    /**
     * The child this parent is looking at, or "" when the family has none.
     *
     * 1.2.1: the screens that read usage, the trail, the calls, the notifications and the gallery
     * each used to pick for themselves - the first child, or the newest device - so in a family
     * with two children one screen could show one child's numbers under another child's name.
     * Everything that is about one child now goes through here: the child the parent picked, and
     * failing that the first approved child, always the same one.
     */
    /** Every approved child in the family, so a screen can say which one it is showing. */
    static String children(Prefs p) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty()) return err("noFamily", null);
            r = read(p, "families/" + f + "/members");
            if (!r.ok()) return err("children", r);
            JSONArray docs = new JSONObject(r.body).optJSONArray("documents");
            JSONArray out = new JSONArray();
            for (int i = 0; docs != null && i < docs.length(); i++) {
                JSONObject d = docs.getJSONObject(i);
                JSONObject fl = d.optJSONObject("fields");
                if (fl == null) continue;
                JSONObject ap = fl.optJSONObject("approved");
                if (ap == null || !ap.optBoolean("booleanValue", false)) continue;
                String rv = fl.optJSONObject("role") == null ? "" : fl.optJSONObject("role").optString("stringValue", "");
                if ("parent".equals(rv)) continue;
                String nm = d.optString("name", "");
                int cut = nm.lastIndexOf('/');
                if (cut <= 0) continue;
                JSONObject o = new JSONObject();
                o.put("uid", nm.substring(cut + 1));
                o.put("name", fl.optJSONObject("name") == null ? "" : fl.optJSONObject("name").optString("stringValue", ""));
                out.put(o);
            }
            return new JSONObject().put("ok", true).put("items", out).put("selected", selectedChild(p)).toString();
        } catch (Exception ex) { return err("children", r); }
    }

    /** Every approved child in the family, so a screen can say which one it is showing. */
    /** The resolved child per family, so one screen does not re-read the roster six times. */
    private static final java.util.HashMap<String, String> SEL_CACHE = new java.util.HashMap<String, String>();

    static void forgetChild() { SEL_CACHE.clear(); }

    static String selectedChild(Prefs p) {
        String famKey = fam(p);
        String hit = SEL_CACHE.get(famKey);
        if (hit != null && !hit.isEmpty()) return hit;
        String sel = p.get("sel_child", "");
        String first = "";
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty()) return "";
            r = read(p, "families/" + f + "/members");
            if (!r.ok()) return "";
            JSONArray docs = new JSONObject(r.body).optJSONArray("documents");
            for (int i = 0; docs != null && i < docs.length(); i++) {
                JSONObject d = docs.getJSONObject(i);
                JSONObject fl = d.optJSONObject("fields");
                if (fl == null) continue;
                JSONObject ap = fl.optJSONObject("approved");
                if (ap == null || !ap.optBoolean("booleanValue", false)) continue;
                String rv = fl.optJSONObject("role") == null ? "" : fl.optJSONObject("role").optString("stringValue", "");
                if ("parent".equals(rv)) continue;
                String nm = d.optString("name", "");
                int cut = nm.lastIndexOf('/');
                if (cut <= 0) continue;
                String uid = nm.substring(cut + 1);
                if (first.isEmpty()) first = uid;
                if (uid.equals(sel)) { SEL_CACHE.put(famKey, uid); return uid; }
            }
            if (!first.isEmpty()) SEL_CACHE.put(famKey, first);
            return first;
        } catch (Exception ex) { return first; }
    }

    /** The name on a member row, for the screens that have to say whose numbers these are. */
    static String childName(Prefs p, String uid) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty() || uid == null || uid.isEmpty()) return "";
            r = read(p, "families/" + f + "/members/" + uid);
            if (!r.ok()) return "";
            JSONObject fl = new JSONObject(r.body).optJSONObject("fields");
            JSONObject nm = fl == null ? null : fl.optJSONObject("name");
            return nm == null ? "" : nm.optString("stringValue", "");
        } catch (Exception ex) { return ""; }
    }

    /** The device document of one child uid, or "" when that child has not sent a fix yet. */
    static String deviceOfChild(Prefs p, String childUid) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty() || childUid == null || childUid.isEmpty()) return "";
            r = read(p, "families/" + f + "/devices");
            if (!r.ok()) return "";
            JSONArray docs = new JSONObject(r.body).optJSONArray("documents");
            for (int i = 0; docs != null && i < docs.length(); i++) {
                JSONObject d = docs.getJSONObject(i);
                JSONObject fl = d.optJSONObject("fields");
                if (fl == null) continue;
                JSONObject mu = fl.optJSONObject("memberUid");
                if (mu == null || !childUid.equals(mu.optString("stringValue", ""))) continue;
                String nm = d.optString("name", "");
                int cut = nm.lastIndexOf('/');
                if (cut > 0) return nm.substring(cut + 1);
            }
            return "";
        } catch (Exception ex) { return ""; }
    }

    /** The first device whose role is child, or "" when there is none. */
    static String firstChildDevice(Prefs p) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty()) return "";
            r = read(p, "families/" + f + "/devices");
            if (!r.ok()) return "";
            JSONArray docs = new JSONObject(r.body).optJSONArray("documents");
            if (docs == null) return "";
            for (int i = 0; i < docs.length(); i++) {
                JSONObject d = docs.getJSONObject(i);
                JSONObject fl = d.optJSONObject("fields");
                if (fl == null) continue;
                String role = fl.optJSONObject("role") == null ? "child" : fl.optJSONObject("role").optString("stringValue", "child");
                if ("parent".equals(role)) continue;
                String name = d.optString("name", "");
                int idx = name.lastIndexOf('/');
                if (idx > 0) return name.substring(idx + 1);
            }
            return "";
        } catch (Exception ex) { return ""; }
    }

    /** The first child in the family (a member whose role is not parent), or "" when there is none. */
    static String firstChild(Prefs p) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty()) return "";
            r = read(p, "families/" + f + "/members");
            if (!r.ok()) return "";
            JSONArray docs = new JSONObject(r.body).optJSONArray("documents");
            if (docs == null) return "";
            for (int i = 0; i < docs.length(); i++) {
                JSONObject d = docs.getJSONObject(i);
                JSONObject fl = d.optJSONObject("fields");
                if (fl == null) continue;
                JSONObject role = fl.optJSONObject("role");
                String rv = role == null ? "" : role.optString("stringValue", "");
                if ("parent".equals(rv)) continue;
                String name = d.optString("name", "");
                int idx = name.lastIndexOf('/');
                if (idx > 0) return name.substring(idx + 1);
            }
            return "";
        } catch (Exception ex) { return ""; }
    }

    /** A Firestore map of integers, for the per-app caps. */
    private static JSONObject mapInts(JSONObject src) {
        JSONObject out = new JSONObject();
        try {
            JSONObject f = new JSONObject();
            java.util.Iterator<String> it = src.keys();
            while (it.hasNext()) {
                String k = it.next();
                int v = src.optInt(k, 0);
                if (v > 0) f.put(k, num(v));
            }
            out.put("mapValue", new JSONObject().put("fields", f));
        } catch (Exception e) { }
        return out;
    }

    /** Where this phone keeps the caps it set for one child device. */
    private static String capsKey(String deviceId) {
        return "app_limits_" + (deviceId == null || deviceId.isEmpty() ? "-" : deviceId);
    }

    /** The caps this phone holds for a child device. */
    static JSONObject localCaps(Prefs p, String deviceId) {
        try { return new JSONObject(p.get(capsKey(deviceId), "{}")); }
        catch (Exception e) { return new JSONObject(); }
    }

    /** Reads the caps that are actually on the child's settings doc. */
    static String readAppLimits(Prefs p) {
        Net.Res r = null;
        try {
            String f = fam(p);
            if (f.isEmpty()) return err("noFamily", null);
            String dev = deviceOfChild(p, selectedChild(p));
            if (dev.isEmpty()) return err("noChild", null);
            r = read(p, "families/" + f + "/settings/" + dev);
            JSONObject caps = new JSONObject();
            if (r.ok()) {
                JSONObject fl = new JSONObject(r.body).optJSONObject("fields");
                JSONObject m = fl == null || fl.optJSONObject("appLimits") == null
                        ? null : fl.optJSONObject("appLimits").optJSONObject("mapValue");
                JSONObject mf = m == null ? null : m.optJSONObject("fields");
                if (mf != null) {
                    java.util.Iterator<String> it = mf.keys();
                    while (it.hasNext()) {
                        String k = it.next();
                        caps.put(k, longOf(mf.optJSONObject(k)));
                    }
                }
            }
            // a cap the parent just set on this phone wins over the older copy on the server
            JSONObject loc = localCaps(p, dev);
            java.util.Iterator<String> it2 = loc.keys();
            while (it2.hasNext()) {
                String k = it2.next();
                if (!caps.has(k)) caps.put(k, loc.optLong(k));
            }
            return new JSONObject().put("ok", true).put("device", dev).put("limits", caps)
                    .put("childName", childName(p, selectedChild(p))).toString();
        } catch (Exception ex) { return err("readAppLimits", r); }
    }

    /** Writes the parent's switches and blocking rules to one child's settings doc. */
    static String pushSwitches(Prefs p, String childUid) {
        try {
            if (childUid == null || childUid.isEmpty()) childUid = firstChildDevice(p);
            if (childUid.isEmpty()) return err("noChild", null);
            int start = 22, end = 7;
            try { start = Integer.parseInt(p.get("win_start", "22")); } catch (Exception e) { }
            try { end = Integer.parseInt(p.get("win_end", "7")); } catch (Exception e) { }
            JSONObject fields = new JSONObject()
                    .put("location", bool(p.sw("location", true)))
                    .put("notif", bool(p.sw("notif", false)))
                    .put("gallery", bool(p.sw("gallery", false)))
                    .put("history", bool(p.sw("history", true)))
                    .put("zones", bool(p.sw("zones", true)))
                    .put("gpsalert", bool(p.sw("gpsalert", true)))
                    .put("netalert", bool(p.sw("netalert", true)))
                    .put("weekly", bool(p.sw("weekly", true)))
                    .put("appblock", bool(p.sw("appblock", true)))
                    .put("limit", bool(p.sw("limit", false)))
                    .put("limitMin", num(intOf(p.get("limit_min", "120"))))
                    .put("installBlock", bool(p.sw("installblock", false)))
                    .put("netpause", bool(p.sw("netpause", false)))
                    .put("skin", str(p.get("skin", "shield")))
                    .put("calls", bool(p.sw("calls", false)))
                    .put("sms", bool(p.sw("sms", false)))
                    .put("retentionDays", num(intOf(p.get("retention_days", "7"))))
                    .put("schoolOn", bool(p.sw("school", false)))
                    .put("schoolStart", num(intOf(p.get("school_start", "8"))))
                    .put("schoolEnd", num(intOf(p.get("school_end", "14"))))
                    .put("schoolDays", str(p.get("school_days", "0,1,2,3,4")))
                    .put("skinName", str(p.get("skin_name", "")))
                    .put("dnsfilter", bool(p.sw("dnsfilter", false)))
                    .put("chat", bool(p.sw("chat", true)))
                    .put("bedtime", bool(p.sw("bedtime", false)))
                    .put("winStart", num(start))
                    .put("winEnd", num(end))
                    .put("hide", bool(p.sw("hide", false)))
                    .put("admin", bool(p.sw("admin", false)))
                    .put("blocked", arr(p.get("block_list", "")))
                    .put("allow", arr(p.get("allow_list", "")))
                    .put("applimits", bool(p.sw("applimits", false)));
            JSONObject caps = localCaps(p, childUid);
            if (caps.length() > 0) fields.put("appLimits", mapInts(caps));
            return writeSettings(p, childUid, fields);
        } catch (Exception e) { return err("pushSwitches", null); }
    }

    // ---------- the bridge entry point ----------
    /** Runs one action named by the web UI; always returns JSON. Blocking: call off the UI thread. */
    static String run(Context c, String action, String argJson) {
        Prefs p = new Prefs(c);
        JSONObject a = new JSONObject();
        try { if (argJson != null && !argJson.isEmpty()) a = new JSONObject(argJson); } catch (Exception e) { }
        try {
            if ("signin".equals(action)) return signIn(p);
            if ("create".equals(action)) return createFamily(p, a.optString("name", ""), a.optString("code", ""));
            if ("join".equals(action)) return joinFamily(p, a.optString("fam", ""), a.optString("code", ""), a.optString("name", ""));
            if ("device".equals(action)) return pushFix(p, a.optDouble("lat", 0), a.optDouble("lon", 0), a.optDouble("acc", 0), a.optInt("battery", 0), a.optString("model", ""));
            if ("devices".equals(action)) return readDevices(p);
            if ("send".equals(action)) return sendMessage(p, a.optString("text", ""));
            if ("sendVoice".equals(action)) return sendVoice(p, a);
            if ("voice".equals(action)) return readVoice(p, a.optString("id", ""));
            if ("messages".equals(action)) return readMessages(p);
            if ("settings".equals(action)) return readSettings(p);
            if ("members".equals(action)) return readMembers(p);
            if ("alert".equals(action)) return sendAlert(p, a.optString("kind", ""), a.optString("text", ""));
            if ("pushSwitches".equals(action)) return pushSwitches(p, a.optString("child", ""));
            if ("pullSettings".equals(action)) return pullSettings(p);
            if ("usage".equals(action)) return UsageWatch.summary(c).toString();
            if ("notifs".equals(action)) return readNotifs(p);
            if ("history".equals(action)) return readHistory(p);
            if ("usageChild".equals(action)) return readUsage(p);
            if ("comms".equals(action)) return readComms(p);
            if ("joinState".equals(action)) return joinState(p);
            if ("children".equals(action)) return children(p);
            if ("selectChild".equals(action)) { p.put("sel_child", a.optString("uid", "")); forgetChild(); return ok(); }
            if ("setMemberRole".equals(action)) return setMemberRole(p, a.optString("uid", ""), a.optString("role", "child"));
            if ("approveMember".equals(action)) return approveMember(p, a.optString("uid", ""), a.optBoolean("on", true));
            if ("removeMember".equals(action)) return removeMember(p, a.optString("uid", ""));
            if ("setController".equals(action)) return setController(p, a.optString("uid", ""), a.optBoolean("on", false));
            if ("setDeviceRole".equals(action)) return setDeviceRole(p, a.optString("device", ""), a.optString("role", "child"));
            if ("alerts".equals(action)) return readAlerts(p);
            if ("gallery".equals(action)) return readGallery(p);
            if ("pushGallery".equals(action)) return pushGallery(p, a.optString("items", "[]"));
            if ("pushPhoto".equals(action)) return pushPhoto(p, a.optString("id", ""), a.optString("photo", ""));
            if ("pushNotifs".equals(action)) return pushNotifs(p, a.optString("items", "[]"));
            if ("appLimits".equals(action)) return readAppLimits(p);
            if ("setAppLimit".equals(action)) {
                String dev = deviceOfChild(p, selectedChild(p));
                if (dev.isEmpty()) return err("noChild", null);
                JSONObject caps = localCaps(p, dev);
                String pkg = a.optString("pkg", "");
                int min = a.optInt("min", 0);
                if (!pkg.isEmpty()) {
                    if (min > 0) caps.put(pkg, min); else caps.remove(pkg);
                }
                p.put(capsKey(dev), caps.toString());
                JSONObject o = new JSONObject();
                o.put("ok", true);
                o.put("limits", caps);
                return o.toString();
            }
            if ("pushAppLimits".equals(action)) {
                String dev = deviceOfChild(p, selectedChild(p));
                if (dev.isEmpty()) return err("noChild", null);
                JSONObject caps = localCaps(p, dev);
                JSONObject f = new JSONObject().put("appLimits", mapInts(caps));
                return writeSettings(p, dev, f);
            }
            if ("blockList".equals(action)) {
                p.put("block_list", a.optString("list", ""));
                p.put("win_start", String.valueOf(a.optInt("start", 22)));
                p.put("win_end", String.valueOf(a.optInt("end", 7)));
                return ok();
            }
            if ("state".equals(action)) {
                JSONObject o = new JSONObject();
                o.put("ok", true);
                o.put("uid", uid(p));
                o.put("fam", fam(p));
                // the pairing code is the parent's key; a child phone never shows it again
                o.put("code", "child".equals(p.role()) ? "" : code(p));
                o.put("device", deviceId(p));
                o.put("signedIn", !uid(p).isEmpty());
                return o.toString();
            }
            if ("reset".equals(action)) {
                p.put("uid", ""); p.put("token", ""); p.put("refresh", ""); p.put("fam", ""); p.put("code", "");
                return ok();
            }
            return "{\"ok\":false,\"error\":\"unknownAction\"}";
        } catch (Exception e) {
            return err("exception", null);
        }
    }
}
