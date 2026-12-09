// C-04 — Cómo funciona un híbrido: en serie, en paralelo y con división de potencia.
import * as THREE from 'three';
import gsap from 'gsap';
import { SceneBase } from '../SceneBase';
import { at, box, cyl, gear, group, wheelGeometry } from '../parts/primitives';

const PL = new THREE.Vector3(-0.06, 0.16, 0);

export class C04 extends SceneBase {
  private sun!: THREE.Mesh;
  private planets!: THREE.Group;
  private ring!: THREE.Mesh;
  private genRotor!: THREE.Mesh;
  private wheels: THREE.Mesh[] = [];
  private speeds = { eng: 1, gen: 1, wheel: 1 };

  build(): void {
    const k = this.kit;
    this.model.add(k.contactShadow(0.92, 0.5));
    this.addDecor(k.base(0.92, 0.5));

    // 1 Motor de gasolina
    const eng = group(this.mesh(box(0.16, 0.13, 0.16)), at(this.mesh(box(0.15, 0.035, 0.14), '#ecebe7'), 0, 0.083, 0));
    eng.position.set(-0.32, 0.135, 0);
    this.addPart('engine', eng, new THREE.Vector3(-0.06, 0.1, 0.06));

    // 2 Engranaje planetario de frente: sol, tres planetas y corona.
    this.sun = this.mesh(gear(0.022, 9, 0.02), '#f4f2ec');
    this.planets = group();
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3;
      this.planets.add(at(this.mesh(gear(0.02, 8, 0.02)), Math.cos(a) * 0.046, Math.sin(a) * 0.046, 0));
    }
    const ringShape = new THREE.Shape();
    ringShape.absarc(0, 0, 0.09, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    hole.absarc(0, 0, 0.07, 0, Math.PI * 2, true);
    ringShape.holes.push(hole);
    this.ring = this.mesh(new THREE.ExtrudeGeometry(ringShape, { depth: 0.024, bevelEnabled: false }).translate(0, 0, -0.012), '#ecebe7');
    const pl = group(this.ring, this.sun, this.planets);
    pl.position.copy(PL);
    this.addPart('planetary', pl, new THREE.Vector3(0, 0.1, 0.02));

    // 3 Generador (detrás del engranaje)
    this.genRotor = this.mesh(cyl(0.03, 0.09, 'z', 16), '#ecebe7');
    const gen = group(this.mesh(cyl(0.05, 0.07, 'z', 24)), this.genRotor);
    gen.position.set(-0.06, 0.24, -0.14);
    this.addPart('generator', gen, new THREE.Vector3(0, 0.06, 0));

    // 4 Motor eléctrico
    const mot = group(this.mesh(cyl(0.05, 0.1, 'x', 24)), at(this.mesh(cyl(0.012, 0.16, 'x', 10), '#ecebe7'), 0.04, 0, 0));
    mot.position.set(0.14, 0.17, 0);
    this.addPart('emotor', mot, new THREE.Vector3(0, 0.06, 0.03));

    // 5 Batería
    const bat = group(this.mesh(box(0.22, 0.04, 0.1), '#f4f2ec'));
    for (let i = 1; i < 4; i++) bat.add(at(this.mesh(box(0.004, 0.042, 0.1), '#d6d3cb'), -0.11 + i * 0.055, 0, 0));
    bat.position.set(0.02, 0.055, 0.17);
    this.addPart('battery', bat, new THREE.Vector3(-0.08, 0.03, 0.04));

    // 6 Ruedas con su eje
    const wheels = group(at(this.mesh(cyl(0.012, 0.34, 'z', 10), '#ecebe7'), 0, 0, 0));
    for (const z of [-0.17, 0.17]) {
      const w = this.mesh(wheelGeometry(0.1, 0.045));
      w.position.z = z;
      this.wheels.push(w);
      wheels.add(w);
    }
    wheels.position.set(0.34, 0.1, 0);
    this.addPart('wheels', wheels, new THREE.Vector3(0, 0.1, 0.19));

    // Ejes de unión (no numerados)
    this.addDecor(at(this.mesh(cyl(0.01, 0.17, 'x', 8), '#ecebe7'), -0.155, 0.16, 0));
    this.addDecor(at(this.mesh(cyl(0.01, 0.1, 'z', 8), '#ecebe7'), -0.06, 0.2, -0.07));

    this.addFlowsFromDef();
    this.onMode(this.mode, false);
  }

  protected override onMode(mode: string, animate: boolean): void {
    // series: el motor solo mueve el generador; paralelo: el generador descansa.
    const s = mode === 'series' ? { eng: 1, gen: 1.4, wheel: 1 } : mode === 'parallel' ? { eng: 1, gen: 0, wheel: 1 } : { eng: 1, gen: 0.8, wheel: 1 };
    gsap.killTweensOf(this.speeds);
    if (animate) gsap.to(this.speeds, { ...s, duration: 0.8 });
    else Object.assign(this.speeds, s);
  }

  protected animate(dt: number): void {
    const e = dt * 3 * this.speeds.eng;
    this.sun.rotation.z += e * (this.mode === 'parallel' ? 0 : 1);
    this.planets.rotation.z += e * 0.4;
    this.planets.children.forEach((p) => (p.rotation.z -= e * 1.2));
    this.ring.rotation.z += dt * 0.8 * this.speeds.wheel;
    this.genRotor.rotation.z += dt * 6 * this.speeds.gen;
    for (const w of this.wheels) w.rotation.z -= dt * 1.5 * this.speeds.wheel;
  }
}
