import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { RaceHud } from './game/hud';
import { RaceWorld } from './game/RaceWorld';
import { preloadCarModelAsset } from './game/carLoader';
import { CAR_VARIANTS } from './game/rules';
import { loadProfile } from './game/storage';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
const canvasRoot = document.getElementById('canvas-root');
const hudRoot = document.getElementById('hud-root');

if (!canvasRoot || !hudRoot) {
  throw new Error('Missing #canvas-root or #hud-root container in index.html');
}

const isNative = Capacitor.isNativePlatform();

// Tag native Android Capacitor or standalone PWA launch so touch controls activate reliably
const isStandalonePwa =
  window.matchMedia('(display-mode: fullscreen)').matches ||
  window.matchMedia('(display-mode: standalone)').matches;
if (isNative || isStandalonePwa) {
  document.documentElement.classList.add('is-native-android');
}

let world: RaceWorld | null = null;
let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;

async function toggleAppFullscreen() {
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen();
      const orient = screen.orientation as unknown as {
        lock?: (mode: string) => Promise<void>;
      };
      if (orient?.lock) {
        await orient.lock('landscape').catch(() => undefined);
      }
    } else {
      await document.exitFullscreen();
    }
  } catch {
    // Ignore if fullscreen is blocked by host iframe or browser policy
  }
}

async function triggerInstallApp() {
  if (!deferredInstallPrompt) return;
  try {
    await deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
  } catch {
    // Ignore dismissed prompt errors
  }
  deferredInstallPrompt = null;
  document.getElementById('btn-install-app')?.classList.add('hidden');
}

const hud = new RaceHud(hudRoot, {
  onSelectTimeOfDay: (tod) => world?.setTimeOfDay(tod),
  onSelectWeather: (weather) => world?.setWeather(weather),
  onSelectDifficulty: (d) => world?.setDifficulty(d),
  onSelectLaps: (laps) => world?.setLaps(laps),
  onSelectRaceMode: (mode) => world?.setRaceMode(mode),
  onSelectTrack: (id) => world?.selectTrack(id),
  onSelectCar: (id) => world?.selectCar(id),
  onUnlockCar: (id, currency) => world?.unlockCar(id, currency) ?? false,
  onPurchaseDiamondPack: (packId) => world?.purchaseDiamondPack(packId) ?? false,
  onExchangeCoinBundle: (bundleId) => world?.exchangeCoinBundle(bundleId) ?? false,
  onClaimDaily: () => world?.claimDailyReward() ?? false,
  onClaimMission: (missionId) => world?.claimMission(missionId) ?? false,
  onUpdateCustomization: (patch) => world?.updateCustomization(patch),
  onResetCustomization: () => world?.resetCarCustomization(),
  onSetGarageCam: (angle) => world?.setGarageCameraAngle(angle),
  onRevEngine: () => world?.previewEngineRev(),
  onCapturePhoto: () => world?.captureGaragePhoto(),
  onExportSave: () => world?.exportProfileBackup(),
  onImportSave: (json) => world?.importProfileBackup(json) ?? false,
  onUpdateAudio: (patch) => world?.updateAudioSettings(patch),
  onUpdateGraphics: (patch) => world?.updateGraphicsSettings(patch),
  onResetChampionship: () => world?.resetChampionship(),
  onAdvanceChampionship: () => world?.advanceChampionshipRound(),
  onStartRace: () => world?.startRace(),
  onCycleCamera: () => world?.cycleCamera(),
  onToggleMute: () => world?.toggleMute(),
  onTogglePause: () => world?.togglePause(),
  onRecoverCar: () => world?.recoverPlayer(),
  onRestartRace: () => world?.restartRace(),
  onChangeCar: () => world?.returnToGarage(),
  onToggleFullscreen: () => void toggleAppFullscreen(),
  onInstallApp: () => void triggerInstallApp(),
  onTouchControl: (key, val) => world?.setTouchControl(key, val),
});

// Load only the player's chosen chassis before starting WebGL. The second
// chassis is streamed later when race opponents are prepared.
const bootSplash = document.getElementById('boot-splash');
const bootProgress = document.getElementById('boot-progress');
const bootPercent = document.getElementById('boot-percent');
const bootMessage = bootSplash?.querySelector<HTMLElement>('[data-boot-message]');
const bootCarModel = CAR_VARIANTS[loadProfile().selectedCar].model;
function updateBootProgress(progress: number | null, stage: string) {
  if (bootMessage) bootMessage.textContent = stage;
  if (progress === null) {
    bootProgress?.classList.add('is-indeterminate');
    bootProgress?.removeAttribute('aria-valuenow');
    bootProgress?.setAttribute('aria-valuetext', stage);
    if (bootPercent) bootPercent.textContent = '—';
    return;
  }

  const percent = Math.round(Math.max(0, Math.min(1, progress)) * 100);
  bootProgress?.classList.remove('is-indeterminate');
  bootProgress?.setAttribute('aria-valuenow', String(percent));
  bootProgress?.setAttribute('aria-valuetext', `${stage} ${percent}%`);
  if (bootProgress) bootProgress.style.setProperty('--load-progress', String(percent / 100));
  if (bootPercent) bootPercent.textContent = `${percent}%`;
}

void preloadCarModelAsset(bootCarModel, (progress, stage) => {
  if (progress === 1) {
    updateBootProgress(null, 'Preparing your 3D garage…');
    return;
  }
  updateBootProgress(progress, stage);
})
  .then(() => {
    if (!canvasRoot.isConnected) return;
    const createdWorld = new RaceWorld(canvasRoot, hud.minimapCanvas, (snap) => {
      hud.update(snap);
    });
    world = createdWorld;
    updateBootProgress(1, 'Your garage is ready.');
    bootSplash?.classList.add('boot-splash-done');
    window.setTimeout(() => bootSplash?.remove(), 520);
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') createdWorld.startRace();
  })
  .catch((error: unknown) => {
    console.error('Apex Duel startup asset load failed:', error);
    if (bootMessage) bootMessage.textContent = 'Game startup failed. Check available storage / connection, then reload.';
    const retry = document.createElement('button');
    retry.className = 'boot-splash-retry';
    retry.type = 'button';
    retry.textContent = 'RETRY';
    retry.addEventListener('click', () => window.location.reload());
    bootSplash?.appendChild(retry);
  });

// APK-style Web App installation prompt & offline Service Worker (web only)
if (!isNative) {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e as BeforeInstallPromptEvent;
    document.getElementById('btn-install-app')?.classList.remove('hidden');
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    document.getElementById('btn-install-app')?.classList.add('hidden');
    document.documentElement.classList.add('is-native-android');
  });

  if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => undefined);
    });
  }
}

// Pause races when the browser tab or installed PWA is backgrounded.
// This also clears any held touch controls through RaceWorld.togglePause().
const pauseWhenHidden = () => {
  if (document.hidden && document.body.dataset.state === 'playing') {
    world?.togglePause();
  }
};
document.addEventListener('visibilitychange', pauseWhenHidden);
window.addEventListener('pagehide', pauseWhenHidden);

// Native Android hardware back button & app pause lifecycle
if (isNative) {
  void App.addListener('backButton', () => {
    const state = document.body.dataset.state;
    if (state === 'playing') {
      world?.togglePause();
    } else if (state === 'paused' || state === 'gameover') {
      world?.returnToGarage();
    } else {
      void App.exitApp();
    }
  });

  void App.addListener('appStateChange', ({ isActive }) => {
    if (!isActive && document.body.dataset.state === 'playing') {
      world?.togglePause();
    }
  });
}
