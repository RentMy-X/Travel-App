package za.co.rentmyx.tripalerts;

import java.util.Arrays;

/**
 * A short ride to try the alerts, on any road and in any direction: two made-up stops, by the distance ridden. It exists only here,
 * on the phone; nothing about it is sent anywhere, so it can't end up in a trip.
 */
final class TestRide extends Ride {
    static final double FIRST = 1.5, SECOND = 3;
    private double lat = Double.NaN, lon, ridden;

    TestRide() { super(Arrays.asList(new Stop(FIRST, "number one"), new Stop(SECOND, "number two")), 1, 0.3, SECOND + 0.05); }

    @Override double locate(double la, double lo, double bearing, double speed, double accuracyM) {
        if (accuracyM > 30) return ridden;
        if (Double.isNaN(lat)) { lat = la; lon = lo; return 0; }
        double d = km(lat, lon, la, lo);
        if (d >= 0.02) { ridden += d; lat = la; lon = lo; } // less is only the position wandering at a standstill
        return ridden;
    }
    @Override String word() { return "test stop"; }
    @Override String endText() { return "That's the end of the test ride. Trip alerts is switching off."; }
}
