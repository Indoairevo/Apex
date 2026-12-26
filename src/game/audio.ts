import {
  AudioSettings,
  EngineSoundId,
  EngineStage,
  ExhaustStyle,
} from './types';

interface EngineAcousticProfile {
  baseHz: number;
  rpmSpanHz: number;
  speedHz: number;
  subRatio: number;
  harmBRatio: number;
  harmCRatio: number;
  waveA: OscillatorType;
  waveB: OscillatorType;
  waveC: OscillatorType;
  filterBase: number;
  filterSpan: number;
  filterQ: number;
  drive: number;
  turboBaseHz: number;
  turboSpanHz: number;
  turboLevel: number;
  gritLevel: number;
}

const ENGINE_PROFILES: Record<EngineSoundId, EngineAcousticProfile> = {
  // Smooth snarling twin-turbo inline-6 GT300
  'i6-turbo': {
    baseHz: 52,
    rpmSpanHz: 148,
    speedHz: 0.65,
    subRatio: 0.5,
    harmBRatio: 1.5,
    harmCRatio: 3.0,
    waveA: 'sawtooth',
    waveB: 'triangle',
    waveC: 'square',
    filterBase: 440,
    filterSpan: 1380,
    filterQ: 2.2,
    drive: 2.8,
    turboBaseHz: 980,
    turboSpanHz: 2450,
    turboLevel: 0.015,
    gritLevel: 0.22,
  },
  // Deep aggressive JDM stroker with pronounced intake growl
  'jdm-tuned': {
    baseHz: 46,
    rpmSpanHz: 142,
    speedHz: 0.62,
    subRatio: 0.5,
    harmBRatio: 1.498,
    harmCRatio: 2.0,
    waveA: 'sawtooth',
    waveB: 'sawtooth',
    waveC: 'square',
    filterBase: 390,
    filterSpan: 1460,
    filterQ: 2.8,
    drive: 3.6,
    turboBaseHz: 1120,
    turboSpanHz: 2700,
    turboLevel: 0.02,
    gritLevel: 0.28,
  },
  // Raspy anti-lag drift turbo screamer
  'drift-spool': {
    baseHz: 55,
    rpmSpanHz: 162,
    speedHz: 0.7,
    subRatio: 0.5,
    harmBRatio: 1.5,
    harmCRatio: 2.5,
    waveA: 'sawtooth',
    waveB: 'square',
    waveC: 'triangle',
    filterBase: 510,
    filterSpan: 1680,
    filterQ: 3.1,
    drive: 4.1,
    turboBaseHz: 1300,
    turboSpanHz: 3100,
    turboLevel: 0.024,
    gritLevel: 0.3,
  },
  // High-revving GT500 flat-plane V8 race scream
  'gt500-v8': {
    baseHz: 58,
    rpmSpanHz: 174,
    speedHz: 0.74,
    subRatio: 0.5,
    harmBRatio: 1.25,
    harmCRatio: 2.0,
    waveA: 'sawtooth',
    waveB: 'square',
    waveC: 'sawtooth',
    filterBase: 520,
    filterSpan: 1850,
    filterQ: 2.6,
    drive: 4.5,
    turboBaseHz: 840,
    turboSpanHz: 1850,
    turboLevel: 0.011,
    gritLevel: 0.34,
  },
  // Exotic 3.5L Quad-Turbo V12 Bugatti shriek
  'v12-quad': {
    baseHz: 62,
    rpmSpanHz: 196,
    speedHz: 0.78,
    subRatio: 0.5,
    harmBRatio: 1.333,
    harmCRatio: 2.0,
    waveA: 'sawtooth',
    waveB: 'triangle',
    waveC: 'sawtooth',
    filterBase: 560,
    filterSpan: 2050,
    filterQ: 2.4,
    drive: 3.2,
    turboBaseHz: 1240,
    turboSpanHz: 2950,
    turboLevel: 0.022,
    gritLevel: 0.24,
  },
  // Razor-sharp Italian Corsa V12 high-frequency wail
  'v12-corsa': {
    baseHz: 68,
    rpmSpanHz: 214,
    speedHz: 0.84,
    subRatio: 0.5,
    harmBRatio: 1.5,
    harmCRatio: 2.0,
    waveA: 'sawtooth',
    waveB: 'sawtooth',
    waveC: 'triangle',
    filterBase: 640,
    filterSpan: 2250,
    filterQ: 2.9,
    drive: 3.9,
    turboBaseHz: 1380,
    turboSpanHz: 3200,
    turboLevel: 0.019,
    gritLevel: 0.27,
  },
  // Brutal deep quad-turbo Hyper W12 thunder
  'hyper-w12': {
    baseHz: 44,
    rpmSpanHz: 158,
    speedHz: 0.76,
    subRatio: 0.5,
    harmBRatio: 1.333,
    harmCRatio: 2.666,
    waveA: 'sawtooth',
    waveB: 'square',
    waveC: 'sawtooth',
    filterBase: 380,
    filterSpan: 1850,
    filterQ: 2.5,
    drive: 4.8,
    turboBaseHz: 1180,
    turboSpanHz: 3350,
    turboLevel: 0.028,
    gritLevel: 0.35,
  },
  // Le Mans Prototype Endurance V12 straight-cut gearbox whine
  'lemans-proto': {
    baseHz: 64,
    rpmSpanHz: 224,
    speedHz: 0.88,
    subRatio: 0.5,
    harmBRatio: 1.5,
    harmCRatio: 3.0,
    waveA: 'sawtooth',
    waveB: 'square',
    waveC: 'sawtooth',
    filterBase: 660,
    filterSpan: 2400,
    filterQ: 3.2,
    drive: 4.4,
    turboBaseHz: 1520,
    turboSpanHz: 3500,
    turboLevel: 0.026,
    gritLevel: 0.32,
  },
};

function makeSaturationCurve(amount: number): Float32Array<ArrayBuffer> {
  const samples = 512;
  const curve = new Float32Array(samples);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = Math.tanh(x * amount);
  }
  return curve;
}

export class RaceAudio {
  private ctx: AudioContext | null = null;
  private masterBus: GainNode | null = null;
  private engineBus: GainNode | null = null;
  private effectsBus: GainNode | null = null;
  private envBus: GainNode | null = null;
  private musicBus: GainNode | null = null;

  private engOscA: OscillatorNode | null = null;
  private engOscB: OscillatorNode | null = null;
  private engOscC: OscillatorNode | null = null;
  private engOscSub: OscillatorNode | null = null;
  private engOscCGain: GainNode | null = null;
  private engDrive: WaveShaperNode | null = null;
  private engFilter: BiquadFilterNode | null = null;
  private exhaustFormant: BiquadFilterNode | null = null;
  private engGain: GainNode | null = null;

  private turboOsc: OscillatorNode | null = null;
  private turboFilter: BiquadFilterNode | null = null;
  private turboGain: GainNode | null = null;

  private skidGain: GainNode | null = null;
  private nitroGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private rainGain: GainNode | null = null;

  private noiseBuffer: AudioBuffer | null = null;
  private activeSoundId: EngineSoundId | null = null;
  private activeDriveLevel = 0;

  private musicTimer: number | null = null;
  private musicStep = 0;
  private musicActive = false;
  private lastPopTime = 0;

  public settings: AudioSettings = {
    master: 0.85,
    engine: 0.88,
    effects: 0.85,
    environment: 0.75,
    music: 0.25,
    muted: false,
  };

  public get muted(): boolean {
    return this.settings.muted;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (
      typeof navigator !== 'undefined' &&
      'userActivation' in navigator &&
      !navigator.userActivation.hasBeenActive
    ) {
      return null;
    }
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.initMixerAndSynths(this.ctx);
      this.applyMixLevels();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private initMixerAndSynths(ctx: AudioContext) {
    this.masterBus = ctx.createGain();
    this.engineBus = ctx.createGain();
    this.effectsBus = ctx.createGain();
    this.envBus = ctx.createGain();
    this.musicBus = ctx.createGain();

    this.engineBus.connect(this.masterBus);
    this.effectsBus.connect(this.masterBus);
    this.envBus.connect(this.masterBus);
    this.musicBus.connect(this.masterBus);
    this.masterBus.connect(ctx.destination);

    // Quad-oscillator + WaveShaper harmonic racing engine synthesizer
    this.engOscA = ctx.createOscillator();
    this.engOscB = ctx.createOscillator();
    this.engOscC = ctx.createOscillator();
    this.engOscSub = ctx.createOscillator();

    this.engOscA.type = 'sawtooth';
    this.engOscB.type = 'triangle';
    this.engOscC.type = 'square';
    this.engOscSub.type = 'triangle';

    const oscBGain = ctx.createGain();
    oscBGain.gain.value = 0.55;
    this.engOscCGain = ctx.createGain();
    this.engOscCGain.gain.value = 0.24;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.72;

    this.engDrive = ctx.createWaveShaper();
    this.engDrive.curve = makeSaturationCurve(3.0);
    this.engDrive.oversample = '2x';

    this.engFilter = ctx.createBiquadFilter();
    this.engFilter.type = 'lowpass';
    this.engFilter.frequency.value = 680;
    this.engFilter.Q.value = 2.4;

    // Exhaust Resonator Formant EQ: shifts timbre dramatically across Stock, Twin Ti, Quad Carbon & Flame Ti!
    this.exhaustFormant = ctx.createBiquadFilter();
    this.exhaustFormant.type = 'peaking';
    this.exhaustFormant.frequency.value = 340;
    this.exhaustFormant.Q.value = 2.2;
    this.exhaustFormant.gain.value = 3.5;

    this.engGain = ctx.createGain();
    this.engGain.gain.value = 0;

    this.engOscA.connect(this.engDrive);
    this.engOscB.connect(oscBGain);
    oscBGain.connect(this.engDrive);
    this.engOscC.connect(this.engOscCGain);
    this.engOscCGain.connect(this.engDrive);
    this.engOscSub.connect(subGain);
    subGain.connect(this.engFilter); // Clean chest-thumping sub-exhaust fundamental
    this.engDrive.connect(this.engFilter);
    this.engFilter.connect(this.exhaustFormant);
    this.exhaustFormant.connect(this.engGain);
    this.engGain.connect(this.engineBus);

    this.engOscA.start();
    this.engOscB.start();
    this.engOscC.start();
    this.engOscSub.start();

    // Dedicated Twin/Quad-Turbocharger & Straight-Cut Gearbox Whine
    this.turboOsc = ctx.createOscillator();
    this.turboOsc.type = 'sine';
    this.turboFilter = ctx.createBiquadFilter();
    this.turboFilter.type = 'bandpass';
    this.turboFilter.frequency.value = 1800;
    this.turboFilter.Q.value = 4.2;
    this.turboGain = ctx.createGain();
    this.turboGain.gain.value = 0;
    this.turboOsc.connect(this.turboFilter);
    this.turboFilter.connect(this.turboGain);
    this.turboGain.connect(this.engineBus);
    this.turboOsc.start();

    // Shared white noise buffer for tyre scrub, nitro jet, wind, rain, and exhaust bangs
    const bufferSize = Math.floor(ctx.sampleRate * 1.5);
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = noiseBuffer;

    const skidSrc = ctx.createBufferSource();
    skidSrc.buffer = noiseBuffer;
    skidSrc.loop = true;
    const skidFilter = ctx.createBiquadFilter();
    skidFilter.type = 'bandpass';
    skidFilter.frequency.value = 1480;
    skidFilter.Q.value = 3.4;
    this.skidGain = ctx.createGain();
    this.skidGain.gain.value = 0;
    skidSrc.connect(skidFilter);
    skidFilter.connect(this.skidGain);
    this.skidGain.connect(this.effectsBus);
    skidSrc.start();

    const nitroSrc = ctx.createBufferSource();
    nitroSrc.buffer = noiseBuffer;
    nitroSrc.loop = true;
    const nitroFilter = ctx.createBiquadFilter();
    nitroFilter.type = 'bandpass';
    nitroFilter.frequency.value = 820;
    nitroFilter.Q.value = 1.05;
    this.nitroGain = ctx.createGain();
    this.nitroGain.gain.value = 0;
    nitroSrc.connect(nitroFilter);
    nitroFilter.connect(this.nitroGain);
    this.nitroGain.connect(this.effectsBus);
    nitroSrc.start();

    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuffer;
    windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'highpass';
    windFilter.frequency.value = 1850;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    windSrc.connect(windFilter);
    windFilter.connect(this.windGain);
    this.windGain.connect(this.envBus);
    windSrc.start();

    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = noiseBuffer;
    rainSrc.loop = true;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 2400;
    rainFilter.Q.value = 0.65;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;
    rainSrc.connect(rainFilter);
    rainFilter.connect(this.rainGain);
    this.rainGain.connect(this.envBus);
    rainSrc.start();
  }

  private configureEngineSignature(
    soundId: EngineSoundId,
    engineStage: EngineStage,
    exhaustStyle: ExhaustStyle
  ): EngineAcousticProfile {
    const profile = ENGINE_PROFILES[soundId] ?? ENGINE_PROFILES['i6-turbo'];
    if (this.activeSoundId !== soundId && this.engOscA && this.engOscB && this.engOscC) {
      this.engOscA.type = profile.waveA;
      this.engOscB.type = profile.waveB;
      this.engOscC.type = profile.waveC;
      this.activeSoundId = soundId;
    }

    const exhaustDriveBoost =
      exhaustStyle === 'flame-ti'
        ? 1.35
        : exhaustStyle === 'quad-carbon'
          ? 0.9
          : exhaustStyle === 'twin-ti'
            ? 0.45
            : 0;
    const targetDrive = Number(
      (profile.drive + (engineStage - 1) * 0.65 + exhaustDriveBoost).toFixed(1)
    );
    if (this.engDrive && Math.abs(targetDrive - this.activeDriveLevel) > 0.2) {
      this.engDrive.curve = makeSaturationCurve(targetDrive);
      this.activeDriveLevel = targetDrive;
    }
    return profile;
  }

  public applySettings(next: AudioSettings) {
    this.settings = { ...next };
    this.applyMixLevels();
    if (this.settings.muted || this.settings.music <= 0.01) {
      this.stopMusic();
    }
  }

  private applyMixLevels() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const m = this.settings.muted ? 0 : this.settings.master;
    this.masterBus?.gain.setTargetAtTime(m, t, 0.03);
    this.engineBus?.gain.setTargetAtTime(this.settings.engine, t, 0.03);
    this.effectsBus?.gain.setTargetAtTime(this.settings.effects, t, 0.03);
    this.envBus?.gain.setTargetAtTime(this.settings.environment, t, 0.03);
    this.musicBus?.gain.setTargetAtTime(this.settings.music * 0.28, t, 0.04);
  }

  public unlock() {
    this.ensureContext();
  }

  public setMuted(muted: boolean) {
    this.settings.muted = muted;
    this.applyMixLevels();
    if (muted) this.silence();
  }

  public setMusicPlaying(shouldPlay: boolean) {
    if (
      !shouldPlay ||
      this.settings.muted ||
      this.settings.music <= 0.01
    ) {
      this.stopMusic();
      return;
    }
    if (this.musicActive) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.musicActive = true;
    const bassSeq = [55, 55, 65.41, 73.42, 55, 55, 82.41, 73.42];
    const arpSeq = [220, 261.63, 329.63, 440, 329.63, 261.63, 293.66, 392.0];

    const triggerNote = () => {
      if (!this.musicActive || !this.ctx || !this.musicBus || this.settings.muted) {
        return;
      }
      const now = this.ctx.currentTime;
      const step = this.musicStep++ % 8;

      const bOsc = this.ctx.createOscillator();
      const bGain = this.ctx.createGain();
      bOsc.type = 'sawtooth';
      bOsc.frequency.setValueAtTime(bassSeq[step], now);
      bGain.gain.setValueAtTime(0.06, now);
      bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
      bOsc.connect(bGain);
      bGain.connect(this.musicBus);
      bOsc.start(now);
      bOsc.stop(now + 0.2);

      if (step % 2 === 0) {
        const aOsc = this.ctx.createOscillator();
        const aGain = this.ctx.createGain();
        aOsc.type = 'triangle';
        aOsc.frequency.setValueAtTime(arpSeq[step], now);
        aGain.gain.setValueAtTime(0.032, now);
        aGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
        aOsc.connect(aGain);
        aGain.connect(this.musicBus);
        aOsc.start(now);
        aOsc.stop(now + 0.28);
      }
    };

    triggerNote();
    this.musicTimer = window.setInterval(triggerNote, 230);
  }

  public stopMusic() {
    this.musicActive = false;
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  public silence() {
    this.stopMusic();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engGain?.gain.setTargetAtTime(0, t, 0.03);
    this.turboGain?.gain.setTargetAtTime(0, t, 0.03);
    this.skidGain?.gain.setTargetAtTime(0, t, 0.03);
    this.nitroGain?.gain.setTargetAtTime(0, t, 0.03);
    this.windGain?.gain.setTargetAtTime(0, t, 0.03);
    this.rainGain?.gain.setTargetAtTime(0, t, 0.04);
  }

  public updateTelemetry(
    active: boolean,
    isCountdown: boolean,
    speedMs: number,
    rpmRatio: number,
    nitroActive: boolean,
    skidIntensity: number,
    soundId: EngineSoundId = 'i6-turbo',
    engineStage: EngineStage = 1,
    exhaustStyle: ExhaustStyle = 'stock',
    drafting = false,
    rainIntensity = 0
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    if (!active || this.settings.muted) {
      this.silence();
      return;
    }

    const profile = this.configureEngineSignature(
      soundId,
      engineStage,
      exhaustStyle
    );
    const stageScale = 1 + (engineStage - 1) * 0.055;
    const exhaustLoudness =
      exhaustStyle === 'flame-ti'
        ? 1.24
        : exhaustStyle === 'quad-carbon'
          ? 1.15
          : exhaustStyle === 'twin-ti'
            ? 1.08
            : 1.0;

    if (
      this.engGain &&
      this.engOscA &&
      this.engOscB &&
      this.engOscC &&
      this.engOscSub &&
      this.engOscCGain &&
      this.engFilter
    ) {
      const targetVol = isCountdown
        ? 0.024 * exhaustLoudness
        : (0.052 + rpmRatio * 0.038 + (nitroActive ? 0.015 : 0)) *
          exhaustLoudness;
      const baseFreq =
        (profile.baseHz +
          rpmRatio * profile.rpmSpanHz * stageScale +
          speedMs * profile.speedHz +
          (nitroActive ? 34 : 0));

      this.engGain.gain.setTargetAtTime(targetVol, t, 0.035);
      this.engOscA.frequency.setTargetAtTime(baseFreq, t, 0.025);
      this.engOscB.frequency.setTargetAtTime(baseFreq * profile.harmBRatio, t, 0.025);
      this.engOscC.frequency.setTargetAtTime(baseFreq * profile.harmCRatio, t, 0.025);
      this.engOscSub.frequency.setTargetAtTime(baseFreq * profile.subRatio, t, 0.025);
      this.engOscCGain.gain.setTargetAtTime(
        profile.gritLevel * (0.75 + rpmRatio * 0.6),
        t,
        0.04
      );

      const exhaustBright =
        exhaustStyle === 'flame-ti'
          ? 420
          : exhaustStyle === 'quad-carbon'
            ? 280
            : exhaustStyle === 'twin-ti'
              ? 160
              : 0;
      this.engFilter.Q.setTargetAtTime(profile.filterQ, t, 0.04);
      this.engFilter.frequency.setTargetAtTime(
        profile.filterBase +
          rpmRatio * profile.filterSpan * stageScale +
          exhaustBright +
          (nitroActive ? 740 : 0),
        t,
        0.035
      );
      if (this.exhaustFormant) {
        const formantFreq =
          exhaustStyle === 'flame-ti'
            ? 920 + rpmRatio * 680
            : exhaustStyle === 'quad-carbon'
              ? 240 + rpmRatio * 220
              : exhaustStyle === 'twin-ti'
                ? 540 + rpmRatio * 420
                : 320 + rpmRatio * 180;
        const formantGain =
          exhaustStyle === 'flame-ti'
            ? 7.5
            : exhaustStyle === 'quad-carbon'
              ? 6.0
              : exhaustStyle === 'twin-ti'
                ? 4.8
                : 1.5;
        this.exhaustFormant.frequency.setTargetAtTime(formantFreq, t, 0.04);
        this.exhaustFormant.gain.setTargetAtTime(formantGain + (engineStage - 1) * 0.9, t, 0.04);
      }
    }

    if (this.turboOsc && this.turboFilter && this.turboGain) {
      const spool = Math.max(0, (rpmRatio - 0.25) / 0.75);
      const turboFreq =
        profile.turboBaseHz +
        spool * profile.turboSpanHz * (1 + (engineStage - 1) * 0.14) +
        (nitroActive ? 650 : 0);
      const turboVol = isCountdown
        ? 0
        : profile.turboLevel *
          spool *
          (1 + (engineStage - 1) * 0.35) *
          (nitroActive ? 1.45 : 1);
      this.turboOsc.frequency.setTargetAtTime(turboFreq, t, 0.045);
      this.turboFilter.frequency.setTargetAtTime(turboFreq, t, 0.045);
      this.turboGain.gain.setTargetAtTime(turboVol, t, 0.045);
    }

    if (this.skidGain) {
      const skidTarget = isCountdown
        ? 0
        : Math.min(0.068, skidIntensity * 0.062);
      this.skidGain.gain.setTargetAtTime(skidTarget, t, 0.04);
    }

    if (this.nitroGain) {
      const nitroTarget = !isCountdown && nitroActive ? 0.064 : 0;
      this.nitroGain.gain.setTargetAtTime(nitroTarget, t, 0.04);
    }

    if (this.windGain) {
      const speedNorm = Math.max(0, (speedMs - 36) / 55);
      const windTarget = isCountdown
        ? 0
        : Math.min(0.038, speedNorm * 0.015 + (drafting ? 0.018 : 0));
      this.windGain.gain.setTargetAtTime(windTarget, t, 0.06);
    }

    if (this.rainGain) {
      const rainTarget =
        rainIntensity > 0 ? Math.min(0.032, rainIntensity * 0.028) : 0;
      this.rainGain.gain.setTargetAtTime(rainTarget, t, 0.08);
    }
  }

  /**
   * Authentic motorsport exhaust crackle / backfire pop on shifts and throttle lift-off.
   */
  public playExhaustPop(intensity = 1.0, delaySec = 0) {
    if (this.settings.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.effectsBus || !this.noiseBuffer) return;
    const now = ctx.currentTime + delaySec;
    if (delaySec === 0 && now - this.lastPopTime < 0.075) return;
    this.lastPopTime = now;

    // Punchy low thump
    const thump = ctx.createOscillator();
    const tGain = ctx.createGain();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(165 + Math.random() * 45, now);
    thump.frequency.exponentialRampToValueAtTime(42, now + 0.075);
    tGain.gain.setValueAtTime(0.085 * intensity, now);
    tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    thump.connect(tGain);
    tGain.connect(this.effectsBus);
    thump.start(now);
    thump.stop(now + 0.09);

    // Filtered crackle burst
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(680 + Math.random() * 520, now);
    bp.Q.value = 1.6;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.095 * intensity, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    src.connect(bp);
    bp.connect(nGain);
    nGain.connect(this.effectsBus);
    src.start(now, Math.random() * 0.4, 0.075);
  }

  /**
   * Live Garage Engine Rev preview: authentic twin throttle-blip to redline,
   * turbo blow-off flutter, and stage/exhaust-dependent backfire pops!
   */
  public playGarageRev(
    soundId: EngineSoundId,
    engineStage: EngineStage,
    exhaustStyle: ExhaustStyle
  ) {
    if (this.settings.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.engineBus) return;

    const profile = ENGINE_PROFILES[soundId] ?? ENGINE_PROFILES['i6-turbo'];
    const now = ctx.currentTime;
    const stageMult = 1 + (engineStage - 1) * 0.065;
    const exhaustMult =
      exhaustStyle === 'flame-ti'
        ? 1.26
        : exhaustStyle === 'quad-carbon'
          ? 1.16
          : exhaustStyle === 'twin-ti'
            ? 1.08
            : 1.0;

    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    const oscC = ctx.createOscillator();
    const oscSub = ctx.createOscillator();
    oscA.type = profile.waveA;
    oscB.type = profile.waveB;
    oscC.type = profile.waveC;
    oscSub.type = 'triangle';

    const drive = ctx.createWaveShaper();
    drive.curve = makeSaturationCurve(
      profile.drive + (engineStage - 1) * 0.7 + (exhaustStyle === 'flame-ti' ? 1.4 : 0.4)
    );

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = profile.filterQ + 0.6;

    const gain = ctx.createGain();
    const subGain = ctx.createGain();
    subGain.gain.value = 0.7;
    const cGain = ctx.createGain();
    cGain.gain.value = profile.gritLevel;

    oscA.connect(drive);
    oscB.connect(drive);
    oscC.connect(cGain);
    cGain.connect(drive);
    drive.connect(filter);
    oscSub.connect(subGain);
    subGain.connect(filter);
    filter.connect(gain);
    gain.connect(this.engineBus);

    // Twin dramatic throttle blips: quick bark -> full redline scream -> settle
    const idleHz = profile.baseHz * 1.05;
    const blip1Hz = (profile.baseHz + profile.rpmSpanHz * 0.78) * stageMult;
    const redlineHz = (profile.baseHz + profile.rpmSpanHz * 1.15) * stageMult;

    const schedulePitch = (osc: OscillatorNode, ratio: number) => {
      osc.frequency.setValueAtTime(idleHz * ratio, now);
      osc.frequency.exponentialRampToValueAtTime(blip1Hz * ratio, now + 0.24);
      osc.frequency.exponentialRampToValueAtTime(idleHz * 1.38 * ratio, now + 0.44);
      osc.frequency.exponentialRampToValueAtTime(redlineHz * ratio, now + 0.88);
      osc.frequency.setValueAtTime(redlineHz * 0.98 * ratio, now + 0.96);
      osc.frequency.exponentialRampToValueAtTime(idleHz * 0.92 * ratio, now + 1.65);
    };

    schedulePitch(oscA, 1.0);
    schedulePitch(oscB, profile.harmBRatio);
    schedulePitch(oscC, profile.harmCRatio);
    schedulePitch(oscSub, profile.subRatio);

    filter.frequency.setValueAtTime(profile.filterBase, now);
    filter.frequency.exponentialRampToValueAtTime(
      profile.filterBase + profile.filterSpan * 0.95 * stageMult,
      now + 0.24
    );
    filter.frequency.exponentialRampToValueAtTime(profile.filterBase * 1.25, now + 0.44);
    filter.frequency.exponentialRampToValueAtTime(
      (profile.filterBase + profile.filterSpan * 1.38) * stageMult,
      now + 0.88
    );
    filter.frequency.exponentialRampToValueAtTime(profile.filterBase * 0.85, now + 1.65);

    const peakVol = 0.135 * exhaustMult;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(peakVol * 0.82, now + 0.12);
    gain.gain.linearRampToValueAtTime(peakVol * 0.48, now + 0.42);
    gain.gain.linearRampToValueAtTime(peakVol, now + 0.82);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.68);

    // Turbo spool & flutter blow-off on lift-off
    const turbo = ctx.createOscillator();
    const turboG = ctx.createGain();
    turbo.type = 'sine';
    turbo.frequency.setValueAtTime(profile.turboBaseHz, now);
    turbo.frequency.exponentialRampToValueAtTime(
      (profile.turboBaseHz + profile.turboSpanHz) * stageMult,
      now + 0.88
    );
    turbo.frequency.exponentialRampToValueAtTime(profile.turboBaseHz * 0.72, now + 1.42);
    turboG.gain.setValueAtTime(0.0005, now);
    turboG.gain.linearRampToValueAtTime(
      profile.turboLevel * 2.2 * (1 + (engineStage - 1) * 0.4),
      now + 0.86
    );
    turboG.gain.exponentialRampToValueAtTime(0.0005, now + 1.44);
    turbo.connect(turboG);
    turboG.connect(this.engineBus);

    oscA.start(now);
    oscB.start(now);
    oscC.start(now);
    oscSub.start(now);
    turbo.start(now);

    oscA.stop(now + 1.72);
    oscB.stop(now + 1.72);
    oscC.stop(now + 1.72);
    oscSub.stop(now + 1.72);
    turbo.stop(now + 1.48);

    // Turbo compressor surge flutter ("stu-tu-tu") on throttle lift!
    if (engineStage >= 2 || soundId === 'drift-spool' || soundId === 'jdm-tuned') {
      this.playTurboFlutter(0.75 + (engineStage - 1) * 0.2, engineStage, 0.92);
    }

    // Exhaust overrun pops & crackles on throttle lift!
    const popCount =
      exhaustStyle === 'flame-ti'
        ? 4
        : exhaustStyle === 'quad-carbon'
          ? 3
          : exhaustStyle === 'twin-ti'
            ? 2
            : 1;
    const popStrength =
      exhaustStyle === 'flame-ti'
        ? 1.35
        : exhaustStyle === 'quad-carbon'
          ? 1.1
          : 0.82;
    for (let i = 0; i < popCount; i++) {
      this.playExhaustPop(
        popStrength * (1 - i * 0.14),
        0.96 + i * 0.115 + Math.random() * 0.03
      );
    }
  }

  /**
   * Authentic motorsport turbocharger blow-off valve / compressor surge flutter ("stu-tu-tu-tu").
   */
  public playTurboFlutter(
    intensity = 1.0,
    engineStage: EngineStage = 2,
    delaySec = 0
  ) {
    if (this.settings.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.effectsBus || !this.noiseBuffer) return;
    const start = ctx.currentTime + delaySec;
    const pulses = Math.min(5, 2 + engineStage);
    const baseHz = 2100 + engineStage * 280;

    for (let i = 0; i < pulses; i++) {
      const t0 = start + i * 0.068;
      const decay = Math.pow(0.76, i) * intensity;

      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(baseHz * (1 - i * 0.09), t0);
      bp.Q.value = 5.5;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.062 * decay, t0 + 0.014);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.062);

      src.connect(bp);
      bp.connect(g);
      g.connect(this.effectsBus);
      src.start(t0, Math.random() * 0.4, 0.07);
    }
  }

  /**
   * Supersonic Nitro Afterburner ignition shockwave thump + turbine kick.
   */
  public playNitroIgnite() {
    if (this.settings.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.effectsBus) return;
    const now = ctx.currentTime;

    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(125, now);
    sub.frequency.exponentialRampToValueAtTime(34, now + 0.24);
    sg.gain.setValueAtTime(0.14, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    sub.connect(sg);
    sg.connect(this.effectsBus);
    sub.start(now);
    sub.stop(now + 0.28);

    const whoosh = ctx.createOscillator();
    const wg = ctx.createGain();
    whoosh.type = 'sawtooth';
    whoosh.frequency.setValueAtTime(240, now);
    whoosh.frequency.exponentialRampToValueAtTime(1480, now + 0.22);
    const flt = ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.value = 950;
    flt.Q.value = 1.8;
    wg.gain.setValueAtTime(0.055, now);
    wg.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    whoosh.connect(flt);
    flt.connect(wg);
    wg.connect(this.effectsBus);
    whoosh.start(now);
    whoosh.stop(now + 0.27);
  }

  /**
   * Tactile Garage modification installation SFX tailored per part category.
   */
  public playModInstall(
    category: 'engine' | 'exhaust' | 'aero' | 'wheel' | 'paint'
  ) {
    if (this.settings.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.effectsBus) return;
    const now = ctx.currentTime;

    if (category === 'wheel') {
      // Twin pneumatic pit-stop impact wrench zip!
      [0, 0.085].forEach((off) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(480, now + off);
        osc.frequency.exponentialRampToValueAtTime(920, now + off + 0.06);
        g.gain.setValueAtTime(0.052, now + off);
        g.gain.exponentialRampToValueAtTime(0.001, now + off + 0.072);
        osc.connect(g);
        g.connect(this.effectsBus!);
        osc.start(now + off);
        osc.stop(now + off + 0.08);
      });
    } else if (category === 'paint' && this.noiseBuffer) {
      // Crisp automotive airbrush spray hiss
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 2600;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.048, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      src.connect(hp);
      hp.connect(g);
      g.connect(this.effectsBus);
      src.start(now, Math.random() * 0.4, 0.18);
    } else if (category === 'exhaust') {
      // Metallic titanium resonance ping + quick crackle
      const ping = ctx.createOscillator();
      const g = ctx.createGain();
      ping.type = 'triangle';
      ping.frequency.setValueAtTime(640, now);
      ping.frequency.exponentialRampToValueAtTime(320, now + 0.14);
      g.gain.setValueAtTime(0.068, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      ping.connect(g);
      g.connect(this.effectsBus);
      ping.start(now);
      ping.stop(now + 0.16);
      this.playExhaustPop(0.65, 0.06);
    } else if (category === 'engine') {
      // Turbo spool chirp + mechanical billet lock
      this.playTurboFlutter(0.85, 3, 0);
    } else {
      // Carbon aero bolt lock-in click
      const click = ctx.createOscillator();
      const g = ctx.createGain();
      click.type = 'triangle';
      click.frequency.setValueAtTime(310, now);
      click.frequency.exponentialRampToValueAtTime(145, now + 0.08);
      g.gain.setValueAtTime(0.062, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      click.connect(g);
      g.connect(this.effectsBus);
      click.start(now);
      click.stop(now + 0.1);
    }
  }

  /**
   * Euphoric metallic coin payout chime.
   */
  public playCoinChime() {
    if (this.settings.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.effectsBus) return;
    const now = ctx.currentTime;
    [987.77, 1318.51, 1567.98].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      const t0 = now + idx * 0.055;
      osc.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.065, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.22);
      osc.connect(g);
      g.connect(this.effectsBus!);
      osc.start(t0);
      osc.stop(t0 + 0.24);
    });
  }

  /**
   * Crystalline Diamond Vault purchase & unlock shimmer fanfare.
   */
  public playDiamondPurchase() {
    if (this.settings.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.effectsBus) return;
    const now = ctx.currentTime;
    [880, 1174.66, 1567.98, 2093.0, 2637.02].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      const t0 = now + idx * 0.06;
      osc.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.07, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.34);
      osc.connect(g);
      g.connect(this.effectsBus!);
      osc.start(t0);
      osc.stop(t0 + 0.36);
    });
  }

  public playGearShift(
    upshift: boolean,
    exhaustStyle: ExhaustStyle = 'stock',
    engineStage: EngineStage = 1
  ) {
    if (this.settings.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.effectsBus) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(upshift ? 205 : 132, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.085);
    g.gain.setValueAtTime(0.072, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(g);
    g.connect(this.effectsBus);
    osc.start(now);
    osc.stop(now + 0.095);

    if (
      exhaustStyle !== 'stock' ||
      engineStage >= 3 ||
      !upshift
    ) {
      const bangIntensity =
        exhaustStyle === 'flame-ti'
          ? 1.15
          : exhaustStyle === 'quad-carbon'
            ? 0.9
            : 0.65;
      this.playExhaustPop(bangIntensity, 0.02);
    }
  }

  public playLapChime(isBest: boolean) {
    if (this.settings.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.effectsBus) return;
    const now = ctx.currentTime;
    const notes = isBest
      ? [587.33, 739.99, 880, 1174.66]
      : [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      const t0 = now + idx * 0.065;
      osc.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.068, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.24);
      osc.connect(g);
      g.connect(this.effectsBus!);
      osc.start(t0);
      osc.stop(t0 + 0.25);
    });
  }

  public playFinishFanfare(victory: boolean) {
    if (this.settings.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.effectsBus) return;
    const now = ctx.currentTime;
    const notes = victory
      ? [523.25, 659.25, 783.99, 1046.5]
      : [392.0, 349.23, 311.13, 261.63];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = victory ? 'triangle' : 'sine';
      const t0 = now + idx * 0.095;
      osc.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.08, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.36);
      osc.connect(g);
      g.connect(this.effectsBus!);
      osc.start(t0);
      osc.stop(t0 + 0.38);
    });
  }

  public playCountdownTone(go: boolean) {
    if (this.settings.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.effectsBus) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = go ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(go ? 880 : 440, now);
    g.gain.setValueAtTime(0.085, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (go ? 0.34 : 0.16));
    osc.connect(g);
    g.connect(this.effectsBus);
    osc.start(now);
    osc.stop(now + (go ? 0.36 : 0.18));
  }

  public playImpact(strength: number) {
    if (this.settings.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.effectsBus) return;
    const now = ctx.currentTime;
    const vol = Math.min(0.15, 0.045 + strength * 0.006);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.16);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    osc.connect(g);
    g.connect(this.effectsBus);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public dispose() {
    this.stopMusic();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
