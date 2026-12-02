/** Keyboard + mouse. Uses KeyboardEvent.code so WASD works on any layout. */

export type Buttons = {
  attack: boolean;
  dodge: boolean;
  spin: boolean;
  restart: boolean;
  grade: boolean;
  shake: boolean;
  bloom: boolean;
  particles: boolean;
  start: boolean;
  daily: boolean;
  confirm: boolean;
  /** 1–4 when a number key or the d-pad picks a card. 0 otherwise. */
  choose: number;
};

export class Input {
  private held = new Set<string>();
  private pressed = new Set<string>();
  mx = 0;
  my = 0;
  aimFresh = 0;
  leftEdge = false;
  rightEdge = false;
  stickX = 0;
  stickZ = 0;
  private padDown = new Array<boolean>(16).fill(false);
  private padPressed = new Array<boolean>(16).fill(false);
  private polled = false;

  attach(canvas: HTMLElement): void {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      if (!this.held.has(e.code)) this.pressed.add(e.code);
      this.held.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.held.delete(e.code));
    window.addEventListener('blur', () => {
      this.held.clear();
      this.pressed.clear();
    });
    window.addEventListener('mousemove', (e) => {
      this.mx = e.clientX;
      this.my = e.clientY;
      this.aimFresh = performance.now();
    });
    canvas.addEventListener('mousedown', (e) => {
      this.mx = e.clientX;
      this.my = e.clientY;
      this.aimFresh = performance.now();
      if (e.button === 0) this.leftEdge = true;
      if (e.button === 2) this.rightEdge = true;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  isDown(code: string): boolean {
    return this.held.has(code);
  }

  /** Wish direction on the ground. +x east, +z south (toward the camera). */
  wish(): { x: number; z: number } {
    this.pollPad();
    const x =
      (this.isDown('KeyD') || this.isDown('ArrowRight') ? 1 : 0) -
      (this.isDown('KeyA') || this.isDown('ArrowLeft') ? 1 : 0) +
      this.stickX;
    const z =
      (this.isDown('KeyS') || this.isDown('ArrowDown') ? 1 : 0) -
      (this.isDown('KeyW') || this.isDown('ArrowUp') ? 1 : 0) +
      this.stickZ;
    return { x, z };
  }

  private pollPad(): void {
    if (this.polled) return;
    this.polled = true;
    this.padPressed.fill(false);
    const pads = navigator.getGamepads?.();
    const pad = pads ? Array.from(pads).find((item) => item && item.connected) : undefined;
    if (!pad) {
      this.stickX = 0;
      this.stickZ = 0;
      this.padDown.fill(false);
      return;
    }
    const ax = pad.axes[0] ?? 0;
    const ay = pad.axes[1] ?? 0;
    this.stickX = Math.abs(ax) > 0.28 ? ax : 0;
    this.stickZ = Math.abs(ay) > 0.28 ? ay : 0;
    for (let i = 0; i < 16; i++) {
      const down = !!pad.buttons[i]?.pressed;
      if (down && !this.padDown[i]) this.padPressed[i] = true;
      this.padDown[i] = down;
    }
  }

  /** Edges since the previous endFrame. `start` is any gameplay key. */
  edges(): Buttons {
    this.pollPad();
    const key = (code: string) => this.pressed.has(code);
    const pad = (index: number) => this.padPressed[index] === true;
    const attack = this.leftEdge || key('KeyJ') || key('KeyF') || pad(0);
    const spin = this.rightEdge || key('KeyK') || pad(2);
    const dodge = key('Space') || key('ShiftLeft') || key('ShiftRight') || pad(1);
    let choose = 0;
    if (key('Digit1') || key('Numpad1') || pad(14)) choose = 1;
    else if (key('Digit2') || key('Numpad2') || pad(15)) choose = 2;
    else if (key('Digit3') || key('Numpad3') || pad(12)) choose = 3;
    else if (key('Digit4') || key('Numpad4') || pad(13)) choose = 4;
    const start = this.pressed.size > 0 || this.leftEdge || this.rightEdge || pad(0) || pad(9);
    return {
      attack,
      dodge,
      spin,
      restart: key('KeyR') || pad(9),
      grade: key('KeyP'),
      shake: key('KeyG'),
      bloom: key('KeyB'),
      particles: key('KeyC'),
      start,
      daily: key('KeyD'),
      confirm: key('Enter') || key('KeyE') || pad(3),
      choose,
    };
  }

  endFrame(): void {
    this.pressed.clear();
    this.leftEdge = false;
    this.rightEdge = false;
    this.padPressed.fill(false);
    this.polled = false;
  }

  clearHeld(): void {
    this.held.clear();
    this.pressed.clear();
    this.leftEdge = false;
    this.rightEdge = false;
    this.padPressed.fill(false);
    this.polled = false;
  }
}
