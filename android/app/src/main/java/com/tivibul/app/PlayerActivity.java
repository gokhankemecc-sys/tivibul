package com.tivibul.app;

import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.activity.OnBackPressedCallback;
import androidx.annotation.NonNull;
import androidx.annotation.OptIn;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.ui.AspectRatioFrameLayout;
import androidx.media3.ui.PlayerView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;

/**
 * Tam ekran canlı yayın oynatıcısı (Media3 / ExoPlayer).
 * Ekrana dokunmak videoyu DURDURMAZ: yalnızca üst çubuğu ve önceki / sonraki kanal
 * düğmelerini gösterir; düğmeler 2 sn sonra kendiliğinden kaybolur. Açıkken boş bir
 * yere dokunmak onları hemen gizler.
 */
@OptIn(markerClass = UnstableApi.class)
public class PlayerActivity extends AppCompatActivity {

    private static final long HIDE_MS = 2000;
    private static final long OPEN_TIMEOUT_MS = 40000; // bazı sunucular listeyi 10+ sn geç veriyor

    private final Handler ui = new Handler(Looper.getMainLooper());
    private final List<String> urls = new ArrayList<>();
    private final List<Map<String, String>> headers = new ArrayList<>();
    private final ArrayList<String> failed = new ArrayList<>();
    private ExoPlayer player;
    private int idx = -1;
    private boolean played = false;
    private boolean finished = false;

    private View overlay;
    private TextView msg;
    private final Runnable hideOverlay = () -> setOverlay(false);
    private final Runnable openTimeout = this::nextStream;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat ic = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        ic.hide(WindowInsetsCompat.Type.systemBars());
        ic.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);

        Intent in = getIntent();
        try {
            JSONArray arr = new JSONArray(in.getStringExtra("streams"));
            for (int i = 0; i < arr.length(); i++) {
                JSONObject s = arr.getJSONObject(i);
                urls.add(s.optString("url"));
                Map<String, String> h = new HashMap<>();
                JSONObject jh = s.optJSONObject("headers");
                if (jh != null) for (Iterator<String> k = jh.keys(); k.hasNext(); ) { String n = k.next(); h.put(n, jh.optString(n)); }
                headers.add(h);
            }
        } catch (Exception ignored) {}

        buildUi(in.getStringExtra("title"), in.getStringExtra("subtitle"), in.getBooleanExtra("nav", false),
                in.getStringExtra("prevName"), in.getStringExtra("nextName"));

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() { close(); }
        });

        player = new ExoPlayer.Builder(this).build();
        player.addListener(new Player.Listener() {
            @Override public void onPlaybackStateChanged(int state) {
                if (state == Player.STATE_READY && !played) {
                    played = true;
                    ui.removeCallbacks(openTimeout);
                    msg.setText("");
                }
            }
            @Override public void onPlayerError(@NonNull PlaybackException e) {
                if (!played) { nextStream(); return; }
                // Açıldıktan sonra kesildi: aynı adrese yeniden bağlan
                msg.setText("Bağlantı koptu, yeniden bağlanılıyor…");
                player.prepare();
                player.play();
            }
        });
        ((PlayerView) findViewById(R.id.tp_video)).setPlayer(player);
        setOverlay(true);
        nextStream();
    }

    private int dp(float v) { return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics())); }

    private void buildUi(String title, String subtitle, boolean nav, String prevName, String nextName) {
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);

        PlayerView video = new PlayerView(this);
        video.setId(R.id.tp_video);
        video.setUseController(false);            // yerel kontroller yok: dokunuş durdurmasın
        video.setResizeMode(AspectRatioFrameLayout.RESIZE_MODE_FIT);
        video.setKeepContentOnPlayerReset(true);
        root.addView(video, new FrameLayout.LayoutParams(-1, -1));

        msg = new TextView(this);
        msg.setTextColor(Color.WHITE);
        msg.setGravity(Gravity.CENTER);
        msg.setTextSize(15);
        root.addView(msg, new FrameLayout.LayoutParams(-1, -2, Gravity.CENTER));

        // Dokunulduğunda görünen katman: üst çubuk + önceki / sonraki
        FrameLayout ov = new FrameLayout(this);
        overlay = ov;

        LinearLayout top = new LinearLayout(this);
        top.setOrientation(LinearLayout.HORIZONTAL);
        top.setGravity(Gravity.CENTER_VERTICAL);
        top.setPadding(dp(12), dp(10), dp(12), dp(10));
        GradientDrawable shade = new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, new int[]{0xAA000000, 0x00000000});
        top.setBackground(shade);
        TextView closeBtn = new TextView(this);
        closeBtn.setText("✕");
        closeBtn.setTextColor(Color.WHITE);
        closeBtn.setTextSize(18);
        closeBtn.setGravity(Gravity.CENTER);
        GradientDrawable cb = new GradientDrawable();
        cb.setShape(GradientDrawable.OVAL);
        cb.setColor(0x26FFFFFF);
        closeBtn.setBackground(cb);
        closeBtn.setContentDescription("Kapat");
        closeBtn.setOnClickListener(v -> close());
        top.addView(closeBtn, new LinearLayout.LayoutParams(dp(40), dp(40)));
        LinearLayout texts = new LinearLayout(this);
        texts.setOrientation(LinearLayout.VERTICAL);
        texts.setPadding(dp(12), 0, 0, 0);
        TextView t = new TextView(this);
        t.setText(title);
        t.setTextColor(Color.WHITE);
        t.setTextSize(16);
        t.setTypeface(Typeface.DEFAULT_BOLD);
        t.setSingleLine(true);
        t.setEllipsize(TextUtils.TruncateAt.END);
        texts.addView(t);
        if (!TextUtils.isEmpty(subtitle)) {
            TextView s = new TextView(this);
            s.setText(subtitle);
            s.setTextColor(0xB3FFFFFF);
            s.setTextSize(13);
            s.setSingleLine(true);
            s.setEllipsize(TextUtils.TruncateAt.END);
            texts.addView(s);
        }
        top.addView(texts, new LinearLayout.LayoutParams(0, -2, 1));
        ov.addView(top, new FrameLayout.LayoutParams(-1, -2, Gravity.TOP));

        if (nav) {
            ov.addView(navButton(-1, prevName), new FrameLayout.LayoutParams(-2, -2, Gravity.START | Gravity.CENTER_VERTICAL));
            ov.addView(navButton(1, nextName), new FrameLayout.LayoutParams(-2, -2, Gravity.END | Gravity.CENTER_VERTICAL));
        }
        root.addView(ov, new FrameLayout.LayoutParams(-1, -1));

        // Ekrana dokunmak: yalnızca katmanı aç / kapat. Video oynamaya devam eder.
        View.OnClickListener toggle = v -> setOverlay(overlay.getVisibility() != View.VISIBLE);
        root.setOnClickListener(toggle);
        ov.setOnClickListener(toggle);

        setContentView(root);
    }

    private View navButton(int dir, String name) {
        LinearLayout b = new LinearLayout(this);
        b.setOrientation(LinearLayout.VERTICAL);
        b.setGravity(Gravity.CENTER_HORIZONTAL);
        b.setPadding(dp(16), dp(8), dp(16), dp(8));
        b.setContentDescription((dir < 0 ? "Önceki kanal" : "Sonraki kanal") + (TextUtils.isEmpty(name) ? "" : ": " + name));

        ImageView ic = new ImageView(this);
        ic.setImageResource(dir < 0 ? R.drawable.tp_prev : R.drawable.tp_next);
        ic.setPadding(dp(17), dp(17), dp(17), dp(17));
        GradientDrawable circle = new GradientDrawable();
        circle.setShape(GradientDrawable.OVAL);
        circle.setColor(0x8012141A);
        circle.setStroke(dp(1), 0x47FFFFFF);
        ic.setBackground(circle);
        b.addView(ic, new LinearLayout.LayoutParams(dp(64), dp(64)));

        TextView nm = new TextView(this);
        nm.setText(TextUtils.isEmpty(name) ? (dir < 0 ? "Önceki" : "Sonraki") : name);
        nm.setTextColor(Color.WHITE);
        nm.setTextSize(12);
        nm.setTypeface(Typeface.DEFAULT_BOLD);
        nm.setSingleLine(true);
        nm.setEllipsize(TextUtils.TruncateAt.END);
        nm.setMaxWidth(dp(120));
        nm.setPadding(dp(10), dp(3), dp(10), dp(3));
        GradientDrawable pill = new GradientDrawable();
        pill.setCornerRadius(dp(999));
        pill.setColor(0x8C000000);
        nm.setBackground(pill);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-2, -2);
        lp.topMargin = dp(8);
        b.addView(nm, lp);

        b.setOnClickListener(v -> finishWith(played, Math.max(0, idx), dir, false));
        return b;
    }

    private void setOverlay(boolean on) {
        ui.removeCallbacks(hideOverlay);
        overlay.setVisibility(on ? View.VISIBLE : View.GONE);
        if (on) ui.postDelayed(hideOverlay, HIDE_MS);
    }

    private void nextStream() {
        if (finished) return;
        if (idx >= 0 && !played) failed.add(urls.get(idx));
        idx++;
        if (idx >= urls.size()) { finishWith(false, 0, 0, false); return; }
        played = false;
        msg.setText("Açılıyor… (kaynak " + (idx + 1) + "/" + urls.size() + ")");
        ui.removeCallbacks(openTimeout);
        ui.postDelayed(openTimeout, OPEN_TIMEOUT_MS);

        Map<String, String> h = new HashMap<>(headers.get(idx));
        String ua = h.remove("User-Agent");
        DefaultHttpDataSource.Factory http = new DefaultHttpDataSource.Factory()
                .setUserAgent(ua != null ? ua : TiviPlayerPlugin.UA)
                .setAllowCrossProtocolRedirects(true)
                .setConnectTimeoutMs(30000)
                .setReadTimeoutMs(30000)
                .setDefaultRequestProperties(h);
        player.setMediaSource(new DefaultMediaSourceFactory(this).setDataSourceFactory(http)
                .createMediaSource(MediaItem.fromUri(Uri.parse(urls.get(idx)))));
        player.prepare();
        player.setPlayWhenReady(true);
    }

    private void close() { finishWith(played, Math.max(0, idx), 0, !played); }

    private void finishWith(boolean ok, int index, int jump, boolean closed) {
        if (finished) return;
        finished = true;
        ui.removeCallbacksAndMessages(null);
        Intent d = new Intent();
        d.putExtra("ok", ok);
        d.putExtra("index", index);
        d.putExtra("failed", failed.toArray(new String[0]));
        d.putExtra("jump", jump);
        d.putExtra("closed", closed);
        setResult(RESULT_OK, d);
        finish();
    }

    @Override protected void onPause() { super.onPause(); if (player != null) player.pause(); }
    @Override protected void onResume() { super.onResume(); if (player != null && !finished) player.play(); }
    @Override protected void onDestroy() {
        ui.removeCallbacksAndMessages(null);
        if (player != null) { player.release(); player = null; }
        super.onDestroy();
    }
}
