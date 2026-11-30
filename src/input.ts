/** Keyboard, mouse, and a standard gamepad. KeyboardEvent.code so WASD follows the physical keys. */
export class Input {
  private held = new Set<string>();
  private pressed = new Set<string>();
  private padWas = new Set<number>();

  mouseX = window.innerWidth * 0.5;
  mouseY = window.innerHeight * 0.5;
  mouseLeft = false;
  mouseRight = false;

  attackEdge = false;
  dodgeEdge = false;
  restartEdge = false;
  shakeEdge = false;
  startEdge = false;
  interactEdge = false;
  qualityEdge = false;

  private padX = 0;
  private padY = 0;
  private padBlock = false;

  constructor(target: Window = window) {
    target.addEventListener('keydown', (e) => {
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      if (e.repeat) return;
      this.held.add(e.code);
      this.pressed.add(e.code);
    });
    target.addEventListener('keyup', (e) => this.held.delete(e.code));
    target.addEventListener('blur', () => {
      this.held.clear();
      this.mouseLeft = false;
      this.mouseRight = false;
    });
    target.addEventListener('mousemove', (e) => {
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
    });
    target.addEventListener('mousedown', (e) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest('#title, #end, button')) return;
      if (e.button === 0) {
        this.mouseLeft = true;
        this.attackEdge = true;
      }
      if (e.button === 2) this.mouseRight = true;
    });
    target.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseLeft = false;
      if (e.button === 2) this.mouseRight = false;
    });
    target.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  isDown(code: string): boolean {
    return this.held.has(code);
  }

  /** x is right, y is up the screen. */
  moveAxis(): { x: number; y: number } {
    let x = (this.isDown('KeyD') || this.isDown('ArrowRight') ? 1 : 0) - (this.isDown('KeyA') || this.isDown('ArrowLeft') ? 1 : 0);
    let y = (this.isDown('KeyW') || this.isDown('ArrowUp') ? 1 : 0) - (this.isDown('KeyS') || this.isDown('ArrowDown') ? 1 : 0);
    x = clamp(x + this.padX);
    y = clamp(y + this.padY);
    return { x, y };
  }

  blocking(): boolean {
    return this.mouseRight || this.padBlock;
  }

  beginFrame(): void {
    if (this.pressed.has('KeyJ')) this.attackEdge = true;
    if (this.pressed.has('Space') || this.pressed.has('ShiftLeft') || this.pressed.has('ShiftRight') || this.pressed.has('KeyK')) {
      this.dodgeEdge = true;
    }
    if (this.pressed.has('KeyR')) this.restartEdge = true;
    if (this.pressed.has('KeyV')) this.shakeEdge = true;
    if (this.pressed.has('Enter')) this.startEdge = true;
    if (this.pressed.has('KeyE') || this.pressed.has('KeyF')) this.interactEdge = true;
    if (this.pressed.has('KeyQ')) this.qualityEdge = true;
    this.pressed.clear();
    this.pollPad();
  }

  endFrame(): void {
    this.attackEdge = false;
    this.dodgeEdge = false;
    this.restartEdge = false;
    this.shakeEdge = false;
    this.startEdge = false;
    this.interactEdge = false;
    this.qualityEdge = false;
  }

  private pollPad(): void {
    this.padX = 0;
    this.padY = 0;
    this.padBlock = false;
    const pads = navigator.getGamepads?.() ?? [];
    const next = new Set<number>();
    for (const pad of pads) {
      if (!pad) continue;
      const down = (i: number) => Boolean(pad.buttons[i]?.pressed);
      const edge = (i: number) => down(i) && !this.padWas.has(i);
      if (edge(0)) this.attackEdge = true;
      if (edge(1)) this.dodgeEdge = true;
      if (edge(3)) this.interactEdge = true;
      if (edge(9)) this.startEdge = true;
      if (edge(8)) this.restartEdge = true;
      this.padBlock = down(2) || down(4) || down(5);
      for (let i = 0; i < pad.buttons.length; i++) if (down(i)) next.add(i);
      const ax = pad.axes[0] ?? 0;
      const ay = pad.axes[1] ?? 0;
      if (Math.abs(ax) > 0.22) this.padX += ax;
      if (Math.abs(ay) > 0.22) this.padY += -ay;
      if (down(12) || down(15)) this.padY += down(12) ? 1 : 0;
      if (down(13)) this.padY -= 1;
      if (down(14)) this.padX -= 1;
      if (down(15)) this.padX += 1;
    }
    this.padX = clamp(this.padX);
    this.padY = clamp(this.padY);
    this.padWas = next;
  }
}

function clamp(n: number): number {
  return Math.max(-1, Math.min(1, n));
}
