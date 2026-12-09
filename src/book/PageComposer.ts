// PageComposer — maqueta una página del libro en un canvas 2D (CanvasTexture).
// Cubre RF-02 (figura impresa), RF-04 (notas manuscritas), RF-20 (marcador 3D),
// RF-25/26 (leyenda numerada y resaltada), RF-38 (filas de tabla tocables), RF-44 (créditos).
import { CANVAS_H, CANVAS_W, FONT_HAND, FONT_SERIF, PALETTE } from '../config';
import type { Block, Book, GlossaryEntry, Page, Run, SceneDef, ScenePart } from '../types';

export type HotspotKind = 'legend' | 'table-row' | 'toc' | 'figure' | 'gloss';
export interface Hotspot {
  kind: HotspotKind;
  id: string;
  /** x0, y0, x1, y1 normalizados (0–1, y hacia abajo). */
  rect: [number, number, number, number];
}
export interface ComposeState {
  sceneMode?: string;
  legendHighlight?: string | null;
  tableHighlight?: number | null;
  hideFigure?: boolean;
}
export interface Composed {
  canvas: HTMLCanvasElement;
  hotspots: Hotspot[];
  bodyPx: number; // tamaño del cuerpo de texto en px del lienzo de 2048
}

const M = { left: 150, right: 150, top: 200, bottom: 1880 };
const BODY = 46;
const LINE = 64;

/** Número de la pieza en el modo actual (C-01 numera por motorización). */
export function partNumber(p: ScenePart, mode?: string): number {
  return (mode ? p.nByMode?.[mode] : undefined) ?? p.n;
}
export function partsInMode(def: SceneDef, mode?: string): ScenePart[] {
  return def.parts
    .filter((p) => !p.modes || !mode || p.modes.includes(mode))
    .sort((a, b) => partNumber(a, mode) - partNumber(b, mode));
}

export class PageComposer {
  private noise: CanvasPattern | null = null;
  private figures = new Map<string, HTMLImageElement>();

  constructor(
    private book: Book,
    private scenes: Map<string, SceneDef>,
  ) {}

  // RF-14 — términos del glosario marcados en el texto (primera aparición por página).
  private glossary: { term: string; re: RegExp }[] = [];
  private usedTerms = new Set<string>();
  setGlossary(entries: GlossaryEntry[]): void {
    this.glossary = entries.map((g) => ({
      term: g.term,
      re: new RegExp(String.raw`(?<!\p{L})` + g.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + String.raw`(?:es|s)?(?!\p{L})`, 'iu'),
    }));
  }
  /** Rangos [inicio, fin) de los términos del glosario en un texto. */
  private termRanges(text: string): { start: number; end: number; term: string }[] {
    const out: { start: number; end: number; term: string }[] = [];
    for (const g of this.glossary) {
      if (this.usedTerms.has(g.term)) continue;
      const m = g.re.exec(text);
      if (m) out.push({ start: m.index, end: m.index + m[0].length, term: g.term });
    }
    return out;
  }

  setFigure(sceneId: string, img: HTMLImageElement): void {
    this.figures.set(sceneId, img);
  }
  figure(sceneId: string): HTMLImageElement | undefined {
    return this.figures.get(sceneId);
  }

  /** Rectángulo (normalizado) donde se imprime la figura de una página con escena. */
  static readonly FIGURE_RECT: [number, number, number, number] = [
    M.left / CANVAS_W,
    190 / CANVAS_H,
    (CANVAS_W - M.right) / CANVAS_W,
    (190 + 780) / CANVAS_H,
  ];

  compose(page: Page, scale: number, state: ComposeState = {}): Composed {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(CANVAS_W * scale);
    canvas.height = Math.round(CANVAS_H * scale);
    const ctx = canvas.getContext('2d')!;
    ctx.scale(scale, scale);
    const hotspots: Hotspot[] = [];
    const isLeft = page.n % 2 === 0;
    this.usedTerms = new Set();

    this.paper(ctx, page.kind === 'endpaper');
    if (page.kind === 'endpaper') return { canvas, hotspots, bodyPx: BODY };

    // Encabezado (capítulo) y folio.
    const chapter = this.book.chapters.find((c) => c.id === page.chapter);
    if (chapter && page.kind !== 'title' && page.kind !== 'credits') {
      ctx.fillStyle = PALETTE.hatch;
      ctx.font = `italic 30px ${FONT_SERIF}`;
      ctx.textAlign = 'center';
      ctx.fillText(chapter.label ? `${chapter.label} · ${chapter.title}` : chapter.title, CANVAS_W / 2, 118);
    }
    if (page.n > 1) {
      ctx.fillStyle = PALETTE.inkSoft;
      ctx.font = `34px ${FONT_SERIF}`;
      ctx.textAlign = isLeft ? 'left' : 'right';
      ctx.fillText(String(page.n), isLeft ? M.left : CANVAS_W - M.right, 1975);
    }
    ctx.textAlign = 'left';

    if (page.kind === 'blank') {
      this.notesPage(ctx);
      return { canvas, hotspots, bodyPx: BODY };
    }
    if (page.kind === 'scene' && page.scene) {
      this.scenePage(ctx, page, this.scenes.get(page.scene)!, state, hotspots, isLeft);
      return { canvas, hotspots, bodyPx: BODY };
    }

    // Texto: se reduce el cuerpo si la estimación del script se quedó corta.
    let fit = 1;
    for (let attempt = 0; attempt < 4; attempt++) {
      const probe: Hotspot[] = [];
      const h = this.flow(ctx, page.blocks, fit, state, probe, true);
      if (h <= M.bottom) break;
      fit *= 0.93;
    }
    this.flow(ctx, page.blocks, fit, state, hotspots, false);
    return { canvas, hotspots, bodyPx: BODY * fit };
  }

  // ---------- papel ----------
  private paper(ctx: CanvasRenderingContext2D, endpaper: boolean): void {
    ctx.fillStyle = endpaper ? '#e4dac2' : PALETTE.paper;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    if (!this.noise) {
      const n = document.createElement('canvas');
      n.width = n.height = 256;
      const nc = n.getContext('2d')!;
      const img = nc.createImageData(256, 256);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = 120 + Math.random() * 60;
        img.data[i] = v;
        img.data[i + 1] = v * 0.96;
        img.data[i + 2] = v * 0.88;
        img.data[i + 3] = Math.random() < 0.5 ? 10 : 0;
      }
      nc.putImageData(img, 0, 0);
      // fibras sueltas
      nc.strokeStyle = 'rgba(120,100,70,0.06)';
      for (let i = 0; i < 40; i++) {
        const x = Math.random() * 256;
        const y = Math.random() * 256;
        nc.beginPath();
        nc.moveTo(x, y);
        nc.quadraticCurveTo(x + 6, y + 3, x + 12 * Math.random(), y + 10 * Math.random());
        nc.stroke();
      }
      this.noise = ctx.createPattern(n, 'repeat');
    }
    if (this.noise) {
      ctx.fillStyle = this.noise;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    }
    if (endpaper) {
      // guarda: motivo de engranes en tinta tenue
      ctx.strokeStyle = 'rgba(36,56,79,0.22)';
      ctx.lineWidth = 3;
      for (let y = 80; y < CANVAS_H; y += 180) {
        for (let x = (y / 180) % 2 ? 90 : 180; x < CANVAS_W; x += 180) {
          ctx.beginPath();
          ctx.arc(x, y, 34, 0, Math.PI * 2);
          ctx.stroke();
          for (let k = 0; k < 8; k++) {
            const a = (k * Math.PI) / 4;
            ctx.beginPath();
            ctx.moveTo(x + Math.cos(a) * 34, y + Math.sin(a) * 34);
            ctx.lineTo(x + Math.cos(a) * 46, y + Math.sin(a) * 46);
            ctx.stroke();
          }
          ctx.beginPath();
          ctx.arc(x, y, 10, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }
  }

  private notesPage(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = PALETTE.blue;
    ctx.globalAlpha = 0.7;
    ctx.font = `64px ${FONT_HAND}`;
    ctx.fillText('Notas', M.left, 290);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(43,90,168,0.16)';
    ctx.lineWidth = 2;
    for (let y = 400; y < 1840; y += 80) {
      ctx.beginPath();
      ctx.moveTo(M.left, y);
      ctx.lineTo(CANVAS_W - M.right, y);
      ctx.stroke();
    }
  }

  // ---------- texto corrido ----------
  /** Dibuja los bloques; devuelve la y final. Con dry=true solo mide. */
  private flow(
    ctx: CanvasRenderingContext2D,
    blocks: Block[],
    fit: number,
    state: ComposeState,
    hotspots: Hotspot[],
    dry: boolean,
  ): number {
    let y = M.top;
    const width = CANVAS_W - M.left - M.right;
    const body = BODY * fit;
    const line = LINE * fit;
    for (const b of blocks) {
      switch (b.t) {
        case 'title': {
          if (dry) break;
          ctx.textAlign = 'center';
          ctx.fillStyle = PALETTE.ink;
          ctx.font = `italic 700 104px ${FONT_SERIF}`;
          let ty = 640;
          for (const l of this.wrapPlain(ctx, b.text, width)) {
            ctx.fillText(l, CANVAS_W / 2, ty);
            ty += 120;
          }
          ctx.font = `italic 50px ${FONT_SERIF}`;
          ctx.fillStyle = PALETTE.inkSoft;
          ctx.fillText(b.subtitle ?? '', CANVAS_W / 2, ty + 40);
          this.ornament(ctx, CANVAS_W / 2, ty + 160);
          ctx.font = `30px ${FONT_SERIF}`;
          ctx.fillText('Texto e ilustraciones originales', CANVAS_W / 2, 1780);
          ctx.textAlign = 'left';
          break;
        }
        case 'chapter': {
          if (b.label) {
            ctx.font = `600 34px ${FONT_SERIF}`;
            if (!dry) {
              ctx.fillStyle = PALETTE.hatch;
              ctx.fillText(b.label.toUpperCase().split('').join(' '), M.left, y + 40);
            }
            y += 70;
          }
          ctx.font = `italic 700 ${84 * fit}px ${FONT_SERIF}`;
          for (const l of this.wrapPlain(ctx, b.text, width)) {
            if (!dry) {
              ctx.fillStyle = PALETTE.ink;
              ctx.fillText(l, M.left, y + 80 * fit);
            }
            y += 96 * fit;
          }
          if (!dry) {
            ctx.strokeStyle = PALETTE.ink;
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.moveTo(M.left, y + 30);
            ctx.lineTo(M.left + 220, y + 30);
            ctx.stroke();
          }
          y += 80;
          break;
        }
        case 'h': {
          ctx.font = `italic 700 ${54 * fit}px ${FONT_SERIF}`;
          for (const l of this.wrapPlain(ctx, b.text, width)) {
            if (!dry) {
              ctx.fillStyle = PALETTE.ink;
              ctx.fillText(l, M.left, y + 54 * fit);
            }
            y += 66 * fit;
          }
          y += 28 * fit;
          break;
        }
        case 'p':
          y = this.runs(ctx, b.runs, M.left, y, width, body, line, PALETTE.ink, FONT_SERIF, dry, 0, hotspots);
          y += line * 0.45;
          break;
        case 'note': {
          // RF-04 — nota al margen manuscrita, en azul tinta, con corchete.
          const top = y;
          const label: Run = { text: b.kind === 'hoy' ? 'Hoy: ' : 'Nota: ', bold: true };
          const hand = 50 * fit;
          y = this.runs(ctx, [label, ...b.runs], M.left + 54, y + 6, width - 90, hand, hand * 1.12, PALETTE.blue, FONT_HAND, dry, -0.006, hotspots);
          if (!dry) {
            ctx.strokeStyle = PALETTE.blue;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(M.left + 26, top + 14);
            ctx.quadraticCurveTo(M.left + 14, (top + y) / 2, M.left + 24, y + 4);
            ctx.stroke();
          }
          y += line * 0.6;
          break;
        }
        case 'table':
          y = this.table(ctx, b, y, width, fit, state, hotspots, dry);
          break;
        case 'list':
          for (const item of b.items) {
            if (!dry) {
              ctx.fillStyle = PALETTE.ink;
              ctx.font = `${body * 0.85}px ${FONT_SERIF}`;
              ctx.fillText('—', M.left, y + body * 0.85);
            }
            y = this.runs(ctx, [{ text: item }], M.left + 50, y, width - 50, body * 0.8, line * 0.8, PALETTE.ink, FONT_SERIF, dry);
            y += 14;
          }
          break;
        case 'toc':
          for (const e of b.entries) {
            ctx.font = `${body * 0.92}px ${FONT_SERIF}`;
            if (!dry) {
              ctx.fillStyle = e.scene ? PALETTE.blue : PALETTE.ink;
              const label = e.label;
              ctx.fillText(label, M.left, y + body);
              const lw = ctx.measureText(label).width;
              const num = String(e.page);
              const nw = ctx.measureText(num).width;
              ctx.fillText(num, CANVAS_W - M.right - nw, y + body);
              ctx.fillStyle = PALETTE.hatch;
              for (let x = M.left + lw + 16; x < CANVAS_W - M.right - nw - 16; x += 18) ctx.fillText('.', x, y + body);
            }
            hotspots.push({ kind: 'toc', id: String(e.page), rect: this.norm(M.left, y, CANVAS_W - M.right, y + line) });
            y += line * 1.05;
          }
          y += line * 0.5;
          break;
      }
    }
    return y;
  }

  private table(
    ctx: CanvasRenderingContext2D,
    b: Extract<Block, { t: 'table' }>,
    y: number,
    width: number,
    fit: number,
    state: ComposeState,
    hotspots: Hotspot[],
    dry: boolean,
  ): number {
    const size = 38 * fit;
    const lh = size * 1.25;
    const cols = b.header.length;
    // Ancho de columna proporcional al contenido más largo.
    ctx.font = `${size}px ${FONT_SERIF}`;
    const need = b.header.map((_, c) =>
      Math.max(...[b.header[c], ...b.rows.map((r) => r[c] ?? '')].map((s) => Math.min(ctx.measureText(s).width, width * 0.5))),
    );
    const total = need.reduce((a, v) => a + v, 0);
    const colW = need.map((v) => (v / total) * width);
    const colX = colW.map((_, i) => M.left + colW.slice(0, i).reduce((a, v) => a + v, 0));
    const rule = (yy: number, w: number) => {
      if (dry) return;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(M.left, yy);
      ctx.lineTo(M.left + width, yy);
      ctx.stroke();
    };
    y += 10;
    rule(y, 3);
    y += 14;
    const drawRow = (cells: string[], header: boolean, rowIndex: number) => {
      const lines = cells.map((c, i) => {
        ctx.font = `${header ? 'italic 700 ' : ''}${size}px ${FONT_SERIF}`;
        return this.wrapPlain(ctx, c, colW[i] - 18);
      });
      const h = Math.max(...lines.map((l) => l.length)) * lh + 14;
      const hi = !header && state.tableHighlight === rowIndex;
      if (!dry && hi) {
        ctx.fillStyle = 'rgba(43,90,168,0.12)';
        ctx.fillRect(M.left - 10, y - 4, width + 20, h);
      }
      if (!dry) {
        lines.forEach((ls, i) => {
          ctx.font = `${header ? 'italic 700 ' : ''}${size}px ${FONT_SERIF}`;
          ctx.fillStyle = hi ? PALETTE.blue : PALETTE.ink;
          ls.forEach((l, k) => ctx.fillText(l, colX[i], y + size + k * lh));
        });
      }
      if (!header) hotspots.push({ kind: 'table-row', id: String(rowIndex), rect: this.norm(M.left, y - 4, M.left + width, y + h) });
      y += h;
    };
    drawRow(b.header, true, -1);
    rule(y, 1.5);
    y += 8;
    b.rows.forEach((r, i) => drawRow(r, false, i));
    rule(y, 3);
    if (!dry && cols > 0 && b.rows.length) {
      ctx.font = `italic ${28 * fit}px ${FONT_SERIF}`;
      ctx.fillStyle = PALETTE.hatch;
      ctx.fillText('Toca una fila para resaltarla en el modelo', M.left, y + 40 * fit);
    }
    return y + 70 * fit;
  }

  // ---------- página con escena ----------
  private scenePage(
    ctx: CanvasRenderingContext2D,
    page: Page,
    def: SceneDef,
    state: ComposeState,
    hotspots: Hotspot[],
    isLeft: boolean,
  ): void {
    const width = CANVAS_W - M.left - M.right;
    const [fx0, fy0, fx1, fy1] = PageComposer.FIGURE_RECT;
    hotspots.push({ kind: 'figure', id: def.id, rect: [fx0, fy0, fx1, fy1] });
    const img = this.figures.get(def.id);
    if (img && !state.hideFigure) PageComposer.drawFigure(ctx, img, fx0 * CANVAS_W, fy0 * CANVAS_H, (fx1 - fx0) * CANVAS_W, (fy1 - fy0) * CANVAS_H);
    let y = fy1 * CANVAS_H + 20;

    // Pie de figura (Fig. N + descripción + escala temporal).
    ctx.fillStyle = PALETTE.ink;
    ctx.font = `italic 700 38px ${FONT_SERIF}`;
    const figLabel = `Fig. ${def.figure.number}. `;
    ctx.fillText(figLabel, M.left, y + 38);
    const lw = ctx.measureText(figLabel).width;
    ctx.font = `italic 38px ${FONT_SERIF}`;
    const capLines = this.wrapPlain(ctx, def.figure.caption, width - lw);
    capLines.forEach((l, i) => ctx.fillText(l, M.left + (i === 0 ? lw : 0), y + 38 + i * 48));
    y += 38 + capLines.length * 48;
    ctx.font = `italic 30px ${FONT_SERIF}`;
    ctx.fillStyle = PALETTE.hatch;
    for (const l of this.wrapPlain(ctx, def.timeScale, width)) {
      ctx.fillText(l, M.left, y + 10);
      y += 38;
    }
    y += 26;

    // Instrucción en negrita.
    ctx.font = `700 40px ${FONT_SERIF}`;
    ctx.fillStyle = PALETTE.ink;
    for (const l of this.wrapPlain(ctx, def.instruction, width)) {
      ctx.fillText(l, M.left, y + 40);
      y += 50;
    }
    y += 30;

    // Leyenda numerada (RF-25) con resaltado (RF-26).
    const parts = partsInMode(def, state.sceneMode);
    const twoCols = parts.length > 6;
    const colW = twoCols ? width / 2 : width;
    const rows = twoCols ? Math.ceil(parts.length / 2) : parts.length;
    const rowH = twoCols ? 96 : 84;
    parts.forEach((p, i) => {
      const col = twoCols && i >= rows ? 1 : 0;
      const x = M.left + col * colW;
      const yy = y + (i % rows) * rowH;
      const hi = state.legendHighlight === p.id;
      if (hi) {
        ctx.strokeStyle = PALETTE.blue;
        ctx.lineWidth = 3;
        this.handOval(ctx, x + 22, yy + 30, 30, 30);
      }
      ctx.fillStyle = hi ? PALETTE.blue : PALETTE.ink;
      ctx.font = `700 52px ${FONT_HAND}`;
      ctx.textAlign = 'center';
      ctx.fillText(String(partNumber(p, state.sceneMode)), x + 22, yy + 46);
      ctx.textAlign = 'left';
      ctx.font = `${hi ? '700 ' : ''}36px ${FONT_SERIF}`;
      ctx.fillText(p.name, x + 66, yy + 30);
      ctx.font = `italic 27px ${FONT_SERIF}`;
      ctx.fillStyle = hi ? PALETTE.blue : PALETTE.hatch;
      const tech = this.wrapPlain(ctx, p.tech, colW - 80)[0] ?? '';
      ctx.fillText(tech + (this.wrapPlain(ctx, p.tech, colW - 80).length > 1 ? '…' : ''), x + 66, yy + 64);
      hotspots.push({ kind: 'legend', id: p.id, rect: this.norm(x, yy - 6, x + colW - 10, yy + rowH - 10) });
    });

    // Pestaña «3D» en el borde exterior (RF-20).
    const tabX = isLeft ? 0 : CANVAS_W - 64;
    ctx.fillStyle = PALETTE.blue;
    ctx.fillRect(tabX, 260, 64, 180);
    ctx.save();
    ctx.translate(tabX + 32, 350);
    ctx.rotate(isLeft ? -Math.PI / 2 : Math.PI / 2);
    ctx.fillStyle = PALETTE.paper;
    ctx.font = `700 36px ${FONT_SERIF}`;
    ctx.textAlign = 'center';
    ctx.fillText('Ver en 3D', 0, 12);
    ctx.restore();
    void page;
  }

  /** RF-02 — ilustración en tinta, ajustada sin deformar dentro del rectángulo. */
  static drawFigure(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number): void {
    const iw = img.naturalWidth || 600;
    const ih = img.naturalHeight || 420;
    const k = Math.min(w / iw, h / ih);
    ctx.drawImage(img, x + (w - iw * k) / 2, y + (h - ih * k) / 2, iw * k, ih * k);
  }

  // ---------- utilidades ----------
  private norm(x0: number, y0: number, x1: number, y1: number): [number, number, number, number] {
    return [x0 / CANVAS_W, y0 / CANVAS_H, x1 / CANVAS_W, y1 / CANVAS_H];
  }

  private wrapPlain(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
    const words = text.split(/\s+/);
    const out: string[] = [];
    let cur = '';
    for (const w of words) {
      const t = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(t).width > width && cur) {
        out.push(cur);
        cur = w;
      } else cur = t;
    }
    if (cur) out.push(cur);
    return out;
  }

  /** Texto con negritas, alineado a la izquierda. Devuelve la y final. */
  private runs(
    ctx: CanvasRenderingContext2D,
    runs: Run[],
    x0: number,
    y: number,
    width: number,
    size: number,
    line: number,
    color: string,
    family: string,
    dry: boolean,
    tilt = 0,
    hotspots?: Hotspot[],
  ): number {
    const full = runs.map((r) => r.text).join('');
    const ranges = hotspots ? this.termRanges(full) : [];
    const words: { w: string; bold: boolean; term?: string }[] = [];
    let off = 0;
    for (const r of runs)
      for (const w of r.text.split(/(\s+)/)) {
        const start = off;
        off += w.length;
        if (!w.trim()) continue;
        const hit = ranges.find((g) => start < g.end && off > g.start);
        words.push({ w, bold: !!r.bold, term: hit?.term });
      }
    if (!dry) for (const g of ranges) this.usedTerms.add(g.term);
    const fontOf = (bold: boolean) => `${bold ? '700 ' : ''}${size}px ${family}`;
    ctx.font = fontOf(false);
    const space = ctx.measureText(' ').width;
    let x = x0;
    let yy = y + size;
    for (const { w, bold, term } of words) {
      ctx.font = fontOf(bold);
      const ww = ctx.measureText(w).width;
      if (x + ww > x0 + width && x > x0) {
        x = x0;
        yy += line;
      }
      if (term && !dry && hotspots) {
        ctx.save();
        ctx.strokeStyle = PALETTE.blue;
        ctx.lineWidth = 2.5;
        ctx.setLineDash([5, 6]);
        ctx.beginPath();
        ctx.moveTo(x, yy + size * 0.2);
        ctx.lineTo(x + ww, yy + size * 0.2);
        ctx.stroke();
        ctx.restore();
        hotspots.push({ kind: 'gloss', id: term, rect: this.norm(x - 4, yy - size, x + ww + 4, yy + size * 0.35) });
      }
      if (!dry) {
        ctx.fillStyle = color;
        if (tilt) {
          ctx.save();
          ctx.translate(x, yy);
          ctx.rotate(tilt);
          ctx.fillText(w, 0, 0);
          ctx.restore();
        } else ctx.fillText(w, x, yy);
      }
      x += ww + space;
    }
    return yy + (line - size);
  }

  private ornament(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x - 160, y);
    ctx.lineTo(x - 30, y);
    ctx.moveTo(x + 30, y);
    ctx.lineTo(x + 160, y);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 14, 0, Math.PI * 2);
    ctx.stroke();
  }

  /** Óvalo «dibujado a mano»: dos trazos ligeramente desplazados. */
  handOval(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number): void {
    for (let k = 0; k < 2; k++) {
      ctx.beginPath();
      for (let i = 0; i <= 40; i++) {
        const a = (i / 40) * Math.PI * 2.1 + k * 0.4;
        const j = 1 + 0.06 * Math.sin(a * 3 + k);
        const px = cx + Math.cos(a) * rx * j;
        const py = cy + Math.sin(a) * ry * j;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
  }
}
