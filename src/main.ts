// Punto de entrada: carga por bloques con progreso (RF-42, RNF-03) y decide 3D o lectura (RF-41).
import '@fontsource/eb-garamond/latin-400.css';
import '@fontsource/eb-garamond/latin-400-italic.css';
import '@fontsource/eb-garamond/latin-700.css';
import '@fontsource/eb-garamond/latin-700-italic.css';
import '@fontsource/caveat/latin-400.css';
import '@fontsource/caveat/latin-700.css';
import './styles.css';
import { isNarrow, type Settings } from './config';
import type { Book, CarData, GlossaryEntry, ScenesFile } from './types';
import { Loader } from './ui/Loader';
import { Storage } from './router/Storage';
import { hasWebGL, startNoWebGL } from './fallback/NoWebGL';

const BASE = './content/';

async function json<T>(path: string): Promise<T> {
  const r = await fetch(BASE + path);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return (await r.json()) as T;
}
function image(src: string): Promise<HTMLImageElement> {
  return new Promise((ok, fail) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => ok(img);
    img.onerror = () => fail(new Error(src));
    img.src = BASE + src;
  });
}

async function boot(): Promise<void> {
  const app = document.getElementById('app')!;
  const defaults: Settings = {
    quality: isNarrow() || devicePixelRatio > 2.5 ? 'medium' : 'high',
    autoPopup: true,
    speed: 1,
    readerFont: 19,
  };
  const settings = Storage.settings(defaults);

  Loader.step(0.08, 'Cargando tipografías');
  await Promise.all(
    ['46px "EB Garamond"', 'italic 46px "EB Garamond"', 'bold 46px "EB Garamond"', 'italic bold 46px "EB Garamond"', '50px Caveat', 'bold 50px Caveat'].map(
      (f) => document.fonts.load(f, 'Áéíóúñ¿'),
    ),
  ).catch(() => undefined);

  Loader.step(0.3, 'Leyendo el libro');
  const [book, scenesFile, glossary, car] = await Promise.all([
    json<Book>('book.json'),
    json<ScenesFile>('scenes.json'),
    json<GlossaryEntry[]>('glossary.json').catch(() => [] as GlossaryEntry[]),
    json<CarData>('car.json').catch(() => null),
  ]);
  const scenes = scenesFile.scenes;

  if (!hasWebGL()) {
    Loader.done();
    startNoWebGL(app, book, new Map(scenes.map((s) => [s.id, s])), settings.readerFont);
    return;
  }

  Loader.step(0.55, 'Entintando las figuras');
  const figures = new Map<string, HTMLImageElement>();
  await Promise.all(
    scenes.map((s) =>
      image(s.figure.svg)
        .then((img) => figures.set(s.id, img))
        .catch(() => undefined),
    ),
  );

  Loader.step(0.75, 'Preparando el escenario 3D');
  const { App } = await import('./App');
  const a = new App(app, { book, scenes, glossary, figures, car }, settings);
  Loader.step(1, 'Listo');
  Loader.done();
  a.start();
  (window as unknown as { libro: unknown }).libro = a;
}

boot().catch((e: unknown) => {
  console.error(e);
  Loader.fail(`No se pudo cargar el libro: ${e instanceof Error ? e.message : String(e)}`);
});
