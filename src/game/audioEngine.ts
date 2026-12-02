/**
 * Procedural Web Audio API Sound Engine for SHATTER RUSH 3D.
 * Zero external audio files — all turbine hums, glass shatters, wood splinters,
 * explosive shockwaves, metallic impacts, and turbo whooshes are synthesized in real time.
 */
export class ProceduralAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Continuous rolling / turbine hum nodes
  private turbineOsc: OscillatorNode | null = null;
  private subOsc: OscillatorNode | null = null;
  private rollNoise: AudioBufferSourceNode | null = null;
  private turbineGain: GainNode | null = null;
  private rollFilter: BiquadFilterNode | null = null;
  private rollGain: GainNode | null = null;

  private enabled = true;
  private initialized = false;

  constructor(initialEnabled: boolean) {
    this.enabled = initialEnabled;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.enabled ? 0.55 : 0;
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer(2.0);
      this.initContinuousHum();
      this.initialized = true;
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(enabled ? 0.55 : 0, this.ctx.currentTime, 0.04);
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  private createNoiseBuffer(durationSec: number): AudioBuffer {
    const ctx = this.ctx!;
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private initContinuousHum(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;

    const now = this.ctx.currentTime;

    // Electric turbine whine
    this.turbineOsc = this.ctx.createOscillator();
    this.turbineOsc.type = 'triangle';
    this.turbineOsc.frequency.setValueAtTime(70, now);

    // Metallic sub-harmonic body
    this.subOsc = this.ctx.createOscillator();
    this.subOsc.type = 'sine';
    this.subOsc.frequency.setValueAtTime(42, now);

    const turbineFilter = this.ctx.createBiquadFilter();
    turbineFilter.type = 'lowpass';
    turbineFilter.frequency.setValueAtTime(520, now);

    this.turbineGain = this.ctx.createGain();
    this.turbineGain.gain.setValueAtTime(0.0001, now);

    this.turbineOsc.connect(turbineFilter);
    this.subOsc.connect(turbineFilter);
    turbineFilter.connect(this.turbineGain);
    this.turbineGain.connect(this.masterGain);

    this.turbineOsc.start(now);
    this.subOsc.start(now);

    // Filtered metallic tire/sphere rolling rumble
    this.rollNoise = this.ctx.createBufferSource();
    this.rollNoise.buffer = this.noiseBuffer;
    this.rollNoise.loop = true;

    this.rollFilter = this.ctx.createBiquadFilter();
    this.rollFilter.type = 'bandpass';
    this.rollFilter.frequency.setValueAtTime(140, now);
    this.rollFilter.Q.setValueAtTime(1.8, now);

    this.rollGain = this.ctx.createGain();
    this.rollGain.gain.setValueAtTime(0.0001, now);

    this.rollNoise.connect(this.rollFilter);
    this.rollFilter.connect(this.rollGain);
    this.rollGain.connect(this.masterGain);
    this.rollNoise.start(now);
  }

  public updateMotion(speedKmh: number, isBoosting: boolean, isAirborne: boolean, isPlaying: boolean): void {
    if (!this.initialized || !this.ctx || !this.turbineOsc || !this.subOsc || !this.turbineGain || !this.rollFilter || !this.rollGain) {
      return;
    }

    const now = this.ctx.currentTime;
    if (!isPlaying || !this.enabled) {
      this.turbineGain.gain.setTargetAtTime(0.0001, now, 0.08);
      this.rollGain.gain.setTargetAtTime(0.0001, now, 0.08);
      return;
    }

    const norm = Math.min(Math.max(speedKmh / 300, 0), 1.2);
    const targetTurbineFreq = 68 + norm * 285 + (isBoosting ? 110 : 0);
    const targetSubFreq = 38 + norm * 92;
    const targetTurbineGain = 0.025 + norm * 0.11 + (isBoosting ? 0.065 : 0);

    const targetRollFreq = 110 + norm * 520;
    const targetRollGain = isAirborne ? 0.005 : 0.02 + norm * 0.14;

    this.turbineOsc.frequency.setTargetAtTime(targetTurbineFreq, now, 0.05);
    this.subOsc.frequency.setTargetAtTime(targetSubFreq, now, 0.05);
    this.turbineGain.gain.setTargetAtTime(targetTurbineGain, now, 0.06);

    this.rollFilter.frequency.setTargetAtTime(targetRollFreq, now, 0.05);
    this.rollGain.gain.setTargetAtTime(targetRollGain, now, 0.05);
  }

  public playGlassShatter(intensity = 1.0): void {
    if (!this.enabled || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // 1. Crisp high-pass impact crack
    const crack = this.ctx.createBufferSource();
    crack.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(2400, now);
    const crackGain = this.ctx.createGain();
    crackGain.gain.setValueAtTime(0.55 * intensity, now);
    crackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    crack.connect(hp);
    hp.connect(crackGain);
    crackGain.connect(this.masterGain);
    crack.start(now);
    crack.stop(now + 0.26);

    // 2. Low kinetic punch
    const punch = this.ctx.createOscillator();
    punch.type = 'sine';
    punch.frequency.setValueAtTime(160, now);
    punch.frequency.exponentialRampToValueAtTime(44, now + 0.14);
    const punchGain = this.ctx.createGain();
    punchGain.gain.setValueAtTime(0.4 * intensity, now);
    punchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    punch.connect(punchGain);
    punchGain.connect(this.masterGain);
    punch.start(now);
    punch.stop(now + 0.18);

    // 3. Cascade of glittering crystalline shards
    const shardCount = 9;
    for (let i = 0; i < shardCount; i++) {
      const delay = Math.random() * 0.11;
      const osc = this.ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      const baseFreq = 2600 + Math.random() * 4400;
      osc.frequency.setValueAtTime(baseFreq, now + delay);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * (0.85 + Math.random() * 0.25), now + delay + 0.18);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, now + delay);
      g.gain.linearRampToValueAtTime((0.08 + Math.random() * 0.08) * intensity, now + delay + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0008, now + delay + 0.14 + Math.random() * 0.16);

      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now + delay);
      osc.stop(now + delay + 0.34);
    }
  }

  public playWoodSplinter(): void {
    if (!this.enabled || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    for (let i = 0; i < 4; i++) {
      const t = now + i * 0.025 + Math.random() * 0.015;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(420 + Math.random() * 780, t);
      bp.Q.setValueAtTime(2.6, t);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.42, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);

      src.connect(bp);
      bp.connect(g);
      g.connect(this.masterGain);
      src.start(t);
      src.stop(t + 0.16);
    }

    const thump = this.ctx.createOscillator();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(145, now);
    thump.frequency.exponentialRampToValueAtTime(48, now + 0.12);
    const tg = this.ctx.createGain();
    tg.gain.setValueAtTime(0.36, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    thump.connect(tg);
    tg.connect(this.masterGain);
    thump.start(now);
    thump.stop(now + 0.15);
  }

  public playExplosion(): void {
    if (!this.enabled || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // Deep sub shockwave
    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(115, now);
    sub.frequency.exponentialRampToValueAtTime(26, now + 0.55);
    const subG = this.ctx.createGain();
    subG.gain.setValueAtTime(0.75, now);
    subG.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
    sub.connect(subG);
    subG.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.65);

    // Roaring lowpass blast noise
    const blast = this.ctx.createBufferSource();
    blast.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1600, now);
    lp.frequency.exponentialRampToValueAtTime(160, now + 0.65);
    const blastG = this.ctx.createGain();
    blastG.gain.setValueAtTime(0.7, now);
    blastG.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
    blast.connect(lp);
    lp.connect(blastG);
    blastG.connect(this.masterGain);
    blast.start(now);
    blast.stop(now + 0.75);
  }

  public playMetalImpact(heavy = false): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const freqs = heavy ? [185, 293, 467, 712] : [260, 412, 650];

    freqs.forEach((f, idx) => {
      const osc = this.ctx!.createOscillator();
      osc.type = idx === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.78, now + (heavy ? 0.42 : 0.22));
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime((heavy ? 0.24 : 0.16) / (idx + 1), now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + (heavy ? 0.45 : 0.24));
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(now);
      osc.stop(now + (heavy ? 0.48 : 0.26));
    });
  }

  public playBoostWhoosh(pad = false): void {
    if (!this.enabled || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(pad ? 420 : 280, now);
    bp.frequency.exponentialRampToValueAtTime(pad ? 2600 : 1800, now + 0.34);
    bp.Q.setValueAtTime(1.4, now);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(pad ? 0.42 : 0.28, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.45);

    // Rising synth chord accent
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(pad ? 240 : 190, now);
    osc.frequency.exponentialRampToValueAtTime(pad ? 680 : 480, now + 0.28);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1500, now);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.16, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    osc.connect(lp);
    lp.connect(og);
    og.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.34);
  }

  public playRampLaunch(): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.24);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public playFinishFanfare(): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const t = now + i * 0.085;
      const osc = this.ctx!.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.22, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.68);
    });
  }

  public dispose(): void {
    try {
      this.turbineOsc?.stop();
      this.subOsc?.stop();
      this.rollNoise?.stop();
      this.ctx?.close();
    } catch {
      // Ignore cleanup errors
    }
    this.ctx = null;
    this.initialized = false;
  }
}
