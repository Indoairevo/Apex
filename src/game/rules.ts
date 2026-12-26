import { TRACK_DEFINITIONS } from './tracks';
import {
  AiPersonality,
  CarCustomization,
  CarState,
  CarVariant,
  CarVariantId,
  CoinBundle,
  ControlInput,
  DiamondPack,
  Difficulty,
  RaceModeId,
  RaceRewardLine,
  RaceRewardSummary,
  TrackData,
  TurnSeverity,
  WalletState,
  WeatherType,
} from './types';

export const TAU = Math.PI * 2;
export const HW = 9;
export const LAPS = 3;
export const TS = 1.05;
export const WALL = HW + 7;
export const NCH = 14;

export const TRACK: TrackData = TRACK_DEFINITIONS.alpine.data;
export const CHUNK_SIZE = Math.ceil(TRACK.N / NCH);

export function getChunkSize(track: TrackData): number {
  return Math.ceil(track.N / NCH);
}

/**
 * Computes the small rolling window of circular track chunk indices around
 * the active player/camera chunk so only nearby map geometry is rendered.
 */
export function getVisibleChunkIndices(
  centerChunk: number,
  totalChunks: number = NCH,
  aheadChunks = 2,
  behindChunks = 1
): Set<number> {
  const safeTotal = Math.max(1, totalChunks);
  const center = ((centerChunk % safeTotal) + safeTotal) % safeTotal;
  const visible = new Set<number>();
  for (let offset = -behindChunks; offset <= aheadChunks; offset++) {
    visible.add(((center + offset) % safeTotal + safeTotal) % safeTotal);
  }
  return visible;
}

export function clamp(v: number, a: number, b: number): number {
  return v < a ? a : v > b ? b : v;
}

export function clampDt(rawDt: number): number {
  if (!Number.isFinite(rawDt) || rawDt <= 0) return 0.016;
  return Math.min(rawDt, 0.05);
}

export function wrapAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= TAU;
  while (r < -Math.PI) r += TAU;
  return r;
}

export const CAR_VARIANTS: Record<CarVariantId, CarVariant> = {
  sup: {
    id: 'sup',
    model: 'sup',
    thumbId: 'sup',
    name: 'Toyota GR Supra GT300',
    engineLabel: '3.0L I6 Twin-Turbo',
    soundId: 'i6-turbo',
    baseHp: 585,
    acc: 26.2,
    vmax: 74,
    brake: 38.5,
    grip: 8.8,
    turn: 2.38,
    al: 34.0,
    sw: '#eceef0',
  },
  supn: {
    id: 'supn',
    model: 'sup',
    thumbId: 'supn',
    name: 'Supra GT300 · Night Run',
    engineLabel: '3.4L Stroker Twin-Turbo',
    soundId: 'jdm-tuned',
    baseHp: 640,
    acc: 26.0,
    vmax: 76.5,
    brake: 38.5,
    grip: 8.5,
    turn: 2.32,
    al: 33.8,
    sw: '#ff7a00',
    tint: { w: [24, 24, 30], r: [255, 122, 0] },
    defaultCustom: {
      exhaustStyle: 'twin-ti',
      underglowHex: '#ff6d1f',
    },
  },
  supl: {
    id: 'supl',
    model: 'sup',
    thumbId: 'supl',
    name: 'Supra GT300 · Hyper Lime',
    engineLabel: '3.0L Drift Anti-Lag I6',
    soundId: 'drift-spool',
    baseHp: 625,
    acc: 27.2,
    vmax: 73.5,
    brake: 39.2,
    grip: 9.1,
    turn: 2.48,
    al: 34.5,
    sw: '#9be82a',
    tint: { w: [150, 235, 40], r: [22, 22, 26] },
    defaultCustom: {
      spoilerStyle: 'gt3-swan',
      wheelStyle: 'forged-multi',
    },
  },
  supc: {
    id: 'supc',
    model: 'sup',
    thumbId: 'supn',
    thumbUrl: './assets/car-supra-carbon.webp',
    name: 'Supra GT500 · Carbon Black',
    engineLabel: '4.5L GT500 High-Rev V8',
    soundId: 'gt500-v8',
    baseHp: 745,
    acc: 28.4,
    vmax: 80.5,
    brake: 40.5,
    grip: 9.3,
    turn: 2.46,
    al: 35.8,
    sw: '#d4af37',
    coinPrice: 4500,
    diamondPrice: 45,
    tint: { w: [26, 28, 34], r: [212, 175, 55] },
    defaultCustom: {
      finish: 'matte',
      wheelHex: '#eab308',
      caliperHex: '#eab308',
      windowTint: 'limo',
      stance: 'lowered',
      wheelStyle: 'forged-multi',
      spoilerStyle: 'dual-wing',
      bodyKit: 'gt-wide',
      exhaustStyle: 'quad-carbon',
      headlightTint: 'amber',
      engineStage: 2,
      plateText: 'GT500',
    },
  },
  supt: {
    id: 'supt',
    model: 'sup',
    thumbId: 'sup',
    name: 'Supra · Tokyo Midnight',
    engineLabel: '3.2L Anti-Lag Street Turbo',
    soundId: 'drift-spool',
    baseHp: 695,
    acc: 27.8,
    vmax: 78.0,
    brake: 39.4,
    grip: 9.0,
    turn: 2.5,
    al: 35.0,
    sw: '#ec4899',
    coinPrice: 3800,
    diamondPrice: 38,
    tint: { w: [188, 28, 128], r: [56, 210, 255] },
    defaultCustom: {
      finish: 'pearl',
      wheelHex: '#e2e8f0',
      wheelStyle: 'deep-5',
      spoilerStyle: 'gt3-swan',
      bodyKit: 'street-carbon',
      exhaustStyle: 'flame-ti',
      headlightTint: 'ice',
      underglowHex: '#06b6d4',
      plateText: 'TOKYO',
    },
  },
  supg: {
    id: 'supg',
    model: 'sup',
    thumbId: 'sup',
    thumbUrl: './assets/car-supra-gold.webp',
    name: 'Supra GT300 · Apex Gold',
    engineLabel: '4.5L Titanium Twin-Turbo V8',
    soundId: 'gt500-v8',
    baseHp: 810,
    acc: 28.8,
    vmax: 83.0,
    brake: 41.0,
    grip: 9.5,
    turn: 2.5,
    al: 36.5,
    sw: '#e5b94c',
    coinPrice: 6800,
    diamondPrice: 65,
    tint: { w: [218, 178, 86], r: [28, 30, 36] },
    defaultCustom: {
      finish: 'metallic',
      wheelHex: '#eab308',
      caliperHex: '#ff6d1f',
      windowTint: 'gold-visor',
      stance: 'lowered',
      wheelStyle: 'forged-multi',
      spoilerStyle: 'gt3-swan',
      bodyKit: 'gt-wide',
      exhaustStyle: 'twin-ti',
      headlightTint: 'amber',
      engineStage: 3,
      plateText: 'APEX34',
    },
  },
  supf: {
    id: 'supf',
    model: 'sup',
    thumbId: 'sup',
    thumbUrl: './assets/car-supra-fuji.webp',
    name: 'Supra · Fuji Time Attack',
    engineLabel: '3.6L Anti-Lag Time-Attack I6',
    soundId: 'drift-spool',
    baseHp: 875,
    acc: 29.5,
    vmax: 85.0,
    brake: 41.5,
    grip: 9.7,
    turn: 2.54,
    al: 37.2,
    sw: '#dc2626',
    coinPrice: 9500,
    diamondPrice: 90,
    tint: { w: [176, 22, 34], r: [24, 26, 32] },
    defaultCustom: {
      finish: 'metallic',
      wheelHex: '#161922',
      caliperHex: '#e62e2e',
      windowTint: 'limo',
      stance: 'slammed',
      wheelStyle: 'forged-multi',
      spoilerStyle: 'dual-wing',
      bodyKit: 'gt-wide',
      exhaustStyle: 'flame-ti',
      headlightTint: 'ice',
      engineStage: 4,
      plateText: 'FUJI01',
    },
  },
  bug: {
    id: 'bug',
    model: 'bug',
    thumbId: 'bug',
    name: 'Bugatti EB110 SS',
    engineLabel: '3.5L Quad-Turbo V12',
    soundId: 'v12-quad',
    baseHp: 645,
    acc: 25.2,
    vmax: 84.5,
    brake: 36.0,
    grip: 7.9,
    turn: 2.24,
    al: 33.2,
    sw: '#183e96',
  },
  bugr: {
    id: 'bugr',
    model: 'bug',
    thumbId: 'bugr',
    name: 'EB110 SS · Rosso Corsa',
    engineLabel: '3.5L Corsa Screamer V12',
    soundId: 'v12-corsa',
    baseHp: 680,
    acc: 26.0,
    vmax: 84.0,
    brake: 36.8,
    grip: 8.1,
    turn: 2.28,
    al: 33.6,
    sw: '#c4161c',
    tint: { p: [196, 22, 28] },
    defaultCustom: {
      exhaustStyle: 'twin-ti',
      wheelStyle: 'forged-multi',
    },
  },
  bugy: {
    id: 'bugy',
    model: 'bug',
    thumbId: 'bugy',
    name: 'EB110 SS · Giallo',
    engineLabel: '3.5L Modena Quad-Turbo',
    soundId: 'v12-quad',
    baseHp: 670,
    acc: 25.0,
    vmax: 86.5,
    brake: 35.8,
    grip: 7.8,
    turn: 2.22,
    al: 33.0,
    sw: '#f2bb14',
    tint: { p: [246, 190, 20] },
  },
  bugc: {
    id: 'bugc',
    model: 'bug',
    thumbId: 'bug',
    thumbUrl: './assets/car-eb110-mansory.webp',
    name: 'EB110 · Carbon Mansory',
    engineLabel: '4.0L Hyper Quad-Turbo W12',
    soundId: 'hyper-w12',
    baseHp: 910,
    acc: 28.0,
    vmax: 90.0,
    brake: 39.2,
    grip: 8.6,
    turn: 2.34,
    al: 35.4,
    sw: '#ef4444',
    coinPrice: 12000,
    diamondPrice: 115,
    tint: { p: [22, 26, 34] },
    defaultCustom: {
      finish: 'metallic',
      wheelHex: '#dc2626',
      caliperHex: '#e62e2e',
      windowTint: 'limo',
      stance: 'lowered',
      wheelStyle: 'aero-disc',
      spoilerStyle: 'dual-wing',
      bodyKit: 'gt-wide',
      exhaustStyle: 'flame-ti',
      headlightTint: 'crimson',
      underglowHex: '#ef4444',
      engineStage: 3,
      plateText: 'HYPER',
    },
  },
  bugm: {
    id: 'bugm',
    model: 'bug',
    thumbId: 'bug',
    name: 'EB110 · Le Mans 24H',
    engineLabel: '3.5L Endurance Proto V12',
    soundId: 'lemans-proto',
    baseHp: 790,
    acc: 27.0,
    vmax: 88.0,
    brake: 38.6,
    grip: 8.7,
    turn: 2.36,
    al: 35.5,
    sw: '#38bdf8',
    coinPrice: 7500,
    diamondPrice: 72,
    tint: { p: [42, 168, 224] },
    defaultCustom: {
      finish: 'gloss',
      wheelHex: '#ff6d1f',
      caliperHex: '#ff6d1f',
      wheelStyle: 'aero-disc',
      spoilerStyle: 'gt3-swan',
      bodyKit: 'gt-wide',
      exhaustStyle: 'quad-carbon',
      headlightTint: 'amber',
      decalStyle: 'racing-stripe',
      plateText: 'LM24',
    },
  },
  bugg: {
    id: 'bugg',
    model: 'bug',
    thumbId: 'bug',
    thumbUrl: './assets/car-eb110-white.webp',
    name: 'EB110 · Centodieci Pearl',
    engineLabel: '4.0L Quad-Turbo Hyper W12',
    soundId: 'hyper-w12',
    baseHp: 970,
    acc: 28.8,
    vmax: 92.5,
    brake: 40.2,
    grip: 9.0,
    turn: 2.4,
    al: 36.6,
    sw: '#f8fafc',
    coinPrice: 16500,
    diamondPrice: 155,
    tint: { p: [236, 244, 252] },
    defaultCustom: {
      finish: 'pearl',
      wheelHex: '#e2e8f0',
      caliperHex: '#00e5ff',
      windowTint: 'mirror-blue',
      stance: 'lowered',
      wheelStyle: 'forged-multi',
      spoilerStyle: 'lip',
      bodyKit: 'street-carbon',
      exhaustStyle: 'quad-carbon',
      headlightTint: 'ice',
      underglowHex: '#00e5ff',
      engineStage: 3,
      plateText: 'CENTO',
    },
  },
  bugx: {
    id: 'bugx',
    model: 'bug',
    thumbId: 'bug',
    thumbUrl: './assets/car-eb110-venom.webp',
    name: 'EB110 · Emerald Venom GT-R',
    engineLabel: '4.4L Quad-Turbo Apex Proto',
    soundId: 'lemans-proto',
    baseHp: 1080,
    acc: 30.0,
    vmax: 95.0,
    brake: 41.4,
    grip: 9.4,
    turn: 2.46,
    al: 37.8,
    sw: '#10b981',
    coinPrice: 22000,
    diamondPrice: 195,
    tint: { p: [14, 108, 72] },
    defaultCustom: {
      finish: 'pearl',
      wheelHex: '#eab308',
      caliperHex: '#eab308',
      windowTint: 'limo',
      stance: 'slammed',
      wheelStyle: 'forged-multi',
      spoilerStyle: 'dual-wing',
      bodyKit: 'gt-wide',
      exhaustStyle: 'flame-ti',
      headlightTint: 'crimson',
      underglowHex: '#22c55e',
      engineStage: 4,
      plateText: 'VENOM',
    },
  },
};

export const DIAMOND_PACKS: DiamondPack[] = [
  {
    id: 'pouch',
    name: 'Starter Pouch',
    tagline: 'Instant Diamond top-up for quick upgrades',
    diamonds: 80,
    bonusDiamonds: 0,
    priceLabel: '$0.99',
  },
  {
    id: 'turbo',
    name: 'Turbo Vault',
    tagline: 'Most popular pack for Hypercar unlocks',
    diamonds: 250,
    bonusDiamonds: 35,
    priceLabel: '$2.99',
    badge: 'POPULAR',
  },
  {
    id: 'pro',
    name: 'Pro Paddock Crate',
    tagline: 'Build & max multiple Stage 4 Hypercars',
    diamonds: 650,
    bonusDiamonds: 120,
    priceLabel: '$6.99',
    badge: '+18% BONUS',
  },
  {
    id: 'legend',
    name: 'Apex Legend Chest',
    tagline: 'Ultimate motorsport vault for full garage mastery',
    diamonds: 1600,
    bonusDiamonds: 450,
    priceLabel: '$14.99',
    badge: 'BEST VALUE',
  },
];

export const COIN_BUNDLES: CoinBundle[] = [
  {
    id: 'coins-s',
    name: 'Track Purse',
    coins: 4000,
    diamondCost: 25,
  },
  {
    id: 'coins-m',
    name: 'GT Sponsor Bag',
    coins: 14000,
    diamondCost: 75,
    badge: '+16% MORE',
  },
  {
    id: 'coins-l',
    name: 'Factory Team Treasury',
    coins: 40000,
    diamondCost: 190,
    badge: 'BEST DEAL',
  },
];

export interface ModPrice {
  coins: number;
  diamonds?: number;
}

export const PERFORMANCE_MOD_PRICES: Record<string, ModPrice> = {
  'engineStage:2': { coins: 900 },
  'engineStage:3': { coins: 2200 },
  'engineStage:4': { coins: 4800, diamonds: 40 },
  'exhaustStyle:twin-ti': { coins: 600 },
  'exhaustStyle:quad-carbon': { coins: 1100 },
  'exhaustStyle:flame-ti': { coins: 1800, diamonds: 18 },
  'spoilerStyle:gt3-swan': { coins: 750 },
  'spoilerStyle:dual-wing': { coins: 1350 },
  'bodyKit:street-carbon': { coins: 900 },
  'bodyKit:gt-wide': { coins: 1800 },
};

export function getModPrice(key: string): ModPrice | null {
  return PERFORMANCE_MOD_PRICES[key] ?? null;
}

export function calculateRaceRewards(params: {
  raceMode: RaceModeId;
  position: number;
  totalCars: number;
  difficulty: Difficulty;
  lapsCompleted: number;
  driftScore: number;
  topSpeedKmh: number;
  eliminated: boolean;
  prevWinStreak: number;
  onTrackCoins?: number;
}): RaceRewardSummary {
  const {
    raceMode,
    position,
    difficulty,
    lapsCompleted,
    driftScore,
    topSpeedKmh,
    eliminated,
    prevWinStreak,
    onTrackCoins = 0,
  } = params;

  const won =
    !eliminated &&
    (raceMode === 'drift'
      ? driftScore >= 4200
      : raceMode === 'time-trial'
        ? lapsCompleted >= 1
        : raceMode !== 'free-drive' && position === 1);

  const diffMult =
    difficulty === 'legend' ? 1.45 : difficulty === 'pro' ? 1.15 : 0.9;
  const breakdown: RaceRewardLine[] = [];

  let baseCoins = 0;
  let diamonds = 0;

  if (raceMode === 'free-drive') {
    baseCoins = Math.max(150, lapsCompleted * 220);
    breakdown.push({ label: 'Track Session Telemetry', coins: baseCoins });
  } else if (raceMode === 'drift') {
    baseCoins = Math.round((450 + driftScore * 0.28) * diffMult);
    breakdown.push({ label: 'Drift Score Payout', coins: baseCoins });
    if (driftScore >= 7500) {
      diamonds += 18;
      breakdown.push({ label: 'Gold Drift Trophy', diamonds: 18 });
    } else if (driftScore >= 4200) {
      diamonds += 10;
      breakdown.push({ label: 'Silver Drift Trophy', diamonds: 10 });
    } else if (driftScore >= 1800) {
      diamonds += 4;
      breakdown.push({ label: 'Bronze Drift Bonus', diamonds: 4 });
    }
  } else if (raceMode === 'time-trial') {
    baseCoins = Math.round((750 + lapsCompleted * 260) * diffMult);
    diamonds += 8;
    breakdown.push({ label: 'Hotlap Completion', coins: baseCoins, diamonds: 8 });
  } else {
    const posTable = [2200, 1350, 850, 500];
    const rawPos = eliminated ? 420 : (posTable[position - 1] ?? 450);
    const modeMult =
      raceMode === 'championship'
        ? 1.35
        : raceMode === 'ai-challenge'
          ? 1.25
          : raceMode === 'elimination'
            ? 1.2
            : 1.0;
    baseCoins = Math.round(rawPos * diffMult * modeMult);
    breakdown.push({
      label: eliminated
        ? 'Elimination Run Payout'
        : `${formatOrdinal(position)} Place Prize (${difficulty.toUpperCase()})`,
      coins: baseCoins,
    });
    if (!eliminated && position === 1) {
      const winDiamonds =
        difficulty === 'legend' ? 22 : difficulty === 'pro' ? 15 : 10;
      diamonds += winDiamonds;
      breakdown.push({ label: 'Victory Diamond Trophy', diamonds: winDiamonds });
    } else if (!eliminated && position === 2) {
      diamonds += 6;
      breakdown.push({ label: 'Podium Runner-Up', diamonds: 6 });
    } else if (!eliminated && position === 3) {
      diamonds += 3;
      breakdown.push({ label: 'Podium Finish', diamonds: 3 });
    }
  }

  let bonusCoins = 0;
  if (onTrackCoins > 0) {
    bonusCoins += onTrackCoins;
    breakdown.push({ label: 'Track Coins & Overtakes', coins: onTrackCoins });
  }
  if (driftScore >= 300) {
    const driftCoins = Math.min(1200, Math.round(driftScore * 0.12));
    bonusCoins += driftCoins;
    breakdown.push({ label: 'Style & Drift Bonus', coins: driftCoins });
  }
  if (topSpeedKmh >= 260) {
    const speedCoins = Math.round((topSpeedKmh - 240) * 6);
    bonusCoins += speedCoins;
    breakdown.push({ label: `Top Speed (${topSpeedKmh} km/h)`, coins: speedCoins });
  }

  const nextWinStreak = won ? prevWinStreak + 1 : 0;
  if (won && nextWinStreak >= 2) {
    const streakCoins = Math.min(2000, nextWinStreak * 350);
    const streakDiamonds = Math.min(12, nextWinStreak * 2);
    bonusCoins += streakCoins;
    diamonds += streakDiamonds;
    breakdown.push({
      label: `${nextWinStreak}x Win Streak Bonus`,
      coins: streakCoins,
      diamonds: streakDiamonds,
    });
  }

  return {
    won,
    position,
    baseCoins,
    bonusCoins,
    totalCoins: baseCoins + bonusCoins,
    diamondsEarned: diamonds,
    winStreak: nextWinStreak,
    breakdown,
  };
}

export function applyDiamondPackPurchase(
  wallet: WalletState,
  packId: DiamondPack['id']
): { wallet: WalletState; addedDiamonds: number } | null {
  const pack = DIAMOND_PACKS.find((p) => p.id === packId);
  if (!pack) return null;
  const addedDiamonds = pack.diamonds + pack.bonusDiamonds;
  return {
    addedDiamonds,
    wallet: {
      ...wallet,
      diamonds: wallet.diamonds + addedDiamonds,
      totalDiamondsEarned: wallet.totalDiamondsEarned + addedDiamonds,
    },
  };
}

export function applyCoinBundleExchange(
  wallet: WalletState,
  bundleId: CoinBundle['id']
): { wallet: WalletState; addedCoins: number } | null {
  const bundle = COIN_BUNDLES.find((b) => b.id === bundleId);
  if (!bundle || wallet.diamonds < bundle.diamondCost) return null;
  return {
    addedCoins: bundle.coins,
    wallet: {
      ...wallet,
      diamonds: wallet.diamonds - bundle.diamondCost,
      coins: wallet.coins + bundle.coins,
      totalCoinsEarned: wallet.totalCoinsEarned + bundle.coins,
    },
  };
}

export function claimDailyBonus(
  wallet: WalletState,
  todayIsoDate: string
): { wallet: WalletState; coins: number; diamonds: number } | null {
  if (wallet.lastDailyClaimDate === todayIsoDate) return null;
  const coins = 850;
  const diamonds = 20;
  return {
    coins,
    diamonds,
    wallet: {
      ...wallet,
      coins: wallet.coins + coins,
      diamonds: wallet.diamonds + diamonds,
      totalCoinsEarned: wallet.totalCoinsEarned + coins,
      totalDiamondsEarned: wallet.totalDiamondsEarned + diamonds,
      lastDailyClaimDate: todayIsoDate,
    },
  };
}

export const CAR_IDS = Object.keys(CAR_VARIANTS) as CarVariantId[];

export function getTunedHorsepower(
  base: CarVariant,
  custom?: CarCustomization
): number {
  if (!custom) return base.baseHp;
  const stageMult =
    custom.engineStage === 4
      ? 1.38
      : custom.engineStage === 3
        ? 1.24
        : custom.engineStage === 2
          ? 1.12
          : 1.0;
  const exhaustBonus =
    custom.exhaustStyle === 'flame-ti'
      ? 45
      : custom.exhaustStyle === 'quad-carbon'
        ? 30
        : custom.exhaustStyle === 'twin-ti'
          ? 18
          : 0;
  return Math.round(base.baseHp * stageMult + exhaustBonus);
}

/**
 * Computes real physics performance specs after applying Garage upgrades
 * (Engine Stage, Exhaust, Spoiler Downforce, Body Kit Aero, and Forged Wheels).
 */
export function getTunedCarVariant(
  base: CarVariant,
  custom?: CarCustomization
): CarVariant {
  if (!custom) return base;
  const st = custom.engineStage ?? 1;
  const engAcc = st === 4 ? 4.2 : st === 3 ? 2.7 : st === 2 ? 1.4 : 0;
  const engVmax = st === 4 ? 9.5 : st === 3 ? 6.0 : st === 2 ? 3.0 : 0;

  const exhAcc =
    custom.exhaustStyle === 'flame-ti'
      ? 1.1
      : custom.exhaustStyle === 'quad-carbon'
        ? 0.75
        : custom.exhaustStyle === 'twin-ti'
          ? 0.4
          : 0;
  const exhVmax =
    custom.exhaustStyle === 'flame-ti'
      ? 2.2
      : custom.exhaustStyle === 'quad-carbon'
        ? 1.4
        : custom.exhaustStyle === 'twin-ti'
          ? 0.8
          : 0;

  const wingGrip =
    custom.spoilerStyle === 'dual-wing'
      ? 1.05
      : custom.spoilerStyle === 'gt3-swan'
        ? 0.72
        : custom.spoilerStyle === 'lip'
          ? 0.32
          : 0;
  const wingAl =
    custom.spoilerStyle === 'dual-wing'
      ? 3.2
      : custom.spoilerStyle === 'gt3-swan'
        ? 2.1
        : custom.spoilerStyle === 'lip'
          ? 0.9
          : 0;

  const kitGrip =
    custom.bodyKit === 'gt-wide'
      ? 0.85
      : custom.bodyKit === 'street-carbon'
        ? 0.4
        : 0;
  const kitBrake =
    custom.bodyKit === 'gt-wide'
      ? 2.4
      : custom.bodyKit === 'street-carbon'
        ? 1.1
        : 0;

  const wheelGrip =
    custom.wheelStyle === 'forged-multi'
      ? 0.7
      : custom.wheelStyle === 'aero-disc'
        ? 0.55
        : custom.wheelStyle === 'deep-5'
          ? 0.35
          : 0;
  const wheelTurn =
    custom.wheelStyle === 'forged-multi'
      ? 0.14
      : custom.wheelStyle === 'aero-disc'
        ? 0.1
        : custom.wheelStyle === 'deep-5'
          ? 0.06
          : 0;

  const stanceGrip =
    custom.stance === 'slammed'
      ? 0.55
      : custom.stance === 'lowered'
        ? 0.3
        : 0;
  const stanceAl =
    custom.stance === 'slammed'
      ? 1.6
      : custom.stance === 'lowered'
        ? 0.85
        : 0;

  return {
    ...base,
    acc: +(base.acc + engAcc + exhAcc).toFixed(2),
    vmax: +(base.vmax + engVmax + exhVmax).toFixed(2),
    brake: +(base.brake + kitBrake + (st >= 3 ? 1.8 : 0)).toFixed(2),
    grip: +(base.grip + wingGrip + kitGrip + wheelGrip + stanceGrip).toFixed(2),
    turn: +(base.turn + wheelTurn).toFixed(2),
    al: +(base.al + wingAl + kitGrip * 1.4 + stanceAl).toFixed(2),
  };
}

export const AI_PERSONALITIES: AiPersonality[] = [
  {
    name: 'K. Takahashi',
    aggression: 1.06,
    brakingMargin: 0.94,
    apexBias: 1.12,
    defensive: 0.45,
    nitroThreshold: 32,
  },
  {
    name: 'L. Moretti',
    aggression: 1.0,
    brakingMargin: 1.0,
    apexBias: 1.0,
    defensive: 0.72,
    nitroThreshold: 40,
  },
  {
    name: 'E. Vance',
    aggression: 1.11,
    brakingMargin: 0.96,
    apexBias: 0.92,
    defensive: 0.85,
    nitroThreshold: 26,
  },
];

export const RACE_MODES: Record<
  RaceModeId,
  { id: RaceModeId; name: string; tagline: string; carsCount: number }
> = {
  quick: {
    id: 'quick',
    name: 'Quick Race',
    tagline: '4-car circuit race with customizable laps, weather & AI pace',
    carsCount: 4,
  },
  'time-trial': {
    id: 'time-trial',
    name: 'Time Trial',
    tagline: 'Solo hotlap attack chasing personal & circuit lap records',
    carsCount: 1,
  },
  championship: {
    id: 'championship',
    name: 'Championship',
    tagline: '5-round Grand Tour across all 5 circuits for cumulative points',
    carsCount: 4,
  },
  drift: {
    id: 'drift',
    name: 'Drift Challenge',
    tagline: '90-second scored drift showdown with live angle multipliers',
    carsCount: 1,
  },
  elimination: {
    id: 'elimination',
    name: 'Elimination',
    tagline: 'Last-place driver is knocked out every 25s until one survives',
    carsCount: 4,
  },
  'free-drive': {
    id: 'free-drive',
    name: 'Free Drive',
    tagline: 'Open track cruise with zero countdown, traffic or lap pressure',
    carsCount: 1,
  },
  'ai-challenge': {
    id: 'ai-challenge',
    name: 'AI Duel',
    tagline: 'High-stakes 1v1 showdown against an elite rival boss',
    carsCount: 2,
  },
};

export const RACE_MODE_IDS: RaceModeId[] = [
  'quick',
  'time-trial',
  'championship',
  'drift',
  'elimination',
  'free-drive',
  'ai-challenge',
];

export function getCarStats(
  c: CarVariant,
  custom?: CarCustomization
): [number, number, number, number] {
  const t = getTunedCarVariant(c, custom);
  return [
    t.vmax / 99,
    t.acc / 32,
    (t.al + t.grip * 2) / 58,
    t.brake / 41,
  ].map((v) => Math.round(clamp(v, 0.12, 1) * 100)) as [
    number,
    number,
    number,
    number,
  ];
}

export const DIFFICULTY_SPECS: Record<
  Difficulty,
  { label: string; mult: number }
> = {
  rookie: { label: 'ROOKIE', mult: 0.91 },
  pro: { label: 'PRO', mult: 1.0 },
  legend: { label: 'LEGEND', mult: 1.105 },
};

export interface WeatherPhysics {
  gripMult: number;
  brakeMult: number;
  dragMult: number;
  aiSpeedMult: number;
  wetness: number; // 0..1
}

export function getWeatherPhysics(weather: WeatherType): WeatherPhysics {
  switch (weather) {
    case 'heavy-rain':
      return {
        gripMult: 0.72,
        brakeMult: 0.82,
        dragMult: 1.06,
        aiSpeedMult: 0.91,
        wetness: 1.0,
      };
    case 'light-rain':
      return {
        gripMult: 0.84,
        brakeMult: 0.9,
        dragMult: 1.03,
        aiSpeedMult: 0.95,
        wetness: 0.62,
      };
    case 'cloudy':
      return {
        gripMult: 0.97,
        brakeMult: 0.98,
        dragMult: 1.0,
        aiSpeedMult: 0.99,
        wetness: 0.08,
      };
    default:
      return {
        gripMult: 1.0,
        brakeMult: 1.0,
        dragMult: 1.0,
        aiSpeedMult: 1.0,
        wetness: 0.0,
      };
  }
}

export function createCarState(
  id: CarVariantId,
  driverName = 'You',
  personality?: AiPersonality,
  custom?: CarCustomization
): CarState {
  const base = CAR_VARIANTS[id];
  const tuned = getTunedCarVariant(base, custom);
  return {
    id,
    driverName,
    personality,
    c: tuned,
    x: 0,
    z: 0,
    h: 0,
    vx: 0,
    vz: 0,
    s: 0,
    steer: 0,
    idx: 0,
    lap: -1,
    lat: 0,
    ls: 0,
    fin: 0,
    best: 0,
    last: 0,
    lane: 0,
    baseLane: 0,
    avoidSide: 0,
    avoidTimer: 0,
    prog: 0,
    off: 0,
    spin: 0,
    sk: 1,
    nitro: 100,
    nitroActive: false,
    brakingActive: false,
    draftingActive: false,
    driftingActive: false,
    driftCharge: 0,
    driftScore: 0,
    driftMultiplier: 1,
    driftBoostTimer: 0,
    eliminated: false,
    skidClock: 0,
    topSpeedKmh: 0,
  };
}

export function placeCar(
  c: CarState,
  idx: number,
  lat: number,
  track: TrackData = TRACK
) {
  const safeIdx = ((idx % track.N) + track.N) % track.N;
  c.idx = safeIdx;
  c.x = track.x[safeIdx] + track.nx[safeIdx] * lat;
  c.z = track.z[safeIdx] + track.nz[safeIdx] * lat;
  c.h = track.h[safeIdx];
  c.vx = 0;
  c.vz = 0;
  c.s = 0;
  c.steer = 0;
  c.lat = lat;
  c.draftingActive = false;
  c.driftingActive = false;
  c.driftCharge = 0;
  c.driftMultiplier = 1;
  c.driftBoostTimer = 0;
  c.eliminated = false;
  c.prog = c.lap * track.N + safeIdx;
}

export function locateOnTrack(c: CarState, track: TrackData = TRACK): number {
  let bestDistSq = 1e18;
  const startIdx = ((c.idx % track.N) + track.N) % track.N;
  let bestIdx = startIdx;
  for (let j = -14; j <= 14; j++) {
    const i = (startIdx + j + track.N) % track.N;
    const dx = c.x - track.x[i];
    const dz = c.z - track.z[i];
    const q = dx * dx + dz * dz;
    if (q < bestDistSq) {
      bestDistSq = q;
      bestIdx = i;
    }
  }
  const prevIdx = c.idx;
  c.idx = bestIdx;
  c.lat =
    (c.x - track.x[bestIdx]) * track.nx[bestIdx] +
    (c.z - track.z[bestIdx]) * track.nz[bestIdx];

  let ev = 0;
  if (prevIdx > track.N * 0.8 && bestIdx < track.N * 0.2) {
    c.lap++;
    ev = 1;
  } else if (prevIdx < track.N * 0.2 && bestIdx > track.N * 0.8) {
    c.lap--;
    ev = -1;
  }
  c.prog = c.lap * track.N + bestIdx;
  return ev;
}

/**
 * Checks whether a car is currently tucked inside another active car's
 * aerodynamic slipstream cone (4..28m behind, <2.6m lateral offset, >22 m/s).
 */
export function isInSlipstream(car: CarState, allCars: CarState[]): boolean {
  if (car.s < 22 || car.off || car.eliminated) return false;
  const fx = Math.sin(car.h);
  const fz = Math.cos(car.h);
  const rx = fz;
  const rz = -fx;
  for (const o of allCars) {
    if (o === car || o.fin || o.eliminated || o.s < 18) continue;
    const dx = o.x - car.x;
    const dz = o.z - car.z;
    const forward = dx * fx + dz * fz;
    if (forward < 4.0 || forward > 28.0) continue;
    const lat = Math.abs(dx * rx + dz * rz);
    if (lat < 2.6) {
      return true;
    }
  }
  return false;
}

/**
 * Detects whether a car is travelling backwards relative to track direction.
 */
export function isWrongWay(car: CarState, track: TrackData = TRACK): boolean {
  if (car.s < 4.5) return false;
  const idx = ((car.idx % track.N) + track.N) % track.N;
  const tx = Math.sin(track.h[idx]);
  const tz = Math.cos(track.h[idx]);
  const fx = Math.sin(car.h);
  const fz = Math.cos(car.h);
  return fx * tx + fz * tz < -0.35;
}

/**
 * Looks ahead along the spline to provide rally/GT-style cornering pace warnings.
 */
export function getUpcomingTurn(
  idx: number,
  track: TrackData = TRACK
): TurnSeverity {
  const N = track.N;
  let totalTurn = 0;
  let peakCurv = 0;
  for (let d = 14; d <= 44; d += 2) {
    const i = (idx + d) % N;
    const dh = wrapAngle(track.h[(i + 2) % N] - track.h[(i + N - 2) % N]);
    totalTurn += dh;
    if (track.ka[i] > peakCurv) peakCurv = track.ka[i];
  }
  if (peakCurv < 0.0082 || Math.abs(totalTurn) < 0.36) return 'none';
  const isLeft = totalTurn > 0;
  if (peakCurv > 0.0138 || Math.abs(totalTurn) > 1.05) {
    return isLeft ? 'hairpin-left' : 'hairpin-right';
  }
  return isLeft ? 'left' : 'right';
}

export function driveCar(
  c: CarState,
  u: ControlInput,
  dt: number,
  inSlipstream = false,
  weather: WeatherType = 'clear',
  track: TrackData = TRACK
) {
  const k = c.c;
  const wx = getWeatherPhysics(weather);
  let fx = Math.sin(c.h);
  let fz = Math.cos(c.h);
  let s = c.vx * fx + c.vz * fz;

  // Eliminated cars gently coast down out of contention
  if (c.eliminated) {
    c.vx *= Math.max(0, 1 - dt * 2.2);
    c.vz *= Math.max(0, 1 - dt * 2.2);
    c.s = Math.hypot(c.vx, c.vz);
    c.x += c.vx * dt;
    c.z += c.vz * dt;
    c.nitroActive = false;
    c.brakingActive = true;
    c.driftingActive = false;
    c.draftingActive = false;
    return;
  }

  // Crisp motorsport steering response with fast counter-steer snap & high-speed composure
  const steerSpeedDamp = 1 - clamp((Math.abs(s) - 42) / 165, 0, 0.22);
  const reversingSteer = u.st !== 0 && Math.sign(u.st) !== Math.sign(c.steer);
  const releasingSteer = u.st === 0 && Math.abs(c.steer) > 0.01;
  const steerRate =
    (reversingSteer ? 18.5 : releasingSteer ? 16.0 : 13.8) * steerSpeedDamp;
  c.steer += (u.st - c.steer) * Math.min(1, dt * steerRate);

  c.off = Math.abs(c.lat) > track.halfWidth + 1.5 ? 1 : 0;
  c.draftingActive = inSlipstream && !c.off && s > 22 && u.th > 0.1;

  // Drift detection, progressive multiplier (1x..4x) & drift-exit turbo surge
  const latVelMag = Math.abs(c.vx * fz - c.vz * fx);
  const driftThreshold = weather === 'heavy-rain' ? 3.5 : 4.2;
  const driftingNow = !c.off && s > 15 && (u.hb > 0 || latVelMag > driftThreshold);
  if (driftingNow) {
    c.driftingActive = true;
    c.driftCharge = Math.min(3.5, c.driftCharge + dt);
    c.driftMultiplier = clamp(1 + Math.floor(c.driftCharge * 1.15), 1, 4);
    c.driftScore += Math.round(
      (s * 1.5 + latVelMag * 5.6) * c.driftMultiplier * dt
    );
  } else {
    if (c.driftingActive && c.driftCharge >= 0.45) {
      c.driftBoostTimer = Math.max(c.driftBoostTimer, 0.95);
    }
    c.driftingActive = false;
    c.driftCharge = Math.max(0, c.driftCharge - dt * 2.2);
    if (c.driftCharge < 0.2) c.driftMultiplier = 1;
  }
  if (c.driftBoostTimer > 0) {
    c.driftBoostTimer = Math.max(0, c.driftBoostTimer - dt);
  }

  const boostOn = !!u.nt && c.nitro > 0 && s > 6 && u.th > 0.05 && !c.off;
  const nitroRate = boostOn
    ? -28
    : (driftingNow ? 18 : 5.2) + (c.draftingActive ? 9.5 : 0);
  c.nitro = clamp(c.nitro + nitroRate * dt, 0, 100);
  c.nitroActive = boostOn || c.driftBoostTimer > 0.05;
  c.brakingActive = u.br > 0.12 && s > 2;

  const aeroMult = c.draftingActive ? 1.07 : 1.0;
  const boostMult = boostOn ? 1.25 : c.driftBoostTimer > 0.05 ? 1.13 : 1.0;
  const vm = k.vmax * (c.off ? 0.54 : 1) * boostMult * aeroMult;

  let a = 0;
  if (u.th > 0 && s < vm) {
    const powerBoost = boostOn ? 1.24 : c.driftBoostTimer > 0.05 ? 1.15 : 1.0;
    // Slight low-end launch traction sensitivity in heavy rain
    const launchTraction = s < 18 ? 0.91 + 0.09 * wx.gripMult : 1.0;
    a +=
      k.acc *
      u.th *
      (1 - (s / vm) * (s / vm)) *
      powerBoost *
      aeroMult *
      launchTraction;
  }
  if (u.br > 0) {
    a -=
      s > 1
        ? k.brake * 1.08 * wx.brakeMult * u.br
        : s > -14
          ? k.acc * 0.55 * u.br
          : 0;
  }
  // Aerodynamic quadratic drag + rolling resistance + wet water-drag
  a -=
    Math.sign(s) *
    (1.15 + 0.00055 * wx.dragMult * s * s + (c.off ? 9.2 : 0));
  s += a * dt;
  if (Math.abs(s) < 0.05 && !u.th && !u.br) s = 0;

  // Enhanced apex bite, trail-braking turn-in bonus, and progressive high-speed downforce stability
  const downforceBonus = 1 + clamp((Math.abs(s) - 24) / 95, 0, 0.22);
  const trailBrakeBite = u.br > 0.15 && Math.abs(s) > 14 ? 1.12 : 1.0;
  const effAl = k.al * (0.62 + 0.38 * wx.gripMult) * downforceBonus * trailBrakeBite;
  const lowSpeedCurve = clamp(Math.abs(s) / 7.5, 0, 1);
  const w = Math.min(
    k.turn * steerSpeedDamp * lowSpeedCurve,
    (1.24 * effAl) / Math.max(Math.abs(s), 1)
  );
  c.h += c.steer * w * Math.sign(s) * (u.hb ? 1.34 : 1) * dt;

  fx = Math.sin(c.h);
  fz = Math.cos(c.h);
  const so = c.vx * fx + c.vz * fz;
  let lx = c.vx - fx * so;
  let lz = c.vz - fz * so;
  // Stabilized drift exit grip: holds controlled slip while handbraking, snaps cleanly on release
  const stabilityMult = !u.hb && Math.abs(c.steer) < 0.15 ? 1.28 : 1.0;
  const effGrip =
    (u.hb ? k.grip * 0.26 : k.grip) * wx.gripMult * downforceBonus * stabilityMult;
  const g = Math.max(0, 1 - effGrip * dt);
  lx *= g;
  lz *= g;

  c.vx = fx * s + lx;
  c.vz = fz * s + lz;
  c.s = s;
  c.x += c.vx * dt;
  c.z += c.vz * dt;
  c.spin += s * dt;
  const kmh = Math.round(Math.abs(s) * 3.6);
  if (kmh > c.topSpeedKmh) c.topSpeedKmh = kmh;
}

export function resolveCollision(a: CarState, b: CarState): number {
  const pp = [-1.4, 1.4];
  const radius = 2.15;
  let maxImpact = 0;
  for (const ua of pp) {
    for (const ub of pp) {
      const ax = a.x + Math.sin(a.h) * ua;
      const az = a.z + Math.cos(a.h) * ua;
      const bx = b.x + Math.sin(b.h) * ub;
      const bz = b.z + Math.cos(b.h) * ub;
      let dx = ax - bx;
      let dz = az - bz;
      const d = Math.hypot(dx, dz);
      if (d >= radius || d < 1e-4) continue;
      dx /= d;
      dz /= d;
      const overlap = (radius - d) / 2;
      a.x += dx * overlap;
      a.z += dz * overlap;
      b.x -= dx * overlap;
      b.z -= dz * overlap;
      const rv = (a.vx - b.vx) * dx + (a.vz - b.vz) * dz;
      if (rv < 0) {
        maxImpact = Math.max(maxImpact, Math.abs(rv));
        const j = rv * 0.6;
        a.vx -= j * dx;
        a.vz -= j * dz;
        b.vx += j * dx;
        b.vz += j * dz;
      }
    }
  }
  return maxImpact;
}

export function applyWallBounce(
  c: CarState,
  track: TrackData = TRACK
): number {
  const i = ((c.idx % track.N) + track.N) % track.N;
  const l = c.lat;
  const wallLimit = track.wallOffset;
  let impact = 0;
  if (Math.abs(l) > wallLimit) {
    const g = Math.sign(l);
    const o = Math.abs(l) - wallLimit;
    c.x -= track.nx[i] * g * o;
    c.z -= track.nz[i] * g * o;
    c.lat = g * wallLimit;
    const vo = (c.vx * track.nx[i] + c.vz * track.nz[i]) * g;
    if (vo > 0) {
      impact = vo;
      c.vx -= track.nx[i] * g * vo * 1.25;
      c.vz -= track.nz[i] * g * vo * 1.25;
    }
    c.vx *= 0.985;
    c.vz *= 0.985;
  }
  return impact;
}

export function recoverCar(c: CarState, track: TrackData = TRACK) {
  const i = ((c.idx % track.N) + track.N) % track.N;
  c.x = track.x[i];
  c.z = track.z[i];
  c.h = track.h[i];
  c.vx = 0;
  c.vz = 0;
  c.s = 0;
  c.lat = 0;
  c.driftCharge = 0;
  c.driftMultiplier = 1;
  c.driftingActive = false;
}

export function computeAiControl(
  c: CarState,
  allCars: CarState[],
  skill: number,
  boost: number,
  dt = 1 / 60,
  track: TrackData = TRACK,
  weather: WeatherType = 'clear'
): ControlInput {
  if (c.eliminated) {
    return { st: 0, th: 0, br: 0.7, hb: 0, nt: 0 };
  }

  const k = c.c;
  const p = c.personality ?? AI_PERSONALITIES[0];
  const wx = getWeatherPhysics(weather);
  const s = Math.max(0, c.s);
  const N = track.N;
  const hw = track.halfWidth;
  const look = clamp(8 + Math.abs(s) * 0.145, 9, 22);
  const ti = (c.idx + Math.round(look)) % N;

  // Scan ahead for peak corner curvature (for predictive braking) & near-turn curvature (for apex line)
  let curve = 0;
  let turn = 0;
  let nearCurve = 0;
  let nearTurn = 0;
  for (let d = 3; d <= look + 14; d += 2) {
    const i = (c.idx + d) % N;
    const v = track.ka[i];
    const tDir = wrapAngle(track.h[(i + 2) % N] - track.h[(i + N - 2) % N]);
    if (v > curve) {
      curve = v;
      turn = tDir;
    }
    if (d <= 12 && v > nearCurve) {
      nearCurve = v;
      nearTurn = tDir;
    }
  }

  // Detect cars ahead (overtake / draft) & cars immediately behind (defensive line)
  let lead: CarState | null = null;
  let leadForward = 1e9;
  let draftCandidate: CarState | null = null;
  let threatBehindLat: number | null = null;

  const mySin = Math.sin(c.h);
  const myCos = Math.cos(c.h);
  const myLateral =
    (c.x - track.x[c.idx]) * track.nx[c.idx] +
    (c.z - track.z[c.idx]) * track.nz[c.idx];

  for (const o of allCars) {
    if (o === c || o.fin || o.eliminated) continue;
    const dx = o.x - c.x;
    const dz = o.z - c.z;
    const forward = dx * mySin + dz * myCos;
    const lateral =
      (o.x - track.x[c.idx]) * track.nx[c.idx] +
      (o.z - track.z[c.idx]) * track.nz[c.idx];
    const latDiff = Math.abs(lateral - myLateral);

    if (forward >= 4 && forward <= 26 && latDiff < 2.5) {
      draftCandidate = o;
    }
    if (forward > 1.2 && forward < 34 && latDiff < 4.9 && forward < leadForward) {
      lead = o;
      leadForward = forward;
    }
    if (
      forward < -3.5 &&
      forward > -15 &&
      o.s > c.s + 2 &&
      Math.abs(lateral - myLateral) < 5.5
    ) {
      threatBehindLat = lateral;
    }
  }

  // Multi-car overtake lane scoring
  if (lead && (c.avoidTimer <= 0 || leadForward < 10)) {
    const scoreLane = (candidate: number) => {
      let score = hw - 1.6 - Math.abs(candidate) * 0.7;
      if (nearCurve > 0.004 && Math.sign(candidate) === Math.sign(nearTurn)) {
        score += 2.2 * p.apexBias;
      }
      for (const o of allCars) {
        if (o === c || o.fin || o.eliminated) continue;
        const dx = o.x - c.x;
        const dz = o.z - c.z;
        const forward = dx * mySin + dz * myCos;
        if (forward > -4.5 && forward < 30) {
          const lateral =
            (o.x - track.x[c.idx]) * track.nx[c.idx] +
            (o.z - track.z[c.idx]) * track.nz[c.idx];
          const gap = Math.abs(lateral - candidate);
          if (gap < 4.5) {
            const urgency = 1 - clamp(forward, 0, 32) / 36;
            score -= (4.5 - gap) * 2.5 * urgency;
          }
        }
      }
      return score;
    };
    const left = scoreLane(-4.6);
    const center = scoreLane(0);
    const right = scoreLane(4.6);
    if (left >= right && left >= center) {
      c.avoidSide = -1;
    } else if (right >= left && right >= center) {
      c.avoidSide = 1;
    } else {
      c.avoidSide = Math.sign(-myLateral) || 1;
    }
    c.avoidTimer = 1.25;
  }

  // Optimal racing line with personality apex bias + defensive blocking on straights
  let laneGoal = c.baseLane ?? c.lane;
  if (nearCurve > 0.0032) {
    laneGoal =
      Math.sign(nearTurn) *
      clamp(nearCurve * 260 * p.apexBias, 1.5, hw - 2.3);
  } else if (curve > 0.0045) {
    laneGoal = -Math.sign(turn) * clamp(curve * 180, 1.2, hw - 3.2);
  } else if (
    threatBehindLat !== null &&
    p.defensive > 0.55 &&
    skill >= 0.98 &&
    !lead
  ) {
    // Subtle one-move defensive line protection on straights
    laneGoal = clamp(threatBehindLat * 0.65, -hw + 2.8, hw - 2.8);
  }

  if (c.avoidTimer > 0) {
    laneGoal = c.avoidSide * 4.4;
    c.avoidTimer = Math.max(0, c.avoidTimer - dt);
  }
  if (Math.abs(c.lat) > hw - 2.0) {
    laneGoal = clamp(-c.lat * 0.65, -2.5, 2.5);
  }
  laneGoal = clamp(laneGoal, -hw + 1.9, hw - 1.9);
  c.lane += (laneGoal - c.lane) * Math.min(1, dt * (c.avoidTimer > 0 ? 3.8 : 2.6));

  const tx = track.x[ti] + track.nx[ti] * c.lane;
  const tz = track.z[ti] + track.nz[ti] * c.lane;
  const e = wrapAngle(Math.atan2(tx - c.x, tz - c.z) - c.h);

  const slipstreamMult = draftCandidate && curve < 0.003 ? 1.055 : 1.0;

  // Wet-weather & personality-tuned cornering speed envelope
  const effCornerLat = k.al * 0.94 * wx.aiSpeedMult * p.brakingMargin;
  let vt = Math.min(
    k.vmax * skill * boost * slipstreamMult * (0.98 + (p.aggression - 1) * 0.25),
    Math.sqrt(effCornerLat / (curve + 1e-4))
  );
  if (lead && leadForward < 12 && c.avoidTimer <= 0.1) {
    vt = Math.min(vt, Math.max(lead.s - 1.2, 20));
  }
  if (c.off) vt = Math.min(vt, 27);

  const steerAngleAbs = Math.abs(e);
  if (steerAngleAbs > 0.45 && s > 24) {
    vt = Math.min(vt, 30);
  }

  const steering = clamp(e * 2.75, -1, 1);
  const throttle = clamp((vt - s + 1.8) / 6.5, 0, 1);
  const useNitro =
    c.nitro > p.nitroThreshold &&
    curve < 0.0025 &&
    s > 22 &&
    (!lead || leadForward > 16 || c.avoidTimer > 0.25) &&
    throttle > 0.15;

  return {
    st: steering,
    th: throttle,
    br: clamp((s - vt - 0.8) / 7.5, 0, 1),
    hb: 0,
    nt: useNitro ? 1 : 0,
  };
}

export function getStandings(allCars: CarState[]): CarState[] {
  return allCars.slice().sort((a, b) => {
    if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
    return a.fin && b.fin
      ? a.fin - b.fin
      : a.fin
        ? -1
        : b.fin
          ? 1
          : b.prog - a.prog;
  });
}

export function getPlayerPosition(
  allCars: CarState[],
  player: CarState
): number {
  return getStandings(allCars).indexOf(player) + 1;
}

/**
 * Returns the last-place non-eliminated car for Elimination Race knockouts.
 */
export function findEliminationCandidate(allCars: CarState[]): CarState | null {
  const active = getStandings(allCars).filter((c) => !c.eliminated);
  if (active.length <= 1) return null;
  return active[active.length - 1];
}

export function computeGearAndRpm(
  speedMs: number,
  vmaxMs: number
): {
  gear: number;
  rpmRatio: number;
} {
  const absSpeed = Math.abs(speedMs);
  const band = Math.max(1, vmaxMs / 6);
  const gear = clamp(Math.floor(absSpeed / band) + 1, 1, 6);
  const rpmPhase = (absSpeed / band) % 1;
  const rpmRatio = clamp(
    0.18 + (gear === 6 && absSpeed > vmaxMs ? 0.82 : rpmPhase * 0.78),
    0.18,
    1
  );
  return { gear, rpmRatio };
}

export function formatRaceTime(t: number): string {
  const safe = Math.max(0, t);
  const m = Math.floor(safe / 60);
  const s = safe - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`;
}

export function formatOrdinal(n: number): string {
  return ['', '1st', '2nd', '3rd', '4th'][n] || `${n}th`;
}
