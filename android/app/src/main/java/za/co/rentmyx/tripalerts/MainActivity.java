package za.co.rentmyx.tripalerts;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** The only screen: what runs, the day to ride, a list to choose the day from, and the web app's own login page. */
public class MainActivity extends Activity {
    private enum At { HOME, DAYS, LOGIN }
    private At at = At.HOME;
    private FrameLayout root;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService net = Executors.newSingleThreadExecutor();
    private JSONArray days;
    private String busy, problem, wanted;
    private String shownRun, shownStatus;
    private TextView statusLine;
    private WebView web;

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        root = new FrameLayout(this);
        root.setOnApplyWindowInsetsListener((v, in) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets b = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(b.left, b.top, b.right, b.bottom);
            } else v.setPadding(in.getSystemWindowInsetLeft(), in.getSystemWindowInsetTop(), in.getSystemWindowInsetRight(), in.getSystemWindowInsetBottom());
            return in;
        });
        setContentView(root);
        draw();
    }
    @Override protected void onResume() { super.onResume(); if (at == At.HOME) draw(); main.post(watch); }
    @Override protected void onPause() { main.removeCallbacks(watch); super.onPause(); }
    @Override protected void onDestroy() { net.shutdownNow(); closeWeb(); super.onDestroy(); }

    /** The screen follows the ride while it is open. */
    private final Runnable watch = new Runnable() {
        @Override public void run() {
            if (at == At.HOME && !Objects.equals(shownRun, AlertService.running)) draw();
            else if (statusLine != null && AlertService.status != null && !AlertService.status.equals(shownStatus)) statusLine.setText(shownStatus = AlertService.status);
            main.postDelayed(this, 1000);
        }
    };

    @SuppressWarnings("deprecation") @Override public void onBackPressed() {
        if (at == At.HOME) { super.onBackPressed(); return; }
        go(At.HOME);
    }
    private void go(At to) { if (at == At.LOGIN && to != At.LOGIN) closeWeb(); at = to; problem = null; draw(); }

    // ---------- The screens ----------
    private void draw() {
        if (at == At.LOGIN) return;
        LinearLayout page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.setPadding(dp(20), dp(20), dp(20), dp(28));
        statusLine = null;
        if (at == At.DAYS) drawDays(page); else drawHome(page);
        ScrollView s = new ScrollView(this);
        s.addView(page);
        root.removeAllViews();
        root.addView(s);
    }

    private void drawHome(LinearLayout p) {
        text(p, "Trip alerts", 32, true, 0);
        String run = shownRun = AlertService.running;
        if (run != null) {
            text(p, AlertService.DAY.equals(run) ? "Alerts are on" : "Testing", 22, true, 20);
            statusLine = text(p, shownStatus = AlertService.status == null ? "Starting" : AlertService.status, 18, false, 4);
            if (!AlertService.HEAR.equals(run)) text(p, "You can open your navigation app now, or switch the screen off. Alerts go on until you stop them.", 16, false, 10);
            button(p, "Stop", true, v -> startService(AlertService.of(this, AlertService.STOP)));
            return;
        }
        if (problem != null) warn(p, problem);
        Day day = Day.saved(this);
        if (day != null) {
            text(p, day.title, 22, true, 20);
            text(p, day.stops.isEmpty() ? "No fuel stops on this day." : (day.stops.size() == 1 ? "1 fuel stop" : day.stops.size() + " fuel stops") + ". You hear each one 10 km and 2 km before it.", 16, false, 4);
            for (String s : day.stops) text(p, "•  " + s, 16, false, 6);
            text(p, "Saved on this phone, so it works without signal. After a change in the trip app, choose the day again.", 14, false, 10);
            button(p, "Start", true, v -> start(AlertService.DAY));
            button(p, "Choose another day", false, v -> choose());
        } else {
            text(p, "Hear your fuel stops while your navigation app is on the screen.", 18, false, 8);
            button(p, Site.loggedIn(this) ? "Choose a day" : "Log in and choose a day", true, v -> choose());
        }
        text(p, "Try it first", 22, true, 32);
        text(p, "Hear a test alert: open your music or navigation app straight after you tap. It speaks after 10 seconds.", 16, false, 4);
        button(p, "Hear a test alert", false, v -> start(AlertService.HEAR));
        text(p, "Short test ride: 3 km on any road, with two made-up stops at 1.5 and 3 km. You hear each one 1 km and 300 metres before it. They're only on this phone, never in your trips.", 16, false, 20);
        button(p, "Start a short test ride", false, v -> start(AlertService.TEST));
        if (!getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(getPackageName())) {
            text(p, "Battery saving", 22, true, 32);
            text(p, "Your phone may stop alerts on a long ride to save battery. Allow this app to keep running, and charge on the bike.", 16, false, 4);
            button(p, "Allow it to keep running", false, v -> keepRunning());
        }
        if (Site.loggedIn(this)) button(p, "Log out", false, v -> { Day.forget(this); days = null; Site.logOut(this::draw); }, 32);
    }

    private void drawDays(LinearLayout p) {
        text(p, "Choose a day", 32, true, 0);
        if (problem != null) warn(p, problem);
        if (busy != null) { text(p, busy, 18, false, 16); return; }
        if (days == null) { button(p, "Try again", true, v -> choose()); return; }
        if (days.length() == 0) text(p, "There are no planned riding days to come. Plan a trip in the trip app first.", 18, false, 16);
        String trip = null;
        for (int i = 0; i < days.length(); i++) {
            JSONObject d = days.optJSONObject(i);
            if (!d.optString("trip").equals(trip)) text(p, trip = d.optString("trip"), 20, true, 24);
            String title = d.optString("day") + "\n" + d.optString("title") + "\n" + d.optString("facts");
            Button b = button(p, title, false, v -> load(d.optLong("id")));
            b.setGravity(android.view.Gravity.START | android.view.Gravity.CENTER_VERTICAL);
        }
    }

    // ---------- What the buttons do ----------
    private void choose() {
        if (!Site.loggedIn(this)) { openLogin(); return; }
        at = At.DAYS; problem = null; days = null;
        fetch("Looking for your days…", "/api/alerts", text -> days = new JSONObject(text).getJSONArray("days"));
    }
    private void load(long id) {
        problem = null;
        fetch("Getting the road and its fuel stops. This can take a minute.", "/api/legs/" + id + "/alerts", text -> { new Day(text).save(this); at = At.HOME; });
    }

    private interface Then { void with(String text) throws JSONException, IOException; }
    private void fetch(String what, String path, Then then) {
        busy = what;
        draw();
        net.execute(() -> {
            String got = null, wrong = null; boolean out = false;
            try { got = Site.get(getApplicationContext(), path); } catch (Site.LoggedOut e) { out = true; } catch (Site.Problem e) { wrong = e.getMessage(); }
            String text = got, bad = wrong; boolean login = out;
            main.post(() -> {
                if (isDestroyed()) return;
                busy = null;
                if (at != At.DAYS) { draw(); return; } // the rider went back meanwhile
                if (login) { openLogin(); return; }
                problem = bad;
                if (text != null) try { then.with(text); } catch (JSONException | IOException e) { problem = "Something went wrong with this day. Try again."; }
                draw();
            });
        });
    }

    private void start(String what) {
        List<String> ask = new ArrayList<>();
        if (!has(Manifest.permission.ACCESS_FINE_LOCATION)) { ask.add(Manifest.permission.ACCESS_FINE_LOCATION); ask.add(Manifest.permission.ACCESS_COARSE_LOCATION); }
        if (Build.VERSION.SDK_INT >= 33 && wanted == null && !has(Manifest.permission.POST_NOTIFICATIONS)) ask.add(Manifest.permission.POST_NOTIFICATIONS);
        if (!ask.isEmpty()) { wanted = what; requestPermissions(ask.toArray(new String[0]), 1); return; }
        wanted = null; problem = null;
        startForegroundService(AlertService.of(this, what));
    }
    private boolean has(String p) { return checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED; }
    @Override public void onRequestPermissionsResult(int code, String[] asked, int[] answers) {
        String what = wanted;
        if (what == null || asked.length == 0) return;
        if (has(Manifest.permission.ACCESS_FINE_LOCATION)) { start(what); return; } // without notifications it works too
        wanted = null;
        problem = "Trip alerts needs your precise location to know when a stop is near. Open your phone's Settings > Apps > Trip alerts > Permissions > Location, choose \"Allow only while using the app\" and switch on \"Use precise location\".";
        draw();
    }

    @SuppressLint("BatteryLife") // following a whole day's ride with the screen off is what this app is for
    private void keepRunning() {
        startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName())));
    }

    // ---------- Logging in, on the web app's own page ----------
    @SuppressLint("SetJavaScriptEnabled")
    private void openLogin() {
        at = At.LOGIN; busy = null;
        WebView page = web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        String site = Site.url(this);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r) { return !(r.getUrl() + "/").startsWith(site + "/"); }
            @Override public void doUpdateVisitedHistory(WebView w, String url, boolean again) {
                if (at != At.LOGIN || !Site.loggedIn(MainActivity.this)) return;
                CookieManager.getInstance().flush();
                main.post(() -> { closeWeb(); choose(); });
            }
            @Override public void onReceivedError(WebView w, WebResourceRequest r, android.webkit.WebResourceError e) {
                if (!r.isForMainFrame() || at != At.LOGIN) return;
                main.post(() -> { go(At.HOME); problem = "No connection. Check your internet and try again."; draw(); });
            }
        });
        root.removeAllViews();
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        // The login that no longer works goes first, or it would look like a new one.
        Site.logOut(() -> { if (web == page) page.loadUrl(site + "/login"); });
    }
    private void closeWeb() {
        if (web == null) return;
        root.removeView(web);
        web.destroy();
        web = null;
    }

    // ---------- Small parts ----------
    private int dp(int n) { return Math.round(n * getResources().getDisplayMetrics().density); }
    private LinearLayout.LayoutParams below(int top) {
        LinearLayout.LayoutParams l = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        l.topMargin = dp(top);
        return l;
    }
    private TextView text(LinearLayout p, String s, int sp, boolean bold, int top) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(sp);
        t.setTextColor(sp == 14 ? Color.rgb(90, 90, 90) : Color.rgb(28, 25, 23));
        if (bold) { t.setTypeface(Typeface.DEFAULT_BOLD); t.setAccessibilityHeading(true); }
        p.addView(t, below(top));
        return t;
    }
    private void warn(LinearLayout p, String s) {
        TextView t = text(p, s, 16, false, 16);
        t.setBackgroundColor(Color.rgb(255, 237, 213));
        t.setPadding(dp(14), dp(12), dp(14), dp(12));
    }
    private Button button(LinearLayout p, String s, boolean big, View.OnClickListener l) { return button(p, s, big, l, 12); }
    private Button button(LinearLayout p, String s, boolean big, View.OnClickListener l, int top) {
        Button b = new Button(this);
        b.setText(s);
        b.setAllCaps(false);
        b.setTextSize(big ? 22 : 17);
        b.setMinHeight(dp(big ? 72 : 54));
        b.setTextColor(big ? Color.WHITE : Color.rgb(28, 25, 23));
        b.setBackgroundTintList(ColorStateList.valueOf(big ? Color.rgb(194, 65, 12) : Color.rgb(243, 240, 237)));
        b.setPadding(dp(16), dp(10), dp(16), dp(10));
        b.setOnClickListener(l);
        p.addView(b, below(top));
        return b;
    }
}
