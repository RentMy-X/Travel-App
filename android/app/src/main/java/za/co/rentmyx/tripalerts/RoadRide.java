package za.co.rentmyx.tripalerts;

import java.util.ArrayList;
import java.util.List;

/** A ride along a planned day: where the rider is on that road, also when it passes the same place twice. */
final class RoadRide extends Ride {
    /** How far from the line still counts as on the road. */
    private static final double ON_KM = 0.12;
    /** A position is first looked for this far back and ahead of the last one. */
    private static final double BACK_KM = 0.5, AHEAD_KM = 2;

    static final class StopAt {
        final double km, lat, lon; final String say;
        StopAt(double km, double lat, double lon, String say) { this.km = km; this.lat = lat; this.lon = lon; this.say = say; }
    }

    private final double[] lat, lon, cum;
    private final List<StopAt> where = new ArrayList<>();

    /** `planKm`: the day's length in the plan, that the stops' km belong to. */
    static RoadRide of(double[] lat, double[] lon, double planKm, List<StopAt> at) {
        double[] cum = new double[lat.length];
        for (int i = 1; i < lat.length; i++) cum[i] = cum[i - 1] + km(lat[i - 1], lon[i - 1], lat[i], lon[i]);
        double total = cum[cum.length - 1], scale = planKm > 0 ? total / planKm : 1;
        List<Stop> stops = new ArrayList<>();
        List<StopAt> sorted = new ArrayList<>(at);
        sorted.sort((a, b) -> Double.compare(a.km, b.km));
        for (StopAt s : sorted) stops.add(new Stop(onLine(lat, lon, cum, s, Math.min(total, s.km * scale)), s.say));
        return new RoadRide(lat, lon, cum, stops, sorted);
    }
    private RoadRide(double[] lat, double[] lon, double[] cum, List<Stop> stops, List<StopAt> where) {
        super(stops, 10, 2, cum[cum.length - 1]);
        this.lat = lat; this.lon = lon; this.cum = cum;
        this.where.addAll(where);
    }

    /** The plan's km are rounded and measured on a rougher line: the point of this line closest to the station, near that km. */
    private static double onLine(double[] lat, double[] lon, double[] cum, StopAt s, double about) {
        double best = 5, km = about;
        for (int i = 1; i < cum.length; i++) {
            if (cum[i] < about - 8 || cum[i - 1] > about + 8) continue;
            double[] p = nearest(lat, lon, cum, i, s.lat, s.lon);
            if (p[0] < best) { best = p[0]; km = p[1]; }
        }
        return km;
    }

    /** From a point to segment i - 1 to i: the distance, and the km along the line there. */
    private static double[] nearest(double[] lat, double[] lon, double[] cum, int i, double la, double lo) {
        double cos = Math.cos(Math.toRadians(la)), ax = (lon[i - 1] - lo) * cos, ay = lat[i - 1] - la, dx = (lon[i] - lon[i - 1]) * cos, dy = lat[i] - lat[i - 1], len = dx * dx + dy * dy;
        double t = len == 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len));
        return new double[] { Math.hypot(ax + t * dx, ay + t * dy) * 111.195, cum[i - 1] + t * (cum[i] - cum[i - 1]) };
    }

    @Override double locate(double la, double lo, double bearing, double speed, double accuracyM) {
        double within = ON_KM + Math.min(accuracyM, 50) / 1000;
        boolean moving = speed > 3 && !Double.isNaN(bearing);
        if (!Double.isNaN(at)) {
            double best = within, km = Double.NaN;
            for (int i = 1; i < cum.length && cum[i - 1] <= at + AHEAD_KM; i++) {
                if (cum[i] < at - BACK_KM || moving && against(i, bearing)) continue;
                double[] p = nearest(lat, lon, cum, i, la, lo);
                if (p[0] < best) { best = p[0]; km = p[1]; }
            }
            if (!Double.isNaN(km)) return km;
        }
        // Not there: anywhere on the road. Each time it passes here is one candidate; the first one ahead counts, else the last one behind.
        double from = Double.isNaN(at) ? 0 : at - BACK_KM, ahead = Double.NaN, behind = Double.NaN, best = within, km = Double.NaN;
        for (int i = 1; i <= cum.length; i++) {
            double[] p = i == cum.length || moving && against(i, bearing) ? null : nearest(lat, lon, cum, i, la, lo);
            if (p != null && p[0] < within) {
                if (p[0] < best) { best = p[0]; km = p[1]; }
            } else if (!Double.isNaN(km)) {
                if (km < from) behind = km; else { ahead = km; break; }
                best = within; km = Double.NaN;
            }
        }
        return Double.isNaN(ahead) ? behind : ahead;
    }

    /** Whether a segment runs the other way than the rider rides. */
    private boolean against(int i, double bearing) {
        double dx = (lon[i] - lon[i - 1]) * Math.cos(Math.toRadians(lat[i])), dy = lat[i] - lat[i - 1];
        if (dx == 0 && dy == 0) return true;
        double d = Math.abs(Math.toDegrees(Math.atan2(dx, dy)) - bearing) % 360;
        return Math.min(d, 360 - d) > 100;
    }

    @Override double straightTo(Stop s, double la, double lo) {
        StopAt w = where.get(stops.indexOf(s));
        return km(la, lo, w.lat, w.lon);
    }
}
