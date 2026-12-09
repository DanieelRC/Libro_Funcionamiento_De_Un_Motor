// RF-13 — Modo lectura: texto de la página actual en HTML plano a pantalla completa,
// con tamaño de letra ajustable. También es el libro completo sin WebGL (RF-41).
import type { Block, Book, Page, Run, SceneDef } from '../types';
import { partsInMode } from '../book/PageComposer';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const runsRaw = (rs: Run[]) => rs.map((r) => (r.bold ? `<strong>${esc(r.text)}</strong>` : esc(r.text))).join('');
let glossMarks: { re: RegExp; def: string }[] = [];
let used = new Set<RegExp>();
/** RF-14 en modo lectura: primera aparición de cada término con su definición. */
const runs = (rs: Run[]) => {
  let html = runsRaw(rs);
  for (const g of glossMarks) {
    if (used.has(g.re)) continue;
    html = html.replace(g.re, (m) => {
      used.add(g.re);
      return `<abbr class="gl" title="${esc(g.def)}">${m}</abbr>`;
    });
  }
  return html;
};

export interface ReaderOptions {
  book: Book;
  scenes: Map<string, SceneDef>;
  fontPx: number;
  onFont(px: number): void;
  onClose?(): void;
  onNavigate?(page: number): void;
  standalone?: boolean;
  glossary?: { term: string; def: string }[];
}

export class ReaderMode {
  readonly el: HTMLDivElement;
  private article: HTMLElement;
  private title: HTMLSpanElement;
  private pages: number[] = [];
  private prevBtn: HTMLButtonElement;
  private nextBtn: HTMLButtonElement;

  constructor(
    parent: HTMLElement,
    private o: ReaderOptions,
  ) {
    glossMarks = (o.glossary ?? []).map((g) => ({
      re: new RegExp(String.raw`(?<![\p{L}>])` + g.term + String.raw`(?:es|s)?(?![\p{L}<])`, 'iu'),
      def: g.def,
    }));
    this.el = document.createElement('div');
    this.el.className = 'reader';
    this.el.hidden = true;
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-modal', 'true');
    this.el.setAttribute('aria-label', 'Modo lectura');
    const bar = document.createElement('div');
    bar.className = 'bar';
    this.title = document.createElement('span');
    this.title.className = 'title';
    const mk = (label: string, aria: string, fn: () => void, cls = 'chip') => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = cls;
      b.innerHTML = label;
      b.setAttribute('aria-label', aria);
      b.addEventListener('click', fn);
      return b;
    };
    this.prevBtn = mk('‹', 'Página anterior', () => this.step(-1), 'chip icon');
    this.nextBtn = mk('›', 'Página siguiente', () => this.step(1), 'chip icon');
    bar.append(
      this.title,
      mk('A−', 'Letra más pequeña', () => this.font(-2), 'chip icon'),
      mk('A+', 'Letra más grande', () => this.font(2), 'chip icon'),
      this.prevBtn,
      this.nextBtn,
    );
    if (!o.standalone) bar.append(mk('Volver al libro 3D', 'Cerrar el modo lectura', () => this.close(), 'chip primary'));
    this.article = document.createElement('article');
    this.article.style.fontSize = `${o.fontPx}px`;
    this.el.append(bar, this.article);
    parent.appendChild(this.el);
    this.el.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !o.standalone) this.close();
    });
  }

  get isOpen(): boolean {
    return !this.el.hidden;
  }

  open(pages: number[]): void {
    this.pages = pages.filter((n) => n >= 0 && n < this.o.book.pages.length);
    this.render();
    this.el.hidden = false;
    this.el.scrollTop = 0;
    (this.el.querySelector('button') as HTMLButtonElement)?.focus();
  }

  close(): void {
    this.el.hidden = true;
    this.o.onClose?.();
  }

  private step(dir: number): void {
    const last = this.pages[this.pages.length - 1] ?? 0;
    const first = this.pages[0] ?? 0;
    const count = this.pages.length || 1;
    const start = dir > 0 ? last + 1 : first - count;
    const next = Array.from({ length: count }, (_, i) => start + i).filter((n) => n >= 0 && n < this.o.book.pages.length);
    if (!next.length) return;
    this.open(next);
    this.o.onNavigate?.(next[next.length - 1]);
  }

  private font(d: number): void {
    const px = Math.min(30, Math.max(14, (parseFloat(this.article.style.fontSize) || 19) + d));
    this.article.style.fontSize = `${px}px`;
    this.o.onFont(px);
  }

  private render(): void {
    const b = this.o.book;
    this.title.textContent = `Pág. ${this.pages.join('–')} de ${b.pages.length - 1}`;
    this.prevBtn.disabled = (this.pages[0] ?? 0) <= 0;
    this.nextBtn.disabled = (this.pages[this.pages.length - 1] ?? 0) >= b.pages.length - 1;
    used = new Set();
    this.article.innerHTML = this.pages.map((n) => this.page(b.pages[n])).join('');
  }

  private page(p: Page): string {
    let html = '';
    if (p.kind === 'blank' || p.kind === 'endpaper') html += '<p><em>(Página en blanco para notas)</em></p>';
    for (const bl of p.blocks) html += this.block(bl);
    if (p.kind === 'scene' && p.scene) html += this.scene(this.o.scenes.get(p.scene)!);
    if (p.links?.length)
      html += `<h3>Enlaces</h3><ul>${p.links
        .map((l) => `<li><a href="${esc(l.href)}" target="_blank" rel="noopener">${esc(l.label)}</a></li>`)
        .join('')}</ul>`;
    return `${html}<p class="pg">— ${p.n} —</p>`;
  }

  private scene(d: SceneDef): string {
    const parts = partsInMode(d, d.modes.find((m) => m.default)?.id);
    return `<figure><img src="content/${esc(d.figure.svg)}" alt="${esc(d.description)}" loading="lazy" />
      <figcaption><strong>Fig. ${d.figure.number}.</strong> ${esc(d.figure.caption)}. ${esc(d.timeScale)}.</figcaption></figure>
      <p><strong>${esc(d.instruction)}</strong></p>
      <ol class="legend">${parts.map((p) => `<li value="${p.n}"><strong>${esc(p.name)}</strong> — ${esc(p.tech)}</li>`).join('')}</ol>
      <details><summary>Fichas de las piezas</summary>${d.parts
        .map((p) => `<p><strong>${esc(p.name)}.</strong> ${esc(p.card)}${p.today ? ` <span class="note">Hoy: ${esc(p.today)}</span>` : ''}</p>`)
        .join('')}</details>`;
  }

  private block(b: Block): string {
    switch (b.t) {
      case 'title':
        return `<h1>${esc(b.text)}</h1><p><em>${esc(b.subtitle ?? '')}</em></p>`;
      case 'chapter':
        return `${b.label ? `<p class="chap-label">${esc(b.label)}</p>` : ''}<h1>${esc(b.text)}</h1>`;
      case 'h':
        return `<h2>${esc(b.text)}</h2>`;
      case 'p':
        return `<p>${runs(b.runs)}</p>`;
      case 'note':
        return `<p class="note"><strong>${b.kind === 'hoy' ? 'Hoy:' : 'Nota:'}</strong> ${runs(b.runs)}</p>`;
      case 'table':
        return `<table><thead><tr>${b.header.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${b.rows
          .map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`)
          .join('')}</tbody></table>`;
      case 'list':
        return `<ul>${b.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`;
      case 'toc':
        return `<ul>${b.entries.map((e) => `<li>${esc(e.label)} — p. ${e.page}</li>`).join('')}</ul>`;
    }
  }
}
