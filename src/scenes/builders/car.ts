// Chasis esquemático compartido por C-01 y C-02 (sin modelos comerciales).
import * as THREE from 'three';
import type { InkKit } from '../../render/InkMaterial';
import { at, box, wheelGeometry } from '../parts/primitives';

export const WHEEL_R = 0.07;
export const AXLE_X = 0.27;
export const TRACK_Z = 0.2;

export function chassis(kit: InkKit): { frame: THREE.Group; wheels: THREE.Mesh[]; shell: THREE.Group } {
  const frame = new THREE.Group();
  const rail = (z: number) => at(new THREE.Mesh(kit.disposer.track(box(0.82, 0.018, 0.03)), kit.toon('#f1efe9')), 0, 0.05, z);
  frame.add(rail(-0.12), rail(0.12));
  for (const x of [-AXLE_X, AXLE_X]) {
    frame.add(at(new THREE.Mesh(kit.disposer.track(box(0.03, 0.018, 0.4)), kit.toon('#f1efe9')), x, 0.07, 0));
  }
  const wheels: THREE.Mesh[] = [];
  for (const x of [-AXLE_X, AXLE_X])
    for (const z of [-TRACK_Z, TRACK_Z]) {
      const w = new THREE.Mesh(kit.disposer.track(wheelGeometry(WHEEL_R, 0.045)), kit.toon('#ffffff'));
      w.position.set(x, WHEEL_R, z);
      wheels.push(w);
      frame.add(w);
    }
  // Carrocería solo como contorno discontinuo: deja ver las piezas.
  const s = new THREE.Shape();
  s.moveTo(-0.44, 0.06);
  s.lineTo(0.44, 0.06);
  s.lineTo(0.44, 0.16);
  s.lineTo(0.2, 0.19);
  s.lineTo(0.1, 0.31);
  s.lineTo(-0.22, 0.31);
  s.lineTo(-0.36, 0.2);
  s.lineTo(-0.44, 0.18);
  s.closePath();
  const geo = kit.disposer.track(new THREE.ExtrudeGeometry(s, { depth: 0.38, bevelEnabled: false }));
  geo.translate(0, 0, -0.19);
  const edges = kit.disposer.track(new THREE.EdgesGeometry(geo, 20));
  const lines = new THREE.LineSegments(edges, kit.dashedMat);
  lines.computeLineDistances();
  lines.raycast = () => {};
  const shell = new THREE.Group();
  shell.add(lines);
  return { frame, wheels, shell };
}
