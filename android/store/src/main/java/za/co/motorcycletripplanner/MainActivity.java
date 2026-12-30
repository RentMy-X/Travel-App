package za.co.motorcycletripplanner;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.os.Bundle;
import androidx.browser.customtabs.CustomTabColorSchemeParams;
import androidx.browser.customtabs.CustomTabsClient;
import androidx.browser.customtabs.CustomTabsIntent;
import androidx.browser.customtabs.CustomTabsServiceConnection;
import androidx.browser.customtabs.CustomTabsSession;
import androidx.browser.trusted.TrustedWebActivityIntentBuilder;
import java.util.ArrayList;
import java.util.List;

/**
 * Opens the web app full screen in the phone's own browser (a "Trusted Web Activity"). The browser leaves its address bar out when
 * the website names this app in /.well-known/assetlinks.json. This screen only shows for a moment, and closes when the rider comes back to it.
 */
public final class MainActivity extends Activity {
    private static final String CATEGORY = "androidx.browser.trusted.category.TrustedWebActivities";
    private CustomTabsServiceConnection connection;
    private boolean opened;

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        // Android stopped this app while the web app was in front of it: nothing to open again.
        if (saved != null && saved.getBoolean("opened")) { finish(); return; }
        Uri site = Uri.parse(getString(R.string.site));
        String browser = browser();
        if (browser == null) { open(new Intent(Intent.ACTION_VIEW, site)); return; }
        connection = new CustomTabsServiceConnection() {
            @Override public void onCustomTabsServiceConnected(ComponentName name, CustomTabsClient client) {
                if (opened || isFinishing()) return;
                CustomTabsSession session = client.newSession(null);
                if (session == null) { tab(browser, site); return; }
                client.warmup(0);
                try {
                    new TrustedWebActivityIntentBuilder(site).setDefaultColorSchemeParams(colors()).build(session).launchTrustedWebActivity(MainActivity.this);
                    opened = true;
                } catch (ActivityNotFoundException e) { tab(browser, site); }
            }
            @Override public void onServiceDisconnected(ComponentName name) { }
        };
        if (!CustomTabsClient.bindCustomTabsService(this, browser, connection)) { connection = null; tab(browser, site); }
    }

    /** The rider's own browser when it can do this, else another one on the phone that can. Null: none. */
    private String browser() {
        List<String> can = new ArrayList<>();
        Intent service = new Intent("android.support.customtabs.action.CustomTabsService").addCategory(CATEGORY);
        for (ResolveInfo r : getPackageManager().queryIntentServices(service, 0)) can.add(r.serviceInfo.packageName);
        if (can.isEmpty()) return CustomTabsClient.getPackageName(this, null);
        ResolveInfo own = getPackageManager().resolveActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://example.com")).addCategory(Intent.CATEGORY_BROWSABLE), 0);
        return own != null && can.contains(own.activityInfo.packageName) ? own.activityInfo.packageName : can.get(0);
    }

    private CustomTabColorSchemeParams colors() {
        return new CustomTabColorSchemeParams.Builder().setToolbarColor(getColor(R.color.orange)).setNavigationBarColor(getColor(android.R.color.white)).build();
    }

    /** With an address bar, in a browser that can't do it full screen. */
    private void tab(String browser, Uri site) {
        Intent i = new CustomTabsIntent.Builder().setDefaultColorSchemeParams(colors()).build().intent.setPackage(browser).setData(site);
        open(i);
    }

    private void open(Intent i) {
        try { startActivity(i); opened = true; } catch (ActivityNotFoundException e) {
            new AlertDialog.Builder(this).setMessage(R.string.no_browser).setPositiveButton(android.R.string.ok, null).setOnDismissListener(d -> finish()).show();
        }
    }

    @Override protected void onRestart() { super.onRestart(); if (opened) finish(); }

    @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); out.putBoolean("opened", opened); }

    @Override protected void onDestroy() { if (connection != null) unbindService(connection); super.onDestroy(); }
}
