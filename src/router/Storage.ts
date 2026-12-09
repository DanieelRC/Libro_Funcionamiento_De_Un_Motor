// RF-12 — localStorage con try/catch (modo privado de Safari, cuotas, iframes sin almacenamiento).
import type { Settings } from '../config';

const KEY_PAGE = 'libro-motor:last-page';
const KEY_SETTINGS = 'libro-motor:settings';

function get(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function set(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* sin almacenamiento: la app sigue funcionando sin recordar */
  }
}

export const Storage = {
  lastPage(): number | null {
    const v = Number(get(KEY_PAGE));
    return Number.isInteger(v) && v > 0 ? v : null;
  },
  saveLastPage(n: number): void {
    set(KEY_PAGE, String(n));
  },
  settings(defaults: Settings): Settings {
    try {
      const raw = get(KEY_SETTINGS);
      return raw ? { ...defaults, ...(JSON.parse(raw) as Partial<Settings>) } : defaults;
    } catch {
      return defaults;
    }
  },
  saveSettings(s: Settings): void {
    set(KEY_SETTINGS, JSON.stringify(s));
  },
};
