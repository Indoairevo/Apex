# Mobile-first game roadmap

## Goal

Raise visual and gameplay quality toward a premium racing game while keeping Android frame pacing, memory use, touch responsiveness, and install size ahead of desktop-only effects. "AAA realistic" is the direction; each feature must scale down cleanly rather than requiring flagship hardware.

## Starting point

The current game already has six circuits, 14 car variants, multiple race modes, weather and time-of-day settings, AI opponents, a Three.js renderer, adaptive mobile render resolution, quality presets, streamed track sectors, instanced scenery, pooled impact particles, lazy vehicle geometry, and a Capacitor Android shell. Preserve these systems and extend them instead of adding duplicate renderers, effect stacks, or asset loaders.

## Phased plan

### 1. Lock down the baseline and measure real devices

- Make the source, dependencies, and Android build reproducible from the repository.
- Record startup time, scene-load time, average and 1% low frame rate, peak memory, APK size, and thermal behavior on one low-, mid-, and high-tier Android device.
- Test a representative busy scene (night/rain, rivals, effects) as well as a clear daytime track; use repeatable 5-minute runs.
- Acceptance: debug APK builds from a clean checkout; no uncaught runtime errors; inputs and pause/resume work after app switching.

### 2. Protect frame pacing and memory first

- Keep simulation independent from render resolution; tune adaptive scaling based on sustained frame-time samples, not single-frame spikes.
- Apply adaptive render scale to both the main renderer and the MAX post-processing composer; reduce weather particle budgets in step with the active render scale.
- Set explicit mobile budgets for device pixel ratio, shadow maps, bloom, particles, texture dimensions, and active track sectors. Disable or reduce expensive effects on low-tier devices.
- Reuse geometry/materials and pooled objects; dispose WebGL resources when streamed sectors or vehicles are removed. Check context-loss and app-resume behavior.
- Profile draw calls, GPU time, allocations, garbage-collection pauses, and memory on device before changing thresholds.
- Initial targets: stable 30 FPS on the minimum supported tier and 60 FPS on the recommended tier, with 1% lows above 25/50 FPS respectively during the representative scene. Treat targets as device-matrix goals, not universal guarantees.

### 3. Improve driving feel and vehicle presentation

- Tune steering response, tire grip, braking, drift transitions, collision recovery, and AI consistency using repeatable track tests.
- Polish car scale, suspension travel, wheel rotation/steering, contact shadows, paint response, brake/exhaust/nitro feedback, and speed-sensitive camera motion.
- Improve engine, tire, wind, collision, and surface audio while keeping voice/audio work event-driven and mobile-friendly.
- Validate every change with touch controls first; retain keyboard and gamepad parity.

### 4. Add world and track detail within a fixed budget

- Build on the six existing track themes with distinctive landmarks, roadside props, surface markings, lighting, and weather response.
- Prioritize silhouettes, materials, lighting, and local detail over simply increasing polygon counts or texture resolution.
- Use instancing, sector streaming, distance culling, and shared materials for repeated scenery; add LOD only where profiling shows a benefit.
- Keep each track readable at race speed and ensure scenery does not obscure braking references or mobile HUD controls.

### 5. Polish progression, UX, and accessibility

- Make onboarding, settings, loading feedback, garage navigation, race results, and save/export recovery clear on small landscape screens.
- Check safe areas, text contrast, hit targets, reduced-motion behavior, audio controls, and pause/resume across Android versions.
- Verify that progression and purchases remain understandable and that local saves survive app updates.

### 6. Release hardening

- Run clean-install, upgrade, offline, low-storage, background/resume, WebGL context-loss, and long-session checks.
- Build and install both debug and release APKs; inspect startup errors, Android logs, package size, and thermal throttling.
- Keep a device matrix and compare measurements before accepting graphics or simulation changes.

## Dependency / plugin policy

Do not install a library just to make the project look more advanced. Three.js and Capacitor already cover the current rendering and Android needs. Add a plugin only when a specific native requirement (for example, haptics or platform performance telemetry) is demonstrated, its Android compatibility and maintenance are checked, and the feature is optional on devices where support is absent.

## First implementation slice

The source previously relied on the Android workflow to rewrite a race-loading callback as `async` before compiling its awaited shader precompile. That fix now belongs in the source itself; shader-precompile failure remains a graceful fallback for older mobile drivers. The CI path should build the committed source directly so this kind of issue is caught by normal lint/build validation.
