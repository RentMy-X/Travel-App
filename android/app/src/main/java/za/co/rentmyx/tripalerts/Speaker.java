package za.co.rentmyx.tripalerts;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.util.Log;
import java.util.Locale;

/** Speaks as a navigation app does: music gets softer or pauses for it, and the sound goes where the phone's sound goes (Bluetooth too). */
class Speaker {
    /** A Bluetooth connection that was silent swallows the first moment of sound. */
    private static final int WAKE_MS = 500;

    enum State { STARTING, READY, NO_VOICE }
    State state = State.STARTING;
    private final AudioManager audio;
    private final AudioFocusRequest focus;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final TextToSpeech tts;
    private int waiting;
    private Runnable whenQuiet;

    Speaker(Context c) {
        AudioAttributes how = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build();
        audio = c.getSystemService(AudioManager.class);
        focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK).setAudioAttributes(how).setOnAudioFocusChangeListener(f -> { }).build();
        tts = new TextToSpeech(c, status -> main.post(() -> ready(status, how)));
    }

    private void ready(int status, AudioAttributes how) {
        if (status == TextToSpeech.SUCCESS) for (Locale l : new Locale[] { new Locale("en", "ZA"), Locale.UK, Locale.US }) {
            if (tts.setLanguage(l) < TextToSpeech.LANG_AVAILABLE) continue;
            tts.setAudioAttributes(how);
            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override public void onStart(String id) { }
                @Override public void onDone(String id) { if (id.equals("text")) Log.i("TripAlerts", "(spoken)"); main.post(Speaker.this::done); }
                @Override public void onError(String id) { main.post(Speaker.this::done); }
                @Override public void onStop(String id, boolean interrupted) { main.post(Speaker.this::done); }
            });
            state = State.READY;
            return;
        }
        state = State.NO_VOICE;
    }

    /** False when it can't be spoken now (no voice yet, or a phone call): try again later. */
    boolean say(String text) {
        if (state != State.READY || audio.requestAudioFocus(focus) != AudioManager.AUDIOFOCUS_REQUEST_GRANTED) return false;
        tts.playSilentUtterance(WAKE_MS, TextToSpeech.QUEUE_ADD, "wake");
        waiting++;
        if (tts.speak(text, TextToSpeech.QUEUE_ADD, null, "text") == TextToSpeech.SUCCESS) { waiting++; return true; }
        return false;
    }

    private void done() {
        waiting = Math.max(0, waiting - 1);
        if (waiting > 0) return;
        audio.abandonAudioFocusRequest(focus);
        if (whenQuiet != null) { Runnable r = whenQuiet; whenQuiet = null; r.run(); }
    }

    /** Runs it once everything has been said. */
    void afterwards(Runnable r) { if (waiting == 0) r.run(); else whenQuiet = r; }

    void close() { whenQuiet = null; tts.stop(); tts.shutdown(); audio.abandonAudioFocusRequest(focus); }
}
