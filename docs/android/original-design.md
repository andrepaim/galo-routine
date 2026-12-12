# Galo · Original

[Open the interactive preview](https://galo-routine-spark.web.app/original/) or [install the Android prerelease](https://github.com/andrepaim/galo-routine/releases/tag/android-1.0.0-original.1). This separate demo keeps the earlier web design, which was the design target for the [official Android/Firebase app](../../README.md) until `1.0.0-spark.6` adopted the matchday design. It combines the web app’s child screen, task emojis, confirmation, bouncing stars and news card with the three Android destinations **Hoje**, **Prêmios** and **Notícias**.

On **Hoje**, tap an available task, confirm, and watch the stars give way to the Galo headline. **Prêmios** opens the reward catalog. **Notícias** lets you revisit club news directly. Each story credits its source and has an original article link. The sample articles are bundled for offline use.

The household in this preview is fictional. Demo actions last for the current session. Reloading the page or restarting the app restores the sample routine. The public preview never connects to family accounts. The **Demonstração** control lets you reset and try again. The app installs alongside the Spark and self-hosted editions.

## Implementation and verification

The frontend has its own Vite entry point. It renders the same React pages, Tailwind classes, club badge and celebration component used by the original website. A local data adapter supplies the demonstration family. Android loads the built files from the APK at an application-owned HTTPS origin, and opens external article links in the system browser. Emoji glyphs and system font rendering depend on the device.

From the repository root:

```sh
npm --prefix frontend ci
npm --prefix frontend run build:original
android/prepare-omnishell
cd android
./gradlew -PgaloOriginal=true :original:assembleRelease :original:lintDebug
```

Sign the resulting APK with the existing Galo release script. Hosting builds both frontends with `scripts/build-hosting.sh` after installing their respective locked npm dependencies. The Firebase login site is served at the project root and the original-design preview lives under `/original/`.

The [Android emulator recording](https://github.com/andrepaim/galo-routine/releases/download/android-1.0.0-original.1/galo-original-stars.mp4) shows a four-star task and its headline. The browser comparison exercises the same routine on the original site and the preview at 390 × 844. It checks the area above the Android menu and separately verifies tab navigation, the active indicator, and enlarged text.
