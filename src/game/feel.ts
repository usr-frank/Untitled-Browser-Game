import { TUNE } from './tune';

/** Hitstop, trauma shake, and a short input buffer. Sim pauses; rendering does not. */
export class Feel {
  hitstopLeft = 0;
  trauma = 0;
  reduced = false;
  private attackAt = -1e9;
  private dodgeAt = -1e9;

  noteAttack(): void {
    this.attackAt = performance.now();
  }

  noteDodge(): void {
    this.dodgeAt = performance.now();
  }

  takeAttack(): boolean {
    if (performance.now() - this.attackAt <= TUNE.bufferMs) {
      this.attackAt = -1e9;
      return true;
    }
    return false;
  }

  takeDodge(): boolean {
    if (performance.now() - this.dodgeAt <= TUNE.bufferMs) {
      this.dodgeAt = -1e9;
      return true;
    }
    return false;
  }

  peekAttack(): boolean {
    return performance.now() - this.attackAt <= TUNE.bufferMs;
  }

  peekDodge(): boolean {
    return performance.now() - this.dodgeAt <= TUNE.bufferMs;
  }

  freeze(seconds: number): void {
    this.hitstopLeft = Math.max(this.hitstopLeft, seconds);
  }

  shake(amount: number): void {
    const scaled = this.reduced ? amount * 0.22 : amount;
    this.trauma = Math.min(1, this.trauma + scaled);
  }

  /** Returns how much of this frame the simulation should consume. */
  consume(realDt: number): number {
    if (this.hitstopLeft <= 0) return realDt;
    if (this.hitstopLeft >= realDt) {
      this.hitstopLeft -= realDt;
      return 0;
    }
    const rest = realDt - this.hitstopLeft;
    this.hitstopLeft = 0;
    return rest;
  }

  decayShake(realDt: number): void {
    this.trauma = Math.max(0, this.trauma - realDt * TUNE.shakeDecay);
  }

  offset(): { x: number; y: number } {
    const s = this.trauma * this.trauma;
    const t = performance.now();
    return {
      x: Math.sin(t * 0.071) * s * 0.42,
      y: Math.cos(t * 0.093) * s * 0.24,
    };
  }
}
