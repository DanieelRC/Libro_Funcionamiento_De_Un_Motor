// M-08 — El motor de dos tiempos: lumbreras, conducto de paso, deflector y malla.
import * as THREE from 'three';
import { SceneBase } from '../SceneBase';
import { FlowParticles } from '../../flow/FlowParticles';
import { at, box, cyl, group, halfTube } from '../parts/primitives';

const CRANK_Y = 0.1;
const R = 0.05;
const L = 0.2;
const BORE = 0.08;
const HEAD_Y = 0.6;
const EXH_Y = 0.42; // borde superior de la lumbrera de escape
const TRANSFER_Y = 0.39; // borde superior de la boca de paso
const STOPS = [0, Math.PI * 0.75, Math.PI, Math.PI * 1.35]; // paso a paso

export class M08 extends SceneBase {
  private theta = Math.PI * 0.2;
  private hold = 0;
  private stop = 0;
  private piston!: THREE.Group;
  private deflector!: THREE.Group;
  private rod!: THREE.Group;
  private crank!: THREE.Group;

  build(): void {
    const k = this.kit;
    this.model.add(k.contactShadow(0.84, 0.44));
    this.addDecor(k.base(0.84, 0.44));

    // Cilindro, culata y cárter en corte (no numerados).
    this.addDecor(group(k.cutRing(BORE, BORE + 0.02, 0.26, HEAD_Y), k.cutRing(0.004, BORE + 0.02, HEAD_Y, HEAD_Y + 0.05), k.cutRing(0.13, 0.15, 0.035, 0.26, '#f4f2ec'), k.cutRing(0.08, 0.15, 0.24, 0.26, '#f4f2ec')));

    // Pistón (no numerado) con 4 deflector en su cabeza.
    this.piston = group(this.mesh(cyl(BORE - 0.003, 0.1, 'y', 32)), at(this.mesh(cyl(0.011, 0.11, 'z', 10), '#e4e1d9'), 0, -0.02, 0));
    this.model.add(this.piston);
    this.kit.inkify(this.piston, this.decorOutline);
    this.deflector = group(at(this.mesh(box(0.016, 0.035, BORE * 1.6)), -0.012, 0.0175, 0));
    this.addPart('deflector', this.deflector, new THREE.Vector3(-0.01, 0.04, 0.03));

    // Biela y cigüeñal (no numerados).
    this.rod = group(at(this.mesh(box(0.02, L - 0.03, 0.018)), 0, -L / 2, 0), at(this.mesh(cyl(0.026, 0.026, 'z')), 0, -L, 0));
    this.crank = group(this.mesh(cyl(0.02, 0.28, 'z')), at(this.mesh(box(0.05, R + 0.04, 0.016)), 0, R / 2 - 0.01, 0.03), at(this.mesh(box(0.05, R + 0.04, 0.016)), 0, R / 2 - 0.01, -0.03), at(this.mesh(cyl(0.015, 0.08, 'z')), 0, R, 0));
    this.crank.position.y = CRANK_Y;
    for (const o of [this.rod, this.crank]) {
      this.model.add(o);
      this.kit.inkify(o, this.decorOutline);
    }

    const tube = (id: string, r: number) => {
      const f = this.def.flows.find((x) => x.id === id)!;
      const m = new THREE.Mesh(k.disposer.track(halfTube(FlowParticles.curveOf(f), r, 30, 10)), k.toon('#f6f4ef', true));
      m.userData.noInk = true;
      return m;
    };
    // 1 Lumbrera de admisión (al cárter), 2 conducto de paso, 3 lumbrera de escape.
    this.addPart('intake-port', group(tube('intake', 0.028), at(this.mesh(cyl(0.04, 0.012, 'x', 24)), 0.42, 0.16, 0)), new THREE.Vector3(0.3, 0.2, 0));
    this.addPart('transfer', group(tube('transfer', 0.03)), new THREE.Vector3(-0.2, 0.25, 0));
    this.addPart('exhaust-port', group(tube('exhaust', 0.03), at(this.mesh(cyl(0.042, 0.012, 'x', 24)), 0.42, 0.42, 0)), new THREE.Vector3(0.3, 0.46, 0));
    // 5 Malla dentro del conducto de paso.
    const screen = group(this.mesh(box(0.05, 0.004, 0.05), '#f4f2ec'));
    for (let i = -2; i <= 2; i++) {
      screen.add(at(this.mesh(box(0.05, 0.006, 0.002), '#9a968c'), 0, 0, i * 0.01));
      screen.add(at(this.mesh(box(0.002, 0.006, 0.05), '#9a968c'), i * 0.01, 0, 0));
    }
    screen.position.set(-0.17, 0.25, 0);
    this.addPart('screen', screen, new THREE.Vector3(0.0, 0.01, 0.03));

    this.addFlowsFromDef();
    this.pose();
  }

  private pinY(): number {
    const s = Math.sin(this.theta);
    return CRANK_Y + R * Math.cos(this.theta) + Math.sqrt(L * L - R * R * s * s);
  }
  private top(): number {
    return this.pinY() + 0.07;
  }

  protected override flowGate(id: string): number {
    const top = this.top();
    if (id === 'exhaust') return THREE.MathUtils.clamp((EXH_Y - top) / 0.02, 0, 1);
    if (id === 'transfer') return THREE.MathUtils.clamp((TRANSFER_Y - top) / 0.015, 0, 1);
    if (id === 'intake') return Math.cos(this.theta) > 0.5 ? 1 : 0; // cerca del PMS: el cárter aspira
    return 1;
  }

  protected override onMode(mode: string): void {
    this.hold = 0;
    if (mode === 'step') {
      this.stop = 0;
      this.theta = STOPS[0];
    }
  }

  protected animate(dt: number): void {
    if (this.mode === 'cont') this.theta = (this.theta + dt * Math.PI) % (Math.PI * 2);
    else if (this.hold > 0) this.hold -= dt;
    else {
      const target = STOPS[(this.stop + 1) % STOPS.length] + (this.stop + 1 >= STOPS.length ? Math.PI * 2 : 0);
      this.theta += dt * Math.PI * 0.6;
      if (this.theta >= target) {
        this.stop = (this.stop + 1) % STOPS.length;
        this.theta = STOPS[this.stop];
        this.hold = 1.4;
      }
    }
    this.pose();
  }

  private pose(): void {
    const th = this.theta;
    const pin = this.pinY();
    this.piston.position.y = pin + 0.02;
    this.deflector.position.y = pin + 0.07;
    this.rod.position.y = pin;
    this.rod.rotation.z = Math.asin((R * Math.sin(th)) / L);
    this.crank.rotation.z = -th;
  }
}
