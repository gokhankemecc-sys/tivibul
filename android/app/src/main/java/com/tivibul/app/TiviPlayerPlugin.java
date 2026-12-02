package com.tivibul.app;

import android.content.Intent;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

/**
 * Yerel oynatıcı eklentisi (web tarafında plugin('TiviPlayer')).
 *  play({title, subtitle, streams:[{url, headers}], nav, prevName, nextName})
 *    → {ok, index, failed:[url], jump?: -1|1, closed?: true}
 *  probe({items:[{url, headers}], timeout}) → {results:[bool]}
 */
@CapacitorPlugin(name = "TiviPlayer")
public class TiviPlayerPlugin extends Plugin {

    static final String UA = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36";

    @PluginMethod
    public void play(PluginCall call) {
        JSArray streams = call.getArray("streams", new JSArray());
        if (streams.length() == 0) { call.reject("Yayın adresi yok"); return; }
        Intent i = new Intent(getContext(), PlayerActivity.class);
        i.putExtra("title", call.getString("title", ""));
        i.putExtra("subtitle", call.getString("subtitle", ""));
        i.putExtra("streams", streams.toString());
        i.putExtra("nav", Boolean.TRUE.equals(call.getBoolean("nav", false)));
        i.putExtra("prevName", call.getString("prevName", ""));
        i.putExtra("nextName", call.getString("nextName", ""));
        startActivityForResult(call, i, "playResult");
    }

    @ActivityCallback
    private void playResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent d = result.getData();
        JSObject r = new JSObject();
        if (d == null) {
            r.put("ok", false);
            r.put("closed", true);
            r.put("failed", new JSArray());
            call.resolve(r);
            return;
        }
        r.put("ok", d.getBooleanExtra("ok", false));
        r.put("index", d.getIntExtra("index", 0));
        JSArray failed = new JSArray();
        String[] f = d.getStringArrayExtra("failed");
        if (f != null) for (String u : f) failed.put(u);
        r.put("failed", failed);
        int jump = d.getIntExtra("jump", 0);
        if (jump != 0) r.put("jump", jump);
        if (d.getBooleanExtra("closed", false)) r.put("closed", true);
        call.resolve(r);
    }

    @PluginMethod
    public void probe(PluginCall call) {
        JSArray items = call.getArray("items", new JSArray());
        int timeout = call.getInt("timeout", 15000);
        new Thread(() -> {
            ExecutorService pool = Executors.newFixedThreadPool(16);
            try {
                List<Future<Boolean>> jobs = new ArrayList<>();
                for (int k = 0; k < items.length(); k++) {
                    JSONObject it = items.optJSONObject(k);
                    jobs.add(pool.submit(() -> it != null && check(it.optString("url"), it.optJSONObject("headers"), timeout)));
                }
                JSArray results = new JSArray();
                for (Future<Boolean> j : jobs) {
                    boolean ok = false;
                    try { ok = j.get(timeout + 5000L, TimeUnit.MILLISECONDS); } catch (Exception ignored) {}
                    results.put(ok);
                }
                JSObject r = new JSObject();
                r.put("results", results);
                call.resolve(r);
            } finally {
                pool.shutdownNow();
            }
        }).start();
    }

    /** Adres açılıyor mu: HTTP 2xx/3xx ve (liste ise) #EXTM3U ile başlıyor mu. */
    static boolean check(String url, JSONObject headers, int timeout) {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(url).openConnection();
            c.setConnectTimeout(timeout);
            c.setReadTimeout(timeout);
            c.setInstanceFollowRedirects(true);
            c.setRequestProperty("User-Agent", UA);
            if (headers != null) {
                for (Iterator<String> k = headers.keys(); k.hasNext(); ) {
                    String name = k.next();
                    c.setRequestProperty(name, headers.optString(name));
                }
            }
            int code = c.getResponseCode();
            if (code >= 400) return false;
            String type = String.valueOf(c.getContentType()).toLowerCase();
            if (type.contains("text/html")) return false;
            byte[] buf = new byte[512];
            int n;
            try (InputStream in = c.getInputStream()) { n = in.read(buf); }
            if (n <= 0) return false;
            boolean playlist = url.toLowerCase().contains(".m3u8") || type.contains("mpegurl");
            if (!playlist) return true;
            String head = new String(buf, 0, n, StandardCharsets.UTF_8).replace("﻿", "").trim();
            return head.startsWith("#EXTM3U");
        } catch (Exception e) {
            return false;
        } finally {
            if (c != null) c.disconnect();
        }
    }
}
