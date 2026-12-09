// Interruptor de modo con óvalo dibujado a mano sobre la opción activa (RF-29, RF-34).

let uid = 0;
/** Trazo de óvalo irregular, dos vueltas ligeramente desplazadas. */
function ovalPath(w: number, h: number, seed: number): string {
  const cx = w / 2;
  const cy = h / 2;
  const pts: string[] = [];
  for (let i = 0; i <= 56; i++) {
    const a = (i / 48) * Math.PI * 2 - 0.5;
    const j = 1 + 0.05 * Math.sin(a * 3 + seed) + (i > 48 ? 0.04 : 0);
    pts.push(`${(cx + Math.cos(a) * (w / 2) * j).toFixed(1)},${(cy + Math.sin(a) * (h / 2) * j).toFixed(1)}`);
  }
  return `M${pts.join(' L')}`;
}

export class ModeSwitch {
  readonly el: HTMLDivElement;
  private svg: SVGSVGElement;
  private path: SVGPathElement;
  private buttons = new Map<string, HTMLButtonElement>();

  constructor(label: string, options: { id: string; label: string }[], value: string, onChange: (id: string) => void) {
    this.el = document.createElement('div');
    this.el.className = 'mode-switch';
    this.el.setAttribute('role', 'group');
    this.el.setAttribute('aria-label', label);
    const lbl = document.createElement('span');
    lbl.className = 'lbl';
    lbl.textContent = `${label}:`;
    this.el.appendChild(lbl);
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svg.setAttribute('class', 'oval');
    this.svg.setAttribute('aria-hidden', 'true');
    this.path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    this.path.setAttribute('stroke-dasharray', '400');
    this.svg.appendChild(this.path);
    this.el.appendChild(this.svg);
    for (const o of options) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = o.label;
      b.setAttribute('aria-pressed', String(o.id === value));
      b.addEventListener('click', () => {
        this.set(o.id);
        onChange(o.id);
      });
      this.buttons.set(o.id, b);
      this.el.appendChild(b);
    }
    requestAnimationFrame(() => this.set(value, false));
    addEventListener('resize', () => this.place(false));
  }

  private current = '';
  set(id: string, draw = true): void {
    this.current = id;
    for (const [k, b] of this.buttons) b.setAttribute('aria-pressed', String(k === id));
    this.place(draw);
  }

  private place(draw: boolean): void {
    const b = this.buttons.get(this.current);
    if (!b || !b.offsetWidth) return;
    const w = b.offsetWidth + 10;
    const h = b.offsetHeight + 4;
    this.svg.setAttribute('width', String(w));
    this.svg.setAttribute('height', String(h));
    this.svg.style.width = `${w}px`;
    this.svg.style.height = `${h}px`;
    this.svg.style.transform = `translate(${b.offsetLeft - 5}px, ${b.offsetTop - 2}px)`;
    this.svg.style.left = '0';
    this.svg.style.top = '0';
    this.path.setAttribute('d', ovalPath(w - 4, h - 4, ++uid));
    this.path.setAttribute('transform', 'translate(2 2)');
    if (draw) {
      this.svg.classList.remove('draw');
      void this.svg.getBoundingClientRect();
      this.svg.classList.add('draw');
    }
  }
}
