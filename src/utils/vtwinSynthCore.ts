/**
 * Pure, zero-DOM-dependency 45° Harley-Davidson V-Twin acoustic synthesis core.
 *
 * Models:
 * - Uneven 315°/405° single-pin 45° V-twin firing cadence (720° 4-stroke cycle)
 * - Skewed bipolar cylinder pressure waves blending combustion load vs vacuum overrun
 * - Asymmetric front/rear header delay mismatch into a 2-into-1 collector
 * - Damped exhaust-pipe acoustic waveguide comb resonance (hollow decel drone)
 * - Stochastic clustered overrun burble & hot-pipe deceleration pops
 * - Asymmetric exhaust wave-steepening saturation
 * - Exhaust blast turbulence, intake induction roar, and primary-drive mechanical whine
 * - 5-stage dynamic exhaust formant biquad bank + soft limiter
 * - Spark-cut rev limiter
 *
 * Keep DSP math and constants synchronized with `public/audio/vtwin-worklet.js`.
 */

export type BikeEngineCategory = 'bagger' | 'dyna' | 'flattrack' | 'vintage' | 'chopper';

export interface BikeEngineProfile {
  idleRpm: number;
  redlineRpm: number;
  shiftUpRpm: number;
  shiftDownRpm: number;
  vAngleFrac: number;
  pipeScale: number;
  raspyEdge: number;
  decelBurble: number;
  flywheelInertia: number;
  cyl2Gain: number;
}

export const BIKE_ENGINE_PROFILES: Record<BikeEngineCategory, BikeEngineProfile> = {
  bagger: {
    idleRpm: 920,
    redlineRpm: 5850,
    shiftUpRpm: 5450,
    shiftDownRpm: 2550,
    vAngleFrac: 315 / 720,
    pipeScale: 0.92,
    raspyEdge: 1.02,
    decelBurble: 1.0,
    flywheelInertia: 1.0,
    cyl2Gain: 0.9,
  },
  dyna: {
    idleRpm: 960,
    redlineRpm: 6100,
    shiftUpRpm: 5700,
    shiftDownRpm: 2700,
    vAngleFrac: 315 / 720,
    pipeScale: 1.04,
    raspyEdge: 1.15,
    decelBurble: 1.15,
    flywheelInertia: 0.85,
    cyl2Gain: 0.92,
  },
  flattrack: {
    idleRpm: 1050,
    redlineRpm: 6500,
    shiftUpRpm: 6150,
    shiftDownRpm: 3000,
    vAngleFrac: 315 / 720,
    pipeScale: 1.16,
    raspyEdge: 1.22,
    decelBurble: 1.1,
    flywheelInertia: 0.72,
    cyl2Gain: 0.94,
  },
  vintage: {
    idleRpm: 800,
    redlineRpm: 4900,
    shiftUpRpm: 4550,
    shiftDownRpm: 2100,
    vAngleFrac: 315 / 720,
    pipeScale: 0.84,
    raspyEdge: 0.96,
    decelBurble: 1.28,
    flywheelInertia: 1.25,
    cyl2Gain: 0.86,
  },
  chopper: {
    idleRpm: 860,
    redlineRpm: 5500,
    shiftUpRpm: 5150,
    shiftDownRpm: 2400,
    vAngleFrac: 315 / 720,
    pipeScale: 0.96,
    raspyEdge: 1.12,
    decelBurble: 1.22,
    flywheelInertia: 1.05,
    cyl2Gain: 0.88,
  },
};

export function getBikeEngineProfile(category?: BikeEngineCategory): BikeEngineProfile {
  if (category && category in BIKE_ENGINE_PROFILES) {
    return BIKE_ENGINE_PROFILES[category];
  }
  return BIKE_ENGINE_PROFILES.bagger;
}

export interface VTwinDspControl {
  rpm: number;
  load: number;
  decel: number;
  throttleCrack: number;
  decelEntry: number;
  revLimit: number;
  pipeScale: number;
  raspyEdge: number;
  decelBurble: number;
  vAngleFrac: number;
  cyl2Gain: number;
  outputGain: number;
}

const TWO_PI = Math.PI * 2;
const HDR_BUF_LEN = 256;
const COMB_BUF_LEN = 512;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function makeBiquad(): {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
  z1: number;
  z2: number;
} {
  return { b0: 1, b1: 0, b2: 0, a1: 0, a2: 0, z1: 0, z2: 0 };
}

type BiquadState = ReturnType<typeof makeBiquad>;

function resetBiquad(f: BiquadState): void {
  f.z1 = 0;
  f.z2 = 0;
}

function setHighpass(f: BiquadState, fs: number, freq: number, q: number): void {
  const fc = clamp(freq, 15, fs * 0.45);
  const w0 = (TWO_PI * fc) / fs;
  const cosw0 = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * Math.max(0.2, q));
  const invA0 = 1 / (1 + alpha);
  f.b0 = ((1 + cosw0) * 0.5) * invA0;
  f.b1 = -(1 + cosw0) * invA0;
  f.b2 = ((1 + cosw0) * 0.5) * invA0;
  f.a1 = (-2 * cosw0) * invA0;
  f.a2 = (1 - alpha) * invA0;
}

function setLowpass(f: BiquadState, fs: number, freq: number, q: number): void {
  const fc = clamp(freq, 60, fs * 0.45);
  const w0 = (TWO_PI * fc) / fs;
  const cosw0 = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * Math.max(0.2, q));
  const invA0 = 1 / (1 + alpha);
  f.b0 = ((1 - cosw0) * 0.5) * invA0;
  f.b1 = (1 - cosw0) * invA0;
  f.b2 = ((1 - cosw0) * 0.5) * invA0;
  f.a1 = (-2 * cosw0) * invA0;
  f.a2 = (1 - alpha) * invA0;
}

function setBandpass(f: BiquadState, fs: number, freq: number, q: number): void {
  const fc = clamp(freq, 60, fs * 0.45);
  const w0 = (TWO_PI * fc) / fs;
  const cosw0 = Math.cos(w0);
  const sinw0 = Math.sin(w0);
  const alpha = sinw0 / (2 * Math.max(0.2, q));
  const invA0 = 1 / (1 + alpha);
  f.b0 = alpha * invA0;
  f.b1 = 0;
  f.b2 = -alpha * invA0;
  f.a1 = (-2 * cosw0) * invA0;
  f.a2 = (1 - alpha) * invA0;
}

function setPeaking(f: BiquadState, fs: number, freq: number, q: number, gainDb: number): void {
  const fc = clamp(freq, 25, fs * 0.45);
  const A = Math.pow(10, gainDb / 40);
  const w0 = (TWO_PI * fc) / fs;
  const cosw0 = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * Math.max(0.2, q));
  const invA0 = 1 / (1 + alpha / A);
  f.b0 = (1 + alpha * A) * invA0;
  f.b1 = (-2 * cosw0) * invA0;
  f.b2 = (1 - alpha * A) * invA0;
  f.a1 = (-2 * cosw0) * invA0;
  f.a2 = (1 - alpha / A) * invA0;
}

function tickBiquad(f: BiquadState, x: number): number {
  const y = f.b0 * x + f.z1;
  f.z1 = f.b1 * x - f.a1 * y + f.z2;
  f.z2 = f.b2 * x - f.a2 * y;
  return y;
}

export class VTwinDspCore {
  private readonly fs: number;
  private readonly seedInit: number;
  private rngState: number;

  // Control smoothers
  private sRpm = 920;
  private sLoad = 0;
  private sDecel = 0;
  private sCrack = 0;
  private sDecelEntry = 0;
  private sRevLimit = 0;
  private sOutputGain = 0;

  // Smoothing coefficients
  private readonly aRpm: number;
  private readonly aLoad: number;
  private readonly aDecel: number;
  private readonly aCrack: number;
  private readonly aDecelEntry: number;
  private readonly aRevLimit: number;
  private readonly aOutputGain: number;

  // Phase & firing state
  private phase = 0;
  private limPhase = 0;
  private mechPhase = 0;
  private cyl2Angle = 315 / 720;
  private lastCylEnv = 0;

  private cyl1Amp = 1;
  private cyl2Amp = 1;
  private cyl1Tone = 1;
  private cyl2Tone = 1;
  private cyl1Fired = true;
  private cyl2Fired = true;

  // Envelopes & stochastic overrun sputter
  private burbleEnv = 0;
  private popEnv = 0;
  private popThumpLp = 0;
  private burbleCooldown = 0;
  private burbleCluster = 0;
  private readonly burbleDecay: number;
  private readonly popDecay: number;

  // Post-limiter DC blocker
  private dcPrevX = 0;
  private dcPrevY = 0;

  // Delay lines
  private readonly hdrBuf = new Float32Array(HDR_BUF_LEN);
  private readonly hdrEnvBuf = new Float32Array(HDR_BUF_LEN);
  private hdrWrite = 0;
  private readonly combBuf = new Float32Array(COMB_BUF_LEN);
  private combWrite = 0;
  private combLp = 0;

  // Filters
  private readonly eqHpf = makeBiquad();
  private readonly eqBoom = makeBiquad();
  private readonly eqBark = makeBiquad();
  private readonly eqSnarl = makeBiquad();
  private readonly eqLpf = makeBiquad();
  private readonly eqAirLpf = makeBiquad();
  private readonly rumbleBp = makeBiquad();
  private readonly crackBp = makeBiquad();
  private readonly sputterBp = makeBiquad();
  private readonly intakeBp = makeBiquad();
  private readonly popBp = makeBiquad();

  constructor(sampleRate: number, seed = 0x51a7c3d1) {
    this.fs = Math.max(8000, sampleRate);
    this.seedInit = seed >>> 0;
    this.rngState = this.seedInit;

    this.aRpm = 1 - Math.exp(-1 / (0.012 * this.fs));
    this.aLoad = 1 - Math.exp(-1 / (0.018 * this.fs));
    this.aDecel = 1 - Math.exp(-1 / (0.022 * this.fs));
    this.aCrack = 1 - Math.exp(-1 / (0.008 * this.fs));
    this.aDecelEntry = 1 - Math.exp(-1 / (0.035 * this.fs));
    this.aRevLimit = 1 - Math.exp(-1 / (0.012 * this.fs));
    this.aOutputGain = 1 - Math.exp(-1 / (0.015 * this.fs));

    this.burbleDecay = Math.exp(-1 / (0.016 * this.fs));
    this.popDecay = Math.exp(-1 / (0.007 * this.fs));
  }

  private rand01(): number {
    let x = this.rngState;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x >>> 0;
    return this.rngState / 4294967296;
  }

  private randBipolar(): number {
    return this.rand01() * 2 - 1;
  }

  reset(): void {
    this.rngState = this.seedInit;
    this.sRpm = 920;
    this.sLoad = 0;
    this.sDecel = 0;
    this.sCrack = 0;
    this.sDecelEntry = 0;
    this.sRevLimit = 0;
    this.sOutputGain = 0;

    this.phase = 0;
    this.limPhase = 0;
    this.mechPhase = 0;
    this.cyl2Angle = 315 / 720;
    this.lastCylEnv = 0;

    this.cyl1Amp = 1;
    this.cyl2Amp = 1;
    this.cyl1Tone = 1;
    this.cyl2Tone = 1;
    this.cyl1Fired = true;
    this.cyl2Fired = true;

    this.burbleEnv = 0;
    this.popEnv = 0;
    this.popThumpLp = 0;
    this.burbleCooldown = 0;
    this.burbleCluster = 0;

    this.dcPrevX = 0;
    this.dcPrevY = 0;

    this.hdrBuf.fill(0);
    this.hdrEnvBuf.fill(0);
    this.hdrWrite = 0;
    this.combBuf.fill(0);
    this.combWrite = 0;
    this.combLp = 0;

    resetBiquad(this.eqHpf);
    resetBiquad(this.eqBoom);
    resetBiquad(this.eqBark);
    resetBiquad(this.eqSnarl);
    resetBiquad(this.eqLpf);
    resetBiquad(this.eqAirLpf);
    resetBiquad(this.rumbleBp);
    resetBiquad(this.crackBp);
    resetBiquad(this.sputterBp);
    resetBiquad(this.intakeBp);
    resetBiquad(this.popBp);
  }

  triggerShiftPop(intensity = 0.8): void {
    const amt = clamp(intensity, 0.1, 1.5);
    this.popEnv = Math.min(2.4, this.popEnv + 0.95 * amt);
    this.burbleEnv = Math.min(2.2, this.burbleEnv + 0.65 * amt);
  }

  private evalCylSample(
    u: number,
    w: number,
    load: number,
    decel: number,
    toneJitter: number,
    fired: boolean,
  ): number {
    if (u < 0 || u >= w) {
      this.lastCylEnv = 0;
      return 0;
    }
    const s = u / w;
    const a = clamp((0.36 - 0.07 * load - 0.07 * decel) * toneJitter, 0.22, 0.46);
    const sk = s / (s + a * (1 - s));
    const ph = Math.PI * sk;
    this.lastCylEnv = Math.sin(ph);

    const pDecel =
      0.56 * Math.sin(ph) -
      0.58 * Math.sin(2 * ph) +
      0.3 * Math.sin(3 * ph) -
      0.1 * Math.sin(4 * ph);

    if (!fired) {
      return 0.48 * pDecel;
    }

    const pLoad =
      0.92 * Math.sin(ph) -
      0.36 * Math.sin(2 * ph) +
      0.18 * Math.sin(3 * ph);
    const decelBlend = clamp(decel * 0.88, 0, 0.88);
    return pLoad * (1 - decelBlend) + pDecel * decelBlend;
  }

  processBlock(out: Float32Array, offset: number, length: number, ctrl: VTwinDspControl): void {
    const fs = this.fs;
    const tRpm = clamp(ctrl.rpm, 650, 7200);
    const tLoad = clamp(ctrl.load, 0, 1);
    const tDecel = clamp(ctrl.decel, 0, 1);
    const tCrack = clamp(ctrl.throttleCrack, 0, 1);
    const tDecelEntry = clamp(ctrl.decelEntry, 0, 1);
    const tRevLimit = clamp(ctrl.revLimit, 0, 1);
    const pipeScale = clamp(ctrl.pipeScale, 0.75, 1.35);
    const raspyEdge = clamp(ctrl.raspyEdge, 0.7, 1.5);
    const decelBurble = clamp(ctrl.decelBurble, 0, 1.6);
    const vAngleFrac = clamp(ctrl.vAngleFrac, 0.38, 0.5);
    const cyl2Gain = clamp(ctrl.cyl2Gain, 0.75, 1.05);
    const tOutputGain = clamp(ctrl.outputGain, 0, 1.5);

    const hdrDelay = clamp(Math.round((0.00115 * fs) / pipeScale), 8, 220);
    const pipeDelay = clamp(Math.round((0.00285 * fs) / pipeScale), 32, 460);

    // Update phone-friendly exhaust formant EQ (with 4-pole HF roll-off) & auxiliary bandpass filters
    const blkRpmNorm = clamp((this.sRpm - 800) / 5200, 0, 1);
    setHighpass(this.eqHpf, fs, 42 + 48 * this.sDecel, 0.72);
    setPeaking(
      this.eqBoom,
      fs,
      135 * pipeScale,
      1.0,
      2.4 + 1.0 * this.sLoad - 4.8 * this.sDecel,
    );
    setPeaking(
      this.eqBark,
      fs,
      360 * pipeScale,
      1.2,
      2.8 + 3.2 * this.sLoad + 4.4 * this.sDecel,
    );
    setPeaking(
      this.eqSnarl,
      fs,
      820 * pipeScale,
      1.3,
      0.5 + 3.0 * this.sLoad * (0.4 + 0.6 * blkRpmNorm) + 5.8 * this.sDecel,
    );
    const lpfFreq = clamp(
      (1050 +
        1000 * this.sLoad +
        1150 * blkRpmNorm * Math.max(this.sLoad, this.sDecel * 0.9) +
        450 * this.sCrack +
        650 * this.sDecel) *
        pipeScale,
      900,
      Math.min(3100, fs * 0.4),
    );
    setLowpass(this.eqLpf, fs, lpfFreq, 0.707);
    setLowpass(this.eqAirLpf, fs, clamp(2600 * pipeScale, 2000, Math.min(3400, fs * 0.4)), 0.707);
    setBandpass(this.rumbleBp, fs, (150 + 130 * blkRpmNorm) * pipeScale, 1.0);
    setBandpass(this.crackBp, fs, (680 + 520 * blkRpmNorm) * pipeScale, 1.1);
    setBandpass(this.sputterBp, fs, 220 * pipeScale, 1.0);
    setBandpass(this.intakeBp, fs, 220 + 220 * blkRpmNorm, 1.2);
    setBandpass(this.popBp, fs, 720 * pipeScale, 0.8);

    const limStep = 16.5 / fs;
    const invFs = 1 / fs;
    const hdrBuf = this.hdrBuf;
    const hdrEnvBuf = this.hdrEnvBuf;
    const combBuf = this.combBuf;

    for (let i = 0; i < length; i++) {
      // 1. Control smoothing
      this.sRpm += (tRpm - this.sRpm) * this.aRpm;
      this.sLoad += (tLoad - this.sLoad) * this.aLoad;
      this.sDecel += (tDecel - this.sDecel) * this.aDecel;
      this.sCrack += (tCrack - this.sCrack) * this.aCrack;
      this.sDecelEntry += (tDecelEntry - this.sDecelEntry) * this.aDecelEntry;
      this.sRevLimit += (tRevLimit - this.sRevLimit) * this.aRevLimit;
      this.sOutputGain += (tOutputGain - this.sOutputGain) * this.aOutputGain;

      const sRpm = this.sRpm;
      const sLoad = this.sLoad;
      const sDecel = this.sDecel;
      const sCrack = this.sCrack;
      const sDecelEntry = this.sDecelEntry;
      const sRevLimit = this.sRevLimit;

      const rpmNorm = clamp((sRpm - 800) / 5200, 0, 1);

      // 2. Crank-angle 720° phase accumulator & rev-limiter
      const prevPhase = this.phase;
      let phase = prevPhase + (sRpm / 120) * invFs;
      let wrapped1 = false;
      if (phase >= 1) {
        phase -= Math.floor(phase);
        wrapped1 = true;
      }
      this.phase = phase;

      this.limPhase += limStep;
      if (this.limPhase >= 1) this.limPhase -= 1;
      const sparkActive = !(sRevLimit > 0.25 && this.limPhase < 0.45 * sRevLimit);

      if (this.burbleCooldown > 0) {
        this.burbleCooldown--;
      }

      if (wrapped1) {
        this.cyl2Angle = vAngleFrac + this.randBipolar() * 0.008;
        const jitterDepth = 0.11 + 0.08 * sDecel - 0.03 * rpmNorm * sLoad;
        let amp = 1 + this.randBipolar() * jitterDepth;
        if (sDecel > 0.3) {
          const r = this.rand01();
          if (r < 0.22) amp *= 1.22;
          else if (r > 0.85) amp *= 0.72;
        }
        this.cyl1Amp = amp;
        this.cyl1Tone = 1 + this.randBipolar() * 0.06;
        this.cyl1Fired = sparkActive;
        this.maybeTriggerBurble(sDecel, sDecelEntry, sRpm, rpmNorm, decelBurble);
      }

      if (prevPhase < this.cyl2Angle && phase >= this.cyl2Angle) {
        const jitterDepth = 0.11 + 0.08 * sDecel - 0.03 * rpmNorm * sLoad;
        let amp = 1 + this.randBipolar() * jitterDepth;
        if (sDecel > 0.3) {
          const r = this.rand01();
          if (r < 0.22) amp *= 1.22;
          else if (r > 0.85) amp *= 0.72;
        }
        this.cyl2Amp = amp;
        this.cyl2Tone = 1 + this.randBipolar() * 0.06;
        this.cyl2Fired = sparkActive;
        this.maybeTriggerBurble(sDecel, sDecelEntry, sRpm, rpmNorm, decelBurble);
      }

      // 3. Alias-free skewed bipolar cylinder pressure waves + blowdown envelopes
      const wLoad = 0.165 + 0.155 * rpmNorm;
      const wDecel = 0.14 + 0.11 * rpmNorm;
      const w = wLoad * (1 - sDecel * 0.6) + wDecel * (sDecel * 0.6);

      let u2 = phase - this.cyl2Angle;
      if (u2 < 0) u2 += 1;

      const cylLevel =
        (0.58 + 0.58 * sLoad + 0.22 * sCrack) * (1 - 0.2 * sDecel) + 0.58 * sDecel;
      const cyl1 =
        this.evalCylSample(phase, w, sLoad, sDecel, this.cyl1Tone, this.cyl1Fired) *
        this.cyl1Amp *
        cylLevel;
      const cyl1Env = this.lastCylEnv * this.cyl1Amp;
      const cyl2 =
        this.evalCylSample(u2, w, sLoad, sDecel, this.cyl2Tone, this.cyl2Fired) *
        this.cyl2Amp *
        cylLevel;
      const cyl2Env = this.lastCylEnv * this.cyl2Amp;

      // 4. Clean coherent front/rear header delay mismatch (NO noise inside comb/waveshaper)
      hdrBuf[this.hdrWrite] = cyl2;
      hdrEnvBuf[this.hdrWrite] = cyl2Env;
      const hdrRead = (this.hdrWrite - hdrDelay + HDR_BUF_LEN) & (HDR_BUF_LEN - 1);
      const cyl2Delayed = hdrBuf[hdrRead];
      const cyl2EnvDelayed = hdrEnvBuf[hdrRead];
      this.hdrWrite = (this.hdrWrite + 1) & (HDR_BUF_LEN - 1);

      const combEnv = cyl1Env + cyl2EnvDelayed * cyl2Gain;
      const collector = cyl1 + cyl2Delayed * cyl2Gain;

      // 5. Tamed non-ringing exhaust pipe comb (fed pure coherent collector only)
      const combRead = (this.combWrite - pipeDelay + COMB_BUF_LEN) & (COMB_BUF_LEN - 1);
      const combDelayed = combBuf[combRead];
      this.combLp += (combDelayed - this.combLp) * 0.22;
      const fb = clamp(
        0.11 + 0.06 * rpmNorm + 0.12 * sDecel * (0.4 + 0.6 * rpmNorm),
        0.1,
        0.26,
      );
      combBuf[this.combWrite] = Math.tanh(collector + this.combLp * fb);
      this.combWrite = (this.combWrite + 1) & (COMB_BUF_LEN - 1);

      const pipeOut = collector * 0.84 + this.combLp * (0.24 + 0.22 * sDecel);

      // 6. Gentle warm tube-like asymmetric exhaust saturation (zero static fuzz)
      const drive = clamp(
        (1.35 +
          1.15 * sLoad +
          0.85 * rpmNorm * (0.75 * sLoad + 0.55 * sDecel) +
          0.45 * sCrack) *
          raspyEdge,
        1.25,
        3.3,
      );
      const bias = 0.1 + 0.12 * sLoad + 0.14 * sDecel;
      const sat = (Math.tanh(drive * pipeOut + bias) - Math.tanh(bias)) / Math.tanh(drive);

      // 7. Clean subtle air texture, sputter & pops mixed POST-waveshaper
      this.burbleEnv *= this.burbleDecay;
      this.popEnv *= this.popDecay;

      const n1 = this.randBipolar();
      const n2 = this.randBipolar();
      const rumbleRoar =
        tickBiquad(this.rumbleBp, n1) *
        (0.12 + 0.88 * combEnv) *
        (0.14 + 0.14 * sLoad + 0.1 * sCrack + 0.12 * sDecel);
      const crackRoar =
        tickBiquad(this.crackBp, n2) *
        (0.05 + 0.95 * combEnv * combEnv) *
        (0.03 +
          0.1 * sLoad * (0.4 + 0.6 * rpmNorm) +
          0.08 * sCrack +
          0.07 * sDecel * (0.4 + 0.6 * rpmNorm));

      const sputterSig =
        this.burbleEnv > 0.0005 ? tickBiquad(this.sputterBp, n1) * this.burbleEnv * 0.65 : 0;
      const popRaw =
        this.popEnv > 0.0005 ? this.popEnv * (n2 * 0.75 + 0.35 * this.popEnv) : 0;
      this.popThumpLp += (popRaw - this.popThumpLp) * 0.018;
      const popSig = tickBiquad(this.popBp, popRaw) * 0.65 + this.popThumpLp * 1.35;

      // 8. Intake induction breath & subtle mechanical primary/cam whir
      let i1 = phase + 0.25;
      if (i1 >= 1) i1 -= 1;
      let i2 = phase + 0.6875;
      if (i2 >= 1) i2 -= 1;
      const intakePulse =
        (i1 < 0.24 ? Math.sin((Math.PI * i1) / 0.24) : 0) +
        (i2 < 0.24 ? Math.sin((Math.PI * i2) / 0.24) : 0);
      const intakeNoise =
        tickBiquad(this.intakeBp, this.randBipolar()) *
        (0.25 + 0.75 * intakePulse) *
        (0.08 * sLoad * (0.4 + 0.6 * rpmNorm) + 0.14 * sCrack);

      this.mechPhase += 3.25 * (sRpm / 60) * invFs;
      if (this.mechPhase >= 1) this.mechPhase -= 1;
      const mechAmp = 0.01 + 0.024 * rpmNorm * (0.55 + 0.8 * sDecel);
      const mechWhine =
        (Math.sin(TWO_PI * this.mechPhase) * 0.65 +
          Math.sin(TWO_PI * 2 * this.mechPhase) * 0.25 +
          Math.sin(TWO_PI * 3 * this.mechPhase) * 0.1) *
        mechAmp;

      const preEq = sat + rumbleRoar + crackRoar + intakeNoise + mechWhine + sputterSig + popSig;

      // 9. Phone-friendly exhaust formant bank + 4-pole smooth HF roll-off
      let y = tickBiquad(this.eqHpf, preEq);
      y = tickBiquad(this.eqBoom, y);
      y = tickBiquad(this.eqBark, y);
      y = tickBiquad(this.eqSnarl, y);
      y = tickBiquad(this.eqLpf, y);
      y = tickBiquad(this.eqAirLpf, y);

      // 10. Progressive level envelope, clean soft limiter & 1-pole DC blocker
      const dynGain =
        (0.38 +
          0.3 * sLoad +
          0.24 * sLoad * rpmNorm +
          0.12 * sCrack +
          0.45 * sDecel * (0.55 + 0.45 * rpmNorm) +
          0.08 * rpmNorm) *
        this.sOutputGain;
      const limited = Math.tanh(y * dynGain * 1.05) * 0.8;
      const dcY = limited - this.dcPrevX + 0.996 * this.dcPrevY;
      this.dcPrevX = limited;
      this.dcPrevY = dcY;
      out[offset + i] = dcY;
    }
  }

  private maybeTriggerBurble(
    sDecel: number,
    sDecelEntry: number,
    sRpm: number,
    rpmNorm: number,
    decelBurble: number,
  ): void {
    if (sDecel <= 0.16 || sRpm <= 1250 || sRpm >= 5500 || this.burbleCooldown > 0) return;

    const baseProb =
      sDecel * decelBurble * (0.11 + 0.16 * sDecelEntry) * (0.45 + 0.55 * rpmNorm);
    const prob = this.burbleCluster > 0 ? Math.max(0.55, baseProb) : baseProb;
    if (this.rand01() >= prob) return;

    const popChance = sDecelEntry > 0.35 && sRpm > 3000 ? 0.14 : 0.05;
    if (this.rand01() < popChance) {
      this.popEnv = Math.min(2.2, this.popEnv + 0.38 + 0.3 * this.rand01());
    } else {
      this.burbleEnv = Math.min(1.8, this.burbleEnv + 0.35 + 0.25 * this.rand01());
    }

    if (this.burbleCluster > 0) {
      this.burbleCluster--;
      this.burbleCooldown = Math.round((0.022 + this.rand01() * 0.033) * this.fs);
    } else {
      this.burbleCluster = Math.floor(this.rand01() * 3); // 0..2 follow-up puffs => 1..3 total
      if (this.burbleCluster > 0) {
        this.burbleCooldown = Math.round((0.022 + this.rand01() * 0.033) * this.fs);
      } else {
        this.burbleCooldown = Math.round((0.095 + this.rand01() * 0.145) * this.fs);
      }
    }
  }
}

function defaultCtrl(profile: BikeEngineProfile): VTwinDspControl {
  return {
    rpm: profile.idleRpm,
    load: 0,
    decel: 0,
    throttleCrack: 0,
    decelEntry: 0,
    revLimit: 0,
    pipeScale: profile.pipeScale,
    raspyEdge: profile.raspyEdge,
    decelBurble: profile.decelBurble,
    vAngleFrac: profile.vAngleFrac,
    cyl2Gain: profile.cyl2Gain,
    outputGain: 1.0,
  };
}

function renderInBlocks(
  core: VTwinDspCore,
  out: Float32Array,
  updateCtrl: (sampleIdx: number, ctrl: VTwinDspControl) => void,
  ctrl: VTwinDspControl,
  blockSize = 128,
): void {
  for (let i = 0; i < out.length; i += blockSize) {
    const len = Math.min(blockSize, out.length - i);
    updateCtrl(i, ctrl);
    core.processBlock(out, i, len, ctrl);
  }
}

/**
 * Renders an exact integer number of 720° V-twin cycles at 1600 RPM for
 * seamless pitch-shifted looping in the non-AudioWorklet fallback engine.
 */
export function renderVTwinCycleLoop(
  sampleRate: number,
  profile: BikeEngineProfile,
  mode: 'load' | 'decel',
  cycles = 16,
): Float32Array {
  const refRpm = 1600;
  const samplesPerCycle = (120 / refRpm) * sampleRate;
  const totalSamples = Math.max(256, Math.round(cycles * samplesPerCycle));
  const warmupSamples = Math.round(4 * samplesPerCycle);

  const core = new VTwinDspCore(sampleRate, mode === 'load' ? 0x51a7c3d1 : 0x72b9d4e3);
  const ctrl = defaultCtrl(profile);
  ctrl.rpm = refRpm;
  ctrl.load = mode === 'load' ? 0.85 : 0.0;
  ctrl.decel = mode === 'decel' ? 0.92 : 0.0;
  ctrl.decelBurble = mode === 'decel' ? profile.decelBurble * 0.45 : 0;

  const warmup = new Float32Array(warmupSamples);
  renderInBlocks(core, warmup, () => {}, ctrl);

  const out = new Float32Array(totalSamples);
  renderInBlocks(core, out, () => {}, ctrl);

  // Short 2 ms boundary crossfade for click-free buffer loop points
  const fadeLen = Math.min(Math.floor(totalSamples * 0.05), Math.round(sampleRate * 0.002));
  if (fadeLen > 1) {
    const tailCopy = new Float32Array(fadeLen);
    for (let i = 0; i < fadeLen; i++) {
      tailCopy[i] = out[totalSamples - fadeLen + i];
    }
    for (let i = 0; i < fadeLen; i++) {
      const t = i / fadeLen;
      out[i] = out[i] * t + tailCopy[i] * (1 - t);
    }
  }
  return out;
}

/**
 * Renders an organic Harley throttle-crack rev -> snap-shut decel burble clip
 * for shop test-fire, bay roll-on/roll-off, and ride-out one-shots.
 */
export function renderVTwinRevClip(
  sampleRate: number,
  rpmNorm: number,
  category?: BikeEngineCategory,
): Float32Array {
  const clamped = clamp(rpmNorm, 0.2, 1.0);
  const profile = getBikeEngineProfile(category);
  const durSec = 0.95 + clamped * 0.4;
  const totalSamples = Math.round(durSec * sampleRate);
  const out = new Float32Array(totalSamples);
  const core = new VTwinDspCore(sampleRate, 0x3f8c219b);
  const ctrl = defaultCtrl(profile);

  const peakRpm = profile.idleRpm + (profile.redlineRpm - profile.idleRpm) * (0.48 + clamped * 0.49);
  const crackEnd = 0.14;
  const peakTime = 0.24 + clamped * 0.16;

  // Brief warmup so biquads and idle cadence start cleanly
  const warmup = new Float32Array(Math.round(sampleRate * 0.06));
  ctrl.rpm = profile.idleRpm * 1.05;
  ctrl.load = 0.18;
  renderInBlocks(core, warmup, () => {}, ctrl);

  renderInBlocks(core, out, (idx, c) => {
    const t = idx / sampleRate;
    if (t < peakTime) {
      const u = clamp(t / peakTime, 0, 1);
      const ease = 1 - Math.pow(1 - u, 1.85);
      c.rpm = profile.idleRpm * 1.05 + (peakRpm - profile.idleRpm * 1.05) * ease;
      c.load = 0.72 + clamped * 0.28;
      c.decel = 0;
      c.throttleCrack = t < crackEnd ? (1 - t / crackEnd) * (0.7 + clamped * 0.3) : 0;
      c.decelEntry = 0;
      c.revLimit = clamped > 0.9 && u > 0.85 ? 0.55 : 0;
    } else {
      const decelDur = Math.max(0.1, durSec - peakTime);
      const u = clamp((t - peakTime) / decelDur, 0, 1);
      const ease = Math.pow(1 - u, 1.35);
      c.rpm = profile.idleRpm + (peakRpm - profile.idleRpm) * ease;
      c.load = 0;
      c.decel = clamp(1.0 - u * 0.55, 0.25, 1.0);
      c.throttleCrack = 0;
      c.decelEntry = Math.exp(-u * 3.0);
      c.revLimit = 0;
    }
    c.outputGain = 1.0;
  }, ctrl);

  applyEdgeFades(out, sampleRate, 0.008, 0.045);
  return out;
}

/**
 * Renders a 0.95s redline rev-limiter hit -> open-pipe shotgun backfire & double
 * crackle -> rapid decel tumble.
 */
export function renderVTwinBackfireClip(
  sampleRate: number,
  category?: BikeEngineCategory,
): Float32Array {
  const profile = getBikeEngineProfile(category);
  const durSec = 0.95;
  const totalSamples = Math.round(durSec * sampleRate);
  const out = new Float32Array(totalSamples);
  const core = new VTwinDspCore(sampleRate, 0x9e3779b9);
  const ctrl = defaultCtrl(profile);

  const warmup = new Float32Array(Math.round(sampleRate * 0.05));
  ctrl.rpm = profile.redlineRpm * 0.82;
  ctrl.load = 0.9;
  renderInBlocks(core, warmup, () => {}, ctrl);

  let shot1 = false;
  let shot2 = false;
  let shot3 = false;

  renderInBlocks(core, out, (idx, c) => {
    const t = idx / sampleRate;
    if (t < 0.22) {
      const u = t / 0.22;
      c.rpm = profile.redlineRpm * (0.86 + 0.14 * u);
      c.load = 1.0;
      c.decel = 0;
      c.throttleCrack = 0.45 * (1 - u);
      c.decelEntry = 0;
      c.revLimit = u > 0.35 ? 0.95 : 0;
    } else {
      if (!shot1) {
        shot1 = true;
        core.triggerShiftPop(1.45);
      }
      if (!shot2 && t >= 0.39) {
        shot2 = true;
        core.triggerShiftPop(1.15);
      }
      if (!shot3 && t >= 0.56) {
        shot3 = true;
        core.triggerShiftPop(0.75);
      }
      const u = clamp((t - 0.22) / (durSec - 0.22), 0, 1);
      c.rpm = profile.idleRpm + (profile.redlineRpm * 0.94 - profile.idleRpm) * Math.pow(1 - u, 1.55);
      c.load = 0;
      c.decel = clamp(1.0 - u * 0.45, 0.35, 1.0);
      c.throttleCrack = 0;
      c.decelEntry = Math.exp(-u * 2.2);
      c.revLimit = 0;
    }
    c.outputGain = 1.0;
  }, ctrl);

  applyEdgeFades(out, sampleRate, 0.006, 0.055);
  return out;
}

/**
 * Renders a 21.0s dyno pull matching the attached Harley reference clip timeline:
 * - 0.0–2.0s: lopey idle (~920 RPM)
 * - 2.0–6.0s: loaded roll-in cruise (~2,050 -> 2,250 RPM, load = 0.35)
 * - 6.0–14.5s: hard WOT dyno pull (load = 1.0, 2,250 -> 5,850 RPM, limiter kiss 14.1–14.5s)
 * - 14.5–19.5s: closed-throttle decel + hollow pipe drone + overrun burble/pops (5,850 -> 1,450 RPM)
 * - 19.5–21.0s: settles cleanly back into lopey potato-potato idle (~920 RPM)
 */
export function renderDynoSweepDemo(
  sampleRate: number,
  category?: BikeEngineCategory,
): Float32Array {
  const profile = getBikeEngineProfile(category);
  const durSec = 21.0;
  const totalSamples = Math.round(durSec * sampleRate);
  const out = new Float32Array(totalSamples);
  const core = new VTwinDspCore(sampleRate, 0x51a7c3d1);
  const ctrl = defaultCtrl(profile);

  const warmup = new Float32Array(Math.round(sampleRate * 0.12));
  ctrl.rpm = profile.idleRpm;
  ctrl.load = 0.08;
  renderInBlocks(core, warmup, () => {}, ctrl);

  renderInBlocks(core, out, (idx, c) => {
    const t = idx / sampleRate;
    const idleWobble = Math.sin(t * 8.1) * 18 + Math.sin(t * 17.7) * 11;

    if (t < 2.0) {
      c.rpm = profile.idleRpm + idleWobble;
      c.load = 0.08;
      c.decel = 0.0;
      c.throttleCrack = 0.0;
      c.decelEntry = 0.0;
      c.revLimit = 0.0;
    } else if (t < 6.0) {
      const u = (t - 2.0) / 4.0;
      const rampIn = clamp((t - 2.0) / 0.35, 0, 1);
      c.rpm =
        profile.idleRpm * (1 - rampIn) +
        (2050 + 200 * u) * rampIn;
      c.load = 0.35;
      c.decel = 0.0;
      c.throttleCrack = t < 2.25 ? (1 - (t - 2.0) / 0.25) * 0.55 : 0.0;
      c.decelEntry = 0.0;
      c.revLimit = 0.0;
    } else if (t < 14.5) {
      const u = (t - 6.0) / 8.5;
      const curve = Math.pow(u, 0.88);
      c.rpm = 2250 + (profile.redlineRpm - 2250) * curve;
      c.load = 1.0;
      c.decel = 0.0;
      c.throttleCrack = t < 6.32 ? Math.exp(-(t - 6.0) * 10) : 0.0;
      c.decelEntry = 0.0;
      c.revLimit = t >= 14.1 ? clamp((t - 14.1) / 0.2, 0.35, 0.95) : 0.0;
    } else if (t < 19.5) {
      const u = (t - 14.5) / 5.0;
      c.rpm = 1450 + (profile.redlineRpm - 1450) * Math.pow(1 - u, 1.48);
      c.load = 0.0;
      c.decel = clamp(1.0 - u * 0.18, 0.72, 1.0);
      c.throttleCrack = 0.0;
      c.decelEntry = Math.exp(-u * 2.2);
      c.revLimit = 0.0;
    } else {
      const u = (t - 19.5) / 1.5;
      const settle = Math.pow(1 - u, 1.6);
      c.rpm = profile.idleRpm + (1450 - profile.idleRpm) * settle + idleWobble * (1 - settle);
      c.load = 0.08 * clamp((u - 0.25) / 0.5, 0, 1);
      c.decel = 0.5 * (1 - clamp(u / 0.55, 0, 1));
      c.throttleCrack = 0.0;
      c.decelEntry = 0.0;
      c.revLimit = 0.0;
    }
    c.outputGain = 1.0;
  }, ctrl);

  applyEdgeFades(out, sampleRate, 0.01, 0.06);
  return out;
}

function applyEdgeFades(
  buf: Float32Array,
  sampleRate: number,
  fadeInSec: number,
  fadeOutSec: number,
): void {
  const inLen = Math.min(buf.length >> 2, Math.round(fadeInSec * sampleRate));
  for (let i = 0; i < inLen; i++) {
    buf[i] *= i / inLen;
  }
  const outLen = Math.min(buf.length >> 2, Math.round(fadeOutSec * sampleRate));
  for (let i = 0; i < outLen; i++) {
    buf[buf.length - 1 - i] *= i / outLen;
  }
}
