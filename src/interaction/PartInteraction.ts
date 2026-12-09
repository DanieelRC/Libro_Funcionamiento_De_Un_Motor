// PartInteraction — raycasting, resaltado pieza ↔ leyenda, ficha, explosionado,
// equivalentes entre motorizaciones y filas de tabla (RF-25 a RF-29, RF-35, RF-38).
import * as THREE from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { BookRenderer } from '../book/BookRenderer';
import { partNumber } from '../book/PageComposer';
import type { TextureCache } from '../book/TextureCache';
import type { PopupController } from '../popup/PopupController';
import type { SceneBase } from '../scenes/SceneBase';
import type { ScenePart } from '../types';
import type { Callouts } from './Callouts';

export interface CardAction {
  label: string;
  onClick(): void;
}
export interface CardView {
  show(part: ScenePart, number: number, equivalent: { name: string; present: boolean } | null, actions?: CardAction[]): void;
  hide(): void;
}

export class PartInteraction {
  hovered: string | null = null;
  selected: string | null = null;
  private equivalentOf: string | null = null;
  private tableRow: number | null = null;
  private ray = new THREE.Raycaster();
  private dragging = false;
  private lastX = 0;
  private lastY = 0;

  constructor(
    private br: BookRenderer,
    private popup: PopupController,
    private callouts: Callouts,
    private cache: TextureCache,
    private controls: OrbitControls,
    private card: CardView,
    private announce: (msg: string) => void,
  ) {}

  private get scene(): SceneBase | null {
    return this.popup.scene;
  }

  attach(scene: SceneBase): void {
    this.hovered = this.selected = this.equivalentOf = null;
    this.tableRow = null;
    this.callouts.set(
      scene,
      (id) => partNumber(scene.parts.get(id)!.def, scene.mode),
      (id) => this.select(id),
      (id) => this.hover(id),
    );
  }
  detach(): void {
    this.callouts.clear();
    this.card.hide();
    this.hovered = this.selected = null;
  }

  /** Parte bajo el puntero. */
  pickPart(ndc: THREE.Vector2): string | null {
    const s = this.scene;
    if (!s || this.popup.busy) return null;
    this.ray.setFromCamera(ndc, this.br.camera);
    const hit = this.ray.intersectObjects(s.pickables(), false)[0];
    return (hit?.object.userData.partId as string) ?? null;
  }

  hover(id: string | null): void {
    if (id === this.hovered) return;
    const s = this.scene;
    if (!s) return;
    if (this.hovered && this.hovered !== this.selected && this.hovered !== this.equivalentOf) s.highlight(this.hovered, false);
    this.hovered = id;
    if (id) s.highlight(id, true);
    this.syncLegend();
  }

  select(id: string | null): void {
    const s = this.scene;
    if (!s) return;
    if (this.selected && this.selected !== id) s.highlight(this.selected, false);
    if (this.equivalentOf) {
      s.highlight(this.equivalentOf, false);
      s.ghost(this.equivalentOf, false);
      this.equivalentOf = null;
    }
    this.callouts.setLink(null);
    this.selected = id;
    if (!id) {
      this.card.hide();
      this.syncLegend();
      return;
    }
    s.highlight(id, true);
    s.onPartActivate(id);
    const part = s.parts.get(id)!;
    // RF-35 — equivalente: resaltado si está presente; contorno discontinuo si no.
    let eqInfo: { name: string; present: boolean } | null = null;
    const eq = part.def.equivalent ? s.parts.get(part.def.equivalent) : undefined;
    if (eq) {
      this.equivalentOf = eq.id;
      if (s.isPresent(eq.id)) s.highlight(eq.id, true);
      else s.ghost(eq.id, true);
      this.callouts.setLink(id, eq.id, `equivale a: ${eq.def.name.toLowerCase()}`);
      eqInfo = { name: eq.def.name, present: s.isPresent(eq.id) };
    }
    this.card.show(part.def, partNumber(part.def, s.mode), eqInfo, this.actionsFor(id));
    this.announce(`${part.def.name}. ${part.def.card}`);
    this.syncLegend();
  }

  /** RF-39 — salto a la página de la pieza en el motor de 1908. */
  onSee1908: (section: string) => void = () => {};

  private actionsFor(id: string): CardAction[] {
    const s = this.scene!;
    const def = s.parts.get(id)!.def;
    const out: CardAction[] = [];
    // RF-31 — quitar la pieza deja su contorno discontinuo y cambia la animación
    if (def.removable) {
      const removed = s.isRemoved(id);
      out.push({
        label: removed ? 'Volver a ponerla' : 'Quitar la pieza',
        onClick: () => {
          s.setRemoved(id, !removed);
          this.announce(removed ? `${def.name}: de vuelta en su lugar.` : `${def.name} retirada: queda su contorno discontinuo.`);
          this.select(id); // la ficha sigue abierta para poder volver a ponerla
        },
      });
    }
    if (def.see1908) out.push({ label: 'Ver en el motor de 1908', onClick: () => this.onSee1908(def.see1908!) });
    return out;
  }

  /** Toque en una entrada de la leyenda impresa (RF-26). */
  legendTap(id: string): void {
    if (!this.scene?.isPresent(id)) return;
    this.select(this.selected === id ? null : id);
  }

  /** RF-38 — fila de la tabla de la página izquierda → piezas. */
  tableTap(row: number): void {
    const s = this.scene;
    if (!s) return;
    const ids = s.def.tableRows?.[String(row)] ?? [];
    for (const p of s.parts.values()) if (p.id !== this.selected) s.highlight(p.id, false);
    const same = this.tableRow === row;
    this.tableRow = same ? null : row;
    if (!same) for (const id of ids) if (s.isPresent(id)) s.highlight(id, true);
    this.callouts.setHighlight(same ? null : ids.find((i) => s.isPresent(i)) ?? null);
    const tablePage = this.popup.page - 1;
    this.cache.update(tablePage, { tableHighlight: this.tableRow });
    this.br.refreshPage(tablePage);
    const names = ids.map((i) => s.parts.get(i)?.def.name).filter(Boolean);
    if (!same && names.length) this.announce(`Resaltado: ${names.join(', ')}`);
  }

  setExplode(a: number): void {
    this.scene?.setExplode(a);
  }

  setMode(mode: string): void {
    const s = this.scene;
    if (!s) return;
    this.select(null);
    s.setMode(mode);
    this.callouts.renumber((id) => partNumber(s.parts.get(id)!.def, s.mode));
    this.cache.update(this.popup.page, { sceneMode: mode });
    this.br.refreshPage(this.popup.page);
    const label = s.def.modes.find((m) => m.id === mode)?.label ?? mode;
    this.announce(`Modo: ${label}. ${s.def.description}`);
  }

  // ---------- puntero sobre el modelo ----------
  pointerDown(ndc: THREE.Vector2, x: number, y: number): boolean {
    const id = this.pickPart(ndc);
    const s = this.scene;
    if (s && id && id === s.dragPart) {
      this.dragging = true;
      this.controls.enabled = false;
      this.lastX = x;
      this.lastY = y;
      return true;
    }
    return false;
  }
  pointerMove(ndc: THREE.Vector2, x: number, y: number, mouse: boolean): void {
    if (this.dragging) {
      this.scene?.onDrag(x - this.lastX, y - this.lastY);
      this.lastX = x;
      this.lastY = y;
      return;
    }
    if (mouse) this.hover(this.pickPart(ndc));
  }
  pointerUp(): boolean {
    if (!this.dragging) return false;
    this.dragging = false;
    this.controls.enabled = true;
    return true;
  }
  /** Toque corto: selecciona la pieza; devuelve true si tocó una. */
  tap(ndc: THREE.Vector2): boolean {
    const id = this.pickPart(ndc);
    if (!id) return false;
    this.select(this.selected === id ? null : id);
    return true;
  }

  private syncLegend(): void {
    const id = this.selected ?? this.hovered;
    this.callouts.setHighlight(id);
    if (this.popup.page >= 0) {
      this.cache.update(this.popup.page, { legendHighlight: id });
      this.br.refreshPage(this.popup.page);
    }
  }
}
