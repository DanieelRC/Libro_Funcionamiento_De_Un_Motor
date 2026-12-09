// Hoja que gira con curvatura en shader propio (RF-08) y material de las páginas planas
// con sombra del lomo y sombra dinámica de la hoja en movimiento.
import * as THREE from 'three';
import { PAGE_H, PAGE_W } from '../config';

const LIGHT = /* glsl */ `
  vec3 lightDir = normalize(vec3(-0.6, 1.4, 0.5));
  float lateral(float x) { return mix(1.035, 0.95, smoothstep(-1.2, 1.2, x)); }
`;

export function flatPageMaterial(side: -1 | 1): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      map: { value: null },
      uShadow: { value: new THREE.Vector3(0, 0, 1) }, // tipX, intensidad, lado que cubre (+1 derecha / -1 izquierda)
      uSide: { value: side },
      uFade: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vX;
      void main() {
        vUv = uv;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vX = w.x;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map;
      uniform vec3 uShadow;
      uniform float uFade;
      varying vec2 vUv;
      varying float vX;
      ${LIGHT}
      void main() {
        vec4 c = texture2D(map, vUv);
        float shade = lateral(vX);
        // lomo: las hojas se hunden hacia el centro
        shade *= 0.78 + 0.22 * smoothstep(0.0, 0.16, abs(vX));
        // sombra de la hoja que gira sobre esta página
        float d = uShadow.z > 0.0 ? (uShadow.x - vX) : (vX - uShadow.x);
        shade *= 1.0 - uShadow.y * smoothstep(-0.18, 0.06, d);
        gl_FragColor = vec4(c.rgb * shade * uFade + vec3(0.95,0.92,0.86) * (1.0 - uFade), 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

/** Malla de la hoja que gira: x ∈ [0, W] desde el lomo, sobre el plano XZ. */
export class TurningSheet {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

  constructor() {
    const geo = new THREE.PlaneGeometry(PAGE_W, PAGE_H, 56, 6);
    geo.translate(PAGE_W / 2, 0, 0);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: {
        front: { value: null },
        back: { value: null },
        uT: { value: 0 },
        uDir: { value: 1 },
        uCurl: { value: 1.1 },
        uTwist: { value: 0.5 },
        uY0: { value: 0 },
        uY1: { value: 0 },
      },
      vertexShader: /* glsl */ `
        uniform float uT, uDir, uCurl, uTwist, uY0, uY1;
        varying vec2 vUv;
        varying vec3 vN;
        varying float vX;
        const float PI = 3.14159265;
        void main() {
          vUv = uv;
          float s = position.x;
          float zz = position.z;
          float lift = sin(PI * uT);
          float th = uT * PI;
          // la punta se retrasa (curvatura) y la esquina cercana se adelanta (arrastre)
          float c = (-uDir * uCurl * lift + uDir * uTwist * lift * (zz / ${PAGE_H.toFixed(3)})) / ${PAGE_W.toFixed(3)};
          float a = th + c * s;
          float x, y;
          if (abs(c) < 1e-4) { x = s * cos(th); y = s * sin(th); }
          else { x = (sin(th + c * s) - sin(th)) / c; y = (cos(th) - cos(th + c * s)) / c; }
          y += mix(uY0, uY1, uT) + 0.002 + 0.01 * lift;
          vN = vec3(-sin(a), cos(a), 0.0);
          vec4 w = modelMatrix * vec4(x, y, zz, 1.0);
          vX = w.x;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D front, back;
        uniform float uT;
        varying vec2 vUv;
        varying vec3 vN;
        varying float vX;
        ${LIGHT}
        void main() {
          vec3 n = normalize(gl_FrontFacing ? vN : -vN);
          vec4 c = gl_FrontFacing ? texture2D(front, vUv) : texture2D(back, vec2(1.0 - vUv.x, vUv.y));
          float diff = max(dot(n, lightDir), 0.0);
          float shade = (0.62 + 0.42 * diff) * lateral(vX);
          // brillo suave en la curva del papel
          shade += 0.05 * pow(diff, 8.0);
          gl_FragColor = vec4(c.rgb * shade, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }

  set(front: THREE.Texture | null, back: THREE.Texture | null, dir: 1 | -1, y0: number, y1: number): void {
    const u = this.mesh.material.uniforms;
    u.front.value = front;
    u.back.value = back;
    u.uDir.value = dir;
    u.uY0.value = y0;
    u.uY1.value = y1;
  }

  get t(): number {
    return this.mesh.material.uniforms.uT.value as number;
  }
  set t(v: number) {
    this.mesh.material.uniforms.uT.value = v;
  }

  /** Proyección en x de la punta de la hoja (para la sombra dinámica). */
  tipX(): number {
    const u = this.mesh.material.uniforms;
    const t = u.uT.value as number;
    const lift = Math.sin(Math.PI * t);
    const th = t * Math.PI;
    const c = (-(u.uDir.value as number) * (u.uCurl.value as number) * lift) / PAGE_W;
    return Math.abs(c) < 1e-4 ? PAGE_W * Math.cos(th) : (Math.sin(th + c * PAGE_W) - Math.sin(th)) / c;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
