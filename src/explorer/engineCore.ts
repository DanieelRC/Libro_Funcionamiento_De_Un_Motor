// Interior del bloque: pistones, bielas, cigüeñal, árbol de levas, válvulas, bujías y bomba de aceite,
// todos movidos por un solo ángulo de cigüeñal (mismo cálculo que M-01 y M-04).
import * as THREE from 'three';
import { at, box, cyl, gear, group } from '../scenes/parts/primitives';
import type { Builder } from './engineBay';
import { BORE, CRANK_Y, CYCLE_OFFSET, CYL_Z, ENGINE_X, HEAD, ROD_L, STROKE_R, THROW } from './layout';

const TAU = Math.PI * 2;
const VALVE_X = 0.026; // admisión hacia atrás (-x), escape hacia adelante (+x)
const VALVE_TOP = HEAD.y0 + 0.012;

/** Joroba 0→1→0 entre a y b dentro de un ciclo de 4π. */
function bump(t: number, a: number, b: number): number {
  let x = ((t % (2 * TAU)) + 2 * TAU) % (2 * TAU);
  if (x < a) x += 2 * TAU;
  if (x > b) return 0;
  return Math.sin((Math.PI * (x - a)) / (b - a)) ** 2;
}

export interface CoreHandles {
  pose(theta: number): void;
  /** Destello de chispa por cilindro (0–1), para el encendido. */
  sparks: THREE.Mesh[];
  firing(theta: number): number;
}

export function buildCore(b: Builder, sparkMat: THREE.Material): CoreHandles {
  const pistons: THREE.Group[] = [];
  const rods: THREE.Group[] = [];
  const valves: { g: THREE.Group; cyl: number; intake: boolean }[] = [];
  const sparks: THREE.Mesh[] = [];

  const pistonBody = group();
  const rodBody = group();
  CYL_Z.forEach((z) => {
    const p = group(b.mesh(cyl(BORE - 0.002, 0.04, 'y', 24)), at(b.mesh(cyl(BORE, 0.004, 'y', 24), '#d6d3cb'), 0, 0.012, 0));
    p.position.set(ENGINE_X, 0, z);
    pistons.push(p);
    pistonBody.add(p);
    const r = group(at(b.mesh(box(0.012, ROD_L - 0.015, 0.01)), 0, -ROD_L / 2, 0), at(b.mesh(cyl(0.014, 0.014, 'z', 12)), 0, -ROD_L, 0));
    r.position.set(ENGINE_X, 0, z);
    rods.push(r);
    rodBody.add(r);
  });
  b.part('pistones', pistonBody, new THREE.Vector3(ENGINE_X - BORE, CRANK_Y + 0.11, CYL_Z[0]));
  b.part('bielas', rodBody, new THREE.Vector3(ENGINE_X + 0.015, CRANK_Y + 0.05, CYL_Z[1]));

  // Cigüeñal: eje a lo largo de z con cuatro codos.
  const crank = group(b.mesh(cyl(0.012, 0.4, 'z', 16), '#ecebe7'));
  CYL_Z.forEach((z, i) => {
    const t = group(
      at(b.mesh(box(0.03, STROKE_R + 0.02, 0.008)), 0, STROKE_R / 2, z - 0.016),
      at(b.mesh(box(0.03, STROKE_R + 0.02, 0.008)), 0, STROKE_R / 2, z + 0.016),
      at(b.mesh(cyl(0.01, 0.03, 'z', 10), '#f4f2ec'), 0, STROKE_R, z),
    );
    t.rotation.z = -THROW[i];
    crank.add(t);
  });
  // volante en el extremo de la caja
  crank.add(at(b.mesh(cyl(0.07, 0.012, 'z', 32), '#f4f2ec'), 0, 0, -0.2));
  const crankG = group(crank);
  crankG.position.set(ENGINE_X, CRANK_Y, 0);
  b.part('ciguenal', crankG, new THREE.Vector3(0, -0.03, -0.12));

  // Árbol de levas en la culata.
  const cam = group(b.mesh(cyl(0.008, 0.38, 'z', 12), '#ecebe7'));
  CYL_Z.forEach((z) => {
    for (const s of [-1, 1]) {
      const lobe = at(b.mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.01, 3).rotateX(Math.PI / 2)), 0, 0, z + s * 0.012);
      cam.add(lobe);
    }
  });
  const camG = group(cam);
  camG.position.set(ENGINE_X, HEAD.y0 + 0.04, 0);
  b.part('arbol-levas', camG, new THREE.Vector3(0, 0.015, -0.1));

  // Válvulas: dos por cilindro en este esquema (admisión atrás, escape adelante).
  const valveBody = group();
  CYL_Z.forEach((z, i) => {
    for (const intake of [true, false]) {
      const v = group(at(b.mesh(cyl(0.003, 0.03, 'y', 8)), 0, 0.016, 0), b.mesh(new THREE.CylinderGeometry(0.004, 0.012, 0.004, 16), '#f4f2ec'));
      v.position.set(ENGINE_X + (intake ? -VALVE_X : VALVE_X) * 0.5, VALVE_TOP, z);
      valves.push({ g: v, cyl: i, intake });
      valveBody.add(v);
    }
  });
  b.part('valvulas', valveBody, new THREE.Vector3(ENGINE_X - 0.01, VALVE_TOP + 0.03, CYL_Z[2]));

  // Bujías con su chispa.
  const plugBody = group();
  CYL_Z.forEach((z) => {
    plugBody.add(at(b.mesh(cyl(0.005, 0.04, 'y', 10)), ENGINE_X, VALVE_TOP + 0.02, z));
    const sp = new THREE.Mesh(b.kit.disposer.track(new THREE.SphereGeometry(0.008, 8, 6)), sparkMat.clone());
    b.kit.disposer.track(sp.material as THREE.Material);
    sp.position.set(ENGINE_X, VALVE_TOP - 0.004, z);
    sp.userData.noInk = true;
    sparks.push(sp);
    plugBody.add(sp);
  });
  b.part('bujias', plugBody, new THREE.Vector3(ENGINE_X + 0.01, VALVE_TOP + 0.04, CYL_Z[3]));

  // Bomba de aceite al frente del cigüeñal, dentro del cárter.
  const oilGear = b.mesh(gear(0.015, 8, 0.01), '#f4f2ec');
  b.part('bomba-aceite', (() => {
    const g = group(b.mesh(box(0.04, 0.03, 0.02), '#ecebe7'), at(oilGear, 0, 0, 0.012));
    g.position.set(ENGINE_X + 0.03, CRANK_Y - 0.035, -0.16);
    return g;
  })(), new THREE.Vector3(0.02, 0.01, 0));

  const pose = (theta: number) => {
    crank.rotation.z = -theta;
    cam.rotation.z = -theta / 2;
    oilGear.rotation.z = theta;
    CYL_Z.forEach((_, i) => {
      const a = theta + THROW[i];
      const s = Math.sin(a);
      const pinY = CRANK_Y + STROKE_R * Math.cos(a) + Math.sqrt(ROD_L * ROD_L - STROKE_R * STROKE_R * s * s);
      pistons[i].position.y = pinY + 0.004;
      rods[i].position.y = pinY;
      rods[i].rotation.z = Math.asin((STROKE_R * s) / ROD_L);
    });
    for (const v of valves) {
      const t = theta + CYCLE_OFFSET[v.cyl];
      const lift = v.intake ? bump(t, -0.15 * Math.PI, 1.15 * Math.PI) : bump(t, 2.85 * Math.PI, 4.15 * Math.PI);
      v.g.position.y = VALVE_TOP - 0.012 * lift;
    }
  };
  /** Cilindro que enciende en este momento (−1 si ninguno), según el orden 1-3-4-2. */
  const firing = (theta: number) => {
    for (let i = 0; i < 4; i++) {
      const t = (((theta + CYCLE_OFFSET[i]) % (2 * TAU)) + 2 * TAU) % (2 * TAU);
      if (t > 1.94 * Math.PI && t < 2.1 * Math.PI) return i;
    }
    return -1;
  };
  pose(0);
  return { pose, sparks, firing };
}
