// RF-41 — Sin WebGL, el libro se lee en modo lectura con las ilustraciones 2D como imágenes.
import type { Book, SceneDef } from '../types';
import { ReaderMode } from '../ui/ReaderMode';
import { Router } from '../router/Router';
import { Storage } from '../router/Storage';

export function hasWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

export function startNoWebGL(app: HTMLElement, book: Book, scenes: Map<string, SceneDef>, fontPx: number): void {
  app.querySelector('#gl')?.remove();
  app.querySelector('.vignette')?.remove();
  const notice = document.createElement('p');
  notice.className = 'sr-only';
  notice.textContent = 'Tu navegador no admite gráficos 3D: se muestra el libro en modo lectura.';
  app.appendChild(notice);
  const reader = new ReaderMode(app, {
    book,
    scenes,
    fontPx,
    standalone: true,
    onFont: () => {},
    onNavigate: (n) => {
      Router.write(n);
      Storage.saveLastPage(n);
    },
  });
  const start = Router.read() ?? Storage.lastPage() ?? 1;
  const n = Math.min(Math.max(start, 0), book.pages.length - 1);
  reader.open(n % 2 ? [n - 1, n] : [n, n + 1]);
}
