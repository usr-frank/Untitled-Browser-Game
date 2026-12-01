import type { Input } from '../input';
import type { MoodId, MoodSpec } from '../render/moods';
import type { QualityTier } from '../render/pipeline';
import { SYNERGIES, type BuildState, type CharmId, type CharmSpec } from './charms';
import {
  BLESSINGS,
  MODIFIERS,
  MOTE_GOAL,
  type BlessingId,
  type PlayerSettings,
  type ProgressionStore,
  type RunModifier,
  type TouchMode,
} from './progression';
import { MAP_CELL, MAP_COLS, MAP_ORIGIN_X, MAP_ORIGIN_Z, MAP_ROWS, SHRINES, type PadLayout, type PromptDevice } from './metro';
import type { NavDir } from '../input';
import type { QuestStep } from './quests';
import type { CodexSave } from './storyflow';
import type { Rect } from './mapfog';
import { countSecrets, SECRET_TOTAL } from './achievements';

type AudioSettings = PlayerSettings & { musicVolume?: number; sfxVolume?: number };

export interface HudCallbacks {
  onQualityChange: (q: QualityTier) => void;
  onMoodChange: (m: MoodId) => void;
  onSettingsChange: (patch: Partial<PlayerSettings>) => void;
  onSetMusicVolume: (v: number) => void;
  onSetSfxVolume: (v: number) => void;
  onDifficultyChange: (id: CodexSave['difficulty']) => void;
  onTextSpeedChange: (speed: CodexSave['textSpeed']) => void;
  onJournal: () => void;
  onFullSettings: () => void;
  onPauseMap: () => void;
  onDropMarker: () => void;
  onRemoveMarker: () => void;
  onUiSound: (kind: 'move' | 'confirm' | 'back') => void;
  onAchievements: () => void;
  onCharmPick: (id: CharmId) => void;
  onBuyBlessing: (id: BlessingId) => void;
  onNewRun: () => void;
  onReplaySeed: () => void;
  onResume: () => void;
  onAbandon: () => void;
  onModifier: (id: RunModifier) => void;
  onDismissHint: (id: string) => void;
  onContinue: () => void;
  onWarp: (id: string) => void;
  onMapClose: () => void;
}

export interface RecapData {
  won: boolean;
  rank: 'S' | 'A' | 'B' | 'C';
  seed: number;
  moodName: string;
  timeSec: number;
  score: number;
  maxCombo: number;
  kills: number;
  parries: number;
  secrets: readonly string[];
  motes: number;
  questDone: boolean;
  modifier: RunModifier;
  completion: number;
  shardsEarned: number;
  newBestTime: boolean;
  newBestScore: boolean;
  paceNote: string;
  mapPct: number;
}

export function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem < 10 ? '0' : ''}${rem}`;
}

export class Hud {
  private hearts: HTMLElement;
  private timerPill: HTMLElement;
  private scorePill: HTMLElement;
  private shardPill: HTMLElement;
  private relicPill: HTMLElement;
  private motePill: HTMLElement;
  private pouncePill: HTMLElement;
  private modPill: HTMLElement;
  private comboPill: HTMLElement;
  private objective: HTMLElement;
  private pause: HTMLElement;
  private help: HTMLElement;
  private coach: HTMLElement;
  private coachTitle: HTMLElement;
  private coachBody: HTMLElement;
  private touchUi: HTMLElement;
  private modifierRow: HTMLElement;
  private optVolume: HTMLInputElement;
  private volReadout: HTMLElement;
  private optMusic: HTMLInputElement;
  private musicReadout: HTMLElement;
  private optSfx: HTMLInputElement;
  private sfxReadout: HTMLElement;
  private optMotion: HTMLInputElement;
  private optTouch: HTMLSelectElement;
  private optDifficulty: HTMLSelectElement;
  private optTextSpeed: HTMLSelectElement;
  private titleStoryMeta: HTMLElement;
  private charmStrip: HTMLElement;
  private boss: HTMLElement;
  private bossFill: HTMLElement;
  private poiseTrack: HTMLElement;
  private poiseFill: HTMLElement;
  private zonePill: HTMLElement;
  private toast: HTMLElement;
  private manual: HTMLElement;
  private title: HTMLElement;
  private titleMeta: HTMLElement;
  private titleBlessings: HTMLElement;
  private charmModal: HTMLElement;
  private charmCards: HTMLElement;
  private end: HTMLElement;
  private endRank: HTMLElement;
  private endKicker: HTMLElement;
  private endTitle: HTMLElement;
  private endBody: HTMLElement;
  private endStats: HTMLElement;
  private endBlessings: HTMLElement;
  private banner: HTMLElement;
  private badge: HTMLElement;
  private settingsDrawer: HTMLElement;
  private moodBtn: HTMLButtonElement;
  private qualityBtn: HTMLButtonElement;
  private optQuality: HTMLSelectElement;
  private optMood: HTMLSelectElement;
  private optShake: HTMLInputElement;
  private optFlash: HTMLInputElement;
  private optContrast: HTMLInputElement;
  private optLargeHud: HTMLInputElement;
  private optGentle: HTMLInputElement;
  private optDeadzone: HTMLInputElement;
  private deadReadout: HTMLElement;
  private optRumble: HTMLInputElement;
  private optLayout: HTMLSelectElement;
  private hint: HTMLElement;
  private minimap: HTMLCanvasElement;
  private mapScreen: HTMLElement;
  private mapCanvas: HTMLCanvasElement;
  private mapWarps: HTMLElement;
  private mapObjective: HTMLElement;
  private questTracker: HTMLElement;
  private questStepLabel: HTMLElement;
  private questTitle: HTMLElement;
  private questHint: HTMLElement;
  private questControls: HTMLElement;
  private sideQuestLines: HTMLElement;
  private questArrow: HTMLElement;
  private questArrowHead: HTMLElement;
  private questDistance: HTMLElement;
  private bossName: HTMLElement;
  private focusEl: HTMLElement | null = null;
  private questTarget: { x: number; z: number } | null = null;
  private questKey = '';
  private sideQuestKey = '';
  private sideQuestCount = 0;
  private mainQuestActive = false;
  private questCompact = false;
  private questEnabled = true;
  private glyph: (action: string) => string = (action) => action;
  private glyphScheme: 'keyboard' | 'xbox' | 'playstation' = 'keyboard';
  private reducedMotion = false;
  private questPingUntil = 0;
  private questToastQueue: { title: string; sub: string }[] = [];
  private toastQuestActive = false;

  private toastUntil = 0;
  private rendererLabel = '';
  private callbacks: HudCallbacks | null = null;
  private currentOffer: CharmSpec[] = [];
  private coachId: string | null = null;
  private activeModifier: RunModifier = 'standard';

  constructor() {
    this.hearts = must('#hearts');
    this.timerPill = must('#timer-pill');
    this.scorePill = must('#score-pill');
    this.shardPill = must('#shard-pill');
    this.relicPill = must('#relic-pill');
    this.motePill = must('#mote-pill');
    this.pouncePill = must('#pounce-pill');
    this.modPill = must('#mod-pill');
    this.comboPill = must('#combo-pill');
    this.objective = must('#objective');
    this.pause = must('#pause');
    this.help = must('#help');
    this.coach = must('#coach');
    this.coachTitle = must('#coach-title');
    this.coachBody = must('#coach-body');
    this.touchUi = must('#touch-ui');
    this.modifierRow = must('#modifier-row');
    this.optVolume = must('#opt-volume') as HTMLInputElement;
    this.volReadout = must('#vol-readout');
    this.optMusic = must('#set-music') as HTMLInputElement;
    this.musicReadout = must('#music-readout');
    this.optSfx = must('#set-sfx') as HTMLInputElement;
    this.sfxReadout = must('#sfx-readout');
    this.optMotion = must('#opt-motion') as HTMLInputElement;
    this.optTouch = must('#opt-touch') as HTMLSelectElement;
    this.optDifficulty = must('#opt-difficulty') as HTMLSelectElement;
    this.optTextSpeed = must('#opt-textspeed') as HTMLSelectElement;
    this.titleStoryMeta = must('#title-story-meta');
    this.charmStrip = must('#charm-strip');
    this.boss = must('#boss');
    this.bossFill = must('#boss-fill');
    this.poiseTrack = must('#poise-track');
    this.poiseFill = must('#poise-fill');
    this.zonePill = must('#zone-pill');
    this.toast = must('#toast');
    this.manual = must('#manual');
    this.title = must('#title');
    this.titleMeta = must('#title-meta');
    this.titleBlessings = must('#title-blessings');
    this.charmModal = must('#charm-modal');
    this.charmCards = must('#charm-cards');
    this.end = must('#end');
    this.endRank = must('#end-rank');
    this.endKicker = must('#end-kicker');
    this.endTitle = must('#end-title');
    this.endBody = must('#end-body');
    this.endStats = must('#end-stats');
    this.endBlessings = must('#end-blessings');
    this.banner = must('#banner');
    this.badge = must('#badge');
    this.settingsDrawer = must('#settings-drawer');
    this.moodBtn = must('#mood-btn') as HTMLButtonElement;
    this.qualityBtn = must('#quality-btn') as HTMLButtonElement;
    this.optQuality = must('#opt-quality') as HTMLSelectElement;
    this.optMood = must('#opt-mood') as HTMLSelectElement;
    this.optShake = must('#opt-shake') as HTMLInputElement;
    this.optFlash = must('#opt-flash') as HTMLInputElement;
    this.optContrast = must('#opt-contrast') as HTMLInputElement;
    this.optLargeHud = must('#opt-large-hud') as HTMLInputElement;
    this.optGentle = must('#opt-gentle') as HTMLInputElement;
    this.optDeadzone = must('#opt-deadzone') as HTMLInputElement;
    this.deadReadout = must('#dead-readout');
    this.optRumble = must('#opt-rumble') as HTMLInputElement;
    this.optLayout = must('#opt-layout') as HTMLSelectElement;
    this.hint = must('#hint');
    this.minimap = must('#minimap') as HTMLCanvasElement;
    this.mapScreen = must('#map-screen');
    this.mapCanvas = must('#map-canvas') as HTMLCanvasElement;
    this.mapWarps = must('#map-warps');
    this.mapObjective = must('#map-objective');
    this.questTracker = must('#quest-tracker');
    this.questStepLabel = must('#quest-step');
    this.questTitle = must('#quest-title');
    this.questHint = must('#quest-hint');
    this.questControls = must('#quest-controls');
    this.sideQuestLines = must('#side-quest-lines');
    this.questArrow = must('#quest-arrow');
    this.questArrowHead = must('#quest-arrow-head');
    this.questDistance = must('#quest-distance');
    this.bossName = must('#boss-name');
    this.minimap.hidden = true;
    this.mapCanvas.hidden = true;

    must('#settings-btn').addEventListener('click', () => this.callbacks?.onFullSettings());
    this.moodBtn.addEventListener('click', () => {
      const order: MoodId[] = ['morning', 'dusk', 'moonlit', 'sunshower'];
      const cur = this.optMood.value as MoodId;
      const next = order[(order.indexOf(cur) + 1) % order.length];
      this.callbacks?.onMoodChange(next);
    });
    this.qualityBtn.addEventListener('click', () => {
      const order: QualityTier[] = ['low', 'medium', 'high', 'ultra'];
      const cur = this.optQuality.value as QualityTier;
      const next = order[(order.indexOf(cur) + 1) % order.length];
      this.callbacks?.onQualityChange(next);
    });
    this.optQuality.addEventListener('change', () => {
      this.callbacks?.onQualityChange(this.optQuality.value as QualityTier);
    });
    this.optMood.addEventListener('change', () => {
      this.callbacks?.onMoodChange(this.optMood.value as MoodId);
    });
    this.optShake.addEventListener('change', () => {
      this.callbacks?.onSettingsChange({ reducedShake: this.optShake.checked });
    });
    this.optFlash.addEventListener('change', () => {
      this.callbacks?.onSettingsChange({ reducedFlash: this.optFlash.checked });
    });
    this.optContrast.addEventListener('change', () => {
      this.callbacks?.onSettingsChange({ highContrast: this.optContrast.checked });
    });
    this.optLargeHud.addEventListener('change', () => {
      this.callbacks?.onSettingsChange({ largeHud: this.optLargeHud.checked });
    });
    this.optGentle.addEventListener('change', () => {
      this.callbacks?.onSettingsChange({ gentleMode: this.optGentle.checked });
    });
    this.optMotion.addEventListener('change', () => {
      this.callbacks?.onSettingsChange({ reducedMotion: this.optMotion.checked });
    });
    this.optVolume.addEventListener('input', () => {
      const masterVolume = Number(this.optVolume.value) / 100;
      this.volReadout.textContent = `${this.optVolume.value}%`;
      this.callbacks?.onSettingsChange({ masterVolume });
    });
    this.optMusic.addEventListener('input', () => {
      const musicVolume = Number(this.optMusic.value) / 100;
      this.musicReadout.textContent = `${this.optMusic.value}%`;
      this.callbacks?.onSetMusicVolume(musicVolume);
    });
    this.optSfx.addEventListener('input', () => {
      const sfxVolume = Number(this.optSfx.value) / 100;
      this.sfxReadout.textContent = `${this.optSfx.value}%`;
      this.callbacks?.onSetSfxVolume(sfxVolume);
    });
    this.optTouch.addEventListener('change', () => {
      this.callbacks?.onSettingsChange({ touchControls: this.optTouch.value as TouchMode });
    });
    this.optDifficulty.addEventListener('change', () => {
      this.callbacks?.onDifficultyChange(this.optDifficulty.value as CodexSave['difficulty']);
    });
    this.optTextSpeed.addEventListener('change', () => {
      this.callbacks?.onTextSpeedChange(this.optTextSpeed.value as CodexSave['textSpeed']);
    });
    must('#journal-btn').addEventListener('click', () => this.callbacks?.onJournal());
    must('#title-journal').addEventListener('click', () => this.callbacks?.onJournal());
    must('#title-achievements').addEventListener('click', () => this.callbacks?.onAchievements());
    this.optDeadzone.addEventListener('input', () => {
      const deadzone = Number(this.optDeadzone.value) / 100;
      this.deadReadout.textContent = `${this.optDeadzone.value}%`;
      this.callbacks?.onSettingsChange({ deadzone });
    });
    this.optRumble.addEventListener('change', () => {
      this.callbacks?.onSettingsChange({ rumble: this.optRumble.checked });
    });
    this.optLayout.addEventListener('change', () => {
      const padLayout: PadLayout = this.optLayout.value === 'shield' ? 'shield' : 'garden';
      this.callbacks?.onSettingsChange({ padLayout });
    });
    must('#continue').addEventListener('click', () => this.callbacks?.onContinue());
    must('#map-close').addEventListener('click', () => this.callbacks?.onMapClose());
    must('#new-run').addEventListener('click', () => this.callbacks?.onNewRun());
    must('#replay-seed').addEventListener('click', () => this.callbacks?.onReplaySeed());
    must('#resume').addEventListener('click', () => this.callbacks?.onResume());
    must('#abandon').addEventListener('click', () => this.callbacks?.onAbandon());
    must('#pause-restart').addEventListener('click', () => this.callbacks?.onNewRun());
    must('#pause-settings').addEventListener('click', () => this.callbacks?.onFullSettings());
    must('#pause-graphics').addEventListener('click', () => this.toggleSettings(true));
    must('#pause-journal').addEventListener('click', () => this.callbacks?.onJournal());
    must('#pause-map').addEventListener('click', () => this.callbacks?.onPauseMap());
    must('#map-drop-pin').addEventListener('click', () => this.callbacks?.onDropMarker());
    must('#map-remove-pin').addEventListener('click', () => this.callbacks?.onRemoveMarker());
    this.pause.addEventListener('click', (event) => {
      if (event.target instanceof HTMLElement && event.target.closest('button')) this.callbacks?.onUiSound('confirm');
    });
    must('#title-help').addEventListener('click', (event) => {
      event.stopPropagation();
      this.showHelp(true);
    });
    must('#pause-help').addEventListener('click', () => this.showHelp(true));
    must('#help-close').addEventListener('click', () => this.showHelp(false));
    must('#coach-ok').addEventListener('click', () => {
      if (this.coachId) this.callbacks?.onDismissHint(this.coachId);
      this.coach.hidden = true;
      this.coachId = null;
    });
    this.bindTouch(must('#stick'), must('#stick-knob'));
  }

  /** Pointer joystick and face buttons. Wired once; the game supplies the input bus. */
  attachInput(input: Input): void {
    const press = (el: string, down: () => void, up?: () => void) => {
      const node = must(el);
      node.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        node.setPointerCapture(event.pointerId);
        down();
      });
      const release = (event: Event) => {
        event.preventDefault();
        up?.();
      };
      node.addEventListener('pointerup', release);
      node.addEventListener('pointercancel', release);
    };
    press('#touch-attack', () => input.pulseAttack(), () => input.releaseAttack());
    press('#touch-heavy', () => input.pulseHeavy(), () => input.releaseHeavy());
    press('#touch-dodge', () => input.pulseDodge());
    press('#touch-pounce', () => input.pulsePounce());
    press('#touch-burrow', () => input.pulseBurrow());
    press('#touch-glide', () => input.pulseGlide());
    press('#touch-map', () => input.pulseMap());
    press('#touch-pause', () => input.pulseMenu());
    press(
      '#touch-sight',
      () => input.pulseSight(true),
      () => input.pulseSight(false),
    );
    press(
      '#touch-block',
      () => input.setVirtualBlock(true),
      () => input.setVirtualBlock(false),
    );
    this.touchMove = (x, y) => input.setVirtualMove(x, y);
  }

  private touchMove: (x: number, y: number) => void = () => {};

  private bindTouch(stick: HTMLElement, knob: HTMLElement): void {
    let pointer = -1;
    const place = (event: PointerEvent) => {
      const rect = stick.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = event.clientX - cx;
      let dy = event.clientY - cy;
      const max = rect.width * 0.38;
      const len = Math.hypot(dx, dy) || 1;
      const clamped = Math.min(max, len);
      dx = (dx / len) * clamped;
      dy = (dy / len) * clamped;
      knob.style.left = `${rect.width / 2 + dx - 24}px`;
      knob.style.top = `${rect.height / 2 + dy - 24}px`;
      this.touchMove(dx / max, -dy / max);
    };
    const reset = () => {
      pointer = -1;
      knob.style.left = '32px';
      knob.style.top = '32px';
      this.touchMove(0, 0);
    };
    stick.addEventListener('pointerdown', (event) => {
      pointer = event.pointerId;
      stick.setPointerCapture(event.pointerId);
      place(event);
    });
    stick.addEventListener('pointermove', (event) => {
      if (event.pointerId !== pointer) return;
      place(event);
    });
    stick.addEventListener('pointerup', reset);
    stick.addEventListener('pointercancel', reset);
  }

  bind(callbacks: HudCallbacks): void {
    this.callbacks = callbacks;
  }

  setRenderer(label: string): void {
    this.rendererLabel = label;
    this.badge.textContent = label;
  }

  setPerf(fps: number, gamepad: boolean, seed: number): void {
    const padTag = gamepad ? ' · PAD' : '';
    this.badge.textContent = `${this.rendererLabel} · ${Math.round(fps)} FPS · #${seed}${padTag}`;
  }

  syncSettings(settings: PlayerSettings, quality: QualityTier, mood: MoodSpec): void {
    this.optQuality.value = quality;
    this.qualityBtn.textContent = quality[0].toUpperCase() + quality.slice(1);
    this.optMood.value = mood.id;
    this.moodBtn.textContent = `☀ ${mood.name.split(' ')[0]}`;
    this.optShake.checked = settings.reducedShake;
    this.optFlash.checked = settings.reducedFlash;
    this.optContrast.checked = settings.highContrast;
    this.optLargeHud.checked = settings.largeHud;
    this.optGentle.checked = settings.gentleMode;
    this.optMotion.checked = settings.reducedMotion;
    const pct = Math.round(Math.min(1, Math.max(0, settings.masterVolume)) * 100);
    this.optVolume.value = String(pct);
    this.volReadout.textContent = `${pct}%`;
    const audioSettings = settings as AudioSettings;
    const musicPct = Math.round(Math.min(1, Math.max(0, audioSettings.musicVolume ?? 0.8)) * 100);
    this.optMusic.value = String(musicPct);
    this.musicReadout.textContent = `${musicPct}%`;
    const sfxPct = Math.round(Math.min(1, Math.max(0, audioSettings.sfxVolume ?? 0.8)) * 100);
    this.optSfx.value = String(sfxPct);
    this.sfxReadout.textContent = `${sfxPct}%`;
    this.optTouch.value = settings.touchControls;
    const deadPct = Math.round(settings.deadzone * 100);
    this.optDeadzone.value = String(deadPct);
    this.deadReadout.textContent = `${deadPct}%`;
    this.optRumble.checked = settings.rumble;
    this.optLayout.value = settings.padLayout;
    this.reducedMotion = settings.reducedMotion;
    document.body.classList.toggle('large-hud', settings.largeHud);
    document.body.classList.toggle('reduced-motion', settings.reducedMotion);
  }

  syncCodex(difficulty: CodexSave['difficulty'], textSpeed: CodexSave['textSpeed'], cycle: number): void {
    this.optDifficulty.value = difficulty;
    this.optTextSpeed.value = textSpeed;
    const name = difficulty[0].toUpperCase() + difficulty.slice(1);
    this.titleStoryMeta.textContent = `Difficulty: ${name}${cycle > 0 ? ` · NG+ ${cycle}` : ''}`;
  }

  toggleSettings(force?: boolean): void {
    this.settingsDrawer.hidden = force !== undefined ? !force : !this.settingsDrawer.hidden;
  }

  showTitle(show: boolean, store?: ProgressionStore): void {
    this.title.hidden = !show;
    if (show && store) this.renderTitleMeta(store);
    if (show) {
      const start = must('#start');
      start.focus();
      this.markFocus(start);
    }
  }

  renderTitleMeta(store: ProgressionStore): void {
    const d = store.data;
    this.activeModifier = d.lastModifier;
    const row = store.modifierRecord(d.lastModifier);
    const modName = MODIFIERS.find((m) => m.id === d.lastModifier)?.name ?? 'Standard';
    const best = row.bestTimeSec !== null ? `${modName} best ${formatTime(row.bestTimeSec)}` : `${modName}: no clear yet`;
    const pounce = d.pounceUnlocked ? 'Foxfire Pounce learned' : 'Pounce still hidden in the fen';
    this.titleMeta.textContent = `✦ ${d.shards} shards · ${d.victories}/${d.totalRuns} clears · ${best} · score ${row.bestScore} · ${pounce} · fen rites ${d.fenQuestsCleared}`;
    this.renderModifierRow();
    this.renderBlessingGrid(this.titleBlessings, store);
  }

  private renderModifierRow(): void {
    this.modifierRow.innerHTML = '';
    for (const mod of MODIFIERS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mod-chip';
      btn.setAttribute('aria-pressed', mod.id === this.activeModifier ? 'true' : 'false');
      btn.innerHTML = `<strong>${mod.name}</strong><span>${mod.blurb}</span>`;
      btn.addEventListener('click', (event) => {
        event.stopPropagation();
        this.activeModifier = mod.id;
        this.renderModifierRow();
        this.callbacks?.onModifier(mod.id);
      });
      this.modifierRow.append(btn);
    }
  }

  private renderBlessingGrid(container: HTMLElement, store: ProgressionStore): void {
    container.innerHTML = '';
    for (const b of BLESSINGS) {
      const rank = store.rank(b.id);
      const maxed = rank >= b.maxRank;
      const price = store.blessingPrice(b.id);
      const canBuy = !maxed && store.data.shards >= price;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'blessing-btn';
      btn.disabled = !canBuy;
      btn.innerHTML = `
        <div class="blessing-top">
          <span>${b.name} (${rank}/${b.maxRank})</span>
          <span>${maxed ? 'MAX' : `✦ ${price}`}</span>
        </div>
        <div class="blessing-desc">${b.desc}</div>
      `;
      btn.addEventListener('click', () => this.callbacks?.onBuyBlessing(b.id));
      container.append(btn);
    }
  }

  setHearts(hp: number, max: number): void {
    if (this.hearts.children.length !== max) {
      this.hearts.innerHTML = '';
      for (let i = 0; i < max; i++) {
        const s = document.createElement('span');
        s.textContent = '♥';
        this.hearts.append(s);
      }
    }
    const nodes = this.hearts.children;
    for (let i = 0; i < nodes.length; i++) {
      nodes[i].classList.toggle('on', i < hp);
      nodes[i].classList.toggle('off', i >= hp);
    }
  }

  setQuest(step: QuestStep | null, index: number, total: number, device: PromptDevice): void {
    const promptKey = `${this.glyphScheme}|${this.glyph('questTracker')}|${this.glyph('questPing')}|${this.glyph('map')}`;
    const key = step ? `${step.id}|${index}|${total}|${device}|${promptKey}` : `done|${device}|${promptKey}`;
    if (key === this.questKey) return;
    this.questKey = key;
    this.mainQuestActive = step !== null;
    this.updateQuestVisibility();
    this.questTarget = step ? { x: step.target.x, z: step.target.z } : null;
    if (!step) {
      this.questStepLabel.textContent = this.sideQuestCount > 0 ? 'Side quests' : '';
      this.questTitle.textContent = '';
      this.questHint.textContent = '';
      this.questControls.textContent = '';
      this.mapObjective.textContent = 'Objective: the garden quest chain is complete.';
      return;
    }
    this.questStepLabel.textContent = `Objective ${index + 1}/${total}`;
    this.questTitle.textContent = step.title;
    this.questHint.textContent = step.hint;
    this.questControls.textContent = device === 'touch'
      ? 'Map shows the current objective'
      : this.glyphScheme === 'keyboard'
        ? `${this.glyph('questTracker')} compact · ${this.glyph('questPing')} re-ping · ${this.glyph('map')} map`
        : `${this.glyph('questPing')} re-ping · ${this.glyph('map')} map`;
    this.mapObjective.textContent = `Objective ${index + 1}/${total}: ${step.title} — ${step.hint}`;
  }

  setSideQuests(lines: readonly string[]): void {
    const key = lines.join('\n');
    if (key === this.sideQuestKey) return;
    this.sideQuestKey = key;
    this.sideQuestCount = lines.length;
    const rows = lines.map((line) => {
      const row = document.createElement('div');
      row.className = 'side-quest-line';
      row.textContent = line;
      return row;
    });
    this.sideQuestLines.replaceChildren(...rows);
    if (!this.mainQuestActive) this.questStepLabel.textContent = lines.length > 0 ? 'Side quests' : '';
    this.updateQuestVisibility();
  }

  private updateQuestVisibility(): void {
    this.questTracker.hidden = !this.questEnabled || (!this.mainQuestActive && this.sideQuestCount === 0);
  }

  setQuestTrackerVisible(visible: boolean): void {
    this.questEnabled = visible;
    this.updateQuestVisibility();
  }

  toggleQuestCompact(): boolean {
    this.questCompact = !this.questCompact;
    this.questTracker.classList.toggle('compact', this.questCompact);
    return this.questCompact;
  }

  setQuestArrow(point: { x: number; y: number; angle: number; distance: number } | null): void {
    this.questArrow.hidden = point === null;
    if (!point) return;
    this.questArrow.style.left = `${point.x}px`;
    this.questArrow.style.top = `${point.y}px`;
    this.questArrowHead.style.transform = `rotate(${point.angle}rad)`;
    this.questDistance.textContent = `${Math.max(0, Math.round(point.distance))} m`;
  }

  pingQuestArrow(): void {
    this.questArrow.classList.remove('ping');
    void this.questArrow.offsetWidth;
    this.questArrow.classList.add('ping');
    this.questPingUntil = performance.now() + 450;
  }

  setRunStats(opts: {
    timeSec: number;
    score: number;
    shards: number;
    secrets: readonly string[];
    motes: number;
    combo: number;
    route: string;
    zone: string;
    moodName: string;
    objective: string;
    modifier: RunModifier;
    rushLate: boolean;
    pounce: 'hidden' | 'ready' | 'cooling';
    pounceRatio: number;
  }): void {
    this.timerPill.textContent = formatTime(opts.timeSec);
    this.timerPill.classList.toggle('late', opts.rushLate);
    this.scorePill.textContent = `${opts.score} pts`;
    this.shardPill.textContent = `✦ ${opts.shards}`;
    this.relicPill.textContent = `◈ ${countSecrets(opts.secrets)}/${SECRET_TOTAL}`;
    this.motePill.textContent = `dew ${opts.motes}/${MOTE_GOAL}`;
    const route = opts.route.length >= 2 ? ` ${opts.route}` : ' COMBO';
    this.comboPill.hidden = opts.combo <= 1 && opts.route.length < 2;
    this.comboPill.textContent = `x${Math.max(1, opts.combo)}${route}`;
    this.zonePill.textContent = `${opts.zone} · ${opts.moodName}`;
    const mod = MODIFIERS.find((m) => m.id === opts.modifier);
    this.modPill.hidden = opts.modifier === 'standard';
    this.modPill.textContent = mod?.name ?? '';
    this.objective.hidden = opts.objective.length === 0;
    this.objective.textContent = opts.objective;
    this.pouncePill.hidden = opts.pounce === 'hidden';
    this.pouncePill.classList.toggle('ready', opts.pounce === 'ready');
    this.pouncePill.textContent = opts.pounce === 'ready' ? 'Pounce ready' : `Pounce ${Math.ceil(opts.pounceRatio * 10) / 10}s`;
  }

  showCoach(id: string, title: string, body: string, alreadySeen: boolean): void {
    if (alreadySeen || this.coachId === id) return;
    if (!this.coach.hidden && this.coachId && this.coachId !== id) return;
    this.coachId = id;
    this.coachTitle.textContent = title;
    this.coachBody.textContent = body;
    this.coach.hidden = false;
  }

  showPause(show: boolean): void {
    this.pause.hidden = !show;
    if (show) {
      const resume = must('#resume');
      resume.focus();
    }
  }

  showHelp(show: boolean): void {
    this.help.hidden = !show;
    if (show) {
      const close = must('#help-close');
      close.focus();
      this.markFocus(close);
      return;
    }
    if (!this.title.hidden) {
      const start = must('#start');
      start.focus();
      this.markFocus(start);
    } else if (!this.pause.hidden) {
      const resume = must('#resume');
      resume.focus();
      this.markFocus(resume);
    }
  }

  helpOpen(): boolean {
    return !this.help.hidden;
  }

  setTouchVisible(on: boolean): void {
    this.touchUi.hidden = !on;
    document.body.classList.toggle('touch-on', on);
    if (!on) this.touchMove(0, 0);
  }

  setBuild(build: BuildState, charmLookup: (id: CharmId) => CharmSpec): void {
    this.charmStrip.innerHTML = '';
    for (const id of build.charms) {
      const c = charmLookup(id);
      const chip = document.createElement('span');
      chip.className = 'charm-chip';
      chip.textContent = `${c.icon} ${c.name}`;
      this.charmStrip.append(chip);
    }
    for (const synId of build.synergies) {
      const syn = SYNERGIES.find((s) => s.id === synId);
      if (!syn) continue;
      const chip = document.createElement('span');
      chip.className = 'charm-chip synergy';
      chip.textContent = `★ ${syn.name}`;
      this.charmStrip.append(chip);
    }
  }

  setBoss(name: string | null, ratio: number, poise: number | null, broken = false): void {
    this.boss.hidden = name === null;
    if (name !== null) {
      this.bossName.textContent = broken ? `${name} · stagger` : name;
      this.bossFill.style.width = `${Math.max(0, Math.min(1, ratio)) * 100}%`;
    }
    const showPoise = name !== null && poise !== null;
    this.poiseTrack.hidden = !showPoise;
    if (showPoise && poise !== null) {
      this.poiseFill.style.width = `${Math.max(0, Math.min(1, poise)) * 100}%`;
      this.poiseTrack.classList.toggle('broken', broken);
    }
  }

  setHint(
    device: PromptDevice,
    layout: PadLayout,
    glyph?: (action: string) => string,
    scheme: 'keyboard' | 'xbox' | 'playstation' = 'keyboard',
  ): void {
    if (glyph) this.glyph = glyph;
    this.glyphScheme = scheme;
    const g = this.glyph;
    let line: string;
    if (device === 'touch') {
      line = 'Stick move · Light · Heavy · Dodge · Block · Leap · Burrow · Sight · Glide · Map · Pause · Journal button';
    } else if (scheme === 'keyboard') {
      line = `${g('moveUp')}/${g('moveLeft')}/${g('moveDown')}/${g('moveRight')} move · ${g('attack')} light · ${g('heavy')} heavy · ${g('dodge')} dodge · ${g('block')} parry · ${g('pounce')} pounce · ${g('burrow')} burrow · ${g('sight')} sight · ${g('glide')} glide · ${g('interact')} interact · ${g('map')} map · ${g('journal')} journal · ${g('pause')} pause`;
    } else {
      const sight = layout === 'garden' ? g('sight') : scheme === 'playstation' ? 'L1' : 'LB';
      const block = layout === 'garden' ? g('block') : scheme === 'playstation' ? '△' : 'Y';
      line = `Stick move · ${g('attack')}/${g('interact')} light · ${g('heavy')} heavy · ${g('dodge')} dodge · ${block} block · ${g('burrow')} burrow · ${sight} sight · ${g('glide')} glide · ${g('pounce')} pounce · ${g('map')} map · ${g('pause')} pause · ${g('questPing')} quest ping`;
    }
    if (this.hint.textContent !== line) this.hint.textContent = line;
  }

  setContinue(shrineId: string | null): void {
    const btn = must('#continue');
    btn.hidden = !shrineId;
    const shrine = SHRINES.find((s) => s.id === shrineId);
    btn.textContent = shrine ? `Continue · ${shrine.name}` : 'Continue';
  }

  settingsClosed(): boolean {
    return this.settingsDrawer.hidden;
  }

  showMap(show: boolean, warps: { id: string; name: string; lit: boolean }[] = []): void {
    this.mapScreen.hidden = !show;
    if (!show) return;
    this.mapWarps.innerHTML = '';
    for (const warp of warps) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'secondary';
      btn.disabled = !warp.lit;
      btn.textContent = warp.lit ? warp.name : `${warp.name} (dark)`;
      btn.addEventListener('click', () => {
        if (warp.lit) this.callbacks?.onWarp(warp.id);
      });
      this.mapWarps.append(btn);
    }
    must('#map-close').focus();
    this.markFocus(must('#map-close'));
  }

  setMapStatus(text: string, customCount: number): void {
    this.mapObjective.textContent = text;
    must('#map-custom-count').textContent = `${customCount}/8 pins`;
  }

  hudRects(includeMapPanel = false): Rect[] {
    // The full map is modal: it only has to clear the top bars, the key hint and its own panel.
    // Side panels (objective, tracker, coach) are hidden behind it, so they must not squeeze it into a strip.
    const selectors = includeMapPanel
      ? ['#hud', '#zone-pill', '#top-controls', '#hint', '#map-screen .card']
      : ['#hud', '#zone-pill', '#objective', '#quest-tracker', '#top-controls', '#hint', '#badge', '#manual', '#coach'];
    const rects: Rect[] = [];
    for (const selector of selectors) {
      const element = document.querySelector(selector);
      if (!(element instanceof HTMLElement) || element.hidden || element.getClientRects().length === 0) continue;
      const rect = element.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      rects.push({ x: rect.left, y: rect.top, w: rect.width, h: rect.height });
    }
    return rects;
  }

  paintMap(cells: Set<number>, x: number, z: number, lit: readonly string[]): void {
    this.drawMap(this.minimap, cells, x, z, lit);
    if (!this.mapScreen.hidden) this.drawMap(this.mapCanvas, cells, x, z, lit);
  }

  moveFocus(dir: NavDir): void {
    const root = this.navRoot();
    if (!root) return;
    const nodes = this.navNodes(root);
    if (nodes.length === 0) return;
    const current = this.focusEl && nodes.includes(this.focusEl) ? this.focusEl : nodes[0];
    if ((dir === 'left' || dir === 'right') && (current instanceof HTMLInputElement && current.type === 'range' || current instanceof HTMLSelectElement)) {
      this.nudgeControl(current, dir === 'right' ? 1 : -1);
      this.markFocus(current);
      return;
    }
    const index = Math.max(0, nodes.indexOf(current));
    const next = dir === 'up' || dir === 'left' ? nodes[(index - 1 + nodes.length) % nodes.length] : nodes[(index + 1) % nodes.length];
    next.focus();
    this.markFocus(next);
    this.callbacks?.onUiSound('move');
  }

  activateFocus(): void {
    const root = this.navRoot();
    if (!root) return;
    const nodes = this.navNodes(root);
    const current = this.focusEl && nodes.includes(this.focusEl) ? this.focusEl : (document.activeElement instanceof HTMLElement ? document.activeElement : nodes[0]);
    if (!current || !root.contains(current)) return;
    if (current instanceof HTMLInputElement && current.type === 'checkbox') {
      current.checked = !current.checked;
      current.dispatchEvent(new Event('change', { bubbles: true }));
      this.markFocus(current);
      return;
    }
    current.click();
  }

  cancelTop(): void {
    this.callbacks?.onUiSound('back');
    if (!this.help.hidden) {
      this.showHelp(false);
      return;
    }
    if (!this.mapScreen.hidden) {
      this.callbacks?.onMapClose();
      return;
    }
    if (!this.settingsDrawer.hidden) {
      this.toggleSettings(false);
      return;
    }
    if (!this.pause.hidden) this.callbacks?.onResume();
  }

  private navRoot(): HTMLElement | null {
    if (!this.help.hidden) return this.help;
    if (!this.mapScreen.hidden) return this.mapScreen;
    if (!this.charmModal.hidden) return this.charmModal;
    if (!this.settingsDrawer.hidden) return this.settingsDrawer;
    if (!this.pause.hidden) return this.pause;
    if (!this.end.hidden) return this.end;
    if (!this.title.hidden) return this.title;
    return null;
  }

  private navNodes(root: HTMLElement): HTMLElement[] {
    return [...root.querySelectorAll<HTMLElement>('button, input, select')].filter((el) => {
      if (el.hidden || el.hasAttribute('disabled')) return false;
      return el.getClientRects().length > 0;
    });
  }

  private markFocus(el: HTMLElement): void {
    this.focusEl?.classList.remove('pad-focus');
    this.focusEl = el;
    el.classList.add('pad-focus');
  }

  private nudgeControl(el: HTMLInputElement | HTMLSelectElement, dir: number): void {
    if (el instanceof HTMLSelectElement) {
      const next = Math.min(el.options.length - 1, Math.max(0, el.selectedIndex + dir));
      if (next !== el.selectedIndex) {
        el.selectedIndex = next;
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }
      return;
    }
    const min = Number(el.min || 0);
    const max = Number(el.max || 100);
    const step = Number(el.step || 1) || 1;
    const value = Math.min(max, Math.max(min, Number(el.value) + dir * Math.max(step, (max - min) / 20)));
    el.value = String(Math.round(value));
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  private drawMap(canvas: HTMLCanvasElement, cells: Set<number>, x: number, z: number, lit: readonly string[]): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#243044';
    ctx.fillRect(0, 0, w, h);
    const cw = w / MAP_COLS;
    const ch = h / MAP_ROWS;
    ctx.fillStyle = '#8fbf8a';
    for (const index of cells) {
      const col = index % MAP_COLS;
      const row = Math.floor(index / MAP_COLS);
      ctx.fillRect(col * cw, row * ch, cw + 0.5, ch + 0.5);
    }
    for (const shrine of SHRINES) {
      const col = (shrine.x - MAP_ORIGIN_X) / MAP_CELL;
      const row = (shrine.z - MAP_ORIGIN_Z) / MAP_CELL;
      ctx.fillStyle = lit.includes(shrine.id) ? '#ffe08a' : '#6d6458';
      ctx.beginPath();
      ctx.arc(col * cw, row * ch, Math.max(2, cw * 0.45), 0, Math.PI * 2);
      ctx.fill();
    }
    if (this.questTarget) {
      const col = Math.floor((this.questTarget.x - MAP_ORIGIN_X) / MAP_CELL);
      const row = Math.floor((this.questTarget.z - MAP_ORIGIN_Z) / MAP_CELL);
      const alpha = this.reducedMotion ? 0.9 : 0.65 + Math.sin(performance.now() / 240) * 0.3;
      ctx.strokeStyle = `rgba(255, 220, 110, ${alpha})`;
      ctx.lineWidth = Math.max(1.5, cw * 0.18);
      ctx.strokeRect(col * cw + 1, row * ch + 1, Math.max(1, cw - 2), Math.max(1, ch - 2));
    }
    const px = ((x - MAP_ORIGIN_X) / MAP_CELL) * cw;
    const pz = ((z - MAP_ORIGIN_Z) / MAP_CELL) * ch;
    ctx.fillStyle = '#ff7a3c';
    ctx.fillRect(px - 2, pz - 2, 4, 4);
  }

  showCharmOffer(offer: CharmSpec[], build: BuildState): void {
    this.currentOffer = offer;
    this.charmCards.innerHTML = '';
    offer.forEach((c, idx) => {
      const synMatch = SYNERGIES.find(
        (s) =>
          !build.hasSynergy(s.id) &&
          ((s.pair[0] === c.id && build.has(s.pair[1])) || (s.pair[1] === c.id && build.has(s.pair[0]))),
      );
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'charm-card';
      btn.innerHTML = `
        <div class="charm-head">
          <span class="charm-icon" style="background:${c.color}">${c.icon}</span>
          <span class="charm-slot">[${idx + 1}] ${c.slot}</span>
        </div>
        <div class="charm-title">${c.name}</div>
        <p class="charm-desc">${c.desc}</p>
        ${synMatch ? `<div class="charm-syn-hint">★ Unlocks Duo Synergy: ${synMatch.name}!</div>` : ''}
      `;
      btn.addEventListener('click', () => this.callbacks?.onCharmPick(c.id));
      this.charmCards.append(btn);
    });
    this.charmModal.hidden = false;
  }

  pickOfferIndex(index: number): boolean {
    if (this.charmModal.hidden || !this.currentOffer[index]) return false;
    this.callbacks?.onCharmPick(this.currentOffer[index].id);
    return true;
  }

  hideCharmOffer(): void {
    this.charmModal.hidden = true;
    this.currentOffer = [];
  }

  say(text: string, seconds = 2.8): void {
    this.toast.textContent = text;
    this.toastQuestActive = false;
    this.toast.classList.add('show');
    this.toastUntil = performance.now() + seconds * 1000;
  }

  questToast(title: string, sub: string): void {
    if (this.toastQuestActive && performance.now() < this.toastUntil) {
      this.questToastQueue.push({ title, sub });
      return;
    }
    this.presentQuestToast(title, sub);
  }

  private presentQuestToast(title: string, sub: string): void {
    const heading = document.createElement('strong');
    heading.textContent = title;
    const detail = document.createElement('div');
    detail.className = 'quest-toast-sub';
    detail.textContent = sub;
    this.toast.replaceChildren(heading, detail);
    this.toastQuestActive = true;
    this.toast.classList.add('show');
    this.toastUntil = performance.now() + 3200;
  }

  tick(): void {
    if (this.questPingUntil > 0 && performance.now() > this.questPingUntil) {
      this.questArrow.classList.remove('ping');
      this.questPingUntil = 0;
    }
    if (this.toastUntil > 0 && performance.now() > this.toastUntil) {
      this.toast.classList.remove('show');
      this.toastUntil = 0;
      this.toastQuestActive = false;
      const next = this.questToastQueue.shift();
      if (next) this.presentQuestToast(next.title, next.sub);
    }
  }

  showManual(show: boolean): void {
    this.manual.hidden = !show;
  }

  showRecap(recap: RecapData, store: ProgressionStore): void {
    this.end.hidden = false;
    this.endRank.textContent = recap.rank;
    this.endKicker.textContent = `Seed #${recap.seed} · ${recap.moodName}`;
    this.endTitle.textContent = recap.won ? 'The Moss Warden rests' : 'The garden grows over you';
    const badges: string[] = [];
    if (recap.newBestTime) badges.push('NEW BEST TIME!');
    if (recap.newBestScore) badges.push('NEW HIGH SCORE!');
    const modName = MODIFIERS.find((m) => m.id === recap.modifier)?.name ?? 'Standard';
    this.endBody.textContent =
      (recap.won
        ? `${modName} clear. Earned ✦ ${recap.shardsEarned} Sun Shards (bank: ✦ ${store.data.shards}). `
        : `You kept ✦ ${recap.shardsEarned} Sun Shards (bank: ✦ ${store.data.shards}). `) +
      (recap.questDone ? 'The mothkeeper remembers you. ' : '') +
      (recap.paceNote ? `${recap.paceNote} ` : '') +
      badges.join(' ');

    this.endStats.innerHTML = `
      <div class="stat-box"><div class="stat-val">${formatTime(recap.timeSec)}</div><div class="stat-lbl">Time</div></div>
      <div class="stat-box"><div class="stat-val">${recap.score}</div><div class="stat-lbl">Score</div></div>
      <div class="stat-box"><div class="stat-val">x${recap.maxCombo}</div><div class="stat-lbl">Max Combo</div></div>
      <div class="stat-box"><div class="stat-val">${countSecrets(recap.secrets)}/${SECRET_TOTAL}</div><div class="stat-lbl">Secrets</div></div>
      <div class="stat-box"><div class="stat-val">${recap.motes}/${MOTE_GOAL}</div><div class="stat-lbl">Dew</div></div>
      <div class="stat-box"><div class="stat-val">${Math.round(recap.completion * 100)}%</div><div class="stat-lbl">Run</div></div>
      <div class="stat-box"><div class="stat-val">${Math.round(recap.mapPct * 100)}%</div><div class="stat-lbl">Map</div></div>
    `;
    this.renderBlessingGrid(this.endBlessings, store);
  }

  showBanner(text: string): void {
    this.banner.hidden = false;
    this.banner.textContent = text;
  }

  clearOverlays(): void {
    this.end.hidden = true;
    this.mapScreen.hidden = true;
    this.banner.hidden = true;
    this.manual.hidden = true;
    this.charmModal.hidden = true;
    this.settingsDrawer.hidden = true;
    this.pause.hidden = true;
    this.help.hidden = true;
    this.coach.hidden = true;
    this.questArrow.hidden = true;
    this.coachId = null;
  }
}

function must(sel: string): HTMLElement {
  const el = document.querySelector(sel);
  if (!(el instanceof HTMLElement)) throw new Error(`Missing ${sel}`);
  return el;
}
