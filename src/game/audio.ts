/** Tiny synthesized garden bed and cues. Unlocks on the first gesture. */
export class AudioBus {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private started = false;

  unlock(): void {
    const AC = window.AudioContext ?? window.webkitAudioContext;
    if (!this.ctx) {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.35;
      this.master.connect(this.ctx.destination);
      const n = Math.floor(this.ctx.sampleRate * 0.25);
      this.noise = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < n; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    if (!this.started) {
      this.started = true;
      this.pad();
    }
  }

  private pad(): void {
    if (!this.ctx || !this.master) return;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.045;
    gain.connect(this.master);
    for (const [freq, type] of [
      [196, 'sine'],
      [247, 'sine'],
      [294, 'triangle'],
    ] as const) {
      const osc = this.ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq;
      const g = this.ctx.createGain();
      g.gain.value = 0.4;
      osc.connect(g);
      g.connect(gain);
      osc.start();
    }
  }

  private tone(freq: number, dur: number, type: OscillatorType, gain: number, slide = 1): void {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    const wobble = freq * (1 + (Math.random() - 0.5) * 0.1);
    osc.frequency.setValueAtTime(wobble, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, wobble * slide), t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private puff(dur: number, gain: number): void {
    if (!this.ctx || !this.master || !this.noise) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 900 + Math.random() * 600;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(t);
    src.stop(t + dur);
  }

  swing(): void {
    this.puff(0.09, 0.12);
    this.tone(620, 0.07, 'triangle', 0.05, 0.6);
  }

  hit(): void {
    this.tone(240, 0.09, 'square', 0.06, 0.5);
    this.tone(520, 0.06, 'triangle', 0.04, 1.4);
  }

  split(): void {
    this.tone(480, 0.1, 'sine', 0.06, 1.6);
    this.tone(720, 0.12, 'sine', 0.04, 1.3);
  }

  hurt(): void {
    this.tone(160, 0.18, 'sawtooth', 0.05, 0.45);
  }

  dodge(): void {
    this.puff(0.12, 0.1);
  }

  block(): void {
    this.tone(880, 0.06, 'square', 0.04, 1.2);
  }

  plate(): void {
    this.tone(330, 0.12, 'sine', 0.06, 0.8);
  }

  gate(): void {
    this.tone(220, 0.35, 'triangle', 0.06, 1.8);
  }

  page(): void {
    this.tone(660, 0.14, 'sine', 0.05, 1.25);
    this.tone(880, 0.18, 'sine', 0.03, 1);
  }

  heal(): void {
    this.tone(523, 0.12, 'sine', 0.05, 1);
    this.tone(659, 0.16, 'sine', 0.04, 1);
    this.tone(784, 0.22, 'sine', 0.035, 1);
  }

  die(): void {
    this.tone(300, 0.4, 'triangle', 0.07, 0.35);
  }

  win(): void {
    this.tone(392, 0.2, 'sine', 0.05, 1);
    this.tone(494, 0.24, 'sine', 0.045, 1);
    this.tone(587, 0.4, 'sine', 0.04, 1);
  }

  roar(): void {
    this.tone(90, 0.45, 'sawtooth', 0.05, 0.7);
    this.puff(0.3, 0.08);
  }
}

declare global {
  interface Window {
    webkitAudioContext?: typeof AudioContext;
  }
}
