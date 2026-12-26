package com.alii.tvbrowser;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Presentation;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioRecord;
import android.media.Image;
import android.media.ImageReader;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.nio.ByteBuffer;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The whole server. The browser draws on an invisible screen of its own (a private virtual display),
 * not on the phone's screen, so the phone can stay locked and idle. Its picture and sound go to the
 * TV over port 8080, and the TV's clicks and typing come back as /input requests.
 *
 * The picture needs no permission. Sound needs Android's screen-capture permission (only the app's
 * own sound is recorded); without it the browser still works, silently.
 */
public class CaptureService extends Service {
    static volatile CaptureService instance;
    static volatile boolean audioOk;
    static volatile String audioNote = "off: tap \"Turn on sound\"", url = "", title = "";

    static final int PORT = 8080, W = 1280, H = 720, DPI = 200, MIN_FRAME_MS = 110, RATE = 44100;
    private static final Object frameLock = new Object();
    private static byte[] frame;
    private static int seq;

    private final Handler main = new Handler(Looper.getMainLooper());
    private SharedPreferences prefs;
    private VirtualDisplay display;
    private ImageReader reader;
    private Presentation presentation;
    private FrameLayout root;
    private WebView web;
    private View fullscreenView;
    private WebChromeClient chrome;
    private HandlerThread thread;
    private Handler handler;
    private MediaProjection projection;
    private AudioRecord rec;
    private ServerSocket server;
    private volatile boolean stopping;
    private PowerManager.WakeLock wake, screenWake;
    private WifiManager.WifiLock wifi;
    private final CopyOnWriteArrayList<BlockingQueue<byte[]>> listeners = new CopyOnWriteArrayList<>();

    private Bitmap raw, out;
    private final ByteArrayOutputStream jpeg = new ByteArrayOutputStream(200000);
    private final Paint paint = new Paint(Paint.FILTER_BITMAP_FLAG);
    private long lastEncode;
    private boolean pending;

    static void start(Context c, Intent extra) {
        Intent s = new Intent(c, CaptureService.class);
        if (extra != null) s.putExtras(extra);
        try {
            Context.class.getMethod("startForegroundService", Intent.class).invoke(c, s);
        } catch (Exception e) {
            c.startService(s);
        }
    }

    @Override
    public IBinder onBind(Intent i) { return null; }

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
        prefs = getSharedPreferences("browser", MODE_PRIVATE);
        startForeground(1, notification());
        allowCaptureOfOwnSound();

        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        wake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "tvbrowser:server");
        wake.acquire();
        WifiManager wm = (WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE);
        wifi = wm.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "tvbrowser:wifi");
        wifi.acquire();
        applyScreenSetting();

        thread = new HandlerThread("frames");
        thread.start();
        handler = new Handler(thread.getLooper());
        startBrowser();
        startServer();
        ScreenTime.start(this);
        Ui.refresh();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int id) {
        if (intent != null && intent.hasExtra("data") && projection == null) {
            Intent data = intent.getParcelableExtra("data");
            MediaProjectionManager mpm = (MediaProjectionManager) getSystemService(Context.MEDIA_PROJECTION_SERVICE);
            try { projection = mpm.getMediaProjection(intent.getIntExtra("code", 0), data); } catch (Exception e) { projection = null; }
            if (projection != null) {
                projection.registerCallback(new MediaProjection.Callback() {
                    @Override
                    public void onStop() { stopAudio("off: Android stopped it. Tap \"Turn on sound\""); projection = null; }
                }, main);
                startAudio();
            }
            updateNotification();
            Ui.refresh();
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        stopping = true;
        instance = null;
        ScreenTime.stop();
        try { if (server != null) server.close(); } catch (Exception ignored) { }
        stopAudio("off");
        if (projection != null) projection.stop();
        if (presentation != null) presentation.dismiss();
        if (web != null) web.destroy();
        if (display != null) display.release();
        if (reader != null) reader.close();
        if (thread != null) thread.quitSafely();
        if (wake != null && wake.isHeld()) wake.release();
        if (screenWake != null && screenWake.isHeld()) screenWake.release();
        if (wifi != null && wifi.isHeld()) wifi.release();
        Ui.refresh();
        super.onDestroy();
    }

    // ---------- settings shown in the app ----------

    boolean keepScreenOn() { return prefs.getBoolean("screen", false); }

    void setKeepScreenOn(boolean on) {
        prefs.edit().putBoolean("screen", on).apply();
        applyScreenSetting();
    }

    /** Fallback if a phone stops drawing the browser while locked: keeps the screen on but dimmed. */
    @SuppressWarnings("deprecation")
    private void applyScreenSetting() {
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        if (keepScreenOn()) {
            if (screenWake == null) screenWake = pm.newWakeLock(PowerManager.SCREEN_DIM_WAKE_LOCK, "tvbrowser:screen");
            if (!screenWake.isHeld()) screenWake.acquire();
        } else if (screenWake != null && screenWake.isHeld()) {
            screenWake.release();
        }
    }

    static String localIp() {
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                for (InetAddress a : Collections.list(ni.getInetAddresses())) {
                    if (a instanceof Inet4Address && a.isSiteLocalAddress()) return a.getHostAddress();
                }
            }
        } catch (Exception ignored) { }
        return "(not on Wi-Fi)";
    }

    private Notification notification() {
        Notification.Builder b = new Notification.Builder(this)
                .setContentTitle("4lii TV Server")
                .setContentText(audioOk ? "Serving the TV · sound on" : "Serving the TV · sound off, tap to turn on")
                .setSmallIcon(android.R.drawable.ic_menu_view)
                .setOngoing(true)
                .setContentIntent(PendingIntent.getActivity(this, 0, new Intent(this, BrowserActivity.class), PendingIntent.FLAG_IMMUTABLE));
        try {
            // Android 8+ needs a notification channel; these are newer than the SDK this is built with.
            Class<?> ch = Class.forName("android.app.NotificationChannel");
            Object channel = ch.getConstructor(String.class, CharSequence.class, int.class).newInstance("tv", "TV server", 2);
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            NotificationManager.class.getMethod("createNotificationChannel", ch).invoke(nm, channel);
            Notification.Builder.class.getMethod("setChannelId", String.class).invoke(b, "tv");
        } catch (Exception ignored) { }
        return b.build();
    }

    private void updateNotification() {
        ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).notify(1, notification());
    }

    /** Android 10+: let this app's own sound be recorded for the TV (apps built for older Android are excluded by default). */
    private void allowCaptureOfOwnSound() {
        try {
            AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
            AudioManager.class.getMethod("setAllowedCapturePolicy", int.class).invoke(am, 1 /* ALLOW_CAPTURE_BY_ALL */);
        } catch (Exception ignored) { }
    }

    // ---------- the browser, on its own invisible screen ----------

    private void startBrowser() {
        reader = ImageReader.newInstance(W, H, PixelFormat.RGBA_8888, 2);
        DisplayManager dm = (DisplayManager) getSystemService(Context.DISPLAY_SERVICE);
        // No flags: a private display only this app can draw on. Needs no permission.
        display = dm.createVirtualDisplay("4lii-tv-browser", W, H, DPI, reader.getSurface(), 0);
        out = Bitmap.createBitmap(W, H, Bitmap.Config.ARGB_8888);
        reader.setOnImageAvailableListener(new ImageReader.OnImageAvailableListener() {
            @Override
            public void onImageAvailable(ImageReader r) { maybeEncode(); }
        }, handler);

        presentation = new Presentation(this, display.getDisplay());
        Context ctx = presentation.getContext();
        root = new FrameLayout(ctx);
        root.setBackgroundColor(0xff000000);
        web = new WebView(ctx);
        setUpWebView();
        root.addView(web, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        presentation.setContentView(root);
        presentation.show();
        web.loadUrl(prefs.getString("url", "https://www.google.com"));
    }

    private void setUpWebView() {
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setSupportMultipleWindows(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        // A desktop browser name gets full sites (Instagram, Telegram Web) instead of "get the app" pages.
        Matcher m = Pattern.compile("Chrome/([0-9.]+)").matcher(s.getUserAgentString());
        String ver = m.find() ? m.group(1) : "120.0.0.0";
        s.setUserAgentString("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/" + ver + " Safari/537.36");
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, String u) {
                // App links (intent://, instagram://) would leave the browser; ignore them.
                return !(u.startsWith("http://") || u.startsWith("https://") || u.startsWith("about:"));
            }

            @Override
            public void onPageFinished(WebView v, String u) {
                url = u;
                title = v.getTitle() == null ? "" : v.getTitle();
                prefs.edit().putString("url", u).apply();
                CookieManager.getInstance().flush();
                Ui.refresh();
            }
        });
        chrome = new WebChromeClient() {
            @Override
            public void onReceivedTitle(WebView v, String t) { title = t == null ? "" : t; }

            // Spotify and other music/video sites need protected-media (DRM) playback; allow only that.
            @Override
            public void onPermissionRequest(PermissionRequest r) {
                for (String res : r.getResources()) {
                    if (PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID.equals(res)) { r.grant(new String[]{res}); return; }
                }
                r.deny();
            }

            @Override
            public void onShowCustomView(View view, CustomViewCallback cb) {
                // Full-screen video fills the TV picture.
                fullscreenView = view;
                root.addView(view, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
            }

            @Override
            public void onHideCustomView() {
                if (fullscreenView != null) root.removeView(fullscreenView);
                fullscreenView = null;
            }
        };
        web.setWebChromeClient(chrome);
    }

    /** Encodes at most one frame per MIN_FRAME_MS; a skipped frame is picked up by a delayed retry, so the last change is never lost. */
    private void maybeEncode() {
        long wait = lastEncode + MIN_FRAME_MS - SystemClock.uptimeMillis();
        if (wait > 0) {
            if (!pending) {
                pending = true;
                handler.postDelayed(new Runnable() {
                    @Override
                    public void run() { pending = false; maybeEncode(); }
                }, wait);
            }
            return;
        }
        Image img;
        try { img = reader.acquireLatestImage(); } catch (Exception e) { return; }
        if (img == null) return;
        lastEncode = SystemClock.uptimeMillis();
        try {
            Image.Plane p = img.getPlanes()[0];
            int bw = p.getRowStride() / p.getPixelStride();
            if (raw == null || raw.getWidth() != bw || raw.getHeight() != img.getHeight()) {
                raw = Bitmap.createBitmap(bw, img.getHeight(), Bitmap.Config.ARGB_8888);
            }
            ByteBuffer buf = p.getBuffer();
            buf.rewind();
            raw.copyPixelsFromBuffer(buf);
            img.close();
            img = null;
            new Canvas(out).drawBitmap(raw, new Rect(0, 0, W, H), new Rect(0, 0, W, H), paint);
            jpeg.reset();
            out.compress(Bitmap.CompressFormat.JPEG, 65, jpeg);
            synchronized (frameLock) {
                frame = jpeg.toByteArray();
                seq++;
                frameLock.notifyAll();
            }
        } finally {
            if (img != null) img.close();
        }
    }

    // ---------- sound ----------

    private void startAudio() {
        if (checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            audioNote = "off: microphone permission not given";
            return;
        }
        try {
            // AudioPlaybackCaptureConfiguration (Android 10+) is newer than the SDK this is built with.
            Class<?> cfgClass = Class.forName("android.media.AudioPlaybackCaptureConfiguration");
            Class<?> cb = Class.forName("android.media.AudioPlaybackCaptureConfiguration$Builder");
            Object builder = cb.getConstructor(MediaProjection.class).newInstance(projection);
            java.lang.reflect.Method add = cb.getMethod("addMatchingUsage", int.class);
            add.invoke(builder, AudioAttributes.USAGE_MEDIA);
            add.invoke(builder, AudioAttributes.USAGE_GAME);
            add.invoke(builder, AudioAttributes.USAGE_UNKNOWN);
            Object cfg = cb.getMethod("build").invoke(builder);
            AudioFormat fmt = new AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setSampleRate(RATE).setChannelMask(AudioFormat.CHANNEL_IN_STEREO).build();
            AudioRecord.Builder rb = new AudioRecord.Builder().setAudioFormat(fmt).setBufferSizeInBytes(RATE * 4 / 2);
            AudioRecord.Builder.class.getMethod("setAudioPlaybackCaptureConfig", cfgClass).invoke(rb, cfg);
            rec = rb.build();
            rec.startRecording();
        } catch (Throwable e) {
            audioNote = "off: this phone can't record app sound (" + e.getClass().getSimpleName() + ")";
            rec = null;
            return;
        }
        audioOk = true;
        audioNote = "on";
        final AudioRecord r = rec;
        new Thread(new Runnable() {
            @Override
            public void run() {
                byte[] b = new byte[8192];
                while (!stopping && rec == r) {
                    int n;
                    try { n = r.read(b, 0, b.length); } catch (Exception e) { break; }
                    if (n <= 0) { SystemClock.sleep(20); continue; }
                    byte[] chunk = new byte[n];
                    System.arraycopy(b, 0, chunk, 0, n);
                    for (BlockingQueue<byte[]> q : listeners) {
                        // A slow listener loses old sound instead of falling further behind.
                        if (!q.offer(chunk)) { q.poll(); q.offer(chunk); }
                    }
                }
            }
        }, "audio").start();
    }

    private void stopAudio(String note) {
        audioOk = false;
        audioNote = note;
        AudioRecord r = rec;
        rec = null;
        if (r != null) { try { r.stop(); } catch (Exception ignored) { } r.release(); }
        if (!stopping) { updateNotification(); Ui.refresh(); }
    }

    // ---------- web server for the TV ----------

    private void startServer() {
        new Thread(new Runnable() {
            @Override
            public void run() {
                while (!stopping) {
                    try {
                        server = new ServerSocket(PORT);
                        while (!stopping) {
                            final Socket s = server.accept();
                            new Thread(new Runnable() {
                                @Override
                                public void run() { handle(s); }
                            }).start();
                        }
                    } catch (Exception e) {
                        try { if (server != null) server.close(); } catch (Exception ignored) { }
                        if (!stopping) SystemClock.sleep(2000);
                    }
                }
            }
        }, "http").start();
    }

    private final Map<String, Integer> lastSent = new HashMap<>();

    private void handle(Socket s) {
        try {
            InetAddress from = s.getInetAddress();
            // Only devices on the home network.
            if (!(from.isSiteLocalAddress() || from.isLoopbackAddress() || from.isLinkLocalAddress())) { s.close(); return; }
            s.setSoTimeout(15000);
            BufferedReader in = new BufferedReader(new InputStreamReader(s.getInputStream(), "UTF-8"));
            String line = in.readLine();
            if (line == null) { s.close(); return; }
            while (true) { String h = in.readLine(); if (h == null || h.isEmpty()) break; }
            String[] parts = line.split(" ");
            String target = parts.length > 1 ? parts[1] : "/";
            int qi = target.indexOf('?');
            String path = qi < 0 ? target : target.substring(0, qi);
            Map<String, String> q = new HashMap<>();
            if (qi >= 0) {
                for (String kv : target.substring(qi + 1).split("&")) {
                    int e = kv.indexOf('=');
                    if (e > 0) q.put(kv.substring(0, e), URLDecoder.decode(kv.substring(e + 1), "UTF-8"));
                }
            }
            OutputStream o = s.getOutputStream();
            Extras.Resp r;
            if (path.equals("/frame.jpg")) sendFrame(o, q.get("c"));
            else if (path.equals("/audio.wav")) sendAudio(o);
            else if (path.equals("/input")) { input(q); send(o, "204 No Content", "text/plain", new byte[0]); }
            else if (path.equals("/status")) {
                JSONObject j = new JSONObject();
                j.put("url", url).put("title", title).put("audio", audioOk);
                send(o, "200 OK", "application/json", j.toString().getBytes("UTF-8"));
            } else if ((r = Extras.route(this, path, q)) != null) {
                send(o, r.status, r.type, r.body);
            } else {
                send(o, "200 OK", "text/plain; charset=utf-8", "4lii Phone Browser is running. Open it from 4lii TV on the TV.".getBytes("UTF-8"));
            }
            s.close();
        } catch (Exception e) {
            try { s.close(); } catch (Exception ignored) { }
        }
    }

    private void send(OutputStream o, String status, String type, byte[] body) throws Exception {
        String h = "HTTP/1.1 " + status + "\r\nContent-Type: " + type + "\r\nContent-Length: " + body.length
                + "\r\nCache-Control: no-store\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n";
        o.write(h.getBytes("UTF-8"));
        o.write(body);
        o.flush();
    }

    /** Long poll: waits (up to 8 s) for a frame newer than the last one this client got. */
    private void sendFrame(OutputStream o, String client) throws Exception {
        if (client == null) client = "";
        byte[] f;
        synchronized (frameLock) {
            Integer last = lastSent.get(client);
            long end = SystemClock.uptimeMillis() + 8000;
            while ((frame == null || (last != null && seq <= last)) && !stopping) {
                long left = end - SystemClock.uptimeMillis();
                if (left <= 0) break;
                frameLock.wait(left);
            }
            f = frame;
            lastSent.put(client, seq);
        }
        if (f == null) { send(o, "503 Service Unavailable", "text/plain", "no picture yet".getBytes("UTF-8")); return; }
        send(o, "200 OK", "image/jpeg", f);
    }

    private void sendAudio(OutputStream o) throws Exception {
        o.write(("HTTP/1.1 200 OK\r\nContent-Type: audio/wav\r\nCache-Control: no-store\r\n"
                + "Access-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n").getBytes("UTF-8"));
        // WAV header with the largest sizes: the TV treats it as an endless stream.
        ByteBuffer h = ByteBuffer.allocate(44).order(java.nio.ByteOrder.LITTLE_ENDIAN);
        h.put("RIFF".getBytes()).putInt(0xFFFFFFFF).put("WAVEfmt ".getBytes()).putInt(16).putShort((short) 1)
                .putShort((short) 2).putInt(RATE).putInt(RATE * 4).putShort((short) 4).putShort((short) 16)
                .put("data".getBytes()).putInt(0xFFFFFFFF - 36);
        o.write(h.array());
        BlockingQueue<byte[]> q = new ArrayBlockingQueue<>(64);
        listeners.add(q);
        try {
            while (!stopping) {
                byte[] c = q.poll(2, TimeUnit.SECONDS);
                // Silence while nothing plays (or sound is off) keeps the TV's player connected.
                o.write(c != null ? c : new byte[RATE * 4 / 10]);
                o.flush();
            }
        } finally {
            listeners.remove(q);
        }
    }

    private static float f(Map<String, String> q, String k, float d) {
        try { return Float.parseFloat(q.get(k)); } catch (Exception e) { return d; }
    }

    private void input(final Map<String, String> q) {
        final String t = q.get("t") == null ? "" : q.get("t");
        main.post(new Runnable() {
            @Override
            public void run() {
                if (web == null) return;
                float x = f(q, "x", 0.5f), y = f(q, "y", 0.5f);
                switch (t) {
                    case "click": click(x, y); break;
                    case "scroll": scroll(x, y, f(q, "d", 1)); break;
                    case "text": web.evaluateJavascript("document.execCommand('insertText', false, " + JSONObject.quote(q.get("s") == null ? "" : q.get("s")) + ");", null); break;
                    case "enter": key(KeyEvent.KEYCODE_ENTER); break;
                    case "backspace": key(KeyEvent.KEYCODE_DEL); break;
                    case "tab": key(KeyEvent.KEYCODE_TAB); break;
                    case "escape": key(KeyEvent.KEYCODE_ESCAPE); break;
                    case "nav": if (q.get("u") != null) nav(q.get("u")); break;
                    case "back": if (fullscreenView != null) chrome.onHideCustomView(); else if (web.canGoBack()) web.goBack(); break;
                    case "forward": if (web.canGoForward()) web.goForward(); break;
                    case "reload": web.reload(); break;
                    default: break;
                }
            }
        });
    }

    private View target() { return fullscreenView != null ? fullscreenView : web; }

    private void click(float nx, float ny) {
        final View v = target();
        final float x = nx * v.getWidth(), y = ny * v.getHeight();
        final long t = SystemClock.uptimeMillis();
        MotionEvent down = MotionEvent.obtain(t, t, MotionEvent.ACTION_DOWN, x, y, 0);
        down.setSource(InputDevice.SOURCE_TOUCHSCREEN);
        v.dispatchTouchEvent(down);
        down.recycle();
        main.postDelayed(new Runnable() {
            @Override
            public void run() {
                MotionEvent up = MotionEvent.obtain(t, SystemClock.uptimeMillis(), MotionEvent.ACTION_UP, x, y, 0);
                up.setSource(InputDevice.SOURCE_TOUCHSCREEN);
                v.dispatchTouchEvent(up);
                up.recycle();
            }
        }, 60);
    }

    /** Mouse-wheel scroll at a point; amount > 0 scrolls down. */
    private void scroll(float nx, float ny, float amount) {
        View v = target();
        MotionEvent.PointerProperties[] pp = {new MotionEvent.PointerProperties()};
        pp[0].id = 0;
        pp[0].toolType = MotionEvent.TOOL_TYPE_MOUSE;
        MotionEvent.PointerCoords[] pc = {new MotionEvent.PointerCoords()};
        pc[0].x = nx * v.getWidth();
        pc[0].y = ny * v.getHeight();
        pc[0].setAxisValue(MotionEvent.AXIS_VSCROLL, -amount);
        long t = SystemClock.uptimeMillis();
        MotionEvent e = MotionEvent.obtain(t, t, MotionEvent.ACTION_SCROLL, 1, pp, pc, 0, 0, 1f, 1f, 0, 0, InputDevice.SOURCE_MOUSE, 0);
        v.dispatchGenericMotionEvent(e);
        e.recycle();
    }

    private void key(int code) {
        View v = target();
        long t = SystemClock.uptimeMillis();
        v.dispatchKeyEvent(new KeyEvent(t, t, KeyEvent.ACTION_DOWN, code, 0));
        v.dispatchKeyEvent(new KeyEvent(t, t + 20, KeyEvent.ACTION_UP, code, 0));
    }

    private void nav(String u) {
        if (!u.matches("^[a-zA-Z]+://.*")) {
            u = (u.contains(" ") || !u.contains(".")) ? "https://www.google.com/search?q=" + Uri.encode(u) : "https://" + u;
        }
        web.loadUrl(u);
    }

    /** Lets the setup screen redraw when something changes. */
    static final class Ui {
        static volatile Runnable listener;
        static void refresh() { Runnable r = listener; if (r != null) new Handler(Looper.getMainLooper()).post(r); }
    }
}
