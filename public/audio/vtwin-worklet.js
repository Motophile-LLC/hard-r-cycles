/**
 * Hard R Cycles 45° Harley-Davidson V-Twin AudioWorkletProcessor.
 * ES2018-compatible zero-allocation real-time synthesis matching
 * `src/utils/vtwinSynthCore.ts`.
 */

const TWO_PI = Math.PI * 2;
const HDR_BUF_LEN = 256;
const COMB_BUF_LEN = 512;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function makeBiquad() {
  return { b0: 1, b1: 0, b2: 0, a1: 0, a2: 0, z1: 0, z2: 0 };
}

function resetBiquad(f) {
  f.z1 = 0;
  f.z2 = 0;
}

function setHighpass(f, fs, freq, q) {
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

function setLowpass(f, fs, freq, q) {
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

function setBandpass(f, fs, freq, q) {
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

function setPeaking(f, fs, freq, q, gainDb) {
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

function tickBiquad(f, x) {
  const y = f.b0 * x + f.z1;
  f.z1 = f.b1 * x - f.a1 * y + f.z2;
  f.z2 = f.b2 * x - f.a2 * y;
  return y;
}

class VTwinEngineProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'rpm', defaultValue: 920, minValue: 650, maxValue: 7200, automationRate: 'k-rate' },
      { name: 'load', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'decel', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'throttleCrack', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'decelEntry', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'revLimit', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'pipeScale', defaultValue: 0.92, minValue: 0.75, maxValue: 1.35, automationRate: 'k-rate' },
      { name: 'raspyEdge', defaultValue: 1.02, minValue: 0.7, maxValue: 1.5, automationRate: 'k-rate' },
      { name: 'decelBurble', defaultValue: 1.0, minValue: 0, maxValue: 1.6, automationRate: 'k-rate' },
      { name: 'vAngleFrac', defaultValue: 0.4375, minValue: 0.38, maxValue: 0.5, automationRate: 'k-rate' },
      { name: 'cyl2Gain', defaultValue: 0.9, minValue: 0.75, maxValue: 1.05, automationRate: 'k-rate' },
      { name: 'outputGain', defaultValue: 0.0, minValue: 0, maxValue: 1.5, automationRate: 'k-rate' },
    ];
  }

  constructor() {
    super();
    this.fs = Math.max(8000, sampleRate);
    this.seedInit = 0x51a7c3d1 >>> 0;
    this.rngState = this.seedInit;

    this.sRpm = 920;
    this.sLoad = 0;
    this.sDecel = 0;
    this.sCrack = 0;
    this.sDecelEntry = 0;
    this.sRevLimit = 0;
    this.sOutputGain = 0;

    this.aRpm = 1 - Math.exp(-1 / (0.012 * this.fs));
    this.aLoad = 1 - Math.exp(-1 / (0.018 * this.fs));
    this.aDecel = 1 - Math.exp(-1 / (0.022 * this.fs));
    this.aCrack = 1 - Math.exp(-1 / (0.008 * this.fs));
    this.aDecelEntry = 1 - Math.exp(-1 / (0.035 * this.fs));
    this.aRevLimit = 1 - Math.exp(-1 / (0.012 * this.fs));
    this.aOutputGain = 1 - Math.exp(-1 / (0.015 * this.fs));

    this.burbleDecay = Math.exp(-1 / (0.016 * this.fs));
    this.popDecay = Math.exp(-1 / (0.007 * this.fs));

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

    this.hdrBuf = new Float32Array(HDR_BUF_LEN);
    this.hdrEnvBuf = new Float32Array(HDR_BUF_LEN);
    this.hdrWrite = 0;
    this.combBuf = new Float32Array(COMB_BUF_LEN);
    this.combWrite = 0;
    this.combLp = 0;

    this.eqHpf = makeBiquad();
    this.eqBoom = makeBiquad();
    this.eqBark = makeBiquad();
    this.eqSnarl = makeBiquad();
    this.eqLpf = makeBiquad();
    this.rumbleBp = makeBiquad();
    this.crackBp = makeBiquad();
    this.sputterBp = makeBiquad();
    this.intakeBp = makeBiquad();
    this.popBp = makeBiquad();

    this.port.onmessage = (ev) => {
      const msg = ev && ev.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'reset') {
        this.resetState();
      } else if (msg.type === 'shiftPop') {
        const amt = clamp(typeof msg.intensity === 'number' ? msg.intensity : 0.8, 0.1, 1.5);
        this.popEnv = Math.min(2.4, this.popEnv + 0.95 * amt);
        this.burbleEnv = Math.min(2.2, this.burbleEnv + 0.65 * amt);
      }
    };
  }

  rand01() {
    let x = this.rngState;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x >>> 0;
    return this.rngState / 4294967296;
  }

  randBipolar() {
    return this.rand01() * 2 - 1;
  }

  resetState() {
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
    resetBiquad(this.rumbleBp);
    resetBiquad(this.crackBp);
    resetBiquad(this.sputterBp);
    resetBiquad(this.intakeBp);
    resetBiquad(this.popBp);
  }

  evalCylSample(u, w, load, decel, toneJitter, fired) {
    if (u < 0 || u >= w) {
      this.lastCylEnv = 0;
      return 0;
    }
    const s = u / w;
    const a = clamp((0.26 - 0.09 * load - 0.1 * decel) * toneJitter, 0.09, 0.38);
    const sk = s / (s + a * (1 - s));
    const ph = Math.PI * sk;
    this.lastCylEnv = Math.sin(ph);

    const pDecel =
      0.52 * Math.sin(ph) -
      0.62 * Math.sin(2 * ph) +
      0.44 * Math.sin(3 * ph) -
      0.24 * Math.sin(4 * ph) +
      0.12 * Math.sin(5 * ph);

    if (!fired) {
      return 0.45 * pDecel;
    }

    const pLoad =
      0.85 * Math.sin(ph) -
      0.36 * Math.sin(2 * ph) +
      0.24 * Math.sin(3 * ph) -
      0.12 * Math.sin(4 * ph) +
      0.07 * Math.sin(5 * ph);
    const decelBlend = clamp(decel * 0.9, 0, 0.9);
    return pLoad * (1 - decelBlend) + pDecel * decelBlend;
  }

  maybeTriggerBurble(sDecel, sDecelEntry, sRpm, rpmNorm, decelBurble) {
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
      this.burbleCluster = Math.floor(this.rand01() * 3);
      if (this.burbleCluster > 0) {
        this.burbleCooldown = Math.round((0.022 + this.rand01() * 0.033) * this.fs);
      } else {
        this.burbleCooldown = Math.round((0.095 + this.rand01() * 0.145) * this.fs);
      }
    }
  }

  process(inputs, outputs, parameters) {
    const output = outputs[0];
    if (!output || output.length === 0) return true;
    const ch0 = output[0];
    const length = ch0.length;

    const fs = this.fs;
    const tRpm = clamp(parameters.rpm[0], 650, 7200);
    const tLoad = clamp(parameters.load[0], 0, 1);
    const tDecel = clamp(parameters.decel[0], 0, 1);
    const tCrack = clamp(parameters.throttleCrack[0], 0, 1);
    const tDecelEntry = clamp(parameters.decelEntry[0], 0, 1);
    const tRevLimit = clamp(parameters.revLimit[0], 0, 1);
    const pipeScale = clamp(parameters.pipeScale[0], 0.75, 1.35);
    const raspyEdge = clamp(parameters.raspyEdge[0], 0.7, 1.5);
    const decelBurble = clamp(parameters.decelBurble[0], 0, 1.6);
    const vAngleFrac = clamp(parameters.vAngleFrac[0], 0.38, 0.5);
    const cyl2Gain = clamp(parameters.cyl2Gain[0], 0.75, 1.05);
    const tOutputGain = clamp(parameters.outputGain[0], 0, 1.5);

    const hdrDelay = clamp(Math.round((0.00115 * fs) / pipeScale), 8, 220);
    const pipeDelay = clamp(Math.round((0.00285 * fs) / pipeScale), 32, 460);

    const blkRpmNorm = clamp((this.sRpm - 800) / 5200, 0, 1);
    setHighpass(this.eqHpf, fs, 38 + 24 * this.sDecel, 0.75);
    setPeaking(
      this.eqBoom,
      fs,
      130 * pipeScale,
      1.0,
      2.8 + 1.2 * this.sLoad - 3.0 * this.sDecel,
    );
    setPeaking(
      this.eqBark,
      fs,
      420 * pipeScale,
      1.25,
      2.5 + 3.2 * this.sLoad + 4.8 * this.sDecel,
    );
    setPeaking(
      this.eqSnarl,
      fs,
      1280 * pipeScale,
      1.35,
      1.0 + 4.2 * this.sLoad * (0.5 + 0.5 * blkRpmNorm) + 4.5 * this.sDecel,
    );
    const lpfFreq = clamp(
      (1350 +
        1700 * this.sLoad +
        2600 * blkRpmNorm * Math.max(this.sLoad, this.sDecel * 0.92) +
        900 * this.sCrack +
        1150 * this.sDecel) *
        pipeScale,
      1050,
      Math.min(6500, fs * 0.42),
    );
    setLowpass(this.eqLpf, fs, lpfFreq, 0.72);
    setBandpass(this.rumbleBp, fs, (175 + 165 * blkRpmNorm) * pipeScale, 0.85);
    setBandpass(this.crackBp, fs, (920 + 1650 * blkRpmNorm) * pipeScale, 0.75);
    setBandpass(this.sputterBp, fs, 260 * pipeScale, 0.9);
    setBandpass(this.intakeBp, fs, 240 + 340 * blkRpmNorm, 1.2);
    setBandpass(this.popBp, fs, 1250 * pipeScale, 0.65);

    const limStep = 16.5 / fs;
    const invFs = 1 / fs;
    const hdrBuf = this.hdrBuf;
    const hdrEnvBuf = this.hdrEnvBuf;
    const combBuf = this.combBuf;

    for (let i = 0; i < length; i++) {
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
        const jitterDepth = 0.18 + 0.14 * sDecel - 0.04 * rpmNorm * sLoad;
        let amp = 1 + this.randBipolar() * jitterDepth;
        if (sDecel > 0.3) {
          const r = this.rand01();
          if (r < 0.25) amp *= 1.35;
          else if (r > 0.85) amp *= 0.55;
        }
        this.cyl1Amp = amp;
        this.cyl1Tone = 1 + this.randBipolar() * 0.11;
        this.cyl1Fired = sparkActive;
        this.maybeTriggerBurble(sDecel, sDecelEntry, sRpm, rpmNorm, decelBurble);
      }

      if (prevPhase < this.cyl2Angle && phase >= this.cyl2Angle) {
        const jitterDepth = 0.18 + 0.14 * sDecel - 0.04 * rpmNorm * sLoad;
        let amp = 1 + this.randBipolar() * jitterDepth;
        if (sDecel > 0.3) {
          const r = this.rand01();
          if (r < 0.25) amp *= 1.35;
          else if (r > 0.85) amp *= 0.55;
        }
        this.cyl2Amp = amp;
        this.cyl2Tone = 1 + this.randBipolar() * 0.11;
        this.cyl2Fired = sparkActive;
        this.maybeTriggerBurble(sDecel, sDecelEntry, sRpm, rpmNorm, decelBurble);
      }

      const wLoad = 0.165 + 0.155 * rpmNorm;
      const wDecel = 0.135 + 0.115 * rpmNorm;
      const w = wLoad * (1 - sDecel * 0.65) + wDecel * (sDecel * 0.65);

      let u2 = phase - this.cyl2Angle;
      if (u2 < 0) u2 += 1;

      const cylLevel =
        (0.5 + 0.62 * sLoad + 0.26 * sCrack) * (1 - 0.25 * sDecel) + 0.56 * sDecel;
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

      hdrBuf[this.hdrWrite] = cyl2;
      hdrEnvBuf[this.hdrWrite] = cyl2Env;
      const hdrRead = (this.hdrWrite - hdrDelay + HDR_BUF_LEN) & (HDR_BUF_LEN - 1);
      const cyl2Delayed = hdrBuf[hdrRead];
      const cyl2EnvDelayed = hdrEnvBuf[hdrRead];
      this.hdrWrite = (this.hdrWrite + 1) & (HDR_BUF_LEN - 1);

      const combEnv = cyl1Env + cyl2EnvDelayed * cyl2Gain;
      const n1 = this.randBipolar();
      const n2 = this.randBipolar();
      const rumbleRoar =
        tickBiquad(this.rumbleBp, n1) *
        (0.14 + 0.86 * combEnv) *
        (0.48 + 0.58 * sLoad + 0.32 * sCrack + 0.44 * sDecel);
      const crackRoar =
        tickBiquad(this.crackBp, n2) *
        (0.08 + 0.92 * combEnv * combEnv) *
        (0.2 +
          0.78 * sLoad * (0.45 + 0.55 * rpmNorm) +
          0.42 * sCrack +
          0.55 * sDecel * (0.35 + 0.65 * rpmNorm));

      const collector =
        (cyl1 + cyl2Delayed * cyl2Gain) * 0.82 + rumbleRoar * 0.95 + crackRoar * 0.78;

      const combRead = (this.combWrite - pipeDelay + COMB_BUF_LEN) & (COMB_BUF_LEN - 1);
      const combDelayed = combBuf[combRead];
      this.combLp += (combDelayed - this.combLp) * 0.22;
      const fb = clamp(
        0.11 + 0.06 * rpmNorm + 0.11 * sDecel * (0.4 + 0.6 * rpmNorm),
        0.1,
        0.26,
      );
      combBuf[this.combWrite] = Math.tanh(collector + this.combLp * fb);
      this.combWrite = (this.combWrite + 1) & (COMB_BUF_LEN - 1);

      const pipeOut = collector * 0.84 + this.combLp * (0.24 + 0.22 * sDecel);

      this.burbleEnv *= this.burbleDecay;
      this.popEnv *= this.popDecay;

      const sputterSig =
        this.burbleEnv > 0.0005 ? tickBiquad(this.sputterBp, n1) * this.burbleEnv * 1.35 : 0;
      const popRaw =
        this.popEnv > 0.0005 ? this.popEnv * (n2 * 0.92 + 0.25 * this.popEnv) : 0;
      this.popThumpLp += (popRaw - this.popThumpLp) * 0.018;
      const popSig = tickBiquad(this.popBp, popRaw) * 1.15 + this.popThumpLp * 1.4;

      const drive = clamp(
        (1.6 +
          2.8 * sLoad +
          3.2 * rpmNorm * (0.75 * sLoad + 0.6 * sDecel) +
          1.2 * sCrack) *
          raspyEdge,
        1.4,
        8.2,
      );
      const bias = 0.12 + 0.14 * sLoad + 0.18 * sDecel;
      const sat = (Math.tanh(drive * pipeOut + bias) - Math.tanh(bias)) / Math.tanh(drive);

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
        (0.16 * sLoad * (0.4 + 0.6 * rpmNorm) + 0.26 * sCrack);

      this.mechPhase += 3.25 * (sRpm / 60) * invFs;
      if (this.mechPhase >= 1) this.mechPhase -= 1;
      const mechAmp = 0.014 + 0.036 * rpmNorm * (0.55 + 0.85 * sDecel);
      const mechWhine =
        (Math.sin(TWO_PI * this.mechPhase) * 0.65 +
          Math.sin(TWO_PI * 2 * this.mechPhase) * 0.25 +
          Math.sin(TWO_PI * 3 * this.mechPhase) * 0.1) *
        mechAmp;

      const preEq = sat + intakeNoise + mechWhine + sputterSig + popSig;

      let y = tickBiquad(this.eqHpf, preEq);
      y = tickBiquad(this.eqBoom, y);
      y = tickBiquad(this.eqBark, y);
      y = tickBiquad(this.eqSnarl, y);
      y = tickBiquad(this.eqLpf, y);

      const dynGain =
        (0.36 +
          0.34 * sLoad +
          0.28 * sLoad * rpmNorm +
          0.14 * sCrack +
          0.34 * sDecel * (0.55 + 0.45 * rpmNorm) +
          0.08 * rpmNorm) *
        this.sOutputGain;
      const limited = Math.tanh(y * dynGain * 1.25) * 0.82;
      const dcY = limited - this.dcPrevX + 0.996 * this.dcPrevY;
      this.dcPrevX = limited;
      this.dcPrevY = dcY;
      ch0[i] = dcY;
    }

    for (let ch = 1; ch < output.length; ch++) {
      output[ch].set(ch0);
    }
    return true;
  }
}

registerProcessor('vtwin-engine-processor', VTwinEngineProcessor);
