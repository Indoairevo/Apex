import * as THREE from 'three';
import {
  BodyKitStyle,
  CarCustomization,
  CarModelId,
  CarState,
  CarTint,
  CarVariant,
  EngineStage,
  ExhaustStyle,
  HeadlightTint,
  SpoilerStyle,
  StanceStyle,
  WheelStyle,
  WindowTintStyle,
} from './types';

interface BinaryPartMeta {
  n: string;
  nv: number;
  ni: number;
  c?: [number, number, number];
  r?: number;
}

interface BinaryAssetHeader {
  parts: BinaryPartMeta[];
}

interface ParsedBinaryPart {
  meta: BinaryPartMeta;
  pos: Float32Array;
  nr: Float32Array;
  baseColorBytes: Uint8Array;
  idx: Uint16Array;
}

interface ParsedBinaryModel {
  parts: ParsedBinaryPart[];
}

interface WheelRef {
  pivot: THREE.Group;
  spinGroup: THREE.Group;
  baseY: number;
  radius: number;
  isFront: boolean;
}

export interface CarVisual {
  root: THREE.Group;
  chassis: THREE.Group;
  wheels: WheelRef[];
  bodyMat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;
  wheelMat: THREE.MeshStandardMaterial;
  headlightGlowMat: THREE.SpriteMaterial;
  headlightBeamMat: THREE.MeshBasicMaterial;
  brakeGlowMat: THREE.SpriteMaterial;
  underglowMat: THREE.MeshBasicMaterial | null;
  rotorMats: THREE.MeshStandardMaterial[];
  engineGlowMat: THREE.MeshStandardMaterial | null;
  nitroGroup: THREE.Group;
  nitroCones: THREE.Object3D[];
  nitroGlow: THREE.Sprite;
  flameMat: THREE.ShaderMaterial;
  plateTex: THREE.CanvasTexture | null;
  decalTex: THREE.CanvasTexture | null;
  ownedGeometries: THREE.BufferGeometry[];
  ownedMaterials: THREE.Material[];
  modelId: CarModelId;
  exhaustStyle: ExhaustStyle;
  stanceDrop: number;
  prevSpeed: number;
  suspHeave: number;
  brakeHeat: number;
  backfireTimer: number;
}

const LUT = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  LUT[i] = Math.pow(i / 255, 2.2);
}

const PARSED_MODEL_CACHE = new Map<CarModelId, ParsedBinaryModel>();
let CACHED_CARBON_TEX: THREE.CanvasTexture | null = null;

/**
 * Generates and caches a razor-sharp 2x2 diagonal twill woven carbon fiber
 * texture used on spoilers, splitters, diffusers, hood scoops, and engine bays.
 */
function getCarbonFiberTexture(): THREE.CanvasTexture {
  if (CACHED_CARBON_TEX) return CACHED_CARBON_TEX;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0d1016';
  g.fillRect(0, 0, 64, 64);

  const cell = 8;
  for (let y = 0; y < 64; y += cell) {
    for (let x = 0; x < 64; x += cell) {
      const diag = ((x / cell + y / cell) | 0) % 2 === 0;
      const grad = diag
        ? g.createLinearGradient(x, y, x + cell, y + cell)
        : g.createLinearGradient(x + cell, y, x, y + cell);
      grad.addColorStop(0, diag ? '#2b3240' : '#181d26');
      grad.addColorStop(0.5, diag ? '#3c4558' : '#252c38');
      grad.addColorStop(1, '#10141c');
      g.fillStyle = grad;
      g.fillRect(x + 0.5, y + 0.5, cell - 1, cell - 1);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.anisotropy = 8;
  CACHED_CARBON_TEX = tex;
  return tex;
}

function align4(n: number): number {
  return (n + 3) & ~3;
}

/**
 * Car geometry is kept in separate binary files and fetched only when a model
 * is needed. This removes roughly 1.6 MB of base64 from the startup JS bundle.
 */
const MODEL_LOADS = new Map<CarModelId, Promise<void>>();

function parseBinaryModel(modelId: CarModelId, b: Uint8Array): ParsedBinaryModel {
  if (b.byteLength < 8) throw new Error(`Car model ${modelId} is empty or truncated`);
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const headerLen = dv.getUint32(0, true);
  if (headerLen <= 0 || headerLen > b.byteLength - 4) {
    throw new Error(`Car model ${modelId} has an invalid geometry header`);
  }
  let p = 4;
  const header = JSON.parse(
    new TextDecoder().decode(b.subarray(p, p + headerLen))
  ) as BinaryAssetHeader;
  p += headerLen;

  const parts: ParsedBinaryPart[] = [];
  for (const meta of header.parts) {
    const positionBytes = meta.nv * 12;
    const normalBytes = align4(meta.nv * 3);
    const colorBytes = align4(meta.nv * 3);
    const indexBytes = align4(meta.ni * 2);
    const required = positionBytes + normalBytes + colorBytes + indexBytes;
    if (!Number.isFinite(meta.nv) || !Number.isFinite(meta.ni) || meta.nv < 0 || meta.ni < 0 || p + required > b.byteLength) {
      throw new Error(`Car model ${modelId} contains an invalid mesh part`);
    }

    const pos = new Float32Array(b.buffer, b.byteOffset + p, meta.nv * 3);
    p += positionBytes;

    const nrRaw = new Int8Array(b.buffer, b.byteOffset + p, meta.nv * 3);
    p += normalBytes;

    const baseColorBytes = new Uint8Array(b.subarray(p, p + meta.nv * 3));
    p += colorBytes;

    const idx = new Uint16Array(b.buffer, b.byteOffset + p, meta.ni);
    p += indexBytes;

    const nr = new Float32Array(meta.nv * 3);
    for (let i = 0; i < meta.nv * 3; i++) nr[i] = nrRaw[i] / 127;
    parts.push({ meta, pos, nr, baseColorBytes, idx });
  }

  return { parts };
}

export function isCarModelLoaded(modelId: CarModelId): boolean {
  return PARSED_MODEL_CACHE.has(modelId);
}

export function preloadCarModelAsset(
  modelId: CarModelId,
  onProgress?: (progress: number | null, stage: string) => void
): Promise<void> {
  if (PARSED_MODEL_CACHE.has(modelId)) {
    onProgress?.(1, 'Vehicle geometry ready.');
    return Promise.resolve();
  }
  const inFlight = MODEL_LOADS.get(modelId);
  if (inFlight) return inFlight;

  const url = `./assets/cars/model-${modelId}.bin`;
  const load = fetch(url, { cache: 'force-cache' })
    .then((response) => {
      if (!response.ok) throw new Error(`Unable to load car model (${response.status})`);
      const contentLength = Number(response.headers.get('content-length'));
      const totalBytes =
        Number.isFinite(contentLength) && contentLength > 0 ? contentLength : null;
      const reader = response.body?.getReader();
      if (!reader) {
        onProgress?.(null, 'Streaming vehicle geometry…');
        return response.arrayBuffer().then((buffer) => new Uint8Array(buffer));
      }

      return (async () => {
        const chunks: Uint8Array[] = [];
        let receivedBytes = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value);
          receivedBytes += value.byteLength;
          onProgress?.(
            totalBytes ? Math.min(0.9, (receivedBytes / totalBytes) * 0.9) : null,
            'Streaming vehicle geometry…'
          );
        }

        const bytes = new Uint8Array(receivedBytes);
        let offset = 0;
        for (const chunk of chunks) {
          bytes.set(chunk, offset);
          offset += chunk.byteLength;
        }
        onProgress?.(0.9, 'Decoding vehicle geometry…');
        return bytes;
      })().finally(() => reader.releaseLock());
    })
    .then((bytes) => {
      const parsed = parseBinaryModel(modelId, bytes);
      PARSED_MODEL_CACHE.set(modelId, parsed);
      onProgress?.(1, 'Vehicle geometry ready.');
    })
    .catch((error: unknown) => {
      MODEL_LOADS.delete(modelId);
      throw error;
    });

  MODEL_LOADS.set(modelId, load);
  return load;
}

function getParsedModel(modelId: CarModelId): ParsedBinaryModel {
  const cached = PARSED_MODEL_CACHE.get(modelId);
  if (!cached) throw new Error(`Car model ${modelId} was used before it was streamed`);
  return cached;
}

function hexToRgb255(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  if (Number.isNaN(num)) return [236, 238, 240];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function recolorVertexColors(
  co: Uint8Array,
  tint: CarTint | undefined,
  model: CarModelId,
  customPaintHex?: string | null
) {
  if (customPaintHex) {
    const [pr, pg, pb] = hexToRgb255(customPaintHex);
    for (let i = 0; i < co.length; i += 3) {
      const r = co[i];
      const g = co[i + 1];
      const b = co[i + 2];
      if (model === 'bug') {
        if (b > r * 1.45 && b > g * 1.2 && b > 42) {
          const lum = Math.min(1.18, Math.max(0.45, b / 155));
          co[i] = Math.min(255, pr * lum);
          co[i + 1] = Math.min(255, pg * lum);
          co[i + 2] = Math.min(255, pb * lum);
        }
      } else {
        if (r > 180 && g > 180 && b > 180) {
          const lum = Math.min(1.05, (r + g + b) / (3 * 235));
          co[i] = Math.min(255, pr * lum);
          co[i + 1] = Math.min(255, pg * lum);
          co[i + 2] = Math.min(255, pb * lum);
        }
      }
    }
    return;
  }

  if (!tint) return;
  for (let i = 0; i < co.length; i += 3) {
    const r = co[i];
    const g = co[i + 1];
    const b = co[i + 2];
    if (model === 'bug' && tint.p) {
      if (b > r * 1.7 && b > g * 1.35 && b > 50) {
        const lum = Math.min(1.15, b / 150);
        co[i] = Math.min(255, tint.p[0] * lum);
        co[i + 1] = Math.min(255, tint.p[1] * lum);
        co[i + 2] = Math.min(255, tint.p[2] * lum);
      }
    } else if (model === 'sup') {
      if (tint.r && r > 150 && g < 70 && b < 80) {
        co[i] = tint.r[0];
        co[i + 1] = tint.r[1];
        co[i + 2] = tint.r[2];
      } else if (tint.w && r > 200 && g > 200 && b > 200) {
        co[i] = tint.w[0];
        co[i + 1] = tint.w[1];
        co[i + 2] = tint.w[2];
      }
    }
  }
}

function recolorWheelRims(co: Uint8Array, wheelHex: string) {
  const [wr, wg, wb] = hexToRgb255(wheelHex);
  for (let i = 0; i < co.length; i += 3) {
    const r = co[i];
    const g = co[i + 1];
    const b = co[i + 2];
    const avg = (r + g + b) / 3;
    if (avg > 62) {
      const lum = Math.min(1.15, Math.max(0.45, avg / 160));
      co[i] = Math.min(255, wr * lum);
      co[i + 1] = Math.min(255, wg * lum);
      co[i + 2] = Math.min(255, wb * lum);
    }
  }
}

function getHeadlightColors(tint: HeadlightTint): {
  glow: number;
  beam: number;
} {
  if (tint === 'amber') return { glow: 0xffc845, beam: 0xffd275 };
  if (tint === 'ice') return { glow: 0x7ce8ff, beam: 0x62dcff };
  if (tint === 'crimson') return { glow: 0xff3b52, beam: 0xff5a6e };
  return { glow: 0xfff4dc, beam: 0xeaf4ff };
}

function makePlateTexture(plateText: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d')!;
  const bg = g.createLinearGradient(0, 0, 0, 128);
  bg.addColorStop(0, '#ffffff');
  bg.addColorStop(1, '#dde5f0');
  g.fillStyle = bg;
  g.fillRect(0, 0, 512, 128);

  g.fillStyle = '#1d4ed8';
  g.fillRect(0, 0, 68, 128);
  g.fillStyle = '#facc15';
  g.font = '800 28px "Chakra Petch", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('GT', 34, 68);
  g.strokeStyle = '#0f172a';
  g.lineWidth = 8;
  g.strokeRect(4, 4, 504, 120);

  g.fillStyle = '#0b101d';
  g.font = '800 72px "JetBrains Mono", monospace';
  g.fillText((plateText || 'APEX').slice(0, 6), 292, 70);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeDecalTexture(
  plateText: string,
  style: 'racing-stripe' | 'gt-number'
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 256, 256);

  if (style === 'gt-number') {
    g.fillStyle = '#f8fafc';
    g.fillRect(22, 28, 212, 200);
    g.fillStyle = '#ff6d1f';
    g.fillRect(22, 28, 212, 42);
    g.strokeStyle = '#0f172a';
    g.lineWidth = 8;
    g.strokeRect(22, 28, 212, 200);
    g.fillStyle = '#0b0f17';
    g.font = '700 22px "Chakra Petch", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('APEX GT', 128, 49);
    g.font = '800 84px "Chakra Petch", sans-serif';
    g.fillText((plateText || '01').slice(0, 4), 128, 152);
  } else {
    g.fillStyle = 'rgba(255, 109, 31, 0.92)';
    g.fillRect(72, 0, 46, 256);
    g.fillStyle = 'rgba(56, 210, 255, 0.92)';
    g.fillRect(138, 0, 46, 256);
    g.fillStyle = 'rgba(248, 250, 252, 0.95)';
    g.fillRect(122, 0, 12, 256);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addSculptedSpoiler(
  chassis: THREE.Group,
  style: SpoilerStyle,
  modelId: CarModelId,
  minZ: number,
  halfW: number,
  carbonMat: THREE.Material,
  alloyMat: THREE.Material,
  accentMat: THREE.Material,
  ownedGeos: THREE.BufferGeometry[],
  castShadows: boolean
) {
  if (style === 'stock') return;

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeos.push(g);
    return g;
  };
  const deckY = modelId === 'sup' ? 0.91 : 0.85;
  const wingZ = minZ + 0.16;
  const wingWidth = halfW * 1.98;

  if (style === 'lip') {
    const lipGeo = trackGeo(new THREE.BoxGeometry(halfW * 1.72, 0.065, 0.17));
    const lip = new THREE.Mesh(lipGeo, carbonMat);
    lip.position.set(0, deckY + 0.03, wingZ - 0.04);
    lip.rotation.x = 0.34;
    lip.castShadow = castShadows;
    chassis.add(lip);

    const trimGeo = trackGeo(new THREE.BoxGeometry(halfW * 1.66, 0.018, 0.03));
    const trim = new THREE.Mesh(trimGeo, accentMat);
    trim.position.set(0, deckY + 0.065, wingZ - 0.09);
    chassis.add(trim);
    return;
  }

  const isDual = style === 'dual-wing';
  const wingH = isDual ? 0.42 : 0.33;

  // Billet swan-neck uprights
  const uprightGeo = trackGeo(new THREE.BoxGeometry(0.038, wingH, 0.18));
  for (const sx of [-1, 1]) {
    const strut = new THREE.Mesh(uprightGeo, alloyMat);
    strut.position.set(sx * 0.42, deckY + wingH * 0.46, wingZ + 0.02);
    strut.rotation.x = -0.18;
    strut.castShadow = castShadows;
    chassis.add(strut);
  }

  // Main cambered GT3 carbon airfoil
  const mainBladeGeo = trackGeo(new THREE.BoxGeometry(wingWidth, 0.042, 0.31));
  const mainBlade = new THREE.Mesh(mainBladeGeo, carbonMat);
  mainBlade.position.set(0, deckY + wingH, wingZ - 0.04);
  mainBlade.rotation.x = 0.14;
  mainBlade.castShadow = castShadows;
  chassis.add(mainBlade);

  // Sculpted side endplates with accent racing stripe
  const epGeo = trackGeo(
    new THREE.BoxGeometry(0.028, isDual ? 0.34 : 0.24, 0.44)
  );
  const epStripeGeo = trackGeo(
    new THREE.BoxGeometry(0.032, 0.042, 0.4)
  );
  for (const sx of [-1, 1]) {
    const ep = new THREE.Mesh(epGeo, carbonMat);
    ep.position.set(sx * (wingWidth * 0.5 + 0.01), deckY + wingH + (isDual ? 0.05 : -0.02), wingZ - 0.03);
    ep.castShadow = castShadows;
    chassis.add(ep);

    const epStripe = new THREE.Mesh(epStripeGeo, accentMat);
    epStripe.position.set(sx * (wingWidth * 0.5 + 0.014), deckY + wingH + 0.02, wingZ - 0.03);
    chassis.add(epStripe);
  }

  if (isDual) {
    // Upper DRS time-attack flap + center stabilizer fin
    const upperBladeGeo = trackGeo(
      new THREE.BoxGeometry(wingWidth * 0.98, 0.032, 0.18)
    );
    const upperBlade = new THREE.Mesh(upperBladeGeo, carbonMat);
    upperBlade.position.set(0, deckY + wingH + 0.14, wingZ - 0.11);
    upperBlade.rotation.x = 0.28;
    upperBlade.castShadow = castShadows;
    chassis.add(upperBlade);

    const centerFinGeo = trackGeo(new THREE.BoxGeometry(0.026, 0.22, 0.34));
    const centerFin = new THREE.Mesh(centerFinGeo, accentMat);
    centerFin.position.set(0, deckY + wingH + 0.04, wingZ - 0.05);
    chassis.add(centerFin);
  }
}

function addSculptedBodyKit(
  chassis: THREE.Group,
  style: BodyKitStyle,
  minZ: number,
  maxZ: number,
  halfW: number,
  carbonMat: THREE.Material,
  alloyMat: THREE.Material,
  accentMat: THREE.Material,
  ownedGeos: THREE.BufferGeometry[],
  castShadows: boolean
) {
  if (style === 'stock') return;

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeos.push(g);
    return g;
  };
  const isWide = style === 'gt-wide';

  // Front aerodynamic carbon splitter tucked tightly under the lower bumper chin
  const splitW = halfW * (isWide ? 1.96 : 1.88);
  const splitD = isWide ? 0.34 : 0.24;
  const splitterZ = maxZ - 0.14;
  const splitterGeo = trackGeo(new THREE.BoxGeometry(splitW, 0.032, splitD));
  const splitter = new THREE.Mesh(splitterGeo, carbonMat);
  splitter.position.set(0, 0.125, splitterZ);
  splitter.castShadow = castShadows;
  chassis.add(splitter);

  // Subtle colored racing lip along front splitter leading edge
  const splitTrimGeo = trackGeo(new THREE.BoxGeometry(splitW * 0.94, 0.014, 0.024));
  const splitTrim = new THREE.Mesh(splitTrimGeo, accentMat);
  splitTrim.position.set(0, 0.138, splitterZ + splitD * 0.5 + 0.004);
  chassis.add(splitTrim);

  // Billet front splitter support tie-rods anchored into the grille mouth
  const rodGeo = trackGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.22, 6));
  for (const sx of [-1, 1]) {
    const rod = new THREE.Mesh(rodGeo, alloyMat);
    rod.position.set(sx * 0.34, 0.22, splitterZ + 0.08);
    rod.rotation.x = -0.28;
    chassis.add(rod);
  }

  // Carbon side skirt blades seated cleanly between front & rear wheel arches
  const skirtLen = (maxZ - minZ) * 0.43;
  const skirtW = isWide ? 0.14 : 0.095;
  const skirtGeo = trackGeo(new THREE.BoxGeometry(skirtW, 0.036, skirtLen));
  const skirtEdgeGeo = trackGeo(new THREE.BoxGeometry(0.018, 0.022, skirtLen * 0.94));
  for (const sx of [-1, 1]) {
    const skirtX = sx * (halfW - 0.02 + (isWide ? 0.04 : 0.012));
    const skirt = new THREE.Mesh(skirtGeo, carbonMat);
    skirt.position.set(skirtX, 0.138, -0.04);
    skirt.castShadow = castShadows;
    chassis.add(skirt);

    if (isWide) {
      const edge = new THREE.Mesh(skirtEdgeGeo, accentMat);
      edge.position.set(skirtX + sx * (skirtW * 0.5 + 0.004), 0.145, -0.04);
      chassis.add(edge);
    }
  }

  // Rear carbon diffuser with vertical aero strakes
  const diffW = halfW * (isWide ? 1.72 : 1.56);
  const diffBaseGeo = trackGeo(new THREE.BoxGeometry(diffW, 0.055, 0.28));
  const diffBase = new THREE.Mesh(diffBaseGeo, carbonMat);
  diffBase.position.set(0, 0.155, minZ + 0.08);
  chassis.add(diffBase);

  const finCount = isWide ? 5 : 3;
  const finGeo = trackGeo(new THREE.BoxGeometry(0.022, 0.13, 0.3));
  for (let i = 0; i < finCount; i++) {
    const fx = -diffW * 0.38 + (i / (finCount - 1)) * (diffW * 0.76);
    const fin = new THREE.Mesh(finGeo, carbonMat);
    fin.position.set(fx, 0.185, minZ + 0.06);
    chassis.add(fin);
  }

  if (isWide) {
    // Front bumper dive-plane canards attached flush to the front bumper cheeks
    const canardGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.022, 0.22));
    const rearBladeGeo = trackGeo(new THREE.BoxGeometry(0.075, 0.095, 0.18));
    for (const sx of [-1, 1]) {
      const canard = new THREE.Mesh(canardGeo, carbonMat);
      canard.position.set(sx * (halfW * 0.9), 0.27, maxZ - 0.36);
      canard.rotation.z = sx * 0.24;
      canard.rotation.y = sx * -0.22;
      chassis.add(canard);

      const rearBlade = new THREE.Mesh(rearBladeGeo, carbonMat);
      rearBlade.position.set(sx * (halfW + 0.02), 0.19, -0.04 - skirtLen * 0.48);
      chassis.add(rearBlade);
    }
  }
}

function addSculptedExhaust(
  chassis: THREE.Group,
  style: ExhaustStyle,
  modelId: CarModelId,
  minZ: number,
  carbonMat: THREE.Material,
  alloyMat: THREE.Material,
  ownedGeos: THREE.BufferGeometry[],
  ownedMats: THREE.Material[]
): number[] {
  const defaultPipes = modelId === 'sup' ? [-0.34, 0.34] : [-0.26, 0.26];
  if (style === 'stock') return defaultPipes;

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeos.push(g);
    return g;
  };

  const tiBlueMat = new THREE.MeshStandardMaterial({
    color: style === 'flame-ti' ? 0x628cff : 0x8ea4d6,
    metalness: 0.92,
    roughness: 0.16,
    emissive: style === 'flame-ti' ? 0x2648b8 : 0x0b1633,
    emissiveIntensity: style === 'flame-ti' ? 0.55 : 0.25,
  });
  const boreMat = new THREE.MeshBasicMaterial({ color: 0x06080d });
  ownedMats.push(tiBlueMat, boreMat);

  const pipeY = modelId === 'sup' ? 0.31 : 0.3;
  const offsets =
    style === 'quad-carbon'
      ? [-0.48, -0.31, 0.31, 0.48]
      : style === 'flame-ti'
        ? [-0.38, 0.38]
        : [-0.36, 0.36];

  const outerR = style === 'flame-ti' ? 0.072 : style === 'quad-carbon' ? 0.052 : 0.062;
  const pipeLen = style === 'flame-ti' ? 0.28 : 0.2;
  const outerGeo = trackGeo(
    new THREE.CylinderGeometry(outerR, outerR * 0.96, pipeLen, 14)
  );
  outerGeo.rotateX(Math.PI * 0.5);
  const innerGeo = trackGeo(
    new THREE.CylinderGeometry(outerR * 0.78, outerR * 0.78, 0.03, 12)
  );
  innerGeo.rotateX(Math.PI * 0.5);

  const tipMat = style === 'quad-carbon' ? carbonMat : tiBlueMat;
  for (const px of offsets) {
    const pipe = new THREE.Mesh(outerGeo, tipMat);
    pipe.position.set(px, pipeY, minZ - (style === 'flame-ti' ? 0.08 : 0.03));
    if (style === 'flame-ti') {
      pipe.rotation.x = -0.14; // Motorsport upward blast-pipe tilt
    }
    chassis.add(pipe);

    const ring = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(outerR * 0.94, 0.008, 6, 14)),
      style === 'quad-carbon' ? alloyMat : tiBlueMat
    );
    ring.position.set(px, pipeY + (style === 'flame-ti' ? 0.015 : 0), minZ - pipeLen * 0.5 - (style === 'flame-ti' ? 0.07 : 0.02));
    chassis.add(ring);

    const bore = new THREE.Mesh(innerGeo, boreMat);
    bore.position.set(px, pipeY + (style === 'flame-ti' ? 0.012 : 0), minZ - pipeLen * 0.5 - (style === 'flame-ti' ? 0.065 : 0.015));
    chassis.add(bore);
  }

  return offsets;
}

/**
 * Builds visible 3D Engine Stage hardware so every Garage engine upgrade
 * (Stage 2 FMIC Intercooler + Hood Vents, Stage 3 Ram-Air / V12 Velocity Stacks,
 * Stage 4 Exposed Twin/Quad Turbos + Glowing Titanium Charge Pipes + Roof Scoop)
 * visibly transforms the car in the showroom and on the track.
 */
function addSculptedEngineHardware(
  chassis: THREE.Group,
  stage: EngineStage,
  modelId: CarModelId,
  minZ: number,
  maxZ: number,
  maxY: number,
  carbonMat: THREE.Material,
  alloyMat: THREE.Material,
  accentMat: THREE.Material,
  ownedGeos: THREE.BufferGeometry[],
  ownedMats: THREE.Material[],
  castShadows: boolean
): THREE.MeshStandardMaterial | null {
  if (stage <= 1) return null;

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeos.push(g);
    return g;
  };

  const fmicMat = new THREE.MeshStandardMaterial({
    color: 0xdce6f5,
    metalness: 0.94,
    roughness: 0.2,
    envMapIntensity: 1.45,
  });
  const siliconeMat = new THREE.MeshStandardMaterial({
    color: 0xe62e2e,
    roughness: 0.32,
    metalness: 0.18,
  });
  const engineGlowMat = new THREE.MeshStandardMaterial({
    color: 0x7cb8ff,
    metalness: 0.92,
    roughness: 0.16,
    emissive: stage === 4 ? 0xff5a1f : 0x2563eb,
    emissiveIntensity: stage === 4 ? 0.55 : 0.22,
  });
  ownedMats.push(fmicMat, siliconeMat, engineGlowMat);

  // STAGE 2+: Exposed Front-Mount Aluminum Intercooler (FMIC) + Carbon Hood Heat Louvers
  const fmicW = modelId === 'sup' ? 0.78 : 0.72;
  const fmicCoreGeo = trackGeo(new THREE.BoxGeometry(fmicW, 0.21, 0.08));
  const fmicCore = new THREE.Mesh(fmicCoreGeo, fmicMat);
  fmicCore.position.set(0, 0.27, maxZ - 0.14);
  chassis.add(fmicCore);

  // Horizontal cooling fin ribs across the intercooler face
  const ribGeo = trackGeo(new THREE.BoxGeometry(fmicW * 0.96, 0.014, 0.095));
  for (let r = -2; r <= 2; r++) {
    const rib = new THREE.Mesh(ribGeo, alloyMat);
    rib.position.set(0, 0.27 + r * 0.036, maxZ - 0.135);
    chassis.add(rib);
  }
  // Red silicone boost pipe elbows flanking the intercooler
  const pipeGeo = trackGeo(new THREE.CylinderGeometry(0.034, 0.034, 0.16, 10));
  for (const sx of [-1, 1]) {
    const coupler = new THREE.Mesh(pipeGeo, siliconeMat);
    coupler.position.set(sx * (fmicW * 0.5 + 0.035), 0.28, maxZ - 0.16);
    coupler.rotation.z = sx * 0.3;
    chassis.add(coupler);
  }

  // Twin woven carbon hood heat extractor louvers
  const louverGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.028, 0.44));
  const hoodY = modelId === 'sup' ? 0.84 : 0.76;
  const hoodZ = modelId === 'sup' ? 1.12 : 1.18;
  for (const sx of [-1, 1]) {
    const louver = new THREE.Mesh(louverGeo, carbonMat);
    louver.position.set(sx * 0.36, hoodY, hoodZ);
    louver.rotation.x = 0.14;
    louver.castShadow = castShadows;
    chassis.add(louver);
  }

  if (stage >= 3) {
    // Front motorsport anodized billet tow hook ring
    const towGeo = trackGeo(new THREE.TorusGeometry(0.055, 0.012, 8, 16));
    const tow = new THREE.Mesh(towGeo, accentMat);
    tow.position.set(0.46, 0.26, maxZ - 0.01);
    tow.rotation.x = Math.PI * 0.5;
    chassis.add(tow);

    if (modelId === 'sup') {
      // Supra Stage 3: Twin sculpted carbon ram-air hood intake scoops + strut bridge
      const scoopGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.075, 0.58));
      for (const sx of [-1, 1]) {
        const scoop = new THREE.Mesh(scoopGeo, carbonMat);
        scoop.position.set(sx * 0.22, hoodY + 0.045, hoodZ - 0.08);
        scoop.rotation.x = 0.12;
        scoop.castShadow = castShadows;
        chassis.add(scoop);

        const intakeRim = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.2, 0.05, 0.04)),
          engineGlowMat
        );
        intakeRim.position.set(sx * 0.22, hoodY + 0.04, hoodZ + 0.21);
        chassis.add(intakeRim);
      }
    } else {
      // Bugatti Stage 3: Exposed Mid-Engine Carbon V12 Intake Plenums + 6 Anodized Velocity Stacks
      const plenumGeo = trackGeo(new THREE.BoxGeometry(0.18, 0.07, 0.82));
      const stackGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.024, 0.08, 10));
      for (const sx of [-1, 1]) {
        const plenum = new THREE.Mesh(plenumGeo, carbonMat);
        plenum.position.set(sx * 0.26, 0.94, minZ + 1.05);
        plenum.rotation.x = -0.15;
        plenum.castShadow = castShadows;
        chassis.add(plenum);

        for (let k = 0; k < 3; k++) {
          const stack = new THREE.Mesh(stackGeo, siliconeMat);
          stack.position.set(sx * 0.26, 0.99 - k * 0.035, minZ + 1.32 - k * 0.25);
          chassis.add(stack);
        }
      }
    }
  }

  if (stage >= 4) {
    // STAGE 4 HYPER: Exposed Billet Twin-Turbo Manifold, Spun Aluminum Compressor Snails & Sleek Tapered GT1 Carbon Roof Snorkel
    const scoopZ = modelId === 'sup' ? -0.18 : -0.12;
    const roofBaseY = maxY - 0.025;

    // Tapered aerodynamic carbon spine fairing hugging the roofline
    const spineGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.14, 0.68, 6));
    spineGeo.rotateX(Math.PI * 0.5);
    spineGeo.scale(1.25, 0.36, 1.0);
    const spine = new THREE.Mesh(spineGeo, carbonMat);
    spine.position.set(0, roofBaseY + 0.032, scoopZ - 0.08);
    spine.rotation.x = 0.05;
    spine.castShadow = castShadows;
    chassis.add(spine);

    // Flared low-profile intake cowl mouth + recessed dark mesh & thin accent lip
    const cowlGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.055, 0.18));
    const cowl = new THREE.Mesh(cowlGeo, carbonMat);
    cowl.position.set(0, roofBaseY + 0.04, scoopZ + 0.2);
    cowl.castShadow = castShadows;
    chassis.add(cowl);

    const meshMat = new THREE.MeshStandardMaterial({
      color: 0x05070b,
      roughness: 0.9,
      metalness: 0.2,
    });
    ownedMats.push(meshMat);
    const mouthMesh = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.22, 0.038, 0.02)),
      meshMat
    );
    mouthMesh.position.set(0, roofBaseY + 0.038, scoopZ + 0.292);
    chassis.add(mouthMesh);

    const lipTrim = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.26, 0.012, 0.024)),
      accentMat
    );
    lipTrim.position.set(0, roofBaseY + 0.068, scoopZ + 0.288);
    chassis.add(lipTrim);

    const turboY = modelId === 'sup' ? hoodY + 0.095 : 1.02;
    const turboZ = modelId === 'sup' ? hoodZ - 0.12 : minZ + 0.95;

    // Twin billet turbocharger compressor housings + glowing titanium charge pipes
    const snailGeo = trackGeo(new THREE.TorusGeometry(0.085, 0.038, 10, 18));
    const coreGeo = trackGeo(new THREE.CylinderGeometry(0.052, 0.052, 0.06, 12));
    coreGeo.rotateX(Math.PI * 0.5);
    const chargePipeGeo = trackGeo(new THREE.CylinderGeometry(0.026, 0.026, 0.44, 10));
    chargePipeGeo.rotateX(Math.PI * 0.5);

    for (const sx of [-1, 1]) {
      const snail = new THREE.Mesh(snailGeo, alloyMat);
      snail.position.set(sx * 0.19, turboY, turboZ);
      snail.castShadow = castShadows;
      chassis.add(snail);

      const core = new THREE.Mesh(coreGeo, engineGlowMat);
      core.position.set(sx * 0.19, turboY, turboZ + 0.015);
      chassis.add(core);

      const cPipe = new THREE.Mesh(chargePipeGeo, engineGlowMat);
      cPipe.position.set(sx * 0.13, turboY - 0.02, turboZ + 0.24);
      cPipe.rotation.y = sx * -0.18;
      chassis.add(cPipe);
    }

    // Center carbon manifold brace
    const braceGeo = trackGeo(new THREE.BoxGeometry(0.46, 0.036, 0.18));
    const brace = new THREE.Mesh(braceGeo, carbonMat);
    brace.position.set(0, turboY + 0.02, turboZ - 0.14);
    chassis.add(brace);
  }

  return engineGlowMat;
}

function addWheelUpgradeAndBrakes(
  pivot: THREE.Group,
  spinGroup: THREE.Group,
  sideSign: number,
  radius: number,
  wheelStyle: WheelStyle,
  wheelHex: string | null,
  caliperHex: string,
  carbonMat: THREE.Material,
  ownedGeos: THREE.BufferGeometry[],
  ownedMats: THREE.Material[]
): THREE.MeshStandardMaterial {
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeos.push(g);
    return g;
  };

  // High-detail racing brake disc (rotates & glows hot under braking) + painted 6-piston caliper
  const rotorMat = new THREE.MeshStandardMaterial({
    color: 0xc8d2e0,
    metalness: 0.92,
    roughness: 0.22,
    emissive: 0xff3b0a,
    emissiveIntensity: 0.0,
    envMapIntensity: 1.35,
  });
  const caliperMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(caliperHex || '#e62e2e'),
    metalness: 0.32,
    roughness: 0.18,
    clearcoat: 0.95,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.25,
  });
  ownedMats.push(rotorMat, caliperMat);

  const rotorGeo = trackGeo(
    new THREE.CylinderGeometry(radius * 0.6, radius * 0.6, 0.036, 18)
  );
  rotorGeo.rotateZ(Math.PI * 0.5);
  const rotor = new THREE.Mesh(rotorGeo, rotorMat);
  rotor.position.set(sideSign * 0.055, 0, 0);
  spinGroup.add(rotor);

  const caliperGeo = trackGeo(new THREE.BoxGeometry(0.072, radius * 0.46, radius * 0.26));
  const caliper = new THREE.Mesh(caliperGeo, caliperMat);
  caliper.position.set(sideSign * 0.072, radius * 0.16, -radius * 0.36);
  pivot.add(caliper);

  if (wheelStyle === 'stock') return rotorMat;

  const rimColor = wheelHex ? new THREE.Color(wheelHex) : new THREE.Color(0xdbe4f0);
  const rimMat = new THREE.MeshStandardMaterial({
    color: rimColor,
    metalness: 0.86,
    roughness: 0.18,
    envMapIntensity: 1.25,
  });
  const nutMat = new THREE.MeshStandardMaterial({
    color: 0xff3b2f,
    metalness: 0.6,
    roughness: 0.25,
  });
  ownedMats.push(rimMat, nutMat);

  const faceX = sideSign * 0.135;
  const rimR = radius * 0.69;

  // Outer forged barrel lip ring
  const lipGeo = trackGeo(new THREE.TorusGeometry(rimR, 0.022, 8, 22));
  lipGeo.rotateY(Math.PI * 0.5);
  const lip = new THREE.Mesh(lipGeo, rimMat);
  lip.position.set(faceX, 0, 0);
  spinGroup.add(lip);

  // Centerlock hub nut
  const hubGeo = trackGeo(new THREE.CylinderGeometry(0.048, 0.056, 0.04, 10));
  hubGeo.rotateZ(Math.PI * 0.5);
  const hub = new THREE.Mesh(hubGeo, nutMat);
  hub.position.set(faceX + sideSign * 0.012, 0, 0);
  spinGroup.add(hub);

  if (wheelStyle === 'aero-disc') {
    const discGeo = trackGeo(new THREE.CylinderGeometry(rimR * 0.94, rimR * 0.94, 0.02, 20));
    discGeo.rotateZ(Math.PI * 0.5);
    const disc = new THREE.Mesh(discGeo, carbonMat);
    disc.position.set(faceX - sideSign * 0.005, 0, 0);
    spinGroup.add(disc);

    // Radial cooling vanes on turbofan disc
    const vaneGeo = trackGeo(new THREE.BoxGeometry(0.018, rimR * 0.82, 0.026));
    for (let k = 0; k < 6; k++) {
      const vane = new THREE.Mesh(vaneGeo, rimMat);
      vane.position.set(faceX + sideSign * 0.005, 0, 0);
      vane.rotation.x = (k * Math.PI) / 6;
      spinGroup.add(vane);
    }
    return rotorMat;
  }

  const spokeCount = wheelStyle === 'forged-multi' ? 10 : 5;
  const spokeW = wheelStyle === 'forged-multi' ? 0.026 : 0.056;
  const spokeGeo = trackGeo(new THREE.BoxGeometry(0.028, rimR * 1.85, spokeW));
  for (let k = 0; k < spokeCount; k++) {
    const spoke = new THREE.Mesh(spokeGeo, rimMat);
    spoke.position.set(faceX - sideSign * 0.004, 0, 0);
    spoke.rotation.x = (k * Math.PI) / spokeCount;
    spinGroup.add(spoke);
  }
  return rotorMat;
}

export interface CarVisualTextures {
  contactShadow: THREE.Texture;
  underglow: THREE.Texture;
  nitroGlow: THREE.Texture;
  exhaustFlameReal: THREE.Texture;
  nitroFlameReal: THREE.Texture;
  headlightGlow: THREE.Texture;
  headlightBeam: THREE.Texture;
  brakeGlow: THREE.Texture;
}

function createRealExhaustFlameMaterial(
  fireTex: THREE.Texture,
  nitroTex: THREE.Texture
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 1.0 },
      uBlueMode: { value: 0.0 },
      uFireTex: { value: fireTex },
      uNitroTex: { value: nitroTex },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uIntensity;
      varying vec2 vUv;

      void main() {
        vUv = uv;
        vec3 pos = position;
        // High-speed supersonic aerodynamic flame flutter toward the tip (uv.y = 1)
        float tipFactor = uv.y * uv.y;
        float waveA = sin(uv.y * 14.0 - uTime * 54.0);
        float waveB = cos(uv.y * 9.0 - uTime * 39.0 + pos.x * 8.0);
        pos.x += (waveA * 0.032 + waveB * 0.018) * tipFactor * uIntensity;
        pos.y += (waveB * 0.024) * tipFactor * uIntensity;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uIntensity;
      uniform float uBlueMode;
      uniform sampler2D uFireTex;
      uniform sampler2D uNitroTex;
      varying vec2 vUv;

      void main() {
        // Turbulent supersonic flow distortion along flame axis
        vec2 uv = vUv;
        float sway = sin(uv.y * 16.0 - uTime * 62.0) * 0.042 * uv.y;
        float pinch = mix(0.92, 1.15, uv.y);
        vec2 sampleUv = vec2(clamp((uv.x - 0.5) * pinch + 0.5 + sway, 0.01, 0.99), uv.y);

        vec3 fireCol = texture2D(uFireTex, sampleUv).rgb;
        vec3 nitroCol = texture2D(uNitroTex, sampleUv).rgb;
        vec3 col = mix(fireCol, nitroCol, clamp(uBlueMode, 0.0, 1.0));

        // Secondary high-frequency Mach diamond shimmer pulse
        float machPulse = 0.86 + 0.24 * sin(uv.y * 28.0 - uTime * 75.0);
        // Incandescent white-blue nozzle base boost
        float nozzleHot = exp(-uv.y * 7.5) * exp(-pow((uv.x - 0.5) * 4.5, 2.0));
        vec3 coreTint = mix(vec3(1.0, 0.92, 0.78), vec3(0.76, 0.95, 1.0), uBlueMode);
        col = col * machPulse * (1.28 * uIntensity) + coreTint * nozzleHot * 0.85 * uIntensity;

        // Clean edge feathering so additive plane boundaries are 100% invisible
        float edgeX = smoothstep(0.0, 0.14, uv.x) * smoothstep(1.0, 0.86, uv.x);
        float edgeY = smoothstep(0.0, 0.06, uv.y) * smoothstep(1.0, 0.84, uv.y);
        float lum = max(col.r, max(col.g, col.b));
        float alpha = clamp(lum * edgeX * edgeY * 1.15, 0.0, 1.0);
        if (alpha < 0.015) discard;
        gl_FragColor = vec4(col * edgeX * edgeY, alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

export function buildCarVisual(
  variant: CarVariant,
  tex: CarVisualTextures,
  castShadows: boolean,
  simplifyPbr = false,
  customization?: CarCustomization
): CarVisual {
  const parsed = getParsedModel(variant.model);

  const root = new THREE.Group();
  const chassis = new THREE.Group();
  root.add(chassis);

  const ownedGeometries: THREE.BufferGeometry[] = [];
  const ownedMaterials: THREE.Material[] = [];

  const finish = customization?.finish ?? 'gloss';
  const windowTint: WindowTintStyle = customization?.windowTint ?? 'smoke';
  const stance: StanceStyle = customization?.stance ?? 'track';
  const caliperHex = customization?.caliperHex ?? '#e62e2e';
  const stanceDrop = stance === 'slammed' ? -0.072 : stance === 'lowered' ? -0.038 : 0;
  const camberRad = stance === 'slammed' ? 0.095 : stance === 'lowered' ? 0.042 : 0;
  chassis.position.y = stanceDrop;

  const bodyRough =
    finish === 'matte'
      ? 0.56
      : finish === 'metallic'
        ? 0.11
        : finish === 'pearl'
          ? 0.09
          : 0.16;
  const bodyMetal =
    finish === 'matte'
      ? 0.15
      : finish === 'metallic'
        ? 0.74
        : finish === 'pearl'
          ? 0.48
          : 0.3;
  const clearcoatVal = finish === 'matte' ? 0.08 : 1.0;

  const bodyMat = simplifyPbr
    ? new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: Math.min(0.7, bodyRough + 0.04),
        metalness: bodyMetal,
        envMapIntensity: finish === 'matte' ? 0.48 : 1.05,
        side: THREE.DoubleSide,
      })
    : new THREE.MeshPhysicalMaterial({
        vertexColors: true,
        roughness: bodyRough,
        metalness: bodyMetal,
        clearcoat: clearcoatVal,
        clearcoatRoughness: finish === 'matte' ? 0.42 : 0.022,
        reflectivity: finish === 'matte' ? 0.36 : 1.0,
        ior: 1.54,
        iridescence: finish === 'pearl' ? 0.92 : finish === 'metallic' ? 0.18 : 0.0,
        iridescenceIOR: finish === 'pearl' ? 1.52 : 1.35,
        envMapIntensity: finish === 'matte' ? 0.52 : finish === 'pearl' ? 1.42 : 1.28,
        side: THREE.DoubleSide,
      });

  const glassSpec: Record<
    WindowTintStyle,
    { color: number; opacity: number; metalness: number; roughness: number; irid: number; env: number }
  > = {
    clear: { color: 0x162436, opacity: 0.52, metalness: 0.38, roughness: 0.04, irid: 0.0, env: 1.45 },
    smoke: { color: 0x050a14, opacity: 0.84, metalness: 0.74, roughness: 0.03, irid: 0.08, env: 1.7 },
    limo: { color: 0x020408, opacity: 0.96, metalness: 0.88, roughness: 0.025, irid: 0.0, env: 1.85 },
    'mirror-blue': { color: 0x0c3c6e, opacity: 0.92, metalness: 0.94, roughness: 0.02, irid: 0.85, env: 2.15 },
    'gold-visor': { color: 0x6b4708, opacity: 0.93, metalness: 0.95, roughness: 0.02, irid: 0.95, env: 2.2 },
  };
  const gs = glassSpec[windowTint] ?? glassSpec.smoke;

  const glassMat = simplifyPbr
    ? new THREE.MeshStandardMaterial({
        color: gs.color,
        roughness: gs.roughness + 0.02,
        metalness: gs.metalness,
        envMapIntensity: gs.env * 0.82,
        transparent: true,
        opacity: gs.opacity,
        side: THREE.DoubleSide,
      })
    : new THREE.MeshPhysicalMaterial({
        color: gs.color,
        roughness: gs.roughness,
        metalness: gs.metalness,
        clearcoat: 1.0,
        clearcoatRoughness: 0.018,
        reflectivity: 1.0,
        iridescence: gs.irid,
        iridescenceIOR: 1.6,
        envMapIntensity: gs.env,
        transparent: true,
        opacity: gs.opacity,
        side: THREE.DoubleSide,
      });

  const wheelMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: customization?.wheelHex ? 0.34 : 0.56,
    metalness: customization?.wheelHex ? 0.58 : 0.28,
    envMapIntensity: 1.05,
    side: THREE.DoubleSide,
  });

  const carbonTex = getCarbonFiberTexture();
  const carbonMat = simplifyPbr
    ? new THREE.MeshStandardMaterial({
        color: 0xd2d8e4,
        map: carbonTex,
        roughness: 0.24,
        metalness: 0.45,
        envMapIntensity: 1.1,
      })
    : new THREE.MeshPhysicalMaterial({
        color: 0xdbe2ee,
        map: carbonTex,
        bumpMap: carbonTex,
        bumpScale: 0.012,
        roughness: 0.22,
        metalness: 0.42,
        clearcoat: 0.95,
        clearcoatRoughness: 0.04,
        envMapIntensity: 1.35,
      });

  const alloyMat = new THREE.MeshStandardMaterial({
    color: 0xd8e0ec,
    roughness: 0.16,
    metalness: 0.94,
    envMapIntensity: 1.38,
  });
  const accentColor = customization?.paintHex || variant.sw || '#ff6d1f';
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(accentColor),
    roughness: 0.2,
    metalness: 0.44,
    emissive: new THREE.Color(accentColor),
    emissiveIntensity: 0.22,
  });

  ownedMaterials.push(glassMat, carbonMat, alloyMat, accentMat);

  const wheels: WheelRef[] = [];
  const rotorMats: THREE.MeshStandardMaterial[] = [];
  const bodyBox = new THREE.Box3();
  const wheelStyle = customization?.wheelStyle ?? 'stock';

  for (const part of parsed.parts) {
    const co = new Uint8Array(part.baseColorBytes);
    if (part.meta.n === 'body') {
      recolorVertexColors(
        co,
        variant.tint,
        variant.model,
        customization?.paintHex
      );
    } else if (part.meta.c && customization?.wheelHex) {
      recolorWheelRims(co, customization.wheelHex);
    }

    const cf = new Float32Array(part.meta.nv * 3);
    for (let i = 0; i < part.meta.nv * 3; i++) {
      cf[i] = LUT[co[i]];
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(part.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(part.nr, 3));
    g.setAttribute('color', new THREE.BufferAttribute(cf, 3));
    g.setIndex(new THREE.BufferAttribute(part.idx, 1));
    ownedGeometries.push(g);

    if (part.meta.n === 'body' || part.meta.n === 'glass') {
      g.computeBoundingBox();
      if (g.boundingBox) bodyBox.union(g.boundingBox);
      const mesh = new THREE.Mesh(
        g,
        part.meta.n === 'glass' ? glassMat : bodyMat
      );
      mesh.castShadow = castShadows && part.meta.n === 'body';
      mesh.receiveShadow = castShadows;
      chassis.add(mesh);
    } else if (part.meta.c) {
      const mesh = new THREE.Mesh(g, wheelMat);
      mesh.castShadow = castShadows;
      const pivot = new THREE.Group();
      pivot.position.set(part.meta.c[0], part.meta.c[1], part.meta.c[2]);
      const spinGroup = new THREE.Group();
      spinGroup.add(mesh);
      pivot.add(spinGroup);
      root.add(pivot);

      const radius = part.meta.r || 0.35;
      const sideSign = part.meta.c[0] >= 0 ? 1 : -1;
      if (camberRad > 0) {
        // Real motorsport negative camber tilt (top of tire tucks inward)
        pivot.rotation.z = sideSign * camberRad;
      }
      const rotorMat = addWheelUpgradeAndBrakes(
        pivot,
        spinGroup,
        sideSign,
        radius,
        wheelStyle,
        customization?.wheelHex ?? null,
        caliperHex,
        carbonMat,
        ownedGeometries,
        ownedMaterials
      );
      rotorMats.push(rotorMat);

      wheels.push({
        pivot,
        spinGroup,
        baseY: part.meta.c[1],
        radius,
        isFront: part.meta.c[2] > 0,
      });
    }
  }

  const minX = Number.isFinite(bodyBox.min.x) ? bodyBox.min.x : -1.0;
  const maxX = Number.isFinite(bodyBox.max.x) ? bodyBox.max.x : 1.0;
  const minZ = Number.isFinite(bodyBox.min.z) ? bodyBox.min.z : -2.25;
  const maxZ = Number.isFinite(bodyBox.max.z) ? bodyBox.max.z : 2.35;
  const maxY = Number.isFinite(bodyBox.max.y) ? bodyBox.max.y : 1.25;
  const halfW = (maxX - minX) * 0.5;

  // Sculpted 3D Garage Modifications (Spoilers, Body/Aero Kits, Performance Exhausts)
  addSculptedSpoiler(
    chassis,
    customization?.spoilerStyle ?? 'stock',
    variant.model,
    minZ,
    halfW,
    carbonMat,
    alloyMat,
    accentMat,
    ownedGeometries,
    castShadows
  );
  addSculptedBodyKit(
    chassis,
    customization?.bodyKit ?? 'stock',
    minZ,
    maxZ,
    halfW,
    carbonMat,
    alloyMat,
    accentMat,
    ownedGeometries,
    castShadows
  );
  const engineGlowMat = addSculptedEngineHardware(
    chassis,
    customization?.engineStage ?? 1,
    variant.model,
    minZ,
    maxZ,
    maxY,
    carbonMat,
    alloyMat,
    accentMat,
    ownedGeometries,
    ownedMaterials,
    castShadows
  );
  const exhaustStyle = customization?.exhaustStyle ?? 'stock';
  const pipeOffsets = addSculptedExhaust(
    chassis,
    exhaustStyle,
    variant.model,
    minZ,
    carbonMat,
    alloyMat,
    ownedGeometries,
    ownedMaterials
  );

  // Custom 3D Rear Number Plate with woven carbon surround frame & twin LED pips
  let plateTex: THREE.CanvasTexture | null = null;
  if (customization?.plateText) {
    plateTex = makePlateTexture(customization.plateText);
    const frameGeo = new THREE.BoxGeometry(0.61, 0.18, 0.022);
    const plateGeo = new THREE.BoxGeometry(0.56, 0.145, 0.028);
    const plateMat = new THREE.MeshStandardMaterial({
      map: plateTex,
      roughness: 0.24,
      metalness: 0.2,
      emissive: 0xffffff,
      emissiveMap: plateTex,
      emissiveIntensity: 0.14,
    });
    const ledGeo = new THREE.BoxGeometry(0.055, 0.014, 0.025);
    const ledMat = new THREE.MeshBasicMaterial({ color: 0xeef6ff });
    ownedGeometries.push(frameGeo, plateGeo, ledGeo);
    ownedMaterials.push(plateMat, ledMat);

    const plateY = variant.model === 'sup' ? 0.56 : 0.49;
    const frameMesh = new THREE.Mesh(frameGeo, carbonMat);
    frameMesh.position.set(0, plateY, minZ - 0.012);
    chassis.add(frameMesh);

    const plateMesh = new THREE.Mesh(plateGeo, plateMat);
    plateMesh.position.set(0, plateY, minZ - 0.02);
    plateMesh.rotation.y = Math.PI;
    chassis.add(plateMesh);

    for (const sx of [-0.14, 0.14]) {
      const led = new THREE.Mesh(ledGeo, ledMat);
      led.position.set(sx, plateY + 0.085, minZ - 0.024);
      chassis.add(led);
    }
  }

  // Custom Roof/Hood Racing Decal or Twin Motorsport Stripes
  let decalTex: THREE.CanvasTexture | null = null;
  if (customization && customization.decalStyle !== 'none') {
    decalTex = makeDecalTexture(
      customization.plateText || '01',
      customization.decalStyle
    );
    const decalMat = new THREE.MeshBasicMaterial({
      map: decalTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    ownedMaterials.push(decalMat);
    if (customization.decalStyle === 'gt-number') {
      const hoodGeo = new THREE.PlaneGeometry(0.62, 0.62);
      ownedGeometries.push(hoodGeo);
      const hoodPlate = new THREE.Mesh(hoodGeo, decalMat);
      hoodPlate.rotation.x = -Math.PI * 0.5 + 0.14;
      hoodPlate.position.set(
        0,
        variant.model === 'sup' ? 0.85 : 0.79,
        variant.model === 'sup' ? 1.15 : 1.2
      );
      chassis.add(hoodPlate);
    } else {
      const roofGeo = new THREE.PlaneGeometry(0.75, 1.35);
      ownedGeometries.push(roofGeo);
      const roofStripe = new THREE.Mesh(roofGeo, decalMat);
      roofStripe.rotation.x = -Math.PI * 0.5;
      roofStripe.position.set(0, maxY + 0.012, -0.05);
      chassis.add(roofStripe);
    }
  }

  // Grounding under-car radial contact shadow right above asphalt surface
  const shadowGeo = new THREE.PlaneGeometry(halfW * 2.55, (maxZ - minZ) * 1.14);
  shadowGeo.rotateX(-Math.PI * 0.5);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: tex.contactShadow,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  ownedGeometries.push(shadowGeo);
  ownedMaterials.push(shadowMat);
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.set(0, 0.018, (minZ + maxZ) * 0.5);
  shadowMesh.renderOrder = 2;
  root.add(shadowMesh);

  // Optional Neon Underglow Ground Projection (saturated perimeter halo hugging the sills)
  let underglowMat: THREE.MeshBasicMaterial | null = null;
  if (customization?.underglowHex) {
    const ugGeo = new THREE.PlaneGeometry(halfW * 2.65, (maxZ - minZ) * 1.12);
    ugGeo.rotateX(-Math.PI * 0.5);
    underglowMat = new THREE.MeshBasicMaterial({
      map: tex.underglow,
      color: new THREE.Color(customization.underglowHex),
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    ownedGeometries.push(ugGeo);
    ownedMaterials.push(underglowMat);
    const ugMesh = new THREE.Mesh(ugGeo, underglowMat);
    ugMesh.position.set(0, 0.026, (minZ + maxZ) * 0.5);
    ugMesh.renderOrder = 3;
    root.add(ugMesh);
  }

  // Optical headlight flares & twin volumetric road beams tinted by customization
  const hlCols = getHeadlightColors(customization?.headlightTint ?? 'xenon');
  const headlightGlowMat = new THREE.SpriteMaterial({
    map: tex.headlightGlow,
    color: hlCols.glow,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const hlPos =
    variant.model === 'sup'
      ? { x: 0.72, y: 0.61, z: 1.98 }
      : { x: 0.66, y: 0.56, z: 2.02 };
  for (const sx of [-1, 1]) {
    const sp = new THREE.Sprite(headlightGlowMat);
    sp.position.set(sx * hlPos.x, hlPos.y, hlPos.z);
    sp.scale.set(0.36, 0.22, 1);
    chassis.add(sp);
  }

  const headlightBeamMat = new THREE.MeshBasicMaterial({
    map: tex.headlightBeam,
    color: hlCols.beam,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beamGeo = new THREE.PlaneGeometry(3.6, 18.0);
  beamGeo.rotateX(-Math.PI * 0.5);
  ownedGeometries.push(beamGeo);
  for (const sx of [-1, 1]) {
    const beam = new THREE.Mesh(beamGeo, headlightBeamMat);
    beam.position.set(sx * 0.72, 0.055, maxZ + 8.6);
    beam.rotation.y = sx * 0.04;
    beam.renderOrder = 3;
    root.add(beam);
  }

  // Reactive crimson brake-light flares
  const brakeGlowMat = new THREE.SpriteMaterial({
    map: tex.brakeGlow,
    color: 0xff2936,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const tlPos =
    variant.model === 'sup'
      ? { x: 0.68, y: 0.74, z: -2.02 }
      : { x: 0.66, y: 0.62, z: -2.38 };
  for (const sx of [-1, 1]) {
    const sp = new THREE.Sprite(brakeGlowMat);
    sp.position.set(sx * tlPos.x, tlPos.y, tlPos.z);
    sp.scale.set(0.58, 0.3, 1);
    chassis.add(sp);
  }

  // Real Photorealistic Volumetric Mach-Diamond Exhaust Flames (3 Crossed Axial Planes + GLSL Turbulence)
  const nitroGroup = new THREE.Group();
  nitroGroup.position.set(
    0,
    variant.model === 'sup' ? 0.32 : 0.305,
    minZ - (exhaustStyle === 'flame-ti' ? 0.16 : 0.03)
  );
  nitroGroup.visible = false;

  const flameLen = exhaustStyle === 'flame-ti' ? 2.15 : exhaustStyle === 'quad-carbon' ? 1.65 : 1.85;
  const flameWidth = exhaustStyle === 'quad-carbon' ? 0.44 : exhaustStyle === 'flame-ti' ? 0.62 : 0.54;
  const flamePlaneGeo = new THREE.PlaneGeometry(flameWidth, flameLen, 2, 10);
  // Orient UV.y = 0 at the exhaust nozzle (z = 0) and UV.y = 1 streaming rearward (-Z)
  flamePlaneGeo.translate(0, flameLen * 0.5, 0);
  flamePlaneGeo.rotateX(-Math.PI * 0.5);
  ownedGeometries.push(flamePlaneGeo);

  const flameMat = createRealExhaustFlameMaterial(
    tex.exhaustFlameReal,
    tex.nitroFlameReal
  );
  ownedMaterials.push(flameMat);

  const nitroCones: THREE.Object3D[] = [];
  for (const px of pipeOffsets) {
    const jetCluster = new THREE.Group();
    jetCluster.position.set(px, 0, 0);
    // 3 crossed axial planes (0°, 60°, 120°) create a crisp volumetric 3D jet from every camera angle
    for (let k = 0; k < 3; k++) {
      const plane = new THREE.Mesh(flamePlaneGeo, flameMat);
      plane.rotation.z = (k * Math.PI) / 3;
      plane.renderOrder = 6;
      jetCluster.add(plane);
    }
    nitroGroup.add(jetCluster);
    nitroCones.push(jetCluster);
  }

  const spriteMat = new THREE.SpriteMaterial({
    map: tex.nitroGlow,
    color: exhaustStyle === 'flame-ti' ? 0xff9a38 : 0x45d6ff,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  ownedMaterials.push(spriteMat);
  const nitroGlow = new THREE.Sprite(spriteMat);
  nitroGlow.scale.set(2.1, 1.2, 1);
  nitroGlow.position.set(0, 0.04, -0.42);
  nitroGlow.renderOrder = 5;
  nitroGroup.add(nitroGlow);
  chassis.add(nitroGroup);

  return {
    root,
    chassis,
    wheels,
    bodyMat,
    wheelMat,
    headlightGlowMat,
    headlightBeamMat,
    brakeGlowMat,
    underglowMat,
    rotorMats,
    engineGlowMat,
    nitroGroup,
    nitroCones,
    nitroGlow,
    flameMat,
    plateTex,
    decalTex,
    ownedGeometries,
    ownedMaterials,
    modelId: variant.model,
    exhaustStyle,
    stanceDrop,
    prevSpeed: 0,
    suspHeave: 0,
    brakeHeat: 0,
    backfireTimer: 0,
  };
}

export function disposeCarVisual(vis: CarVisual) {
  vis.plateTex?.dispose();
  vis.decalTex?.dispose();
  vis.bodyMat.dispose();
  vis.wheelMat.dispose();
  vis.headlightGlowMat.dispose();
  vis.headlightBeamMat.dispose();
  vis.brakeGlowMat.dispose();
  for (let i = 0; i < vis.ownedGeometries.length; i++) {
    vis.ownedGeometries[i].dispose();
  }
  for (let i = 0; i < vis.ownedMaterials.length; i++) {
    vis.ownedMaterials[i].dispose();
  }
}

export function updateCarVisual(
  vis: CarVisual,
  car: CarState,
  steer: number,
  clockSec: number
) {
  vis.root.position.set(car.x, 0.12, car.z);
  vis.root.rotation.y = car.h;

  // Dynamic suspension body roll, braking nose-dive, acceleration squat & curb/surface heave
  const speedRatio = Math.min(1, Math.abs(car.s) / 38);
  const targetRoll = -steer * speedRatio * 0.048;
  const accelDelta = car.s - vis.prevSpeed;
  vis.prevSpeed = car.s;
  const targetPitch = car.brakingActive
    ? 0.03
    : car.nitroActive
      ? -0.026
      : Math.max(-0.02, Math.min(0.024, -accelDelta * 0.028));

  const onCurb = Math.abs(car.lat) > 8.6;
  const rumbleAmp = car.off ? 0.032 : onCurb ? 0.018 : 0.004;
  const targetHeave =
    Math.sin(clockSec * (car.off ? 38 : 24) + car.idx) *
      rumbleAmp *
      speedRatio -
    (car.brakingActive ? 0.016 : 0) +
    (car.nitroActive ? 0.012 : 0);
  vis.suspHeave += (targetHeave - vis.suspHeave) * 0.28;

  vis.chassis.rotation.z += (targetRoll - vis.chassis.rotation.z) * 0.22;
  vis.chassis.rotation.x += (targetPitch - vis.chassis.rotation.x) * 0.18;
  vis.chassis.position.y = vis.stanceDrop + vis.suspHeave;

  const knAngle = steer * 0.42;
  for (let i = 0; i < vis.wheels.length; i++) {
    const w = vis.wheels[i];
    w.spinGroup.rotation.x = car.spin / w.radius;
    w.pivot.position.y =
      w.baseY +
      (onCurb || car.off
        ? Math.sin(clockSec * 42 + i * 1.7) * 0.012 * speedRatio
        : 0);
    if (w.isFront) {
      w.pivot.rotation.y = knAngle;
    }
  }

  // Dynamic glowing hot brake discs under hard braking at speed
  const targetHeat = car.brakingActive && Math.abs(car.s) > 14 ? Math.min(1, Math.abs(car.s) / 55) : 0;
  vis.brakeHeat += (targetHeat - vis.brakeHeat) * (targetHeat > vis.brakeHeat ? 0.16 : 0.05);
  const rotorGlow = vis.brakeHeat * 1.65;
  for (let i = 0; i < vis.rotorMats.length; i++) {
    vis.rotorMats[i].emissiveIntensity = rotorGlow;
  }

  // Pulsing exposed turbo/intake heat glow during boost & high speed
  if (vis.engineGlowMat) {
    vis.engineGlowMat.emissiveIntensity = car.nitroActive
      ? 1.35 + 0.35 * Math.sin(clockSec * 36)
      : 0.32 + speedRatio * 0.45;
  }

  vis.brakeGlowMat.opacity = car.brakingActive ? 0.94 : 0.18;

  const flameActive = car.nitroActive || vis.backfireTimer > 0.01;
  vis.nitroGroup.visible = flameActive;
  if (flameActive) {
    const isBlueNitro =
      car.nitroActive && vis.exhaustStyle !== 'flame-ti' ? 1.0 : car.nitroActive ? 0.52 : 0.0;
    const strength = car.nitroActive
      ? 1.08 + 0.16 * Math.sin(clockSec * 58 + car.idx)
      : Math.min(1.0, vis.backfireTimer * 4.5);
    const lenPulse =
      (car.nitroActive ? 1.0 : 0.72 * strength) *
      (0.9 + 0.22 * Math.sin(clockSec * 54 + car.idx * 0.7));
    const widthPulse = car.nitroActive ? 1.04 : 0.86;

    vis.flameMat.uniforms.uTime.value = clockSec;
    vis.flameMat.uniforms.uIntensity.value = strength;
    vis.flameMat.uniforms.uBlueMode.value = isBlueNitro;

    for (let i = 0; i < vis.nitroCones.length; i++) {
      vis.nitroCones[i].scale.set(widthPulse, widthPulse, lenPulse);
    }
    const glowMat = vis.nitroGlow.material as THREE.SpriteMaterial;
    glowMat.color.setHex(isBlueNitro > 0.65 ? 0x45d6ff : 0xff8a26);
    glowMat.opacity = 0.88 * strength;
    vis.nitroGlow.scale.set(2.1 * lenPulse, 1.2 * lenPulse, 1);
  }
}
