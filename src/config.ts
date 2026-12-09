// Paleta y medidas compartidas (sección 3 del documento de requerimientos).

export const PALETTE = {
  paper: '#f3ecdc',
  paperShade: '#e6dcc4',
  ink: '#1d1b18',
  inkSoft: '#4a463f',
  hatch: '#6d6a64',
  blue: '#2b5aa8', // único acento: partículas, resaltados, notas manuscritas
  blueLight: '#7fa6e0',
  red: '#a5524a', // solo en C-01/C-02: energía perdida como calor
  table: '#5a3b24',
  cloth: '#24384f',
} as const;

/** Página del libro en unidades de mundo (proporción ISO 1:√2). */
export const PAGE_W = 1;
export const PAGE_H = 1.414;
/** Lienzo de composición de página a calidad alta (RF: 2048 px por página). */
export const CANVAS_W = 1448;
export const CANVAS_H = 2048;

export type Quality = 'high' | 'medium' | 'low';

export interface Settings {
  quality: Quality;
  autoPopup: boolean;
  speed: number; // 0.5 – 2
  readerFont: number; // px del modo lectura
}

export const QUALITY = {
  high: { texScale: 1, maxDpr: 2, edges: true },
  medium: { texScale: 0.75, maxDpr: 1.5, edges: true },
  low: { texScale: 0.5, maxDpr: 1, edges: false },
} as const;

export const prefersReducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export const isNarrow = (): boolean => innerWidth < 760 && innerHeight > innerWidth;

export const FONT_SERIF = '"EB Garamond", Garamond, "Times New Roman", serif';
export const FONT_HAND = 'Caveat, "Segoe Print", "Bradley Hand", cursive';
