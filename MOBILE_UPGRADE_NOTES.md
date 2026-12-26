# Apex Duel Ultimate v1.4.0 — Android + Asset Optimization

## Applied from the supplied Upgrade Playbook

### Already present in v1.3.0 (kept; not duplicated)
- Android Capacitor lifecycle pause/resume handling and immersive landscape mode.
- Web-only service-worker registration (native Capacitor already skips it).
- ACES filmic tone mapping, mobile-aware render resolution, adaptive FPS/resolution scaling and quality presets.
- Anisotropic texture filtering and mobile shadow-map quality tiers.
- Physical car paint with clearcoat/iridescence, premium glass and metallic components.
- Pooled/instanced smoke, sparks and rain particles with reusable scratch objects.
- Speed-sensitive camera FOV changes for boost and showroom.
- Track chunk streaming and disposal already present.

### Newly applied in v1.4.0
- Android requests the highest supported refresh mode for the current panel resolution (device/OS may override this request).
- Sustained-performance hint on Android N+; actual thermal behavior remains device-controlled.
- Hardware WebView layer, no overscroll/scrollbars/zoom, and game-category manifest metadata.
- Release R8 minification, resource shrinking and PNG crunching.
- Three.js split into a separate Vite vendor chunk; production console/debugger statements dropped.
- 19 referenced JPG/PNG assets converted to WebP with category-specific dimensions/quality.
- Image references updated and old raster originals removed from `public/assets`.
- Service-worker cache version bumped; car-card images removed from install-time precache so they load on demand and enter runtime cache only when requested.
- Race loading stage now asynchronously precompiles shaders after grid setup, with a safe fallback for mobile drivers that reject async compilation.
- Android/package version updated to 1.4.0 / versionCode 4.

## Asset conversion result
- 19 source images converted.
- Approximate total reduction across those source files: 12.52 MB (before compression of the final APK).
- WebP conversion keeps alpha where present; visual quality should still be checked on-device for each display and GPU.

## Intentionally not applied blindly
- `android:largeHeap="true"`: not enabled; it can mask leaks and increase memory/GC pressure rather than improve frame pacing.
- A second `graphicsProfile.ts`: not added because the existing `RaceWorld` quality/adaptive scaler already owns these settings; duplicating it risks conflicting renderer state.
- A separate `legacyAssets` dynamic import: no live imports of `legacyAssets.ts` were found in the application entry/source graph, so adding a loader would be dead code.
- A second particle pool or camera-FOV implementation: existing implementations retained.

## Build and device validation
Run from the project root:

```bash
npm install
npm run lint
npm run build
npx cap sync android
cd android
./gradlew assembleDebug
```

For release (after testing debug on a real device):

```bash
./gradlew assembleRelease
```

APK compilation and physical-device FPS/thermal testing were not available in this editing environment. High refresh rate is a request, not a guarantee; Android vendor policies and game performance determine the actual delivered frame rate.
