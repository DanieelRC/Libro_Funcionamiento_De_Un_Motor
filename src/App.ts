// App — orquesta lector, escenas, interacción, UI, enlace profundo y almacenamiento.
import * as THREE from 'three';
import gsap from 'gsap';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CANVAS_H, isNarrow, prefersReducedMotion, QUALITY, type Settings } from './config';
import type { Book, CarData, GlossaryEntry, SceneDef } from './types';
import { Explorer } from './explorer/Explorer';
import { BookRenderer } from './book/BookRenderer';
import { PageComposer, partNumber } from './book/PageComposer';
import { TextureCache } from './book/TextureCache';
import { SceneRegistry } from './scenes/SceneRegistry';
import { PopupController } from './popup/PopupController';
import { Callouts } from './interaction/Callouts';
import { PartInteraction } from './interaction/PartInteraction';
import { Toolbar } from './ui/Toolbar';
import { Toc } from './ui/Toc';
import { SettingsPanel } from './ui/Settings';
import { ReaderMode } from './ui/ReaderMode';
import { Router } from './router/Router';
import { Storage } from './router/Storage';

export interface AppData {
  book: Book;
  scenes: SceneDef[];
  glossary: GlossaryEntry[];
  figures: Map<string, HTMLImageElement>;
  car: CarData | null;
}

export class App {
  readonly br: BookRenderer;
  readonly cache: TextureCache;
  readonly popup: PopupController;
  readonly interaction: PartInteraction;
  readonly ui: Toolbar;
  private composer: PageComposer;
  private registry: SceneRegistry;
  private controls: OrbitControls;
  private callouts: Callouts;
  private toc: Toc;
  private settingsPanel: SettingsPanel;
  private reader: ReaderMode;
  private canvas: HTMLCanvasElement;
  private clock = new THREE.Clock();
  private cursor = 1; // página que se refleja en #p=
  private busy = false;
  private queued: (() => Promise<void>) | null = null;
  private sceneDefs: Map<string, SceneDef>;
  /** Escena cuyo pop-up automático ya ocurrió en este pliego (para no repetirlo al plegarla a mano). */
  private autoDone = -1;

  constructor(
    root: HTMLElement,
    private data: AppData,
    public settings: Settings,
  ) {
    this.canvas = root.querySelector('#gl') as HTMLCanvasElement;
    this.sceneDefs = new Map(data.scenes.map((s) => [s.id, s]));
    this.registry = new SceneRegistry(data.scenes);
    this.composer = new PageComposer(data.book, this.sceneDefs);
    this.composer.setGlossary(data.glossary);
    for (const [id, img] of data.figures) this.composer.setFigure(id, img);
    const q = QUALITY[settings.quality];
    this.cache = new TextureCache(data.book, this.composer, 8);
    this.cache.scale = q.texScale;
    this.br = new BookRenderer(this.canvas, data.book, this.cache, settings.quality !== 'low');
    this.controls = new OrbitControls(this.br.camera, this.canvas);
    this.controls.enabled = false;

    this.ui = new Toolbar(root, {
      prev: () => this.prev(),
      next: () => this.next(),
      toc: () => this.toc.open(),
      reader: () => this.openReader(),
      settings: () => this.settingsPanel.open(),
      open3d: () => void this.openScene(),
      fold: () => void this.run(() => this.popup.close()),
      bookView: () => this.popup.resetView(),
      closeUp: () => this.popup.focusModel(),
      explode: (a) => this.interaction.setExplode(a),
      mode: (id) => this.interaction.setMode(id),
      cut: (on) => this.popup.scene?.setCut(on),
      play: () => void this.tour(),
      fullscreen: () => this.toggleFullscreen(),
      openBook: () => void this.openBook(),
      explore: () => void this.explorer?.enter(),
      toCar: () => {
        const id = this.popup.scene ? this.data.car?.fromScene[this.popup.scene.def.id] : undefined;
        void this.explorer?.enter(id);
      },
      continueAt: () => void this.openBook(Storage.lastPage() ?? 1),
    });
    this.callouts = new Callouts(root);
    root.insertBefore(this.callouts.el, root.querySelector('.topbar'));
    this.popup = new PopupController(this.br, this.registry, this.composer, this.cache, this.controls, data.book, {
      dpr: () => this.dpr(),
      edges: () => QUALITY[this.settings.quality].edges,
      narrow: () => isNarrow(),
    });
    this.interaction = new PartInteraction(this.br, this.popup, this.callouts, this.cache, this.controls, this.ui, (m) =>
      this.ui.announce(m),
    );
    this.interaction.onSee1908 = (section) => void this.goSection(section);
    this.popup.onOpened = (s) => {
      this.interaction.attach(s);
      this.ui.showScenePanel(s.def.instruction, s.def.modes, s.mode, 'Modo', s.extraSwitch, s.def.id);
      this.ui.announce(`Escena ${s.def.id}: ${s.def.title}. ${s.def.description}`);
      this.ui.setLegibilityHint(false);
    };
    this.popup.onClosed = () => {
      this.touring = false;
      this.interaction.detach();
      this.ui.hideScenePanel();
      this.refreshSceneMarker();
      this.checkLegibility();
    };
    this.toc = new Toc(root, data.book, this.sceneDefs, data.glossary, (p) => void this.goPage(p));
    this.settingsPanel = new SettingsPanel(root, settings, (s) => this.applySettings(s));
    this.reader = new ReaderMode(root, {
      book: data.book,
      scenes: this.sceneDefs,
      glossary: data.glossary,
      fontPx: settings.readerFont,
      onFont: (px) => {
        this.settings.readerFont = px;
        Storage.saveSettings(this.settings);
      },
      onClose: () => this.canvas.focus(),
    });

    // Explorador del coche (propuesta fuera del documento original)
    if (data.car) {
      this.explorer = new Explorer({
        br: this.br,
        controls: this.controls,
        root,
        car: data.car,
        book: data.book,
        dpr: () => this.dpr(),
        edges: () => QUALITY[this.settings.quality].edges,
        narrow: () => isNarrow(),
        beforeEnter: async () => {
          this.stopTour();
          if (this.popup.isOpen) await this.run(() => this.popup.close());
          this.ui.hideStart();
          this.ui.hideGloss();
        },
        afterExit: (section) => {
          if (section) void this.goSection(section);
          else if (this.br.opened) Router.write(this.cursor);
          else {
            history.replaceState(null, '', location.pathname + location.search);
            this.ui.showStart(Storage.lastPage());
          }
          this.canvas.focus();
        },
        setHash: (h) => {
          try {
            history.replaceState(null, '', location.pathname + location.search + h);
          } catch {
            /* sin historial */
          }
        },
      });
      this.ui.setCarAvailable(true, data.car.fromScene);
    }

    this.bindEvents();
    this.resize();
    this.br.showSpread(0);
    this.br.snapCamera();
    gsap.globalTimeline.timeScale(settings.speed);
    this.br.renderer.setAnimationLoop(() => this.frame());
  }

  // ---------- arranque ----------
  start(): void {
    const ex = Router.readExplore();
    if (ex !== null && this.explorer) {
      void this.explorer.enter(ex || null);
      return;
    }
    const deep = Router.read();
    if (deep !== null) {
      // RF-11 — el enlace profundo abre el libro directo en esa página.
      void this.openBook(deep);
      return;
    }
    this.ui.showStart(Storage.lastPage());
    this.updatePosition();
  }

  openBook(page = 1): Promise<void> {
    return this.run(() => this.doOpen(page));
  }
  private async doOpen(page: number): Promise<void> {
    if (this.br.opened) return this.toPage(page);
    this.ui.hideStart();
    const p = THREE.MathUtils.clamp(page, 0, this.data.book.pages.length - 1);
    this.cursor = p;
    this.br.setViewMode(isNarrow() ? 'single' : 'spread', (p % 2) as 0 | 1);
    this.br.showSpread(Math.floor(p / 2));
    await this.br.open();
    this.afterArrive();
    this.canvas.focus();
  }

  // ---------- navegación ----------
  /** Serializa acciones de navegación: la última pedida durante una animación se ejecuta al terminar. */
  private async run(fn: () => Promise<void>): Promise<void> {
    if (this.busy) {
      this.queued = fn;
      return;
    }
    this.busy = true;
    try {
      await fn();
    } finally {
      this.busy = false;
    }
    const q = this.queued;
    this.queued = null;
    if (q) await this.run(q);
  }

  next(): void {
    void this.run(async () => {
      if (!this.br.opened) return this.doOpen(1);
      if (this.br.viewMode === 'single' && this.br.focusSide === 0 && this.br.spread * 2 + 1 < this.data.book.pages.length)
        return this.toPage(this.br.spread * 2 + 1);
      return this.toPage((this.br.spread + 1) * 2 + (this.br.viewMode === 'single' ? 0 : 1));
    });
  }
  prev(): void {
    void this.run(async () => {
      if (!this.br.opened) return;
      if (this.br.viewMode === 'single' && this.br.focusSide === 1) return this.toPage(this.br.spread * 2);
      return this.toPage((this.br.spread - 1) * 2 + (this.br.viewMode === 'single' ? 1 : 0));
    });
  }
  goPage(n: number): Promise<void> {
    return this.run(() => (this.br.opened ? this.toPage(n) : this.doOpen(n)));
  }

  private async toPage(n: number): Promise<void> {
    const total = this.data.book.pages.length;
    if (n < 0 || n >= total) return;
    const spread = Math.floor(n / 2);
    if (this.popup.isOpen) await this.popup.close(); // RF-23: se pliega antes de girar
    this.interaction.detach();
    this.ui.hideGloss();
    const side = (n % 2) as 0 | 1;
    if (spread !== this.br.spread) {
      const jump = Math.abs(spread - this.br.spread) > 1;
      await this.br.turnTo(spread, jump ? 0.75 : 0.6);
      if (prefersReducedMotion()) this.flash();
    }
    if (this.br.viewMode === 'single' && this.br.focusSide !== side) {
      this.br.setViewMode('single', side);
      await this.br.moveCamera(this.br.pose(), 0.35);
    } else if (this.br.viewMode === 'single') this.br.setViewMode('single', side);
    this.cursor = n;
    this.afterArrive();
  }

  /** Tras llegar a un pliego: URL, almacenamiento, indicador y pop-up automático (RF-21). */
  private afterArrive(): void {
    const n = this.br.viewMode === 'single' ? this.br.spread * 2 + this.br.focusSide : this.cursor;
    this.cursor = Math.min(n, this.data.book.pages.length - 1);
    if (this.br.viewMode === 'spread' && Math.floor(this.cursor / 2) !== this.br.spread) this.cursor = this.br.currentPage;
    Router.write(this.cursor);
    Storage.saveLastPage(this.cursor);
    this.updatePosition();
    this.refreshSceneMarker();
    this.checkLegibility();
    const sp = this.scenePageInView();
    if (sp !== null && this.settings.autoPopup && this.autoDone !== sp) {
      this.autoDone = sp;
      void this.openScene();
    }
    if (sp === null) this.autoDone = -1;
  }

  private updatePosition(): void {
    const b = this.data.book;
    const n = this.br.opened ? this.cursor : 0;
    const page = b.pages[n];
    const ch = b.chapters.find((c) => c.id === page?.chapter);
    const label = ch ? (ch.label ? `${ch.label} · ${ch.title}` : ch.title) : b.title;
    const last = b.pages.length - 1;
    this.ui.setPosition(
      n,
      last,
      label,
      !this.br.opened ? false : this.br.spread === 0 && (this.br.viewMode === 'spread' || this.br.focusSide === 0),
      this.br.opened && this.br.spread === this.br.spreads - 1 && (this.br.viewMode === 'spread' || this.br.focusSide === 1 || this.br.spread * 2 + 1 > last),
    );
  }

  /** Página con escena visible ahora (una en pliego; la enfocada en vista de una página). */
  private scenePageInView(): number | null {
    if (!this.br.opened) return null;
    const pages = this.br.viewMode === 'single' ? [this.br.spread * 2 + this.br.focusSide] : [this.br.spread * 2, this.br.spread * 2 + 1];
    for (const n of pages) {
      const p = this.data.book.pages[n];
      if (p?.kind === 'scene' && p.scene && this.registry.has(p.scene)) return n;
    }
    return null;
  }
  private refreshSceneMarker(): void {
    this.ui.setSceneAvailable(this.scenePageInView() !== null && !this.popup.isOpen);
  }
  async openScene(): Promise<void> {
    const n = this.scenePageInView();
    if (n === null || this.popup.isOpen) return;
    this.ui.setSceneAvailable(false);
    await this.run(() => this.popup.open(n));
  }

  // ---------- RF-39: salto a una sección (página de su escena si la tiene) ----------
  private goSection(section: string): Promise<void> {
    const pages = this.data.book.pages.filter((p) => p.section === section);
    const target = pages.find((p) => p.kind === 'scene') ?? pages[0];
    return target ? this.goPage(target.n) : Promise.resolve();
  }

  // ---------- RF-33: recorrido guiado ----------
  private touring = false;
  private explorer: Explorer | null = null;
  private async tour(): Promise<void> {
    const s = this.popup.scene;
    if (!s || this.touring || this.popup.busy) return;
    this.touring = true;
    this.controls.enabled = false;
    const target = this.controls.target.clone();
    this.br.target.copy(target);
    const parts = [...s.parts.values()].filter((p) => s.isPresent(p.id)).sort((a, b) => partNumber(a.def, s.mode) - partNumber(b.def, s.mode));
    const r = this.br.camera.position.distanceTo(target) * 0.9;
    const wait = async (ms: number) => {
      const end = performance.now() + ms / this.settings.speed;
      while (this.touring && performance.now() < end) await new Promise((ok) => setTimeout(ok, 100));
    };
    this.ui.announce('Recorrido guiado: toca la pantalla o pulsa una tecla para detenerlo.');
    for (let i = 0; i < parts.length && this.touring; i++) {
      const az = THREE.MathUtils.degToRad(-35 + (70 * i) / Math.max(1, parts.length - 1));
      const pol = THREE.MathUtils.degToRad(55);
      const pos = target.clone().add(new THREE.Vector3(r * Math.sin(pol) * Math.sin(az), r * Math.cos(pol), r * Math.sin(pol) * Math.cos(az)));
      await this.br.moveCamera({ pos, target }, 0.9);
      if (!this.touring) break;
      this.interaction.select(parts[i].id);
      await wait(2600);
    }
    if (this.popup.scene === s) {
      this.interaction.select(null);
      this.controls.target.copy(target);
      this.controls.enabled = true;
      this.controls.update();
    }
    this.touring = false;
  }
  private stopTour(): void {
    this.touring = false;
  }

  // ---------- RF-43 ----------
  private toggleFullscreen(): void {
    const d = document as Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void };
    const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
    if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen ?? d.webkitExitFullscreen)?.call(d);
    else (el.requestFullscreen ?? el.webkitRequestFullscreen)?.call(el);
  }

  // ---------- eventos ----------
  private ndc = new THREE.Vector2();
  private down: { x: number; y: number; t: number; mode: 'none' | 'corner' | 'part'; touch: boolean } | null = null;

  private toNdc(e: PointerEvent): THREE.Vector2 {
    const r = this.canvas.getBoundingClientRect();
    return this.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }

  private bindEvents(): void {
    const c = this.canvas;
    addEventListener('resize', () => this.resize());
    c.addEventListener('pointerdown', (e) => {
      this.stopTour();
      const ndc = this.toNdc(e);
      this.down = { x: e.clientX, y: e.clientY, t: performance.now(), mode: 'none', touch: e.pointerType !== 'mouse' };
      if (this.explorer?.active || !this.br.opened) return;
      if (this.popup.isOpen) {
        if (this.interaction.pointerDown(ndc, e.clientX, e.clientY)) this.down.mode = 'part';
        return;
      }
      if (this.busy) return;
      // RF-07 — arrastrar la esquina de la hoja
      const p = this.br.pointerOnBook(ndc);
      if (p && Math.abs(p.z) < 0.75) {
        const dir = p.x > 0.8 ? 1 : p.x < -0.8 ? -1 : 0;
        if (dir && this.br.viewMode === 'spread' && this.br.beginDrag(dir as 1 | -1)) {
          this.down.mode = 'corner';
          this.busy = true;
          c.setPointerCapture(e.pointerId);
        }
      }
    });
    c.addEventListener('pointermove', (e) => {
      const ndc = this.toNdc(e);
      if (this.explorer?.active) {
        if (e.pointerType === 'mouse') this.explorer.pointerMove(ndc);
        return;
      }
      if (this.down?.mode === 'corner') {
        const p = this.br.pointerOnBook(ndc);
        if (p) this.br.dragTo(p.x);
        return;
      }
      if (this.popup.isOpen) this.interaction.pointerMove(ndc, e.clientX, e.clientY, e.pointerType === 'mouse');
      else if (e.pointerType === 'mouse' && this.br.opened) {
        const hit = this.br.pick(ndc);
        const hs = hit && this.hotspotAt(hit.page, hit.x, hit.y);
        c.style.cursor = hs ? 'pointer' : '';
      }
    });
    c.addEventListener('pointerup', (e) => {
      const d = this.down;
      this.down = null;
      if (!d) return;
      const ndc = this.toNdc(e);
      if (this.explorer?.active) {
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8 && performance.now() - d.t < 500) this.explorer.tap(ndc);
        return;
      }
      if (d.mode === 'corner') {
        void this.br.endDrag().then((committed) => {
          this.busy = false;
          if (committed) {
            this.cursor = this.br.currentPage;
            this.afterArrive();
          }
        });
        return;
      }
      if (d.mode === 'part') {
        this.interaction.pointerUp();
        return;
      }
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      const dt = performance.now() - d.t;
      if (Math.hypot(dx, dy) < 8 && dt < 500) return this.tap(ndc);
      // RF-07 — deslizar
      if (d.touch && !this.popup.isOpen && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5 && dt < 700) {
        if (dx < 0) this.next();
        else this.prev();
      }
    });
    c.addEventListener('pointercancel', () => {
      if (this.down?.mode === 'corner') void this.br.endDrag().then(() => (this.busy = false));
      this.down = null;
    });

    // RNF-06 — teclado
    addEventListener('keydown', (e) => {
      if (this.reader.isOpen || document.querySelector('dialog[open]')) return;
      if (this.explorer?.active) {
        if (this.explorer.key(e)) e.preventDefault();
        return;
      }
      this.stopTour();
      const t = e.target as HTMLElement;
      if (t.tagName === 'INPUT' || t.tagName === 'SELECT') return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        this.next();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        this.prev();
      } else if (e.key === 'Home') void this.goPage(1);
      else if (e.key === 'End') void this.goPage(this.data.book.pages.length - 1);
      else if (e.key === 'Escape') {
        if (this.popup.isOpen) void this.run(() => this.popup.close());
      } else if ((e.key === 'Enter' || e.key === ' ') && t === this.canvas) {
        e.preventDefault();
        if (!this.br.opened) void this.openBook();
        else if (!this.popup.isOpen) void this.openScene();
      }
    });
    Router.onChange((n) => {
      if (this.explorer?.active) return;
      if (n !== this.cursor) void this.goPage(n);
    });
    addEventListener('hashchange', () => {
      const ex = Router.readExplore();
      if (ex !== null && this.explorer && !this.explorer.active) void this.explorer.enter(ex || null);
    });
  }

  private tap(ndc: THREE.Vector2): void {
    if (!this.br.opened) {
      if (this.br.hitsCover(ndc)) void this.openBook();
      return;
    }
    if (this.popup.isOpen && this.interaction.tap(ndc)) return;
    const hit = this.br.pick(ndc);
    if (!hit) return;
    const hs = this.hotspotAt(hit.page, hit.x, hit.y);
    if (!hs) return;
    if (hs.kind === 'gloss') {
      const g = this.data.glossary.find((x) => x.term === hs.id);
      if (g) this.ui.showGloss(g.term, g.def);
    } else if (hs.kind === 'toc') void this.goPage(Number(hs.id));
    else if (hs.kind === 'figure') void this.openScene();
    else if (hs.kind === 'legend') {
      if (this.popup.isOpen && this.popup.page === hit.page) this.interaction.legendTap(hs.id);
      else void this.openScene();
    } else if (hs.kind === 'table-row') {
      if (this.popup.isOpen && this.popup.page === hit.page + 1) this.interaction.tableTap(Number(hs.id));
    }
  }

  private hotspotAt(page: number, x: number, y: number) {
    const e = this.cache.get(page);
    if (!e) return null;
    const isScenePair = this.popup.isOpen && (page === this.popup.page || page === this.popup.page - 1);
    return (
      e.hotspots.find(
        (h) =>
          x >= h.rect[0] &&
          x <= h.rect[2] &&
          y >= h.rect[1] &&
          y <= h.rect[3] &&
          (h.kind !== 'table-row' || isScenePair) &&
          (h.kind !== 'figure' || !this.popup.isOpen),
      ) ?? null
    );
  }

  // ---------- ajustes, lectura y tamaño ----------
  private applySettings(s: Settings): void {
    const qualityChanged = s.quality !== this.settings.quality;
    this.settings = s;
    Storage.saveSettings(s);
    gsap.globalTimeline.timeScale(s.speed);
    if (qualityChanged) {
      this.cache.setScale(QUALITY[s.quality].texScale);
      this.resize();
    }
  }

  private openReader(): void {
    const n = this.cursor;
    const pages = this.br.viewMode === 'spread' && this.br.opened ? [this.br.spread * 2, this.br.spread * 2 + 1] : [n];
    this.reader.open(pages);
  }

  private dpr(): number {
    return Math.min(devicePixelRatio || 1, QUALITY[this.settings.quality].maxDpr);
  }

  private resize(): void {
    const w = innerWidth;
    const h = innerHeight;
    this.br.resize(w, h, this.dpr());
    const mode = isNarrow() ? 'single' : 'spread';
    if (mode !== this.br.viewMode) {
      this.br.setViewMode(mode, (this.cursor % 2) as 0 | 1);
    }
    if (!this.popup?.isOpen) this.br.snapCamera();
    this.checkLegibility();
  }

  /** RNF-05 — si el cuerpo queda por debajo de 16 px efectivos, se ofrece el modo lectura. */
  private checkLegibility(): void {
    if (!this.br?.opened) return this.ui?.setLegibilityHint(false);
    const n = this.br.currentPage;
    const e = this.cache.get(n);
    const screenH = this.br.pageScreenHeight(n, innerHeight);
    const eff = ((e?.bodyPx ?? 46) * screenH) / CANVAS_H;
    this.ui.setLegibilityHint(eff < 16 && !this.popup.isOpen);
  }

  private flash(): void {
    this.canvas.classList.remove('fade');
    void this.canvas.offsetWidth;
    this.canvas.classList.add('fade');
  }

  // ---------- cuadro ----------
  private frame(): void {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const s = this.popup.scene;
    if (this.controls.enabled) this.controls.update();
    if (s) s.update(dt * this.settings.speed, prefersReducedMotion());
    if (this.explorer?.active) this.explorer.update(dt * this.settings.speed, prefersReducedMotion());
    this.br.render();
    if (s) this.callouts.update(this.br.camera, innerWidth, innerHeight);
  }

  /** Diagnóstico: avanza animaciones y dibuja un cuadro aunque la pestaña esté oculta (sin requestAnimationFrame). */
  pump(frames = 1): void {
    gsap.ticker.lagSmoothing(0); // sin esto GSAP limita cada salto a 33 ms
    for (let i = 0; i < frames; i++) {
      gsap.ticker.tick();
      this.frame();
    }
    gsap.ticker.lagSmoothing(500, 33);
  }

  // ---------- diagnóstico (verificación de criterios) ----------
  debug() {
    const s = this.popup.scene;
    return {
      page: this.cursor,
      spread: this.br.spread,
      textures: this.cache.size(),
      gpu: { ...this.br.renderer.info.memory },
      programs: this.br.renderer.info.programs?.length ?? 0,
      scene: s?.def.id ?? null,
      mode: s?.mode ?? null,
      numbers: s ? Object.fromEntries([...s.parts.values()].map((p) => [p.id, partNumber(p.def, s.mode)])) : null,
      blueShare: (s as unknown as { blueShare?: () => Record<string, number> })?.blueShare?.() ?? null,
    };
  }
}
