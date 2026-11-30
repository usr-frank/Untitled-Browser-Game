/** Hitstop is sim time. Shake keeps running on the render clock so the frame does not freeze. */
export class Feel {
  hitstop = 0;
  trauma = 0;
  /** 1 full, 0.15 reduced. Proposal placeholder for a comfort toggle. */
  shakeScale = 1;

  addHitstop(ms: number): void {
    this.hitstop = Math.max(this.hitstop, ms / 1000);
  }

  addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  decay(dt: number): void {
    this.trauma = Math.max(0, this.trauma - dt * 1.55);
  }

  offset(time: number): { x: number; y: number; z: number } {
    const mag = this.trauma * this.trauma * this.shakeScale;
    return {
      x: Math.sin(time * 71) * mag * 0.36,
      y: Math.cos(time * 57) * mag * 0.16,
      z: Math.sin(time * 89) * mag * 0.32,
    };
  }
}
