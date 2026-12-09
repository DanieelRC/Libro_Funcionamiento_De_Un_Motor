// BookRenderer — mesa, libro, luz, cámara y paso de página (RF-05, RF-06, RF-07, RF-08).
import * as THREE from 'three';
import gsap from 'gsap';
import { FONT_SERIF, PAGE_H, PAGE_W, PALETTE, prefersReducedMotion } from '../config';
import type { Book } from '../types';
import { flatPageMaterial, TurningSheet } from './PageCurl';
import { PageComposer } from './PageComposer';
import type { TextureCache } from './TextureCache';

const COVER_T = 0.014;
const PAGES_T = 0.07;
const PAGES_MIN = 0.008;
const ELEVATION = THREE.MathUtils.degToRad(55); // 35° desde la vertical
const FOV = 32;

export type ViewMode = 'spread' | 'single';
export interface CameraPose {
  pos: THREE.Vector3;
  target: THREE.Vector3;
}

export class BookRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 50);
  readonly target = new THREE.Vector3();
  readonly bookGroup = new THREE.Group();
  readonly modelLayer = new THREE.Group(); // escenas 3D sobre el papel

  private left: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private right: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private sheet = new TurningSheet();
  private stackL: THREE.Mesh;
  private stackR: THREE.Mesh;
  private hinge = new THREE.Group();
  private hingeY = 0;
  private blankTex: THREE.CanvasTexture;
  private figurePlane: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private raycaster = new THREE.Raycaster();

  spread = 0;
  opened = false;
  private opening = false;
  turning = false;
  viewMode: ViewMode = 'spread';
  focusSide: 0 | 1 = 1; // en vista de una página: 0 izquierda, 1 derecha

  constructor(
    canvas: HTMLCanvasElement,
    private book: Book,
    private cache: TextureCache,
    antialias: boolean,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.localClippingEnabled = true; // RF-32
    this.scene.background = new THREE.Color('#2a1d14');

    // Luz cálida lateral fija (sección 3).
    this.scene.add(new THREE.HemisphereLight('#fff6e6', '#6b4a32', 1.4));
    const sun = new THREE.DirectionalLight('#ffe2b8', 1.9);
    sun.position.set(-3, 4.2, 1.6);
    this.scene.add(sun);

    this.scene.add(this.table());
    this.scene.add(this.bookGroup);

    // Tapa trasera y bloques de hojas.
    const coverMat = this.coverMaterials();
    const back = new THREE.Mesh(new THREE.BoxGeometry(PAGE_W + 0.03, COVER_T, PAGE_H + 0.05), coverMat.back);
    back.position.set(PAGE_W / 2 + 0.012, COVER_T / 2, 0);
    this.bookGroup.add(back);

    const edge = this.edgeMaterial();
    const stackGeo = new THREE.BoxGeometry(PAGE_W, 1, PAGE_H);
    this.stackL = new THREE.Mesh(stackGeo, edge);
    this.stackR = new THREE.Mesh(stackGeo, edge);
    this.bookGroup.add(this.stackL, this.stackR);

    // Tapa delantera con bisagra en el lomo.
    const yTop = COVER_T + PAGES_T + COVER_T / 2;
    this.hingeY = (yTop + COVER_T / 2) / 2;
    this.hinge.position.set(0, this.hingeY, 0);
    const front = new THREE.Mesh(new THREE.BoxGeometry(PAGE_W + 0.03, COVER_T, PAGE_H + 0.05), coverMat.front);
    front.position.set(PAGE_W / 2 + 0.012, yTop - this.hingeY, 0);
    this.hinge.add(front);
    this.bookGroup.add(this.hinge);
    // lomo
    const spine = new THREE.Mesh(
      new THREE.CylinderGeometry(PAGES_T / 2 + COVER_T, PAGES_T / 2 + COVER_T, PAGE_H + 0.05, 16, 1, true, -Math.PI / 2, Math.PI),
      new THREE.MeshLambertMaterial({ color: PALETTE.cloth, side: THREE.DoubleSide }),
    );
    spine.rotation.x = Math.PI / 2;
    spine.position.set(0, this.hingeY, 0);
    this.bookGroup.add(spine);

    // Páginas planas visibles.
    const pageGeo = new THREE.PlaneGeometry(PAGE_W, PAGE_H);
    pageGeo.rotateX(-Math.PI / 2);
    this.left = new THREE.Mesh(pageGeo, flatPageMaterial(-1));
    this.right = new THREE.Mesh(pageGeo, flatPageMaterial(1));
    this.left.position.x = -PAGE_W / 2;
    this.right.position.x = PAGE_W / 2;
    this.left.userData.side = 0;
    this.right.userData.side = 1;
    this.bookGroup.add(this.left, this.right, this.sheet.mesh);

    // Plano de la figura (se desvanece cuando el modelo emerge).
    this.figurePlane = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { map: { value: null }, uOpacity: { value: 1 } },
        vertexShader: `varying vec2 vUv; varying float vX; void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vX=w.x; gl_Position=projectionMatrix*viewMatrix*w; }`,
        fragmentShader: `uniform sampler2D map; uniform float uOpacity; varying vec2 vUv; varying float vX;
          void main(){ vec4 c=texture2D(map,vUv); float shade=mix(1.035,0.95,smoothstep(-1.2,1.2,vX));
          gl_FragColor=vec4(c.rgb*shade, c.a*uOpacity);
          #include <colorspace_fragment>
          }`,
      }),
    );
    this.figurePlane.visible = false;
    this.figurePlane.renderOrder = 3;
    this.bookGroup.add(this.figurePlane, this.modelLayer);

    this.blankTex = this.paperTexture();
    this.left.material.uniforms.map.value = this.blankTex;
    this.right.material.uniforms.map.value = this.blankTex;
    this.setClosed();
  }

  get spreads(): number {
    return Math.ceil(this.book.pages.length / 2);
  }
  get pageCount(): number {
    return this.book.pages.length;
  }
  /** Página «enfocada»: en pliego, la derecha si existe. */
  get currentPage(): number {
    return this.viewMode === 'single' ? this.spread * 2 + this.focusSide : this.spread * 2 + 1 < this.pageCount ? this.spread * 2 + 1 : this.spread * 2;
  }

  // ---------- geometría del libro ----------
  private stackHeights(spread: number): [number, number] {
    const f = this.spreads > 1 ? spread / (this.spreads - 1) : 0;
    const usable = PAGES_T - 2 * PAGES_MIN;
    return [PAGES_MIN + usable * f, PAGES_MIN + usable * (1 - f)];
  }
  pageTopY(side: 0 | 1, spread = this.spread): number {
    const [l, r] = this.stackHeights(spread);
    return COVER_T + (side === 0 ? l : r) + 0.0008;
  }
  private applyStacks(spread: number): void {
    const [l, r] = this.stackHeights(spread);
    this.stackL.scale.y = l;
    this.stackL.position.set(-PAGE_W / 2, COVER_T + l / 2, 0);
    this.stackR.scale.y = r;
    this.stackR.position.set(PAGE_W / 2, COVER_T + r / 2, 0);
    this.left.position.y = COVER_T + l + 0.0008;
    this.right.position.y = COVER_T + r + 0.0008;
  }

  private setClosed(): void {
    this.opened = false;
    this.hinge.rotation.z = 0;
    this.stackL.visible = false;
    this.left.visible = false;
    this.stackR.scale.y = PAGES_T;
    this.stackR.position.set(PAGE_W / 2, COVER_T + PAGES_T / 2, 0);
    this.right.position.y = COVER_T + PAGES_T + 0.0008;
  }

  /** Centro (mundo) de la página n y su altura sobre la mesa. */
  pageCenter(n: number): THREE.Vector3 {
    const side = (n % 2) as 0 | 1;
    return new THREE.Vector3(side === 0 ? -PAGE_W / 2 : PAGE_W / 2, this.pageTopY(side), 0);
  }
  /** Convierte coordenadas normalizadas de la página (x→, y↓) a mundo. */
  pagePoint(n: number, nx: number, ny: number): THREE.Vector3 {
    const c = this.pageCenter(n);
    return new THREE.Vector3(c.x - PAGE_W / 2 + nx * PAGE_W, c.y, -PAGE_H / 2 + ny * PAGE_H);
  }

  // ---------- texturas ----------
  private tex(n: number): THREE.Texture {
    return this.cache.get(n)?.texture ?? this.blankTex;
  }
  /** Muestra el pliego `s` sin animación y libera texturas lejanas (RNF-04). */
  showSpread(s: number): void {
    this.spread = THREE.MathUtils.clamp(s, 0, this.spreads - 1);
    this.left.material.uniforms.map.value = this.tex(this.spread * 2);
    this.right.material.uniforms.map.value = this.tex(this.spread * 2 + 1);
    this.applyStacks(this.spread);
    this.keepNeighbors();
  }
  private keepNeighbors(extra: number[] = []): void {
    const keep = new Set<number>(extra);
    for (let k = this.spread - 1; k <= this.spread + 1; k++) {
      keep.add(k * 2);
      keep.add(k * 2 + 1);
    }
    this.cache.prune(keep);
  }
  refreshPage(n: number): void {
    if (n === this.spread * 2) this.left.material.uniforms.map.value = this.tex(n);
    if (n === this.spread * 2 + 1) this.right.material.uniforms.map.value = this.tex(n);
  }

  // ---------- apertura (RF-05) ----------
  async open(): Promise<void> {
    if (this.opened) return;
    this.applyStacks(this.spread);
    const [, r] = this.stackHeights(this.spread);
    // mientras abre, el bloque derecho baja a su grosor del pliego actual
    this.stackL.visible = true;
    this.left.visible = true;
    this.stackR.scale.y = r;
    this.opening = true;
    const dur = prefersReducedMotion() ? 0 : 1.3;
    const tl = gsap.timeline();
    tl.to(this.hinge.rotation, { z: Math.PI, duration: dur, ease: 'power2.inOut' }, 0);
    tl.add(this.moveCamera(this.pose(), dur), 0);
    await tl;
    this.opened = true;
  }

  // ---------- paso de página (RF-07, RF-08) ----------
  /** Gira hasta el pliego `to` (adyacente o salto del índice). */
  async turnTo(to: number, duration = 0.6): Promise<void> {
    to = THREE.MathUtils.clamp(to, 0, this.spreads - 1);
    if (to === this.spread || this.turning) return;
    const dir: 1 | -1 = to > this.spread ? 1 : -1;
    this.prepareTurn(to, dir);
    if (prefersReducedMotion()) duration = 0;
    await gsap.to(this.sheet, {
      t: dir === 1 ? 1 : 0,
      duration,
      ease: 'power2.inOut',
      onUpdate: () => this.updateShadow(),
    });
    this.finishTurn(to);
  }

  private pendingTo = 0;
  private prepareTurn(to: number, dir: 1 | -1): void {
    this.turning = true;
    this.pendingTo = to;
    const s = this.spread;
    if (dir === 1) {
      this.sheet.set(this.tex(s * 2 + 1), this.tex(to * 2), 1, this.pageTopY(1, s), this.pageTopY(0, to));
      this.right.material.uniforms.map.value = this.tex(to * 2 + 1);
      this.sheet.t = 0;
    } else {
      this.sheet.set(this.tex(to * 2 + 1), this.tex(s * 2), -1, this.pageTopY(1, to), this.pageTopY(0, s));
      this.left.material.uniforms.map.value = this.tex(to * 2);
      this.sheet.t = 1;
    }
    this.sheet.mesh.visible = true;
    this.keepNeighbors([to * 2 - 2, to * 2 - 1, to * 2, to * 2 + 1, to * 2 + 2, to * 2 + 3]);
  }
  private updateShadow(): void {
    const lift = Math.sin(Math.PI * this.sheet.t);
    const tip = this.sheet.tipX();
    this.right.material.uniforms.uShadow.value.set(tip, 0.32 * lift, 1);
    this.left.material.uniforms.uShadow.value.set(tip, 0.32 * lift, -1);
  }
  private finishTurn(to: number): void {
    this.sheet.mesh.visible = false;
    this.right.material.uniforms.uShadow.value.set(0, 0, 1);
    this.left.material.uniforms.uShadow.value.set(0, 0, -1);
    this.turning = false;
    this.showSpread(to);
  }

  // Arrastre de la esquina (RF-07).
  private dragDir: 1 | -1 = 1;
  beginDrag(dir: 1 | -1): boolean {
    const to = this.spread + dir;
    if (this.turning || to < 0 || to >= this.spreads) return false;
    this.dragDir = dir;
    this.prepareTurn(to, dir);
    return true;
  }
  /** x del puntero sobre el plano del libro → progreso del giro. */
  dragTo(worldX: number): void {
    const t = THREE.MathUtils.clamp((PAGE_W - worldX) / (2 * PAGE_W), 0.02, 0.98);
    this.sheet.t = t;
    this.updateShadow();
  }
  async endDrag(): Promise<boolean> {
    const commit = this.dragDir === 1 ? this.sheet.t > 0.3 : this.sheet.t < 0.7;
    const end = commit ? (this.dragDir === 1 ? 1 : 0) : this.dragDir === 1 ? 0 : 1;
    await gsap.to(this.sheet, { t: end, duration: 0.35, ease: 'power2.out', onUpdate: () => this.updateShadow() });
    if (commit) this.finishTurn(this.pendingTo);
    else {
      this.sheet.mesh.visible = false;
      this.turning = false;
      this.showSpread(this.spread);
    }
    return commit;
  }

  // ---------- figura (transición figura → 3D) ----------
  showFigurePlane(n: number, img: HTMLImageElement): THREE.ShaderMaterial {
    const [x0, y0, x1, y1] = PageComposer.FIGURE_RECT;
    const c = document.createElement('canvas');
    c.width = 1200;
    c.height = Math.round((1200 * (y1 - y0) * PAGE_H) / ((x1 - x0) * PAGE_W));
    PageComposer.drawFigure(c.getContext('2d')!, img, 0, 0, c.width, c.height);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = this.figurePlane.material;
    (mat.uniforms.map.value as THREE.Texture | null)?.dispose();
    mat.uniforms.map.value = tex;
    mat.uniforms.uOpacity.value = 1;
    const a = this.pagePoint(n, x0, y0);
    const b = this.pagePoint(n, x1, y1);
    this.figurePlane.position.set((a.x + b.x) / 2, a.y + 0.0006, (a.z + b.z) / 2);
    this.figurePlane.scale.set(b.x - a.x, 1, b.z - a.z);
    this.figurePlane.visible = true;
    return mat;
  }
  hideFigurePlane(): void {
    this.figurePlane.visible = false;
    const mat = this.figurePlane.material;
    (mat.uniforms.map.value as THREE.Texture | null)?.dispose();
    mat.uniforms.map.value = null;
  }

  // ---------- cámara ----------
  setViewMode(mode: ViewMode, focusSide?: 0 | 1): void {
    this.viewMode = mode;
    if (focusSide !== undefined) this.focusSide = focusSide;
  }
  pose(): CameraPose {
    const aspect = this.camera.aspect;
    let w: number;
    let cx: number;
    let h = PAGE_H + 0.12;
    if (!this.opened && !this.opening) {
      w = PAGE_W + 0.35;
      cx = PAGE_W / 2;
      h = PAGE_H + 0.3;
    } else if (this.viewMode === 'single') {
      w = PAGE_W + 0.06;
      cx = this.focusSide === 0 ? -PAGE_W / 2 : PAGE_W / 2;
    } else {
      w = 2 * PAGE_W + 0.2;
      cx = 0;
    }
    return this.frame(cx, 0.02, w, h, aspect);
  }
  private frame(cx: number, cz: number, w: number, h: number, aspect: number): CameraPose {
    const vfov = THREE.MathUtils.degToRad(FOV);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
    const projH = h * Math.sin(ELEVATION) + 0.12;
    const d = Math.max(w / 2 / Math.tan(hfov / 2), projH / 2 / Math.tan(vfov / 2)) * 1.02;
    const target = new THREE.Vector3(cx, 0.04, cz);
    const pos = target.clone().add(new THREE.Vector3(0, Math.sin(ELEVATION) * d, Math.cos(ELEVATION) * d));
    return { pos, target };
  }
  moveCamera(p: CameraPose, duration = 0.6): gsap.core.Timeline {
    const tl = gsap.timeline({ onUpdate: () => this.camera.lookAt(this.target) });
    if (prefersReducedMotion()) duration = 0;
    tl.to(this.camera.position, { x: p.pos.x, y: p.pos.y, z: p.pos.z, duration, ease: 'power2.inOut' }, 0);
    tl.to(this.target, { x: p.target.x, y: p.target.y, z: p.target.z, duration, ease: 'power2.inOut' }, 0);
    return tl;
  }
  snapCamera(): void {
    const p = this.pose();
    this.camera.position.copy(p.pos);
    this.target.copy(p.target);
    this.camera.lookAt(this.target);
  }

  resize(w: number, h: number, dpr: number): void {
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ---------- selección ----------
  /** Página y coordenada normalizada bajo el puntero (x→, y↓). */
  pick(ndc: THREE.Vector2): { page: number; x: number; y: number } | null {
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects([this.left, this.right], false);
    const h = hits[0];
    if (!h?.uv) return null;
    const side = h.object.userData.side as 0 | 1;
    const page = this.spread * 2 + side;
    if (page >= this.pageCount) return null;
    return { page, x: h.uv.x, y: 1 - h.uv.y };
  }
  /** Punto del puntero sobre el plano de las hojas (para arrastrar la esquina). */
  pointerOnBook(ndc: THREE.Vector2): THREE.Vector3 | null {
    this.raycaster.setFromCamera(ndc, this.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.pageTopY(1));
    const p = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(plane, p);
  }
  /** Alto en px de pantalla de una página (RNF-05). */
  pageScreenHeight(n: number, viewportH: number): number {
    const a = this.pagePoint(n, 0.5, 0).project(this.camera);
    const b = this.pagePoint(n, 0.5, 1).project(this.camera);
    return (Math.abs(a.y - b.y) / 2) * viewportH;
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  // ---------- materiales de ambiente ----------
  private table(): THREE.Mesh {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 1024;
    const g = c.getContext('2d')!;
    g.fillStyle = PALETTE.table;
    g.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 260; i++) {
      const y = Math.random() * 1024;
      g.strokeStyle = `rgba(${Math.random() < 0.5 ? '30,18,10' : '120,84,52'},${0.08 + Math.random() * 0.12})`;
      g.lineWidth = 1 + Math.random() * 3;
      g.beginPath();
      g.moveTo(0, y);
      for (let x = 0; x <= 1024; x += 64) g.lineTo(x, y + Math.sin(x / 140 + i) * 6 + Math.random() * 2);
      g.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(14, 14).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: tex }));
    m.position.y = -0.001;
    // sombra suave bajo el libro
    const s = document.createElement('canvas');
    s.width = s.height = 256;
    const sg = s.getContext('2d')!;
    const grad = sg.createRadialGradient(128, 128, 20, 128, 128, 128);
    grad.addColorStop(0, 'rgba(0,0,0,0.55)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    sg.fillStyle = grad;
    sg.fillRect(0, 0, 256, 256);
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.9, 2.2).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(s), transparent: true, depthWrite: false }),
    );
    shadow.position.set(0.05, 0.0005, 0.06);
    m.add(shadow);
    return m;
  }

  private edgeMaterial(): THREE.Material {
    const c = document.createElement('canvas');
    c.width = 8;
    c.height = 256;
    const g = c.getContext('2d')!;
    g.fillStyle = '#efe6d2';
    g.fillRect(0, 0, 8, 256);
    for (let y = 0; y < 256; y += 3) {
      g.fillStyle = `rgba(120,100,70,${0.12 + Math.random() * 0.12})`;
      g.fillRect(0, y, 8, 1);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshLambertMaterial({ map: tex });
  }

  private coverMaterials(): { front: THREE.Material[]; back: THREE.Material } {
    const cloth = new THREE.MeshLambertMaterial({ color: PALETTE.cloth });
    const art = document.createElement('canvas');
    art.width = 1024;
    art.height = 1448;
    const g = art.getContext('2d')!;
    g.fillStyle = PALETTE.cloth;
    g.fillRect(0, 0, 1024, 1448);
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = `rgba(255,255,255,${Math.random() * 0.035})`;
      g.fillRect(Math.random() * 1024, Math.random() * 1448, 2, 2);
    }
    g.strokeStyle = '#d9c9a3';
    g.lineWidth = 6;
    g.strokeRect(60, 60, 904, 1328);
    g.lineWidth = 2;
    g.strokeRect(80, 80, 864, 1288);
    g.fillStyle = '#e9dcbc';
    g.textAlign = 'center';
    g.font = `italic 700 92px ${FONT_SERIF}`;
    g.fillText('Cómo funciona', 512, 420);
    g.fillText('un motor', 512, 520);
    g.font = `italic 50px ${FONT_SERIF}`;
    g.fillText('de gasolina, híbrido y eléctrico', 512, 610);
    // emblema: pistón y biela
    g.lineWidth = 5;
    g.strokeRect(452, 760, 120, 110);
    g.beginPath();
    g.moveTo(452, 790);
    g.lineTo(572, 790);
    g.moveTo(512, 840);
    g.lineTo(560, 990);
    g.stroke();
    g.beginPath();
    g.arc(512, 1010, 70, 0, Math.PI * 2);
    g.stroke();
    g.font = `34px ${FONT_SERIF}`;
    g.fillText('Toca la portada para abrir', 512, 1260);
    const tex = new THREE.CanvasTexture(art);
    tex.colorSpace = THREE.SRGBColorSpace;
    const top = new THREE.MeshLambertMaterial({ map: tex });
    const inside = new THREE.MeshLambertMaterial({ color: '#e4dac2' });
    // BoxGeometry: +x, -x, +y, -y, +z, -z
    return { front: [cloth, cloth, top, inside, cloth, cloth], back: cloth };
  }

  private paperTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 16;
    const g = c.getContext('2d')!;
    g.fillStyle = PALETTE.paper;
    g.fillRect(0, 0, 16, 16);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  /** ¿El puntero toca la portada cerrada? */
  hitsCover(ndc: THREE.Vector2): boolean {
    this.raycaster.setFromCamera(ndc, this.camera);
    return this.raycaster.intersectObject(this.hinge, true).length > 0;
  }
}
