/**
 * Procedural Web Audio synthesizer for Hard R Cycles riding arenas:
 * - Authentic 45° Harley-Davidson V-Twin engine via AudioWorklet
 *   (`public/audio/vtwin-worklet.js`) with seamless dual-loop fallback
 *   (`renderVTwinCycleLoop`) for non-HTTPS LAN / legacy browsers
 * - Virtual 5-speed transmission (upshift ignition-cut pop, downshift rev-match
 *   blip & engine-braking overrun)
 * - Surface-aware tire screech / dirt roost noise
 * - One-shot landing thud, wipeout crash, race countdown beeps, combo chime
 * - Master DynamicsCompressorNode + live MediaStreamAudioDestinationNode for
 *   mixing game audio into social clips
 */

import {
  type BikeEngineCategory,
  getBikeEngineProfile,
  renderVTwinCycleLoop,
} from '@/utils/vtwinSynthCore';

export interface StuntAudioFrameInput {
  speedMph: number;
  throttle: number;
  brake?: number;
  maxSpeedMph?: number;
  bikeCategory?: BikeEngineCategory;
  dt?: number;
  revClutch?: number;
  isWheelie: boolean;
  isDrifting: boolean;
  isDonut: boolean;
  hardLaunch: boolean;
  airborne: boolean;
  bailed: boolean;
  surfaceKind: 'asphalt' | 'dirt' | 'gp_tarmac';
  muted: boolean;
}

const MASTER_LEVEL = 0.55;
const FALLBACK_REF_RPM = 1600;
const GEAR_TOP_NORM = [0.24, 0.43, 0.63, 0.84, 1.04] as const;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function buildAsymmetricCurve(samples = 1024): Float32Array<ArrayBuffer> {
  const buf = new ArrayBuffer(samples * Float32Array.BYTES_PER_ELEMENT);
  const curve = new Float32Array(buf);
  const drive = 2.6;
  const bias = 0.14;
  const norm = Math.tanh(drive);
  for (let i = 0; i < samples; i++) {
    const x = (i / (samples - 1)) * 2 - 1;
    curve[i] = (Math.tanh(drive * (x + bias)) - Math.tanh(drive * bias)) / norm;
  }
  return curve;
}

class StuntAudioEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private clipDest: MediaStreamAudioDestinationNode | null = null;
  private engineBus: GainNode | null = null;

  // Primary AudioWorklet backend
  private workletNode: AudioWorkletNode | null = null;
  private workletGain: GainNode | null = null;
  private workletLoading = false;
  private workletReady = false;

  // Fallback looping buffer backend (always available synchronously)
  private fallbackGain: GainNode | null = null;
  private fbLoadSrc: AudioBufferSourceNode | null = null;
  private fbDecelSrc: AudioBufferSourceNode | null = null;
  private fbLoadGain: GainNode | null = null;
  private fbDecelGain: GainNode | null = null;
  private fbHpf: BiquadFilterNode | null = null;
  private fbBoom: BiquadFilterNode | null = null;
  private fbBark: BiquadFilterNode | null = null;
  private fbSnarl: BiquadFilterNode | null = null;
  private fbLpf: BiquadFilterNode | null = null;
  private noiseBuf: AudioBuffer | null = null;

  // Tire screech / dirt roost
  private tireGain: GainNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;

  // Engine & transmission state
  private muted = false;
  private initialized = false;
  private simTime = 0;
  private gear = 1;
  private currentRpm = 920;
  private prevThrottle = 0;
  private throttleCrack = 0;
  private decelEntry = 0;
  private shiftCooldown = 0;
  private shiftCutTimer = 0;
  private downshiftBlipTimer = 0;
  private fallbackPopCooldown = 0;
  private lastLoad = 0.08;
  private lastDecel = 0;
  private lastRevLimit = 0;
  private lastOutputGain = 0;
  private lastCategory: BikeEngineCategory = 'bagger';

  unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
      } catch {
        return;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    if (this.initialized) {
      if (!this.workletReady && !this.workletLoading) {
        this.loadWorkletBackend();
      }
      return;
    }
    this.initialized = true;

    const ctx = this.ctx;
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -12;
    compressor.knee.value = 12;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.09;

    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : MASTER_LEVEL;

    compressor.connect(master);
    master.connect(ctx.destination);
    this.compressor = compressor;
    this.masterGain = master;

    if (typeof ctx.createMediaStreamDestination === 'function') {
      try {
        const dest = ctx.createMediaStreamDestination();
        master.connect(dest);
        this.clipDest = dest;
      } catch {
        this.clipDest = null;
      }
    }

    const engineBus = ctx.createGain();
    engineBus.gain.value = 0.0001;
    engineBus.connect(compressor);
    this.engineBus = engineBus;

    // Shared 2s white noise buffer for tire screech & fallback decel pops
    const sampleRate = ctx.sampleRate;
    const bufLen = sampleRate * 2;
    const noiseBuf = ctx.createBuffer(1, bufLen, sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuf = noiseBuf;

    // --- Synchronous Fallback Dual-Loop V-Twin Graph ---
    const defaultProfile = getBikeEngineProfile('bagger');
    const loadSamples = renderVTwinCycleLoop(sampleRate, defaultProfile, 'load', 16);
    const decelSamples = renderVTwinCycleLoop(sampleRate, defaultProfile, 'decel', 16);

    const loadBuf = ctx.createBuffer(1, loadSamples.length, sampleRate);
    loadBuf.copyToChannel(new Float32Array(loadSamples), 0);
    const decelBuf = ctx.createBuffer(1, decelSamples.length, sampleRate);
    decelBuf.copyToChannel(new Float32Array(decelSamples), 0);

    const fbLoadSrc = ctx.createBufferSource();
    fbLoadSrc.buffer = loadBuf;
    fbLoadSrc.loop = true;
    fbLoadSrc.playbackRate.value = defaultProfile.idleRpm / FALLBACK_REF_RPM;

    const fbDecelSrc = ctx.createBufferSource();
    fbDecelSrc.buffer = decelBuf;
    fbDecelSrc.loop = true;
    fbDecelSrc.playbackRate.value = defaultProfile.idleRpm / FALLBACK_REF_RPM;

    const fbLoadGain = ctx.createGain();
    fbLoadGain.gain.value = 0.55;
    const fbDecelGain = ctx.createGain();
    fbDecelGain.gain.value = 0.0;

    const fbShaper = ctx.createWaveShaper();
    fbShaper.curve = buildAsymmetricCurve(1024);
    fbShaper.oversample = '2x';

    const fbHpf = ctx.createBiquadFilter();
    fbHpf.type = 'highpass';
    fbHpf.frequency.value = 38;
    fbHpf.Q.value = 0.75;

    const fbBoom = ctx.createBiquadFilter();
    fbBoom.type = 'peaking';
    fbBoom.frequency.value = 130;
    fbBoom.Q.value = 1.0;
    fbBoom.gain.value = 2.8;

    const fbBark = ctx.createBiquadFilter();
    fbBark.type = 'peaking';
    fbBark.frequency.value = 420;
    fbBark.Q.value = 1.25;
    fbBark.gain.value = 2.5;

    const fbSnarl = ctx.createBiquadFilter();
    fbSnarl.type = 'peaking';
    fbSnarl.frequency.value = 1280;
    fbSnarl.Q.value = 1.35;
    fbSnarl.gain.value = 1.0;

    const fbLpf = ctx.createBiquadFilter();
    fbLpf.type = 'lowpass';
    fbLpf.frequency.value = 1350;
    fbLpf.Q.value = 0.72;

    const fallbackGain = ctx.createGain();
    fallbackGain.gain.value = 1.0;

    fbLoadSrc.connect(fbLoadGain);
    fbDecelSrc.connect(fbDecelGain);
    fbLoadGain.connect(fbShaper);
    fbDecelGain.connect(fbShaper);
    fbShaper.connect(fbHpf);
    fbHpf.connect(fbBoom);
    fbBoom.connect(fbBark);
    fbBark.connect(fbSnarl);
    fbSnarl.connect(fbLpf);
    fbLpf.connect(fallbackGain);
    fallbackGain.connect(engineBus);

    fbLoadSrc.start();
    fbDecelSrc.start();

    this.fallbackGain = fallbackGain;
    this.fbLoadSrc = fbLoadSrc;
    this.fbDecelSrc = fbDecelSrc;
    this.fbLoadGain = fbLoadGain;
    this.fbDecelGain = fbDecelGain;
    this.fbHpf = fbHpf;
    this.fbBoom = fbBoom;
    this.fbBark = fbBark;
    this.fbSnarl = fbSnarl;
    this.fbLpf = fbLpf;

    // --- Tire Screech / Dirt Roost Noise ---
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;
    noiseSrc.loop = true;

    const tireFilter = ctx.createBiquadFilter();
    tireFilter.type = 'bandpass';
    tireFilter.frequency.value = 1480;
    tireFilter.Q.value = 3.6;

    const tireGain = ctx.createGain();
    tireGain.gain.value = 0.0001;

    noiseSrc.connect(tireFilter);
    tireFilter.connect(tireGain);
    tireGain.connect(compressor);
    noiseSrc.start();

    this.tireFilter = tireFilter;
    this.tireGain = tireGain;

    // Asynchronously upgrade to the sample-accurate AudioWorklet processor
    this.loadWorkletBackend();
  }

  private loadWorkletBackend(): void {
    const ctx = this.ctx;
    const engineBus = this.engineBus;
    if (
      !ctx ||
      !engineBus ||
      this.workletLoading ||
      this.workletReady ||
      !ctx.audioWorklet ||
      typeof AudioWorkletNode === 'undefined'
    ) {
      return;
    }
    this.workletLoading = true;
    ctx.audioWorklet
      .addModule('/audio/vtwin-worklet.js')
      .then(() => {
        if (!this.ctx || !this.engineBus || this.workletReady) return;
        const node = new AudioWorkletNode(this.ctx, 'vtwin-engine-processor', {
          numberOfInputs: 0,
          numberOfOutputs: 1,
          outputChannelCount: [1],
        });
        const workletGain = this.ctx.createGain();
        workletGain.gain.value = 0.0;
        node.connect(workletGain);
        workletGain.connect(this.engineBus);

        this.workletNode = node;
        this.workletGain = workletGain;
        this.workletReady = true;

        const now = this.ctx.currentTime;
        this.syncWorkletParams(now, getBikeEngineProfile(this.lastCategory));

        workletGain.gain.cancelScheduledValues(now);
        workletGain.gain.setValueAtTime(0.0, now);
        workletGain.gain.linearRampToValueAtTime(1.0, now + 0.05);

        if (this.fallbackGain) {
          this.fallbackGain.gain.cancelScheduledValues(now);
          this.fallbackGain.gain.setValueAtTime(this.fallbackGain.gain.value, now);
          this.fallbackGain.gain.linearRampToValueAtTime(0.0, now + 0.05);
        }
      })
      .catch(() => {
        // Silently stay on the synchronous fallback dual-loop synth
      })
      .finally(() => {
        this.workletLoading = false;
      });
  }

  private setWorkletParam(name: string, value: number, now: number, tc: number): void {
    const param = this.workletNode?.parameters.get(name);
    if (!param) return;
    param.setTargetAtTime(value, now, tc);
  }

  private syncWorkletParams(
    now: number,
    profile: ReturnType<typeof getBikeEngineProfile>,
  ): void {
    if (!this.workletNode) return;
    this.setWorkletParam('rpm', this.currentRpm, now, 0.025);
    this.setWorkletParam('load', this.lastLoad, now, 0.025);
    this.setWorkletParam('decel', this.lastDecel, now, 0.03);
    this.setWorkletParam('throttleCrack', this.throttleCrack, now, 0.015);
    this.setWorkletParam('decelEntry', this.decelEntry, now, 0.04);
    this.setWorkletParam('revLimit', this.lastRevLimit, now, 0.015);
    this.setWorkletParam('pipeScale', profile.pipeScale, now, 0.08);
    this.setWorkletParam('raspyEdge', profile.raspyEdge, now, 0.08);
    this.setWorkletParam('decelBurble', profile.decelBurble, now, 0.08);
    this.setWorkletParam('vAngleFrac', profile.vAngleFrac, now, 0.08);
    this.setWorkletParam('cyl2Gain', profile.cyl2Gain, now, 0.08);
    this.setWorkletParam('outputGain', this.lastOutputGain, now, 0.03);
  }

  private triggerShiftPop(intensity: number): void {
    if (this.workletReady && this.workletNode) {
      this.workletNode.port.postMessage({ type: 'shiftPop', intensity });
      return;
    }
    this.scheduleFallbackPop(intensity);
  }

  private scheduleFallbackPop(intensity: number): void {
    const ctx = this.ctx;
    const engineBus = this.engineBus;
    const noiseBuf = this.noiseBuf;
    if (!ctx || !engineBus || !noiseBuf || this.muted) return;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 260 + Math.random() * 980;
    bp.Q.value = 1.4;

    const g = ctx.createGain();
    const peak = clamp(0.18 + intensity * 0.24, 0.12, 0.45);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);

    src.connect(bp);
    bp.connect(g);
    g.connect(engineBus);

    const offset = Math.random() * Math.max(0.1, noiseBuf.duration - 0.12);
    src.start(now, offset, 0.095);
    src.stop(now + 0.1);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : MASTER_LEVEL, this.ctx.currentTime, 0.03);
    }
  }

  getClipAudioStream(): MediaStream | null {
    if (!this.clipDest) return null;
    return this.clipDest.stream;
  }

  updateFrame(p: StuntAudioFrameInput): void {
    if (!this.ctx || !this.initialized || !this.engineBus || !this.tireGain) return;
    const now = this.ctx.currentTime;
    const muted = p.muted || this.muted;
    this.masterGain?.gain.setTargetAtTime(muted ? 0 : MASTER_LEVEL, now, 0.04);

    if (p.bailed || muted) {
      this.lastOutputGain = 0;
      this.engineBus.gain.setTargetAtTime(0.0001, now, 0.06);
      this.tireGain.gain.setTargetAtTime(0.0001, now, 0.05);
      this.setWorkletParam('outputGain', 0, now, 0.04);
      return;
    }

    const category: BikeEngineCategory = p.bikeCategory ?? 'bagger';
    this.lastCategory = category;
    const profile = getBikeEngineProfile(category);
    const dt = clamp(p.dt ?? 1 / 60, 0.004, 0.05);
    this.simTime += dt;

    const brake = clamp(p.brake ?? 0, 0, 1);
    const revClutch = clamp(p.revClutch ?? 0, 0, 1);
    const effectiveThrottle = revClutch > 0.05 ? revClutch : clamp(p.throttle, 0, 1);
    const maxMph = Math.max(45, p.maxSpeedMph ?? 115);
    const speedNorm = clamp(p.speedMph / maxMph, 0, 1.15);

    this.shiftCooldown = Math.max(0, this.shiftCooldown - dt);
    this.shiftCutTimer = Math.max(0, this.shiftCutTimer - dt);
    this.downshiftBlipTimer = Math.max(0, this.downshiftBlipTimer - dt);
    this.fallbackPopCooldown = Math.max(0, this.fallbackPopCooldown - dt);

    const idleRpm = profile.idleRpm;
    const redlineRpm = profile.redlineRpm;
    const rpmSpan = redlineRpm - idleRpm;

    let targetRpm = idleRpm;
    let loadTarget = 0.08;

    if (revClutch > 0.05) {
      // Countdown grid free-rev
      this.gear = 1;
      targetRpm = idleRpm + revClutch * rpmSpan * 0.96;
      loadTarget = 0.65 + revClutch * 0.35;
    } else if (p.isDonut) {
      // Burnout / donut pit redline surge
      this.gear = Math.min(this.gear, 2);
      targetRpm = idleRpm + rpmSpan * (0.78 + effectiveThrottle * 0.22);
      loadTarget = 0.72 + effectiveThrottle * 0.28;
    } else if (p.airborne) {
      // Unloaded rear wheel in the air
      if (effectiveThrottle > 0.1) {
        targetRpm = Math.min(redlineRpm * 1.01, this.currentRpm + (effectiveThrottle * 5800 * dt) / profile.flywheelInertia);
        loadTarget = 0.42 + effectiveThrottle * 0.36;
      } else {
        targetRpm = Math.max(idleRpm, this.currentRpm - (3200 * dt) / profile.flywheelInertia);
        loadTarget = 0;
      }
    } else {
      // Normal / Wheelie / Drift / Launch coupled to 5-speed transmission
      const gearSpan = GEAR_TOP_NORM[this.gear - 1];
      const wheelRpm = idleRpm + clamp(speedNorm / gearSpan, 0, 1.08) * rpmSpan;

      // Automatic 5-speed upshift & downshift
      if (
        this.gear < 5 &&
        wheelRpm > profile.shiftUpRpm &&
        effectiveThrottle > 0.35 &&
        this.shiftCooldown <= 0
      ) {
        this.gear += 1;
        this.shiftCooldown = 0.28;
        this.shiftCutTimer = 0.075;
        this.triggerShiftPop(0.72);
      } else if (
        this.gear > 1 &&
        wheelRpm < profile.shiftDownRpm * (brake > 0.15 ? 1.16 : 1.0) &&
        this.shiftCooldown <= 0
      ) {
        this.gear -= 1;
        this.shiftCooldown = 0.26;
        this.downshiftBlipTimer = 0.09;
        this.triggerShiftPop(0.62);
      }

      const activeSpan = GEAR_TOP_NORM[this.gear - 1];
      const coupledRpm = idleRpm + clamp(speedNorm / activeSpan, 0, 1.08) * rpmSpan;
      const slipAdd =
        (p.isDrifting ? 850 : 0) +
        (p.hardLaunch ? 1150 : 0) +
        (p.isWheelie ? 420 * effectiveThrottle : 0) +
        (this.downshiftBlipTimer > 0 ? 520 : 0);

      targetRpm = Math.min(redlineRpm * 1.01, coupledRpm + slipAdd);

      // Organic idle potato-potato wander when stopped at idle
      if (p.speedMph < 1.5 && effectiveThrottle < 0.05) {
        targetRpm =
          idleRpm + Math.sin(this.simTime * 8.1) * 18 + Math.sin(this.simTime * 17.7) * 11;
        loadTarget = 0.08;
      } else if (effectiveThrottle >= 0.12) {
        loadTarget = clamp(0.28 + effectiveThrottle * 0.72 + (p.isWheelie ? 0.08 : 0), 0, 1);
      } else {
        loadTarget = 0;
      }
    }

    // Flywheel RPM inertia smoothing (snappy pull-up, heavy V-twin dyno coast-down)
    const prevRpm = this.currentRpm;
    const rising = targetRpm > this.currentRpm;
    const rate = rising
      ? (revClutch > 0.05 || p.airborne ? 14.0 : 11.5) / profile.flywheelInertia
      : (2.8 + brake * 2.4) / profile.flywheelInertia;
    const rpmAlpha = 1 - Math.exp(-rate * dt);
    this.currentRpm = clamp(
      this.currentRpm + (targetRpm - this.currentRpm) * rpmAlpha,
      Math.min(680, idleRpm * 0.85),
      redlineRpm * 1.02,
    );
    const rpmRate = (this.currentRpm - prevRpm) / dt;

    // Throttle crack & decel entry transient detectors
    const throttleDelta = (effectiveThrottle - this.prevThrottle) / dt;
    if (throttleDelta > 1.8) {
      this.throttleCrack = Math.min(1, this.throttleCrack + 0.85);
    } else {
      this.throttleCrack *= Math.exp(-dt * 6.5);
    }

    if (
      this.prevThrottle > 0.4 &&
      effectiveThrottle < 0.12 &&
      this.currentRpm > idleRpm + 1100
    ) {
      this.decelEntry = 1.0;
    } else {
      this.decelEntry *= Math.exp(-dt * 1.3);
    }
    this.prevThrottle = effectiveThrottle;

    if (this.shiftCutTimer > 0) {
      loadTarget = 0.05;
    } else if (this.downshiftBlipTimer > 0) {
      loadTarget = Math.max(loadTarget, 0.42);
    }

    let decelTarget = 0;
    if (effectiveThrottle < 0.12 && this.currentRpm > idleRpm + 380) {
      decelTarget = clamp(
        ((this.currentRpm - idleRpm - 300) / rpmSpan) * 1.15 +
          brake * 0.25 +
          (rpmRate < -180 ? 0.2 : 0),
        0,
        1,
      );
    }

    const revLimitTarget =
      effectiveThrottle > 0.35 && this.currentRpm >= redlineRpm * 0.965
        ? clamp((this.currentRpm - redlineRpm * 0.955) / (redlineRpm * 0.045), 0, 1)
        : 0;

    this.lastLoad = loadTarget;
    this.lastDecel = decelTarget;
    this.lastRevLimit = revLimitTarget;
    this.lastOutputGain = 1.0;

    const engBusLevel = p.airborne ? 0.72 : 0.92;
    this.engineBus.gain.setTargetAtTime(engBusLevel, now, 0.04);

    if (this.workletReady && this.workletNode) {
      this.syncWorkletParams(now, profile);
    } else {
      this.updateFallbackBackend(now, profile, decelTarget, loadTarget);
    }

    // Tire screech on asphalt/tarmac or gravel roost on dirt
    const isSkid = !p.airborne && (p.isDrifting || p.isDonut || p.hardLaunch);
    const isDirt = p.surfaceKind === 'dirt';
    const tireSpeedNorm = clamp(p.speedMph / 120, 0, 1);
    this.tireFilter?.frequency.setTargetAtTime(
      isDirt ? 520 : 1480 + tireSpeedNorm * 340,
      now,
      0.05,
    );
    if (this.tireFilter) {
      this.tireFilter.Q.setTargetAtTime(isDirt ? 1.4 : 3.8, now, 0.05);
    }
    const targetTire = isSkid ? (p.isDonut ? 0.22 : p.isDrifting ? 0.17 : 0.11) : 0.0001;
    this.tireGain.gain.setTargetAtTime(targetTire, now, 0.045);
  }

  private updateFallbackBackend(
    now: number,
    profile: ReturnType<typeof getBikeEngineProfile>,
    decel: number,
    load: number,
  ): void {
    const rate = clamp(this.currentRpm / FALLBACK_REF_RPM, 0.42, 4.4);
    this.fbLoadSrc?.playbackRate.setTargetAtTime(rate, now, 0.03);
    this.fbDecelSrc?.playbackRate.setTargetAtTime(rate, now, 0.03);

    const loadMix = clamp(0.32 + load * 0.68 - decel * 0.55, 0.05, 1.0);
    const decelMix = clamp(decel * 0.92, 0.0, 0.95);
    this.fbLoadGain?.gain.setTargetAtTime(loadMix, now, 0.035);
    this.fbDecelGain?.gain.setTargetAtTime(decelMix, now, 0.035);

    const rpmNorm = clamp((this.currentRpm - 800) / 5200, 0, 1);
    this.fbHpf?.frequency.setTargetAtTime(38 + 24 * decel, now, 0.04);
    this.fbBoom?.frequency.setTargetAtTime(130 * profile.pipeScale, now, 0.06);
    this.fbBoom?.gain.setTargetAtTime(2.8 + 1.2 * load - 3.0 * decel, now, 0.04);
    this.fbBark?.frequency.setTargetAtTime(420 * profile.pipeScale, now, 0.06);
    this.fbBark?.gain.setTargetAtTime(2.5 + 3.2 * load + 4.8 * decel, now, 0.04);
    this.fbSnarl?.frequency.setTargetAtTime(1280 * profile.pipeScale, now, 0.06);
    this.fbSnarl?.gain.setTargetAtTime(
      1.0 + 4.2 * load * (0.5 + 0.5 * rpmNorm) + 4.5 * decel,
      now,
      0.04,
    );
    const lpfFreq = clamp(
      (1350 +
        1700 * load +
        2600 * rpmNorm * Math.max(load, decel * 0.92) +
        900 * this.throttleCrack +
        1150 * decel) *
        profile.pipeScale,
      1050,
      6500,
    );
    this.fbLpf?.frequency.setTargetAtTime(lpfFreq, now, 0.04);

    // Lightweight stochastic decel burble/pop bursts on fallback backend
    if (
      decel > 0.25 &&
      this.currentRpm > profile.idleRpm + 750 &&
      this.fallbackPopCooldown <= 0
    ) {
      const chance = decel * profile.decelBurble * (0.08 + 0.14 * this.decelEntry);
      if (Math.random() < chance * 0.35) {
        this.scheduleFallbackPop(0.55 + this.decelEntry * 0.5);
        this.fallbackPopCooldown = 0.09 + Math.random() * 0.16;
      } else {
        this.fallbackPopCooldown = 0.05;
      }
    }
  }

  playLandingThud(intensity = 0.7): void {
    if (!this.ctx || !this.compressor || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.18);
    g.gain.setValueAtTime(Math.min(0.45, 0.18 + intensity * 0.25), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(g);
    g.connect(this.compressor);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  playBailCrash(): void {
    if (!this.ctx || !this.compressor || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.36);
    g.gain.setValueAtTime(0.35, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(g);
    g.connect(this.compressor);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  playRaceBeep(isGo: boolean): void {
    if (!this.ctx || !this.compressor || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = isGo ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(isGo ? 880 : 440, now);
    const dur = isGo ? 0.38 : 0.16;
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g);
    g.connect(this.compressor);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  playComboChime(): void {
    if (!this.ctx || !this.compressor || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.compressor) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.07;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(g);
      g.connect(this.compressor);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  stopAll(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.lastOutputGain = 0;
    this.engineBus?.gain.setTargetAtTime(0.0001, now, 0.04);
    this.tireGain?.gain.setTargetAtTime(0.0001, now, 0.04);
    this.setWorkletParam('outputGain', 0, now, 0.04);
  }
}

export const stuntAudio = new StuntAudioEngine();
