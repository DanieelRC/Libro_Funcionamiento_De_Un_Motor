// Base de toda escena 3D: piezas con ID estable, explosionado, modos, flujos y liberación.
// Cada pieza es un Object3D con nombre = ID del JSON, para que leyenda, raycasting y
// scenes.json hablen del mismo objeto; el cuerpo puede sustituirse por un glTF (ver parts/gltf.ts).
import * as THREE from 'three';
import gsap from 'gsap';
import type { Book, SceneDef, ScenePart } from '../types';
import { BLUE, INK, InkKit } from '../render/InkMaterial';
import { FlowParticles, FLOW_COLORS } from '../flow/FlowParticles';

export interface SceneContext {
  def: SceneDef;
  book: Book;
  narrow: boolean;
  dpr: number;
  edges: boolean;
}

export interface PartHandle {
  id: string;
  def: ScenePart;
  /** Lleva el desplazamiento de la vista explosionada. */
  wrapper: THREE.Group;
  /** Contenido de la pieza (lo anima la escena). */
  body: THREE.Group;
  anchor: THREE.Object3D;
  outline: THREE.ShaderMaterial;
  present: boolean;
}

export interface ExtraSwitch {
  label: string;
  options: { id: string; label: string }[];
  value: string;
  onChange(id: string): void;
}

export abstract class SceneBase {
  readonly root = new THREE.Group();
  /** Contenido que se pliega con el pop-up (todo menos flujos y fantasmas). */
  readonly model = new THREE.Group();
  readonly parts = new Map<string, PartHandle>();
  readonly kit: InkKit;
  readonly flows: FlowParticles;
  readonly def: SceneDef;
  mode: string;
  explode = 0;
  time = 0;
  /** Escala con la que se coloca sobre la página. */
  fitScale = 0.85;
  extraSwitch?: ExtraSwitch;
  /** Pieza que se puede girar arrastrando (M-02: la leva). */
  dragPart?: string;
  protected decorOutline: THREE.ShaderMaterial;
  private ghosts = new Map<string, THREE.Group>();

  constructor(protected ctx: SceneContext) {
    this.def = ctx.def;
    this.kit = new InkKit(ctx.dpr, ctx.edges);
    this.flows = new FlowParticles(900, ctx.dpr);
    this.decorOutline = this.kit.outlineMaterial();
    this.mode = this.def.modes.find((m) => m.default)?.id ?? this.def.modes[0]?.id ?? '';
    this.root.name = this.def.id;
    this.root.add(this.model, this.flows.points);
  }

  /** Construye geometría, piezas y flujos. */
  abstract build(): void;
  /** Animación por cuadro. */
  protected abstract animate(dt: number): void;
  /** Cambios propios de cada modo. */
  protected onMode(_mode: string, _animate: boolean): void {}
  /** Intensidad 0–1 de un flujo en este instante (además del filtro por modo). */
  protected flowGate(_flowId: string): number {
    return 1;
  }
  /** Toque sobre una pieza (además de seleccionarla). */
  onPartActivate(_id: string): void {}
  /** Texto adicional junto al número de la llamada (C-02: porcentaje). */
  calloutExtra(_id: string): string | null {
    return null;
  }
  onDrag(_dx: number, _dy: number): void {}

  // ---------- construcción ----------
  protected addPart(id: string, body: THREE.Group, anchor?: THREE.Vector3): PartHandle {
    const def = this.def.parts.find((p) => p.id === id);
    if (!def) throw new Error(`${this.def.id}: la pieza «${id}» no está en scenes.json`);
    const wrapper = new THREE.Group();
    wrapper.name = id;
    body.name = `${id}:body`;
    wrapper.add(body);
    const a = new THREE.Object3D();
    a.position.copy(anchor ?? new THREE.Vector3());
    body.add(a);
    const outline = this.kit.outlineMaterial();
    this.kit.inkify(body, outline);
    body.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && !o.userData.noInk) o.userData.partId = id;
    });
    this.model.add(wrapper);
    const h: PartHandle = { id, def, wrapper, body, anchor: a, outline, present: true };
    this.parts.set(id, h);
    return h;
  }

  /** Pieza no numerada (bloque, base, ejes de apoyo): solo tinta. */
  protected addDecor(obj: THREE.Object3D): void {
    this.kit.inkify(obj, this.decorOutline);
    this.model.add(obj);
  }

  protected mesh(geo: THREE.BufferGeometry, color = '#ffffff'): THREE.Mesh {
    return new THREE.Mesh(this.kit.disposer.track(geo), this.kit.toon(color));
  }

  /** Flujos declarados en scenes.json, opcionalmente transformados. */
  protected addFlowsFromDef(transform?: (id: string) => THREE.Matrix4 | null): void {
    for (const f of this.def.flows) {
      const curve = FlowParticles.curveOf(f);
      const m = transform?.(f.id);
      if (m) curve.points.forEach((p) => p.applyMatrix4(m));
      this.flows.add({
        id: f.id,
        curve,
        color: FLOW_COLORS[f.color],
        phases: FlowParticles.evenPhases(f.count ?? 24),
        speed: f.speed ?? 0.4,
      });
    }
  }

  // ---------- estado ----------
  setMode(mode: string, animate = true): void {
    if (!this.def.modes.some((m) => m.id === mode)) return;
    this.mode = mode;
    this.onMode(mode, animate);
  }

  setExplode(a: number): void {
    this.explode = a;
    for (const p of this.parts.values()) {
      const [x, y, z] = p.def.explode;
      p.wrapper.position.set(x * a, y * a, z * a);
    }
  }

  /** Muestra u oculta una pieza levantándola o plegándola hacia el papel (RF-34). */
  setPresence(id: string, present: boolean, animate: boolean, delay = 0): void {
    const p = this.parts.get(id);
    if (!p || p.present === present) return;
    p.present = present;
    const base: THREE.Vector3 = p.body.userData.baseScale ?? new THREE.Vector3(1, 1, 1);
    gsap.killTweensOf(p.body.scale);
    if (!animate) {
      p.wrapper.visible = present;
      p.body.scale.copy(base);
      return;
    }
    if (present) {
      p.wrapper.visible = true;
      p.body.scale.set(base.x, base.y * 0.001, base.z);
      gsap.to(p.body.scale, { y: base.y, duration: 0.55, delay, ease: 'back.out(1.6)' });
    } else {
      gsap.to(p.body.scale, {
        y: base.y * 0.001,
        duration: 0.4,
        delay,
        ease: 'power2.in',
        onComplete: () => {
          p.wrapper.visible = false;
          p.body.scale.copy(p.body.userData.baseScale ?? base);
        },
      });
    }
  }

  isPresent(id: string): boolean {
    return this.parts.get(id)?.present ?? false;
  }

  highlight(id: string, on: boolean): void {
    const p = this.parts.get(id);
    if (!p) return;
    p.outline.uniforms.uColor.value.copy(on ? BLUE : INK);
    p.outline.uniforms.uThick.value = on ? 0.0032 : 0.0016;
  }

  // ---------- RF-31: piezas retirables ----------
  readonly removed = new Set<string>();
  isRemoved(id: string): boolean {
    return this.removed.has(id);
  }
  /** Quita o vuelve a poner una pieza: queda su contorno discontinuo y la escena reacciona. */
  setRemoved(id: string, removed: boolean): void {
    const p = this.parts.get(id);
    if (!p?.def.removable || this.removed.has(id) === removed) return;
    if (removed) {
      this.ghost(id, true, false);
      this.removed.add(id);
      this.setPresence(id, false, true);
    } else {
      this.removed.delete(id);
      this.ghost(id, false);
      this.setPresence(id, true, true);
    }
    this.onRemoved(id, removed);
  }
  protected onRemoved(_id: string, _removed: boolean): void {}

  // ---------- RF-32: vista de corte ----------
  cut = false;
  private clipPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);
  private caps: THREE.Mesh[] = [];
  setCut(on: boolean): void {
    if (on === this.cut) return;
    this.cut = on;
    this.root.updateMatrixWorld(true);
    const box = new THREE.Box3();
    this.model.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && !o.userData.noInk && !o.userData.base) box.expandByObject(o, false);
    });
    // Se quita la mitad delantera (z mayor que el centro del modelo).
    this.clipPlane.constant = box.getCenter(new THREE.Vector3()).z;
    const planes = on ? [this.clipPlane] : null;
    const mats = new Set<THREE.Material>();
    const meshes: THREE.Mesh[] = [];
    this.model.traverse((o) => {
      const m = o as THREE.Mesh | THREE.LineSegments;
      if (!m.material || o.userData.cap) return;
      if ((o as THREE.Mesh).isMesh && !o.userData.noInk) meshes.push(o as THREE.Mesh);
      if (o.userData.base || (o as THREE.Mesh).isMesh && o.userData.noInk && !o.userData.hull) return;
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) mats.add(mat);
    });
    for (const mat of mats) {
      mat.clippingPlanes = planes;
      mat.needsUpdate = true;
    }
    for (const c of this.caps) c.removeFromParent();
    this.caps = [];
    if (on) {
      const cap = this.kit.cap();
      cap.clippingPlanes = planes;
      cap.needsUpdate = true;
      for (const m of meshes) {
        const c = new THREE.Mesh(m.geometry, cap);
        c.userData.cap = true;
        c.userData.noInk = true;
        c.raycast = () => {};
        m.add(c);
        this.caps.push(c);
      }
    }
  }

  /** Contorno discontinuo de una pieza: azul para el equivalente, tinta para la pieza retirada. */
  ghost(id: string, on: boolean, blue = true): void {
    const old = this.ghosts.get(id);
    if (old) {
      this.root.remove(old);
      this.ghosts.delete(id);
    }
    const p = this.parts.get(id);
    if (!on || !p) return;
    this.root.updateMatrixWorld(true);
    const g = this.kit.dashed(p.body, blue);
    const m = new THREE.Matrix4().copy(this.root.matrixWorld).invert().multiply(p.body.matrixWorld);
    g.applyMatrix4(m);
    this.root.add(g);
    this.ghosts.set(id, g);
  }

  /** Punto de anclaje de la llamada en coordenadas de mundo. */
  anchorWorld(id: string, out = new THREE.Vector3()): THREE.Vector3 {
    const p = this.parts.get(id);
    return p ? p.anchor.getWorldPosition(out) : out;
  }

  pickables(): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    this.model.traverseVisible((o) => {
      if (o.userData.partId) out.push(o);
    });
    return out;
  }

  update(dt: number, reducedMotion: boolean): void {
    if (!reducedMotion) this.time += dt;
    this.animate(reducedMotion ? 0 : dt);
    for (const f of this.def.flows) {
      const on = f.modes.includes(this.mode) ? this.flowGate(f.id) : 0;
      this.flows.setActive(f.id, on);
    }
    this.extraFlows();
    this.flows.paused = reducedMotion; // RNF-07: las partículas se detienen
    this.flows.update(reducedMotion ? 0 : dt);
  }
  /** Flujos creados en código (C-02). */
  protected extraFlows(): void {}

  dispose(): void {
    for (const g of this.ghosts.values()) this.root.remove(g);
    this.ghosts.clear();
    gsap.killTweensOf(this.root);
    this.model.traverse((o) => {
      gsap.killTweensOf(o.scale);
      gsap.killTweensOf(o.position);
      gsap.killTweensOf(o.rotation);
    });
    this.root.removeFromParent();
    this.kit.disposer.trackObject(this.root);
    this.kit.dispose();
    this.flows.dispose();
  }
}
