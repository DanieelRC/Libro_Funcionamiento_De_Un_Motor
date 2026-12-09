// RNF-04 — Solo se mantienen en GPU las texturas del pliego actual y de sus vecinos.
import * as THREE from 'three';
import type { Book } from '../types';
import { PageComposer, type ComposeState, type Hotspot } from './PageComposer';

interface Entry {
  texture: THREE.CanvasTexture;
  hotspots: Hotspot[];
  bodyPx: number;
}

export class TextureCache {
  private entries = new Map<number, Entry>();
  private states = new Map<number, ComposeState>();
  scale = 1;

  constructor(
    private book: Book,
    private composer: PageComposer,
    private anisotropy: number,
  ) {}

  get(n: number): Entry | null {
    if (n < 0 || n >= this.book.pages.length) return null;
    let e = this.entries.get(n);
    if (!e) {
      e = this.build(n);
      this.entries.set(n, e);
    }
    return e;
  }

  /** Vuelve a componer una página (p. ej. al resaltar una entrada de la leyenda). */
  update(n: number, state: ComposeState): Entry | null {
    this.states.set(n, { ...this.states.get(n), ...state });
    const old = this.entries.get(n);
    if (!old) return this.get(n);
    const page = this.book.pages[n];
    const c = this.composer.compose(page, this.scale, this.states.get(n));
    old.texture.image = c.canvas;
    old.texture.needsUpdate = true;
    old.hotspots = c.hotspots;
    return old;
  }

  /** Libera todo lo que no esté en `keep` (pliego actual ± 1). */
  prune(keep: Set<number>): void {
    for (const [n, e] of this.entries) {
      if (!keep.has(n)) {
        e.texture.dispose();
        this.entries.delete(n);
      }
    }
  }

  setScale(scale: number): void {
    if (scale === this.scale) return;
    this.scale = scale;
    for (const [n, e] of this.entries) {
      const c = this.composer.compose(this.book.pages[n], scale, this.states.get(n));
      e.texture.image = c.canvas;
      e.texture.needsUpdate = true;
    }
  }

  clearState(n: number): void {
    this.states.delete(n);
  }

  size(): number {
    return this.entries.size;
  }

  private build(n: number): Entry {
    const c = this.composer.compose(this.book.pages[n], this.scale, this.states.get(n));
    const texture = new THREE.CanvasTexture(c.canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = this.anisotropy;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    return { texture, hotspots: c.hotspots, bodyPx: c.bodyPx };
  }
}
