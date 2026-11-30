const BLOCKED = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

/** Keyboard and mouse. Attack and dodge presses are buffered; toggles are edges. */
export class Input {
  private held = new Set<string>();
  private edges = new Set<string>();
  private attackAt = -1e9;
  private dodgeAt = -1e9;
  pointerX = 0;
  pointerY = 0;

  constructor(target: Window = window) {
    this.pointerX = target.innerWidth * 0.5;
    this.pointerY = target.innerHeight * 0.62;
    target.addEventListener('keydown', (e) => {
      if (BLOCKED.has(e.code)) e.preventDefault();
      if (!this.held.has(e.code)) this.edges.add(e.code);
      this.held.add(e.code);
      if (e.code === 'KeyJ') this.attackAt = performance.now();
      if (e.code === 'Space' || e.code === 'KeyK') this.dodgeAt = performance.now();
    });
    target.addEventListener('keyup', (e) => this.held.delete(e.code));
    target.addEventListener('blur', () => this.held.clear());
    target.addEventListener('mousemove', (e) => {
      this.pointerX = e.clientX;
      this.pointerY = e.clientY;
    });
    target.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      const el = e.target;
      if (el instanceof Element && el.closest('button')) return;
      this.attackAt = performance.now();
    });
    target.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  isDown(code: string): boolean {
    return this.held.has(code);
  }

  consumeEdge(code: string): boolean {
    if (!this.edges.has(code)) return false;
    this.edges.delete(code);
    return true;
  }

  /** x right, y up the screen. W moves toward +Z under the fixed camera. */
  moveAxis(): { x: number; y: number } {
    const x = (this.isDown('KeyD') || this.isDown('ArrowRight') ? 1 : 0) - (this.isDown('KeyA') || this.isDown('ArrowLeft') ? 1 : 0);
    const y = (this.isDown('KeyW') || this.isDown('ArrowUp') ? 1 : 0) - (this.isDown('KeyS') || this.isDown('ArrowDown') ? 1 : 0);
    return { x, y };
  }

  ndc(): { x: number; y: number } {
    return {
      x: (this.pointerX / window.innerWidth) * 2 - 1,
      y: -(this.pointerY / window.innerHeight) * 2 + 1,
    };
  }

  peekAttack(now: number, windowMs: number): boolean {
    return now - this.attackAt <= windowMs;
  }

  consumeAttack(): void {
    this.attackAt = -1e9;
  }

  peekDodge(now: number, windowMs: number): boolean {
    return now - this.dodgeAt <= windowMs;
  }

  consumeDodge(): void {
    this.dodgeAt = -1e9;
  }
}
