// UI superpuesta: barras, indicador de posición (RF-09), panel de escena (RF-20/24/28/29),
// ficha de pieza (RF-27), aviso de legibilidad (RNF-05) y pantalla de inicio (RF-05/12).
import type { ScenePart } from '../types';
import type { CardAction, CardView } from '../interaction/PartInteraction';
import { ModeSwitch } from './ModeSwitch';
import type { ExtraSwitch } from '../scenes/SceneBase';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}
function button(label: string, cls: string, onClick: () => void, aria?: string): HTMLButtonElement {
  const b = el('button', cls, label);
  b.type = 'button';
  if (aria) b.setAttribute('aria-label', aria);
  b.addEventListener('click', onClick);
  return b;
}

export interface ToolbarHandlers {
  prev(): void;
  next(): void;
  toc(): void;
  reader(): void;
  settings(): void;
  open3d(): void;
  fold(): void;
  bookView(): void;
  closeUp(): void;
  explode(a: number): void;
  mode(id: string): void;
  cut(on: boolean): void;
  play(): void;
  fullscreen(): void;
  openBook(): void;
  explore(): void;
  toCar(): void;
  continueAt(): void;
}

export class Toolbar implements CardView {
  readonly where: HTMLDivElement;
  private pageLabel: HTMLSpanElement;
  private bar: HTMLDivElement;
  private prevBtn: HTMLButtonElement;
  private nextBtn: HTMLButtonElement;
  private btn3d: HTMLButtonElement;
  private panel: HTMLElement;
  private card: HTMLElement;
  private carBtn!: HTMLButtonElement;
  private startCarBtn!: HTMLButtonElement;
  private fromScene: Record<string, string> = {};
  private gloss: HTMLElement;
  private hint: HTMLButtonElement;
  private start: HTMLDivElement;
  private continueBtn: HTMLButtonElement;
  readonly live: HTMLDivElement;
  private viewToggle: HTMLButtonElement;
  private closeUpMode = true;

  constructor(
    private root: HTMLElement,
    private h: ToolbarHandlers,
  ) {
    // Barra superior
    const top = el('header', 'topbar');
    top.append(
      button('☰ <span class="label-long">Índice</span>', 'chip', h.toc, 'Índice, páginas con 3D y glosario'),
      (this.where = el('div', 'where')),
      el('div', 'spacer'),
      (this.carBtn = button('🚗 <span class="label-long">Explorar el coche</span>', 'chip blue', h.explore, 'Explorar el coche en 3D')),
      button('¶ <span class="label-long">Modo lectura</span>', 'chip', h.reader, 'Modo lectura'),
      button('⚙', 'chip icon', h.settings, 'Ajustes'),
    );
    // RF-43 — pantalla completa (si el navegador la permite)
    const doc = document as Document & { webkitFullscreenEnabled?: boolean };
    if (doc.fullscreenEnabled || doc.webkitFullscreenEnabled) {
      top.insertBefore(button('⛶', 'chip icon', h.fullscreen, 'Pantalla completa'), top.lastElementChild);
    }
    // Barra inferior
    const bottom = el('footer', 'bottombar');
    this.prevBtn = button('‹', 'chip icon', h.prev, 'Página anterior');
    this.nextBtn = button('›', 'chip icon', h.next, 'Página siguiente');
    const prog = el('div', 'progress');
    this.pageLabel = el('span');
    const track = el('div', 'track');
    this.bar = el('div', 'bar');
    track.appendChild(this.bar);
    track.setAttribute('role', 'progressbar');
    track.setAttribute('aria-label', 'Avance en el libro');
    prog.append(this.pageLabel, track);
    bottom.append(this.prevBtn, prog, this.nextBtn);

    this.btn3d = button('▲ Ver en 3D', 'chip primary btn-3d', h.open3d);
    this.btn3d.hidden = true;
    this.panel = el('section', 'scene-panel');
    this.panel.setAttribute('aria-label', 'Controles de la escena 3D');
    this.panel.hidden = true;
    this.gloss = el('aside', 'card gloss-note');
    this.gloss.setAttribute('aria-label', 'Definición del glosario');
    this.gloss.hidden = true;
    this.card = el('aside', 'card');
    this.card.setAttribute('aria-label', 'Ficha de la pieza');
    this.card.hidden = true;
    this.hint = button('Letra pequeña: abrir modo lectura', 'chip blue hint', h.reader);
    this.hint.hidden = true;
    this.live = el('div', 'sr-only');
    this.live.setAttribute('aria-live', 'polite');
    this.viewToggle = button('Vista del libro', 'chip', () => {
      if (this.closeUpMode) h.bookView();
      else h.closeUp();
      this.closeUpMode = !this.closeUpMode;
      this.viewToggle.textContent = this.closeUpMode ? 'Vista del libro' : 'Ver de cerca';
    });

    // Inicio
    this.start = el('div', 'screen');
    this.start.id = 'start';
    const box = el('div', 'box');
    box.append(
      el('h1', '', 'Cómo funciona un motor'),
      el('p', '', 'De la gasolina de 1908 al híbrido y al eléctrico. Toca la portada o pulsa «Abrir».'),
    );
    const row = el('div', 'row');
    this.continueBtn = button('Continuar donde lo dejaste', 'chip', h.continueAt);
    this.continueBtn.hidden = true;
    this.startCarBtn = button('🚗 Explorar el coche', 'chip blue', h.explore);
    row.append(button('Abrir', 'chip primary', h.openBook), this.continueBtn, this.startCarBtn);
    box.appendChild(row);
    this.start.appendChild(box);

    root.append(top, bottom, this.btn3d, this.panel, this.card, this.gloss, this.hint, this.live, this.start);
  }

  setCarAvailable(on: boolean, fromScene: Record<string, string>): void {
    this.carBtn.hidden = !on;
    this.startCarBtn.hidden = !on;
    this.fromScene = fromScene;
  }

  showStart(lastPage: number | null): void {
    this.start.hidden = false;
    if (lastPage) {
      this.continueBtn.hidden = false;
      this.continueBtn.textContent = `Continuar en la página ${lastPage}`;
    }
    (this.start.querySelector('.chip.primary') as HTMLButtonElement).focus();
  }
  hideStart(): void {
    this.start.hidden = true;
  }

  setPosition(page: number, total: number, chapter: string, atStart: boolean, atEnd: boolean): void {
    this.pageLabel.textContent = `Página ${page} de ${total}`;
    this.where.textContent = chapter;
    this.bar.style.width = `${(page / total) * 100}%`;
    this.bar.parentElement!.setAttribute('aria-valuenow', String(Math.round((page / total) * 100)));
    this.prevBtn.disabled = atStart;
    this.nextBtn.disabled = atEnd;
  }

  /** RF-20 — marcador «Ver en 3D» cuando el pliego tiene una escena plegada. */
  setSceneAvailable(available: boolean): void {
    this.btn3d.hidden = !available;
  }

  showScenePanel(
    instruction: string,
    modes: { id: string; label: string }[],
    mode: string,
    switchLabel: string,
    extra?: ExtraSwitch,
    sceneId?: string,
  ): void {
    this.panel.innerHTML = '';
    const p = el('p', 'instr');
    p.textContent = instruction;
    const row1 = el('div', 'row');
    if (modes.length > 1) row1.appendChild(new ModeSwitch(switchLabel, modes, mode, this.h.mode).el);
    if (extra) row1.appendChild(new ModeSwitch(extra.label, extra.options, extra.value, (id) => extra.onChange(id)).el);
    const row2 = el('div', 'row');
    const lab = el('label');
    lab.textContent = 'Separar piezas';
    const range = el('input');
    range.type = 'range';
    range.min = '0';
    range.max = '1';
    range.step = '0.01';
    range.value = '0';
    range.id = 'explode';
    lab.htmlFor = 'explode';
    range.addEventListener('input', () => this.h.explode(Number(range.value)));
    this.closeUpMode = true;
    this.viewToggle.textContent = 'Vista del libro';
    // RF-32 — vista de corte; RF-33 — recorrido guiado
    const cutBtn = button('◧ Corte', 'chip', () => {
      const on = cutBtn.getAttribute('aria-pressed') !== 'true';
      cutBtn.setAttribute('aria-pressed', String(on));
      cutBtn.classList.toggle('blue', on);
      this.h.cut(on);
    }, 'Vista de corte');
    cutBtn.setAttribute('aria-pressed', 'false');
    row2.append(
      lab,
      range,
      el('span', 'grow'),
      cutBtn,
      button('▶ Reproducir', 'chip', this.h.play, 'Recorrido guiado por las piezas'),
      this.viewToggle,
      ...(sceneId && this.fromScene[sceneId] ? [button('🚗 Ver en el coche', 'chip blue', this.h.toCar, 'Ver esta pieza en el coche')] : []),
      button('▼ Plegar', 'chip primary', this.h.fold, 'Plegar el modelo al papel'),
    );
    this.panel.append(p, row1, row2);
    this.panel.hidden = false;
    this.btn3d.hidden = true;
  }
  hideScenePanel(): void {
    this.panel.hidden = true;
    this.panel.innerHTML = '';
  }

  // CardView (RF-27)
  show(part: ScenePart, n: number, eq: { name: string; present: boolean } | null, actions: CardAction[] = []): void {
    this.card.innerHTML = '';
    const h2 = el('h2');
    const num = el('span', 'n');
    num.textContent = String(n);
    const name = el('span');
    name.textContent = part.name;
    h2.append(num, name);
    const fn = el('p');
    fn.textContent = part.card;
    const tech = el('p', 'tech');
    tech.textContent = `Dato técnico: ${part.tech}`;
    this.card.append(h2, fn, tech);
    if (part.today) {
      const t = el('p', 'today');
      t.textContent = `Hoy: ${part.today}`;
      this.card.appendChild(t);
    }
    if (eq) {
      const e = el('p', 'eq');
      e.textContent = eq.present
        ? `Su equivalente, ${eq.name.toLowerCase()}, está resaltado en azul.`
        : `Equivale a: ${eq.name.toLowerCase()} (contorno discontinuo; cambia de motorización para verlo).`;
      this.card.appendChild(e);
    }
    if (actions.length) {
      const row = el('div', 'actions');
      for (const a of actions) row.appendChild(button(a.label, 'chip', a.onClick));
      this.card.appendChild(row);
    }
    this.card.appendChild(button('✕', 'chip icon close', () => this.hide(), 'Cerrar ficha'));
    this.card.hidden = false;
  }
  hide(): void {
    this.card.hidden = true;
  }

  /** RF-14 — definición del glosario en una nota al margen manuscrita. */
  showGloss(term: string, def: string): void {
    this.gloss.innerHTML = '';
    const h = el('h2');
    h.textContent = term;
    const p = el('p', 'today');
    p.textContent = def;
    this.gloss.append(h, p, button('✕', 'chip icon close', () => (this.gloss.hidden = true), 'Cerrar definición'));
    this.gloss.hidden = false;
    this.announce(`${term}: ${def}`);
  }
  hideGloss(): void {
    this.gloss.hidden = true;
  }

  setLegibilityHint(show: boolean): void {
    this.hint.hidden = !show;
  }

  announce(msg: string): void {
    this.live.textContent = '';
    requestAnimationFrame(() => (this.live.textContent = msg));
  }

  get rootEl(): HTMLElement {
    return this.root;
  }
}
