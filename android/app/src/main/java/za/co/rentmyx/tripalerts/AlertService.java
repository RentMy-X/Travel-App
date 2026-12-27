package za.co.rentmyx.tripalerts;

import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.util.Log;
import java.util.ArrayDeque;
import org.json.JSONException;

/**
 * Keeps following the rider and speaking while another app is on the screen or the screen is off. Android allows that for a service that
 * is started from the screen and shows a notification for as long as it runs. It never starts by itself.
 */
public class AlertService extends Service implements LocationListener {
    static final String DAY = "day", TEST = "test", HEAR = "hear", STOP = "stop";
    /** What runs now, for the screen: null when nothing does. */
    static String running, status;

    private static final String TAG = "TripAlerts", CHANNEL = "ride";
    private static final int NOTE = 1, HEAR_AFTER_MS = 10_000, TICK_MS = 5_000;
    /** Longer without a position than in any tunnel here: say so, because no alert will come. */
    private static final long LOST_MS = 5 * 60_000;

    Speaker speaker;
    private Ride ride;
    private final ArrayDeque<String> texts = new ArrayDeque<>(); // that don't depend on the place
    private final Handler main = new Handler(Looper.getMainLooper());
    private PowerManager.WakeLock awake;
    private LocationManager gps;
    private long lastFix;
    private boolean lost, ending;
    private String shown = "";

    @Override public IBinder onBind(Intent i) { return null; }
    static Intent of(Context c, String what) { return new Intent(c, AlertService.class).setAction(what); }

    @SuppressLint({ "MissingPermission", "WakelockTimeout" }) // the screen asks for the permission first; the lock lasts as long as the ride
    @Override public int onStartCommand(Intent i, int flags, int id) {
        String what = i == null ? STOP : i.getAction();
        if (STOP.equals(what)) { stopSelf(); return START_NOT_STICKY; }
        if (running != null) return START_NOT_STICKY;
        try { startForeground(NOTE, note("Starting"), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION); } catch (RuntimeException e) {
            Log.e(TAG, "Android refused to start", e);
            stopSelf();
            return START_NOT_STICKY;
        }
        running = what;
        show("Starting");
        awake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "tripalerts:ride");
        awake.acquire();
        speaker = newSpeaker();
        if (HEAR.equals(what)) {
            show("You'll hear a test alert in 10 seconds");
            main.postDelayed(() -> { texts.add("This is a test alert. Fuel stop in 10 kilometres."); ending = true; tick(); }, HEAR_AFTER_MS);
            return START_NOT_STICKY;
        }
        if (TEST.equals(what)) ride = new TestRide();
        else try { ride = Day.saved(this).ride(); } catch (JSONException | RuntimeException e) { Log.e(TAG, "The saved day can't be read", e); stopSelf(); return START_NOT_STICKY; }
        texts.add("Trip alerts is on.");
        gps = getSystemService(LocationManager.class);
        lastFix = SystemClock.elapsedRealtime();
        gps.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000, 0, this, Looper.getMainLooper());
        if (!gps.isProviderEnabled(LocationManager.GPS_PROVIDER)) onProviderDisabled(LocationManager.GPS_PROVIDER);
        tick();
        return START_NOT_STICKY;
    }
    Speaker newSpeaker() { return new Speaker(this); }

    @Override public void onLocationChanged(Location l) {
        if (ride == null || ending) return;
        lastFix = SystemClock.elapsedRealtime();
        if (lost) { lost = false; texts.add("Your position is back."); }
        flush();
        if (!texts.isEmpty()) return; // one after the other, and the distance is then the one of that moment
        String text = ride.fix(l.getLatitude(), l.getLongitude(), l.hasBearing() ? l.getBearing() : Double.NaN, l.hasSpeed() ? l.getSpeed() : 0, l.hasAccuracy() ? l.getAccuracy() : 50);
        if (text != null && !speaker.say(text)) ride.unsay();
        else if (text != null) Log.i(TAG, text);
        show(ride.status());
        if (ride.finished) { ending = true; tick(); }
    }

    /** Also when no position comes: texts that are waiting, a lost position, and the end. */
    private void tick() {
        main.removeCallbacks(ticker);
        if (ride != null && !ending && !lost && SystemClock.elapsedRealtime() - lastFix > LOST_MS) {
            lost = true;
            texts.add("I can't find your position. There are no fuel alerts until it's back.");
            show("Can't find your position");
        }
        flush();
        if (speaker.state == Speaker.State.NO_VOICE) show("This phone has no English voice");
        if (ending && (texts.isEmpty() || speaker.state == Speaker.State.NO_VOICE)) { speaker.afterwards(this::stopSelf); return; }
        main.postDelayed(ticker, ending || speaker.state == Speaker.State.STARTING ? 500 : TICK_MS);
    }
    private final Runnable ticker = this::tick;
    private void flush() {
        while (!texts.isEmpty() && speaker.say(texts.peek())) Log.i(TAG, texts.poll());
    }

    @Override public void onProviderDisabled(String p) {
        if (lost) return;
        lost = true;
        texts.add("Location is switched off on your phone. There are no fuel alerts until it's on.");
        show("Location is switched off");
        flush();
    }
    @Override public void onProviderEnabled(String p) { }
    @SuppressWarnings("deprecation") @Override public void onStatusChanged(String p, int s, Bundle b) { } // still called by Android 10

    private void show(String text) {
        status = text;
        if (text.equals(shown)) return;
        shown = text;
        getSystemService(NotificationManager.class).notify(NOTE, note(text));
    }
    private Notification note(String text) {
        getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel(CHANNEL, "While you ride", NotificationManager.IMPORTANCE_LOW));
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        PendingIntent stop = PendingIntent.getService(this, 1, of(this, STOP), PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Builder(this, CHANNEL).setSmallIcon(R.drawable.ic_alert).setColor(getColor(R.color.orange)).setContentTitle("Trip alerts is on").setContentText(text)
            .setOngoing(true).setOnlyAlertOnce(true).setCategory(Notification.CATEGORY_NAVIGATION).setContentIntent(open)
            .addAction(new Notification.Action.Builder(null, "Stop", stop).build()).build();
    }

    @Override public void onDestroy() {
        main.removeCallbacksAndMessages(null);
        if (gps != null) gps.removeUpdates(this);
        if (speaker != null) speaker.close();
        if (awake != null && awake.isHeld()) awake.release();
        running = status = null;
        super.onDestroy();
    }
}
