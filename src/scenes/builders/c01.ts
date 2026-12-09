// C-01 — Un chasis, cuatro motorizaciones (RF-34) con piezas equivalentes (RF-35).
import * as THREE from 'three';
import gsap from 'gsap';
import { SceneBase } from '../SceneBase';
import { at, box, cyl, group } from '../parts/primitives';
import { chassis } from './car';

type Pose = { p: [number, number, number]; s: [number, number, number] };
/** Posición y tamaño por motorización de las piezas que cambian de lugar. */
const POSES: Record<string, Record<string, Pose>> = {
  battery: {
    ev: { p: [-0.04, 0.055, 0], s: [1, 1, 1] },
    hybrid: { p: [-0.16, 0.085, 0.1], s: [0.28, 1.6, 0.42] },
    phev: { p: [-0.12, 0.075, 0.08], s: [0.5, 1.4, 0.66] },
  },
  controller: {
    ev: { p: [0.13, 0.13, 0], s: [1, 1, 1] },
    hybrid: { p: [0.08, 0.2, 0.12], s: [0.8, 0.8, 0.8] },
    phev: { p: [0.08, 0.2, 0.12], s: [0.8, 0.8, 0.8] },
  },
  emotor: {
    ev: { p: [0.26, 0.09, 0], s: [1, 1, 1] },
    hybrid: { p: [0.1, 0.1, 0.1], s: [0.75, 0.75, 0.75] },
    phev: { p: [0.1, 0.1, 0.1], s: [0.75, 0.75, 0.75] },
  },
};
/** Lugar donde «espera» una pieza ausente, para su contorno discontinuo de equivalente. */
const HOME: Record<string, string> = { battery: 'ev', controller: 'ev', emotor: 'ev' };

export class C01 extends SceneBase {
  private wheels: THREE.Mesh[] = [];

  build(): void {
    const k = this.kit;
    this.model.add(k.contactShadow(0.92, 0.5));
    this.addDecor(k.base(0.92, 0.5, 0.02));
    const { frame, wheels, shell } = chassis(k);
    frame.position.y = 0.0;
    this.addDecor(frame);
    this.model.add(shell);
    this.wheels = wheels;

    // Gasolina
    this.addPart('tank', group(this.mesh(box(0.12, 0.07, 0.16))), new THREE.Vector3(-0.04, 0.03, 0.05)).body.position.set(-0.27, 0.1, -0.06);
    this.addPart('pump', group(this.mesh(cyl(0.02, 0.05, 'y', 16), '#ecebe7')), new THREE.Vector3(0, 0.03, 0)).body.position.set(-0.15, 0.08, -0.12);
    const inj = group(this.mesh(box(0.12, 0.014, 0.02), '#ecebe7'));
    for (let i = 0; i < 4; i++) inj.add(at(this.mesh(cyl(0.006, 0.03, 'y', 8)), -0.045 + i * 0.03, -0.018, 0));
    this.addPart('injection', inj, new THREE.Vector3(0.05, 0.01, 0)).body.position.set(0.2, 0.235, 0);
    const eng = group(
      this.mesh(box(0.14, 0.1, 0.14)),
      at(this.mesh(box(0.13, 0.03, 0.12), '#ecebe7'), 0, 0.065, 0),
    );
    this.addPart('engine', eng, new THREE.Vector3(0.07, 0.0, 0.07)).body.position.set(0.2, 0.15, 0);
    this.addPart('gearbox', group(this.mesh(cyl(0.045, 0.08, 'x', 20, 0.035), '#f4f2ec')), new THREE.Vector3(0, 0.04, 0.03)).body.position.set(0.06, 0.1, 0);
    const exCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.14, 0.13, -0.07),
      new THREE.Vector3(0.05, 0.06, -0.13),
      new THREE.Vector3(-0.2, 0.05, -0.13),
      new THREE.Vector3(-0.44, 0.05, -0.13),
    ]);
    const exhaust = group(
      this.mesh(new THREE.TubeGeometry(exCurve, 40, 0.012, 8), '#ecebe7'),
      at(this.mesh(cyl(0.026, 0.1, 'x', 16)), -0.28, 0.05, -0.13),
    );
    this.addPart('exhaust', exhaust, new THREE.Vector3(-0.34, 0.07, -0.13));

    // Eléctrico
    this.addPart('port', group(this.mesh(cyl(0.02, 0.025, 'x', 16), '#ecebe7')), new THREE.Vector3(-0.015, 0.02, 0)).body.position.set(-0.37, 0.13, 0.15);
    const bat = group(this.mesh(box(0.36, 0.03, 0.24), '#f4f2ec'));
    for (let i = 1; i < 6; i++) bat.add(at(this.mesh(box(0.004, 0.032, 0.24), '#d6d3cb'), -0.18 + i * 0.06, 0, 0));
    this.addPart('battery', bat, new THREE.Vector3(-0.1, 0.02, 0.1));
    this.addPart('controller', group(this.mesh(box(0.07, 0.05, 0.08))), new THREE.Vector3(0, 0.04, 0.03));
    this.addPart('emotor', group(this.mesh(cyl(0.045, 0.09, 'z', 24)), at(this.mesh(cyl(0.012, 0.12, 'z', 10), '#ecebe7'), 0, 0, 0)), new THREE.Vector3(0.03, 0.04, 0.04));
    this.addPart('transmission', group(this.mesh(box(0.05, 0.06, 0.04), '#ecebe7')), new THREE.Vector3(0.02, 0.03, 0.02)).body.position.set(0.26, 0.09, 0.075);

    this.addFlowsFromDef();
    this.onMode(this.mode, false);
  }

  protected override onMode(mode: string, animate: boolean): void {
    let delayOut = 0;
    let delayIn = animate ? 0.35 : 0;
    for (const p of this.parts.values()) {
      const present = !p.def.modes || p.def.modes.includes(mode);
      const pose = POSES[p.id]?.[present ? mode : HOME[p.id]];
      const place = () => {
        if (!pose) return;
        p.body.position.set(...pose.p);
        p.body.scale.set(...pose.s);
      };
      if (pose) p.body.userData.baseScale = new THREE.Vector3(...pose.s);
      if (!present) {
        // se pliega y luego vuelve a su lugar «de origen» (para su contorno de equivalente)
        this.setPresence(p.id, false, animate, delayOut);
        if (animate) gsap.delayedCall(0.5 + delayOut, () => !p.present && place());
        else place();
        delayOut += animate ? 0.04 : 0;
      } else if (!p.present) {
        place();
        this.setPresence(p.id, true, animate, delayIn);
        delayIn += animate ? 0.06 : 0;
      } else if (pose) {
        if (!animate) place();
        else {
          gsap.to(p.body.position, { x: pose.p[0], y: pose.p[1], z: pose.p[2], duration: 0.6, ease: 'power2.inOut' });
          gsap.to(p.body.scale, { x: pose.s[0], y: pose.s[1], z: pose.s[2], duration: 0.6, ease: 'power2.inOut' });
        }
      }
    }
  }

  protected animate(dt: number): void {
    for (const w of this.wheels) w.rotation.z -= dt * 1.5;
  }
}
