// M-02 — Válvula lateral de 1908: leva, vástago, resorte, cabeza cónica y asiento.
import * as THREE from 'three';
import gsap from 'gsap';
import { SceneBase } from '../SceneBase';
import { at, box, camGeometry, camProfile, cyl, group, helix } from '../parts/primitives';

const CAM_Y = 0.13;
const R0 = 0.055;
const LIFT = 0.045;
const SEAT_Y = 0.56; // cara superior del asiento
const GUIDE_Y = 0.36; // cara inferior de la pared con la guía
const COLLAR = 0.24; // altura del collar con la válvula cerrada
const profile = camProfile(R0, LIFT, 0.95);
/** Ángulo de leva de cada estado (0 = joroba arriba = máxima apertura). */
const MODE_ANGLE: Record<string, number> = { opening: 0.7, open: 0, closed: -1.0 };

export class M02 extends SceneBase {
  phi = MODE_ANGLE.open;
  private wobble = 0;
  private dragging = 0;
  private cam!: THREE.Group;
  private valve!: THREE.Group; // vástago (se mueve con la apertura)
  private head!: THREE.Group;
  private spring!: THREE.Group;
  private springMesh!: THREE.Mesh;

  build(): void {
    const k = this.kit;
    this.dragPart = 'cam';
    this.model.add(k.contactShadow(0.74, 0.34));
    this.addDecor(k.base(0.74, 0.34));

    // Bloque en corte: paredes del conducto con caras rayadas al frente (no numerado).
    const wall = (x0: number, x1: number, y0: number, y1: number) => {
      const m = new THREE.Mesh(k.disposer.track(box(x1 - x0, y1 - y0, 0.2)), [
        k.toon('#f1efe9'),
        k.toon('#f1efe9'),
        k.toon('#f1efe9'),
        k.toon('#f1efe9'),
        k.hatch,
        k.toon('#f1efe9'),
      ]);
      m.position.set((x0 + x1) / 2, (y0 + y1) / 2, 0);
      return m;
    };
    const block = group(
      wall(-0.36, -0.012, GUIDE_Y, GUIDE_Y + 0.06),
      wall(0.012, 0.3, GUIDE_Y, GUIDE_Y + 0.06),
      wall(-0.36, -0.07, SEAT_Y - 0.06, SEAT_Y),
      wall(0.07, 0.3, SEAT_Y - 0.06, SEAT_Y),
      wall(0.22, 0.3, GUIDE_Y + 0.06, SEAT_Y - 0.06),
    );
    // patas del bloque
    block.add(at(this.mesh(box(0.04, GUIDE_Y - 0.035, 0.12), '#f1efe9'), -0.3, 0.035 + (GUIDE_Y - 0.035) / 2, 0));
    block.add(at(this.mesh(box(0.04, GUIDE_Y - 0.035, 0.12), '#f1efe9'), 0.25, 0.035 + (GUIDE_Y - 0.035) / 2, 0));
    this.addDecor(block);

    // 1 Leva con su árbol.
    this.cam = group(this.mesh(camGeometry(profile, 0.05)), this.mesh(cyl(0.016, 0.24, 'z'), '#ecebe7'));
    this.cam.position.set(0, CAM_Y, 0);
    this.addPart('cam', this.cam, new THREE.Vector3(0.07, -0.03, 0.03));
    const camStand = group(
      at(this.mesh(box(0.03, CAM_Y - 0.035, 0.03), '#f1efe9'), 0, (CAM_Y - 0.035) / 2 + 0.035, -0.11),
      at(this.mesh(box(0.03, CAM_Y - 0.035, 0.03), '#f1efe9'), 0, (CAM_Y - 0.035) / 2 + 0.035, 0.11),
    );
    this.addDecor(camStand);

    // 2 Vástago con taqué y collar.
    const stemLen = SEAT_Y - (CAM_Y + R0);
    this.valve = group(
      at(this.mesh(cyl(0.008, stemLen, 'y', 12)), 0, stemLen / 2, 0),
      at(this.mesh(cyl(0.022, 0.012, 'y', 20), '#e4e1d9'), 0, 0.006, 0),
      at(this.mesh(cyl(0.024, 0.008, 'y', 20), '#e4e1d9'), 0, COLLAR - (CAM_Y + R0), 0),
    );
    this.addPart('stem', this.valve, new THREE.Vector3(0.012, stemLen * 0.35, 0));

    // 3 Resorte entre la guía y el collar.
    this.springMesh = this.mesh(helix(0.03, 0.004, 7));
    this.spring = group(this.springMesh);
    this.addPart('spring', this.spring, new THREE.Vector3(-0.035, 0.06, 0));

    // 4 Cabeza cónica.
    this.head = group(
      at(this.mesh(new THREE.CylinderGeometry(0.068, 0.045, 0.022, 32)), 0, 0.011, 0),
      at(this.mesh(cyl(0.068, 0.008, 'y', 32)), 0, 0.026, 0),
    );
    this.addPart('head', this.head, new THREE.Vector3(0.06, 0.03, 0));

    // 5 Asiento labrado en la pared superior.
    this.addPart('seat', group(k.cutRing(0.045, 0.07, SEAT_Y - 0.06, SEAT_Y, '#e9e7e1')), new THREE.Vector3(-0.07, SEAT_Y - 0.03, 0.05));

    this.addFlowsFromDef();
    this.pose();
  }

  private noSpring = false;
  private stuck = 0;
  protected override onRemoved(id: string, removed: boolean): void {
    if (id === 'spring') {
      this.noSpring = removed;
      this.stuck = 0;
    }
  }
  /** Sin resorte nada devuelve la válvula a su asiento: se queda en la máxima apertura alcanzada. */
  private liftAt(phi: number): number {
    const l = profile(-phi) - R0;
    if (!this.noSpring) return l;
    this.stuck = Math.max(this.stuck, l);
    return this.stuck;
  }
  private lift(): number {
    return this.liftAt(this.phi);
  }

  protected override onMode(mode: string, animate: boolean): void {
    const target = MODE_ANGLE[mode] ?? 0;
    gsap.killTweensOf(this);
    if (animate) gsap.to(this, { phi: target, duration: 0.8, ease: 'power2.inOut' });
    else this.phi = target;
  }

  override onDrag(dx: number): void {
    gsap.killTweensOf(this);
    this.phi -= dx * 0.012;
    this.dragging = 1.5;
  }

  protected override flowGate(): number {
    return Math.min(1, this.lift() / 0.02);
  }

  protected animate(dt: number): void {
    if (this.dragging > 0) this.dragging -= dt;
    else this.wobble += dt;
    this.pose();
  }

  private pose(): void {
    const wob = this.dragging > 0 ? 0 : Math.sin(this.wobble * 1.4) * 0.06;
    const phi = this.phi + wob;
    this.cam.rotation.z = phi;
    const lift = this.liftAt(phi);
    this.valve.position.y = CAM_Y + R0 + lift;
    this.head.position.y = SEAT_Y + lift;
    const bottom = COLLAR + lift;
    this.spring.position.y = bottom;
    this.springMesh.scale.y = GUIDE_Y - bottom;
  }
}
