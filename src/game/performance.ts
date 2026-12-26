export function getNextAdaptiveRenderScale(currentScale: number, fps: number): number {
  const scale = Math.max(0.66, Math.min(1, currentScale));
  if (!Number.isFinite(fps)) return scale;
  if (fps < 43) return Math.max(0.66, Math.round((scale - 0.08) * 100) / 100);
  if (fps > 56) return Math.min(1, Math.round((scale + 0.04) * 100) / 100);
  return scale;
}
