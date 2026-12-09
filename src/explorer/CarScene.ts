// CarScene — el coche del explorador como una escena más (SceneBase): resaltado, contornos
// fantasma, flujos y dispose() vienen de la base; aquí van cofre, bloque abierto, rayos X y motor.
import * as THREE from 'three';
import gsap from 'gsap';
import { PALETTE, prefersReducedMotion } from '../config';
import { FLOW_COLORS } from '../flow/FlowParticles';
import type { CarData, SceneDef } from '../types';
import { SceneBase, type SceneContext } from '../scenes/SceneBase';
import { buildBody, type Body } from './carBody';
import { buildBay, type BayHandles, type Builder } from './engineBay';
import { buildCore, type CoreHandles } from './engineCore';

export type EngineState = 'off' | 'crank' | 'run';

/** SceneDef sintético a partir de car.json para reutilizar SceneBase. */
export function carSceneDef(car: CarData): SceneDef {
  return {
    id: 'CAR',
    section: '',
    title: car.title,
    figure: { number: 0, svg: '', caption: '' },
    instruction: '',
    timeScale: '',
    description: 'Coche de gasolina en 3D. Abre el cofre y toca cualquier pieza para saber qué hace.',
    modes: [{ id: 'explore', label: 'Explorar', default: true }],
    parts: car.parts.map((p, i) => ({ n: i + 1, id: p.id, name: p.name, explode: [0, 0, 0], card: p.how, tech: p.tech, today: p.today })),
    flows: [],
    priority: 'F2',
  };
}

export class CarScene extends SceneBase {
  body!: Body;
  private bay!: BayHandles;
  private core!: CoreHandles;
  hoodOpen = false;
  blockOpen = false;
  xray = false;
  engine: EngineState = 'off';
  drive = false;
  private theta = 0;
  private speed = 0;
  private xrayLines: THREE.Group | null = null;
  private activeFlow: string | null = null;
  private sparkT = [1, 1, 1, 1];
  private lastFiring = -1;

  constructor(
    ctx: SceneContext,
    private car: CarData,
  ) {
    super(ctx);
  }

  build(): void {
    const k = this.kit;
    this.fitScale = 1;
    this.model.add(k.contactShadow(1.9, 0.9));
    this.addDecor(k.base(2.2, 1.15, 0.03));

    const b: Builder = {
      kit: k,
      mesh: (geo, color) => this.mesh(geo, color),
      part: (id, body, anchor) => void this.addPart(id, body, anchor),
      decor: (obj) => this.addDecor(obj),
    };
    this.body = buildBody(k);
    const bodyGroup = new THREE.Group();
    bodyGroup.add(this.body.cabin);
    this.addPart('carroceria', bodyGroup, new THREE.Vector3(-0.2, 0.78, 0));
    this.addPart('cofre', this.body.hood as THREE.Group, new THREE.Vector3(0.32, 0.03, 0));
    const wheels = new THREE.Group();
    wheels.add(...this.body.wheels);

    this.bay = buildBay(b);
    this.addPart('ruedas', wheels, new THREE.Vector3(0.48, 0.34, 0.4));
    const sparkMat = k.disposer.track(new THREE.MeshBasicMaterial({ color: PALETTE.blue, transparent: true, opacity: 0 }));
    this.core = buildCore(b, sparkMat);
    // Las piezas internas esperan a que se abra el bloque.
    for (const p of this.car.parts) if (p.internal) this.setPresence(p.id, false, false);

    this.buildFlows();
  }

  // ---------- flujos a través de los anclajes de las piezas ----------
  private buildFlows(): void {
    this.root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(this.root.matrixWorld).invert();
    for (const f of this.car.flows) {
      const pts: THREE.Vector3[] = [];
      for (const s of f.steps) {
        const p = this.anchorWorld(s.part).applyMatrix4(inv);
        if (!pts.length || pts[pts.length - 1].distanceTo(p) > 0.01) pts.push(p);
      }
      const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
      const n = Math.round(curve.getLength() / 0.03);
      this.flows.add({ id: f.id, curve, color: FLOW_COLORS[f.color], phases: Array.from({ length: n }, (_, i) => i / n), speed: 0.12, size: 0.012 });
    }
  }
  setFlow(id: string | null): void {
    this.activeFlow = id;
  }
  protected override extraFlows(): void {
    for (const f of this.car.flows) this.flows.setActive(f.id, f.id === this.activeFlow ? 1 : 0);
  }

  // ---------- estados ----------
  async setHood(open: boolean): Promise<void> {
    if (open === this.hoodOpen) return;
    this.hoodOpen = open;
    const d = prefersReducedMotion() ? 0 : 0.8;
    await gsap.to(this.body.hood.rotation, { z: open ? 1.15 : 0, duration: d, ease: 'power2.inOut' });
  }

  setBlockOpen(open: boolean): void {
    if (open === this.blockOpen) return;
    this.blockOpen = open;
    for (const id of ['bloque', 'culata']) {
      this.ghost(id, open, false);
      this.setPresence(id, !open, true);
    }
    let delay = open ? 0.25 : 0;
    for (const p of this.car.parts)
      if (p.internal) {
        this.setPresence(p.id, open, true, delay);
        delay += open ? 0.06 : 0;
      }
  }

  setXray(on: boolean): void {
    if (on === this.xray) return;
    this.xray = on;
    const cab = this.parts.get('carroceria')!;
    const hood = this.parts.get('cofre')!;
    if (on) {
      this.root.updateMatrixWorld(true);
      this.xrayLines = this.kit.dashed(cab.body, false);
      this.xrayLines.applyMatrix4(new THREE.Matrix4().copy(this.root.matrixWorld).invert().multiply(cab.body.matrixWorld));
      this.root.add(this.xrayLines);
    } else if (this.xrayLines) {
      this.root.remove(this.xrayLines);
      this.xrayLines = null;
    }
    cab.wrapper.visible = !on;
    hood.wrapper.visible = !on;
  }

  setEngine(state: EngineState): void {
    this.engine = state;
  }

  /** Centro (mundo) de varias piezas, para encuadrar un sistema. */
  centerOf(ids: string[]): THREE.Vector3 {
    const c = new THREE.Vector3();
    const v = new THREE.Vector3();
    for (const id of ids) c.add(this.anchorWorld(id, v));
    return c.divideScalar(Math.max(1, ids.length));
  }

  override calloutExtra(id: string): string | null {
    return this.parts.get(id)?.def.name ?? null;
  }

  protected animate(dt: number): void {
    const target = this.engine === 'run' ? 3 * Math.PI : this.engine === 'crank' ? Math.PI : 0;
    this.speed += (target - this.speed) * Math.min(1, dt * 2);
    this.theta += this.speed * dt;
    this.core.pose(this.theta);
    for (const s of this.bay.spinners) s.obj.rotation[s.axis] += this.speed * dt * s.ratio;
    this.bay.fan.rotation.x += dt * (this.engine === 'run' ? 9 : 0);
    if (this.drive) for (const w of this.body.wheels) w.rotation.z -= dt * 3;
    // chispas en orden 1-3-4-2 solo con el motor encendido
    const f = this.engine === 'run' ? this.core.firing(this.theta) : -1;
    if (f >= 0 && f !== this.lastFiring) this.sparkT[f] = 0;
    this.lastFiring = f;
    this.core.sparks.forEach((s, i) => {
      this.sparkT[i] = Math.min(1, this.sparkT[i] + dt * 4);
      (s.material as THREE.MeshBasicMaterial).opacity = this.sparkT[i] < 1 ? (1 - this.sparkT[i]) ** 2 : 0;
    });
    this.bay.throttle.rotation.z = this.engine === 'run' ? 0.6 : 0.1;
  }

  override dispose(): void {
    if (this.xrayLines) this.root.remove(this.xrayLines);
    gsap.killTweensOf(this.body.hood.rotation);
    super.dispose();
  }
}
