// Compartimento del motor y piezas bajo el coche: cada pieza es un grupo con el ID de car.json.
import * as THREE from 'three';
import type { InkKit } from '../render/InkMaterial';
import { at, box, cyl, gear, group } from '../scenes/parts/primitives';
import { AXLE_Y, BLOCK, CRANK_Y, CYL_Z, ENGINE_X, FRONT_AXLE_X, HEAD, REAR_AXLE_X, TRACK_Z } from './layout';

export interface Builder {
  kit: InkKit;
  mesh(geo: THREE.BufferGeometry, color?: string): THREE.Mesh;
  part(id: string, body: THREE.Group, anchor?: THREE.Vector3): void;
  decor(obj: THREE.Object3D): void;
}

export interface BayHandles {
  fan: THREE.Group;
  spinners: { obj: THREE.Object3D; axis: 'x' | 'y' | 'z'; ratio: number }[];
  throttle: THREE.Mesh;
}

const tube = (b: Builder, pts: [number, number, number][], r: number, color = '#ecebe7') =>
  b.mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 40, r, 8), color);

/** Coloca un grupo en `pos` y devuelve el grupo (cuerpo de pieza centrado en su lugar). */
function placed(pos: [number, number, number], ...children: THREE.Object3D[]): THREE.Group {
  const g = group(...children);
  g.position.set(...pos);
  return g;
}

export function buildBay(b: Builder): BayHandles {
  const spinners: BayHandles['spinners'] = [];
  const bw = BLOCK.x1 - BLOCK.x0;
  const bh = BLOCK.y1 - BLOCK.y0;

  // ---- Motor ----
  b.part('bloque', placed([ENGINE_X, (BLOCK.y0 + BLOCK.y1) / 2, 0], b.mesh(box(bw, bh, BLOCK.z * 2), '#f4f2ec')), new THREE.Vector3(-bw / 2, 0, BLOCK.z));
  b.part(
    'culata',
    placed(
      [ENGINE_X, HEAD.y0, 0],
      at(b.mesh(box(bw, HEAD.y1 - HEAD.y0, BLOCK.z * 2)), 0, (HEAD.y1 - HEAD.y0) / 2, 0),
      at(b.mesh(box(bw * 0.8, HEAD.cover - HEAD.y1, BLOCK.z * 1.9), '#ecebe7'), 0, (HEAD.cover + HEAD.y1) / 2 - HEAD.y0, 0),
    ),
    new THREE.Vector3(0, HEAD.cover - HEAD.y0, -BLOCK.z * 0.9),
  );
  // Banda de distribución con sus poleas, en el extremo derecho del motor.
  const bz = BLOCK.z + 0.02;
  const camY = HEAD.y0 + 0.04;
  const crankPulley = at(b.mesh(cyl(0.03, 0.02, 'z', 24), '#e4e1d9'), 0, CRANK_Y - camY, 0);
  const camPulley = b.mesh(cyl(0.045, 0.02, 'z', 28), '#e4e1d9');
  const loop = new THREE.Shape();
  loop.absarc(0, 0, 0.05, 0, Math.PI, false);
  loop.absarc(0, CRANK_Y - camY, 0.035, Math.PI, Math.PI * 2, false);
  loop.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, 0.041, 0, Math.PI, false);
  hole.absarc(0, CRANK_Y - camY, 0.026, Math.PI, Math.PI * 2, false);
  hole.closePath();
  loop.holes.push(hole);
  const belt = b.mesh(new THREE.ExtrudeGeometry(loop, { depth: 0.012, bevelEnabled: false }).translate(0, 0, -0.006), '#d6d3cb');
  b.part('banda', placed([ENGINE_X, camY, bz], belt, crankPulley, camPulley), new THREE.Vector3(0.05, 0, 0.02));
  spinners.push({ obj: crankPulley, axis: 'z', ratio: 1 }, { obj: camPulley, axis: 'z', ratio: 0.5 });

  // ---- Admisión ----
  b.part('filtro-aire', placed([0.76, 0.38, -0.27], b.mesh(box(0.12, 0.06, 0.1))), new THREE.Vector3(0.03, 0.03, 0));
  const throttle = b.mesh(cyl(0.022, 0.004, 'x', 20), '#d6d3cb');
  b.part('mariposa', placed([0.44, 0.4, -0.2], b.mesh(cyl(0.028, 0.05, 'z', 20)), throttle), new THREE.Vector3(0, 0.03, -0.02));
  const runners = group(at(b.mesh(cyl(0.028, BLOCK.z * 2 + 0.02, 'z', 20)), 0.44, 0.4, 0));
  for (const z of CYL_Z) runners.add(tube(b, [[0.44, 0.4, z], [0.47, 0.39, z], [BLOCK.x0, HEAD.y0 + 0.025, z]], 0.012));
  b.part('multiple-admision', runners, new THREE.Vector3(0.44, 0.43, 0.1));
  // conducto del filtro a la mariposa (no numerado)
  b.decor(tube(b, [[0.72, 0.41, -0.27], [0.6, 0.44, -0.27], [0.47, 0.43, -0.24], [0.44, 0.4, -0.225]], 0.02, '#f1efe9'));

  // ---- Combustible ----
  b.part('tanque', placed([-0.32, 0.095, 0], b.mesh(box(0.32, 0.07, 0.5))), new THREE.Vector3(0, 0.035, 0.25));
  b.part('bomba-gasolina', placed([-0.26, 0.135, 0.12], b.mesh(cyl(0.025, 0.03, 'y', 16), '#e4e1d9')), new THREE.Vector3(0, 0.02, 0));
  b.decor(tube(b, [[-0.26, 0.15, 0.12], [-0.1, 0.12, 0.3], [0.3, 0.12, 0.3], [0.42, 0.3, 0.24], [0.48, 0.43, 0.2]], 0.006, '#d6d3cb'));
  const rail = group(at(b.mesh(cyl(0.008, BLOCK.z * 2 + 0.04, 'z', 10)), 0.48, 0.43, 0));
  for (const z of CYL_Z) rail.add(at(b.mesh(cyl(0.006, 0.04, 'y', 8), '#e4e1d9'), 0.48, 0.41, z));
  b.part('inyectores', rail, new THREE.Vector3(0.48, 0.44, -0.05));

  // ---- Encendido ----
  const coils = group();
  for (const z of CYL_Z) coils.add(at(b.mesh(cyl(0.014, 0.03, 'y', 12), '#ecebe7'), ENGINE_X, HEAD.cover + 0.015, z));
  b.part('bobinas', coils, new THREE.Vector3(ENGINE_X, HEAD.cover + 0.035, 0.045));
  b.part('ecu', placed([0.38, 0.34, 0.3], b.mesh(box(0.08, 0.02, 0.07), '#e4e1d9')), new THREE.Vector3(0, 0.01, 0));

  // ---- Escape ----
  const exhaust = group();
  for (const z of CYL_Z) exhaust.add(tube(b, [[BLOCK.x1, HEAD.y0 + 0.02, z], [0.74, 0.35, z * 0.6], [0.76, 0.26, 0.02]], 0.011));
  exhaust.add(tube(b, [[0.76, 0.26, 0.02], [0.66, 0.12, 0.06], [0.4, 0.09, 0.06], [0.3, 0.09, 0.06]], 0.016));
  b.part('multiple-escape', exhaust, new THREE.Vector3(0.75, 0.33, -0.05));
  b.part('catalizador', placed([0.2, 0.09, 0.06], b.mesh(cyl(0.035, 0.18, 'x', 20))), new THREE.Vector3(0, -0.03, 0.04));
  b.decor(tube(b, [[0.11, 0.09, 0.06], [-0.2, 0.08, 0.12], [-0.6, 0.08, 0.15]], 0.014, '#e4e1d9'));
  b.part(
    'silenciador',
    placed([-0.7, 0.085, 0.15], b.mesh(box(0.2, 0.06, 0.12)), at(b.mesh(cyl(0.012, 0.1, 'x', 10), '#d6d3cb'), -0.14, 0, 0)),
    new THREE.Vector3(-0.1, -0.03, 0.06),
  );

  // ---- Enfriamiento ----
  const rad = group(b.mesh(box(0.03, 0.24, 0.6), '#f4f2ec'));
  for (let i = 0; i < 9; i++) rad.add(at(b.mesh(box(0.032, 0.004, 0.58), '#e4e1d9'), 0, -0.1 + i * 0.025, 0));
  rad.position.set(0.85, 0.3, 0);
  b.part('radiador', rad, new THREE.Vector3(0.015, 0.1, 0.25));
  const blades = group(b.mesh(cyl(0.025, 0.03, 'x', 12), '#e4e1d9'));
  for (let i = 0; i < 5; i++) {
    const bl = at(b.mesh(box(0.006, 0.09, 0.03)), 0, 0.055, 0);
    bl.rotation.y = 0.5;
    const arm = group(bl);
    arm.rotation.x = (i * Math.PI * 2) / 5;
    blades.add(arm);
  }
  const shroud = b.mesh(new THREE.TorusGeometry(0.11, 0.006, 6, 32).rotateY(Math.PI / 2), '#ecebe7');
  b.part('ventilador', placed([0.81, 0.3, 0], blades, shroud), new THREE.Vector3(0, 0.12, 0));
  const pumpRotor = b.mesh(gear(0.016, 8, 0.012), '#e4e1d9');
  pumpRotor.position.z = 0.02;
  b.part('bomba-agua', placed([0.67, 0.26, BLOCK.z + 0.01], b.mesh(cyl(0.022, 0.03, 'z', 16)), pumpRotor), new THREE.Vector3(0.02, -0.02, 0.02));
  spinners.push({ obj: pumpRotor, axis: 'z', ratio: 1.2 });
  b.part('termostato', placed([0.72, HEAD.y0 + 0.03, -0.12], b.mesh(cyl(0.016, 0.03, 'x', 12), '#e4e1d9')), new THREE.Vector3(0.01, 0.02, 0));
  // mangueras (no numeradas)
  b.decor(tube(b, [[0.735, HEAD.y0 + 0.03, -0.12], [0.8, 0.42, -0.18], [0.85, 0.41, -0.2]], 0.014, '#d6d3cb'));
  b.decor(tube(b, [[0.85, 0.19, 0.2], [0.76, 0.2, 0.22], [0.67, 0.26, BLOCK.z + 0.03]], 0.014, '#d6d3cb'));

  // ---- Lubricación ----
  b.part('carter-aceite', placed([ENGINE_X, BLOCK.y0 - 0.025, 0], b.mesh(box(0.16, 0.05, BLOCK.z * 1.9), '#ecebe7')), new THREE.Vector3(0.08, -0.02, 0.1));
  b.part('filtro-aceite', placed([BLOCK.x1 + 0.025, 0.24, -0.06], b.mesh(cyl(0.022, 0.05, 'x', 16), '#f4f2ec')), new THREE.Vector3(0.03, 0, 0));

  // ---- Eléctrico ----
  b.part(
    'bateria',
    placed([0.76, 0.3, 0.27], b.mesh(box(0.1, 0.08, 0.08)), at(b.mesh(cyl(0.008, 0.012, 'y', 8), '#d6d3cb'), -0.03, 0.045, 0), at(b.mesh(cyl(0.008, 0.012, 'y', 8), '#d6d3cb'), 0.03, 0.045, 0)),
    new THREE.Vector3(0, 0.05, 0.03),
  );
  const altRotor = b.mesh(cyl(0.014, 0.012, 'z', 12), '#e4e1d9');
  altRotor.position.z = 0.032;
  b.part('alternador', placed([0.7, 0.34, BLOCK.z + 0.01], b.mesh(cyl(0.032, 0.05, 'z', 20)), altRotor), new THREE.Vector3(0.02, 0.03, 0.03));
  spinners.push({ obj: altRotor, axis: 'z', ratio: 2.5 });
  b.part('marcha', placed([0.45, 0.26, -0.21], b.mesh(cyl(0.026, 0.09, 'z', 16), '#f4f2ec')), new THREE.Vector3(-0.02, 0.03, 0));

  // ---- Transmisión ----
  b.part('caja', placed([0.52, 0.23, -0.27], b.mesh(cyl(0.065, 0.12, 'z', 24), '#f4f2ec'), at(b.mesh(box(0.08, 0.06, 0.1)), -0.04, -0.02, 0)), new THREE.Vector3(0, 0.07, -0.03));
  const shafts = group(
    at(b.mesh(cyl(0.012, 0.06, 'z', 10), '#ecebe7'), FRONT_AXLE_X, AXLE_Y, -TRACK_Z + 0.04),
    at(b.mesh(cyl(0.012, TRACK_Z + 0.2, 'z', 10), '#ecebe7'), FRONT_AXLE_X, AXLE_Y, (TRACK_Z - 0.2) / 2),
  );
  b.part('flechas', shafts, new THREE.Vector3(FRONT_AXLE_X, AXLE_Y + 0.02, 0.15));
  // eje trasero (no numerado)
  b.decor(at(b.mesh(cyl(0.012, TRACK_Z * 2, 'z', 10), '#ecebe7'), REAR_AXLE_X, AXLE_Y, 0));
  return { fan: blades, spinners, throttle };
}
