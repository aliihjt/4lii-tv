package com.alii.tvbrowser;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import org.json.JSONObject;

/**
 * TV remote: the page in assets/remote.html talks to the TV directly over the home Wi-Fi.
 * Links shared to it from any app ("Share" > 4lii Remote) are handed to the page, which sends them to the TV.
 */
public class RemoteActivity extends Activity {
    private WebView web;
    private boolean loaded;
    private String pendingShare;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView v, String url) {
                loaded = true;
                deliver();
            }
        });
        web.addJavascriptInterface(new Object() {
            @android.webkit.JavascriptInterface
            public boolean later(String url, String title) { return Extras.addLater(RemoteActivity.this, url, title); }
            @android.webkit.JavascriptInterface
            public int laterCount() { return Extras.later(RemoteActivity.this).length(); }
        }, "Phone");
        web.setBackgroundColor(0xff101418);
        setContentView(web);
        take(getIntent());
        web.loadUrl("file:///android_asset/remote.html");
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        take(i);
        deliver();
    }

    private void take(Intent i) {
        if (i == null) return;
        String text = null;
        if (Intent.ACTION_SEND.equals(i.getAction())) {
            CharSequence t = i.getCharSequenceExtra(Intent.EXTRA_TEXT);
            if (t != null) text = t.toString();
            String subject = i.getStringExtra(Intent.EXTRA_SUBJECT);
            if (text == null && subject != null) text = subject;
        } else if (Intent.ACTION_VIEW.equals(i.getAction()) && i.getData() != null) {
            text = i.getData().toString();
        }
        if (text != null) pendingShare = text;
    }

    private void deliver() {
        if (!loaded || pendingShare == null) return;
        String js = "window.onShared && onShared(" + JSONObject.quote(pendingShare) + ")";
        pendingShare = null;
        web.evaluateJavascript(js, null);
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.onPhoneBack && onPhoneBack()", null);
    }
}
