package com.alii.tvbrowser;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/**
 * Version 1.4 additions to the phone's web server:
 *  /later...       the Watch later list (links saved on the phone, played on the TV)
 *  /fetch?url=     a relay for the TV apps' data sources, for sites whose HTTPS the TV's old browser can't open
 *  /screentime...  the TV screen-time limits (see ScreenTime)
 */
final class Extras {
    private Extras() { }

    static final class Resp {
        final String status, type; final byte[] body;
        Resp(String status, String type, byte[] body) { this.status = status; this.type = type; this.body = body; }
    }

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("extras", Context.MODE_PRIVATE); }

    static Resp json(Object o) {
        try { return new Resp("200 OK", "application/json; charset=utf-8", o.toString().getBytes("UTF-8")); }
        catch (Exception e) { return new Resp("500 Error", "text/plain", new byte[0]); }
    }

    /** Returns null when the path is not one of ours. */
    static Resp route(Context c, String path, Map<String, String> q) {
        try {
            if (path.equals("/later")) return json(later(c));
            if (path.equals("/later/add")) { addLater(c, q.get("url"), q.get("title")); return json(later(c)); }
            if (path.equals("/later/remove")) { removeLater(c, q.get("url")); return json(later(c)); }
            if (path.equals("/later/pos")) { laterPos(c, q.get("url"), num(q.get("pos")), num(q.get("dur"))); return json(new JSONObject().put("ok", true)); }
            if (path.equals("/fetch")) return fetch(q.get("url"));
            if (path.startsWith("/screentime")) return ScreenTime.route(c, path, q);
        } catch (Exception e) {
            return new Resp("500 Error", "text/plain; charset=utf-8", String.valueOf(e).getBytes());
        }
        return null;
    }

    static int num(String s) { try { return (int) Math.round(Double.parseDouble(s)); } catch (Exception e) { return 0; } }

    // ---------- Watch later ----------

    static synchronized JSONArray later(Context c) {
        try { return new JSONArray(prefs(c).getString("later", "[]")); } catch (Exception e) { return new JSONArray(); }
    }

    private static void saveLater(Context c, JSONArray a) { prefs(c).edit().putString("later", a.toString()).apply(); }

    static synchronized boolean addLater(Context c, String url, String title) {
        if (url == null || !url.matches("(?i)^https?://\\S+$") || url.length() > 2000) return false;
        try {
            JSONArray old = later(c), a = new JSONArray();
            JSONObject it = new JSONObject().put("url", url).put("title", title == null || title.trim().isEmpty() ? url : title.trim())
                    .put("t", System.currentTimeMillis()).put("pos", 0).put("dur", 0);
            a.put(it);
            for (int i = 0; i < old.length() && a.length() < 200; i++) {
                JSONObject o = old.getJSONObject(i);
                if (!url.equals(o.optString("url"))) a.put(o);
            }
            saveLater(c, a);
            return true;
        } catch (Exception e) { return false; }
    }

    static synchronized void removeLater(Context c, String url) {
        if (url == null) return;
        try {
            JSONArray old = later(c), a = new JSONArray();
            for (int i = 0; i < old.length(); i++) if (!url.equals(old.getJSONObject(i).optString("url"))) a.put(old.get(i));
            saveLater(c, a);
        } catch (Exception ignored) { }
    }

    /** The TV's Player reports where it stopped, so the video resumes there next time. */
    static synchronized void laterPos(Context c, String url, int pos, int dur) {
        if (url == null) return;
        try {
            JSONArray a = later(c);
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.getJSONObject(i);
                if (url.equals(o.optString("url"))) { o.put("pos", Math.max(0, pos)).put("dur", Math.max(0, dur)); saveLater(c, a); return; }
            }
        } catch (Exception ignored) { }
    }

    // ---------- data relay ----------

    private static final Set<String> HOSTS = new HashSet<>(Arrays.asList(
            "api.open-meteo.com", "air-quality-api.open-meteo.com", "earthquake.usgs.gov",
            "open.er-api.com", "feeds.bbci.co.uk"));

    static Resp fetch(String url) throws Exception {
        URL u;
        try { u = new URL(url); } catch (Exception e) { return new Resp("400 Bad Request", "text/plain", "bad url".getBytes()); }
        String proto = u.getProtocol();
        if (!(proto.equals("https") || proto.equals("http")) || !HOSTS.contains(u.getHost().toLowerCase())) {
            return new Resp("403 Forbidden", "text/plain", "This relay only fetches the TV apps' data sources.".getBytes());
        }
        HttpURLConnection h = (HttpURLConnection) u.openConnection();
        h.setConnectTimeout(12000);
        h.setReadTimeout(15000);
        h.setInstanceFollowRedirects(true);
        h.setRequestProperty("User-Agent", "4lii-tv-relay/1.4");
        int code = h.getResponseCode();
        InputStream in = code < 400 ? h.getInputStream() : h.getErrorStream();
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        if (in != null) {
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) > 0) {
                b.write(buf, 0, n);
                if (b.size() > 4 * 1024 * 1024) break;      // the feeds are small; stop anything unexpected
            }
            in.close();
        }
        String type = h.getContentType();
        h.disconnect();
        return new Resp(code + " Relayed", type == null ? "application/octet-stream" : type, b.toByteArray());
    }
}
