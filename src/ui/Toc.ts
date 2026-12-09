// RF-10 — Índice: capítulos, «Páginas con 3D» (salto directo a cada escena) y glosario.
import type { Book, GlossaryEntry, SceneDef } from '../types';

export class Toc {
  readonly dialog: HTMLDialogElement;

  constructor(parent: HTMLElement, book: Book, scenes: Map<string, SceneDef>, glossary: GlossaryEntry[], go: (page: number) => void) {
    const d = (this.dialog = document.createElement('dialog'));
    d.setAttribute('aria-label', 'Índice');
    d.innerHTML = `<div class="head"><h2>Índice</h2><button type="button" class="chip icon" aria-label="Cerrar índice">✕</button></div>`;
    d.querySelector('button')!.addEventListener('click', () => d.close());

    const tabs = document.createElement('div');
    tabs.className = 'tabs';
    tabs.setAttribute('role', 'tablist');
    const body = document.createElement('div');
    body.className = 'body';

    const list = (items: { label: string; page: number; scene?: boolean }[]) => {
      const ul = document.createElement('ul');
      ul.className = 'toc-list';
      for (const it of items) {
        const li = document.createElement('li');
        const b = document.createElement('button');
        b.type = 'button';
        if (it.scene) b.classList.add('scene');
        b.innerHTML = `<span></span><span class="pg">p. ${it.page}</span>`;
        (b.firstChild as HTMLSpanElement).textContent = it.label;
        b.addEventListener('click', () => {
          d.close();
          go(it.page);
        });
        li.appendChild(b);
        ul.appendChild(li);
      }
      return ul;
    };
    const chapters = list(book.chapters.map((c) => ({ label: c.label ? `${c.label}. ${c.title}` : c.title, page: c.firstPage })));
    const scenePages = list(
      book.pages
        .filter((p) => p.kind === 'scene' && p.scene)
        .map((p) => ({ label: `${p.scene} · ${scenes.get(p.scene!)?.title ?? ''}`, page: p.n, scene: true })),
    );
    const gloss = document.createElement('dl');
    gloss.className = 'gloss';
    for (const g of [...glossary].sort((a, b) => a.term.localeCompare(b.term, 'es'))) {
      const dt = document.createElement('dt');
      dt.textContent = g.term;
      const dd = document.createElement('dd');
      dd.textContent = g.def;
      gloss.append(dt, dd);
    }
    // RF-15 — búsqueda de texto con salto al resultado (sin acentos ni mayúsculas).
    const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const index = book.pages.map((p) => {
      const parts: string[] = [];
      for (const b of p.blocks) {
        if (b.t === 'p' || b.t === 'note') parts.push(b.runs.map((r) => r.text).join(''));
        else if (b.t === 'h' || b.t === 'chapter' || b.t === 'title') parts.push(b.text);
        else if (b.t === 'table') parts.push([b.header, ...b.rows].map((r) => r.join(' · ')).join(' · '));
        else if (b.t === 'list') parts.push(b.items.join(' · '));
      }
      const d = p.scene ? scenes.get(p.scene) : undefined;
      if (d) parts.push(d.figure.caption, d.instruction, ...d.parts.map((x) => `${x.name}: ${x.card}`));
      const text = parts.join(' ¶ ');
      return { n: p.n, text, low: norm(text) };
    });
    const search = document.createElement('div');
    const input = document.createElement('input');
    input.type = 'search';
    input.className = 'search-box';
    input.placeholder = 'Buscar en el libro (p. ej., bujía)';
    input.setAttribute('aria-label', 'Buscar en el libro');
    const status = document.createElement('p');
    status.setAttribute('aria-live', 'polite');
    const results = document.createElement('ul');
    results.className = 'toc-list search-res';
    const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
    input.addEventListener('input', () => {
      const q = norm(input.value.trim());
      results.innerHTML = '';
      if (q.length < 2) {
        status.textContent = '';
        return;
      }
      let count = 0;
      for (const e of index) {
        const at = e.low.indexOf(q);
        if (at < 0 || e.n === 2) continue;
        count++;
        const a = Math.max(0, at - 40);
        const b = Math.min(e.text.length, at + q.length + 60);
        const li = document.createElement('li');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.innerHTML = `<span><span class="snip">${a > 0 ? '…' : ''}${esc(e.text.slice(a, at))}<mark>${esc(e.text.slice(at, at + q.length))}</mark>${esc(e.text.slice(at + q.length, b))}…</span></span><span class="pg">p. ${e.n}</span>`;
        btn.addEventListener('click', () => {
          d.close();
          go(e.n);
        });
        li.appendChild(btn);
        results.appendChild(li);
        if (count >= 40) break;
      }
      status.textContent = count ? `${count} resultado${count === 1 ? '' : 's'}` : 'Sin resultados';
    });
    search.append(input, status, results);

    const panes: [string, HTMLElement][] = [
      ['Capítulos', chapters],
      ['Páginas con 3D', scenePages],
      ['Glosario', gloss],
      ['Buscar', search],
    ];
    panes.forEach(([label, pane], i) => {
      const t = document.createElement('button');
      t.type = 'button';
      t.setAttribute('role', 'tab');
      t.textContent = label;
      t.setAttribute('aria-selected', String(i === 0));
      t.addEventListener('click', () => {
        tabs.querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', 'false'));
        t.setAttribute('aria-selected', 'true');
        panes.forEach(([, p]) => (p.hidden = p !== pane));
        if (pane === search) input.focus();
      });
      tabs.appendChild(t);
      pane.hidden = i !== 0;
      body.appendChild(pane);
    });
    d.append(tabs, body);
    parent.appendChild(d);
  }

  open(): void {
    this.dialog.showModal();
  }
}
