# Path Guard

A simple tower defense game. Enemies walk along the road. Build towers to stop them before they reach the end.

- 3 towers: **Gun** (fast shots), **Frost** (slows enemies), **Cannon** (splash damage). Each tower upgrades 2 times.
- 15 waves. Enemy types: runner, swarm, tank and boss.
- 20 lives, 120 starting gold. Best wave is saved on the device.
- Touch controls (also works with mouse). Keys on desktop: `1` `2` `3` select tower, `Space` start wave, `F` speed, `P` pause, `Esc` deselect.

## Files

| Path | What it is |
| --- | --- |
| `www/` | The game (HTML, CSS, JS). This is all the game code. |
| `server.js` | Small local web server for testing. |
| `android/` | Android project made by Capacitor. It loads `www/` in a WebView. |
| `capacitor.config.json` | App id, app name and web folder. |

## Run in a browser

```bash
npm install
npm start          # http://localhost:3000
```

## Build the Android app (Play Store)

1. Change `appId` in `capacitor.config.json` from `com.example.pathguard` to your own id (for example `com.yourname.pathguard`). Play Store needs an id that only you use.
2. After any change in `www/`, copy the files into the Android project:

   ```bash
   npm run sync
   ```

3. Install **Android Studio**. Open the `android/` folder in it.
4. In Android Studio: **Build > Generate Signed App Bundle / APK**. Pick **Android App Bundle**, make or use your signing key, and build the release `.aab`.
5. In the Google Play Console, create the app and upload the `.aab`.

To make the launcher icon: in Android Studio, right-click `res` and use **New > Image Asset**.

## Notes

- The game is fully offline. It has no ads, no in-app purchases and collects no data.
- No Android build tools are installed in this workspace, so the `.aab` must be built on your computer.
- The launcher icon and splash PNGs and `android/gradle/wrapper/gradle-wrapper.jar` are generated binary files. They are not in this repo. To make the full `android/` folder again: delete `android/`, run `npx cap add android`, then run `npm run sync`.
