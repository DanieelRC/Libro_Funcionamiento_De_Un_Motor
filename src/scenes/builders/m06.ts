// M-06 — El encendido: batería, bobina con vibrador, distribuidor y cuatro bujías.
// 1908 / Hoy (bobina por bujía). Pulsos eléctricos que llegan a cada bujía en orden 1-3-4-2.
import * as THREE from 'three';
import gsap from 'gsap';
import { PALETTE } from '../../config';
import { SceneBase } from '../SceneBase';
import { at, box, cyl, group } from '../parts/primitives';

const PLUG_X = [0.14, 0.22, 0.3, 0.38];
const ORDER = [0, 2, 3, 1]; // 1-3-4-2
const BLOCK_Y = 0.13;

export class M06 extends SceneBase {
  private theta = 0;
  private rotor!: THREE.Mesh;
  private leaf!: THREE.Mesh;
  private bigCoil!: THREE.Group;
  private smallCoils!: THREE.Group;
  private sparks: THREE.Mesh[] = [];
  private sparkT = [1, 1, 1, 1];
  private firing = -1;

  build(): void {
    const k = this.kit;
    this.model.add(k.contactShadow(0.92, 0.36));
    this.addDecor(k.base(0.92, 0.36));
    // bloque del motor (no numerado)
    this.addDecor(at(this.mesh(box(0.36, BLOCK_Y - 0.035, 0.16), '#f1efe9'), 0.26, 0.035 + (BLOCK_Y - 0.035) / 2, 0));

    // 1 Batería
    const bat = group(this.mesh(box(0.14, 0.1, 0.12)), at(this.mesh(cyl(0.01, 0.02, 'y', 8), '#d6d3cb'), -0.04, 0.06, 0), at(this.mesh(cyl(0.01, 0.02, 'y', 8), '#d6d3cb'), 0.04, 0.06, 0));
    bat.position.set(-0.36, 0.085, 0);
    this.addPart('battery', bat, new THREE.Vector3(-0.05, 0.07, 0.05));

    // 2 Bobina: grande (1908) o una pequeña sobre cada bujía (hoy).
    this.bigCoil = group(this.mesh(cyl(0.045, 0.16, 'y', 24)), at(this.mesh(cyl(0.05, 0.015, 'y', 24), '#e4e1d9'), 0, 0.085, 0));
    this.bigCoil.position.set(-0.16, 0.115, 0);
    this.smallCoils = group();
    for (const x of PLUG_X) this.smallCoils.add(at(this.mesh(cyl(0.022, 0.07, 'y', 16)), x, BLOCK_Y + 0.12, 0));
    const coil = group(this.bigCoil, this.smallCoils);
    this.addPart('coil', coil, new THREE.Vector3(-0.2, 0.2, 0.03));

    // 3 Vibrador: lámina que zumba sobre la bobina.
    this.leaf = this.mesh(box(0.06, 0.004, 0.02), '#d6d3cb');
    this.leaf.position.set(0.02, 0.012, 0);
    const vib = group(this.mesh(box(0.03, 0.02, 0.03), '#ecebe7'), this.leaf);
    vib.position.set(-0.16, 0.22, 0);
    this.addPart('vibrator', vib, new THREE.Vector3(0.05, 0.02, 0));

    // 4 Distribuidor con brazo giratorio.
    this.rotor = this.mesh(box(0.05, 0.01, 0.012), '#e4e1d9');
    this.rotor.geometry.translate(0.025, 0, 0);
    this.rotor.position.y = 0.05;
    const dist = group(this.mesh(cyl(0.05, 0.08, 'y', 24)), this.rotor);
    for (let i = 0; i < 4; i++) dist.add(at(this.mesh(cyl(0.006, 0.02, 'y', 6), '#d6d3cb'), Math.cos((i * Math.PI) / 2) * 0.035, 0.05, Math.sin((i * Math.PI) / 2) * 0.035));
    dist.position.set(0.0, 0.075, 0);
    this.addPart('distributor', dist, new THREE.Vector3(-0.03, 0.06, 0.04));

    // 5 Bujías con su chispa.
    const plugs = group();
    const sparkMat = k.disposer.track(new THREE.MeshBasicMaterial({ color: PALETTE.blue, transparent: true, opacity: 0 }));
    for (const x of PLUG_X) {
      plugs.add(at(this.mesh(cyl(0.011, 0.07, 'y', 12)), x, BLOCK_Y + 0.045, 0), at(this.mesh(cyl(0.016, 0.014, 'y', 6), '#dedbd2'), x, BLOCK_Y + 0.006, 0));
      const sp = new THREE.Mesh(k.disposer.track(new THREE.SphereGeometry(0.016, 10, 8)), sparkMat.clone());
      k.disposer.track(sp.material as THREE.Material);
      sp.position.set(x, BLOCK_Y - 0.005, 0.085);
      sp.userData.noInk = true;
      this.sparks.push(sp);
      this.model.add(sp);
    }
    this.addPart('plugs', plugs, new THREE.Vector3(0.26, BLOCK_Y + 0.09, 0.02));

    // Pulsos (en código: dependen del brazo del distribuidor).
    const C = (pts: [number, number, number][]) => new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const add = (id: string, curve: THREE.Curve<THREE.Vector3>, n: number) =>
      this.flows.add({ id, curve, color: PALETTE.blue, phases: Array.from({ length: n }, (_, i) => i / n), speed: 0.9 });
    add('bat-coil', C([[-0.32, 0.15, 0], [-0.26, 0.2, 0], [-0.18, 0.21, 0]]), 8);
    add('coil-dist', C([[-0.14, 0.2, 0], [-0.07, 0.2, 0], [0.0, 0.14, 0]]), 8);
    PLUG_X.forEach((x, i) => {
      add(`dist-${i}`, C([[0.0, 0.14, 0], [x * 0.5, 0.26, 0.02], [x, BLOCK_Y + 0.09, 0]]), 8);
      add(`today-${i}`, C([[-0.32, 0.15, 0], [-0.1, 0.3, 0.04], [x, BLOCK_Y + 0.16, 0]]), 8);
    });
    this.onMode(this.mode, false);
  }

  protected override onMode(mode: string, animate: boolean): void {
    const today = mode === 'today';
    for (const [g, on] of [
      [this.bigCoil, !today],
      [this.smallCoils, today],
    ] as const) {
      gsap.killTweensOf(g.scale);
      if (!animate) {
        g.visible = on;
        g.scale.setScalar(1);
      } else if (on) {
        g.visible = true;
        g.scale.set(1, 0.001, 1);
        gsap.to(g.scale, { y: 1, duration: 0.55, delay: 0.35, ease: 'back.out(1.6)' });
      } else gsap.to(g.scale, { y: 0.001, duration: 0.35, onComplete: () => void (g.visible = false) });
    }
    for (const p of this.parts.values()) {
      const present = !p.def.modes || p.def.modes.includes(mode);
      this.setPresence(p.id, present && !this.isRemoved(p.id), animate);
    }
  }

  protected override extraFlows(): void {
    const today = this.mode === 'today';
    const plugs = !this.isRemoved('plugs');
    this.flows.setActive('bat-coil', today ? 0 : 1);
    this.flows.setActive('coil-dist', today ? 0 : 1);
    for (let i = 0; i < 4; i++) {
      const on = plugs && this.firing === i ? 1 : 0;
      this.flows.setActive(`dist-${i}`, today ? 0 : on);
      this.flows.setActive(`today-${i}`, today ? on : 0);
    }
  }

  protected animate(dt: number): void {
    this.theta += dt * 1.6;
    const seg = Math.floor(this.theta / (Math.PI / 2)) % 4;
    const cyl = ORDER[seg];
    if (cyl !== this.firing) {
      this.firing = cyl;
      if (!this.isRemoved('plugs')) this.sparkT[cyl] = -0.35; // la chispa llega cuando el pulso termina su recorrido
    }
    this.rotor.rotation.y = -this.theta + Math.PI / 4;
    this.leaf.rotation.z = this.mode === '1908' ? Math.sin(this.time * 80) * 0.15 : 0;
    this.sparks.forEach((s, i) => {
      this.sparkT[i] = Math.min(1, this.sparkT[i] + dt * 2.5);
      const t = this.sparkT[i];
      (s.material as THREE.MeshBasicMaterial).opacity = t > 0 && t < 1 ? (1 - t) ** 2 : 0;
      s.scale.setScalar(0.6 + Math.max(0, t) * 1.5);
    });
  }
}
