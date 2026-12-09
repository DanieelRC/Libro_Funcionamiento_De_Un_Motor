// Interfaz del explorador: barra, panel Sistemas → piezas, ficha en 3 capas,
// barra «Aprender» (flujos, recorrido, prueba), narración de pasos y prueba.
import type { CarData, CarPart } from '../types';
import type { StepView } from './StepPlayer';

export interface ExplorerHandlers {
  back(): void;
  hood(): void;
  xray(): void;
  engine(): void;
  block(): void;
  system(id: string): void;
  part(id: string): void;
  book(section: string): void;
  flow(id: string): void;
  tour(): void;
  quiz(): void;
  stepPrev(): void;
  stepNext(): void;
  stepPlay(): void;
  stepClose(): void;
  quizNext(): void;
  quizClose(): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}
function btn(label: string, cls: string, fn: () => void, aria?: string): HTMLButtonElement {
  const b = el('button', cls, label);
  b.type = 'button';
  if (aria) b.setAttribute('aria-label', aria);
  b.addEventListener('click', fn);
  return b;
}

export class ExplorerUI implements StepView {
  readonly el: HTMLDivElement;
  private hoodBtn: HTMLButtonElement;
  private xrayBtn: HTMLButtonElement;
  private engineBtn: HTMLButtonElement;
  private blockBtn: HTMLButtonElement;
  private sysPanel: HTMLElement;
  private sysButtons = new Map<string, HTMLButtonElement>();
  private partButtons = new Map<string, HTMLButtonElement>();
  private card: HTMLElement;
  private step: HTMLElement;
  private quizBox: HTMLElement;
  private live: HTMLElement;
  private sysToggle: HTMLButtonElement;

  constructor(
    parent: HTMLElement,
    private car: CarData,
    private h: ExplorerHandlers,
  ) {
    this.el = el('div', 'explorer');
    this.el.hidden = true;
    this.el.setAttribute('role', 'region');
    this.el.setAttribute('aria-label', 'Explorar el coche');

    // Barra superior
    const top = el('header', 'ex-top');
    this.hoodBtn = btn('Abrir cofre', 'chip', h.hood);
    this.blockBtn = btn('Abrir bloque', 'chip', h.block);
    this.xrayBtn = btn('Rayos X', 'chip', h.xray, 'Rayos X: ver a través de la carrocería');
    this.engineBtn = btn('▶ Arrancar motor', 'chip', h.engine);
    this.sysToggle = btn('☰ Sistemas', 'chip ex-sys-toggle', () => this.sysPanel.classList.toggle('open'));
    const title = el('div', 'where', 'Explora el coche');
    top.append(btn('← Volver al libro', 'chip primary', h.back), title, el('div', 'spacer'), this.sysToggle, this.hoodBtn, this.blockBtn, this.xrayBtn, this.engineBtn);

    // Panel de sistemas (dos niveles)
    this.sysPanel = el('nav', 'ex-systems');
    this.sysPanel.setAttribute('aria-label', 'Sistemas del coche');
    const h2 = el('h2', '', 'Sistemas');
    this.sysPanel.appendChild(h2);
    for (const s of car.systems) {
      const parts = car.parts.filter((p) => p.system === s.id);
      const sb = btn(`${s.name} (${parts.length})`, 'ex-sys', () => h.system(s.id));
      sb.setAttribute('aria-expanded', 'false');
      const list = el('ul', 'ex-parts');
      list.hidden = true;
      parts.forEach((p, i) => {
        const li = el('li');
        const pb = btn('', 'ex-part', () => h.part(p.id));
        pb.innerHTML = `<span class="num hand">${i + 1}</span> `;
        pb.append(p.name);
        if (p.internal) pb.title = 'Dentro del bloque';
        this.partButtons.set(p.id, pb);
        li.appendChild(pb);
        list.appendChild(li);
      });
      this.sysButtons.set(s.id, sb);
      this.sysPanel.append(sb, list);
    }

    // Ficha en 3 capas
    this.card = el('aside', 'card ex-card');
    this.card.setAttribute('aria-label', 'Ficha de la pieza');
    this.card.hidden = true;

    // Barra «Aprender»
    const learn = el('footer', 'ex-learn');
    learn.setAttribute('aria-label', 'Aprender');
    for (const f of car.flows) learn.appendChild(btn(f.label, 'chip', () => h.flow(f.id)));
    learn.append(btn('★ Cómo arranca', 'chip primary', h.tour), btn('? Pruébate', 'chip blue', h.quiz));

    // Narración de pasos
    this.step = el('section', 'ex-step');
    this.step.hidden = true;
    this.step.setAttribute('aria-live', 'polite');

    // Prueba
    this.quizBox = el('section', 'ex-quiz');
    this.quizBox.hidden = true;
    this.quizBox.setAttribute('aria-live', 'polite');

    this.live = el('div', 'sr-only');
    this.live.setAttribute('aria-live', 'polite');

    this.el.append(top, this.sysPanel, this.card, learn, this.step, this.quizBox, this.live);
    parent.appendChild(this.el);
  }

  show(): void {
    this.el.hidden = false;
  }
  hide(): void {
    this.el.hidden = true;
    this.hideCard();
    this.hideStep();
    this.hideQuiz();
  }

  setState(s: { hoodOpen: boolean; blockOpen: boolean; xray: boolean; running: boolean }): void {
    this.hoodBtn.textContent = s.hoodOpen ? 'Cerrar cofre' : 'Abrir cofre';
    this.blockBtn.textContent = s.blockOpen ? 'Cerrar bloque' : 'Abrir bloque';
    this.blockBtn.hidden = !s.hoodOpen;
    this.xrayBtn.setAttribute('aria-pressed', String(s.xray));
    this.xrayBtn.classList.toggle('blue', s.xray);
    this.engineBtn.textContent = s.running ? '■ Apagar motor' : '▶ Arrancar motor';
  }

  setSystem(id: string | null): void {
    for (const [sid, b] of this.sysButtons) {
      const on = sid === id;
      b.setAttribute('aria-expanded', String(on));
      b.classList.toggle('on', on);
      (b.nextElementSibling as HTMLElement).hidden = !on;
    }
  }
  setPart(id: string | null): void {
    for (const [pid, b] of this.partButtons) b.classList.toggle('on', pid === id);
  }

  /** Ficha: «En una frase», «Cómo funciona», «Con qué trabaja». */
  showCard(p: CarPart, systemName: string, number: number): void {
    this.card.innerHTML = '';
    const head = el('h2');
    head.append(el('span', 'n', String(number)), el('span', '', p.name));
    const sys = el('p', 'ex-sysname', systemName);
    const l1 = el('p', 'ex-short', p.short);
    const h3a = el('h3', '', 'Cómo funciona');
    const l2 = el('p', '', p.how);
    const h3b = el('h3', '', 'Con qué trabaja');
    const chips = el('div', 'ex-chips');
    for (const w of p.works) {
      const other = this.car.parts.find((x) => x.id === w.id);
      if (!other) continue;
      const c = btn('', 'ex-chip', () => this.h.part(w.id), `${other.name}: ${w.rel}`);
      c.append(el('strong', '', other.name), el('span', '', w.rel));
      chips.appendChild(c);
    }
    const tech = el('p', 'tech', `Dato técnico: ${p.tech}`);
    this.card.append(head, sys, el('h3', '', 'En una frase'), l1, h3a, l2, h3b, chips, tech);
    if (p.today) this.card.appendChild(el('p', 'today', `Hoy vs. 1908: ${p.today}`));
    if (p.book) {
      const book = p.book;
      const row = el('div', 'actions');
      row.appendChild(btn('📖 Leer en el libro', 'chip', () => this.h.book(book)));
      this.card.appendChild(row);
    }
    this.card.appendChild(btn('✕', 'chip icon close', () => this.hideCard(), 'Cerrar ficha'));
    this.card.hidden = false;
    this.card.scrollTop = 0;
    this.announce(`${p.name}. ${p.short}`);
  }
  hideCard(): void {
    this.card.hidden = true;
  }
  get cardOpen(): boolean {
    return !this.card.hidden;
  }

  // StepView
  showStep(title: string, i: number, n: number, text: string, playing: boolean): void {
    this.step.innerHTML = '';
    const head = el('div', 'ex-step-head');
    head.append(el('strong', '', title), el('span', '', `Paso ${i + 1} de ${n}`));
    const p = el('p', 'ex-step-text', text);
    const row = el('div', 'row');
    row.append(
      btn('‹', 'chip icon', this.h.stepPrev, 'Paso anterior'),
      btn(playing ? '❚❚' : '▶', 'chip icon', this.h.stepPlay, playing ? 'Pausar' : 'Reproducir'),
      btn('›', 'chip icon', this.h.stepNext, 'Paso siguiente'),
      el('span', 'grow'),
      btn('✕ Terminar', 'chip', this.h.stepClose),
    );
    this.step.append(head, p, row);
    this.step.hidden = false;
  }
  hideStep(): void {
    this.step.hidden = true;
  }

  showQuiz(q: string, i: number, n: number, feedback: string | null, done: { score: number; review: CarPart[] } | null): void {
    this.quizBox.innerHTML = '';
    if (done) {
      this.quizBox.append(el('strong', '', `¡Terminaste! ${done.score} de ${n} a la primera.`));
      if (done.review.length) {
        this.quizBox.appendChild(el('p', '', 'Vale la pena repasar:'));
        const chips = el('div', 'ex-chips');
        for (const p of done.review) chips.appendChild(btn(p.name, 'ex-chip', () => this.h.part(p.id)));
        this.quizBox.appendChild(chips);
      }
      this.quizBox.appendChild(btn('Cerrar', 'chip primary', this.h.quizClose));
    } else {
      const head = el('div', 'ex-step-head');
      head.append(el('strong', '', 'Pruébate'), el('span', '', `Pregunta ${i + 1} de ${n}`));
      this.quizBox.append(head, el('p', 'ex-step-text', q), el('p', 'ex-quiz-hint', 'Toca la pieza en el coche (o elígela en el panel de sistemas).'));
      if (feedback) this.quizBox.appendChild(el('p', 'ex-quiz-feedback hand', feedback));
      const row = el('div', 'row');
      row.append(el('span', 'grow'), btn('Salir', 'chip', this.h.quizClose));
      if (feedback?.startsWith('¡')) row.appendChild(btn('Siguiente ›', 'chip primary', this.h.quizNext));
      this.quizBox.appendChild(row);
    }
    this.quizBox.hidden = false;
  }
  hideQuiz(): void {
    this.quizBox.hidden = true;
  }

  announce(msg: string): void {
    this.live.textContent = '';
    requestAnimationFrame(() => (this.live.textContent = msg));
  }
}
