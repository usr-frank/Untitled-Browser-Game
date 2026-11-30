/** Small WebAudio kit. Synthesized on purpose so the slice stays asset-light. */
export class AudioBus {
  private ctx: AudioContext | null = null;
  private noise: AudioBuffer | null = null;
  private droneStarted = false;

  unlock(): void {
    const AC = window.AudioContext;
    if (!this.ctx) {
      this.ctx = new AC();
      const count = Math.floor(this.ctx.sampleRate * 0.35);
      const buffer = this.ctx.createBuffer(1, count, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      this.noise = buffer;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    if (!this.droneStarted) this.startDrone();
  }

  private startDrone(): void {
    if (!this.ctx) return;
    this.droneStarted = true;
    const ctx = this.ctx;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    const gain = ctx.createGain();
    gain.gain.value = 0.018;
    filter.connect(gain);
    gain.connect(ctx.destination);
    for (const freq of [98, 147, 196]) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      osc.connect(filter);
      osc.start();
    }
  }

  private tone(freq: number, dur: number, type: OscillatorType, gainValue: number, endFreq = freq): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const t = ctx.currentTime;
    const detune = 0.95 + Math.random() * 0.1;
    osc.type = type;
    osc.frequency.setValueAtTime(freq * detune, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq * detune), t + dur);
    gain.gain.setValueAtTime(gainValue, t);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private burst(freq: number, dur: number, gainValue: number): void {
    if (!this.ctx || !this.noise) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = 0.7;
    const gain = ctx.createGain();
    const t = ctx.currentTime;
    gain.gain.setValueAtTime(gainValue, t);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  swing(): void {
    this.burst(900, 0.09, 0.08);
    this.tone(220, 0.07, 'triangle', 0.04, 140);
  }

  hit(heavy: boolean): void {
    this.tone(heavy ? 140 : 210, heavy ? 0.14 : 0.08, 'square', heavy ? 0.07 : 0.045, heavy ? 70 : 120);
    this.burst(heavy ? 300 : 500, 0.08, 0.06);
  }

  hurt(): void {
    this.tone(320, 0.18, 'sawtooth', 0.05, 90);
  }

  dodge(): void {
    this.burst(700, 0.12, 0.05);
  }

  crystal(): void {
    this.tone(523, 0.12, 'sine', 0.05, 523);
    this.tone(659, 0.18, 'sine', 0.04, 784);
  }

  gate(): void {
    this.tone(130, 0.4, 'sine', 0.06, 90);
    this.tone(392, 0.3, 'triangle', 0.04, 523);
  }

  die(): void {
    this.tone(220, 0.5, 'sine', 0.07, 55);
  }

  roar(): void {
    this.tone(70, 0.55, 'sawtooth', 0.06, 40);
    this.burst(180, 0.3, 0.05);
  }

  win(): void {
    this.tone(392, 0.16, 'sine', 0.05);
    this.tone(523, 0.2, 'sine', 0.05);
    this.tone(659, 0.34, 'sine', 0.05);
  }

  telegraph(slam: boolean): void {
    this.tone(slam ? 180 : 440, slam ? 0.28 : 0.12, 'triangle', 0.035, slam ? 90 : 220);
  }
}
