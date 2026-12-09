// M-04 — Cigüeñal, volante y biela partida; un cilindro o cuatro.
import * as THREE from 'three';
import gsap from 'gsap';
import { SceneBase } from '../SceneBase';
import { at, box, cyl, group } from '../parts/primitives';

const AXIS_Y = 0.22;
const R = 0.06;
const L = 0.2;
const FLY_X = 0.33;
const CONFIG = {
  one: { throws: [{ x: -0.05, a: 0 }], mains: [-0.2, 0.1] },
  four: {
    throws: [
      { x: -0.37, a: 0 },
      { x: -0.22, a: Math.PI },
      { x: -0.07, a: Math.PI },
      { x: 0.08, a: 0 },
    ],
    mains: [-0.45, -0.145, 0.16],
  },
} as const;
type Cfg = keyof typeof CONFIG;

interface Cyl {
  x: number;
  a: number;
  rod: THREE.Group;
  cap: THREE.Group;
  piston: THREE.Mesh;
}

export class M04 extends SceneBase {
  private theta = 0;
  private sets = new Map<Cfg, { throwG: THREE.Group; pinG: THREE.Group; bearingG: THREE.Group; rodG: THREE.Group; shaft: THREE.Mesh; pistons: THREE.Group; cyls: Cyl[] }>();
  private flywheel!: THREE.Group;
  private capOpen = 0;

  build(): void {
    const k = this.kit;
    this.model.add(k.contactShadow(1.0, 0.42));
    this.addDecor(k.base(1.0, 0.42));
    this.model.position.x = 0.05;

    const throwBody = group();
    const pinBody = group();
    const bearingBody = group();
    const rodBody = group();
    const pistons = group();

    for (const cfg of ['one', 'four'] as Cfg[]) {
      const c = CONFIG[cfg];
      const throwG = group();
      const pinG = group();
      const bearingG = group();
      const rodG = group();
      const pistonG = group();
      // eje principal
      const x0 = Math.min(...c.mains) - 0.03;
      const len = FLY_X - x0;
      const shaft = this.mesh(cyl(0.02, len, 'x'), '#ecebe7');
      shaft.position.set(x0 + len / 2, 0, 0);
      throwG.add(shaft);
      const cyls: Cyl[] = [];
      for (const t of c.throws) {
        // codo: dos brazos en el plano YZ; el muñón a radio R
        const arm = group(
          at(this.mesh(box(0.016, R + 0.045, 0.05)), t.x - 0.032, R / 2 - 0.012, 0),
          at(this.mesh(box(0.016, R + 0.045, 0.05)), t.x + 0.032, R / 2 - 0.012, 0),
        );
        arm.rotation.x = 0;
        const armPivot = group(arm);
        armPivot.userData.a = t.a;
        throwG.add(armPivot);
        const pin = group(at(this.mesh(cyl(0.016, 0.05, 'x'), '#f4f2ec'), t.x, R, 0));
        pin.userData.a = t.a;
        pinG.add(pin);
        // biela: cuerpo, cabeza y tapa partida con pernos
        const cap = group(
          at(this.mesh(box(0.05, 0.016, 0.03), '#e4e1d9'), 0, -0.012, 0),
          at(this.mesh(cyl(0.004, 0.04, 'y', 8), '#9a968c'), -0.02, -0.006, 0),
          at(this.mesh(cyl(0.004, 0.04, 'y', 8), '#9a968c'), 0.02, -0.006, 0),
        );
        const rod = group(
          at(this.mesh(box(0.018, L - 0.03, 0.016)), 0, L / 2, 0),
          at(this.mesh(box(0.05, 0.016, 0.03)), 0, 0.012, 0),
          at(this.mesh(cyl(0.014, 0.022, 'x')), 0, L, 0),
          cap,
        );
        rodG.add(rod);
        const piston = this.mesh(cyl(0.035, 0.05, 'y', 20), '#f8f7f3');
        pistonG.add(piston);
        cyls.push({ x: t.x, a: t.a, rod, cap, piston });
      }
      for (const mx of c.mains) {
        const ped = group(
          at(this.mesh(box(0.05, AXIS_Y - 0.035 - 0.02, 0.07), '#f1efe9'), mx, -(AXIS_Y - 0.035) / 2 - 0.01 + 0.0, 0),
          k.cutRing(0.021, 0.04, -0.025, 0.025, '#e9e7e1'),
        );
        (ped.children[1] as THREE.Group).rotation.z = Math.PI / 2;
        (ped.children[1] as THREE.Group).position.x = mx;
        bearingG.add(ped);
      }
      throwBody.add(throwG);
      pinBody.add(pinG);
      bearingBody.add(bearingG);
      rodBody.add(rodG);
      pistons.add(pistonG);
      this.sets.set(cfg, { throwG, pinG, bearingG, rodG, shaft, pistons: pistonG, cyls });
    }

    for (const b of [throwBody, pinBody, bearingBody]) b.position.y = AXIS_Y;
    this.addPart('throw', throwBody, new THREE.Vector3(-0.08, -0.02, 0.03));
    this.addPart('pin', pinBody, new THREE.Vector3(-0.05, 0.06, 0.02));
    this.addPart('bearing', bearingBody, new THREE.Vector3(-0.2, -0.08, 0.04));

    this.flywheel = group(
      this.mesh(cyl(0.16, 0.03, 'x', 40), '#f8f7f3'),
      at(this.mesh(cyl(0.12, 0.05, 'x', 40), '#ecebe7'), 0, 0, 0),
      this.mesh(cyl(0.035, 0.07, 'x', 20), '#e4e1d9'),
    );
    this.flywheel.position.set(FLY_X, AXIS_Y, 0);
    this.addPart('flywheel', this.flywheel, new THREE.Vector3(0.02, 0.12, 0.08));
    this.addPart('rod', rodBody, new THREE.Vector3(-0.03, AXIS_Y + 0.12, 0.02));
    this.addDecor(pistons);

    this.addFlowsFromDef(() => new THREE.Matrix4().makeTranslation(FLY_X + 0.03, AXIS_Y, 0));
    this.onMode(this.mode, false);
    this.pose();
  }

  protected override onMode(mode: string, animate: boolean): void {
    for (const [cfg, s] of this.sets) {
      const on = cfg === mode;
      for (const g of [s.throwG, s.pinG, s.bearingG, s.rodG, s.pistons]) {
        gsap.killTweensOf(g.scale);
        if (!animate) {
          g.visible = on;
          g.scale.setScalar(1);
        } else if (on) {
          g.visible = true;
          g.scale.set(1, 0.001, 1);
          gsap.to(g.scale, { y: 1, duration: 0.6, delay: 0.3, ease: 'back.out(1.5)' });
        } else {
          gsap.to(g.scale, { y: 0.001, duration: 0.3, ease: 'power2.in', onComplete: () => void (g.visible = false) });
        }
      }
    }
  }

  override onPartActivate(id: string): void {
    if (id === 'rod') gsap.to(this, { capOpen: this.capOpen > 0.5 ? 0 : 1, duration: 0.6, ease: 'power2.inOut' });
  }

  protected animate(dt: number): void {
    this.theta += dt * Math.PI; // una vuelta en 2 s
    this.pose();
  }

  private pose(): void {
    const th = this.theta;
    this.flywheel.rotation.x = th;
    for (const s of this.sets.values()) {
      s.shaft.rotation.x = th;
      s.throwG.children.forEach((o) => {
        if (o.userData.a !== undefined) o.rotation.x = th + (o.userData.a as number);
      });
      s.pinG.children.forEach((o) => (o.rotation.x = th + (o.userData.a as number)));
      for (const c of s.cyls) {
        const a = th + c.a;
        // muñón en el plano YZ: rotación de (0, R, 0) alrededor de x
        const py = R * Math.cos(a);
        const pz = R * Math.sin(a);
        const up = Math.sqrt(L * L - pz * pz);
        c.rod.position.set(c.x, AXIS_Y + py, pz);
        c.rod.rotation.x = Math.atan2(-pz, up);
        c.cap.position.y = -0.05 * this.capOpen;
        c.piston.position.set(c.x, AXIS_Y + py + up + 0.03, 0);
      }
    }
  }
}
