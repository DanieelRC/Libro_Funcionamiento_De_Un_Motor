// Llamadas numeradas manuscritas con líneas guía hacia cada pieza (RF-25).
// Son botones del DOM: enfocables con Tab y con nombre accesible (RNF-06).
import * as THREE from 'three';
import type { SceneBase } from '../scenes/SceneBase';

const SVGNS = 'http://www.w3.org/2000/svg';

export class Callouts {
  readonly el: HTMLDivElement;
  private svg: SVGSVGElement;
  private labels = new Map<string, { btn: HTMLButtonElement; line: SVGLineElement; extra: HTMLSpanElement }>();
  private linkLine: SVGLineElement;
  private linkNote: HTMLDivElement;
  private link: { from: string; to: string } | null = null;
  private scene: SceneBase | null = null;
  /** Solo se muestran las llamadas de las piezas que pasan el filtro (explorador: un sistema). */
  filter: ((id: string) => boolean) | null = null;
  private v = new THREE.Vector3();
  private c = new THREE.Vector3();

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'callouts';
    this.svg = document.createElementNS(SVGNS, 'svg');
    this.svg.setAttribute('class', 'callout-lines');
    this.svg.setAttribute('aria-hidden', 'true');
    this.linkLine = document.createElementNS(SVGNS, 'line');
    this.linkLine.setAttribute('class', 'equiv-line');
    this.svg.appendChild(this.linkLine);
    this.linkNote = document.createElement('div');
    this.linkNote.className = 'equiv-note hand';
    this.el.append(this.svg, this.linkNote);
    parent.appendChild(this.el);
  }

  set(scene: SceneBase, numberOf: (id: string) => number, onClick: (id: string) => void, onHover: (id: string | null) => void): void {
    this.clear();
    this.scene = scene;
    for (const p of scene.parts.values()) {
      const btn = document.createElement('button');
      btn.className = 'callout hand';
      btn.type = 'button';
      const num = document.createElement('span');
      num.className = 'num';
      const extra = document.createElement('span');
      extra.className = 'extra';
      btn.append(num, extra);
      btn.addEventListener('click', () => onClick(p.id));
      btn.addEventListener('pointerenter', () => onHover(p.id));
      btn.addEventListener('pointerleave', () => onHover(null));
      btn.addEventListener('focus', () => onHover(p.id));
      btn.addEventListener('blur', () => onHover(null));
      const line = document.createElementNS(SVGNS, 'line');
      line.setAttribute('class', 'guide');
      this.svg.appendChild(line);
      this.el.appendChild(btn);
      this.labels.set(p.id, { btn, line, extra });
    }
    this.renumber(numberOf);
  }

  renumber(numberOf: (id: string) => number): void {
    if (!this.scene) return;
    for (const [id, l] of this.labels) {
      const n = numberOf(id);
      const name = this.scene.parts.get(id)!.def.name;
      (l.btn.firstChild as HTMLSpanElement).textContent = String(n);
      const extra = this.scene.calloutExtra(id);
      l.extra.textContent = extra ?? '';
      l.btn.setAttribute('aria-label', `${n}. ${name}${extra ? `: ${extra}` : ''}`);
    }
  }

  setHighlight(id: string | null): void {
    for (const [pid, l] of this.labels) l.btn.classList.toggle('on', pid === id);
  }

  setLink(from: string | null, to?: string, note?: string): void {
    this.link = from && to ? { from, to } : null;
    this.linkLine.style.display = this.link ? 'inline' : 'none';
    this.linkNote.style.display = this.link ? 'block' : 'none';
    this.linkNote.textContent = note ?? '';
  }

  update(camera: THREE.Camera, w: number, h: number): void {
    const s = this.scene;
    if (!s) return;
    s.root.getWorldPosition(this.c);
    this.c.y += 0.2 * s.root.scale.y;
    this.c.project(camera);
    const cx = (this.c.x * 0.5 + 0.5) * w;
    const cy = (-this.c.y * 0.5 + 0.5) * h;
    const visible = s.root.scale.y > s.fitScale * 0.95 && Math.abs(s.root.rotation.x) < 0.15;
    for (const [id, l] of this.labels) {
      const show = visible && s.isPresent(id) && (!this.filter || this.filter(id));
      l.btn.style.display = show ? '' : 'none';
      l.line.style.display = show ? '' : 'none';
      if (!show) continue;
      s.anchorWorld(id, this.v).project(camera);
      const ax = (this.v.x * 0.5 + 0.5) * w;
      const ay = (-this.v.y * 0.5 + 0.5) * h;
      let dx = ax - cx;
      let dy = ay - cy;
      const len = Math.hypot(dx, dy) || 1;
      dx /= len;
      dy /= len;
      const lx = THREE.MathUtils.clamp(ax + dx * 46, 18, w - 18);
      const ly = THREE.MathUtils.clamp(ay + dy * 46 - 6, 18, h - 18);
      l.btn.style.transform = `translate(${lx}px, ${ly}px) translate(-50%, -50%)`;
      l.btn.classList.toggle('left', dx < -0.2);
      l.line.setAttribute('x1', String(lx - dx * 12));
      l.line.setAttribute('y1', String(ly - dy * 12));
      l.line.setAttribute('x2', String(ax));
      l.line.setAttribute('y2', String(ay));
    }
    if (this.link && visible) {
      const a = s.anchorWorld(this.link.from, new THREE.Vector3()).project(camera);
      const b = s.anchorWorld(this.link.to, new THREE.Vector3()).project(camera);
      const x1 = (a.x * 0.5 + 0.5) * w;
      const y1 = (-a.y * 0.5 + 0.5) * h;
      const x2 = (b.x * 0.5 + 0.5) * w;
      const y2 = (-b.y * 0.5 + 0.5) * h;
      this.linkLine.setAttribute('x1', String(x1));
      this.linkLine.setAttribute('y1', String(y1));
      this.linkLine.setAttribute('x2', String(x2));
      this.linkLine.setAttribute('y2', String(y2));
      this.linkNote.style.transform = `translate(${(x1 + x2) / 2}px, ${(y1 + y2) / 2 - 34}px) translate(-50%, -50%) rotate(-3deg)`;
    }
  }

  clear(): void {
    for (const l of this.labels.values()) {
      l.btn.remove();
      l.line.remove();
    }
    this.labels.clear();
    this.scene = null;
    this.setLink(null);
  }
}
