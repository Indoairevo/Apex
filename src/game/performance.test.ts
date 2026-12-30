import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getNextAdaptiveFpsEma,
  getNextAdaptiveRenderScale,
} from './performance';

test('adaptive FPS EMA ignores invalid samples and non-positive elapsed time', () => {
  assert.equal(getNextAdaptiveFpsEma(48, Number.NaN, 1 / 60), 48);
  assert.equal(getNextAdaptiveFpsEma(48, 30, 0), 48);
  const recovered = getNextAdaptiveFpsEma(Number.NaN, 30, 1 / 60);
  assert.ok(recovered < 60 && recovered > 30);
});

test('adaptive FPS EMA remains bounded by its elapsed-time clamp', () => {
  const shortStep = getNextAdaptiveFpsEma(60, 30, 0.05);
  const longStep = getNextAdaptiveFpsEma(60, 30, 5);
  assert.equal(longStep, shortStep);
  assert.ok(longStep < 60 && longStep > 30);
});

test('adaptive render scale steps down under sustained low FPS and recovers above target', () => {
  assert.equal(getNextAdaptiveRenderScale(1, 40), 0.92);
  assert.equal(getNextAdaptiveRenderScale(0.92, 60), 0.96);
  assert.equal(getNextAdaptiveRenderScale(0.98, 60), 1);
});

test('adaptive render scale stays within safe bounds for invalid and extreme inputs', () => {
  assert.equal(getNextAdaptiveRenderScale(0.2, 20), 0.66);
  assert.equal(getNextAdaptiveRenderScale(1.4, 120), 1);
  assert.equal(getNextAdaptiveRenderScale(0.8, Number.NaN), 0.8);
});
