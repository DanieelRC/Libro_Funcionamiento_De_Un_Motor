# Libro 3D interactivo del motor — gasolina, híbrido y eléctrico

A 3D book open on a table. You read it page by page, and on the pages that explain a part a model rises out of the paper like a pop-up book. MVP + F2 delivery for the requirements document dated 22 nov 2026: all 12 scenes and every RF.

## Requirements

- Node.js 20 or later (tested with Node 23).

## Usage

```bash
npm install
npm run build:book   # RF-01: resumen/resumen.md → public/content/book.json
npm run dev          # development server at http://localhost:5173
npm run build        # book.json + typecheck + dist/index.html (single self-contained file)
npm run preview      # serves dist/ at http://localhost:4173
```

The deliverable is **`dist/index.html` + `dist/content/`** (RNF-10). It works served as static files (Vercel, GitHub Pages). Opening `index.html` directly with `file://` does not work, because the browser blocks `fetch` of `content/`.

## Preparation script (RF-01)

`scripts/build-book.mjs` reads the summary in Markdown and writes `public/content/book.json` with chapters, paragraphs, notes, tables and the source section of each page. Run it again after every edit to the summary.

Markdown conventions:

| Markdown | Result |
|---|---|
| `# Título` | Book title |
| `## Capítulo N. Título` | Chapter (starts on a new page) |
| `### Sección {#id}` | Section; `id` links it to `scenes.json` |
| Paragraph that starts with `**Hoy:**` or `**Nota:**` | Handwritten margin note (RF-04) |
| GFM table | Printed table (rows can be tapped in C-01/C-02) |
| `<!-- salto -->` | Forced page break |

The script estimates text density so that each scene page falls on the right-hand page, with its text on the left. If it needs to, it adds a "Notas" page.

## Content

- `resumen/resumen.md`: original text, written from Faurote (1908, public domain) and fueleconomy.gov.
  **Check:** the figures in the energy table and the full bibliographic reference for Faurote (title and link are pending, marked as such in Fuentes).
- `public/content/scenes.json`: the 12 scenes (parts, modes, flows, explode axes, equivalents).
- `public/content/figures/*.svg`: original ink illustrations (RF-02).
- `public/content/glossary.json`: glossary (RF-10).

## «Explora el coche» (proposal, beyond the requirements document)

A separate mode (🚗 button in the top bar and on the home screen, or `#explorar` / `#explorar/<pieza>`): a modern 4-cylinder gasoline car on the table next to the book.

- Open the hood, open the engine block (pistons, rods, crankshaft, camshaft, valves and spark plugs move with a single crank angle), Rayos X to see under the body, start the engine.
- 35 parts in 10 systems. Each card has three layers: «En una frase», «Cómo funciona» and «Con qué trabaja» (chips that jump to the related part), plus a technical fact, «Hoy vs. 1908» and «Leer en el libro».
- Learning aids: four animated flows (air, gasoline, electricity, water), the guided tour «Cómo arranca el coche» (13 steps) and «Pruébate» (12 questions answered by tapping the part).
- Book scenes with an equivalent part show «🚗 Ver en el coche».
- Content: `public/content/car.json`; code: `src/explorer/` (`CarScene` extends `SceneBase`).

## Adding a scene (RF-03)

1. Add the entry to `scenes.json`, with `section` equal to the `{#id}` of the summary section.
2. Create `src/scenes/builders/<id>.ts`, extending `SceneBase`, and register it in `SceneRegistry.ts`.
3. Run `npm run build:book`. The reader needs no changes.

To replace a procedural part with a glTF model, use `replacePartWithGltf(scene, partId, url)` (`src/scenes/parts/gltf.ts`).

## Architecture (section 4)

| Module | File |
|---|---|
| BookRenderer | `src/book/BookRenderer.ts`, `src/book/PageCurl.ts` (curl shader) |
| PageComposer | `src/book/PageComposer.ts`, `src/book/TextureCache.ts` |
| SceneRegistry | `src/scenes/SceneRegistry.ts`, `src/scenes/SceneBase.ts`, `src/scenes/builders/*` |
| PopupController | `src/popup/PopupController.ts` |
| PartInteraction | `src/interaction/PartInteraction.ts`, `src/interaction/Callouts.ts` |
| FlowParticles | `src/flow/FlowParticles.ts` |
| UI | `src/ui/*` |
| Router and Storage | `src/router/Router.ts`, `src/router/Storage.ts` |
| Rendering style | `src/render/InkMaterial.ts` (toon, inverted-hull outline, hatching, contact shadow) |
| No WebGL | `src/fallback/NoWebGL.ts` |

Stack: Three.js r187, GSAP 3, Vite 8 with `vite-plugin-singlefile`, strict TypeScript. No backend.

## Verification from the console

`window.libro.debug()` returns the current page, the textures in GPU, `renderer.info.memory`, the part numbering, and, in C-02, the blue share per car.

## Skills installed in `.claude/skills/`

These skills were reviewed before copying (Markdown only, plus two Python scripts that use the standard library only):

- threejs-* (cloudai-x/threejs-skills, MIT, commit 0e18186)
- three-best-practices (emalorenzo/three-agent-skills, MIT, f950f95)
- 3d-paper-material (MengTo/Skills, MIT, 6f5ed48)
- gsap-scrolltrigger and web3d-integration-patterns (freshtechbro/claudedesignskills, MIT, 1da73fe)
