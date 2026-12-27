package za.co.rentmyx.tripalerts;

import java.util.List;
import java.util.Locale;

/**
 * Decides what to say and when, from the rider's positions alone. No Android in here, so that whole rides can be tried on a computer
 * (RideTest). A ride along a planned road is a RoadRide, the short test ride a TestRide.
 */
abstract class Ride {
    static final class Stop {
        final double km;
        /** "Shell in Coligny"; "" when nothing is known about it. */
        final String say;
        /** 0: nothing said yet, 1: said from far, 2: said from near. */
        int told;
        Stop(double km, String say) { this.km = km; this.say = say; }
    }

    /** Fixes in a row (about a second apart) away from the road before the rider counts as off it: a bad fix or two mean nothing. */
    static final int OFF_FIXES = 10;

    final List<Stop> stops;
    /** Where to speak, in km before a stop. */
    final double far, near, total;
    /** Where the rider is along the ride, in km; NaN until that is known. */
    double at = Double.NaN;
    boolean finished;
    private int off;
    private boolean begun, toldOff, wasUnder;
    private Runnable undo = () -> { };

    Ride(List<Stop> stops, double far, double near, double total) { this.stops = stops; this.far = far; this.near = near; this.total = total; }

    /** The position in km along the ride, or NaN when the rider isn't on it. */
    abstract double locate(double lat, double lon, double bearing, double speed, double accuracyM);
    /** Straight to a stop, for a rider who left the road; NaN when that can't be said. */
    double straightTo(Stop s, double lat, double lon) { return Double.NaN; }
    String word() { return "fuel stop"; }
    String endText() { return "You're at the end of today's road. Trip alerts is switching off."; }

    /** A new position. Answers what to say now, or null. Bearing and speed are NaN or 0 when unknown. */
    final String fix(double lat, double lon, double bearing, double speedMs, double accuracyM) {
        if (finished || accuracyM > 100) return null;
        double km = locate(lat, lon, bearing, speedMs, accuracyM);
        if (Double.isNaN(km)) {
            off++;
            if (off < OFF_FIXES) return null;
            if (!begun) {
                if (toldOff) return null;
                toldOff = true;
                undo = () -> toldOff = false;
                return "You're not on the planned road yet. Alerts start when you are.";
            }
            Stop s = next();
            double left = s == null ? Double.NaN : straightTo(s, lat, lon);
            return Double.isNaN(left) ? null : alert(s, left, true);
        }
        off = 0;
        at = km;
        if (at < total - 1) wasUnder = true;
        for (Stop s : stops) { // a rider who turned back hears it again
            double left = s.km - at;
            if (left > far + 1) s.told = 0; else if (left > near + 1 && s.told == 2) s.told = 1;
        }
        Stop s = next();
        if (!begun) {
            begun = true;
            undo = () -> begun = false;
            if (s == null) return "There are no " + word() + "s ahead on this road.";
            int was = s.told;
            double left = s.km - at;
            s.told = left <= near ? 2 : left <= far ? 1 : 0;
            undo = () -> { begun = false; s.told = was; };
            return "The next " + word() + " is in " + distance(left) + place(s) + ".";
        }
        if (wasUnder && at >= total - 0.3 * Math.min(1, near)) { // the last few hundred metres
            finished = true;
            undo = () -> finished = false;
            return endText();
        }
        return s == null ? null : alert(s, s.km - at, false);
    }

    /** The last text couldn't be spoken (a phone call): forget that it was said, so that it comes again with the distance of then. */
    final void unsay() { undo.run(); undo = () -> { }; }

    private String alert(Stop s, double left, boolean straight) {
        int now = left <= near ? 2 : left <= far ? 1 : 0, was = s.told;
        if (now <= was) return null;
        s.told = now;
        undo = () -> s.told = was;
        String text = cap(word()) + " in " + (straight ? "about " : "") + distance(left) + (straight ? " in a straight line" : "") + place(s) + ".";
        return now == 2 ? text : text + " " + after(s);
    }

    private String after(Stop s) {
        int i = stops.indexOf(s);
        return i + 1 < stops.size() ? "The next one is " + distance(stops.get(i + 1).km - s.km) + " further." : "It's the last one on this road.";
    }

    /** The first stop that isn't behind the rider. */
    final Stop next() {
        double from = Double.isNaN(at) ? 0 : at;
        for (Stop s : stops) if (s.km - from > -0.05) return s;
        return null;
    }

    /** For the screen and the notification. */
    final String status() {
        if (finished) return "Finished";
        if (!begun) return off >= OFF_FIXES ? "Not on the planned road yet" : "Looking for your position";
        Stop s = next();
        if (s == null) return "No more " + word() + "s ahead";
        if (off >= OFF_FIXES) return "Away from the planned road";
        double left = Math.max(0, s.km - at);
        return "Next " + word() + ": " + String.format(Locale.US, left < 10 ? "%.1f km" : "%.0f km", left) + (s.say.isEmpty() ? "" : ", " + s.say);
    }

    static String distance(double km) {
        if (km >= 1.25 && km < 1.75) return "1.5 kilometres";
        if (km >= 0.95) { long n = Math.round(km); return n + (n == 1 ? " kilometre" : " kilometres"); }
        return Math.max(100, Math.round(km * 10) * 100) + " metres";
    }
    private static String place(Stop s) { return s.say.isEmpty() ? "" : ", " + s.say; }
    private static String cap(String s) { return Character.toUpperCase(s.charAt(0)) + s.substring(1); }

    static double km(double aLat, double aLon, double bLat, double bLon) {
        double la = Math.toRadians(aLat), lb = Math.toRadians(bLat), dLat = lb - la, dLon = Math.toRadians(bLon - aLon);
        double h = Math.pow(Math.sin(dLat / 2), 2) + Math.cos(la) * Math.cos(lb) * Math.pow(Math.sin(dLon / 2), 2);
        return 2 * 6371 * Math.asin(Math.sqrt(h));
    }
}
