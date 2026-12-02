import { META_UNLOCKS, type Meta } from './meta';

const root = import.meta.env.BASE_URL;

export type OfferCard = { name: string; blurb: string; icon: string };

export type Hud = {
  hp: (current: number, max: number) => void;
  boss: (current: number, max: number, show: boolean) => void;
  objective: (text: string) => void;
  banner: (text: string, show: boolean) => void;
  title: (show: boolean) => void;
  ready: (text: string) => void;
  grade: (text: string) => void;
  backend: (text: string) => void;
  embers: (n: number) => void;
  score: (n: number, combo: number) => void;
  relics: (names: string[], synergies: string[]) => void;
  room: (text: string) => void;
  offer: (cards: OfferCard[] | null) => void;
  summary: (text: string | null) => void;
  meta: (meta: Meta) => void;
};

export function bindHud(): Hud {
  /** Skip DOM writes when the text is unchanged (paintHud runs every frame). */
  const shown = new WeakMap<HTMLElement, string>();
  const setText = (el: HTMLElement, text: string) => {
    if (shown.get(el) === text) return;
    shown.set(el, text);
    el.textContent = text;
  };
  let bossWidth = '';
  const setStyleWidth = (w: string) => {
    if (w === bossWidth) return;
    bossWidth = w;
    bossFill.style.width = w;
  };
  const pips = document.getElementById('pips')!;
  const marks: HTMLElement[] = [];
  const ensure = (count: number) => {
    while (marks.length < count) {
      const pip = document.createElement('i');
      pips.append(pip);
      marks.push(pip);
    }
  };
  ensure(8);
  const boss = document.getElementById('boss')!;
  const bossFill = document.getElementById('boss-fill')!;
  const objective = document.getElementById('objective')!;
  const banner = document.getElementById('banner')!;
  const title = document.getElementById('title')!;
  const ready = document.getElementById('title-ready')!;
  const grade = document.getElementById('post-toggle')!;
  const backend = document.getElementById('backend')!;
  const embers = document.getElementById('embers')!;
  const score = document.getElementById('score')!;
  const relicRow = document.getElementById('relics')!;
  const room = document.getElementById('room')!;
  const offer = document.getElementById('offer')!;
  const summary = document.getElementById('summary')!;
  const metaBox = document.getElementById('meta')!;

  return {
    hp: (current, max) => {
      ensure(max);
      marks.forEach((pip, i) => {
        pip.hidden = i >= max;
        pip.classList.toggle('on', i < current);
      });
    },
    boss: (current, max, show) => {
      boss.hidden = !show;
      setStyleWidth(`${Math.max(0, (current / Math.max(1, max)) * 100)}%`);
    },
    objective: (text) => {
      setText(objective, text);
    },
    banner: (text, show) => {
      banner.hidden = !show;
      banner.textContent = text;
    },
    title: (show) => {
      title.hidden = !show;
    },
    ready: (text) => {
      setText(ready, text);
    },
    grade: (text) => {
      setText(grade, text);
    },
    backend: (text) => {
      setText(backend, text);
    },
    embers: (n) => {
      setText(embers, `${n} embers`);
    },
    score: (n, combo) => {
      const mult = (1 + combo * 0.1).toFixed(1);
      setText(score, combo > 0 ? `${n}  x${mult}` : `${n}`);
    },
    relics: (names, synergies) => {
      setText(relicRow, names.length ? `${names.join(' · ')}${synergies.length ? `  [${synergies.join(', ')}]` : ''}` : '');
    },
    room: (text) => {
      setText(room, text);
    },
    offer: (cards) => {
      offer.hidden = !cards;
      if (!cards) {
        offer.innerHTML = '';
        return;
      }
      const buttons = cards
        .map(
          (card, i) =>
            `<button type="button" data-pick="${i + 1}"><img alt="" src="${root}px/${card.icon}" /><b>${i + 1} ${card.name}</b><span>${card.blurb}</span></button>`,
        )
        .join('');
      offer.innerHTML = `<div class="card"><p class="kicker">BETWEEN ROOMS</p><h2>Take one</h2><div class="offers">${buttons}<button type="button" data-pick="4"><b>4 Leave it</b><span>Take 4 embers and move on.</span></button></div></div>`;
    },
    summary: (text) => {
      summary.hidden = !text;
      summary.innerHTML = text
        ? `<div class="card"><p class="kicker">RUN OVER</p><pre>${text}</pre><button type="button" id="again">Another run</button></div>`
        : '';
    },
    meta: (state) => {
      metaBox.innerHTML = META_UNLOCKS.map((row) => {
        const owned = state[row.id];
        const label = owned ? `${row.name} owned` : `${row.name} · ${row.cost}`;
        return `<button type="button" data-buy="${row.id}" ${owned ? 'disabled' : ''}>${label}<span>${row.blurb}</span></button>`;
      }).join('') + `<p class="purse">Purse ${state.embers}</p>`;
    },
  };
}
