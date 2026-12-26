/**
 * Smooths measured FPS using elapsed time rather than frames processed.
 * This keeps the adaptive scaler consistent across 30, 60, and 120 Hz displays.
 */
export function getNextAdaptiveFpsEma(
  currentFps: number,
  sampledFps: number,
  deltaSeconds: number
): number {
  const safeCurrent = Number.isFinite(currentFps) ? currentFps : 60;
  if (!Number.isFinite(sampledFps) || !Number.isFinite(deltaSeconds) || deltaSeconds <= 0) {
    return safeCurrent;
  }

  // A quarter-second time constant is close to the previous 60 Hz response,
  // while remaining stable when a device renders at a different refresh rate.
  const elapsed = Math.min(deltaSeconds, 0.05);
  const alpha = 1 - Math.exp(-elapsed / 0.25);
  return safeCurrent + (sampledFps - safeCurrent) * alpha;
}

export function getNextAdaptiveRenderScale(currentScale: number, fps: number): number {
  const scale = Math.max(0.66, Math.min(1, currentScale));
  if (!Number.isFinite(fps)) return scale;
  if (fps < 43) return Math.max(0.66, Math.round((scale - 0.08) * 100) / 100);
  if (fps > 56) return Math.min(1, Math.round((scale + 0.04) * 100) / 100);
  return scale;
}
