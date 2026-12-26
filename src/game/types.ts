export type GameMode = 'menu' | 'loading' | 'count' | 'race' | 'pause' | 'done';
export type BodyState = 'title' | 'playing' | 'paused' | 'gameover';
export type TimeOfDay = 'day' | 'sunset' | 'night';
export type WeatherType = 'clear' | 'cloudy' | 'light-rain' | 'heavy-rain';
export type Difficulty = 'rookie' | 'pro' | 'legend';
export type TrackId = 'alpine' | 'city' | 'coastal' | 'desert' | 'gp' | 'japan';
export type RaceModeId =
  | 'quick'
  | 'time-trial'
  | 'championship'
  | 'drift'
  | 'elimination'
  | 'free-drive'
  | 'ai-challenge';
export type QualityPreset = 'low' | 'medium' | 'high' | 'ultra' | 'max';
export type CameraMode = 0 | 1 | 2 | 3 | 4 | 5;
// 0 = Chase, 1 = Close, 2 = Hood, 3 = Bumper, 4 = Cockpit, 5 = Cinematic

export type CarModelId = 'sup' | 'bug';
export type BaseThumbId = 'sup' | 'supn' | 'supl' | 'bug' | 'bugr' | 'bugy';
export type CarVariantId =
  | 'sup'
  | 'supn'
  | 'supl'
  | 'supc'
  | 'supt'
  | 'supg'
  | 'supf'
  | 'bug'
  | 'bugr'
  | 'bugy'
  | 'bugc'
  | 'bugm'
  | 'bugg'
  | 'bugx';

export type EngineSoundId =
  | 'i6-turbo'
  | 'jdm-tuned'
  | 'drift-spool'
  | 'gt500-v8'
  | 'v12-quad'
  | 'v12-corsa'
  | 'hyper-w12'
  | 'lemans-proto';

export type TurnSeverity = 'none' | 'left' | 'right' | 'hairpin-left' | 'hairpin-right';
export type HeadlightTint = 'xenon' | 'amber' | 'ice' | 'crimson';
export type PaintFinish = 'gloss' | 'metallic' | 'pearl' | 'matte';
export type EngineStage = 1 | 2 | 3 | 4;
export type SpoilerStyle = 'stock' | 'lip' | 'gt3-swan' | 'dual-wing';
export type BodyKitStyle = 'stock' | 'street-carbon' | 'gt-wide';
export type ExhaustStyle = 'stock' | 'twin-ti' | 'quad-carbon' | 'flame-ti';
export type WheelStyle = 'stock' | 'deep-5' | 'forged-multi' | 'aero-disc';
export type WindowTintStyle = 'clear' | 'smoke' | 'limo' | 'mirror-blue' | 'gold-visor';
export type StanceStyle = 'track' | 'lowered' | 'slammed';
export type GarageCamAngle = 'auto' | 'front' | 'rear' | 'wheels' | 'engine';

export interface CarTint {
  w?: [number, number, number];
  r?: [number, number, number];
  p?: [number, number, number];
}

export interface CarCustomization {
  paintHex: string | null; // null = factory livery
  wheelHex: string | null; // null = factory rim
  caliperHex: string; // brake caliper color
  finish: PaintFinish;
  windowTint: WindowTintStyle;
  stance: StanceStyle;
  headlightTint: HeadlightTint;
  plateText: string; // up to 6 chars (e.g. "01", "APEX")
  decalStyle: 'none' | 'racing-stripe' | 'gt-number';
  engineStage: EngineStage;
  spoilerStyle: SpoilerStyle;
  bodyKit: BodyKitStyle;
  exhaustStyle: ExhaustStyle;
  wheelStyle: WheelStyle;
  underglowHex: string | null;
}

export interface AudioSettings {
  master: number; // 0..1
  engine: number; // 0..1
  effects: number; // 0..1
  environment: number; // 0..1
  music: number; // 0..1
  muted: boolean;
}

export interface GraphicsSettings {
  quality: QualityPreset;
  cameraSensitivity: number; // 0.5..1.5
}

export interface TrackRecord {
  bestLapSec: number;
  bestRaceSec: number;
  bestDriftScore: number;
}

export interface CareerStats {
  racesCompleted: number;
  wins: number;
  totalLaps: number;
  totalDriftScore: number;
  topSpeedKmh: number;
}

export interface ChampionshipEntry {
  id: string;
  name: string;
  carId: CarVariantId;
  swatch: string;
  isPlayer: boolean;
  points: number;
}

export interface ChampionshipState {
  active: boolean;
  roundIndex: number; // 0..4
  rounds: TrackId[];
  standings: ChampionshipEntry[];
  completed: boolean;
}

export interface WalletState {
  coins: number;
  diamonds: number;
  winStreak: number;
  totalCoinsEarned: number;
  totalDiamondsEarned: number;
  lastDailyClaimDate: string; // YYYY-MM-DD
}

export interface RaceRewardLine {
  label: string;
  coins?: number;
  diamonds?: number;
}

export interface RaceRewardSummary {
  won: boolean;
  position: number;
  baseCoins: number;
  bonusCoins: number;
  totalCoins: number;
  diamondsEarned: number;
  winStreak: number;
  breakdown: RaceRewardLine[];
}

export interface DiamondPack {
  id: 'pouch' | 'turbo' | 'pro' | 'legend';
  name: string;
  tagline: string;
  diamonds: number;
  bonusDiamonds: number;
  priceLabel: string;
  badge?: string;
}

export interface CoinBundle {
  id: 'coins-s' | 'coins-m' | 'coins-l';
  name: string;
  coins: number;
  diamondCost: number;
  badge?: string;
}

export interface MissionItem {
  id: 'win-race' | 'hit-300' | 'drift-2500' | 'collect-coins';
  title: string;
  target: number;
  progress: number;
  rewardCoins: number;
  rewardDiamonds: number;
  claimed: boolean;
}

export interface PlayerProfile {
  version: number;
  selectedCar: CarVariantId;
  selectedTrack: TrackId;
  selectedRaceMode: RaceModeId;
  timeOfDay: TimeOfDay;
  weather: WeatherType;
  difficulty: Difficulty;
  laps: number;
  customizations: Partial<Record<CarVariantId, CarCustomization>>;
  records: Partial<Record<TrackId, TrackRecord>>;
  stats: CareerStats;
  championship: ChampionshipState;
  audio: AudioSettings;
  graphics: GraphicsSettings;
  wallet: WalletState;
  unlockedCars: CarVariantId[];
  ownedMods: Partial<Record<CarVariantId, string[]>>;
  missions: MissionItem[];
}

export interface CarVariant {
  id: CarVariantId;
  model: CarModelId;
  thumbId: BaseThumbId;
  thumbUrl?: string;
  name: string;
  engineLabel: string;
  soundId: EngineSoundId;
  baseHp: number;
  acc: number;
  vmax: number;
  brake: number;
  grip: number;
  turn: number;
  al: number;
  sw: string;
  coinPrice?: number; // 0 or undefined = free/starter unlocked
  diamondPrice?: number; // instant unlock option via Diamonds
  tint?: CarTint;
  defaultCustom?: Partial<CarCustomization>;
}

export interface AiPersonality {
  name: string;
  aggression: number; // 0.85..1.15
  brakingMargin: number; // 0.90..1.08
  apexBias: number; // 0.8..1.15
  defensive: number; // 0..1
  nitroThreshold: number; // 24..55
}

export interface ControlInput {
  st: number;
  th: number;
  br: number;
  hb: number;
  nt: number;
}

export interface CarState {
  id: CarVariantId;
  driverName: string;
  personality?: AiPersonality;
  c: CarVariant;
  x: number;
  z: number;
  h: number;
  vx: number;
  vz: number;
  s: number;
  steer: number;
  idx: number;
  lap: number;
  lat: number;
  ls: number;
  fin: number;
  best: number;
  last: number;
  lane: number;
  baseLane: number;
  avoidSide: number;
  avoidTimer: number;
  prog: number;
  off: number;
  spin: number;
  sk: number;
  nitro: number;
  nitroActive: boolean;
  brakingActive: boolean;
  draftingActive: boolean;
  driftingActive: boolean;
  driftCharge: number;
  driftScore: number;
  driftMultiplier: number;
  driftBoostTimer: number;
  eliminated: boolean;
  skidClock: number;
  topSpeedKmh: number;
}

export interface TrackData {
  N: number;
  x: number[];
  z: number[];
  h: number[];
  nx: number[];
  nz: number[];
  ka: number[];
  len: number;
  halfWidth: number;
  wallOffset: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface TrackTheme {
  groundHex: number;
  useGrassTex: boolean;
  barrierPrimary: string;
  barrierSecondary: string;
  curbPrimary: [number, number, number];
  curbSecondary: [number, number, number];
  fogDayHex: number;
  fogSunsetHex: number;
  fogNightHex: number;
  asphaltTint: number;
  propStyle: 'alpine' | 'city' | 'coastal' | 'desert' | 'gp' | 'japan';
  showMountains: boolean;
  showOcean: boolean;
  showBlimp: boolean;
}

export interface TrackDefinition {
  id: TrackId;
  name: string;
  region: string;
  subtitle: string;
  lengthLabel: string;
  difficultyLabel: string;
  defaultTod: TimeOfDay;
  defaultWeather: WeatherType;
  theme: TrackTheme;
  data: TrackData;
}

export interface HudSnapshot {
  mode: GameMode;
  bodyState: BodyState;
  raceMode: RaceModeId;
  trackId: TrackId;
  trackName: string;
  timeOfDay: TimeOfDay;
  weather: WeatherType;
  difficulty: Difficulty;
  selectedCar: CarVariantId;
  cameraMode: CameraMode;
  muted: boolean;
  lap: number;
  totalLaps: number;
  position: number;
  totalCars: number;
  raceTimeSec: number;
  modeTimeRemainingSec: number; // Drift timer or Elimination countdown
  bestLapSec: number;
  recordLapSec: number;
  countdownSec: number;
  offTrack: boolean;
  wrongWay: boolean;
  drafting: boolean;
  drifting: boolean;
  driftScore: number;
  driftMultiplier: number;
  upcomingTurn: TurnSeverity;
  bannerText: string;
  bannerTone: 'info' | 'best' | 'boost' | 'warn';
  speedKmh: number;
  gear: number;
  rpmRatio: number;
  nitroRatio: number;
  nitroActive: boolean;
  throttleInput: number;
  brakeInput: number;
  launchRpmRatio: number;
  launchZoneActive: boolean;
  loadProgress: number;
  loadText: string;
  customization: CarCustomization;
  audio: AudioSettings;
  graphics: GraphicsSettings;
  stats: CareerStats;
  championship: ChampionshipState;
  standings: Array<{
    name: string;
    driverName: string;
    swatch: string;
    isPlayer: boolean;
    finishTimeSec: number;
    topSpeedKmh: number;
    eliminated: boolean;
    pointsAwarded: number;
  }>;
  playerTopSpeedKmh: number;
  playerFinishTimeSec: number;
  playerBestLapSec: number;
  playerDriftTotal: number;
  resultHeadline: string;
  resultSubline: string;
  canAdvanceChampionship: boolean;
  wallet: WalletState;
  unlockedCars: CarVariantId[];
  ownedMods: string[];
  missions: MissionItem[];
  canClaimDaily: boolean;
  raceCoinsCollected: number;
  lastReward: RaceRewardSummary | null;
  activeChunkCount: number;
}
