// M-03 — El pistón: cuerpo hueco, anillos con su corte, perno y tornillo de fijación.
// Frío / Caliente: los anillos se dilatan y su corte se cierra.
import * as THREE from 'three';
import gsap from 'gsap';
import { SceneBase } from '../SceneBase';
import { at, box, cyl, group } from '../parts/primitives';

const R = 0.085;
const RING_Y = [0.285, 0.265, 0.245];

export class M03 extends SceneBase {
  private ringMeshes: THREE.Mesh[] = [];
  private cold!: THREE.TorusGeometry;
  private hot!: THREE.TorusGeometry;
  private expand = { k: 0 };
  private pin!: THREE.Group;
  private looseScrew = false;

  build(): void {
    const k = this.kit;
    this.model.add(k.contactShadow(0.5, 0.4));
    this.addDecor(k.base(0.5, 0.4));

    // 1 Cuerpo hueco: falda, corona y dos alojamientos del perno.
    const body = group(
      k.cutRing(R - 0.016, R, 0.08, 0.3),
      k.cutRing(0.001, R, 0.3, 0.33),
      at(this.mesh(box(0.03, 0.05, 0.05), '#f1efe9'), -R + 0.03, 0.17, 0),
      at(this.mesh(box(0.03, 0.05, 0.05), '#f1efe9'), R - 0.03, 0.17, 0),
    );
    this.addPart('body', body, new THREE.Vector3(-R - 0.01, 0.12, 0.04));

    // 2 Anillos con su corte hacia el lector.
    const gapCold = 0.32;
    const gapHot = 0.05;
    this.cold = k.disposer.track(new THREE.TorusGeometry(R + 0.003, 0.0055, 6, 72, Math.PI * 2 - gapCold));
    this.hot = k.disposer.track(new THREE.TorusGeometry(R + 0.003, 0.0055, 6, 72, Math.PI * 2 - gapHot));
    for (const g of [this.cold, this.hot]) g.rotateX(Math.PI / 2);
    const rings = group();
    for (const y of RING_Y) {
      const m = new THREE.Mesh(this.cold, k.toon('#ecebe7'));
      m.position.y = y;
      m.rotation.y = -Math.PI / 2 - gapCold / 2; // corte hacia el lector (+z)
      this.ringMeshes.push(m);
      rings.add(m);
    }
    this.addPart('rings', rings, new THREE.Vector3(R + 0.01, 0.27, 0.02));

    // 3 Perno.
    this.pin = group(this.mesh(cyl(0.017, R * 2 - 0.004, 'x', 20), '#f4f2ec'));
    this.pin.position.y = 0.17;
    this.addPart('pin', this.pin, new THREE.Vector3(R * 0.7, 0.02, 0.02));

    // 4 Tornillo de fijación sobre el alojamiento derecho.
    const screw = group(at(this.mesh(cyl(0.005, 0.04, 'y', 10), '#d6d3cb'), 0, 0, 0), at(this.mesh(cyl(0.01, 0.008, 'y', 6)), 0, 0.022, 0));
    screw.position.set(R - 0.03, 0.2, 0);
    this.addPart('setscrew', screw, new THREE.Vector3(0, 0.03, 0));
  }

  protected override onMode(mode: string, animate: boolean): void {
    const hot = mode === 'hot';
    const k = hot ? 1 : 0;
    const apply = () => {
      for (const m of this.ringMeshes) {
        const s = 1 + this.expand.k * 0.025;
        m.scale.set(s, 1, s);
        m.geometry = this.expand.k > 0.5 ? this.hot : this.cold;
      }
    };
    gsap.killTweensOf(this.expand);
    if (animate) gsap.to(this.expand, { k, duration: 1.2, ease: 'power2.inOut', onUpdate: apply });
    else {
      this.expand.k = k;
      apply();
    }
  }

  protected override onRemoved(id: string, removed: boolean): void {
    // Sin tornillo, el perno se desliza hacia un lado y rayaría el cilindro.
    if (id === 'setscrew') this.looseScrew = removed;
    if (id === 'setscrew' && !removed) gsap.to(this.pin.position, { x: 0, duration: 0.6 });
  }

  protected animate(dt: number): void {
    if (this.looseScrew && this.pin.position.x < 0.07) this.pin.position.x += dt * 0.02;
  }
}
