package za.co.rentmyx.tripalerts;

import android.content.Context;
import android.webkit.CookieManager;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONException;
import org.json.JSONObject;

/** The web app. The rider logs in on its own login page; this app only reads, with the login that page leaves in the browser part of the app. */
final class Site {
    static final class LoggedOut extends Exception { }
    /** Something to show the rider as it is. */
    static final class Problem extends Exception { Problem(String s) { super(s); } }

    private static final String LOGIN = "travel_rider=";

    static String url(Context c) { return c.getString(R.string.site); }
    static boolean loggedIn(Context c) { return cookie(c) != null; }
    static void logOut(Runnable then) { CookieManager m = CookieManager.getInstance(); m.removeAllCookies(gone -> { m.flush(); then.run(); }); }

    private static String cookie(Context c) {
        String all = CookieManager.getInstance().getCookie(url(c));
        if (all != null) for (String s : all.split(";\\s*")) if (s.startsWith(LOGIN) && s.length() > LOGIN.length()) return s;
        return null;
    }

    /** Not on the main thread: a day's road can take the server most of a minute. */
    static String get(Context c, String path) throws LoggedOut, Problem {
        String login = cookie(c);
        if (login == null) throw new LoggedOut();
        try {
            HttpURLConnection h = (HttpURLConnection) new URL(url(c) + path).openConnection();
            try {
                h.setInstanceFollowRedirects(false);
                h.setConnectTimeout(15_000);
                h.setReadTimeout(70_000);
                h.setRequestProperty("Cookie", login);
                int code = h.getResponseCode();
                if (code >= 300 && code < 400) throw new LoggedOut();
                String text = read(code < 400 ? h.getInputStream() : h.getErrorStream());
                if (code == 200) return text;
                String says = null;
                try { says = new JSONObject(text).getString("error"); } catch (JSONException e) { /* not one of the app's own answers */ }
                throw new Problem(says != null ? says : "The trip app didn't answer. Try again in a minute.");
            } finally { h.disconnect(); }
        } catch (IOException e) { throw new Problem("No connection. Check your internet and try again."); }
    }

    private static String read(InputStream in) throws IOException {
        if (in == null) return "";
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] b = new byte[16384];
        for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
        in.close();
        return new String(out.toByteArray(), StandardCharsets.UTF_8);
    }
}
