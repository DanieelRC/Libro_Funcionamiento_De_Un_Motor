// C-02 — A dónde se va la energía (RF-36, RF-37): cuatro coches a la misma escala;
// cada uno emite 100 puntos; los azules llegan a las ruedas y los demás se desprenden en rojo,
// en la proporción del punto medio del rango de la tabla del resumen (leída de book.json).
import * as THREE from 'three';
import gsap from 'gsap';
import { PALETTE } from '../../config';
import type { Book } from '../../types';
import { FlowParticles } from '../../flow/FlowParticles';
import { SceneBase } from '../SceneBase';
import { at, box, cyl, group } from '../parts/primitives';
import { chassis } from './car';

const CARS = [
  { id: 'car-gas', row: 'Gasolina', source: 'tank' },
  { id: 'car-hybrid', row: 'Híbrido', source: 'tank' },
  { id: 'car-phev', row: 'Híbrido enchufable', source: 'battery' },
  { id: 'car-ev', row: 'Eléctrico', source: 'battery' },
] as const;
const PARTICLES = 100;
const SCALE = 0.5;
const GRID: [number, number][] = [
  [-0.25, -0.2],
  [0.25, -0.2],
  [-0.25, 0.22],
  [0.25, 0.22],
];

export type EnergyRow = { city: [number, number]; highway: [number, number]; source: string };

/** Lee la tabla «Motorización | Ciudad | Carretera | Fuente» de la sección del resumen. */
export function energyTable(book: Book): Record<string, EnergyRow> {
  const out: Record<string, EnergyRow> = {};
  const range = (s: string): [number, number] => {
    const m = s.match(/(\d+(?:[.,]\d+)?)\s*[–-]\s*(\d+(?:[.,]\d+)?)/);
    return m ? [parseFloat(m[1].replace(',', '.')), parseFloat(m[2].replace(',', '.'))] : [0, 0];
  };
  for (const p of book.pages) {
    if (p.section !== 'a-donde-se-va-la-energia') continue;
    for (const b of p.blocks) {
      if (b.t !== 'table') continue;
      for (const r of b.rows) out[r[0]] = { city: range(r[1]), highway: range(r[2]), source: r[3] ?? '' };
    }
  }
  return out;
}
export const midpoint = (r: [number, number]): number => (r[0] + r[1]) / 2;

/** Reparte `blue` de `n` partículas lo más uniforme posible (Bresenham). */
export function splitPhases(n: number, blue: number): { wheels: number[]; losses: number[] } {
  const wheels: number[] = [];
  const losses: number[] = [];
  for (let i = 0; i < n; i++) {
    const isBlue = Math.floor(((i + 1) * blue) / n) > Math.floor((i * blue) / n);
    (isBlue ? wheels : losses).push(i / n);
  }
  return { wheels, losses };
}

export class C02 extends SceneBase {
  readonly data: Record<string, EnergyRow> = {};
  private wheels: THREE.Mesh[] = [];
  private focusCar: string = CARS[0].id;

  build(): void {
    Object.assign(this.data, energyTable(this.ctx.book));
    const k = this.kit;
    this.model.add(k.contactShadow(0.98, 0.86));
    this.addDecor(k.base(0.98, 0.86, 0.02));
    const narrow = this.ctx.narrow;

    CARS.forEach((car, i) => {
      const body = group();
      const { frame, wheels, shell } = chassis(k);
      frame.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) o.userData.partId = car.id;
      });
      body.add(frame, shell);
      this.wheels.push(...wheels);
      // fuente de energía y convertidor
      if (car.source === 'tank') body.add(at(this.mesh(box(0.12, 0.07, 0.16)), -0.2, 0.1, 0));
      else body.add(at(this.mesh(box(0.34, 0.03, 0.24), '#f4f2ec'), -0.04, 0.055, 0));
      if (car.id === 'car-gas' || car.id === 'car-hybrid' || car.id === 'car-phev')
        body.add(at(this.mesh(box(0.14, 0.11, 0.14)), 0.2, 0.15, 0));
      if (car.id !== 'car-gas') body.add(at(this.mesh(cyl(0.045, 0.09, 'z', 20), '#ecebe7'), 0.24, 0.09, car.id === 'car-ev' ? 0 : 0.12));
      const [gx, gz] = narrow ? [0, 0] : GRID[i];
      const s = narrow ? SCALE * 1.7 : SCALE;
      body.position.set(gx, 0.02, gz);
      body.scale.setScalar(s);
      this.addPart(car.id, body, new THREE.Vector3(-0.1, 0.36, 0));
      if (narrow && i > 0) this.setPresence(car.id, false, false);

      // Flujos de los dos modos: el mismo número de puntos sale de cada fuente.
      const m = new THREE.Matrix4().compose(new THREE.Vector3(gx, 0.02, gz), new THREE.Quaternion(), new THREE.Vector3(s, s, s));
      const wheelsDef = this.def.flows.find((f) => f.id === 'to-wheels')!;
      const lossDef = this.def.flows.find((f) => f.id === 'losses')!;
      for (const mode of ['city', 'highway'] as const) {
        const row = this.data[car.row];
        const pct = row ? midpoint(row[mode]) : 0;
        const { wheels: wp, losses: lp } = splitPhases(PARTICLES, Math.round(pct));
        const cw = FlowParticles.curveOf(wheelsDef);
        const cl = FlowParticles.curveOf(lossDef);
        // las curvas del JSON salen de la fuente; se desplazan a la fuente de cada coche
        const src = car.source === 'tank' ? new THREE.Vector3(0, 0, 0) : new THREE.Vector3(0, -0.04, 0);
        for (const c of [cw, cl]) c.points.forEach((p) => p.add(src).applyMatrix4(m));
        this.flows.add({ id: `${car.id}:${mode}:w`, curve: cw, color: PALETTE.blue, phases: wp, speed: 0.4, size: 0.012 });
        this.flows.add({
          id: `${car.id}:${mode}:l`,
          curve: cl,
          color: PALETTE.blue,
          phases: lp,
          speed: 0.4,
          turnAt: 0.42,
          turnColor: PALETTE.red,
          size: 0.012,
        });
      }
    });

    if (narrow) {
      this.extraSwitch = {
        label: 'Coche',
        options: CARS.map((c) => ({ id: c.id, label: this.def.parts.find((p) => p.id === c.id)!.name })),
        value: this.focusCar,
        onChange: (id) => this.focus(id),
      };
    }
  }

  /** Móvil: un coche a la vez (RF-36). */
  focus(id: string): void {
    if (id === this.focusCar) return;
    this.setPresence(this.focusCar, false, true);
    this.focusCar = id;
    this.setPresence(id, true, true, 0.3);
    if (this.extraSwitch) this.extraSwitch.value = id;
  }

  protected override extraFlows(): void {
    for (const car of CARS) {
      const visible = this.isPresent(car.id);
      for (const mode of ['city', 'highway']) {
        const on = visible && this.mode === mode ? 1 : 0;
        this.flows.setActive(`${car.id}:${mode}:w`, on);
        this.flows.setActive(`${car.id}:${mode}:l`, on);
      }
    }
  }

  protected override flowGate(): number {
    return 0; // los flujos genéricos del JSON solo sirven de plantilla
  }

  override calloutExtra(id: string): string | null {
    const car = CARS.find((c) => c.id === id);
    const row = car && this.data[car.row];
    if (!row) return null;
    const mid = midpoint(row[this.mode as 'city' | 'highway']);
    const txt = `${Number.isInteger(mid) ? mid : mid.toFixed(1)} % a las ruedas`;
    return id === 'car-ev' ? `${txt} · medido desde el enchufe, sin las pérdidas de la planta generadora` : txt;
  }

  /** Proporción azul activa por coche (verificación de RF-37). */
  blueShare(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const car of CARS) {
      const row = this.data[car.row];
      if (!row) continue;
      out[car.id] = splitPhases(PARTICLES, Math.round(midpoint(row[this.mode as 'city' | 'highway']))).wheels.length;
    }
    return out;
  }

  protected animate(dt: number): void {
    for (const w of this.wheels) w.rotation.z -= dt * 1.2;
  }

  override dispose(): void {
    gsap.killTweensOf(this);
    super.dispose();
  }
}
