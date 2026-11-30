export type HudState = {
  hp: number;
  maxHp: number;
  objective: string;
  hint: string;
  backend: string;
  ssr: boolean;
  traa: boolean;
  grade: boolean;
  shake: boolean;
  crystals: number;
  crystalMax: number;
  bossName: string;
  bossHp: number;
  bossMax: number;
  bossVisible: boolean;
  card: string;
  hurt: boolean;
};

export class Hud {
  private readonly hearts: HTMLElement;
  private readonly objective: HTMLElement;
  private readonly hint: HTMLElement;
  private readonly chips: HTMLElement;
  private readonly boss: HTMLElement;
  private readonly bossFill: HTMLElement;
  private readonly card: HTMLElement;
  private readonly hurt: HTMLElement;
  private readonly root: HTMLElement;

  onToggle: ((id: 'ssr' | 'traa' | 'grade' | 'shake') => void) | null = null;

  constructor() {
    const root = document.getElementById('hud');
    const hearts = document.getElementById('hearts');
    const objective = document.getElementById('objective');
    const hint = document.getElementById('hint');
    const chips = document.getElementById('chips');
    const boss = document.getElementById('boss');
    const bossFill = document.getElementById('boss-fill');
    const card = document.getElementById('card');
    const hurt = document.getElementById('hurt');
    if (!root || !hearts || !objective || !hint || !chips || !boss || !bossFill || !card || !hurt) {
      throw new Error('HUD markup missing');
    }
    this.root = root;
    this.hearts = hearts;
    this.objective = objective;
    this.hint = hint;
    this.chips = chips;
    this.boss = boss;
    this.bossFill = bossFill;
    this.card = card;
    this.hurt = hurt;
    this.chips.addEventListener('click', (event) => {
      const button = (event.target as Element).closest('button');
      const id = button?.dataset.toggle;
      if (id === 'ssr' || id === 'traa' || id === 'grade' || id === 'shake') this.onToggle?.(id);
    });
  }

  show(): void {
    this.root.hidden = false;
    document.getElementById('boot')?.remove();
  }

  floater(x: number, y: number, text: string, kind: 'hurt' | 'hit'): void {
    const el = document.createElement('div');
    el.className = `floater ${kind}`;
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    document.body.appendChild(el);
    window.setTimeout(() => el.remove(), 750);
  }

  render(state: HudState): void {
    const hearts: string[] = [];
    for (let i = 0; i < state.maxHp; i++) hearts.push(i < state.hp ? '<i class="on"></i>' : '<i></i>');
    this.hearts.innerHTML = hearts.join('');
    this.objective.textContent = `${state.objective}  ·  crystals ${state.crystals}/${state.crystalMax}`;
    this.hint.textContent = state.hint;
    this.chips.innerHTML = [
      chip('ssr', 'SSR', state.ssr, '1'),
      chip('traa', state.traa ? 'TRAA' : 'FXAA', state.traa, '2'),
      chip('grade', 'Grade', state.grade, '4'),
      chip('shake', 'Shake', state.shake, '3'),
      `<span class="backend">${state.backend}</span>`,
    ].join('');
    this.boss.hidden = !state.bossVisible;
    if (state.bossVisible) {
      const bossName = this.boss.querySelector('b');
      if (bossName) bossName.textContent = state.bossName;
      const pct = state.bossMax > 0 ? Math.max(0, state.bossHp / state.bossMax) : 0;
      this.bossFill.style.width = `${pct * 100}%`;
    }
    this.card.hidden = state.card.length === 0;
    this.card.innerHTML = state.card;
    this.hurt.classList.toggle('on', state.hurt);
  }
}

function chip(id: string, label: string, on: boolean, key: string): string {
  return `<button type="button" data-toggle="${id}" class="${on ? 'on' : ''}"><kbd>${key}</kbd> ${label} ${on ? 'on' : 'off'}</button>`;
}
