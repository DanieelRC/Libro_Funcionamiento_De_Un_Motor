// Carrocería esquemática: cabina sólida, compartimento del motor abierto con paneles laterales,
// cofre con bisagra y ventanas rayadas. Sin formas de marcas reales.
import * as THREE from 'three';
import type { InkKit } from '../render/InkMaterial';
import { wheelGeometry } from '../scenes/parts/primitives';
import { AXLE_Y, BODY_Z, FLOOR_Y, FRONT_AXLE_X, HOOD_X0, HOOD_X1, HOOD_Y, REAR_AXLE_X, TRACK_Z, WHEEL_R } from './layout';

const ARCH = WHEEL_R + 0.025;
const PAINT = '#f7f5ef';

/** Borde inferior con los arcos de las ruedas, de izquierda (x0) a derecha (x1). */
function bottomWithArches(s: THREE.Shape, x0: number, x1: number): void {
  s.moveTo(x0, FLOOR_Y);
  for (const ax of [REAR_AXLE_X, FRONT_AXLE_X]) {
    if (ax - ARCH > x0 && ax + ARCH < x1) {
      s.lineTo(ax - ARCH, FLOOR_Y);
      s.lineTo(ax - ARCH, AXLE_Y);
      s.absarc(ax, AXLE_Y, ARCH, Math.PI, 0, true);
      s.lineTo(ax + ARCH, FLOOR_Y);
    }
  }
  s.lineTo(x1, FLOOR_Y);
}

export interface Body {
  cabin: THREE.Group; // carrocería sin el cofre
  hood: THREE.Group; // pivote en la bisagra
  wheels: THREE.Mesh[];
}

export function buildBody(kit: InkKit): Body {
  const track = <T extends THREE.BufferGeometry>(g: T) => kit.disposer.track(g);
  const paint = kit.toon(PAINT);
  const cabin = new THREE.Group();

  // Cabina y cajuela: sólido a todo lo ancho, hasta el cofre.
  const rear = new THREE.Shape();
  bottomWithArches(rear, -0.92, HOOD_X0);
  rear.lineTo(HOOD_X0, HOOD_Y);
  rear.lineTo(0.08, 0.72);
  rear.lineTo(-0.5, 0.74);
  rear.lineTo(-0.78, 0.5);
  rear.lineTo(-0.92, 0.46);
  rear.closePath();
  const rearGeo = track(new THREE.ExtrudeGeometry(rear, { depth: BODY_Z * 2, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 }));
  rearGeo.translate(0, 0, -BODY_Z);
  cabin.add(new THREE.Mesh(rearGeo, paint));

  // Ventanas rayadas (vidrio) en los dos costados y el parabrisas.
  const win = new THREE.Shape();
  win.moveTo(0.05, 0.5);
  win.lineTo(0.24, 0.5);
  win.lineTo(0.07, 0.69);
  win.lineTo(-0.47, 0.71);
  win.lineTo(-0.7, 0.51);
  win.closePath();
  const winGeo = track(new THREE.ShapeGeometry(win));
  for (const z of [-1, 1]) {
    const m = new THREE.Mesh(winGeo, kit.hatch);
    m.position.z = z * (BODY_Z + 0.0135);
    m.userData.noInk = true;
    cabin.add(m);
  }
  const shieldLen = Math.hypot(HOOD_X0 - 0.08, 0.72 - HOOD_Y);
  const shield = new THREE.Mesh(track(new THREE.PlaneGeometry(BODY_Z * 1.7, shieldLen * 0.9)), kit.hatch);
  shield.position.set((HOOD_X0 + 0.08) / 2 + 0.006, (HOOD_Y + 0.72) / 2 + 0.006, 0);
  // el plano mira hacia afuera del parabrisas (adelante y arriba)
  shield.lookAt(shield.position.clone().add(new THREE.Vector3(0.72 - HOOD_Y, HOOD_X0 - 0.08, 0)));
  shield.userData.noInk = true;
  cabin.add(shield);

  // Compartimento del motor: dos salpicaderas, frente con parrilla; abierto por arriba.
  const fender = new THREE.Shape();
  bottomWithArches(fender, HOOD_X0, HOOD_X1 + 0.02);
  fender.lineTo(HOOD_X1 + 0.02, 0.34);
  fender.lineTo(HOOD_X1 - 0.02, HOOD_Y - 0.01);
  fender.lineTo(HOOD_X0, HOOD_Y - 0.01);
  fender.closePath();
  const fenderGeo = track(new THREE.ExtrudeGeometry(fender, { depth: 0.014, bevelEnabled: false }));
  for (const z of [-1, 1]) {
    const m = new THREE.Mesh(fenderGeo, paint);
    m.position.z = z > 0 ? BODY_Z - 0.014 : -BODY_Z;
    cabin.add(m);
  }
  const front = new THREE.Mesh(track(new THREE.BoxGeometry(0.03, 0.2, BODY_Z * 2)), paint);
  front.position.set(HOOD_X1 + 0.005, FLOOR_Y + 0.1, 0);
  cabin.add(front);
  for (let i = 0; i < 4; i++) {
    const bar = new THREE.Mesh(track(new THREE.BoxGeometry(0.034, 0.008, BODY_Z * 1.1)), kit.toon('#d6d3cb'));
    bar.position.set(HOOD_X1 + 0.006, FLOOR_Y + 0.07 + i * 0.03, 0);
    cabin.add(bar);
  }

  // Cofre con bisagra junto al parabrisas.
  const hood = new THREE.Group();
  hood.position.set(HOOD_X0, HOOD_Y, 0);
  const lid = new THREE.Mesh(track(new THREE.BoxGeometry(HOOD_X1 - HOOD_X0 + 0.02, 0.014, BODY_Z * 2)), paint);
  lid.position.set((HOOD_X1 - HOOD_X0) / 2 + 0.01, 0.002, 0);
  hood.add(lid);

  // Ruedas
  const wheels: THREE.Mesh[] = [];
  for (const x of [FRONT_AXLE_X, REAR_AXLE_X])
    for (const z of [-TRACK_Z, TRACK_Z]) {
      const w = new THREE.Mesh(track(wheelGeometry(WHEEL_R, 0.07)), kit.toon('#f1efe9'));
      w.position.set(x, AXLE_Y, z);
      wheels.push(w);
    }
  return { cabin, hood, wheels };
}
