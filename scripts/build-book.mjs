#!/usr/bin/env node
// RF-01 — Convierte resumen/resumen.md en public/content/book.json.
// Uso:  npm run build:book   (o: node scripts/build-book.mjs [entrada.md] [salida.json])
// Se ejecuta una vez cada vez que cambia el resumen. Lee public/content/scenes.json
// para saber qué secciones llevan escena y colocar su página a la derecha del pliego.

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { marked } from 'marked';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const input = resolve(root, process.argv[2] ?? 'resumen/resumen.md');
const output = resolve(root, process.argv[3] ?? 'public/content/book.json');
const scenes = JSON.parse(readFileSync(resolve(root, 'public/content/scenes.json'), 'utf8')).scenes;
const sceneBySection = new Map(scenes.map((s) => [s.section, s.id]));

// --- Capacidad estimada de una página de texto (coincide con PageComposer: cuerpo 50 px en 1448 px de ancho).
const CPL = 54; // caracteres por línea de cuerpo
const CPL_NOTE = 44; // la letra manuscrita es más ancha
const LPP = 25; // líneas por página

const slug = (s) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** «**Admisión.** El pistón…» → runs con negritas. */
function runsOf(text) {
  const runs = [];
  const re = /\*\*(.+?)\*\*/g;
  let last = 0;
  let m;
  while ((m = re.exec(text))) {
    if (m.index > last) runs.push({ text: text.slice(last, m.index) });
    runs.push({ text: m[1], bold: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) runs.push({ text: text.slice(last) });
  return runs;
}
const plain = (runs) => runs.map((r) => r.text).join('');
const clean = (s) => s.replace(/\\/g, '').replace(/\s+/g, ' ').trim();

// ---------- 1. Markdown → secciones ----------
const tokens = marked.lexer(readFileSync(input, 'utf8'));
let bookTitle = 'Libro';
const chapters = []; // {id,label,title,sections:[{id,title,blocks}]}
let chapter = null;
let section = null;

for (const tok of tokens) {
  if (tok.type === 'heading' && tok.depth === 1) {
    bookTitle = tok.text.trim();
  } else if (tok.type === 'heading' && tok.depth === 2) {
    const m = tok.text.match(/^(Capítulo\s+\d+)\.\s*(.+)$/);
    const label = m ? m[1] : '';
    const title = m ? m[2] : tok.text.trim();
    chapter = { id: slug(m ? label : title), label, title, sections: [] };
    chapters.push(chapter);
    section = null;
  } else if (tok.type === 'heading' && tok.depth === 3) {
    const m = tok.text.match(/^(.*?)\s*\{#([\w-]+)\}\s*$/);
    const title = m ? m[1] : tok.text.trim();
    section = { id: m ? m[2] : slug(title), title, blocks: [] };
    chapter.sections.push(section);
  } else if (!section) {
    continue;
  } else if (tok.type === 'paragraph') {
    const text = clean(tok.text);
    const note = text.match(/^\*\*(Hoy|Nota):\*\*\s*(.*)$/);
    if (note) section.blocks.push({ t: 'note', kind: note[1] === 'Hoy' ? 'hoy' : 'nota', runs: runsOf(note[2]) });
    else section.blocks.push({ t: 'p', runs: runsOf(text) });
  } else if (tok.type === 'table') {
    section.blocks.push({
      t: 'table',
      header: tok.header.map((c) => clean(c.text)),
      rows: tok.rows.map((r) => r.map((c) => clean(c.text))),
    });
  } else if (tok.type === 'list') {
    section.blocks.push({ t: 'list', items: tok.items.map((i) => clean(i.text)) });
  } else if (tok.type === 'html' && /salto/.test(tok.text)) {
    section.blocks.push({ t: 'break' });
  }
}

// ---------- 2. Estimación de altura (en líneas) ----------
function linesOf(b) {
  switch (b.t) {
    case 'chapter':
      return 5;
    case 'h':
      return 2.6;
    case 'p':
      return Math.ceil(plain(b.runs).length / CPL) + 0.5;
    case 'note':
      return Math.ceil(plain(b.runs).length / CPL_NOTE) * 1.05 + 1.2;
    case 'table': {
      const cols = b.header.length;
      const colChars = Math.floor((CPL * 0.92) / cols);
      const rowLines = (r) => Math.max(...r.map((c) => Math.ceil(c.length / colChars))) * 0.82 + 0.5;
      return 1 + rowLines(b.header) + b.rows.reduce((a, r) => a + rowLines(r), 0);
    }
    case 'list':
      return b.items.reduce((a, i) => a + Math.ceil(i.length / CPL) + 0.3, 0);
    default:
      return 0;
  }
}

/** Parte un párrafo para que la primera mitad quepa en `avail` líneas. */
function splitParagraph(b, avail) {
  const words = plain(b.runs).split(' ');
  const maxChars = Math.floor(avail - 0.5) * CPL;
  let len = 0;
  let i = 0;
  while (i < words.length && len + words[i].length + 1 <= maxChars) len += words[i++].length + 1;
  if (i < 4 || i >= words.length) return null;
  // Conserva las negritas solo si caen enteras en la primera parte.
  const headText = words.slice(0, i).join(' ');
  const head = [];
  let consumed = 0;
  for (const r of b.runs) {
    if (consumed >= headText.length) break;
    const take = r.text.slice(0, headText.length - consumed);
    head.push({ ...r, text: take });
    consumed += take.length;
  }
  return [
    { t: 'p', runs: head },
    { t: 'p', runs: [{ text: words.slice(i).join(' ') }], cont: true },
  ];
}

/** Reparte bloques en páginas de LPP líneas. */
function paginate(blocks) {
  const out = [[]];
  let used = 0;
  const queue = [...blocks];
  while (queue.length) {
    const b = queue.shift();
    if (b.t === 'break') {
      out.push([]);
      used = 0;
      continue;
    }
    const h = linesOf(b);
    if (used + h <= LPP || out.at(-1).length === 0) {
      out.at(-1).push(b);
      used += h;
      continue;
    }
    const avail = LPP - used;
    if (b.t === 'p' && avail >= 3) {
      const parts = splitParagraph(b, avail);
      if (parts) {
        out.at(-1).push(parts[0]);
        queue.unshift(parts[1]);
        out.push([]);
        used = 0;
        continue;
      }
    }
    out.push([b]);
    used = h;
  }
  return out;
}

// ---------- 3. Composición del libro ----------
const pages = [];
const push = (p) => pages.push({ n: pages.length, ...p });

push({ kind: 'endpaper', chapter: null, section: null, blocks: [] });
push({
  kind: 'title',
  chapter: null,
  section: null,
  blocks: [{ t: 'title', text: bookTitle, subtitle: 'Del motor de 1908 al híbrido y al eléctrico' }],
});
push({ kind: 'toc', chapter: null, section: null, blocks: [] }); // se llena al final

const outChapters = [];
const outSections = [];
let creditsSource = null;

for (const ch of chapters) {
  if (ch.id === 'fuentes') {
    creditsSource = ch;
    continue;
  }
  // Los capítulos empiezan en página nueva.
  let firstOfChapter = true;
  for (const sec of ch.sections) {
    const sceneId = sceneBySection.get(sec.id);
    const head = [];
    if (firstOfChapter) head.push({ t: 'chapter', label: ch.label, text: ch.title });
    if (!firstOfChapter || sec.title !== ch.title) head.push({ t: 'h', text: sec.title });
    const textPages = paginate([...head, ...sec.blocks]);

    if (sceneId) {
      // Texto a la izquierda y escena a la derecha: el texto debe terminar en página par.
      const start = pages.length;
      if ((start + textPages.length) % 2 === 0) push({ kind: 'blank', chapter: ch.id, section: sec.id, blocks: [] });
    }
    if (firstOfChapter) outChapters.push({ id: ch.id, label: ch.label, title: ch.title, firstPage: pages.length });
    outSections.push({ id: sec.id, title: sec.title, chapter: ch.id, firstPage: pages.length });
    for (const blocks of textPages) push({ kind: 'text', chapter: ch.id, section: sec.id, blocks });
    if (sceneId) push({ kind: 'scene', chapter: ch.id, section: sec.id, scene: sceneId, blocks: [] });
    firstOfChapter = false;
  }
}

// RF-44 — Créditos con la atribución sugerida y las fuentes con enlaces.
const attribution = chapters
  .flatMap((c) => c.sections)
  .find((s) => s.id === 'fuente-y-derechos')
  ?.blocks.find((b) => b.t === 'p' && plain(b.runs).startsWith('Atribución'));
const sourceList = creditsSource?.sections[0]?.blocks.find((b) => b.t === 'list');
const links = (sourceList?.items ?? [])
  .map((item) => {
    const url = item.match(/https?:\/\/\S+/)?.[0];
    return url ? { label: item.replace(url, '').replace(/\.\s*$/, '').trim(), href: url } : null;
  })
  .filter(Boolean);
if (pages.length % 2 === 1) push({ kind: 'blank', chapter: null, section: null, blocks: [] });
outChapters.push({ id: 'creditos', label: '', title: 'Créditos y fuentes', firstPage: pages.length });
push({
  kind: 'credits',
  chapter: 'creditos',
  section: 'fuentes',
  blocks: [
    { t: 'chapter', label: '', text: 'Créditos y fuentes' },
    ...(attribution ? [attribution] : []),
    {
      t: 'p',
      runs: [{ text: 'Ilustraciones, modelos 3D y texto: originales de este libro. Ninguna figura se tomó de las fuentes.' }],
    },
    { t: 'h', text: 'Fuentes' },
    ...(sourceList ? [sourceList] : []),
  ],
  links,
});

// Índice impreso (página 2).
const sceneEntries = pages
  .filter((p) => p.kind === 'scene')
  .map((p) => ({ label: `${p.scene} · ${outSections.find((s) => s.id === p.section)?.title ?? ''}`, page: p.n, scene: true }));
pages[2].blocks = [
  { t: 'chapter', label: '', text: 'Índice' },
  { t: 'toc', entries: outChapters.map((c) => ({ label: c.label ? `${c.label}. ${c.title}` : c.title, page: c.firstPage })) },
  { t: 'h', text: 'Páginas con 3D' },
  { t: 'toc', entries: sceneEntries },
];

const book = {
  title: bookTitle,
  generated: new Date().toISOString(),
  chapters: outChapters,
  sections: outSections,
  pages: pages.map(({ ...p }) => ({ ...p, blocks: p.blocks.map(({ cont, ...b }) => b) })),
};
writeFileSync(output, JSON.stringify(book, null, 1));
console.log(`book.json: ${pages.length} páginas, ${outChapters.length} capítulos, ${sceneEntries.length} escenas → ${output}`);
for (const p of pages) console.log(String(p.n).padStart(3), p.kind.padEnd(8), p.section ?? '', p.scene ?? '');
