package za.co.rentmyx.tripalerts;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import org.junit.Test;

public class RideTest {
    static final double KM = 1 / 111.195; // a km north, in degrees

    /** Rides along points at a speed, a fix a second, and answers what was said with the km ridden. */
    static List<String> ride(Ride r, double kmh, double noiseKm, double[]... pts) {
        List<String> said = new ArrayList<>();
        double ridden = 0;
        for (int i = 1; i < pts.length; i++) {
            double d = Ride.km(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]), step = kmh / 3600;
            double b = Math.toDegrees(Math.atan2((pts[i][1] - pts[i - 1][1]) * Math.cos(Math.toRadians(pts[i][0])), pts[i][0] - pts[i - 1][0]));
            int n = 0;
            for (double k = 0; k < d; k += step, n++) {
                double t = k / d, off = noiseKm * KM * Math.sin(n * 1.7);
                String s = r.fix(pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t + off, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t + off, (b + 360) % 360, kmh / 3.6, 5);
                if (s != null) said.add(Math.round((ridden + k) * 10) / 10.0 + " " + s);
            }
            ridden += d;
        }
        return said;
    }
    static double[] p(double northKm, double eastKm) { return new double[] { -28 + northKm * KM, 28 + eastKm * KM / Math.cos(Math.toRadians(28)) }; }
    /** A road through these points, with a point about every 200 m. */
    static RoadRide road(List<RoadRide.StopAt> stops, double planKm, double[]... pts) {
        List<double[]> all = new ArrayList<>();
        for (int i = 1; i < pts.length; i++) {
            int n = (int) Math.ceil(Ride.km(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]) / 0.2);
            for (int k = 0; k < n; k++) all.add(new double[] { pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k / n, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k / n });
        }
        all.add(pts[pts.length - 1]);
        return RoadRide.of(all.stream().mapToDouble(x -> x[0]).toArray(), all.stream().mapToDouble(x -> x[1]).toArray(), planKm, stops);
    }
    static RoadRide.StopAt stop(double km, double[] at, String say) { return new RoadRide.StopAt(km, at[0], at[1], say); }

    @Test public void speaksAtTenAndTwoKilometres() {
        RoadRide r = road(Arrays.asList(stop(49, p(50, 0.05), "Shell in Coligny"), stop(148, p(150, 0), "near Laingsburg")), 198, p(0, 0), p(200, 0));
        assertEquals(Arrays.asList(
            "0.0 The next fuel stop is in 50 kilometres, Shell in Coligny.",
            "40.0 Fuel stop in 10 kilometres, Shell in Coligny. The next one is 100 kilometres further.",
            "48.0 Fuel stop in 2 kilometres, Shell in Coligny.",
            "140.0 Fuel stop in 10 kilometres, near Laingsburg. It's the last one on this road.",
            "148.0 Fuel stop in 2 kilometres, near Laingsburg.",
            "199.7 You're at the end of today's road. Trip alerts is switching off."), ride(r, 120, 0.02, p(0, 0), p(200, 0)));
        assertTrue(r.finished);
    }

    @Test public void startingCloseSaysItOnce() {
        RoadRide r = road(Arrays.asList(stop(5, p(5, 0), "")), 50, p(0, 0), p(50, 0));
        assertEquals(Arrays.asList("0.0 The next fuel stop is in 5 kilometres.", "3.0 Fuel stop in 2 kilometres."), ride(r, 60, 0, p(0, 0), p(20, 0)));
    }

    @Test public void thereAndBackOnTheSameRoad() {
        // 60 km out and back; the only stop is on the way back, 20 km from home. It must stay silent when passed on the way out.
        RoadRide r = road(Arrays.asList(stop(100, p(20, 0), "Engen in Brits")), 120, p(0, 0), p(60, 0), p(0, 0));
        assertEquals(Arrays.asList("0.0 The next fuel stop is in 100 kilometres, Engen in Brits.",
            "90.0 Fuel stop in 10 kilometres, Engen in Brits. It's the last one on this road.", "98.0 Fuel stop in 2 kilometres, Engen in Brits.",
            "119.7 You're at the end of today's road. Trip alerts is switching off."), ride(r, 100, 0.01, p(0, 0), p(60, 0), p(0, 0)));
    }

    @Test public void aLoopDoesNotEndAtTheStart() {
        RoadRide r = road(new ArrayList<>(), 40, p(0, 0), p(10, 0), p(10, 10), p(0, 10), p(0, 0));
        assertEquals(Arrays.asList("0.0 There are no fuel stops ahead on this road."), ride(r, 80, 0, p(0, 0), p(10, 0), p(10, 5)));
    }

    @Test public void startedAgainHalfway() {
        RoadRide r = road(Arrays.asList(stop(50, p(50, 0), "A"), stop(90, p(90, 0), "B")), 100, p(0, 0), p(100, 0));
        assertEquals("0.0 The next fuel stop is in 25 kilometres, B.", ride(r, 100, 0, p(65, 0), p(70, 0)).get(0));
    }

    @Test public void aDetourAroundTheStopStillWarns() {
        RoadRide r = road(Arrays.asList(stop(50, p(50, 0), "Shell in Coligny")), 100, p(0, 0), p(100, 0));
        List<String> said = ride(r, 100, 0, p(0, 0), p(30, 0), p(30, 3), p(60, 3), p(60, 0), p(70, 0));
        assertEquals(said.toString(), 2, said.size());
        assertTrue(said.toString(), said.get(1).contains("Fuel stop in about 10 kilometres in a straight line, Shell in Coligny."));
    }

    @Test public void turningBackSaysItAgain() {
        RoadRide r = road(Arrays.asList(stop(50, p(50, 0), "A")), 100, p(0, 0), p(100, 0));
        List<String> said = ride(r, 100, 0, p(30, 0), p(42, 0), p(30, 0), p(49, 0));
        assertEquals(said.toString(), 4, said.size());
        assertTrue(said.toString(), said.get(2).contains("Fuel stop in 10 kilometres"));
    }

    @Test public void notOnTheRoadYet() {
        RoadRide r = road(Arrays.asList(stop(50, p(50, 0), "A")), 100, p(0, 0), p(100, 0));
        assertEquals(Arrays.asList("0.3 You're not on the planned road yet. Alerts start when you are.", "2.9 The next fuel stop is in 50 kilometres, A."), ride(r, 100, 0, p(0, 3), p(0, 0), p(1, 0)));
    }

    @Test public void afterATunnelItGoesOn() {
        RoadRide r = road(Arrays.asList(stop(50, p(50, 0), "A")), 100, p(0, 0), p(100, 0));
        ride(r, 100, 0, p(0, 0), p(20, 0));
        assertTrue(ride(r, 100, 0, p(41, 0), p(42, 0)).get(0).contains("Fuel stop in 9 kilometres, A."));
    }

    @Test public void aCallOnlyDelaysIt() {
        RoadRide r = road(Arrays.asList(stop(50, p(50, 0), "A")), 100, p(0, 0), p(100, 0));
        ride(r, 100, 0, p(0, 0), p(39.9, 0));
        double[] a = p(40.2, 0), b = p(43, 0);
        assertEquals("Fuel stop in 10 kilometres, A. It's the last one on this road.", r.fix(a[0], a[1], 0, 30, 5));
        r.unsay();
        assertEquals("Fuel stop in 7 kilometres, A. It's the last one on this road.", ride(r, 100, 0, p(41, 0), b, p(43.2, 0)).isEmpty() ? null : last(r));
    }
    /** What it would say after unsay at 43 km. */
    private static String last(Ride r) { r.unsay(); double[] b = p(43, 0); return r.fix(b[0], b[1], 0, 30, 5); }

    @Test public void theTestRideNeedsNoRoad() {
        TestRide r = new TestRide();
        assertEquals(Arrays.asList("0.0 The next test stop is in 1.5 kilometres, number one.", "0.5 Test stop in 1 kilometre, number one. The next one is 1.5 kilometres further.",
            "1.2 Test stop in 300 metres, number one.", "2.0 Test stop in 1 kilometre, number two. It's the last one on this road.", "2.7 Test stop in 300 metres, number two.",
            "3.0 That's the end of the test ride. Trip alerts is switching off."), ride(r, 50, 0, p(0, 0), p(1, 0), p(1, 1), p(0, 1), p(0, 0)));
        assertTrue(r.finished);
    }

    @Test public void standingStillIsNotRiding() {
        TestRide r = new TestRide();
        for (int i = 0; i < 3600; i++) r.fix(-28 + Math.sin(i) * 0.005 * KM, 28, Double.NaN, 0, 8);
        assertEquals(0, r.at, 0.001);
    }
}
