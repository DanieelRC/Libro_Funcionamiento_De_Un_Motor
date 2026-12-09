// StepPlayer — motor de pasos para los flujos («Sigue el aire…») y el recorrido guiado:
// anterior / siguiente / reproducir, con avance automático cada pocos segundos.
import type { CarStep } from '../types';

export interface StepView {
  showStep(title: string, i: number, n: number, text: string, playing: boolean): void;
  hideStep(): void;
}

export class StepPlayer {
  steps: CarStep[] = [];
  i = -1;
  title = '';
  playing = false;
  private timer = 0;
  private wait = 0;
  active = false;

  constructor(
    private view: StepView,
    private enter: (step: CarStep, i: number) => Promise<void>,
    private onStop: () => void,
  ) {}

  start(title: string, steps: CarStep[], autoplay = true): void {
    this.title = title;
    this.steps = steps;
    this.active = true;
    this.playing = autoplay;
    void this.go(0);
  }

  async go(i: number): Promise<void> {
    if (!this.active || i < 0 || i >= this.steps.length) return;
    this.i = i;
    this.timer = 0;
    this.wait = 1;
    this.render();
    await this.enter(this.steps[i], i);
    // tiempo de lectura proporcional al texto
    this.wait = Math.max(3.5, this.steps[i].text.length / 18);
  }
  next(): void {
    if (this.i >= this.steps.length - 1) {
      this.playing = false;
      this.render();
      return;
    }
    void this.go(this.i + 1);
  }
  prev(): void {
    void this.go(this.i - 1);
  }
  toggle(): void {
    this.playing = !this.playing;
    this.timer = 0;
    this.render();
  }
  stop(): void {
    if (!this.active) return;
    this.active = false;
    this.playing = false;
    this.view.hideStep();
    this.onStop();
  }

  update(dt: number): void {
    if (!this.active || !this.playing) return;
    this.timer += dt;
    if (this.timer >= this.wait) this.next();
  }

  private render(): void {
    const s = this.steps[this.i];
    if (s) this.view.showStep(this.title, this.i, this.steps.length, s.text, this.playing);
  }
}
