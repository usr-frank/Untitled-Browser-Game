export class Hud {
  private hearts: HTMLElement;
  private boss: HTMLElement;
  private bossFill: HTMLElement;
  private toast: HTMLElement;
  private manual: HTMLElement;
  private title: HTMLElement;
  private end: HTMLElement;
  private endTitle: HTMLElement;
  private endBody: HTMLElement;
  private banner: HTMLElement;
  private vignette: HTMLElement;
  private badge: HTMLElement;
  private stats: HTMLElement;
  private offer: HTMLElement;
  private offerRow: HTMLElement;
  private metaLine: HTMLElement;
  private qualityButton: HTMLElement;
  private toastUntil = 0;

  constructor() {
    this.hearts = must('#hearts');
    this.boss = must('#boss');
    this.bossFill = must('#boss-fill');
    this.toast = must('#toast');
    this.manual = must('#manual');
    this.title = must('#title');
    this.end = must('#end');
    this.endTitle = must('#end-title');
    this.endBody = must('#end-body');
    this.banner = must('#banner');
    this.vignette = must('#vignette');
    this.badge = must('#badge');
    this.stats = must('#stats');
    this.offer = must('#offer');
    this.offerRow = must('#offer-row');
    this.metaLine = must('#meta-line');
    this.qualityButton = must('#quality');
    for (let i = 0; i < 5; i++) {
      const heart = document.createElement('span');
      heart.textContent = '♥';
      this.hearts.append(heart);
    }
  }

  setRenderer(label: string): void {
    this.badge.textContent = label;
  }

  showTitle(show: boolean): void {
    this.title.hidden = !show;
  }

  setHearts(hp: number, max: number): void {
    while (this.hearts.children.length < max) {
      const heart = document.createElement('span');
      heart.textContent = '♥';
      this.hearts.append(heart);
    }
    while (this.hearts.children.length > max && this.hearts.lastChild) this.hearts.lastChild.remove();
    const nodes = this.hearts.children;
    for (let i = 0; i < nodes.length; i++) {
      nodes[i].classList.toggle('on', i < hp);
      nodes[i].classList.toggle('off', i >= hp);
    }
    const missing = Math.max(0, max - hp) / max;
    this.vignette.style.opacity = String(missing * 0.85);
  }

  setBoss(name: string | null, ratio: number): void {
    this.boss.hidden = name === null;
    if (name !== null) this.bossFill.style.width = `${Math.max(0, Math.min(1, ratio)) * 100}%`;
  }

  say(text: string, seconds = 2.6): void {
    this.toast.textContent = text;
    this.toast.classList.add('show');
    this.toastUntil = performance.now() + seconds * 1000;
  }

  tick(): void {
    if (this.toastUntil > 0 && performance.now() > this.toastUntil) {
      this.toast.classList.remove('show');
      this.toastUntil = 0;
    }
  }

  showManual(show: boolean): void {
    this.manual.hidden = !show;
  }

  showDeath(): void {
    this.showSummary('The garden grows over you', 'Press R, or the button, to try the path again.');
  }

  showSummary(title: string, body: string): void {
    this.end.hidden = false;
    this.endTitle.textContent = title;
    this.endBody.textContent = body;
  }

  setStats(text: string): void {
    this.stats.textContent = text;
  }

  setMetaLine(text: string): void {
    this.metaLine.textContent = text;
  }

  setUnlocks(heart: boolean, ember: boolean, petals: number): void {
    const heartBtn = document.querySelector('#unlock-heart');
    const emberBtn = document.querySelector('#unlock-ember');
    if (heartBtn instanceof HTMLButtonElement) {
      heartBtn.hidden = heart;
      heartBtn.disabled = petals < 12;
    }
    if (emberBtn instanceof HTMLButtonElement) {
      emberBtn.hidden = ember;
      emberBtn.disabled = petals < 8;
    }
  }

  setQualityLabel(rendererLabel: string, pretty: boolean): void {
    this.badge.textContent = `${rendererLabel} · ${pretty ? 'pretty' : 'lite'}`;
    this.qualityButton.textContent = pretty ? 'Quality: pretty' : 'Quality: lite';
  }

  showOffer(lines: { name: string; blurb: string }[]): void {
    this.offerRow.replaceChildren();
    lines.forEach((line, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.i = String(i);
      button.textContent = line.name;
      button.title = line.blurb;
      this.offerRow.append(button);
    });
    this.offer.hidden = lines.length === 0;
  }

  hideOffer(): void {
    this.offer.hidden = true;
  }

  showBanner(text: string): void {
    this.banner.hidden = false;
    this.banner.textContent = text;
  }

  clearOverlays(): void {
    this.end.hidden = true;
    this.banner.hidden = true;
    this.manual.hidden = true;
    this.offer.hidden = true;
  }
}

function must(sel: string): HTMLElement {
  const el = document.querySelector(sel);
  if (!(el instanceof HTMLElement)) throw new Error(`Missing ${sel}`);
  return el;
}
