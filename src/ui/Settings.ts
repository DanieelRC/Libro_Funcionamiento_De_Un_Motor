// RF-40 — Ajustes: calidad gráfica, pop-up automático y velocidad de animaciones.
import type { Quality, Settings as S } from '../config';

export class SettingsPanel {
  readonly dialog: HTMLDialogElement;

  constructor(parent: HTMLElement, s: S, onChange: (s: S) => void) {
    const d = (this.dialog = document.createElement('dialog'));
    d.setAttribute('aria-label', 'Ajustes');
    const q = (v: Quality, label: string) =>
      `<label class="opt"><input type="radio" name="q" value="${v}" ${s.quality === v ? 'checked' : ''}/> ${label}</label>`;
    const sp = (v: number, label: string) => `<option value="${v}" ${s.speed === v ? 'selected' : ''}>${label}</option>`;
    d.innerHTML = `
      <div class="head"><h2>Ajustes</h2><button type="button" class="chip icon" aria-label="Cerrar ajustes">✕</button></div>
      <form class="body" method="dialog">
        <fieldset><legend>Calidad gráfica</legend>
          ${q('high', 'Alta')}${q('medium', 'Media')}${q('low', 'Baja (para teléfonos modestos)')}
        </fieldset>
        <fieldset><legend>Escenas 3D</legend>
          <label class="opt"><input type="checkbox" name="auto" ${s.autoPopup ? 'checked' : ''}/> Levantar el modelo al llegar a la página</label>
        </fieldset>
        <fieldset><legend><label for="speed">Velocidad de las animaciones</label></legend>
          <select id="speed" name="speed">${sp(0.5, 'Lenta (0,5×)')}${sp(1, 'Normal')}${sp(1.5, 'Rápida (1,5×)')}${sp(2, 'Muy rápida (2×)')}</select>
        </fieldset>
      </form>`;
    d.querySelector('.head button')!.addEventListener('click', () => d.close());
    const form = d.querySelector('form')!;
    form.addEventListener('change', () => {
      const fd = new FormData(form);
      onChange({
        ...s,
        quality: (fd.get('q') as Quality) ?? s.quality,
        autoPopup: fd.get('auto') === 'on',
        speed: Number(fd.get('speed') ?? 1),
      });
    });
    parent.appendChild(d);
  }

  open(): void {
    this.dialog.showModal();
  }
}
