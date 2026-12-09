// Contratos de datos compartidos entre el script de preparación (RF-01),
// content/book.json, content/scenes.json y el lector.

export type Run = { text: string; bold?: boolean };

export type Block =
  | { t: 'title'; text: string; subtitle?: string }
  | { t: 'chapter'; label: string; text: string }
  | { t: 'h'; text: string }
  | { t: 'p'; runs: Run[] }
  | { t: 'note'; kind: 'hoy' | 'nota'; runs: Run[] }
  | { t: 'table'; header: string[]; rows: string[][] }
  | { t: 'list'; items: string[] }
  | { t: 'toc'; entries: { label: string; page: number; scene?: boolean }[] };

export type PageKind = 'endpaper' | 'title' | 'toc' | 'text' | 'scene' | 'blank' | 'credits';

export interface Page {
  n: number; // número de página = índice en pages[]
  kind: PageKind;
  chapter: string | null; // id del capítulo
  section: string | null; // id de la sección del resumen de origen
  blocks: Block[];
  scene?: string; // id de escena (M-01…) cuando kind === 'scene'
  links?: { label: string; href: string }[];
}

export interface Chapter {
  id: string;
  label: string; // «Capítulo 1»
  title: string;
  firstPage: number;
}

export interface Book {
  title: string;
  generated: string;
  chapters: Chapter[];
  sections: { id: string; title: string; chapter: string; firstPage: number }[];
  pages: Page[];
}

export type Vec3 = [number, number, number];

export interface SceneMode {
  id: string;
  label: string;
  default?: boolean;
}

export interface ScenePart {
  n: number;
  /** Numeración por modo cuando cambia (C-01: cada motorización numera sus piezas). */
  nByMode?: Record<string, number>;
  id: string;
  name: string;
  explode: Vec3;
  card: string;
  tech: string;
  today?: string;
  removable?: boolean;
  equivalent?: string | null;
  /** RF-39: sección del motor de 1908 donde se explica esta pieza. */
  see1908?: string;
  /** Modos en los que la pieza existe; si falta, existe en todos. */
  modes?: string[];
}

export interface SceneFlow {
  id: string;
  curve: Vec3[];
  modes: string[];
  color: 'ink-blue' | 'loss-red' | 'water-cold' | 'water-hot';
  count?: number;
  speed?: number; // recorridos por segundo
  closed?: boolean;
}

export interface SceneDef {
  id: string;
  section: string;
  title: string;
  figure: { number: number; svg: string; caption: string };
  instruction: string;
  timeScale: string;
  description: string; // texto para aria-live (RNF-06)
  modes: SceneMode[];
  parts: ScenePart[];
  flows: SceneFlow[];
  /** RF-38: fila de la tabla de la página izquierda → ids de pieza a resaltar. */
  tableRows?: Record<string, string[]>;
  camera?: { distance?: number; target?: Vec3 };
  priority: 'MVP' | 'F2';
}

export interface ScenesFile {
  scenes: SceneDef[];
}

export interface GlossaryEntry {
  term: string;
  def: string;
}

// ---------- Explorador del coche (propuesta, fuera del documento original) ----------
export interface CarPart {
  id: string;
  system: string;
  name: string;
  short: string; // «En una frase»
  how: string; // «Cómo funciona»
  works: { id: string; rel: string }[]; // «Con qué trabaja»
  tech: string;
  today?: string;
  book?: string; // sección del libro
  internal?: boolean; // dentro del bloque: visible al abrirlo
}
export interface CarStep {
  part: string;
  text: string;
  action?: 'openHood' | 'openBlock' | 'crank' | 'start';
}
export interface CarData {
  title: string;
  systems: { id: string; name: string }[];
  parts: CarPart[];
  flows: { id: string; label: string; color: SceneFlow['color']; steps: CarStep[] }[];
  tour: CarStep[];
  quiz: { q: string; answer: string; hint: string }[];
  fromScene: Record<string, string>;
}
