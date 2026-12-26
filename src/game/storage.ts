import { CAR_VARIANTS } from './rules';
import {
  CarCustomization,
  CarVariantId,
  ChampionshipState,
  MissionItem,
  PlayerProfile,
  QualityPreset,
  TrackId,
} from './types';

export const STORAGE_KEY = 'apex_duel_ultimate_x_v2';
export const LEGACY_BEST_KEY = 'apex_duel_best_lap_sec';
export const CHAMPIONSHIP_ROUNDS: TrackId[] = [
  'alpine',
  'coastal',
  'desert',
  'city',
  'gp',
];

export const STARTER_UNLOCKED_CARS: CarVariantId[] = [
  'sup',
  'supn',
  'supl',
  'bug',
  'bugr',
  'bugy',
];

export function createDefaultMissions(): MissionItem[] {
  return [
    {
      id: 'win-race',
      title: 'Win 1 Race (P1 Finish)',
      target: 1,
      progress: 0,
      rewardCoins: 1500,
      rewardDiamonds: 18,
      claimed: false,
    },
    {
      id: 'hit-300',
      title: 'Reach 280 km/h Top Speed',
      target: 280,
      progress: 0,
      rewardCoins: 1000,
      rewardDiamonds: 12,
      claimed: false,
    },
    {
      id: 'drift-2500',
      title: 'Score 2,000 Drift Points',
      target: 2000,
      progress: 0,
      rewardCoins: 1200,
      rewardDiamonds: 14,
      claimed: false,
    },
    {
      id: 'collect-coins',
      title: 'Collect 10 Track Coins',
      target: 10,
      progress: 0,
      rewardCoins: 900,
      rewardDiamonds: 10,
      claimed: false,
    },
  ];
}

export const DEFAULT_CUSTOMIZATION: CarCustomization = {
  paintHex: null,
  wheelHex: null,
  caliperHex: '#e62e2e',
  finish: 'gloss',
  windowTint: 'smoke',
  stance: 'track',
  headlightTint: 'xenon',
  plateText: 'APEX',
  decalStyle: 'gt-number',
  engineStage: 1,
  spoilerStyle: 'stock',
  bodyKit: 'stock',
  exhaustStyle: 'stock',
  wheelStyle: 'stock',
  underglowHex: null,
};

export function createFreshChampionship(
  playerCar: CarVariantId = 'sup'
): ChampionshipState {
  return {
    active: false,
    roundIndex: 0,
    rounds: [...CHAMPIONSHIP_ROUNDS],
    standings: [
      {
        id: 'player',
        name: 'You',
        carId: playerCar,
        swatch: '#38d2ff',
        isPlayer: true,
        points: 0,
      },
      {
        id: 'ai-0',
        name: 'K. Takahashi',
        carId: playerCar === 'supc' ? 'supn' : 'supc',
        swatch: '#ff7a00',
        isPlayer: false,
        points: 0,
      },
      {
        id: 'ai-1',
        name: 'L. Moretti',
        carId: playerCar === 'bugr' ? 'bugc' : 'bugr',
        swatch: '#c4161c',
        isPlayer: false,
        points: 0,
      },
      {
        id: 'ai-2',
        name: 'E. Vance',
        carId: playerCar === 'bugm' ? 'supt' : 'bugm',
        swatch: '#f2bb14',
        isPlayer: false,
        points: 0,
      },
    ],
    completed: false,
  };
}

export function detectDefaultQuality(): QualityPreset {
  if (typeof window === 'undefined') return 'high';
  const cores = navigator.hardwareConcurrency || 4;
  const isCoarse =
    window.matchMedia &&
    window.matchMedia('(hover: none) and (pointer: coarse)').matches;
  if (isCoarse || cores <= 4) return 'medium';
  return 'high';
}

export function createDefaultProfile(): PlayerProfile {
  return {
    version: 3,
    selectedCar: 'sup',
    selectedTrack: 'alpine',
    selectedRaceMode: 'quick',
    timeOfDay: 'day',
    weather: 'clear',
    difficulty: 'pro',
    laps: 3,
    customizations: {},
    records: {},
    stats: {
      racesCompleted: 0,
      wins: 0,
      totalLaps: 0,
      totalDriftScore: 0,
      topSpeedKmh: 0,
    },
    championship: createFreshChampionship('sup'),
    audio: {
      master: 0.85,
      engine: 0.9,
      effects: 0.85,
      environment: 0.75,
      music: 0.25,
      muted: false,
    },
    graphics: {
      quality: detectDefaultQuality(),
      cameraSensitivity: 1.0,
    },
    wallet: {
      coins: 6500,
      diamonds: 120,
      winStreak: 0,
      totalCoinsEarned: 6500,
      totalDiamondsEarned: 120,
      lastDailyClaimDate: '',
    },
    unlockedCars: [...STARTER_UNLOCKED_CARS],
    ownedMods: {},
    missions: createDefaultMissions(),
  };
}

export function getCarCustomization(
  profile: PlayerProfile,
  carId: CarVariantId
): CarCustomization {
  const variant = CAR_VARIANTS[carId];
  const factoryDefaults = variant?.defaultCustom ?? {};
  const custom = profile.customizations[carId];
  return {
    ...DEFAULT_CUSTOMIZATION,
    ...factoryDefaults,
    ...(custom ?? {}),
  };
}

export function sanitizePlateText(raw: string): string {
  const cleaned = raw
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 6);
  return cleaned || 'APEX';
}

export function mergeLoadedProfile(parsed: Partial<PlayerProfile>): PlayerProfile {
  const base = createDefaultProfile();
  const validCar =
    parsed.selectedCar && parsed.selectedCar in CAR_VARIANTS
      ? parsed.selectedCar
      : base.selectedCar;
  return {
    ...base,
    ...parsed,
    version: 3,
    selectedCar: validCar,
    customizations: parsed.customizations ?? base.customizations,
    records: parsed.records ?? base.records,
    stats: { ...base.stats, ...(parsed.stats ?? {}) },
    championship: parsed.championship
      ? {
          ...base.championship,
          ...parsed.championship,
          rounds:
            parsed.championship.rounds?.length === 5
              ? parsed.championship.rounds
              : base.championship.rounds,
          standings:
            parsed.championship.standings?.length === 4
              ? parsed.championship.standings
              : base.championship.standings,
        }
      : base.championship,
    audio: { ...base.audio, ...(parsed.audio ?? {}) },
    graphics: { ...base.graphics, ...(parsed.graphics ?? {}) },
    wallet: { ...base.wallet, ...(parsed.wallet ?? {}) },
    unlockedCars: Array.isArray(parsed.unlockedCars) && parsed.unlockedCars.length > 0
      ? Array.from(new Set([...STARTER_UNLOCKED_CARS, ...parsed.unlockedCars.filter((id): id is CarVariantId => id in CAR_VARIANTS)]))
      : [...STARTER_UNLOCKED_CARS],
    ownedMods: parsed.ownedMods ?? base.ownedMods,
    missions:
      Array.isArray(parsed.missions) && parsed.missions.length === 4
        ? parsed.missions
        : createDefaultMissions(),
  };
}

export function loadProfile(): PlayerProfile {
  const base = createDefaultProfile();
  if (typeof window === 'undefined' || !window.localStorage) {
    return base;
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const legacyBest = Number(window.localStorage.getItem(LEGACY_BEST_KEY) || 0);
      if (Number.isFinite(legacyBest) && legacyBest > 10 && legacyBest < 600) {
        base.records.alpine = {
          bestLapSec: legacyBest,
          bestRaceSec: 0,
          bestDriftScore: 0,
        };
      }
      return base;
    }

    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    return mergeLoadedProfile(parsed);
  } catch {
    return base;
  }
}

export function saveProfile(profile: PlayerProfile): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
    const alpineLap = profile.records.alpine?.bestLapSec;
    if (alpineLap && alpineLap > 0) {
      window.localStorage.setItem(LEGACY_BEST_KEY, alpineLap.toFixed(3));
    }
  } catch {
    // Ignore storage quota / private mode failures safely
  }
}

export function serializeProfileExport(profile: PlayerProfile): string {
  return JSON.stringify(
    {
      app: 'Apex Duel Ultimate X',
      exportedAt: new Date().toISOString(),
      profile,
    },
    null,
    2
  );
}

export function parseProfileImport(rawJson: string): PlayerProfile | null {
  try {
    const parsed = JSON.parse(rawJson) as
      | { profile?: Partial<PlayerProfile> }
      | Partial<PlayerProfile>;
    const candidate =
      parsed && typeof parsed === 'object' && 'profile' in parsed && parsed.profile
        ? parsed.profile
        : (parsed as Partial<PlayerProfile>);
    if (!candidate || typeof candidate !== 'object') return null;
    return mergeLoadedProfile(candidate);
  } catch {
    return null;
  }
}

export const CHAMPIONSHIP_POINTS = [10, 6, 4, 2];

export function awardChampionshipPoints(
  champ: ChampionshipState,
  orderedEntryIds: string[]
): ChampionshipState {
  const nextStandings = champ.standings.map((entry) => {
    const pos = orderedEntryIds.indexOf(entry.id);
    const pts = pos >= 0 ? (CHAMPIONSHIP_POINTS[pos] ?? 1) : 0;
    return { ...entry, points: entry.points + pts };
  });
  nextStandings.sort((a, b) => b.points - a.points);
  const nextRound = champ.roundIndex + 1;
  const completed = nextRound >= champ.rounds.length;
  return {
    ...champ,
    active: !completed,
    roundIndex: completed ? champ.rounds.length - 1 : nextRound,
    standings: nextStandings,
    completed,
  };
}

export function getDriftChallengeRank(score: number): {
  tier: 'GOLD' | 'SILVER' | 'BRONZE' | 'COMPLETE';
  targetNext: number;
} {
  if (score >= 7500) return { tier: 'GOLD', targetNext: 7500 };
  if (score >= 4200) return { tier: 'SILVER', targetNext: 7500 };
  if (score >= 1800) return { tier: 'BRONZE', targetNext: 4200 };
  return { tier: 'COMPLETE', targetNext: 1800 };
}
