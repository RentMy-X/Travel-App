package za.co.rentmyx.tripalerts;

import android.content.Context;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** The day the rider chose, kept on the phone so that it works without signal. Made by /api/legs/[id]/alerts of the web app. */
final class Day {
    final String title;
    final List<String> stops = new ArrayList<>();
    private final JSONObject json;

    Day(String text) throws JSONException {
        json = new JSONObject(text);
        title = json.getString("title");
        JSONArray s = json.getJSONArray("stops");
        for (int i = 0; i < s.length(); i++) stops.add(s.getJSONObject(i).getString("name") + ", at " + s.getJSONObject(i).getInt("km") + " km");
        if (json.getJSONArray("line").length() < 2) throw new JSONException("no road");
    }

    RoadRide ride() throws JSONException {
        JSONArray l = json.getJSONArray("line"), s = json.getJSONArray("stops");
        double[] lat = new double[l.length()], lon = new double[l.length()];
        for (int i = 0; i < lat.length; i++) { lat[i] = l.getJSONArray(i).getDouble(0); lon[i] = l.getJSONArray(i).getDouble(1); }
        List<RoadRide.StopAt> at = new ArrayList<>();
        for (int i = 0; i < s.length(); i++) {
            JSONObject o = s.getJSONObject(i);
            at.add(new RoadRide.StopAt(o.getDouble("km"), o.getDouble("lat"), o.getDouble("lon"), o.getString("say")));
        }
        return RoadRide.of(lat, lon, json.getDouble("route_km"), at);
    }

    private static File file(Context c) { return new File(c.getFilesDir(), "day.json"); }
    static Day saved(Context c) {
        try { return new Day(new String(Files.readAllBytes(file(c).toPath()), StandardCharsets.UTF_8)); } catch (IOException | JSONException e) { return null; }
    }
    void save(Context c) throws IOException {
        File part = new File(c.getFilesDir(), "day.part");
        Files.write(part.toPath(), json.toString().getBytes(StandardCharsets.UTF_8));
        Files.move(part.toPath(), file(c).toPath(), StandardCopyOption.REPLACE_EXISTING);
    }
    static void forget(Context c) { file(c).delete(); }
}
