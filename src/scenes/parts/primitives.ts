// Geometrías procedurales esquemáticas (sin modelos CAD ni de marcas).
import * as THREE from 'three';

/** Medio tubo (mitad trasera, z ≤ 0) a lo largo de una curva en el plano XY: conducto en corte. */
export function halfTube(curve: THREE.Curve<THREE.Vector3>, radius: number, segments = 40, radial = 12): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const Z = new THREE.Vector3(0, 0, 1);
  const p = new THREE.Vector3();
  const t = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    curve.getPointAt(u, p);
    curve.getTangentAt(u, t);
    n.crossVectors(t, Z).normalize();
    for (let j = 0; j <= radial; j++) {
      const a = Math.PI + (j / radial) * Math.PI;
      pos.push(p.x + radius * Math.cos(a) * n.x, p.y + radius * Math.cos(a) * n.y, p.z + radius * Math.sin(a));
    }
  }
  for (let i = 0; i < segments; i++)
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j;
      const b = a + radial + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Resorte helicoidal de altura 1 (se escala en y para comprimirlo). */
export function helix(radius: number, wire: number, turns: number): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  const n = turns * 24;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * turns * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * radius, i / n, Math.sin(a) * radius));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n, wire, 6, false);
}

/** Perfil de leva: círculo base con una joroba. */
export function camProfile(r0: number, lift: number, halfWidth: number) {
  return (a: number): number => {
    let x = Math.atan2(Math.sin(a), Math.cos(a));
    x = Math.abs(x);
    if (x >= halfWidth) return r0;
    const k = Math.cos((x / halfWidth) * (Math.PI / 2));
    return r0 + lift * k * k;
  };
}
export function camGeometry(profile: (a: number) => number, depth: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  const N = 96;
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2;
    const r = profile(a);
    // a = 0 apunta hacia +y
    const x = r * Math.sin(a);
    const y = r * Math.cos(a);
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 4 });
  g.translate(0, 0, -depth / 2);
  return g;
}

/** Engrane plano con eje en z. */
export function gear(r: number, teeth: number, depth: number, toothH = r * 0.18): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  const N = teeth * 4;
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2;
    const rr = i % 4 < 2 ? r + toothH : r;
    const x = Math.cos(a) * rr;
    const y = Math.sin(a) * rr;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  const hole = new THREE.Path();
  hole.absarc(0, 0, r * 0.25, 0, Math.PI * 2, true);
  s.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });
  g.translate(0, 0, -depth / 2);
  return g;
}

/** Rueda esquemática (llanta + rin) con eje en z. */
export function wheelGeometry(r: number, w: number): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(r * 0.25, -w / 2),
    new THREE.Vector2(r * 0.85, -w / 2),
    new THREE.Vector2(r, -w * 0.35),
    new THREE.Vector2(r, w * 0.35),
    new THREE.Vector2(r * 0.85, w / 2),
    new THREE.Vector2(r * 0.25, w / 2),
    new THREE.Vector2(r * 0.25, -w / 2),
  ];
  const g = new THREE.LatheGeometry(pts, 32);
  g.rotateX(Math.PI / 2);
  return g;
}

/** Cilindro con eje en el eje indicado. */
export function cyl(r: number, len: number, axis: 'x' | 'y' | 'z' = 'y', seg = 24, r2 = r): THREE.CylinderGeometry {
  const g = new THREE.CylinderGeometry(r2, r, len, seg);
  if (axis === 'x') g.rotateZ(Math.PI / 2);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  return g;
}

export function box(w: number, h: number, d: number): THREE.BoxGeometry {
  return new THREE.BoxGeometry(w, h, d);
}

export function at<T extends THREE.Object3D>(o: T, x: number, y: number, z: number): T {
  o.position.set(x, y, z);
  return o;
}

export function group(...children: THREE.Object3D[]): THREE.Group {
  const g = new THREE.Group();
  if (children.length) g.add(...children);
  return g;
}
