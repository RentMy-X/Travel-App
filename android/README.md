# Trip alerts (Android)

A small phone app beside the web app: it speaks the fuel stops of one planned day while a navigation app is on the screen or the screen is off. A web page can't do that, because phones stop giving it the position then.

- The rider logs in on the web app's own login page inside the app. It only reads: `/api/alerts` (the days to come) and `/api/legs/[id]/alerts` (one day's road and stops), kept on the phone for riding without signal.
- `Ride.java` decides what to say and when, `RoadRide.java` finds the rider on the road, `TestRide.java` is the short test ride with made-up stops, which exists only on the phone. No Android in these three.
- `AlertService.java` keeps running with a notification, `Speaker.java` speaks as a navigation app does (music gets softer or pauses).
- Alerts at 10 and 2 km. During a phone call an alert waits until after it. Without a position for 5 minutes it says so.

Build and test (Android SDK 36, Java 17 or newer):

    ./gradlew :app:testDebugUnitTest :app:lintRelease
    ./gradlew :app:assembleDebug && test/phone.sh     # on a running emulator; GitHub does this for every pull request
    ./gradlew :app:assembleRelease                    # the install file, app/build/outputs/apk/release

The install file is signed with a key that isn't in this public repository. `TRIP_ALERTS_SIGNING` points to a `signing.properties` with `storeFile`, `storePassword` and `keyAlias`. Always use the same key, or a phone refuses the update. Raise `versionCode` in `app/build.gradle` for every file that is given to a rider.

Fuel stops only for the time being; gravel and twisty roads can follow the same way.
