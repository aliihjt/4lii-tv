package com.alii.tvbrowser;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Starts the server when the phone boots or the app is updated, so nobody has to open it. */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        if (CaptureService.instance == null) CaptureService.start(c, null);
    }
}
