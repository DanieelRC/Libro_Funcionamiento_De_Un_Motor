// PopupController — levanta el modelo desde la figura impresa y lo pliega antes de girar la hoja
// (RF-21, RF-22, RF-23); mueve la cámara y limita la órbita (RF-24).
import * as THREE from 'three';
import gsap from 'gsap';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { prefersReducedMotion } from '../config';
import type { BookRenderer, CameraPose } from '../book/BookRenderer';
import { PageComposer } from '../book/PageComposer';
import type { TextureCache } from '../book/TextureCache';
import type { SceneBase } from '../scenes/SceneBase';
import type { SceneRegistry } from '../scenes/SceneRegistry';
import type { Book } from '../types';

export interface PopupOptions {
  dpr: () => number;
  edges: () => boolean;
  narrow: () => boolean;
}

export class PopupController {
  scene: SceneBase | null = null;
  page = -1;
  busy = false;
  private scenePose: CameraPose | null = null;
  onOpened: (s: SceneBase) => void = () => {};
  onClosed: () => void = () => {};

  constructor(
    private br: BookRenderer,
    private registry: SceneRegistry,
    private composer: PageComposer,
    private cache: TextureCache,
    private controls: OrbitControls,
    private book: Book,
    private opts: PopupOptions,
  ) {}

  get isOpen(): boolean {
    return !!this.scene;
  }

  async open(page: number): Promise<void> {
    const p = this.book.pages[page];
    if (this.busy || this.scene || !p?.scene || !this.registry.has(p.scene)) return;
    this.busy = true;
    const reduced = prefersReducedMotion();
    const scene = this.registry.create(p.scene, {
      book: this.book,
      narrow: this.opts.narrow(),
      dpr: this.opts.dpr(),
      edges: this.opts.edges(),
    });
    this.scene = scene;
    this.page = page;

    // Mismo punto del papel que la figura impresa.
    const [x0, y0, x1, y1] = PageComposer.FIGURE_RECT;
    const at = this.br.pagePoint(page, (x0 + x1) / 2, (y0 + y1) / 2 + 0.05);
    scene.root.position.copy(at);
    scene.root.scale.setScalar(scene.fitScale);
    this.br.modelLayer.add(scene.root);

    // Figura: plano encima → se borra de la textura → se desvanece.
    const img = this.composer.figure(p.scene);
    const figMat = img ? this.br.showFigurePlane(page, img) : null;
    this.cache.update(page, { hideFigure: true, sceneMode: scene.mode });
    this.br.refreshPage(page);

    // Encuadre a partir del tamaño real del modelo (sin la sombra de contacto); el modelo
    // queda en la mitad superior para que el panel de controles no lo tape.
    scene.root.updateMatrixWorld(true);
    const box = new THREE.Box3();
    scene.model.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && !o.userData.noInk) box.expandByObject(o, false);
    });
    this.scenePose = this.poseFor(box);
    const tl = gsap.timeline();
    const parts = [...scene.parts.values()].sort((a, b) => a.def.n - b.def.n);
    if (reduced) {
      // RNF-07: fundido sin movimiento
      if (figMat) tl.to(figMat.uniforms.uOpacity, { value: 0, duration: 0.3 });
      tl.add(this.br.moveCamera(this.scenePose, 0), 0);
    } else {
      scene.root.rotation.x = -Math.PI / 2;
      scene.root.scale.setScalar(scene.fitScale * 0.35);
      for (const part of parts) part.wrapper.scale.setScalar(0.001);
      if (figMat) tl.to(figMat.uniforms.uOpacity, { value: 0, duration: 0.6, ease: 'power1.in' }, 0);
      tl.to(scene.root.rotation, { x: 0, duration: 1.0, ease: 'back.out(1.3)' }, 0.05);
      tl.to(scene.root.scale, { x: scene.fitScale, y: scene.fitScale, z: scene.fitScale, duration: 0.9, ease: 'power3.out' }, 0.05);
      parts.forEach((part, i) => {
        tl.to(part.wrapper.scale, { x: 1, y: 1, z: 1, duration: 0.45, ease: 'back.out(2)' }, 0.25 + i * 0.07);
      });
      tl.add(this.br.moveCamera(this.scenePose, 1.0), 0);
    }
    await tl;
    this.br.hideFigurePlane();
    this.enableOrbit(this.scenePose.target);
    this.busy = false;
    this.onOpened(scene);
  }

  /** Pliega el modelo de vuelta al papel (siempre antes de girar la hoja). */
  async close(): Promise<void> {
    const scene = this.scene;
    if (!scene || this.busy) return;
    this.busy = true;
    const reduced = prefersReducedMotion();
    this.controls.enabled = false;
    this.br.target.copy(this.controls.target);
    const page = this.page;
    const img = this.composer.figure(scene.def.id);
    const figMat = img ? this.br.showFigurePlane(page, img) : null;
    if (figMat) figMat.uniforms.uOpacity.value = 0;
    const tl = gsap.timeline();
    const d = reduced ? 0 : 0.6;
    tl.add(this.br.moveCamera(this.br.pose(), reduced ? 0 : 0.7), 0);
    if (figMat) tl.to(figMat.uniforms.uOpacity, { value: 1, duration: Math.max(d, 0.2) }, reduced ? 0 : 0.2);
    if (!reduced) {
      tl.to(scene.root.rotation, { x: -Math.PI / 2, duration: d, ease: 'power2.in' }, 0);
      tl.to(scene.root.scale, { x: 0.3, y: 0.3, z: 0.3, duration: d, ease: 'power2.in' }, 0);
    }
    await tl;
    this.cache.update(page, { hideFigure: false, legendHighlight: null });
    this.br.refreshPage(page);
    this.br.hideFigurePlane();
    scene.dispose(); // RNF-04: nada de la escena queda en GPU
    this.scene = null;
    this.page = -1;
    this.busy = false;
    this.onClosed();
  }

  /** RF-24 — «Volver a la vista del libro» con el modelo levantado. */
  resetView(): void {
    if (!this.scene) return;
    this.controls.enabled = false;
    this.br.target.copy(this.controls.target);
    const pose = this.br.pose();
    void this.br.moveCamera(pose, 0.7).then(() => {
      this.controls.target.copy(pose.target);
      this.controls.enabled = true;
      this.controls.update();
    });
  }
  /** Regresa a la vista de cerca del modelo. */
  focusModel(): void {
    if (!this.scene || !this.scenePose) return;
    this.controls.enabled = false;
    this.br.target.copy(this.controls.target);
    const pose = this.scenePose;
    void this.br.moveCamera(pose, 0.7).then(() => this.enableOrbit(pose.target));
  }

  private poseFor(box: THREE.Box3): CameraPose {
    const cam = this.br.camera;
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const vfov = THREE.MathUtils.degToRad(cam.fov);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * cam.aspect);
    const el = THREE.MathUtils.degToRad(30);
    const w = Math.max(size.x, size.z * 0.7) * 1.3;
    const h = ((size.y * Math.cos(el) + size.z * Math.sin(el)) * 1.25) / 0.6;
    const d = Math.max(w / 2 / Math.tan(hfov / 2), h / 2 / Math.tan(vfov / 2));
    const viewH = 2 * d * Math.tan(vfov / 2);
    const up = new THREE.Vector3(0, Math.cos(el), -Math.sin(el));
    const target = center.clone().addScaledVector(up, -viewH * 0.17);
    const pos = target.clone().add(new THREE.Vector3(0, Math.sin(el) * d, Math.cos(el) * d));
    return { pos, target };
  }

  private enableOrbit(target: THREE.Vector3): void {
    const c = this.controls;
    const d = this.br.camera.position.distanceTo(target);
    const bookD = this.br.pose().pos.distanceTo(this.br.pose().target);
    c.target.copy(target);
    c.minAzimuthAngle = THREE.MathUtils.degToRad(-60);
    c.maxAzimuthAngle = THREE.MathUtils.degToRad(60);
    c.minPolarAngle = THREE.MathUtils.degToRad(15);
    c.maxPolarAngle = THREE.MathUtils.degToRad(75);
    c.minDistance = d * 0.5;
    c.maxDistance = Math.max(d * 1.6, bookD * 1.05);
    c.enablePan = false;
    c.enableDamping = true;
    c.enabled = true;
    c.update();
  }
}
