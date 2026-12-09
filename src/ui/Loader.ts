// RF-42 — Pantalla de carga con progreso.
export const Loader = {
  step(fraction: number, msg: string): void {
    const bar = document.getElementById('loadbar');
    const m = document.getElementById('loadmsg');
    if (bar) bar.style.width = `${Math.round(fraction * 100)}%`;
    if (m) m.textContent = msg;
  },
  done(): void {
    document.getElementById('loader')?.remove();
  },
  fail(msg: string): void {
    const m = document.getElementById('loadmsg');
    if (m) m.textContent = msg;
  },
};
