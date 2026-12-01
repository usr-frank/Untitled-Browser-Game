/**
 * The Hunter's Journal overlay: lore tablets, bestiary notes, and run stats.
 *
 * The game owns input. It calls open(), close(), toggle(), nav() and dispose();
 * this module never binds gamepad or movement keys. While the panel is open it
 * listens for Escape / Backspace to close, and arrow keys as a keyboard
 * convenience. Markup is built with createElement and textContent so no page
 * text is ever interpreted as HTML.
 */

import type { CodexState } from './codex';
import { AREA_NAMES, JOURNAL, JOURNAL_TIERS, LORE, completion, journalTier } from './codex';
import { countSecrets } from './achievements';

export type JournalTotals = {
  areas: number;
  secrets: number;
  upgrades: number;
};

export type JournalLorePage = {
  id: string;
  area: string;
  title: string;
  body: string;
};

export type JournalOpenData = {
  state: CodexState;
  totals: JournalTotals;
  stats: readonly [string, string][];
  names: Readonly<Record<string, string>>;
  extraLore?: readonly JournalLorePage[];
};

type JournalTab = 'lore' | 'bestiary' | 'stats';
type JournalSound = 'move' | 'confirm' | 'back';

const TABS: readonly [JournalTab, string][] = [
  ['lore', 'Lore'],
  ['bestiary', 'Bestiary'],
  ['stats', 'Stats'],
];

const STYLE_ID = 'journal-panel-styles';
const TOAST_LIFE_MS = 2400;
const TOAST_FADE_MS = 220;

let styleElement: HTMLStyleElement | null = null;
let styleUsers = 0;

const PANEL_CSS = `
.journal-overlay {
  position: fixed;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 18px 12px;
  background: radial-gradient(circle at center, rgba(39, 32, 51, 0.18), rgba(39, 32, 51, 0.52));
  backdrop-filter: blur(4px);
  z-index: 45;
  overflow: auto;
}
.journal-overlay[hidden] { display: none; }
.journal-card {
  width: min(940px, 100%);
  max-height: min(88vh, 780px);
  display: flex;
  flex-direction: column;
  background: var(--paper-solid, #fff8ee);
  color: var(--ink, #272033);
  border: 1px solid rgba(39, 32, 51, 0.16);
  border-radius: 20px;
  box-shadow: 0 24px 70px rgba(30, 22, 42, 0.32);
  overflow: hidden;
}
.journal-head { padding: 18px 22px 0; }
.journal-kicker {
  margin: 0 0 6px;
  letter-spacing: 0.14em;
  font: 600 11px/1.2 ui-sans-serif, system-ui, -apple-system, sans-serif;
  color: var(--ink-soft, #6a5e74);
}
.journal-title {
  margin: 0;
  font-size: 27px;
  font-weight: normal;
}
.journal-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 10px 22px 0;
}
.journal-tab {
  appearance: none;
  cursor: pointer;
  border: 1px solid rgba(39, 32, 51, 0.18);
  background: rgba(39, 32, 51, 0.06);
  color: var(--ink, #272033);
  border-radius: 999px;
  padding: 8px 16px;
  font: 600 13px/1.2 ui-sans-serif, system-ui, -apple-system, sans-serif;
}
.journal-tab[aria-selected='true'] {
  background: var(--ink, #272033);
  color: var(--paper-solid, #fff8ee);
  border-color: var(--ink, #272033);
}
.journal-tab:focus-visible,
.journal-entry:focus-visible,
.journal-button:focus-visible {
  outline: 3px solid var(--gold, #eab954);
  outline-offset: 2px;
}
.journal-body {
  flex: 1;
  overflow: auto;
  padding: 14px 22px;
}
.journal-columns {
  display: grid;
  grid-template-columns: minmax(180px, 0.85fr) minmax(0, 1.4fr);
  gap: 18px;
  align-items: start;
}
.journal-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 380px;
  overflow: auto;
  padding-right: 4px;
}
.journal-entry {
  text-align: left;
  appearance: none;
  cursor: pointer;
  border: 1px solid rgba(39, 32, 51, 0.16);
  background: rgba(255, 255, 255, 0.55);
  color: var(--ink, #272033);
  border-radius: 10px;
  padding: 9px 11px;
  font: 600 13px/1.3 ui-sans-serif, system-ui, -apple-system, sans-serif;
}
.journal-entry[aria-selected='true'] {
  background: rgba(234, 185, 84, 0.32);
  border-color: var(--gold, #eab954);
}
.journal-detail {
  background: rgba(255, 255, 255, 0.55);
  border: 1px solid rgba(39, 32, 51, 0.14);
  border-radius: 14px;
  padding: 16px 18px;
  min-height: 170px;
}
.journal-detail h3 {
  margin: 0 0 8px;
  font-size: 21px;
  font-weight: normal;
}
.journal-detail p {
  margin: 0 0 10px;
  font-size: 15px;
  line-height: 1.55;
}
.journal-detail p:last-child { margin-bottom: 0; }
.journal-note {
  border-left: 3px solid var(--gold, #eab954);
  padding: 6px 0 6px 10px;
  margin: 0 0 12px;
}
.journal-note:last-child { margin-bottom: 0; }
.journal-note-locked {
  border-left-color: rgba(39, 32, 51, 0.22);
  color: var(--ink-soft, #6a5e74);
}
.journal-tier {
  display: block;
  margin-bottom: 4px;
  letter-spacing: 0.08em;
  font: 600 11px/1.2 ui-sans-serif, system-ui, -apple-system, sans-serif;
  color: var(--ink-soft, #6a5e74);
}
.journal-percent {
  margin: 0;
  font-family: Georgia, 'Iowan Old Style', Palatino, serif;
  font-size: 64px;
  line-height: 1;
  color: var(--ink, #272033);
}
.journal-percent-label {
  margin: 2px 0 18px;
  letter-spacing: 0.12em;
  font: 600 11px/1.2 ui-sans-serif, system-ui, -apple-system, sans-serif;
  color: var(--ink-soft, #6a5e74);
}
.journal-stats {
  display: flex;
  flex-direction: column;
  max-width: 580px;
}
.journal-stat-row {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding: 9px 0;
  border-bottom: 1px solid rgba(39, 32, 51, 0.12);
  font: 14px/1.4 Georgia, 'Iowan Old Style', Palatino, serif;
}
.journal-stat-row span:first-child { color: var(--ink-soft, #6a5e74); }
.journal-stat-row span:last-child { font-weight: 600; text-align: right; }
.journal-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 12px 22px 16px;
  border-top: 1px solid rgba(39, 32, 51, 0.12);
  background: rgba(255, 248, 238, 0.75);
}
.journal-hint {
  font: 12px/1.35 ui-sans-serif, system-ui, -apple-system, sans-serif;
  color: var(--ink-soft, #6a5e74);
}
.journal-button {
  appearance: none;
  border: 0;
  cursor: pointer;
  background: var(--ink, #272033);
  color: var(--paper-solid, #fff8ee);
  border-radius: 999px;
  padding: 10px 18px;
  font: 600 13px/1.2 ui-sans-serif, system-ui, -apple-system, sans-serif;
}
.journal-toast {
  position: fixed;
  left: 50%;
  bottom: calc(28px + env(safe-area-inset-bottom));
  transform: translate(-50%, 12px);
  max-width: calc(100vw - 32px);
  padding: 10px 18px;
  border: 1px solid rgba(255, 255, 255, 0.24);
  border-radius: 999px;
  background: var(--ink, #272033);
  color: var(--paper-solid, #fff8ee);
  box-shadow: 0 12px 32px rgba(30, 22, 42, 0.28);
  font: 600 13px/1.2 ui-sans-serif, system-ui, -apple-system, sans-serif;
  text-align: center;
  opacity: 0;
  z-index: 60;
  pointer-events: none;
  transition: opacity 180ms ease, transform 180ms ease;
}
.journal-toast.journal-toast-show {
  opacity: 1;
  transform: translate(-50%, 0);
}
@media (max-width: 700px) {
  .journal-columns { grid-template-columns: 1fr; }
  .journal-list { max-height: 200px; }
  .journal-percent { font-size: 52px; }
}
@media (prefers-reduced-motion: reduce) {
  .journal-toast { transition: none; }
}
`;

function acquireStyles(): void {
  if (typeof document === 'undefined') return;
  styleUsers++;
  if (styleElement && styleElement.isConnected) return;
  const existing = document.getElementById(STYLE_ID);
  if (existing instanceof HTMLStyleElement) {
    styleElement = existing;
    return;
  }
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = PANEL_CSS;
  document.head.appendChild(style);
  styleElement = style;
}

function releaseStyles(): void {
  styleUsers = Math.max(0, styleUsers - 1);
  if (styleUsers > 0) return;
  if (styleElement) {
    styleElement.remove();
    styleElement = null;
    return;
  }
  if (typeof document !== 'undefined') {
    document.getElementById(STYLE_ID)?.remove();
  }
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function clampIndex(index: number, length: number): number {
  if (!Number.isFinite(index) || length <= 0) return 0;
  return Math.min(length - 1, Math.max(0, Math.floor(index)));
}

function lorePages(data: JournalOpenData): readonly JournalLorePage[] {
  return [...LORE, ...(data.extraLore ?? [])];
}

export class JournalPanel {
  private root: HTMLDivElement | null = null;
  private body: HTMLDivElement | null = null;
  private closeButton: HTMLButtonElement | null = null;
  private tabButtons: HTMLButtonElement[] = [];
  private data: JournalOpenData | null = null;
  private openState = false;
  private tabIndex = 0;
  private loreIndex = 0;
  private bestiaryIndex = 0;
  private stylesHeld = false;
  private readonly onClose: (() => void) | undefined;
  private readonly onSound: ((kind: JournalSound) => void) | undefined;

  constructor(opts?: { onClose?: () => void; onSound?: (kind: JournalSound) => void }) {
    this.onClose = opts?.onClose;
    this.onSound = opts?.onSound;
  }

  open(data: JournalOpenData): void {
    const wasOpen = this.openState;
    this.data = data;
    this.build();
    this.openState = true;
    this.loreIndex = clampIndex(this.loreIndex, lorePages(data).length);
    this.bestiaryIndex = clampIndex(this.bestiaryIndex, Object.keys(JOURNAL).length);
    if (this.tabIndex < 0 || this.tabIndex >= TABS.length) this.tabIndex = 0;
    if (this.root) this.root.hidden = false;
    if (!wasOpen) document.addEventListener('keydown', this.handleKeyDown);
    this.render();
    this.closeButton?.focus();
    if (!wasOpen) this.onSound?.('confirm');
  }

  close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.onSound?.('back');
    if (this.root) this.root.hidden = true;
    document.removeEventListener('keydown', this.handleKeyDown);
    if (this.onClose) this.onClose();
  }

  toggle(data: JournalOpenData): void {
    if (this.openState) this.close();
    else this.open(data);
  }

  isOpen(): boolean {
    return this.openState;
  }

  nav(dx: number, dy: number): void {
    if (!this.openState || !this.data) return;
    const stepX = Number.isFinite(dx) ? Math.sign(dx) : 0;
    const stepY = Number.isFinite(dy) ? Math.sign(dy) : 0;

    if (stepX !== 0) {
      this.tabIndex = (this.tabIndex + stepX + TABS.length) % TABS.length;
    }

    if (stepY !== 0) {
      const tab = TABS[this.tabIndex]?.[0] ?? 'lore';
      if (tab === 'lore' && lorePages(this.data).length > 0) {
        this.loreIndex = clampIndex(this.loreIndex + stepY, lorePages(this.data).length);
      } else if (tab === 'bestiary') {
        this.bestiaryIndex = clampIndex(this.bestiaryIndex + stepY, Object.keys(JOURNAL).length);
      }
    }

    if (stepX !== 0 || stepY !== 0) {
      this.render();
      this.onSound?.('move');
    }
  }

  dispose(): void {
    document.removeEventListener('keydown', this.handleKeyDown);
    if (this.root) {
      this.root.remove();
      this.root = null;
    }
    this.body = null;
    this.closeButton = null;
    this.tabButtons = [];
    this.data = null;
    this.openState = false;
    if (this.stylesHeld) {
      releaseStyles();
      this.stylesHeld = false;
    }
  }

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (!this.openState) return;
    if (event.key === 'Escape' || event.key === 'Backspace') {
      event.preventDefault();
      event.stopPropagation();
      this.close();
      return;
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      this.nav(-1, 0);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      this.nav(1, 0);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.nav(0, -1);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.nav(0, 1);
    }
  };

  private build(): void {
    if (this.root) return;
    acquireStyles();
    this.stylesHeld = true;

    const overlay = element('div', 'journal-overlay');
    overlay.hidden = true;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'journal-panel-title');
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) this.close();
    });

    const card = element('div', 'journal-card');
    const head = element('div', 'journal-head');
    const kicker = element('p', 'journal-kicker', 'Little Fox field notes');
    const title = element('h2', 'journal-title', 'Journal');
    title.id = 'journal-panel-title';
    const tabs = element('div', 'journal-tabs');
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', 'Journal tabs');

    this.tabButtons = [];
    TABS.forEach(([id, label], index) => {
      const button = element('button', 'journal-tab', label);
      button.type = 'button';
      button.setAttribute('role', 'tab');
      button.dataset.tab = id;
      button.addEventListener('click', () => {
        this.tabIndex = index;
        this.render();
        this.onSound?.('confirm');
      });
      tabs.appendChild(button);
      this.tabButtons.push(button);
    });

    head.append(kicker, title, tabs);

    const body = element('div', 'journal-body');
    const footer = element('div', 'journal-footer');
    const hint = element(
      'span',
      'journal-hint',
      'Arrows or the stick browse. Left and right switch tabs. Esc closes.',
    );
    const close = element('button', 'journal-button', 'Close');
    close.type = 'button';
    close.addEventListener('click', () => this.close());
    footer.append(hint, close);

    card.append(head, body, footer);
    overlay.appendChild(card);
    document.body.appendChild(overlay);

    this.root = overlay;
    this.body = body;
    this.closeButton = close;
  }

  private render(): void {
    const data = this.data;
    const body = this.body;
    if (!data || !body) return;

    const active = TABS[this.tabIndex]?.[0] ?? 'lore';
    for (let i = 0; i < this.tabButtons.length; i++) {
      const selected = i === this.tabIndex;
      const button = this.tabButtons[i];
      button.setAttribute('aria-selected', String(selected));
      button.tabIndex = selected ? 0 : -1;
    }

    body.textContent = '';
    if (active === 'lore') this.renderLore(body, data);
    else if (active === 'bestiary') this.renderBestiary(body, data);
    else this.renderStats(body, data);
  }

  private renderLore(container: HTMLDivElement, data: JournalOpenData): void {
    const found = new Set(data.state.lore);
    const pages = lorePages(data);
    this.loreIndex = clampIndex(this.loreIndex, pages.length);

    const columns = element('div', 'journal-columns');
    const list = element('div', 'journal-list');
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', 'Lore pages');

    pages.forEach((page, index) => {
      const areaName = AREA_NAMES[page.area] ?? page.area;
      const label = found.has(page.id) ? page.title : `??? · ${areaName}`;
      const entry = element('button', 'journal-entry', label);
      entry.type = 'button';
      entry.setAttribute('role', 'option');
      entry.setAttribute('aria-selected', String(index === this.loreIndex));
      entry.addEventListener('click', () => {
        this.loreIndex = index;
        this.render();
        this.onSound?.('confirm');
      });
      list.appendChild(entry);
    });

    const detail = element('div', 'journal-detail');
    if (pages.length === 0) {
      detail.appendChild(element('p', 'journal-hint', 'No lore pages are known yet.'));
    } else {
      const page = pages[this.loreIndex];
      const areaName = AREA_NAMES[page.area] ?? page.area;
      const isFound = found.has(page.id);
      detail.appendChild(element('p', 'journal-kicker', areaName));
      detail.appendChild(element('h3', '', isFound ? page.title : '???'));
      detail.appendChild(
        element(
          'p',
          '',
          isFound
            ? page.body
            : `Not yet found. Search ${areaName} for a page of its story.`,
        ),
      );
    }

    columns.append(list, detail);
    container.appendChild(columns);
  }

  private renderBestiary(container: HTMLDivElement, data: JournalOpenData): void {
    const kinds = Object.keys(JOURNAL);
    this.bestiaryIndex = clampIndex(this.bestiaryIndex, kinds.length);

    const columns = element('div', 'journal-columns');
    const list = element('div', 'journal-list');
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', 'Bestiary entries');

    kinds.forEach((kind, index) => {
      const kills = data.state.kills[kind] ?? 0;
      const name = data.names[kind] ?? kind;
      const entry = element(
        'button',
        'journal-entry',
        `${name} · ${kills} ${kills === 1 ? 'kill' : 'kills'}`,
      );
      entry.type = 'button';
      entry.setAttribute('role', 'option');
      entry.setAttribute('aria-selected', String(index === this.bestiaryIndex));
      entry.addEventListener('click', () => {
        this.bestiaryIndex = index;
        this.render();
        this.onSound?.('confirm');
      });
      list.appendChild(entry);
    });

    const detail = element('div', 'journal-detail');
    if (kinds.length === 0) {
      detail.appendChild(element('p', 'journal-hint', 'No creatures are recorded yet.'));
    } else {
      const kind = kinds[this.bestiaryIndex];
      const entry = JOURNAL[kind];
      const kills = data.state.kills[kind] ?? 0;
      const name = data.names[kind] ?? kind;
      const tier = journalTier(kills);

      detail.appendChild(
        element('p', 'journal-kicker', `Journal tier ${tier} of ${JOURNAL_TIERS.length}`),
      );
      detail.appendChild(element('h3', '', name));
      detail.appendChild(element('p', '', `Kills recorded: ${kills}.`));

      entry.notes.forEach((note, index) => {
        const threshold = JOURNAL_TIERS[index];
        const unlocked = tier >= index + 1;
        const wrapper = element(
          'div',
          unlocked ? 'journal-note' : 'journal-note journal-note-locked',
        );
        const tierLabel = `${threshold} ${threshold === 1 ? 'kill' : 'kills'}`;
        wrapper.appendChild(element('span', 'journal-tier', `Tier ${index + 1} · ${tierLabel}`));
        if (unlocked) {
          wrapper.appendChild(element('p', '', note));
        } else {
          const remaining = Math.max(0, threshold - kills);
          wrapper.appendChild(
            element(
              'p',
              '',
              `Locked — ${remaining} more ${remaining === 1 ? 'kill' : 'kills'}.`,
            ),
          );
        }
        detail.appendChild(wrapper);
      });
    }

    columns.append(list, detail);
    container.appendChild(columns);
  }

  private renderStats(container: HTMLDivElement, data: JournalOpenData): void {
    const secrets = Array.from({ length: countSecrets(data.state.secrets) }, (_, index) => `relic-${index}`);
    const percent = completion({ ...data.state, secrets }, data.totals);
    const big = element('p', 'journal-percent', `${percent}%`);
    big.setAttribute('aria-label', `Completion ${percent} percent`);
    container.appendChild(big);
    container.appendChild(element('p', 'journal-percent-label', 'Completion'));

    const stats = element('div', 'journal-stats');
    data.stats.forEach(([label, value]) => {
      const row = element('div', 'journal-stat-row');
      row.append(element('span', '', label), element('span', '', value));
      stats.appendChild(row);
    });
    if (data.stats.length === 0) {
      stats.appendChild(element('p', 'journal-hint', 'No run statistics are recorded yet.'));
    }
    container.appendChild(stats);
  }
}

/** Small non-blocking notice used when the fox reads a new lore page. */
export function showPickup(title: string): void {
  if (typeof document === 'undefined') return;
  acquireStyles();

  const toast = element('div', 'journal-toast', `Lore page found: ${title}`);
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-live', 'polite');
  document.body.appendChild(toast);

  window.setTimeout(() => toast.classList.add('journal-toast-show'), 16);
  window.setTimeout(() => {
    toast.classList.remove('journal-toast-show');
    window.setTimeout(() => {
      toast.remove();
      releaseStyles();
    }, TOAST_FADE_MS);
  }, TOAST_LIFE_MS);
}
