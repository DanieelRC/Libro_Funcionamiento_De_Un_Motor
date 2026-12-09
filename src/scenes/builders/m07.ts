// M-07 — La refrigeración: camisa de agua, radiador, bomba de engranes y ventilador.
// Agua caliente (azul oscuro) sube al radiador; fría (azul claro) vuelve por la bomba.
import * as THREE from 'three';
import gsap from 'gsap';
import { SceneBase } from '../SceneBase';
import { FlowParticles } from '../../flow/FlowParticles';
import { at, box, cyl, gear, group, halfTube } from '../parts/primitives';

export class M07 extends SceneBase {
  private heat = { k: 1 };
  private gears: THREE.Mesh[] = [];
  private fan!: THREE.Group;

  build(): void {
    const k = this.kit;
    this.model.add(k.contactShadow(0.86, 0.4));
    this.addDecor(k.base(0.86, 0.4));

    // Cilindro (no numerado) y 1 camisa de agua a su alrededor.
    const cylinder = group(k.cutRing(0.06, 0.08, 0.12, 0.52), k.cutRing(0.001, 0.14, 0.52, 0.56));
    cylinder.position.x = 0.22;
    this.addDecor(cylinder);
    const jacket = group(k.cutRing(0.115, 0.135, 0.16, 0.52, '#eef0f2'), k.cutRing(0.08, 0.135, 0.15, 0.17, '#eef0f2'));
    jacket.position.x = 0.22;
    this.addPart('jacket', jacket, new THREE.Vector3(0.135, 0.36, 0.03));

    // 2 Radiador: depósitos arriba y abajo, tubos y aletas.
    const rad = group(
      at(this.mesh(box(0.1, 0.05, 0.3)), 0, 0.5, 0),
      at(this.mesh(box(0.1, 0.05, 0.3)), 0, 0.12, 0),
      at(this.mesh(box(0.012, 0.33, 0.3), '#f4f2ec'), 0, 0.31, 0),
    );
    for (let i = 0; i < 9; i++) rad.add(at(this.mesh(box(0.08, 0.004, 0.29), '#e4e1d9'), 0, 0.17 + i * 0.035, 0));
    for (const z of [-0.12, 0.12]) rad.add(at(this.mesh(box(0.02, 0.1, 0.02), '#f1efe9'), 0, 0.06, z));
    rad.position.x = -0.32;
    this.addPart('radiator', rad, new THREE.Vector3(-0.06, 0.3, 0.12));

    // 3 Bomba de engranes (dos engranes visibles en su caja).
    const g1 = this.mesh(gear(0.024, 10, 0.02), '#f4f2ec');
    const g2 = this.mesh(gear(0.024, 10, 0.02), '#f4f2ec');
    g1.position.set(-0.026, 0, 0.03);
    g2.position.set(0.026, 0, 0.03);
    g2.rotation.z = Math.PI / 10;
    this.gears = [g1, g2];
    const pump = group(this.mesh(box(0.12, 0.07, 0.04), '#f1efe9'), g1, g2);
    pump.position.set(-0.04, 0.11, 0);
    this.addPart('pump', pump, new THREE.Vector3(0, 0.05, 0.03));

    // 4 Ventilador detrás del radiador.
    const blades = group(this.mesh(cyl(0.02, 0.03, 'x', 12), '#e4e1d9'));
    for (let i = 0; i < 4; i++) {
      const b = this.mesh(box(0.008, 0.1, 0.035));
      b.position.y = 0.055;
      const arm = group(b);
      arm.rotation.x = (i * Math.PI) / 2;
      b.rotation.y = 0.4;
      blades.add(arm);
    }
    this.fan = blades;
    const fan = group(blades, at(this.mesh(box(0.02, 0.3, 0.02), '#f1efe9'), 0.02, -0.16, -0.0));
    fan.position.set(-0.22, 0.33, 0);
    this.addPart('fan', fan, new THREE.Vector3(0, 0.12, 0.03));

    // Mangueras en corte por donde circulan las partículas (no numeradas).
    for (const f of this.def.flows.filter((f) => f.id !== 'jacket')) {
      const m = new THREE.Mesh(k.disposer.track(halfTube(FlowParticles.curveOf(f), 0.022, 30, 10)), k.toon('#f6f4ef', true));
      m.userData.noInk = true;
      this.model.add(m);
    }
    this.addFlowsFromDef();
    this.onMode(this.mode, false);
  }

  protected override onMode(mode: string, animate: boolean): void {
    gsap.killTweensOf(this.heat);
    const k = mode === 'hot' ? 1 : 0;
    if (animate) gsap.to(this.heat, { k, duration: 1 });
    else this.heat.k = k;
  }

  protected override flowGate(): number {
    if (this.isRemoved('pump')) return 0;
    return 0.35 + 0.65 * this.heat.k;
  }

  protected animate(dt: number): void {
    const pump = this.isRemoved('pump') ? 0 : 1;
    const w = dt * (2 + 4 * this.heat.k) * pump;
    this.gears[0].rotation.z += w;
    this.gears[1].rotation.z -= w;
    this.fan.rotation.x += dt * (1 + 12 * this.heat.k);
  }
}
