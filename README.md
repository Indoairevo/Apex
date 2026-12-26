# Apex Duel — Ultimate Edition

A mobile-first 3D circuit racing game built with **Three.js**, **TypeScript**, **Vite**, and **Capacitor**. The Android project is included in `android/`.

## What is included

- Six selectable circuits, multiple race modes, dynamic weather, day / sunset / night lighting, and AI rivals.
- Fourteen selectable Supra and EB110 variants, a 3D garage, paint and performance customization, and persistent player progression.
- Touch steering, accelerator, brake, drift and nitro controls, plus keyboard and Bluetooth gamepad support.
- Adaptive mobile render resolution, quality presets, lazy-loaded car geometry, and streamed / disposed track sectors.
- First-boot car streaming progress tied to downloaded and decoded model data, with an accessible indeterminate fallback when byte totals are unavailable.
- Instanced track scenery and pooled impact particles to keep repeated effects lightweight.
- Android immersive landscape mode, app lifecycle pause handling, and offline PWA support.
- Release builds are bounded to a maximum APK size of 1 GB; CI rejects any APK above that limit and the local `npm run size:check` command reports the current bundle/APK size.

## Run and validate

Requirements: Node.js 20+, Android Studio with a compatible Android SDK, and Java 21 for Android builds.

```bash
npm ci
npm run lint
npm run build
```

For Android, sync the web bundle and build a debug APK:

```bash
npx cap sync android
cd android
./gradlew assembleDebug
```

The APK is written to `android/app/build/outputs/apk/debug/`. Device frame rate, thermal behavior, GPU limits, and Android WebView versions vary; always test on the intended phones.

## Project structure

- `src/game/` — race simulation, vehicles, tracks, rendering, audio, HUD, and save data.
- `src/index.ts` and `src/index.css` — application bootstrap and interface styling.
- `public/assets/` — local WebP textures and on-demand vehicle geometry.
- `android/` — Capacitor Android application.
- `Apex-Duel-Ultimate-Package/` — legacy standalone HTML package retained for compatibility.

See [the mobile-first game roadmap](MOBILE_GAME_ROADMAP.md) for prioritized performance, graphics, track, vehicle, and release work.
Open
