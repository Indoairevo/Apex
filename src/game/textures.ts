import * as THREE from 'three';

export interface RaceTextures {
  grass: THREE.CanvasTexture;
  asphalt: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  asphaltRough: THREE.CanvasTexture;
  trees: THREE.CanvasTexture;
  mountainDay: THREE.Texture;
  mountainSunset: THREE.Texture;
  citySkyline: THREE.CanvasTexture;
  coastalHorizon: THREE.CanvasTexture;
  desertCanyon: THREE.CanvasTexture;
  gpStadium: THREE.CanvasTexture;
  japanPanorama: THREE.CanvasTexture;
  farSkyline: THREE.CanvasTexture;
  startGrid: THREE.CanvasTexture;
  barrier: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  underglow: THREE.CanvasTexture;
  nitroGlow: THREE.CanvasTexture;
  exhaustFlameReal: THREE.Texture;
  nitroFlameReal: THREE.Texture;
  headlightGlow: THREE.CanvasTexture;
  headlightBeam: THREE.CanvasTexture;
  brakeGlow: THREE.CanvasTexture;
  gantryBanner: THREE.CanvasTexture;
  gantryLightsCanvas: HTMLCanvasElement;
  gantryLightsTex: THREE.CanvasTexture;
  crowd: THREE.CanvasTexture;
  sponsors: THREE.CanvasTexture[];
  brakeBoards: THREE.CanvasTexture[];
  ensureCircuitPanorama: (id: 'city' | 'coastal' | 'desert' | 'gp' | 'japan') => void;
  dispose: () => void;
}

function loadMountainTexture(
  primaryUrl: string,
  maxAniso: number,
  onReady?: () => void
): THREE.Texture {
  const tex = new THREE.Texture();
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.repeat.set(2, 1);

  const hiResImg = new Image();
  hiResImg.onload = () => {
    tex.image = hiResImg;
    tex.needsUpdate = true;
    onReady?.();
  };
  hiResImg.onerror = () => {
    // The procedural sky dome remains valid if an optional panorama is missing.
    onReady?.();
  };
  hiResImg.src = primaryUrl;

  return tex;
}

/**
 * Loads a rich 16:9 HD circuit panorama (Night City skyline, Coastal cliffs,
 * Desert canyons, GP Arena) and wraps it seamlessly 360° by mirror-tiling
 * horizontally with a soft feathered top-edge fade into the 3D sky dome.
 */
function loadSeamlessPanoramaTexture(
  url: string,
  maxAniso: number,
  repeatX = 2,
  onReady?: () => void
): { tex: THREE.CanvasTexture; load: () => void } {
  // Tiny 4x4 placeholder until the circuit is actually selected (saves ~6 MB RAM per idle circuit)
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 4;
  const g = canvas.getContext('2d')!;
  g.clearRect(0, 0, 4, 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.repeat.set(repeatX, 1);
  tex.anisotropy = maxAniso;

  let started = false;
  const load = () => {
    if (started) return;
    started = true;
    const img = new Image();
    img.onload = () => {
      const w = 2048;
      const h = 768;
      canvas.width = w;
      canvas.height = h;
      g.clearRect(0, 0, w, h);

      // Draw [original | horizontally mirrored] for 100% seamless 360° wrap
      const halfW = w * 0.5;
      g.drawImage(img, 0, 0, halfW, h);
      g.save();
      g.translate(w, 0);
      g.scale(-1, 1);
      g.drawImage(img, 0, 0, halfW, h);
      g.restore();

      // Soft feathered alpha mask along the top sky border so it blends invisibly into the 3D sky dome
      g.globalCompositeOperation = 'destination-in';
      const mask = g.createLinearGradient(0, 0, 0, h);
      mask.addColorStop(0.0, 'rgba(0,0,0,0)');
      mask.addColorStop(0.14, 'rgba(0,0,0,0.42)');
      mask.addColorStop(0.32, 'rgba(0,0,0,0.96)');
      mask.addColorStop(1.0, 'rgba(0,0,0,1)');
      g.fillStyle = mask;
      g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'source-over';

      tex.needsUpdate = true;
      onReady?.();
    };
    img.src = url;
  };

  return { tex, load };
}

/**
 * Loads a high-resolution panorama JPG at its full native pixel resolution
 * and keys out the pure white sky into smooth feathered alpha so it composites
 * crisply in front of the mountain vista and sky dome.
 */
function loadKeyedVistaTexture(
  url: string,
  maxAniso: number,
  repeatX: number,
  trimBottomWhiteBand: boolean,
  onReady?: () => void
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1376;
  canvas.height = 768;
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.clearRect(0, 0, canvas.width, canvas.height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.repeat.set(repeatX, 1);
  tex.anisotropy = maxAniso;

  const img = new Image();
  img.onload = () => {
    const w = img.naturalWidth || 1376;
    const h = img.naturalHeight || 768;
    canvas.width = w;
    canvas.height = h;
    g.clearRect(0, 0, w, h);
    g.drawImage(img, 0, 0, w, h);

    if (trimBottomWhiteBand) {
      const imgData = g.getImageData(0, 0, w, h);
      const d = imgData.data;
      let maxContentRow = h - 1;
      for (let y = h - 1; y >= 0; y--) {
        let darkFound = false;
        const rowOff = y * w * 4;
        for (let x = 0; x < w; x += 4) {
          const r = d[rowOff + x * 4];
          const gr = d[rowOff + x * 4 + 1];
          const b = d[rowOff + x * 4 + 2];
          if (r < 210 || gr < 210 || b < 210) {
            darkFound = true;
            break;
          }
        }
        if (darkFound) {
          maxContentRow = y;
          break;
        }
      }
      if (maxContentRow < h - 8 && maxContentRow > 80) {
        g.clearRect(0, 0, w, h);
        g.drawImage(
          img,
          0,
          0,
          w,
          maxContentRow,
          0,
          Math.round(h * 0.25),
          w,
          Math.round(h * 0.75)
        );
      }
    }

    const finalData = g.getImageData(0, 0, w, h);
    const fd = finalData.data;
    for (let y = 0; y < h; y++) {
      const topFade = y < 20 ? 0 : Math.min(1, (y - 20) / (h * 0.14));
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const r = fd[i];
        const gr = fd[i + 1];
        const b = fd[i + 2];
        const lum = (r + gr + b) / 3;
        const maxC = Math.max(r, gr, b);
        const minC = Math.min(r, gr, b);
        const sat = maxC - minC;

        const keyAlpha = Math.max(0, Math.min(1, (242 - lum) / 28 + sat / 34));
        fd[i + 3] = Math.round(keyAlpha * topFade * 255);
      }
    }
    g.putImageData(finalData, 0, 0);
    tex.needsUpdate = true;
    onReady?.();
  };
  img.src = url;
  return tex;
}

/**
 * Loads the 4-tree photorealistic alpine conifer sprite sheet at native HD
 * resolution and keys out its pure white background with clean edge defringing.
 */
function loadHdTreeSheetTexture(
  maxAniso: number,
  onReady?: () => void
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1376;
  canvas.height = 768;
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.clearRect(0, 0, canvas.width, canvas.height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;

  const img = new Image();
  img.onload = () => {
    const w = img.naturalWidth || 1376;
    const h = img.naturalHeight || 768;
    canvas.width = w;
    canvas.height = h;
    g.clearRect(0, 0, w, h);
    g.drawImage(img, 0, 0, w, h);

    const imgData = g.getImageData(0, 0, w, h);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i];
      const gr = d[i + 1];
      const b = d[i + 2];
      const lum = (r + gr + b) / 3;
      const sat = Math.max(r, gr, b) - Math.min(r, gr, b);
      const alpha = Math.max(0, Math.min(1, (226 - lum) / 36 + sat / 34));
      d[i + 3] = Math.round(alpha * 255);
      if (alpha > 0.04 && alpha < 0.96) {
        d[i] = Math.max(0, Math.round(r * 0.48));
        d[i + 1] = Math.max(0, Math.round(gr * 0.62));
        d[i + 2] = Math.max(0, Math.round(b * 0.46));
      }
    }
    g.putImageData(imgData, 0, 0);
    tex.needsUpdate = true;
    onReady?.();
  };
  img.onerror = () => {
    tex.needsUpdate = true;
    onReady?.();
  };
  img.src = './assets/alpine-trees-hd.webp';

  return tex;
}

/**
 * Loads the HD alpine meadow grass texture, crops out the corner edge, and
 * creates a seamless 2x2 mirrored tile at 1024x1024 so the entire valley looks lush.
 */
function makeHdGrassTexture(
  maxAniso: number,
  onReady?: () => void
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const g = c.getContext('2d')!;
  g.fillStyle = '#3b6428';
  g.fillRect(0, 0, 1024, 1024);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(145, 145);
  tex.anisotropy = maxAniso;

  const img = new Image();
  img.onload = () => {
    const srcSize = Math.floor(
      Math.min(img.naturalWidth, img.naturalHeight) * 0.74
    );
    const half = 512;
    const drawTile = (
      dx: number,
      dy: number,
      flipX: boolean,
      flipY: boolean
    ) => {
      g.save();
      g.translate(dx + (flipX ? half : 0), dy + (flipY ? half : 0));
      g.scale(flipX ? -1 : 1, flipY ? -1 : 1);
      g.drawImage(img, 0, 0, srcSize, srcSize, 0, 0, half, half);
      g.restore();
    };
    drawTile(0, 0, false, false);
    drawTile(half, 0, true, false);
    drawTile(0, half, false, true);
    drawTile(half, half, true, true);
    tex.needsUpdate = true;
    onReady?.();
  };
  img.onerror = () => {
    tex.needsUpdate = true;
    onReady?.();
  };
  img.src = './assets/alpine-grass-hd.webp';

  return tex;
}

/**
 * Full 1024x1024 HD motorsport circuit asphalt composited from the generated
 * aggregate photograph + FIA white edge boundaries + subtle lane rubbering.
 */
function makeEnhancedAsphaltTexture(
  maxAniso: number,
  onReady?: () => void
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const g = c.getContext('2d')!;

  g.fillStyle = '#2d323a';
  g.fillRect(0, 0, 1024, 1024);

  const paintMarkings = () => {
    const groove = g.createLinearGradient(0, 0, 1024, 0);
    groove.addColorStop(0.0, 'rgba(8,10,14,0.22)');
    groove.addColorStop(0.18, 'rgba(10,12,18,0.32)');
    groove.addColorStop(0.5, 'rgba(18,22,28,0.06)');
    groove.addColorStop(0.82, 'rgba(10,12,18,0.32)');
    groove.addColorStop(1.0, 'rgba(8,10,14,0.22)');
    g.fillStyle = groove;
    g.fillRect(0, 0, 1024, 1024);

    g.fillStyle = 'rgba(244,247,252,0.92)';
    g.fillRect(24, 0, 16, 1024);
    g.fillRect(984, 0, 16, 1024);

    g.fillStyle = 'rgba(236,242,248,0.36)';
    for (let y = 40; y < 1024; y += 256) {
      g.fillRect(507, y, 10, 108);
    }
  };

  paintMarkings();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2);
  tex.anisotropy = maxAniso;

  const img = new Image();
  img.onload = () => {
    g.drawImage(img, 0, 0, 1024, 1024);
    g.fillStyle = 'rgba(16, 20, 26, 0.24)';
    g.fillRect(0, 0, 1024, 1024);
    paintMarkings();
    tex.needsUpdate = true;
    onReady?.();
  };
  img.onerror = () => {
    paintMarkings();
    tex.needsUpdate = true;
    onReady?.();
  };
  img.src = './assets/circuit-asphalt-hd.webp';
  return tex;
}

function makeAsphaltBumpTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#808080';
  g.fillRect(0, 0, 512, 512);

  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 22000; i++) {
    const x = (rand() * 512) | 0;
    const y = (rand() * 512) | 0;
    const v = 90 + ((rand() * 82) | 0);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2);
  tex.anisotropy = maxAniso;
  return tex;
}

function makeAsphaltRoughTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0.0, '#d8d8d8');
  grad.addColorStop(0.22, '#868686');
  grad.addColorStop(0.5, '#b6b6b6');
  grad.addColorStop(0.78, '#868686');
  grad.addColorStop(1.0, '#d8d8d8');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2);
  tex.anisotropy = maxAniso;
  return tex;
}

function makeStartGridTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 1024, 128);

  const sq = 32;
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 32; col++) {
      g.fillStyle =
        (row + col) % 2 === 0
          ? 'rgba(246,248,252,0.92)'
          : 'rgba(18,22,28,0.92)';
      g.fillRect(col * sq, row * sq, sq, sq);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 256, 256);
  const grad = g.createRadialGradient(128, 128, 18, 128, 128, 122);
  grad.addColorStop(0.0, 'rgba(4,6,10,0.88)');
  grad.addColorStop(0.54, 'rgba(4,6,10,0.6)');
  grad.addColorStop(0.84, 'rgba(4,6,10,0.16)');
  grad.addColorStop(1.0, 'rgba(4,6,10,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeUnderglowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 256, 256);
  const grad = g.createRadialGradient(128, 128, 36, 128, 128, 122);
  grad.addColorStop(0.0, 'rgba(255,255,255,0.22)');
  grad.addColorStop(0.52, 'rgba(255,255,255,0.72)');
  grad.addColorStop(0.76, 'rgba(255,255,255,0.28)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeRadialGlowTexture(
  innerColor: string,
  midColor: string,
  outerColor: string
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 3, 64, 64, 62);
  grad.addColorStop(0.0, innerColor);
  grad.addColorStop(0.32, midColor);
  grad.addColorStop(0.68, outerColor);
  grad.addColorStop(1.0, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeGantryBannerTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 192;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0d131d';
  g.fillRect(0, 0, 1024, 192);

  const sq = 24;
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      g.fillStyle = (row + col) % 2 === 0 ? '#f4f6f9' : '#131922';
      g.fillRect(col * sq, row * sq, sq, sq);
      g.fillRect(1024 - (col + 1) * sq, row * sq, sq, sq);
    }
  }

  g.fillStyle = '#ff6d1f';
  g.fillRect(192, 0, 640, 14);
  g.fillRect(192, 178, 640, 14);

  g.fillStyle = '#ffffff';
  g.font = '800 72px "Chakra Petch", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('APEX DUEL', 512, 86);

  g.fillStyle = '#38d2ff';
  g.font = '700 26px "Chakra Petch", sans-serif';
  g.fillText('ULTIMATE X CHAMPIONSHIP', 512, 142);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeCrowdTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#242b38';
  g.fillRect(0, 0, 256, 128);

  const palette = [
    '#e8513c',
    '#38bdf8',
    '#facc15',
    '#ffffff',
    '#fb923c',
    '#94a3b8',
  ];
  let seed = 4242;
  const rand = () => {
    seed = (seed * 48271) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let row = 0; row < 8; row++) {
    const y = 8 + row * 15;
    g.fillStyle = row % 2 === 0 ? '#1b212d' : '#2a3344';
    g.fillRect(0, y + 6, 256, 6);
    for (let x = 4; x < 252; x += 7) {
      g.fillStyle = palette[(rand() * palette.length) | 0];
      g.fillRect(x, y, 4, 6);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

function makeSponsorTextures(): THREE.CanvasTexture[] {
  const specs: Array<[string, string, string]> = [
    ['APEX X', '#0d1524', '#ff6d1f'],
    ['TURBO-X', '#151923', '#38d2ff'],
    ['NITROLUX', '#1b1026', '#fbbf24'],
    ['VELOCITÀ', '#240f15', '#f8fafc'],
    ['REDLINE', '#121822', '#ef4444'],
    ['TOKYO GT', '#091522', '#00f0ff'],
  ];
  return specs.map(([label, bg, fg]) => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 160;
    const g = c.getContext('2d')!;
    g.fillStyle = bg;
    g.fillRect(0, 0, 512, 160);
    g.fillStyle = fg;
    g.fillRect(0, 0, 512, 14);
    g.fillRect(0, 146, 512, 14);
    g.font = '800 68px "Chakra Petch", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(label, 256, 84);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  });
}

export function paintGantryLights(
  canvas: HTMLCanvasElement,
  tex: THREE.CanvasTexture,
  countdownSec: number,
  isRacing: boolean
) {
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#0a0d14';
  g.fillRect(0, 0, 512, 96);

  const litCount = isRacing ? 5 : Math.max(0, 4 - Math.ceil(countdownSec));
  const color = isRacing ? '#22e67c' : '#ff3326';

  for (let i = 0; i < 5; i++) {
    const cx = 64 + i * 96;
    const cy = 48;
    const lit = isRacing || i < litCount;
    if (lit) {
      const grad = g.createRadialGradient(cx, cy, 4, cx, cy, 38);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.35, color);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.beginPath();
      g.arc(cx, cy, 38, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = lit ? color : '#27171a';
    g.beginPath();
    g.arc(cx, cy, 22, 0, Math.PI * 2);
    g.fill();

    g.strokeStyle = '#3b4254';
    g.lineWidth = 3;
    g.stroke();
  }
  tex.needsUpdate = true;
}

function makeJapanPanoramaTexture(
  maxAniso: number,
  onReady?: () => void
): { tex: THREE.CanvasTexture; load: () => void } {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 4;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  tex.wrapS = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  let loaded = false;
  const load = () => {
    if (loaded) return;
    loaded = true;
    canvas.width = 2048;
    canvas.height = 768;
    const g = canvas.getContext('2d')!;
    const sky = g.createLinearGradient(0, 0, 0, 768);
    sky.addColorStop(0, '#263c65');
    sky.addColorStop(0.42, '#8ca8c1');
    sky.addColorStop(0.72, '#f1b7a5');
    sky.addColorStop(1, '#e6a58e');
    g.fillStyle = sky;
    g.fillRect(0, 0, 2048, 768);
    const sun = g.createRadialGradient(1530, 300, 8, 1530, 300, 145);
    sun.addColorStop(0, 'rgba(255,246,218,0.96)');
    sun.addColorStop(0.42, 'rgba(255,211,183,0.34)');
    sun.addColorStop(1, 'rgba(255,211,183,0)');
    g.fillStyle = sun;
    g.fillRect(1360, 130, 340, 340);
    // Layered foothills.
    const ridge = (color: string, base: number, peak: number, step: number) => {
      g.beginPath(); g.moveTo(0, 600);
      for (let x = 0; x <= 2048; x += step) {
        const y = base - Math.abs(Math.sin(x * 0.004 + peak) * 44) - Math.abs(Math.sin(x * 0.009 + peak * 2) * 26);
        g.lineTo(x, y);
      }
      g.lineTo(2048, 768); g.lineTo(0, 768); g.closePath();
      g.fillStyle = color; g.fill();
    };
    ridge('#536d78', 640, 1.1, 20);
    // Iconic Mount Fuji silhouette and snow cap.
    g.beginPath(); g.moveTo(700, 590); g.bezierCurveTo(815, 520, 880, 335, 1024, 210); g.bezierCurveTo(1150, 332, 1202, 510, 1350, 590); g.closePath();
    const fuji = g.createLinearGradient(0, 230, 0, 590);
    fuji.addColorStop(0, '#52677a'); fuji.addColorStop(1, '#283b50');
    g.fillStyle = fuji; g.fill();
    g.beginPath(); g.moveTo(953, 282); g.lineTo(1024, 210); g.lineTo(1095, 283); g.lineTo(1064, 272); g.lineTo(1040, 295); g.lineTo(1018, 278); g.lineTo(995, 300); g.lineTo(976, 281); g.closePath();
    g.fillStyle = '#edf1ec'; g.fill();
    // Distant forest silhouette and soft mist bands.
    ridge('#314e4d', 675, 2.7, 14);
    g.fillStyle = 'rgba(227,236,230,0.19)';
    for (let i = 0; i < 5; i++) { g.fillRect(0, 570 + i * 23, 2048, 8); }
    for (let x = 0; x < 2048; x += 62) {
      const y = 645 + Math.sin(x * 0.017) * 14;
      g.fillStyle = '#203d3c'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 19, y - 38); g.lineTo(x + 37, y); g.closePath(); g.fill();
    }
    tex.needsUpdate = true;
    onReady?.();
  };
  return { tex, load };
}

export function createRaceTextures(
  maxAniso: number,
  onAssetReady?: () => void
): RaceTextures {
  const grass = makeHdGrassTexture(maxAniso, onAssetReady);
  const asphalt = makeEnhancedAsphaltTexture(maxAniso, onAssetReady);
  const asphaltBump = makeAsphaltBumpTexture(maxAniso);
  const asphaltRough = makeAsphaltRoughTexture(maxAniso);
  const trees = loadHdTreeSheetTexture(maxAniso, onAssetReady);
  const mountainDay = loadMountainTexture(
    './assets/mountain-day.webp',
    maxAniso,
    onAssetReady
  );
  const mountainSunset = loadMountainTexture(
    './assets/mountain-sunset.webp',
    maxAniso,
    onAssetReady
  );
  const cityPano = loadSeamlessPanoramaTexture(
    './assets/city-skyline-night-hd.webp',
    maxAniso,
    2,
    onAssetReady
  );
  const coastalPano = loadSeamlessPanoramaTexture(
    './assets/coastal-horizon-hd.webp',
    maxAniso,
    2,
    onAssetReady
  );
  const desertPano = loadSeamlessPanoramaTexture(
    './assets/desert-canyon-hd.webp',
    maxAniso,
    2,
    onAssetReady
  );
  const gpPano = loadSeamlessPanoramaTexture(
    './assets/gp-stadium-hd.webp',
    maxAniso,
    2,
    onAssetReady
  );
  const japanPano = makeJapanPanoramaTexture(maxAniso, onAssetReady);
  const citySkyline = cityPano.tex;
  const coastalHorizon = coastalPano.tex;
  const desertCanyon = desertPano.tex;
  const gpStadium = gpPano.tex;
  const farSkyline = loadKeyedVistaTexture(
    './assets/far-circuit-skyline.webp',
    maxAniso,
    4,
    true,
    onAssetReady
  );
  const startGrid = makeStartGridTexture();
  const barrier = makeBarrierTexture(maxAniso);
  const contactShadow = makeContactShadowTexture();
  const underglow = makeUnderglowTexture();
  const nitroGlow = makeRadialGlowTexture(
    'rgba(255,255,255,1)',
    'rgba(130,225,255,0.92)',
    'rgba(30,130,255,0.4)'
  );
  const exhaustFlameReal = loadRealFlameTexture(
    './assets/exhaust-flame-real.webp',
    false,
    maxAniso,
    onAssetReady
  );
  const nitroFlameReal = loadRealFlameTexture(
    './assets/nitro-flame-real.webp',
    true,
    maxAniso,
    onAssetReady
  );
  const headlightGlow = makeRadialGlowTexture(
    'rgba(255,255,255,0.95)',
    'rgba(215,242,255,0.55)',
    'rgba(140,210,255,0.14)'
  );
  const headlightBeam = makeHeadlightBeamTexture();
  const brakeGlow = makeRadialGlowTexture(
    'rgba(255,235,235,0.95)',
    'rgba(255,42,42,0.72)',
    'rgba(210,10,18,0.22)'
  );
  const gantryBanner = makeGantryBannerTexture();

  const gantryLightsCanvas = document.createElement('canvas');
  gantryLightsCanvas.width = 512;
  gantryLightsCanvas.height = 96;
  const gantryLightsTex = new THREE.CanvasTexture(gantryLightsCanvas);
  gantryLightsTex.colorSpace = THREE.SRGBColorSpace;
  paintGantryLights(gantryLightsCanvas, gantryLightsTex, 3, false);

  const crowd = makeCrowdTexture();
  const sponsors = makeSponsorTextures();
  const brakeBoards = makeBrakeBoardTextures();

  return {
    grass,
    asphalt,
    asphaltBump,
    asphaltRough,
    trees,
    mountainDay,
    mountainSunset,
    citySkyline,
    coastalHorizon,
    desertCanyon,
    gpStadium,
    japanPanorama: japanPano.tex,
    farSkyline,
    startGrid,
    barrier,
    contactShadow,
    underglow,
    nitroGlow,
    exhaustFlameReal,
    nitroFlameReal,
    headlightGlow,
    headlightBeam,
    brakeGlow,
    gantryBanner,
    gantryLightsCanvas,
    gantryLightsTex,
    crowd,
    sponsors,
    brakeBoards,
    ensureCircuitPanorama(id: 'city' | 'coastal' | 'desert' | 'gp' | 'japan') {
      if (id === 'city') cityPano.load();
      else if (id === 'coastal') coastalPano.load();
      else if (id === 'desert') desertPano.load();
      else if (id === 'gp') gpPano.load();
      else if (id === 'japan') japanPano.load();
    },
    dispose() {
      grass.dispose();
      asphalt.dispose();
      asphaltBump.dispose();
      asphaltRough.dispose();
      trees.dispose();
      mountainDay.dispose();
      mountainSunset.dispose();
      citySkyline.dispose();
      coastalHorizon.dispose();
      desertCanyon.dispose();
      gpStadium.dispose();
      japanPano.tex.dispose();
      farSkyline.dispose();
      startGrid.dispose();
      barrier.dispose();
      contactShadow.dispose();
      underglow.dispose();
      nitroGlow.dispose();
      exhaustFlameReal.dispose();
      nitroFlameReal.dispose();
      headlightGlow.dispose();
      headlightBeam.dispose();
      brakeGlow.dispose();
      gantryBanner.dispose();
      gantryLightsTex.dispose();
      crowd.dispose();
      sponsors.forEach((s) => s.dispose());
      brakeBoards.forEach((b) => b.dispose());
    },
  };
}

function loadRealFlameTexture(
  url: string,
  isBlueNitro: boolean,
  maxAniso: number,
  onReady?: () => void
): THREE.Texture {
  // Instant procedural jet-flame fallback while high-res photorealistic asset loads
  const fallback = document.createElement('canvas');
  fallback.width = 128;
  fallback.height = 256;
  const g = fallback.getContext('2d')!;
  g.fillStyle = '#000000';
  g.fillRect(0, 0, 128, 256);
  const grad = g.createLinearGradient(64, 256, 64, 16);
  if (isBlueNitro) {
    grad.addColorStop(0.0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.28, 'rgba(90,225,255,0.95)');
    grad.addColorStop(0.65, 'rgba(72,95,255,0.65)');
    grad.addColorStop(1.0, 'rgba(0,0,0,0)');
  } else {
    grad.addColorStop(0.0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.22, 'rgba(130,210,255,0.9)');
    grad.addColorStop(0.55, 'rgba(255,138,28,0.85)');
    grad.addColorStop(1.0, 'rgba(0,0,0,0)');
  }
  g.fillStyle = grad;
  g.beginPath();
  g.moveTo(42, 256);
  g.quadraticCurveTo(32, 130, 64, 8);
  g.quadraticCurveTo(96, 130, 86, 256);
  g.closePath();
  g.fill();

  const tex = new THREE.CanvasTexture(fallback);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAniso;

  const img = new Image();
  img.onload = () => {
    const targetW = Math.min(512, img.naturalWidth || 256);
    const targetH = Math.min(512, img.naturalHeight || 512);
    fallback.width = targetW;
    fallback.height = targetH;
    const ctx2 = fallback.getContext('2d');
    if (ctx2) {
      ctx2.clearRect(0, 0, targetW, targetH);
      ctx2.drawImage(img, 0, 0, targetW, targetH);
    }
    tex.needsUpdate = true;
    onReady?.();
  };
  img.src = url;
  return tex;
}

function makeHeadlightBeamTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  const img = g.createImageData(w, h);
  const d = img.data;

  for (let y = 0; y < h; y++) {
    const t = y / (h - 1);
    const halfWidth = 10 + t * 50;
    const longFade = Math.pow(1 - t, 1.65) * Math.min(1, t * 14 + 0.25);

    for (let x = 0; x < w; x++) {
      const dx = Math.abs(x - w * 0.5) / halfWidth;
      if (dx >= 1.25) continue;
      const radial = Math.max(0, 1 - dx);
      const softCone = radial * radial * (3 - 2 * radial);
      const core = Math.exp(-dx * dx * 3.8);
      const alpha = Math.min(
        1,
        (softCone * 0.52 + core * 0.42) * longFade * 0.88
      );
      const idx = (y * w + x) * 4;
      d[idx] = Math.round(255 - t * 65);
      d[idx + 1] = Math.round(252 - t * 30);
      d[idx + 2] = 255;
      d[idx + 3] = Math.round(alpha * 255);
    }
  }
  g.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBrakeBoardTextures(): THREE.CanvasTexture[] {
  return ['150', '100', '50'].map((num) => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const g = c.getContext('2d')!;
    g.fillStyle = '#f8fafc';
    g.fillRect(0, 0, 256, 128);
    g.strokeStyle = '#dc2626';
    g.lineWidth = 12;
    g.strokeRect(6, 6, 244, 116);
    g.fillStyle = '#0f172a';
    g.font = '900 72px "Chakra Petch", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(`${num}m`, 128, 66);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  });
}

function makeBarrierTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 128;
  const g = c.getContext('2d')!;

  g.fillStyle = '#dde3ea';
  g.fillRect(0, 0, 1024, 128);

  g.fillStyle = '#adb7c4';
  g.fillRect(0, 0, 1024, 14);
  g.fillStyle = '#8b95a3';
  g.fillRect(0, 106, 1024, 22);

  const stripeW = 256;
  for (let x = 0; x < 1024; x += stripeW) {
    const isRed = ((x / stripeW) | 0) % 2 === 0;
    g.fillStyle = isRed ? '#c82020' : '#f4f7fb';
    g.fillRect(x, 22, stripeW, 74);

    g.fillStyle = 'rgba(20, 28, 38, 0.35)';
    g.fillRect(x, 0, 4, 128);
  }

  g.fillStyle = '#1b2230';
  g.fillRect(0, 18, 1024, 5);
  g.fillRect(0, 96, 1024, 5);

  let seed = 4242;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 3500; i++) {
    const x = (rand() * 1024) | 0;
    const y = (rand() * 128) | 0;
    g.fillStyle = rand() > 0.5 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.05)';
    g.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}
