package za.co.rentmyx.tripalerts;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.robolectric.Shadows.shadowOf;

import android.Manifest;
import android.app.Application;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.location.Location;
import android.location.LocationManager;
import android.media.AudioManager;
import android.os.Looper;
import android.os.SystemClock;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.widget.TextView;
import java.io.File;
import java.io.FileOutputStream;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.android.controller.ServiceController;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;

/** The service and the screen on a made-up phone. */
@RunWith(RobolectricTestRunner.class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = 36, qualifiers = "w384dp-h824dp-450dpi")
public class AppTest {
    static final String DAY = "{\"id\":1,\"title\":\"Day 1: Kroonstad to Bloemfontein\",\"route_km\":100,\"stops\":[{\"km\":50,\"lat\":%s,\"lon\":28,\"name\":\"Near Winburg\",\"say\":\"Shell near Winburg\"}],\"line\":[[-28,28],[%s,28],[%s,28]]}";
    static double lat(double km) { return -28 + km * RideTest.KM; }

    /** Hears what is said; `call`: nothing can be said now. */
    static class Phone extends AlertService {
        final List<String> heard = new ArrayList<>();
        boolean call;
        @Override Speaker newSpeaker() {
            Speaker s = new Speaker(this) {
                @Override boolean say(String text) { if (call) return false; heard.add(text); return true; }
                @Override void afterwards(Runnable r) { r.run(); }
            };
            s.state = Speaker.State.READY;
            return s;
        }
    }

    private final Application app = RuntimeEnvironment.getApplication();
    private ServiceController<Phone> service;

    @Before public void allow() throws Exception {
        shadowOf(app).grantPermissions(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.POST_NOTIFICATIONS);
        shadowOf(app.getSystemService(LocationManager.class)).setProviderEnabled(LocationManager.GPS_PROVIDER, true);
        new Day(String.format(java.util.Locale.US, DAY, lat(50), lat(50), lat(100))).save(app);
    }
    @After public void stop() { if (service != null && AlertService.running != null) service.destroy(); AlertService.running = AlertService.status = null; Day.forget(app); }

    private Phone run(String what) {
        service = Robolectric.buildService(Phone.class, new Intent(app, AlertService.class).setAction(what)).create().startCommand(0, 1);
        shadowOf(Looper.getMainLooper()).idle();
        return service.get();
    }
    private void at(double km) {
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(1));
        Location l = new Location(LocationManager.GPS_PROVIDER);
        l.setLatitude(lat(km)); l.setLongitude(28); l.setAccuracy(5); l.setTime(System.currentTimeMillis()); l.setElapsedRealtimeNanos(SystemClock.elapsedRealtimeNanos());
        shadowOf(app.getSystemService(LocationManager.class)).simulateLocation(l);
        shadowOf(Looper.getMainLooper()).idle();
    }

    @Test public void aWholeDay() {
        Phone p = run(AlertService.DAY);
        assertEquals(android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION, p.getForegroundServiceType());
        for (double k = 0; k < 100 && !shadowOf(p).isStoppedBySelf(); k += 0.05) at(k);
        assertEquals(List.of("Trip alerts is on.", "The next fuel stop is in 50 kilometres, Shell near Winburg.",
            "Fuel stop in 10 kilometres, Shell near Winburg. It's the last one on this road.", "Fuel stop in 2 kilometres, Shell near Winburg.",
            "You're at the end of today's road. Trip alerts is switching off."), p.heard);
        assertTrue(shadowOf(p).isStoppedBySelf());
        service.destroy();
        assertNull(AlertService.running);
    }

    /** A day as the web app gave it (the road from OpenStreetMap, the stops made up). */
    @Test public void aRealRoad() throws Exception {
        String text = new String(AppTest.class.getResourceAsStream("/day.json").readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
        org.json.JSONArray l = new org.json.JSONObject(text).getJSONArray("line");
        double[][] pts = new double[l.length()][];
        for (int i = 0; i < pts.length; i++) pts[i] = new double[] { l.getJSONArray(i).getDouble(0), l.getJSONArray(i).getDouble(1) };
        List<String> said = RideTest.ride(new Day(text).ride(), 110, 0.02, pts);
        assertEquals(said.toString(), 6, said.size());
        assertTrue(said.toString(), said.get(1).contains("Fuel stop in 10 kilometres, Shell near Winburg. The next one is "));
        assertTrue(said.toString(), said.get(2).contains("Fuel stop in 2 kilometres, Shell near Winburg."));
        assertTrue(said.toString(), said.get(3).contains("Fuel stop in 10 kilometres, in Bloemfontein. It's the last one"));
        assertTrue(said.toString(), said.get(5).contains("end of today's road"));
    }

    @Test public void aPhoneCallDelaysAnAlert() {
        Phone p = run(AlertService.DAY);
        at(39); p.call = true; at(40.5); at(42); p.call = false; at(43);
        assertEquals("Fuel stop in 7 kilometres, Shell near Winburg. It's the last one on this road.", p.heard.get(p.heard.size() - 1));
    }

    @Test public void itSaysWhenThePositionIsLost() {
        Phone p = run(AlertService.DAY);
        at(10);
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMinutes(20));
        assertEquals(List.of("I can't find your position. There are no fuel alerts until it's back."), p.heard.subList(2, p.heard.size()));
        at(20);
        assertEquals("Your position is back.", p.heard.get(3));
    }

    @Test public void theTestAlertComesAfterTenSecondsAndStops() {
        Phone p = run(AlertService.HEAR);
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(9));
        assertTrue(p.heard.isEmpty());
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(2));
        assertEquals(1, p.heard.size());
        assertTrue(shadowOf(p).isStoppedBySelf());
    }

    @Test public void theRealSpeakerWaitsForACallAndGivesTheSoundBack() {
        AudioManager a = app.getSystemService(AudioManager.class);
        Speaker s = new Speaker(app);
        assertFalse(s.say("too early"));
        shadowOf(Looper.getMainLooper()).idle();
        s.state = Speaker.State.READY;
        shadowOf(a).setNextFocusRequestResponse(AudioManager.AUDIOFOCUS_REQUEST_FAILED);
        assertFalse(s.say("during a call"));
        shadowOf(a).setNextFocusRequestResponse(AudioManager.AUDIOFOCUS_REQUEST_GRANTED);
        assertTrue(s.say("after it"));
        assertEquals(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK, shadowOf(a).getLastAudioFocusRequest().durationHint);
        s.close();
    }

    // ---------- The screen ----------
    @Test public void screens() throws Exception {
        CookieManager.getInstance().setCookie(Site.url(app), "travel_rider=abc");
        Day.forget(app);
        ActivityController<MainActivity> c = Robolectric.buildActivity(MainActivity.class).setup();
        picture(c.get(), "1-first");
        assertNotNull(find(c.get(), "Choose a day"));
        allow();
        c.pause().resume();
        picture(c.get(), "2-day");
        find(c.get(), "Start").performClick();
        Intent i = shadowOf(app).getNextStartedService();
        assertEquals(AlertService.DAY, i.getAction());
        run(AlertService.DAY);
        at(8);
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(2));
        assertNotNull(find(c.get(), "Next fuel stop: 42 km, Shell near Winburg"));
        picture(c.get(), "3-riding");
        find(c.get(), "Stop").performClick();
        assertEquals(AlertService.STOP, shadowOf(app).getNextStartedService().getAction());
        c.pause().stop().destroy();
    }

    @Test public void withoutThePermissionItAsksAndExplains() {
        shadowOf(app).denyPermissions(Manifest.permission.ACCESS_FINE_LOCATION);
        ActivityController<MainActivity> c = Robolectric.buildActivity(MainActivity.class).setup();
        find(c.get(), "Start").performClick();
        assertNull(shadowOf(app).getNextStartedService());
        assertTrue(List.of(shadowOf(c.get()).getLastRequestedPermission().requestedPermissions).contains(Manifest.permission.ACCESS_FINE_LOCATION));
        c.get().onRequestPermissionsResult(1, new String[] { Manifest.permission.ACCESS_FINE_LOCATION }, new int[] { -1 });
        assertNotNull(find(c.get(), "Trip alerts needs your precise location"));
        c.pause().stop().destroy();
    }

    private static View find(MainActivity a, String text) { return find(a.getWindow().getDecorView(), text); }
    private static View find(View v, String text) {
        if (v instanceof TextView && ((TextView) v).getText().toString().startsWith(text) && (!(v instanceof android.widget.Button) || ((TextView) v).getText().toString().equals(text))) return v;
        if (v instanceof ViewGroup) for (int i = 0; i < ((ViewGroup) v).getChildCount(); i++) { View f = find(((ViewGroup) v).getChildAt(i), text); if (f != null) return f; }
        return null;
    }
    private static void picture(MainActivity a, String name) throws Exception {
        shadowOf(Looper.getMainLooper()).idle();
        View v = a.getWindow().getDecorView();
        Bitmap b = Bitmap.createBitmap(v.getWidth(), v.getHeight(), Bitmap.Config.ARGB_8888);
        v.draw(new Canvas(b));
        File f = new File("build/screens/" + name + ".png");
        f.getParentFile().mkdirs();
        try (FileOutputStream o = new FileOutputStream(f)) { b.compress(Bitmap.CompressFormat.PNG, 100, o); }
    }
}
