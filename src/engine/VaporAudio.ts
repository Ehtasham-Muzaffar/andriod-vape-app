import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { Capacitor } from '@capacitor/core';

/**
 * VAPORFLOW 3D — 100% Procedural Web Audio API ASMR & Haptics Engine
 * Zero external MP3/WAV files:
 * - Coil crackle & sizzle (filtered brown/pink noise + randomized micro-pops)
 * - Smooth airflow whoosh (bandpass-filtered white noise modulated by wattage & airflow)
 * - O-Ring sub-bass pop (90Hz -> 40Hz pitch envelope)
 * - Post-fire air-purge hiss on button release
 * - Optional Microphone "Blow-to-Disperse" AnalyserNode
 * - Synchronized Android Capacitor Haptics / navigator.vibrate
 */
export class VaporAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  // Continuous firing chain
  private sizzleGain: GainNode | null = null;
  private sizzleFilter: BiquadFilterNode | null = null;
  private airflowGain: GainNode | null = null;
  private airflowFilter: BiquadFilterNode | null = null;
  private cachedWhiteNoise: AudioBuffer | null = null;
  private cachedPinkNoise: AudioBuffer | null = null;

  // Mic blow analyser
  private micStream: MediaStream | null = null;
  private micAnalyser: AnalyserNode | null = null;
  private micData: Uint8Array<ArrayBuffer> | null = null;
  private micEnabled = false;

  private muted = false;
  private isFiring = false;
  private popCooldown = 0;
  private hapticCooldown = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.72;
      this.masterGain.connect(this.ctx.destination);
      this.setupContinuousNodes();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext, type: 'white' | 'pink'): AudioBuffer {
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    if (type === 'white') {
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    } else {
      // Paul Kellet pink/brown-leaning noise for warm ASMR coil sizzle
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
        b6 = white * 0.115926;
      }
    }
    return buffer;
  }

  private setupContinuousNodes(): void {
    if (!this.ctx || !this.masterGain) return;
    const ctx = this.ctx;

    this.cachedPinkNoise = this.createNoiseBuffer(ctx, 'pink');
    this.cachedWhiteNoise = this.createNoiseBuffer(ctx, 'white');

    // 1. Coil Sizzle loop
    const pinkSource = ctx.createBufferSource();
    pinkSource.buffer = this.cachedPinkNoise;
    pinkSource.loop = true;

    this.sizzleFilter = ctx.createBiquadFilter();
    this.sizzleFilter.type = 'bandpass';
    this.sizzleFilter.frequency.value = 2800;
    this.sizzleFilter.Q.value = 1.2;

    this.sizzleGain = ctx.createGain();
    this.sizzleGain.gain.value = 0;

    pinkSource.connect(this.sizzleFilter);
    this.sizzleFilter.connect(this.sizzleGain);
    this.sizzleGain.connect(this.masterGain);
    pinkSource.start();

    // 2. Smooth Airflow Whoosh loop
    const whiteSource = ctx.createBufferSource();
    whiteSource.buffer = this.cachedWhiteNoise;
    whiteSource.loop = true;

    this.airflowFilter = ctx.createBiquadFilter();
    this.airflowFilter.type = 'bandpass';
    this.airflowFilter.frequency.value = 720;
    this.airflowFilter.Q.value = 1.6;

    this.airflowGain = ctx.createGain();
    this.airflowGain.gain.value = 0;

    whiteSource.connect(this.airflowFilter);
    this.airflowFilter.connect(this.airflowGain);
    this.airflowGain.connect(this.masterGain);
    whiteSource.start();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, this.ctx.currentTime, 0.03);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public startFire(): void {
    this.isFiring = true;
    this.ensureContext();
    this.triggerHaptic('light');
  }

  public stopFire(coilHeat: number): void {
    if (!this.isFiring) return;
    this.isFiring = false;
    if (this.ctx && this.sizzleGain && this.airflowGain) {
      const now = this.ctx.currentTime;
      this.sizzleGain.gain.setTargetAtTime(0, now, 0.06);
      this.airflowGain.gain.setTargetAtTime(0, now, 0.08);
    }
    if (coilHeat > 0.12 && !this.muted) {
      this.playPostFireHiss(coilHeat);
    }
  }

  /** Called every frame inside VaporEngine RAF loop */
  public update(dt: number, wattage: number, coilHeat: number, airflowDeg: number): void {
    if (!this.isFiring) return;

    const power = 0.25 + (wattage / 200) * 0.75;
    if (this.ctx && this.sizzleGain && this.airflowGain && this.sizzleFilter && this.airflowFilter) {
      const now = this.ctx.currentTime;
      const sizzleVol = (0.14 + coilHeat * 0.32) * power;
      const airflowVol = (0.08 + (airflowDeg / 65) * 0.22) * (0.4 + power * 0.6);

      this.sizzleGain.gain.setTargetAtTime(sizzleVol, now, 0.04);
      this.sizzleFilter.frequency.setTargetAtTime(2200 + coilHeat * 2400, now, 0.06);

      this.airflowGain.gain.setTargetAtTime(airflowVol, now, 0.05);
      // Tight MTL = higher pitched whistle; wide DTL = deeper airy whoosh
      const airflowFreq = 1350 - ((airflowDeg - 15) / 50) * 780;
      this.airflowFilter.frequency.setTargetAtTime(airflowFreq, now, 0.06);

      // Randomized high-frequency ASMR coil crackle micro-pops (throttled for mobile audio thread)
      this.popCooldown -= dt;
      if (!this.muted && this.popCooldown <= 0 && coilHeat > 0.1) {
        this.playCracklePop(coilHeat * power);
        this.popCooldown = 0.065 + Math.random() * (0.12 - coilHeat * 0.05);
      }
    }

    // Gentle synchronized pulsing haptics (throttled so Capacitor bridge never causes jank)
    this.hapticCooldown -= dt;
    if (this.hapticCooldown <= 0) {
      this.triggerHaptic(coilHeat > 0.7 ? 'medium' : 'light');
      this.hapticCooldown = 0.24;
    }
  }

  private playCracklePop(intensity: number): void {
    if (!this.ctx || !this.masterGain) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const baseFreq = 1600 + Math.random() * 3800;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.014);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(Math.min(0.18, 0.06 + intensity * 0.14), now + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.016);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.018);
  }

  /** Authentic post-fire air-purge hiss using pre-cached noise buffer (zero GC stall) */
  private playPostFireHiss(coilHeat: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.cachedWhiteNoise) return;
    const now = ctx.currentTime;

    const source = ctx.createBufferSource();
    source.buffer = this.cachedWhiteNoise;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(1900, now);
    filter.frequency.exponentialRampToValueAtTime(650, now + 0.32);

    const gain = ctx.createGain();
    const peak = 0.09 + coilHeat * 0.14;
    gain.gain.setValueAtTime(peak, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    source.start(now);
    source.stop(now + 0.36);
  }

  /** Subtle sub-bass O-Ring pop (90Hz -> 40Hz pitch envelope) */
  public playORingPop(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.exponentialRampToValueAtTime(40, now + 0.11);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.32, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.15);
    this.triggerHaptic('medium');
  }

  /** Mechanical tactile click for wattage dial / UI buttons */
  public playDialClick(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1100, now);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.012);

    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.014);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.016);
  }

  public triggerHaptic(style: 'light' | 'medium' = 'light'): void {
    if (Capacitor.isNativePlatform()) {
      void Haptics.impact({
        style: style === 'medium' ? ImpactStyle.Medium : ImpactStyle.Light
      }).catch(() => undefined);
    } else if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(style === 'medium' ? 14 : 7);
      } catch {
        // Ignore browser vibration restrictions
      }
    }
  }

  /** Enable/disable Microphone "Blow-to-Disperse" mode */
  public async toggleMicBlow(enable: boolean): Promise<boolean> {
    if (!enable) {
      this.micEnabled = false;
      if (this.micStream) {
        this.micStream.getTracks().forEach((t) => t.stop());
        this.micStream = null;
      }
      this.micAnalyser = null;
      this.micData = null;
      return false;
    }

    try {
      const ctx = this.ensureContext();
      if (!ctx || !navigator.mediaDevices?.getUserMedia) return false;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false
        }
      });
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.65;
      source.connect(analyser);

      this.micStream = stream;
      this.micAnalyser = analyser;
      this.micData = new Uint8Array(analyser.frequencyBinCount);
      this.micEnabled = true;
      return true;
    } catch {
      this.micEnabled = false;
      return false;
    }
  }

  /** Returns normalized microphone blow intensity 0..1 */
  public sampleMicBlowLevel(): number {
    if (!this.micEnabled || !this.micAnalyser || !this.micData) return 0;
    this.micAnalyser.getByteFrequencyData(this.micData);
    // Blowing into a mic generates strong low-to-mid broadband wind energy
    let sum = 0;
    const bins = Math.min(36, this.micData.length);
    for (let i = 1; i < bins; i++) {
      sum += this.micData[i];
    }
    const avg = sum / (bins * 255);
    return avg > 0.22 ? Math.min(1, (avg - 0.22) * 2.6) : 0;
  }

  public dispose(): void {
    void this.toggleMicBlow(false);
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
