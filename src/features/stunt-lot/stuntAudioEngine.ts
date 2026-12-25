/**
 * Procedural Web Audio synthesizer for Hard R Cycles riding arenas:
 * - Lopey V-twin engine rumble (detuned saw + triangle + sub sine, LFO chop)
 * - Surface-aware tire screech / dirt roost noise
 * - One-shot landing thud, wipeout crash, race countdown beeps, combo chime
 * - Live MediaStreamAudioDestinationNode for mixing game audio into social clips
 */

export interface StuntAudioFrameInput {
  speedMph: number;
  throttle: number;
  isWheelie: boolean;
  isDrifting: boolean;
  isDonut: boolean;
  hardLaunch: boolean;
  airborne: boolean;
  bailed: boolean;
  surfaceKind: 'asphalt' | 'dirt' | 'gp_tarmac';
  muted: boolean;
}

class StuntAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private clipDest: MediaStreamAudioDestinationNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private oscMain: OscillatorNode | null = null;
  private oscHarm: OscillatorNode | null = null;
  private oscSub: OscillatorNode | null = null;
  private lopeOsc: OscillatorNode | null = null;
  private lopeDepth: GainNode | null = null;
  private tireGain: GainNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;
  private muted = false;
  private initialized = false;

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
    if (this.initialized) return;
    this.initialized = true;

    const ctx = this.ctx;
    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : 0.42;
    master.connect(ctx.destination);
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

    // --- V-Twin Engine Synth ---
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 260;
    engineFilter.Q.value = 2.6;

    const engineGain = ctx.createGain();
    engineGain.gain.value = 0.0001;

    const lopeGainNode = ctx.createGain();
    lopeGainNode.gain.value = 0.65;

    const lopeOsc = ctx.createOscillator();
    lopeOsc.type = 'sine';
    lopeOsc.frequency.value = 8.5;
    const lopeDepth = ctx.createGain();
    lopeDepth.gain.value = 0.28;
    lopeOsc.connect(lopeDepth);
    lopeDepth.connect(lopeGainNode.gain);

    const oscMain = ctx.createOscillator();
    oscMain.type = 'sawtooth';
    oscMain.frequency.value = 46;

    const oscHarm = ctx.createOscillator();
    oscHarm.type = 'triangle';
    oscHarm.frequency.value = 92.4;

    const oscSub = ctx.createOscillator();
    oscSub.type = 'sine';
    oscSub.frequency.value = 23;

    const harmGain = ctx.createGain();
    harmGain.gain.value = 0.36;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.55;

    oscMain.connect(lopeGainNode);
    oscHarm.connect(harmGain);
    harmGain.connect(lopeGainNode);
    oscSub.connect(subGain);
    subGain.connect(lopeGainNode);
    lopeGainNode.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(master);

    oscMain.start();
    oscHarm.start();
    oscSub.start();
    lopeOsc.start();

    this.engineFilter = engineFilter;
    this.engineGain = engineGain;
    this.oscMain = oscMain;
    this.oscHarm = oscHarm;
    this.oscSub = oscSub;
    this.lopeOsc = lopeOsc;
    this.lopeDepth = lopeDepth;

    // --- Tire Screech / Dirt Roost Noise ---
    const sampleRate = ctx.sampleRate;
    const bufLen = sampleRate * 2;
    const noiseBuf = ctx.createBuffer(1, bufLen, sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = Math.random() * 2 - 1;
    }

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
    tireGain.connect(master);
    noiseSrc.start();

    this.tireFilter = tireFilter;
    this.tireGain = tireGain;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, this.ctx.currentTime, 0.03);
    }
  }

  getClipAudioStream(): MediaStream | null {
    if (!this.clipDest) return null;
    return this.clipDest.stream;
  }

  updateFrame(p: StuntAudioFrameInput): void {
    if (!this.ctx || !this.initialized || !this.engineGain || !this.tireGain) return;
    const now = this.ctx.currentTime;
    const muted = p.muted || this.muted;
    this.masterGain?.gain.setTargetAtTime(muted ? 0 : 0.42, now, 0.04);

    if (p.bailed || muted) {
      this.engineGain.gain.setTargetAtTime(0.0001, now, 0.06);
      this.tireGain.gain.setTargetAtTime(0.0001, now, 0.05);
      return;
    }

    const speedNorm = Math.min(1, p.speedMph / 120);
    const rpmLoad = Math.min(
      1.25,
      speedNorm * 0.92 + p.throttle * 0.34 + (p.isWheelie ? 0.14 : 0) + (p.isDonut ? 0.32 : 0),
    );
    const baseFreq = 42 + rpmLoad * 88;
    this.oscMain?.frequency.setTargetAtTime(baseFreq, now, 0.05);
    this.oscHarm?.frequency.setTargetAtTime(baseFreq * 2.01, now, 0.05);
    this.oscSub?.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.05);
    this.lopeOsc?.frequency.setTargetAtTime(7.5 + rpmLoad * 12, now, 0.06);
    this.lopeDepth?.gain.setTargetAtTime(p.throttle > 0.1 ? 0.16 : 0.32, now, 0.06);
    this.engineFilter?.frequency.setTargetAtTime(220 + rpmLoad * 980, now, 0.05);

    const engLevel = p.airborne ? 0.14 : 0.11 + p.throttle * 0.11 + speedNorm * 0.06;
    this.engineGain.gain.setTargetAtTime(engLevel, now, 0.045);

    // Tire screech on asphalt/tarmac or gravel roost on dirt
    const isSkid = !p.airborne && (p.isDrifting || p.isDonut || p.hardLaunch);
    const isDirt = p.surfaceKind === 'dirt';
    this.tireFilter?.frequency.setTargetAtTime(isDirt ? 520 : 1480 + speedNorm * 340, now, 0.05);
    if (this.tireFilter) {
      this.tireFilter.Q.setTargetAtTime(isDirt ? 1.4 : 3.8, now, 0.05);
    }
    const targetTire = isSkid ? (p.isDonut ? 0.24 : p.isDrifting ? 0.19 : 0.12) : 0.0001;
    this.tireGain.gain.setTargetAtTime(targetTire, now, 0.045);
  }

  playLandingThud(intensity = 0.7): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.18);
    g.gain.setValueAtTime(Math.min(0.45, 0.18 + intensity * 0.25), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  playBailCrash(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.36);
    g.gain.setValueAtTime(0.35, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  playRaceBeep(isGo: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = isGo ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(isGo ? 880 : 440, now);
    const dur = isGo ? 0.38 : 0.16;
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  playComboChime(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.07;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  stopAll(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.engineGain?.gain.setTargetAtTime(0.0001, now, 0.04);
    this.tireGain?.gain.setTargetAtTime(0.0001, now, 0.04);
  }
}

export const stuntAudio = new StuntAudioEngine();
