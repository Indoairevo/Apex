import {
  CAR_IDS,
  CAR_VARIANTS,
  COIN_BUNDLES,
  DIAMOND_PACKS,
  RACE_MODE_IDS,
  RACE_MODES,
  formatOrdinal,
  formatRaceTime,
  getCarStats,
  getModPrice,
  getTunedHorsepower,
} from './rules';
import { TRACK_DEFINITIONS, TRACK_IDS } from './tracks';
import {
  AudioSettings,
  BodyKitStyle,
  CameraMode,
  CarCustomization,
  CarVariantId,
  CoinBundle,
  DiamondPack,
  Difficulty,
  EngineStage,
  ExhaustStyle,
  GarageCamAngle,
  GraphicsSettings,
  HeadlightTint,
  HudSnapshot,
  MissionItem,
  PaintFinish,
  QualityPreset,
  RaceModeId,
  SpoilerStyle,
  StanceStyle,
  TimeOfDay,
  TrackId,
  TurnSeverity,
  WeatherType,
  WheelStyle,
  WindowTintStyle,
} from './types';

export interface HudCallbacks {
  onSelectTimeOfDay: (tod: TimeOfDay) => void;
  onSelectWeather: (weather: WeatherType) => void;
  onSelectDifficulty: (d: Difficulty) => void;
  onSelectLaps: (laps: number) => void;
  onSelectRaceMode: (mode: RaceModeId) => void;
  onSelectTrack: (id: TrackId) => void;
  onSelectCar: (id: CarVariantId) => void;
  onUnlockCar: (id: CarVariantId, currency: 'coins' | 'diamonds') => boolean;
  onPurchaseDiamondPack: (packId: DiamondPack['id']) => boolean;
  onExchangeCoinBundle: (bundleId: CoinBundle['id']) => boolean;
  onClaimDaily: () => boolean;
  onClaimMission: (missionId: MissionItem['id']) => boolean;
  onUpdateCustomization: (patch: Partial<CarCustomization>) => void;
  onResetCustomization: () => void;
  onSetGarageCam: (angle: GarageCamAngle) => void;
  onRevEngine: () => void;
  onCapturePhoto: () => void;
  onExportSave: () => void;
  onImportSave: (json: string) => boolean;
  onUpdateAudio: (patch: Partial<AudioSettings>) => void;
  onUpdateGraphics: (patch: Partial<GraphicsSettings>) => void;
  onResetChampionship: () => void;
  onAdvanceChampionship: () => void;
  onStartRace: () => void;
  onCycleCamera: () => void;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onRecoverCar: () => void;
  onRestartRace: () => void;
  onChangeCar: () => void;
  onToggleFullscreen: () => void;
  onInstallApp: () => void;
  onTouchControl: (key: 'st' | 'th' | 'br' | 'hb' | 'nt', val: number) => void;
}

type HubTab = 'race' | 'garage' | 'tracks' | 'modes' | 'settings';

const CAM_LABELS: Record<CameraMode, string> = {
  0: 'Chase [C]',
  1: 'Close [C]',
  2: 'Hood [C]',
  3: 'Bumper [C]',
  4: 'Cockpit [C]',
  5: 'Cinematic [C]',
};

const WEATHER_LABELS: Record<WeatherType, string> = {
  clear: 'Clear',
  cloudy: 'Cloudy',
  'light-rain': 'Light Rain',
  'heavy-rain': 'Heavy Rain',
};

const PAINT_SWATCHES: Array<{ hex: string | null; label: string; preview: string }> = [
  { hex: null, label: 'Factory', preview: 'linear-gradient(135deg,#e2e8f0 0%,#475569 100%)' },
  { hex: '#ef4444', label: 'Rosso', preview: '#ef4444' },
  { hex: '#ff6d1f', label: 'Papaya', preview: '#ff6d1f' },
  { hex: '#facc15', label: 'Giallo', preview: '#facc15' },
  { hex: '#22c55e', label: 'Hyper', preview: '#22c55e' },
  { hex: '#06b6d4', label: 'Cyan', preview: '#06b6d4' },
  { hex: '#2563eb', label: 'Cobalt', preview: '#2563eb' },
  { hex: '#f8fafc', label: 'Pearl', preview: '#f8fafc' },
  { hex: '#1c1f26', label: 'Stealth', preview: '#1c1f26' },
];

const WHEEL_SWATCHES: Array<{ hex: string | null; label: string; preview: string }> = [
  { hex: null, label: 'Stock', preview: 'linear-gradient(135deg,#cbd5e1 0%,#334155 100%)' },
  { hex: '#161922', label: 'Obsidian', preview: '#161922' },
  { hex: '#e2e8f0', label: 'Silver', preview: '#e2e8f0' },
  { hex: '#eab308', label: 'Gold', preview: '#eab308' },
  { hex: '#b45309', label: 'Bronze', preview: '#b45309' },
  { hex: '#dc2626', label: 'Track Red', preview: '#dc2626' },
];

const UNDERGLOW_SWATCHES: Array<{ hex: string | null; label: string; preview: string }> = [
  { hex: null, label: 'Off', preview: 'linear-gradient(135deg,#1e293b 0%,#0f172a 100%)' },
  { hex: '#00e5ff', label: 'Cyan', preview: '#00e5ff' },
  { hex: '#ff3b9a', label: 'Neon Pink', preview: '#ff3b9a' },
  { hex: '#ff6d1f', label: 'Amber', preview: '#ff6d1f' },
  { hex: '#22c55e', label: 'Acid', preview: '#22c55e' },
  { hex: '#a855f7', label: 'Violet', preview: '#a855f7' },
];

const CALIPER_SWATCHES: Array<{ hex: string; label: string; preview: string }> = [
  { hex: '#e62e2e', label: 'Brembo', preview: '#e62e2e' },
  { hex: '#facc15', label: 'Ceramic', preview: '#facc15' },
  { hex: '#06b6d4', label: 'Cyan', preview: '#06b6d4' },
  { hex: '#ff6d1f', label: 'Papaya', preview: '#ff6d1f' },
  { hex: '#22c55e', label: 'Acid', preview: '#22c55e' },
  { hex: '#cbd5e1', label: 'Billet', preview: '#cbd5e1' },
];

const TURN_META: Record<
  TurnSeverity,
  { arrow: string; label: string; hot: boolean }
> = {
  none: { arrow: '', label: '', hot: false },
  left: { arrow: '↰', label: 'SHARP LEFT', hot: false },
  right: { arrow: '↱', label: 'SHARP RIGHT', hot: false },
  'hairpin-left': { arrow: '↶', label: 'HAIRPIN LEFT', hot: true },
  'hairpin-right': { arrow: '↷', label: 'HAIRPIN RIGHT', hot: true },
};

export class RaceHud {
  public readonly minimapCanvas: HTMLCanvasElement;

  private root: HTMLElement;
  private cb: HudCallbacks;
  private activeTab: HubTab = 'race';

  // Screen overlays
  private titleEl: HTMLElement;
  private raceHudEl: HTMLElement;
  private loadingEl: HTMLElement;
  private pauseEl: HTMLElement;
  private doneEl: HTMLElement;
  private storeEl: HTMLElement;

  // Title Hub controls
  private hubSubtitleEl: HTMLElement;
  private recordBadgeEl: HTMLElement;
  private walletCoinsEl: HTMLElement;
  private walletDiamondsEl: HTMLElement;
  private walletStreakEl: HTMLElement;
  private openStoreBtn: HTMLButtonElement;
  private storeDotEl: HTMLElement;
  private storeCoinsEl: HTMLElement;
  private storeDiamondsEl: HTMLElement;
  private storeToastEl: HTMLElement;
  private storeDailyBtn: HTMLButtonElement;
  private storeMissionsListEl: HTMLElement;
  private tabButtons = new Map<HubTab, HTMLButtonElement>();
  private tabPanels = new Map<HubTab, HTMLElement>();
  private startBtnEl: HTMLButtonElement;
  private unlockBarEl: HTMLElement;
  private unlockCoinsBtn: HTMLButtonElement;
  private unlockDiamondsBtn: HTMLButtonElement;
  private maxQuickBtn: HTMLButtonElement;
  private fsBtn: HTMLButtonElement;
  private installBtn: HTMLButtonElement;
  private maxDescEl: HTMLElement;

  // Quick Race tab
  private todButtons = new Map<TimeOfDay, HTMLButtonElement>();
  private weatherButtons = new Map<WeatherType, HTMLButtonElement>();
  private diffButtons = new Map<Difficulty, HTMLButtonElement>();
  private lapButtons = new Map<number, HTMLButtonElement>();
  private carCards = new Map<CarVariantId, HTMLButtonElement>();

  // Garage Customizer tab
  private customCarNameEl: HTMLElement;
  private customEngineMetaEl: HTMLElement;
  private customStatsEl: HTMLElement;
  private engineStageButtons = new Map<EngineStage, HTMLButtonElement>();
  private exhaustButtons = new Map<ExhaustStyle, HTMLButtonElement>();
  private spoilerButtons = new Map<SpoilerStyle, HTMLButtonElement>();
  private bodyKitButtons = new Map<BodyKitStyle, HTMLButtonElement>();
  private wheelStyleButtons = new Map<WheelStyle, HTMLButtonElement>();
  private paintButtons = new Map<string, HTMLButtonElement>();
  private wheelButtons = new Map<string, HTMLButtonElement>();
  private caliperButtons = new Map<string, HTMLButtonElement>();
  private underglowButtons = new Map<string, HTMLButtonElement>();
  private finishButtons = new Map<PaintFinish, HTMLButtonElement>();
  private windowTintButtons = new Map<WindowTintStyle, HTMLButtonElement>();
  private stanceButtons = new Map<StanceStyle, HTMLButtonElement>();
  private headlightButtons = new Map<HeadlightTint, HTMLButtonElement>();
  private decalButtons = new Map<CarCustomization['decalStyle'], HTMLButtonElement>();
  private garageCamButtons = new Map<GarageCamAngle, HTMLButtonElement>();
  private plateInput: HTMLInputElement;
  private importStatusEl: HTMLElement;

  // Tracks & Modes tabs
  private trackCards = new Map<TrackId, HTMLButtonElement>();
  private modeCards = new Map<RaceModeId, HTMLButtonElement>();
  private champBoxEl: HTMLElement;
  private champRoundEl: HTMLElement;
  private champStandingsEl: HTMLElement;

  // Settings tab
  private audioSliders: Record<'master' | 'engine' | 'effects' | 'environment' | 'music', HTMLInputElement>;
  private audioVals: Record<'master' | 'engine' | 'effects' | 'environment' | 'music', HTMLElement>;
  private qualityButtons = new Map<QualityPreset, HTMLButtonElement>();
  private camSensSlider: HTMLInputElement;
  private camSensValEl: HTMLElement;
  private careerRacesEl: HTMLElement;
  private careerWinsEl: HTMLElement;
  private careerLapsEl: HTMLElement;
  private careerDriftEl: HTMLElement;
  private careerTopEl: HTMLElement;

  // Live Race HUD refs
  private cell1LabelEl: HTMLElement;
  private cell1ValEl: HTMLElement;
  private cell2LabelEl: HTMLElement;
  private cell2ValEl: HTMLElement;
  private cell3LabelEl: HTMLElement;
  private cell3ValEl: HTMLElement;
  private cell4LabelEl: HTMLElement;
  private cell4ValEl: HTMLElement;
  private hudContextEl: HTMLElement;
  private hudRaceCoinsEl: HTMLElement;
  private speedValEl: HTMLElement;
  private gearValEl: HTMLElement;
  private rpmBarEl: HTMLElement;
  private nitroBarEl: HTMLElement;
  private camBtn: HTMLButtonElement;
  private muteBtn: HTMLButtonElement;
  private countdownEl: HTMLElement;
  private offTrackEl: HTMLElement;
  private wrongWayEl: HTMLElement;
  private turnWarnEl: HTMLElement;
  private turnArrowEl: HTMLElement;
  private turnLabelEl: HTMLElement;
  private statusStripEl: HTMLElement;
  private bannerEl: HTMLElement;
  private launchBoxEl: HTMLElement;
  private launchFillEl: HTMLElement;
  private launchHintEl: HTMLElement;
  private speedLinesEl: HTMLElement;
  private gasPedalBtn: HTMLButtonElement;
  private gasFillEl: HTMLElement;
  private gasPctEl: HTMLElement;
  private brakePedalBtn: HTMLButtonElement;
  private brakeFillEl: HTMLElement;
  private loadBarEl: HTMLElement;
  private loadLabelEl: HTMLElement;
  private loadPercentEl: HTMLElement;
  private selectedCarTitleEl: HTMLElement;
  private selectedCarMetaEl: HTMLElement;
  private selectedTrackChipEl: HTMLElement;

  // Results refs
  private resultHeadlineEl: HTMLElement;
  private resultMetaEl: HTMLElement;
  private resultRewardBoxEl: HTMLElement;
  private resultRowsEl: HTMLElement;
  private nextRoundBtn: HTMLButtonElement;

  // Diff guards & current snapshot cache
  private lastSnap: HudSnapshot | null = null;
  private prevMode = '';
  private prevTod = '';
  private prevWeather = '';
  private prevDiff = '';
  private prevLaps = -1;
  private prevCar = '';
  private prevTrack = '';
  private prevRaceMode = '';
  private prevCam = -1;
  private prevMuted: boolean | null = null;
  private prevTurn: TurnSeverity = 'none';
  private prevRecord = -1;
  private prevCustomSig = '';
  private prevAudioSig = '';
  private prevGraphicsSig = '';
  private prevChampSig = '';
  private prevStatsSig = '';
  private prevWalletSig = '';
  private prevUnlockSig = '';
  private prevMissionsSig = '';
  private storeToastTimer: number | null = null;

  constructor(root: HTMLElement, cb: HudCallbacks) {
    this.root = root;
    this.cb = cb;

    this.root.innerHTML = `
      <!-- Title & Motorsport Hub Overlay -->
      <section class="overlay title-overlay" id="screen-title">
        <div class="title-panel">
          <header class="brand-header">
            <div class="brand-mark" aria-hidden="true">
              <svg viewBox="0 0 64 36" width="48" height="28" fill="none">
                <path d="M4 30L20 6h14L18 30H4z" fill="#ff6d1f"/>
                <path d="M24 30L40 6h12L36 30H24z" fill="#38d2ff"/>
                <path d="M44 30L56 12h6L50 30h-6z" fill="#f8fafc"/>
              </svg>
            </div>
            <div class="brand-copy">
              <div class="brand-title-row">
                <h1>APEX DUEL</h1>
                <span class="edition-tag">ULTIMATE X</span>
              </div>
              <p class="subtitle" id="hub-subtitle">Alpine Mountain Circuit &middot; Quick Race</p>
            </div>
            <div class="app-quick-actions">
              <button type="button" class="mini-btn max-toggle-btn" id="btn-max-gfx" title="Toggle MAX Ultra-Realistic Graphics">MAX GFX</button>
              <button type="button" class="mini-btn" id="btn-fullscreen" title="Fullscreen Landscape [F]">FULL</button>
              <button type="button" class="mini-btn install-btn hidden" id="btn-install-app" title="Install as APK-style App">INSTALL</button>
            </div>
            <div class="record-box hidden" id="garage-record"></div>
          </header>

          <div class="wallet-bar" aria-label="Currency and Rewards">
            <div class="wallet-pill wallet-coins" title="Race Coins">
              <span class="coin-dot" aria-hidden="true">C</span>
              <strong class="mono" id="wallet-coins">6,500</strong>
            </div>
            <div class="wallet-pill wallet-diamonds" title="Apex Diamonds">
              <span class="gem-dot" aria-hidden="true">&diams;</span>
              <strong class="mono" id="wallet-diamonds">120</strong>
            </div>
            <span class="wallet-streak mono hidden" id="wallet-streak"></span>
            <button type="button" class="store-open-btn" id="btn-open-store">
              + BUY &amp; MISSIONS
              <span class="store-notify-dot hidden" id="store-notify-dot"></span>
            </button>
          </div>

          <section class="festival-menu" aria-label="Primary racing actions">
            <div class="festival-menu-copy">
              <span class="festival-kicker mono">APEX FESTIVAL · EVENT 01</span>
              <strong>Choose your next drive</strong>
            </div>
            <div class="festival-actions">
              <button type="button" class="festival-action festival-primary" data-menu-action="quick">
                <span class="festival-action-icon" aria-hidden="true">▶</span>
                <span><b>Quick Race</b><small>Start now</small></span>
              </button>
              <button type="button" class="festival-action" data-menu-action="championship">
                <span class="festival-action-icon" aria-hidden="true">◆</span>
                <span><b>Championship</b><small>5-round season</small></span>
              </button>
              <button type="button" class="festival-action" data-menu-action="garage">
                <span class="festival-action-icon" aria-hidden="true">◇</span>
                <span><b>Garage</b><small>Cars & upgrades</small></span>
              </button>
              <button type="button" class="festival-action" data-menu-action="world">
                <span class="festival-action-icon" aria-hidden="true">⌖</span>
                <span><b>World Map</b><small>Choose circuit</small></span>
              </button>
            </div>
          </section>

          <nav class="hub-tabs" role="tablist" aria-label="Showroom navigation">
            <button type="button" class="tab-btn active" role="tab" data-tab="race" aria-selected="true">Play</button>
            <button type="button" class="tab-btn" role="tab" data-tab="garage" aria-selected="false">Garage</button>
            <button type="button" class="tab-btn" role="tab" data-tab="tracks" aria-selected="false">World</button>
            <button type="button" class="tab-btn" role="tab" data-tab="modes" aria-selected="false">Events</button>
            <button type="button" class="tab-btn" role="tab" data-tab="settings" aria-selected="false">Profile</button>
          </nav>

          <div class="hub-body">
            <!-- TAB 1: RACE SETUP -->
            <div class="tab-pane" data-pane="race">
              <div class="setup-grid">
                <div class="setup-group">
                  <span class="group-label">Time</span>
                  <div class="seg-group">
                    <button type="button" class="seg-btn active" data-tod="day">Day</button>
                    <button type="button" class="seg-btn" data-tod="sunset">Sunset</button>
                    <button type="button" class="seg-btn" data-tod="night">Night</button>
                  </div>
                </div>
                <div class="setup-group">
                  <span class="group-label">AI Pace</span>
                  <div class="seg-group">
                    <button type="button" class="seg-btn" data-diff="rookie">Rookie</button>
                    <button type="button" class="seg-btn active" data-diff="pro">Pro</button>
                    <button type="button" class="seg-btn" data-diff="legend">Legend</button>
                  </div>
                </div>
                <div class="setup-group">
                  <span class="group-label">Weather</span>
                  <div class="seg-group">
                    <button type="button" class="seg-btn active" data-weather="clear">Clear</button>
                    <button type="button" class="seg-btn" data-weather="cloudy">Cloud</button>
                    <button type="button" class="seg-btn" data-weather="light-rain">Rain</button>
                    <button type="button" class="seg-btn" data-weather="heavy-rain">Storm</button>
                  </div>
                </div>
                <div class="setup-group">
                  <span class="group-label">Laps</span>
                  <div class="seg-group">
                    <button type="button" class="seg-btn" data-laps="2">2</button>
                    <button type="button" class="seg-btn active" data-laps="3">3</button>
                    <button type="button" class="seg-btn" data-laps="4">4</button>
                    <button type="button" class="seg-btn" data-laps="5">5</button>
                  </div>
                </div>
              </div>

              <section class="selection-hero" aria-live="polite">
                <div class="selection-hero-copy">
                  <span class="selection-kicker mono">CURRENT BUILD · READY TO RACE</span>
                  <strong id="selected-car-title">Apex Works</strong>
                  <span id="selected-car-meta">Select a machine to inspect its performance</span>
                </div>
                <div class="selection-hero-side">
                  <span class="selection-track-label mono">ACTIVE CIRCUIT</span>
                  <strong id="selected-track-chip">Alpine Circuit</strong>
                  <span class="selection-live-dot">SYSTEMS ONLINE</span>
                </div>
              </section>
              <div class="garage-grid" id="garage-grid"></div>
            </div>

            <!-- TAB 2: GARAGE WORKSHOP & TUNING -->
            <div class="tab-pane hidden" data-pane="garage">
              <div class="custom-car-bar">
                <div class="custom-car-meta">
                  <strong id="custom-car-name">Toyota GR Supra GT300</strong>
                  <div class="custom-engine-meta mono" id="custom-engine-meta">560 HP &middot; 3.0L Twin-Turbo I6</div>
                  <div class="custom-car-stats" id="custom-car-stats"></div>
                </div>
                <div class="garage-action-btns">
                  <button type="button" class="mini-btn rev-btn" id="btn-rev-engine" title="Hear this engine roar">REV</button>
                  <button type="button" class="mini-btn photo-btn" id="btn-snap-photo" title="Download HD PNG car wallpaper">PHOTO</button>
                  <button type="button" class="mini-btn" id="btn-reset-custom">Reset</button>
                </div>
              </div>

              <div class="garage-cam-bar" role="group" aria-label="Inspection camera angle">
                <span class="cam-bar-lbl">VIEW</span>
                <button type="button" class="seg-btn active" data-gcam="auto">360&deg;</button>
                <button type="button" class="seg-btn" data-gcam="front">Front</button>
                <button type="button" class="seg-btn" data-gcam="rear">Rear</button>
                <button type="button" class="seg-btn" data-gcam="wheels">Wheels</button>
                <button type="button" class="seg-btn" data-gcam="engine">Engine</button>
              </div>

              <div class="custom-row-2">
                <div class="custom-section">
                  <span class="group-label">Engine Stage</span>
                  <div class="seg-group">
                    <button type="button" class="seg-btn active" data-engine-stage="1" data-mod-key="engineStage:1">Stock</button>
                    <button type="button" class="seg-btn" data-engine-stage="2" data-mod-key="engineStage:2">Stg 2</button>
                    <button type="button" class="seg-btn" data-engine-stage="3" data-mod-key="engineStage:3">Stg 3</button>
                    <button type="button" class="seg-btn" data-engine-stage="4" data-mod-key="engineStage:4">Hyper</button>
                  </div>
                </div>
                <div class="custom-section">
                  <span class="group-label">Exhaust System</span>
                  <div class="seg-group">
                    <button type="button" class="seg-btn active" data-exhaust="stock" data-mod-key="exhaustStyle:stock">Stock</button>
                    <button type="button" class="seg-btn" data-exhaust="twin-ti" data-mod-key="exhaustStyle:twin-ti">Twin Ti</button>
                    <button type="button" class="seg-btn" data-exhaust="quad-carbon" data-mod-key="exhaustStyle:quad-carbon">Quad</button>
                    <button type="button" class="seg-btn" data-exhaust="flame-ti" data-mod-key="exhaustStyle:flame-ti">Flame</button>
                  </div>
                </div>
              </div>

              <div class="custom-row-2">
                <div class="custom-section">
                  <span class="group-label">Rear Spoiler</span>
                  <div class="seg-group">
                    <button type="button" class="seg-btn active" data-spoiler="stock" data-mod-key="spoilerStyle:stock">Stock</button>
                    <button type="button" class="seg-btn" data-spoiler="lip" data-mod-key="spoilerStyle:lip">Lip</button>
                    <button type="button" class="seg-btn" data-spoiler="gt3-swan" data-mod-key="spoilerStyle:gt3-swan">GT3</button>
                    <button type="button" class="seg-btn" data-spoiler="dual-wing" data-mod-key="spoilerStyle:dual-wing">Dual</button>
                  </div>
                </div>
                <div class="custom-section">
                  <span class="group-label">Body Aero Kit</span>
                  <div class="seg-group">
                    <button type="button" class="seg-btn active" data-bodykit="stock" data-mod-key="bodyKit:stock">Stock</button>
                    <button type="button" class="seg-btn" data-bodykit="street-carbon" data-mod-key="bodyKit:street-carbon">Carbon</button>
                    <button type="button" class="seg-btn" data-bodykit="gt-wide" data-mod-key="bodyKit:gt-wide">GT Wide</button>
                  </div>
                </div>
              </div>

              <div class="custom-section">
                <span class="group-label">Wheel Style</span>
                <div class="seg-group">
                  <button type="button" class="seg-btn active" data-wheel-style="stock">Factory</button>
                  <button type="button" class="seg-btn" data-wheel-style="deep-5">5-Spoke</button>
                  <button type="button" class="seg-btn" data-wheel-style="forged-multi">GT3 Forged</button>
                  <button type="button" class="seg-btn" data-wheel-style="aero-disc">Turbofan</button>
                </div>
              </div>

              <div class="custom-section">
                <span class="group-label">Body Paint</span>
                <div class="swatch-row" id="paint-swatches"></div>
              </div>

              <div class="custom-row-2">
                <div class="custom-section">
                  <span class="group-label">Paint Finish</span>
                  <div class="seg-group">
                    <button type="button" class="seg-btn active" data-finish="gloss">Gloss</button>
                    <button type="button" class="seg-btn" data-finish="metallic">Metal</button>
                    <button type="button" class="seg-btn" data-finish="pearl">Pearl</button>
                    <button type="button" class="seg-btn" data-finish="matte">Matte</button>
                  </div>
                </div>
                <div class="custom-section">
                  <span class="group-label">Headlights</span>
                  <div class="seg-group">
                    <button type="button" class="seg-btn active" data-headlight="xenon">Xenon</button>
                    <button type="button" class="seg-btn" data-headlight="amber">Amber</button>
                    <button type="button" class="seg-btn" data-headlight="ice">Ice</button>
                    <button type="button" class="seg-btn" data-headlight="crimson">Demon</button>
                  </div>
                </div>
              </div>

              <div class="custom-row-2">
                <div class="custom-section">
                  <span class="group-label">Window Tint</span>
                  <div class="seg-group">
                    <button type="button" class="seg-btn" data-tint="clear">Clear</button>
                    <button type="button" class="seg-btn active" data-tint="smoke">Smoke</button>
                    <button type="button" class="seg-btn" data-tint="limo">Limo</button>
                    <button type="button" class="seg-btn" data-tint="mirror-blue">Blue</button>
                    <button type="button" class="seg-btn" data-tint="gold-visor">Gold</button>
                  </div>
                </div>
                <div class="custom-section">
                  <span class="group-label">Stance &amp; Camber</span>
                  <div class="seg-group">
                    <button type="button" class="seg-btn active" data-stance="track">Track</button>
                    <button type="button" class="seg-btn" data-stance="lowered">Lower</button>
                    <button type="button" class="seg-btn" data-stance="slammed">Slam</button>
                  </div>
                </div>
              </div>

              <div class="custom-row-2">
                <div class="custom-section">
                  <span class="group-label">Wheel Rim Color</span>
                  <div class="swatch-row" id="wheel-swatches"></div>
                </div>
                <div class="custom-section">
                  <span class="group-label">Brake Calipers</span>
                  <div class="swatch-row" id="caliper-swatches"></div>
                </div>
              </div>

              <div class="custom-section">
                <span class="group-label">Underglow Neon</span>
                <div class="swatch-row" id="underglow-swatches"></div>
              </div>

              <div class="custom-row-2">
                <div class="custom-section">
                  <span class="group-label">Racing Decals</span>
                  <div class="seg-group">
                    <button type="button" class="seg-btn active" data-decal="none">Clean</button>
                    <button type="button" class="seg-btn" data-decal="gt-number">GT Plate</button>
                    <button type="button" class="seg-btn" data-decal="racing-stripe">Stripes</button>
                  </div>
                </div>
                <div class="custom-section">
                  <label class="group-label" for="input-plate">License Plate</label>
                  <input
                    type="text"
                    id="input-plate"
                    class="plate-input mono"
                    maxlength="6"
                    value="APEX"
                    placeholder="APEX"
                    autocomplete="off"
                    spellcheck="false"
                  />
                </div>
              </div>
            </div>

            <!-- TAB 3: TRACKS -->
            <div class="tab-pane hidden" data-pane="tracks">
              <div class="track-list" id="track-list"></div>
            </div>

            <!-- TAB 4: GAME MODES -->
            <div class="tab-pane hidden" data-pane="modes">
              <div class="mode-grid" id="mode-grid"></div>
              <div class="champ-card hidden" id="champ-card">
                <div class="champ-head">
                  <div>
                    <span class="group-label">Grand Tour Championship</span>
                    <div class="champ-round" id="champ-round">Round 1 / 5</div>
                  </div>
                  <button type="button" class="mini-btn" id="btn-reset-champ">Reset Season</button>
                </div>
                <div class="champ-standings" id="champ-standings"></div>
              </div>
            </div>

            <!-- TAB 5: SETTINGS & CAREER -->
            <div class="tab-pane hidden" data-pane="settings">
              <div class="settings-block">
                <span class="group-label">Audio Mixer</span>
                <div class="slider-list">
                  <label class="slider-row">
                    <span>Master</span>
                    <input type="range" id="rng-master" min="0" max="100" value="85" />
                    <span class="mono slider-val" id="val-master">85%</span>
                  </label>
                  <label class="slider-row">
                    <span>Engine</span>
                    <input type="range" id="rng-engine" min="0" max="100" value="90" />
                    <span class="mono slider-val" id="val-engine">90%</span>
                  </label>
                  <label class="slider-row">
                    <span>Effects</span>
                    <input type="range" id="rng-effects" min="0" max="100" value="85" />
                    <span class="mono slider-val" id="val-effects">85%</span>
                  </label>
                  <label class="slider-row">
                    <span>Ambience</span>
                    <input type="range" id="rng-environment" min="0" max="100" value="70" />
                    <span class="mono slider-val" id="val-environment">70%</span>
                  </label>
                  <label class="slider-row">
                    <span>Music</span>
                    <input type="range" id="rng-music" min="0" max="100" value="40" />
                    <span class="mono slider-val" id="val-music">40%</span>
                  </label>
                </div>
              </div>

              <div class="settings-row-2">
                <div class="settings-block">
                  <span class="group-label">Graphics Preset</span>
                  <div class="seg-group">
                    <button type="button" class="seg-btn" data-quality="low">Low</button>
                    <button type="button" class="seg-btn" data-quality="medium">Med</button>
                    <button type="button" class="seg-btn active" data-quality="high">High</button>
                    <button type="button" class="seg-btn" data-quality="ultra">Ultra</button>
                    <button type="button" class="seg-btn seg-btn-max" data-quality="max">MAX</button>
                  </div>
                  <div class="max-gfx-note hidden" id="max-gfx-note">
                    MAX Cinema: 4K Follow Shadows &middot; HDR Bloom &middot; Clearcoat Asphalt &middot; Real Car Lights
                  </div>
                </div>
                <div class="settings-block">
                  <span class="group-label">Camera Response</span>
                  <div class="slider-inline">
                    <input type="range" id="rng-cam-sens" min="50" max="150" value="100" />
                    <span class="mono slider-val" id="val-cam-sens">1.0x</span>
                  </div>
                </div>
              </div>

              <div class="settings-block">
                <span class="group-label">Touch Controls (Android / Mobile)</span>
                <div class="seg-group">
                  <button type="button" class="seg-btn active" data-touch-mode="auto">Auto</button>
                  <button type="button" class="seg-btn" data-touch-mode="on">Always On</button>
                  <button type="button" class="seg-btn" data-touch-mode="off">Off</button>
                </div>
              </div>

              <div class="settings-block">
                <span class="group-label">Career Telemetry</span>
                <div class="career-grid">
                  <div class="career-cell"><span>Races</span><strong class="mono" id="stat-races">0</strong></div>
                  <div class="career-cell"><span>Wins</span><strong class="mono accent-cyan" id="stat-wins">0</strong></div>
                  <div class="career-cell"><span>Laps</span><strong class="mono" id="stat-laps">0</strong></div>
                  <div class="career-cell"><span>Drift Pts</span><strong class="mono" id="stat-drift">0</strong></div>
                  <div class="career-cell"><span>Top Speed</span><strong class="mono" id="stat-top">0 km/h</strong></div>
                </div>
              </div>

              <div class="settings-block">
                <span class="group-label">Garage Save Backup &amp; Export</span>
                <div class="backup-row">
                  <button type="button" class="mini-btn" id="btn-export-save">Download Save (.json)</button>
                  <button type="button" class="mini-btn" id="btn-import-save">Import Save</button>
                  <input type="file" id="input-import-save" accept="application/json,.json" class="hidden" />
                  <span class="backup-status mono" id="import-status"></span>
                </div>
              </div>
            </div>
          </div>

          <div class="title-footer">
            <p class="controls-hint">
              WASD/Arrows drive &middot; Shift/N nitro &middot; Space drift &middot; C cam &middot; Drag car 360&deg;
            </p>
            <div class="unlock-action-bar hidden" id="unlock-action-bar">
              <button type="button" class="unlock-btn unlock-coins-btn" id="btn-unlock-coins">Unlock Coins</button>
              <button type="button" class="unlock-btn unlock-gem-btn" id="btn-unlock-diamonds">Unlock &diams;</button>
            </div>
            <button type="button" class="cta-btn" id="btn-start-game" data-start="true">
              Race Now
            </button>
          </div>
        </div>
      </section>

      <!-- Live Race HUD -->
      <section class="race-hud hidden" id="screen-hud">
        <div class="speed-lines-fx" id="hud-speedlines" aria-hidden="true"></div>

        <div class="hud-top">
          <div class="hud-left-stack">
            <div class="hud-block hud-timing">
              <div class="stat-cell">
                <span class="stat-label" id="hud-c1-lbl">POS</span>
                <span class="stat-value accent-cyan" id="hud-c1-val">1st/4</span>
              </div>
              <div class="stat-cell">
                <span class="stat-label" id="hud-c2-lbl">LAP</span>
                <span class="stat-value" id="hud-c2-val">1/3</span>
              </div>
              <div class="stat-cell">
                <span class="stat-label" id="hud-c3-lbl">TIME</span>
                <span class="stat-value mono" id="hud-c3-val">0:00.00</span>
              </div>
              <div class="stat-cell">
                <span class="stat-label" id="hud-c4-lbl">BEST</span>
                <span class="stat-value mono" id="hud-c4-val">--:--</span>
              </div>
            </div>
            <div class="hud-context-row">
              <div class="hud-context-line" id="hud-context">Alpine Mountain Circuit &middot; Clear</div>
              <div class="hud-race-coins mono" id="hud-race-coins">+0 COINS</div>
            </div>
          </div>

          <div class="hud-block hud-cluster">
            <div class="speed-readout" role="meter" aria-label="Vehicle speed">
              <span class="gear-badge" id="hud-gear">1</span>
              <span class="speed-num mono" id="hud-speed" aria-live="off">0</span>
              <span class="speed-unit">KM/H</span>
            </div>
            <div class="bars-stack">
              <div class="meter-row">
                <span class="meter-tag">RPM</span>
                <div class="meter-track" id="hud-rpm-track" role="progressbar" aria-label="Engine RPM" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div class="meter-fill rpm-fill" id="hud-rpm"></div></div>
              </div>
              <div class="meter-row">
                <span class="meter-tag">NOS</span>
                <div class="meter-track" id="hud-nitro-track" role="progressbar" aria-label="Nitro" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div class="meter-fill nitro-fill" id="hud-nitro"></div></div>
              </div>
            </div>
          </div>

          <div class="hud-right">
            <canvas id="minimap-canvas" width="144" height="96" aria-label="Track minimap"></canvas>
            <div class="hud-actions">
              <button type="button" class="hud-btn" id="btn-cam">Chase [C]</button>
              <button type="button" class="hud-btn" id="btn-mute">Sound [M]</button>
              <button type="button" class="hud-btn" id="btn-hud-fs">Full</button>
              <button type="button" class="hud-btn" id="btn-recover">Reset [R]</button>
              <button type="button" class="hud-btn" id="btn-pause">Pause [P]</button>
            </div>
          </div>
        </div>

        <div class="turn-warn hidden" id="hud-turn-warn">
          <span class="turn-arrow" id="hud-turn-arrow">↱</span>
          <span class="turn-label" id="hud-turn-label">SHARP RIGHT</span>
        </div>

        <div class="status-strip hidden" id="hud-status-strip"></div>
        <div class="race-banner hidden" id="hud-banner"></div>
        <div class="center-callout" id="hud-countdown" aria-live="assertive"></div>
        <div class="launch-control-box hidden" id="hud-launch-box">
          <div class="launch-header">
            <span>LAUNCH CONTROL</span>
            <span class="launch-hint" id="hud-launch-hint">HOLD ACCELERATOR &middot; GREEN ZONE</span>
          </div>
          <div class="launch-track">
            <div class="launch-sweet-zone"></div>
            <div class="launch-fill" id="hud-launch-fill"></div>
          </div>
        </div>
        <div class="offtrack-callout hidden" id="hud-offtrack">OFF TRACK</div>
        <div class="wrongway-callout hidden" id="hud-wrongway">WRONG WAY &middot; PRESS R</div>

        <!-- Bottom Driving Deck: Enlarged Touch Steer (mobile) + Billet Racing Accelerator & Brake Pedal Box -->
        <div class="driving-deck" id="driving-deck">
          <div class="touch-pad steer-pad" id="touch-controls">
            <button type="button" class="t-btn steer-btn" data-t="left" aria-label="Steer left">&larr;</button>
            <button type="button" class="t-btn steer-btn" data-t="right" aria-label="Steer right">&rarr;</button>
          </div>
          <div class="pedal-deck">
            <div class="pedal-aux-col">
              <button type="button" class="t-btn t-nitro" data-t="nitro" aria-label="Nitro boost">NOS</button>
              <button type="button" class="t-btn t-drift" data-t="drift" aria-label="Handbrake drift">DRF</button>
            </div>
            <button type="button" class="racing-pedal pedal-brake" id="btn-pedal-brake" data-t="brake" aria-label="Brake pedal">
              <span class="pedal-fill-bg brake-fill-bg" id="hud-brake-fill"></span>
              <span class="pedal-rib-grid" aria-hidden="true"><i></i><i></i><i></i></span>
              <span class="pedal-title">BRAKE</span>
              <span class="pedal-sub mono">S</span>
            </button>
            <button type="button" class="racing-pedal pedal-gas" id="btn-pedal-gas" data-t="gas" aria-label="Accelerator pedal">
              <span class="pedal-fill-bg gas-fill-bg" id="hud-gas-fill"></span>
              <span class="pedal-holes" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></span>
              <span class="pedal-pct mono" id="hud-gas-pct">0%</span>
              <span class="pedal-title">GAS</span>
              <span class="pedal-sub mono">W / DRAG</span>
            </button>
          </div>
        </div>
      </section>

      <!-- Track Loading Overlay -->
      <section class="overlay modal-overlay hidden" id="screen-loading">
        <div class="modal-card loading-card">
          <div class="loader-brandline"><span class="loader-mark">AX</span><span class="mono">APEX DUEL <b>RACE CONTROL</b></span></div>
          <div class="loader-orbit" aria-hidden="true"><i></i><b></b><span></span></div>
          <p class="loader-eyebrow mono">PRE-RACE SYSTEM CHECK</p>
          <h2>Preparing Circuit</h2>
          <p class="modal-sub" id="load-label">Streaming nearby sectors…</p>
          <div class="load-track" id="race-load-track" role="progressbar" aria-label="Race loading" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div class="load-fill" id="load-bar"></div></div>
          <div class="loader-foot"><span class="mono">ASSET STREAMING</span><strong id="load-percent" class="mono">0%</strong></div>
          <div class="loader-sectors" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
          <p class="loader-tip">Only the sectors ahead are loaded. Distant scenery streams as you drive.</p>
        </div>
      </section>

      <!-- Pause Overlay -->
      <section class="overlay modal-overlay hidden" id="screen-pause">
        <div class="modal-card">
          <h2>Race Paused</h2>
          <p class="modal-sub">Adjust strategy or return to the paddock</p>
          <div class="modal-actions">
            <button type="button" class="cta-btn" id="btn-resume">Resume</button>
            <button type="button" class="sec-btn" id="btn-restart-pause">Restart</button>
            <button type="button" class="sec-btn" id="btn-garage-pause">Paddock</button>
          </div>
        </div>
      </section>

      <!-- Post-Race Results Overlay -->
      <section class="overlay modal-overlay hidden" id="screen-done">
        <div class="modal-card results-card">
          <h2 id="res-headline">1st Place Finish</h2>
          <p class="modal-sub" id="res-meta"></p>
          <div class="reward-summary-card hidden" id="res-reward-box"></div>
          <div class="standings-list" id="res-rows"></div>
          <div class="modal-actions">
            <button type="button" class="cta-btn hidden" id="btn-next-round">Next Round</button>
            <button type="button" class="cta-btn" id="btn-race-again" data-start="true">Race Again</button>
            <button type="button" class="sec-btn" id="btn-garage-done">Paddock</button>
          </div>
        </div>
      </section>

      <!-- Diamond Vault, Coin Exchange & Missions Store Modal -->
      <section class="overlay modal-overlay hidden" id="screen-store">
        <div class="modal-card store-card">
          <div class="store-header">
            <div>
              <h2>APEX VAULT &amp; MISSIONS</h2>
              <p class="store-sub">Earn Coins &amp; Diamonds by winning races, or boost your garage instantly</p>
            </div>
            <button type="button" class="mini-btn" id="btn-close-store">CLOSE</button>
          </div>
          <div class="store-balances">
            <div class="wallet-pill wallet-coins"><span class="coin-dot">C</span><strong class="mono" id="store-coins">6,500</strong></div>
            <div class="wallet-pill wallet-diamonds"><span class="gem-dot">&diams;</span><strong class="mono" id="store-diamonds">120</strong></div>
            <button type="button" class="daily-claim-btn" id="btn-claim-daily">Daily Free: +850 C &amp; +20 &diams;</button>
          </div>
          <div class="store-toast hidden" id="store-toast"></div>
          <div class="store-scroll">
            <div class="store-section">
              <span class="group-label">Buy Diamond Packs</span>
              <div class="diamond-pack-grid" id="store-diamond-packs"></div>
            </div>
            <div class="store-section">
              <span class="group-label">Exchange Diamonds for Coins</span>
              <div class="coin-bundle-grid" id="store-coin-bundles"></div>
            </div>
            <div class="store-section">
              <span class="group-label">Motorsport Missions (Claim Rewards)</span>
              <div class="missions-list" id="store-missions-list"></div>
            </div>
          </div>
        </div>
      </section>
    `;

    this.titleEl = root.querySelector('#screen-title')!;
    this.raceHudEl = root.querySelector('#screen-hud')!;
    this.loadingEl = root.querySelector('#screen-loading')!;
    this.pauseEl = root.querySelector('#screen-pause')!;
    this.doneEl = root.querySelector('#screen-done')!;
    this.storeEl = root.querySelector('#screen-store')!;
    this.hubSubtitleEl = root.querySelector('#hub-subtitle')!;
    this.recordBadgeEl = root.querySelector('#garage-record')!;
    this.walletCoinsEl = root.querySelector('#wallet-coins')!;
    this.walletDiamondsEl = root.querySelector('#wallet-diamonds')!;
    this.walletStreakEl = root.querySelector('#wallet-streak')!;
    this.openStoreBtn = root.querySelector('#btn-open-store')!;
    this.storeDotEl = root.querySelector('#store-notify-dot')!;
    this.storeCoinsEl = root.querySelector('#store-coins')!;
    this.storeDiamondsEl = root.querySelector('#store-diamonds')!;
    this.storeToastEl = root.querySelector('#store-toast')!;
    this.storeDailyBtn = root.querySelector('#btn-claim-daily')!;
    this.storeMissionsListEl = root.querySelector('#store-missions-list')!;
    this.startBtnEl = root.querySelector('#btn-start-game')!;
    this.unlockBarEl = root.querySelector('#unlock-action-bar')!;
    this.unlockCoinsBtn = root.querySelector('#btn-unlock-coins')!;
    this.unlockDiamondsBtn = root.querySelector('#btn-unlock-diamonds')!;
    this.maxQuickBtn = root.querySelector('#btn-max-gfx')!;
    this.fsBtn = root.querySelector('#btn-fullscreen')!;
    this.installBtn = root.querySelector('#btn-install-app')!;
    this.maxDescEl = root.querySelector('#max-gfx-note')!;
    this.minimapCanvas = root.querySelector('#minimap-canvas')!;

    this.customCarNameEl = root.querySelector('#custom-car-name')!;
    this.customEngineMetaEl = root.querySelector('#custom-engine-meta')!;
    this.customStatsEl = root.querySelector('#custom-car-stats')!;
    this.plateInput = root.querySelector('#input-plate')!;
    this.importStatusEl = root.querySelector('#import-status')!;

    this.champBoxEl = root.querySelector('#champ-card')!;
    this.champRoundEl = root.querySelector('#champ-round')!;
    this.champStandingsEl = root.querySelector('#champ-standings')!;

    this.audioSliders = {
      master: root.querySelector('#rng-master')!,
      engine: root.querySelector('#rng-engine')!,
      effects: root.querySelector('#rng-effects')!,
      environment: root.querySelector('#rng-environment')!,
      music: root.querySelector('#rng-music')!,
    };
    this.audioVals = {
      master: root.querySelector('#val-master')!,
      engine: root.querySelector('#val-engine')!,
      effects: root.querySelector('#val-effects')!,
      environment: root.querySelector('#val-environment')!,
      music: root.querySelector('#val-music')!,
    };
    this.camSensSlider = root.querySelector('#rng-cam-sens')!;
    this.camSensValEl = root.querySelector('#val-cam-sens')!;
    this.careerRacesEl = root.querySelector('#stat-races')!;
    this.careerWinsEl = root.querySelector('#stat-wins')!;
    this.careerLapsEl = root.querySelector('#stat-laps')!;
    this.careerDriftEl = root.querySelector('#stat-drift')!;
    this.careerTopEl = root.querySelector('#stat-top')!;

    this.cell1LabelEl = root.querySelector('#hud-c1-lbl')!;
    this.cell1ValEl = root.querySelector('#hud-c1-val')!;
    this.cell2LabelEl = root.querySelector('#hud-c2-lbl')!;
    this.cell2ValEl = root.querySelector('#hud-c2-val')!;
    this.cell3LabelEl = root.querySelector('#hud-c3-lbl')!;
    this.cell3ValEl = root.querySelector('#hud-c3-val')!;
    this.cell4LabelEl = root.querySelector('#hud-c4-lbl')!;
    this.cell4ValEl = root.querySelector('#hud-c4-val')!;
    this.hudContextEl = root.querySelector('#hud-context')!;
    this.hudRaceCoinsEl = root.querySelector('#hud-race-coins')!;
    this.speedValEl = root.querySelector('#hud-speed')!;
    this.gearValEl = root.querySelector('#hud-gear')!;
    this.rpmBarEl = root.querySelector('#hud-rpm')!;
    this.nitroBarEl = root.querySelector('#hud-nitro')!;
    this.camBtn = root.querySelector('#btn-cam')!;
    this.muteBtn = root.querySelector('#btn-mute')!;
    this.countdownEl = root.querySelector('#hud-countdown')!;
    this.offTrackEl = root.querySelector('#hud-offtrack')!;
    this.wrongWayEl = root.querySelector('#hud-wrongway')!;
    this.turnWarnEl = root.querySelector('#hud-turn-warn')!;
    this.turnArrowEl = root.querySelector('#hud-turn-arrow')!;
    this.turnLabelEl = root.querySelector('#hud-turn-label')!;
    this.statusStripEl = root.querySelector('#hud-status-strip')!;
    this.bannerEl = root.querySelector('#hud-banner')!;
    this.launchBoxEl = root.querySelector('#hud-launch-box')!;
    this.launchFillEl = root.querySelector('#hud-launch-fill')!;
    this.launchHintEl = root.querySelector('#hud-launch-hint')!;
    this.speedLinesEl = root.querySelector('#hud-speedlines')!;
    this.gasPedalBtn = root.querySelector('#btn-pedal-gas')!;
    this.gasFillEl = root.querySelector('#hud-gas-fill')!;
    this.gasPctEl = root.querySelector('#hud-gas-pct')!;
    this.brakePedalBtn = root.querySelector('#btn-pedal-brake')!;
    this.brakeFillEl = root.querySelector('#hud-brake-fill')!;
    this.loadBarEl = root.querySelector('#load-bar')!;
    this.loadLabelEl = root.querySelector('#load-label')!;
    this.loadPercentEl = root.querySelector('#load-percent')!;
    this.selectedCarTitleEl = root.querySelector('#selected-car-title')!;
    this.selectedCarMetaEl = root.querySelector('#selected-car-meta')!;
    this.selectedTrackChipEl = root.querySelector('#selected-track-chip')!;
    this.resultHeadlineEl = root.querySelector('#res-headline')!;
    this.resultMetaEl = root.querySelector('#res-meta')!;
    this.resultRewardBoxEl = root.querySelector('#res-reward-box')!;
    this.resultRowsEl = root.querySelector('#res-rows')!;
    this.nextRoundBtn = root.querySelector('#btn-next-round')!;

    this.buildDynamicGrids();
    this.bindEvents();
  }

  private buildDynamicGrids() {
    // 1. 14 High-Detail Racing Car Cards (with bespoke HD studio thumbnails on flagship editions)
    const garageGrid = this.root.querySelector('#garage-grid')!;
    for (const id of CAR_IDS) {
      const c = CAR_VARIANTS[id];
      const [spd, acc, grp] = getCarStats(c);
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'car-card';
      card.dataset.car = id;
      const imgSrc = c.thumbUrl
        ? c.thumbUrl
        : `./assets/cars/thumb-${c.thumbId}.webp`;
      card.innerHTML = `
        <div class="car-thumb-wrap">
          <img src="${imgSrc}" alt="${c.name}" loading="lazy" decoding="async" />
          <span class="car-hp-tag mono">${c.baseHp} HP</span>
          <span class="car-lock-tag mono hidden" data-lock-tag="${id}">${c.coinPrice ? `${c.coinPrice.toLocaleString()} C` : ''}</span>
          <span class="car-swatch" style="background:${c.sw}"></span>
        </div>
        <div class="car-name">${c.name}</div>
        <div class="car-engine-sub">${c.engineLabel}</div>
        <div class="car-stats">
          <div class="cstat"><span>SPD</span><div><i style="width:${spd}%"></i></div></div>
          <div class="cstat"><span>ACC</span><div><i style="width:${acc}%"></i></div></div>
          <div class="cstat"><span>GRP</span><div><i style="width:${grp}%"></i></div></div>
        </div>
      `;
      card.addEventListener('click', () => this.cb.onSelectCar(id));
      garageGrid.appendChild(card);
      this.carCards.set(id, card);
    }

    // 2. Paint Swatches
    const paintRow = this.root.querySelector('#paint-swatches')!;
    for (const sw of PAINT_SWATCHES) {
      const key = sw.hex ?? 'factory';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'swatch-btn';
      btn.dataset.paint = key;
      btn.title = sw.label;
      btn.innerHTML = `<i style="background:${sw.preview}"></i><span>${sw.label}</span>`;
      btn.addEventListener('click', () =>
        this.cb.onUpdateCustomization({ paintHex: sw.hex })
      );
      paintRow.appendChild(btn);
      this.paintButtons.set(key, btn);
    }

    // 3. Wheel Swatches
    const wheelRow = this.root.querySelector('#wheel-swatches')!;
    for (const sw of WHEEL_SWATCHES) {
      const key = sw.hex ?? 'factory';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'swatch-btn';
      btn.dataset.wheel = key;
      btn.title = sw.label;
      btn.innerHTML = `<i style="background:${sw.preview}"></i><span>${sw.label}</span>`;
      btn.addEventListener('click', () => {
        this.cb.onUpdateCustomization({ wheelHex: sw.hex });
        this.selectGarageCam('wheels');
      });
      wheelRow.appendChild(btn);
      this.wheelButtons.set(key, btn);
    }

    // 3a. Brake Caliper Swatches
    const calRow = this.root.querySelector('#caliper-swatches')!;
    for (const sw of CALIPER_SWATCHES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'swatch-btn';
      btn.dataset.caliper = sw.hex;
      btn.title = sw.label;
      btn.innerHTML = `<i style="background:${sw.preview}"></i><span>${sw.label}</span>`;
      btn.addEventListener('click', () => {
        this.cb.onUpdateCustomization({ caliperHex: sw.hex });
        this.selectGarageCam('wheels');
      });
      calRow.appendChild(btn);
      this.caliperButtons.set(sw.hex, btn);
    }

    // 3b. Underglow Swatches
    const ugRow = this.root.querySelector('#underglow-swatches')!;
    for (const sw of UNDERGLOW_SWATCHES) {
      const key = sw.hex ?? 'off';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'swatch-btn';
      btn.dataset.underglow = key;
      btn.title = sw.label;
      btn.innerHTML = `<i style="background:${sw.preview}"></i><span>${sw.label}</span>`;
      btn.addEventListener('click', () =>
        this.cb.onUpdateCustomization({ underglowHex: sw.hex })
      );
      ugRow.appendChild(btn);
      this.underglowButtons.set(key, btn);
    }

    // 4. Six playable circuit cards (each art image is loaded by CSS only when needed)
    const trackList = this.root.querySelector('#track-list')!;
    for (const id of TRACK_IDS) {
      const t = TRACK_DEFINITIONS[id];
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'track-card';
      card.dataset.track = id;
      const trackArt: Record<TrackId, string> = {
        alpine: './assets/mountain-day.webp',
        city: './assets/city-skyline-night-hd.webp',
        coastal: './assets/coastal-horizon-hd.webp',
        desert: './assets/desert-canyon-hd.webp',
        gp: './assets/gp-stadium-hd.webp',
        japan: './assets/japan-fuji-card.webp',
      };
      card.innerHTML = `
        <img class="track-card-art" src="${trackArt[id]}" alt="" loading="lazy" decoding="async" />
        <span class="track-card-art-shade"></span>
        <div class="track-card-top">
          <strong>${t.name}</strong>
          <span class="track-region">${t.region}</span>
        </div>
        <div class="track-card-sub">${t.subtitle}</div>
        <div class="track-card-meta">
          <span class="mono">${t.lengthLabel}</span>
          <span>${t.difficultyLabel}</span>
          <span class="track-rec mono" data-track-rec="${id}"></span>
        </div>
      `;
      card.addEventListener('click', () => this.cb.onSelectTrack(id));
      trackList.appendChild(card);
      this.trackCards.set(id, card);
    }

    // 5. 7 Playable Game Mode Cards
    const modeGrid = this.root.querySelector('#mode-grid')!;
    for (const id of RACE_MODE_IDS) {
      const m = RACE_MODES[id];
      const fieldText =
        m.carsCount === 1
          ? 'Solo'
          : m.carsCount === 2
            ? '1v1 Duel'
            : `${m.carsCount} Cars`;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'mode-card';
      card.dataset.mode = id;
      card.innerHTML = `
        <div class="mode-card-top">
          <strong>${m.name}</strong>
          <span class="mode-field">${fieldText}</span>
        </div>
        <p>${m.tagline}</p>
      `;
      card.addEventListener('click', () => this.cb.onSelectRaceMode(id));
      modeGrid.appendChild(card);
      this.modeCards.set(id, card);
    }

    // 6. Diamond Packs Store Grid
    const packGrid = this.root.querySelector('#store-diamond-packs')!;
    for (const p of DIAMOND_PACKS) {
      const total = p.diamonds + p.bonusDiamonds;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'store-pack-card';
      card.dataset.packId = p.id;
      card.innerHTML = `
        ${p.badge ? `<span class="pack-badge">${p.badge}</span>` : ''}
        <div class="pack-gem-amt mono">&diams; ${total.toLocaleString()}</div>
        <div class="pack-name">${p.name}</div>
        <div class="pack-sub">${p.bonusDiamonds > 0 ? `${p.diamonds} + ${p.bonusDiamonds} Bonus` : p.tagline}</div>
        <span class="pack-buy-pill mono">${p.priceLabel}</span>
      `;
      card.addEventListener('click', () => {
        if (this.cb.onPurchaseDiamondPack(p.id)) {
          this.showStoreToast(`+${total.toLocaleString()} Diamonds credited to your Vault!`);
        }
      });
      packGrid.appendChild(card);
    }

    // 7. Coin Exchange Bundles Grid
    const bundleGrid = this.root.querySelector('#store-coin-bundles')!;
    for (const b of COIN_BUNDLES) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'store-bundle-card';
      card.dataset.bundleId = b.id;
      card.innerHTML = `
        ${b.badge ? `<span class="pack-badge coin-badge">${b.badge}</span>` : ''}
        <div class="bundle-coins mono">+${b.coins.toLocaleString()} C</div>
        <div class="pack-name">${b.name}</div>
        <span class="bundle-cost-pill mono">&diams; ${b.diamondCost}</span>
      `;
      card.addEventListener('click', () => {
        if (this.cb.onExchangeCoinBundle(b.id)) {
          this.showStoreToast(`+${b.coins.toLocaleString()} Coins added!`);
        } else {
          this.showStoreToast(`Need ${b.diamondCost} Diamonds for ${b.name}`);
        }
      });
      bundleGrid.appendChild(card);
    }
  }

  private bindEvents() {
    // Tabs
    this.root.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
      const tab = btn.dataset.tab as HubTab;
      this.tabButtons.set(tab, btn);
      btn.addEventListener('click', () => this.switchTab(tab));
    });
    this.root.querySelectorAll<HTMLElement>('[data-pane]').forEach((pane) => {
      this.tabPanels.set(pane.dataset.pane as HubTab, pane);
    });

    // Primary Festival menu: every action routes to a real implemented system.
    this.root.querySelectorAll<HTMLButtonElement>('[data-menu-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.menuAction;
        if (action === 'quick') {
          this.cb.onSelectRaceMode('quick');
          this.cb.onStartRace();
        } else if (action === 'championship') {
          this.cb.onSelectRaceMode('championship');
          this.cb.onStartRace();
        } else if (action === 'garage') {
          this.switchTab('garage');
        } else if (action === 'world') {
          this.switchTab('tracks');
        }
      });
    });

    // Quick Setup Controls
    this.root.querySelectorAll<HTMLButtonElement>('[data-tod]').forEach((btn) => {
      const tod = btn.dataset.tod as TimeOfDay;
      this.todButtons.set(tod, btn);
      btn.addEventListener('click', () => this.cb.onSelectTimeOfDay(tod));
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-weather]').forEach((btn) => {
      const wx = btn.dataset.weather as WeatherType;
      this.weatherButtons.set(wx, btn);
      btn.addEventListener('click', () => this.cb.onSelectWeather(wx));
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-diff]').forEach((btn) => {
      const diff = btn.dataset.diff as Difficulty;
      this.diffButtons.set(diff, btn);
      btn.addEventListener('click', () => this.cb.onSelectDifficulty(diff));
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-laps]').forEach((btn) => {
      const laps = Number(btn.dataset.laps);
      this.lapButtons.set(laps, btn);
      btn.addEventListener('click', () => this.cb.onSelectLaps(laps));
    });

    // Garage Inspection Camera Angle Bar
    this.root.querySelectorAll<HTMLButtonElement>('[data-gcam]').forEach((btn) => {
      const ang = btn.dataset.gcam as GarageCamAngle;
      this.garageCamButtons.set(ang, btn);
      btn.addEventListener('click', () => this.selectGarageCam(ang));
    });

    // Garage Customizer & Tuning Workshop
    this.root.querySelectorAll<HTMLButtonElement>('[data-engine-stage]').forEach((btn) => {
      const stg = Number(btn.dataset.engineStage) as EngineStage;
      this.engineStageButtons.set(stg, btn);
      btn.addEventListener('click', () => {
        this.cb.onUpdateCustomization({ engineStage: stg });
        this.selectGarageCam('engine');
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-exhaust]').forEach((btn) => {
      const ex = btn.dataset.exhaust as ExhaustStyle;
      this.exhaustButtons.set(ex, btn);
      btn.addEventListener('click', () => {
        this.cb.onUpdateCustomization({ exhaustStyle: ex });
        this.selectGarageCam('rear');
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-spoiler]').forEach((btn) => {
      const sp = btn.dataset.spoiler as SpoilerStyle;
      this.spoilerButtons.set(sp, btn);
      btn.addEventListener('click', () => {
        this.cb.onUpdateCustomization({ spoilerStyle: sp });
        this.selectGarageCam('rear');
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-bodykit]').forEach((btn) => {
      const bk = btn.dataset.bodykit as BodyKitStyle;
      this.bodyKitButtons.set(bk, btn);
      btn.addEventListener('click', () => {
        this.cb.onUpdateCustomization({ bodyKit: bk });
        this.selectGarageCam('front');
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-wheel-style]').forEach((btn) => {
      const ws = btn.dataset.wheelStyle as WheelStyle;
      this.wheelStyleButtons.set(ws, btn);
      btn.addEventListener('click', () => {
        this.cb.onUpdateCustomization({ wheelStyle: ws });
        this.selectGarageCam('wheels');
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-finish]').forEach((btn) => {
      const f = btn.dataset.finish as PaintFinish;
      this.finishButtons.set(f, btn);
      btn.addEventListener('click', () => this.cb.onUpdateCustomization({ finish: f }));
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-tint]').forEach((btn) => {
      const wt = btn.dataset.tint as WindowTintStyle;
      this.windowTintButtons.set(wt, btn);
      btn.addEventListener('click', () =>
        this.cb.onUpdateCustomization({ windowTint: wt })
      );
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-stance]').forEach((btn) => {
      const st = btn.dataset.stance as StanceStyle;
      this.stanceButtons.set(st, btn);
      btn.addEventListener('click', () => {
        this.cb.onUpdateCustomization({ stance: st });
        this.selectGarageCam('wheels');
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-headlight]').forEach((btn) => {
      const hl = btn.dataset.headlight as HeadlightTint;
      this.headlightButtons.set(hl, btn);
      btn.addEventListener('click', () => {
        this.cb.onUpdateCustomization({ headlightTint: hl });
        this.selectGarageCam('front');
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-decal]').forEach((btn) => {
      const d = btn.dataset.decal as CarCustomization['decalStyle'];
      this.decalButtons.set(d, btn);
      btn.addEventListener('click', () =>
        this.cb.onUpdateCustomization({ decalStyle: d })
      );
    });

    this.plateInput.addEventListener('input', () => {
      this.cb.onUpdateCustomization({ plateText: this.plateInput.value });
      this.selectGarageCam('rear');
    });

    this.root.querySelector('#btn-rev-engine')?.addEventListener('click', () => {
      this.cb.onRevEngine();
    });

    this.root.querySelector('#btn-snap-photo')?.addEventListener('click', () => {
      this.cb.onCapturePhoto();
    });

    this.root.querySelector('#btn-reset-custom')?.addEventListener('click', () => {
      this.cb.onResetCustomization();
      this.selectGarageCam('auto');
    });

    this.root.querySelector('#btn-export-save')?.addEventListener('click', () => {
      this.cb.onExportSave();
      this.importStatusEl.textContent = 'Exported!';
    });

    const fileInput = this.root.querySelector<HTMLInputElement>('#input-import-save');
    this.root.querySelector('#btn-import-save')?.addEventListener('click', () => {
      fileInput?.click();
    });
    fileInput?.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const ok = this.cb.onImportSave(String(reader.result || ''));
        this.importStatusEl.textContent = ok ? 'Save Loaded!' : 'Invalid File';
      };
      reader.readAsText(file);
      fileInput.value = '';
    });

    // Championship Reset
    this.root.querySelector('#btn-reset-champ')?.addEventListener('click', () => {
      this.cb.onResetChampionship();
    });

    // Settings
    const channels: Array<'master' | 'engine' | 'effects' | 'environment' | 'music'> = [
      'master',
      'engine',
      'effects',
      'environment',
      'music',
    ];
    for (const ch of channels) {
      this.audioSliders[ch].addEventListener('input', () => {
        const pct = Number(this.audioSliders[ch].value);
        this.audioVals[ch].textContent = `${pct}%`;
        this.cb.onUpdateAudio({ [ch]: pct / 100 });
      });
    }

    this.root.querySelectorAll<HTMLButtonElement>('[data-quality]').forEach((btn) => {
      const q = btn.dataset.quality as QualityPreset;
      this.qualityButtons.set(q, btn);
      btn.addEventListener('click', () => this.cb.onUpdateGraphics({ quality: q }));
    });

    this.camSensSlider.addEventListener('input', () => {
      const v = Number(this.camSensSlider.value) / 100;
      this.camSensValEl.textContent = `${v.toFixed(1)}x`;
      this.cb.onUpdateGraphics({ cameraSensitivity: v });
    });

    // Global Actions & Store Modal
    this.startBtnEl.addEventListener('click', () => this.cb.onStartRace());
    this.openStoreBtn.addEventListener('click', () => this.openStoreModal());
    this.root.querySelector('#btn-close-store')?.addEventListener('click', () => {
      this.storeEl.classList.add('hidden');
    });
    this.storeDailyBtn.addEventListener('click', () => {
      if (this.cb.onClaimDaily()) {
        this.showStoreToast('+850 Coins & +20 Diamonds Daily Bonus claimed!');
      } else {
        this.showStoreToast('Daily Paddock Bonus already claimed today!');
      }
    });
    this.unlockCoinsBtn.addEventListener('click', () => {
      if (!this.lastSnap) return;
      const carId = this.lastSnap.selectedCar;
      const v = CAR_VARIANTS[carId];
      if (!this.cb.onUnlockCar(carId, 'coins')) {
        this.openStoreModal();
        this.showStoreToast(`Need ${(v.coinPrice ?? 0).toLocaleString()} Coins — exchange Diamonds or win races!`);
      }
    });
    this.unlockDiamondsBtn.addEventListener('click', () => {
      if (!this.lastSnap) return;
      const carId = this.lastSnap.selectedCar;
      const v = CAR_VARIANTS[carId];
      if (!this.cb.onUnlockCar(carId, 'diamonds')) {
        this.openStoreModal();
        this.showStoreToast(`Need ${v.diamondPrice ?? 0} Diamonds to unlock ${v.name}`);
      }
    });

    this.maxQuickBtn.addEventListener('click', () => {
      const isCurrentlyMax = this.maxQuickBtn.classList.contains('active');
      this.cb.onUpdateGraphics({ quality: isCurrentlyMax ? 'high' : 'max' });
    });
    this.fsBtn.addEventListener('click', () => this.cb.onToggleFullscreen());
    this.root.querySelector('#btn-hud-fs')?.addEventListener('click', () => this.cb.onToggleFullscreen());
    this.installBtn.addEventListener('click', () => this.cb.onInstallApp());
    this.root.querySelector('#btn-cam')?.addEventListener('click', () => this.cb.onCycleCamera());
    this.root.querySelector('#btn-mute')?.addEventListener('click', () => this.cb.onToggleMute());
    this.root.querySelector('#btn-recover')?.addEventListener('click', () => this.cb.onRecoverCar());
    this.root.querySelector('#btn-pause')?.addEventListener('click', () => this.cb.onTogglePause());
    this.root.querySelector('#btn-resume')?.addEventListener('click', () => this.cb.onTogglePause());
    this.root.querySelector('#btn-restart-pause')?.addEventListener('click', () => this.cb.onRestartRace());
    this.root.querySelector('#btn-garage-pause')?.addEventListener('click', () => this.cb.onChangeCar());
    this.root.querySelector('#btn-race-again')?.addEventListener('click', () => this.cb.onRestartRace());
    this.root.querySelector('#btn-garage-done')?.addEventListener('click', () => this.cb.onChangeCar());
    this.nextRoundBtn.addEventListener('click', () => this.cb.onAdvanceChampionship());

    // Touch Controls visibility mode (Auto / Always On / Off)
    const applyTouchMode = (mode: 'auto' | 'on' | 'off') => {
      document.documentElement.classList.toggle('touch-force-on', mode === 'on');
      document.documentElement.classList.toggle('touch-force-off', mode === 'off');
      this.root.querySelectorAll<HTMLButtonElement>('[data-touch-mode]').forEach((b) => {
        b.classList.toggle('active', b.dataset.touchMode === mode);
      });
      try {
        localStorage.setItem('apex_duel_touch_mode', mode);
      } catch {
        // Ignore storage restrictions
      }
    };
    let savedTouchMode: 'auto' | 'on' | 'off' = 'auto';
    try {
      const raw = localStorage.getItem('apex_duel_touch_mode');
      if (raw === 'on' || raw === 'off' || raw === 'auto') savedTouchMode = raw;
    } catch {
      // Ignore storage restrictions
    }
    applyTouchMode(savedTouchMode);
    this.root.querySelectorAll<HTMLButtonElement>('[data-touch-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = btn.dataset.touchMode as 'auto' | 'on' | 'off';
        applyTouchMode(m);
      });
    });

    // Multi-touch ergonomic controls with per-pointer tracking so steering + gas + nitro work simultaneously
    const steerPointers = { left: new Set<number>(), right: new Set<number>() };
    const syncSteer = () => {
      const val =
        (steerPointers.left.size > 0 ? 1 : 0) -
        (steerPointers.right.size > 0 ? 1 : 0);
      this.cb.onTouchControl('st', val);
    };

    const bindSteerTouch = (sel: 'left' | 'right') => {
      const el = this.root.querySelector<HTMLElement>(`[data-t="${sel}"]`);
      if (!el) return;
      const set = steerPointers[sel];
      const onDown = (e: PointerEvent) => {
        e.preventDefault();
        if (el.setPointerCapture) {
          try {
            el.setPointerCapture(e.pointerId);
          } catch {
            // Ignore capture errors
          }
        }
        set.add(e.pointerId);
        el.classList.add('pressed');
        if (navigator.vibrate) navigator.vibrate(10);
        syncSteer();
      };
      const onUp = (e: PointerEvent) => {
        e.preventDefault();
        set.delete(e.pointerId);
        if (set.size === 0) el.classList.remove('pressed');
        syncSteer();
      };
      el.addEventListener('pointerdown', onDown);
      el.addEventListener('pointerup', onUp);
      el.addEventListener('pointercancel', onUp);
      el.addEventListener('lostpointercapture', onUp);
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    };

    const bindPedalTouch = (sel: string, key: 'th' | 'br' | 'hb' | 'nt') => {
      const el = this.root.querySelector<HTMLElement>(`[data-t="${sel}"]`);
      if (!el) return;
      const activeIds = new Set<number>();
      const onDown = (e: PointerEvent) => {
        e.preventDefault();
        if (el.setPointerCapture) {
          try {
            el.setPointerCapture(e.pointerId);
          } catch {
            // Ignore capture errors
          }
        }
        activeIds.add(e.pointerId);
        el.classList.add('pressed');
        if (navigator.vibrate) navigator.vibrate(10);
        this.cb.onTouchControl(key, 1);
      };
      const onUp = (e: PointerEvent) => {
        e.preventDefault();
        activeIds.delete(e.pointerId);
        if (activeIds.size === 0) {
          el.classList.remove('pressed');
          this.cb.onTouchControl(key, 0);
        }
      };
      el.addEventListener('pointerdown', onDown);
      el.addEventListener('pointerup', onUp);
      el.addEventListener('pointercancel', onUp);
      el.addEventListener('lostpointercapture', onUp);
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    };

    const bindAnalogAccelerator = () => {
      const el = this.gasPedalBtn;
      const activeIds = new Set<number>();
      const calcThrottle = (clientY: number) => {
        const rect = el.getBoundingClientRect();
        if (rect.height <= 4) return 1;
        // Top of pedal = 100% full throttle, bottom edge = 38% feathering
        const rel = 1 - (clientY - rect.top) / rect.height;
        return Math.max(0.38, Math.min(1, 0.38 + rel * 0.72));
      };
      const onDown = (e: PointerEvent) => {
        e.preventDefault();
        if (el.setPointerCapture) {
          try {
            el.setPointerCapture(e.pointerId);
          } catch {
            // Ignore capture errors
          }
        }
        activeIds.add(e.pointerId);
        el.classList.add('pressed');
        if (navigator.vibrate) navigator.vibrate(10);
        this.cb.onTouchControl('th', calcThrottle(e.clientY));
      };
      const onMove = (e: PointerEvent) => {
        if (!activeIds.has(e.pointerId)) return;
        e.preventDefault();
        this.cb.onTouchControl('th', calcThrottle(e.clientY));
      };
      const onUp = (e: PointerEvent) => {
        e.preventDefault();
        activeIds.delete(e.pointerId);
        if (activeIds.size === 0) {
          el.classList.remove('pressed');
          this.cb.onTouchControl('th', 0);
        }
      };
      el.addEventListener('pointerdown', onDown);
      el.addEventListener('pointermove', onMove);
      el.addEventListener('pointerup', onUp);
      el.addEventListener('pointercancel', onUp);
      el.addEventListener('lostpointercapture', onUp);
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    };

    bindSteerTouch('left');
    bindSteerTouch('right');
    bindAnalogAccelerator();
    bindPedalTouch('brake', 'br');
    bindPedalTouch('drift', 'hb');
    bindPedalTouch('nitro', 'nt');
  }

  private selectGarageCam(angle: GarageCamAngle) {
    this.garageCamButtons.forEach((btn, key) => {
      btn.classList.toggle('active', key === angle);
    });
    this.cb.onSetGarageCam(angle);
  }

  private switchTab(tab: HubTab) {
    this.activeTab = tab;
    this.tabButtons.forEach((btn, key) => {
      const active = key === tab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    this.tabPanels.forEach((pane, key) => {
      pane.classList.toggle('hidden', key !== tab);
    });
    if (tab !== 'garage') {
      this.selectGarageCam('auto');
    }
  }

  private openStoreModal() {
    this.storeEl.classList.remove('hidden');
  }

  private showStoreToast(msg: string) {
    this.storeToastEl.textContent = msg;
    this.storeToastEl.classList.remove('hidden');
    if (this.storeToastTimer !== null) clearTimeout(this.storeToastTimer);
    this.storeToastTimer = window.setTimeout(() => {
      this.storeToastEl.classList.add('hidden');
      this.storeToastTimer = null;
    }, 3000);
  }

  public update(snap: HudSnapshot) {
    this.lastSnap = snap;
    document.body.dataset.state = snap.bodyState;
    document.body.dataset.chunks = String(snap.activeChunkCount);

    if (snap.mode !== this.prevMode) {
      this.prevMode = snap.mode;
      if (snap.mode !== 'race' && snap.mode !== 'count') {
        this.root
          .querySelectorAll<HTMLElement>('.t-btn.pressed, .racing-pedal.pressed, .racing-pedal.is-active')
          .forEach((el) => el.classList.remove('pressed', 'is-active'));
      }
      this.titleEl.classList.toggle('hidden', snap.mode !== 'menu');
      this.loadingEl.classList.toggle('hidden', snap.mode !== 'loading');
      this.pauseEl.classList.toggle('hidden', snap.mode !== 'pause');
      this.doneEl.classList.toggle('hidden', snap.mode !== 'done');
      if (snap.mode !== 'menu') {
        this.storeEl.classList.add('hidden');
      }
      const showHud =
        snap.mode === 'count' || snap.mode === 'race' || snap.mode === 'pause';
      this.raceHudEl.classList.toggle('hidden', !showHud);

      if (snap.mode === 'done') {
        this.renderResults(snap);
      }
    }

    // Wallet, Daily Bonus & Notification Dot sync
    const hasClaimableMission = snap.missions.some(
      (m) => !m.claimed && m.progress >= m.target
    );
    const walletSig = `${snap.wallet.coins}|${snap.wallet.diamonds}|${snap.wallet.winStreak}|${snap.canClaimDaily}|${hasClaimableMission}`;
    if (walletSig !== this.prevWalletSig) {
      this.prevWalletSig = walletSig;
      this.walletCoinsEl.textContent = snap.wallet.coins.toLocaleString();
      this.walletDiamondsEl.textContent = snap.wallet.diamonds.toLocaleString();
      this.storeCoinsEl.textContent = snap.wallet.coins.toLocaleString();
      this.storeDiamondsEl.textContent = snap.wallet.diamonds.toLocaleString();
      if (snap.wallet.winStreak >= 1) {
        this.walletStreakEl.textContent = `${snap.wallet.winStreak}x WIN`;
        this.walletStreakEl.classList.remove('hidden');
      } else {
        this.walletStreakEl.classList.add('hidden');
      }
      this.storeDotEl.classList.toggle(
        'hidden',
        !snap.canClaimDaily && !hasClaimableMission
      );
      this.storeDailyBtn.disabled = !snap.canClaimDaily;
      this.storeDailyBtn.textContent = snap.canClaimDaily
        ? 'Daily Free: +850 C & +20 ♦'
        : 'Daily Bonus Claimed ✓';
    }

    // Missions list sync
    const mSig = snap.missions
      .map((m) => `${m.id}:${m.progress}:${m.claimed}`)
      .join('|');
    if (mSig !== this.prevMissionsSig) {
      this.prevMissionsSig = mSig;
      this.storeMissionsListEl.innerHTML = snap.missions
        .map((m) => {
          const pct = Math.min(100, Math.round((m.progress / m.target) * 100));
          const ready = !m.claimed && m.progress >= m.target;
          return `
            <div class="mission-row ${m.claimed ? 'is-claimed' : ready ? 'is-ready' : ''}">
              <div class="mission-info">
                <div class="mission-title">${m.title}</div>
                <div class="mission-bar-wrap">
                  <div class="mission-bar"><i style="width:${pct}%"></i></div>
                  <span class="mono">${Math.min(m.progress, m.target).toLocaleString()}/${m.target.toLocaleString()}</span>
                </div>
              </div>
              <div class="mission-reward">
                <span class="mono">+${m.rewardCoins} C &middot; +${m.rewardDiamonds} &diams;</span>
                <button type="button" class="mission-claim-btn" data-claim-mission="${m.id}" ${ready ? '' : 'disabled'}>
                  ${m.claimed ? 'DONE' : ready ? 'CLAIM' : `${pct}%`}
                </button>
              </div>
            </div>
          `;
        })
        .join('');
      this.storeMissionsListEl
        .querySelectorAll<HTMLButtonElement>('[data-claim-mission]')
        .forEach((btn) => {
          btn.addEventListener('click', () => {
            const id = btn.dataset.claimMission as MissionItem['id'];
            if (this.cb.onClaimMission(id)) {
              this.showStoreToast('Mission Reward claimed!');
            }
          });
        });
    }

    // Unlocked cars & Selected car Lock Footer sync
    const unlockSig = `${snap.selectedCar}|${snap.unlockedCars.join(',')}|${snap.ownedMods.join(',')}`;
    if (unlockSig !== this.prevUnlockSig) {
      this.prevUnlockSig = unlockSig;
      const unlockedSet = new Set(snap.unlockedCars);
      this.carCards.forEach((card, id) => {
        const v = CAR_VARIANTS[id];
        const locked = Boolean((v.coinPrice || v.diamondPrice) && !unlockedSet.has(id));
        card.classList.toggle('is-locked', locked);
        const tag = card.querySelector<HTMLElement>(`[data-lock-tag="${id}"]`);
        if (tag) tag.classList.toggle('hidden', !locked);
      });

      const selVar = CAR_VARIANTS[snap.selectedCar];
      const selLocked = Boolean(
        (selVar.coinPrice || selVar.diamondPrice) &&
          !unlockedSet.has(snap.selectedCar)
      );
      this.startBtnEl.classList.toggle('hidden', selLocked);
      this.unlockBarEl.classList.toggle('hidden', !selLocked);
      if (selLocked) {
        this.unlockCoinsBtn.textContent = `Unlock · ${(selVar.coinPrice ?? 0).toLocaleString()} C`;
        this.unlockDiamondsBtn.textContent = `Unlock · ${selVar.diamondPrice ?? 0} ♦`;
      }

      // Show compact coin price badges on unowned performance mods
      const ownedSet = new Set(snap.ownedMods);
      const factoryDef = selVar.defaultCustom ?? {};
      this.root.querySelectorAll<HTMLButtonElement>('[data-mod-key]').forEach((btn) => {
        const key = btn.dataset.modKey || '';
        const price = getModPrice(key);
        const [field, val] = key.split(':');
        const isFactory =
          String((factoryDef as Record<string, unknown>)[field] ?? '') === val;
        const owned = !price || isFactory || ownedSet.has(key);
        btn.classList.toggle('mod-paid', !owned);
        btn.title = owned ? '' : `Upgrade cost: ${price.coins.toLocaleString()} Coins`;
      });
    }

    // Track + Mode header sync
    if (snap.trackId !== this.prevTrack || snap.raceMode !== this.prevRaceMode) {
      this.prevTrack = snap.trackId;
      this.selectedTrackChipEl.textContent = TRACK_DEFINITIONS[snap.trackId].name;
      this.prevRaceMode = snap.raceMode;
      const modeName = RACE_MODES[snap.raceMode].name;
      this.hubSubtitleEl.textContent = `${snap.trackName} · ${modeName}`;
      this.trackCards.forEach((card, id) => {
        card.classList.toggle('active', id === snap.trackId);
      });
      this.modeCards.forEach((card, id) => {
        card.classList.toggle('active', id === snap.raceMode);
      });
      this.champBoxEl.classList.toggle('hidden', snap.raceMode !== 'championship');

      if (snap.raceMode === 'championship') {
        const rd = Math.min(snap.championship.roundIndex + 1, snap.championship.rounds.length);
        this.startBtnEl.textContent = snap.championship.completed
          ? 'New Season'
          : `Start Round ${rd}`;
      } else if (snap.raceMode === 'drift') {
        this.startBtnEl.textContent = 'Start Drift';
      } else if (snap.raceMode === 'free-drive') {
        this.startBtnEl.textContent = 'Free Drive';
      } else if (snap.raceMode === 'time-trial') {
        this.startBtnEl.textContent = 'Time Attack';
      } else {
        this.startBtnEl.textContent = 'Race Now';
      }
    }

    if (snap.recordLapSec !== this.prevRecord) {
      this.prevRecord = snap.recordLapSec;
      if (snap.recordLapSec > 0) {
        this.recordBadgeEl.textContent = `REC ${formatRaceTime(snap.recordLapSec)}`;
        this.recordBadgeEl.classList.remove('hidden');
      } else {
        this.recordBadgeEl.classList.add('hidden');
      }
      const trackRecEl = this.root.querySelector<HTMLElement>(
        `[data-track-rec="${snap.trackId}"]`
      );
      if (trackRecEl) {
        trackRecEl.textContent =
          snap.recordLapSec > 0 ? `Best ${formatRaceTime(snap.recordLapSec)}` : '';
      }
    }

    if (snap.timeOfDay !== this.prevTod) {
      this.prevTod = snap.timeOfDay;
      this.todButtons.forEach((btn, tod) => {
        btn.classList.toggle('active', tod === snap.timeOfDay);
      });
    }

    if (snap.weather !== this.prevWeather) {
      this.prevWeather = snap.weather;
      this.weatherButtons.forEach((btn, wx) => {
        btn.classList.toggle('active', wx === snap.weather);
      });
    }

    if (snap.difficulty !== this.prevDiff) {
      this.prevDiff = snap.difficulty;
      this.diffButtons.forEach((btn, d) => {
        btn.classList.toggle('active', d === snap.difficulty);
      });
    }

    if (snap.totalLaps !== this.prevLaps && snap.totalLaps <= 5) {
      this.prevLaps = snap.totalLaps;
      this.lapButtons.forEach((btn, l) => {
        btn.classList.toggle('active', l === snap.totalLaps);
      });
    }

    const carChanged = snap.selectedCar !== this.prevCar;
    if (carChanged) {
      this.prevCar = snap.selectedCar;
      this.carCards.forEach((card, id) => {
        card.classList.toggle('active', id === snap.selectedCar);
      });
    }

    // Customization & live tuned telemetry sync
    const c = snap.customization;
    const customSig = `${snap.selectedCar}|${c.paintHex}|${c.wheelHex}|${c.caliperHex}|${c.finish}|${c.windowTint}|${c.stance}|${c.headlightTint}|${c.decalStyle}|${c.plateText}|${c.engineStage}|${c.spoilerStyle}|${c.bodyKit}|${c.exhaustStyle}|${c.wheelStyle}|${c.underglowHex}`;
    if (carChanged || customSig !== this.prevCustomSig) {
      this.prevCustomSig = customSig;
      const v = CAR_VARIANTS[snap.selectedCar];
      const hp = getTunedHorsepower(v, c);
      const [spd, acc, grp, brk] = getCarStats(v, c);
      this.customCarNameEl.textContent = v.name;
      this.selectedCarTitleEl.textContent = v.name;
      this.selectedCarMetaEl.textContent = `${hp} HP · ${v.engineLabel} · ${spd} SPD / ${acc} ACC`;
      this.customEngineMetaEl.textContent = `${hp} HP · ${v.engineLabel}`;
      this.customStatsEl.innerHTML = `
        <span>SPD <strong class="mono">${spd}</strong></span>
        <span>ACC <strong class="mono">${acc}</strong></span>
        <span>GRP <strong class="mono">${grp}</strong></span>
        <span>BRK <strong class="mono">${brk}</strong></span>
      `;

      this.engineStageButtons.forEach((btn, k) =>
        btn.classList.toggle('active', k === c.engineStage)
      );
      this.exhaustButtons.forEach((btn, k) =>
        btn.classList.toggle('active', k === c.exhaustStyle)
      );
      this.spoilerButtons.forEach((btn, k) =>
        btn.classList.toggle('active', k === c.spoilerStyle)
      );
      this.bodyKitButtons.forEach((btn, k) =>
        btn.classList.toggle('active', k === c.bodyKit)
      );
      this.wheelStyleButtons.forEach((btn, k) =>
        btn.classList.toggle('active', k === c.wheelStyle)
      );
      const paintKey = c.paintHex ?? 'factory';
      this.paintButtons.forEach((btn, k) => btn.classList.toggle('active', k === paintKey));
      const wheelKey = c.wheelHex ?? 'factory';
      this.wheelButtons.forEach((btn, k) => btn.classList.toggle('active', k === wheelKey));
      this.caliperButtons.forEach((btn, k) =>
        btn.classList.toggle('active', k === c.caliperHex)
      );
      const ugKey = c.underglowHex ?? 'off';
      this.underglowButtons.forEach((btn, k) => btn.classList.toggle('active', k === ugKey));
      this.finishButtons.forEach((btn, k) => btn.classList.toggle('active', k === c.finish));
      this.windowTintButtons.forEach((btn, k) =>
        btn.classList.toggle('active', k === c.windowTint)
      );
      this.stanceButtons.forEach((btn, k) =>
        btn.classList.toggle('active', k === c.stance)
      );
      this.headlightButtons.forEach((btn, k) =>
        btn.classList.toggle('active', k === c.headlightTint)
      );
      this.decalButtons.forEach((btn, k) => btn.classList.toggle('active', k === c.decalStyle));
      if (document.activeElement !== this.plateInput) {
        this.plateInput.value = c.plateText;
      }
    }

    // Championship sync
    const champ = snap.championship;
    const champSig = `${champ.roundIndex}|${champ.completed}|${champ.standings.map((s) => `${s.id}:${s.points}`).join(',')}`;
    if (champSig !== this.prevChampSig) {
      this.prevChampSig = champSig;
      const rdNum = Math.min(champ.roundIndex + 1, champ.rounds.length);
      const rdTrack = TRACK_DEFINITIONS[champ.rounds[Math.min(champ.roundIndex, champ.rounds.length - 1)]]?.name ?? '';
      this.champRoundEl.textContent = champ.completed
        ? 'Season Complete'
        : `Round ${rdNum} / ${champ.rounds.length} · ${rdTrack}`;
      const sorted = [...champ.standings].sort((a, b) => b.points - a.points);
      this.champStandingsEl.innerHTML = sorted
        .map(
          (entry, idx) => `
            <div class="champ-row ${entry.isPlayer ? 'is-player' : ''}">
              <span class="mono">${idx + 1}.</span>
              <span class="st-swatch" style="background:${entry.swatch}"></span>
              <span class="champ-name">${entry.name}</span>
              <span class="mono champ-pts">${entry.points} PTS</span>
            </div>
          `
        )
        .join('');
    }

    // Audio & Graphics Settings sync
    const a = snap.audio;
    const audioSig = `${a.master}|${a.engine}|${a.effects}|${a.environment}|${a.music}|${a.muted}`;
    if (audioSig !== this.prevAudioSig) {
      this.prevAudioSig = audioSig;
      const keys: Array<'master' | 'engine' | 'effects' | 'environment' | 'music'> = [
        'master',
        'engine',
        'effects',
        'environment',
        'music',
      ];
      for (const k of keys) {
        const pct = Math.round(a[k] * 100);
        this.audioSliders[k].value = String(pct);
        this.audioVals[k].textContent = `${pct}%`;
      }
    }

    const g = snap.graphics;
    const gSig = `${g.quality}|${g.cameraSensitivity}`;
    if (gSig !== this.prevGraphicsSig) {
      this.prevGraphicsSig = gSig;
      this.qualityButtons.forEach((btn, q) => btn.classList.toggle('active', q === g.quality));
      const isMax = g.quality === 'max';
      this.maxQuickBtn.classList.toggle('active', isMax);
      this.maxQuickBtn.textContent = isMax ? 'MAX ON' : 'MAX GFX';
      this.maxDescEl.classList.toggle('hidden', !isMax);
      this.camSensSlider.value = String(Math.round(g.cameraSensitivity * 100));
      this.camSensValEl.textContent = `${g.cameraSensitivity.toFixed(1)}x`;
    }

    // Career stats sync
    const st = snap.stats;
    const stSig = `${st.racesCompleted}|${st.wins}|${st.totalLaps}|${st.totalDriftScore}|${st.topSpeedKmh}`;
    if (stSig !== this.prevStatsSig) {
      this.prevStatsSig = stSig;
      this.careerRacesEl.textContent = String(st.racesCompleted);
      this.careerWinsEl.textContent = String(st.wins);
      this.careerLapsEl.textContent = String(st.totalLaps);
      this.careerDriftEl.textContent = st.totalDriftScore.toLocaleString();
      this.careerTopEl.textContent = `${st.topSpeedKmh} km/h`;
    }

    if (snap.cameraMode !== this.prevCam) {
      this.prevCam = snap.cameraMode;
      this.camBtn.textContent = CAM_LABELS[snap.cameraMode];
    }

    if (snap.muted !== this.prevMuted) {
      this.prevMuted = snap.muted;
      this.muteBtn.textContent = snap.muted ? 'Muted [M]' : 'Sound [M]';
    }

    if (snap.mode === 'loading') {
      const pct = Math.round(snap.loadProgress * 100);
      this.loadBarEl.style.width = `${pct}%`;
      this.loadPercentEl.textContent = `${pct}%`;
      this.loadLabelEl.textContent = snap.loadText;
      this.root.querySelector('#race-load-track')?.setAttribute('aria-valuenow', String(pct));
      this.root.querySelector('#race-load-track')?.setAttribute('aria-valuetext', `${pct}% · ${snap.loadText}`);
    }

    if (snap.mode === 'count' || snap.mode === 'race') {
      this.hudContextEl.textContent = `${snap.trackName} · ${RACE_MODES[snap.raceMode].name} · ${WEATHER_LABELS[snap.weather]}`;
      this.hudRaceCoinsEl.textContent = `+${snap.raceCoinsCollected.toLocaleString()} COINS`;

      if (snap.raceMode === 'drift') {
        this.cell1LabelEl.textContent = 'SCORE';
        this.cell1ValEl.textContent = snap.driftScore.toLocaleString();
        this.cell2LabelEl.textContent = 'TIME LEFT';
        this.cell2ValEl.textContent = formatRaceTime(Math.max(0, snap.modeTimeRemainingSec));
        this.cell3LabelEl.textContent = 'MULT';
        this.cell3ValEl.textContent = `${snap.driftMultiplier}x`;
        this.cell4LabelEl.textContent = 'LAP';
        this.cell4ValEl.textContent = String(snap.lap);
      } else if (snap.raceMode === 'elimination') {
        this.cell1LabelEl.textContent = 'POS';
        this.cell1ValEl.textContent = `${formatOrdinal(snap.position)}/${snap.totalCars}`;
        this.cell2LabelEl.textContent = 'KO IN';
        this.cell2ValEl.textContent = `${Math.max(0, snap.modeTimeRemainingSec).toFixed(1)}s`;
        this.cell3LabelEl.textContent = 'TIME';
        this.cell3ValEl.textContent = formatRaceTime(snap.raceTimeSec);
        this.cell4LabelEl.textContent = 'BEST';
        this.cell4ValEl.textContent =
          snap.bestLapSec > 0 ? formatRaceTime(snap.bestLapSec) : '--:--';
      } else if (snap.raceMode === 'free-drive') {
        this.cell1LabelEl.textContent = 'MODE';
        this.cell1ValEl.textContent = 'CRUISE';
        this.cell2LabelEl.textContent = 'LAP';
        this.cell2ValEl.textContent = String(snap.lap);
        this.cell3LabelEl.textContent = 'TIME';
        this.cell3ValEl.textContent = formatRaceTime(snap.raceTimeSec);
        this.cell4LabelEl.textContent = 'BEST';
        this.cell4ValEl.textContent =
          snap.bestLapSec > 0 ? formatRaceTime(snap.bestLapSec) : '--:--';
      } else {
        this.cell1LabelEl.textContent = snap.totalCars > 1 ? 'POS' : 'MODE';
        this.cell1ValEl.textContent =
          snap.totalCars > 1
            ? `${formatOrdinal(snap.position)}/${snap.totalCars}`
            : 'HOTLAP';
        this.cell2LabelEl.textContent = 'LAP';
        this.cell2ValEl.textContent = `${snap.lap}/${snap.totalLaps}`;
        this.cell3LabelEl.textContent = 'TIME';
        this.cell3ValEl.textContent = formatRaceTime(snap.raceTimeSec);
        this.cell4LabelEl.textContent = 'BEST';
        this.cell4ValEl.textContent =
          snap.bestLapSec > 0 ? formatRaceTime(snap.bestLapSec) : '--:--';
      }

      this.speedValEl.textContent = String(snap.speedKmh);
      this.gearValEl.textContent = String(snap.gear);
      const redline = snap.rpmRatio > 0.88 && snap.speedKmh > 35;
      this.gearValEl.classList.toggle('gear-redline', redline);
      this.rpmBarEl.style.width = `${Math.round(snap.rpmRatio * 100)}%`;
      this.nitroBarEl.style.width = `${Math.round(snap.nitroRatio * 100)}%`;
      this.nitroBarEl.classList.toggle('nitro-active', snap.nitroActive);
      this.root.querySelector('#hud-rpm-track')?.setAttribute('aria-valuenow', String(Math.round(snap.rpmRatio * 100)));
      this.root.querySelector('#hud-nitro-track')?.setAttribute('aria-valuenow', String(Math.round(snap.nitroRatio * 100)));
      this.offTrackEl.classList.toggle('hidden', !snap.offTrack);
      this.wrongWayEl.classList.toggle('hidden', !snap.wrongWay);

      // Upcoming sharp corner pace warning
      if (snap.upcomingTurn !== this.prevTurn) {
        this.prevTurn = snap.upcomingTurn;
        if (snap.mode === 'race' && snap.upcomingTurn !== 'none') {
          const meta = TURN_META[snap.upcomingTurn];
          this.turnArrowEl.textContent = meta.arrow;
          this.turnLabelEl.textContent = meta.label;
          this.turnWarnEl.classList.toggle('turn-hot', meta.hot);
          this.turnWarnEl.classList.remove('hidden');
        } else {
          this.turnWarnEl.classList.add('hidden');
        }
      } else if (snap.mode !== 'race') {
        this.turnWarnEl.classList.add('hidden');
      }

      // Live Slipstream / Drift active indicator
      if (snap.mode === 'race' && (snap.drifting || snap.drafting)) {
        const parts: string[] = [];
        if (snap.drafting) parts.push('SLIPSTREAM +AERO');
        if (snap.drifting) {
          parts.push(
            `DRIFT ${snap.driftScore.toLocaleString()} PTS · ${snap.driftMultiplier}x`
          );
        }
        this.statusStripEl.textContent = parts.join('  ·  ');
        this.statusStripEl.classList.toggle('status-drift', snap.drifting);
        this.statusStripEl.classList.remove('hidden');
      } else {
        this.statusStripEl.classList.add('hidden');
      }

      // Transient Lap / Best Lap / Drift Boost / Knockout banner
      if (snap.bannerText) {
        this.bannerEl.textContent = snap.bannerText;
        this.bannerEl.dataset.tone = snap.bannerTone;
        this.bannerEl.classList.remove('hidden');
      } else {
        this.bannerEl.classList.add('hidden');
      }

      if (snap.mode === 'count') {
        const n = Math.ceil(snap.countdownSec);
        this.countdownEl.textContent = n > 0 ? String(n) : 'GO!';
        this.countdownEl.classList.remove('hidden');
        this.launchBoxEl.classList.remove('hidden');
        this.launchFillEl.style.width = `${Math.round(snap.launchRpmRatio * 100)}%`;
        this.launchBoxEl.classList.toggle('in-zone', snap.launchZoneActive);
        this.launchHintEl.textContent = snap.launchZoneActive
          ? 'PERFECT LAUNCH ZONE!'
          : snap.launchRpmRatio > 0.9
            ? 'TOO HIGH · EASE OFF'
            : 'HOLD ACCELERATOR · AIM FOR GREEN';
      } else if (snap.raceMode !== 'free-drive' && snap.raceTimeSec < 0.9) {
        this.countdownEl.textContent = 'GO!';
        this.countdownEl.classList.remove('hidden');
        this.launchBoxEl.classList.add('hidden');
      } else {
        this.countdownEl.classList.add('hidden');
        this.launchBoxEl.classList.add('hidden');
      }

      // Live Billet Accelerator & Brake Pedal depression & glow telemetry (synced to keyboard + touch/mouse)
      const thPct = Math.round(snap.throttleInput * 100);
      const brPct = Math.round(snap.brakeInput * 100);
      this.gasFillEl.style.height = `${thPct}%`;
      this.gasPctEl.textContent = `${thPct}%`;
      this.gasPedalBtn.classList.toggle('is-active', thPct > 4);
      this.brakeFillEl.style.height = `${brPct}%`;
      this.brakePedalBtn.classList.toggle('is-active', brPct > 4);

      // High-Speed Peripheral Speed-Lines intensity (>210 km/h or Nitro active)
      const speedRatio =
        snap.mode === 'race'
          ? Math.max(0, Math.min(1, (snap.speedKmh - 205) / 150))
          : 0;
      const fxAlpha = snap.nitroActive
        ? Math.max(0.62, speedRatio * 0.85)
        : speedRatio * 0.55;
      this.speedLinesEl.style.opacity = fxAlpha > 0.02 ? fxAlpha.toFixed(2) : '0';
      this.speedLinesEl.classList.toggle('is-nitro', snap.nitroActive);
    }
  }

  private renderResults(snap: HudSnapshot) {
    this.resultHeadlineEl.textContent = snap.resultHeadline;
    this.resultMetaEl.textContent = snap.resultSubline;
    this.nextRoundBtn.classList.toggle('hidden', !snap.canAdvanceChampionship);

    const rew = snap.lastReward;
    if (rew) {
      this.resultRewardBoxEl.classList.remove('hidden');
      const linesHtml = rew.breakdown
        .map(
          (line) => `
          <div class="reward-line">
            <span>${line.label}</span>
            <span class="mono">
              ${line.coins ? `<em class="rew-c">+${line.coins.toLocaleString()} C</em>` : ''}
              ${line.diamonds ? `<em class="rew-d">+${line.diamonds} &diams;</em>` : ''}
            </span>
          </div>
        `
        )
        .join('');
      this.resultRewardBoxEl.innerHTML = `
        <div class="reward-top">
          <span class="reward-label">RACE PAYOUT</span>
          <div class="reward-totals mono">
            <span class="rew-c">+${rew.totalCoins.toLocaleString()} COINS</span>
            ${rew.diamondsEarned > 0 ? `<span class="rew-d">+${rew.diamondsEarned} &diams;</span>` : ''}
          </div>
        </div>
        <div class="reward-lines">${linesHtml}</div>
      `;
    } else {
      this.resultRewardBoxEl.classList.add('hidden');
    }

    this.resultRowsEl.innerHTML = snap.standings
      .map((s, idx) => {
        const timeStr = s.eliminated
          ? 'KNOCKED OUT'
          : s.finishTimeSec
            ? formatRaceTime(s.finishTimeSec)
            : `${s.topSpeedKmh} km/h`;
        const ptsHtml =
          s.pointsAwarded > 0
            ? `<span class="st-pts mono">+${s.pointsAwarded}</span>`
            : '';
        return `
          <div class="standing-row ${s.isPlayer ? 'is-player' : ''} ${s.eliminated ? 'is-ko' : ''}">
            <span class="st-pos">${formatOrdinal(idx + 1)}</span>
            <span class="st-swatch" style="background:${s.swatch}"></span>
            <span class="st-name">${s.driverName}${s.isPlayer ? ' (You)' : ''} <small>${s.name}</small></span>
            <span class="st-right">${ptsHtml}<span class="st-time mono">${timeStr}</span></span>
          </div>
        `;
      })
      .join('');
  }
}
