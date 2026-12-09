// FlowParticles — puntos luminosos que recorren curvas (RF-30, RF-37).
// Un solo THREE.Points por escena; posiciones actualizadas en CPU (pocos cientos de puntos).
import * as THREE from 'three';
import { PALETTE } from '../config';
import type { SceneFlow } from '../types';

export const FLOW_COLORS: Record<SceneFlow['color'], string> = {
  'ink-blue': PALETTE.blue,
  'loss-red': PALETTE.red,
  'water-cold': '#7fa6e0',
  'water-hot': '#1f3f80',
};

export interface FlowSpec {
  id: string;
  curve: THREE.Curve<THREE.Vector3>;
  color: string;
  /** Fases (0–1) de cada partícula a lo largo de la curva. */
  phases: number[];
  speed: number;
  /** Cambio de color a partir de esta fracción del recorrido (pérdidas que se vuelven rojas). */
  turnAt?: number;
  turnColor?: string;
  size?: number;
}

interface Flow extends FlowSpec {
  start: number;
  active: number; // 0–1, se suaviza
  target: number;
  c0: THREE.Color;
  c1: THREE.Color | null;
}

export class FlowParticles {
  readonly points: THREE.Points;
  private flows = new Map<string, Flow>();
  private pos: Float32Array;
  private col: Float32Array;
  private alpha: Float32Array;
  private size: Float32Array;
  private used = 0;
  private time = 0;
  paused = false;

  constructor(
    private max: number,
    dpr: number,
  ) {
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.alpha = new Float32Array(max);
    this.size = new Float32Array(max);
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    geo.setDrawRange(0, 0);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uScale: { value: dpr * 900 } },
      vertexShader: /* glsl */ `
        attribute vec3 color; attribute float alpha; attribute float size;
        uniform float uScale;
        varying vec3 vC; varying float vA;
        void main() {
          vC = color; vA = alpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * uScale / -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vC; varying float vA;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float core = smoothstep(0.22, 0.08, d);
          float halo = smoothstep(0.5, 0.15, d) * 0.55;
          vec3 c = mix(vC, vec3(1.0), core * 0.55);
          float a = max(core, halo) * vA;
          if (a < 0.01) discard;
          gl_FragColor = vec4(c, a);
          #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;
  }

  add(spec: FlowSpec): void {
    const n = spec.phases.length;
    if (this.used + n > this.max) throw new Error('FlowParticles: sin capacidad');
    const c0 = new THREE.Color(spec.color);
    const flow: Flow = {
      ...spec,
      start: this.used,
      active: 0,
      target: 0,
      c0,
      c1: spec.turnColor ? new THREE.Color(spec.turnColor) : null,
    };
    for (let i = 0; i < n; i++) {
      this.size[this.used + i] = spec.size ?? 0.016;
      c0.toArray(this.col, (this.used + i) * 3);
    }
    this.used += n;
    this.flows.set(spec.id, flow);
    const geo = this.points.geometry;
    geo.setDrawRange(0, this.used);
    geo.attributes.size.needsUpdate = true;
  }

  /** Curva de una definición de scenes.json. */
  static curveOf(def: SceneFlow): THREE.CatmullRomCurve3 {
    return new THREE.CatmullRomCurve3(
      def.curve.map((p) => new THREE.Vector3(...p)),
      !!def.closed,
      'centripetal',
    );
  }
  static evenPhases(n: number): number[] {
    return Array.from({ length: n }, (_, i) => i / n);
  }

  setActive(id: string, a: number, immediate = false): void {
    const f = this.flows.get(id);
    if (!f) return;
    f.target = a;
    if (immediate) f.active = a;
  }
  ids(): string[] {
    return [...this.flows.keys()];
  }

  update(dt: number): void {
    if (!this.paused) this.time += dt;
    const p = new THREE.Vector3();
    const tmp = new THREE.Color();
    for (const f of this.flows.values()) {
      f.active += (f.target - f.active) * Math.min(1, dt * 6);
      for (let i = 0; i < f.phases.length; i++) {
        const k = f.start + i;
        let u = (f.phases[i] + this.time * f.speed) % 1;
        if (u < 0) u += 1;
        f.curve.getPointAt(u, p);
        p.toArray(this.pos, k * 3);
        // aparecer y desaparecer en los extremos de la curva (salvo curvas cerradas)
        const closed = (f.curve as THREE.CatmullRomCurve3).closed;
        const edge = closed ? 1 : Math.min(1, u / 0.06, (1 - u) / 0.08);
        this.alpha[k] = f.active * edge;
        if (f.c1 && f.turnAt !== undefined) {
          const m = THREE.MathUtils.smoothstep(u, f.turnAt, f.turnAt + 0.12);
          tmp.copy(f.c0).lerp(f.c1, m).toArray(this.col, k * 3);
        }
      }
    }
    const a = this.points.geometry.attributes;
    a.position.needsUpdate = true;
    a.alpha.needsUpdate = true;
    a.color.needsUpdate = true;
  }

  /** Cuenta partículas activas por color (para verificar la proporción de C-02). */
  countActive(prefix: string): Record<string, number> {
    const out: Record<string, number> = {};
    for (const f of this.flows.values()) {
      if (!f.id.startsWith(prefix) || f.target <= 0) continue;
      const key = f.turnColor ?? f.color;
      out[key] = (out[key] ?? 0) + f.phases.length;
    }
    return out;
  }

  dispose(): void {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}
