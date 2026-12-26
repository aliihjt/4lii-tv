package com.alii.tvbrowser;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.SystemClock;
import android.util.Base64;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.security.SecureRandom;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import java.util.Map;

/**
 * TV screen time. Once a minute the phone asks the TV (over LG's own remote-control connection, port 3000)
 * which app is in front. Every minute the TV answers counts as a minute watched. Before the daily limit the
 * TV shows a warning, and at the limit, or at bedtime, the phone turns the TV off.
 * The TV must allow this phone once: a question appears on the TV the first time; press OK there.
 */
final class ScreenTime {
    private ScreenTime() { }

    private static volatile boolean running;
    private static volatile String state = "Starting";
    private static volatile String app = "";
    private static long graceUntil = 0;
    private static long lastCount = 0;
    private static int badPins = 0;
    private static long lockedUntil = 0;
    private static Context ctx;

    static SharedPreferences p() { return Extras.prefs(ctx); }

    static synchronized void start(Context c) {
        ctx = c.getApplicationContext();
        if (running) return;
        running = true;
        new Thread(new Runnable() { @Override public void run() { loop(); } }, "screentime").start();
    }

    static void stop() { running = false; }

    // ---------- the minute loop ----------

    private static void loop() {
        Tv tv = null;
        while (running) {
            long started = SystemClock.elapsedRealtime();
            if (!p().getBoolean("st.on", false)) {
                state = "Off";
                if (tv != null) { tv.close(); tv = null; }
                SystemClock.sleep(15000);
                continue;
            }
            try {
                if (tv == null) { tv = new Tv(p().getString("st.tv", "10.5.0.163")); tv.open(); started = SystemClock.elapsedRealtime(); }
                JSONObject r = tv.request("ssap://com.webos.applicationManager/getForegroundAppInfo", null);
                app = r.optString("appId", "");
                state = "TV on";
                if (lastCount == 0 || started - lastCount >= 45000) { count(app); lastCount = started; }
                enforce(tv);
            } catch (Exception e) {
                if (tv != null) { tv.close(); tv = null; }
                if (!state.startsWith("Waiting") && !state.startsWith("The TV did not")) state = "TV off or not reachable";
                app = "";
                graceUntil = 0;
            }
            long wait = 60000 - (SystemClock.elapsedRealtime() - started);
            if (wait > 0) SystemClock.sleep(wait);
        }
        if (tv != null) tv.close();
    }

    static String day(Date d) { return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(d); }

    private static synchronized void count(String appId) {
        String d = day(new Date());
        SharedPreferences.Editor e = p().edit();
        e.putInt("st.m." + d, p().getInt("st.m." + d, 0) + 1);
        try {
            JSONObject apps = new JSONObject(p().getString("st.a." + d, "{}"));
            String k = appId == null || appId.isEmpty() ? "other" : appId;
            apps.put(k, apps.optInt(k, 0) + 1);
            e.putString("st.a." + d, apps.toString());
        } catch (Exception ignored) { }
        // keep five weeks
        Calendar old = Calendar.getInstance();
        old.add(Calendar.DAY_OF_MONTH, -35);
        String cut = day(old.getTime());
        for (String k : p().getAll().keySet()) {
            if ((k.startsWith("st.m.") || k.startsWith("st.a.") || k.startsWith("st.x.") || k.startsWith("st.w.")) && k.substring(5).compareTo(cut) < 0) e.remove(k);
        }
        e.apply();
    }

    static boolean weekend(Calendar c) {
        int wd = c.get(Calendar.DAY_OF_WEEK);
        String w = p().getString("st.weekend", "thu-fri");
        if (w.equals("fri")) return wd == Calendar.FRIDAY;
        if (w.equals("sat-sun")) return wd == Calendar.SATURDAY || wd == Calendar.SUNDAY;
        return wd == Calendar.THURSDAY || wd == Calendar.FRIDAY;
    }

    static int limitToday() {
        Calendar c = Calendar.getInstance();
        int base = weekend(c) ? p().getInt("st.we", 240) : p().getInt("st.wd", 180);
        if (base <= 0) return 0;                                    // no limit that day
        return base + p().getInt("st.x." + day(c.getTime()), 0);
    }

    static boolean bedtime() {
        int from = p().getInt("st.bf", -1), to = p().getInt("st.bt", -1);
        if (from < 0 || to < 0 || from == to) return false;
        Calendar c = Calendar.getInstance();
        int now = c.get(Calendar.HOUR_OF_DAY) * 60 + c.get(Calendar.MINUTE);
        return from < to ? now >= from && now < to : now >= from || now < to;
    }

    private static void enforce(Tv tv) throws Exception {
        String d = day(new Date());
        int used = p().getInt("st.m." + d, 0), limit = limitToday();
        boolean over = (limit > 0 && used >= limit) || bedtime();
        if (!over) {
            graceUntil = 0;
            if (limit > 0) {
                int left = limit - used;
                String warned = p().getString("st.w." + d, "");
                for (int w : new int[] { 10, 1 }) {
                    if (left <= w && !warned.contains("[" + w + "]")) {
                        toast(tv, left == 1 ? "1 minute of TV time left today." : left + " minutes of TV time left today.");
                        warned = warned + "[" + w + "]" + (left <= 1 ? "[1]" : "");
                        p().edit().putString("st.w." + d, warned).apply();
                        break;
                    }
                }
            }
            return;
        }
        long now = SystemClock.elapsedRealtime();
        if (graceUntil == 0) {
            graceUntil = now + 60000;
            toast(tv, bedtime() ? "It's bedtime. The TV turns off in 1 minute." : "TV time is over for today. The TV turns off in 1 minute.");
        } else if (now >= graceUntil) {
            graceUntil = 0;
            tv.request("ssap://system/turnOff", null);
        }
    }

    private static void toast(Tv tv, String msg) {
        try { tv.request("ssap://system.notifications/createToast", new JSONObject().put("message", msg)); } catch (Exception ignored) { }
    }

    // ---------- web endpoints for the TV's Screen Time app ----------

    static Extras.Resp route(Context c, String path, Map<String, String> q) throws Exception {
        if (ctx == null) ctx = c.getApplicationContext();
        if (path.equals("/screentime")) return Extras.json(status());
        boolean pinSet = !p().getString("st.pin", "").isEmpty();
        if (pinSet) {
            long now = System.currentTimeMillis();
            if (now < lockedUntil) return Extras.json(new JSONObject().put("ok", false).put("error", "Too many wrong PINs. Try again in 5 minutes."));
            if (!p().getString("st.pin", "").equals(q.get("pin"))) {
                if (++badPins >= 5) { badPins = 0; lockedUntil = now + 5 * 60000; }
                return Extras.json(new JSONObject().put("ok", false).put("error", "Wrong PIN"));
            }
            badPins = 0;
        }
        SharedPreferences.Editor e = p().edit();
        if (path.equals("/screentime/set")) {
            if (q.containsKey("on")) e.putBoolean("st.on", "1".equals(q.get("on")));
            if (q.containsKey("wd")) e.putInt("st.wd", clamp(Extras.num(q.get("wd")), 0, 1440));
            if (q.containsKey("we")) e.putInt("st.we", clamp(Extras.num(q.get("we")), 0, 1440));
            if (q.containsKey("weekend") && q.get("weekend").matches("fri|thu-fri|sat-sun")) e.putString("st.weekend", q.get("weekend"));
            if (q.containsKey("bf")) e.putInt("st.bf", clamp(Extras.num(q.get("bf")), -1, 1439));
            if (q.containsKey("bt")) e.putInt("st.bt", clamp(Extras.num(q.get("bt")), -1, 1439));
            if (q.containsKey("tv") && q.get("tv").matches("\\d{1,3}(\\.\\d{1,3}){3}")) e.putString("st.tv", q.get("tv"));
            if (q.containsKey("newpin")) {
                String np = q.get("newpin");
                if (!np.matches("\\d{0,8}")) return Extras.json(new JSONObject().put("ok", false).put("error", "The PIN must be up to 8 digits"));
                e.putString("st.pin", np);
            }
        } else if (path.equals("/screentime/extra")) {
            // "Add 30 minutes" means 30 more minutes from now, even if the limit was already passed.
            String d = day(new Date()), k = "st.x." + d;
            int extra = p().getInt(k, 0), used = p().getInt("st.m." + d, 0), limit = limitToday(), add = clamp(Extras.num(q.get("min")), 0, 600);
            if (limit > 0 && used > limit) extra += used - limit;
            e.putInt(k, clamp(extra + add, 0, 1440));
            e.remove("st.w." + d);
            graceUntil = 0;
        } else {
            return null;
        }
        e.apply();
        return Extras.json(status().put("ok", true));
    }

    static int clamp(int v, int lo, int hi) { return Math.max(lo, Math.min(hi, v)); }

    static JSONObject status() throws Exception {
        String d = day(new Date());
        JSONObject j = new JSONObject();
        j.put("on", p().getBoolean("st.on", false)).put("state", state).put("app", app)
                .put("used", p().getInt("st.m." + d, 0)).put("limit", limitToday())
                .put("extra", p().getInt("st.x." + d, 0)).put("bedtime", bedtime())
                .put("wd", p().getInt("st.wd", 180)).put("we", p().getInt("st.we", 240))
                .put("weekend", p().getString("st.weekend", "thu-fri"))
                .put("bf", p().getInt("st.bf", -1)).put("bt", p().getInt("st.bt", -1))
                .put("tv", p().getString("st.tv", "10.5.0.163"))
                .put("pinSet", !p().getString("st.pin", "").isEmpty())
                .put("paired", !p().getString("st.key", "").isEmpty());
        JSONArray days = new JSONArray();
        Calendar c = Calendar.getInstance();
        for (int i = 0; i < 14; i++) {
            String k = day(c.getTime());
            days.put(new JSONObject().put("d", k).put("m", p().getInt("st.m." + k, 0)));
            c.add(Calendar.DAY_OF_MONTH, -1);
        }
        j.put("days", days);
        j.put("apps", new JSONObject(p().getString("st.a." + d, "{}")));
        return j;
    }

    // ---------- a minimal WebSocket client for the TV ----------

    private static final class Tv {
        private final String ip;
        private Socket s;
        private InputStream in;
        private OutputStream out;
        private int ids;
        private final SecureRandom rnd = new SecureRandom();

        Tv(String ip) { this.ip = ip; }

        void open() throws Exception {
            s = new Socket();
            s.connect(new InetSocketAddress(ip, 3000), 4000);
            s.setSoTimeout(15000);
            in = s.getInputStream();
            out = s.getOutputStream();
            byte[] k = new byte[16];
            rnd.nextBytes(k);
            String req = "GET / HTTP/1.1\r\nHost: " + ip + ":3000\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                    + "Sec-WebSocket-Key: " + Base64.encodeToString(k, Base64.NO_WRAP) + "\r\nSec-WebSocket-Version: 13\r\n\r\n";
            out.write(req.getBytes("UTF-8"));
            out.flush();
            String head = readHead();
            if (!head.startsWith("HTTP/1.1 101")) throw new Exception("no websocket");
            register();
        }

        private String readHead() throws Exception {
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            int n = 0, c;
            while ((c = in.read()) >= 0) {
                b.write(c);
                n = (c == '\r' || c == '\n') ? n + 1 : 0;
                if (n == 4 || b.size() > 8192) break;
            }
            return b.toString("UTF-8");
        }

        private void register() throws Exception {
            JSONObject pairing;
            InputStream a = ctx.getAssets().open("pairing.json");
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = a.read(buf)) > 0) b.write(buf, 0, n);
            a.close();
            pairing = new JSONObject(b.toString("UTF-8"));
            String key = p().getString("st.key", "");
            if (!key.isEmpty()) pairing.put("client-key", key);
            sendText(new JSONObject().put("type", "register").put("id", "reg").put("payload", pairing).toString());
            long until = SystemClock.elapsedRealtime() + 90000;   // time for someone to press OK on the TV
            while (SystemClock.elapsedRealtime() < until) {
                JSONObject m;
                try { m = new JSONObject(readMessage()); } catch (java.net.SocketTimeoutException t) { continue; }
                if (!"reg".equals(m.optString("id"))) continue;
                if ("registered".equals(m.optString("type"))) {
                    String ck = m.optJSONObject("payload") != null ? m.optJSONObject("payload").optString("client-key", "") : "";
                    if (!ck.isEmpty()) p().edit().putString("st.key", ck).apply();
                    return;
                }
                if ("error".equals(m.optString("type"))) { state = "The TV did not allow this phone"; throw new Exception("denied"); }
                if (m.optJSONObject("payload") != null && m.optJSONObject("payload").has("pairingType")) state = "Waiting: press OK on the TV to allow this phone";
            }
            throw new Exception("not allowed in time");
        }

        JSONObject request(String uri, JSONObject payload) throws Exception {
            String id = "q" + (++ids);
            JSONObject m = new JSONObject().put("type", "request").put("id", id).put("uri", uri);
            if (payload != null) m.put("payload", payload);
            sendText(m.toString());
            while (true) {
                JSONObject r = new JSONObject(readMessage());
                if (!id.equals(r.optString("id"))) continue;
                if ("error".equals(r.optString("type"))) throw new Exception(r.optString("error"));
                JSONObject pl = r.optJSONObject("payload");
                return pl == null ? new JSONObject() : pl;
            }
        }

        private void sendFrame(int opcode, byte[] data) throws Exception {
            ByteArrayOutputStream f = new ByteArrayOutputStream();
            f.write(0x80 | opcode);
            int len = data.length;
            if (len < 126) f.write(0x80 | len);
            else if (len < 65536) { f.write(0x80 | 126); f.write(len >> 8); f.write(len & 255); }
            else { f.write(0x80 | 127); for (int i = 7; i >= 0; i--) f.write(i >= 4 ? 0 : (len >> (8 * i)) & 255); }
            byte[] mask = new byte[4];
            rnd.nextBytes(mask);
            f.write(mask);
            for (int i = 0; i < len; i++) f.write(data[i] ^ mask[i & 3]);
            synchronized (this) { out.write(f.toByteArray()); out.flush(); }
        }

        private void sendText(String t) throws Exception { sendFrame(1, t.getBytes("UTF-8")); }

        private int read1() throws Exception { int c = in.read(); if (c < 0) throw new Exception("closed"); return c; }

        String readMessage() throws Exception {
            ByteArrayOutputStream msg = new ByteArrayOutputStream();
            while (true) {
                int b0 = read1(), b1 = read1();
                int op = b0 & 15;
                long len = b1 & 127;
                if (len == 126) len = (read1() << 8) | read1();
                else if (len == 127) { len = 0; for (int i = 0; i < 8; i++) len = (len << 8) | read1(); }
                if (len > 8 * 1024 * 1024) throw new Exception("frame too big");
                byte[] mask = (b1 & 128) != 0 ? new byte[] { (byte) read1(), (byte) read1(), (byte) read1(), (byte) read1() } : null;
                byte[] data = new byte[(int) len];
                int got = 0;
                while (got < len) { int n = in.read(data, got, (int) len - got); if (n < 0) throw new Exception("closed"); got += n; }
                if (mask != null) for (int i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
                if (op == 8) throw new Exception("closed by TV");
                if (op == 9) { sendFrame(10, data); continue; }
                if (op == 10) continue;
                msg.write(data);
                if ((b0 & 0x80) != 0) return msg.toString("UTF-8");
            }
        }

        void close() { try { if (s != null) s.close(); } catch (Exception ignored) { } }
    }

    static String summary() {
        try {
            JSONObject j = status();
            if (!j.getBoolean("on")) return "off";
            int lim = j.getInt("limit");
            return j.getInt("used") + " min today" + (lim > 0 ? " of " + lim : "") + " · " + state;
        } catch (Exception e) { return state; }
    }
}
