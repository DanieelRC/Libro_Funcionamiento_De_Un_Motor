// M-01 — El ciclo de cuatro tiempos: cilindro en corte, pistón, biela, cigüeñal, válvulas y bujía.
import * as THREE from 'three';
import { PALETTE } from '../../config';
import { SceneBase } from '../SceneBase';
import { at, box, cyl, group, halfTube } from '../parts/primitives';

const CRANK_Y = 0.2;
const R = 0.07; // radio del codo (media carrera)
const L = 0.22; // biela
const BORE = 0.09;
const HEAD_Y = 0.62;
const TAU = Math.PI * 2;
const STROKES: Record<string, number> = { intake: 0, compression: 1, power: 2, exhaust: 3 };

/** Joroba suave 0→1→0 entre a y b (ángulos de cigüeñal, ciclo de 4π). */
function bump(theta: number, a: number, b: number): number {
  let t = theta;
  if (t < a) t += 2 * TAU;
  if (t > b) return 0;
  const u = (t - a) / (b - a);
  return Math.sin(Math.PI * u) ** 2;
}

export class M01 extends SceneBase {
  private theta = 0; // 0 = PMS al inicio de la admisión
  private piston!: THREE.Group;
  private rod!: THREE.Group;
  private crank!: THREE.Group;
  private vIn!: THREE.Group;
  private vEx!: THREE.Group;
  private spark!: THREE.Mesh;
  private burst!: THREE.Mesh;
  private sparkT = 1;
  private hold = 0;

  build(): void {
    const k = this.kit;
    this.model.add(k.contactShadow(0.78, 0.5));
    this.addDecor(k.base(0.78, 0.5));

    // Apoyos del cigüeñal (no numerados).
    for (const z of [-0.13, 0.13]) {
      const ped = this.mesh(box(0.08, CRANK_Y - 0.035, 0.03), '#f1efe9');
      ped.position.set(0, 0.035 + (CRANK_Y - 0.035) / 2, z);
      this.addDecor(ped);
    }

    // 1 Cilindro: pared en corte, camisa de agua, culata y conductos de admisión/escape.
    const cylBody = group(
      k.cutRing(BORE, BORE + 0.022, 0.33, HEAD_Y),
      k.cutRing(BORE + 0.045, BORE + 0.058, 0.36, HEAD_Y - 0.02, '#eef0f2'),
      k.cutRing(0.004, BORE + 0.058, HEAD_Y, HEAD_Y + 0.07),
    );
    for (const sx of [-1, 1]) {
      const c = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx * 0.36, 0.69, 0),
        new THREE.Vector3(sx * 0.18, 0.69, 0),
        new THREE.Vector3(sx * 0.08, 0.66, 0),
        new THREE.Vector3(sx * 0.045, 0.635, 0),
      ]);
      // conducto en corte: medio tubo de dos caras, sin casco de contorno (es una superficie abierta)
      const port = new THREE.Mesh(this.kit.disposer.track(halfTube(c, 0.03)), this.kit.toon('#f6f4ef', true));
      port.userData.noInk = true;
      cylBody.add(port);
      const flange = this.mesh(cyl(0.042, 0.012, 'x'), '#e9e6de');
      flange.position.set(sx * 0.36, 0.69, 0);
      cylBody.add(flange);
    }
    this.addPart('cylinder', cylBody, new THREE.Vector3(-BORE - 0.05, 0.5, 0.06));

    // 2 Pistón con anillos.
    this.piston = group(this.mesh(cyl(BORE - 0.003, 0.1, 'y', 32)));
    for (const y of [0.032, 0.018, 0.004]) {
      const ring = this.mesh(cyl(BORE - 0.001, 0.006, 'y', 32), '#d6d3cb');
      ring.position.y = y;
      this.piston.add(ring);
    }
    const pin = this.mesh(cyl(0.012, 0.12, 'z'), '#e4e1d9');
    pin.position.y = -0.02;
    this.piston.add(pin);
    this.addPart('piston', this.piston, new THREE.Vector3(BORE - 0.01, 0.03, 0.05));

    // 3 Biela: del perno del pistón hacia abajo.
    this.rod = group(
      at(this.mesh(box(0.022, L - 0.04, 0.02)), 0, -L / 2, 0),
      this.mesh(cyl(0.02, 0.028, 'z')),
      at(this.mesh(cyl(0.03, 0.03, 'z')), 0, -L, 0),
    );
    this.addPart('rod', this.rod, new THREE.Vector3(0.015, -L * 0.45, 0.02));

    // 4 Cigüeñal: eje, brazos, contrapeso y muñón.
    this.crank = group(
      this.mesh(cyl(0.022, 0.3, 'z'), '#ecebe7'),
      at(this.mesh(box(0.06, R + 0.04, 0.018)), 0, R / 2 - 0.01, 0.035),
      at(this.mesh(box(0.06, R + 0.04, 0.018)), 0, R / 2 - 0.01, -0.035),
      at(this.mesh(box(0.1, 0.04, 0.05), '#e4e1d9'), 0, -0.05, 0),
      at(this.mesh(cyl(0.018, 0.09, 'z')), 0, R, 0),
    );
    this.crank.position.set(0, CRANK_Y, 0);
    this.addPart('crank', this.crank, new THREE.Vector3(0.04, -0.06, 0.12));

    // 5 y 6 Válvulas en cabeza (abren hacia abajo).
    const valve = () =>
      group(
        at(this.mesh(cyl(0.006, 0.2, 'y', 12)), 0, 0.1, 0),
        at(this.mesh(new THREE.CylinderGeometry(0.008, 0.032, 0.014, 24)), 0, 0.007, 0),
        at(this.mesh(cyl(0.016, 0.012, 'y', 16), '#e4e1d9'), 0, 0.19, 0),
      );
    this.vIn = valve();
    this.vIn.position.set(-0.045, HEAD_Y - 0.005, 0);
    this.addPart('intake-valve', this.vIn, new THREE.Vector3(0, 0.2, 0));
    this.vEx = valve();
    this.vEx.position.set(0.045, HEAD_Y - 0.005, 0);
    this.addPart('exhaust-valve', this.vEx, new THREE.Vector3(0, 0.2, 0));

    // 7 Bujía con su chispa azul.
    const plug = group(
      at(this.mesh(cyl(0.013, 0.09, 'y', 16)), 0, 0.075, 0),
      at(this.mesh(cyl(0.02, 0.02, 'y', 6), '#dedbd2'), 0, 0.02, 0),
      at(this.mesh(cyl(0.003, 0.02, 'y', 6), '#9a968c'), 0, -0.004, 0),
    );
    plug.position.set(0, HEAD_Y + 0.0, 0);
    this.addPart('plug', plug, new THREE.Vector3(0, 0.13, 0));
    this.spark = new THREE.Mesh(
      this.kit.disposer.track(new THREE.SphereGeometry(0.018, 12, 8)),
      this.kit.disposer.track(new THREE.MeshBasicMaterial({ color: PALETTE.blue, transparent: true, opacity: 0 })),
    );
    this.spark.position.set(0, HEAD_Y - 0.018, 0);
    this.spark.userData.noInk = true;
    this.burst = new THREE.Mesh(
      this.kit.disposer.track(new THREE.CylinderGeometry(BORE - 0.004, BORE - 0.004, 1, 32, 1, true, Math.PI / 4, Math.PI * 1.5)),
      this.kit.disposer.track(
        new THREE.MeshBasicMaterial({ color: PALETTE.blueLight, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }),
      ),
    );
    this.burst.userData.noInk = true;
    this.model.add(this.spark, this.burst);

    this.addFlowsFromDef();
    this.onMode(this.mode);
    this.pose();
  }

  protected override onMode(mode: string): void {
    if (mode in STROKES) {
      this.theta = STROKES[mode] * Math.PI;
      this.hold = 0;
      if (mode === 'power') this.fireSpark();
    }
  }

  override onPartActivate(id: string): void {
    if (id === 'plug') this.fireSpark();
  }

  protected override onRemoved(id: string, removed: boolean): void {
    if (id === 'plug') this.noPlug = removed;
  }
  private noPlug = false;

  private fireSpark(): void {
    if (this.noPlug) return;
    this.sparkT = 0;
  }

  protected override flowGate(id: string): number {
    if (id === 'intake-mix') return Math.min(1, this.liftIn() / 0.012);
    if (id === 'exhaust-gas') return Math.min(1, this.liftEx() / 0.012);
    return 1;
  }

  private liftIn(): number {
    return 0.03 * bump(this.theta, -0.15 * Math.PI, 1.15 * Math.PI);
  }
  private liftEx(): number {
    return 0.03 * bump(this.theta, 2.85 * Math.PI, 4.15 * Math.PI);
  }

  protected animate(dt: number): void {
    const prev = this.theta;
    if (this.mode === 'cycle') {
      this.theta = (this.theta + dt * Math.PI) % (2 * TAU); // un ciclo en 4 s
    } else {
      // Un solo tiempo en bucle: recorre 180° en 2 s y espera.
      const s = STROKES[this.mode] * Math.PI;
      if (this.hold > 0) {
        this.hold -= dt;
        if (this.hold <= 0) this.theta = s;
      } else {
        this.theta += dt * (Math.PI / 2);
        if (this.theta >= s + Math.PI) {
          this.theta = s + Math.PI - 1e-4;
          this.hold = 0.6;
        }
      }
    }
    // Chispa justo antes del PMS de compresión.
    const sparkAt = 1.94 * Math.PI;
    const crossed = prev < sparkAt && this.theta >= sparkAt;
    const powerRestart = this.mode === 'power' && this.theta < prev;
    if (crossed || powerRestart) this.fireSpark();
    this.sparkT = Math.min(1, this.sparkT + dt * 2.2);
    this.pose();
  }

  private pose(): void {
    const th = this.theta;
    const sin = Math.sin(th);
    const cos = Math.cos(th);
    const pinY = CRANK_Y + R * cos + Math.sqrt(L * L - R * R * sin * sin);
    this.piston.position.set(0, pinY + 0.02, 0);
    this.rod.position.set(0, pinY, 0);
    this.rod.rotation.z = Math.asin((R * sin) / L);
    this.crank.rotation.z = -th;
    this.vIn.position.y = HEAD_Y - 0.005 - this.liftIn();
    this.vEx.position.y = HEAD_Y - 0.005 - this.liftEx();

    const s = this.sparkT;
    (this.spark.material as THREE.MeshBasicMaterial).opacity = s < 1 ? (1 - s) ** 2 : 0;
    this.spark.scale.setScalar(0.6 + s * 1.6);
    // Destello de la combustión en la cámara (solo en el tiempo de explosión).
    const top = pinY + 0.07;
    const h = Math.max(0.002, HEAD_Y - top);
    this.burst.scale.y = h;
    this.burst.position.y = top + h / 2;
    const inPower = this.noPlug ? 0 : th >= 2 * Math.PI && th < 2.7 * Math.PI ? 1 - (th - 2 * Math.PI) / (0.7 * Math.PI) : 0;
    (this.burst.material as THREE.MeshBasicMaterial).opacity = 0.35 * inPower;
  }
}
