// Explorer — modo «Explora el coche»: el coche aparece en la mesa junto al libro, la cámara vuela
// hacia él y se puede abrir el cofre, tocar cada pieza, seguir flujos, hacer el recorrido y la prueba.
import * as THREE from 'three';
import gsap from 'gsap';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { prefersReducedMotion } from '../config';
import type { BookRenderer } from '../book/BookRenderer';
import { Callouts } from '../interaction/Callouts';
import type { Book, CarData, CarPart, CarStep } from '../types';
import { CarScene, carSceneDef } from './CarScene';
import { ExplorerUI } from './ExplorerUI';
import { StepPlayer } from './StepPlayer';

export const CAR_X = 3.4;
/** Piezas bajo el piso: se ven mejor con rayos X. */
const UNDER = new Set(['tanque', 'bomba-gasolina', 'catalizador', 'silenciador']);
/** Piezas fuera del compartimento del motor (no hace falta abrir el cofre). */
const OUTSIDE = new Set(['carroceria', 'cofre', 'ruedas', 'flechas', ...UNDER]);

export interface ExplorerDeps {
  br: BookRenderer;
  controls: OrbitControls;
  root: HTMLElement;
  car: CarData;
  book: Book;
  dpr(): number;
  edges(): boolean;
  narrow(): boolean;
  /** Antes de entrar: plegar la escena abierta del libro, ocultar su interfaz. */
  beforeEnter(): Promise<void>;
  /** Al salir: volver al libro (opcionalmente a una sección). */
  afterExit(section: string | null): void;
  setHash(h: string): void;
}

export class Explorer {
  active = false;
  scene: CarScene | null = null;
  private ui: ExplorerUI;
  private callouts: Callouts;
  private player: StepPlayer;
  private selected: string | null = null;
  private hovered: string | null = null;
  private system: string | null = null;
  private quiz: { i: number; score: number; tries: number; missed: Set<string> } | null = null;
  private ray = new THREE.Raycaster();
  private busy = false;

  constructor(private d: ExplorerDeps) {
    this.callouts = new Callouts(d.root);
    this.callouts.el.classList.add('ex-callouts');
    this.ui = new ExplorerUI(d.root, d.car, {
      back: () => void this.exit(null),
      hood: () => void this.toggleHood(),
      xray: () => this.toggleXray(),
      engine: () => this.toggleEngine(),
      block: () => this.toggleBlock(),
      system: (id) => void this.selectSystem(id),
      part: (id) => void this.onPartChosen(id),
      book: (section) => void this.exit(section),
      flow: (id) => void this.startFlow(id),
      tour: () => void this.startTour(),
      quiz: () => void this.startQuiz(),
      stepPrev: () => this.player.prev(),
      stepNext: () => this.player.next(),
      stepPlay: () => this.player.toggle(),
      stepClose: () => this.player.stop(),
      quizNext: () => this.nextQuestion(),
      quizClose: () => this.endQuiz(),
    });
    this.player = new StepPlayer(this.ui, (s) => this.enterStep(s), () => this.afterSteps());
  }

  private part(id: string): CarPart | undefined {
    return this.d.car.parts.find((p) => p.id === id);
  }
  private numberOf(id: string): number {
    const p = this.part(id);
    if (!p) return 0;
    return this.d.car.parts.filter((x) => x.system === p.system).indexOf(p) + 1;
  }

  // ---------- entrar y salir ----------
  async enter(partId?: string | null): Promise<void> {
    if (this.active || this.busy) return;
    this.busy = true;
    await this.d.beforeEnter();
    const s = new CarScene(
      { def: carSceneDef(this.d.car), book: this.d.book, narrow: this.d.narrow(), dpr: this.d.dpr(), edges: this.d.edges() },
      this.d.car,
    );
    s.build();
    s.root.position.set(CAR_X, 0, 0);
    this.d.br.scene.add(s.root);
    this.scene = s;
    this.active = true;
    this.d.root.classList.add('exploring');
    this.callouts.set(s, (id) => this.numberOf(id), (id) => void this.onPartChosen(id), (id) => this.hover(id));
    this.callouts.filter = () => false;
    this.ui.show();
    this.syncState();
    const reduced = prefersReducedMotion();
    if (!reduced) {
      s.root.scale.setScalar(0.001);
      gsap.to(s.root.scale, { x: 1, y: 1, z: 1, duration: 0.9, ease: 'back.out(1.4)', delay: 0.4 });
    }
    await this.fly(new THREE.Vector3(CAR_X - 0.05, 0.3, 0), 2.6, new THREE.Vector3(0.55, 0.5, 1), reduced ? 0 : 1.2);
    this.busy = false;
    this.ui.announce('Explora el coche. Abre el cofre o elige un sistema en el panel.');
    if (partId && this.part(partId)) await this.select(partId);
    else this.d.setHash('#explorar');
  }

  async exit(section: string | null): Promise<void> {
    if (!this.active || this.busy) return;
    this.busy = true;
    this.player.stop();
    this.quiz = null;
    this.ui.hide();
    this.callouts.clear();
    if (this.orbiting) this.d.br.target.copy(this.d.controls.target);
    this.orbiting = false;
    this.d.controls.enabled = false;
    const s = this.scene!;
    const br = this.d.br;
    const reduced = prefersReducedMotion();
    if (!reduced) gsap.to(s.root.scale, { x: 0.001, y: 0.001, z: 0.001, duration: 0.5, ease: 'power2.in' });
    await br.moveCamera(br.pose(), reduced ? 0 : 1.1);
    s.dispose(); // RNF-04: nada del coche queda en GPU
    this.scene = null;
    this.selected = this.hovered = this.system = null;
    this.active = false;
    this.d.root.classList.remove('exploring');
    this.busy = false;
    this.d.afterExit(section);
  }

  // ---------- cámara ----------
  private async fly(target: THREE.Vector3, dist: number, dir?: THREE.Vector3, duration = 0.9): Promise<void> {
    const c = this.d.controls;
    const br = this.d.br;
    // desde el libro la cámara mira a br.target; en el explorador, al objetivo de la órbita
    if (this.orbiting) br.target.copy(c.target);
    c.enabled = false;
    let v = dir?.clone() ?? br.camera.position.clone().sub(c.target);
    if (v.lengthSq() < 1e-6) v = new THREE.Vector3(0.5, 0.6, 1);
    v.normalize();
    // mantener la vista entre 20° y 70° sobre el horizonte
    const el = Math.asin(THREE.MathUtils.clamp(v.y, -1, 1));
    const clampEl = THREE.MathUtils.clamp(el, THREE.MathUtils.degToRad(20), THREE.MathUtils.degToRad(70));
    const flat = new THREE.Vector3(v.x, 0, v.z).normalize();
    if (flat.lengthSq() < 1e-6) flat.set(0, 0, 1);
    v.copy(flat.multiplyScalar(Math.cos(clampEl))).setY(Math.sin(clampEl));
    const pos = target.clone().addScaledVector(v, dist);
    await br.moveCamera({ pos, target: target.clone() }, prefersReducedMotion() ? 0 : duration);
    c.target.copy(target);
    c.minAzimuthAngle = -Infinity;
    c.maxAzimuthAngle = Infinity;
    c.minPolarAngle = THREE.MathUtils.degToRad(10);
    c.maxPolarAngle = THREE.MathUtils.degToRad(80);
    c.minDistance = 0.25;
    c.maxDistance = 4.5;
    c.enablePan = false;
    c.enableDamping = true;
    c.enabled = true;
    this.orbiting = true;
    c.update();
  }
  private orbiting = false;

  private distFor(id: string): number {
    const p = this.part(id);
    if (id === 'carroceria' || id === 'cofre') return 2.4;
    if (id === 'ruedas') return 1.6;
    if (p?.internal) return 0.8;
    if (UNDER.has(id)) return 1.2;
    return 1.0;
  }

  // ---------- estados ----------
  private syncState(): void {
    const s = this.scene;
    if (!s) return;
    this.ui.setState({ hoodOpen: s.hoodOpen, blockOpen: s.blockOpen, xray: s.xray, running: s.engine !== 'off' });
  }
  private async toggleHood(): Promise<void> {
    const s = this.scene;
    if (!s) return;
    if (s.hoodOpen && s.blockOpen) s.setBlockOpen(false);
    await s.setHood(!s.hoodOpen);
    if (s.hoodOpen) await this.fly(new THREE.Vector3(CAR_X + 0.6, 0.33, 0), 1.25, new THREE.Vector3(0.75, 0.9, 0.7));
    this.ui.announce(s.hoodOpen ? 'Cofre abierto: toca cualquier pieza del motor.' : 'Cofre cerrado.');
    this.syncState();
  }
  private toggleXray(): void {
    const s = this.scene;
    if (!s) return;
    s.setXray(!s.xray);
    this.ui.announce(s.xray ? 'Rayos X: la carrocería se ve en líneas discontinuas.' : 'Rayos X apagado.');
    this.syncState();
  }
  private toggleEngine(): void {
    const s = this.scene;
    if (!s) return;
    if (s.engine === 'run') s.setEngine('off');
    else {
      s.setEngine('crank');
      gsap.delayedCall(0.9, () => this.scene === s && s.engine === 'crank' && s.setEngine('run'));
    }
    this.ui.announce(s.engine === 'off' ? 'Motor apagado.' : 'La marcha gira el motor… y arranca.');
    this.syncState();
  }
  private toggleBlock(): void {
    const s = this.scene;
    if (!s) return;
    s.setBlockOpen(!s.blockOpen);
    if (s.blockOpen) void this.selectSystem('motor');
    this.ui.announce(s.blockOpen ? 'Bloque abierto: se ven pistones, bielas, cigüeñal, levas, válvulas y bujías.' : 'Bloque cerrado.');
    this.syncState();
  }

  /** Abre cofre, bloque o rayos X según dónde esté la pieza. */
  private async reveal(id: string): Promise<void> {
    const s = this.scene!;
    const p = this.part(id);
    if (!p) return;
    if (p.internal || !OUTSIDE.has(id)) {
      if (!s.hoodOpen) await s.setHood(true);
    }
    if (p.internal && !s.blockOpen) s.setBlockOpen(true);
    if (UNDER.has(id) && !s.xray) s.setXray(true);
    this.syncState();
  }

  // ---------- selección ----------
  private hover(id: string | null): void {
    const s = this.scene;
    if (!s || id === this.hovered) return;
    if (this.hovered && this.hovered !== this.selected) s.highlight(this.hovered, false);
    this.hovered = id;
    if (id) s.highlight(id, true);
  }

  async selectSystem(id: string): Promise<void> {
    const s = this.scene;
    if (!s) return;
    this.system = this.system === id ? null : id;
    this.ui.setSystem(this.system);
    if (!this.system) {
      this.callouts.filter = () => false;
      return;
    }
    const ids = this.d.car.parts.filter((p) => p.system === id && (!p.internal || s.blockOpen)).map((p) => p.id);
    this.callouts.filter = (pid) => ids.includes(pid);
    if (ids.some((x) => !OUTSIDE.has(x))) await this.reveal(ids.find((x) => !OUTSIDE.has(x))!);
    if (ids.some((x) => UNDER.has(x)) && !s.xray) {
      s.setXray(true);
      this.syncState();
    }
    const name = this.d.car.systems.find((x) => x.id === id)?.name ?? id;
    this.ui.announce(`Sistema: ${name}. ${ids.length} piezas.`);
    await this.fly(s.centerOf(ids), id === 'carroceria' ? 2.4 : 1.1);
  }

  private async onPartChosen(id: string): Promise<void> {
    if (this.quiz) return this.answer(id);
    await this.select(id);
  }

  async select(id: string | null): Promise<void> {
    const s = this.scene;
    if (!s) return;
    if (this.selected && this.selected !== id) s.highlight(this.selected, false);
    this.selected = id;
    this.ui.setPart(id);
    if (!id) {
      this.ui.hideCard();
      return;
    }
    const p = this.part(id)!;
    await this.reveal(id);
    s.highlight(id, true);
    if (this.system !== p.system) {
      this.system = p.system;
      this.ui.setSystem(p.system);
      const ids = this.d.car.parts.filter((x) => x.system === p.system && (!x.internal || s.blockOpen)).map((x) => x.id);
      this.callouts.filter = (pid) => ids.includes(pid);
    }
    this.callouts.setHighlight(id);
    const sys = this.d.car.systems.find((x) => x.id === p.system)?.name ?? '';
    this.ui.showCard(p, sys, this.numberOf(id));
    this.d.setHash(`#explorar/${id}`);
    await this.fly(s.anchorWorld(id), this.distFor(id));
  }

  // ---------- puntero y teclado ----------
  private pick(ndc: THREE.Vector2): string | null {
    const s = this.scene;
    if (!s) return null;
    this.ray.setFromCamera(ndc, this.d.br.camera);
    const hit = this.ray.intersectObjects(s.pickables(), false)[0];
    return (hit?.object.userData.partId as string) ?? null;
  }
  pointerMove(ndc: THREE.Vector2): void {
    if (!this.busy) this.hover(this.pick(ndc));
  }
  tap(ndc: THREE.Vector2): void {
    if (this.busy) return;
    const id = this.pick(ndc);
    if (!id) return;
    if (this.quiz) return void this.answer(id);
    if (id === 'cofre' && !this.scene!.hoodOpen) return void this.toggleHood();
    if (this.player.active) this.player.stop();
    void this.select(this.selected === id ? null : id);
  }
  key(e: KeyboardEvent): boolean {
    if (e.key === 'Escape') {
      if (this.player.active) this.player.stop();
      else if (this.quiz) this.endQuiz();
      else if (this.ui.cardOpen) void this.select(null);
      else void this.exit(null);
      return true;
    }
    if (this.player.active && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      if (e.key === 'ArrowRight') this.player.next();
      else this.player.prev();
      return true;
    }
    return false;
  }

  // ---------- flujos y recorrido ----------
  private async prepareFor(steps: CarStep[]): Promise<void> {
    const s = this.scene!;
    if (steps.some((x) => !OUTSIDE.has(x.part)) && !s.hoodOpen) await s.setHood(true);
    if (steps.some((x) => this.part(x.part)?.internal) && !s.blockOpen) s.setBlockOpen(true);
    if (steps.some((x) => UNDER.has(x.part)) && !s.xray) s.setXray(true);
    this.syncState();
  }
  private async startFlow(id: string): Promise<void> {
    const f = this.d.car.flows.find((x) => x.id === id);
    const s = this.scene;
    if (!f || !s) return;
    this.endQuiz();
    this.ui.hideCard();
    await this.prepareFor(f.steps);
    s.setFlow(id);
    if (s.engine !== 'run' && id !== 'agua') s.setEngine('run');
    if (id === 'agua' && s.engine === 'off') s.setEngine('run');
    this.syncState();
    this.player.start(f.label, f.steps);
  }
  private async startTour(): Promise<void> {
    const s = this.scene;
    if (!s) return;
    this.endQuiz();
    this.ui.hideCard();
    s.setEngine('off');
    s.drive = false;
    if (s.blockOpen) s.setBlockOpen(false);
    if (s.xray) s.setXray(false);
    if (s.hoodOpen) await s.setHood(false);
    this.syncState();
    this.player.start('Cómo arranca el coche', this.d.car.tour);
  }
  private async enterStep(step: CarStep): Promise<void> {
    const s = this.scene;
    if (!s) return;
    switch (step.action) {
      case 'openHood':
        await s.setHood(true);
        break;
      case 'openBlock':
        if (!s.hoodOpen) await s.setHood(true);
        s.setBlockOpen(true);
        break;
      case 'crank':
        s.setEngine('crank');
        break;
      case 'start':
        s.setEngine('run');
        break;
    }
    if (step.part === 'ruedas' && s.engine === 'run') s.drive = true;
    this.syncState();
    if (this.selected) s.highlight(this.selected, false);
    this.selected = step.part;
    if (step.part !== 'carroceria') await this.reveal(step.part);
    s.highlight(step.part, true);
    this.ui.setPart(step.part);
    await this.fly(s.anchorWorld(step.part), this.distFor(step.part) * 1.15);
  }
  private afterSteps(): void {
    this.scene?.setFlow(null);
  }

  // ---------- prueba ----------
  private async startQuiz(): Promise<void> {
    const s = this.scene;
    if (!s) return;
    this.player.stop();
    this.ui.hideCard();
    if (!s.hoodOpen) await s.setHood(true);
    if (!s.blockOpen) s.setBlockOpen(true);
    this.syncState();
    await this.fly(new THREE.Vector3(CAR_X + 0.55, 0.32, 0), 1.4, new THREE.Vector3(0.75, 0.9, 0.7));
    this.quiz = { i: 0, score: 0, tries: 0, missed: new Set() };
    this.showQuestion(null);
  }
  private showQuestion(feedback: string | null): void {
    const q = this.quiz;
    if (!q) return;
    const item = this.d.car.quiz[q.i];
    this.ui.showQuiz(item.q, q.i, this.d.car.quiz.length, feedback, null);
  }
  private async answer(id: string): Promise<void> {
    const q = this.quiz;
    const s = this.scene;
    if (!q || !s) return;
    const item = this.d.car.quiz[q.i];
    const p = this.part(item.answer)!;
    if (id === item.answer) {
      if (q.tries === 0) q.score++;
      s.highlight(id, true);
      this.showQuestion(`¡Correcto! ${p.name}: ${p.short}`);
      this.ui.announce(`Correcto: ${p.name}.`);
    } else {
      q.tries++;
      q.missed.add(item.answer);
      const wrong = this.part(id)?.name ?? id;
      if (q.tries >= 2) {
        await this.reveal(item.answer);
        s.highlight(item.answer, true);
        this.showQuestion(`¡Era ${p.name.toLowerCase()}! Tocaste ${wrong.toLowerCase()}. ${p.short}`);
        void this.fly(s.anchorWorld(item.answer), this.distFor(item.answer) * 1.3);
      } else this.showQuestion(`No es ${wrong.toLowerCase()}. Pista: ${item.hint}`);
    }
  }
  private nextQuestion(): void {
    const q = this.quiz;
    const s = this.scene;
    if (!q || !s) return;
    s.highlight(this.d.car.quiz[q.i].answer, false);
    q.i++;
    q.tries = 0;
    if (q.i >= this.d.car.quiz.length) {
      const review = [...q.missed].map((m) => this.part(m)!).filter(Boolean);
      this.ui.showQuiz('', q.i - 1, this.d.car.quiz.length, null, { score: q.score, review });
      this.quiz = null;
      return;
    }
    this.showQuestion(null);
  }
  private endQuiz(): void {
    const q = this.quiz;
    if (q && this.scene) this.scene.highlight(this.d.car.quiz[Math.min(q.i, this.d.car.quiz.length - 1)].answer, false);
    this.quiz = null;
    this.ui.hideQuiz();
  }

  update(dt: number, reduced: boolean): void {
    const s = this.scene;
    if (!s) return;
    s.update(dt, reduced);
    this.player.update(dt);
    this.callouts.update(this.d.br.camera, innerWidth, innerHeight);
  }
}
