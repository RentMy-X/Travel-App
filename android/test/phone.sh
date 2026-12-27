#!/usr/bin/env bash
# The whole way on an emulator: log in, choose a day, start, then ride with another app in front and the screen off.
# Needs a running emulator, the debug build and node. Fails when something isn't spoken by the phone's own voice.
set -euo pipefail
cd "$(dirname "$0")/.."
APP=za.co.rentmyx.tripalerts.debug
node test/site.mjs & SITE=$!; trap 'kill $SITE' EXIT
adb install -r -g app/build/outputs/apk/debug/app-debug.apk
adb logcat -c
tap() { # the middle of what shows this text
  for _ in $(seq 40); do
    adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1 || true
    b=$(adb shell cat /sdcard/ui.xml | tr '>' '\n' | grep -F "text=\"$1" | grep -oE 'bounds="[^"]*"' | tail -1 | grep -oE '[0-9]+' | xargs || true)
    if [ -n "$b" ]; then read -r x1 y1 x2 y2 <<<"$b"; adb shell input tap $(((x1 + x2) / 2)) $(((y1 + y2) / 2)); return; fi
    sleep 1
  done
  echo "Not on the screen: $1"; adb shell cat /sdcard/ui.xml; exit 1
}
heard() { for _ in $(seq "${2:-40}"); do adb logcat -d -s TripAlerts:I | grep -qF "$1" && { echo "heard: $1"; return; }; sleep 1; done; echo "NOT heard: $1"; adb logcat -d | tail -150; exit 1; }
at() { # this many km along the road
  read -r lat lon <<<"$(node -e 'const l=JSON.parse(require("fs").readFileSync("app/src/test/resources/day.json")).line,R=Math.PI/180,k=(a,b)=>Math.hypot(a[0]-b[0],(a[1]-b[1])*Math.cos(a[0]*R))*111.195;let c=0;for(let i=1;i<l.length;i++){const d=k(l[i-1],l[i]),t=(+process.argv[1]-c)/d;if(t<=1){console.log(l[i-1].map((x,j)=>x+(l[i][j]-x)*t).join(" "));break}c+=d}' "$1")"
  adb emu geo fix "$lon" "$lat" >/dev/null; sleep "${2:-4}"
}
adb shell am start -W -n $APP/za.co.rentmyx.tripalerts.MainActivity
tap "Log in and choose a day"; tap "Let me in"; tap "Day 1"
at 0.1 1
tap "Start"
heard "Trip alerts is on."; at 0.2; heard "The next fuel stop is in"
adb shell input keyevent HOME; adb shell am start -a android.settings.SETTINGS >/dev/null; sleep 3
at 50; at 108; heard "Fuel stop in 8 kilometres, Shell near Winburg. The next one"
adb shell input keyevent SLEEP; sleep 15; adb shell dumpsys power | grep -m1 mWakefulness=
at 114.2; heard "Fuel stop in 2 kilometres, Shell near Winburg."; at 199.5; heard "in Bloemfontein. It's the last one"
sleep 8
adb shell dumpsys activity services $APP | grep -E "isForeground|types=" | head -3
adb logcat -d -s TripAlerts:I | tail -30
n=$(adb logcat -d -s TripAlerts:I | grep -c "(spoken)"); echo "$n texts spoken by the phone"; [ "$n" -ge 5 ]
