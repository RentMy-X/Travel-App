#!/usr/bin/env bash
# The Play Store app on an emulator: does it open the live web app full screen, and only when the website vouches for it?
# Needs a running emulator with Chrome, and the debug build. Pictures go to test/shots/.
set -euo pipefail
cd "$(dirname "$0")/.."
SITE=https://travel-app-935k.vercel.app APP=za.co.motorcycletripplanner; mkdir -p test/shots
adb install -r store/build/outputs/apk/debug/store-debug.apk
adb shell am set-debug-app --persistent com.android.chrome
flags() { adb shell "echo '_ --disable-fre --no-default-browser-check --no-first-run $1' > /data/local/tmp/chrome-command-line"; adb shell am force-stop com.android.chrome; }
start() { adb shell am force-stop $APP.debug; adb shell am start -W -n $APP.debug/$APP.MainActivity; }
ui() { adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1 || true; adb shell cat /sdcard/ui.xml; }
login() { for _ in $(seq 60); do ui | grep -qi "password" && return; sleep 2; done; echo "The login page doesn't show"; ui; adb exec-out screencap -p > "test/shots/$1.png"; exit 1; }
bar() { ui | grep -qE 'url_bar|title_url_container|travel-app-935k'; }

flags "--disable-digital-asset-link-verification-for-url=$SITE" # as if the website names the debug build
start; login full; sleep 6; adb exec-out screencap -p > test/shots/full.png
if bar; then echo "An address bar shows"; ui; exit 1; fi; echo "Full screen, no address bar"
adb shell input keyevent BACK; sleep 3
adb shell dumpsys activity activities | grep -m1 -E "topResumedActivity|mResumedActivity" | tee /tmp/top
if grep -qE "$APP|chrome" /tmp/top; then echo "Back doesn't leave the app"; exit 1; fi; echo "Back leaves the app"

flags ""; start; login bar; sleep 6; adb exec-out screencap -p > test/shots/bar.png
bar || { echo "No address bar, though the website doesn't name the debug build: this test proves nothing"; ui; exit 1; }
echo "Not vouched for: an address bar, as it should be"
