package com.aman.elaila;

import android.content.Context;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.provider.MediaStore;
import android.util.Base64;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;

/**
 * The child's photos, and only with two yeses: the child's own consent switch (consent_gallery)
 * and the parent's switch (gallery). Either one off and nothing is listed or sent.
 * Thumbnails are small; a full photo is only sent when the parent asks for that one photo.
 */
public final class Gallery {
    static final int LIST_MAX = 24;
    private Gallery() { }

    static boolean allowed(Context c) {
        Prefs p = new Prefs(c);
        return p.sw("consent_gallery", false) && p.sw("gallery", false);
    }

    static JSONArray list(Context c) {
        JSONArray out = new JSONArray();
        if (!allowed(c)) return out;
        Cursor cur = null;
        try {
            String[] cols = {
                    MediaStore.Images.Media._ID,
                    MediaStore.Images.Media.DISPLAY_NAME,
                    MediaStore.Images.Media.DATE_ADDED,
                    MediaStore.Images.Media.SIZE};
            cur = c.getContentResolver().query(MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                    cols, null, null, MediaStore.Images.Media.DATE_ADDED + " DESC");
            if (cur == null) return out;
            while (cur.moveToNext() && out.length() < LIST_MAX) {
                long id = cur.getLong(0);
                JSONObject o = new JSONObject();
                o.put("id", String.valueOf(id));
                o.put("name", cur.getString(1));
                o.put("ts", cur.getLong(2) * 1000L);
                o.put("size", cur.getLong(3));
                String th = encode(c, uri(String.valueOf(id)), 200, 60);
                if (th != null) o.put("thumb", th);
                out.put(o);
            }
        } catch (Throwable t) { }
        finally { try { if (cur != null) cur.close(); } catch (Throwable t) { } }
        return out;
    }

    /** One photo at a size that fits a document: about 1000px, JPEG q72. */
    static String photo(Context c, String id) {
        if (!allowed(c) || id == null || id.isEmpty()) return "";
        String s = encode(c, uri(id), 1000, 72);
        return s == null ? "" : s;
    }

    private static Uri uri(String id) {
        return Uri.withAppendedPath(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id);
    }

    private static String encode(Context c, Uri u, int max, int q) {
        InputStream in = null;
        try {
            BitmapFactory.Options probe = new BitmapFactory.Options();
            probe.inJustDecodeBounds = true;
            in = c.getContentResolver().openInputStream(u);
            BitmapFactory.decodeStream(in, null, probe);
            try { in.close(); } catch (Throwable t) { }
            in = null;
            int big = Math.max(probe.outWidth, probe.outHeight);
            int scale = 1;
            while (big / scale > max * 2) scale *= 2;
            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inSampleSize = scale;
            in = c.getContentResolver().openInputStream(u);
            Bitmap bm = BitmapFactory.decodeStream(in, null, opts);
            if (bm == null) return null;
            int w = bm.getWidth(), h = bm.getHeight();
            float f = (float) max / Math.max(w, h);
            if (f < 1f) bm = Bitmap.createScaledBitmap(bm, Math.round(w * f), Math.round(h * f), true);
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            bm.compress(Bitmap.CompressFormat.JPEG, q, bo);
            return Base64.encodeToString(bo.toByteArray(), Base64.NO_WRAP);
        } catch (Throwable t) { return null; }
        finally { try { if (in != null) in.close(); } catch (Throwable t) { } }
    }
}
