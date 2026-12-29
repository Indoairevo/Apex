import { TrackData, TrackDefinition, TrackId } from './types';

const TAU = Math.PI * 2;

function wrapAngleLocal(a: number): number {
  let r = a;
  while (r > Math.PI) r -= TAU;
  while (r < -Math.PI) r += TAU;
  return r;
}

export function buildTrackData(
  rawPts: Array<[number, number]>,
  scale: number,
  halfWidth = 9,
  wallExtra = 7
): TrackData {
  const controlPts: Array<[number, number]> = rawPts.map((p) => [
    p[0] * scale,
    p[1] * scale,
  ]);

  const n = controlPts.length;
  const d: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) {
    const a = controlPts[(i + n - 1) % n];
    const b = controlPts[i];
    const c = controlPts[(i + 1) % n];
    const e = controlPts[(i + 2) % n];
    for (let k = 0; k < 30; k++) {
      const t = k / 30;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (j: 0 | 1) =>
        0.5 *
        (2 * b[j] +
          (c[j] - a[j]) * t +
          (2 * a[j] - 5 * b[j] + 4 * c[j] - e[j]) * t2 +
          (3 * b[j] - a[j] - 3 * c[j] + e[j]) * t3);
      d.push([f(0), f(1)]);
    }
  }

  const m = d.length;
  const cumLen = [0];
  for (let i = 0; i < m; i++) {
    const p = d[i];
    const q = d[(i + 1) % m];
    cumLen.push(cumLen[i] + Math.hypot(q[0] - p[0], q[1] - p[1]));
  }

  const len = cumLen[m];
  const N = Math.round(len / 3.5);
  const x: number[] = [];
  const z: number[] = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  let j = 0;
  for (let i = 0; i < N; i++) {
    const s = (i * len) / N;
    while (j + 1 < cumLen.length - 1 && cumLen[j + 1] < s) j++;
    const denom = Math.max(1e-5, cumLen[j + 1] - cumLen[j]);
    const u = (s - cumLen[j]) / denom;
    const p = d[j];
    const q = d[(j + 1) % m];
    const px = p[0] + (q[0] - p[0]) * u;
    const pz = p[1] + (q[1] - p[1]) * u;
    x.push(px);
    z.push(pz);
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (pz < minZ) minZ = pz;
    if (pz > maxZ) maxZ = pz;
  }

  const h: number[] = [];
  const nx: number[] = [];
  const nz: number[] = [];
  const k: number[] = [];
  const ds = len / N;
  const ka: number[] = [];

  for (let i = 0; i < N; i++) {
    const a = (i + N - 1) % N;
    const b = (i + 1) % N;
    const tx = x[b] - x[a];
    const tz = z[b] - z[a];
    const l = Math.hypot(tx, tz) || 1;
    h.push(Math.atan2(tx, tz));
    nx.push(tz / l);
    nz.push(-tx / l);
  }

  for (let i = 0; i < N; i++) {
    k.push(
      Math.abs(wrapAngleLocal(h[(i + 1) % N] - h[(i + N - 1) % N])) / (2 * ds)
    );
  }

  for (let i = 0; i < N; i++) {
    let q = 0;
    for (let s = 0; s < 32; s++) {
      q = Math.max(q, k[(i + s) % N]);
    }
    ka.push(q);
  }

  return {
    N,
    x,
    z,
    h,
    nx,
    nz,
    ka,
    len,
    halfWidth,
    wallOffset: halfWidth + wallExtra,
    minX: minX - 45,
    maxX: maxX + 45,
    minZ: minZ - 45,
    maxZ: maxZ + 45,
  };
}

export const TRACK_DEFINITIONS: Record<TrackId, TrackDefinition> = {
  alpine: {
    id: 'alpine',
    name: 'Alpine Mountain Circuit',
    region: 'Swiss Alps',
    subtitle: 'Original sweeping alpine pass with fast straights & technical hairpins',
    lengthLabel: '2.6 km',
    difficultyLabel: 'Balanced',
    defaultTod: 'day',
    defaultWeather: 'clear',
    theme: {
      groundHex: 0xffffff,
      useGrassTex: true,
      barrierPrimary: '#c82020',
      barrierSecondary: '#f4f7fb',
      curbPrimary: [0.88, 0.14, 0.14],
      curbSecondary: [0.94, 0.95, 0.97],
      fogDayHex: 0xbcdaf6,
      fogSunsetHex: 0xe29268,
      fogNightHex: 0x0b152a,
      asphaltTint: 0xffffff,
      propStyle: 'alpine',
      showMountains: true,
      showOcean: false,
      showBlimp: true,
    },
    data: buildTrackData(
      [
        [0, 0],
        [220, 0],
        [420, -30],
        [560, 60],
        [600, 200],
        [520, 310],
        [380, 330],
        [300, 250],
        [310, 150],
        [220, 100],
        [100, 160],
        [60, 290],
        [-60, 360],
        [-220, 330],
        [-300, 220],
        [-260, 90],
        [-140, 30],
      ],
      1.05,
      9,
      7
    ),
  },

  city: {
    id: 'city',
    name: 'Night City Circuit',
    region: 'Neo-Tokyo Bay',
    subtitle: 'High-speed illuminated downtown avenue with tight 90-degree street chicanes',
    lengthLabel: '2.4 km',
    difficultyLabel: 'Technical',
    defaultTod: 'night',
    defaultWeather: 'light-rain',
    theme: {
      groundHex: 0x1a202c,
      useGrassTex: false,
      barrierPrimary: '#0ea5e9',
      barrierSecondary: '#e2e8f0',
      curbPrimary: [0.1, 0.72, 0.96],
      curbSecondary: [0.96, 0.45, 0.12],
      fogDayHex: 0x9ab4d2,
      fogSunsetHex: 0xc26e5c,
      fogNightHex: 0x070d1c,
      asphaltTint: 0xd0d8e6,
      propStyle: 'city',
      showMountains: false,
      showOcean: false,
      showBlimp: true,
    },
    data: buildTrackData(
      [
        [0, 0],
        [260, 0],
        [450, 10],
        [520, 90],
        [490, 210],
        [380, 230],
        [350, 340],
        [220, 390],
        [90, 350],
        [60, 240],
        [-70, 240],
        [-190, 310],
        [-310, 240],
        [-300, 100],
        [-190, 20],
      ],
      1.0,
      9.2,
      5.2
    ),
  },

  coastal: {
    id: 'coastal',
    name: 'Coastal Highway Circuit',
    region: 'Riviera Coast',
    subtitle: 'Flowing oceanside sweepers, cliffside chicanes & panoramic azure sea views',
    lengthLabel: '2.9 km',
    difficultyLabel: 'High Speed',
    defaultTod: 'sunset',
    defaultWeather: 'clear',
    theme: {
      groundHex: 0x849c6e,
      useGrassTex: true,
      barrierPrimary: '#0284c7',
      barrierSecondary: '#f8fafc',
      curbPrimary: [0.06, 0.56, 0.88],
      curbSecondary: [0.96, 0.97, 0.99],
      fogDayHex: 0xaad8f5,
      fogSunsetHex: 0xec9e6f,
      fogNightHex: 0x0a1a30,
      asphaltTint: 0xf4f6f9,
      propStyle: 'coastal',
      showMountains: true,
      showOcean: true,
      showBlimp: true,
    },
    data: buildTrackData(
      [
        [0, 0],
        [270, -15],
        [520, -45],
        [690, 35],
        [720, 160],
        [610, 260],
        [460, 230],
        [340, 310],
        [180, 355],
        [30, 290],
        [-90, 340],
        [-250, 290],
        [-330, 175],
        [-275, 55],
        [-145, 10],
      ],
      1.02,
      9.6,
      7.2
    ),
  },

  desert: {
    id: 'desert',
    name: 'Desert Racing Circuit',
    region: 'Red Canyon Mesa',
    subtitle: 'Blistering desert straights carving around sandstone buttes & sweeping bowls',
    lengthLabel: '3.0 km',
    difficultyLabel: 'Fast & Loose',
    defaultTod: 'sunset',
    defaultWeather: 'clear',
    theme: {
      groundHex: 0xc28a58,
      useGrassTex: false,
      barrierPrimary: '#ea580c',
      barrierSecondary: '#fef3c7',
      curbPrimary: [0.92, 0.42, 0.1],
      curbSecondary: [0.98, 0.93, 0.78],
      fogDayHex: 0xe6c8a8,
      fogSunsetHex: 0xd97d48,
      fogNightHex: 0x161224,
      asphaltTint: 0xe8ded2,
      propStyle: 'desert',
      showMountains: true,
      showOcean: false,
      showBlimp: false,
    },
    data: buildTrackData(
      [
        [0, 0],
        [310, 0],
        [580, 15],
        [710, 115],
        [640, 250],
        [470, 310],
        [340, 215],
        [210, 195],
        [120, 310],
        [-40, 380],
        [-230, 350],
        [-360, 235],
        [-340, 95],
        [-210, 15],
      ],
      1.04,
      10.0,
      7.6
    ),
  },

  gp: {
    id: 'gp',
    name: 'Grand Prix International',
    region: 'FIA Grade 1 Park',
    subtitle: 'Championship circuit with heavy braking hairpins, high-G Esses & DRS straight',
    lengthLabel: '3.1 km',
    difficultyLabel: 'Pro FIA',
    defaultTod: 'day',
    defaultWeather: 'cloudy',
    theme: {
      groundHex: 0xe2f0dc,
      useGrassTex: true,
      barrierPrimary: '#dc2626',
      barrierSecondary: '#ffffff',
      curbPrimary: [0.85, 0.12, 0.15],
      curbSecondary: [0.98, 0.98, 0.99],
      fogDayHex: 0xb8d4ee,
      fogSunsetHex: 0xd88864,
      fogNightHex: 0x0a1428,
      asphaltTint: 0xffffff,
      propStyle: 'gp',
      showMountains: true,
      showOcean: false,
      showBlimp: true,
    },
    data: buildTrackData(
      [
        [0, 0],
        [320, 0],
        [560, 0],
        [640, 65],
        [560, 140],
        [410, 125],
        [340, 215],
        [450, 305],
        [360, 405],
        [200, 390],
        [130, 275],
        [30, 250],
        [-80, 345],
        [-240, 330],
        [-340, 215],
        [-290, 90],
        [-160, 25],
      ],
      1.02,
      9.8,
      7.5
    ),
  },

  japan: {
    id: 'japan',
    name: 'Fuji Waterfall Touge',
    region: 'Hakone, Japan',
    subtitle: 'A fast Fuji launch straight flowing into linked touge hairpins, sakura forests and a hidden waterfall',
    lengthLabel: '3.5 km',
    difficultyLabel: 'Touge Expert',
    defaultTod: 'sunset',
    defaultWeather: 'clear',
    theme: {
      groundHex: 0x425b43,
      useGrassTex: true,
      barrierPrimary: '#b7283f',
      barrierSecondary: '#f8e8e8',
      curbPrimary: [0.72, 0.12, 0.24],
      curbSecondary: [0.96, 0.88, 0.9],
      fogDayHex: 0xb9d1e8,
      fogSunsetHex: 0xe8a18d,
      fogNightHex: 0x101a2e,
      asphaltTint: 0xe5e1e2,
      propStyle: 'japan',
      showMountains: true,
      showOcean: false,
      showBlimp: false,
    },
    data: buildTrackData(
      [
        // Fuji valley launch straight and the first long right-hand sweep.
        [0, 0],
        [190, 0],
        [350, 0],
        [420, 46],
        [445, 130],
        [410, 212],
        [330, 258],
        [245, 245],
        // Tight linked bends climb through the sakura ridge.
        [202, 184],
        [132, 152],
        [58, 190],
        [-18, 252],
        [-130, 285],
        [-245, 260],
        [-310, 190],
        [-315, 105],
        [-255, 45],
        [-168, 38],
        // Touge switchbacks descend into the waterfall valley.
        [-116, -28],
        [-150, -112],
        [-240, -157],
        [-302, -230],
        [-250, -305],
        [-140, -326],
        [-35, -286],
        [22, -214],
        // A second fast section and flowing return sweep bring the lap home.
        [118, -205],
        [230, -225],
        [338, -180],
        [400, -105],
        [345, -32],
        [280, -115],
        [170, -152],
        [50, -150],
        [-75, -112],
        [-165, -55],
        [-95, -18],
      ],
      0.92,
      9.4,
      7.2
    ),
  }
};

export const TRACK_IDS: TrackId[] = ['alpine', 'city', 'coastal', 'desert', 'gp', 'japan'];

export function getTrackDefinition(id: TrackId): TrackDefinition {
  return TRACK_DEFINITIONS[id] ?? TRACK_DEFINITIONS.alpine;
}
