// Estilo de render de ilustración: sombreado plano (toon), contorno de tinta con
// casco invertido + aristas, rayado diagonal en caras de corte y sombra de contacto.
import * as THREE from 'three';
import { PALETTE } from '../config';

/** Registra todo lo creado por una escena para liberarlo con dispose() (RNF-04). */
export class Disposer {
  private items = new Set<{ dispose(): void }>();
  track<T extends { dispose(): void }>(x: T): T {
    this.items.add(x);
    return x;
  }
  trackObject(root: THREE.Object3D): void {
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) this.track(m.geometry);
      const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
      for (const mat of mats) {
        this.track(mat);
        for (const v of Object.values(mat)) if (v instanceof THREE.Texture) this.track(v);
      }
    });
  }
  dispose(): void {
    for (const x of this.items) x.dispose();
    this.items.clear();
  }
}

const OUTLINE_VS = /* glsl */ `
  uniform float uThick;
  #include <clipping_planes_pars_vertex>
  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vec3 n = normalize(normalMatrix * normal);
    mvPosition.xyz += n * uThick * (-mvPosition.z);
    gl_Position = projectionMatrix * mvPosition;
    #include <clipping_planes_vertex>
  }`;
const OUTLINE_FS = /* glsl */ `
  uniform vec3 uColor;
  #include <clipping_planes_pars_fragment>
  void main() {
    #include <clipping_planes_fragment>
    gl_FragColor = vec4(uColor, 1.0);
    #include <colorspace_fragment>
  }`;

const HATCH_VS = /* glsl */ `
  #include <clipping_planes_pars_vertex>
  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <clipping_planes_vertex>
  }`;

export const INK = new THREE.Color(PALETTE.ink);
export const BLUE = new THREE.Color(PALETTE.blue);

export class InkKit {
  readonly disposer = new Disposer();
  private gradient: THREE.DataTexture;
  private toonCache = new Map<string, THREE.MeshToonMaterial>();
  readonly hatch: THREE.ShaderMaterial;
  readonly edgeMat: THREE.LineBasicMaterial;
  readonly dashedMat: THREE.LineDashedMaterial;
  readonly dashedBlue: THREE.LineDashedMaterial;

  constructor(
    dpr: number,
    readonly edges: boolean,
  ) {
    // Tres tonos: sombra, medio tono, luz — sombreado plano de ilustración.
    const data = new Uint8Array([150, 150, 150, 255, 214, 214, 214, 255, 255, 255, 255, 255]);
    this.gradient = this.disposer.track(new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat));
    this.gradient.minFilter = this.gradient.magFilter = THREE.NearestFilter;
    this.gradient.needsUpdate = true;

    this.hatch = this.disposer.track(
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: {
          uSpacing: { value: 7 * dpr },
          uBase: { value: new THREE.Color('#f7f4ec') },
          uLine: { value: new THREE.Color(PALETTE.hatch) },
          uWidth: { value: 0.9 * dpr },
        },
        clipping: true,
        vertexShader: HATCH_VS,
        fragmentShader: /* glsl */ `
          uniform float uSpacing, uWidth; uniform vec3 uBase, uLine;
          #include <clipping_planes_pars_fragment>
          void main() {
            #include <clipping_planes_fragment>
            float d = mod(gl_FragCoord.x + gl_FragCoord.y, uSpacing);
            float l = 1.0 - smoothstep(uWidth * 0.5, uWidth * 0.5 + 1.0, abs(d - uSpacing * 0.5));
            gl_FragColor = vec4(mix(uBase, uLine, l), 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.edgeMat = this.disposer.track(new THREE.LineBasicMaterial({ color: PALETTE.ink }));
    this.dashedMat = this.disposer.track(new THREE.LineDashedMaterial({ color: PALETTE.ink, dashSize: 0.014, gapSize: 0.01 }));
    this.dashedBlue = this.disposer.track(
      new THREE.LineDashedMaterial({ color: PALETTE.blue, dashSize: 0.014, gapSize: 0.01, transparent: true, opacity: 0.95 }),
    );
  }

  /** Caras de corte de la vista seccionada (RF-32): el interior de cada pieza se ve rayado. */
  private capMat: THREE.ShaderMaterial | null = null;
  cap(): THREE.ShaderMaterial {
    if (!this.capMat) {
      this.capMat = this.disposer.track(this.hatch.clone());
      this.capMat.side = THREE.BackSide;
    }
    return this.capMat;
  }

  /** Material plano (blanco o gris claro); nada de PBR ni reflejos. */
  toon(color = '#ffffff', doubleSide = false): THREE.MeshToonMaterial {
    const key = `${color}:${doubleSide}`;
    let m = this.toonCache.get(key);
    if (!m) {
      m = this.disposer.track(
        new THREE.MeshToonMaterial({ color, gradientMap: this.gradient, side: doubleSide ? THREE.DoubleSide : THREE.FrontSide }),
      );
      this.toonCache.set(key, m);
    }
    return m;
  }

  outlineMaterial(): THREE.ShaderMaterial {
    return this.disposer.track(
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        clipping: true,
        uniforms: { uThick: { value: 0.0016 }, uColor: { value: INK.clone() } },
        vertexShader: OUTLINE_VS,
        fragmentShader: OUTLINE_FS,
      }),
    );
  }

  /** Añade contorno de tinta (casco invertido) y aristas a cada malla del objeto. */
  inkify(root: THREE.Object3D, outline: THREE.ShaderMaterial): void {
    const meshes: THREE.Mesh[] = [];
    root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && !o.userData.noInk) meshes.push(o as THREE.Mesh);
    });
    for (const m of meshes) {
      const hull = new THREE.Mesh(m.geometry, outline);
      hull.userData.noInk = true;
      hull.userData.hull = true;
      hull.raycast = () => {};
      m.add(hull);
      if (this.edges) {
        const eg = this.disposer.track(new THREE.EdgesGeometry(m.geometry, 32));
        const lines = new THREE.LineSegments(eg, this.edgeMat);
        lines.userData.noInk = true;
        lines.raycast = () => {};
        m.add(lines);
      }
    }
  }

  /** Contorno discontinuo de una pieza ausente o equivalente (RF-35). */
  dashed(root: THREE.Object3D, blue = false): THREE.Group {
    const g = new THREE.Group();
    root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || m.userData.noInk) return;
      const eg = this.disposer.track(new THREE.EdgesGeometry(m.geometry, 30));
      const l = new THREE.LineSegments(eg, blue ? this.dashedBlue : this.dashedMat);
      l.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
      l.computeLineDistances();
      l.raycast = () => {};
      g.add(l);
    });
    return g;
  }

  /** Mesa de diorama: base blanca con lados rayados (como la referencia). */
  base(w: number, d: number, h = 0.035): THREE.Mesh {
    const geo = this.disposer.track(new THREE.BoxGeometry(w, h, d));
    const top = this.toon('#fbfaf6');
    const m = new THREE.Mesh(geo, [this.hatch, this.hatch, top, top, this.hatch, this.hatch]);
    m.position.y = h / 2;
    m.userData.base = true;
    return m;
  }

  /** Sombra de contacto suave sobre el papel. */
  contactShadow(w: number, d: number): THREE.Mesh {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(64, 64, 10, 64, 64, 64);
    grad.addColorStop(0, 'rgba(40,30,20,0.45)');
    grad.addColorStop(1, 'rgba(40,30,20,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    const tex = this.disposer.track(new THREE.CanvasTexture(c));
    const mat = this.disposer.track(new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    const geo = this.disposer.track(new THREE.PlaneGeometry(w * 1.35, d * 1.5).rotateX(-Math.PI / 2));
    const m = new THREE.Mesh(geo, mat);
    m.position.y = 0.0015;
    m.userData.noInk = true;
    m.raycast = () => {};
    return m;
  }

  /**
   * Tubo en corte (cilindro, camisa, culata): torneado de 270° con las dos caras de corte rayadas.
   * El hueco queda hacia +z, que es donde mira el lector.
   */
  cutRing(rIn: number, rOut: number, y0: number, y1: number, color = '#ffffff', open = Math.PI / 2): THREE.Group {
    const g = new THREE.Group();
    const pts = [
      new THREE.Vector2(rIn, y0),
      new THREE.Vector2(rOut, y0),
      new THREE.Vector2(rOut, y1),
      new THREE.Vector2(rIn, y1),
      new THREE.Vector2(rIn, y0),
    ];
    const start = open / 2;
    const len = Math.PI * 2 - open;
    const lathe = this.disposer.track(new THREE.LatheGeometry(pts, 40, start, len));
    g.add(new THREE.Mesh(lathe, this.toon(color)));
    for (const phi of [start, start + len]) {
      const shape = new THREE.Shape();
      shape.moveTo(rIn, y0);
      shape.lineTo(rOut, y0);
      shape.lineTo(rOut, y1);
      shape.lineTo(rIn, y1);
      shape.closePath();
      const cap = this.disposer.track(new THREE.ShapeGeometry(shape));
      cap.rotateY(phi - Math.PI / 2);
      const mesh = new THREE.Mesh(cap, this.hatch);
      g.add(mesh);
    }
    return g;
  }

  dispose(): void {
    this.toonCache.clear();
    this.disposer.dispose();
  }
}
