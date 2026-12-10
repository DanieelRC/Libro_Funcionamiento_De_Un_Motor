# Contexto para una IA desarrolladora — Libro 3D interactivo sobre inteligencia artificial

Documento de entrada. Léelo completo antes de escribir código. Describe (1) qué es el proyecto de referencia, (2) qué quiero construir ahora, (3) las tecnologías y la arquitectura que debes reutilizar, (4) el catálogo de escenas propuesto y (5) las lecciones aprendidas del proyecto anterior.

**Proyecto de referencia (ya publicado y funcionando):** «Cómo funciona un motor» — https://danieelrc.github.io/Libro_Funcionamiento_De_Un_Motor/ — código en https://github.com/DanieelRC/Libro_Funcionamiento_De_Un_Motor. Tómalo como plantilla: mismo formato, otro tema.

> Instrucción para la IA. Cada requerimiento tiene un ID (RF-xx, RNF-xx, S-xx). Implementa en orden de prioridad (MVP primero, luego F2), reporta qué IDs quedan cubiertos en cada entrega y no inventes funcionalidades fuera de este documento sin marcarlas como **Propuesta**. Si algo es ambiguo, pregunta antes de construir.

---

## 1. Qué quiero

Un libro 3D interactivo, publicado como sitio estático, que enseñe **cómo funcionan los algoritmos de aprendizaje automático (ML) y otras ideas de inteligencia artificial** a alguien sin formación previa, sin perder el detalle visual de las animaciones.

El formato es el mismo del libro del motor:

- Un libro abierto sobre una mesa de madera. Se lee página por página con animación de pasar hoja.
- En las páginas que explican un concepto, un **modelo 3D emerge del papel** como en un libro pop-up. Antes de emerger, la página muestra su ilustración 2D en tinta.
- Estilo de libro de texto técnico impreso: papel crema, tinta casi negra, rayado, notas manuscritas al margen, un único color de acento azul.
- Un **modo aparte de exploración** (equivalente a «Explora el coche»): un modelo grande e inspeccionable que se abre por capas y donde cada componente se toca para ver qué hace, cómo lo hace y con qué otros componentes interactúa.

**Idea clave de aprendizaje:** lo que se enseña como texto se ve también moverse. Por ejemplo, el descenso del gradiente se lee en la página y se ve como una bola rodando por una superficie de error.

Fuera de alcance (v1): backend, cuentas, entrenar modelos reales en el navegador con datos del usuario, audio, comparación de productos comerciales (ChatGPT, etc.), código para copiar y pegar.

---

## 2. Qué se reutiliza tal cual del proyecto de referencia

No reescribas lo que ya existe. Copia el repositorio y cambia **contenido y escenas**; el lector, el libro, la UI y el despliegue se mantienen.

| Parte | Archivo(s) | Cambia |
|---|---|---|
| Libro 3D, mesa, apertura, paso de hoja con curvatura en shader | `src/book/BookRenderer.ts`, `PageCurl.ts` | No |
| Composición de página en canvas 2D (texto, notas, tablas, leyenda, pie de figura, glosario subrayado) | `src/book/PageComposer.ts`, `TextureCache.ts` | Solo textos fijos de la portada |
| Pop-up, cámara, órbita limitada | `src/popup/PopupController.ts` | No |
| Selección de piezas, llamadas numeradas, fichas, explosionado, vista de corte, piezas retirables | `src/interaction/*`, `src/scenes/SceneBase.ts` | Se reinterpreta (ver §6) |
| Partículas de flujo sobre curvas | `src/flow/FlowParticles.ts` | No |
| Estilo de tinta (toon, contorno, rayado, líneas discontinuas) | `src/render/InkMaterial.ts` | Paleta (ver §5) |
| UI, índice, búsqueda, glosario, ajustes, modo lectura, fallback sin WebGL | `src/ui/*`, `src/fallback/*` | Cadenas de texto |
| Enlace profundo, almacenamiento local | `src/router/*` | Nombre de la ruta del explorador |
| Pipeline Markdown → `book.json` | `scripts/build-book.mjs` | No (ver §7) |
| Despliegue GitHub Pages | `.github/workflows/pages.yml` | No |
| Motor de pasos (flujos guiados, recorrido, prueba) | `src/explorer/StepPlayer.ts`, `ExplorerUI.ts`, `Explorer.ts` | Se generaliza (ver §6) |

---

## 3. Tecnologías (inventario verificado del proyecto de referencia)

**Runtime**
- **three 0.187** — motor 3D (WebGL). Sin PBR, sin sombras por shadow map, sin postprocesado: todo es sombreado plano y contorno.
- **gsap 3.15** — timelines y tweens (pop-up, cámara, apertura del libro, aparición escalonada de piezas). Se usa `gsap.globalTimeline.timeScale` para la velocidad del usuario. ScrollTrigger **no** se usa.
- **OrbitControls** (de `three/examples/jsm`) — órbita con límites (±60° horizontal, 15–75° vertical en escenas; 360° en el explorador).
- **@fontsource/eb-garamond** (cuerpo, serif) y **@fontsource/caveat** (notas manuscritas), autoalojadas e incluidas en el bundle. Hay que precargarlas con `document.fonts.load` antes de componer el canvas.
- Sin React ni framework de UI. La UI es DOM creado desde TypeScript sobre un único `<canvas>`.

**Build y herramientas**
- **Vite 8** + **vite-plugin-singlefile** → un solo `dist/index.html` autocontenido; los JSON y SVG de `public/content/` se cargan con `fetch` en runtime (por eso `file://` no funciona: hay que servirlo).
- **TypeScript 7** estricto (`strict`, `noUnusedLocals`, `noUnusedParameters`, `noImplicitOverride`, `noEmit`; Vite transpila).
- **marked 18** — solo para el script `build-book.mjs`.
- Scripts: `build:book`, `dev`, `typecheck`, `build` (= libro + typecheck + vite), `preview`.

**Despliegue**
- **GitHub Actions + GitHub Pages**: en cada push a `main`, `npm ci` → `npm run build` → sube `dist/`. En Vite, `base: './'` para que funcione bajo la subruta de Pages. Requiere activar manualmente en Settings → Pages → Source: **GitHub Actions** la primera vez.

**Técnicas de render que debes conocer**
- Sombreado toon con 3 tonos (`MeshToonMaterial` + `DataTexture` de gradiente), **contorno por casco invertido** (shader con `BackSide`, grosor constante en pantalla), aristas con `EdgesGeometry`, líneas discontinuas para piezas «fantasma», **rayado diagonal por shader** (`gl_FragCoord`), **planos de recorte** locales con caras de corte rayadas.
- Páginas compuestas en `CanvasTexture` de 1448×2048 px; el texto vive dentro del libro 3D.
- Hoja que gira con vertex shader propio (curvatura analítica, sombra dinámica).
- Partículas como un solo `THREE.Points` por escena (hasta 900), posiciones actualizadas en CPU a lo largo de `CatmullRomCurve3`; núcleo y halo en fragment shader.
- Geometría **procedural** (Lathe, Extrude, Tube, Shape, BufferGeometry a mano). Hay un gancho para sustituir por glTF más adelante (`scenes/parts/gltf.ts`) sin tocar la escena.

**Accesibilidad y robustez**
- Toda pieza/llamada es un `<button>` enfocable con Tab y con `aria-label`; descripción de cada escena en una región `aria-live`; diálogos nativos `<dialog>`; contraste AA.
- `prefers-reduced-motion`: transiciones a fundido, partículas detenidas.
- `localStorage` envuelto en try/catch; enlace profundo `#p=<n>` con `history.replaceState`.
- Sin WebGL: el libro se lee en modo lectura con las ilustraciones SVG como imágenes.

---

## 4. Arquitectura y contratos de datos (no los rompas)

Todo es **dirigido por datos**: añadir una escena no debe tocar el lector.

1. **Contenido:** `resumen/resumen.md` → (`npm run build:book`) → `public/content/book.json`.
2. **Escenas:** `public/content/scenes.json` declara cada escena (piezas, modos, flujos, vectores de explosión, fichas). El código solo aporta la geometría y la animación en `src/scenes/builders/<id>.ts`, que extiende `SceneBase`.
3. **Registro:** `src/scenes/SceneRegistry.ts` mapea `id → clase`.
4. **Explorador:** `public/content/<modelo>.json` (en el proyecto de referencia, `car.json`) con sistemas, piezas, flujos, recorrido y prueba; `CarScene` extiende `SceneBase` generando un `SceneDef` sintético desde ese JSON.

Formato de una escena en `scenes.json`:

```json
{
  "id": "A-03",
  "section": "descenso-del-gradiente",
  "priority": "MVP",
  "title": "Descenso del gradiente",
  "figure": { "number": 3, "svg": "figures/a-03.svg", "caption": "Una bola rueda cuesta abajo por la superficie del error" },
  "instruction": "Mueve la tasa de aprendizaje (3) y mira si la bola se pasa del valle",
  "timeScale": "Cada paso mostrado es una actualización de los pesos",
  "description": "Texto para lectores de pantalla (aria-live)",
  "modes": [ { "id": "small", "label": "Paso pequeño" }, { "id": "good", "label": "Paso adecuado", "default": true }, { "id": "big", "label": "Paso grande" } ],
  "parts": [ { "n": 1, "id": "surface", "name": "Superficie del error", "explode": [0,0,0], "card": "…", "tech": "…", "today": "…" } ],
  "flows": [ { "id": "ball-path", "curve": [[0,0.5,0],[0.1,0.3,0]], "modes": ["good"], "color": "ink-blue", "count": 24, "speed": 0.5 } ]
}
```

Reglas que el código **no** valida y tú sí debes cuidar:
- El `section` de la escena debe coincidir **exactamente** con el `{#id}` de la sección en el Markdown; si no, la página de la escena no se coloca.
- `SceneBase.addPart(id, …)` lanza error si el `id` no existe en `scenes.json`, pero no avisa si una pieza del JSON nunca se construye. Verifica con un script que recorra el JSON.
- Los números de las piezas (leyenda impresa, llamada y ficha) salen de `partNumber()`; si el número cambia por modo, usa `nByMode`.
- Convención de IDs: escenas `A-NN` (algoritmos) y `E-NN` (explorador/comparaciones); figuras en minúscula (`a-03.svg`); IDs de pieza en slugs sin tildes.

---

## 5. Dirección visual (se conserva; solo cambia el significado de los colores)

Libro de texto técnico impreso cuyas ilustraciones cobran volumen. Papel crema, tinta casi negra, rayado gris, notas manuscritas al margen en azul tinta.

| Elemento | Proyecto de referencia | Libro de IA |
|---|---|---|
| Azul tinta (único acento) | Partículas de aire, gases, energía | **Datos que fluyen**, activaciones, resaltados, notas manuscritas |
| Rojo apagado (solo escenas de comparación) | Energía perdida como calor | **Error / pérdida (loss)**, predicciones equivocadas, gradiente que corrige |
| Notas «Hoy» y «Nota» | 1908 vs. hoy | «Intuición» (analogía simple) y «Ojo» (error común); «Hoy» para cómo se usa en la práctica actual |
| Piezas numeradas con línea guía | Cilindro, válvula… | Componentes: neurona, peso, capa, centroide, hoja del árbol… |
| Pie de figura con escala | «100 veces más lento» | «Cada partícula es un dato», «1 paso = 1 actualización» |
| Interruptor con óvalo manuscrito | Admisión / Compresión… | Modos: «Sin entrenar / Entrenando / Entrenado», «k = 2 / 3 / 5», etc. |

Todas las figuras 2D en SVG son **propias**, en el estilo de tinta del libro (trazo `#1d1b18`, rayado a 45°, texto en Caveat). No uses diagramas de libros de texto ni de internet.

---

## 6. Cómo se reinterpreta «pieza» en un libro de IA

En el motor, una pieza es un objeto físico. En IA, un **componente** es un elemento del algoritmo representado como objeto 3D en un diorama sobre una base blanca con lados rayados:

- **Datos** = esferas pequeñas (por ejemplo, azules y grises según clase). **Pesos / conexiones** = tubos cuyo grosor muestra la magnitud. **Neuronas / nodos** = esferas o cilindros. **Capas** = placas apiladas. **Superficies** (error, decisión) = mallas con rayado.
- **Flujos animados** = datos que avanzan (entrada → capas → salida) o gradientes que regresan (retropropagación, en rojo).
- **Explosionado** = separar capas o etapas. **Vista de corte** = ver el interior de una capa o de una atención. **Pieza retirable** = quitar un elemento y ver el efecto (por ejemplo, quitar una capa oculta o el término de sesgo).
- **Modos** = estados del algoritmo (antes/después de entrenar, valores del hiperparámetro).

### Modelo explorador (equivalente de «Explora el coche»)

Propuesta: **«Explora una red neuronal»** — un modelo 3D grande, abierto por capas, con tres niveles: *sistemas* (datos de entrada, capas, función de pérdida, optimizador, salida) → *componentes* → ficha. Mantén exactamente los cuatro apoyos de aprendizaje que ya funcionan:

1. **Ficha en tres capas:** «En una frase» (sin jerga), «Cómo funciona» (2–4 frases + su mini-animación) y «Con qué trabaja» (botones que resaltan y saltan a los componentes relacionados).
2. **Flujos guiados** paso a paso: «Sigue el dato» (adelante), «Sigue el error» (atrás), «Sigue la actualización».
3. **Recorrido guiado** «Cómo aprende la red» (≈12 pasos: dato → predicción → error → gradiente → ajuste de pesos → repetir).
4. **Prueba** de ≈12 preguntas que se responden **tocando** el componente en 3D, con pista y repaso final.

Enlaces de ida y vuelta con el libro: cada escena puede decir «Ver en el modelo» y cada ficha «Leer en el libro» (`fromScene` y `book` en el JSON).

---

## 7. Contenido del libro

El texto se escribe en Markdown (`resumen/resumen.md`) y el script lo convierte a `book.json`. Convenciones del script:

| Markdown | Resultado |
|---|---|
| `# Título` | Título del libro |
| `## Capítulo N. Título` | Capítulo (empieza en página nueva) |
| `### Sección {#id}` | Sección; el `id` enlaza con `scenes.json` |
| Párrafo que empieza con `**Intuición:**` / `**Ojo:**` / `**Hoy:**` | Nota manuscrita al margen (hoy el script reconoce `Hoy` y `Nota`; **añade las nuevas etiquetas** en `build-book.mjs`) |
| Tabla GFM | Tabla impresa (las filas pueden ser tocables en escenas de comparación) |
| `<!-- salto -->` | Salto de página forzado |

Si una sección tiene escena, el texto va en la página **izquierda** y la escena en la **derecha**; el script inserta una página en blanco si hace falta.

**Paginación heurística (importante):** el script estima el alto del texto por caracteres (`CPL=54`, `CPL_NOTE=44`, `LPP=25`), no mide el texto real. Si cambias el tamaño de la tipografía en `PageComposer`, recalibra esas constantes o el texto se saldrá de la página.

**Escritura del texto.** Debe ser **original**, en español de México, en frases cortas y con una analogía por concepto. Prohibido copiar párrafos o figuras de libros de texto, cursos o papers. Cita las fuentes en la sección final (se imprime como créditos con enlaces). Todo número o dato histórico debe tener su fuente; si no puedes verificarlo, márcalo para que lo revise la persona.

### Estructura propuesta (ajustable por la persona)

| Cap. | Tema | Escena |
|---|---|---|
| 1 | Qué es aprender de datos (IA vs. ML vs. aprendizaje profundo) | A-01 |
| 2 | Regresión lineal: ajustar una recta | A-02 |
| 3 | Descenso del gradiente y la tasa de aprendizaje | A-03 |
| 4 | Clasificación: regresión logística y frontera de decisión | A-04 |
| 5 | k vecinos más cercanos y k-means (agrupar) | A-05, A-06 |
| 6 | Árboles de decisión y bosques aleatorios | A-07 |
| 7 | Sobreajuste, validación y regularización | A-08 |
| 8 | La neurona y la red neuronal (propagación hacia adelante) | A-09 |
| 9 | Retropropagación: cómo se corrige el error | A-10 |
| 10 | Redes convolucionales: ver patrones | A-11 |
| 11 | Atención y transformadores: cómo «lee» un modelo de lenguaje | A-12 |
| 12 | Aprendizaje por refuerzo (agente, recompensa) | A-13 |
| 13 | Evaluar un modelo (precisión, sesgo, ética) y límites | E-01 |
| — | Explorar una red neuronal (modo aparte) | Explorador |

La persona decide el alcance. Propón primero y espera confirmación antes de producir los 13 capítulos.

---

## 8. Requerimientos funcionales (heredados y nuevos)

Los siguientes ya existen y **deben seguir funcionando** (ver `TRAZABILIDAD.md` del proyecto de referencia): libro cerrado que se abre al tocar la portada, dos páginas en escritorio y una en móvil, paso de página por botones/flechas/deslizar/esquina, indicador de posición, índice + «Páginas con 3D» + glosario + búsqueda, enlace profundo `#p=<n>`, última página leída, modo lectura, ajustes (calidad, pop-up automático, velocidad), pantalla de carga, pantalla completa, página de créditos, y en cada escena: marcador «Ver en 3D», pop-up desde el papel, plegado antes de girar la hoja, órbita con límites, llamadas numeradas, resaltado pieza↔leyenda↔ficha, explosionado, interruptor de modo con óvalo, partículas de flujo, pieza retirable, vista de corte, recorrido «Reproducir» y glosario subrayado.

Nuevos o modificados para este libro:

| ID | Requerimiento | Prioridad |
|---|---|---|
| RF-IA-01 | Cada escena de algoritmo tiene un control **interactivo con parámetro** (control deslizante o botones) que cambia el resultado visible en tiempo real (por ejemplo, tasa de aprendizaje, k, profundidad del árbol, nivel de ruido). El valor y su efecto se anuncian en `aria-live`. | MVP |
| RF-IA-02 | Las escenas de entrenamiento tienen **Entrenar / Pausar / Reiniciar** y un indicador de la pérdida (curva en 2D o barra) sincronizado con la animación. | MVP |
| RF-IA-03 | Los datos de las escenas son **sintéticos y determinísticos** (semilla fija), de modo que dos lecturas del libro muestren lo mismo. | MVP |
| RF-IA-04 | Las matemáticas se muestran **después** de la intuición y en bloques opcionales («Si quieres ver la ecuación»); nunca como única explicación. | MVP |
| RF-IA-05 | El modo «Explora una red neuronal» con ficha en tres capas, flujos guiados, recorrido y prueba (ver §6). | MVP |
| RF-IA-06 | Cada capítulo cierra con «Pruébate» (3–5 preguntas) y «Qué puede salir mal» (error común, límite o sesgo). | F2 |
| RF-IA-07 | Un glosario de ≥40 términos con definición de una frase, subrayado en el texto. | MVP |
| RF-IA-08 | Etiquetas nuevas de notas al margen (**Intuición**, **Ojo**, **Hoy**) en `build-book.mjs`. | MVP |
| RF-IA-09 | Una escena puede declarar su semilla y el número de datos en `scenes.json` (`"seed"`, `"dataCount"`). | F2 |

## 9. Requerimientos no funcionales

Se mantienen todos los del proyecto de referencia: 60 fps en portátil con GPU integrada con una escena abierta; ≥30 fps en un teléfono de gama media de 2023 (pixelRatio máx. 2); carga inicial rápida (texto y figuras por bloques); **solo el pliego actual y sus vecinos en GPU**; cuerpo ≥16 px efectivos o se ofrece el modo lectura; teclado completo, `aria-live`, contraste AA, `prefers-reduced-motion`; Chrome, Edge, Firefox y Safari (incluido iOS); interfaz en español de México; entrega como un `index.html` + `content/`; TypeScript estricto; sin backend.

Adicionales para IA:
- **RNF-IA-01 — Cómputo ligero.** Los algoritmos de las escenas se calculan en el navegador con unas pocas decenas de datos y ≤ unos cientos de pasos. Prohibido cargar modelos reales o librerías de ML. Si una escena necesita más de ~2 ms por cuadro de cálculo, divide el trabajo en pasos.
- **RNF-IA-02 — Honestidad.** Cada escena indica en su pie de figura que es una **simplificación didáctica** y qué se omite (por ejemplo, «una red real tiene millones de pesos»).

---

## 10. Lecciones aprendidas del proyecto anterior (léelas)

1. **Libera siempre la GPU.** Las escenas se crean al abrir y se destruyen al cerrar (`SceneBase.dispose()` + `Disposer`). Verifica recorriendo las escenas 3 veces y comparando `renderer.info.memory`.
2. **Las animaciones no avanzan con la pestaña oculta** (el navegador pausa `requestAnimationFrame`). Para probar, usa `window.libro.pump(n)`; `window.libro.debug()` devuelve página, texturas y memoria. Mantén ambas.
3. **Una sola fuente de medidas** por modelo (`explorer/layout.ts`): carrocería, motor y flujos deben leer las mismas constantes o las piezas no coinciden.
4. **Cuida los contratos de JSON.** Valida con un script que cada ID referenciado exista (partes, pasos, preguntas, `fromScene`).
5. **Texto en SVG:** las ilustraciones usan `font-family="Caveat"`, pero un SVG cargado como imagen puede no heredar la fuente web. No lo verifiqué; si los números de las llamadas se ven en otra tipografía, conviértelos a trazos o incrusta la fuente.
6. **Windows:** consola con tildes corruptas es solo un artefacto de la terminal; los archivos están bien en UTF-8.
7. **Primera vez en GitHub Pages:** activar el origen «GitHub Actions» a mano o el primer despliegue falla con «Resource not accessible by integration».
8. **Skills de terceros:** clona, revisa y copia a `.claude/skills/`; no instales con `npx skills` (envía telemetría). Las útiles fueron: threejs-* (cloudai-x), three-best-practices, 3d-paper-material, gsap-scrolltrigger y web3d-integration-patterns.
9. **No inventes cifras.** El texto de energía del proyecto anterior se tomó de fueleconomy.gov y lo que faltaba se marcó como «Estimación». Haz lo mismo con datos de IA (años, tamaños de modelos, métricas).
10. **Cada entrega** actualiza `README.md` y una tabla de trazabilidad (`TRAZABILIDAD.md`: cada ID → archivo o función), y marca como **Propuesta** todo lo que no esté en este documento.

---

## 11. Criterios de aceptación (MVP)

- [ ] El libro se abre, se lee de principio a fin y `#p=<n>` abre directamente la página de una escena.
- [ ] Todas las escenas MVP emergen del papel, se pliegan al pasar la página y no dejan fugas de memoria tras recorrerlas tres veces.
- [ ] En cada escena con parámetro, mover el control cambia el resultado visible y el texto de `aria-live`.
- [ ] Tocar un componente resalta la pieza, su número en la leyenda y abre su ficha; tocar la leyenda resalta la pieza.
- [ ] El explorador permite abrir cada capa, seguir los tres flujos guiados, completar el recorrido y contestar la prueba.
- [ ] En un teléfono de gama media se mantienen ≥30 fps con una escena abierta.
- [ ] Una captura de una escena muestra el mismo lenguaje visual que el libro del motor: papel crema, contorno de tinta, rayado, llamadas manuscritas, partículas azules y pie de figura.
- [ ] La página de créditos muestra todas las fuentes con enlaces.
- [ ] Sin WebGL, el libro se lee en modo lectura con las ilustraciones 2D.
- [ ] `npm run build` pasa y el sitio se despliega solo al hacer push a `main`.

## 12. Entregables

- `index.html` autocontenido + `content/` (`book.json`, `scenes.json`, `<modelo>.json`, `glossary.json`, `figures/`).
- `resumen/resumen.md` y el script de preparación con instrucciones.
- Código fuente TypeScript con la misma estructura de módulos, `README.md` y `TRAZABILIDAD.md`.
- Repositorio en GitHub con el flujo de despliegue y el sitio publicado.

## 13. Primeros pasos sugeridos para la IA

1. Lee este documento y el repositorio de referencia; confirma qué entendiste en un párrafo.
2. Propón (sin construir todavía) el alcance: cuántos capítulos y cuáles escenas son MVP, y pregunta lo que falte.
3. Con el alcance aprobado: copia el proyecto, cambia el tema y las cadenas fijas, redacta `resumen.md` y `scenes.json` de 2 escenas piloto (A-02 y A-03), constrúyelas y compáralas con el libro del motor.
4. Solo entonces escala al resto de las escenas y al explorador.
