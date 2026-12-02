package com.tivibul.app;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(TiviPlayerPlugin.class); // yerel oynatıcı + kanal yoklama
        super.onCreate(savedInstanceState);
    }
}
