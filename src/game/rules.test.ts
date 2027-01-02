import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AI_PERSONALITIES,
  applyCoinBundleExchange,
  applyDiamondPackPurchase,
  applyWallBounce,
  calculateRaceRewards,
  CAR_IDS,
  CAR_VARIANTS,
  claimDailyBonus,
  clampDt,
  computeAiControl,
  computeGearAndRpm,
  createCarState,
  driveCar,
  findEliminationCandidate,
  formatOrdinal,
  formatRaceTime,
  getCarStats,
  getModPrice,
  getStandings,
  getTunedCarVariant,
  getTunedHorsepower,
  getUpcomingTurn,
  getVisibleChunkIndices,
  getWeatherPhysics,
  isInSlipstream,
  isWrongWay,
  locateOnTrack,
  NCH,
  placeCar,
  resolveCollision,
  TRACK,
  WALL,
} from './rules';
import {
  awardChampionshipPoints,
  createDefaultProfile,
  createFreshChampionship,
  DEFAULT_CUSTOMIZATION,
  getDriftChallengeRank,
  parseProfileImport,
  sanitizePlateText,
  serializeProfileExport,
} from './storage';
import { TRACK_DEFINITIONS, TRACK_IDS } from './tracks';
import { getNextAdaptiveFpsEma, getNextAdaptiveRenderScale } from './performance';

test('track spline forms a continuous closed circuit with unit normals', () => {
  assert.ok(TRACK.N > 400);
  assert.ok(TRACK.len > 1500);
  for (let i = 0; i < TRACK.N; i += 25) {
    const nLen = Math.hypot(TRACK.nx[i], TRACK.nz[i]);
    assert.ok(Math.abs(nLen - 1) < 1e-4);
  }
});
test('all 6 playable circuits have valid distinct closed splines and bounds', () => {
  assert.equal(TRACK_IDS.length, 6);
  const lengths = new Set<number>();
  for (const id of TRACK_IDS) {
    const def = TRACK_DEFINITIONS[id];
    const t = def.data;
    assert.ok(t.N > 400, `${id} should have >400 spline points`);
    assert.ok(t.len > 1800, `${id} should have >1800m circuit length`);
    assert.ok(t.maxX > t.minX + 300, `${id} should have valid X bounds`);
    assert.ok(t.maxZ > t.minZ + 200, `${id} should have valid Z bounds`);
    lengths.add(Math.round(t.len));
    // Verify unit normal at sample index
    const nLen = Math.hypot(t.nx[10], t.nz[10]);
    assert.ok(Math.abs(nLen - 1) < 1e-4);
  }
  assert.ok(lengths.size >= 4, 'circuits should have distinct track lengths');
});

test('Fuji Waterfall Touge has a long lap with both technical corners and usable straights', () => {
  const japan = TRACK_DEFINITIONS.japan.data;
  assert.ok(japan.len >= 3400 && japan.len <= 3700, 'Fuji Touge should be roughly 3.5 km');
  assert.ok(japan.N > 900, 'the longer Fuji route should retain dense spline sampling');

  const technicalSamples = japan.ka.filter((curvature) => curvature > 0.018).length;
  const straightSamples = japan.ka.filter((curvature) => curvature < 0.008).length;
  assert.ok(technicalSamples > 300, 'the route should contain many linked corners');
  assert.ok(straightSamples > 180, 'the route should retain long acceleration sections');
});

test('driveCar accelerates, activates nitro at speed, and triggers braking state', () => {
  const car = createCarState('sup');
  placeCar(car, 0, 0);

  for (let i = 0; i < 90; i++) {
    driveCar(car, { st: 0, th: 1, br: 0, hb: 0, nt: 1 }, 1 / 60);
  }
  assert.ok(car.s > 25);
  assert.equal(car.nitroActive, true);
  assert.ok(car.nitro < 100);
  assert.ok(car.topSpeedKmh > 90);

  const speedBeforeBrake = car.s;
  for (let i = 0; i < 30; i++) {
    driveCar(car, { st: 0, th: 0, br: 1, hb: 0, nt: 0 }, 1 / 60);
  }
  assert.equal(car.brakingActive, true);
  assert.ok(car.s < speedBeforeBrake - 8);
});

test('wet weather lowers grip and increases braking distance compared to clear', () => {
  assert.ok(
    getWeatherPhysics('heavy-rain').gripMult <
      getWeatherPhysics('light-rain').gripMult
  );
  assert.ok(
    getWeatherPhysics('light-rain').gripMult <
      getWeatherPhysics('clear').gripMult
  );

  const dryCar = createCarState('sup');
  const wetCar = createCarState('sup');
  placeCar(dryCar, 10, 0);
  placeCar(wetCar, 10, 0);
  dryCar.vx = Math.sin(dryCar.h) * 50;
  dryCar.vz = Math.cos(dryCar.h) * 50;
  dryCar.s = 50;
  wetCar.vx = Math.sin(wetCar.h) * 50;
  wetCar.vz = Math.cos(wetCar.h) * 50;
  wetCar.s = 50;

  for (let i = 0; i < 35; i++) {
    driveCar(dryCar, { st: 0, th: 0, br: 1, hb: 0, nt: 0 }, 1 / 60, false, 'clear');
    driveCar(wetCar, { st: 0, th: 0, br: 1, hb: 0, nt: 0 }, 1 / 60, false, 'heavy-rain');
  }
  assert.ok(
    wetCar.s > dryCar.s + 1.5,
    'Heavy rain should take longer to brake from 50 m/s than clear dry asphalt'
  );
});

test('locateOnTrack detects forward and backward start/finish line crossings', () => {
  const car = createCarState('bug');
  car.lap = 0;
  placeCar(car, TRACK.N - 2, 0);
  car.x = TRACK.x[2];
  car.z = TRACK.z[2];
  const fwd = locateOnTrack(car);
  assert.equal(fwd, 1);
  assert.equal(car.lap, 1);

  car.x = TRACK.x[TRACK.N - 2];
  car.z = TRACK.z[TRACK.N - 2];
  const back = locateOnTrack(car);
  assert.equal(back, -1);
  assert.equal(car.lap, 0);
});

test('resolveCollision separates overlapping cars and transfers impulse', () => {
  const a = createCarState('sup');
  const b = createCarState('bug');
  placeCar(a, 10, 0);
  placeCar(b, 10, 0);
  b.x = a.x + 1.0;
  a.vx = 25;
  b.vx = 5;

  const impact = resolveCollision(a, b);
  assert.ok(impact > 0);
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 1.0);
  assert.ok(a.vx < 25);
  assert.ok(b.vx > 5);
});

test('applyWallBounce clamps car inside barrier perimeter', () => {
  const car = createCarState('sup');
  placeCar(car, 20, WALL + 3);
  car.vx = TRACK.nx[20] * 18;
  car.vz = TRACK.nz[20] * 18;
  const impact = applyWallBounce(car);
  assert.ok(impact > 10);
  assert.ok(Math.abs(car.lat) <= WALL + 1e-4);
});

test('getStandings prioritizes finished times, active status, then track progress', () => {
  const c1 = createCarState('sup');
  const c2 = createCarState('bug');
  const c3 = createCarState('supl');
  c1.fin = 82.4;
  c2.fin = 79.1;
  c3.prog = 9999;

  const sorted = getStandings([c1, c2, c3]);
  assert.equal(sorted[0], c2);
  assert.equal(sorted[1], c1);
  assert.equal(sorted[2], c3);
});

test('findEliminationCandidate knocks out last-place active driver cleanly', () => {
  const a = createCarState('sup', 'Leader');
  const b = createCarState('bug', 'Mid');
  const c = createCarState('supl', 'Last');
  a.prog = 300;
  b.prog = 200;
  c.prog = 100;

  const firstOut = findEliminationCandidate([a, b, c]);
  assert.equal(firstOut, c);
  c.eliminated = true;

  const secondOut = findEliminationCandidate([a, b, c]);
  assert.equal(secondOut, b);
  b.eliminated = true;

  const noneLeft = findEliminationCandidate([a, b, c]);
  assert.equal(noneLeft, null);
});

test('computeAiControl slows down for tight corners and uses nitro on clear straights', () => {
  const ai = createCarState('bug', 'L. Moretti', AI_PERSONALITIES[1]);
  let maxCurvIdx = 0;
  for (let i = 1; i < TRACK.N; i++) {
    if (TRACK.ka[i] > TRACK.ka[maxCurvIdx]) maxCurvIdx = i;
  }
  placeCar(ai, (maxCurvIdx - 6 + TRACK.N) % TRACK.N, 0);
  ai.s = 70;
  ai.vx = Math.sin(ai.h) * 70;
  ai.vz = Math.cos(ai.h) * 70;

  const cornerInput = computeAiControl(ai, [ai], 1.0, 1.0);
  assert.ok(cornerInput.br > 0.2);

  placeCar(ai, 5, 0);
  ai.s = 35;
  ai.vx = Math.sin(ai.h) * 35;
  ai.vz = Math.cos(ai.h) * 35;
  ai.nitro = 80;
  const straightInput = computeAiControl(ai, [ai], 1.0, 1.0);
  assert.equal(straightInput.nt, 1);
  assert.ok(straightInput.th > 0.5);
});

test('telemetry helpers clamp dt, compute gears, and format labels', () => {
  assert.equal(clampDt(0.25), 0.05);
  assert.equal(clampDt(-1), 0.016);

  const g1 = computeGearAndRpm(5, 72);
  const g6 = computeGearAndRpm(70, 72);
  assert.equal(g1.gear, 1);
  assert.equal(g6.gear, 6);
  assert.ok(g6.rpmRatio > 0.5);

  assert.equal(formatRaceTime(65.42), '1:05.42');
  assert.equal(formatOrdinal(1), '1st');
  assert.equal(formatOrdinal(4), '4th');
});

test('adaptive graphics scaling reduces resolution under load and restores it gradually', () => {
  assert.equal(getNextAdaptiveRenderScale(1, 42), 0.92);
  assert.equal(getNextAdaptiveRenderScale(0.68, 42), 0.66);
  assert.equal(getNextAdaptiveRenderScale(0.92, 57), 0.96);
  assert.equal(getNextAdaptiveRenderScale(0.99, 60), 1);
  assert.equal(getNextAdaptiveRenderScale(0.8, 50), 0.8);
  assert.equal(getNextAdaptiveRenderScale(0.8, Number.NaN), 0.8);
});

test('adaptive scaler safely handles non-finite samples and clamps scale bounds', () => {
  const fallbackEma = getNextAdaptiveFpsEma(60, 40, 1 / 60);
  assert.equal(getNextAdaptiveFpsEma(Number.NaN, 40, 1 / 60), fallbackEma);
  assert.equal(getNextAdaptiveFpsEma(Number.POSITIVE_INFINITY, 40, 1 / 60), fallbackEma);
  assert.equal(getNextAdaptiveFpsEma(55, Number.POSITIVE_INFINITY, 1 / 60), 55);
  assert.equal(getNextAdaptiveFpsEma(55, 40, Number.POSITIVE_INFINITY), 55);
  assert.equal(getNextAdaptiveFpsEma(55, 40, -1 / 60), 55);

  assert.equal(getNextAdaptiveRenderScale(0.2, 50), 0.66);
  assert.equal(getNextAdaptiveRenderScale(1.4, 50), 1);
  assert.equal(getNextAdaptiveRenderScale(0.8, Number.POSITIVE_INFINITY), 0.8);
});

test('adaptive FPS smoothing is time-based and refresh-rate independent', () => {
  let at60Hz = 60;
  let at120Hz = 60;

  for (let frame = 0; frame < 60; frame += 1) {
    at60Hz = getNextAdaptiveFpsEma(at60Hz, 40, 1 / 60);
  }
  for (let frame = 0; frame < 120; frame += 1) {
    at120Hz = getNextAdaptiveFpsEma(at120Hz, 40, 1 / 120);
  }

  assert.ok(Math.abs(at60Hz - at120Hz) < 1e-9);
  assert.ok(at60Hz < 41);
  assert.equal(getNextAdaptiveFpsEma(55, Number.NaN, 1 / 60), 55);
  assert.equal(getNextAdaptiveFpsEma(55, 40, 0), 55);
});

test('computeAiControl picks an open overtake lane when blocked by slower lead car', () => {
  const ai = createCarState('sup', 'K. Takahashi', AI_PERSONALITIES[0]);
  const lead = createCarState('bug', 'Player');
  placeCar(ai, 10, 0);
  placeCar(lead, 13, 0);
  ai.s = 55;
  ai.vx = Math.sin(ai.h) * 55;
  ai.vz = Math.cos(ai.h) * 55;
  lead.s = 32;
  lead.vx = Math.sin(lead.h) * 32;
  lead.vz = Math.cos(lead.h) * 32;

  computeAiControl(ai, [ai, lead], 1.0, 1.0, 0.05);
  assert.ok(ai.avoidTimer > 0.5);
  assert.ok(ai.avoidSide === -1 || ai.avoidSide === 1);
});

test('isInSlipstream detects drafting behind a lead car and boosts speed/nitro', () => {
  const lead = createCarState('bug');
  const chaser = createCarState('sup');
  placeCar(lead, 15, 0);
  placeCar(chaser, 11, 0);
  lead.s = 45;
  lead.vx = Math.sin(lead.h) * 45;
  lead.vz = Math.cos(lead.h) * 45;
  chaser.s = 45;
  chaser.vx = Math.sin(chaser.h) * 45;
  chaser.vz = Math.cos(chaser.h) * 45;
  chaser.nitro = 50;

  assert.equal(isInSlipstream(chaser, [lead, chaser]), true);
  assert.equal(isInSlipstream(lead, [lead, chaser]), false);

  driveCar(chaser, { st: 0, th: 1, br: 0, hb: 0, nt: 0 }, 0.5, true);
  assert.equal(chaser.draftingActive, true);
  assert.ok(chaser.nitro > 55);
});

test('sustained drift accumulates score with multiplier, charges nitro, and triggers drift-exit boost', () => {
  const car = createCarState('sup');
  placeCar(car, 5, 0);
  car.s = 40;
  car.vx = Math.sin(car.h) * 40;
  car.vz = Math.cos(car.h) * 40;
  car.nitro = 40;

  for (let i = 0; i < 65; i++) {
    driveCar(car, { st: 0.85, th: 1, br: 0, hb: 1, nt: 0 }, 1 / 60);
  }
  assert.equal(car.driftingActive, true);
  assert.ok(car.driftScore > 50);
  assert.ok(car.driftMultiplier >= 2);
  assert.ok(car.nitro > 50);

  car.vx = Math.sin(car.h) * car.s;
  car.vz = Math.cos(car.h) * car.s;
  driveCar(car, { st: 0, th: 1, br: 0, hb: 0, nt: 0 }, 1 / 60);
  assert.equal(car.driftingActive, false);
  assert.ok(car.driftBoostTimer > 0.5);
});

test('isWrongWay and getUpcomingTurn detect reverse driving and sharp corners', () => {
  const car = createCarState('sup');
  placeCar(car, 10, 0);
  car.s = 25;
  assert.equal(isWrongWay(car), false);

  car.h += Math.PI;
  assert.equal(isWrongWay(car), true);

  let foundTurn = false;
  for (let i = 0; i < TRACK.N; i += 8) {
    if (getUpcomingTurn(i) !== 'none') {
      foundTurn = true;
      break;
    }
  }
  assert.equal(foundTurn, true);
});

test('championship points, drift ranks, and plate text sanitization work reliably', () => {
  const c0 = createFreshChampionship('sup');
  const c1 = awardChampionshipPoints(c0, ['player', 'ai-0', 'ai-1', 'ai-2']);
  assert.equal(c1.roundIndex, 1);
  assert.equal(c1.standings[0].id, 'player');
  assert.equal(c1.standings[0].points, 10);

  assert.equal(getDriftChallengeRank(8000).tier, 'GOLD');
  assert.equal(getDriftChallengeRank(4500).tier, 'SILVER');
  assert.equal(getDriftChallengeRank(2000).tier, 'BRONZE');

  assert.equal(sanitizePlateText(' gt-99!! '), 'GT-99');
  assert.equal(sanitizePlateText(''), 'APEX');
});

test('all 14 car variants have valid sound profiles and Garage tuning measurably boosts performance', () => {
  assert.equal(CAR_IDS.length, 14);
  const soundIds = new Set<string>();
  let bespokeThumbCount = 0;
  for (const id of CAR_IDS) {
    const v = CAR_VARIANTS[id];
    assert.ok(v.baseHp >= 500);
    assert.ok(v.engineLabel.length > 4);
    soundIds.add(v.soundId);
    if (v.thumbUrl) bespokeThumbCount++;
  }
  assert.ok(soundIds.size >= 7, 'Cars should span diverse signature engine sound profiles');
  assert.ok(bespokeThumbCount >= 6, 'At least 6 cars should use bespoke HD studio thumbnails');

  const base = CAR_VARIANTS.sup;
  const stockHp = getTunedHorsepower(base, DEFAULT_CUSTOMIZATION);
  const hyperBuild = {
    ...DEFAULT_CUSTOMIZATION,
    engineStage: 4 as const,
    exhaustStyle: 'flame-ti' as const,
    spoilerStyle: 'dual-wing' as const,
    bodyKit: 'gt-wide' as const,
    wheelStyle: 'forged-multi' as const,
    stance: 'slammed' as const,
  };
  const tunedHp = getTunedHorsepower(base, hyperBuild);
  assert.ok(tunedHp > stockHp + 200, 'Hyper Stage 4 + Flame exhaust should add >200 HP');

  const tunedCar = getTunedCarVariant(base, hyperBuild);
  const trackCar = getTunedCarVariant(base, { ...hyperBuild, stance: 'track' });
  assert.ok(tunedCar.vmax > base.vmax + 5);
  assert.ok(tunedCar.acc > base.acc + 4);
  assert.ok(tunedCar.grip > trackCar.grip, 'Slammed camber stance should add cornering grip');
  assert.ok(tunedCar.brake > base.brake + 2);

  const [s0, a0, g0, b0] = getCarStats(base, DEFAULT_CUSTOMIZATION);
  const [s1, a1, g1, b1] = getCarStats(base, hyperBuild);
  assert.ok(s1 > s0 && a1 > a0 && g1 > g0 && b1 > b0);
});

test('profile backup export and import round-trips Garage customizations cleanly', () => {
  const p = createDefaultProfile();
  p.selectedCar = 'bugx';
  p.selectedTrack = 'city';
  p.customizations.bugx = {
    ...DEFAULT_CUSTOMIZATION,
    engineStage: 4,
    spoilerStyle: 'dual-wing',
    bodyKit: 'gt-wide',
    exhaustStyle: 'flame-ti',
    wheelStyle: 'aero-disc',
    caliperHex: '#facc15',
    windowTint: 'gold-visor',
    stance: 'slammed',
    underglowHex: '#00e5ff',
    plateText: 'KING99',
  };
  const json = serializeProfileExport(p);
  const restored = parseProfileImport(json);
  assert.ok(restored !== null);
  assert.equal(restored.selectedCar, 'bugx');
  assert.equal(restored.selectedTrack, 'city');
  assert.equal(restored.customizations.bugx?.engineStage, 4);
  assert.equal(restored.customizations.bugx?.spoilerStyle, 'dual-wing');
  assert.equal(restored.customizations.bugx?.caliperHex, '#facc15');
  assert.equal(restored.customizations.bugx?.windowTint, 'gold-visor');
  assert.equal(restored.customizations.bugx?.stance, 'slammed');
  assert.equal(restored.customizations.bugx?.plateText, 'KING99');
  assert.equal(parseProfileImport('not-valid-json'), null);
});

test('getVisibleChunkIndices streams a small circular window instead of rendering all 14 chunks', () => {
  const startWin = getVisibleChunkIndices(0, NCH, 2, 1);
  assert.equal(startWin.size, 4);
  assert.ok(startWin.has(13), 'wraps behind chunk 0 to last chunk 13');
  assert.ok(startWin.has(0));
  assert.ok(startWin.has(1));
  assert.ok(startWin.has(2));
  assert.equal(startWin.has(7), false, 'far side of map stays culled');

  const endWin = getVisibleChunkIndices(13, NCH, 2, 1);
  assert.equal(endWin.size, 4);
  assert.ok(endWin.has(12));
  assert.ok(endWin.has(13));
  assert.ok(endWin.has(0), 'wraps ahead past chunk 13 to chunk 0');
  assert.ok(endWin.has(1));
});

test('coin & diamond race rewards, win streaks, store packs, coin exchange, and daily bonus work accurately', () => {
  const winReward = calculateRaceRewards({
    raceMode: 'quick',
    position: 1,
    totalCars: 4,
    difficulty: 'pro',
    lapsCompleted: 3,
    driftScore: 1500,
    topSpeedKmh: 310,
    eliminated: false,
    prevWinStreak: 1,
    onTrackCoins: 350,
  });
  assert.equal(winReward.won, true);
  assert.equal(winReward.winStreak, 2);
  assert.ok(winReward.totalCoins > 3000);
  assert.ok(winReward.diamondsEarned >= 17, '1st place Pro + 2x streak awards diamonds');
  assert.ok(winReward.breakdown.some((b) => b.label.includes('Track Coins')));

  const lossReward = calculateRaceRewards({
    raceMode: 'quick',
    position: 4,
    totalCars: 4,
    difficulty: 'rookie',
    lapsCompleted: 3,
    driftScore: 0,
    topSpeedKmh: 210,
    eliminated: false,
    prevWinStreak: 3,
  });
  assert.equal(lossReward.won, false);
  assert.equal(lossReward.winStreak, 0, 'loss resets win streak');
  assert.ok(lossReward.totalCoins > 0);

  const baseProfile = createDefaultProfile();
  const bought = applyDiamondPackPurchase(baseProfile.wallet, 'turbo');
  assert.ok(bought !== null);
  assert.equal(bought.addedDiamonds, 285, 'Turbo Vault includes its 35-diamond bonus');
  assert.equal(bought.wallet.diamonds, baseProfile.wallet.diamonds + 285);

  const exchanged = applyCoinBundleExchange(bought.wallet, 'coins-m');
  assert.ok(exchanged !== null);
  assert.equal(exchanged.addedCoins, 14000);
  assert.equal(exchanged.wallet.coins, bought.wallet.coins + 14000);
  assert.equal(exchanged.wallet.diamonds, bought.wallet.diamonds - 75);

  const poorWallet = { ...baseProfile.wallet, diamonds: 5 };
  assert.equal(applyCoinBundleExchange(poorWallet, 'coins-s'), null);

  const daily1 = claimDailyBonus(baseProfile.wallet, '2026-11-27');
  assert.ok(daily1 !== null);
  assert.equal(daily1.coins, 850);
  assert.equal(daily1.diamonds, 20);
  assert.equal(claimDailyBonus(daily1.wallet, '2026-11-27'), null, 'prevents duplicate daily claim');

  assert.ok(getModPrice('engineStage:4')?.coins === 4800);
  assert.equal(getModPrice('engineStage:1'), null);
});
