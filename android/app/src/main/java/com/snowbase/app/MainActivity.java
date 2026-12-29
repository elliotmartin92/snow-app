package com.snowbase.app;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SnowBaseNativePlugin.class);
        super.onCreate(savedInstanceState);
        AlertScheduler.ensureChannel(this);
        AlertScheduler.ensureScheduled(this);
    }
}
