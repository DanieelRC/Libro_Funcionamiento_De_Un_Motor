// RF-11 — Enlace profundo #p=<n>; la URL se actualiza al pasar página sin llenar el historial.

export const Router = {
  read(): number | null {
    const m = location.hash.match(/(?:^#|&)p=(\d+)/);
    return m ? Number(m[1]) : null;
  },
  write(n: number): void {
    const url = `${location.pathname}${location.search}#p=${n}`;
    try {
      history.replaceState(null, '', url);
    } catch {
      location.hash = `p=${n}`;
    }
  },
  onChange(cb: (n: number) => void): void {
    addEventListener('hashchange', () => {
      const n = Router.read();
      if (n !== null) cb(n);
    });
  },
};
