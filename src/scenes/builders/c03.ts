// C-03 — Cómo funciona un coche eléctrico: batería, controlador, motor-generador y rueda.
// Al frenar, la energía cambia de sentido (frenado regenerativo).
import * as THREE from 'three';
import { SceneBase } from '../SceneBase';
import { at, box, cyl, gear, group, wheelGeometry } from '../parts/primitives';

export class C03 extends SceneBase {
  private wheel!: THREE.Group;
  private rotor!: THREE.Mesh;
  private pinion!: THREE.Mesh;
  private speed = 1;

  build(): void {
    const k = this.kit;
    this.model.add(k.contactShadow(0.8, 0.34));
    this.addDecor(k.base(0.8, 0.34));

    // 4 Batería: módulos de celdas.
    const bat = group(at(this.mesh(box(0.2, 0.05, 0.22), '#f4f2ec'), 0, 0, 0));
    for (let i = 0; i < 4; i++) bat.add(at(this.mesh(box(0.042, 0.02, 0.2)), -0.075 + i * 0.05, 0.035, 0));
    bat.position.set(-0.29, 0.06, 0);
    this.addPart('battery', bat, new THREE.Vector3(-0.04, 0.05, 0.08));

    // 3 Controlador con aletas de enfriamiento.
    const ctrl = group(this.mesh(box(0.09, 0.06, 0.09)));
    for (let i = 0; i < 4; i++) ctrl.add(at(this.mesh(box(0.004, 0.02, 0.08), '#e4e1d9'), -0.03 + i * 0.02, 0.04, 0));
    ctrl.position.set(-0.11, 0.1, 0);
    this.addPart('controller', ctrl, new THREE.Vector3(0, 0.05, 0.03));

    // 2 Motor-generador en corte (rotor visible) con piñón.
    const stator = k.cutRing(0.045, 0.065, -0.05, 0.05);
    stator.rotation.x = -Math.PI / 2; // eje en z, el corte mira hacia arriba
    this.rotor = this.mesh(cyl(0.04, 0.09, 'z', 24), '#ecebe7');
    this.pinion = this.mesh(gear(0.025, 10, 0.02), '#f4f2ec');
    this.pinion.position.z = 0.07;
    const motor = group(stator, this.rotor, this.pinion, at(this.mesh(cyl(0.008, 0.16, 'z', 10)), 0, 0, 0.02));
    motor.position.set(0.06, 0.15, 0);
    this.addPart('motor', motor, new THREE.Vector3(0, 0.07, 0.04));

    // 1 Rueda con corona dentada.
    const crown = this.mesh(gear(0.06, 22, 0.02), '#f4f2ec');
    crown.position.z = 0.07;
    this.wheel = group(this.mesh(wheelGeometry(0.13, 0.06)), crown, at(this.mesh(cyl(0.01, 0.16, 'z', 10)), 0, 0, 0.02));
    this.wheel.position.set(0.06 + 0.025 + 0.06 + 0.012, 0.15, 0);
    this.addPart('wheel', this.wheel, new THREE.Vector3(0.09, 0.09, 0.02));
    // soporte de la rueda
    this.addDecor(at(this.mesh(box(0.03, 0.12, 0.04), '#f1efe9'), this.wheel.position.x, 0.035 + 0.06, -0.06));

    // Cables (no numerados).
    const cable = (pts: [number, number, number][]) =>
      this.mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 24, 0.006, 6), '#d6d3cb');
    this.addDecor(group(cable([[-0.2, 0.09, -0.06], [-0.17, 0.12, -0.06], [-0.15, 0.1, -0.04]]), cable([[-0.07, 0.11, -0.03], [0.0, 0.16, -0.05], [0.03, 0.16, -0.05]])));

    this.addFlowsFromDef();
  }

  protected override onMode(mode: string): void {
    this.speed = mode === 'brake' ? 0.45 : 1;
  }

  protected animate(dt: number): void {
    const w = dt * 2.2 * this.speed;
    this.wheel.rotation.z -= w;
    this.rotor.rotation.z += w * (0.06 / 0.025);
    this.pinion.rotation.z += w * (0.06 / 0.025);
  }
}
