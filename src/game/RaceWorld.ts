import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { RaceAudio } from './audio';
import {
  buildCarVisual,
  CarVisual,
  disposeCarVisual,
  isCarModelLoaded,
  preloadCarModelAsset,
  updateCarVisual,
} from './carLoader';
import { PooledRaceParticles } from './particles';
import { getNextAdaptiveFpsEma, getNextAdaptiveRenderScale } from './performance';
import {
  AI_PERSONALITIES,
  applyCoinBundleExchange,
  applyDiamondPackPurchase,
  applyWallBounce,
  calculateRaceRewards,
  CAR_IDS,
  CAR_VARIANTS,
  claimDailyBonus,
  clamp,
  clampDt,
  computeAiControl,
  computeGearAndRpm,
  createCarState,
  DIFFICULTY_SPECS,
  driveCar,
  findEliminationCandidate,
  formatOrdinal,
  formatRaceTime,
  getChunkSize,
  getModPrice,
  getPlayerPosition,
  getStandings,
  getUpcomingTurn,
  getVisibleChunkIndices,
  getWeatherPhysics,
  isInSlipstream,
  isWrongWay,
  locateOnTrack,
  NCH,
  placeCar,
  RACE_MODES,
  recoverCar,
  resolveCollision,
} from './rules';
import {
  awardChampionshipPoints,
  CHAMPIONSHIP_POINTS,
  createFreshChampionship,
  DEFAULT_CUSTOMIZATION,
  getCarCustomization,
  getDriftChallengeRank,
  loadProfile,
  parseProfileImport,
  sanitizePlateText,
  saveProfile,
  serializeProfileExport,
} from './storage';
import {
  createRaceTextures,
  paintGantryLights,
  RaceTextures,
} from './textures';
import { getTrackDefinition } from './tracks';
import {
  AudioSettings,
  BodyState,
  CameraMode,
  CarCustomization,
  CarState,
  CarVariantId,
  CoinBundle,
  ControlInput,
  DiamondPack,
  Difficulty,
  GameMode,
  GarageCamAngle,
  GraphicsSettings,
  HudSnapshot,
  MissionItem,
  PlayerProfile,
  QualityPreset,
  RaceModeId,
  RaceRewardSummary,
  TimeOfDay,
  TrackDefinition,
  TrackId,
  WeatherType,
} from './types';

const SKID_MAX = 150;
const DRIFT_DURATION_SEC = 90;
const ELIM_INTERVAL_SEC = 25;

const CinemaGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uSpeed: { value: 0.0 },
    uVignette: { value: 0.34 },
    uSaturation: { value: 1.14 },
    uContrast: { value: 1.08 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uSpeed;
    uniform float uVignette;
    uniform float uSaturation;
    uniform float uContrast;
    varying vec2 vUv;

    void main() {
      vec2 centered = vUv - 0.5;
      float r2 = dot(centered, centered);

      // Subtle high-speed optical chromatic dispersion at outer screen edges
      float ca = (0.0008 + uSpeed * 0.0042) * r2;
      vec2 dir = centered * ca;
      float red = texture2D(tDiffuse, vUv + dir).r;
      float green = texture2D(tDiffuse, vUv).g;
      float blue = texture2D(tDiffuse, vUv - dir).b;
      vec3 col = vec3(red, green, blue);

      // Filmic automotive contrast & richness
      col = (col - 0.5) * uContrast + 0.5;
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);

      // Smooth optical lens vignette
      float vig = smoothstep(0.95, 0.22, r2 * (1.25 + uSpeed * 0.35));
      col *= mix(1.0 - uVignette, 1.0, vig);

      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }
  `,
};

function detectSoftwareGl(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const name = dbg
      ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '')
      : String(gl.getParameter(gl.RENDERER) || '');
    return /SwiftShader|llvmpipe|Softpipe|Software Rasterizer|ANGLE.*SwiftShader/i.test(
      name
    );
  } catch {
    return false;
  }
}

function makeCityWindowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const g = c.getContext('2d')!;
  const bg = g.createLinearGradient(0, 0, 0, 512);
  bg.addColorStop(0, '#0a1224');
  bg.addColorStop(1, '#141e36');
  g.fillStyle = bg;
  g.fillRect(0, 0, 256, 512);

  // Sleek dark architectural mullions
  g.fillStyle = '#070b14';
  for (let x = 0; x < 256; x += 32) {
    g.fillRect(x, 0, 3, 512);
  }

  let seed = 1337;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let y = 10; y < 502; y += 16) {
    const floorBand = rnd();
    for (let x = 7; x < 246; x += 20) {
      const lit = rnd();
      if (lit > 0.3 || floorBand > 0.88) {
        g.fillStyle =
          lit > 0.9
            ? '#22e2ff'
            : lit > 0.8
              ? '#ff5ea8'
              : lit > 0.58
                ? '#ffd185'
                : '#dbeafe';
        g.fillRect(x, y, 13, 9);
      } else {
        g.fillStyle = '#19263d';
        g.fillRect(x, y, 13, 9);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export class RaceWorld {
  private container: HTMLElement;
  private minimapCanvas: HTMLCanvasElement;
  private minimapCtx: CanvasRenderingContext2D | null;
  private onHudUpdate: (snap: HudSnapshot) => void;

  private renderer: THREE.WebGLRenderer;
  private isSoftwareGl: boolean;
  private menuRenderTimer: number | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: RaceTextures;
  private cityWindowTex: THREE.CanvasTexture;
  private audio = new RaceAudio();
  private particles = new PooledRaceParticles();

  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;

  private skyMat: THREE.ShaderMaterial;
  private sunDiscMat: THREE.MeshBasicMaterial;
  private sunHaloMat: THREE.SpriteMaterial;
  private sunDiscMesh: THREE.Mesh;
  private sunHaloSprite: THREE.Sprite;
  private mountainCyl: THREE.Mesh;
  private mountainCylMat: THREE.MeshBasicMaterial;
  private skylineCyl: THREE.Mesh;
  private skylineCylMat: THREE.MeshBasicMaterial;
  private grassMesh: THREE.Mesh;
  private grassMat: THREE.MeshStandardMaterial;
  private oceanMesh: THREE.Mesh;
  private blimpGroup: THREE.Group;

  // Shared physical road material so weather wetness & MAX clearcoat update all chunks dynamically
  private roadMat: THREE.MeshPhysicalMaterial;

  // MAX Cinema Post-Processing Stack & Dynamic Car Lights
  private composer: EffectComposer | null = null;
  private composerTarget: THREE.WebGLRenderTarget | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private cinemaPass: ShaderPass | null = null;
  private isMobileGpu = false;
  private qualityPixelRatio = 1;
  private adaptiveRenderScale = 1;
  private adaptiveFpsEma = 60;
  private adaptiveSampleSec = 0;
  private adaptiveCooldownSec = 0;
  private resizeRafId: number | null = null;
  private pausedFromMode: 'race' | 'count' = 'race';
  private contextLost = false;
  private maxHeadlightL: THREE.SpotLight;
  private maxHeadlightR: THREE.SpotLight;
  private maxHeadlightTargetL: THREE.Object3D;
  private maxHeadlightTargetR: THREE.Object3D;
  private maxNitroLight: THREE.PointLight;
  private maxBrakeLight: THREE.PointLight;
  private studioGroup = new THREE.Group();
  private studioKeyLight: THREE.SpotLight;
  private studioRimLight: THREE.PointLight;
  private studioSoftboxTop: THREE.RectAreaLight | null = null;
  private sunBaseDir = new THREE.Vector3(160, 220, 120);

  private pmrem: THREE.PMREMGenerator | null = null;
  private envRtDay: THREE.WebGLRenderTarget | null = null;
  private envRtSunset: THREE.WebGLRenderTarget | null = null;
  private envRtNight: THREE.WebGLRenderTarget | null = null;
  private envTexDay: THREE.Texture | null = null;
  private envTexSunset: THREE.Texture | null = null;
  private envTexNight: THREE.Texture | null = null;

  private trackGroup = new THREE.Group();
  private carsGroup = new THREE.Group();
  private trackChunkGroups: (THREE.Group | null)[] = new Array(NCH).fill(null);
  private lastVisibleCenterChunk = -1;
  private activeChunkCount = 0;

  // 3D On-Track Collectible Golden Coins (single-draw-call InstancedMesh)
  private coinMesh: THREE.InstancedMesh | null = null;
  private trackCoins: Array<{
    idx: number;
    chunk: number;
    x: number;
    z: number;
    collected: boolean;
  }> = [];
  private raceCoinsCollected = 0;
  private prevRacePos = 1;
  private overtakeCooldown = 0;
  private speedTrapPassed: [boolean, boolean] = [false, false];
  private lastReward: RaceRewardSummary | null = null;
  private prevPlayerNitro = false;

  // Dynamic single-mesh skid buffer
  private skidPositions = new Float32Array(SKID_MAX * 4 * 3);
  private skidColors = new Float32Array(SKID_MAX * 4 * 3);
  private skidGeo: THREE.BufferGeometry;
  private skidHead = 0;

  // Persistent player profile & live state
  private profile: PlayerProfile;
  private activeTrackDef: TrackDefinition;

  private mode: GameMode = 'menu';
  private cameraMode: CameraMode = 0;
  private loadingProgress = 0;
  private loadingStage = 'Staging the circuit…';
  private raceLoadToken = 0;

  private cars: CarState[] = [];
  private visuals: CarVisual[] = [];
  private showroomVis: CarVisual | null = null;
  private showroomLoadToken = 0;
  private playerIndex = 0;
  private carEntryIds: string[] = [];

  private raceTimeSec = 0;
  private modeTimeRemainingSec = 0;
  private countdownSec = 3.2;
  private lastCountdownBeep = 4;
  private prevGantryLit = -1;
  private shakeTrauma = 0;
  private bannerText = '';
  private bannerTone: 'info' | 'best' | 'boost' | 'warn' = 'info';
  private bannerTimer = 0;
  private prevPlayerGear = 1;
  private prevPlayerThrottle = 0;
  private prevDriftBoost = false;
  private revFlashTimer = 0;
  private speedStreakClock = 0;
  private resultHeadline = '';
  private resultSubline = '';
  private lastPointsAwarded: number[] = [];

  // Camera smoothing & interactive showroom drag state
  private camX = 0;
  private camY = 5;
  private camZ = -10;
  private lookX = 0;
  private lookY = 1.5;
  private lookZ = 0;
  private showroomAngle = 0.88;
  private garageCamAngle: GarageCamAngle = 'auto';
  private garageCamTargetAngle = 0.88;
  private garageCamRadius = 8.2;
  private garageCamHeight = 2.08;
  private garageCamLookY = 0.74;
  private garageCamSideBias = 1.24;
  private isDraggingShowroom = false;
  private dragStartX = 0;
  private dragStartAngle = 0.88;

  // Launch Control state during 3-2-1 countdown
  private launchRpmRatio = 0.16;
  private launchZoneActive = false;

  // Controls
  private keys: Record<string, boolean> = {};
  private touchState: ControlInput = { st: 0, th: 0, br: 0, hb: 0, nt: 0 };

  // Loop & timing
  private rafId: number | null = null;
  private paceTimer: number | null = null;
  private prevMs = 0;
  private accumSec = 0;
  private totalClockSec = 0;
  private disposed = false;
  private pageHidden = document.hidden;

  // Zero-GC scratch objects
  private tmpMat = new THREE.Matrix4();
  private tmpPos = new THREE.Vector3();
  private tmpQuat = new THREE.Quaternion();
  private tmpScale = new THREE.Vector3();
  private tmpEuler = new THREE.Euler();
  private tmpColor = new THREE.Color();

  constructor(
    container: HTMLElement,
    minimapCanvas: HTMLCanvasElement,
    onHudUpdate: (snap: HudSnapshot) => void
  ) {
    this.container = container;
    this.minimapCanvas = minimapCanvas;
    this.minimapCtx = minimapCanvas.getContext('2d');
    this.onHudUpdate = onHudUpdate;

    this.profile = loadProfile();
    this.activeTrackDef = getTrackDefinition(this.profile.selectedTrack);
    this.audio.applySettings(this.profile.audio);

    const w = container.clientWidth || window.innerWidth || 1280;
    const h = container.clientHeight || window.innerHeight || 720;

    this.renderer = new THREE.WebGLRenderer({
      // Mobile MSAA can multiply render-target bandwidth; reserve hardware AA for desktop.
      // The MAX post stack already provides a softer cinematic presentation.
      antialias: !(/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '')) ,
      powerPreference: 'high-performance',
      stencil: false,
      depth: true,
    });
    this.isSoftwareGl = detectSoftwareGl(this.renderer);
    const hasCoarsePointer =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(hover: none) and (pointer: coarse)').matches;
    const isTouchTablet = (navigator.maxTouchPoints || 0) > 1 && window.innerWidth < 1200;
    this.isMobileGpu =
      !this.isSoftwareGl &&
      (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') ||
        hasCoarsePointer ||
        isTouchTablet);

    const initPr = this.isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, this.isMobileGpu ? 1.5 : 1.75);
    this.renderer.setPixelRatio(initPr);
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.94;
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.addEventListener(
      'webglcontextlost',
      this.handleContextLost,
      false
    );
    this.renderer.domElement.addEventListener(
      'webglcontextrestored',
      this.handleContextRestored,
      false
    );

    const maxAniso = this.isSoftwareGl
      ? 1
      : Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.textures = createRaceTextures(maxAniso, () => {
      if (!this.disposed && this.isSoftwareGl && this.mode === 'menu') {
        this.renderMenuOnce();
      }
    });
    this.cityWindowTex = makeCityWindowTexture();

    this.roadMat = new THREE.MeshPhysicalMaterial({
      map: this.textures.asphalt,
      bumpMap: this.textures.asphaltBump,
      bumpScale: 0.06,
      roughnessMap: this.textures.asphaltRough,
      roughness: 0.86,
      metalness: 0.06,
      clearcoat: 0.0,
      clearcoatRoughness: 0.35,
      reflectivity: 0.85,
      envMapIntensity: 0.65,
      side: THREE.DoubleSide,
    });

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xb5d6f5, 320, 1850);

    this.camera = new THREE.PerspectiveCamera(62, w / h, 0.35, 3600);
    this.camera.position.set(0, 3.6, -8);

    this.hemiLight = new THREE.HemisphereLight(0xdaf0ff, 0x3b4d2b, 0.95);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff5e4, 2.55);
    this.sunLight.position.set(160, 220, 120);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1536, 1536);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 420;
    const d = 115;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.fillLight = new THREE.DirectionalLight(0x7cb8ff, 0.65);
    this.fillLight.position.set(-140, 80, -160);
    this.scene.add(this.fillLight);

    // Real dynamic MAX-mode headlights, nitro plasma & brake bounce lights
    this.maxHeadlightL = new THREE.SpotLight(0xeef6ff, 0, 75, 0.46, 0.78, 1.65);
    this.maxHeadlightR = new THREE.SpotLight(0xeef6ff, 0, 75, 0.46, 0.78, 1.65);
    this.maxHeadlightTargetL = new THREE.Object3D();
    this.maxHeadlightTargetR = new THREE.Object3D();
    this.maxNitroLight = new THREE.PointLight(0x22d3ee, 0, 14, 1.8);
    this.maxBrakeLight = new THREE.PointLight(0xff2436, 0, 10, 1.8);
    this.maxHeadlightL.target = this.maxHeadlightTargetL;
    this.maxHeadlightR.target = this.maxHeadlightTargetR;
    this.scene.add(
      this.maxHeadlightL,
      this.maxHeadlightR,
      this.maxHeadlightTargetL,
      this.maxHeadlightTargetR,
      this.maxNitroLight,
      this.maxBrakeLight
    );

    // God-Quality 3-Point Automotive Studio + Hardware-GPU Softbox Showroom Lighting Rig
    this.studioKeyLight = new THREE.SpotLight(0xfff5e6, 28, 22, 0.72, 0.65, 1.5);
    this.studioKeyLight.position.set(4.5, 5.2, 4.8);
    const studioTarget = new THREE.Object3D();
    studioTarget.position.set(0, 0.65, 0);
    this.studioKeyLight.target = studioTarget;
    this.studioRimLight = new THREE.PointLight(0x5ee0ff, 14, 15, 1.6);
    this.studioRimLight.position.set(-4.2, 2.2, -4.4);
    this.studioGroup.add(this.studioKeyLight, studioTarget, this.studioRimLight);

    if (!this.isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      this.studioSoftboxTop = new THREE.RectAreaLight(0xf8fbff, 3.8, 5.6, 2.4);
      this.studioSoftboxTop.position.set(0, 3.85, 0.2);
      this.studioSoftboxTop.lookAt(0, 0.5, 0.2);
      this.studioGroup.add(this.studioSoftboxTop);
    }
    this.scene.add(this.studioGroup);

    // PMREM generator is used lazily per time-of-day (and EffectComposer lazily only in MAX mode)
    this.pmrem = new THREE.PMREMGenerator(this.renderer);

    // Dynamic Sky Shader Dome with Sun/Moon Bloom, Weather Cloud Density & Pinpoint Starfield
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: {
        uTop: { value: new THREE.Color(0x286bc8) },
        uMid: { value: new THREE.Color(0x7dbdf2) },
        uHor: { value: new THREE.Color(0xd2e7f8) },
        uSunDir: { value: new THREE.Vector3(0.45, 0.55, 0.4).normalize() },
        uSunCol: { value: new THREE.Color(0xfff6dc) },
        uCloudCol: { value: new THREE.Color(0xffffff) },
        uTime: { value: 0 },
        uShowClouds: { value: this.isSoftwareGl ? 0.0 : 1.0 },
        uCloudDensity: { value: 0.45 },
        uStarIntensity: { value: 0.0 },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTop, uMid, uHor, uSunDir, uSunCol, uCloudCol;
        uniform float uTime, uShowClouds, uCloudDensity, uStarIntensity;
        varying vec3 vWorldDir;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, 0.0001, 1.0);
          vec3 col = mix(uHor, uMid, pow(h, 0.48));
          col = mix(col, uTop, pow(h, 1.15));

          if (uShowClouds > 0.5 && dir.y > 0.03) {
            vec2 uv = dir.xz / (dir.y + 0.22) * 1.45 + vec2(uTime * 0.014, uTime * 0.005);
            float n = noise(uv * 2.2) * 0.6 + noise(uv * 4.7 + 3.1) * 0.4;
            float thresh = mix(0.58, 0.30, uCloudDensity);
            float cloudMask = smoothstep(thresh, thresh + 0.30, n) * smoothstep(0.03, 0.24, dir.y) * (1.0 - smoothstep(0.62, 0.96, dir.y));
            col = mix(col, uCloudCol, cloudMask * mix(0.45, 0.85, uCloudDensity));
          }

          if (uStarIntensity > 0.01 && dir.y > 0.06) {
            vec2 skyCoord = vec2(atan(dir.z, dir.x) * 68.0, asin(clamp(dir.y, -1.0, 1.0)) * 136.0);
            vec2 cell = floor(skyCoord);
            vec2 f = fract(skyCoord);
            float st = hash(cell);
            if (st > 0.968) {
              vec2 jitter = vec2(hash(cell + 17.3), hash(cell + 41.9)) * 0.52 + 0.24;
              float dist = length(f - jitter);
              float radius = mix(0.055, 0.11, fract(st * 137.0));
              float point = smoothstep(radius, radius * 0.15, dist);
              float twinkle = 0.68 + 0.32 * sin(uTime * 2.4 + st * 120.0);
              vec3 starCol = mix(vec3(0.84, 0.91, 1.0), vec3(1.0, 0.95, 0.86), fract(st * 53.0));
              col += starCol * point * twinkle * uStarIntensity * smoothstep(0.06, 0.28, dir.y);
            }
          }

          float sd = max(0.0001, dot(dir, normalize(uSunDir)));
          float sunFade = 1.0 - uCloudDensity * 0.65;
          col += uSunCol * pow(sd, 10.0) * 0.34 * sunFade;
          col += uSunCol * pow(sd, 96.0) * 0.65 * sunFade;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
      side: THREE.BackSide,
      depthWrite: false,
    });
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(2600, 32, 20), this.skyMat));

    this.sunDiscMat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
    this.sunDiscMesh = new THREE.Mesh(new THREE.CircleGeometry(42, 24), this.sunDiscMat);
    this.scene.add(this.sunDiscMesh);

    this.sunHaloMat = new THREE.SpriteMaterial({
      map: this.textures.nitroGlow,
      color: 0xffe4b5,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.sunHaloSprite = new THREE.Sprite(this.sunHaloMat);
    this.sunHaloSprite.scale.set(280, 280, 1);
    this.scene.add(this.sunHaloSprite);

    this.mountainCylMat = new THREE.MeshBasicMaterial({
      map: this.textures.mountainDay,
      transparent: true,
      alphaTest: 0.04,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.mountainCyl = new THREE.Mesh(
      new THREE.CylinderGeometry(1650, 1650, 480, 72, 1, true),
      this.mountainCylMat
    );
    this.mountainCyl.position.set(150, 212, 160);
    this.scene.add(this.mountainCyl);

    this.skylineCylMat = new THREE.MeshBasicMaterial({
      map: this.textures.farSkyline,
      transparent: true,
      alphaTest: 0.08,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      opacity: 0.85,
      color: 0xe8f0fa,
    });
    this.skylineCyl = new THREE.Mesh(
      new THREE.CylinderGeometry(1180, 1180, 130, 72, 1, true),
      this.skylineCylMat
    );
    this.skylineCyl.position.set(150, 48, 160);
    this.scene.add(this.skylineCyl);

    this.grassMat = new THREE.MeshStandardMaterial({
      map: this.textures.grass,
      roughness: 0.92,
      metalness: 0.02,
    });
    this.grassMesh = new THREE.Mesh(new THREE.PlaneGeometry(4600, 4600), this.grassMat);
    this.grassMesh.rotation.x = -Math.PI * 0.5;
    this.grassMesh.position.y = -0.05;
    this.grassMesh.receiveShadow = !this.isSoftwareGl;
    this.scene.add(this.grassMesh);

    // Coastal shimmering ocean plane (shown on Coastal Highway Circuit)
    this.oceanMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(4800, 2200),
      new THREE.MeshStandardMaterial({
        color: 0x0b5ea8,
        roughness: 0.16,
        metalness: 0.45,
        envMapIntensity: 1.2,
      })
    );
    this.oceanMesh.rotation.x = -Math.PI * 0.5;
    this.oceanMesh.position.set(200, -0.01, -1180);
    this.oceanMesh.visible = false;
    this.scene.add(this.oceanMesh);

    this.blimpGroup = this.buildSkyBlimp();
    this.scene.add(this.blimpGroup);

    // Skid mark buffer mesh
    const skidIdx: number[] = [];
    for (let i = 0; i < SKID_MAX; i++) {
      const a = i * 4;
      skidIdx.push(a, a + 1, a + 2, a, a + 2, a + 3);
    }
    this.skidGeo = new THREE.BufferGeometry();
    this.skidGeo.setAttribute('position', new THREE.BufferAttribute(this.skidPositions, 3));
    this.skidGeo.setAttribute('color', new THREE.BufferAttribute(this.skidColors, 3));
    this.skidGeo.setIndex(skidIdx);
    const skidMesh = new THREE.Mesh(
      this.skidGeo,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    skidMesh.frustumCulled = false;
    skidMesh.renderOrder = 3;
    this.scene.add(skidMesh);

    this.scene.add(this.trackGroup);
    this.scene.add(this.carsGroup);
    this.scene.add(this.particles.group);

    // Initialize current track + showroom + quality + atmosphere (after all meshes/lights exist)
    this.rebuildTrackWorld();
    this.rebuildShowroomCar();
    this.applyQualitySettings(this.profile.graphics.quality);
    this.applyAtmosphere();

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleResize);
    window.visualViewport?.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    this.renderer.domElement.addEventListener('pointerdown', this.handleCanvasPointerDown);
    window.addEventListener('pointermove', this.handleCanvasPointerMove);
    window.addEventListener('pointerup', this.handleCanvasPointerUp);

    this.prevMs = performance.now();
    this.emitHud();
    this.scheduleNextFrame();
  }

  private supportsHalfFloatRenderTarget(): boolean {
    try {
      const gl = this.renderer.getContext();
      if (!gl || gl.isContextLost()) return false;
      const hasExt = Boolean(
        gl.getExtension('EXT_color_buffer_float') ||
          gl.getExtension('EXT_color_buffer_half_float')
      );
      if (!hasExt) return false;

      // Actually verify a tiny HalfFloat FBO is FRAMEBUFFER_COMPLETE on this GPU driver
      const isWebGL2 = this.renderer.capabilities.isWebGL2;
      const tex = gl.createTexture();
      const fb = gl.createFramebuffer();
      if (!tex || !fb) return false;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      if (isWebGL2) {
        const gl2 = gl as WebGL2RenderingContext;
        gl2.texImage2D(
          gl2.TEXTURE_2D,
          0,
          gl2.RGBA16F,
          4,
          4,
          0,
          gl2.RGBA,
          gl2.HALF_FLOAT,
          null
        );
      } else {
        const halfExt = gl.getExtension('OES_texture_half_float');
        if (!halfExt) {
          gl.deleteTexture(tex);
          gl.deleteFramebuffer(fb);
          return false;
        }
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          4,
          4,
          0,
          gl.RGBA,
          halfExt.HALF_FLOAT_OES,
          null
        );
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        tex,
        0
      );
      const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.deleteFramebuffer(fb);
      gl.deleteTexture(tex);
      return status === gl.FRAMEBUFFER_COMPLETE;
    } catch {
      return false;
    }
  }

  private ensureComposer(targetPr: number) {
    if (this.contextLost || this.renderer.getContext().isContextLost()) return;
    const w = this.container.clientWidth || window.innerWidth || 1280;
    const h = this.container.clientHeight || window.innerHeight || 720;
    const bloomW = Math.max(256, Math.round(w * 0.5));
    const bloomH = Math.max(144, Math.round(h * 0.5));

    if (!this.composer) {
      try {
        const isWebGL2 = this.renderer.capabilities.isWebGL2;
        const canHalfFloat = this.supportsHalfFloatRenderTarget();
        const samples =
          !this.isSoftwareGl && !this.isMobileGpu && isWebGL2 ? 4 : 0;
        this.composerTarget = new THREE.WebGLRenderTarget(
          Math.max(1, Math.round(w * targetPr)),
          Math.max(1, Math.round(h * targetPr)),
          {
            type: canHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
            samples,
          }
        );
        this.composer = new EffectComposer(this.renderer, this.composerTarget);
        this.composer.addPass(new RenderPass(this.scene, this.camera));
        if (canHalfFloat) {
          this.bloomPass = new UnrealBloomPass(
            new THREE.Vector2(bloomW, bloomH),
            0.22,
            0.36,
            0.98
          );
          this.composer.addPass(this.bloomPass);
        } else {
          this.bloomPass = null;
        }
        this.cinemaPass = new ShaderPass(CinemaGradeShader);
        this.composer.addPass(this.cinemaPass);
        this.composer.addPass(new OutputPass());
      } catch {
        this.disposeComposer();
        return;
      }
    }

    this.composer.setPixelRatio(targetPr);
    this.composer.setSize(w, h);
    this.bloomPass?.resolution.set(bloomW, bloomH);
  }

  private disposeComposer() {
    if (this.bloomPass) {
      this.bloomPass.dispose();
      this.bloomPass = null;
    }
    this.cinemaPass = null;
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
    }
    if (this.composerTarget) {
      this.composerTarget.dispose();
      this.composerTarget = null;
    }
  }

  private applyQualitySettings(quality: QualityPreset) {
    if (this.contextLost || this.renderer.getContext().isContextLost()) return;
    const isMax = quality === 'max';

    if (this.isSoftwareGl && !isMax) {
      this.disposeComposer();
      this.qualityPixelRatio = 1;
      this.adaptiveRenderScale = 1;
      this.adaptiveFpsEma = 60;
      this.adaptiveSampleSec = 0;
      this.adaptiveCooldownSec = 0;
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      if (this.skyMat) this.skyMat.uniforms.uShowClouds.value = 0.0;
      return;
    }

    const dprCap =
      quality === 'low'
        ? 1
        : quality === 'medium'
          ? 1.25
          : quality === 'high'
            ? this.isMobileGpu
              ? 1.4
              : 1.65
            : quality === 'ultra'
              ? this.isMobileGpu
                ? 1.55
                : 1.85
              : this.isMobileGpu
                ? 1.75
                : 2.0;
    const targetPr = this.isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, dprCap);
    this.qualityPixelRatio = targetPr;
    this.adaptiveRenderScale = 1;
    this.adaptiveFpsEma = 60;
    this.adaptiveSampleSec = 0;
    this.adaptiveCooldownSec = 0;
    this.renderer.setPixelRatio(targetPr);
    this.renderer.shadowMap.enabled = quality !== 'low';
    // PCFSoft is noticeably more expensive on mobile tile-based GPUs.
    this.renderer.shadowMap.type =
      !this.isMobileGpu && (quality === 'high' || quality === 'ultra' || quality === 'max')
        ? THREE.PCFSoftShadowMap
        : THREE.PCFShadowMap;

    if (this.sunLight) {
      this.sunLight.castShadow = quality !== 'low';
      const maxTex = this.renderer.capabilities.maxTextureSize || 4096;
      const wantMap = isMax
        ? this.isSoftwareGl
          ? 512
          : this.isMobileGpu
            ? Math.min(2048, maxTex)
            : Math.min(4096, maxTex)
        : quality === 'ultra'
          ? this.isMobileGpu
            ? 1024
            : 2048
          : this.isMobileGpu
            ? 768
            : 1024;
      if (this.sunLight.shadow.mapSize.x !== wantMap) {
        this.sunLight.shadow.mapSize.set(wantMap, wantMap);
        if (this.sunLight.shadow.map) {
          this.sunLight.shadow.map.dispose();
          this.sunLight.shadow.map = null;
        }
      }
      const frustum = isMax ? (this.isMobileGpu ? 58 : 72) : 115;
      this.sunLight.shadow.camera.left = -frustum;
      this.sunLight.shadow.camera.right = frustum;
      this.sunLight.shadow.camera.top = frustum;
      this.sunLight.shadow.camera.bottom = -frustum;
      this.sunLight.shadow.camera.updateProjectionMatrix();
    }

    if (this.grassMesh) {
      this.grassMesh.receiveShadow = quality !== 'low';
    }
    if (this.skyMat) {
      this.skyMat.uniforms.uShowClouds.value =
        isMax || !this.isSoftwareGl ? 1.0 : 0.0;
    }

    if (isMax) {
      this.ensureComposer(targetPr);
    } else {
      this.disposeComposer();
    }

    // Apply boosted full-anisotropy texture sampling in MAX mode
    if (this.textures) {
      const aniso = isMax
        ? Math.min(16, this.renderer.capabilities.getMaxAnisotropy() || 8)
        : this.isSoftwareGl
          ? 1
          : Math.min(8, this.renderer.capabilities.getMaxAnisotropy() || 4);
      this.textures.asphalt.anisotropy = aniso;
      this.textures.grass.anisotropy = aniso;
      this.textures.barrier.anisotropy = aniso;
      this.textures.mountainDay.anisotropy = aniso;
      this.textures.mountainSunset.anisotropy = aniso;
      this.textures.citySkyline.anisotropy = aniso;
      this.textures.coastalHorizon.anisotropy = aniso;
      this.textures.desertCanyon.anisotropy = aniso;
      this.textures.gpStadium.anisotropy = aniso;
    }
  }

  private getRainQualityScale(): number {
    const q = this.profile.graphics.quality;
    const presetScale = this.isSoftwareGl
      ? 0.45
      : q === 'low'
        ? 0.35
        : q === 'medium'
          ? 0.65
          : q === 'high'
            ? 0.85
            : 1.0;
    return presetScale * Math.max(0.5, this.adaptiveRenderScale);
  }

  private getEnvMap(tod: TimeOfDay): THREE.Texture | null {
    if (this.contextLost || !this.supportsHalfFloatRenderTarget()) {
      return null;
    }
    if (tod === 'day' && this.envTexDay) return this.envTexDay;
    if (tod === 'sunset' && this.envTexSunset) return this.envTexSunset;
    if (tod === 'night' && this.envTexNight) return this.envTexNight;

    const palette =
      tod === 'night'
        ? { top: '#0b1530', mid: '#243b66', bot: '#111722', sun: '#d8ecff', accent: '#60a5fa' }
        : tod === 'sunset'
          ? { top: '#2c2f60', mid: '#ffae73', bot: '#4b3830', sun: '#ffe4bd', accent: '#ff8a47' }
          : { top: '#3a82e0', mid: '#e8f4ff', bot: '#566452', sun: '#ffffff', accent: '#dbeafe' };

    // Procedural equirectangular studio + sky reflection map (zero extra custom WebGL shaders)
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const grad = ctx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0.0, palette.top);
    grad.addColorStop(0.46, palette.mid);
    grad.addColorStop(0.54, palette.mid);
    grad.addColorStop(1.0, palette.bot);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 128);

    // Overhead automotive studio reflection ribbons for crisp car-paint specular highlights
    ctx.fillStyle = palette.sun;
    ctx.globalAlpha = tod === 'night' ? 0.72 : 0.92;
    ctx.fillRect(28, 16, 86, 10);
    ctx.fillRect(148, 22, 74, 8);
    ctx.fillStyle = palette.accent;
    ctx.globalAlpha = 0.55;
    ctx.fillRect(0, 56, 256, 6);
    ctx.globalAlpha = 1.0;

    const eqTex = new THREE.CanvasTexture(canvas);
    eqTex.mapping = THREE.EquirectangularReflectionMapping;
    eqTex.colorSpace = THREE.SRGBColorSpace;

    try {
      if (!this.pmrem) {
        this.pmrem = new THREE.PMREMGenerator(this.renderer);
      }
      const rt = this.pmrem.fromEquirectangular(eqTex);
      eqTex.dispose();
      if (tod === 'day') {
        this.envRtDay?.dispose();
        this.envRtDay = rt;
        this.envTexDay = rt.texture;
        return this.envTexDay;
      }
      if (tod === 'sunset') {
        this.envRtSunset?.dispose();
        this.envRtSunset = rt;
        this.envTexSunset = rt.texture;
        return this.envTexSunset;
      }
      this.envRtNight?.dispose();
      this.envRtNight = rt;
      this.envTexNight = rt.texture;
      return this.envTexNight;
    } catch {
      eqTex.dispose();
      return null;
    }
  }

  private buildSkyBlimp(): THREE.Group {
    const blimp = new THREE.Group();
    const hull = new THREE.Mesh(
      new THREE.SphereGeometry(14, 20, 14),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35, metalness: 0.25 })
    );
    hull.scale.set(1, 0.72, 2.75);
    blimp.add(hull);

    const stripe = new THREE.Mesh(
      new THREE.CylinderGeometry(11.4, 11.4, 8, 20, 1, true),
      new THREE.MeshStandardMaterial({ color: 0xff6d1f, roughness: 0.4, metalness: 0.3 })
    );
    stripe.rotation.x = Math.PI * 0.5;
    blimp.add(stripe);

    const gondola = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 2.4, 8.5),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 })
    );
    gondola.position.y = -10.8;
    blimp.add(gondola);

    const finGeo = new THREE.BoxGeometry(0.4, 7.5, 9);
    const finMat = new THREE.MeshStandardMaterial({ color: 0xff6d1f, roughness: 0.4 });
    const vFin = new THREE.Mesh(finGeo, finMat);
    vFin.position.set(0, 7, -30);
    blimp.add(vFin);
    const hFin = new THREE.Mesh(finGeo, finMat);
    hFin.rotation.z = Math.PI * 0.5;
    hFin.position.set(0, 0, -30);
    blimp.add(hFin);

    blimp.position.set(150, 145, 160);
    return blimp;
  }

  private clearTrackMeshes() {
    while (this.trackGroup.children.length > 0) {
      const child = this.trackGroup.children[0];
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (m.material && m.material !== this.roadMat) {
            if (Array.isArray(m.material)) {
              m.material.forEach((mat) => mat.dispose());
            } else {
              m.material.dispose();
            }
          }
        }
      });
      this.trackGroup.remove(child);
    }
    this.trackChunkGroups = new Array(NCH).fill(null);
    this.lastVisibleCenterChunk = -1;
    this.activeChunkCount = 0;
  }

  private disposeTrackCoins() {
    if (this.coinMesh) {
      this.scene.remove(this.coinMesh);
      this.coinMesh.geometry.dispose();
      (this.coinMesh.material as THREE.Material).dispose();
      this.coinMesh = null;
    }
    this.trackCoins = [];
  }

  private rebuildTrackCoins() {
    this.disposeTrackCoins();
    const track = this.activeTrackDef.data;
    const chunkSize = getChunkSize(track);
    const totalCoins = 28;
    const step = Math.max(12, Math.floor(track.N / totalCoins));
    const coins: Array<{
      idx: number;
      chunk: number;
      x: number;
      z: number;
      collected: boolean;
    }> = [];

    for (let k = 0; k < totalCoins; k++) {
      const idx = (14 + k * step) % track.N;
      if (idx < 10 || idx > track.N - 10) continue;
      const lat = Math.sin(k * 1.45) * (track.halfWidth * 0.44);
      const x = track.x[idx] + track.nx[idx] * lat;
      const z = track.z[idx] + track.nz[idx] * lat;
      const chunk = Math.floor(idx / chunkSize) % NCH;
      coins.push({ idx, chunk, x, z, collected: false });
    }
    this.trackCoins = coins;
    if (coins.length === 0) return;

    const geo = new THREE.CylinderGeometry(0.68, 0.68, 0.16, 16);
    geo.rotateZ(Math.PI * 0.5);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xd97706,
      emissiveIntensity: 0.78,
      metalness: 0.92,
      roughness: 0.16,
    });
    const inst = new THREE.InstancedMesh(geo, mat, coins.length);
    inst.frustumCulled = false;
    inst.visible = false;
    this.coinMesh = inst;
    this.scene.add(inst);
  }

  private resetTrackCoinsForLap() {
    for (let i = 0; i < this.trackCoins.length; i++) {
      this.trackCoins[i].collected = false;
    }
  }

  private updateTrackCoins(pCar: CarState | null) {
    if (!this.coinMesh) return;
    if (this.mode === 'menu' || this.mode === 'done') {
      this.coinMesh.visible = false;
      return;
    }
    this.coinMesh.visible = true;
    const centerChunk =
      this.lastVisibleCenterChunk >= 0 ? this.lastVisibleCenterChunk : 0;
    const visibleChunks = getVisibleChunkIndices(centerChunk, NCH, 3, 1);

    for (let i = 0; i < this.trackCoins.length; i++) {
      const coin = this.trackCoins[i];
      if (!coin.collected && pCar && this.mode === 'race') {
        const dx = pCar.x - coin.x;
        const dz = pCar.z - coin.z;
        if (dx * dx + dz * dz < 8.4) {
          coin.collected = true;
          this.raceCoinsCollected += 50;
          this.particles.emitSparks(coin.x, 1.0, coin.z, 0, 0, 8);
          this.audio.playCoinChime();
          this.showBanner('+50 COINS', 'best', 1.15);
          const collectMission = this.profile.missions.find(
            (m) => m.id === 'collect-coins'
          );
          if (collectMission && !collectMission.claimed) {
            collectMission.progress = Math.min(
              collectMission.target,
              collectMission.progress + 1
            );
          }
        }
      }

      if (coin.collected || !visibleChunks.has(coin.chunk)) {
        this.tmpScale.set(0, 0, 0);
        this.tmpPos.set(0, -50, 0);
        this.tmpQuat.identity();
      } else {
        const bob = 1.05 + Math.sin(this.totalClockSec * 3.4 + i * 0.7) * 0.16;
        this.tmpPos.set(coin.x, bob, coin.z);
        this.tmpEuler.set(0, this.totalClockSec * 2.8 + i * 0.55, 0);
        this.tmpQuat.setFromEuler(this.tmpEuler);
        this.tmpScale.set(1, 1, 1);
      }
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.coinMesh.setMatrixAt(i, this.tmpMat);
    }
    this.coinMesh.instanceMatrix.needsUpdate = true;
  }

  private disposeTrackChunk(ci: number) {
    const group = this.trackChunkGroups[ci];
    if (!group) return;
    this.trackGroup.remove(group);
    group.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      mesh.geometry?.dispose();
      if (mesh.material && mesh.material !== this.roadMat) {
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const material of materials) material.dispose();
      }
    });
    this.trackChunkGroups[ci] = null;
  }

  /**
   * Streams & renders only a small rolling window of nearby map chunks around the active car/camera
   * instead of rendering the entire 14-chunk circuit at once — slashing draw calls & boosting FPS.
   */
  private updateVisibleTrackChunks(centerChunk: number, isShowroom = false) {
    const q = this.profile.graphics.quality;
    const isLightRender =
      this.isMobileGpu ||
      this.isSoftwareGl ||
      q === 'low' ||
      q === 'medium';
    const ahead = isShowroom ? 1 : isLightRender ? 2 : 3;
    const behind = 1;
    const visibleSet = getVisibleChunkIndices(centerChunk, NCH, ahead, behind);

    for (const ci of visibleSet) {
      if (!this.trackChunkGroups[ci]) {
        this.buildChunk(ci);
      }
    }
    for (let ci = 0; ci < NCH; ci++) {
      const grp = this.trackChunkGroups[ci];
      if (!grp) continue;
      if (visibleSet.has(ci)) {
        grp.visible = true;
      } else {
        // Hidden sectors are not enough: release their unique GPU buffers too.
        this.disposeTrackChunk(ci);
      }
    }
    this.activeChunkCount = visibleSet.size;
    this.lastVisibleCenterChunk = centerChunk;
  }

  private rebuildTrackWorld() {
    this.clearTrackMeshes();
    const theme = this.activeTrackDef.theme;

    this.grassMat.map = theme.useGrassTex ? this.textures.grass : null;
    this.grassMat.color.setHex(theme.groundHex);
    this.grassMat.needsUpdate = true;

    this.roadMat.color.setHex(theme.asphaltTint);
    // Show bespoke 360° HD panorama for every circuit (Alpine, Night City, Coastal, Desert, GP)
    this.mountainCyl.visible = true;
    this.skylineCyl.visible =
      theme.propStyle === 'alpine' || theme.propStyle === 'gp';
    this.oceanMesh.visible = theme.showOcean;
    this.blimpGroup.visible = theme.showBlimp;

    // Stream only the local showroom window around Start/Finish (3 chunks instead of all 14)
    this.updateVisibleTrackChunks(0, true);
    this.rebuildTrackCoins();
  }

  private buildChunk(ci: number) {
    const track = this.activeTrackDef.data;
    const theme = this.activeTrackDef.theme;
    const N = track.N;
    const chunkSize = getChunkSize(track);
    const i0 = ci * chunkSize;
    const i1 = Math.min(N, (ci + 1) * chunkSize);
    if (i0 >= N) return;

    const grp = new THREE.Group();
    const count = i1 - i0;
    const hw = track.halfWidth;
    const wallOffset = track.wallOffset;
    const kw = 1.65;

    // 1. PBR Asphalt ribbon (shared roadMat updates wetness across all chunks!)
    const rv: number[] = [];
    const ru: number[] = [];
    const ridx: number[] = [];
    for (let k = 0; k <= count; k++) {
      const i = (i0 + k) % N;
      rv.push(
        track.x[i] - track.nx[i] * hw,
        0.12,
        track.z[i] - track.nz[i] * hw,
        track.x[i] + track.nx[i] * hw,
        0.12,
        track.z[i] + track.nz[i] * hw
      );
      const v = ((i0 + k) * 3.5) / 20;
      ru.push(0, v, 1, v);
    }
    for (let k = 0; k < count; k++) {
      const a = k * 2;
      ridx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(rv, 3));
    rg.setAttribute('uv', new THREE.Float32BufferAttribute(ru, 2));
    rg.setIndex(ridx);
    rg.computeVertexNormals();
    const roadMesh = new THREE.Mesh(rg, this.roadMat);
    roadMesh.receiveShadow = true;
    grp.add(roadMesh);

    // 2. Theme-colored chamfered curbs
    for (const side of [-1, 1]) {
      const cv: number[] = [];
      const cc: number[] = [];
      const cidx: number[] = [];
      for (let k = 0; k <= count; k++) {
        const i = (i0 + k) % N;
        const px = track.x[i];
        const pz = track.z[i];
        const nx = track.nx[i];
        const nz = track.nz[i];
        const r = (i0 + k) % 2 === 0;
        cv.push(
          px + nx * side * hw,
          0.14,
          pz + nz * side * hw,
          px + nx * side * (hw + kw),
          0.19,
          pz + nz * side * (hw + kw)
        );
        const col = r ? theme.curbPrimary : theme.curbSecondary;
        cc.push(...col, ...col);
      }
      for (let k = 0; k < count; k++) {
        const a = k * 2;
        if (side > 0) {
          cidx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        } else {
          cidx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
      }
      const cg = new THREE.BufferGeometry();
      cg.setAttribute('position', new THREE.Float32BufferAttribute(cv, 3));
      cg.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3));
      cg.setIndex(cidx);
      cg.computeVertexNormals();
      const curbMesh = new THREE.Mesh(
        cg,
        new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.56,
          metalness: 0.1,
          side: THREE.DoubleSide,
        })
      );
      curbMesh.receiveShadow = true;
      grp.add(curbMesh);
    }

    // 3. FIA concrete barriers + top guardrail (glowing cyan rail on Night City!)
    const railMat =
      theme.propStyle === 'city'
        ? new THREE.MeshStandardMaterial({
            color: 0x38d2ff,
            emissive: 0x0ea5e9,
            emissiveIntensity: 1.6,
            roughness: 0.25,
            metalness: 0.7,
            side: THREE.DoubleSide,
          })
        : new THREE.MeshStandardMaterial({
            color: 0xc8d2df,
            roughness: 0.28,
            metalness: 0.82,
            side: THREE.DoubleSide,
          });

    for (const side of [-1, 1]) {
      const bv: number[] = [];
      const buv: number[] = [];
      const bidx: number[] = [];
      const mv: number[] = [];
      const midx: number[] = [];

      for (let k = 0; k <= count; k++) {
        const i = (i0 + k) % N;
        const x = track.x[i] + track.nx[i] * side * (wallOffset + 1.2);
        const z = track.z[i] + track.nz[i] * side * (wallOffset + 1.2);
        bv.push(x, 0, z, x, 1.35, z);
        const u = (i0 + k) * 0.25;
        buv.push(u, 0, u, 1);

        const rx = track.x[i] + track.nx[i] * side * (wallOffset + 1.02);
        const rz = track.z[i] + track.nz[i] * side * (wallOffset + 1.02);
        mv.push(rx, 1.35, rz, rx, 1.62, rz);
      }
      for (let k = 0; k < count; k++) {
        const a = k * 2;
        bidx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        midx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
      const bg = new THREE.BufferGeometry();
      bg.setAttribute('position', new THREE.Float32BufferAttribute(bv, 3));
      bg.setAttribute('uv', new THREE.Float32BufferAttribute(buv, 2));
      bg.setIndex(bidx);
      bg.computeVertexNormals();
      grp.add(
        new THREE.Mesh(
          bg,
          new THREE.MeshStandardMaterial({
            map: this.textures.barrier,
            color:
              theme.propStyle === 'city'
                ? 0x94a3b8
                : theme.propStyle === 'desert'
                  ? 0xf7dfc2
                  : 0xffffff,
            roughness: 0.62,
            metalness: 0.14,
            side: THREE.DoubleSide,
          })
        )
      );

      const mg = new THREE.BufferGeometry();
      mg.setAttribute('position', new THREE.Float32BufferAttribute(mv, 3));
      mg.setIndex(midx);
      mg.computeVertexNormals();
      grp.add(new THREE.Mesh(mg, railMat));
    }

    // 4. Circuit-specific environment architecture (Instanced Skyscrapers / Desert Mesas / Alpine Boulders & Trees)
    if (theme.propStyle === 'city') {
      // Illuminated downtown skyscraper towers + neon rooftop crowns & aviation beacons (all instanced!)
      const bldData: Array<{ x: number; z: number; w: number; h: number; d: number; ry: number; colorIdx: number }> = [];
      for (let i = i0; i < i1; i += 5) {
        for (const sgn of [-1, 1]) {
          const hash = (i * 2654435761 + sgn * 8191) >>> 0;
          const dist = wallOffset + 13 + (hash % 36);
          bldData.push({
            x: track.x[i] + track.nx[i] * sgn * dist,
            z: track.z[i] + track.nz[i] * sgn * dist,
            w: 11 + (hash % 13),
            h: 24 + (hash % 58),
            d: 11 + ((hash >> 4) % 13),
            ry: track.h[i],
            colorIdx: hash % 3,
          });
        }
      }
      if (bldData.length) {
        const bGeo = new THREE.BoxGeometry(1, 1, 1);
        const bMat = new THREE.MeshStandardMaterial({
          map: this.cityWindowTex,
          emissiveMap: this.cityWindowTex,
          emissive: 0x9fd0ff,
          emissiveIntensity: 1.05,
          roughness: 0.36,
          metalness: 0.62,
        });
        const inst = new THREE.InstancedMesh(bGeo, bMat, bldData.length);

        const crownGeo = new THREE.BoxGeometry(1.03, 0.85, 1.03);
        const crownMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        const crownInst = new THREE.InstancedMesh(crownGeo, crownMat, bldData.length);

        const beaconGeo = new THREE.SphereGeometry(0.55, 6, 6);
        const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff2d55 });
        const beaconInst = new THREE.InstancedMesh(beaconGeo, beaconMat, bldData.length);

        const neonPalette = [0x00e5ff, 0xff3b9a, 0xff9f1c];
        for (let j = 0; j < bldData.length; j++) {
          const b = bldData[j];
          this.tmpEuler.set(0, b.ry, 0);
          this.tmpQuat.setFromEuler(this.tmpEuler);

          this.tmpPos.set(b.x, b.h * 0.5, b.z);
          this.tmpScale.set(b.w, b.h, b.d);
          this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
          inst.setMatrixAt(j, this.tmpMat);

          this.tmpPos.set(b.x, b.h + 0.35, b.z);
          this.tmpScale.set(b.w, 1, b.d);
          this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
          crownInst.setMatrixAt(j, this.tmpMat);
          this.tmpColor.setHex(neonPalette[b.colorIdx]);
          crownInst.setColorAt(j, this.tmpColor);

          this.tmpPos.set(b.x, b.h + 1.8, b.z);
          this.tmpScale.set(1, 1, 1);
          this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
          beaconInst.setMatrixAt(j, this.tmpMat);
        }
        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingSphere();
        crownInst.instanceMatrix.needsUpdate = true;
        if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
        crownInst.computeBoundingSphere();
        beaconInst.instanceMatrix.needsUpdate = true;
        beaconInst.computeBoundingSphere();
        grp.add(inst, crownInst, beaconInst);
      }

      // Dramatic Neon Expressway Overhead Racing Arches across the Night City boulevard
      const archSteelMat = new THREE.MeshStandardMaterial({
        color: 0x111827,
        roughness: 0.32,
        metalness: 0.85,
      });
      const archCyanMat = new THREE.MeshBasicMaterial({ color: 0x22e8ff });
      const archPinkMat = new THREE.MeshBasicMaterial({ color: 0xff3b9a });
      for (let i = i0; i < i1; i++) {
        if (i > 12 && i % 64 === 28) {
          const arch = new THREE.Group();
          const span = (hw + 2.0) * 2;
          const accent = ((i / 64) | 0) % 2 === 0 ? archCyanMat : archPinkMat;
          for (const sx of [-hw - 1.8, hw + 1.8]) {
            const leg = new THREE.Mesh(new THREE.BoxGeometry(0.85, 9.2, 0.95), archSteelMat);
            leg.position.set(sx, 4.6, 0);
            arch.add(leg);
            const strip = new THREE.Mesh(new THREE.BoxGeometry(0.96, 7.6, 0.22), accent);
            strip.position.set(sx, 4.8, 0);
            arch.add(strip);
          }
          const topBar = new THREE.Mesh(new THREE.BoxGeometry(span, 1.05, 1.1), archSteelMat);
          topBar.position.set(0, 9.2, 0);
          arch.add(topBar);
          const neonBar = new THREE.Mesh(new THREE.BoxGeometry(span - 0.6, 0.24, 1.24), accent);
          neonBar.position.set(0, 8.75, 0);
          arch.add(neonBar);
          arch.position.set(track.x[i], 0, track.z[i]);
          arch.rotation.y = track.h[i];
          grp.add(arch);
        }
      }

      // Elevated Neo-Tokyo ring road: a separate, streamed skyline layer.
      // It is scenery only, kept well outside the drivable ribbon and instanced by support.
      {
        const elevatedSide = -1;
        const elevatedOffset = wallOffset + 62;
        const deckHalfWidth = 5.4;
        const deckY = 19.5;
        const deckVertices: number[] = [];
        const deckIndices: number[] = [];
        const glowVertices: number[] = [];
        const glowIndices: number[] = [];

        for (let k = 0; k <= count; k++) {
          const i = (i0 + k) % N;
          const cx = track.x[i] + track.nx[i] * elevatedSide * elevatedOffset;
          const cz = track.z[i] + track.nz[i] * elevatedSide * elevatedOffset;
          deckVertices.push(
            cx - track.nx[i] * deckHalfWidth, deckY, cz - track.nz[i] * deckHalfWidth,
            cx + track.nx[i] * deckHalfWidth, deckY, cz + track.nz[i] * deckHalfWidth
          );

          for (const edge of [-1, 1]) {
            const ex = cx + track.nx[i] * edge * (deckHalfWidth - 0.18);
            const ez = cz + track.nz[i] * edge * (deckHalfWidth - 0.18);
            const halfGlow = 0.12;
            glowVertices.push(
              ex - track.nx[i] * halfGlow, deckY + 0.12, ez - track.nz[i] * halfGlow,
              ex + track.nx[i] * halfGlow, deckY + 0.12, ez + track.nz[i] * halfGlow
            );
          }
        }
        for (let k = 0; k < count; k++) {
          const a = k * 2;
          deckIndices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
          for (let edge = 0; edge < 2; edge++) {
            const g = (k * 2 + edge) * 2;
            glowIndices.push(g, g + 2, g + 1, g + 1, g + 2, g + 3);
          }
        }

        const deckGeometry = new THREE.BufferGeometry();
        deckGeometry.setAttribute('position', new THREE.Float32BufferAttribute(deckVertices, 3));
        deckGeometry.setIndex(deckIndices);
        deckGeometry.computeVertexNormals();
        const deck = new THREE.Mesh(
          deckGeometry,
          new THREE.MeshStandardMaterial({
            color: 0x202b3a,
            roughness: 0.62,
            metalness: 0.48,
            side: THREE.DoubleSide,
          })
        );
        deck.receiveShadow = true;
        grp.add(deck);

        const glowGeometry = new THREE.BufferGeometry();
        glowGeometry.setAttribute('position', new THREE.Float32BufferAttribute(glowVertices, 3));
        glowGeometry.setIndex(glowIndices);
        glowGeometry.computeVertexNormals();
        grp.add(new THREE.Mesh(
          glowGeometry,
          new THREE.MeshBasicMaterial({
            color: 0x19dfff,
            transparent: true,
            opacity: 0.9,
            side: THREE.DoubleSide,
          })
        ));

        const supportCount = Math.max(1, Math.ceil(count / 34));
        const supportGeometry = new THREE.CylinderGeometry(1.25, 1.75, deckY, 7);
        const supportMaterial = new THREE.MeshStandardMaterial({
          color: 0x465466,
          roughness: 0.72,
          metalness: 0.42,
        });
        const supports = new THREE.InstancedMesh(supportGeometry, supportMaterial, supportCount);
        let supportIndex = 0;
        for (let i = i0 + 12; i < i1; i += 34) {
          const x = track.x[i] + track.nx[i] * elevatedSide * elevatedOffset;
          const z = track.z[i] + track.nz[i] * elevatedSide * elevatedOffset;
          this.tmpPos.set(x, deckY * 0.5, z);
          this.tmpQuat.identity();
          this.tmpScale.set(1, 1, 1);
          this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
          supports.setMatrixAt(supportIndex++, this.tmpMat);
        }
        supports.count = supportIndex;
        supports.instanceMatrix.needsUpdate = true;
        supports.computeBoundingSphere();
        grp.add(supports);
      }
    } else if (theme.propStyle === 'japan') {
      // Japanese mountain pass: instanced vermilion torii gates, sakura crowns and warm lanterns.
      const gateIndices: number[] = [];
      for (let i = i0 + 22; i < i1 - 8; i += 76) gateIndices.push(i);
      if (gateIndices.length) {
        const redMat = new THREE.MeshStandardMaterial({ color: 0xb52b3b, roughness: 0.56, metalness: 0.16 });
        const gateGeo = new THREE.BoxGeometry(1, 1, 1);
        const pillars = new THREE.InstancedMesh(gateGeo, redMat, gateIndices.length * 2);
        const beams = new THREE.InstancedMesh(gateGeo, redMat, gateIndices.length * 2);
        let pillarIx = 0;
        for (const i of gateIndices) {
          for (const side of [-1, 1]) {
            this.tmpPos.set(track.x[i] + track.nx[i] * side * (hw + 1.5), 4.5, track.z[i] + track.nz[i] * side * (hw + 1.5));
            this.tmpEuler.set(0, track.h[i], 0); this.tmpQuat.setFromEuler(this.tmpEuler);
            this.tmpScale.set(0.86, 9, 0.86); this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
            pillars.setMatrixAt(pillarIx++, this.tmpMat);
          }
        }
        let beamIx = 0;
        for (const i of gateIndices) {
          this.tmpEuler.set(0, track.h[i], 0); this.tmpQuat.setFromEuler(this.tmpEuler);
          this.tmpPos.set(track.x[i], 8.9, track.z[i]); this.tmpScale.set(hw * 2 + 5.6, 0.92, 1.05); this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale); beams.setMatrixAt(beamIx++, this.tmpMat);
          this.tmpPos.set(track.x[i], 7.25, track.z[i]); this.tmpScale.set(hw * 2 + 3.6, 0.34, 0.78); this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale); beams.setMatrixAt(beamIx++, this.tmpMat);
        }
        pillars.instanceMatrix.needsUpdate = true; pillars.computeBoundingSphere();
        beams.instanceMatrix.needsUpdate = true; beams.computeBoundingSphere();
        grp.add(pillars, beams);
      }

      // One signature landmark belongs to one streamed sector; the existing chunk
      // lifecycle disposes its local GPU resources as soon as it leaves the view.
      const waterfallChunk = Math.floor(NCH * 0.32);
      const waterfallIndex = i0 + Math.floor(count * 0.5);
      const treeData: Array<{ x: number; z: number; size: number; yaw: number; shade: number }> = [];
      for (let i = i0 + 5; i < i1; i += 12) {
        for (const side of [-1, 1]) {
          // Open a short sightline on the valley side so the waterfall reads
          // clearly from the road instead of being hidden by nearby sakura crowns.
          if (ci === waterfallChunk && side === 1 && Math.abs(i - waterfallIndex) < 28) continue;
          const hash = (i * 2246822519 + side * 3266489917) >>> 0;
          const dist = wallOffset + 14 + (hash % 22);
          treeData.push({
            x: track.x[i] + track.nx[i] * side * dist,
            z: track.z[i] + track.nz[i] * side * dist,
            size: 5.5 + (hash % 42) * 0.12,
            yaw: (hash % 100) * 0.0628,
            shade: hash % 4,
          });
        }
      }
      if (treeData.length) {
        const trunkGeo = new THREE.CylinderGeometry(0.18, 0.34, 4.8, 5);
        const trunkMat = new THREE.MeshStandardMaterial({ color: 0x514036, roughness: 0.94 });
        const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeData.length);
        const crownGeo = new THREE.IcosahedronGeometry(1, 1);
        const crownMat = new THREE.MeshStandardMaterial({ color: 0xf4b2c4, roughness: 0.88, flatShading: true });
        const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treeData.length);
        const pinks = [0xf3a5bb, 0xf7c1d0, 0xe88fae, 0xffd0dc];
        for (let j = 0; j < treeData.length; j++) {
          const tree = treeData[j];
          this.tmpPos.set(tree.x, 2.35, tree.z);
          this.tmpEuler.set(0, tree.yaw, 0); this.tmpQuat.setFromEuler(this.tmpEuler);
          this.tmpScale.set(1, 1, 1); this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale); trunks.setMatrixAt(j, this.tmpMat);
          this.tmpPos.set(tree.x, 5.6 + tree.size * 0.22, tree.z);
          this.tmpScale.set(tree.size * 0.64, tree.size * 0.47, tree.size * 0.64); this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale); crowns.setMatrixAt(j, this.tmpMat);
          this.tmpColor.setHex(pinks[tree.shade]); crowns.setColorAt(j, this.tmpColor);
        }
        trunks.instanceMatrix.needsUpdate = true; trunks.computeBoundingSphere();
        crowns.instanceMatrix.needsUpdate = true; if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true; crowns.computeBoundingSphere();
        grp.add(trunks, crowns);
      }
      if (ci === waterfallChunk) {
        const index = waterfallIndex % N;
        const heading = track.h[index];
        const side = 1;
        const nx = track.nx[index] * side;
        const nz = track.nz[index] * side;
        const tangentX = Math.sin(heading);
        const tangentZ = Math.cos(heading);
        const cliffDistance = wallOffset + 88;
        const waterDistance = wallOffset + 80;
        const poolDistance = wallOffset + 66;

        // Low-poly basalt cliff: one local mesh, lit by the existing scene.
        const cliff = new THREE.Mesh(
          new THREE.BoxGeometry(8, 44, 88),
          new THREE.MeshStandardMaterial({
            color: 0x39454f,
            roughness: 0.96,
            metalness: 0.02,
            flatShading: true,
          })
        );
        cliff.position.set(
          track.x[index] + nx * cliffDistance,
          22,
          track.z[index] + nz * cliffDistance
        );
        cliff.rotation.y = heading;
        cliff.castShadow = false;
        cliff.receiveShadow = false;
        grp.add(cliff);

        // A subdivided, subtly rippled water sheet keeps the cascade readable
        // at racing distance without a particle emitter or animated simulation.
        const waterfallGeometry = new THREE.PlaneGeometry(32, 38, 8, 16);
        const waterPositions = waterfallGeometry.getAttribute('position');
        for (let vertex = 0; vertex < waterPositions.count; vertex++) {
          const x = waterPositions.getX(vertex);
          const y = waterPositions.getY(vertex);
          waterPositions.setZ(
            vertex,
            Math.sin(x * 0.34 + y * 0.22) * 0.12 +
              Math.sin(x * 0.16 - y * 0.29) * 0.07
          );
        }
        waterPositions.needsUpdate = true;
        waterfallGeometry.computeVertexNormals();
        const waterfallMesh = new THREE.Mesh(
          waterfallGeometry,
          new THREE.MeshStandardMaterial({
            color: 0x9bdcf4,
            emissive: 0x153d54,
            emissiveIntensity: 0.32,
            roughness: 0.2,
            metalness: 0.08,
            transparent: true,
            opacity: 0.86,
            depthWrite: false,
            side: THREE.DoubleSide,
          })
        );
        waterfallMesh.position.set(
          track.x[index] + nx * waterDistance,
          19,
          track.z[index] + nz * waterDistance
        );
        waterfallMesh.rotation.y = heading - Math.PI * 0.5;
        waterfallMesh.renderOrder = 2;
        waterfallMesh.castShadow = false;
        waterfallMesh.receiveShadow = false;
        grp.add(waterfallMesh);

        // Calm plunge pool and one instanced rock rim. No per-frame updates.
        const pool = new THREE.Mesh(
          new THREE.CircleGeometry(16, 28),
          new THREE.MeshStandardMaterial({
            color: 0x1d7892,
            roughness: 0.22,
            metalness: 0.12,
            transparent: true,
            opacity: 0.82,
            depthWrite: false,
            side: THREE.DoubleSide,
          })
        );
        pool.rotation.x = -Math.PI * 0.5;
        pool.position.set(
          track.x[index] + nx * poolDistance,
          0.16,
          track.z[index] + nz * poolDistance
        );
        pool.renderOrder = 1;
        grp.add(pool);

        const rim = [
          [-15, -5, 2.8], [-8, 10, 2.2], [5, -8, 2.6], [15, 3, 2.4],
          [-17, 9, 1.9], [8, 17, 2.1], [18, -12, 2.0], [-3, -18, 2.3],
        ] as const;
        const rockGeometry = new THREE.DodecahedronGeometry(1.7, 0);
        const rockInstances = new THREE.InstancedMesh(
          rockGeometry,
          new THREE.MeshStandardMaterial({
            color: 0x56616a,
            roughness: 0.94,
            flatShading: true,
          }),
          rim.length
        );
        for (let rock = 0; rock < rim.length; rock++) {
          const [along, outward, size] = rim[rock];
          const distance = poolDistance + outward;
          this.tmpPos.set(
            track.x[index] + tangentX * along + nx * distance,
            size * 0.48,
            track.z[index] + tangentZ * along + nz * distance
          );
          this.tmpEuler.set(0, rock * 0.73, 0);
          this.tmpQuat.setFromEuler(this.tmpEuler);
          this.tmpScale.set(size, size * 0.72, size);
          this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
          rockInstances.setMatrixAt(rock, this.tmpMat);
          this.tmpColor.setHSL(0.56, 0.07, 0.31 + (rock % 3) * 0.035);
          rockInstances.setColorAt(rock, this.tmpColor);
        }
        rockInstances.instanceMatrix.needsUpdate = true;
        if (rockInstances.instanceColor) rockInstances.instanceColor.needsUpdate = true;
        rockInstances.computeBoundingSphere();
        grp.add(rockInstances);
      }


      // A compact cedar-and-copper mountain temple in its own streamed sector.
      // Low-poly roof tiers and instanced pillars keep the landmark Android-friendly.
      const templeChunk = Math.floor(NCH * 0.68);
      if (ci === templeChunk) {
        const templeIndex = (i0 + Math.floor(count * 0.56)) % N;
        const templeSide = -1;
        const templeOffset = wallOffset + 52;
        const templeX = track.x[templeIndex] + track.nx[templeIndex] * templeSide * templeOffset;
        const templeZ = track.z[templeIndex] + track.nz[templeIndex] * templeSide * templeOffset;
        const temple = new THREE.Group();
        temple.position.set(templeX, 0, templeZ);
        temple.rotation.y = track.h[templeIndex];

        const stone = new THREE.MeshStandardMaterial({ color: 0x777b78, roughness: 0.96, flatShading: true });
        const cedar = new THREE.MeshStandardMaterial({ color: 0x633c2d, roughness: 0.82 });
        const vermilion = new THREE.MeshStandardMaterial({ color: 0x9d2938, roughness: 0.54, metalness: 0.12 });
        const roofTile = new THREE.MeshStandardMaterial({ color: 0x202b38, roughness: 0.4, metalness: 0.34 });
        const warmGold = new THREE.MeshStandardMaterial({ color: 0xd5a64e, metalness: 0.68, roughness: 0.28 });
        const shoji = new THREE.MeshStandardMaterial({
          color: 0xf1dfc2,
          emissive: 0x5a3320,
          emissiveIntensity: 0.16,
          roughness: 0.76,
        });

        const foundation = new THREE.Mesh(new THREE.BoxGeometry(29, 1.2, 23), stone);
        foundation.position.y = 0.6;
        temple.add(foundation);

        const hall = new THREE.Mesh(new THREE.BoxGeometry(21, 7.2, 15), cedar);
        hall.position.y = 4.8;
        temple.add(hall);

        const porch = new THREE.Mesh(new THREE.BoxGeometry(24, 0.55, 5.5), cedar);
        porch.position.set(0, 1.3, 9.2);
        temple.add(porch);

        const stepGeo = new THREE.BoxGeometry(15, 0.42, 1.6);
        for (let step = 0; step < 3; step++) {
          const stair = new THREE.Mesh(stepGeo, stone);
          stair.position.set(0, 0.34 + step * 0.36, 12.1 + step * 1.38);
          temple.add(stair);
        }

        const pillarGeometry = new THREE.CylinderGeometry(0.42, 0.5, 6.9, 8);
        const pillars = new THREE.InstancedMesh(
          pillarGeometry,
          vermilion,
          8
        );
        let pillarIndex = 0;
        for (const x of [-9.2, -3.1, 3.1, 9.2]) {
          for (const z of [-6.1, 6.1]) {
            this.tmpPos.set(x, 4.7, z);
            this.tmpQuat.identity();
            this.tmpScale.set(1, 1, 1);
            this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
            pillars.setMatrixAt(pillarIndex++, this.tmpMat);
          }
        }
        pillars.instanceMatrix.needsUpdate = true;
        pillars.computeBoundingSphere();
        temple.add(pillars);

        const panelGeometry = new THREE.BoxGeometry(2.5, 4.9, 0.22);
        const panels = new THREE.InstancedMesh(panelGeometry, shoji, 6);
        for (let panel = 0; panel < 6; panel++) {
          this.tmpPos.set(-7.5 + panel * 3, 4.75, 7.62);
          this.tmpQuat.identity();
          this.tmpScale.set(1, 1, 1);
          this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
          panels.setMatrixAt(panel, this.tmpMat);
        }
        panels.instanceMatrix.needsUpdate = true;
        panels.computeBoundingSphere();
        temple.add(panels);

        const lowerRoof = new THREE.Mesh(new THREE.ConeGeometry(16.2, 3.6, 4, 1), roofTile);
        lowerRoof.rotation.y = Math.PI * 0.25;
        lowerRoof.position.y = 10.1;
        temple.add(lowerRoof);

        const upperRoof = new THREE.Mesh(new THREE.ConeGeometry(9.4, 2.7, 4, 1), roofTile);
        upperRoof.rotation.y = Math.PI * 0.25;
        upperRoof.position.y = 13.9;
        temple.add(upperRoof);

        const ridge = new THREE.Mesh(new THREE.BoxGeometry(9.5, 0.34, 0.55), warmGold);
        ridge.position.y = 12.0;
        temple.add(ridge);

        const finialStem = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.45, 2.7, 8), warmGold);
        finialStem.position.y = 15.8;
        temple.add(finialStem);
        const finialOrb = new THREE.Mesh(new THREE.SphereGeometry(0.68, 10, 8), warmGold);
        finialOrb.position.y = 17.25;
        temple.add(finialOrb);

        const pond = new THREE.Mesh(
          new THREE.BoxGeometry(22, 0.18, 4.5),
          new THREE.MeshPhysicalMaterial({
            color: 0x1d7180,
            roughness: 0.2,
            metalness: 0.22,
            clearcoat: 0.85,
            clearcoatRoughness: 0.12,
          })
        );
        pond.position.set(0, 0.9, 16.1);
        temple.add(pond);

        const lanternGeometry = new THREE.BoxGeometry(1.05, 1.8, 1.05);
        const lanternMaterial = new THREE.MeshStandardMaterial({
          color: 0xffd99a,
          emissive: 0xffa33c,
          emissiveIntensity: 1.35,
          roughness: 0.36,
        });
        const lanterns = new THREE.InstancedMesh(lanternGeometry, lanternMaterial, 4);
        let lanternIndex = 0;
        for (const x of [-13.4, 13.4]) {
          for (const z of [-8.2, 8.2]) {
            this.tmpPos.set(x, 2.3, z);
            this.tmpQuat.identity();
            this.tmpScale.set(1, 1, 1);
            this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
            lanterns.setMatrixAt(lanternIndex++, this.tmpMat);
          }
        }
        lanterns.instanceMatrix.needsUpdate = true;
        lanterns.computeBoundingSphere();
        temple.add(lanterns);

        grp.add(temple);
      }

      const lanternIndices: number[] = [];
      for (let i = i0 + 16; i < i1; i += 44) lanternIndices.push(i);
      if (lanternIndices.length) {
        const lanternGeo = new THREE.BoxGeometry(0.62, 1.15, 0.62);
        const lanternMat = new THREE.MeshStandardMaterial({ color: 0xffdf9b, emissive: 0xff9d3d, emissiveIntensity: 1.6, roughness: 0.34 });
        const lanterns = new THREE.InstancedMesh(lanternGeo, lanternMat, lanternIndices.length * 2);
        let ix = 0;
        for (const i of lanternIndices) for (const side of [-1, 1]) {
          this.tmpPos.set(track.x[i] + track.nx[i] * side * (hw + 4.2), 2.4, track.z[i] + track.nz[i] * side * (hw + 4.2));
          this.tmpEuler.set(0, track.h[i], 0); this.tmpQuat.setFromEuler(this.tmpEuler);
          this.tmpScale.set(1, 1, 1); this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale); lanterns.setMatrixAt(ix++, this.tmpMat);
        }
        lanterns.instanceMatrix.needsUpdate = true; lanterns.computeBoundingSphere(); grp.add(lanterns);
      }
    } else if (theme.propStyle === 'desert') {
      // Sculpted Red Canyon Sandstone Mesas & Desert Rocks
      const mesaData: Array<{ x: number; z: number; sx: number; sy: number; sz: number; ry: number }> = [];
      for (let i = i0; i < i1; i += 8) {
        for (const sgn of [-1, 1]) {
          const hash = (i * 19349663 + sgn * 73856093) >>> 0;
          const dist = wallOffset + 18 + (hash % 58);
          mesaData.push({
            x: track.x[i] + track.nx[i] * sgn * dist,
            z: track.z[i] + track.nz[i] * sgn * dist,
            sx: 7 + (hash % 14),
            sy: 8 + (hash % 24),
            sz: 7 + ((hash >> 3) % 14),
            ry: (hash % 62) * 0.1,
          });
        }
      }
      if (mesaData.length) {
        const mGeo = new THREE.CylinderGeometry(0.65, 1.0, 1.0, 7);
        const mMat = new THREE.MeshStandardMaterial({
          roughness: 0.92,
          metalness: 0.04,
          flatShading: true,
        });
        const mInst = new THREE.InstancedMesh(mGeo, mMat, mesaData.length);
        for (let j = 0; j < mesaData.length; j++) {
          const m = mesaData[j];
          this.tmpPos.set(m.x, m.sy * 0.45, m.z);
          this.tmpEuler.set(0, m.ry, 0);
          this.tmpQuat.setFromEuler(this.tmpEuler);
          this.tmpScale.set(m.sx, m.sy, m.sz);
          this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
          mInst.setMatrixAt(j, this.tmpMat);
          this.tmpColor.setHSL(0.055 + (j % 4) * 0.008, 0.52, 0.36 + (j % 3) * 0.04);
          mInst.setColorAt(j, this.tmpColor);
        }
        mInst.instanceMatrix.needsUpdate = true;
        if (mInst.instanceColor) mInst.instanceColor.needsUpdate = true;
        mInst.computeBoundingSphere();
        grp.add(mInst);
      }
    } else {
      // Alpine / Coastal / GP instanced boulders + HD pine forests
      const boulderPositions: Array<{
        x: number;
        y: number;
        z: number;
        rx: number;
        ry: number;
        rz: number;
        s: number;
      }> = [];
      for (let i = i0; i < i1; i++) {
        if ((i * 7 + 3) % 13 !== 0) continue;
        const side = (i % 2 ? 1 : -1) * (wallOffset + 6 + (i % 5) * 4);
        boulderPositions.push({
          x: track.x[i] + track.nx[i] * side,
          y: 0.4 + (i % 3) * 0.25,
          z: track.z[i] + track.nz[i] * side,
          rx: i * 0.6,
          ry: i * 1.1,
          rz: 0,
          s: 0.85 + (i % 4) * 0.42,
        });
      }
      if (boulderPositions.length) {
        const bGeo = new THREE.DodecahedronGeometry(1.15, 0);
        const bMat = new THREE.MeshStandardMaterial({
          roughness: 0.9,
          metalness: 0.05,
          flatShading: true,
        });
        const bInst = new THREE.InstancedMesh(bGeo, bMat, boulderPositions.length);
        for (let j = 0; j < boulderPositions.length; j++) {
          const bp = boulderPositions[j];
          this.tmpPos.set(bp.x, bp.y, bp.z);
          this.tmpEuler.set(bp.rx, bp.ry, bp.rz);
          this.tmpQuat.setFromEuler(this.tmpEuler);
          this.tmpScale.set(bp.s, bp.s * 0.7, bp.s);
          this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
          bInst.setMatrixAt(j, this.tmpMat);
          this.tmpColor.setHSL(0.08, 0.14, 0.34 + ((j * 7) % 5) * 0.035);
          bInst.setColorAt(j, this.tmpColor);
        }
        bInst.instanceMatrix.needsUpdate = true;
        if (bInst.instanceColor) bInst.instanceColor.needsUpdate = true;
        bInst.computeBoundingSphere();
        grp.add(bInst);
      }

      // Photorealistic 4-column HD pine & spruce trees (skip ocean flank on coastal)
      const tv: number[] = [];
      const tu: number[] = [];
      const tidx: number[] = [];
      let tc = 0;
      for (let i = i0; i < i1; i += 2) {
        for (const sgn of [-1, 1]) {
          const h = (i * 2654435761 + sgn * 999983) >>> 0;
          if (h % 5 > (theme.propStyle === 'gp' ? 1 : 3)) continue;
          const d = wallOffset + 9 + (h % 66);
          const cx = track.x[i] + track.nx[i] * sgn * d;
          const cz = track.z[i] + track.nz[i] * sgn * d;
          if (theme.showOcean && cz < -80) continue;
          const sz = 7.5 + (h % 6);
          const col = h % 4;
          const u0 = col / 4 + 0.012;
          const u1 = (col + 1) / 4 - 0.012;
          const v0 = 0.06;
          const v1 = 0.96;
          const r = (h % 100) * 0.0314;

          for (let a = 0; a < 2; a++) {
            const ang = r + a * Math.PI * 0.5;
            const dx = Math.cos(ang) * sz * 0.48;
            const dz = Math.sin(ang) * sz * 0.48;
            tv.push(
              cx - dx, -0.2, cz - dz,
              cx + dx, -0.2, cz + dz,
              cx + dx, sz * 1.48, cz + dz,
              cx - dx, sz * 1.48, cz - dz
            );
            tu.push(u0, v0, u1, v0, u1, v1, u0, v1);
            const q = tc * 4;
            tidx.push(q, q + 1, q + 2, q, q + 2, q + 3);
            tc++;
          }
        }
      }
      if (tc) {
        const tg = new THREE.BufferGeometry();
        tg.setAttribute('position', new THREE.Float32BufferAttribute(tv, 3));
        tg.setAttribute('uv', new THREE.Float32BufferAttribute(tu, 2));
        tg.setIndex(tidx);
        grp.add(
          new THREE.Mesh(
            tg,
            new THREE.MeshBasicMaterial({
              map: this.textures.trees,
              alphaTest: 0.42,
              side: THREE.DoubleSide,
            })
          )
        );
      }
    }

    // 5. Grandstands, Sponsor Boards, Stadium Floodlight Pylons, Corner Tire Walls, FIA Braking Boards
    const standMat = new THREE.MeshStandardMaterial({
      color: 0x384354,
      roughness: 0.72,
      metalness: 0.25,
    });
    const crowdMat = new THREE.MeshBasicMaterial({ map: this.textures.crowd });
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0xe6ebf2,
      roughness: 0.35,
      metalness: 0.55,
    });
    const postMat = new THREE.MeshStandardMaterial({
      color: 0x222936,
      roughness: 0.4,
      metalness: 0.75,
    });
    const floodBulbMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: theme.propStyle === 'city' ? 0x7dd3fc : 0xfff3d6,
      emissiveIntensity: 3.0,
      roughness: 0.2,
    });

    for (let i = i0; i < i1; i++) {
      if (i % 56 === 10) {
        const sgn = (i / 56) % 2 ? 1 : -1;
        const g = new THREE.Group();
        const base = new THREE.Mesh(new THREE.BoxGeometry(24, 3.6, 8), standMat);
        base.position.y = 1.8;
        g.add(base);
        const seats = new THREE.Mesh(new THREE.PlaneGeometry(23, 5.2), crowdMat);
        seats.position.set(0, 4.4, 2.2);
        seats.rotation.x = -0.58;
        g.add(seats);
        const roof = new THREE.Mesh(new THREE.BoxGeometry(25, 0.35, 9), roofMat);
        roof.position.set(0, 7.6, -0.5);
        g.add(roof);
        g.position.set(
          track.x[i] + track.nx[i] * sgn * (wallOffset + 13),
          0,
          track.z[i] + track.nz[i] * sgn * (wallOffset + 13)
        );
        g.rotation.y = track.h[i] + (sgn > 0 ? -Math.PI * 0.5 : Math.PI * 0.5);
        grp.add(g);
      }

      if (i % 34 === 6) {
        const sgn = (i / 34) % 2 ? -1 : 1;
        const b = new THREE.Group();
        const panel = new THREE.Mesh(
          new THREE.BoxGeometry(11.2, 3.2, 0.35),
          new THREE.MeshStandardMaterial({
            map: this.textures.sponsors[((i / 34) | 0) % this.textures.sponsors.length],
            roughness: 0.42,
            metalness: 0.15,
          })
        );
        panel.position.y = 3.2;
        b.add(panel);
        for (const px of [-4.2, 4.2]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.2, 0.32), postMat);
          post.position.set(px, 1.6, 0);
          b.add(post);
        }
        b.position.set(
          track.x[i] + track.nx[i] * sgn * (wallOffset + 3.4),
          0,
          track.z[i] + track.nz[i] * sgn * (wallOffset + 3.4)
        );
        b.rotation.y = track.h[i] + (sgn > 0 ? -Math.PI * 0.5 : Math.PI * 0.5);
        grp.add(b);
      }

      const floodInterval = theme.propStyle === 'city' ? 38 : 68;
      if (i % floodInterval === 24) {
        const sgn = (i / floodInterval | 0) % 2 === 0 ? 1 : -1;
        const pylon = new THREE.Group();
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.45, 22, 8), postMat);
        mast.position.y = 11;
        pylon.add(mast);
        const head = new THREE.Mesh(new THREE.BoxGeometry(6.4, 2.1, 0.7), postMat);
        head.position.set(0, 22, 0.3);
        head.rotation.x = 0.25;
        pylon.add(head);
        const bank = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 1.65), floodBulbMat);
        bank.position.set(0, 22, 0.68);
        bank.rotation.x = 0.25;
        pylon.add(bank);
        pylon.position.set(
          track.x[i] + track.nx[i] * sgn * (wallOffset + 9.5),
          0,
          track.z[i] + track.nz[i] * sgn * (wallOffset + 9.5)
        );
        pylon.rotation.y = track.h[i] + (sgn > 0 ? -Math.PI * 0.5 : Math.PI * 0.5);
        grp.add(pylon);
      }

      if (track.ka[i] > 0.0085 && i % 4 === 0) {
        const turnDir = Math.sign(track.h[(i + 2) % N] - track.h[(i + N - 2) % N]);
        const outerSgn = turnDir >= 0 ? -1 : 1;
        const tire = new THREE.Mesh(
          new THREE.CylinderGeometry(0.65, 0.65, 1.15, 10),
          new THREE.MeshStandardMaterial({
            color: (i >> 2) & 1 ? 0xd92626 : 0xf1f5f9,
            roughness: 0.75,
          })
        );
        tire.position.set(
          track.x[i] + track.nx[i] * outerSgn * (wallOffset + 0.1),
          0.6,
          track.z[i] + track.nz[i] * outerSgn * (wallOffset + 0.1)
        );
        grp.add(tire);
      }

      if (i > 25 && i % 16 === 0 && track.ka[(i + 18) % N] > 0.011 && track.ka[i] < 0.005) {
        const turnDir = Math.sign(track.h[(i + 20) % N] - track.h[(i + 14) % N]);
        const outerSgn = turnDir >= 0 ? -1 : 1;
        const boardIdx = ((i / 16) | 0) % this.textures.brakeBoards.length;
        const board = new THREE.Mesh(
          new THREE.BoxGeometry(2.2, 1.15, 0.16),
          new THREE.MeshStandardMaterial({
            map: this.textures.brakeBoards[boardIdx],
            roughness: 0.4,
            metalness: 0.1,
          })
        );
        board.position.set(
          track.x[i] + track.nx[i] * outerSgn * (wallOffset - 0.6),
          1.95,
          track.z[i] + track.nz[i] * outerSgn * (wallOffset - 0.6)
        );
        board.rotation.y = track.h[i];
        grp.add(board);
      }
    }

    // Back-straight Overhead Sponsor Bridge (Chunk 7)
    if (ci === 7) {
      const bIdx = Math.min(N - 1, i0 + Math.floor(count * 0.5));
      const bridge = new THREE.Group();
      const darkSteel = new THREE.MeshStandardMaterial({
        color: 0x162030,
        roughness: 0.36,
        metalness: 0.8,
      });
      const neonCyan = new THREE.MeshStandardMaterial({
        color: 0x38d2ff,
        emissive: 0x22b8ff,
        emissiveIntensity: 2.2,
        roughness: 0.2,
      });
      for (const sx of [-hw - 1.4, hw + 1.4]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(1.1, 8.8, 1.4), darkSteel);
        leg.position.set(sx, 4.4, 0);
        bridge.add(leg);
        const trim = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.25, 1.48), neonCyan);
        trim.position.set(sx, 6.2, 0);
        bridge.add(trim);
      }
      const spanW = (hw + 1.6) * 2;
      const deck = new THREE.Mesh(new THREE.BoxGeometry(spanW, 2.2, 2.6), darkSteel);
      deck.position.set(0, 8.2, 0);
      bridge.add(deck);
      const bannerFace = new THREE.Mesh(
        new THREE.PlaneGeometry(spanW - 1.5, 1.7),
        new THREE.MeshBasicMaterial({ map: this.textures.sponsors[0], side: THREE.DoubleSide })
      );
      bannerFace.position.set(0, 8.2, -1.32);
      bridge.add(bannerFace);
      const bannerBack = bannerFace.clone();
      bannerBack.position.set(0, 8.2, 1.32);
      bridge.add(bannerBack);

      bridge.position.set(track.x[bIdx], 0, track.z[bIdx]);
      bridge.rotation.y = track.h[bIdx];
      grp.add(bridge);
    }

    // Chunk 0 Hero Circuit Landmarks: Start/Finish Grid + Pro Truss Gantry + Control Tower + Pit Garages
    if (ci === 0) {
      const sfLine = new THREE.Mesh(
        new THREE.PlaneGeometry(hw * 2 - 0.5, 2.0),
        new THREE.MeshBasicMaterial({
          map: this.textures.startGrid,
          transparent: true,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        })
      );
      sfLine.rotation.x = -Math.PI * 0.5;
      sfLine.position.set(track.x[0], 0.135, track.z[0]);
      sfLine.rotation.z = -track.h[0];
      grp.add(sfLine);

      const gridMat = new THREE.MeshBasicMaterial({
        color: 0xf4f7fb,
        transparent: true,
        opacity: 0.72,
      });
      for (const slot of [
        { idx: (N - 1) % N, lat: -3.2 },
        { idx: (N - 3) % N, lat: 3.2 },
        { idx: (N - 5) % N, lat: -3.2 },
        { idx: (N - 7) % N, lat: 3.2 },
      ]) {
        const box = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.25), gridMat);
        box.rotation.x = -Math.PI * 0.5;
        box.rotation.z = -track.h[slot.idx];
        box.position.set(
          track.x[slot.idx] + track.nx[slot.idx] * slot.lat,
          0.132,
          track.z[slot.idx] + track.nz[slot.idx] * slot.lat
        );
        grp.add(box);
      }

      const gantry = new THREE.Group();
      const steelMat = new THREE.MeshStandardMaterial({
        color: 0x1b2432,
        roughness: 0.38,
        metalness: 0.78,
      });
      const pillarH = 10.2;
      for (const sx of [-hw - 1.35, hw + 1.35]) {
        const tower = new THREE.Mesh(new THREE.BoxGeometry(1.15, pillarH, 1.35), steelMat);
        tower.position.set(sx, pillarH * 0.5, 0);
        gantry.add(tower);

        const accentBand = new THREE.Mesh(
          new THREE.BoxGeometry(1.22, 0.45, 1.42),
          new THREE.MeshStandardMaterial({ color: 0xff6d1f, roughness: 0.3 })
        );
        accentBand.position.set(sx, 7.6, 0);
        gantry.add(accentBand);
      }

      const spanW = (hw + 1.65) * 2;
      const beam = new THREE.Mesh(new THREE.BoxGeometry(spanW, 2.3, 1.3), steelMat);
      beam.position.set(0, 9.15, 0);
      gantry.add(beam);

      const bannerMat = new THREE.MeshStandardMaterial({
        map: this.textures.gantryBanner,
        roughness: 0.42,
        metalness: 0.15,
      });
      for (const zf of [0.68, -0.68]) {
        const face = new THREE.Mesh(new THREE.PlaneGeometry(spanW - 1.4, 2.0), bannerMat);
        face.position.set(0, 9.15, zf);
        if (zf < 0) face.rotation.y = Math.PI;
        gantry.add(face);
      }

      const lightsHousing = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.4, 0.65), steelMat);
      lightsHousing.position.set(0, 7.35, 0);
      gantry.add(lightsHousing);

      const lightsFace = new THREE.Mesh(
        new THREE.PlaneGeometry(6.8, 1.25),
        new THREE.MeshBasicMaterial({ map: this.textures.gantryLightsTex })
      );
      lightsFace.position.set(0, 7.35, -0.34);
      lightsFace.rotation.y = Math.PI;
      gantry.add(lightsFace);

      const lightsFaceFront = new THREE.Mesh(
        new THREE.PlaneGeometry(6.8, 1.25),
        new THREE.MeshBasicMaterial({ map: this.textures.gantryLightsTex })
      );
      lightsFaceFront.position.set(0, 7.35, 0.34);
      gantry.add(lightsFaceFront);

      gantry.position.set(track.x[0], 0, track.z[0]);
      gantry.rotation.y = track.h[0];
      grp.add(gantry);

      // Race Control & Timing Tower
      const towerGrp = new THREE.Group();
      const tShaft = new THREE.Mesh(
        new THREE.BoxGeometry(5.5, 22, 5.5),
        new THREE.MeshStandardMaterial({ color: 0x202938, roughness: 0.55, metalness: 0.45 })
      );
      tShaft.position.y = 11;
      towerGrp.add(tShaft);

      const tDeck = new THREE.Mesh(
        new THREE.CylinderGeometry(5.8, 4.8, 4.4, 8),
        new THREE.MeshPhysicalMaterial({
          color: 0x162436,
          roughness: 0.08,
          metalness: 0.3,
          clearcoat: 1.0,
        })
      );
      tDeck.position.y = 22.8;
      towerGrp.add(tDeck);

      const tCap = new THREE.Mesh(
        new THREE.CylinderGeometry(6.2, 6.2, 0.8, 8),
        new THREE.MeshStandardMaterial({ color: 0xff6d1f, roughness: 0.35 })
      );
      tCap.position.y = 25.3;
      towerGrp.add(tCap);

      const tIdx = 8;
      towerGrp.position.set(
        track.x[tIdx] - track.nx[tIdx] * (wallOffset + 14),
        0,
        track.z[tIdx] - track.nz[tIdx] * (wallOffset + 14)
      );
      grp.add(towerGrp);

      // Pit Lane Garage Complex
      const paddock = new THREE.Mesh(
        new THREE.BoxGeometry(36, 4.8, 9),
        new THREE.MeshStandardMaterial({ color: 0x263042, roughness: 0.6, metalness: 0.35 })
      );
      const pIdx = 22;
      paddock.position.set(
        track.x[pIdx] - track.nx[pIdx] * (wallOffset + 13),
        2.4,
        track.z[pIdx] - track.nz[pIdx] * (wallOffset + 13)
      );
      paddock.rotation.y = track.h[pIdx] + Math.PI * 0.5;
      grp.add(paddock);
    }

    this.trackGroup.add(grp);
    this.trackChunkGroups[ci] = grp;
  }

  private getCarTexPack() {
    return {
      contactShadow: this.textures.contactShadow,
      underglow: this.textures.underglow,
      nitroGlow: this.textures.nitroGlow,
      headlightGlow: this.textures.headlightGlow,
      headlightBeam: this.textures.headlightBeam,
      brakeGlow: this.textures.brakeGlow,
      exhaustFlameReal: this.textures.exhaustFlameReal,
      nitroFlameReal: this.textures.nitroFlameReal,
    };
  }

  private applyCarLighting(vis: CarVisual, isShowroom: boolean) {
    const isNight = this.profile.timeOfDay === 'night';
    const isSunset = this.profile.timeOfDay === 'sunset';
    const isRain =
      this.profile.weather === 'light-rain' ||
      this.profile.weather === 'heavy-rain';
    if (isShowroom) {
      vis.headlightGlowMat.opacity = isNight ? 0.78 : isSunset || isRain ? 0.38 : 0.0;
      vis.headlightBeamMat.opacity = isNight ? 0.62 : isSunset || isRain ? 0.2 : 0.0;
      vis.brakeGlowMat.opacity = isNight ? 0.44 : isSunset ? 0.24 : 0.0;
    } else {
      vis.headlightGlowMat.opacity = isNight ? 0.85 : isSunset || isRain ? 0.58 : 0.14;
      vis.headlightBeamMat.opacity = isNight ? 0.68 : isSunset || isRain ? 0.28 : 0.0;
    }
  }

  private rebuildShowroomCar() {
    const selectedId = this.profile.selectedCar;
    const v = CAR_VARIANTS[selectedId];
    if (!isCarModelLoaded(v.model)) {
      const token = ++this.showroomLoadToken;
      void preloadCarModelAsset(v.model).then(() => {
        if (this.disposed || token !== this.showroomLoadToken || this.profile.selectedCar !== selectedId) return;
        this.rebuildShowroomCar();
        if (this.isSoftwareGl && this.mode === 'menu') this.renderMenuOnce();
      }).catch((error: unknown) => {
        console.error('Unable to stream selected car model:', error);
        this.bannerText = 'CAR MODEL DOWNLOAD FAILED';
        this.bannerTone = 'warn';
        this.bannerTimer = 3.2;
        this.emitHud();
      });
      return;
    }
    this.showroomLoadToken++;
    if (this.showroomVis) {
      this.carsGroup.remove(this.showroomVis.root);
      disposeCarVisual(this.showroomVis);
      this.showroomVis = null;
    }
    this.clearVisuals();
    const custom = getCarCustomization(this.profile, selectedId);
    const isMax = this.profile.graphics.quality === 'max';
    // Always keep MAX PBR clarity (simplifyPbr = false) on the showroom hero car so every modification is crystal clear!
    this.showroomVis = buildCarVisual(
      v,
      this.getCarTexPack(),
      isMax || (!this.isSoftwareGl && this.profile.graphics.quality !== 'low'),
      false,
      custom
    );
    this.showroomVis.bodyMat.envMapIntensity = isMax ? 1.65 : 1.42;
    this.showroomVis.wheelMat.envMapIntensity = isMax ? 1.45 : 1.25;
    const track = this.activeTrackDef.data;
    const sIdx = 6 % track.N;
    this.showroomVis.root.position.set(track.x[sIdx], 0.12, track.z[sIdx]);
    this.showroomVis.root.rotation.y = track.h[sIdx];
    this.studioGroup.position.set(track.x[sIdx], 0.12, track.z[sIdx]);
    this.studioGroup.rotation.y = track.h[sIdx];
    this.studioGroup.visible = true;
    this.applyCarLighting(this.showroomVis, true);
    this.carsGroup.add(this.showroomVis.root);
  }

  private clearVisuals() {
    for (const vis of this.visuals) {
      this.carsGroup.remove(vis.root);
      disposeCarVisual(vis);
    }
    this.visuals = [];
  }

  private setupRaceGrid() {
    if (this.showroomVis) {
      this.carsGroup.remove(this.showroomVis.root);
      disposeCarVisual(this.showroomVis);
      this.showroomVis = null;
    }
    this.studioGroup.visible = false;
    this.clearVisuals();
    this.particles.clear();
    this.skidPositions.fill(0);
    this.skidGeo.attributes.position.needsUpdate = true;

    const track = this.activeTrackDef.data;
    const rMode = this.profile.selectedRaceMode;
    const modeInfo = RACE_MODES[rMode];
    const playerCarId = this.profile.selectedCar;

    let lineup: Array<{
      id: CarVariantId;
      driverName: string;
      entryId: string;
      personality?: (typeof AI_PERSONALITIES)[number];
    }> = [];

    if (rMode === 'championship') {
      const champ = this.profile.championship;
      const pEntry = champ.standings.find((s) => s.isPlayer);
      const aiEntries = champ.standings.filter((s) => !s.isPlayer);
      lineup.push({
        id: playerCarId,
        driverName: pEntry?.name || 'You',
        entryId: 'player',
      });
      aiEntries.forEach((entry, idx) => {
        lineup.push({
          id: entry.carId === playerCarId ? CAR_IDS[(idx + 2) % CAR_IDS.length] : entry.carId,
          driverName: entry.name,
          entryId: entry.id,
          personality: AI_PERSONALITIES[idx % AI_PERSONALITIES.length],
        });
      });
    } else if (modeInfo.carsCount === 1) {
      lineup = [{ id: playerCarId, driverName: 'You', entryId: 'player' }];
    } else if (modeInfo.carsCount === 2) {
      // 1v1 AI Boss Duel
      const bossCar: CarVariantId =
        playerCarId.startsWith('sup') ? 'bugy' : 'supn';
      lineup = [
        { id: playerCarId, driverName: 'You', entryId: 'player' },
        {
          id: bossCar,
          driverName: 'Apex Rival · K. Takahashi',
          entryId: 'boss',
          personality: AI_PERSONALITIES[0],
        },
      ];
    } else {
      const rivals = CAR_IDS.filter((id) => id !== playerCarId).slice(0, 3);
      lineup = [
        { id: playerCarId, driverName: 'You', entryId: 'player' },
        ...rivals.map((id, idx) => ({
          id,
          driverName: AI_PERSONALITIES[idx % AI_PERSONALITIES.length].name,
          entryId: `ai-${idx}`,
          personality: AI_PERSONALITIES[idx % AI_PERSONALITIES.length],
        })),
      ];
    }

    this.playerIndex = 0;
    this.carEntryIds = lineup.map((l) => l.entryId);

    const slots: Array<{ idx: number; lat: number }> = [
      { idx: (track.N - 1) % track.N, lat: modeInfo.carsCount === 1 ? 0 : -3.2 },
      { idx: (track.N - 3) % track.N, lat: 3.2 },
      { idx: (track.N - 5) % track.N, lat: -3.2 },
      { idx: (track.N - 7) % track.N, lat: 3.2 },
    ];

    const carTex = this.getCarTexPack();
    const playerCustom = getCarCustomization(this.profile, playerCarId);
    const isMax = this.profile.graphics.quality === 'max';
    const shadowsOn = isMax || (!this.isSoftwareGl && this.profile.graphics.quality !== 'low');

    this.cars = lineup.map((entry, i) => {
      const st = createCarState(
        entry.id,
        entry.driverName,
        entry.personality,
        i === 0 ? playerCustom : undefined
      );
      st.lap = -1;
      st.baseLane = slots[i].lat;
      st.lane = slots[i].lat;
      placeCar(st, slots[i].idx, slots[i].lat, track);
      const vis = buildCarVisual(
        st.c,
        carTex,
        shadowsOn,
        i === 0 ? false : !isMax && this.isSoftwareGl,
        i === 0 ? playerCustom : undefined
      );
      if (i === 0 || isMax) {
        vis.bodyMat.envMapIntensity = isMax ? 1.65 : 1.42;
        vis.wheelMat.envMapIntensity = isMax ? 1.45 : 1.25;
      }
      vis.root.position.set(st.x, 0.12, st.z);
      vis.root.rotation.y = st.h;
      this.applyCarLighting(vis, false);
      this.carsGroup.add(vis.root);
      this.visuals.push(vis);
      return st;
    });

    const p = this.cars[this.playerIndex];
    this.camX = p.x - Math.sin(p.h) * 8;
    this.camY = 3.6;
    this.camZ = p.z - Math.cos(p.h) * 8;
    this.lookX = p.x;
    this.lookY = 1.5;
    this.lookZ = p.z;
    this.camera.position.set(this.camX, this.camY, this.camZ);
    this.camera.lookAt(this.lookX, this.lookY, this.lookZ);

    this.raceTimeSec = 0;
    this.modeTimeRemainingSec =
      rMode === 'drift'
        ? DRIFT_DURATION_SEC
        : rMode === 'elimination'
          ? ELIM_INTERVAL_SEC
          : 0;
    this.countdownSec = rMode === 'free-drive' ? 0 : 3.2;
    this.lastCountdownBeep = 4;
    this.prevGantryLit = -1;
    this.shakeTrauma = 0;
    this.bannerText = '';
    this.bannerTimer = 0;
    this.prevPlayerGear = 1;
    this.prevDriftBoost = false;
    this.prevPlayerNitro = false;
    this.lastPointsAwarded = [];
    this.raceCoinsCollected = 0;
    this.prevRacePos = this.cars.length;
    this.overtakeCooldown = 2.5;
    this.speedTrapPassed = [false, false];
    this.lastReward = null;
    this.resetTrackCoinsForLap();
    paintGantryLights(
      this.textures.gantryLightsCanvas,
      this.textures.gantryLightsTex,
      this.countdownSec,
      rMode === 'free-drive'
    );
  }

  private applyAtmosphere() {
    const tod = this.profile.timeOfDay;
    const weather = this.profile.weather;
    const theme = this.activeTrackDef.theme;
    const wx = getWeatherPhysics(weather);
    const isSunset = tod === 'sunset';
    const isNight = tod === 'night';
    const isRain = weather === 'light-rain' || weather === 'heavy-rain';
    const isCloudy = weather === 'cloudy' || isRain;

    const isMax = this.profile.graphics.quality === 'max';

    // Wet reflective physical asphalt shader parameters (enhanced liquid clearcoat in MAX mode)
    this.roadMat.roughness = isRain
      ? weather === 'heavy-rain'
        ? isMax
          ? 0.24
          : 0.3
        : isMax
          ? 0.32
          : 0.4
      : weather === 'cloudy'
        ? 0.78
        : isMax
          ? 0.76
          : 0.86;
    this.roadMat.metalness = isRain ? (isMax ? 0.14 : 0.1) : isMax ? 0.08 : 0.06;
    this.roadMat.clearcoat = isMax ? (isRain ? 0.52 : 0.18) : isRain ? 0.28 : 0.0;
    this.roadMat.clearcoatRoughness = isRain ? 0.28 : 0.46;
    this.roadMat.bumpScale = isMax ? 0.095 : 0.06;
    this.roadMat.envMapIntensity = isMax
      ? isRain
        ? 1.28
        : 1.0
      : isRain
        ? 1.05
        : 0.65;
    this.roadMat.needsUpdate = true;

    if (this.bloomPass) {
      this.bloomPass.strength = isNight ? 0.32 : isSunset ? 0.24 : isRain ? 0.2 : 0.16;
      this.bloomPass.threshold = isNight ? 0.94 : isSunset ? 1.0 : 1.05;
      this.bloomPass.radius = isNight ? 0.42 : 0.34;
    }

    // Select bespoke 360° HD panoramic backdrop for the active circuit (lazy-loaded on demand)
    const propStyle = theme.propStyle;
    if (propStyle === 'city') {
      this.textures.ensureCircuitPanorama('city');
      this.mountainCylMat.map = this.textures.citySkyline;
      this.mountainCylMat.color.setHex(
        isNight ? 0xffffff : isSunset ? 0xffd2b8 : 0xd8e8fa
      );
      this.mountainCyl.position.y = 224;
    } else if (propStyle === 'japan') {
      this.textures.ensureCircuitPanorama('japan');
      this.mountainCylMat.map = this.textures.japanPanorama;
      this.mountainCylMat.color.setHex(isNight ? 0x9aa9cc : isSunset ? 0xffdbce : 0xffffff);
      this.mountainCyl.position.y = 222;
    } else if (propStyle === 'coastal') {
      this.textures.ensureCircuitPanorama('coastal');
      this.mountainCylMat.map = this.textures.coastalHorizon;
      this.mountainCylMat.color.setHex(
        isNight ? 0x56719e : isRain ? 0x8ea2ba : isSunset ? 0xffcfa8 : 0xffffff
      );
      this.mountainCyl.position.y = 220;
    } else if (propStyle === 'desert') {
      this.textures.ensureCircuitPanorama('desert');
      this.mountainCylMat.map = this.textures.desertCanyon;
      this.mountainCylMat.color.setHex(
        isNight ? 0x4b5d82 : isRain ? 0x8d99a8 : isSunset ? 0xffcaa2 : 0xffffff
      );
      this.mountainCyl.position.y = 222;
    } else if (propStyle === 'gp') {
      this.textures.ensureCircuitPanorama('gp');
      this.mountainCylMat.map = this.textures.gpStadium;
      this.mountainCylMat.color.setHex(
        isNight ? 0x90a8d4 : isRain ? 0x8e9eb4 : isSunset ? 0xffd0ad : 0xffffff
      );
      this.mountainCyl.position.y = 224;
    } else {
      this.mountainCylMat.map = isSunset
        ? this.textures.mountainSunset
        : this.textures.mountainDay;
      this.mountainCylMat.color.setHex(
        isNight
          ? 0x455c82
          : isRain
            ? 0x7b8ea8
            : isSunset
              ? 0xffcaa4
              : 0xffffff
      );
      this.mountainCyl.position.y = 212;
    }
    this.mountainCylMat.needsUpdate = true;

    const fogNear = weather === 'heavy-rain' ? 140 : weather === 'light-rain' ? 210 : 360;
    const fogFar = weather === 'heavy-rain' ? 920 : weather === 'light-rain' ? 1280 : 2100;

    this.skyMat.uniforms.uCloudDensity.value =
      weather === 'heavy-rain'
        ? 0.98
        : weather === 'light-rain'
          ? 0.85
          : weather === 'cloudy'
            ? 0.72
            : 0.32;

    if (isNight) {
      this.scene.fog = new THREE.Fog(theme.fogNightHex, fogNear, fogFar);
      this.skyMat.uniforms.uTop.value.setHex(0x050918);
      this.skyMat.uniforms.uMid.value.setHex(isCloudy ? 0x101c32 : 0x0e1d3d);
      this.skyMat.uniforms.uHor.value.setHex(isCloudy ? 0x1e2c44 : 0x1b3058);
      this.skyMat.uniforms.uSunDir.value.set(-0.45, 0.42, 0.78).normalize();
      this.skyMat.uniforms.uSunCol.value.setHex(0xb8d8ff);
      this.skyMat.uniforms.uCloudCol.value.setHex(0x283e66);
      this.skyMat.uniforms.uStarIntensity.value = isCloudy ? 0.15 : 1.0;
      this.skylineCylMat.color.setHex(0x324668);

      this.hemiLight.color.setHex(0x6e9ce8);
      this.hemiLight.groundColor.setHex(0x141a28);
      this.hemiLight.intensity = 0.78;
      this.sunLight.color.setHex(0xcce2ff);
      this.sunLight.intensity = isRain ? 1.35 : 1.65;
      this.sunBaseDir.set(-140, 180, 190);
      this.sunLight.position.copy(this.sunBaseDir);
      this.fillLight.color.setHex(0x88b4ff);
      this.fillLight.intensity = 0.36;
      this.sunDiscMat.color.setHex(0xe8f4ff);
      this.sunHaloMat.color.setHex(0x7cb8ff);
      this.renderer.toneMappingExposure = isMax ? 1.08 : 1.02;
      this.scene.environment = this.getEnvMap('night');
    } else if (isSunset) {
      this.scene.fog = new THREE.Fog(
        isRain ? 0x6b6068 : theme.fogSunsetHex,
        fogNear,
        fogFar
      );
      this.skyMat.uniforms.uTop.value.setHex(isRain ? 0x242b3d : 0x1f2854);
      this.skyMat.uniforms.uMid.value.setHex(isRain ? 0x6e5b64 : 0xc46960);
      this.skyMat.uniforms.uHor.value.setHex(isRain ? 0x8f7a78 : 0xf6b274);
      this.skyMat.uniforms.uSunDir.value.set(0.65, 0.22, -0.72).normalize();
      this.skyMat.uniforms.uSunCol.value.setHex(0xffc985);
      this.skyMat.uniforms.uCloudCol.value.setHex(isRain ? 0x7b727a : 0xffc59a);
      this.skyMat.uniforms.uStarIntensity.value = isCloudy ? 0.0 : 0.12;
      this.skylineCylMat.color.setHex(0x6d505c);

      this.hemiLight.color.setHex(0xffc99e);
      this.hemiLight.groundColor.setHex(0x362822);
      this.hemiLight.intensity = 0.72;
      this.sunLight.color.setHex(0xffb474);
      this.sunLight.intensity = isRain ? 1.55 : isMax ? 2.55 : 2.25;
      this.sunBaseDir.set(210, 95, -230);
      this.sunLight.position.copy(this.sunBaseDir);
      this.fillLight.color.setHex(0x889cf0);
      this.fillLight.intensity = 0.5;
      this.sunDiscMat.color.setHex(0xffd7a1);
      this.sunHaloMat.color.setHex(0xff9b54);
      this.renderer.toneMappingExposure = isMax ? 1.04 : 0.98;
      this.scene.environment = this.getEnvMap('sunset');
    } else {
      this.scene.fog = new THREE.Fog(
        isRain ? 0x788a9e : isCloudy ? 0xa3b7cb : theme.fogDayHex,
        fogNear,
        fogFar
      );
      this.skyMat.uniforms.uTop.value.setHex(isRain ? 0x3b4a5c : isCloudy ? 0x4b74a8 : 0x286bc8);
      this.skyMat.uniforms.uMid.value.setHex(isRain ? 0x67798d : isCloudy ? 0x88a8c7 : 0x7dbdf2);
      this.skyMat.uniforms.uHor.value.setHex(isRain ? 0x8a9bad : isCloudy ? 0xb7c9da : 0xd2e7f8);
      this.skyMat.uniforms.uSunDir.value.set(0.45, 0.56, 0.4).normalize();
      this.skyMat.uniforms.uSunCol.value.setHex(0xfff6dc);
      this.skyMat.uniforms.uCloudCol.value.setHex(isRain ? 0x8c9bad : 0xf1f5f9);
      this.skyMat.uniforms.uStarIntensity.value = 0.0;
      this.skylineCylMat.color.setHex(isRain ? 0x778899 : 0xd8e5f4);

      this.hemiLight.color.setHex(isRain ? 0xa4b8cf : 0xdcf0ff);
      this.hemiLight.groundColor.setHex(0x3f4e32);
      this.hemiLight.intensity = isRain ? 0.85 : 0.68;
      this.sunLight.color.setHex(0xfff7ea);
      this.sunLight.intensity = isRain ? 1.35 : isCloudy ? 1.75 : isMax ? 2.4 : 2.05;
      this.sunBaseDir.set(160, 220, 120);
      this.sunLight.position.copy(this.sunBaseDir);
      this.fillLight.color.setHex(0x8ec4ff);
      this.fillLight.intensity = 0.45;
      this.sunDiscMat.color.setHex(0xffffff);
      this.sunHaloMat.color.setHex(0xffe4b5);
      this.renderer.toneMappingExposure = isMax ? 1.0 : isRain ? 0.98 : 0.94;
      this.scene.environment = this.getEnvMap('day');
    }

    this.sunDiscMesh.visible = !isRain;
    this.sunHaloSprite.visible = !isRain;

    if (this.showroomVis) this.applyCarLighting(this.showroomVis, true);
    for (const vis of this.visuals) this.applyCarLighting(vis, false);

    const sunDir = this.skyMat.uniforms.uSunDir.value as THREE.Vector3;
    this.sunDiscMesh.position.copy(sunDir).multiplyScalar(2200);
    this.sunDiscMesh.lookAt(0, 0, 0);
    this.sunHaloSprite.position.copy(sunDir).multiplyScalar(2180);

    // Update rain preview in showroom if raining
    if (this.mode === 'menu' && wx.wetness > 0.3) {
      this.particles.updateRain(
        0.016,
        this.camera.position.x,
        this.camera.position.y,
        this.camera.position.z,
        wx.wetness,
        this.getRainQualityScale()
      );
    } else if (wx.wetness <= 0.3) {
      this.particles.updateRain(0, 0, 0, 0, 0, 1);
    }
  }

  // --- Public UI API ---

  public setTimeOfDay(tod: TimeOfDay) {
    this.profile.timeOfDay = tod;
    saveProfile(this.profile);
    this.applyAtmosphere();
    this.emitHud();
    if (this.isSoftwareGl && this.mode === 'menu') this.renderMenuOnce();
  }

  public setWeather(weather: WeatherType) {
    this.profile.weather = weather;
    saveProfile(this.profile);
    this.applyAtmosphere();
    this.emitHud();
    if (this.isSoftwareGl && this.mode === 'menu') this.renderMenuOnce();
  }

  public setDifficulty(d: Difficulty) {
    this.profile.difficulty = d;
    saveProfile(this.profile);
    this.emitHud();
  }

  public setLaps(laps: number) {
    this.profile.laps = clamp(Math.round(laps), 2, 5);
    saveProfile(this.profile);
    this.emitHud();
  }

  public setRaceMode(modeId: RaceModeId) {
    this.profile.selectedRaceMode = modeId;
    if (modeId === 'championship') {
      if (!this.profile.championship.active || this.profile.championship.completed) {
        this.profile.championship = createFreshChampionship(this.profile.selectedCar);
        this.profile.championship.active = true;
      }
      const roundTrack =
        this.profile.championship.rounds[this.profile.championship.roundIndex] ?? 'alpine';
      if (this.profile.selectedTrack !== roundTrack) {
        this.selectTrack(roundTrack, false);
      }
    }
    saveProfile(this.profile);
    this.emitHud();
  }

  public selectTrack(id: TrackId, applyDefaults = true) {
    this.profile.selectedTrack = id;
    this.activeTrackDef = getTrackDefinition(id);
    if (applyDefaults) {
      this.profile.timeOfDay = this.activeTrackDef.defaultTod;
      this.profile.weather = this.activeTrackDef.defaultWeather;
    }
    saveProfile(this.profile);
    this.rebuildTrackWorld();
    if (this.mode === 'menu') {
      this.rebuildShowroomCar();
      this.applyAtmosphere();
      if (this.isSoftwareGl) this.renderMenuOnce();
    }
    this.emitHud();
  }

  private getTodayIso(): string {
    return new Date().toISOString().slice(0, 10);
  }

  public isCarUnlocked(id: CarVariantId): boolean {
    const v = CAR_VARIANTS[id];
    if (!v.coinPrice && !v.diamondPrice) return true;
    return this.profile.unlockedCars.includes(id);
  }

  public unlockCar(id: CarVariantId, currency: 'coins' | 'diamonds'): boolean {
    this.audio.unlock();
    if (this.isCarUnlocked(id)) return true;
    const v = CAR_VARIANTS[id];
    if (currency === 'coins') {
      const price = v.coinPrice ?? 0;
      if (price <= 0 || this.profile.wallet.coins < price) return false;
      this.profile.wallet.coins -= price;
    } else {
      const price = v.diamondPrice ?? 0;
      if (price <= 0 || this.profile.wallet.diamonds < price) return false;
      this.profile.wallet.diamonds -= price;
    }
    this.profile.unlockedCars = Array.from(
      new Set([...this.profile.unlockedCars, id])
    );
    this.profile.selectedCar = id;
    saveProfile(this.profile);
    this.audio.playDiamondPurchase();
    if (this.mode === 'menu') {
      this.rebuildShowroomCar();
      if (this.isSoftwareGl) this.renderMenuOnce();
    }
    this.emitHud();
    return true;
  }

  public purchaseDiamondPack(packId: DiamondPack['id']): boolean {
    this.audio.unlock();
    const res = applyDiamondPackPurchase(this.profile.wallet, packId);
    if (!res) return false;
    this.profile.wallet = res.wallet;
    saveProfile(this.profile);
    this.audio.playDiamondPurchase();
    this.emitHud();
    return true;
  }

  public exchangeCoinBundle(bundleId: CoinBundle['id']): boolean {
    this.audio.unlock();
    const res = applyCoinBundleExchange(this.profile.wallet, bundleId);
    if (!res) return false;
    this.profile.wallet = res.wallet;
    saveProfile(this.profile);
    this.audio.playCoinChime();
    this.emitHud();
    return true;
  }

  public claimDailyReward(): boolean {
    this.audio.unlock();
    const res = claimDailyBonus(this.profile.wallet, this.getTodayIso());
    if (!res) return false;
    this.profile.wallet = res.wallet;
    saveProfile(this.profile);
    this.audio.playDiamondPurchase();
    this.emitHud();
    return true;
  }

  public claimMission(missionId: MissionItem['id']): boolean {
    this.audio.unlock();
    const mission = this.profile.missions.find((m) => m.id === missionId);
    if (!mission || mission.claimed || mission.progress < mission.target) {
      return false;
    }
    mission.claimed = true;
    this.profile.wallet.coins += mission.rewardCoins;
    this.profile.wallet.diamonds += mission.rewardDiamonds;
    this.profile.wallet.totalCoinsEarned += mission.rewardCoins;
    this.profile.wallet.totalDiamondsEarned += mission.rewardDiamonds;
    saveProfile(this.profile);
    this.audio.playDiamondPurchase();
    this.emitHud();
    return true;
  }

  public selectCar(id: CarVariantId) {
    if (this.profile.selectedCar === id) return;
    this.profile.selectedCar = id;
    saveProfile(this.profile);
    if (this.mode === 'menu') {
      this.rebuildShowroomCar();
      if (this.isSoftwareGl) this.renderMenuOnce();
    }
    this.emitHud();
  }

  public updateCustomization(patch: Partial<CarCustomization>) {
    this.audio.unlock();
    const carId = this.profile.selectedCar;
    const current = getCarCustomization(this.profile, carId);

    // Check if this performance upgrade needs to be purchased with Coins or Diamonds
    const owned = new Set(this.profile.ownedMods[carId] ?? []);
    const factoryDefaults = CAR_VARIANTS[carId]?.defaultCustom ?? {};
    const checkKeys: Array<[string, boolean]> = [];
    if (patch.engineStage !== undefined && patch.engineStage !== factoryDefaults.engineStage) {
      checkKeys.push([`engineStage:${patch.engineStage}`, true]);
    }
    if (patch.exhaustStyle !== undefined && patch.exhaustStyle !== factoryDefaults.exhaustStyle) {
      checkKeys.push([`exhaustStyle:${patch.exhaustStyle}`, true]);
    }
    if (patch.spoilerStyle !== undefined && patch.spoilerStyle !== factoryDefaults.spoilerStyle) {
      checkKeys.push([`spoilerStyle:${patch.spoilerStyle}`, true]);
    }
    if (patch.bodyKit !== undefined && patch.bodyKit !== factoryDefaults.bodyKit) {
      checkKeys.push([`bodyKit:${patch.bodyKit}`, true]);
    }

    for (const [modKey] of checkKeys) {
      const price = getModPrice(modKey);
      if (price && !owned.has(modKey)) {
        if (this.profile.wallet.coins >= price.coins) {
          this.profile.wallet.coins -= price.coins;
          owned.add(modKey);
          this.audio.playCoinChime();
        } else if (price.diamonds && this.profile.wallet.diamonds >= price.diamonds) {
          this.profile.wallet.diamonds -= price.diamonds;
          owned.add(modKey);
          this.audio.playDiamondPurchase();
        } else {
          // Not enough currency to unlock this paid performance part
          this.emitHud();
          return;
        }
      }
    }
    this.profile.ownedMods[carId] = Array.from(owned);

    const next: CarCustomization = {
      ...current,
      ...patch,
      plateText:
        patch.plateText !== undefined
          ? sanitizePlateText(patch.plateText)
          : current.plateText,
    };
    this.profile.customizations[carId] = next;
    saveProfile(this.profile);

    // Distinct mechanical sound effect per modification category
    if (patch.engineStage !== undefined) {
      this.audio.playModInstall('engine');
    } else if (patch.exhaustStyle !== undefined) {
      this.audio.playModInstall('exhaust');
      this.revFlashTimer = 0.72;
    } else if (patch.spoilerStyle !== undefined || patch.bodyKit !== undefined) {
      this.audio.playModInstall('aero');
    } else if (
      patch.wheelStyle !== undefined ||
      patch.wheelHex !== undefined ||
      patch.caliperHex !== undefined ||
      patch.stance !== undefined
    ) {
      this.audio.playModInstall('wheel');
    } else if (patch.plateText === undefined) {
      this.audio.playModInstall('paint');
    }

    if (this.mode === 'menu') {
      this.rebuildShowroomCar();
      if (this.isSoftwareGl) this.renderMenuOnce();
    }
    this.emitHud();
  }

  public resetCarCustomization() {
    const carId = this.profile.selectedCar;
    const factoryDefaults = CAR_VARIANTS[carId]?.defaultCustom ?? {};
    this.profile.customizations[carId] = {
      ...DEFAULT_CUSTOMIZATION,
      ...factoryDefaults,
    };
    saveProfile(this.profile);
    if (this.mode === 'menu') {
      this.rebuildShowroomCar();
      if (this.isSoftwareGl) this.renderMenuOnce();
    }
    this.emitHud();
  }

  public setGarageCameraAngle(angle: GarageCamAngle) {
    this.garageCamAngle = angle;
    const track = this.activeTrackDef.data;
    const sIdx = 6 % track.N;
    // Track car forward heading in XZ is (sin(h), cos(h)), so camera polar angle in (cos(a), sin(a))
    // pointing directly in front of the car is atan2(cos(h), sin(h)) = PI/2 - h.
    const frontAng = Math.PI * 0.5 - track.h[sIdx];
    if (angle === 'front') {
      this.garageCamTargetAngle = frontAng - 0.52;
    } else if (angle === 'rear') {
      this.garageCamTargetAngle = frontAng + Math.PI - 0.42;
    } else if (angle === 'wheels') {
      this.garageCamTargetAngle = frontAng - Math.PI * 0.5 + 0.16;
    } else if (angle === 'engine') {
      this.garageCamTargetAngle = frontAng - 0.72;
    }
    if (this.isSoftwareGl && this.mode === 'menu') {
      this.showroomAngle = this.garageCamTargetAngle;
      this.updateCamera(0.25);
      this.renderMenuOnce();
    }
  }

  public previewEngineRev() {
    this.audio.unlock();
    const variant = CAR_VARIANTS[this.profile.selectedCar];
    const custom = getCarCustomization(this.profile, this.profile.selectedCar);
    this.audio.playGarageRev(
      variant.soundId,
      custom.engineStage,
      custom.exhaustStyle
    );
    this.revFlashTimer = 1.25;
    if (this.isSoftwareGl && this.mode === 'menu') {
      this.renderMenuOnce();
    }
  }

  public captureGaragePhoto() {
    try {
      this.renderScene();
      const dataUrl = this.renderer.domElement.toDataURL('image/png');
      const custom = getCarCustomization(this.profile, this.profile.selectedCar);
      const safePlate = (custom.plateText || this.profile.selectedCar)
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `apex-duel-${this.profile.selectedCar}-${safePlate || 'photo'}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch {
      // Ignore if canvas export is blocked
    }
  }

  public exportProfileBackup() {
    try {
      const json = serializeProfileExport(this.profile);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'apex-duel-garage-save.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      // Ignore download errors
    }
  }

  public importProfileBackup(json: string): boolean {
    const imported = parseProfileImport(json);
    if (!imported) return false;
    this.profile = imported;
    saveProfile(this.profile);
    this.activeTrackDef = getTrackDefinition(this.profile.selectedTrack);
    this.audio.applySettings(this.profile.audio);
    this.rebuildTrackWorld();
    this.applyQualitySettings(this.profile.graphics.quality);
    if (this.mode === 'menu') {
      this.rebuildShowroomCar();
    }
    this.applyAtmosphere();
    this.emitHud();
    if (this.isSoftwareGl && this.mode === 'menu') {
      this.renderMenuOnce();
    }
    return true;
  }

  public updateAudioSettings(patch: Partial<AudioSettings>) {
    this.profile.audio = { ...this.profile.audio, ...patch };
    this.audio.applySettings(this.profile.audio);
    saveProfile(this.profile);
    this.emitHud();
  }

  public updateGraphicsSettings(patch: Partial<GraphicsSettings>) {
    const prevQ = this.profile.graphics.quality;
    this.profile.graphics = { ...this.profile.graphics, ...patch };
    this.applyQualitySettings(this.profile.graphics.quality);
    if (patch.quality && patch.quality !== prevQ) {
      this.applyAtmosphere();
      if (this.mode === 'menu') {
        this.rebuildShowroomCar();
      }
      if (this.isSoftwareGl && this.mode === 'menu') {
        this.renderMenuOnce();
      }
    }
    saveProfile(this.profile);
    this.emitHud();
  }

  public resetChampionship() {
    this.profile.championship = createFreshChampionship(this.profile.selectedCar);
    this.profile.championship.active = true;
    this.selectTrack(this.profile.championship.rounds[0], true);
    saveProfile(this.profile);
    this.emitHud();
  }

  public advanceChampionshipRound() {
    if (
      this.profile.selectedRaceMode === 'championship' &&
      !this.profile.championship.completed
    ) {
      const nextTrack =
        this.profile.championship.rounds[this.profile.championship.roundIndex] ?? 'alpine';
      this.selectTrack(nextTrack, true);
      this.startRace();
    }
  }

  public cycleCamera() {
    this.cameraMode = ((this.cameraMode + 1) % 6) as CameraMode;
    this.emitHud();
  }

  public toggleMute() {
    this.updateAudioSettings({ muted: !this.profile.audio.muted });
  }

  public setTouchControl(key: keyof ControlInput, value: number) {
    this.audio.unlock();
    this.touchState[key] = value;
  }

  private wakeLoopNow() {
    if (!this.isSoftwareGl || this.disposed || this.pageHidden) return;
    if (this.paceTimer !== null) {
      clearTimeout(this.paceTimer);
      this.paceTimer = null;
    }
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.prevMs = performance.now();
    this.rafId = requestAnimationFrame(this.frameLoop);
  }

  public startRace() {
    this.audio.unlock();
    if (!this.isCarUnlocked(this.profile.selectedCar)) {
      this.profile.selectedCar = this.profile.unlockedCars[0] ?? 'sup';
      saveProfile(this.profile);
    }

    if (this.profile.selectedRaceMode === 'championship') {
      if (!this.profile.championship.active || this.profile.championship.completed) {
        this.profile.championship = createFreshChampionship(this.profile.selectedCar);
        this.profile.championship.active = true;
      }
      const roundTrack = this.profile.championship.rounds[this.profile.championship.roundIndex] ?? 'alpine';
      if (this.activeTrackDef.id !== roundTrack) {
        this.activeTrackDef = getTrackDefinition(roundTrack);
        this.profile.selectedTrack = roundTrack;
        this.rebuildTrackWorld();
        this.applyAtmosphere();
      }
    }

    const token = ++this.raceLoadToken;
    const isLight = this.isMobileGpu || this.isSoftwareGl || this.profile.graphics.quality === 'low' || this.profile.graphics.quality === 'medium';
    const ahead = isLight ? 2 : 3;
    const visible = getVisibleChunkIndices(0, NCH, ahead, 1);
    const missing = [...visible].filter((ci) => !this.trackChunkGroups[ci]);
    this.mode = 'loading';
    this.loadingProgress = 0.03;
    this.loadingStage = 'Streaming high-detail vehicle geometry…';
    this.audio.silence();
    this.emitHud();
    this.wakeLoopNow();
    void this.loadRaceAssetsAndSectors(token, missing);
  }

  private async loadRaceAssetsAndSectors(token: number, missing: number[]) {
    try {
      // The selected car is already loaded for the garage. The second model is
      // streamed here only because AI opponents may use either base chassis.
      const selectedModel = CAR_VARIANTS[this.profile.selectedCar].model;
      const otherModel = selectedModel === 'sup' ? 'bug' : 'sup';
      await Promise.all([
        preloadCarModelAsset(selectedModel),
        preloadCarModelAsset(otherModel),
      ]);
    } catch (error) {
      if (this.disposed || token !== this.raceLoadToken) return;
      console.error('Unable to stream race vehicle geometry:', error);
      this.mode = 'menu';
      this.loadingProgress = 0;
      this.loadingStage = 'Vehicle assets could not be loaded. Check connection and retry.';
      this.bannerText = 'RACE ASSET LOAD FAILED';
      this.bannerTone = 'warn';
      this.bannerTimer = 3.5;
      this.emitHud();
      return;
    }
    if (this.disposed || token !== this.raceLoadToken || this.mode !== 'loading') return;

    this.loadingProgress = 0.12;
    this.loadingStage = 'Vehicle systems ready · streaming track sectors…';
    this.emitHud();
    let next = 0;
    const loadSector = () => {
      if (this.disposed || token !== this.raceLoadToken || this.mode !== 'loading') return;
      if (next < missing.length) {
        const chunkIndex = missing[next++];
        this.buildChunk(chunkIndex);
        const built = this.trackChunkGroups[chunkIndex];
        if (built) built.visible = true;
        this.loadingProgress = 0.12 + (next / Math.max(1, missing.length)) * 0.62;
        this.loadingStage = `STREAMING SECTOR ${next}/${Math.max(1, missing.length)} · ${this.activeTrackDef.name.toUpperCase()}`;
        this.emitHud();
        window.setTimeout(loadSector, this.isMobileGpu ? 26 : 10);
        return;
      }
      this.updateVisibleTrackChunks(0, false);
      this.loadingProgress = 0.82;
      this.loadingStage = 'Building grid, rivals and vehicle systems…';
      this.emitHud();
      window.setTimeout(async () => {
        if (this.disposed || token !== this.raceLoadToken || this.mode !== 'loading') return;
        this.setupRaceGrid();
        this.loadingProgress = 0.93;
        this.loadingStage = 'Pre-compiling vehicle and track shaders…';
        this.emitHud();
        // Compile shaders during the loading reveal to avoid first-corner GPU stutter.
        // Some WebGL drivers reject async compilation; race startup must still continue.
        try {
          await this.renderer.compileAsync(this.scene, this.camera);
        } catch {
          // Fall back to normal on-demand shader compilation on older mobile drivers.
        }
        if (this.disposed || token !== this.raceLoadToken || this.mode !== 'loading') return;
        this.launchRpmRatio = 0.16;
        this.launchZoneActive = false;
        this.loadingProgress = 1;
        this.loadingStage = 'Systems ready · green light imminent';
        this.mode = this.profile.selectedRaceMode === 'free-drive' ? 'race' : 'count';
        if (this.mode === 'race') this.audio.setMusicPlaying(true);
        this.emitHud();
        this.wakeLoopNow();
      }, 80);
    };
    // Keep a short branded reveal even when all nearby sectors are already cached.
    window.setTimeout(loadSector, 140);
  }

  public togglePause() {
    if (this.mode === 'race' || this.mode === 'count') {
      this.pausedFromMode = this.mode;
      this.mode = 'pause';
      this.touchState = { st: 0, th: 0, br: 0, hb: 0, nt: 0 };
      this.audio.silence();
      this.emitHud();
    } else if (this.mode === 'pause') {
      this.mode = this.pausedFromMode;
      if (this.mode === 'race') this.audio.setMusicPlaying(true);
      this.emitHud();
      this.wakeLoopNow();
    }
  }

  public restartRace() {
    this.startRace();
  }

  public returnToGarage() {
    this.raceLoadToken++;
    this.loadingProgress = 0;
    this.mode = 'menu';
    this.audio.silence();
    this.particles.clear();
    this.updateVisibleTrackChunks(0, true);
    this.rebuildShowroomCar();
    this.applyAtmosphere();
    this.emitHud();
    if (this.isSoftwareGl) this.renderMenuOnce();
  }

  public recoverPlayer() {
    if (this.mode === 'race' && this.cars[this.playerIndex]) {
      recoverCar(this.cars[this.playerIndex], this.activeTrackDef.data);
    }
  }

  private getBodyState(): BodyState {
    if (this.mode === 'menu') return 'title';
    if (this.mode === 'pause') return 'paused';
    if (this.mode === 'done') return 'gameover';
    return 'playing';
  }

  private getActiveTotalLaps(): number {
    const rMode = this.profile.selectedRaceMode;
    if (rMode === 'free-drive' || rMode === 'drift' || rMode === 'elimination') {
      return 99;
    }
    if (rMode === 'time-trial') return 3;
    return this.profile.laps;
  }

  private getPlayerInput(): ControlInput {
    const k = this.keys;
    // Standard Android / Bluetooth gamepad mapping, polled without extra listeners.
    let padSteer = 0;
    let padThrottle = 0;
    let padBrake = 0;
    let padHandbrake = 0;
    let padNitro = 0;
    if (typeof navigator.getGamepads === 'function') {
      const pad = Array.from(navigator.getGamepads()).find((candidate) => candidate?.connected);
      if (pad) {
        const axis = pad.axes[0] ?? 0;
        const magnitude = Math.abs(axis);
        padSteer = magnitude < 0.14 ? 0 : -Math.sign(axis) * clamp((magnitude - 0.14) / 0.86, 0, 1);
        padThrottle = Math.max(pad.buttons[7]?.value ?? 0, pad.buttons[7]?.pressed ? 1 : 0);
        padBrake = Math.max(pad.buttons[6]?.value ?? 0, pad.buttons[6]?.pressed ? 1 : 0);
        padHandbrake = pad.buttons[0]?.pressed ? 1 : 0; // A / Cross
        padNitro = pad.buttons[4]?.pressed ? 1 : 0; // Left shoulder
      }
    }

    const st = clamp(
      (k['KeyA'] || k['ArrowLeft'] ? 1 : 0) -
        (k['KeyD'] || k['ArrowRight'] ? 1 : 0) +
        this.touchState.st +
        padSteer,
      -1,
      1
    );
    const keyTh = k['KeyW'] || k['ArrowUp'] ? 1 : 0;
    const keyBr = k['KeyS'] || k['ArrowDown'] ? 1 : 0;
    const th = clamp(Math.max(keyTh, this.touchState.th, padThrottle), 0, 1);
    const br = clamp(Math.max(keyBr, this.touchState.br, padBrake), 0, 1);
    const hb = k['Space'] || this.touchState.hb > 0 || padHandbrake > 0 ? 1 : 0;
    const nt =
      k['ShiftLeft'] || k['ShiftRight'] || k['KeyN'] || this.touchState.nt > 0 || padNitro > 0
        ? 1
        : 0;
    return { st, th, br, hb, nt };
  }

  private addSkidSegment(c: CarState) {
    const offX = Math.cos(c.h) * 0.72;
    const offZ = -Math.sin(c.h) * 0.72;
    const rx = Math.sin(c.h) * 1.3;
    const rz = Math.cos(c.h) * 1.3;
    const fwX = Math.sin(c.h) * 0.6;
    const fwZ = Math.cos(c.h) * 0.6;

    for (const sgn of [-1, 1]) {
      const px = c.x - rx + offX * sgn;
      const pz = c.z - rz + offZ * sgn;
      const qx = px - fwX;
      const qz = pz - fwZ;
      const wX = Math.cos(c.h) * 0.14;
      const wZ = -Math.sin(c.h) * 0.14;

      const base = this.skidHead * 12;
      this.skidPositions[base] = px - wX;
      this.skidPositions[base + 1] = 0.135;
      this.skidPositions[base + 2] = pz - wZ;

      this.skidPositions[base + 3] = px + wX;
      this.skidPositions[base + 4] = 0.135;
      this.skidPositions[base + 5] = pz + wZ;

      this.skidPositions[base + 6] = qx + wX;
      this.skidPositions[base + 7] = 0.135;
      this.skidPositions[base + 8] = qz + wZ;

      this.skidPositions[base + 9] = qx - wX;
      this.skidPositions[base + 10] = 0.135;
      this.skidPositions[base + 11] = qz - wZ;

      const shade = c.off ? 0.28 : 0.08;
      for (let v = 0; v < 4; v++) {
        this.skidColors[base + v * 3] = shade;
        this.skidColors[base + v * 3 + 1] = c.off ? 0.22 : 0.08;
        this.skidColors[base + v * 3 + 2] = c.off ? 0.12 : 0.09;
      }
      this.skidHead = (this.skidHead + 1) % SKID_MAX;
    }
    this.skidGeo.attributes.position.needsUpdate = true;
    this.skidGeo.attributes.color.needsUpdate = true;
  }

  private finalizeRace(reasonHeadline?: string, reasonSubline?: string) {
    if (this.mode === 'done') return;
    this.mode = 'done';

    const pCar = this.cars[this.playerIndex];
    const rMode = this.profile.selectedRaceMode;
    const trackId = this.activeTrackDef.id;
    const pos = getPlayerPosition(this.cars, pCar);
    const standings = getStandings(this.cars);

    if (!pCar.fin) pCar.fin = this.raceTimeSec;

    // Update career stats & track records
    this.profile.stats.racesCompleted += 1;
    if (
      (rMode === 'drift' && pCar.driftScore >= 4200) ||
      (rMode !== 'drift' && rMode !== 'free-drive' && pos === 1 && !pCar.eliminated)
    ) {
      this.profile.stats.wins += 1;
    }
    this.profile.stats.totalDriftScore += pCar.driftScore;
    if (pCar.topSpeedKmh > this.profile.stats.topSpeedKmh) {
      this.profile.stats.topSpeedKmh = pCar.topSpeedKmh;
    }

    const rec = this.profile.records[trackId] ?? {
      bestLapSec: 0,
      bestRaceSec: 0,
      bestDriftScore: 0,
    };
    if (pCar.best > 0 && (!rec.bestLapSec || pCar.best < rec.bestLapSec)) {
      rec.bestLapSec = pCar.best;
    }
    if (
      (rMode === 'quick' || rMode === 'championship' || rMode === 'ai-challenge') &&
      (!rec.bestRaceSec || pCar.fin < rec.bestRaceSec)
    ) {
      rec.bestRaceSec = pCar.fin;
    }
    if (pCar.driftScore > rec.bestDriftScore) {
      rec.bestDriftScore = pCar.driftScore;
    }
    this.profile.records[trackId] = rec;

    // Championship scoring
    this.lastPointsAwarded = [];
    if (rMode === 'championship') {
      const orderedIds = standings.map((car) => {
        const idx = this.cars.indexOf(car);
        return this.carEntryIds[idx] ?? 'ai-0';
      });
      this.lastPointsAwarded = standings.map((_, i) => CHAMPIONSHIP_POINTS[i] ?? 1);
      this.profile.championship = awardChampionshipPoints(
        this.profile.championship,
        orderedIds
      );
    }

    // Calculate & credit Win, Coin & Diamond Economy Payouts + Mission Progress
    this.lastReward = calculateRaceRewards({
      raceMode: rMode,
      position: pos,
      totalCars: this.cars.length,
      difficulty: this.profile.difficulty,
      lapsCompleted: Math.max(0, pCar.lap),
      driftScore: pCar.driftScore,
      topSpeedKmh: pCar.topSpeedKmh,
      eliminated: pCar.eliminated,
      prevWinStreak: this.profile.wallet.winStreak,
      onTrackCoins: this.raceCoinsCollected,
    });
    this.profile.wallet.coins += this.lastReward.totalCoins;
    this.profile.wallet.diamonds += this.lastReward.diamondsEarned;
    this.profile.wallet.winStreak = this.lastReward.winStreak;
    this.profile.wallet.totalCoinsEarned += this.lastReward.totalCoins;
    this.profile.wallet.totalDiamondsEarned += this.lastReward.diamondsEarned;

    // Update motorsport missions
    for (const m of this.profile.missions) {
      if (m.claimed) continue;
      if (m.id === 'win-race' && this.lastReward.won) {
        m.progress = Math.min(m.target, m.progress + 1);
      } else if (m.id === 'hit-300') {
        m.progress = Math.min(m.target, Math.max(m.progress, pCar.topSpeedKmh));
      } else if (m.id === 'drift-2500') {
        m.progress = Math.min(m.target, m.progress + pCar.driftScore);
      }
    }

    saveProfile(this.profile);

    // Headlines per mode
    if (reasonHeadline) {
      this.resultHeadline = reasonHeadline;
      this.resultSubline = reasonSubline ?? '';
    } else if (rMode === 'drift') {
      const rank = getDriftChallengeRank(pCar.driftScore);
      this.resultHeadline = `Drift Challenge · ${rank.tier} Rank`;
      this.resultSubline = `Final Drift Score ${pCar.driftScore.toLocaleString()} pts · Top ${pCar.topSpeedKmh} km/h · Best Track Drift ${rec.bestDriftScore.toLocaleString()} pts`;
    } else if (rMode === 'time-trial') {
      const bestStr = pCar.best > 0 ? formatRaceTime(pCar.best) : '--:--';
      this.resultHeadline = 'Time Trial Complete';
      this.resultSubline = `Best Lap ${bestStr} · Circuit Record ${rec.bestLapSec > 0 ? formatRaceTime(rec.bestLapSec) : bestStr} · Top ${pCar.topSpeedKmh} km/h`;
    } else if (rMode === 'championship') {
      const champ = this.profile.championship;
      const leader = champ.standings[0];
      this.resultHeadline = champ.completed
        ? leader?.isPlayer
          ? 'Championship Winner!'
          : `Championship Complete · ${formatOrdinal(champ.standings.findIndex((s) => s.isPlayer) + 1)}`
        : `Round ${champ.roundIndex}/5 · ${formatOrdinal(pos)} Place`;
      this.resultSubline = `Finish ${formatRaceTime(pCar.fin)} · Best Lap ${pCar.best > 0 ? formatRaceTime(pCar.best) : '--:--'} · Top ${pCar.topSpeedKmh} km/h`;
    } else {
      this.resultHeadline =
        pos === 1 ? 'Victory · 1st Place' : `${formatOrdinal(pos)} Place Finish`;
      const bestLabel = pCar.best > 0 ? formatRaceTime(pCar.best) : '--:--';
      const driftStr = pCar.driftScore > 0 ? ` · Drift ${pCar.driftScore} pts` : '';
      this.resultSubline = `${DIFFICULTY_SPECS[this.profile.difficulty].label} · ${this.activeTrackDef.name} · Finish ${formatRaceTime(pCar.fin)} · Best ${bestLabel} · Top ${pCar.topSpeedKmh} km/h${driftStr}`;
    }

    const isVictory =
      rMode === 'drift'
        ? pCar.driftScore >= 4200
        : pos === 1 && !pCar.eliminated;
    this.audio.silence();
    this.audio.playFinishFanfare(isVictory);
    if (this.lastReward.totalCoins > 0) {
      this.audio.playCoinChime();
    }
    this.emitHud();
  }

  private stepSimulation(dt: number) {
    const track = this.activeTrackDef.data;
    const weather = this.profile.weather;
    const wx = getWeatherPhysics(weather);
    const rMode = this.profile.selectedRaceMode;
    const totalLaps = this.getActiveTotalLaps();

    if (this.mode === 'count') {
      this.countdownSec -= dt;
      // Launch Control: revving the accelerator pedal or W/ArrowUp builds launch RPM
      const u = this.getPlayerInput();
      if (u.th > 0.05) {
        const targetRpm = clamp(0.28 + u.th * 0.72, 0.25, 0.99);
        const jitter =
          this.launchRpmRatio > 0.92 ? Math.sin(this.totalClockSec * 46) * 0.035 : 0;
        this.launchRpmRatio = clamp(
          this.launchRpmRatio + (targetRpm - this.launchRpmRatio) * Math.min(1, dt * 3.4) + jitter * dt * 8,
          0.16,
          0.99
        );
      } else {
        this.launchRpmRatio = clamp(this.launchRpmRatio - dt * 0.62, 0.16, 0.99);
      }
      this.launchZoneActive =
        this.launchRpmRatio >= 0.62 && this.launchRpmRatio <= 0.9;

      // Subtle launch-control chassis rumble & photorealistic exhaust pulse on player car
      const pVis = this.visuals[this.playerIndex];
      if (pVis) {
        const pulseFire =
          this.launchRpmRatio > 0.84 && Math.sin(this.totalClockSec * 40) > 0.15;
        pVis.nitroGroup.visible = pulseFire;
        if (pulseFire && pVis.flameMat) {
          pVis.flameMat.uniforms.uTime.value = this.totalClockSec;
          pVis.flameMat.uniforms.uIntensity.value = 0.88;
          pVis.flameMat.uniforms.uBlueMode.value = 0.15;
        }
        if (pVis.engineGlowMat) {
          pVis.engineGlowMat.emissiveIntensity = 0.35 + this.launchRpmRatio * 1.45;
        }
        pVis.chassis.rotation.z =
          u.th > 0.1 ? Math.sin(this.totalClockSec * 38) * 0.011 * this.launchRpmRatio : 0;
      }

      const ceilSec = Math.ceil(this.countdownSec);
      if (ceilSec < this.lastCountdownBeep && ceilSec >= 0) {
        this.lastCountdownBeep = ceilSec;
        this.audio.playCountdownTone(ceilSec === 0);
      }
      const litPods = Math.max(0, 4 - ceilSec);
      if (litPods !== this.prevGantryLit) {
        this.prevGantryLit = litPods;
        paintGantryLights(
          this.textures.gantryLightsCanvas,
          this.textures.gantryLightsTex,
          this.countdownSec,
          false
        );
      }
      if (this.countdownSec <= 0) {
        this.mode = 'race';
        this.audio.setMusicPlaying(true);
        paintGantryLights(
          this.textures.gantryLightsCanvas,
          this.textures.gantryLightsTex,
          0,
          true
        );
        // Evaluate Launch Control start boost
        const pStart = this.cars[this.playerIndex];
        if (pStart && u.th > 0.15) {
          const fx = Math.sin(pStart.h);
          const fz = Math.cos(pStart.h);
          if (this.launchRpmRatio >= 0.62 && this.launchRpmRatio <= 0.9) {
            pStart.vx += fx * 16.5;
            pStart.vz += fz * 16.5;
            pStart.s = Math.hypot(pStart.vx, pStart.vz);
            pStart.driftBoostTimer = 1.65;
            pStart.nitro = Math.min(100, pStart.nitro + 15);
            this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.32);
            this.audio.playExhaustPop(1.35, 0);
            this.audio.playExhaustPop(1.05, 0.08);
            this.showBanner('PERFECT LAUNCH! +SURGE', 'boost', 2.4);
          } else if (this.launchRpmRatio > 0.9) {
            pStart.vx += fx * 6.5;
            pStart.vz += fz * 6.5;
            pStart.s = Math.hypot(pStart.vx, pStart.vz);
            this.showBanner('WHEELSPIN START', 'warn', 1.8);
          } else if (this.launchRpmRatio >= 0.42) {
            pStart.vx += fx * 9.5;
            pStart.vz += fz * 9.5;
            pStart.s = Math.hypot(pStart.vx, pStart.vz);
            this.showBanner('GOOD LAUNCH!', 'info', 1.8);
          }
        }
        this.launchZoneActive = false;
      }
    }

    if (this.mode !== 'race') return;

    if (this.bannerTimer > 0) {
      this.bannerTimer = Math.max(0, this.bannerTimer - dt);
      if (this.bannerTimer <= 0) this.bannerText = '';
    }

    this.raceTimeSec += dt;
    const diffSpec = DIFFICULTY_SPECS[this.profile.difficulty];
    const pCar = this.cars[this.playerIndex];

    // Stream only nearby map chunks around the player car for peak FPS!
    const playerChunk = Math.floor(pCar.idx / getChunkSize(track)) % NCH;
    if (playerChunk !== this.lastVisibleCenterChunk) {
      this.updateVisibleTrackChunks(playerChunk, false);
    }

    // Update spinning 3D collectible Golden Coins on track
    this.updateTrackCoins(pCar);

    // Overtake Coin Bonus (+150 Coins when passing a rival cleanly!)
    if (this.overtakeCooldown > 0) {
      this.overtakeCooldown = Math.max(0, this.overtakeCooldown - dt);
    }
    if (this.cars.length > 1 && this.raceTimeSec > 2.8) {
      const curPos = getPlayerPosition(this.cars, pCar);
      if (curPos < this.prevRacePos && this.overtakeCooldown <= 0) {
        this.raceCoinsCollected += 150;
        this.overtakeCooldown = 3.0;
        this.audio.playCoinChime();
        this.showBanner('OVERTAKE! +150 COINS', 'boost', 1.6);
      }
      this.prevRacePos = curPos;
    }

    // Speed Trap Radar Gate Bonuses (2 speed traps per lap at ~33% and ~68% track length)
    const speedKmhNow = Math.round(Math.abs(pCar.s) * 3.6);
    const trapA = Math.floor(track.N * 0.33);
    const trapB = Math.floor(track.N * 0.68);
    if (!this.speedTrapPassed[0] && Math.abs(pCar.idx - trapA) < 5 && speedKmhNow >= 230) {
      this.speedTrapPassed[0] = true;
      this.raceCoinsCollected += 200;
      this.audio.playCoinChime();
      this.showBanner(`SPEED TRAP ${speedKmhNow} KM/H · +200 COINS`, 'best', 1.8);
    } else if (!this.speedTrapPassed[1] && Math.abs(pCar.idx - trapB) < 5 && speedKmhNow >= 230) {
      this.speedTrapPassed[1] = true;
      this.raceCoinsCollected += 200;
      this.audio.playCoinChime();
      this.showBanner(`SPEED TRAP ${speedKmhNow} KM/H · +200 COINS`, 'best', 1.8);
    }

    // Mode timers (Drift Challenge & Elimination Race)
    if (rMode === 'drift') {
      this.modeTimeRemainingSec = Math.max(0, this.modeTimeRemainingSec - dt);
      if (this.modeTimeRemainingSec <= 0) {
        this.finalizeRace();
        return;
      }
    } else if (rMode === 'elimination') {
      this.modeTimeRemainingSec -= dt;
      if (this.modeTimeRemainingSec <= 0) {
        const victim = findEliminationCandidate(this.cars);
        if (victim) {
          victim.eliminated = true;
          this.audio.playImpact(14);
          if (victim === pCar) {
            this.finalizeRace(
              'Eliminated!',
              `Knocked out in ${formatOrdinal(getPlayerPosition(this.cars, pCar))} place · Survived ${formatRaceTime(this.raceTimeSec)}`
            );
            return;
          } else {
            this.showBanner(`${victim.driverName} ELIMINATED!`, 'warn', 2.6);
            const remaining = this.cars.filter((c) => !c.eliminated);
            if (remaining.length <= 1) {
              this.finalizeRace(
                'Last Survivor · Victory!',
                `Survived all elimination rounds on ${this.activeTrackDef.name} in ${formatRaceTime(this.raceTimeSec)}`
              );
              return;
            }
          }
        }
        this.modeTimeRemainingSec = ELIM_INTERVAL_SEC;
      }
    }

    let maxSkidForAudio = 0;

    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i];
      const isPlayer = i === this.playerIndex;
      let u: ControlInput;
      if (isPlayer) {
        u = this.getPlayerInput();
      } else {
        const gapRatio = clamp((pCar.prog - c.prog) / 28, -1, 1);
        const boost = 1 + gapRatio * (rMode === 'ai-challenge' ? 0.095 : 0.075);
        u = computeAiControl(
          c,
          this.cars,
          diffSpec.mult,
          boost,
          dt,
          track,
          weather
        );
      }

      const drafting = isInSlipstream(c, this.cars);
      driveCar(c, u, dt, drafting, weather, track);
      const lapEvent = locateOnTrack(c, track);
      if (lapEvent === 1) {
        if (c.lap > 0) {
          const lapDuration = this.raceTimeSec - c.ls;
          c.last = lapDuration;
          const isNewPersonalBest = !c.best || lapDuration < c.best;
          if (isNewPersonalBest) c.best = lapDuration;

          if (isPlayer) {
            this.profile.stats.totalLaps += 1;
            this.resetTrackCoinsForLap();
            this.speedTrapPassed = [false, false];
            const trackRec = this.profile.records[this.activeTrackDef.id];
            const prevBest = trackRec?.bestLapSec ?? 0;
            const isCircuitRecord = !prevBest || lapDuration < prevBest;
            if (isCircuitRecord) {
              this.profile.records[this.activeTrackDef.id] = {
                bestLapSec: lapDuration,
                bestRaceSec: trackRec?.bestRaceSec ?? 0,
                bestDriftScore: trackRec?.bestDriftScore ?? 0,
              };
              saveProfile(this.profile);
            }
            if (c.lap < totalLaps) {
              this.audio.playLapChime(isCircuitRecord || isNewPersonalBest);
              const lapLabel =
                rMode === 'free-drive' || rMode === 'drift' || rMode === 'elimination'
                  ? `LAP ${c.lap + 1}`
                  : `LAP ${c.lap + 1}/${totalLaps}`;
              this.showBanner(
                isCircuitRecord
                  ? `NEW CIRCUIT RECORD · ${formatRaceTime(lapDuration)}`
                  : isNewPersonalBest
                    ? `BEST LAP · ${formatRaceTime(lapDuration)}`
                    : `${lapLabel} · ${formatRaceTime(lapDuration)}`,
                isCircuitRecord || isNewPersonalBest ? 'best' : 'info',
                2.6
              );
            }
          }
        }
        c.ls = this.raceTimeSec;
        if (
          rMode !== 'free-drive' &&
          rMode !== 'drift' &&
          rMode !== 'elimination' &&
          c.lap >= totalLaps &&
          !c.fin
        ) {
          c.fin = this.raceTimeSec;
        }
      }

      const wallImpact = applyWallBounce(c, track);
      if (wallImpact > 3) {
        this.particles.emitImpactBurst(
          c.x,
          0.35,
          c.z,
          -track.nx[c.idx] * Math.sign(c.lat),
          -track.nz[c.idx] * Math.sign(c.lat),
          clamp(wallImpact / 12, 0.65, 2.2)
        );
        if (isPlayer) {
          this.shakeTrauma = Math.min(1, this.shakeTrauma + wallImpact * 0.035);
          this.audio.playImpact(wallImpact);
        }
      }

      const fx = Math.sin(c.h);
      const fz = Math.cos(c.h);
      const latSlip = Math.abs(c.vx * fz - c.vz * fx);
      const sliding = (latSlip > 4.2 || u.hb > 0 || c.off > 0) && Math.abs(c.s) > 9;

      if (this.visuals[i].backfireTimer > 0) {
        this.visuals[i].backfireTimer = Math.max(
          0,
          this.visuals[i].backfireTimer - dt
        );
      }

      if (isPlayer) {
        maxSkidForAudio = sliding ? Math.min(1, latSlip / 14 + (u.hb ? 0.5 : 0)) : 0;
        const playerCustom = getCarCustomization(this.profile, this.profile.selectedCar);

        // Nitro ignition shockwave sound on rising edge
        if (c.nitroActive && !this.prevPlayerNitro) {
          this.audio.playNitroIgnite();
          this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.16);
        }
        this.prevPlayerNitro = c.nitroActive;

        // Authentic exhaust overrun crackle pops + turbo BOV flutter + real exhaust flame jet when lifting throttle
        if (
          this.prevPlayerThrottle > 0 &&
          u.th === 0 &&
          Math.abs(c.s) > 24 &&
          (playerCustom.exhaustStyle !== 'stock' || playerCustom.engineStage >= 2)
        ) {
          this.audio.playExhaustPop(
            playerCustom.exhaustStyle === 'flame-ti' ? 1.2 : 0.85
          );
          if (playerCustom.engineStage >= 2) {
            this.audio.playTurboFlutter(0.85, playerCustom.engineStage, 0.05);
          }
          this.visuals[i].backfireTimer =
            playerCustom.exhaustStyle === 'flame-ti' ? 0.34 : 0.2;
          if (playerCustom.exhaustStyle === 'flame-ti') {
            this.particles.emitBackfire(
              c.x - fx * 2.2,
              0.25,
              c.z - fz * 2.2,
              -fx,
              -fz,
              false
            );
          }
        }
        this.prevPlayerThrottle = u.th;

        const driftBoostNow = c.driftBoostTimer > 0.1;
        if (driftBoostNow && !this.prevDriftBoost) {
          this.showBanner('DRIFT EXIT BOOST!', 'boost', 1.35);
          this.visuals[i].backfireTimer = 0.36;
          this.particles.emitBackfire(
            c.x - fx * 2.2,
            0.25,
            c.z - fz * 2.2,
            -fx,
            -fz,
            true
          );
          this.audio.playGearShift(
            true,
            playerCustom.exhaustStyle,
            playerCustom.engineStage
          );
        }
        this.prevDriftBoost = driftBoostNow;

        if (Math.abs(c.s) > 54 || c.nitroActive || c.draftingActive) {
          this.speedStreakClock += dt;
          if (this.speedStreakClock > (c.nitroActive ? 0.035 : 0.07)) {
            this.speedStreakClock = 0;
            const sideSign = Math.random() > 0.5 ? 1 : -1;
            const sideDist = 1.6 + Math.random() * 2.4;
            const sx = c.x + fx * 3.2 + fz * sideSign * sideDist;
            const sz = c.z + fz * 3.2 - fx * sideSign * sideDist;
            this.particles.emitSpeedStreak(
              sx,
              0.55 + Math.random() * 1.15,
              sz,
              -fx,
              -fz,
              c.nitroActive
            );
          }
        }
      }

      if (sliding) {
        c.skidClock += dt;
        if (c.skidClock > 0.035) {
          c.skidClock = 0;
          this.addSkidSegment(c);
          this.particles.emitSmoke(
            c.x - fx * 1.4,
            0.14,
            c.z - fz * 1.4,
            c.vx,
            c.vz,
            c.off > 0
          );
        }
      } else if (wx.wetness > 0.5 && Math.abs(c.s) > 26 && Math.random() < 0.25) {
        this.particles.emitWaterSpray(c.x - fx * 1.8, 0.16, c.z - fz * 1.8, c.vx, c.vz);
      }

      updateCarVisual(this.visuals[i], c, u.st, this.totalClockSec);
    }

    // Car-to-car collisions
    for (let i = 0; i < this.cars.length; i++) {
      for (let j = i + 1; j < this.cars.length; j++) {
        const a = this.cars[i];
        const b = this.cars[j];
        const impact = resolveCollision(a, b);
        if (impact > 2) {
          this.particles.emitImpactBurst(
            (a.x + b.x) * 0.5,
            0.55,
            (a.z + b.z) * 0.5,
            (a.x - b.x) * 0.4,
            (a.z - b.z) * 0.4,
            clamp(impact / 10, 0.7, 2.4)
          );
          if (i === this.playerIndex || j === this.playerIndex) {
            this.shakeTrauma = Math.min(1, this.shakeTrauma + impact * 0.045);
            this.audio.playImpact(impact);
          }
        }
      }
    }

    if (pCar.fin && this.mode === 'race') {
      this.finalizeRace();
      return;
    }

    const gearData = computeGearAndRpm(pCar.s, pCar.c.vmax);
    const playerCustom = getCarCustomization(this.profile, this.profile.selectedCar);
    if (this.mode === 'race' && gearData.gear !== this.prevPlayerGear) {
      const upshift = gearData.gear > this.prevPlayerGear;
      this.prevPlayerGear = gearData.gear;
      if (Math.abs(pCar.s) > 12) {
        this.audio.playGearShift(
          upshift,
          playerCustom.exhaustStyle,
          playerCustom.engineStage
        );
        const pVis = this.visuals[this.playerIndex];
        if (pVis) {
          pVis.backfireTimer =
            playerCustom.exhaustStyle === 'flame-ti'
              ? 0.34
              : playerCustom.engineStage >= 2
                ? 0.24
                : 0.16;
        }
        const fx = Math.sin(pCar.h);
        const fz = Math.cos(pCar.h);
        this.particles.emitBackfire(
          pCar.x - fx * 2.25,
          0.25,
          pCar.z - fz * 2.25,
          -fx,
          -fz,
          pCar.nitroActive
        );
      }
    }
    this.audio.updateTelemetry(
      this.mode === 'race',
      false,
      Math.abs(pCar.s),
      gearData.rpmRatio,
      pCar.nitroActive,
      maxSkidForAudio,
      pCar.c.soundId,
      playerCustom.engineStage,
      playerCustom.exhaustStyle,
      pCar.draftingActive,
      wx.wetness
    );
  }

  private showBanner(
    text: string,
    tone: 'info' | 'best' | 'boost' | 'warn',
    durationSec: number
  ) {
    this.bannerText = text;
    this.bannerTone = tone;
    this.bannerTimer = durationSec;
  }

  private updateCamera(dt: number) {
    const track = this.activeTrackDef.data;
    if (this.mode === 'menu' && this.showroomVis) {
      const isPortraitMobile = this.camera.aspect < 0.92;
      let targetR = 8.2;
      let targetH = 2.04;
      let targetLookY = 0.74;
      let targetBias = 1.22;
      let targetFov = 40;

      if (this.garageCamAngle === 'front') {
        targetR = 6.2;
        targetH = 1.48;
        targetLookY = 0.64;
        targetBias = 1.15;
        targetFov = 39;
      } else if (this.garageCamAngle === 'rear') {
        targetR = 6.2;
        targetH = 1.56;
        targetLookY = 0.72;
        targetBias = 1.15;
        targetFov = 39;
      } else if (this.garageCamAngle === 'wheels') {
        targetR = 5.4;
        targetH = 1.02;
        targetLookY = 0.48;
        targetBias = 1.05;
        targetFov = 38;
      } else if (this.garageCamAngle === 'engine') {
        targetR = 6.0;
        targetH = 2.48;
        targetLookY = 0.76;
        targetBias = 1.18;
        targetFov = 38;
      }

      // Portrait Mobile Split-Screen Framing: center car horizontally & lift it cleanly into the top 48% open window above the bottom Garage sheet!
      if (isPortraitMobile) {
        targetBias = 0;
        targetR = targetR * 1.16;
        targetH = targetH + 0.25;
        targetLookY = targetLookY - 0.56;
        targetFov = 44;
      }

      const smooth = 1 - Math.exp(-6.5 * dt);
      if (!this.isDraggingShowroom) {
        if (this.garageCamAngle === 'auto') {
          this.showroomAngle += dt * 0.16;
        } else {
          // Shortest angular interpolation to target inspection angle
          let diff = this.garageCamTargetAngle - this.showroomAngle;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          this.showroomAngle += diff * smooth;
        }
      }

      this.garageCamRadius += (targetR - this.garageCamRadius) * smooth;
      this.garageCamHeight += (targetH - this.garageCamHeight) * smooth;
      this.garageCamLookY += (targetLookY - this.garageCamLookY) * smooth;
      this.garageCamSideBias += (targetBias - this.garageCamSideBias) * smooth;

      const sIdx = 6 % track.N;
      const cx = track.x[sIdx];
      const cz = track.z[sIdx];
      const camX = cx + Math.cos(this.showroomAngle) * this.garageCamRadius;
      const camZ = cz + Math.sin(this.showroomAngle) * this.garageCamRadius;
      this.camera.position.set(camX, this.garageCamHeight, camZ);
      const rightX = Math.sin(this.showroomAngle);
      const rightZ = -Math.cos(this.showroomAngle);
      this.camera.lookAt(
        cx - rightX * this.garageCamSideBias,
        this.garageCamLookY,
        cz - rightZ * this.garageCamSideBias
      );
      if (Math.abs(this.camera.fov - targetFov) > 0.1) {
        this.camera.fov += (targetFov - this.camera.fov) * 0.22;
        this.camera.updateProjectionMatrix();
      }
      return;
    }

    const p = this.cars[this.playerIndex];
    if (!p) return;

    const fx = Math.sin(p.h);
    const fz = Math.cos(p.h);
    const rx = Math.cos(p.h);
    const rz = -Math.sin(p.h);
    const absSpd = Math.abs(p.s);
    const sens = this.profile.graphics.cameraSensitivity;
    const lookingBack = !!(this.keys['KeyB'] || this.keys['KeyQ']);

    let tx: number;
    let ty: number;
    let tz: number;
    let lx: number;
    let ly: number;
    let lz: number;

    if (lookingBack) {
      tx = p.x + fx * 6.8;
      ty = 2.65;
      tz = p.z + fz * 6.8;
      lx = p.x - fx * 14;
      ly = 1.25;
      lz = p.z - fz * 14;
      this.camX = tx;
      this.camY = ty;
      this.camZ = tz;
      this.lookX = lx;
      this.lookY = ly;
      this.lookZ = lz;
    } else if (this.cameraMode === 5) {
      // 5 = Cinematic Broadcast / Replay Orbit Cam
      const orbitAng = p.h + Math.PI + Math.sin(this.totalClockSec * 0.55) * 0.95;
      const dist = 9.5 + Math.cos(this.totalClockSec * 0.35) * 2.2;
      tx = p.x + Math.sin(orbitAng) * dist;
      ty = 3.2 + Math.sin(this.totalClockSec * 0.7) * 1.1;
      tz = p.z + Math.cos(orbitAng) * dist;
      lx = p.x + fx * 4.0;
      ly = 1.05;
      lz = p.z + fz * 4.0;
      const lerp = 1 - Math.exp(-5.5 * sens * dt);
      this.camX += (tx - this.camX) * lerp;
      this.camY += (ty - this.camY) * lerp;
      this.camZ += (tz - this.camZ) * lerp;
      this.lookX += (lx - this.lookX) * lerp;
      this.lookY += (ly - this.lookY) * lerp;
      this.lookZ += (lz - this.lookZ) * lerp;
    } else if (this.cameraMode === 4) {
      // 4 = Cockpit / Driver's Eye View (inside cabin looking cleanly over hood)
      tx = p.x + fx * 0.25 - rx * 0.28;
      ty = 1.18;
      tz = p.z + fz * 0.25 - rz * 0.28;
      lx = p.x + fx * 26 + rx * p.steer * 1.4;
      ly = 1.08;
      lz = p.z + fz * 26 + rz * p.steer * 1.4;
      this.camX = tx;
      this.camY = ty;
      this.camZ = tz;
      this.lookX = lx;
      this.lookY = ly;
      this.lookZ = lz;
    } else if (this.cameraMode === 3) {
      // 3 = Road-hugging Bumper Cam
      tx = p.x + fx * 2.15;
      ty = 0.72;
      tz = p.z + fz * 2.15;
      lx = p.x + fx * 28;
      ly = 0.74;
      lz = p.z + fz * 28;
      this.camX = tx;
      this.camY = ty;
      this.camZ = tz;
      this.lookX = lx;
      this.lookY = ly;
      this.lookZ = lz;
    } else if (this.cameraMode === 2) {
      // 2 = Hood Cam
      tx = p.x + fx * 1.1;
      ty = 1.62;
      tz = p.z + fz * 1.1;
      lx = p.x + fx * 22;
      ly = 1.45;
      lz = p.z + fz * 22;
      this.camX = tx;
      this.camY = ty;
      this.camZ = tz;
      this.lookX = lx;
      this.lookY = ly;
      this.lookZ = lz;
    } else {
      // 0 = Chase, 1 = Close Chase with cornering lateral swing
      const dist =
        this.cameraMode === 1
          ? 4.6 + Math.min(absSpd, 75) * 0.025
          : 7.4 + Math.min(absSpd, 75) * 0.04;
      const height = this.cameraMode === 1 ? 2.45 : 3.35;
      const cornerLead = p.steer * Math.min(1, absSpd / 40) * 0.85 * sens;
      tx = p.x - fx * dist - rx * cornerLead * 0.5;
      ty = height;
      tz = p.z - fz * dist - rz * cornerLead * 0.5;
      lx = p.x + fx * 7.5 + rx * cornerLead;
      ly = 1.35;
      lz = p.z + fz * 7.5 + rz * cornerLead;

      const posLerp = 1 - Math.exp(-9.5 * sens * dt);
      const lookLerp = 1 - Math.exp(-13 * sens * dt);
      this.camX += (tx - this.camX) * posLerp;
      this.camY += (ty - this.camY) * posLerp;
      this.camZ += (tz - this.camZ) * posLerp;
      this.lookX += (lx - this.lookX) * lookLerp;
      this.lookY += (ly - this.lookY) * lookLerp;
      this.lookZ += (lz - this.lookZ) * lookLerp;
    }

    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTrauma > 0.005) {
      const mag = this.shakeTrauma * this.shakeTrauma * 0.35;
      shakeX = (Math.random() - 0.5) * mag;
      shakeY = (Math.random() - 0.5) * mag;
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.4);
    }

    this.camera.position.set(this.camX + shakeX, this.camY + shakeY, this.camZ);
    this.camera.lookAt(this.lookX, this.lookY, this.lookZ);

    const baseFov =
      this.cameraMode === 3 ? 68 : this.cameraMode === 4 ? 66 : this.cameraMode === 5 ? 52 : 62;
    const targetFov =
      baseFov +
      clamp(absSpd / 82, 0, 1) * 9.0 +
      (p.nitroActive ? 6.8 : 0) +
      (p.driftBoostTimer > 0 ? 4.2 : 0) +
      (p.draftingActive ? 2.4 : 0);
    if (Math.abs(this.camera.fov - targetFov) > 0.08) {
      this.camera.fov += (targetFov - this.camera.fov) * 0.14;
      this.camera.updateProjectionMatrix();
    }

    if (!this.isSoftwareGl && this.profile.graphics.quality !== 'low') {
      const sunOffset =
        this.profile.timeOfDay === 'sunset' ? [140, 60, -160] : [110, 160, 90];
      this.sunLight.position.set(
        p.x + sunOffset[0],
        sunOffset[1],
        p.z + sunOffset[2]
      );
      this.sunLight.target.position.set(p.x, 0, p.z);
    }
  }

  private drawMinimap() {
    const g = this.minimapCtx;
    if (!g || this.mode === 'menu' || !this.cars.length) return;
    const track = this.activeTrackDef.data;
    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;
    g.clearRect(0, 0, w, h);

    const pad = 10;
    const sx = (w - pad * 2) / Math.max(1, track.maxX - track.minX);
    const sy = (h - pad * 2) / Math.max(1, track.maxZ - track.minZ);
    const scale = Math.min(sx, sy);
    const ox = (w - (track.maxX - track.minX) * scale) * 0.5;
    const oy = (h - (track.maxZ - track.minZ) * scale) * 0.5;
    const tx = (x: number) => ox + (x - track.minX) * scale;
    const ty = (z: number) => oy + (z - track.minZ) * scale;

    g.beginPath();
    for (let i = 0; i < track.N; i += 3) {
      const px = tx(track.x[i]);
      const py = ty(track.z[i]);
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.closePath();
    g.strokeStyle = 'rgba(255,255,255,0.26)';
    g.lineWidth = 4.5;
    g.stroke();

    // Start/finish line marker
    g.strokeStyle = '#ff6d1f';
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(tx(track.x[0] - track.nx[0] * 14), ty(track.z[0] - track.nz[0] * 14));
    g.lineTo(tx(track.x[0] + track.nx[0] * 14), ty(track.z[0] + track.nz[0] * 14));
    g.stroke();

    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i];
      if (c.eliminated) continue;
      const isP = i === this.playerIndex;
      g.beginPath();
      g.arc(tx(c.x), ty(c.z), isP ? 4.4 : 3.1, 0, Math.PI * 2);
      g.fillStyle = isP ? '#38d2ff' : c.c.sw;
      g.fill();
      if (isP) {
        g.strokeStyle = '#ffffff';
        g.lineWidth = 1.5;
        g.stroke();
      }
    }
  }

  private emitHud() {
    const p = this.cars[this.playerIndex];
    const track = this.activeTrackDef.data;
    const totalLaps = this.getActiveTotalLaps();
    const absSpeed = p ? Math.abs(p.s) : 0;
    const gearData = p
      ? computeGearAndRpm(p.s, p.c.vmax)
      : { gear: 1, rpmRatio: 0.18 };
    const standings = this.cars.length
      ? getStandings(this.cars).map((c, idx) => ({
          name: c.c.name,
          driverName: c.driverName,
          swatch: c.c.sw,
          isPlayer: c === p,
          finishTimeSec: c.fin,
          topSpeedKmh: c.topSpeedKmh,
          eliminated: c.eliminated,
          pointsAwarded: this.lastPointsAwarded[idx] ?? 0,
        }))
      : [];

    const trackRec = this.profile.records[this.activeTrackDef.id];
    const canAdvanceChamp =
      this.profile.selectedRaceMode === 'championship' &&
      !this.profile.championship.completed;

    const liveInput =
      this.mode === 'race' || this.mode === 'count'
        ? this.getPlayerInput()
        : { st: 0, th: 0, br: 0, hb: 0, nt: 0 };

    this.onHudUpdate({
      mode: this.mode,
      bodyState: this.getBodyState(),
      raceMode: this.profile.selectedRaceMode,
      trackId: this.activeTrackDef.id,
      trackName: this.activeTrackDef.name,
      timeOfDay: this.profile.timeOfDay,
      weather: this.profile.weather,
      difficulty: this.profile.difficulty,
      selectedCar: this.profile.selectedCar,
      cameraMode: this.cameraMode,
      muted: this.profile.audio.muted,
      lap: p ? clamp(p.lap + 1, 1, totalLaps) : 1,
      totalLaps,
      position: p ? getPlayerPosition(this.cars, p) : 1,
      totalCars: this.cars.length || RACE_MODES[this.profile.selectedRaceMode].carsCount,
      raceTimeSec: this.raceTimeSec,
      modeTimeRemainingSec: this.modeTimeRemainingSec,
      bestLapSec: p ? p.best : 0,
      recordLapSec: trackRec?.bestLapSec ?? 0,
      countdownSec: this.countdownSec,
      offTrack: p ? p.off > 0 : false,
      wrongWay: p ? isWrongWay(p, track) : false,
      drafting: p ? p.draftingActive : false,
      drifting: p ? p.driftingActive : false,
      driftScore: p ? p.driftScore : 0,
      driftMultiplier: p ? p.driftMultiplier : 1,
      upcomingTurn: p && this.mode === 'race' ? getUpcomingTurn(p.idx, track) : 'none',
      bannerText: this.bannerText,
      bannerTone: this.bannerTone,
      speedKmh: Math.round(absSpeed * 3.6),
      gear: gearData.gear,
      rpmRatio: this.mode === 'count' ? this.launchRpmRatio : gearData.rpmRatio,
      nitroRatio: p ? p.nitro / 100 : 1,
      nitroActive: p ? p.nitroActive : false,
      throttleInput: liveInput.th,
      brakeInput: liveInput.br,
      launchRpmRatio: this.launchRpmRatio,
      launchZoneActive: this.launchZoneActive,
      loadProgress: this.loadingProgress,
      loadText: this.loadingStage,
      customization: getCarCustomization(this.profile, this.profile.selectedCar),
      audio: this.profile.audio,
      graphics: this.profile.graphics,
      stats: this.profile.stats,
      championship: this.profile.championship,
      standings,
      playerTopSpeedKmh: p ? p.topSpeedKmh : 0,
      playerFinishTimeSec: p ? p.fin : 0,
      playerBestLapSec: p ? p.best : 0,
      playerDriftTotal: p ? p.driftScore : 0,
      resultHeadline: this.resultHeadline,
      resultSubline: this.resultSubline,
      canAdvanceChampionship: canAdvanceChamp,
      wallet: { ...this.profile.wallet },
      unlockedCars: [...this.profile.unlockedCars],
      ownedMods: [...(this.profile.ownedMods[this.profile.selectedCar] ?? [])],
      missions: this.profile.missions.map((m) => ({ ...m })),
      canClaimDaily: this.profile.wallet.lastDailyClaimDate !== this.getTodayIso(),
      raceCoinsCollected: this.raceCoinsCollected,
      lastReward: this.lastReward,
      activeChunkCount: this.activeChunkCount,
    });
  }

  private updateMaxDynamicLightsAndShadows() {
    const isMax = this.profile.graphics.quality === 'max';
    if (!isMax) {
      this.maxHeadlightL.intensity = 0;
      this.maxHeadlightR.intensity = 0;
      this.maxNitroLight.intensity = 0;
      this.maxBrakeLight.intensity = 0;
      return;
    }

    const pCar = this.mode !== 'menu' ? this.cars[this.playerIndex] : null;
    const track = this.activeTrackDef.data;
    const sIdx = 6 % track.N;
    const cx = pCar ? pCar.x : track.x[sIdx];
    const cz = pCar ? pCar.z : track.z[sIdx];
    const ch = pCar ? pCar.h : track.h[sIdx];

    // Lock 4K directional shadow frustum tightly around the active vehicle
    this.sunLight.target.position.set(cx, 0, cz);
    this.sunLight.position.set(
      cx + this.sunBaseDir.x * 0.55,
      this.sunBaseDir.y * 0.65,
      cz + this.sunBaseDir.z * 0.55
    );
    this.sunLight.target.updateMatrixWorld();

    // Real dynamic twin SpotLight headlights matching vehicle customization tint
    const custom = getCarCustomization(this.profile, this.profile.selectedCar);
    const hlColor =
      custom.headlightTint === 'amber'
        ? 0xffb347
        : custom.headlightTint === 'ice'
          ? 0x7dd3fc
          : custom.headlightTint === 'crimson'
            ? 0xff3b52
            : 0xf4f9ff;
    this.maxHeadlightL.color.setHex(hlColor);
    this.maxHeadlightR.color.setHex(hlColor);

    const isNight = this.profile.timeOfDay === 'night';
    const isSunset = this.profile.timeOfDay === 'sunset';
    const isRain =
      this.profile.weather === 'light-rain' ||
      this.profile.weather === 'heavy-rain';
    const hlPower = isNight ? 36 : isSunset || isRain ? 16 : 5;

    const fx = Math.sin(ch);
    const fz = Math.cos(ch);
    const rx = Math.cos(ch);
    const rz = -Math.sin(ch);

    this.maxHeadlightL.position.set(cx + fx * 2.25 - rx * 0.72, 0.72, cz + fz * 2.25 - rz * 0.72);
    this.maxHeadlightTargetL.position.set(cx + fx * 34 - rx * 1.35, 0.22, cz + fz * 34 - rz * 1.35);
    this.maxHeadlightL.intensity = hlPower;

    this.maxHeadlightR.position.set(cx + fx * 2.25 + rx * 0.72, 0.72, cz + fz * 2.25 + rz * 0.72);
    this.maxHeadlightTargetR.position.set(cx + fx * 34 + rx * 1.35, 0.22, cz + fz * 34 + rz * 1.35);
    this.maxHeadlightR.intensity = hlPower;

    // Rear nitro plasma & crimson brake dynamic road bounce lights
    const rearX = cx - fx * 2.65;
    const rearZ = cz - fz * 2.65;
    this.maxNitroLight.position.set(rearX, 0.65, rearZ);
    this.maxNitroLight.intensity = pCar && pCar.nitroActive ? 22 : 0;

    this.maxBrakeLight.position.set(rearX, 0.8, rearZ);
    this.maxBrakeLight.intensity = pCar && pCar.brakingActive ? 12 : isNight ? 2.5 : 0;

    if (this.cinemaPass) {
      const speedNorm = pCar ? clamp(Math.abs(pCar.s) / 80, 0, 1) : 0;
      this.cinemaPass.uniforms.uSpeed.value = speedNorm;
    }
  }

  /**
   * Keeps mobile races responsive without changing the player's saved graphics preset.
   * Only the render resolution is adjusted; simulation, physics and UI stay at full rate.
   */
  private updateAdaptiveResolution(rawDt: number) {
    if (
      !this.isMobileGpu ||
      this.isSoftwareGl ||
      (this.mode !== 'race' && this.mode !== 'count')
    ) {
      this.adaptiveSampleSec = 0;
      return;
    }

    // Pausing on app background prevents OS suspension gaps from lowering quality.
    if (!document.hidden && Number.isFinite(rawDt) && rawDt > 0.004) {
      const instantaneousFps = Math.min(120, 1 / rawDt);
      this.adaptiveFpsEma = getNextAdaptiveFpsEma(
        this.adaptiveFpsEma,
        instantaneousFps,
        Math.min(rawDt, 0.05)
      );
      this.adaptiveSampleSec += Math.min(rawDt, 0.05);
      this.adaptiveCooldownSec += Math.min(rawDt, 0.05);
    }

    if (this.adaptiveSampleSec < 2 || this.adaptiveCooldownSec < 3) return;
    this.adaptiveSampleSec = 0;

    // More headroom on thermally constrained phones; physics/UI stay at full precision.
    const nextScale = getNextAdaptiveRenderScale(
      this.adaptiveRenderScale,
      this.adaptiveFpsEma
    );

    if (Math.abs(nextScale - this.adaptiveRenderScale) < 0.005) return;
    this.adaptiveRenderScale = nextScale;
    this.adaptiveCooldownSec = 0;
    const pixelRatio = Math.max(0.66, this.qualityPixelRatio * nextScale);
    this.renderer.setPixelRatio(pixelRatio);
    this.composer?.setPixelRatio(pixelRatio);
  }

  private renderScene() {
    if (this.contextLost || this.renderer.getContext().isContextLost()) return;
    this.updateMaxDynamicLightsAndShadows();
    if (this.profile.graphics.quality === 'max' && this.composer) {
      try {
        this.composer.render();
      } catch {
        this.disposeComposer();
        this.renderer.render(this.scene, this.camera);
      }
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private renderMenuOnce() {
    if (this.disposed || this.pageHidden) return;
    if (this.isSoftwareGl) {
      if (this.menuRenderTimer !== null) {
        clearTimeout(this.menuRenderTimer);
      }
      this.menuRenderTimer = window.setTimeout(() => {
        this.menuRenderTimer = null;
        if (this.disposed || this.mode !== 'menu') return;
        this.updateCamera(0.016);
        this.renderScene();
      }, 90);
      return;
    }
    this.updateCamera(0.016);
    this.renderScene();
  }

  private scheduleNextFrame() {
    if (this.disposed || this.pageHidden) return;
    if (this.isSoftwareGl) {
      const delay =
        this.mode === 'menu' || this.mode === 'pause' || this.mode === 'done'
          ? 2400
          : this.mode === 'loading'
            ? 30
            : 120;
      this.paceTimer = window.setTimeout(() => {
        if (!this.disposed) {
          this.rafId = requestAnimationFrame(this.frameLoop);
        }
      }, delay);
    } else {
      this.rafId = requestAnimationFrame(this.frameLoop);
    }
  }

  private frameLoop = (nowMs: number) => {
    if (this.disposed || this.pageHidden) return;

    const rawDt = (nowMs - this.prevMs) / 1000;
    this.updateAdaptiveResolution(rawDt);
    const dt = clampDt(rawDt);
    this.prevMs = nowMs;
    this.totalClockSec += dt;

    this.skyMat.uniforms.uTime.value = this.totalClockSec;
    if (this.blimpGroup.visible) {
      const blimpAng = this.totalClockSec * 0.045;
      const bx = 150 + Math.cos(blimpAng) * 340;
      const bz = 160 + Math.sin(blimpAng) * 210;
      this.blimpGroup.position.set(bx, 145 + Math.sin(blimpAng * 2) * 4, bz);
      this.blimpGroup.rotation.y = -blimpAng;
    }

    if (this.mode === 'count') {
      this.stepSimulation(dt);
      const p = this.cars[this.playerIndex];
      this.updateTrackCoins(null);
      if (p) {
        const pCust = getCarCustomization(this.profile, this.profile.selectedCar);
        this.audio.updateTelemetry(
          true,
          true,
          0,
          this.launchRpmRatio,
          false,
          0,
          p.c.soundId,
          pCust.engineStage,
          pCust.exhaustStyle,
          false,
          getWeatherPhysics(this.profile.weather).wetness
        );
      }
      this.drawMinimap();
      this.emitHud();
    } else if (this.mode === 'race') {
      this.accumSec = Math.min(this.accumSec + dt, 0.12);
      const step = 1 / 60;
      while (this.accumSec >= step) {
        this.stepSimulation(step);
        this.accumSec -= step;
      }
      this.particles.update(dt);
      this.drawMinimap();
      this.emitHud();
    }

    // Showroom live rev photorealistic exhaust flame, turbo/engine glow & chassis torque pulse
    if (this.mode === 'menu' && this.showroomVis) {
      if (this.revFlashTimer > 0) {
        this.revFlashTimer = Math.max(0, this.revFlashTimer - dt);
        const blipA =
          this.revFlashTimer > 0.85 ||
          (this.revFlashTimer > 0.18 && this.revFlashTimer < 0.62);
        this.showroomVis.nitroGroup.visible = blipA;
        if (this.showroomVis.engineGlowMat) {
          this.showroomVis.engineGlowMat.emissiveIntensity = blipA ? 2.2 : 0.75;
        }
        if (blipA) {
          const pulse = 0.82 + 0.48 * Math.abs(Math.sin(this.totalClockSec * 44));
          const isFlameTi = this.showroomVis.exhaustStyle === 'flame-ti';
          if (this.showroomVis.flameMat) {
            this.showroomVis.flameMat.uniforms.uTime.value = this.totalClockSec;
            this.showroomVis.flameMat.uniforms.uIntensity.value = isFlameTi ? 1.25 : 0.96;
            this.showroomVis.flameMat.uniforms.uBlueMode.value = isFlameTi ? 0.52 : 0.08;
          }
          for (let i = 0; i < this.showroomVis.nitroCones.length; i++) {
            this.showroomVis.nitroCones[i].scale.set(
              0.92,
              0.92,
              (isFlameTi ? 1.28 : 0.95) * pulse
            );
          }
          this.showroomVis.nitroGlow.scale.set(1.85 * pulse, 1.05 * pulse, 1);
          this.showroomVis.chassis.rotation.z =
            Math.sin(this.totalClockSec * 36) * 0.014;
        } else {
          this.showroomVis.chassis.rotation.z *= 0.85;
        }
      } else {
        this.showroomVis.nitroGroup.visible = false;
        if (this.showroomVis.engineGlowMat) {
          this.showroomVis.engineGlowMat.emissiveIntensity =
            0.55 + 0.25 * Math.sin(this.totalClockSec * 2.4);
        }
        this.showroomVis.chassis.rotation.z *= 0.85;
      }
    }

    this.updateCamera(dt);

    // Update dynamic 3D rain streaks around camera
    const wx = getWeatherPhysics(this.profile.weather);
    if (wx.wetness > 0.3) {
      this.particles.updateRain(
        dt,
        this.camera.position.x,
        this.camera.position.y,
        this.camera.position.z,
        wx.wetness,
        this.getRainQualityScale()
      );
    }

    this.renderScene();
    this.scheduleNextFrame();
  };

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
    this.disposeComposer();
  };

  private handleContextRestored = () => {
    this.contextLost = false;
    this.envRtDay?.dispose();
    this.envRtSunset?.dispose();
    this.envRtNight?.dispose();
    this.envRtDay = null;
    this.envRtSunset = null;
    this.envRtNight = null;
    this.envTexDay = null;
    this.envTexSunset = null;
    this.envTexNight = null;
    this.pmrem?.dispose();
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.applyQualitySettings(this.profile.graphics.quality);
    this.applyAtmosphere();
    this.renderScene();
  };

  private handleResize = () => {
    // Coalesce orientation, browser-chrome and visual-viewport resize events.
    if (this.resizeRafId !== null) return;
    this.resizeRafId = requestAnimationFrame(() => {
      this.resizeRafId = null;
      if (this.disposed) return;
      const w = this.container.clientWidth || window.innerWidth || 1280;
      const h = this.container.clientHeight || window.innerHeight || 720;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      if (this.composer) {
        this.composer.setSize(w, h);
        this.bloomPass?.resolution.set(
          Math.max(256, Math.round(w * 0.5)),
          Math.max(144, Math.round(h * 0.5))
        );
      }
      if (this.isSoftwareGl && this.mode === 'menu') {
        this.renderMenuOnce();
      }
    });
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    // Allow typing cleanly inside custom license plate input without triggering game hotkeys
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    this.audio.unlock();
    this.keys[e.code] = true;

    if (this.mode === 'menu' && (e.code === 'Enter' || e.code === 'Space')) {
      e.preventDefault();
      this.startRace();
      return;
    }

    if ((e.code === 'KeyP' || e.code === 'Escape') && !e.repeat) {
      if (this.mode === 'race' || this.mode === 'count' || this.mode === 'pause') {
        e.preventDefault();
        this.togglePause();
      }
    } else if (e.code === 'KeyC' && !e.repeat) {
      if (this.mode === 'race' || this.mode === 'count') {
        this.cycleCamera();
      }
    } else if (e.code === 'KeyR' && !e.repeat) {
      this.recoverPlayer();
    } else if (e.code === 'KeyM' && !e.repeat) {
      this.toggleMute();
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys[e.code] = false;
  };

  private handleCanvasPointerDown = (e: PointerEvent) => {
    if (this.mode !== 'menu') return;
    this.isDraggingShowroom = true;
    this.garageCamAngle = 'auto';
    this.dragStartX = e.clientX;
    this.dragStartAngle = this.showroomAngle;
  };

  private handleCanvasPointerMove = (e: PointerEvent) => {
    if (!this.isDraggingShowroom || this.mode !== 'menu') return;
    const dx = e.clientX - this.dragStartX;
    this.showroomAngle = this.dragStartAngle + dx * 0.0085;
    if (this.isSoftwareGl) {
      this.renderMenuOnce();
    }
  };

  private handleCanvasPointerUp = () => {
    this.isDraggingShowroom = false;
  };

  private handleVisibilityChange = () => {
    const hidden = document.hidden;
    if (hidden === this.pageHidden || this.disposed) return;
    this.pageHidden = hidden;

    if (hidden) {
      if (this.rafId !== null) cancelAnimationFrame(this.rafId);
      this.rafId = null;
      if (this.paceTimer !== null) clearTimeout(this.paceTimer);
      this.paceTimer = null;
      if (this.menuRenderTimer !== null) clearTimeout(this.menuRenderTimer);
      this.menuRenderTimer = null;
      this.keys = {};
      this.touchState = { st: 0, th: 0, br: 0, hb: 0, nt: 0 };
      this.isDraggingShowroom = false;
      this.audio.silence();
      return;
    }

    // Exclude background time so resuming never injects a large simulation delta.
    this.prevMs = performance.now();
    this.scheduleNextFrame();
  };

  private handleBlur = () => {
    this.keys = {};
    this.touchState = { st: 0, th: 0, br: 0, hb: 0, nt: 0 };
    this.isDraggingShowroom = false;
    if (this.mode === 'race' || this.mode === 'count') {
      this.audio.silence();
    }
  };

  public dispose() {
    this.disposed = true;
    this.raceLoadToken++;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    if (this.paceTimer !== null) clearTimeout(this.paceTimer);
    if (this.menuRenderTimer !== null) clearTimeout(this.menuRenderTimer);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleResize);
    window.visualViewport?.removeEventListener('resize', this.handleResize);
    if (this.resizeRafId !== null) cancelAnimationFrame(this.resizeRafId);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.renderer.domElement.removeEventListener('pointerdown', this.handleCanvasPointerDown);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);
    window.removeEventListener('pointermove', this.handleCanvasPointerMove);
    window.removeEventListener('pointerup', this.handleCanvasPointerUp);
    this.clearVisuals();
    if (this.showroomVis) disposeCarVisual(this.showroomVis);
    this.clearTrackMeshes();
    this.disposeTrackCoins();
    this.audio.dispose();
    this.particles.dispose();
    this.textures.dispose();
    this.cityWindowTex.dispose();
    this.roadMat.dispose();
    this.envRtDay?.dispose();
    this.envRtSunset?.dispose();
    this.envRtNight?.dispose();
    this.pmrem?.dispose();
    this.skidGeo.dispose();
    this.disposeComposer();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
