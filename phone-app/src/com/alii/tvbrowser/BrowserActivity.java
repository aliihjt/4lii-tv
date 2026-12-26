package com.alii.tvbrowser;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.media.projection.MediaProjectionManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

/**
 * Setup screen only. The server itself runs in the background (CaptureService) and keeps running
 * with this screen closed and the phone locked. It also starts by itself when the phone boots.
 */
public class BrowserActivity extends Activity {
    private static final int REQ_AUDIO = 1, REQ_PROJECTION = 2;
    private TextView status;
    private Button sound, screen, stop;
    private SharedPreferences prefs;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        prefs = getSharedPreferences("browser", MODE_PRIVATE);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        int pad = (int) (20 * getResources().getDisplayMetrics().density);
        box.setPadding(pad, pad, pad, pad);
        status = new TextView(this);
        status.setTextSize(17);
        status.setLineSpacing(0, 1.25f);
        box.addView(status);
        sound = button(box, "Turn on sound");
        screen = button(box, "");
        stop = button(box, "Stop the server");
        ScrollView sv = new ScrollView(this);
        sv.addView(box);
        setContentView(sv);

        sound.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) { askSound(); }
        });
        screen.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                CaptureService s = CaptureService.instance;
                if (s != null) s.setKeepScreenOn(!s.keepScreenOn());
                render();
            }
        });
        stop.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                if (CaptureService.instance != null) stopService(new Intent(BrowserActivity.this, CaptureService.class));
                else CaptureService.start(BrowserActivity.this, null);
            }
        });

        if (CaptureService.instance == null) CaptureService.start(this, null);
        askBatteryOnce();
    }

    private Button button(LinearLayout box, String text) {
        Button b = new Button(this);
        b.setText(text);
        b.setAllCaps(false);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.topMargin = (int) (14 * getResources().getDisplayMetrics().density);
        box.addView(b, lp);
        return b;
    }

    @Override
    protected void onResume() {
        super.onResume();
        CaptureService.Ui.listener = new Runnable() {
            @Override
            public void run() { render(); }
        };
        render();
    }

    @Override
    protected void onPause() {
        CaptureService.Ui.listener = null;
        super.onPause();
    }

    private void render() {
        CaptureService s = CaptureService.instance;
        StringBuilder t = new StringBuilder("4lii TV Server\n\n");
        if (s == null) {
            t.append("Stopped.");
            sound.setVisibility(View.GONE);
            screen.setVisibility(View.GONE);
            stop.setText("Start the server");
        } else {
            t.append("Running in the background. You can close this screen and lock the phone; keep it on the charger.\n\n");
            t.append("On the TV, in 4lii TV › 4lii settings › Phone browser address, enter:\n\n    ")
                    .append(CaptureService.localIp()).append("\n\n");
            t.append("Sound: ").append(CaptureService.audioNote).append('\n');
            if (CaptureService.title.length() > 0) t.append("Page: ").append(CaptureService.title).append('\n');
            t.append("\nIt starts by itself when the phone restarts. Sound then needs one tap on its notification.");
            sound.setVisibility(CaptureService.audioOk ? View.GONE : View.VISIBLE);
            screen.setVisibility(View.VISIBLE);
            screen.setText(s.keepScreenOn()
                    ? "Phone screen stays on (dimmed). Tap to let it turn off"
                    : "If the TV picture freezes while the phone is locked, tap to keep the screen on");
            stop.setText("Stop the server");
        }
        status.setText(t.toString());
    }

    private void askSound() {
        if (checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{android.Manifest.permission.RECORD_AUDIO}, REQ_AUDIO);
        } else {
            askProjection();
        }
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        if (code == REQ_AUDIO && results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) askProjection();
    }

    private void askProjection() {
        MediaProjectionManager mpm = (MediaProjectionManager) getSystemService(Context.MEDIA_PROJECTION_SERVICE);
        startActivityForResult(mpm.createScreenCaptureIntent(), REQ_PROJECTION);
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        if (code != REQ_PROJECTION || result != RESULT_OK || data == null) return;
        Intent extra = new Intent().putExtra("code", result).putExtra("data", data);
        CaptureService.start(this, extra);
    }

    /** Asks once to be left out of battery saving, so Android doesn't stop the server. */
    private void askBatteryOnce() {
        if (prefs.getBoolean("askedBattery", false)) return;
        prefs.edit().putBoolean("askedBattery", true).apply();
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        if (pm.isIgnoringBatteryOptimizations(getPackageName())) return;
        try {
            startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName())));
        } catch (Exception ignored) { }
    }
}
