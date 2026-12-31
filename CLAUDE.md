# ARTAL — App de Toma de Medidas / Cotización

App interna de **ARTAL Dominicana** (aluminio y vidrio) para levantar medidas, configurar
elementos (ventanas, puertas, correderas, galandajes, mamparas, barandas, duchas) y generar
un **PDF de Cotización o Fabricación** para el cliente.

## Qué es (arquitectura)

- **Un solo archivo: `index.html`** (~8200 líneas). Sin build, sin dependencias externas salvo
  la fuente Google *Arimo* por CDN (y jsPDF/html2canvas por CDN para el PDF). Todo el CSS va en
  un `<style>` inline y el JS en DOS bloques: un `<script>` clásico (render/lógica, el que prueba
  `verify.mjs`) y un `<script type="module">` (Firebase: auth, sync, inventario — NO lo cubre
  `verify.mjs`).
- Se abre directamente en el navegador (doble clic) o se sube a **GitHub Pages** para usarla en
  iPad. Repo del usuario: `artaldomrd-sudo/mesures-artel` (Pages sirve `index.html` en la raíz).
- **Los dibujos son SVG generados por JavaScript** (strings). No hay imágenes de los elementos.
- Persistencia con **localStorage**:
  - `artal_projects` → proyectos guardados, estructura `{ cliente: { proyecto: jsonData } }`.
  - `artal_live_progression` → autosave del estado actual.
- El logo es `logo.png` (misma carpeta).

## Cómo trabajar / editar

- **Tres áreas, tres sesiones (2026-09-05).** Este repo contiene tres productos que el usuario
  lleva en sesiones separadas de la app de escritorio: **cuaderno** (`index.html`, `verify.mjs`,
  `sw.js`, `manifest.json` — sesión "Artal cuaderno de relevo", rama `planos-2d`), **sistema
  operativo** (`ops/`, `functions/`, `firestore.rules` — sesión "Artal sistema operativo (Panel +
  ERP)", rama `sistema-operativo`) y **sitio web** (`sitio-web/`). El hook
  `.claude/hooks/area-sesion.sh` (UserPromptSubmit) inyecta el área de la sesión en cada mensaje
  leyendo `.claude/session-area/<session_id>`; si un pedido pertenece a otra área, **avisar antes
  de tocar nada** (ver memoria `feedback-aviso-sesion-equivocada`). Producción sigue siendo `main`
  para las tres. `HANDOFF.md` (no versionado) es el traspaso del cuaderno solamente.
  **Sub-área `reuniones` (2026-10-29, Dylan: «dividir la sesión de reuniones para trabajarlo aparte y tenerlo
  siempre a la vista»)**: las reuniones de seguimiento del equipo (`ops/rrhh-reuniones.html`, colección `rrhhReuniones`,
  vista «Mis objetivos») se llevan en la sesión «🤝 Reuniones de seguimiento (equipo)»; traspaso en `HANDOFF-reuniones.md`
  (no versionado). La sesión de sistema no toca ese archivo; la de reuniones no toca el resto de `ops/` sin avisar.
  **Personas externas en Reuniones (2026-11-10, caso Yunairy, contable contratada sin ficha)**: la portada de
  `ops/rrhh-reuniones.html` agrupaba solo por `rrhhEmpleados`, así que una reunión sin empleado no se veía. Ahora
  `externos()` arma, desde `rrhhReuniones`, una tarjeta por nombre sin ficha (id virtual `ext:<nombre>`, etiqueta
  «externo», borde morado) y `personaPorId` reemplaza a `empleadosCache.find` en timeline/plantillas; `baseHeader` deja
  `empleadoId` vacío para un externo (nunca se crea ficha desde aquí). La reunión de Yunairy vive solo en Firestore.
  **Guías visibles al editar + botones arriba (2026-11-11, Dylan: «al editar ya no se ve el texto de introducción; el
  botón Editar está abajo del todo»)**: `renderEditar` muestra las `guia` de sección y de pregunta como texto gris 🔒
  (solo lectura, no se guardan como respuesta; `leerEdit` ya las conservaba), `renderDetalle` lleva «✏️ Editar reunión»
  arriba bajo la cabecera (Eliminar sigue abajo) y el editor tiene Guardar/Cancelar arriba y abajo (`.btn-guardar-reu`,
  los dos se bloquean juntos). El «← Volver» del detalle usa `empSel` (una reunión externa no tiene `empleadoId`).
- **Git: las dos sesiones comparten el MISMO checkout → commitear SIEMPRE directo en `main`, nunca
  `git checkout` a otra rama** (2026-09-07 un commit del cuaderno cayó en `sistema-operativo` porque
  la otra sesión cambió de rama entre dos comandos). Antes de commitear: `git branch --show-current`
  debe decir `main`; `git add` solo de los archivos propios (nunca `-A`); si el push es rechazado,
  `git pull --rebase origin main`. `planos-2d`/`sistema-operativo` quedan como punteros sin uso. El
  sello "Versión AAAA-MM-DD HH:MM" al pie del menú lateral (`#build-stamp`) lo actualiza el hook
  local `.git/hooks/pre-commit` en cada commit que toque `index.html` — sirve para saber qué código
  corre un dispositivo (iPad/app del Dock) cuando "no se ve el cambio".
- Editar `index.html` directamente.
- **SIEMPRE verificar antes de dar por bueno un cambio de dibujo** con `node verify.mjs`
  (ver más abajo). Comprueba sintaxis y renderiza todos los tipos sin error.
- Para revisar un dibujo concreto, se puede rasterizar un SVG con ImageMagick/rsvg y mirarlo.
- **HEIC no se puede decodificar** en este entorno de herramientas: pedir capturas en PNG/JPG.

### Verificación (`verify.mjs`)
`node verify.mjs` extrae el `<script>` clásico de `index.html`, hace un `check` de sintaxis y ejecuta
`renderSVG` para todos los `type` en modo normal y CAD, más fixtures dedicados para Vidrio de Ducha,
Paño Fijo adosado y **Fachada Compuesta** (`fachada_grid`, agregado 2026-09-05: grilla completa con
todos los tipos de celda, fajas subdivididas, tubos no incluidos, planta de 1 hoja izq/der y 2
hojas). Debe imprimir `SYNTAX OK`, `GUARDRAIL exportPDF() OK` y `RENDER OK: 154 FAIL: 0`. Corre en
un sandbox sin `window`/`setInterval`/`Date.now`: todo llamado top-level a esas APIs va con
`if (typeof setInterval !== 'undefined')`.

## Estado / datos

- `cardsState`: objeto `{ id: state }` con cada tarjeta del lienzo. Campos típicos:
  `type, categoria, label, orientacion ('I'|'D'), ancho, alto, cantidad, vidrio, espesor,
  color_vidrio, color_perfil, color_ral, herraje_color, vista, cierre, mosquitera, apertura,
  tipo_aluminio, locked`.
- Categorías (`getCategoriaByType`): `corredera, galandaje, ventana, puerta_vidrio, mampara,
  fachada, fachada_grid, ducha, baranda, cerramiento, cortina`.
- **Paño Fijo "Sin Marco" (usuario 2026-09-30)**: con `fijacion === 'sin_marco'` no hay perfil → sin selector
  de acabado en el menú (`getMenuOpciones` rama fachada), ni en el paño adosado (`buildPanoConfigHtml`;
  `updatePanoState('fijacion')` refresca), ni línea "Acabado" en el resumen.
- **Vidrio de Ducha** (`categoria: 'cerramiento'`, `type: 'ducha_facade'`): `state.paneles` es
  un array; cada panel `{ tipo:'fijo'|'puerta'|'deslizante', ancho, color_vidrio, vidrio,
  espesor, herraje_color, orientacion, tirador, bisagras, cerr_luna, cerr_digital, cerr_piso,
  fijacion:'conectores'|'moldura', moldura_color, moldura }`.

## Elementos disponibles (menú lateral)

- **Ventanas**: `win_abat` (abisagrada), `win_ob` (oscilobatiente), `win_proy` (proyectada),
  `win_souf` (soufflet), `door_abat` (puerta abisagrada de aluminio).
- **Correderas**: `cor2, cor3, cor4_cent, cor4_lat, cor6_cent, cor6_lat`.
- **Galandajes** (plegables): `gal1, gal2_lat, gal2_cent, gal3_3v, gal4_2v, gal4_4v, gal6_3v`.
- **Vidrios y Mamparas**: `ducha_facade` ("Vidrio de Ducha", constructor), `fachada_din`
  ("Paños Fijos") y **`door_flot` "Puerta Flotante (kit botella)"** (2026-09-30, `categoria:
  'puerta_vidrio'`): vidrio templado sin marco con pivote arriba/abajo — **a proporción real** (entrada
  `door_flot` en `PROP_BOX` 80×52 top 5 + `fitPropRect`; el usuario vio 870×2505 dibujada 4:5) con un `case
  'door_flot'` propio en el switch de `renderSVG` (pivotes, tirador y `cerraduraMarks` relativos a
  `bx/by/bw/bh`); en `cadTechnical` se dibuja como `door_glass` con `bisagras` forzado a botella, menú sin
  selector de bisagras (cajita "Kit botella"), resumen "Puerta flotante: vidrio templado sin marco · kit
  botella…" + herrajes/tirador/cerradura; **sin el contorno del color del aluminio** (el `<rect>` del
  `case 'door_glass'` se omite para `door_flot`) y sin línea "Acabado" (tampoco en mampara/puerta de
  vidrio: vidrio sin perfil). **Separación pedida por el usuario**: la puerta de DUCHA es siempre con
  bisagras pared/vidrio; la de kit botella es esta. *(Los items sueltos `mamp_fija`, `door_glass`, `door_slide` ya NO están en el
  menú: viven dentro de "Vidrio de Ducha", pero sus `type` siguen existiendo para proyectos
  guardados y para el dibujo libre CAD.)*
- **Barandas**: `baranda_bal` (baranda con constructor de tramos). *(`ducha_cab` "Cabina de
  Ducha" ya NO está en el menú; el `type` sigue existiendo para proyectos guardados que ya
  la tengan.)*
- **Cortinas/Enrollables** (`categoria: 'cortina'`): `cort_roller` (cortina enrollable),
  `cort_ondas` (Cortina Ondas Perfectas, tipo hotelera, 2026-09-22 — ver subsección propia) y
  `cort_shutter` (persiana de seguridad enrollable — rediseñado 2026-07-30 a partir de una foto
  real, ver detalle en la sección "Cortinas/Enrollables" más abajo) — arrancó solo con estos dos
  por pedido explícito del usuario ("sus características son bien similares"); los otros tipos
  que ya vende ARTAL en
  el sitio web (Ondas, Perma, Roman, Venecianas, Verticales, Zebra) quedan pendientes de agregar
  si hace falta. Producto de tela/PVC, sin vidrio ni perfil de aluminio — ver más abajo.
- **Fachada Compuesta** (`type:'fachada_grid'`, `categoria:'fachada_grid'`, botón "+ FACHADA
  COMPUESTA"): grilla 2D de columnas × filas + fajas + tubos, editada en un pop-up lateral. Es
  la herramienta principal para fachadas desde 2026-08. Ver sección propia más abajo.
- **Plegables** (`type:'pleg'`, `categoria:'plegable'`, botón único "Puerta / Ventana Plegable",
  2026-09-14): puertas/ventanas acordeón. Ver sección propia "Plegables (acordeón)" más abajo.
- **Mosquiteras** (`type:'mosq'`, `categoria:'mosquitera'`, botón único "Mosquitera", 2026-09-22):
  solo tela / fija P92 / corredera P92-E70 / deslizante plisada (Zacundo Systems). Ver sección
  propia "Mosquiteras" más abajo.
- **Especial**: dibujo libre / **CAD** ("Fachada Libre (CAD)", `type:'draw'`): lienzo donde se
  insertan módulos que se pegan con imán (vidrio con vidrio). **DESHABILITADO en el menú desde
  2026-09-14** (pedido del usuario: la Fachada Compuesta lo reemplaza; el botón queda con
  `display:none` y el `type` sigue existiendo para proyectos guardados que lo tengan). Cortinas/enrollables NO participan del CAD
  (mismo criterio que baranda/ducha/cerramiento, que tampoco se insertan ahí).

## Sistema de dibujo (SVG)

- `renderSVG(id)` es el punto de entrada. Deriva a:
  - `renderBaranda` (baranda), `renderDucha` (cabina), `renderFacade` (Vidrio de Ducha),
    `renderFachadaGrid` (Fachada Compuesta), `renderCortina` (cortinas),
    `renderCADProportional` (cuando `id==='temp'`, es decir, módulos del CAD),
    y el `switch` grande para el resto.
- **Proyecciones**: `isoPt` (isométrica), `oblPt` (oblicua), proyecciones de planta a medida.
- **Vidrio**: `glassDefs(uid,color)` define gradiente `glass-${uid}` + sombra; `glassFillStops`
  da el tinte según `color_vidrio` (natural/negro/azul/esmerilado/reflectivo). Paneles:
  `extrudedPanel` (con borde de espesor, perfil de aluminio opaco) y `glassOnlyPanel` (vidrio
  sin marco: mampara/puerta de vidrio, canto de vidrio traslúcido en vez de borde opaco).
  **Paño Fijo** (`fachada_din`) usa `glassOnlyPanel` cuando `state.fijacion === 'sin_marco'`
  (opción "Sin Marco" del menú), igual que mampara/puerta de vidrio.
- **Láminas de Louver (`vidrio === 'louvers'`)**: en vez de vidrio, `louverPanel` dibuja solo
  lamas horizontales — pedido explícito del usuario con una foto de referencia real (puerta
  jalousie de aluminio). Mismo patrón de despacho que `extrudedPanel`/`glassOnlyPanel`
  (`panelFn = vidrio==='louvers' ? louverPanel : (...)`, en los 3 puntos donde se decide qué
  función de panel usar: switch grande de `renderSVG`, `renderCADProportional`, y
  `buildPanoFragment` del Paño Fijo adosado). Usa los mismos placeholders de color
  (`#0A3D62`/`#1c5a85`/`#0d3f5f`) que reemplaza `applyFinish`, así que las lamas y el borde
  siguen el acabado de perfil elegido. **Mismo efecto 3D que `extrudedPanel`** (pedido explícito
  del usuario, "el mismo efecto 3D que el resto de los ítems"): borde de espesor a la derecha y
  abajo (mismas 2 `polyFrom` de `extrudedPanel`, mismo grosor visual `t=2.5`) — sin el reflejo
  de vidrio (`glassReflection`), que no aplica porque no es vidrio. **Primer intento
  (revertido): agregaba también un refuerzo en X por hoja**
  (dividiendo el relleno a la mitad para 2 hojas) — el usuario aclaró que esas diagonales se
  confundían visualmente con la flecha/chevron de apertura que el `case` del tipo ya dibuja
  encima ("solo se mantienen las líneas que representan las puertas como en la original de
  vidrio"): `louverPanel` quedó reducido a marco + lamas, sin ninguna diagonal propia, y
  `getPanelRects`/`glassLayer` volvieron a su versión genérica de siempre (sin dividir en 2
  mitades — ya no hace falta, no hay X que separar por hoja). Cantidad de lamas fija (12) —
  esquemático como el resto de los herrajes de la app, no a escala real de mm.
- **Ventilación tubos 20x40 (`vidrio === 'tubos2040'`, agregado 2026-09-07 a pedido del usuario)**:
  segundo "no vidrio" además del louver — `tubosPanel(uid,x,y,w,h,hMm)` dibuja tubos horizontales
  macizos **A ESCALA REAL** cuando recibe el alto en mm (`TUBO_VENT_MM = {alto:40, hueco:40}`,
  supuesto propio a confirmar: n = cuántos tubos de 40 + hueco de 40 caben, centrados; una faja de
  400 → 5 tubos). Todos los llamadores pasan el alto real: celda/faja/sub-columna de la fachada
  (`cfg.h`), paño adosado (`pano.alto`), tarjeta suelta y plegable (`state.alto`). Sin `hMm` cae al
  reparto adaptativo (1–7 tubos, tubo 45 % / hueco 55 %). Historia: 7 fijos → banda negra en una
  faja baja; 1–7 proporcionales → 2 tubos gordos; ambas fotos del usuario 2026-09-14. El louver
  sigue adaptativo (2–12 lamas, paso ≈ 2.2) dentro del marco, con los placeholders de color que pinta `applyFinish` (toman el
  acabado). Helpers comunes: `esNoVidrio(v)` (louver o tubos: sin grosor ni color de vidrio, cajita
  "Color Tubos/Louvers: {color del encabezado}", mosquitera disponible en puerta abisagrada),
  `panelFnFor(vidrio, glassOnly)` (único despacho de panel usado por `renderSVG`,
  `renderCADProportional` y `buildPanoFragment`) y `noVidrioLabel(v)` (texto de resumen/PDF:
  "Ventilación tubos 20x40 (color)"). Está en los 4 selectores de vidrio (tarjeta suelta, paño
  adosado, fachada global `VIDS` y por celda `VIDCELL`) y en `gridCell`. `verify.mjs` lo cubre.
- **Acabado del perfil**: `applyFinish(svg, color_perfil, color_ral)` reemplaza los azules base
  `#0A3D62 / #1c5a85 / #0d3f5f` por el color del acabado (`FINISHES`, `finishColors`) —
  Natural/Negro/Grafito/Blanco/Madera/RAL/**Inox** (`#c9a876`, tono champagne — agregado a
  pedido explícito del usuario junto con el dibujo de Louver; reconocido también por
  `headerAcabado()` con las palabras "inox"/"champagne"/"champán").
- **Medidas: línea de un extremo al otro (estilo plano técnico)**, no solo texto flotante.
  `dimLineH(x1, x2, y, edgeY, label, fontSize)` (ancho) y `dimLineV(y1, y2, x, edgeX, label,
  fontSize)` (alto) dibujan línea testigo (perpendicular, desde el borde real del elemento hasta
  la línea de medida) + línea principal entre los dos extremos + marcas en 45° + el valor
  centrado — en vez de reusar los chevrones negros de apertura (`arrowL`/`arrowR`), para no
  confundir "cómo abre" con "cuánto mide". `edgeY`/`edgeX` (el borde real de donde parten los
  testigos) se derivan siempre de `getPanelRects(state)[0]`, nunca de una posición fija — un tipo
  ancho (ej. `gal4_4v` sin voltear, borde derecho en x=100) puede acercarse al límite del
  viewBox, así que la línea se ancla `edge + margen` (no una coordenada fija) para no
  superponerse ni salirse. Usadas en: la medida universal ancho/alto de `renderSVG` (después del
  switch grande), los paneles de `renderFacade` (Vidrio de Ducha), y las medidas del Paño Fijo
  adosado (individual de cada paño + el total a la izquierda, ver más abajo).
- **Proporción real del panel — Paño Fijo, Ventanas y Puerta Abisagrada, NO correderas/
  galandajes** (pedido explícito del usuario: "así estaba antes" — no había evidencia de eso en
  el historial de git, pero se implementó igual como pedido nuevo, acotado a estos tipos). El
  resto de la app sigue con el rectángulo esquemático de tamaño FIJO de siempre (dimLineH/V son
  las únicas que reflejan la medida real, como texto) — pero para `fachada_din`, `win_proy`,
  `win_souf`, `win_abat`, `win_ob` y `door_abat`, `getPanelRects(state)` (única fuente, también
  usada por `renderSVG`, `glassLayer`, `composePanos`) ahora llama a `fitPropRect(state)`: ajusta
  el rect del panel al `ancho`/`alto` real cargado, sin deformar, dentro de una caja máxima por
  tipo (`PROP_BOX[type] = {maxW, maxH, top}`). **La caja NO es el tamaño del rectángulo fijo de
  antes** (primer intento: copiar esos números — con medidas reales típicas, ej. puerta
  1800×2200, el panel quedaba chico dentro de esa caja, muy por debajo del espacio real
  disponible). Corregido a pedido explícito del usuario ("agrándalo, no se vea tan pequeño"):
  los números de `PROP_BOX` ahora usan casi todo el espacio real del viewBox (revisado a mano
  para no chocar con la línea de medida de ancho arriba ni con la vista de planta abajo en los
  tipos que la tienen) — `win_proy`/`win_souf` 80×45, `win_abat`/`win_ob`/`door_abat` 65×62 (los
  3 comparten caja, ya que la proporción real es la que ahora determina la forma final, no hace
  falta una caja angosta aparte para puerta), `fachada_din` 84×53. Un ítem angosto y alto se ve
  angosto y alto; uno ancho y bajo se ve ancho y bajo. Sin medida cargada (`ancho`/`alto` = 0),
  cae al tamaño de la caja completa. Piso de tamaño al 25% de la caja máxima para que una
  proporción extremadamente angosta o extremadamente ancha no colapse el dibujo a una línea
  ilegible. El panel **siempre queda centrado en x=50** (`bx = 50 - w/2`) sin
  importar el ancho real — necesario porque el espejo de `orientacion === 'D'`
  (`scale(-1,1) translate(-100,0)`) mira alrededor de x=50; si el panel no quedara centrado ahí,
  el volteo dejaría de coincidir con el dibujo. `renderSVG` deriva su propio `bx,by,bw,bh` local
  de `getPanelRects(state)[0]` en vez de un `if/else` de números fijos, y los `case` del switch
  grande (chevrones de apertura, línea divisora de 2 hojas, rect del Paño Fijo, líneas
  divisorias entre paños, posición de la "F") se reescribieron en términos de `bx/by/bw/bh` en
  vez de coordenadas hardcodeadas — mismas fórmulas geométricas de siempre (ej. el chevron de 1
  hoja sigue siendo "esquina superior → punto medio del borde libre → esquina inferior"), solo
  que ahora parametrizadas. `drawPlanView(type, stateInfo, startX, w)` (vista de planta de
  `win_abat`/`win_ob`/`door_abat`) recibe el mismo `bx`/`bw` del panel real en vez de sus propias
  constantes fijas por tipo, para que la vista de planta quede alineada bajo la elevación sea
  cual sea el ancho real — su posición vertical (`y0=85`, dentro del viewBox más alto
  `hasPlan`) no cambia, y como el panel real nunca puede superar la caja máxima de antes, nunca
  invade ese espacio. **Bug real encontrado al agrandar `PROP_BOX`** (ver más abajo): el radio
  del arco de giro (`r = w*0.875` en la rama de 1 hoja, `r = w/2` en la de 2 hojas) SÍ dependía
  linealmente de `w` sin límite — con las cajas nuevas más anchas (`maxW` hasta 65) un ítem ancho
  con 1 hoja podía generar un radio tan grande que el arco se salía por abajo del viewBox
  (dibujo "cortado", reportado por el usuario con una foto real: ventana 900×700 con el semicírculo
  de giro recortado). El viewBox reserva un espacio vertical FIJO para esta vista (de `y0=85` al
  borde inferior) que no crece con `w` — `maxR = 40` limita el radio a ese espacio disponible en
  las dos ramas (`Math.min(w*0.875, maxR)` / `Math.min(w/2, maxR)`): para anchos normales no
  cambia nada (el radio real ya es menor que el límite), solo comprime el giro cuando el ancho es
  grande. El Paño Fijo adosado (`panoArriba`/`panoAbajo`, ver más abajo) sigue funcionando sin
  tocar nada — ya leía `getPanelRects(state)[0]` dinámicamente, así que se ancla solo al nuevo
  borde real del panel (probado: un paño abajo de una ventana angosta queda correctamente igual
  de angosto).
- **Hoja principal en abisagradas de 2 hojas (2026-09-16)**: `state.hoja_principal` `'der'` (default) |
  `'izq'` (select "Hoja principal" en `door_abat`/`win_abat`, solo con apertura `_2`; en la fachada,
  fila "Hoja ppal." de puerta/ventana 2 hojas, `cfg.hoja_principal`). Se materializa con
  `manijaPrincipal(x, y, w, h, principalDer, flipped)`: barra vertical negra junto al montante
  central, del lado de la principal — en la tarjeta suelta con `orientacion 'D'` el dibujo va
  espejado, así que recibe `flipped=isD` para quedar del lado correcto en pantalla. Resumen: "Hoja
  principal (manija): Derecha"; fachada: "hoja principal der. (manija)".
- **Semi-fijo junto a la puerta abisagrada (usuario 2026-10-20, obra Toni)**: `door_abat` de 1 hoja acepta
  `semifijo:'si'` + `semifijo_ancho` (mm; vacío = mitad): segunda hoja con bisagras en la jamba OPUESTA, que abre en el
  mismo sentido que la puerta y lleva **pestillos arriba y abajo en vez de manija**. Helpers junto a `manijaPrincipal`:
  `tieneSemifijo(cfg)` (solo con apertura de 1 hoja), `semifijoFrac(cfg, totalMm)` (fracción del ancho que ocupa la
  PUERTA, acotada 0.15–0.85) y `semifijoSymbol(x, y, w, h, frac, puertaIzq, dash, kmm)`: **marco de aluminio por hoja** (banda `evenodd` de
  ≈ 50 mm a escala con placeholder `#0A3D62` → doble montante en la unión; usuario 2026-10-20 con captura: "parece una
  puerta solo de vidrio"), chevrones de las dos hojas con vértice en la unión, manija en la puerta y 2 **pestillos tipo
  pasador** en el semi-fijo (varilla vertical que entra en el cabezal / umbral + pomo horizontal; "parecían conectores").
  **Manija y pestillos van del COLOR DEL ACABADO con contorno negro fino** (placeholder `#0A3D62` + `stroke #111 0.35`;
  usuario 2026-10-20: "en una puerta blanca los accesorios son blancos") — también `manijaPrincipal` de las 2 hojas.
  **Nota en el resumen** ("agrega nota de accesorios blancos… y de cualquier color cuando seleccionamos un color"): la
  tarjeta suelta de `door_abat`/`win_abat`/`win_ob` dice "Accesorios (manija[, pestillos del semi-fijo], bisagras):
  Blanco / RAL 7016 / …, del mismo color que el perfil" (junto a la línea Acabado) y en la fachada `specList` de
  puerta/ventana/osci agrega "accesorios (manija, pestillos, bisagras) negro, color del perfil" — calculado dentro de
  `specList` (no usar `acabadoTxt`, que se declara después: TDZ real encontrado, `verify.mjs` no ejecuta
  `generateSummary`). Tarjeta suelta: base con la
  puerta a la izquierda (el espejo `orientacion 'D'` la pasa a la derecha), select "Sin / Con semi-fijo" + input de ancho
  (ambos regeneran el menú), planta = `drawPlanView(..., split)` con la apertura pasada a `_2` → `planViewAbatible`
  admite `opts.split` (fracción de la hoja izquierda; radios distintos por hoja); resumen "Semi-fijo al lado de la
  puerta: 400 mm (puerta 1100 mm) · …". Fachada Compuesta: celda `puerta` de 1 hoja con filas "Semi-fijo" y "Ancho
  s-fijo" (`cellCfgFull('semifijo')`), `gridCell` usa el mismo símbolo con la puerta del lado contrario a `lado`,
  `gridColPlan` pasa `split` según `lado`, y `specList` agrega "+ semi-fijo de 450 mm (puerta 1050 mm) · …".
  `verify.mjs`: suelta I/D × adentro/afuera × ancho dado/mitad + celda de fachada izq/der (RENDER OK: 292).
- **Puerta abisagrada con PANELES: rellenos por panel, travesaños / montante, tipologías y tirador (Dylan 2026-12-05, maqueta
  validada + 4 fotos reales + foto de la chapa machihembrada)**. Solo `door_abat` (1 y 2 hojas, con semi-fijo) y la celda `puerta` de la
  Fachada Compuesta; ventanas y correderas no cambian. Bloque «PUERTA ABISAGRADA: RELLENOS POR PANEL…» del script clásico (antes de
  `gridCell`). **Modelo**: `state.hoja_layout = { cols: [{ w, filas: [{ h, relleno, vidrio, espesor, color_vidrio, dir }] }] }` con w/h
  FRACCIONES de la hoja (`doorLayout(st)` normaliza; sin layout o 1×1 vidrio = vidrio corrido de siempre, `doorLayoutActivo` falso →
  dibujo byte a byte idéntico al anterior, probado); `relleno` ∈ `DOOR_RELLENOS` (vidrio | alucobond | chapa | louvers | tubos2040);
  `dir` 'h'|'v' = sentido de las lamas de la chapa (foto de Dylan: tablas ≈ 100 mm que encajan una en otra, `chapaPanel` con ranura
  sombra + filo de luz a escala si hay `kmm`); `alucobondPanel` = panel liso del acabado con brillo diagonal; louver/tubos reusan
  `louverPanel`/`tubosPanel`. `state.tirador` manija (default; **las puertas nuevas llevan `tirador:'manija'` y el dibujo muestra la
  manija en el borde libre**; las guardadas antes tienen `''` y no cambian) | barra60 | barra120 | redondo (`tiradorHoja`, color del
  acabado + contorno negro; en 2 hojas va junto al montante en la hoja principal; en el semi-fijo `semifijoSymbol` recibe el tirador).
  `state.tipologia` = id de `DOOR_TIPOLOGIAS` (9: vidrio corrido, travesaños horizontales (2 → 3 paneles), alucobond con travesaños,
  louver arriba / chapa abajo, franja lateral + travesaños, vidrio arriba / alucobond abajo, louver completa, alucobond lisa, chapa
  machihembrada). **Cada tipología entra BÁSICA (Dylan 2026-12-10, captura «4 paneles claro + tintado» tras bajar a 2 travesaños): solo
  la estructura, sin color de vidrio ni tirador predefinidos** (`doorAplicarTipologia` no toca el tirador); `doorTipologiaDe` marca la
  miniatura solo mientras el layout coincide EXACTAMENTE (ya no existe «(ajustada)»); la línea «Tipología:» del resumen la arma
  `doorDescripcion(st)` desde el layout real («2 travesaños horizontales · 3 paneles de vidrio», «franja izq. · …»), así cambia sola al
  agregar o quitar travesaños; la línea «Hoja:» con medidas por panel termina en «medidas de vidrio por verificar» (son teóricas). Los ids
  viejos `v4_tint`/`franja_acido`/`alu3_barra` de proyectos guardados ya no están en el catálogo: su layout se conserva y se describe igual.
  **Color de vidrio**: «Ácido / esmerilado (opaco)» es UNA opción (valor `esmerilado`; `acido` se acepta como alias al leer, también
  en `glassFillStops`). **Dibujo**: `hojaPaneles(uid, bx, by, bw, bh, L, st, opts)` parte la hoja en celdas (gradiente propio por color
  distinto al base, `doorGlassDefsExtra`), travesaños/montantes como bandas de perfil ≈ 50 mm (`t = 50·kmm`), marco perimetral doble
  como `extrudedPanel`, y con `opts.handles` rects `.door-drag` invisibles; `doorHojasSVG` reparte 1 hoja / 2 hojas / puerta + semi-fijo
  (MISMO layout en cada hoja); en `renderSVG` reemplaza la `glassLayer` de la puerta y con `orientacion 'D'` INVIERTE las columnas
  (`opts.espejo`) para que «franja izq.» quede a la izquierda EN PANTALLA; `gridCell` lo usa en la celda `puerta` (base de vidrio =
  `gridCell.colorVidrio`, puerta a la izquierda salvo `lado:'izq'`) y `gridEspejo` invierte las columnas en la vista interior.
  **Travesaños en vivo**: `doorDragInit(id)` (al final de `addItem`, nueva o restaurada) escucha `pointerdown` en `.door-drag` del
  `#schematic-id`, captura el puntero en el CONTENEDOR (el SVG se redibuja en cada movimiento), convierte el puntero a coordenadas
  locales con la CTM inversa capturada al empezar (vale dentro del espejo y del paño adosado) y reparte la fracción entre las dos filas
  (o columnas) vecinas (mín. 0.06 / 0.1); al soltar redondea a 3 decimales y regenera el menú. Probado con PointerEvents sintéticos (el
  arrastre de la herramienta de navegador no dispara pointer events). **Menú** (`doorMenuHtml`, dentro de `getMenuOpciones` tras «Hoja
  principal»): tira horizontal `.tip-strip` de miniaturas `doorTipMiniSVG` (mismo motor, acabado de la tarjeta; la elegida con borde
  azul), select «N paneles (N−1 travesaños)» (1–6, sobre la columna principal = la más ancha), «Montante: franja izq./der.» + input del
  ancho de la franja en mm, una fila `.door-panel-row` por panel (relleno + vidrio/grosor/color o sentido de las lamas + «H mm», vacío =
  iguales), «⟲ Igual para todos», tirador. Todo pasa por `window.doorUI(id, op, a, b, v)` → `doorLayoutOp` (ops: rows, montante, franja,
  prelleno, pvidrio, pespesor, pcolor, pdir, phfr, igualar; **rows/montante/franja leen el valor del 5º argumento si viene**) →
  redibuja y, si cambian los campos, `regenMenuOpciones(id)` (helper nuevo: regenera `.config-options` y reconcilia por clave,
  saltando `.door-sel`). Los selects de la puerta llevan clase `door-sel` y quedan FUERA del guardado/restauración por índice
  (`selectValues` en `getAppJSON` y `savedData.selects` en `addItem`): salen del estado. **Fachada**: `cellExtra` de `puerta` agrega
  Tipología (select) / Paneles / Montante / Franja mm / una fila por panel / Tirador dentro de un `<div data-lay data-hw data-hh>`;
  `doorLayoutOpEl(this, op, a, b, c)` aplica la operación sobre ese JSON y `gridSetCellCfg(...,'hoja_layout', obj)` lo guarda
  (`cellCfgFull('hoja_layout'|'tipologia')` → `gridFull`; `cellCfgDoor` aplica la tipología a la celda); `cellExtra` recibe ahora el
  ancho real de la celda (5º parámetro `wMm`, columna × span o sub-columna de faja). `gridCeldaAItem` pasa `hoja_layout`/`tipologia`.
  **Resumen/PDF** (`doorResumen(st, wMm, hMm)`): «Tipología: … (ajustada)» · «Hoja: P1 vidrio templado 3/8" natural (1000 × 550 mm) ·
  P2–P4 … negro (…)» (consecutivos iguales agrupados; «mismo reparto en las 2 hojas / en el semi-fijo») · «Travesaños: 3 · Montante
  vertical: franja izq. 30 % (300 mm)» · «Tirador: barra vertical 60 cm, color del perfil»; la fachada (`specList`) lo imprime en
  minúscula. **Partes de fábrica**: `getPartesFabrica` (módulo) agrega «Travesaños / montantes», «Louver»/«Tubos 20x40», «Paneles
  alucobond / chapa» solo si los lleva y quita «Vidrios» si no hay vidrio (`doorPartesExtra`); **pendiente reflejarlo en
  `ops/partes.js` y functions (área sistema)**. **Perfilería** (`perfElemento` ventana): travesaños (ml por hoja) y montante al rol
  del perfil; vidrio POR PANEL (n medidas, «panel P2 del semi-fijo»); alucobond/chapa/louver/tubos como accesorios en m².
  `verify.mjs`: 9 tipologías × (1 hoja I/D, 2 hojas, semi-fijo), layout personalizado (franja der. + chapa vertical + tubos + ácido,
  con paño adosado), lógica del editor, resumen, partes y perfilería, y 3 celdas de fachada × lado × vista (RENDER OK: 357). Probado en
  navegador: las 4 puertas de las fotos + chapa 2 hojas blanca + vidrio/alucobond con semi-fijo, menú, pop-up de la fachada (franja
  400 mm, P2 → chapa), resumen, recarga con el layout guardado; una puerta vieja sin layout se dibuja igual que antes (diff en Node).
- **Paño Fijo con PANELES = las mismas opciones que la puerta (Dylan 2026-12-10, caso Scarlet: «la puerta ya le puse chapas pero
  al paño fijo no me permite elegirlo»)**. `esPanoFijoLayout(st)` = `type === 'fachada_din'`; una «hoja» = cada paño (`doorHojaMm` →
  ancho / `panos`; `doorHojasSVG` dibuja `hojaPaneles` por paño). Tarjeta suelta: `getMenuOpciones` rama fachada agrega
  `doorMenuHtml(id, state, { sinTirador: true })` (miniaturas sin tirador para el PF), `renderSVGBase` usa `doorHojasSVG` cuando
  `doorLayoutActivo` (las líneas divisorias del `case 'fachada_din'` se omiten: cada paño trae su marco; las «F» siguen), `doorDragInit`
  también para `fachada_din`, y el resumen (rama genérica, tras «Unión») imprime `doorResumen` con «Paño: …», «mismo reparto en los N
  paños», «Travesaños: N por paño». Fachada Compuesta: `cellExtra` tiene ahora la función local `doorRowsHtml(obj, wMm, conTirador)`
  (el bloque de Tipología / Paneles / Montante / Franja / filas por panel que antes vivía inline en la celda `puerta`); la celda `pf`
  la agrega tras «Marco» sin tirador, `gridCell` dibuja `doorHojasSVG` con `type:'fachada_din'` y salta las divisiones por `panos`,
  `specList` imprime `doorResumen` para `pf`. `doorPartesExtra` acepta `fachada_din`. `verify.mjs`: PF suelto 2 paños vidrio + chapa
  (I/D), resumen y celda `pf` con layout × lado × vista (RENDER OK: 470). Probado en navegador: suelto (tipologías, 2 paños, chapa
  abajo, resumen) y fachada (filas en el pop-up, P1 → chapa, dibujo y resumen).
- **Oscilobatiente de 2 hojas SIN montante central = 1 OB + 1 semi-fijo batiente (usuario 2026-10-21)**: la OB de 2 hojas
  normal (`adentro_2`) lleva montante central y permite doble ventilación en modo oscilo; hay clientes que no quieren
  perfil en el centro → `apertura: 'adentro_2sf'`: una hoja oscilobatiente (`hoja_principal` = lado de la OB, vista de
  adentro) y la otra semi-fija SOLO batiente con pestillos arriba y abajo; abiertas las dos en batiente el hueco queda
  libre. `obSemifijo(cfg)`, `obSemifijoSymbol(x,y,w,h,obIzq,frac,dash,kmm)` = `semifijoSymbol` (marco por hoja, chevrones,
  manija en la OB, pestillos en la semi-fija) + triángulo de abatir sobre la hoja OB; ancho del semi-fijo = `semifijo_ancho`
  (vacío = mitad, `semifijoFrac`). Tarjeta suelta: select "Hojas" con 3 opciones (1 hoja / 2 OB con montante / 2 sin
  montante), "Hoja OB: Derecha/Izquierda" + ancho del semi-fijo; la OB se dibuja en base con `obIzq = (hp==='izq') !== isD`
  (compensa el espejo 'D' como `manijaPrincipal`); planta = `drawPlanView` con apertura `adentro_2` y `split`. Fachada: celda
  `osci` con la misma opción en "Hojas", filas "Hoja OB" y "Ancho s-fijo"; `gridCell` espeja (OB der. de adentro = izq. en la
  vista exterior), `gridColPlan` pasa `split`. Resumen suelto: "Hojas: 2, sin montante central · Hoja oscilobatiente (manija):
  Derecha, 900 mm · Hoja semi-fija solo batiente: Izquierda, 500 mm, pestillos arriba y abajo · Al abrir las dos en batiente el
  hueco queda libre"; la de 2 OB dice ahora "montante central · doble ventilación en modo oscilo". `verify.mjs`: suelta I/D ×
  lado × ancho + celda de fachada (RENDER OK: 302).
- **Oscilobatiente de 2 hojas (2026-09-16, "solo interior")**: `win_ob` acepta `apertura`
  `'adentro_1'` (default) | `'adentro_2'` (select "Hojas"; nunca hacia afuera) y con 2 hojas el
  mismo `hoja_principal`/`manijaPrincipal`. Dibujo: montante central + chevron y triángulo de
  abatir POR HOJA + manija; planta = `planViewAbatible` con `is2Hojas` (ya lo soportaba). Fachada:
  celda `osci` con filas "Hojas" y "Hoja ppal." (2) o "Lado" (1), `gridCell`/`gridColPlan`/`needs`
  leen `cfg.apertura`. Resumen: "Hojas: 2 (hacia adentro) · Hoja principal (manija): …".
  **La OB SIEMPRE se mira de ADENTRO (usuario 2026-10-16, "urgente")**: tarjeta suelta → `vista` forzada a
  `'adentro'` (al crear, al restaurar en `addItem` y en `getMenuOpciones`), sin selector de vista (cajita fija "Vista
  de ADENTRO (siempre)"); el toggle A LA IZQ/DER se entiende desde adentro. En la Fachada Compuesta (que es vista
  EXTERIOR) la celda `osci` define `lado` y `hoja_principal` vistos desde adentro y el dibujo los ESPEJA: `gridCell`
  pone el vértice del chevron al lado contrario ("abre a la derecha" → vértice a la izquierda), `manijaPrincipal(...,
  flipped=true)`, y `gridColPlan` usa `hingeLeft: r.lado === 'izq'`; el pop-up dice "Abre a la derecha (vista de
  adentro)" y el resumen "abre der. (vista de adentro)". Puerta/ventana abisagrada de la fachada NO cambian (siguen
  definidas en vista exterior). **Planta de la fachada con OB = vista desde ADENTRO (usuario 2026-10-17: "abajo
  interior y arriba exterior")**: `planAdentro` (hay alguna celda `osci`) → todo el dibujo de la planta (`planG`:
  columnas, huecos del modo suma, ala de esquina, remate) se espeja verticalmente alrededor de la línea de pared
  (`matrix(1 0 0 -1 0 2·planY)`, x intacto = mismo orden de columnas que la elevación exterior), las reservas
  arriba/abajo se intercambian (`arribaNeed`/`abajoNeed`), las etiquetas int/ext quedan fuera del espejo con int
  abajo (ignora `planInterior`) y el título dice "VISTA EN PLANTA (vista de adentro: interior abajo)". Sin OB la
  planta sigue como siempre (interior arriba). La tarjeta suelta de OB ya era así (ext arriba, int abajo).
- **Flechas de apertura: SIEMPRE negras** (`#111`), no cambian con el acabado.
- **Herrajes** (rieles, colgadores, bisagras, tirador, conectores, cerraduras):
  `herrajeCol = herraje_color==='negro' ? '#111111' : '#8d99a4'` (cromado = gris metálico claro,
  NO negro). Definido en `renderSVG`, `renderCADProportional`, `renderFacade` y la capa de riel.
- **Cerraduras**: `cerraduraMarks(edgeX, dir, midY, botY, r, col, luna, dig, piso)` dibuja
  media-luna (semicírculo), digital (teclado con puntos) y piso (rectángulo en la esquina
  inferior del borde de cierre). `dir=+1` si el vidrio está a la derecha del borde, `-1` si a la
  izquierda. Se usa igual en tarjeta normal y en CAD/fachada.
- **Penetración de riel en la Fachada Compuesta** (2026-09-18): fila "Riel suelo" en las celdas
  corredera/galandaje (`cfg.penetracionRiel` `'si'|''`), mm por serie con `gridPenetracionMm(cfg)`
  (`PENETRACION_MM[cfg.alu]`); en el dibujo (solo la fila de abajo de la columna) línea de SUELO
  rayada al pie de la celda y el riel dibujado por debajo del suelo (a escala, mín. 1.6) con su cota;
  en el resumen va PEGADO A LA MEDIDA como en la suelta (`penetracionCelda`: "1900 × 2640 mm + 55 mm
  penetración riel (E200) = 2695 mm alto total hueco", rojo si la serie no tiene dato). No cambia el alto de la fachada (igual que la suelta no cambia `state.alto`). Las
  correderas dentro de una FAJA (arriba/abajo) no llevan riel de suelo: `cellExtra(..., enFaja=true)`
  omite la fila (usuario, mismo día).
- **"+ Penetración riel suelo" (correderas y galandajes, 2026-09-07)**: botón `toggle-btn` junto a
  las medidas (mismo mecanismo que los extras del shutter: `renderShutterExtras` devuelve la fila para
  `categoria` corredera/galandaje y `toggleShutterExtra(id, 'penetracionRiel')` invierte el booleano).
  **Solo información**: NO cambia ninguna medida ni dibuja nada (el usuario lo aclaró explícitamente —
  un primer intento ponía una barra y una nota en el dibujo y se quitó); al cerrar el candado aparece
  "+ penetración riel suelo" en verde justo al lado del alto en la línea "MEDIDAS TOTALES" del resumen
  (y entre paréntesis en los módulos del CAD).
- **Galandaje suelto: reforma 2026-09-07 (pedido del usuario, varios puntos a la vez):**
  - **Proporción real**: `galLayout(state)` (junto a `getPanelRects`) calcula el dibujo a escala en una
    caja `92×40` (top 10): dos anchos — el HUECO (`ancho`) y el **ANCHO DE MARCO/riel**
    (`anchoMarco`, input "Marco:" junto a A/H, solo galandajes) que sobresale del hueco por el lado
    del bolsillo (laterales, según `orientacion`) o por ambos (centrales). Sin marco cargado, sobresale
    un 20% del hueco por lado (esquemático). `getPanelRects` para los 7 `gal*` devuelve el rect del
    hueco (vidrio). `GAL_TIPOS` = nº de hojas/central por tipo.
  - **Elevación única** (`galElevParts`, reemplaza los 7 `case` fijos): paredes = `wallBlock` sobre el
    sobrante del riel; riel arriba/abajo a lo largo del marco; marco de hojas sobre el hueco; flechas
    (laterales hacia el bolsillo, centrales hacia afuera). **"Instalación: por fuera"**: el marco se monta
    4 unidades sobre la pared y el ORDEN de dibujo depende de la vista: vista de afuera → paredes DETRÁS
    del vidrio (`galWallsBehind` se antepone a `glassLayer`); vista de adentro → paredes encima.
  - **Tubos** (`gal_tubo`: `''|'sup'|'lat'|'lat_sup45'`, select "Tubos:" en el menú del galandaje): tubo
    superior horizontal sobre el riel; tubo lateral recto del lado de CIERRE (opuesto al bolsillo; en
    centrales, ambos extremos — supuesto propio, el usuario no precisó el lado); "lateral + horizontal"
    con la diagonal del corte a 45° en la esquina. Color del acabado (placeholders `applyFinish`).
    **El tubo superior horizontal mide SIEMPRE lo mismo que el riel total (ancho de marco)** — regla del
    usuario: se dibuja exactamente de `x0` a `x0+W`, los laterales quedan dentro de ese largo, y el
    resumen dice "largo tubo superior: N mm (= ancho de marco)". **Los tubos van POR FUERA de todo** (regla del usuario,
    lado del tubo lateral confirmado): ni el hueco ni el ancho de marco incluyen el tubo lateral — se dibuja
    pegado por fuera del riel (`x0-tt` / `x0+W`); `galLayout.latL/latR` sirven para correr la cota de alto
    más allá de él; la cota del hueco (abajo) mide el vidrio, la de marco (arriba) mide el riel y arranca
    sus testigos ENCIMA del tubo superior; la planta usa `X0/X1 = marco` (bolsillo + hueco).
    **El tubo lateral también se dibuja EN PLANTA** (usuario 2026-10-05, "que se vea dónde va"): `tubosPlan`
    en `galandajePlan` pone un rect del grosor `gl.tt` por fuera del marco (`X0-tt` si `latL`, `X1` si
    `latR`, ambos en centrales con tubo lateral) que en profundidad **cubre exactamente el ancho del riel** (usuario
    2026-10-20, con captura: "el tubo cubre el ancho del riel", antes iba de pared a pared): de la primera a la
    última vía, mosquitera incluida (lateral: `PT+wbh+vgE` → `glassBandTop+clusterSpan+gt`; central: `mosqY|glassTop`
    → `glassBottom`); como se agrega después del flip, el llamador le pasa la franja ya espejada
    (`PT+planBottom−y`) cuando la planta va espejada. Placeholder `#0A3D62` (toma el acabado) y etiqueta "tubo" en
    vertical por fuera (abajo chocaba con "sheetrock (int)" en centrales).
  - **Planta orientada según la vista**: `galandajePlan` usa el mismo layout (X0/X1 = marco, bolsillos =
    sobrante real, hojas = hueco/n) y `flipV = vista === 'afuera'` (observador abajo: el exterior pasa
    abajo — así "por fuera + vista de afuera" deja la hoja DEBAJO del concreto, como pidió el usuario).
    Dos espejos (instalación por fuera + vista de afuera) se anulan. Etiquetas recolocadas y corregidas:
    sin sheetrock ya no dice "sheetrock (ext)" (dice "exterior").
  - **Cotas**: en el galandaje el ancho del HUECO va DEBAJO del dibujo (`y0+H+5`, texto bajo la línea)
    y el ancho de MARCO arriba en `y=4` (las dos arriba se pisaban — pedido del usuario); alto a la
    derecha del marco completo. Para dejar sitio abajo, `galandajePlan` baja a `PT=78` (antes 66; el
    separador/título de "VISTA SUPERIOR" van relativos a PT) y el viewBox del galandaje pasa a
    `-14 -12 144 132`. La cota del hueco va con el texto DEBAJO de la línea (`y0+H+5`, texto ≈57..63). La cota universal de ancho (`y=4`) se salta la categoría galandaje.
  - **Serie C400 (usuario 2026-10-17, "solo esto de momento")**: solo en CORREDERAS — select de la tarjeta
    suelta (`tipoAluminioHtml`, no en galandajes), `headerAluminio()` la reconoce en TIPO DE MATERIAL, y en la
    Fachada Compuesta `ALU_MASTER` + `ALU_POR_CELDA` de las 6 celdas `cor*`. Sin dato en `PENETRACION_MM` (el
    resumen avisa en rojo si se marca penetración de riel con C400).
  - **Penetración del riel con medida** (`PENETRACION_MM`: E70 45, E100 55, E200 55 según
    `tipo_aluminio`; correderas y galandajes): `penetracionTxt(state)` en la línea MEDIDAS TOTALES del
    resumen: "H: 2200 mm + 55 mm penetración riel (E100) = 2255 mm alto total hueco"; sin serie elegida
    avisa que la elija. No toca `state.alto`, pero **la cota de alto del DIBUJO muestra la altura TOTAL**
    (alto + penetración) en correderas y galandajes — para fábrica es la que importa (usuario
    2026-09-07); el desglose queda en el resumen. El input "Marco (riel):" va en su propia fila
    debajo de Cant/A/H (apretado en la misma fila quedaba medio oculto).
  - Resumen del galandaje: Instalación/Sheetrock, "Ancho de marco (riel): N mm (hueco M mm)", "Tubos: …".
    `medidasSospechosas` valida también `anchoMarco` (< 200 o menor que el hueco).
- **Vista superior (planta) de galandajes**: `galandajePlan(state, uid)`. Reglas validadas:
  el vidrio engancha del **concreto** sin mosquitera y del **sheetrock** con mosquitera (la
  mosquitera ocupa el riel exterior). Instalación "por fuera" = espejo vertical. "Sin sheetrock"
  = solo concreto. Menús del galandaje: Instalación (dentro/fuera), Sheetrock (Sí/No),
  Mosquitera. Centrales cascadean desde el centro hacia los lados; laterales cascadean al pocket.
  **Dos bugs reales corregidos en la rama "lateral" (`gal1/gal2_lat/gal3_3v/gal4_4v`), reportados
  con fotos reales de un `gal2_lat`:**
  1. La hoja más próxima al pocket y la más lejana usaban el mismo sentido de profundidad de
     riel que su posición en X (`d` crudo) — las dos hojas quedaban "del mismo lado" (ambas
     pegadas al muro exterior) en vez de una en cada extremo del hueco del riel. Corregido
     usando `(maxd - d)` en vez de `d` para la profundidad de cada hoja (la posición en X y el
     sentido de la flecha no cambian, solo a qué riel de profundidad va cada una).
  2. La regla de arriba ("el vidrio engancha del concreto sin mosquitera y del sheetrock con
     mosquitera") ya estaba **documentada e implementada en la rama "central"** (`glassGrabsTop`)
     pero **nunca se implementó en "lateral"**: la mosquitera solo se dibujaba con un offset fijo
     y chico (`mosqOff`) pegada a la MISMA agrupación que el vidrio, ambas siempre cerca del
     concreto — el usuario aclaró con un dibujo a mano que la mosquitera debe quedar pegada al
     concreto (engancha de esa pared) y el vidrio, un grupo aparte con un hueco de por medio,
     pegado al sheetrock. Arreglado: `mosqYL(d)` sigue pegada a `bandTop` (concreto); `glassY(d)`
     ahora arranca en un `glassBandTop` propio, separado por un hueco (`clusterSpan + mt + vg`)
     cuando hay mosquitera — sin mosquitera, `glassBandTop === bandTop` (el vidrio vuelve a
     enganchar del concreto directo, comportamiento de siempre, sin hueco, cero regresión). La
     etiqueta "mosquitera (lado ext)" también estaba mal ubicada (pegada a `planBottom`, el lado
     del sheetrock) — corregida al lado del concreto (cerca de `PT`), con el mismo criterio de
     espejo que ya usan `topLabel`/`botLabel` para "Instalación: por fuera".
  3. **Enganche de la pared (usuario 2026-10-05, "urgente", con foto de un gal3_3v por fuera/sin
     sheetrock/vista de afuera)**: el arreglo 1 aplicaba `(maxd − d)` también SIN mosquitera, así que la
     hoja pegada al bolsillo (d=0) quedaba en el riel más LEJANO del concreto y la escalera iba al revés
     (no enganchaba de nada). Ahora `glassY` = `glassBandTop + d·dz` sin mosquitera (d=0 en el riel
     contiguo al concreto) y `(maxd − d)` solo con mosquitera (el vidrio engancha del sheetrock, abajo).
     Además el hueco muro↔primera hoja bajó a `vgE = 0.9` y la hoja d=0 se prolonga dentro del bolsillo
     (`enganche` = min(4, mitad del bolsillo)) para que se vea enganchada. Verificado por coordenadas:
     concreto y=78–81.2, hoja del bolsillo y=82.1 y x hasta 66.7 con el bolsillo desde 62.7.
- **Vista superior (planta) de correderas**: `correderaPlan(state, uid)`, config en
  `CORREDERA_CFG` (y `correderaVias(type)` para la cantidad de "vías"). A diferencia del
  galandaje (bolsillo en la pared), la corredera va en un **marco perimetral** con varios
  rieles paralelos ("vías"), cada hoja superpuesta `OVERLAP` unidades con su vecina (no a
  tope). La mosquitera (si aplica) **nunca es una pieza continua**: son hojas propias que
  replican la posición de las hojas que están en el riel exterior, agregadas en un riel nuevo
  siempre el más exterior de todos. **Reglas confirmadas por el usuario (las 6 validadas)**:
  - `cor2` (modo `pair`, 2 vías) — una hoja por riel; qué lado (I/D) va al riel interior se
    elige con el campo `cor_interior` (select "Hoja interior: Izquierda/Derecha").
  - `cor4_cent` (modo `cent`, 2 vías) / `cor6_cent` (modo `cent`, 3 vías) — las hojas se
    agrupan en pares por distancia al centro; el par más próximo al centro va al riel más
    interior, y así sucesivamente hacia afuera (n/2 rieles en total). Sin toggle de
    orientación ni `cor_interior` (la asignación no depende del lado, es simétrica).
  - `cor3`, `cor4_lat`, `cor6_lat` (modo `stair`, 3/4/6 vías) — una hoja por riel ("N vías"),
    en escalera. **Sin toggle de orientación** (oculto para los 3): el mismo campo
    `cor_interior` decide a la vez qué lado queda más interior Y hacia qué lado cascadea todo
    el conjunto (izquierda = interior = cascada hacia la izquierda). La vista de elevación usa
    `putArrowCorStair` (en vez de `putArrow`/`orientacion`) para que las flechas de arriba
    coincidan siempre con la planta.
  - El `railGap` entre rieles es dinámico (`Math.min(7, 34/(rieles-1))`): con hasta 7 filas
    (6 vías + mosquitera) el espaciado por defecto no entra en el viewBox y se achica solo.
  - `cor6_lat` (6 vías) **no admite mosquitera** (ya usa las 6 vías disponibles): sin selector
    en el menú y con salvaguarda en `correderaPlan()` por si un proyecto guardado la tenía.
  - No usa Instalación/Sheetrock (no hay pared, es marco propio) — solo Mosquitera
    (`state.mosquitera === 'con'`).
  - La cantidad de vías se muestra en la tarjeta, debajo del nombre del tipo, en azul y
    tamaño grande (14px, mismo color que el nombre del tipo) para que se note — igual para
    galandajes: `galandajeVias(type)` / `GALANDAJE_VIAS` (el número ya viene en el propio id
    del tipo: `gal3_3v`→3, `gal4_2v`→2, `gal4_4v`→4, `gal6_3v`→3; `gal1`/`gal2_lat`/`gal2_cent`
    no tienen sufijo, se hardcodean).
  - `correderaVias(type, mosq)` suma 1 vía si hay mosquitera (ocupa un riel extra), salvo en
    `cor6_lat` que no la admite. La galandaje NO suma (la mosquitera ocupa el riel exterior
    existente, no agrega uno nuevo). El div de vías tiene `id="vias-${id}"` y `updateState()`
    lo refresca a mano cuando cambia `mosquitera` (ese texto se genera una sola vez al crear
    la tarjeta en `addItem`, no se regenera solo con el resto del dibujo).

## Tema del plano: render / blueprint / arquitecto (Dylan 2026-12-09, maquetas v2 y v3 validadas)

Dylan: «los planos no están saliendo bien en PDF; quiero modernizarlo, que sea más impactante». Tres maquetas (la primera no le
mostró diferencias reales; la segunda, cuatro lenguajes visuales dibujados a mano; la tercera, el elegido en todos los tipos +
acabados). Decisión: **#1 render de producto para el cuaderno y los PDF (cliente y demás)**, **#3 blueprint para las hojas de
fabricación** (él imagina el taller con pantallas frente a cada puesto: plano completo y luego la hoja de corte de perfiles,
continuidad del calculador de materiales, por hacer), **#2 plano de arquitecto guardado** para que un tercero del SaaS elija su
estilo. Regla firme: **el color del acabado se ve siempre, en los tres**. Memoria `artal-planos-estilos-decision`.
- **Bloque «TEMA DEL PLANO» del script clásico (antes de `FINISHES`)**: `PLANO_TEMAS`, `PLANO_TEMA` (`'render'` default;
  override `localStorage.artal_plano_tema`), `setPlanoTema(t, {sinRedibujar})` (pone `body.plano-bp`, vacía `THUMB_CACHE`,
  `redibujarTodo()`), `aplicarTemaPlano(svg, state)`. **`renderSVG(id)` = `aplicarTemaPlano(renderSVGBase(id), state)`**: el motor
  de siempre pasó a llamarse `renderSVGBase`; geometría, medidas y planta no cambian, solo cómo se pinta. Expuesto en `window`
  (`setPlanoTema`, `planoTema`). La ficha `?orderId=&checklist=fabrica` arranca en blueprint (módulo, antes de `restoreData`);
  `exportPDF` fuerza `render` (`temaPrevPDF`) y lo restaura en el `finally`: **el PDF va siempre en render**.
- **render**: `applyFinish` reemplaza el placeholder principal `#0A3D62` por un **degradado satinado** `url(#finN)`
  (`linearGradient` `userSpaceOnUse` sobre el alto del viewBox: `light` → `main` → `dark` de `FINISHES`; inyectado tras la
  etiqueta `<svg>` o al principio de un fragmento; `flood-color`/`stop-color` reciben el hex porque no admiten `url()`); los
  cantos `#1c5a85`/`#0d3f5f` siguen planos. **Cotas en etiqueta blanca** (`dimEstilo` / `dimPill` / `dimPillW` / `dimTextAttrs` /
  `dimLabel`, usados por `dimLineH`, `dimLineV` y `dimSegH` — en la segmentada solo si el tramo es más ancho que la etiqueta).
  **Chevrones y símbolos de apertura** (paths sin trazo propio del switch grande y del semi-fijo, `RX_CHEVRON`: solo `d`,
  `fill="none"`, dasharray o width) pasan a carbón `#1b2730` con **halo blanco** detrás (`style="stroke-width:4.6px"`); las
  flechas de corrido (grupos `style="stroke:#111…"` de correderas, mosquiteras, cortinas y `gridArrow`) reciben una copia blanca
  más gruesa detrás. Antes esos chevrones heredaban el color del acabado del `style` del root (en una ventana blanca casi no se
  veían).
- **blueprint**: fondo `#0A3D62` + retícula (`bpgrid`, rect del tamaño del viewBox: NO más grande, porque `adaptDrawingToContent`
  y el PDF recortan por `getBBox`), `TEMA_MAPA.blueprint` convierte los neutros del motor (negros de flechas/herrajes, grises de
  textos, pared `#eceef1`/`#c2cad1`, canto `#86a8c4`) a claros; los acabados NO están en el mapa. El marco conserva su color con
  **halo claro** detrás: elementos con `stroke="<main del acabado>"` y los rect/line «desnudos» del switch (`RX_DESNUDO`, solo
  coordenadas). Cotas amarillas `#f6b93b` en mayúsculas; `glassFillStops` devuelve vidrio translúcido claro. CSS
  `body.plano-bp .drawing-area { background:#0A3D62 }` para el espacio de «meet».
- **arquitecto**: `TEMA_MAPA.arquitecto` lleva los neutros a tinta `#12314B`, vidrio plano muy claro (`glassFillStops`), cotas en
  mayúsculas espaciadas y texto fino; el marco sigue con el color del acabado (plano). Sin UI para elegirlo todavía (solo
  `localStorage`), pensado para el selector de estilo del SaaS.
- **Arreglo del PDF (era un error, no un gusto)**: todos los renderers inyectan `<style>… stroke-width: 1.5px</style>` con
  `non-scaling-stroke`; `exportPDF` quitaba el `vector-effect` pero dejaba el `1.5px`, que al rasterizar pasa a 1,5 UNIDADES del
  plano (≈ 3× más grueso que en pantalla, donde el dibujo mide ≈ 3,1 px por unidad): marcos negros gordos y cotas con bolitas
  (capturas de Dylan). Ahora `stroke-width:Npx` del estilo (regla general, flechas, halos) se convierte a `N × 0.32` unidades; los
  `stroke-width` en atributo ya son unidades y no se tocan. `verify.mjs` lo cubre como 8º check del guardrail.
- **Marco MACIZO del color del acabado (Dylan 2026-12-09, maqueta 4 variante B validada: «el marco es una doble línea y el
  centro es blanco; se tiene que apreciar que es negro»)**: `extrudedPanel` dibuja el perfil como BANDA rellena (`marcoBanda`,
  path evenodd con placeholder `#0A3D62` + contorno `#0d3f5f`) de ≈ 50 mm reales (`marcoT(w, h)`: `PANEL_KMM` = unidades por
  mm, que fijan `renderSVGBase` (antes del switch), `gridCell` (por celda), `buildPanoFragment` y `renderCADProportional`; piso
  1.0, techo 13 % del lado menor); `extrudedPanelSides` (PF con 3 lados) y `hojaPaneles` (puerta con paneles) igual. Montante
  central de 2 hojas = `montanteBanda` y cada HOJA lleva su propio marco más fino en el tono CLARO del acabado (`hojasBandas`,
  placeholder `#1c5a85`, `hojaT = 0.7·t`; `MARCO_HOJAS` lo apaga) en abisagradas, OB, proyectada y soufflet, tanto en la suelta
  (capa de vidrio de `renderSVGBase`) como en las celdas `puerta`/`ventana`/`osci`/`proy` de la fachada. **Las líneas de
  apertura van SOLO dentro del vidrio** (`zonasVidrio` → `chevDer`/`chevIzq`/`triAbatir`/`chevProy`; `zona(n)` en la suelta,
  `zonaC`/`zonaO` en la fachada; semi-fijos: chevrones y triángulo de la OB metidos `t` dentro de cada hoja); con marco macizo
  la `<line>` del montante del switch ya no se dibuja. Louvers/tubos y vidrio sin marco siguen como antes (zona = rect entero).
  Correderas, galandajes, plegables y semi-fijos heredan el perímetro macizo sin cambiar de regla. Probado en navegador (9 casos
  + réplica de la rasterización del PDF); `verify.mjs` en verde (RENDER OK: 377).
- **Retoques del cierre del día (Dylan 2026-12-09)**: (1) el botón de plegar el menú vuelve a ir **pegado al canto** del menú
  lateral (`#sidebar-toggle`, `left: 250px`, a media altura para no tapar el nombre de la obra; plegado = pestaña «☰ Menú» a la
  izquierda); los botones `.st-fold`/`.st-menu` de la barra de estado quedan ocultos. (2) **Miniaturas del catálogo** sin vista
  en planta ni cotas y con líneas finas: `THUMB_MODE` (lo pone `thumbSVG`) hace que `renderSVGBase` salte `galandajePlan`/
  `correderaPlan` y `renderMosquitera` su planta; `thumbSVG` quita `plan-view-layer`, líneas y etiquetas de cota y reduce los
  `stroke-width` del estilo (1.5 → 0.8 px, halos a la mitad); `famToggle` recorta el `viewBox` al `getBBox` del dibujo. Pendiente
  que Dylan dicte: acercar más a la realidad la puerta y el paño fijo (la OB es la referencia).
- `verify.mjs`: blueprint y arquitecto sobre 7 fixtures (corredera, OB, puerta con paño, galandaje, paño fijo, fachada compuesta,
  ducha: fondo/cotas/tinta presentes, sin degradado de render) y un render (degradado, chevrón con halo, etiqueta, sin
  `flood-color="url"`): RENDER OK: 377. Probado en navegador: 5 tarjetas en los tres temas, fachada compuesta + ducha + paño
  adosado, réplica de la rasterización del PDF (grosor igual al de pantalla), miniaturas del catálogo tras cambiar de tema.
  **Pendiente**: ver la ficha de fábrica real con sesión; tubos/louvers y baranda en blueprint solo pasaron por `verify.mjs`.

## CAD (dibujo libre) — importante

- El módulo del lienzo tiene proporción real: `item.w = ancho*0.06`, `item.h = alto*0.06`.
- `renderCADProportional` dibuja el elemento **llenando** esa proporción (`viewBox 0 0 100 H`,
  `preserveAspectRatio="none"`), sin deformar (porque la caja ya tiene la proporción real) y con
  el imán intacto (el vidrio llega a los bordes del módulo). `cadTechnical` dibuja las líneas
  técnicas/herrajes por tipo, proporcional a `W`/`H`.
- **`item.img` (caché de la imagen rasterizada de cada módulo, seteada por
  `updateCADItemImage`) es un `HTMLImageElement` en vivo — no serializable.** Bug real: un
  proyecto con "Fachada Compuesta" fallaba al mandarlo a fábrica/cotización con
  `FirebaseError: Function addDoc() called with invalid data. Unsupported field value: a custom
  HTMLImageElement object` — Firestore, a diferencia de `JSON.stringify` (que un `Image` lo
  convierte en `{}` sin romper nada), rechaza el documento entero de una. `getAppJSON()` ahora
  arma `inputsData[id].cadItems` con `.map(({img, ...rest}) => rest)` — descarta `.img` al
  exportar (para `localStorage`, `orders` y `proyectosGuardados`, los tres consumidores de
  `getAppJSON()`), sin tocar el array en vivo `window['cadItems'+id]` que sigue dibujando en
  pantalla. Seguro de omitir: al restaurar (`addItem`), ya se vuelve a llamar
  `updateCADItemImage()` por cada item para regenerar `.img` desde cero — nunca se leía de
  vuelta desde el guardado.

## Calculador de medida de vidrio (Paño Fijo, primer paso)

Primer paso hacia una herramienta de producción más completa (pedido explícito del usuario: por
ahora solo Paño Fijo, más adelante — sección "Producción" del panel de operaciones, ops/ — un
"cuadro de cálculos de vidrio" editable que se irá ajustando según series/perfilerías nuevas,
hasta llegar a un desglose completo de todos los elementos de cada tipo de ítem — ventanas,
puertas, etc. — no solo el vidrio. Esa parte del panel **todavía no existe**, es trabajo futuro;
por ahora la fórmula vive embebida en el cuaderno).

- **`calcVidrioPanoFijo(state)`** (junto a `generateSummary`): calcula el tamaño real de vidrio a
  cortar según `state.fijacion`, deduciendo del `ancho`/`alto` del marco. Solo aplica a
  `type === 'fachada_din'` y solo si `ancho`/`alto` > 0. Fórmulas confirmadas explícitamente con
  el usuario (con un ejemplo que originalmente no cuadraba — "P40: 35mm de cada lado" pero el
  ejemplo daba un resultado que solo cuadraba con 135mm/lado — se le preguntó y confirmó 35mm):
  - `p40` (Perfiles Aluminio): 35mm por lado → vidrio = marco − 70mm (ancho y alto por igual).
  - `p40_puerta` (P40 de puerta): 55mm por lado → vidrio = marco − 110mm (ancho y alto).
  - `moldura` (Con Moldura Perimetral / "Moldura U"): 7mm **total** (no por lado, a diferencia de
    los P40 — confirmado explícitamente) → vidrio = marco − 7mm (ancho y alto).
  - `conectores` / `sin_marco` / sin fijación elegida: sin fórmula todavía → `null`, no se
    muestra nada. Pendiente para cuando el usuario confirme esos casos.
  - **Varios paños a TOPE (`panos > 1`, `union === 'tope'`; usuario 2026-09-28 con captura: 3395 × 2505,
    P40 puerta, 3 vidrios)**: ancho total − descuento izq − descuento der − **3 mm por cada junta**
    (`JUNTA_TOPE_MM`, n−1 juntas) = ancho de vidrio de los n paños juntos; cada vidrio = eso ÷ n (redondeado
    a 0.1 mm); alto = alto total − descuento arriba/abajo. Ej.: 3395 − 55 − 55 − 2×3 = 3279 → **3 vidrios de
    1093 × 2395**. El resumen dice "Vidrio a cortar: 3 vidrios de 1093 x 2395 mm (3395 − 55 − 55 mm − 2
    juntas × 3 mm = 3279 mm de vidrio en total; ÷ 3)". Con unión **"T"** (perfil entre paños) el descuento
    por junta NO está definido: se muestra el total con "(descuento entre paños por definir)"
    (`pendiente:true`). Moldura U con varios paños: 7 mm en total + 3 mm por junta (supuesto propio).
- **Dónde se muestra**: solo en el resumen/PDF (rama genérica de `generateSummary`, junto a la
  línea "Fijación: ..."), como `Vidrio a cortar: {w} x {h} mm` — **no** se muestra mientras se
  edita la tarjeta (antes de fijarla), a pedido explícito del usuario ("por ahora" solo en
  resumen/PDF).

## Paño Fijo adosado (arriba/abajo) en ventanas/puertas/Paño Fijo

Alternativa ligera al CAD para el caso más común: pegarle un paño fijo de vidrio arriba y/o
abajo de una ventana/puerta (ej. oscilobatiente + paño de ventilación fijo encima), con la
**misma fidelidad visual que una tarjeta normal** (degradado de vidrio, marco extruido) — no el
estilo simplificado del CAD.

- Disponible para `categoria === 'ventana'` (`win_abat, win_ob, win_proy, win_souf, door_abat`)
  **y también `categoria === 'fachada'`** (`fachada_din`, Paño Fijo/Fachada Multipañó) — pedido
  explícito del usuario: casos reales de "paño fijo abajo + ventilación arriba" donde lo natural
  es empezar la tarjeta desde el Paño Fijo (el elemento grande/dominante), no desde la ventana.
  La pieza adosada sigue siendo siempre **fija** (el mismo "F", sin bisagra/apertura) en los dos
  casos — si se necesita que la parte de arriba/abajo abra de verdad, no es este mecanismo, es
  el CAD. Único cambio de código: el filtro de categoría en `renderPanoSection` (antes solo
  `'ventana'`); todo lo demás (`composePanos`, `togglePano`, `buildPanoConfigHtml`,
  `generateSummary`) ya era genérico por `state`, sin depender del tipo — funciona igual en
  Paño Fijo simple y en Fachada Multipañó (`panos > 1`, cada paño con su propia "F" y divisor,
  el paño adosado se agrega arriba/abajo del conjunto completo). Campos nuevos y planos en
  `cardsState[id]` (nada de posición libre que guardar, a diferencia del CAD): `panoArriba` /
  `panoAbajo`: `null` o `{ alto, vidrio, espesor, color_vidrio, fijacion, color_perfil,
  color_ral }`. Sin campo de ancho propio: el paño **siempre hereda el ancho del ítem base** vía
  `getPanelRects(state)[0]`.
- **Persistencia gratis**: como `getAppJSON`/`restoreData`/`addItem` ya guardan/restauran
  `cardsState[id]` como objeto completo, estos campos viajan solos. Igual con la whitelist de
  re-render de `updateState` (no hace falta tocarla): los paños tienen su propia función
  separada, `updatePanoState(id, side, key, value)`, que llama a `renderSVG(id)` directo.
- **Composición al final de `renderSVG`, sin tocar el switch grande**: `renderSVG` sigue
  devolviendo exactamente lo mismo que antes cuando no hay paños. Si `state.panoArriba` o
  `state.panoAbajo` existen, el string ya terminado (después de su propio `applyFinish`) se
  envuelve con `composePanos(id, state, finished, viewBox)`, que:
  - Extrae `viewBox`/contenido del `<svg>` base con una regex simple (todos los tipos target
    comparten el mismo rango horizontal de coordenadas, así que no hace falta reescalar nada).
  - Agrega una banda por cada paño activo, generada por `buildPanoFragment(uid, side, pano,
    panelRect, isFlipped, bandH)` — su propio `glassDefs`/gradiente con un uid distinto
    (`${uid}arriba`/`${uid}abajo`) y su propio `applyFinish(frag, pano.color_perfil,
    pano.color_ral)` **antes** de pegarse (nunca aplicar `applyFinish` una sola vez sobre el
    conjunto ya unido — mezclaría el acabado del paño con el del ítem base).
    **Alto de la banda PROPORCIONAL, no fijo** (`panoBandH(pano, panelRect, state)`, bug real
    reportado con fotos reales): desde que el panel base pasa a dibujarse a proporción real
    (`PROP_BOX`/`fitPropRect`, ver más arriba), un paño con alto SIEMPRE fijo (`PANO_BAND_H=34`
    de antes) quedaba desproporcionado frente al panel base — ej. un paño de 400mm se veía casi
    tan alto como un panel base de 1600mm (proporción real 4:1, mostrada como ~1.8:1). La banda
    ahora usa la MISMA escala (unidades de viewBox por mm) que ya usó `fitPropRect` para el
    panel base — derivada de `panelRect[2]` (el ancho ya ajustado) contra el `ancho` real, ya
    que el paño siempre comparte ese mismo ancho — multiplicada por el `alto` real del paño.
    `bandHArriba`/`bandHAbajo` se calculan una vez en `composePanos` (arriba y abajo pueden tener
    alturas de banda distintas, según su propio `alto`) y reemplazan la constante fija en TODOS
    los cálculos de posición (`topBoundary`, `botH`, el `translate` de cada paño, la medida
    total a la izquierda) — la etiqueta "F" también reduce su `font-size` proporcionalmente
    (`Math.min(9, bandH*0.35)`) para no desbordar una banda muy baja.
    **Segundo bug real, también reportado con fotos reales**: el primer intento le puso un piso
    de 12 unidades a la banda (para que un paño muy bajo no colapsara a una línea ilegible) —
    pero ese piso se activaba también en casos NORMALES: un ítem muy ancho (ej. 5100mm) da una
    escala chica, y un paño de 400mm caía por debajo del piso; el piso lo agrandaba de vuelta,
    rompiendo la proporción real otra vez, esta vez al revés (el paño se veía más grande de lo
    que le corresponde). El piso bajó a 4 — ya no interviene en proporciones reales normales,
    solo evita un alto literalmente degenerado.
  - Traslada el contenido con `<g transform="translate(0, Y)">` (nunca
    `preserveAspectRatio="none"` con un viewBox reescalado): así no se distorsiona el dibujo
    base, ni siquiera en los tipos que ya combinan elevación + vista de planta en el mismo
    viewBox (`win_abat`/`win_ob`/`door_abat`).
  - Usa `extrudedPanel` o `glassOnlyPanel` según `pano.fijacion === 'sin_marco'`, con una "F"
    centrada y la medida con `dimLineV` (línea de un extremo al otro del paño, no solo texto) —
    misma fórmula `bx+bw+margen` que la medida "alto" del ítem base (comparten el mismo
    `panelRect`), así ambas líneas quedan alineadas en la misma columna sin importar el tipo —
    sin réplica de moldura/conectores en detalle (eso vive en `moldFrame`, un closure local de
    `cadTechnical`, no reutilizable aquí).
  - **Anclaje al panel real, no al viewBox original**: el viewBox de `win_abat`/`win_ob`/
    `door_abat` reserva de fábrica un margen (arriba, para la medida "ancho"; abajo, para la
    vista de planta) pensado para el dibujo SIN paños. Si el paño se ancla a ese margen (`vbY`
    o el borde del viewBox) queda separado de la ventana con un hueco visible. En vez de eso:
    el paño de **arriba** se ancla al mismo `y=4` fijo que usa la medida "ancho" (para todos los
    tipos), y el de **abajo** al borde real del panel de vidrio (`getPanelRects(state)[1]+[3]`)
    — en ambos casos con el mismo margen `gap=4` que separa el resto de los elementos del
    dibujo, para que el paño quede pegado a la ventana/puerta.
  - **Medida de ancho reubicada AL FINAL del compuesto (no arriba, entre la ventana y el paño de
    arriba).** Iteración real con el usuario: un primer intento dejó la medida de ancho en su
    lugar de siempre (arriba) pero con más aire respecto al paño de arriba (`topGap=9`, ya que
    `dimLineH` dibuja el TEXTO por encima de su línea principal — `textY = y - textGap`, más
    cerca del paño que la línea en sí — y el `gap=4` normal dejaba el texto casi tocando el
    borde del paño). El usuario pidió ir más lejos: la medida de ancho **no** va arriba en
    absoluto cuando hay paños — va **al final**, entre el contenido de abajo (paño abajo, o la
    ventana si no hay) y la vista de planta reubicada (o el borde inferior si el tipo no tiene
    vista de planta). Implementación: `renderSVG` deja de dibujar la medida de ancho cuando
    `state.panoArriba || state.panoAbajo` (condición agregada al `if (state.ancho > 0)` de la
    cola de `renderSVG`) — `composePanos` la dibuja de cero, una sola vez, con `dimLineH` en la
    posición nueva (`anchoEdgeY = elevBottom + botH`, línea en `anchoEdgeY + ANCHO_GAP` con
    `ANCHO_GAP=9` igual criterio que antes). `ANCHO_RESERVED_H=22` reserva el espacio de
    línea+texto y empuja la vista de planta hacia abajo esa misma cantidad (sumado al `botH` que
    ya la corría por el paño de abajo) — antes solo se corría por `botH`.
    **Bug real encontrado al mover la medida abajo**: `dimLineH` dibuja el texto en su línea de
    base sin `dominant-baseline`, así que los glifos crecen HACIA ARRIBA desde `textY` — con el
    texto arriba de su línea (`dir=-1`, el único caso usado en el resto de la app) eso ayuda a
    separarlo; pero con el texto ABAJO (`dir=+1`, este caso nuevo) el mismo `textGap=2.6` de
    siempre no alcanza y el texto queda **cruzando la línea** (reportado por el usuario con una
    foto real). Se agregó un 7º parámetro opcional `textGap` a `dimLineH` (default `2.6`, no
    cambia ningún llamado existente) — esta llamada específica pasa `ANCHO_TEXT_GAP=8`. Como
    paño de **arriba** ya no necesita el `topGap` especial (no hay medida de ancho ahí con la que
    chocar): vuelve a anclarse con el `gap=4` normal, pero contra `panelRect[1]` (el `by` real
    del panel base) en vez del viejo punto de referencia `y=4` — más directo y ya no depende de
    dónde estaba la medida de ancho antes de moverse.
  - **Vista de planta reubicada al final**: en `win_abat`/`win_ob`/`door_abat` la vista de
    planta (`drawPlanView`, marcada con `<g class="plan-view-layer">` en sus 3 sitios de
    llamado) se dibuja de fábrica pegada al borde inferior del viewBox — si el paño de abajo se
    ancla al panel real (punto anterior), la vista de planta queda "flotando" entre la ventana y
    el paño. `composePanos` la extrae con una regex y la reinserta siempre al final del
    compuesto (después de los paños), desplazada hacia abajo solo lo que ocupa el paño de abajo
    (si existe) para no superponerse.
  - **Volteo (`orientacion === 'D'`)**: el ítem base ya se espeja con `scale(-1, 1)
    translate(-100, 0)` cuando `orientacion === 'D'` en estos 4 tipos (`win_abat/win_ob/
    win_souf/door_abat` — mismo criterio que usa `renderSVG`, línea ~3644). Si el paño no
    recibe el mismo espejo se ve "desde otra perspectiva" que la ventana (el borde de espesor
    del vidrio queda del lado contrario). `buildPanoFragment` envuelve **solo el panel de
    vidrio** (`extrudedPanel`/`glassOnlyPanel`) en ese mismo transform cuando corresponde — el
    texto ("F" y la medida) nunca se voltea, para seguir siendo legible.
  - **Medida total a la izquierda**: además de la medida individual de cada pieza (a la
    derecha), se agrega `state.alto + panoArriba.alto + panoAbajo.alto` con su propia
    `dimLineV` del lado izquierdo (`panelRect[0] - 10`, `text-anchor="end"` automático por
    `dir<0`) — la línea va del tope real del conjunto (el paño de arriba, o la ventana si no
    hay) al fondo real (el paño de abajo, o la ventana si no hay), **sin incluir** el espacio
    reservado para la vista de planta reubicada (esa vista no es parte de la medida instalada).
    Todo sin tocar `state.alto`, que sigue siendo solo la altura de la hoja operable.
- **UI**: botones "+ Paño Fijo arriba/abajo" (`togglePano(id, side)`, reutiliza `.toggle-btn`)
  como hermanos de `.config-options` — nunca dentro, porque `updateState` regenera
  `#options-${id}` completo al cambiar vidrio/acabado/fijación del ítem base y borraría la UI
  del paño. Mini-configuración propia con clase `.pano-config-options` (grid 2 columnas propio,
  no interfiere con la reconciliación de selects de `.config-options`), generada por
  `renderPanoSection(id)` / `buildPanoConfigHtml(id, side, pano)` y refrescada con
  `refreshPanoUI(id)`.
- **Mismas opciones de vidrio/fijación que un Paño Fijo normal** (pedido explícito del usuario,
  el select de vidrio del paño adosado tenía solo Templado/Laminado): `buildPanoConfigHtml`
  ahora ofrece las mismas 4 (Templado/Laminado/Láminas de Louver/Sin Vidrio — mismos valores que
  `vidriosBasicos` en `getMenuOpciones`) y el de fijación agrega `p40_puerta` (antes solo tenía
  conectores/moldura/p40/sin_marco). Con `vidrio==='louvers'` se ocultan grosor/color y se
  muestra "Color Louvers: {color del encabezado}", igual que en el ítem base — `updatePanoState`
  ahora dispara `refreshPanoUI(id)` también en `key === 'vidrio'` (antes solo en
  `color_perfil`/`espesor`) para que ese cambio de layout se refleje al vuelo. `generateSummary`
  (línea "Paño Fijo arriba/abajo: ...") formatea `vidrio==='louvers'`/`'sin'` igual que el resto
  de la app ("Láminas de Louver (color)" / "Sin Vidrio") en vez de imprimir el value crudo.
- **Resumen/PDF**: `generateSummary` agrega una línea por paño adosado (medidas + vidrio +
  fijación) y una línea de "Alto total (con paños)" — sin tocar `state.alto`, que sigue
  significando solo la altura de la hoja operable (no rompe ningún cálculo de área de
  vidrio/herrajes que dependa de él). Como la sección de paños vive dentro de `.hide-on-lock`,
  se oculta sola al fijar el ítem/exportar PDF, igual que el resto de los controles de edición.
- **Tercer bug real (con paños): el dibujo se veía chico, rodeado de espacio vacío**, reportado
  con fotos reales — "adapta el dibujo al tamaño del cuadro". Dos causas combinadas:
  1. `.drawing-area` tiene alto FIJO en CSS (`height: 260px`, igual para toda la app, pensado
     para el grid 2x2 del PDF) — con paños el viewBox crece mucho en altura (bandas + medida de
     ancho reubicada) pero el ancho se mantiene, así que "meet" dejaba franjas vacías arriba/
     abajo dentro de esa caja fija.
  2. El viewBox base de estos tipos reserva de fábrica bastante margen fijo a los **costados**
     (para las líneas de cota — "total alto" a la izquierda, "alto" a la derecha) sin importar
     cuánto ancho real ocupe el panel — probado ajustando SOLO el alto del contenedor (causa 1):
     no alcanzaba, el margen lateral seguía ahí y el dibujo se seguía viendo chico.
  `adaptDrawingToContent(id)` ataca las dos causas a la vez, pero **solo en tarjetas CON
  paño adosado** (nunca toca el viewBox/alto de las demás, cero riesgo para el resto de la
  app): recorta el `viewBox` del SVG ya renderizado al contenido real (`svg.getBBox()` + un
  margen chico de 6 unidades, porque `getBBox()` solo mide relleno — no cuenta el trazo ni la
  sombra del vidrio) y ajusta el alto del contenedor (`clientWidth * vbH/vbW`, con piso de
  260px como antes y techo de 900px) a esa proporción real ya recortada. Sin paños, restaura
  todo a como estaba (`viewBox` de siempre sin tocar, alto del contenedor a `''` = el CSS
  fijo). Se llama después de cada `schematic-${id}.innerHTML = renderSVG(id)` relevante:
  creación/restauración de la tarjeta (`addItem`), `togglePano`, `updatePanoState`, y los
  cambios de ancho/alto/paños/fijación/acabado del ítem base en `updateState` — como la
  función arranca comprobando `state.panoArriba || state.panoAbajo`, es seguro llamarla desde
  puntos genéricos de la app (ducha/baranda/corredera/etc.) que nunca tienen paños: no hace
  nada en esos casos.
- **Cuarto bug real: el dibujo quedaba sin centrar** (hueco vacío, no repartido parejo arriba y
  abajo), reportado con fotos reales comparando varias tarjetas con paño una al lado de la
  otra. Causa: el alto se calculaba **una sola vez** con el ancho de la tarjeta en ESE momento
  (`area.clientWidth`) — pero el ancho de una tarjeta cambia después por motivos ajenos a ella
  (se agrega/quita OTRA tarjeta y la grilla se reacomoda a 1 o 2 columnas, se cambia el tamaño
  de la ventana, etc.), y nada volvía a llamar `adaptDrawingToContent` para las tarjetas con
  paño que no se estaban editando en ese momento — quedaban con un alto ya desactualizado
  respecto a su ancho real, y "meet" dejaba franjas vacías (repartidas por el centrado propio
  de "meet", pero visualmente se notaban como asimétricas cuando el hueco era grande). Fix: un
  `ResizeObserver` compartido (`panoResizeObserver`) observa el `.drawing-area` de cada tarjeta
  con paño y vuelve a llamar `adaptDrawingToContent(id)` cada vez que su ancho real cambia —
  como el cálculo de alto es una función pura del ancho (mismo ancho → mismo alto), es seguro:
  si el ancho no cambió, el resultado es idéntico y el observer no vuelve a dispararse (sin
  loop infinito). Se registra (`.observe`) al final de `adaptDrawingToContent` cuando hay
  paños, y se desregistra (`.unobserve`) cuando se quitan. De paso, el techo de alto bajó de
  900 a 650 (pedido explícito del usuario: un ítem angosto y muy alto, ej. 1150×2600 + paño, se
  veía "muy grande" con el techo anterior).
- **`adaptDrawingToContent` generalizado a Vidrio de Ducha** (mismo nombre de función desde este
  cambio — antes se llamaba `updatePanoDrawingHeight`, renombrada porque ya no es solo para
  paños). Reportado con fotos reales: "vidrios de ducha, en el dibujo medidas aparecen muy
  pequeñas... el M2 ni siquiera se ve" (M1 650×1200mm 1 panel; M2 350×2200mm 1 panel, angosto y
  muy alto). Causa: exactamente la misma familia de bug que los paños (`.drawing-area` con alto
  FIJO de 260px), pero en `renderFacade` (Vidrio de Ducha) en vez de `composePanos` — ese
  render tiene su propia fórmula independiente (`DW=100` ancho fijo en unidades de viewBox,
  `scale = DW/ancho_total_mm`, `Hd = alto_mm * scale`), así que un panel angosto y alto como el
  M2 genera un viewBox extremadamente vertical (para M2: viewBox ancho≈124, alto≈725, relación
  ancho/alto≈0.17) que dentro de la caja fija de 260px de alto quedaba escalado a un tamaño
  mínimo — el texto de las cotas, con `font-size` fijo en unidades de viewBox, se volvía casi
  invisible en pantalla (mismo motivo por el que el problema de los paños afectaba el dibujo
  entero, no solo el texto). Arreglo: la condición de guarda de `adaptDrawingToContent` pasó de
  "solo si `panoArriba`/`panoAbajo`" a "si hay paño **o** `state.categoria === 'cerramiento'`"
  (Vidrio de Ducha), y `refreshFacade(id, rebuildUI)` — el único punto donde
  `renderFacade` reescribe el SVG de la tarjeta (usado por `facadeAddPanel`,
  `facadeRemovePanel`, `facadeUpdatePanel`, `facadeSetTipo`, `facadeInvert`,
  `facadeInvertPanel`, y el input "H Total (mm)") — ahora llama a `adaptDrawingToContent(id)`
  justo después de `schematic-${id}.innerHTML = renderSVG(id)`, mismo patrón que ya usan los
  paños. El `adaptDrawingToContent(id)` en la creación de la tarjeta (`addItem`, rama
  `cerramiento`) ya estaba presente de antes (agregado sin querer por un `replace_all` amplio
  cuando esta función todavía era solo para paños — quedaba sin efecto porque la condición de
  guarda no dejaba pasar tarjetas de ducha; con la condición ampliada, empieza a funcionar solo).
  Verificado en vivo: M1 (650×1200) queda con la caja ajustada casi exacto a la proporción real
  del contenido (relación ancho/alto del `viewBox` recortado ≈ la del contenedor, sin holgura);
  M2 (350×2200) usa el techo de 650px (no puede crecer más sin desbordar la tarjeta) pero el
  texto de las cotas pasa de una escala ≈0.36px-por-unidad (invisible) a ≈1px-por-unidad
  (≈2.5× más grande, legible) — las dos etiquetas ("350 mm", "2200 mm") quedan dentro de los
  límites visibles del SVG. Tarjetas normales (sin paño, sin ser Vidrio de Ducha) no se tocan:
  siguen con `area.style.height === ''` (el CSS fijo de 260px de siempre).

## Vidrio de Ducha (constructor de paneles)

- `renderFacadeBuilder(id)`: UI del constructor. Botón desplegable **"+ Agregar"** (Mampara/
  Puerta Abisagrada/Puerta Deslizante), botón **⇄ Invertir** global, y por panel: tipo, ancho,
  **⇄ invertir panel**, **×** borrar, y `renderPanelOptions`.
- Funciones: `facadeAddPanel(id,tipo)`, `facadeRemovePanel`, `facadeUpdatePanel`,
  `facadeSetTipo`, `facadeInvert` (voltea orden + orientaciones), `facadeInvertPanel`,
  `refreshFacade`.
- `renderFacade(state,id)`: dibuja los paneles en fila (cada uno con su propio gradiente/uid),
  reutilizando `cadTechnical` por tipo. **Herrajes A ESCALA REAL (usuario 2026-10-09, "rectifica
  proporciones", captura de una deslizante 400 × 2120 con riel de 74 mm y colgadores de 100 mm)**: antes
  se dibujaban como % del alto/ancho del panel. `cadTechnical` calcula `kmm = W / state.ancho` (unidades
  por mm; `renderFacade` y el CAD pasan `ancho` en el state) y `mm(v, fallback, min)`: riel de prensas 40
  mm, colgadores 50 × 60, tirador redondo Ø 50, barra de N pulgadas × 25 mm, bisagra pared/vidrio 90 × 50,
  kit botella 60 × 50 (el de abajo pegado al borde inferior), prensas de mampara y de esquina 45 × 45,
  moldura U 12 mm, media luna Ø 60, hoyos de conectores Ø 16 a 90/150 mm reales. Sin `ancho` cae a los %
  de antes. El riel continuo de `renderFacade` usa la misma regla (`40 * scale`). La tarjeta suelta
  heredada (`case 'door_slide'` del switch grande) no cambia.
  **Tarjetas de altura normal (mismo día, segunda captura: "tarjetas super largas sin necesidad, no es
  correcto para el cuaderno")**: el tope de `adaptDrawingToContent` para `cerramiento` bajó de 650 a
  **340 px** (paños adosados 650 → 420; fachada compuesta sigue en 430) y, para que las cotas sigan
  legibles en un panel angosto y alto, `renderFacade` calcula `kf = clamp(1, (headTop+Hd)/(DW+24)·0.9, 4.5)`
  y usa `fsDim = 6·kf` en `dimLineH`/`dimLineV` (los trazos ya son `non-scaling-stroke`, no hace falta
  tocarlos); el viewBox se ensancha `extraR` para que la cota de alto no se corte. Así 400 × 2120 ocupa
  340 px con cotas de ~16 px, y una ducha de 3 paneles (2800 × 2000) queda en 260 px como siempre. El **riel de la deslizante es UNA sola pieza continua**
  que llega hasta el extremo del lado por donde desliza (cubre la mampara vecina).
- La **mampara** respeta `orientacion` (lado de fijación de los conectores) salvo con
  **Moldura U** (marco perimetral negro/blanco, sin lado de fijación → se oculta el ⇄).
- **Puerta de ducha = SIEMPRE bisagras pared/vidrio (usuario 2026-09-30)**: se quitó el select Kit
  Botella/Bisagras de `renderPanelOptions` (queda una cajita "Bisagras pared / vidrio"), `facadeAddPanel`
  pone `bisagras:'bisagra'` y la `mini` de `renderFacade` fuerza `'bisagra'` para `tipo==='puerta'`
  aunque el panel guardado diga `'botella'`. La puerta con kit botella es la **Puerta Flotante**
  (`door_flot`, ítem propio, y celda `pflot` de la Fachada Compuesta). El resumen dice "Puerta Abatible
  (bisagras pared/vidrio)".
- **Esquina a 90° (2026-09-18, pedido del usuario)**: `state.esquinaAfter` = nº de paneles del lado A
  (0 = sin esquina; `facadeEsquinaK` lo acota a 1..n−1; `facadeInvert` lo refleja: n−k). Selector
  "Esquina 90°" en el constructor (solo con 2+ paneles). `renderFacade`: la elevación sigue
  DESPLEGADA (plana) con la línea punteada "ESQUINA 90°" en el borde del panel k, y debajo una
  VISTA EN PLANTA con la "L": lado A horizontal (interior de la ducha arriba, baño abajo) y lado B
  subiendo desde la esquina (se aleja del que mira; exterior a la derecha) — fijo = línea gruesa,
  deslizante = doble línea, puerta = hoja a 30° + arco punteado abriendo hacia el baño. El viewBox
  crece lo que mida el lado vertical. **Giro** (mismo día, "como en la fachada"): `esquinaGiro`
  1 └ · 2 ┌ · 3 ┘ (default) · 4 ┐ (`DUCHA_GIROS`, `facadeGiro`, `facadeSetGiro`): con 3/4 el lado
  horizontal son los paneles 1..k y el vertical (k+1..n) sube/baja a la derecha; con 1/2 el vertical
  son los paneles 1..k a la izquierda. `sy`/`sx` = hacia dónde abren las puertas (siempre al baño, fuera
  del rincón de la L); "ducha"/"baño"/"lado A/B" se rotulan según el giro. Resumen: "(N paneles, en
  esquina)" + "Esquina a 90° · Giro 3 ┘ después del panel k: lado A = … · lado B = …". `verify.mjs`:
  k = 1..3 × giro 1..4.
  **Herrajes de la esquina (mismo día, con fotos reales del usuario)**: la unión vidrio/vidrio lleva 2
  prensas cuadradas 45x45 a 90° — `ESQUINA_KIT` `ALC00152` (cromado) / `ALC00444` (negro), color del
  panel anterior a la esquina (`facadeEsquinaKit`) — que SUSTITUYEN los 2 conectores de pared de la
  altura del panel fijo cuyo borde de fijación es la esquina (`facadeCtxPanel(state,i).ladoEnEsquina`
  → `accesorioKitFor(p, ctx)` deja solo los de abajo, y `mini.sinConectoresLado` hace que `cadTechnical`
  no los dibuje; las prensas de esquina se dibujan a caballo de la línea de esquina a 1/4 y 3/4 del
  alto, y en planta un cuadrado sobre el vértice). Las 2 prensas van DENTRO del kit del panel que hace
  la unión (`ctx.llevaPrensasEsquina`: el primero después de la esquina si es fijo con conectores, si
  no el anterior — usuario: "1 ALC00150 en el suelo y 2 ALC00152 en el vertical"); la línea aparte
  "Unión de esquina" solo aparece si ningún panel puede llevarlas (`ctx.sinDueno`). Una deslizante (conectores o prensas) en una ducha
  con esquina agrega `ALC00486` (`TUBO_ESQUINA_KIT`, solo cromado por ahora): conexión del tubo
  ornamental TUB00380 con el panel perpendicular. El resumen y el constructor muestran "Unión de
  esquina (panel k ↔ k+1): … x2".
- **Vidrio de Ducha: GUÍA DE CORTE, no cálculo (Dylan 2026-11-21, tres vueltas el mismo día)**. Primero pidió el descuento
  automático de la deslizante de prensas (hueco ÷ 2 + 25 de cruce, alto − 40), luego solo el alto (prensas −40, conectores −10 con
  nota «ya se descontó») y al final cambió el proceso: «el cuaderno no calcula nada; según lo que se seleccione aparece un mensaje
  informativo: son guías de procedimiento, el encargado hace sus sumas y descuentos». `guiaDucha(state)` (junto a
  `calcVidrioPanoFijo`; `GUIA_DUCHA_DESC_ALTO = { deslizante: 50, deslizante_conn: 10 }`, `GUIA_DUCHA_CRUCE = 25`) devuelve una
  frase por tipo de deslizante presente: con mampara «Puerta deslizante de prensas — Alto: descontar 50 mm al alto del hueco.
  Ancho: agregar 25 mm a la mampara y 25 mm a la puerta para que se crucen 50 mm.»; sin mampara «… sola (sin mampara) — … Ancho:
  agregar lo necesario para que la puerta cubra el hueco.» Se pinta en caja ámbar «📐 Guía de corte · el encargado hace las sumas
  y los descuentos» SOLO arriba del constructor (`renderFacadeBuilder`, `.hide-on-lock`): «una vez se valida el ítem ya no debe
  aparecer» (Dylan 2026-11-21) → nada en el resumen ni en la ficha. Puerta abatible y
  mamparas solas: sin guía (a mano). **Cotas de alto por tipo en el dibujo** («la mayoría no lee la descripción»): `renderFacade`
  marca el alto a la izquierda con la palabra «mampara»/«puerta» ENCIMA del número (`palabra()`, el texto al lado ensanchaba el
  dibujo) según el primer panel, y a la derecha según el último, cuando la ducha mezcla mampara y puerta (viewBox ensanchado a
  la izquierda con `extraL`); con un solo tipo, una cota con su palabra. Las dos cotas llevan el alto cargado: el cuaderno no
  descuenta. **Sentido de la deslizante (Dylan 2026-11-21, con captura: «el tirador va en el borde opuesto y la flecha debe
  apuntar hacia la mampara»)**: `deslOrientacion(ps, i)` — con mampara (fijo) a UN solo lado la puerta corre hacia ella ('I' si
  está a la izquierda, 'D' si a la derecha) sin importar `orientacion`; con fijo a los dos lados o a ninguno manda
  `orientacion`. Lo usan la `mini` de `renderFacade` (tirador en el borde libre, flecha hacia la mampara), la prolongación del
  riel, `rielDeslizanteMm` y el «Apertura Izq/Der» del resumen. **Referencias SOLO NEGRO (Dylan mismo día: «las referencias que
  te di son solo para negro, no tengo las de cromado aún»)**: riel `ALC00467` (`RIEL_DESLIZANTE.ref = { negro }`, etiqueta
  `rielRefLabel(color)`: sin ref → «(cromado: ref. por definir)»; el banner del proyecto, sin color, dice «ALC00467 (negro) ·
  cromado: ref. por definir»), kit de prensas `ALC00466` (`ACCESORIOS_KIT.deslizante.negro`), tirador redondo `ALC00478`
  (`TIRADOR_REDONDO_REF = { negro }`, se suma al kit de `deslizante`/`deslizante_conn` cuando `tirador` es redondo o vacío).
  Cromado: sin kit → la cajita dice «sin definir para este color todavía» y el resumen no lista accesorios. Las refs anteriores
  `ALC00401`/`ALC00186` (mensaje de Dylan del 2026-10-13, commit 7592733) eran equivocadas y se borraron de todo. **Hueco (medida total de obra, recordatorio)**: en el constructor, solo con
  2+ paneles (ducha compuesta), caja amarilla «📐 Hueco» con Ancho/Alto (`state.hueco = {a1, h1, a2, h2}`, `facadeSetHueco` sin
  reconstruir el formulario); con esquina, Ancho 1 / Ancho 2 y Alto 1 / Alto 2 (si varía). `huecoDuchaTxt(state)` → «Hueco
  (medida total): 2500 × 2100 mm» o «lado A … · lado B …» en el resumen y la ficha. Pendiente de confirmar: el descuento de alto
  de prensas (dijo 40 y luego 50; quedó 50) y el de conectores (10). **Ancho × alto POR PANEL + Hueco arriba del todo (Dylan
  2026-11-21, captura del constructor: «ponme campo de ancho x alto como en los demás ítems… para cada ítem… el recuadro del hueco
  arriba del todo para que sea lo primero que se apunte»)**: la caja «📐 Hueco» es ahora el PRIMER bloque de `renderFacadeBuilder`
  (antes de la guía y de los paneles) y cada fila de panel lleva dos inputs juntos tras el tipo: «A mm» (`ancho`) y «H {H Total}»
  (`p.alto`, opcional: vacío = `state.alto`, que sigue siendo el alto general del campo «H Total»). `hAlto(p)` en `renderFacade`:
  el viewBox toma el panel más alto y los más bajos se alinean al PISO (`yTop = headTop + (Hd − hi)`; el riel y la cota de ancho
  usan `L.y`); las cotas de alto izquierda/derecha muestran el alto real del primer/último panel y, con un solo tipo, salen dos
  cotas si difieren. `facadeUpdatePanel(id, i, 'alto')`, resumen «Panel 2: … · 695 × 2000 mm», `medidasSospechosas` valida
  `pn.alto`. Probado en navegador: mampara 800 × 2440 + deslizante 695 × 2000 (cotas «mampara 2440» / «puerta 2000»).
- **Puerta Deslizante: dos variantes de hardware, "Prensas" y "Conectores"** (pedido explícito
  del usuario, con una foto real de referencia). La deslizante original (`tipo: 'deslizante'`,
  `type: 'door_slide'`) se renombró a **"Puerta Deslizante Prensas"** (nombres internos sin
  tocar, solo el texto visible — proyectos guardados de antes siguen abriendo igual) para
  distinguirla de la nueva **"Puerta Deslizante Conectores"** (`tipo: 'deslizante_conn'`,
  `type: 'door_slide_conn'`, tipo nuevo — mismo patrón de tipos "sueltos que viven dentro de
  Vidrio de Ducha" que `mamp_fija`/`door_glass`/`door_slide`, insertable también en el CAD libre).
  Diferencia real: Prensas usa un **riel superior continuo con colgadores** (`case 'door_slide'`
  en `cadTechnical`); Conectores **no lleva riel** — se fija con **2 filas de hoyos de conector**
  cerca del borde superior, a **90mm y 150mm** desde ese borde (medidas reales del sistema,
  confirmadas por el usuario con un plano a mano), con 2 hoyos por fila (izquierda/derecha) y las
  etiquetas "90"/"150" dibujadas junto a los hoyos — `case 'door_slide_conn'`, agregado justo
  después del de Prensas, reusando el mismo tirador/cerradura/flecha de corrido/moldura (solo
  cambia el hardware de fijación de arriba). Como no tiene riel, **no participa** de la extensión
  de riel entre paneles vecinos que sí aplica a "Prensas" (`renderFacade`, el `forEach` que
  extiende el riel filtra por `L.p.tipo !== 'deslizante'` — un tipo distinto como
  `'deslizante_conn'` ya queda afuera solo, sin tocar ese código). `getPanelRects` para
  `door_slide_conn` reusa el mismo rect que `door_slide` (`[30, 9, 40, 47]` — la proporción del
  panel de vidrio no cambia, solo el hardware dibujado encima). El switch grande de `renderSVG`
  (usado solo para tarjetas sueltas heredadas, no para paneles de Vidrio de Ducha ni para el CAD)
  **no** necesitaba un caso nuevo — `door_slide_conn` es un tipo recién creado, no hay proyectos
  viejos con ese `type` que dependan de ese camino de renderizado.
- **Accesorios por panel: kit FIJO por tipo + color, no un selector manual.** Primer intento
  (revertido): un `<select>` conectado en vivo al inventario para elegir la referencia a mano —
  el usuario lo probó y pidió explícitamente lo contrario: "no vamos a hacerlo así porque va a
  complicar mucho... al seleccionar una puerta debe aparecer los accesorios que lleva sin permitir
  selección manual". Ejemplo real que dio: Puerta Deslizante Conectores en cromado lleva
  `ALC00344` + `TUB00380`; en negro, pendiente de confirmar. Diseño actual: `ACCESORIOS_KIT`
  (objeto `{ tipo: { color_herraje: [{ref, qty}, ...] } }`) es una tabla FIJA, sin UI para
  editarla — se va llenando a mano en el código a medida que el usuario confirma cada
  combinación real (mismo patrón incremental que `TELA_COLECCIONES` en Cortinas: arranca con lo
  confirmado, crece con el tiempo — una combinación todavía no confirmada simplemente no tiene
  entrada). `accesorioKitFor(p)` resuelve `ACCESORIOS_KIT[p.tipo][p.herraje_color || 'cromado']`;
  si no hay entrada, `renderPanelOptions` muestra "sin definir para este color todavía" (caja
  informativa, `grid-column: span 2`, ya no un `<select>`) y `generateSummary` simplemente no
  agrega la línea "Accesorios: ..." (en vez de mostrar algo inventado). Las referencias (`ref`)
  son códigos fijos en el código (`ALC00344`, `TUB00380`, ...) — `resolveAccesorioLabel(ref)` les
  busca el nombre legible contra `window.artalInventarioPorReferencia` (todo el inventario,
  indexado por el campo `referencia`, sin filtrar por subgrupo — un kit puede mezclar
  referencias de secciones distintas, ej. "ALC..." de Mamparas de vidrio junto con "TUB..." de
  Tubos/Perfiles) — si el código no está en el inventario todavía (o no hay sesión/señal), se
  muestra el código solo, sin nombre, en vez de romper. `startFsClientListeners()` mantiene el
  mismo patrón de siempre (`onSnapshot(collection(db,'inventario'))` → `window.
  artalInventarioPorReferencia` → `window.refreshAccesoriosInfo()` re-pinta los constructores de
  Vidrio de Ducha ya abiertos cuando llegan los datos). Nada de esto depende de cantidad en
  stock (los `qty` son fijos por kit, no relacionados a inventario disponible).
  - **Puerta Deslizante Prensas (`deslizante`)**: NEGRO = 1 kit de prensas `ALC00466` por puerta
    (`ACCESORIOS_KIT.deslizante.negro`; cromado pendiente — corregido 2026-11-21, antes decía cromado con refs equivocadas) +
    el riel `ALC00467` (negro), que NO es un ítem por unidad: se compra por **barra de 5 m o media barra de 2,5 m** según
    el ancho, y con varias puertas hay que calcular cuánto tubo hace falta. `RIEL_DESLIZANTE`
    `{ref, barraMm:5000, mediaMm:2500}`; `rielDeslizanteMm(state,i)` = largo del riel de esa puerta =
    lo que recorre en el dibujo (la puerta + los paneles del lado hacia donde corre) y nunca menos de
    2 × ancho de la puerta (**supuesto propio**, a confirmar); viaja en `facadeCtxPanel(...).rielMm`.
    `accesoriosKitTxt(p, ctx, esc)` (compartido por la cajita y el resumen) agrega "Riel ALC00467: 1800
    mm (media barra 2,5 m)". `rielesDeDucha(state)` (largos × cantidad) y `rielBarrasNecesarias(largos)`
    (reparte de mayor a menor en barras de 5 m reusando sobrantes; una barra con ≤ 2,5 m de uso se
    compra como media; un largo > 5 m marca "empalme") dan la compra: en el resumen de la tarjeta
    ("Riel ALC00467 (4 puertas): 7.60 m lineales → 2 barras completas (5 m)") y en el banner del
    proyecto `#perfil-u-banner` (`actualizarPerfilUTotal`, ahora también aparece sin barandas:
    "🚿 Riel ALC00467 para este trabajo: 2 barras completas + 1 media barra").
  - **"fijo" (mampara) tiene una dimensión extra: la forma de la prensa.** El usuario dio 4
    referencias reales (2 formas x 2 colores): cromado → recta `ALC00150` / L `ALC00151`;
    negro → recta `ALC00004` / L `ALC00445` (confirmó explícitamente que negro sigue el mismo
    orden #1=recta/#2=L que cromado). Por eso `ACCESORIOS_KIT.fijo` anida un nivel más que
    `deslizante_conn`: `{ color: { recta: [...], L: [...] } }`. Nuevo campo `p.prensaForma`
    ('recta' por defecto o 'L'), select propio **solo quando `fijacion === 'conectores'`**
    (moldura no usa prensas — `accesorioKitFor` corta ahí con `return null` antes de mirar
    `prensaForma`). Iba a dejar el conteo de selects de una columna en 5 (impar) en esa rama —
    mismo bug de hueco vacío que ya se había corregido en deslizante — así que el select de
    Forma de Prensa nace directo con `grid-column: span 2` (ninguna fila queda a medias).
    **Cantidad de conectores, regla confirmada por el usuario**: hasta 900mm de ancho → 3
    conectores (2 en la altura + 1 abajo, coincide con las 3 marcas que ya dibuja `cadTechnical`
    para `mamp_fija`); desde 1000mm → 4 (2 en la altura + 2 en el ancho abajo) — mismo tipo de
    prensa, solo cambia la cantidad. `accesorioKitFor` calcula este `qty` a partir de `p.ancho`
    en vez de usar un número fijo en la tabla (`ACCESORIOS_KIT.fijo` guarda solo la `ref`, sin
    `qty` — el qty siempre se deriva). **El dibujo también marca el 4to conector** (pedido
    explícito: "es obligatorio que lo marque correctamente", no solo el texto de Accesorios) —
    tanto en `cadTechnical` (rama `mamp_fija`, usada por `renderFacade`/paneles de Vidrio de
    Ducha y por el CAD) como en el `case 'mamp_fija'` del switch grande de `renderSVG` (la
    tarjeta suelta heredada, para proyectos viejos). Ambos leen `state.ancho`/`p.ancho` — por eso
    la `mini` que arma `renderFacade` por panel ahora incluye `ancho: p.ancho` (antes no viajaba,
    no hacía falta hasta esta regla). Con ancho ≥1000, los 2 conectores del lado de la pared se
    mantienen igual (arriba/abajo del lado de fijación) y el conector único de abajo se reemplaza
    por 2, repartidos a los lados del centro del ancho libre.
  - **Bug real corregido, reportado con foto: elegir "Prensa en L" no cambiaba la referencia
    mostrada.** Causa: `facadeUpdatePanel` solo reconstruía el formulario del panel
    (`renderFacadeBuilder`, donde vive la cajita de Accesorios) cuando la clave cambiada era
    `'fijacion'` — `herraje_color` y `prensaForma` (las otras dos claves de las que depende
    `accesorioKitFor`) no disparaban ningún re-render, así que la cajita se quedaba con el texto
    viejo aunque `cardsState` ya tuviera el valor nuevo. Arreglo: `refreshFacade` ahora
    reconstruye el formulario también con `herraje_color`/`prensaForma` (seguro: son `<select
    onchange>`, no hay foco de escritura que perder). `ancho` es distinto — es un `<input
    oninput>` que dispara esto en cada tecla, así que reconstruir todo el panel ahí perdería el
    foco a mitad de escribir la medida; en su lugar, `window.updateAccesoriosBox(id, i)` — nueva
    función — actualiza el `innerHTML` de **solo** la cajita de Accesorios (id fijo
    `acc-box-${id}-${i}`) sin tocar el resto del formulario. `accesoriosBoxInner(p)` (el HTML de
    adentro de la cajita) quedó factorizado aparte para que `renderPanelOptions` y
    `updateAccesoriosBox` compartan exactamente la misma lógica de resolución, sin duplicarla.
  - **Accesorios adicionales, texto libre, SOLO para deslizante/deslizante_conn.** Pedido
    explícito del usuario: "agrega un campo para agregar accesorios en caso de que sea necesario
    (cerraduras o demás)" — a diferencia del kit fijo (sin edición posible), este es un `<input
    type="text">` opcional (`p.accesoriosExtra`, `grid-column: span 2`) para casos puntuales que
    el kit no cubre — el resumen/PDF le agrega su propia línea "Accesorios adicionales: ..." solo
    si el campo no está vacío, aparte de (no en reemplazo de) la línea "Accesorios: ..." del kit.
  - **Bug real de presentación corregido, reportado con foto**: en el panel deslizante/
    deslizante_conn, los 5 `<select>` de una sola columna antes de Cerradura/Accesorios (que ya
    ocupan la fila entera cada uno) dejaban un hueco vacío al lado de "Grosor" — 5 es impar, así
    que el grid de 2 columnas no lo podía emparejar y `Cerradura` (que necesita las 2 columnas)
    se corría a la fila siguiente sin llenar la que dejó "Grosor" a medias. Arreglo: "Grosor"
    pasa a `grid-column: span 2` en esa rama (única con esta combinación impar; Paño Fijo y
    Puerta Abisagrada ya daban un número par de selects sueltos, sin este problema).

## Fachada Compuesta (`fachada_grid`) — grilla 2D de columnas, fajas y tubos

Herramienta para fachadas reales (ej. corredera + puerta + paños fijos con faja de ventilación
arriba), sin el CAD libre. Dibujo **2D plano** (sin efecto 3D) reusando el motor de panel
(`extrudedPanel`/`louverPanel`/`wallBlock`) + símbolo de apertura por tipo + cotas estilo plano.
Todo vive en el `<script>` clásico, bloque "FACHADA POR GRILLA (2D)" (~línea 5250).

- **Modelo de datos (`cardsState[id]`)**, defaults en `addItem` (rama `categoria === 'fachada_grid'`):
  - `cols: [{ w, rows: [{ h, celda, alu, vidrio?, espesor?, apertura?, lado?, manija?, cierre?,
    cerradura?, mosquitera?, cor_interior? }] }]` — columnas de izquierda a derecha, cada una con
    una o más filas apiladas. **Cada columna tiene su PROPIO alto** (suma de sus filas,
    `gridColAlto`); `gridAlto` ya no se edita: es DERIVADO = la columna más alta (`gridBandAlto`,
    recalculado en `gridSetRowH`/`gridDeriv`). Pedido del usuario (2026-09-05, "corredera 2150 +
    puerta 2400, no me deja alturas distintas"): antes `gridSetRowH` copiaba el alto a todas las
    columnas de 1 fila. En el dibujo cada fila va a la MISMA escala vertical que la banda (no
    proporcional a su columna), las columnas más bajas se alinean al PISO (hueco arriba), el
    marco (`bandRect`) va por columna, y una columna de 1 fila con alto ≠ banda muestra su alto
    como etiqueta dentro (`rowDims`). Alto total = faja + tubo + columna más alta.
  - `celda` ∈ `GRID_CELDAS`: `pf` (Paño Fijo), `cor2/cor3/cor4/cor4_cent/cor6_cent/cor6_lat` (correderas —
    `gridCorN(celda)` da el nº de hojas, `gridCorCentral` marca las centrales `cor6_cent` y `cor4_cent`
    (agregada 2026-09-17: faltaba "4 hojas (central)", `cor4` pasa a llamarse "4 hojas (lateral)" y sus
    flechas van todas hacia "Hoja interior" como cor3/cor6_lat; `cor4_cent` = flechas R L R L de la suelta,
    2 vías en planta) con 3
    vías simétricas desde el centro y flechas R L L R R L como la suelta, sin "Hoja int."; `cor6_lat`
    en escalera de 6 vías con todas las flechas hacia el lado de "Hoja interior"; agregadas
    2026-09-05 a pedido del usuario), **galandajes** `gal1/gal2_lat/gal2_cent/gal3_3v/gal4_2v/
    gal4_4v/gal6_3v` (los 7 del menú, agregados 2026-09-05 — `GRID_GAL`/`gridGal(celda)` da `{n,
    central}`; config por celda `gal_pocket` izq/der (solo laterales), `gal_install` dentro/fuera,
    `gal_sheetrock` si/no, `mosquitera`; elevación en `gridCell` = bloque de pared (`wallBlock`,
    16% del ancho, a un lado o a ambos) + hojas + flechas de plegado como el suelto; **planta =
    literalmente `galandajePlan(mini, uid, {noHead:true, noLabels:true})`** — se le agregaron
    `opts` y el canal lateral `galandajePlan.lastTop/lastBottom` — escalada al ancho de la columna
    (`k = w/100`) y VOLTEADA verticalmente (`matrix(k 0 0 -k x planY+k·PB)`) porque el suelto dibuja
    exterior arriba y la fachada lleva interior arriba; **con `esquinaLado` el selector de celda
    oculta los centrales** (pliegan a dos lados, imposible en una esquina — regla explícita del
    usuario; `celdaList(cur)` en `renderGridBuilder`, conserva el valor ya elegido), `puerta`, `ventana`
    (abisagradas), `osci`, `proy`, `louvers`, `vacio` (muro con hatch, `wallBlock`). **Nombres
    idénticos a los ítems del menú lateral**, a propósito. **`pflot` Puerta Flotante (2026-09-30)**:
    vidrio templado SIN marco (`glassOnlyPanel`, `ALU_POR_CELDA.pflot = []`) con kit botella = 2
    pivotes (arriba/abajo) del lado de la bisagra, chevron como la abisagrada (`apertura` adentro
    punteado / afuera continuo, 1 o 2 hojas, `lado`), `tirador` (redondo/5/8/12/16/ninguno, default
    redondo) y **cerraduras combinables** (casillas `cerr_luna`/`cerr_digital`/`cerr_piso` = `'si'`,
    `pflotCerr(cfg)`; compat con el primer valor único `cerr_vidrio`); color de herrajes = el global de la
    fachada (`gridCell.herraje`, lo fija `renderFachadaGrid`). Planta y `needs` como `puerta`
    (`planViewAbatible('puerta')`); resumen "puerta flotante: vidrio sin marco · kit botella (pivote
    arriba y abajo) · tirador 8" · cerradura media luna + piso · apertura adentro 1 hoja · abre izq.".
    **Sin marco de aluminio alrededor** (usuario, mismo día): el marco exterior de la columna (`bandRect`)
    se dibuja por celda (`frameSeg`) saltando las celdas `pflot` y el lado abierto de un `pf`; el muro `vacio`
    tampoco lleva marco (foto del usuario: el P40 bajaba alrededor del muro), y un lado es exterior cuando el
    vecino de arriba/abajo es `pflot`/`vacio` o no existe (`sinMarco`).
    **Paño Fijo con marco en 3 lados** (`cfg.marco_abierto` `''|'izq'|'der'|'arriba'|'abajo'`, fila
    "Marco" del `pf`): `extrudedPanelSides(uid,x,y,w,h,{t,b,l,r})` dibuja el perfil solo en esos lados y el
    canto fino de vidrio en el abierto → junta vidrio/vidrio con la puerta flotante vecina; resumen "marco en
    3 lados: sin perfil a la izquierda (junta vidrio/vidrio)". **Tubo vertical entre columnas: NO en la junta
    vidrio/vidrio** (usuario, con foto: solo tubo en la esquina): `gridJuntaVidrio(cols,k)` (un lado es
    `pflot` o un `pf` con `marco_abierto` hacia esa junta) → el dibujo la salta, `gridJuntasTubo(state)`
    cuenta solo las juntas con tubo (modo "suma": `gapAt(k)` por junta, `wMain`/`gridEntreExtraW`/cota
    segmentada/planta solo suman esas) y el resumen dice "sin tubo en la junta vidrio/vidrio…".
  - `alu` por celda (no global): `ALU_MASTER` × `ALU_POR_CELDA` restringen el material según el
    tipo (`pf`→P40 ventana/puerta; `puerta`→P40 puerta/Titan; correderas→P92/E70/E100/E200;
    `louvers`/`vacio`→ninguno). `celdaAluOpts(celda)` / `celdaAluDefault(celda)`.
  - `fajaArriba` / `fajaAbajo`: `null` o `{ h, celda, alu, align?, division?, cols?, desde?, hasta?,
    esquinaSolo? }`. Banda arriba/abajo de las columnas. **"Sobre" (2026-09-05)**: toda la fachada
    (default), **solo algunas columnas** (`desde`/`hasta`, 1-based) o, con esquina, solo el frente /
    solo el ala (`esquinaSolo`). `gridFajaInfo(state, f, side)` resuelve el rango `{i0, i1, partial,
    local, maxIn}`: si el rango es parcial y `maxIn + h ≤ gridBandAlto` la faja superior es **LOCAL**
    — se apoya sobre la columna más alta de su rango, dentro del alto de la banda, y NO suma al alto
    total (`faH = 0` en layout/`gridDeriv`/resumen; se dibuja con `faY0`/`faDHd` y su alto va como
    etiqueta en `rowDims`; sin tubo horizontal) — caso real del plano del usuario: corredera 2750 a
    toda altura + puerta 2150 + PF 2150 con faja PF 450 solo sobre las columnas 2-3. Si no cabe, va
    encima de toda la fachada (solo en su rango en x) y suma al alto, como siempre; el pop-up avisa
    cuál de los dos casos aplica. `colXs` (x de cada columna) da el rango en x; `fajaBand` alinea una
    faja subdividida dentro de ese rango. Resumen: "Paño Fijo superior · sobre col. 2 a 3 (apoyada,
    dentro del alto total)". `gridSetFajaSobre(id, side, v)` cambia el modo. Con `cols` (`gridFajaAddCol`) la faja se
    subdivide en sub-columnas de anchos propios (ej. 3 proyectadas de anchos distintos); sin
    `cols`, `division` (`'ninguna'|'perfil'|'tope'`) dibuja divisiones alineadas con las columnas
    y con las hojas de la corredera de abajo (`fajaDivXs`).
  - **Fachada irregular**: cada banda (faja arriba / columnas / faja abajo) puede tener ancho
    distinto; el ancho total es la banda más ancha y las demás se alinean (`gridAlign`,
    `faja.align` ∈ `izq|centro|der`). La alineación solo se muestra en la banda más angosta.
  - `tubos: { sup, inf, izq, der, entre, entreH, entreModo, medida:'100 x 45', incluidos }`.
    **Tubo VERTICAL entre columnas (`entre`), modo con botones (usuario 2026-09-14, "que no sea
    automático")**: `entreModo` `'integrado'` (default; centrado en la unión, se come la mitad de
    cada columna vecina, NO suma al ancho — mismo tratamiento que el horizontal) o `'suma'` (banda
    real de `gridTuboG` mm entre columnas: `gridEntreExtraW` suma (n−1)·grosor al ancho total en
    `gridDeriv`, el resumen y la cota; en el dibujo `gapDW` separa las columnas, la cota segmentada
    alterna col/tubo/col, y la planta cierra la línea de pared en los huecos). Botones "Integrado
    (mitad y mitad)" / "Suma al ancho" bajo las casillas de tubos (`gridSetTuboModo(id, key, v)`).
    **El tubo horizontal también va ENTRE FILAS apiladas de una columna** (2026-09-17, usuario: no se
    ponía entre la corredera y el paño fijo de abajo): `gridColAlto(c, state)` suma (filas−1)·grosor en
    modo "suma" (la columna crece, y con ella la banda/alto total vía `gridBandAlto`); en el dibujo, el
    bucle de filas de `renderFachadaGrid` intercala la banda (`rowGapDH`, suma) o centra el tubo en la
    unión (integrado); el resumen agrega "Tubo horizontal entre filas de la columna N: …" con el
    descuento por fila.
    **El tubo HORIZONTAL (`entreH`) tiene el MISMO par de botones** (`entreHModo`, "Integrado" /
    "Suma al alto" — el usuario preguntó "¿hiciste el arreglo también en horizontales?"): integrado
    = la regla de abajo (centrado, no suma); suma = `gridEntreHExtraH` agrega el grosor por cada
    unión al alto (`gridDeriv`, resumen, cota) y en el dibujo la banda empuja las columnas
    (`gy0 = faDH + eHtopDH`), con su cota en la misma columna que faja/columnas.
    **Regla del usuario (fábrica):** los tubos ENTRE columnas (`entre` vertical, `entreH`
    horizontal) siempre van dentro del hueco → siempre incluidos en ancho/alto total. Los
    perimetrales (`sup/inf/izq/der`) pueden estar incluidos o no (`incluidos`, default true): si
    NO están incluidos se dibujan FUERA del envolvente y la cota se corre más allá del tubo. **El
    tubo horizontal (`entreH`) NO suma al alto total** (regla del usuario 2026-09-14, revierte la
    de antes que sí lo sumaba): va CENTRADO en la unión faja/columnas (y columnas/faja inferior) y
    se come la mitad de la faja y la mitad de la carpintería de abajo. `totalH = faH + gAlto + fbH`
    (igual que `gridDeriv`); en el dibujo `tuboRect` va en `faDH ± eHtopDH/2` sobre las bandas, la
    cota del grosor va en una columna más a la izquierda ("tubo 45"), y el resumen dice
    "incluido en la altura total, centrado en la unión (descuenta 22.5 mm a cada lado: faja
    superior 400 → 377.5 mm · columnas 2500 → 2477.5 mm)" — las bandas conservan su medida
    nominal en las cotas; fábrica descuenta.
  - `verPlanta` (default true): vista en planta debajo cuando hay algún operable (corredera o
    abisagrada). `vidrio`/`espesor` globales son el respaldo del vidrio por celda; `color_vidrio`,
    `herraje_color`, `color_perfil`/`color_ral` son globales.
  - `gridDeriv(id)` recalcula `ancho` (suma de columnas) y `alto` (`gridAlto` + fajas) en cada
    redibujo, así el resto de la app (cotización cliente, PDF) ve medidas normales.
- **Dibujo `renderFachadaGrid(state, uid)`**: escala horizontal exacta (`DW=100` = ancho máximo);
  escala vertical acotada (`minDHt = 0.4·DW`, `maxDHt = 2.1·DW`) para que una fachada muy ancha y
  baja o muy alta y angosta no deje el vidrio diminuto — el alto real siempre va en la cota.
  `gridCell` dibuja cada celda: correderas con montantes + `gridArrow` alternadas; abisagradas con
  el MISMO chevron que el ítem suelto (vértice hacia el lado que abre: `lado:'izq'` → vértice a la
  izquierda; 2 hojas = montante central + 2 chevrones; `adentro` punteado, `afuera` continuo);
  `osci` = MISMO símbolo que la tarjeta suelta `win_ob` (chevron de la hoja según `lado` + triángulo
  de abatir con vértice arriba; antes solo el triángulo — reportado con foto 2026-09-14) y con planta
  (`planViewAbatible('win_ob')`, abre adentro) y fila "Lado" en el pop-up; `proy` vértice abajo; `pf`
  con etiqueta "PF". El encabezado del resumen dice "Cant: N" como el resto de las tarjetas (antes
  "×N" solo si > 1; usuario 2026-09-14). Cotas: `dimSegH` (línea de
  cota SEGMENTADA por banda, un tramo por columna) + `dimLineH` total abajo + `dimLineV` total a la
  derecha + alturas por banda a la izquierda cuando hay fajas. Etiqueta fija "VISTA EXTERIOR".
  `applyFinish` al final como el resto. **Número de columna "C1…Cn" debajo de la cota de ancho de cada
  columna** (usuario 2026-10-17, "saber cuál es la columna 1"): la fila de `dimRows` de las columnas lleva
  `cols: true` y `dimSegH` va seguido de un `<text>` gris por columna centrado en `colInfo[i]` (misma numeración
  que "Columna N" del pop-up y del resumen); esa fila reserva 11 en vez de 8.
- **Vista en planta**: `gridColPlan(x, w, col, planY, depth)` por columna. Correderas: rieles
  paralelos esquemáticos. **Abisagradas: `planViewAbatible(type, stateInfo, startX, w, y0, maxR,
  opts)`** — función top-level que es la ÚNICA fuente de la planta de puerta/ventana abisagrada:
  la tarjeta suelta (`drawPlanView`, closure en `renderSVG`) la llama con `y0=97, maxR=34,
  {showLabels:true, hingeLeft:true}`; la fachada con **`maxR = w·34/65`** (misma proporción
  radio/ancho que la suelta, que usa maxR=34 con un panel de 65), `{showLabels:false, hingeLeft:
  r.lado !== 'izq'}` y **`vista:'afuera'`** forzado (la fachada siempre se dibuja como vista
  exterior; sin esto el giro sale espejado). Pedido explícito del usuario, repetido varias veces:
  "idéntica a la tarjeta suelta, no parecida" (se descartó un símbolo propio). **Dos bugs reales
  corregidos (2026-09-05, con fotos)**: (1) `maxR` se recortaba a la franja de planta fija
  (`(depth-2)*2 ≈ 24`) aunque la columna midiera 100 → la cuerda del arco (jamba→punta de hoja) era
  más larga que 2·r y el navegador inflaba el arco a un semicírculo gigante montado sobre la
  elevación; (2) la franja de planta era FIJA (14) y un giro hacia ADENTRO (arriba, `dirY=-1`) se
  salía por encima. Ahora `renderFachadaGrid` calcula `upNeed`/`downNeed` (dy = r·0.5 de cada
  abisagrada según abra adentro/afuera; rieles de correderas hacia abajo) y coloca la pared en
  `planY = anchoBottom + 15 + upNeed` con `planExtra` según `downNeed` — el viewBox crece lo que
  haga falta. **La planta de correderas dentro de la fachada respeta `cor_interior`** (I/D, un
  riel por hoja en escalera, hoja interior arriba), misma regla que `correderaPlan` — antes lo
  ignoraba (reportado con foto). Verificado en navegador lado a lado con la puerta suelta.
- **Vista INTERIOR de la fachada (Dylan 2026-11-20: «permite, igual que en las puertas, poner vista de adentro o de afuera… me
  interesa cambiar la vista y que la planta se adapte»)**: fila «Vista» en el pop-up (`VISTAS` afuera | adentro, `gridSetVista` →
  `st.vistaGrid`; NO se usa `st.vista`, que `addItem` pone en 'adentro' para todo ítem). El dibujo se construye siempre como vista
  exterior; con `vistaGrid === 'adentro'`, `renderFachadaGrid` se llama a sí mismo con `gridEspejo(state)`: copia con las columnas en
  orden inverso (`_ci` = índice original → las etiquetas C1…Cn siguen siendo las del pop-up) y los lados intercambiados izq ↔ der
  (`lado`, `cor_interior`, `gal_pocket`, `hoja_principal`, `marco_abierto` de celdas y fajas; `align`, `desde/hasta` y sub-`cols`
  de las fajas; `esquinaLado`), fusiones a lo ancho con el maestro en el nuevo extremo izquierdo, y `_espejo:true` → rótulo «VISTA
  INTERIOR (de adentro)», `planAdentro` forzado (planta vista desde adentro, interior abajo, como la OB) y la fila «Planta» del
  pop-up se oculta. Se espejan los DATOS, no el SVG (el texto no sale al revés); la copia nunca llega a `cardsState`. El resumen
  agrega «Dibujo visto de ADENTRO (las columnas y los lados de abajo se describen vistos de afuera)». `verify.mjs`: esquina
  izq/der con fusión, fajas con rango y sub-columnas, OB, puerta con semi-fijo y galandaje (RENDER OK: 304). Probado en navegador:
  PF 2200 + puerta 1400 (lado der, semi-fijo) → de adentro la puerta pasa a la izquierda con el semi-fijo en el borde izquierdo,
  C2 | C1, planta ext arriba / int abajo. **El pop-up también habla de adentro (Dylan 2026-11-21)**: con `vistaGrid === 'adentro'`,
  `swOpts(opts)` del builder intercambia los VALORES de las opciones de los selectores definidos de afuera (Lado, Hoja ppal. de
  puerta/ventana, Pliega, Bolsillo, Hoja int. I/D, Marco abierto izq/der) y les añade «· de adentro»: se muestra lo que la persona ve
  desde la casa y se guarda el valor de afuera (el dato no cambia de convención). Los selectores de la OB no se tocan (ya son de
  adentro). `gridEspejo` también intercambia `cor_interior` I/D (la primera versión solo izq/der) y `gridCeldaAItem` lee I/D.
- **Celdas opacas `chapa` (Chapa machihembrada) y `alucobond` (Alucobond, panel liso) — Dylan 2026-12-10 («en fachada compuesta no
  tengo posibilidad de seleccionar faces» = chapa machihembrada)**: en `GRID_CELDAS`/`GRID_FAMILIAS`/`CELDA_NOM`/`CELDA_NOM_P`,
  `ALU_POR_CELDA` vacío (van dentro del marco de la columna, sin serie propia); `gridCell` dibuja `chapaPanel(…, cfg.dir, PANEL_KMM)`
  (lamas ≈ 100 mm a escala) o `alucobondPanel`; `cellExtra` de `chapa` = fila «Lamas» horizontales/verticales (`cfg.dir`, también en
  fajas y sub-columnas), `alucobond` sin filas; `specList` dice «chapa machihembrada · lamas verticales · color del perfil» / «panel de
  alucobond liso · color del perfil» (sin línea de vidrio); partes de fábrica «Marco + Paneles de chapa / alucobond»; sin perfilería
  (como louvers); `gridCeldaAItem` no las convierte en ítem suelto. `verify.mjs`: fachada con columna chapa vertical, PF + alucobond
  apilados y faja superior de chapa × lado × vista (RENDER OK: 466). Probado en navegador: pop-up, dibujo y resumen.
- **EDITOR v2 «construir sobre el plano» (Dylan 2026-12-10, maqueta validada: «fase 1 validada, vista de afuera, las cinco
  plantillas, construye»; captura del iPad: «mira cómo está construido esto, no tiene sentido… un cliente que compre el cuaderno no lo
  entenderá»)**. El pop-up lateral de siempre queda como **«⚙️ Avanzado»** (`abrirEditorFachada`, botón en la cabecera del panel y
  enlace «Más opciones» de cada parte, `fedAvanzado`); la vía normal es el editor v2, que vive en el MISMO panel de la derecha
  (`#fachada-editor.fed-drawer`, cabecera azul con ref/ubicación, «⚙️ Avanzado», «Listo ✓», cuerpo `#fed-${id}`) mientras la tarjeta
  con el dibujo real queda a la izquierda, a la vista (Dylan 2026-12-10, segunda vuelta: «donde están las casillas no se ve la fachada,
  no se sabe qué se está haciendo; antes se abría al lado derecho, hagamos lo mismo» — la primera versión iba debajo del dibujo).
  `drawerFachadaMontar(id, ov)` es el montaje común de los dos paneles (estrecha el lienzo, coloca la tarjeta arriba, bloquea el
  scroll y, con menos de 1200 px, pliega el menú lateral mientras dura la edición: en el iPad la fachada quedaba en ~120 px); en
  pantallas < 780 px el drawer v2 es una hoja inferior de 56 vh. `cerrarEditorFachada` cierra el v2 si es el que está abierto.
  Botón de la tarjeta «✏️ Construir la fachada» (`fed-btn-abrir`, oculto mientras se edita).
  - **Menú único «Relleno» en puerta y paño fijo (Dylan 2026-12-10, captura del panel avanzado: «en lugar de un menú vidrio y un menú
    tipología, un solo menú Relleno con todas las opciones»)**: en el panel avanzado (`doorRowsHtml` de `cellExtra`) la fila «Relleno»
    es un `<select>` con tres grupos: Vidrio corrido (el de la fachada / templado / laminado), Sin vidrio (louver / tubos 20x40 / sin
    vidrio) y Con paneles / travesaños (las 9 `DOOR_TIPOLOGIAS`, + «Paneles personalizados» si el layout no calza con ninguna); las
    filas «Vidrio» y «Tipología» desaparecen y «Grosor» solo sale con vidrio corrido. Es una clave VIRTUAL `relleno` (`'v:<vidrio>'` |
    `'t:<id>'`) que `cellCfgRelleno` (llamada por `gridSetCellCfg`, `gridSetFajaCfg` y `gridFajaColCfg`) traduce a `vidrio` (borrando
    `hoja_layout`/`tipologia`) o a `doorAplicarTipologia` (y limpia un vidrio louver/tubos); nunca queda en la celda. En el constructor
    v2 la hoja de puerta/paño fijo tiene la fila «Relleno» con chips de vidrio y debajo la tira de tipologías (`set('relleno', …)`).
  - **Color de la chapa independiente del perfil (Dylan 2026-12-10: «poder elegir un color diferente de chapas que del color del
    material de la puerta»)**: `CHAPA_COLORES` (claves de `FINISHES`; vacío = el del perfil), `chapaCol(key)` y `chapaColTxt(key)`.
    `chapaPanel(…, col)` pinta con el hex real del color elegido (y `applyFinish` no lo toca; sin color siguen los placeholders).
    Dónde se elige: por PANEL (`f.color_chapa`, que `doorLayout` conserva al normalizar; op `pchapa` de `doorLayoutOp`; select junto a
    «Lamas» en la tarjeta suelta, el panel avanzado y la hoja del constructor), en la celda `chapa` de la fachada (`cfg.color_chapa`,
    fila «Color» / chips «Color chapa») y en una franja de chapa. `doorLayoutIgual` no compara el color (la tipología sigue marcada).
    Resumen: «chapa machihembrada horizontal, color madera» (`doorRellenoTxt`), `specList` «chapa machihembrada · lamas verticales ·
    color negro mate» y la frase de obra. `verify.mjs`: fachada con celda de chapa negra + puerta blanca con panel de chapa madera, y
    puerta suelta blanca con chapa negra (hex presentes).
  - **Resumen sin repeticiones (Dylan 2026-12-10, captura: «duplicadas y hasta triplicadas»)**: la lista `compDesc` («Paño Fijo + Puerta
    Abisagrada») se quitó (la frase de obra lo dice); `doorResumen` con UN solo panel imprime una línea «Relleno: chapa machihembrada
    horizontal, color madera» (sin tipología, sin la medida del panel que es la del elemento) y «medidas de vidrio por verificar» solo
    si algún panel es de vidrio; `doorDescripcion` de un panel sin vidrio devuelve `doorRellenoTxt` (sentido y color) en vez de «chapa
    lisa»; `specList` omite la línea de vidrio cuando `doorPartesExtra(...).vidrios` es falso (puerta / PF toda de chapa, alucobond o
    louver) y cierre/cerradura solo en puerta, correderas, galandajes y plegable (`conCierre`; un PF convertido desde una puerta
    arrastraba los campos); «Color de vidrio» de la fachada solo si algún elemento lleva vidrio (`celdaConVidrio`/`hayVidrio`); la
    tarjeta suelta omite «Vidrio:» en el mismo caso y `doorResumen` se imprime para `door_abat` aunque no tenga apertura elegida. Bloque «FACHADA COMPUESTA v2» del script clásico (antes de `gridDeriv`). Escribe el MISMO modelo
  (`cols/rows/span+fus/fajaArriba/fajaAbajo/tubos`): nada de lo que consume la fachada cambia y lo guardado se abre igual.
  - **Capa táctil**: con `fedIs(uid)` (la tarjeta en edición, `FED_ON`), `renderFachadaGrid` agrega al final `<g class="fed-hits">`
    con rects invisibles: `data-k="cell"` (ci/ri ORIGINALES: con vista de adentro usa `gridOrigIdx`/`_ci`), `vdiv` (línea entre
    columnas `a` y `a+1`, `data-sa` = ancho de la izquierda, `data-scale` = unidades por mm), `hdiv` (entre filas), `faja` (side) y
    `total`. `fedBind` = pointer events delegados en `#schematic-id` (toque = seleccionar, arrastre de una línea = `gridMedidaCol/Row`
    en pasos de 10 mm, con el signo invertido en vista de adentro). La selección se resalta con `.sel` (amarillo) y `fedMarcarSel`.
  - **Panel** (`fedPanelHtml`): Hueco A × H (`gridSetHueco`: reparte proporcionalmente, las fajas conservan su alto), «⟲ Plantillas»,
    «👁 Vista» (`gridSetVista`), Modo avanzado, «✓ Listo» (`fedCerrar`); chips de vidrio/color (globales) y serie por familia
    (`fedGlobal`: `serieCor` a correderas y galandajes, `serieAbat` a abisagradas); «+ franja arriba/abajo» (`fedFaja`: louver 400 por
    defecto); hoja contextual (`fedSheetHtml`): PARTE → medidas (la vecina absorbe la diferencia), «Dividir a lo ancho / a lo alto»,
    «Unir con la de la derecha / de abajo», fichas «Esto es…» (`FED_FAMS` con pictos `fedPicto`; `fedPonerEl` → `gridFamCelda`, serie
    del hermano de la misma familia, defaults puerta adentro/izq y cor2 interior I; limpia `hoja_layout/tipologia` si deja de ser
    puerta/pf) y `fedDetallesHtml` (solo lo que cambia la obra: apertura/hojas/lado/semi-fijo, hoja interior, bolsillo, OB, plegable,
    lamas, paños, tira de tipologías + travesaños + relleno por panel vía `fedLayout` → `doorLayoutOp`, vidrio de la parte); LÍNEA →
    las dos medidas, tubo de refuerzo (`fedTubo` entre/entreH) y «Quitar la línea»; FRANJA → alto, quitar, «Esto es…», lamas.
    Al pie, la frase de obra en vivo y el aviso de `medidasSospechosas`.
  - **Helpers puros** (verify.mjs `FACHADA V2 OK`): `gridDividirAncho(st, ci, ri, mmIzq)` (columna nueva a la derecha; las demás
    filas de la columna se fusionan con span/fus para que el dibujo no cambie; el elemento se queda en la mitad GRANDE y la otra nace
    `_nuevo:true` = «¿qué va aquí?»/«POR DEFINIR»), `gridDividirAlto` (fila nueva debajo; en un módulo con span también en sus huecos;
    se niega si una fila fusionada de ABAJO cruza la columna: `gridSpanCruza`), `gridUnirCols` (dos columnas simples → una, gana la más
    ancha; si no, fusión con span como el modo avanzado), `gridUnirFilas`, `gridMedidaCol/Row`, `gridSetHueco`, `gridPlantilla(st, key,
    W, H)` con `GRID_PLANTILLAS` (puerta_pf: pf 510 | puerta adentro bisagras a la derecha vista de afuera (`lado:'izq'`); cor_pf: cor2
    65 % E100 | pf; pf_vent: louvers 400 arriba / pf; puerta_louver: louvers arriba con span 2 + pf 40 % | puerta; muro: mc 3 × 2 con
    `st.muro`; vacio: un pf «por definir») y **`gridFraseObra(st)`** («Vista de afuera, de izquierda a derecha: paño fijo 510 × 2000 ·
    puerta 1100 × 2000, abre hacia adentro, hacia la izquierda (bisagras a la derecha). Arriba, sobre las partes 1 a 2: ventilación de
    louver de 400 de alto.» + franjas + refuerzos; muro cortina en una línea), que el resumen imprime bajo `compDesc` (va al PDF y a la
    ficha). Nombres de obra en `FED_NOM` (las tablas `CELDA_NOM`/`CELDA_NOM_P` son locales de otras funciones).
  - **Ciclo**: una fachada nueva del catálogo abre el editor con las plantillas (`addItem` → `fedAbrir(id, {plantillas:true})`);
    validar (`toggleLock`) cierra el editor y `fedLimpiarNuevo` quita toda marca `_nuevo`; mientras se edita el dibujo crece a 620 px
    (`adaptDrawingToContent`). Probado en navegador (1100 y 820 px): plantillas, tocar parte/línea, dividir, arrastrar (745 → 950 con
    el total fijo), chapa con lamas verticales, tipología en un paño fijo, vista de adentro (índices originales), validar → resumen con
    la frase, recarga, muro cortina. CSS `.fed*` junto a `.grid-card`; oculto en `printing-sheets` y `readonly-view`.
- **Selector de tipo de celda REDUCIDO (2026-09-14, "haz lo mismo que con plegable")**: el select
  principal muestra `GRID_FAMILIAS` (Paño Fijo, Corredera, Galandaje, Plegable, Puerta, Ventana, OB,
  Proyectada, Louver, Muro) y la variante va en una fila "Hojas" dentro de `cellExtra` (`COR_VARS`
  / `GAL_VARS`, esta última sin centrales cuando hay esquina). `celdaFamilia(celda)` /
  `gridFamCelda(fam, cur)` (conserva la variante si ya era de esa familia, si no cor2/gal1). Los
  valores internos de `celda` no cambian; `cellCfgFull('celda')` y los setters ponen el aluminio
  por defecto al cambiar de variante. `GRID_CELDAS` sigue siendo la lista completa (`CELDA_NOM`).
- **Paño Fijo con divisiones dentro de la fachada** (2026-09-17, usuario: "3 paños de 2000 deberían
  ser un solo paño fijo con divisiones, como el Paño Fijo dinámico"): la celda `pf` acepta `panos`
  (1/2/3/4/5/6/8/10, fila "Paños") y `union` (`'T'` perfil | `'tope'`, fila "Unión" solo con >1) —
  mismos campos que `fachada_din`. `gridCell` dibuja la unión "T" como un marco por paño (cada paño es
  su propio `extrudedPanel`, doble trazo igual al perímetro — pedido del usuario, la línea sola parecía
  vidrio a tope) y la unión a tope como línea fina, y
  una "PF" por paño; `fajaDivXs` alinea la división de la faja con esos paños; el resumen dice
  "3 paños iguales de 2000 mm · división \"T\" (perfil)" (specList recibe `w` de la columna/faja).
- **Muro de cortina (2026-10-17, usuario: "un selector de ancho × alto total y cantidad de módulos… como un paño
  fijo con muchos cuadros")**: desplegable "🏢 Muro de cortina (generar módulos iguales)" arriba del pop-up
  (`renderGridBuilder`): ancho total, alto total, módulos a lo ancho (1–30) y a lo alto (1–20); la línea
  `#muro-mod-${id}` dice "Cada módulo: 1200 × 800 mm · 20 módulos" en vivo (`gridSetMuro` guarda `state.muro =
  {w, h, nc, nr}` sin tocar la grilla); "⚙️ Generar módulos" (`gridGenerarMuro`) reemplaza `cols` por nc columnas
  × nr filas de `pf` con `celdaAluDefault('pf')` (reparto redondeado, la última columna/fila absorbe la diferencia
  para que la suma dé el total; `confirm()` si había algo más que una columna de PF) y `gridAlto = h`. Después cada
  módulo se cambia a puerta/ventana/corredera desde su columna, como siempre (nada nuevo en el dibujo: es la misma
  grilla). Resumen: `compDesc` agrupa nombres consecutivos iguales ("9 × Paño Fijo + Puerta Abisagrada + 8 × Paño
  Fijo"), las filas idénticas consecutivas de una columna se agrupan ("3 × Paño Fijo — alto 800 mm") y, si
  `state.muro.nc === cols.length`, una línea "Muro de cortina: 5 × 4 módulos de 1200 × 800 mm". `verify.mjs`: 5 × 4
  con una puerta y una corredera (RENDER OK: 278).
  **Segunda vuelta (mismo día, con captura)**: (1) celda nueva **`mc` "Muro cortina (módulo)"** (en `GRID_CELDAS`,
  `GRID_FAMILIAS`, `CELDA_NOM`, `ALU_POR_CELDA.mc = []`): vidrio con marco SIN la etiqueta "PF" ("ya no es un paño
  fijo"); el generador crea `mc`; el título del resumen pasa a "FACHADA MURO CORTINA" si hay alguna y la línea `compDesc` ("7 × Muro cortina
  (módulo) + Corredera…") NO se muestra en ese caso (usuario: "no se entiende y no es necesario"); perfil de muro
  cortina **4" o 6" por separado vertical y horizontal** (`state.muro.perfV/perfH`, selects en el generador,
  `gridSetMuroPerf`; resumen "Perfil de muro cortina: vertical 6" · horizontal 4""). (2) **Cotas de alto UNA sola vez a
  la IZQUIERDA** ("no es necesario marcar por dentro todos los altos"): `rowDims` lleva `col` y `seq` (altos de su
  columna); la primera columna con filas apiladas es la referencia y sus cotas van a la izquierda (`rdIzqX`, más a la
  izquierda si hay fajas; `extRowIzq` ensancha el viewBox); solo las columnas con otra secuencia conservan las cotas
  dentro (a la derecha de la celda). (3) **Fusión de módulos**: a lo ANCHO con `row.span = n` en el módulo maestro y
  `{celda:'fus', h, de: ciMaestro}` en la misma fila de las columnas absorbidas — `spanW/spanMm` dan el ancho
  dibujado/real, `gridCell` recibe `cwCell` y `w` real, `cellsCol[].w` para el marco por celda (`especial` también con
  span/fus; `fus` es `sinMarco`), el tubo vertical entre columnas se dibuja por tramos saltando las filas que cruza un
  módulo fusionado (`cortes`), la planta usa `planWidth(ci)` (ancho fusionado si la fila operable tiene span; `needs`
  igual) y el resumen muestra "(fusión de 2 módulos a lo ancho)" con el ancho sumado y no lista los `fus`. A lo ALTO
  (`gridFusionarAbajo`): la fila absorbe la de abajo (alto = suma, + tubo si modo suma) y conserva el tipo de arriba.
  Botones por fila en el pop-up: "⇆ Fusionar con la columna N" (solo si esa fila existe en la siguiente columna con el
  MISMO alto y no es hueco/maestro), "⇅ Fusionar con la fila de abajo" (sin spans), "Separar" (devuelve `mc`, o `pf` si
  la fachada no es muro cortina); el hueco muestra "↤ Fila N: fusionada con la columna M". `gridSetRowH` del maestro
  arrastra el alto de sus huecos; `gridDelCol`/`gridDelRow` separan antes de borrar (`gridSepararEn`). `verify.mjs`:
  muro `mc` 5 × 4 con corredera de 2 módulos y puerta de 2 filas, tubos en modo suma, y con faja superior (RENDER OK: 280).
  **m² del muro de cortina (Dylan 2026-12-15, «agrégame un cálculo de cantidad de m² cuando se construye un muro de cortina»; hecho
  directo, sin maqueta)**: `muroM2Txt(w, h, nc, nr)` añade a la línea en vivo del generador «· Superficie total 19.20 m² (0.96 m² por
  módulo)» (al abrir y en `gridSetMuro`); `muroM2Real(st)` mide la grilla REAL (módulos `mc` = muro cortina, el resto «otros
  elementos», `span` incluido, `fus` no cuenta) y el resumen/PDF imprime «Superficie: 19.20 m² (18.24 m² en 19 módulos de muro cortina
  + 0.96 m² en otros elementos) · × 2 = 38.40 m²» bajo la línea «Muro de cortina:» siempre que haya alguna celda `mc`; la frase de obra
  del muro dice «…, 19.20 m², vista de afuera». Helper `m2(mm²)` → texto con 2 decimales. Probado en navegador (5 × 4 de 6000 × 3200,
  un módulo convertido en puerta, cantidad 2).
  **Los muros vacíos desaparecen del resumen (Dylan 2026-12-15, captura: «quita todo lo que tenga que ver con los muros»; primero
  pidió «quita las especificaciones», que dejó una línea gris, y luego todo)**: en DETALLE POR ELEMENTO una celda `vacio` no se
  lista (columna entera → nada; fila apilada → se salta y si la columna queda sin filas no se lista; faja `vacio` → nada; el hueco
  `fus` de un muro fusionado → nada, `esHuecoDeMuro`); `muroM2Real` NO cuenta los muros en «Superficie» (la captura sumaba un muro
  de 1590 × 4098 como «otros elementos»); `gridFraseObra` no nombra los muros (ni como parte, ni como banda, ni como faja). El dibujo
  y la perfilería no cambian. Probado en navegador con la réplica de la captura (muro fusionado en 2 columnas) y con muro suelto + faja.
  **Resumen del muro de cortina SIN módulo por módulo (Dylan 2026-12-15: «aunque se cree por módulos no es correcto que el detalle
  sea módulo por módulo»)**: con alguna celda `mc` (`esMuroCortina`), DETALLE POR ELEMENTO imprime UNA línea «Módulos de vidrio: 8
  (7.54 m²) · templado 3/8" (10mm)» con las medidas agrupadas («4 de 780 × 1366 mm · 2 de 795 × 1040 mm…», `anchoDe` suma el span) y
  debajo «ELEMENTOS INTEGRADOS EN EL MURO CORTINA» solo con las celdas que no son `mc`/`vacio`/`fus` (medida + «columnas 1–2, fila 4» +
  `specList`); las fajas siguen con `fajaLine`. La línea «Muro de cortina: 4 × 4 módulos (788 × 1285 mm al generar) · Perfil…» se
  acortó. Las fachadas sin `mc` siguen listando columna por columna.
- **Perfilería del muro cortina (Dylan 2026-12-15: «calcula la cantidad de perfil que lleva; perfil, tapa y embellecedor miden 6.40;
  1 perfil lleva una tapa y un embellecedor; haz un cálculo según tu lógica y lo verifico»)**: `muroPerfiles(st)` (junto a `muroM2Real`;
  solo con celdas `mc`) arma el mapa de módulos sobre la grilla BASE (`muroMapa`: `mcReparto` + `_rb`/`span`/`fus`; `vacio` = nada) y
  cuenta **verticales** (montantes: una pieza por tramo continuo de cada línea entre columnas y en los bordes donde a ambos lados no está
  el mismo módulo; se cortan donde cruza un módulo fusionado o un muro) y **horizontales**: **regla de Dylan (2026-12-15, «no es una
  verdad absoluta»): el de SUELO y el de PLAFÓN toman todo el ancho (pieza continua por tramo de muro), los montantes van entre los dos
  (−90 mm al cortar) y los travesaños INTERMEDIOS van entre montantes (−90 mm al cortar), una pieza por tramo**; los largos se cuentan
  NOMINALES (lo que importa es la cantidad exacta de barras; `MC_DESC_MM` guarda los 90 mm para la herramienta de muros cortina del
  Taller); piezas > 6400 se parten (empalme); **mapa con la geometría REAL de cada columna** (`muroMapa`: las filas base son todas las
  líneas horizontales distintas; `vacio` = nada; alucobond / chapa / louvers = módulo), no con `st.muro.rows`, que puede quedar viejo —
  `mcReparto` también descarta un reparto guardado cuya suma no cuadra con las filas reales (caso «Fachada LOCAL TERRENAS»: 2 × 1375 vs
  1700 / 2300); **mismo perfil en los dos sentidos → las piezas comparten barras** (`compartidas`; Terrenas: 6 montantes de 4000 + 8
  horizontales = 11 barras de 4", no 12); `muroBarras` = mejor ajuste en barras de 6.40 **sin
  viruta ni sanear (supuesto)**; tapa y embellecedor = mismas barras que el perfil. Perfil = `st.muro.perfV` / `perfH`: **por defecto 4" en los dos sentidos (Dylan 2026-12-15: «ya por casos especiales cambiamos el tipo de perfil»)**; antes el constructor v2 arrancaba el vertical en 6". Sale en el
  resumen/PDF («Perfilería del muro cortina: verticales 6": 5 piezas (5 × 3000) = 15.00 ml → 3 barras · horizontales … · Total: 6 perfiles
  + 6 tapas + 6 embellecedores · × cant»), en la nota del constructor (`mcPanelHtml`) y en la perfilería del proveedor (`perfFachadaGrid`:
  6 filas «Muro cortina vertical / horizontal (perfil · tapa · embellecedor)» serie «Muro cortina N"» y el vidrio por módulo con «descuento
  del muro cortina por definir»; los `mc` ya no se cuentan como marco P40). `verify.mjs`: 4 × 3 simple (5 montantes + 2 × 4000 + 8 × 1000, 3 + 3 barras),
  módulo fusionado 2 × 2 (montante cortado a 1000), muro tapado (plafón 3600, suelo 2400), piezas de 7 m con empalme. Lógica validada por
  Dylan (suelo/plafón enteros); pendientes viruta y descuento de vidrio.
- **Constructor de MURO CORTINA en 3 pasos (Dylan 2026-12-15: «la construcción ahora es fastidiante, vamos a mejorar el proceso»;
  «que pueda tener medidas distintas»; hecho directo, sin maqueta)**. Es un MODO del drawer v2 (`FED_MC[id]`, título «🏢 Muro
  cortina»), no otro editor: mismo `fedAbrir`/`fedBind`/capa táctil y el MISMO modelo de datos (`cols/rows/span/fus/muro`), así que
  el modo avanzado, el resumen agrupado y lo guardado siguen valiendo. Entradas: botón del catálogo «Muro cortina» (familia Fachadas,
  `agregarMuroCortina` → `FED_MURO_NEXT`), la plantilla «Muro cortina 3 × 2» del v2 (`fedMuroModo`) y «✏️ Construir la fachada» de
  una fachada que ya tiene módulos `mc` (`fedAbrir` lo detecta con `esMuroCortinaSt`); «⟲ Fachada normal» vuelve al v2. Panel
  (`mcPanelHtml`): **1 · Hueco** A × H (`mcHueco` reparte en proporción), perfil vertical / horizontal 4" / 6" (`st.muro.perfV/perfH`),
  vidrio y color de la fachada; **2 · Columnas / Filas** como listas de medidas («780 780 795 795» / «1040 1366 1366 1366»,
  `mcRepartoTxt` → `mcAplicarReparto`; «N iguales» → `mcIguales`, la última absorbe el redondeo); línea con módulos, m² y módulo tipo;
  **3 · tocar un módulo** → `mcSheetHtml`: «Esto es…» (Vidrio = `mc`, puerta, corredera, ventana, OB, proyectada, plegable, galandaje,
  puerta flotante, louver, chapa, alucobond, Muro (tapar) = `vacio`; `mcPonerEl` → `fedPonerEl`), «⤡ hasta otro módulo…» (`mcHasta` +
  el siguiente toque en el dibujo → `mcFusionarHasta` → `mcFusionar(st, c0, r0, c1, r1)`: fusiona el RECTÁNGULO de una vez —a lo alto
  dentro de cada columna y a lo ancho con `span`/`fus`—, conserva lo que era el primer módulo; cada fila fusionada guarda `_rb` = filas
  base que cubre), «⇲ Separar en módulos» (`mcSeparar`: vuelve a los `mc` del reparto, el elemento se quita), **«Medida del elemento»**
  (`r.elW`/`r.elH`, `mcSetEl`: solo si es menor que el hueco; el resto queda como vidrio fijo del muro: el dibujo pinta el hueco como
  `mc` y el elemento encima centrado —puertas, correderas, plegables y galandajes apoyados abajo—; el resumen dice «Puerta 700 × 1200
  mm · columna 2, fila 3 · en un hueco de 780 × 1366 mm (el resto, vidrio fijo…)»; `muroM2Real` separa ese resto («+ 0.23 m² de vidrio
  fijo alrededor de ellos»); `perfFachadaGrid` usa la medida propia) y `fedDetallesHtml` de siempre. `mcReparto(st)` lee el reparto
  base de `st.muro.rows` (o de la columna con más filas); `mcAplicarReparto` con el mismo número de columnas y filas solo cambia medidas
  (las fusiones se conservan vía `_rb`), con otro número rehace la grilla conservando los elementos simples por posición. El generador
  viejo del pop-up avanzado sigue existiendo. `verify.mjs`: `MURO CORTINA OK` (asegurar, reparto, fusión en fila y en rectángulo,
  rechazo de un rectángulo que cruza una fusión, reparto que conserva fusiones, render con `elW/elH`, capa táctil = 10 rects —los
  huecos `fus` no llevan—, m² con resto, separar, cambio de número de módulos). Probado en navegador: catálogo → drawer en modo muro,
  reparto por listas, corredera sobre 2 columnas, muro sobre 2 × 3, puerta 700 × 1200 dentro de su módulo, resumen agrupado.
- **Encabezado del pop-up con la referencia** (2026-09-17, "ayudará a no equivocarse"): bajo
  "🧩 Fachada compuesta" va en amarillo `czRefUbiTxt(id)` ("Ref. F2 · Fachada frontal") o, si la
  tarjeta no tiene ref/ubicación, un aviso gris para escribirlas.
- **UI**: la tarjeta (`.grid-card`, media línea por defecto; `adaptDrawingToContent` recorta el
  viewBox y ajusta el alto con tope 430px) solo muestra el dibujo + botón "✏️ Editar fachada
  compuesta" → `abrirEditorFachada(id)` abre un **pop-up lateral** (drawer `#fachada-editor` a la
  derecha, ancho `min(430px, 94vw)`) con `renderGridBuilder(id)` dentro de `#grid-builder-${id}`;
  el lienzo se estrecha (`padding-right`) y se bloquea el scroll para que la fachada quede fija al
  frente mientras se edita; `cerrarEditorFachada()` restaura todo. Setters `window.gridSet*` /
  `gridToggle*` / `gridAdd*` / `gridDel*` / `gridFaja*` → `gridDraw(id)` (solo redibuja) o
  `gridFull(id)` (redibuja + regenera el formulario, cuando cambia el layout de opciones). NO pasa
  por `updateState`/`getMenuOpciones`. Selector global: solo `Color de vidrio` (se quitó "Vidrio
  por defecto", redundante — el vidrio va por celda).
- **Resumen/PDF** (`generateSummary`, rama `fachada_grid`): encabezado "FACHADA COMPUESTA" con ancho
  × alto total y una descripción legible de qué la compone (`compDesc`, ej. "Corredera 2 Hojas +
  Puerta Abisagrada + 3 ventana proyectada superior"); "DETALLE POR ELEMENTO" con una fila por
  elemento: nombre, medida `ancho × alto mm` etiquetada, y `specList` con material, **vidrio
  efectivo por elemento** (`o.vidrio || state.vidrio` + grosor; `vacio` no lleva), apertura y lado
  ("abre izq./der."), manija, hoja interior, cierre, cerradura, mosquitera, división. Tubos con
  redacción para fábrica: "Tubos laterales (izq. y der.): incluidos/NO incluidos en el ancho
  total", "Tubo horizontal entre columnas: incluido en la altura total", etc.
- **Fachada de ESQUINA (en "L")** — pedido del usuario (2026-09-05) a partir de un plano de
  arquitecto real (Sienna tipología C-3: elevación desplegada plana con la esquina marcada por una
  línea punteada, y la planta mostrando la "L" real). Campos: `esquinaLado` (`''` | `'izq'` |
  `'der'`) y `esquinaCols` (cuántas columnas forman el ala, 1..cols-1; default 1). Opción "Esquina"
  en el pop-up (solo con 2+ columnas; `gridSetEsquina`/`gridSetEsquinaCols`). El **ala** (las
  primeras N columnas si `izq`, las últimas si `der`) gira 90° **hacia adentro**; el resto es el
  **frente**. `renderFachadaGrid`: (1) elevación desplegada sin cambios + línea punteada vertical
  en `cornerX` de arriba a abajo + etiqueta "ESQUINA" (una línea por encima de "VISTA EXTERIOR",
  `vbY=-14` en ese caso) + una fila de cota extra "ala | frente" (si alguna tiene más de una
  columna); (2) planta: el frente se dibuja como siempre con `gridColPlan` sobre `planY`, y el ala
  con el MISMO `gridColPlan` en coordenadas locales (x como en la elevación, y = interior arriba)
  dentro de un `<g transform="matrix(...)">` que la gira 90° hacia arriba desde la esquina — ala
  izquierda: `matrix(0 1 -1 0 cornerX planY-wingW)` (extremo lejano arriba, exterior a la
  izquierda); ala derecha: `matrix(0 -1 1 0 cornerX planY)` (exterior a la derecha). `planY` baja
  lo necesario para que el ala (largo `wingW`, a la misma escala que la elevación) quepa entre la
  cota de ancho y la pared; `planLeftExt`/`planRightExt` ensanchan el viewBox si el exterior del
  ala (rieles/arcos) sobresale. Las etiquetas int/ext se mueven al lado derecho del frente cuando
  el ala está a la izquierda. Resumen: línea "Fachada de esquina (en L): ala … + frente …".
  **Giro y ángulo del ala (2026-09-18, usuario: "más opciones de configuración de esquina")**:
  **UI simplificada (mismo día, "giro 1, giro 2… no se entiende nada de esa frase")**: select
  "Esquina" (sin / con), "Giro 1 └ · 2 ┌ · 3 ┘ · 4 ┐" (`ESQ_GIROS` ↔ `esquinaLado`+`esquinaGiro`,
  `esquinaGiroN`/`esquinaGiroGlifo`, setter `gridSetEsquinaGiroN`), "Ala" (columnas) y "Planta"
  (`planInterior` `'arriba'` default | `'abajo'`: solo invierte las etiquetas int/ext de la planta, el
  dibujo no cambia — el usuario dijo que la planta ya salía bien, solo las etiquetas). Resumen:
  "Fachada de esquina · Giro 4 ┐: ala derecha de 1900 mm (1 columna) + frente de 1090 mm".
  `esquinaGiro` `'adentro'` (default) | `'afuera'` y `esquinaAngulo` (90 default; la
  lógica admite otros ángulos pero el selector se quitó de la UI a pedido del usuario: "90° es
  suficiente, solo quiero girar en todas las posibilidades" → lado izq/der × giro adentro/afuera). La planta calcula la dirección del ala `dW` y su normal `nW` rotando las del frente
  (`rotV`, φ = 180 − ángulo; izq adentro = +φ, der adentro = −φ, afuera invierte) y arma la matriz
  del ala (izq: p = esquina + (wingW − x)·d + y·n; der: p = esquina + x·d + y·n — con adentro/90° salen
  las matrices de siempre). El espacio de la planta (planY, planExtra, planLeftExt/RightExt) sale de la
  caja envolvente del ala (`wMinX/wMaxX/wMinY/wMaxY`) y no de "wingW hacia arriba". Si el ángulo no es
  90° se rotula junto a la esquina; el resumen dice "gira hacia AFUERA a 135°". La elevación desplegada
  no cambia. `verify.mjs`: 8 combinaciones.
  **Hojas que se encuentran en la esquina (2026-09-05, regla del usuario):** las dos hojas que
  llegan a la esquina — la EXTERIOR de cada columna adyacente — deben cerrar una contra la otra
  (cierre multipunto de esquina, sin poste). Funciona cuando en el ala la hoja exterior queda del
  lado de la esquina y en el frente también (ej. esquina izq: col. 1 "Hoja interior: Izq.", col. 2
  "Hoja interior: Der."); al revés (las dos interiores en la esquina) también cierran, en la
  línea de pared. `renderFachadaGrid` arma `cornerMap` para las 2 columnas adyacentes si ambas
  son correderas en escalera: `{end:'start'|'end', vmax, extend}` (`extend` = las dos hojas de
  esquina son exteriores); `gridColPlan` entonces desplaza los rieles de la columna con menos
  vías hacia afuera (`shift = vmax - vias`, para que las dos exteriores vayan en el MISMO riel)
  y prolonga la hoja de esquina `depth·g` más allá del borde de su columna, hasta el cruce con
  el riel de la otra — verificado con coordenadas (punto de encuentro idéntico). Config mixta
  (una interior, otra exterior) se dibuja tal cual, sin cerrar. **Faja de un solo lado**
  (`faja.esquinaSolo`: `''` toda | `'frente'` | `'ala'`, select "Sobre" en cada faja solo con
  esquina): `esqE` (calculado temprano) da los rangos de ala/frente y `fajaRange` fija
  `offFa/bwFa` (y `drawFajaDiv` filtra las divisiones a ese rango) — como el plano del usuario
  (faja superior solo sobre el frente). Resumen: "Faja superior solo sobre el frente". Flechas de
  `cor3` en la fachada: todas hacia el lado de "Hoja interior" (como la suelta; antes alternaban).
  **Cierre "Multipunto de Esquina"** (`cierre: 'multipunto_esquina'`, `CIERRE_COR`): SOLO en el
  select de cierre de las correderas (pedido explícito), no en puertas, y **solo cuando la fachada
  es de esquina** (`st.esquinaLado`; 2026-09-17 — `cierreCorOpts(cur)` conserva la opción si la
  celda ya la tenía elegida); el resumen mapea los
  valores de cierre a texto legible (antes imprimía el value crudo). `verify.mjs` cubre `izq` y
  `der` (RENDER OK: 80).
- **Cotización cliente / `enviarOrden`**: como `type !== 'draw'`, la fachada compuesta sí tiene SVG
  y viaja como cualquier tarjeta (no necesita el caso especial del CAD).

## Plegables (acordeón) — `type:'pleg'`, `categoria:'plegable'` (2026-09-14)

Pedido del usuario con tres referencias: plano de arquitecto ("V2 (2U) Ventana tipo acordeón" de
4,78 × 2,90 m: 5 hojas + faja de louvers de 0,40 arriba, zigzag punteado con flechas), los
**esquemas del fabricante** (330, 431, 550, 633, 651, 1055 — "permitir únicamente estas opciones")
y la **ficha técnica de la serie E63** (ancho máximo **850 mm por hoja**, alto máx. 3000, vidrio
5–18 mm). "Para evitar un menú grande como correderas/galandajes: un botón 'Plegables' y varios
selectores". El usuario mandará más datos/series; por ahora solo E63.

- **Esquemas extra (mismo día, pedido del usuario: "6/7/8/9 para estar tranquilos")**: además de los
  6 del fabricante, `PLEG_ESQUEMAS` tiene 660/770/880/990 (todas a un lado), 761/871/981 (n-1 +
  puerta de paso) y 844 (4+4), con el mismo patrón de código. Un hueco ancho con todas las hojas a
  un lado quedaba bloqueado por la hoja máx. de 850 mm con solo 5 hojas.
- **Centrales con flechas** (usuario 2026-09-17: "4 + 4 desde el centro" junto a "laminado 5+5" se
  confundía con un grosor de vidrio): etiquetas `6 hojas ← 3 + 3 → desde el centro`, `8 hojas ← 4 + 4 →…`,
  `10 hojas ← 5 + 5 →…`; el detalle de la fachada dice "hojas: 8 hojas ← 4 + 4 → (desde el centro)".
- **Sin la palabra "esquema" ni su código en la UI** (usuario, mismo día: "nos confunde más que otra
  cosa"): el selector dice "Hojas: 6 hojas a un lado / 3 hojas + puerta de paso / 3 + 3 desde el
  centro", el resumen "6 hojas: 6 plegables a la izquierda · pliega hacia afuera", la fachada
  "Hojas". Los códigos 330/431/… siguen SOLO como claves internas de `pleg_esquema`.
- **Desde el centro → sin "Pliega a…"** (usuario, mismo día): `plegEsCentral(esq)` (izq y der > 0)
  oculta el toggle de la tarjeta (`refreshPlegHint`, también al crear/restaurar) y la fila "Pliega"
  de la fachada (`cellCfgFull('pleg_esquema')` reconstruye el pop-up).
- **Modelo**: `pleg_esquema` (clave de `PLEG_ESQUEMAS`: `{ n, izq, der, puerta, label }` — el "1"
  final del código es una hoja de PASO abisagrada en el extremo opuesto al plegado), `orientacion`
  = hacia dónde se RECOGEN las hojas (toggle etiquetado "PLIEGA A LA IZQUIERDA/DERECHA"; base
  dibujada plegando a la izquierda, 'D' espeja todo incluida la puerta de paso), `pleg_apertura`
  `'afuera'|'adentro'`, `tipo_aluminio` = serie (`PLEG_SERIES`, solo `E63`), vidrio/grosor/color,
  `cierre`, `cerradura`, `color_manija`, `vista`. Sin mosquitera. Defaults en `addItem`: 330,
  afuera, E63, templado 10 mm, 2400×2400.
- **Regla de hoja máxima (bloquea)**: `plegHojaMm(state)` = `ancho / n`; `plegProblemas(state)`
  devuelve avisos si la hoja supera `hojaMaxMm` de la serie o el alto supera `altoMaxMm`. Entra en
  `medidasSospechosas` (tarjeta suelta y celdas `pleg` de la fachada) → no deja fijar, guardar ni
  enviar (misma vía que cm-vs-mm). Aviso en vivo bajo las medidas (`#pleg-hint-${id}`,
  `plegHintHtml`/`refreshPlegHint`, refrescado desde `updateState` con ancho/alto/esquema/serie)
  y en rojo bajo el dibujo ("5 hojas × 956 mm ⚠ máx. 850"). Ej. real: 4780 ÷ 5 = 956 → hay que
  pasar a 633 (797 mm).
- **Dibujo**: `plegLayout` (proporcional, misma caja 92×40 que el galandaje), `plegHojas` (hojas
  ya orientadas `{tipo:'pleg'|'puerta', dir:'L'|'R', grupo}`), `plegElev` (marco perimetral + una
  hoja = un `panelFnFor` con marco → louvers/tubos también) y **`plegSimbolos`** (compartido con la
  fachada): zigzag PUNTEADO por grupo con flecha en la punta hacia donde pliega (como el plano) y
  chevron de abisagrada en la hoja de paso (vértice al lado libre, bisagra en la jamba exterior —
  coherente con la planta del esquema del fabricante). `glassLayer` genérico se salta el plegable.
  Cotas genéricas (ancho arriba, alto a la derecha); viewBox `-14 -6 144 126`.
- **Planta** `plegablePlan(state, uid, opts)` (PT=84, sin `<g>` anidados para que `composePanos`
  pueda moverla): riel gris, cada grupo medio recogido en zigzag contra su jamba (bisagras como
  puntos), puerta de paso con hoja a 30° + arco punteado. `dirY = (afuera === vista afuera) ? +1 :
  -1` (observador abajo, misma regla que el galandaje). `plegablePlan.lastTop/lastBottom` para la
  fachada. Va en `<g class="plan-view-layer">` → el **paño adosado** funciona (`renderPanoSection`
  admite `plegable`): así se arma el V2 del plano (faja de louvers arriba).
- **Fachada Compuesta**: celda `pleg` en `GRID_CELDAS`/`CELDA_NOM`, aluminio `E63` (agregado a
  `ALU_MASTER`, `ALU_POR_CELDA.pleg`), config por celda `pleg_esquema` / `lado` (pliega izq/der) /
  `pleg_apertura` / cierre / cerradura; `gridCell` dibuja hojas + `plegSimbolos`; `gridColPlan`
  reusa `plegablePlan` (mini con `vista:'adentro'`, escalado `w/gl.W` y volteado en y); `needs`
  reserva la profundidad hacia ext/int según `pleg_apertura`; `hayOperable`/`rowOp` lo cuentan;
  el resumen dice "esquema 431 (4 hojas + puerta de paso) · pliega a la der. hacia afuera".
- Partes de fábrica `PARTES_SETS.plegable` (Marco/Riel, Hojas, Vidrios, Bisagras/Carros/Cierres);
  etapas de instalación = las del galandaje (`getStageSetKey`). `verify.mjs`: 6 esquemas × 3
  combinaciones + regla de hoja máx. + celda de fachada (RENDER OK: 154).

## Mosquiteras — `type:'mosq'`, `categoria:'mosquitera'` (2026-09-22)

Pedido del usuario: "un módulo llamado mosquiteras: mosquitera (solo tela), mosquitera fija (perfil
P92), mosquitera (corredera) P92 o E70 y mosquitera deslizante (Zacundo Systems)". Mismo patrón que el
plegable: UN botón "Mosquitera" en el menú lateral y el tipo se elige en el menú de la tarjeta. Sin
vidrio (los campos `vidrio`/`espesor` quedan vacíos y no se leen). Todo vive en el bloque
"MOSQUITERAS" del `<script>` clásico (justo antes de `renderCortina`); `verify.mjs` lo cubre.

- **Modelo**: `mosq_tipo` ∈ `MOSQ_TIPOS` (`tela` default | `fija` | `corredera` | `deslizante`),
  `mosq_tela` (`MOSQ_TELAS`: fibra de vidrio / malla de aluminio / Pet Screen / plisada — la plisada
  SOLO en deslizante y las otras tres solo en los demás), `mosq_tela_color` (gris/negro/blanco; da el
  color de la rejilla del dibujo), `mosq_hojas` 1|2 (solo corredera/deslizante), `mosq_fijacion`
  (`MOSQ_FIJACION`: tela → velcro/imán/cinta adhesiva; fija → clips/tornillos/imán; los móviles no
  llevan), `tipo_aluminio` = serie (`P92`/`E70` solo en corredera; `mosqSerie(state)` devuelve P92 en
  fija y "Zacundo Systems" en deslizante), `color_perfil`/`color_ral` (acabado; oculto en solo tela),
  `orientacion` = lado de la HOJA (corredera) o hacia dónde se RECOGE (deslizante). Helpers:
  `mosqTipo`, `mosqMovil`, `mosqHojas`, `mosqSerie`, `mosqLayout` (caja proporcional 80×44, top 8,
  centrada en x=50, como el resto de los ítems a escala).
- **Cambiar el tipo** (`updateState('mosq_tipo')`, bloque dedicado antes del genérico): ajusta serie,
  tela y fijación a lo que admite el tipo nuevo y regenera el menú (`mosq_tipo` está en la lista de
  claves que regeneran opciones). `refreshMosqUI(id)` (al crear y al cambiar tipo) oculta el toggle
  IZQ/DER en tela/fija y le pone el texto "HOJA A LA…" (corredera) o "RECOGE A LA…" (deslizante).
- **Dibujo `renderMosquitera(state, uid)`** (despachado en `renderSVG` antes del CAD, con
  `applyFinish` para el perfil): la tela es un `<pattern>` de rejilla (`mesh-${uid}`, color de la tela)
  sobre fondo claro; el perfil es una banda maciza `evenodd` con los placeholders `#0A3D62/#0d3f5f`.
  Solo tela = malla con ribete gris oscuro (velcro = línea punteada interior; imán = cuadraditos en el
  perímetro). Fija = perfil P92 + marcas de clips (cuadrados) / tornillos (círculos) / imán. Corredera
  = marco con riel arriba/abajo, hoja(s) de MEDIO marco con perfil propio, ruedas y flecha hacia donde
  corre (1 hoja del lado de `orientacion`; 2 hojas se cruzan al centro) + planta con 2 rieles (ventana
  punteado, mosquitera exterior). Deslizante = guías/postes + tela plisada en zigzag (líneas verticales
  alternadas) con barra de tiro en el borde libre y flecha hacia donde se recoge (2 hojas = dos
  paquetes que cierran al centro) + planta con una guía y la tela en zigzag. Cotas `dimLineH`/`dimLineV`
  como el resto; etiqueta del tipo bajo la elevación; la planta va en `PT = y0+H+22` (título en
  PT−11.5, para no pisar la etiqueta). **Supuestos propios a confirmar con el usuario**: la corredera
  se mide como MARCO y cada hoja es ≈ ancho/2; la deslizante Zacundo se dibuja como plisada lateral
  sin riel de suelo (no hay ficha técnica todavía).
- **Resumen/PDF** (`generateSummary`, rama propia con `return` temprano, como cortina): "MOSQUITERA —
  A × H | Cant" + Tipo (y serie), Tela · color, Acabado del perfil (no en tela), Hojas/lado (corredera:
  "hoja a la derecha, corre hacia la izquierda · cada hoja ≈ 450 × 1400 mm (medio marco) · va en el riel
  exterior"; deslizante: "se recoge a la izquierda · guías arriba/abajo, sin riel de suelo"), Fijación.
- Partes de fábrica `PARTES_SETS.mosquitera` (Marco/Perfil, Tela, Accesorios); etapas de instalación
  `STAGE_SETS.mosquitera` (`getStageSetKey('mosq')`). `getCatName('mosq')` = "Mosquitera". No está en
  la Fachada Compuesta ni en el CAD. `verify.mjs`: 4 tipos × 1/2 hojas × izq/der + sin medidas
  (RENDER OK: 205).

## Ventana Security Lamas — `type:'win_lamas'`, `categoria:'lamas'` (2026-10-15)

Ventana de seguridad de lamas de vidrio (jalousie) con marco fijo de aluminio y operador por sección. Proveedor
real: **Forti Ventanas R.D.** (Santiago). El usuario entregó las listas de medidas estándar de The Builder's House
(Puerto Rico) SOLO como referencia de tamaños — «nada viene de Puerto Rico, ahí no hay flete ni nada» — y sus
costos reales en pesos: estándar RD$ 900/pie², a medida RD$ 1,100/pie², a medida con vidrio negro RD$ 1,150/pie².
Botón "Ventana Security Lamas" en "Ventanas y Puertas". Bloque "VENTANAS SECURITY LAMAS" del script clásico
(antes del de mosquiteras); `verify.mjs` lo cubre (2 lamas × 4 medidas × 3 vidrios + sin medidas, RENDER OK: 277).
- **Modelo**: `lama_pulg` `'4'` (102 mm) | `'3'` (76 mm) (`LAMAS_PULG`), `lama_std` (clave `"24x21.75"` de
  `lamasEstandar(pulg)` o `''` = a medida; elegirla escribe A × H en la tarjeta y los inputs; escribir A × H o cambiar
  de lama la recalcula con `lamasStdMatch`, ±6 mm por el redondeo pulgadas → mm), `lama_vidrio` esmerilado /
  evergreen / negro (`LAMAS_VIDRIOS`), `color_perfil` solo blanco / negro (mismo precio; `triggerGlobalUpdate` NO lo
  pisa con el acabado del encabezado), `mosquitera` `''|'con'`. Sin `vidrio`/`espesor`/serie. Sin toggle IZQ/DER.
  **Las medidas son de FABRICACIÓN** (lo que se pasa al proveedor en mm; él las convierte a pulgadas).
  **Catálogo y reglas = RESPUESTAS DE FORTI (doc del usuario 2026-10-20) + ficha FT-FV-01**: medidas estándar
  24/30/36" × altos de catálogo (`LAMAS_ANCHOS_IN`, `LAMAS_ALTOS_IN`: lama 4" hasta 57¾", lama 3" hasta 58¾";
  `lama_std` = clave `"30x37.75"`); **36" (914 mm) es el ancho MÁXIMO de una sección** (`LAMAS_SECCION_MAX_MM`; más es
  inestable; las secciones se unen con jamba macho/hembra; cuántas = elección del cliente → selector manual + automático
  = ninguna por encima de 36"); **operadores por sección: 1 hasta 29¾", 2 desde 37¾"** (`LAMAS_OPERADOR_2_DESDE_MM = 959`,
  `lamasOperadoresSeccion`), dibujados SOBRE LA JAMBA DERECHA de cada sección como en los dibujos de la ficha (2 → a 1/3
  y 4/5 del alto; 1 → al 62 %; usuario 2026-10-20: "no van tan abajo"), del color del marco con contorno negro; cristal `LAMAS_CRISTAL`
  "laminado 7/16" (11.1 mm) resistente a impacto" con acabados `LAMAS_VIDRIOS` (transparente, Acid Etched blanco =
  esmerilado, Blue Green = evergreen, Acid Etched negro — el negro es por encargo, 60 días, aviso en el resumen); aviso
  ámbar si el alto supera el estándar máximo (`LAMAS_ALTO_STD_MAX_IN`) y rojo si una sección pasa de 914 mm; la holgura de
  hueco de la ficha (marco + 6 / + 5 mm) NO se muestra (usuario: "yo ya pongo el descuento"); **tornillos** #12 × 3" inox
  de la ficha (`lamasFijacion`: cabezal 2 · antepecho 2 · jambas 5+5 por sección, 2+2 si alto < 959) — calculados pero
  **NO impresos** (usuario 2026-10-21: la hoja se envía al cliente; los tornillos, la nota "Forti convierte a pulgadas" y
  la justificación del nº de operadores y la nota "automático: ninguna sección por encima de 36" / elegidas a mano"
  son datos internos que van en la Academia; la línea de secciones queda "Secciones: 3 (≈ 578 mm · 22¾" cada una,
  unidas con jamba macho/hembra)" y solo conserva el aviso rojo si una sección pasa de 914 mm). Elegir una estándar regenera el menú (`lama_std` en la lista de claves que regeneran opciones). Un primer
  intento del mismo día usó los modelos A–D de la ficha (hoja de 762) y se revirtió al llegar las respuestas de Forti.
  **Precios de Forti en US$/pie² (doc 2026-10-20)**: viven en el Panel (`ops/calculador-precio-venta.html`, área sistema) —
  ver memoria `artal-ventanas-security-lamas`.
- **Secciones**: `lamasSeccionesAuto` = las mínimas para que ninguna pase de 914 mm (`LAMAS_SECCION_MAX_MM`; 1735 → 2)
  — **SUPUESTO propio** a confirmar con el proveedor. **Selector manual (usuario 2026-10-20, "el cliente quiere 3 y
  debo poder seleccionar")**: `state.lama_secciones` `''` (automático, el select dice "automático (2 por el ancho)")
  o 1..6; `lamasSecciones(state)` devuelve el manual si está puesto. Dibujo, resumen ("elegidas a mano" /
  "automático: una por cada 914 mm", con ⚠ roja si una sección queda por encima de 914 mm) y partes lo usan.
  `lamasPie2` = A × H / 92,903.
- **Dibujo `renderLamas`** (caja `mosqLayout` 80×44 a proporción real; `applyFinish` con blanco/negro): marco
  perimetral con placeholders + contorno gris fijo `#5a6672` (con marco blanco el perfil sería invisible), montantes
  entre secciones, lamas con degradado por tipo de vidrio y canto inferior oscuro (vidrio girado), clips en los
  extremos, palanca (operador) abajo a la derecha de cada sección, rect punteado si lleva mosquitera; nº de lamas =
  alto libre ÷ (ancho de lama × 0.85). Cotas `dimLineH/V` **con la medida en PULGADAS debajo de cada mm** (usuario 2026-10-20, "así lo ven de una
  vez"; `lamasMmAIn`, redondeo a ¼": 1735 → 68¼"; solo en este ítem); etiqueta "Security lamas 4" · 3 secciones · 9 lamas".
- **Resumen**: "VENTANA SECURITY LAMAS — A × H | Cant" + "Lama 4" · Medida estándar 24 × 21¾" (610 × 552 mm) / A
  medida (82 × 34¾" aprox.) · 19.70 pie²", secciones, marco, vidrio, mosquitera, nota de medida de fabricación.
  Partes de fábrica `PARTES_SETS.lamas`, etapas `STAGE_SETS.lamas` (`getStageSetKey('win_lamas')`).
- **Precio**: NO está en el cuaderno; vive en el Panel → Cotizaciones → Calculador de precio de venta, tarjeta
  "Ventana Security Lamas" (ver sección del calculador). Pendientes del proveedor: regla de secciones, costo del
  estándar con vidrio negro (se asume = estándar), costo de la mosquitera (la cotización 556 de ARTAL la incluye).

## Baranda v2: forma → planta → fijación → pasamanos → altura → despiece (Dylan 2026-12-09, maqueta validada)

Dylan: «mira cómo está construido el ítem barandas, analízalo a fondo como experto en barandas y diseño gráfico… hazme una maqueta
propuesta» → maqueta (análisis: sin pasamanos, base U sin despiece, extremos/esquinas indefinidos, L como lista de giros, escalera al
50 % fija, sin normativa) → «la propuesta está buena, puedes construir pero **olvida las normas, déjalo libre a elegir según su
criterio**» → NO hay avisos ni bloqueos de altura ni de vidrio (templado/laminado se elige libremente). Todo en el script clásico,
bloque «Baranda v2» junto a `despieceTramo` + `renderBaranda2D` + `renderBarandaBuilder`. Lo guardado se abre igual: sin campos
nuevos = pared en los extremos, esquina vidrio a vidrio, sin pasamanos, escalera al 50 %.
- **Modelo** (todo opcional sobre el `state` de siempre): `extIni`/`extFin` `'pared'|'libre'|'poste'` (`BAR_EXTREMOS`), por tramo
  `esquina` `'vidrio'|'poste'|'vuelta'` (`BAR_ESQUINAS`, solo cuenta si el tramo tiene `giro`) y `desnivel` (mm, escalera; vacío =
  50 % del largo, compat), `pasamanos` `'sin'|'u'|'tubo50'|'conector'` (`BAR_PASAMANOS`: Moldura U · Tubo redondo Ø 50 · Conector entre vidrios Ø 25 (`BAR_CONECTOR_MM`, uno por junta y por esquina vidrio a vidrio); el tubo 40×40 se quitó el mismo día: «no es opción»), `forma` suma `'libre'` (giro y ángulo a mano
  por tramo); la forma «Escalera» de la UI es `pose:'escalera'` (`barFormaUI`). `BASE_U_VIDRIO_MAX_MM = 2500` (supuesto propio) y
  `BAR_POSTE_MM = 50`.
- **Despiece para TODOS los sistemas** (antes solo prensas/conectores): `barTramoDesc(st, i)` da el descuento de cada borde (pared 20 ·
  libre 0 · poste 70 · esquina vidrio a vidrio 0 en el tramo que llega y el espesor del vidrio en el que sale · esquina poste 45 ·
  unión recta 10) y `Lef` (largo en la pendiente en escalera = hipotenusa); `despieceTramo(t, fij, ctx)` sin `ctx` = pared/pared de
  siempre (mismos números que antes); `barandaDespiece(st)` numera V1…Vn de corrido (letra de tramo A, B, C…). `pasamanosBaranda`
  (ml, barras de U con `planSecuencialPerfilU`, codos en esquinas sin poste, tapas en extremos que no son pared), `postesBaranda`,
  `barPlantaPuntos` (recorrido en planta: giro der = horario visto desde arriba).
- **Dibujo = VISTA 3D (`renderBaranda3D`, Dylan 2026-12-09 segunda vuelta: «arriba toda la parte técnica y debajo se va construyendo la
  vista 3D; cuando se valida queda la 3D, la planta y debajo el descriptivo»)**: proyección oblicua (X = eje x de la planta, Z = eje y
  hacia el que mira, Y = alto; `s` = unidades por mm, 100 unidades de ancho proyectado), tramos pintados de atrás hacia adelante
  (orden por Z medio); por tramo: losa con canto (rampa con peldaños en escalera), pared en los extremos, base U (cara exterior + cara
  superior con placeholders del acabado), vidrios V1…Vn con etiqueta y ancho, prensas / conectores / conector entre vidrios, moldura U o
  tubo Ø 50, postes, cápsula «A · 3200 mm» bajo la losa y el alto en el tramo más cercano. **Con el candado cerrado** agrega la planta
  (`barandaPlantaSVG`, `plan-view-layer`) debajo (`toggleLock` redibuja la baranda). `renderBaranda2D` (elevación desarrollada) queda
  en el código, sin uso, reservada para la hoja de fabricación. Detalle de la elevación 2D que sigue valiendo para la 3D: base U (90 mm) y U de remate macizos con placeholder del acabado, tubo Ø 50 en color del
  herraje, vidrios V1…Vn con su ancho y las juntas visibles, pared rayada / poste / nada en los extremos, esquina con línea roja y
  rótulo en dos líneas (`ESQUINA 90°` + tipo), cota por tramo con «Tramo A» y total, alto a la derecha, escalera con peldaños
  (175 mm) y texto «↗ desnivel · ángulo · vidrio en pendiente», y debajo la **planta** (`plan-view-layer`, solo con giros y sin
  escalera). `adaptDrawingToContent` adapta el alto de la tarjeta (tope 340) como la fachada. Prensas y conectores como antes.
- **Constructor**: el paso **1 · Fijación** vive APARTE, pegado al dibujo y antes del menú (`#bar-fij-id`, `barandaFijHtml`; Dylan: «por lo
  usual ya sabemos qué fijación usaremos… que sea lo primero y al elegir se oculte»): abierto en una baranda nueva (`fijElegida:false`),
  al elegir se pliega a una línea compacta «Fijación · Prensa de suelo · cambiar» (`barandaSetFij`, `barFijAbierta`, `barandaAbrirFij`);
  las guardadas de antes (sin el campo) arrancan plegadas. Luego `renderBarandaBuilder`: 2 Forma (Recta · En L · En U · Escalera · Libre, `barandaSetForma`);
  3 **medidas SOLO sobre la planta** (Dylan: «nada mejor que trabajar directo sobre el plano»; `barandaPlantaEditor`: SVG + `<input
  class="bar-pin">` sobre cada lado y botones `.bar-tag` en extremos (`barandaCycleExt`: pared → libre → poste) y esquinas (hacia
  ADENTRO de la L; `barandaCycleEsq`: vidrio → poste → vuelta); debajo solo lo que la planta no puede decir: en escalera filas
  largo/desnivel/descansillo y en Libre giro/ángulo por tramo, ✕ y «+ Tramo»); el ajuste manual de vidrios/puntos vive plegado en la
  sección 6 («Ajustar el despiece a mano», `onchange` porque esa sección se repinta entera); 4 remate superior / pasamanos como tarjetas con dibujito (`barandaSetPas` y `barandaSetFij` regeneran el menú: acabado si base U / moldura U,
  herraje inox si prensas / conectores laterales / tubo Ø 50 / conector entre vidrios); 5 altura (chips 1000/1100/1200 + input, `barandaSetAlto`) y cantidad
  (la fila «H Total» de la plantilla se quitó); 6 `barandaDespieceHtml` (tabla V1…Vn + materiales: perfil U, pasamanos, postes,
  prensas/conectores, resina, tornillos) que se repinta entera (`refreshBarandaConsumiblesTxt`); los inputs de admin siguen. El menú
  de la tarjeta ya no tiene Pose ni Fijación. `espesorTxt` (global) reemplaza al `espesorLabel` local del resumen.
- **Resumen** (`generateSummary`): Forma · tramos con esquinas · Extremos · Vidrios V1–V2… · Perfil U · Pasamanos · Postes ·
  prensas/conectores · Instalación · Fijación/Acabado/Herraje · Vidrio. **Perfilería** (`perfElemento` rama `baranda`, ya no «no
  incluido»): perfil U base, pasamanos, vidrios reales, prensas/conectores/postes/tapas/resina/tornillos (÷ cantidad porque la
  perfilería multiplica). **Partes de fábrica**: «Pasamanos» solo si lo lleva (**pendiente `ops/partes.js`, área sistema**).
  Cotización cliente agrega «Pasamanos …». **Resumen del relevo**: fila «Barandas» (`barandasTotales(states)` dentro de `relevoResumenCalc`:
  barandas y ml, vidrios, perfil U y moldura U en barras optimizadas, tubo Ø 50 en ml, conectores entre vidrios, prensas, conectores
  laterales, postes, resina, tornillos / barras roscadas) = el «conteo total» que pidió Dylan, con las mismas reglas que cada tarjeta.
  `verify.mjs`: 4 formas × 5 fijaciones × 4 pasamanos + escalera + `BARANDA OK` (despiece,
  compat, hipotenusa, pasamanos, perfilería). La vista 3D de la tarjeta (y del PDF) cubre la isométrica de la maqueta.

## Baranda: consumibles de instalación (resina y tornillos, 2026-09-07)

Pedido del usuario: que la hoja de fabricación/ficha lleve la cantidad de **resina** (anclaje
químico) y de **tornillos** de cada baranda, para que el equipo de instalación prepare la obra sin
calcular nada. "Automático en todos los módulos, menos admin para que yo pueda modificar".

- **Regla de resina** (`RESINA_GAL_POR_ML = 1.5/20 ≈ 0.075 gal/ml`): sale de dos consumos REALES
  medidos en obra por el usuario ese día — 20 m → 1½ galón, 6 m → ½ galón (ambos cuadran con esa
  tasa). `barandaMl(state)` = suma de tramos × cantidad; `resinaSugeridaGal` redondea HACIA ARRIBA
  al ¼ de galón. SOLO base U (usuario 2026-11-04; antes se aplicaba a toda fijación).
- **Regla de tornillos** (usuario, mismo día): en la base U va **un tornillo cada 30 cm**
  (`TORNILLOS_PASO_MM = 300`): por tramo `floor(L/300)+1` (extremos + intermedios; una barra de
  6.40 m → 22), sumado por tramo × cantidad (`tornillosSugeridos`). Solo `fijacion === 'base_u'`.
- **Prensa de suelo (reglas del usuario, mismo día)** — `prensaTramo(L)` / `prensasBaranda(state)`:
  por TRAMO (un vidrio no dobla la esquina) se descuentan (N+1) espacios de `PRENSA_ESPACIO_MM=20`
  (pared/vidrio en cada extremo + vidrio/vidrio) y se toma el MENOR N que deje cada vidrio en
  ≤ `PRENSA_VIDRIO_MAX_MM=1700` (el usuario apunta a 1200–1700; ej. real 7350 → 5 vidrios de 1446).
  Prensas: 2 por vidrio hasta 1300 mm, 3 por encima. Cada prensa: 4 hoyos → en concreto 4 **barras
  roscadas de 1/4" × 15 cm** con arandela y tuerca (`PRENSA_BARRAS=4`); `tornillosSugeridos` devuelve
  las barras y `tornillosLabel(state)` cambia la etiqueta "Tornillos" → "Barras roscadas 1/4" × 15
  cm". El resumen agrega el despiece ("Tramo 1: 5 vidrio(s) de 1446 × H mm · 3 prensas c/u"), el
  bloque de consumibles y el banner del proyecto suman vidrios/prensas/barras, y **el dibujo**
  (`renderBaranda2D`, rama `prensa_suelo`) divide cada tramo en esos N vidrios (línea blanca) con 2
  o 3 prensas por vidrio, en vez de los spigots esquemáticos de antes. Supuesto propio: en una L el
  espacio de esquina cuenta como pared/vidrio (20 mm) en cada tramo. Conectores laterales siguen
  "por definir".
- **Prensa de suelo: sin resina y dibujada a escala (usuario 2026-11-04)**: SOLO la base U lleva resina — `llevaResina(state)`
  es falso con `prensa_suelo` y con los conectores laterales → resina 0 y sin línea "Resina" en el resumen, el bloque
  de consumibles ni el banner. En `renderBaranda2D` cada prensa es una PINZA (`PR`: vidrio a 40 mm del suelo, cuerpo de
  100 mm que agarra 90 mm del borde inferior del vidrio, pletina 130 × 8 mm, 2 tornillos de apriete; color de herrajes) en
  vez de los palitos de antes bajo el vidrio; la cota de alto mide el vidrio y el rótulo ELEVACIÓN sube con él.
- **Conectores laterales (redondo / cuadrado / doble), usuario 2026-11-04**: en cada punto de fijación van DOS conectores, uno
  encima del otro (a 12 % y 30 % del alto sobre el borde inferior del vidrio; el doble es una pletina que une los dos pernos).
  Así los dibujaba la baranda 3D original y se perdió al pasar a la elevación 2D el 2026-09-03. **Vidrios y puntos** (usuario
  2026-11-04: «el máximo de un vidrio es ≈ 2,50 m y un vidrio así lleva 3 puntos»): `despieceTramo(t, fij)` (común con la prensa)
  = menor N de vidrios por tramo con cada vidrio ≤ `CONECTOR_VIDRIO_MAX_MM` 2500 tras los espacios de 20 mm; 2 puntos hasta
  `CONECTOR_VIDRIO_2_MAX_MM` 1300 (supuesto: mismo corte que la prensa) y 3 por encima. `conectoresBaranda(state)` → vidrios,
  puntos y piezas (redondo/cuadrado = 2 por punto; doble = 1 pletina por punto) en resumen, consumibles y banner. **Ajuste
  manual por tramo** (prensa y conectores): fila «Vidrios / Prensas o Puntos por vidrio» bajo cada tramo del constructor
  (`t.vidrios`, `t.puntos`; vacío = automático, placeholder = el automático) con «→ 3 × 1640 mm (a mano)» y aviso rojo si un
  vidrio pasa del máximo; el resumen marca «(ajustado a mano)». Cambiar la fijación reconstruye el constructor. **Anclaje
  (usuario 2026-11-04)**: 1 barra roscada 1/4" × 15 cm con tuerca y arandela por conector (como la prensa); el doble = pletina con
  2 pernos → también 2 por punto (supuesto). `tornillosSugeridos` = puntos × 2, `tornillosLabel` «Barras roscadas…».
- **Corrección manual solo admin**: `state.resinaGal` / `state.tornillos` (null = automático).
  Los inputs llevan clase `.adm-only` (CSS `display:none`, visible con `body.admin-cuaderno`, que
  `aplicarVisibilidadAdminCuaderno()` pone según `window.esAdminCuaderno` — mismo flag del botón
  "Nuevo proyecto de este cliente"). Los valores efectivos: `resinaBarandaGal(state)` /
  `tornillosBaranda(state)`; un valor corregido se marca "(corregido)".
- **Dónde se ve**: bloque "CONSUMIBLES DE INSTALACIÓN" al final de `renderBarandaBuilder`
  (línea de lectura `.bar-consumibles-txt`, refrescada por `refreshBarandaConsumiblesTxt` al cambiar
  tramos/cantidad sin reconstruir el formulario), línea "Instalación: Resina … · Tornillos …" en el
  resumen de baranda (`generateSummary` → PDF y ficha `?orderId=`), y el banner del proyecto
  `#perfil-u-banner` (`actualizarPerfilUTotal`), que ahora suma resina y tornillos de TODAS las
  barandas (y ya no depende de que haya base U: aparece con cualquier baranda).

## Cortinas/Enrollables (`categoria: 'cortina'`)

Categoría nueva, sin vidrio ni perfil de aluminio (producto de tela/PVC) — arranca con
`cort_roller` (cortina enrollable) y `cort_shutter` (persiana tipo shutter/lama), agregados
juntos a pedido del usuario por tener características similares.

- **`getCategoriaByType`**: el check `type.startsWith('cort_')` va **antes** del check de
  `'cor'` (corredera) — cualquier `type` que empiece con "cort" también empieza con "cor", así
  que el orden importa (si no, "cort_roller"/"cort_shutter" caerían como `categoria:'corredera'`
  por error).
- **`addItem`**: defaults propios (`instalacion_cortina:'dentro'` para ambos tipos; roller
  además `color_cortina:'chalk'`, `tela:'screen3'`, `mecanismo:'cadena'`, `cajon:'sin_cajon'`;
  shutter además `color_cortina:'blanco'`, `tipo_motor:'manual'`, `instalacion_tipo:'hueco'`,
  `guiaIzq/guiaDer/cajonExtra:false` — ver "Shutter" más abajo) — nunca toca
  `vidrio`/`espesor`/`color_perfil` (quedan seteados por el default general pero no se leen en
  ningún lado de esta categoría, dato muerto inofensivo).
- **`getMenuOpciones`**: rama propia `categoria === 'cortina'` — color (con opción
  "Personalizado" que revela un campo de texto libre, mismo patrón que RAL en `color_perfil`),
  instalación (dentro/sobre el marco en roller; "Por Dentro/Por Fuera" en shutter, mismos
  valores `dentro`/`fuera` con etiqueta distinta según `type`), y según `type`: tela+mecanismo+
  cajón (roller) o tipo de motor+montaje (shutter, ver más abajo). Ignora a propósito
  `vidriosBasicos`/`colorPerfilSel`/`tipoAluminioHtml` (se calculan igual arriba por cómo está
  armada la función, pero no se usan — mismo patrón que ya usan fachada/mampara/ducha/baranda
  para las opciones que no les aplican).
- **Catálogos reales de tela del roller — por colección (`TELA_COLECCIONES`)**, cargados a
  pedido del usuario a partir de fotos de muestrarios físicos, uno a la vez a lo largo de varias
  rondas — **diseñado a propósito para que agregar el próximo catálogo sea solo sumar una
  entrada al objeto, sin tocar ninguna otra función.** Dos menús dependientes en vez de uno:
  **"Tipo de tela"** elige la colección/catálogo y **"Referencia y color"** elige el color
  DENTRO de esa colección (options generadas desde `TELA_COLECCIONES[tela_tipo].colores`, solo
  para `type==='cort_roller'` — el shutter usa su propia paleta acotada, ver "Shutter" más
  abajo). `TELA_COLECCIONES` es la fuente única
  de verdad (`getMenuOpciones`, `generateSummary`, `renderCortina` y `cortinaAnchoMaxMm` la
  consultan, nunca hay una lista de colores/anchos duplicada a mano) — cada entrada tiene:
  - `label`: nombre mostrado en "Tipo de tela".
  - `aperturas`: qué opciones del selector de Apertura aplican (colecciones distintas pueden
    tener aperturas totalmente distintas — Screen variable, Blackout fijo, Día/Noche fijo).
  - `colores`: array de `{value, label, hex}` — el label ya incluye el código de referencia del
    proveedor cuando existe, para pedir sin ambigüedad. Los hex están aproximados a ojo desde
    las fotos del muestrario físico, no son un color picker exacto — si hace falta más fidelidad
    (ej. para el sitio web) pedir códigos Pantone/RAL reales al proveedor.
  - `anchoMaxMm` (opcional): número fijo, o `function(apertura)` cuando el máximo depende de la
    apertura elegida (caso Essential) — ver "Ancho máximo" más abajo.
  - `zebra` (opcional, `true`): dispara el dibujo con franjas alternadas en vez de un rectángulo
    sólido — ver "Dibujo con franjas" más abajo.

  Colecciones cargadas hasta ahora:
  - **`essential`** — Essential (Coulisse), tela Screen, `aperturas: ['screen1','screen3',
    'screen5','screen10']`. 8 colores serie SCR-3005: `chalk` (SCR-3005-01), `chalk_beige_cream`
    (SCR-3005-02), `chalk_soft_grey` (SCR-3005-03), `charcoal_iron_grey` (SCR-3005-05), `ebony`
    (SCR-3005-06), `soft_grey` (SCR-3005-08), `charcoal_dark_bronze` (SCR-3005-10),
    `beige_pearl_grey` (SCR-3005-11).
  - **`plain_xl_blackout`** — Plain XL (Coulisse), 100% Blackout, `aperturas: ['blackout']`
    (una sola, es opaca). 7 colores serie RF-PLAIN-XL: `snow_white` (-5120), `metal` (-5600),
    `dust` (-6310), `fossil` (-5420), `blue_night` (-6000), `taupe` (-5430), `black` (-6320).
  - **`zebra_cyprus`** (`zebra: true`) — "Zebra Cyprus" (así le dice ARTAL a este tipo: franjas
    alternadas sólido/transparente, día y noche — "Cyprus" es el nombre del patrón dentro de
    Coulisse, "Zebra" es el nombre de familia que usa ARTAL). `aperturas: ['dia_noche']` (una
    sola — "Light Filtering / Dim Out", no tiene sentido de % de apertura como Screen). **7
    colores** reales del muestrario físico (sin código de referencia — este catálogo no trae
    códigos, solo el nombre en la etiqueta): `grey`, `cream`, `light_brown`, `ivory`,
    `dark_brown`, `chocolate`, `white` — 280cm/110in de ancho de rollo, pero **"Max Blind
    Width" recomendado 265cm** (más angosto que el ancho crudo, por la costura/unión de las
    franjas — ver `anchoMaxMm` más abajo).
  - **`zakynthos`** (`zebra: true`) — mismo tipo de producto que Zebra Cyprus (el usuario aclaró
    explícitamente: "la diferencia entre zakynthos y cyprus es la textura y acabados de la
    tela", no el mecanismo — por eso comparte el mismo dibujo con franjas y el mismo
    `anchoMaxMm: 2650`, ficha técnica idéntica a Cyprus). `aperturas: ['dia_noche']`. **14
    colores** numerados del muestrario físico (`#1 Bright White` … `#29 Dust`, sin código de
    proveedor tipo SCR-xxx — solo el número de referencia + nombre de cada etiqueta):
    `bright_white`, `peach`, `croissant`, `mocha`, `metal`, `steel_grey`, `pirate_black`,
    `cinder`, `blue_night`, `sand`, `fossil`, `copper_brown`, `autumn`, `dust`.
  - **`hampton`** — Screen con textura "efecto lino" (linen look), **NO es zebra** (roller liso
    normal, mismo dibujo que Essential/Plain XL). `aperturas: ['screen15']` (un solo factor de
    apertura fijo, 15% — a diferencia de Essential que tiene 4 variantes). `anchoMaxMm: 3000`.
    **4 colores** de la variante Screen (serie HAMPTON-0xxx): `white` (-0150), `off_white`
    (-0500), `light_grey` (-0100), `sand` (-0200). ⚠️ **El catálogo dice explícitamente "the
    collection includes screen as well as black-out fabrics"** — el usuario solo mandó fotos de
    la variante Screen hasta ahora. Si más adelante manda la variante Black-out, agregarla como
    colección aparte (ej. `hampton_blackout`), **no mezclar colores de las dos bajo la misma
    entrada** — son tonos distintos aunque compartan el nombre "Hampton".
  - **`dakar_blackout`** — "Dakar Blackout" (línea Intimate), 100% Blackout con textura tejida
    tipo lino (parecida a la de Hampton, pero opaca) — **NO es zebra** (roller liso normal,
    mismo dibujo que Essential/Plain XL/Hampton). `aperturas: ['blackout']` (una sola, es
    opaca — mismo criterio que Plain XL). `anchoMaxMm: 3000` (ancho de rollo 300cm/116in, la
    ficha no trae un Max Blind Width separado, a diferencia de Cyprus/Zakynthos). **5 colores**
    del muestrario físico: `off_white` (G3001TS), `beige` (G3003TS), `grey` (G3007TS MH),
    `slate` (G3007TS Dark Grey — mismo código de referencia base que "Grey" pero matiz más
    oscuro, dos colores reales distintos igual), `travertine` (G3005TS). Última tela cargada
    "por el momento" según el usuario — catálogo completo, sin variantes pendientes.
  - **Cambiar `tela_tipo`** invalida `color_cortina`/`tela` si no existen en la colección
    nueva — se resetean al primero de la lista nueva (mismo patrón que "espesor" resetea
    "vidrio" para vidrio/aluminio), manejado en `updateState` (bloque dedicado
    `key === 'tela_tipo'`).
  - `cortinaColorHex(telaTipo, colorKey)` es el único lugar que resuelve el hex de un color de
    roller (shutter sigue usando `CORTINA_COLORS` directo, paleta plana). "Personalizado" cae
    a un gris genérico en ambos casos (no hay hex real que mostrar).
- **Dibujo con franjas (colecciones con `zebra: true`)**: a diferencia de las demás colecciones
  (un rectángulo sólido), `renderCortina` dibuja el roller con **franjas horizontales
  alternadas** cuando `(TELA_COLECCIONES[state.tela_tipo] || {}).zebra` es verdadero — pedido
  explícito del usuario tras mandar fotos de un roller Zebra real, para que se note a simple
  vista que es día/noche y no un roller liso. Gatillado por el flag de la colección, **no** por
  comparar `tela_tipo` contra un nombre fijo (así Zakynthos quedó cubierto gratis al agregarla,
  sin tocar `renderCortina`). Proporción de referencia (Cyprus: Height Solid Part 100mm / Height
  Sheer Part 55-60mm, ≈64%/36% — se reusa igual para todas las colecciones zebra; la diferencia
  entre ellas es la tela, no cuánto mide cada franja). Cada franja "sólida" usa el color elegido
  (`fill`), cada franja "sheer" usa `towardWhite(fill, 0.5)` — **no** `shade(fill, p)` con `p`
  positivo: un color de tela ya claro (ej. "Bright White" de Zakynthos) saturaría a blanco puro
  con `shade()` y la franja sheer quedaría indistinguible del fondo blanco del PDF (mismo bug ya
  encontrado y arreglado en la cara superior del cajón, ver más abajo).
- **Ancho máximo de rollo por catálogo (aviso, no bloquea)**: `cortinaAnchoMaxMm(telaTipo,
  aperturaValue)` lee `TELA_COLECCIONES[telaTipo].anchoMaxMm` (número, o lo ejecuta como función
  si es una función) — **ninguno de los catálogos que mandó el usuario trae un ALTO máximo** (el
  largo del rollo no aparece limitado en esas fichas), así que solo se avisa por ancho. Essential
  usa una función porque depende de la apertura elegida (`screen10` → 2500mm, el resto → 3000mm
  — confirmado explícitamente en la ficha: "Width 98in-118in/250-300cm" para 1/3/5%, pero
  "98in/250cm" nada más para 10%); las demás colecciones usan un número fijo. `refreshCortinaWarn(id)`
  compara `state.ancho` contra ese máximo y muestra/oculta un `<div id="cortina-warn-${id}">`
  (clase `.cortina-warn`, oculto por defecto) con un mensaje — se llama desde `updateState` cuando
  cambia `ancho`/`tela_tipo`/`tela`, y una vez al crear/restaurar la tarjeta en `addItem`. Es
  solo un aviso (no impide fijar el ítem): puede haber unión/costura del proveedor que lo
  resuelva, no es información que la app pueda decidir por sí sola.
- **Rollo con/sin cajón (roller)**: `state.cajon` (`'sin_cajon'` default o `'con_cajon'`) —
  pedido explícito del usuario. Con cajón: caja del **mismo color que la tela elegida** (usa el
  mismo `fill` que el panel, no un color fijo) — así se ve como una cajonera que tapa el
  mecanismo, no como un tubo expuesto pintado. Ver `renderCortina`.
  - **Un poco de 3D (pedido explícito del usuario: "a ver si se aprecia más el cajón o rollo
    según el caso")** — antes ambas variantes eran un rectángulo plano, ahora:
    - **Sin cajón**: el tubo tiene un degradado vertical (claro arriba → oscuro abajo, gris) en
      vez de un gris plano, más una elipse pequeña en cada extremo (tapa del cilindro) — se lee
      como un tubo redondo visto de frente, no una barra.
    - **Con cajón**: caja isométrica de verdad — cara frontal (el `fill` de la tela sin tocar),
      cara superior (`towardWhite(fill, 0.35)`) y cara lateral derecha (`shade(fill, -18)`),
      como un cubo con una esquina visible (mismo truco que un dado de línea dibujado a mano).
    - **`towardWhite(hex, frac)`** (nueva, junto a `shade`): mezcla una FRACCIÓN de lo que le
      falta a un color para llegar a blanco, en vez de sumarle un número fijo de "puntos de
      brillo" como hace `shade(hex, p)` con `p` positivo. Bug real encontrado al implementar
      esto: con un color casi blanco como **Chalk** (`#efece3`), `shade(fill, 12)` ya daba
      `#ffffff` puro (el canal rojo, 239, satura con solo sumarle ~6 puntos) — la cara "superior
      más clara" del cajón se veía blanca lisa, totalmente desconectada del color de la tela.
      `towardWhite` no satura nunca (asintótico hacia blanco): un color ya claro se ve apenas un
      poco más claro, uno oscuro se aclara bastante — el comportamiento correcto en los dos
      casos. Se usa `shade(fill, -18)` sin cambios para la cara oscura (oscurecer restando no
      tiene el mismo problema de saturación, el piso es 0 y ningún color de tela está tan cerca
      de negro puro).
- **Mecanismo y accesorios de exterior — condicionados por `tela_tipo`, no por un toggle
  interior/exterior nuevo (decisión explícita del usuario: "Essential" YA es la tela que ARTAL
  usa de exterior).** Cuando `tela_tipo === 'essential'` (`esExterior` en `getMenuOpciones`):
  - El `<select>` de Mecanismo cambia de Cadena Manual/Motorizado a **Manual (Manivela)** /
    **Motorizada** (`state.mecanismo`: `'manivela'` o `'motor'`, en vez de `'cadena'`/`'motor'`)
    — una manivela, no una cadena colgante, por el tamaño/viento de un roller de exterior.
    Default de un roller nuevo: `'manivela'` (ver `addItem`). Al cambiar `tela_tipo` en
    `updateState`, si el mecanismo actual no es válido en la colección nueva (`['manivela',
    'motor']` para Essential, `['cadena','motor']` para el resto) se resetea al default de esa
    colección — mismo patrón que ya resetea color/apertura ahí mismo.
  - Aparecen dos **checkboxes independientes** ("Accesorios exterior:", mismo patrón visual que
    la Cerradura de puerta de vidrio — `cerr_luna`/`cerr_digital`/`cerr_piso`): **Cables
    Laterales** (`state.cables_laterales`) y **Ganchos de Sujeción** (`state.ganchos`). Son dos
    accesorios independientes (pueden ir los dos juntos, uno solo, o ninguno) — **no son la
    misma cosa ni alternativas entre sí** (corrección explícita del usuario: un primer intento
    los puso como un único `<select>` "Cables o Ganchos" y estaba mal — cables laterales es un
    sistema de guía/riel para la tela, ganchos es un accesorio de sujeción abajo, cosas
    distintas). Solo se muestran/leen para Essential; en otras colecciones quedan `undefined`
    (no se limpian al cambiar de colección, dato muerto inofensivo).
  - `renderCortina` dibuja el mecanismo según `state.mecanismo`: `'manivela'` → varilla+mango al
    costado (lado de `orientacion`, igual que la cadena); `'cadena'` (o vacío) → cuenta colgante
    de siempre; `'motor'` → **motor del lado de `orientacion`** (2026-09-14, pedido del usuario:
    "sentido del motor, igual que en shutters"): mismo tubo con degradado + tapa + chip "MOTOR"
    que el shutter, dentro del cajón si `cajon==='con_cajon'` o como cabezal sobre el tubo
    expuesto si no (ahí el chip va justo debajo del tubo, sobre la tela — encima chocaría con la
    cota de ancho en y=4). El resumen dice "Mecanismo: Motorizado · Lado del motor: Izquierda/
    Derecha" (antes omitía el lado con motor). En toda la categoría `cortina` el toggle de
    orientación se etiqueta "MOTOR / MANDO A LA IZQUIERDA/DERECHA" (`orPref` en `addItem`) para que
    se entienda que es el lado del motor/manivela/cadena, no una apertura.
  - `generateSummary` arma el texto del mecanismo con un mapa (`Motorizada` para exterior vs
    `Motorizado` para interior, `Manual (Manivela)` vs `Cadena Manual`) y agrega
    "Accesorios exterior: Cables Laterales + Ganchos de Sujeción" (solo los que estén marcados,
    solo si `esExterior` y al menos uno está activo).
- **Reutiliza `orientacion` ('I'/'D') como "lado"** (de la cadena/manivela en roller, del
  motor/manivela en shutter) en vez de inventar un campo nuevo: el toggle "A LA
  IZQUIERDA/DERECHA" que ya existe para ventanas/correderas se activa agregando `'cortina'` a la
  lista `showOrientation` en `addItem` — mismo mecanismo (`setOrientation(id, 'I'|'D')`), sin
  tocar nada más.
- **`renderCortina(state, id)`** (dibujo SVG, definida junto a `renderDucha`): mismas
  `dimLineH`/`dimLineV` que usa el resto de la app (mismo margen `y=4`/`x=borde+4` que la medida
  universal ancho/alto del switch grande, para que se vea igual de "técnico" que los demás
  ítems). Roller: tubo/cajón arriba (según `cajon`) + tela **como una sola pieza continua, sin
  líneas de pliegue** (una tela enrollable no tiene costuras visibles — se probaron esas líneas
  y el usuario pidió quitarlas) + cadena con "cuenta" del lado de `orientacion`. Shutter: ver
  subsección propia más abajo.
- **Dispatch en `renderSVG`**: `if (state.categoria === 'cortina') return renderCortina(...)`
  va en el mismo punto que baranda/ducha/cerramiento, **antes** del check `isCAD` — por eso
  cortinas/enrollables no participan del CAD (no hace falta excluirlas a mano de ningún lado,
  simplemente nunca llegan a `renderCADProportional`).
- **`generateSummary`**: rama propia (mismo patrón que ducha/baranda/cerramiento — `return`
  temprano antes del bloque genérico, que si no imprimiría "Acabado: ..." sin sentido para un
  producto sin perfil de aluminio). Para roller, agrega "Tipo de tela: {label de la colección}"
  además de color/apertura, leyendo todo de `TELA_COLECCIONES` (nunca una copia local del texto).
  `instTxt` (línea "Instalación: ...") se calcula distinto según `type`: "Dentro del
  marco"/"Sobre el marco" para roller, "Por Dentro"/"Por Fuera" para shutter — mismos valores
  `dentro`/`fuera` guardados en `instalacion_cortina`, solo cambia la etiqueta mostrada.
- **`updateState`**: los campos nuevos (`color_cortina`, `tela`, `tela_tipo`, `mecanismo`,
  `cajon`, `instalacion_cortina`, `tipo_motor`, `instalacion_tipo`) están en la lista blanca de
  re-render del dibujo; `color_cortina` además dispara la regeneración de las opciones (para
  mostrar/ocultar el campo de texto de "Personalizado"); `tela_tipo` tiene su propio bloque
  dedicado (resetea color/apertura si hace falta + regenera opciones + redibuja, todo junto,
  igual que hace "espesor" con "vidrio"). `guiaIzq`/`guiaDer`/`cajonExtra` (ver "Shutter") NO
  pasan por `updateState` — tienen su propio toggle dedicado, `toggleShutterExtra(id, key)`.

### Cortina Ondas Perfectas (`type: 'cort_ondas'`) — tipo hotelera (2026-09-22)

Pedido del usuario con dos fotos de referencia (una blackout taupe, un visillo blanco sobre una
ventana): "vienen opción Blackout y Visillo (translúcidas), son las cortinas tipo hoteleras; luego te
subiré las referencias y colores como con las demás cortinas". Botón "Cortina Ondas Perfectas".

- **Modelo**: `ondas_tipo` (`ONDAS_TIPOS`: `blackout` default | `visillo` | `doble` = Blackout +
  Visillo en doble riel — supuesto propio, el usuario solo nombró las dos telas), `color_cortina`
  (capa blackout) y `color_visillo` (capa visillo) con `_texto` para "Personalizado", `ondas_apertura`
  (`ONDAS_APERTURAS`, select propio pedido por el usuario el mismo día: `'central'` default "Mitad /
  mitad ← → (desde el centro)" | `'izq'` "Hacia la izquierda ←" | `'der'` "Hacia la derecha →";
  `ondasApertura(state)` traduce el valor viejo `'lateral'` + `orientacion`), `mecanismo` `'manual'` |
  `'motor'` (el `'cordon'` de la primera versión cae a manual) y, solo con motor, `motor_lado`
  `'izq'`|`'der'` ("Motor a la izquierda/derecha", `ondasMotorLado`; regenera opciones al cambiar
  `mecanismo`), `ondas_riel` `'techo'` | `'pared'`. **Sin toggle IZQ/DER** en la tarjeta (`cort_ondas`
  está en `hideOrientation`): apertura y lado del motor van en sus selects. **Paletas PROVISIONALES**
  `ONDAS_COLORES.blackout/visillo` (a ojo de las fotos) → reemplazar por las referencias reales cuando
  el usuario las mande (solo tocar esa tabla: `ondasColor`/`ondasColorLabel` la leen).
- **Dibujo** (rama `cort_ondas` de `renderCortina`, misma caja 80×40 del roller): riel gris arriba
  (dos vías si es doble), y cada capa es `capa(x, w, col, opacity, n)`: n ondas (`bw/6`) con un
  `<pattern>` de degradado horizontal por onda (sombra-luz-sombra = cilindro) y contorno en "S" arriba y
  abajo. Visillo = `fill-opacity 0.62` con una ventana dibujada detrás; doble = visillo a todo lo ancho
  + blackout medio recogida delante (mismas ondas en 55 % del ancho, o 30 % a cada lado si es central).
  Flechas negras hacia donde se recoge (central: dos desde el centro + línea de encuentro), chip
  "MOTOR" en el extremo del riel del lado de `motor_lado`.
- **Resumen**: "CORTINA ONDAS PERFECTAS — A × H | Cant", Color por capa ("Blackout Taupe · Visillo
  Blanco"), Tipo, "Apertura: Hacia la izquierda ← · 1 paño" / "Mitad / mitad ← → · 2 paños",
  "Mecanismo: Manual" / "Motorizada · motor a la derecha", y la línea final dice "Riel: Al techo / A la
  pared" en vez de "Instalación". `verify.mjs`: 3 tipos × 4 aperturas (incl. `lateral` viejo) × 3
  combinaciones motor/lado (RENDER OK: 243).

### Shutter (`type: 'cort_shutter'`) — persiana de seguridad enrollable

Rediseñado por completo (2026-07-30) a partir de una foto de referencia real que mandó el
usuario (persiana enrollable de aluminio negra, cajón superior, rieles laterales, lamas
corrugadas) — el diseño anterior (paneles abisagrados con lamas tipo "shutter" plegable) no
correspondía al producto real. Los tipos de guía/cajón todavía no tienen ficha técnica (el
usuario los definirá más adelante) — mientras tanto son solo notas en el dibujo, no
selects con opciones reales.

- **Colores**: paleta acotada a 3 (`getMenuOpciones`, rama `type === 'cort_shutter'`) — Blanco,
  Negro, Marrón (+ Personalizado, mismo patrón de campo de texto libre que el resto de la
  categoría). `CORTINA_COLORS` conserva `beige`/`gris`/`madera` solo por compatibilidad con
  proyectos guardados de antes del rediseño (dato muerto inofensivo, ya no aparecen en el
  selector); `negro` se oscureció a `#1a1a1a` (antes `#2b2f33`) para que se vea más parecido al
  aluminio mate negro de la foto — cambio seguro porque `CORTINA_COLORS` solo lo usa el shutter
  (el roller resuelve su color con `cortinaColorHex`/`TELA_COLECCIONES`, no toca esta paleta).
- **Motor**: `state.tipo_motor` (default `'manual'`), select de 5 opciones — `motorizado`,
  `manual` (Manivela), `motor_manivela` (Motorizado c/ Manivela de Emergencia),
  `motor_inteligente` (Motorizado + Sistema Conectado Inteligente), `motor_solar` (Motorizado
  Solar). El **lado** del motor/manivela reutiliza `orientacion` (mismo toggle "A LA
  IZQUIERDA/DERECHA" ya activo para la categoría, sin campo nuevo).
- **Montaje**: `state.instalacion_tipo` (default `'hueco'`) — Dentro del Hueco / En Aplique.
  Campo nuevo y **distinto** de `instalacion_cortina` (que para shutter pasó a significar "Por
  Dentro/Por Fuera" — dos conceptos de instalación separados, ambos pedidos explícitamente por
  el usuario).
- **Guías y cajón extra — booleanos simples, sin sub-configuración todavía**
  (`guiaIzq`/`guiaDer`/`guiaInf`/`cajonExtra` en el state, default `false` los 4): cuatro botones
  tipo `.toggle-btn.small` (`renderShutterExtras(id)`, div `id="shutter-extras-${id}"` insertado
  en la plantilla de la tarjeta justo debajo de `.measure-inputs`, generado una sola vez en
  `addItem` — **no** dentro de `.config-options`, mismo motivo que los botones de Paño Fijo:
  `updateState` regenera `#options-${id}` completo al cambiar otros campos y borraría estos
  botones) — "+ Guía Izq." y "+ Guía Der." bajo el campo Ancho; "+ Guía Inf." (guía horizontal
  inferior) y "+ Cajón" bajo el campo Alto (botones abreviados por espacio; el dibujo y el
  resumen sí usan la palabra completa, ver abajo). `toggleShutterExtra(id, key)` invierte el
  booleano, refresca el mini-bloque de botones y redibuja el SVG (mismo patrón que `togglePano`,
  pero sin objeto de sub-configuración porque todavía no hay tipos/dimensiones reales que pedir).
  Al activarse, cada uno agrega **en el dibujo** una nota de texto con la palabra completa
  ("+ Guía Izquierda" / "+ Guía Derecha" / "+ Guía Inferior" / "+ Cajón", debajo de la cortina,
  **solo si está activo** — nunca aparece de por sí, a pedido explícito del usuario) y una línea
  "Extras: ..." en el resumen/PDF (`generateSummary`). **Sin cálculo de medida**: el usuario
  aclaró explícitamente que agregar guías aumenta el ancho total real del shutter, pero ese
  cálculo lo hace el técnico según qué guías use — la app **no** le suma nada a `state.ancho`
  todavía (pendiente para una versión futura que desglose medidas de verdad; por ahora es solo
  una nota informativa).
- **Marca visual de cada guía activa (no solo texto)** — pedido explícito del usuario tras ver
  el primer resultado ("marca completo... para que quede bien claro en el dibujo"):
  - **Izquierda/Derecha**: el riel lateral correspondiente (ver "Dibujo" abajo, siempre
    dibujado) cambia su borde de sutil (`shade(fill,-12)`, 0.4 de grosor) a **negro y grueso**
    (`#000`, 1 de grosor) cuando `guiaIzq`/`guiaDer` está activo — mismo relleno (`fill`) en
    ambos casos, solo cambia el borde.
  - **Inferior**: a diferencia de los rieles laterales, **no hay barra inferior por defecto**
    (ver corrección de la "barra final" más abajo) — el rectángulo de la guía inferior
    (`bx,by+bh-2.5` a `bx+bw,by+bh`, mismo `fill` que la cortina + borde negro `#000` de 1 de
    grosor) **solo se dibuja si `guiaInf` está activo**, exactamente el mismo criterio que el
    usuario pidió para las notas de texto ("la guía inferior aparece solo si la selecciono").
- **Corrección: ya no hay una barra gris fija en la base del shutter.** El diseño anterior
  dibujaba siempre una "barra final" (`shade(fill,-25)`) en el borde inferior de la cortina —
  para colores claros (blanco) esa resta de 25% de brillo daba un gris claramente visible y
  desentonado que el usuario reportó como un rectángulo gris que "no debe estar presente". Se
  quitó por completo; el borde inferior de la cortina ahora solo se marca cuando el usuario
  activa `guiaInf` (ver punto anterior) — mismo elemento visual, pero condicionado al toggle en
  vez de fijo.
- **Dibujo (`renderCortina`, rama `type === 'cort_shutter'`)**: cajón superior con el mismo
  truco isométrico 3D (cara superior + lateral, `towardWhite`/`shade`) que ya usa el cajón del
  roller — mismas coordenadas (`cajY = by-4`, `cajH = 4`, `depth = 1.6`) para no chocar con la
  línea de medida de ancho, que ya usa `y=4`. **Rieles laterales al ras del cajón**: dos barras
  verticales finas, mismo ancho que el voladizo del cajón por lado (`railW = 1`, calculado como
  `cajX+cajW - (bx+bw)` para que quede siempre exacto aunque cambien las constantes del cajón) y
  **del mismo color que la cortina** (`fill`, no un gris fijo — corregido a pedido del usuario,
  que notó que se veían "por fuera" del cajón cuando el ancho/color no coincidían), con borde
  marcado en negro cuando su guía está activa (ver punto anterior). Cortina: rectángulo del
  color elegido + 16 franjas horizontales alternadas claro/oscuro (`towardWhite(fill,0.18)`/
  `shade(fill,-16)`) simulando la corrugación de las lamas de aluminio de la foto — **sin barra
  de cierre fija** (ver corrección arriba). **Motor/manivela**: si `tipo_motor==='manual'`, **sin
  dibujo** — el usuario vio la línea suelta de la manivela (varilla+mango, mismo patrón que la
  del roller) y pidió explícitamente quitarla del dibujo en vez de mejorarla (quedaba lo
  suficientemente ambigua como para leerse como un error, "una línea que sale de atrás del
  shutter"); el mecanismo manual queda solo en el select "Motor" y en el resumen/PDF. Cualquier
  variante motorizada dibuja el **motor completo dentro del cajón** (tubo con degradado metálico + tapa/
  cara oscura en el extremo, mismo gradiente que el tubo del roller sin cajón, `motorW=16`
  dentro de los límites del cajón, empujado hacia el borde inferior del cajón — `motorH=2.1` en
  vez de ocupar todo el alto — para dejar hueco arriba) del lado de `orientacion` — a pedido
  explícito del usuario, para que el lado del motor se note "de un vistazo" sin asomar afuera
  del cajón (el diseño anterior era una cajita de 3×2 en el borde, muy difícil de ver). **Con
  una etiqueta "MOTOR" arriba del tubo, dentro del cajón** — pedido explícito del usuario ("para
  que no quede duda"): un chip oscuro fijo (`fill="#111"`, no el color de la cortina) + texto
  blanco, porque el chip tiene que leerse igual de bien sobre cualquier acabado (blanco, negro,
  marrón). Solo se dibuja para variantes motorizadas, no para `manual` (la manivela ya es
  autoexplicativa). No hay espacio disponible **encima** del cajón completo (el borde superior
  del cajón, `cajY-depth`, queda a solo 0.4 unidades de la línea de medida de ancho que usa
  `y=4`) — por eso la etiqueta vive **dentro** del cajón, arriba del tubo, no por fuera.
- **`verify.mjs`**: `cort_roller`/`cort_shutter` agregados al array `types` (se prueban con el
  mismo fixture genérico que el resto — los campos que no usan quedan sin efecto, y los que sí
  usan tienen `|| valor` de respaldo en `getMenuOpciones`/`renderCortina`, así que renderizan
  bien igual sin necesitar un fixture dedicado).
- **Info complementaria de los catálogos, guardada para cuando el usuario arranque el rediseño
  del sitio web** — ver memoria `[[artal-sitio-web-presentacion]]` sección "Cortinas/Rollers":
  fichas técnicas completas (material, tejido, peso, grosor, certificaciones FR/Oeko-Tex,
  tabla de confort térmico/visual por color de Essential, especificaciones de corte/soldado),
  guía de apertura recomendada por orientación de fachada, y una tercera ficha ("Cyprus",
  tela day/night light-filtering con parte sólida + parte sheer) recibida SIN colores todavía
  — pendiente agregarla como colección nueva cuando lleguen las fotos de color.

## Selección de ítems para enviar / exportar solo algunos (2026-10-27)

Usuario: "a veces tengo productos de varios suplidores en una hoja; quiero seleccionar uno o varios ítems de la hoja de
fabricación para enviar a ALUCUFEL o descargar PDF, y así evitar crear varias hojas". Casilla **☑** (`label.card-sel`,
junto a la manecilla ☰ en `dragHandleHtml`) en cada tarjeta. `selIds` (`Set` de ids como string, **solo en memoria**: no viaja
en el proyecto, no dispara autoguardado; se vacía en `clearNotebookToBlank`, `restoreData` y al borrar la tarjeta) +
`selToggle/selTodos/selNinguno/selRefresh/selActiva/idsOperacion/appJSONSoloSeleccion` (script clásico, expuestos en
`window` para el módulo). Con al menos una marcada: tarjeta con contorno amarillo (`.seleccionada`), las demás atenuadas
(`body.hay-seleccion`), barra amarilla `#sel-bar` en el menú lateral ("☑ 1 de 3 ítems seleccionados · El PDF y el envío a
fábrica llevan solo esos" + botones Todos / Quitar selección; sin selección se ve la pista `#sel-hint`). Efecto:
`validateAllCards(ids)` valida solo esos; `buildPrintSheets` solo mete en `#print-area` las tarjetas seleccionadas (las
otras quedan en `#main-canvas`, oculto durante la captura; el teardown restaura el orden) y `buildPdfTitle` agrega
"(1 de 3 items)"; `enviarOrden` manda `appJSONSoloSeleccion(getAppJSON())` (order/cardsState/inputsData filtrados +
`_seleccion:{enviados,total}`) tras un `confirm` "Vas a enviar SOLO N de M ítems…" — vale para ALUCUFEL, interna e
instalación, y también para "Actualizar el original" (la ficha queda solo con esos). Sin ninguna marcada todo sigue como
siempre. Ocultas en la hoja (`printing-sheets`) y en la ficha `?orderId=` (`readonly-view`). `verify.mjs` no lo cubre;
probado en navegador (3 tarjetas, 1 marcada → PDF con 1, JSON con 1).
**"Segunda página" de la ficha = un pedido por DESTINO (2026-10-29, caso Gabor Aloha)**: el usuario marcó 2 vidrios de ducha,
apretó Fábrica Interna, el diálogo de reenvío encontró el pedido abierto de ALUCUFEL (no filtraba por destino) y "Actualizar el
original" REEMPLAZÓ esa ficha con solo los 2 vidrios, sin crear nada en interna. Ahora `enviarOrden` solo considera pedidos
abiertos del MISMO destino (`mismoDestino`: interno / ALUCUFEL / `directoInstalacion`) → una obra puede tener a la vez un
pedido en ALUCUFEL y otro en fábrica interna (misma carpeta en Historial); el pedido nuevo parcial lleva `fichaParcial:
{enviados,total}`. `elegirReenvio(abiertos, destino, sel)` dice en el título qué destino es y, con selección parcial, ofrece
**"Agregar / actualizar los N marcados (conserva el resto)"** (modo `agregar`: fusión por id en `appJSON` — mismo id y tipo →
se corrige, id libre → se agrega, id ocupado por otro tipo → id nuevo; `items` se rearma; el aviso a fábrica dice cuántos se
agregaron/corrigieron) y **"Dejar ese pedido SOLO con los N marcados"** (modo `reemplazar`, con `confirm`). Sin selección,
"Actualizar el original" sigue reemplazando toda la ficha. `_seleccion` no viaja dentro de `appJSON` del pedido.

**«📄 Nueva versión del proyecto» (Dylan 2026-11-20: «seleccionar ítems para crear una nueva versión del proyecto y modificar
cualquier proyecto sin rehacer cada ficha una a una»)**: botón en la barra amarilla de selección («Nueva versión con estos») y en el
menú lateral (todos los ítems si no hay ☑). `nuevaVersionProyecto()` (junto a `nuevaParteProyecto`): exige cliente + obra y
`validateAllCards(idsOperacion())`; propone el nombre «<obra> v2» (`VERSION_RE`: si ya termina en vN propone vN+1 y salta los que ya
existan; `obraBaseVersion`), rechaza el mismo nombre o uno ya guardado; guarda el original tal cual (`saveProgress` +
`autosaveOpenedProject`), copia profunda de `appJSONSoloSeleccion(getAppJSON())` con el encabezado intacto (cliente con la grafía
guardada, Nº de proyecto HEREDADO porque es la misma obra para el proveedor, `medicionId` vacío, fechas de hoy), `restoreData` y
`finalizarGuardadoProyecto(projects, cliKey, nombre, null, silencioso=true)` (parámetro nuevo: sin el alert de guardado ni el
«¿dejar la hoja en blanco?», que vaciaba la versión recién creada) → queda guardada y ABIERTA, el autoguardado escribe desde ahí en
la versión. `idProveedorUsadoPorOtro` no avisa de número repetido entre «Obra» y «Obra vN» del mismo cliente. Probado en navegador:
3 ítems fijados, 2 marcados → «Casa Aaron v2» con esos 2 (candados, referencias, medidas), original con 3, cambio en la v2 no toca el
original, tercera copia propone v3.

**«📎 Agregar esta hoja a un proyecto existente» (Dylan 2026-12-15: «si creo un dibujo en una hoja en blanco, después es muy difícil
vincularlo a un cliente y un proyecto ya existentes»)**. Antes la ruta estaba rota: con un nombre que ya existía el autoguardado decía
«ábrelo o cambia el nombre», «Abrir» pisaba la hoja y «Guardar» solo ofrecía «¿reemplazarlo?» (pisaba el proyecto). Ahora las tarjetas
de la hoja se PEGAN al final del proyecto elegido y ese proyecto queda abierto y guardado (local + nube con versión). Piezas (bloque
antes de `nuevaVersionProyecto`): `mezclarHojaEnProyecto(dest, hoja, casa)` (pura; ids nuevos desde el mayor del destino, `order` al
final, `inputsData` con ref/ubicación/notas/selects, `casa` = la elegida si el destino tiene casas o se borra, quita `copiaDe`/`tanda`,
completa ubicación/teléfono/notas del destino solo si estaban vacíos; verify.mjs `AGREGAR HOJA OK`), `ejecutarAgregadoHoja(cliKey,
obra, casa)` (fija `openedProject*` ANTES de `finalizarGuardadoProyecto(..., silencioso)` para que no pregunte «¿reemplazarlo?»,
`restoreData`, alert y scroll a la primera tarjeta agregada), `agregarHojaAProyecto(cliPre, obraPre, {directo})` (modal cliente →
proyecto «· N tarjetas · PRY · fecha» → casa si el destino tiene casas, con la frase «Se agregarán N al final de … que tiene M»; con
`directo` y sin casas agrega sin más preguntas) y `dialogoOpciones(titulo, texto, opciones)` (Promise, botones que dicen lo que pasa).
Entradas: (1) el badge «⚠ Ya existe un proyecto con este nombre · toca aquí para agregarle estas tarjetas» (clic) y el banner rojo con
el botón «📎 Agregar estas tarjetas a ese proyecto»; (2) `finalizarGuardadoProyecto` con nombre existente → diálogo Agregar
(recomendado) · Reemplazar (confirm extra) · Cancelar; (3) «Más del proyecto» → «📎 Agregar esta hoja a un proyecto existente»; (4)
`abrirProyectoDeCliente` y `loadProject` con una hoja dibujada sin proyecto (`hojaSinProyecto`) → `abrirConHojaPendiente`: Llevar ·
Abrir y descartar · Cancelar (antes `loadProject` pisaba sin avisar y el aviso de «Abrir otro proyecto de este cliente» nunca saltaba
porque miraba la clase `unsaved` y una hoja con tarjetas lleva `warn`). Probado en navegador con un proyecto de prueba: las 4
entradas, 2 + 1 + 1 + 1 tarjetas, orden y tipos correctos, proyecto abierto y guardado.

**La ficha `?orderId=` ya NO pisa el estado en vivo del cuaderno (Dylan y Anny 2026-12-21, captura: al entrar al cuaderno salía
«Las Palmeras de coson» con «⚠ Ya existe un proyecto con este nombre» y, al abrirlo, el diálogo «Esta hoja tiene tarjetas sin
proyecto»; «le ha pasado varias veces»)**. Causa raíz: la ficha de solo lectura (`index.html?orderId=`, la que abren el Panel,
Cotizaciones, Historial, fábrica, chofer e instalador en un iframe o en otra pestaña) es la MISMA página con el MISMO localStorage, y
su autoguardado (tick de 8 s + `beforeunload`) escribía `artal_live_progression` con el `appJSON` del pedido y `_openedCli: null`.
La próxima entrada normal al cuaderno restauraba ese estado: las tarjetas del pedido en pantalla, el encabezado con un cliente y obra
que ya existen como proyecto guardado, y ningún proyecto abierto → `autoCrearProyecto` → `existe`. Arreglo (bloque AUTOGUARDADO):
`esFichaSoloLectura()` (clase `readonly-view` o `?orderId=`) → `saveProgress` sale sin tocar nada (después de `refreshRelevoResumen`
y `refreshTandasUI`, que la ficha sí necesita), `autosaveOpenedProject` y el `beforeunload` también, y `loadProgress` no restaura el
estado local en la ficha. Para los dispositivos donde ya quedó el rastro: `tarjetasContenidas(cardsA, cardsB, inpA?, inpB?)` (misma id y mismo
estado salvo `locked`; con `inputsData` también misma referencia, ubicación y notas, para que una tarjeta «por defecto» con su propia
referencia nunca cuente como copia) → `loadProgress` re-engancha sola una hoja huérfana que es COPIA de un proyecto guardado (abre el guardado, sin
badge), `abrirConHojaPendiente` abre directo sin diálogo cuando todas las tarjetas ya están en el proyecto (toast «ya estaban guardadas,
nada se duplicó») y, si no, el diálogo dice «85 de 86 ya están guardadas igual…»; `mezclarHojaEnProyecto` devuelve `repetidos` y NO
duplica las tarjetas iguales (`ejecutarAgregadoHoja` con todo repetido abre el proyecto y avisa). Revisada la nube: ningún proyecto
quedó con las tarjetas duplicadas por este camino. `verify.mjs` cubre `tarjetasContenidas` y `repetidos` (`AGREGAR HOJA OK`);
probado en navegador con los datos reales de Palmeras (copia exacta → se abre sola; una tarjeta distinta → diálogo con el conteo y
«Agregar» añade solo esa; ficha con `readonly-view` → el estado en vivo no se toca; `?orderId=` → no restaura nada).
Regla general: **todo código que corra en `?orderId=` debe tratar localStorage como de solo lectura.**

**Botón «☑ Seleccionar todos los ítems» en la pista `#sel-hint`** (Dylan 2026-11-20, «copiar todos los ítems en un solo click»):
visible cuando hay tarjetas y nada marcado; llama `selTodos()` y la barra amarilla pasa a «N de N» con «Nueva versión con estos».

**Fachada compuesta con UN solo elemento → ítem normal (Dylan 2026-11-20: «si le quito un elemento y queda un solo ítem, que se
vuelva un ítem normal»)**: `gridRevisarUnico(id)` se llama tras `gridDelCol`, `gridDelRow` y al quitar una faja en `gridToggleFaja`.
`gridCeldaAItem(st)` (mismo mapa celda → tipo que `celdaMini`: cor*/gal*/pleg/puerta→door_abat/ventana→win_abat/osci→win_ob/
proy→win_proy/pflot→door_flot/pf→fachada_din; vacio, louvers, mc y fus NO se convierten) devuelve el state del ítem suelto con
ancho = columna, alto = fila, vidrio/espesor de la celda o global, acabado/herraje/cantidad/precio de la fachada, `tipo_aluminio`
(cor/gal/pleg) o `fijacion` p40/p40_puerta (pf), y los campos de la celda (apertura, mosquitera, cierre, cerradura, semifijo,
hoja_principal, cor_interior, gal_install/sheetrock, pleg_*, cerr_*, penetracionRiel); `orientacion` = 'D' si `lado`/`gal_pocket`/
`cor_interior` es «der» (el usuario revisa el lado). Conserva id, ref, ubicación, notas y la posición en la hoja (quita la tarjeta,
`addItem(..., saved, id, state)` y la reinserta antes de la siguiente), cierra el pop-up y avisa con un `alert`. Probado: 2 columnas
→ borrar la puerta deja «Corredera 2 Hojas» 2000 × 2200 con cor_interior/mosquitera/vidrio/E100/negro/cantidad 2 y ref/ubi/notas;
1 columna PF (2 paños a tope) + faja → quitar la faja deja Paño Fijo p40 con panos/union; muro + corredera → borrar la corredera
deja la fachada (muro no se convierte).

## Tarjeta «Foto anotada» (`type:'foto'`, `categoria:'foto'`, 2026-12-09, maqueta validada por Dylan con 5 fotos de ejemplo)

Dylan: «un botón adicional que cree una tarjeta con la foto y posibilidad de dibujar encima y agregar texto, y campo para escribir en la
parte inferior; se ponen en las últimas líneas del relevo para no estorbar». Familia «Fotos y notas» al final del catálogo (icono 📷 en
`THUMB_ICON`); `agregarDesdeCatalogo` inserta cualquier ítem nuevo que no sea foto ANTES de la primera tarjeta de foto (el orden del DOM es
el que se guarda). Bloque «FOTO ANOTADA» del script clásico (antes de ADICIONALES).
- **Estado**: `{ fotoKey, fotoUrl, fotoW, fotoH, trazos: [] }` (sin ancho/alto; `vidrio`/`espesor` vacíos). Trazos en píxeles de la imagen
  (`viewBox 0 0 fotoW fotoH`): `{t:'line'|'arrow'|'dim'|'text'|'free', x1,y1,x2,y2 | x,y | pts, c, w, fs, txt, lx,ly}` (`lx/ly` = etiqueta
  movida a mano). La nota es la caja de notas de la tarjeta (`inputsData.notes`, sale en PDF y en `.ro-notes` de la ficha).
- **Imagen**: `fotoElegir` reduce a `FOTO_MAX_PX` 1600 (JPEG 0.82, ≈ 150–300 KB) y la guarda en `localStorage.artal_fotos_pendientes`
  por `fotoKey` (FUERA del proyecto, que viaja a la nube con tope de 1 MB); `fotoSubir` la sube con `window.subirFotoRelevo(dataURL, path)`
  (script módulo: `uploadBytes` a `relevos/<cliente>__<obra>/<fotoKey>.jpg`, `getDownloadURL`) y deja solo `fotoUrl`. Reintentos:
  `fotoSubirPendientes` al entrar la sesión (`window.hayNube`), con `online` y al restaurar una tarjeta. Sin sesión: aviso ámbar «La foto está
  solo en este dispositivo…»; otro dispositivo sin la foto subida: «⚠️ Foto tomada en otro dispositivo, todavía sin subir». **Las reglas de
  Storage no están en el repo**: si la subida falla con `storage/unauthorized`, hay que permitir `relevos/**` (área sistema).
- **Dibujo** (`renderFoto` ← `renderSVG`): `.foto-wrap` (img + `svg.foto-ov`) o el selector «📷 Tomar foto / 🖼️ Elegir del carrete» (`capture=
  "environment"` abre la cámara en iPad). Barra `fotoToolsHtml` (Línea · Cota · Flecha · Texto · Mano, 5 colores, Fino/Medio/Grueso, Deshacer,
  Borrar todo, Otra foto) en `#foto-tools-id` (`.hide-on-lock`). `fotoBind` = Pointer Events delegados en `#schematic-id` (el contenedor se
  redibuja entero; captura del puntero; coordenadas por el rect del `<img>`): cota = dos puntos + `prompt` de la medida en etiqueta blanca
  (`fotoEtiqueta`, `data-lbl` arrastrable; toque corto = corregir el texto), texto = toque + `prompt`. Tamaños PROPORCIONALES a la foto
  (`fotoStrokeW` ≈ 1 % del ancho, `fotoFontSize` ≈ 1/16). Editando la foto llega a `min(640px, 74vh)`; validada 440 px y tocarla abre
  `#foto-lb` a pantalla completa (`fotoVer`, Esc cierra).
- **Fuera de**: medidas obligatorias (`toggleLock` exige foto en vez de A×H; `validateAllCards`/`medidasSospechosas` la saltan), resumen
  (`generateSummary` vacío, `.summary-box` oculta), resumen del relevo (ni unidades ni tipologías ni por tanda), perfilería (`calcPerfileria`
  la salta) y cotización cliente (`czIds` la filtra). Sí viaja en el envío a fábrica (`items`/`appJSON`) con `PARTES_SETS.foto` = «Foto vista
  / tomada en cuenta». **Pendiente área sistema**: `ops/partes.js` (`categoriaDeTipo('foto')` cae hoy al set por defecto).
- **PDF**: la tarjeta lleva clase `panoramic` (2 slots → media hoja a lo ancho, 2 por página; en pantalla no cambia porque la CSS de
  `panoramic` solo aplica a cad/grid) y `.drawing-area` de 112 mm; `exportPDF` compone foto + trazos en UNA imagen (`fotoCompuesta`: canvas
  con `crossOrigin anonymous`; si la nube no da CORS devuelve null y se queda el `<img>` + SVG) y el rasterizador de dibujos salta
  `svg.foto-ov`. **Ficha `?orderId=`**: `buildReadonlyView` leía la referencia con `:scope > .card-ref-row` y desde el rediseño de hoy
  (fila dentro de `.card-top`) TODA tarjeta salía como «Ítem»: corregido (`.card-ref-row input` / `> span`).
- `verify.mjs`: foto con los 5 trazos + etiqueta movida, selector sin foto y foto de otro dispositivo (RENDER OK: 362). Probado en navegador
  (1280 y 820 px): crear, elegir archivo, dibujar los 4 tipos, mover etiqueta, deshacer, recarga con trazos, validar, pantalla completa,
  hojas del PDF (cor2+OB · foto a todo el ancho, 112 mm, sin desborde), ficha de solo lectura, proyecto de 2 KB sin la imagen.

## Adicionales dentro del relevo (2026-12-09, maqueta validada por Dylan; «botón pequeño, no se usa todos los días»)

Caso: el relevo ya se validó y se envió; el cliente pide algo más. En vez de otra hoja, una **tanda** dentro del mismo relevo con su
chip, su Nº para proveedor (sufijo `-A1`, decisión de Dylan) y sus propias salidas. Bloque «ADICIONALES» del script clásico (antes de
`casaDeSeleccion`). Datos: `header.tandas = [{n, nombre, fecha, idProveedor, enviadoEl, destino}]`, `header.tandaActiva` (0 = original)
y `state.tanda` por tarjeta (0/ausente = original); `refreshTandasUI` reconstruye la lista desde las tarjetas si la cabecera la perdió.
- **Entrada**: enlace `#sb-adic` bajo «Seleccionar todas» en el bloque del proyecto, visible solo con alguna tarjeta validada o alguna
  tanda creada: «➕ Adicional al relevo» (`crearAdicional`: crea «Adicional n» con fecha y la deja activa) / «➕ Agregando al Adicional 1 ·
  volver al original» (`setTandaActiva(0)`) / «· seguir en Adicional 1». El título del catálogo dice «AGREGAR ÍTEM → casa C1 · Adicional 1»
  (`refreshStatusBar`). `addItem` asigna `tanda = tandaActiva` a las tarjetas nuevas del catálogo (no a restauradas ni duplicadas).
- **Vista**: chip naranja `.tanda-chip` «A1» en `.card-ref-row` (tocarlo = `moverTarjetaTanda`, también en el menú ⋯ «↕ Original /
  adicional»); en `#item-list` (rejilla) `refreshTandasUI` inserta `.tanda-sep` «RELEVO ORIGINAL · n tarjetas · ud · PRY» antes de la
  primera tarjeta original y una `.tanda-bar` (grid-column 1/-1) antes de la primera tarjeta de cada tanda (al final si está vacía:
  «sin tarjetas todavía» + ✕ `quitarTanda`), con «creado · n tarjetas · ud», estado «por enviar» / «enviado a X el … · PRY-…-A1», «☐ Solo
  este adicional» (`seleccionarTanda` = selección ☑ de la tanda, como «Solo esta casa») y ✎ (`renombrarTanda`). Barras y separador se
  ocultan en `printing-sheets` y `readonly-view`; el arrastre y `getAppJSON` solo miran `.item-card`. Se refresca en `saveProgress` y
  `selRefresh`.
- **Salidas con la tanda seleccionada** (`tandaDeSeleccion()` = la selección es exactamente una tanda): `buildPdfTitle` «… (Adicional 1)»;
  `idProyectoOperacion()` = `tandaIdProveedor(n)` = Nº del proyecto + `-A{n}` (lo guarda en la tanda); perfilería usa ese Nº; `enviarOrden`
  manda `obra = «Obra · Adicional 1»` (pedido APARTE: la búsqueda de pedidos abiertos por cliente+obra no encuentra el original),
  `idProyecto`/`header.idProveedor` = el `-A1`, `header.adicional = {n, nombre, fecha}`, y al terminar `marcarTandaEnviada(n, destino)`.
- **Resumen del relevo**: fila «Original / adicionales» (`porTanda` en `relevoResumenCalc`) con tarjetas, ud y envío de cada tanda.
- Sin tandas el cuaderno no cambia. Pendiente del área sistema: mostrar el pedido «· Adicional 1» enlazado al original en el Panel
  (hoy Historial lo agrupa por `mismaObra`). Probado en navegador con Palmeras: crear, agregar OB + corredera (chips A1, barra antes de
  la primera), «Solo este adicional» (2 ☑, título del PDF, Nº -A1), volver al original, marcar enviado, guardar/restaurar, print build.

## Casas / unidades de la obra: una pestaña por casa (2026-12-09, maqueta validada por Dylan)

Obras con varias casas, villas o apartamentos (caso real: Gregory — Las Palmeras de coson, 9 casas, 133 unidades, que Dylan había
codificado en la ubicación «C1-C2-C5…» / «C1x3-C2x3»). Decisión de diseño (Dylan: «no veo necesidad de cargar el cuaderno siempre»):
**NO hay «tipo de cuaderno»**; la función no existe hasta que se necesita, como la barra de pestañas de Safari. Sin unidades (o con una
sola) el cuaderno es byte a byte el de siempre. Bloque «CASAS / UNIDADES DE LA OBRA» del script clásico (antes de `addItem`).
- **Entrada única**: botón lateral «🏘️ Esta obra tiene varias casas / apartamentos» (`#btn-casas` → `activarUnidades`): modal con
  «¿Cómo se llaman?» (`parseUnidades`: «C1-C9», «101-110», «Casa 1 a Casa 6», «Villa A, Villa B»; atajos) → `confirmarUnidades`: lo ya
  medido pasa a la primera casa. Con casas, el mismo botón dice «Casas de la obra: N · gestionar» (agregar / quitar con ✕).
- **Datos**: `header.unidades[]` + `header.unidadActiva` (getAppJSON/restoreData; se vacían en Hoja en blanco y Nueva parte) y
  `state.casa` por tarjeta (`casaDe(id)`: sin campo = primera casa). `state.copiaDe` = «C1» / «C1 (espejada)» mientras la copia no esté
  verificada; cerrar el candado la borra (`toggleLock`). Si quedan < 2 unidades (`quitarUnidad`) todo vuelve a simple (se borran `casa`/`copiaDe`).
- **UI** (`refreshCasasUI`, llamado desde addItem/deleteCard/toggleLock/restoreData/limpiezas): `#casas-bar` sticky (`flex: none`
  obligatorio: `#main-canvas` es flex column y un scroll container encoge a 10 px) con una pestaña por casa (unidades, ✓ verificada o
  nº «por verificar» en naranja), «+ Casa» (`agregarCasaRapida`), «Todas» (`verTodasCasas`: una fila por casa con sus refs y «Abrir»),
  «☑ Solo Cn» (`marcarCasa`; `casaDeSeleccion` pone «(C2)» en el nombre del PDF) y ⚙︎ — **sustituidos el mismo día por la v2 (ver abajo)**. Las tarjetas de otras casas llevan `.casa-oculta` (display none; en `printing-sheets` vuelven a block), chip azul
  con la casa junto al tipo (`.casa-chip`, también en el PDF) y las copias sin verificar borde naranja + `.copia-badge`. **Casa vacía**
  (`#casa-vacia`): «📋 Copiar la C1» / «🔁 Copiar la C1 espejada» (`copiarCasa(desde, espejo)`: clona estado + ref/ubicación/notas/selects,
  sin candado; espejo invierte `orientacion`, `cor_interior`, `hoja_principal`, `esquinaLado`; el CAD libre no se copia) / «✏️ Empezar vacía»
  (`empezarCasaVacia`); con la casa abierta y copias pendientes, aviso amarillo `#casa-pend-hint` con «✓ Todas verificadas» (`verificarCasa`).
  El lienzo que se desplaza es `#main-canvas`, por eso `casasScrollTop()` y no `window.scrollTo`.
- **Resumen del relevo** (`relevoResumenCalc`): con casas agrega `porCasa` (unidades por casa) y `grupos` (misma tipología + medida +
  orientación + vidrio + acabado en varias casas → «31 ud. Oscilobatiente 600 × 700 · C1×3 · C4×5…», lo que recibe fábrica) y oculta la fila
  «Tipologías» genérica; «Total: 133 unidades · 9 casas». Sin casas no cambia (`porCasa: null`).
- `verify.mjs`: `parseUnidades` (5 casos) + resumen por casa (`CASAS OK`). Probado en navegador con Palmeras real: 16 → crear C1-C9 → C2
  vacía → copiar C1 espejada (16 copias, orientación invertida, badge, aviso) → candado quita la marca → «Todas verificadas» → PDF de C2
  (16 tarjetas con chip) → recarga conserva casas → quitar casas hasta 1 → cuaderno simple. La versión repartida (86 tarjetas, 133 ud.) se
  generó con `scratchpad/palmeras` a partir de la ubicación y se subió a la nube (OK de Dylan, versión previa guardada en `versiones`).
- **Trampa real (iPad, mismo día)**: el iPad tenía el proyecto ABIERTO con el código viejo cuando llegó la versión repartida; aceptó el
  `confirm` de «se actualizó en otro dispositivo», el código viejo la restauró (86 tarjetas planas) y `saveProgress` escribió el estado
  en vivo SIN `header.unidades`; al recargar con el código nuevo seguía plano y el resumen listaba las casas en desorden. Arreglo:
  `restoreData` **reconstruye la lista desde `state.casa` de las tarjetas** (orden natural) si `header.unidades` no viene, y el modal
  `#casas-modal` vive al final del `<body>` (junto a `#cotiz-cli-ov`), no dentro de `#sidebar`. Regla general: todo dato nuevo de cabecera
  debe poder derivarse de las tarjetas, porque un dispositivo con código viejo lo pierde al guardar.
- **El resumen del PDF completo decía «Casa C1» (Dylan 2026-12-09, con captura)**: el autoguardado (cada 8 s) llama
  `refreshRelevoResumen()` sin argumento y, con una casa abierta, reescribía la caja —ya dentro de las hojas— a mitad de un PDF largo.
  `relevoResumenFijo` (= `idsOperacion()` mientras dura `exportPDF`, `null` en el `finally`) fija el alcance: toda llamada sin argumento
  resume lo que va en ese PDF. Regla general: lo que pinta el autoguardado no puede depender de la casa abierta mientras hay hojas armadas.
- **Casas v2: una sola regla para las salidas (Dylan 2026-12-09, maqueta v2 «créalo así y después te iré diciendo qué modificar»)**.
  Las salidas viven SOLO en «Salidas». Con casas y sin ☑ manual, cada salida pregunta el alcance con `alcanceSalida(tipo)` (overlay
  `.alc-ov`, Promise → `'casa'` | `'obra'` | `'porCasa'` | `null`): «Solo la casa abierta: Casa C4» (no sale en «Resumen de la obra»),
  «Toda la obra» y, solo en PDF, «Un PDF por casa». Lo usan `exportPDF` (al principio; devuelve `true` si generó, `exportPDF._sinPregunta`
  para llamadas internas), `enviarOrden` (módulo; con casa completa el pedido va APARTE como «Obra · Casa C4», igual que un adicional, y
  no sale el `confirm` de «SOLO n de m ítems»), `openCotizCliente` (`czIds` respeta ahora la selección ☑) y `abrirPerfileria`. `'casa'` =
  `marcarCasaAbierta()` + la salida + `selNinguno()` al terminar. «Un PDF por casa» = `abrirPdfPorCasa` → lista `#pdfcasas-ov` con un botón
  «⬇ PDF» por casa (`pdfDeCasa`: marca la casa, `exportPDF`, desmarca, ✓ si generó; un toque por archivo porque Safari bloquea descargas
  en cadena). **Cabecera de la casa** (`#casa-head`): ya sin «☐ Solo esta casa» ni desplegable: «📋 Copiar tarjetas de otra casa» abre
  un menú `.casa-dd` (`casaPop`, `copiarDesdeValor`) con «Copiar la C1 / espejada (izq. ↔ der.)» y «⋯» con renombrar / quitar la casa; el
  engranaje ⚙︎ salió de la barra («+ Casa» agrega; gestionar sigue en «Más del proyecto»); «Todas» pasó a «📊 Resumen de la obra»
  (`.tab-casa.todas.on` con fondo azul: antes la pestaña activa quedaba texto blanco sobre blanco). La barra de selección dice «El PDF,
  el envío a fábrica, la cotización y la perfilería llevan solo esos». Probado con Palmeras: diálogo (cancelar / obra / casa), lista por
  casa con `exportPDF` simulado (C2 → título «(C2)», 11 ☑ durante, 0 después), cotización solo C3 (11 filas) y perfilería solo C3.
- **Menú lateral: logo real y Guardar al pie (Dylan 2026-12-09)**: `.sb-logo-wrap` (chip blanco) con `.sb-logo`, cuyo `src` se copia del
  logo incrustado del encabezado (`.brand-logo`) en `DOMContentLoaded` (un solo base64 en el archivo; regla: nunca «ARTAL» escrito);
  «💾 Guardar proyecto» vive al final de `.sb-out` (pie fijo del menú), ya no en el bloque del proyecto.
- **PDF completo de una obra con casas (Dylan 2026-12-09: «el encabezado en la primera página y después un encabezado cada vez que
  son las tarjetas de una casa nueva»)**: sin ☑ el PDF lleva TODAS las casas; `buildPrintSheets` ordena las tarjetas por casa (orden
  de las pestañas), corta la hoja al cambiar de casa y pone `printCasaHead` («🏠 Casa C2 · 11 tarjetas · 16 ud. · obra · cliente»,
  `.print-casa-head`) en la primera hoja de cada casa; `reflowPrintSheets` respeta el corte (`casaPrint`) y repone la cabecera
  (`casaHeads`). `printCasaDe(cards)` devuelve `''` si el PDF solo tiene una casa (☑ Solo esta casa) → nada cambia. `printCasaMeta`
  se lee ANTES de mover el encabezado a `#print-area` (dentro ya no existe por id). `cardsDeCasa` busca también en `#print-area`
  (el nombre del archivo «(C3)» se calcula con las hojas armadas). Probado: Palmeras 86 tarjetas → 28 hojas, 9 cabeceras, ninguna
  hoja desborda; «Solo esta casa» → 5 hojas sin cabecera.
- **v2 tras el video del iPad (Dylan, misma noche: «la base está buena, hay que aportar muchas mejoras»)**: la barra tiene dos zonas,
  `.casas-tabs` (pestañas desplazables, la activa se trae a la vista) y `.casas-fijos` (+ Casa · Todas · ⚙︎ siempre visibles; en el iPad
  «Todas» y el ⚙︎ quedaban cortados); debajo la **cabecera de la casa abierta** `#casa-head` («🏠 Casa C4 · 6 tarjetas · 13 ud. · ✓ verificada
  · copiada de C1» + «☐ Solo esta casa (PDF · fábrica)» ↔ «☑ … quitar», select «📋 Copiar de otra casa…» normal/espejada, ✎ renombrar);
  **«Todas» muestra SOLO el resumen por casa** (antes también las 86 tarjetas mezcladas: PG1A de C7 junto a PG1A de C8 parecían
  duplicados); el chip de casa de cada tarjeta se toca para **moverla a otra casa** (`moverTarjetaCasa`, prompt); `renombrarUnidad`
  (cabecera o tocando el nombre en ⚙︎) renombra en tarjetas y copias; `nombreCasa()` escribe «Casa C1» / «Casa 101» pero «Villa A» tal
  cual. **PDF de una casa**: `exportPDF` llama `refreshRelevoResumen(idsOperacion())` antes de `buildPrintSheets` (título «Resumen del
  relevo · Casa C2», sin fila «Por casa» ni sufijo «(todas las casas)» cuando hay una sola) y lo restaura en el `finally`.
- **Resumen según lo que se mira (Dylan 2026-12-09, segundo video: «cuando se seleccione una villa el resumen debe ser únicamente de la
  villa; si se seleccionan varias, aparecen varias»)**: `refreshRelevoResumen()` SIN argumento decide solo: con casas → casa abierta
  («· Casa C9»), casas marcadas con ☑ («· Casas C2 · C4», «Total: 29 unidades · 2 casas»), «Todas» → obra entera; con una lista de ids
  (PDF/envío) resume exactamente esos (`exportPDF` pasa siempre `idsOperacion()`). Los pies «(todas las casas)»/«· N casas» solo con 2+.
- **Menú lateral plegable (mismo pedido)**: `#sidebar-toggle` (botón fuera del menú, pegado a su borde; `toggleSidebar(forzar?)`,
  `body.sidebar-cerrado` oculta `#sidebar` y el botón pasa a pestaña «☰ Menú» en el borde izquierdo; se recuerda en
  `localStorage.artal_sidebar_cerrado`; al plegar se llama `adaptDrawingToContent` de cada tarjeta). Oculto en `printing-sheets` y
  `readonly-view`; no se aplica con `?orderId=`.

## «Mis Notas» archivada (Dylan 2026-12-28)

«Mis notas» (`ops/notas.html`, colección `notas`) no se usa en ARTAL pero es una función que Milim podrá ofrecer: el mosaico del Panel
queda como comentario HTML en `ops/index.html` (quitar el comentario para reactivarla) y en `paginas.js` tiene `roles: []` (solo admin, por
URL). La página, las reglas y la memoria [[artal-notas-mensajeria]] siguen intactas.

## Interfaz del cuaderno en 5 bloques (2026-12-09, maqueta validada por Dylan; capturas del Mac en modo oscuro)

Rediseño de PANTALLA sin tocar datos ni plantillas: todos los ids, clases y `onclick` de antes siguen existiendo (getAppJSON,
restoreData, exportPDF, buildReadonlyView, injectChecklist, arrastre y selección no cambiaron). Parche `scratchpad/patch_ui5.py`.
1. **Menú lateral en tres bloques** (`#sidebar`: `.sb-top` proyecto → `.sb-cat` catálogo con scroll propio → `.sb-out` salidas):
   arriba obra/cliente/Nº (`#sb-obra`, `#sb-cli`), «💾 Guardar proyecto» (amarillo = acción principal), `#saved-status-badge`,
   nube, `#sel-bar`/`#sel-hint` y `<details id="sb-mas">` «Más del proyecto» con abrir/versiones/nueva parte/nueva versión/casas/
   mover/copia/importar/hoja en blanco/eliminar. Catálogo: buscador `#cat-search` (`filtrarCatalogo`, busca en familia, nombre,
   subtítulo y etiqueta), familias `<details class="fam">` (Correderas abierta por defecto) con **miniaturas reales**
   (`thumbSVG(type)` = `renderSVG` de un estado mínimo `cardsState['__thumb']`, sin `<text>`, cacheado en `THUMB_CACHE`; se generan
   al abrir la familia, `famToggle`; ducha/baranda/fachada compuesta llevan icono `THUMB_ICON`). Salidas en grilla 2×2: PDF (sigue
   siendo el primer `.side-btn.pdf`, que `exportPDF` usa para su estado), «Enviar / Fábrica» (`toggleFabDestinos` despliega
   `#fab-destinos` con los dos botones de destino + instalación; `setDocType` cambia el texto `#sb-fab-txt`), Cotización cliente,
   Perfilería. El modal `#dedup-modal` salió del menú al final del body (junto a `#casas-modal`).
   **Segunda vuelta (capturas de Dylan en Mac e iPad: «demasiadas informaciones, ese menú está muy mal construido»)**: el bloque del
   proyecto queda en obra + cliente/Nº, «💾 Guardar proyecto», fila «📂 Abrir | 🧾 Nueva» (`toggleAbrir` despliega `#sb-abrir` con los
   selects cliente/proyecto y «Abrir proyecto»; `loadProject` lo pliega), una línea `.sb-estado` con `#saved-status-badge` («✓ Guardado»,
   sin la obra) y `#nube-estado` recortado a 2 líneas (toca para desplegar, `.abierto`), `#sel-hint` = enlace «☑ Seleccionar todas las
   tarjetas», y «Más del proyecto» con el resto. El botón de plegar ya NO es fijo sobre el borde (`#sidebar-toggle` oculto; tapaba el
   nombre de la obra): es «‹» (`.st-fold`) dentro de la barra de estado y «☰ Menú» cuando está plegado. La referencia de una tarjeta
   validada se ve azul sin caja gris.
   **Tercera vuelta (iPad: «el menú no se mueve, no tengo acceso a los ítems» + «aparece 3 veces el nombre del proyecto»)**: el menú es
   UNA sola pieza con scroll (`#sidebar overflow-y:auto`; nada de scroll anidado en el catálogo, que al tacto no funcionaba) y `.sb-out`
   va `position: sticky; bottom: 0` con fondo sólido. El nombre de la obra aparece UNA vez: en la barra de estado (`.st-tit` = obra +
   cliente debajo); el menú lateral ya no lo repite y `#header-linea` solo muestra ubicación / vidrio / acabado / teléfono («✎ Editar
   datos del proyecto»). Editor de fachada compuesta: con `body.fachada-editor-open` la rejilla pasa a UNA columna (la tarjeta quedaba
   detrás del panel en la segunda columna) y `abrirEditorFachada` coloca la tarjeta DEBAJO de la barra de estado + pestañas de casas
   (`colocar()`, repetido a 80 y 450 ms porque los demás dibujos se reajustan al ancho nuevo); un `ResizeObserver` sobre `#status-bar`
   mantiene `--st-h` cuando la barra se dobla en dos filas.
   **Cuarta vuelta (video del iPad)**: las pestañas de casas (`#casas-bar`) ya NO son sticky: quedan en lo alto de la página y se van
   con el contenido («cuando bajo es para ver el contenido; para cambiar de villa subo»); solo la barra de estado queda fija. Cada fila
   del catálogo lleva un «+» (`.btn-cat::after`): no hay botón «Agregar ítem» aparte, el tipo ES el botón.
   **Tarjetas más cortas (video del Mac, mismo día)**: el bloque «Tubos/refuerzos» del resumen de la fachada compuesta pasa a UNA línea
   compacta («Tubos 100 x 45 mm: Horizontal entre filas (col. 1 y 2): integrado, −22.5 mm por lado → 377.5 / 2272.5 mm · Vertical entre
   columnas: integrado, −22.5 mm por columna vecina»; las columnas con el mismo reparto de altos se agrupan) y los topes de alto del
   dibujo en `adaptDrawingToContent` bajan a fachada compuesta 340 / ducha 300 / paños adosados 340 (antes 430 / 340 / 420).
   **Agregar desde el catálogo baja a la tarjeta nueva** (Dylan: «si estoy arriba de la página no la veo aparecer»): los botones del
   catálogo llaman `agregarDesdeCatalogo(label, type, cat)` → `addItem` + scroll de `#main-canvas` hasta la tarjeta (bajo la barra de
   estado; repetido a 120 y 400 ms porque el dibujo ajusta su alto), contorno amarillo 1,6 s (`.recien-creada`) y foco en la referencia.
   `addItem` directo (restaurar, duplicar, fachada → ítem) no se desplaza.
   **La marca «Medida: Fabricación / Cotización» va A LA VISTA** (Dylan: «es importante, le recuerda al usuario que esas medidas están
   buenas para fabricar»): `insertarMarcaMedida` la inserta tras la ubicación como siempre (la primera versión la había metido en el
   menú ⋯); en Fabricación se oculta sola (`body.doc-fab`) y en el PDF sale la opción activa.
   **Nada queda fijo arriba** (Dylan 2026-12-09: «el encabezado con Cotización/Fabricación y el nombre del proyecto debe quedarse
   arriba y no aparecer cuando se baja, para una hoja más limpia»): `#status-bar` pasó de sticky a `position: relative` (igual que
   `#casas-bar`); los desplazamientos a la tarjeta nueva (`agregarDesdeCatalogo`) y a la fachada editada (`colocar()`) ya no
   descuentan ningún alto fijo. Con el menú plegado, «☰ Menú» está arriba de la página: para abrirlo se sube.
2. **Barra de estado** `#status-bar` (sticky arriba de `#main-canvas`; `--st-h` fija el `top` de `#casas-bar` para que no se pisen):
   «☰ Menú» (solo con `body.sidebar-cerrado`, sustituye a `#sidebar-toggle`), obra, Nº, guardado (punto verde/gris, copia del
   badge), `#st-tot` «133 ud. · 86 tarjetas · 9 casas» y el selector COTIZACIÓN/FABRICACIÓN (el `.doc-type-toggle` de siempre se
   MUEVE a `#st-doc` al arrancar; `#doc-type-title` sigue en `.doc-type-bar`, oculta en pantalla y visible en `printing-sheets`).
   `refreshStatusBar()` se llama desde `updateSavedStatusBadge`, `refreshIdProyUI`, `refreshRelevoResumen`, el `input` de las casillas
   del encabezado y `resize`.
3. **Tarjeta limpia**: `decorarTarjeta(id, card)` (al final de `addItem`, antes de `insertarMarcaMedida`) crea `.card-top` y mete ahí
   `.drag-handle` (⋮⋮ gris), `.card-sel` (solo visible con `body.hay-seleccion` o `.seleccionada`), `.card-ref-row` (ref grande + tipo
   + chip de casa) y `#lock-btn-id` que ahora dice **«✓ Validar» / «✓ Validada»** (clase `on`; `toggleLock` cambia texto y clase, ya
   no colores inline; `LOCK_OPEN/CLOSED` quedan sin uso), más el botón `.card-more` «⋯» que abre `.card-menu` (`toggleCardMenu`):
   Seleccionar, Duplicar (`duplicarTarjeta`: copia estado/selects/ubicación/notas, sin candado, debajo de la original), Pasar a otra
   casa (solo con casas), la marca Medida (`insertarMarcaMedida` la inserta en el menú) y `.delete-card` «🗑 Eliminar tarjeta»
   (`deleteCard` pide `confirm`). `.item-card.locked` lleva borde izquierdo verde. En el PDF `.card-menu` pasa a estático con sus
   botones ocultos, así la marca «Medida» sale donde siempre; en `readonly-view` se ocultan `.card-top` y `.card-menu`.
4. **Encabezado plegable**: `toggleHeader(plegar)` → `body.header-plegado` oculta `.project-header` y muestra `#header-linea`
   («Cliente · Obra · Ubicación · Vidrio · Acabado · Tel. · Nº» + «✎ Editar»); `restoreData` pliega, Hoja en blanco / Nueva parte
   despliegan, y nunca se pliega sin cliente y obra. En impresión el encabezado se fuerza visible (`display:grid !important`).
5. **Color**: `html { color-scheme: light }` y `color` explícito en `button/input/select/textarea` (las capturas de Dylan en el Mac
   en modo oscuro mostraban casillas negras y textos invisibles en la maqueta). Amarillo = acción principal, blanco/azul = salidas,
   fantasma = secundario, rojo solo dentro de «⋯», verde = validado/guardado.
Probado con Palmeras (86 tarjetas, 9 casas) a 1024 × 768 en esquema oscuro y a 820 × 1180 (iPad): menú ⋯, validar, duplicar,
eliminar con confirm, selección, buscador y miniaturas, plegar menú, encabezado, FABRICACIÓN, `buildPrintSheets` + teardown (DOM
idéntico), ficha de solo lectura. `verify.mjs` en verde (RENDER OK: 359).

## Hoja de campo de perfiles y accesorios (`hoja-campo.html`, 2026-12-09)

Página suelta en la raíz (misma Pages que el cuaderno: `…/mesures-artel/hoja-campo.html`), sin Firebase ni dependencias, para que
Dylan mida EN OBRA los componentes reales de cada tipo de ventana y cruzarlos con las fórmulas del proveedor
(`artal-formulas-corte-correderas-proveedor`) antes de construir el cuadro de fórmulas y las hojas de corte (fábrica enero 2027).
Se genera con `scratchpad/hoja-campo/build.mjs` (dibujos = `renderSVG` del cuaderno por tipo, incrustados). Flujo: obra → tocar
el tipo (`TIPOS`: cor2, cor3, gal2_lat, gal2_cent, win_ob, win_abat, door_abat, fachada_din, win_proy, pleg, otro; cada uno con
serie por defecto, nº de hojas posibles, perfiles y accesorios prellenados) → 1 marco A/H, nº hojas, cruce, hoja medida; 2 tabla de
perfiles (nombre, ref. en la barra, ancho visible, largo de corte, ángulo 45/90, cantidad por unidad); 3 vidrio real; 4 mosquitera;
5 accesorios (cantidad + ref.); 6 notas y nº de fotos. `calcs()` muestra en vivo la FÓRMULA observada («hoja ancho = A/2 −11 · hoja
alto = H −70 · vidrio = hoja −89»; probado: con 1800×1200 y hoja 889×1130 salen exactamente las de E70 del proveedor). Autoguardado
en `localStorage.artal_hoja_campo_v1` en cada tecla; «Otra igual» duplica el registro con medidas en blanco; salida: «Copiar texto»
(`texto()`, legible para pegar en el chat), «⬇ JSON», «Compartir» (`navigator.share` con archivo) e imprimir. No toca `index.html`.

## Taller · cortes y etapas (`taller.html`, 2026-12-15, Dylan: «sigue con el sistema de cortes»)

Sistema de corte de perfiles para la FÁBRICA PROPIA, **página aparte como el cuaderno** (raíz del repo, misma Pages:
`…/mesures-artel/taller.html`; imágenes de sección en `taller-secc/*.png`). Nació de 20 fotos de una HOJA DE CORTES + LISTADO
DE MONTAJE reales de Euroamerica (obra del 23/11/2026) y de la maqueta validada (https://claude.ai/artifact/MtJDXS6jm8wFo1jDkVqXJu;
Dylan: «puedes utilizar las mismas formas de perfiles que Euroamerica, es el mismo material»). Hecho desde la sesión del cuaderno.
- **Dos scripts**: el clásico es el MOTOR (sin Firebase; `verify.mjs` lo carga y comprueba el bloque `TALLER OK`) y expone
  `globalThis.TALLER_MOTOR`; el módulo pone Firebase (sesión Google + MFA como el cuaderno, `onSnapshot` de `orders` con
  `destino == 'interno'` y `status in [pendiente_fabrica, en_fabrica, parcialmente_listo, listo_para_cargar]`, sin COT ni compra
  directa; roles `admin` | `taller` | `instalador` | `ayudante` leídos de `usuarios/{email}` — el rol `taller` todavía NO existe en
  `ops/usuarios.html`, área sistema). Sin sesión: solo el ejemplo (`?demo=1`) y los pedidos a mano de este dispositivo
  (`localStorage.artal_taller_locales`). UI por `location.hash`: Oficina (`#pedidos`, `#pedido` con pestañas Montaje / Hoja de
  corte / Vidrios / Herrajes / Etiquetas / Avance, `#nuevo`, `#ajustes`) y Taller (`#corte`, `#ensamble`, `#vidrio`,
  `#herrajes`, `#calidad`, `#tv` pantalla grande). Un pedido activo en el taller a la vez (`S.activo`).
- **Del cuaderno al taller** (`tiposDeItem(st, ref, iid)` / `tiposDeOrden(o)`): cada tarjeta de `appJSON.cardsState` → tipos
  `{cod, fam, serie, A, H, n, hojas, mosq, vid, nota, avisos}`; `fam` ∈ cor (cor2/3/4/6, serie de `tipo_aluminio`, E70 si falta) ·
  abat / ob / proy / souf / pta (P40; 2 hojas por `apertura _2`, semi-fijo y OB sin montante se avisan) · fijo (`fachada_din` P40
  por paño; sin marco / conectores / moldura = solo vidrio) · paños adosados (`·A` / `·B`) · `fachada_grid` celda por celda (`·k`,
  span y `elW/elH` respetados; vacio / louvers / chapa / alucobond / fus no cuentan; faja `pf` = fijo del ancho total) · otro
  (galandaje, plegable, ducha, baranda, cortina, lamas, mosquitera, puerta flotante: se listan sin barras). Los ítems con
  `fabricantes[iid] !== 'taller'` se saltan (los hace ALUCUFEL u otro). El código del tipo = la referencia de la tarjeta, o
  PV/V/P/F + correlativo.
- **Fórmulas** en `AJ.series` (⚙️ Ajustes, nube en `calculadores/taller` con «Guardar en la nube»; copia local
  `artal_taller_ajustes`): E70 / E100 / E200 de la hoja del proveedor del 17/11 (alto de hoja H − 70 / 85 / 88; ancho A/n + delta;
  vidrio = hoja − 102); P92 copia E70 (sin datos); **P40 DEDUCIDAS de la hoja real: hoja = marco − 49.6, tapa (junquillo) = hoja −
  92.8, vidrio = hoja − 101.4, fijo vidrio = marco − 66.2, puerta hoja V = H − 51 / H = A − 89, zócalo = A − 214, vidrio de puerta
  hoja − 141.6 / − 157** — todas marcadas `confirmar` y la cabecera del pedido las avisa en ámbar. Perfiles por serie con código,
  nombre, ángulo (45 / 90) y barra (6400; bareta de screen CEP14 5900): E70 = CXP01 hoja, CXP02 enganche, CXP03 marco 2V, CXP04
  marco 3V; P40 = PYP06 marco ventana, PYP04 hoja int. ventana, PYP02 hoja ext. (proyectada), PYP07 marco puerta, PYP03 hoja int.
  puerta, PYP08 zócalo, PYP24 tapa recta 23.2 (V10-12), PYP13 tapa 19.5 vidrio doble; E100/E200/P92 con códigos provisionales
  `E100-…` («sin dibujo»). `SECC_OK` = las 13 secciones reales recortadas de las fotos (PYP02 reusa el dibujo de PYP04).
- **Motor**: `despiece(t)` → piezas `{tipo, u, art, nom, serie, k, ang, largo, pos VD/VI/HS/HI, hoja}` + vidrios `{w, h, n, clase,
  nota}` + herrajes genéricos (rodamientos, cierres, bisagras, felpa, escuadras); `optimizar(piezas, barraMm)` = Best Fit Decreasing
  con capacidad barra − sanear (80) y viruta por corte (7 mm a 45°, 5 mm a 90°; `retal` ≥ `retalMin` 1000 = «guardar»);
  `hojaCorte(ped)` agrupa por artículo en el orden de los perfiles y calcula aprovechamiento; `resumenPedido` → barras, cortes,
  vidrios, avance, piezas más largas que la barra (aviso rojo). Dibujo `svgBarra` = la fila de la hoja de Euroamerica (largo arriba,
  tipo dentro, posición + ángulo debajo, viruta negra, retal rayado, sanear gris). Vidrio: `vidrioTallerM2` 0.35 m² separa «cortar
  en taller (recorte)» de «pedir al proveedor»; «lo trae el cliente» si la clase lo dice.
- **Etapas por tipo** (`etapaTipo`): Corte (todas las barras que contienen piezas del tipo marcadas) → Ensamble → Vidrio → Herrajes →
  Calidad (10 puntos de `AJ.calidad`, casillas en `calChk`) → Listo. Estado por puesto en **`orders/{id}.taller`** (`corte.{art_i}`,
  `ens/vid/her/cal.{tipo}`, `calChk.{tipo}.{i}`, `ultimo`) vía `persistir` (el módulo hace `updateDoc` campo a campo; `false` en vez
  de borrar); pedidos a mano y demo en localStorage. **Pendiente**: que «Calidad aprobada» escriba `partesFabrica` /
  `itemsListosFabrica` del pedido (hoy la fábrica interna los marca en su tablero) y la pestaña de acceso en
  `ops/fabrica-interna.html` + rol `taller` (área sistema). Regla de `orders`: `obra()` puede escribir `taller.*` (no está en
  `protegidosObra()`); si se crea el rol `taller` hay que sumarlo a `obra()` en `firestore.rules`.
- **Al taller entra SOLO lo asignado (Dylan 2026-12-28, captura: en el taller salían una compra de planchas aluzinc, 3 rollers de Blinds
  company y un pedido de ALUCUFEL)**: antes la consulta era `destino == 'interno'` y `tiposDeOrden` daba por del taller todo ítem sin
  fabricante. Ahora la consulta es por estado (cualquier destino), excluye COT / compra directa / `entregado`, y exige
  `Object.values(fabricantes).includes('taller')`; `tiposDeOrden(o, explicito=true)` solo cuenta ítems con `fabricantes[iid] === 'taller'`
  (el ejemplo y el pedido a mano siguen sin esa exigencia). En Fábrica interna el selector por ítem arranca «sin asignar» (ya no «taller» por
  defecto) y el resumen dice «sin asignar · elige Fábrica ARTAL arriba» o «en el taller · abrir»; la opción se llama «Fábrica ARTAL (taller)».
  Camino de prueba: cuaderno → Enviar → Fábrica Interna → «Quién fabrica cada ítem» → Todos los ítems → Fábrica ARTAL → aparece en el taller.
  Mosaico «🪚 Fábrica ARTAL · Taller» en el Panel (2026-12-27) con la misma regla de acceso que la pestaña.
- **Acceso (Dylan 2026-12-15: «crea el rol taller pero de momento nadie dentro; solo Dylan tiene acceso hasta que entre en funcionamiento»)**:
  rol **`taller`** («Taller propio (cortes y etapas)» en `ops/usuarios.html`; `homePorRol` → `../taller.html`; en `firestore.rules`
  `taller()` solo puede actualizar `orders` tocando ÚNICAMENTE el campo `taller` y lee lo general como `miembro()`; no escribe
  `calculadores`), o correo en la lista **«Quién entra al taller»** (`calculadores/taller.acceso`, tarjeta de ⚙️ Ajustes visible solo
  para admin, se guarda con «Guardar en la nube»); **un admin entra solo mientras esa lista está vacía** → Dylan se apunta y los demás
  admins quedan fuera. La pestaña amarilla «🪚 Taller · cortes y etapas» de `ops/fabrica-interna.html` (`#btn-taller`, hecha desde la
  sesión del cuaderno con permiso) aplica la misma regla con un `getDoc` de ese documento. `taller.html` no está en `PAGINAS`
  (`idDeHref` solo reconoce rutas bajo `/ops/`); nota en `ops/paginas.js`. Banco `herramientas/probar-reglas.py`: 173/173.
- **OB / abisagrada / puerta de 2 hojas y semi-fijo (Dylan 2026-12-15: «¿las oscilobatientes están funcionando en taller?»)**: la OB
  usa las fórmulas P40 de la abisagrada (PYP06 / PYP04 / PYP24) con kit OB en herrajes. Con 2 hojas normales (`adentro_2`) se agrega el
  **montante central** `mont` (código provisional `P40-MONT`, 90°, largo = H − `S.mont` 49.6, posición «VC»; el ancho de hoja aún no
  descuenta su grosor: avisado en `confirmar`); con semi-fijo (`semifijo:'si'` o `adentro_2sf`) `t.sf` = `semifijo_ancho` (vacío =
  mitad) → hojas de anchos distintos (`H1` y `SF`), sin montante, kit solo en la operable y pestillos + bisagras en la semi-fija; la
  puerta igual (`zócalo` por hoja). `tiposDeItem` pasa `semifijo_ancho` también desde las celdas `puerta` / `osci` de la fachada.
- **Pedido a mano** (`#nuevo`): una fila por tipo (cor2/3/4, abisagrada 1/2, OB, proyectada, puerta 1/2, fijo P40), serie, A × H,
  cantidad, vidrio, mosquitera → `ordenDeNuevo` arma un `appJSON` mínimo y pasa por el mismo `tiposDeOrden`.
- `verify.mjs` (`TALLER OK`): sintaxis de los dos scripts, fórmula E70 2435 × 2100 (1206.5 × 2030, vidrio 1104.5 × 1928), P40 790 ×
  490, optimizador (capacidad, viruta), mapeo de una orden con fachada compuesta y fabricante ajeno, demo 31 barras / 135 cortes,
  bareta en 5900, `aplicarAjustes`. Probado en navegador (desktop y tablet) con `?demo=1`: hoja de corte, puesto de corte (marcar
  barra, persistencia), ensamble, TV, ajustes, pedido a mano. Sin sesión real: la lectura de `orders` la verá Dylan.

## Fabricación · tres espacios construidos (Dylan 2026-12-29, maqueta v3 validada https://claude.ai/artifact/8d59zjt3Ay3d5TygG9jsXV)

Decisiones firmes de Dylan (28–29/12): arranque con **DOS paredes** (corte y mesa; la TV general se canceló), mini PC sin ventilador en
ambas; el operario NO elige puesto (lo asigna la oficina cada mañana), se identifica **escaneando su tarjeta**; sin teclado ni ratón en
las paredes (todo son códigos de barras de una hoja plastificada); el taller NO hace parte diario (las horas salen de las marcas y del
punch); Mi espacio es aparte de Mi día e igual para todo empleado; un **punch** de llegada/salida en un iPad viejo. Modelo de datos en
`scratchpad/fab/MODELO.md` (resumen aquí).
- **`taller.html` (raíz)**: el script clásico sigue siendo el motor; vistas Oficina (`#pedidos`, `#pedido`, `#nuevo`, `#codigos`,
  `#ajustes`) y Paredes (`#corte`, `#mesa`; las viejas ensamble/vidrio/herrajes/calidad/tv se fundieron en la mesa). **Escáner = teclado**
  (`onTecla` junta lo tecleado fuera de una casilla y al Enter llama `procesarCodigo`): `OP:<código>` o la clave de 4 dígitos abre el
  puesto (`entrarOp`, `S.op` en `localStorage.artal_taller_op`, caduca al cambiar de día), `A:<ACCION>` (`ACCIONES` por pared:
  BARRA_CORTADA, RETAL_ESTANTE, IMPRIMIR, MEDIDA_DISTINTA, FALTA_MATERIAL, DESHACER, SALIR / ENSAMBLADO, VIDRIO_PUESTO, SIN_VIDRIO,
  HERRAJES_OK, APROBADO, RECHAZADO…), `PZ:<ped4>:<idx>` pieza (idx = posición en `despiecePedido(p).P`; `ped4` = últimos 4 del Nº de
  proyecto), `IT:<ped4>:<cod>` ítem, `R:<ref>` retal. Los botones siguen existiendo (panel `.acc-l`) por si hay ratón. **Toda marca lleva
  firma** `{por, codigo, t}` (`marcar` convierte `true` → `firma()`; las marcas viejas `true` siguen valiendo). Grupos nuevos en
  `orders.taller`: `pz.{cod|idx}` (pieza escaneada en la mesa) y `aviso.{clave}` (`{que, txt, puesto, por, t, atendido?}` → lo ve
  Fabricación). ENSAMBLADO exige todas las piezas escaneadas; un segundo escaneo en 40 s lo fuerza (`forzado:true`). Vidrio templado
  (`AJ.vidrioDirecto`) va directo a obra → «Sin vidrio en taller» (`vid.{cod}.sinVidrio`) no bloquea. **APROBADO** marca `cal` y, vía
  `alAprobar` (módulo, `cambiosItemTodo(o, iid, 'taller')` + `todasLasPartesListas`), deja las partes del ítem listas en el pedido y
  deriva `status` (listo_para_cargar / parcialmente_listo) + `fabListo.taller`: lo que antes marcaba la oficina a mano. **Retal** ≥
  `retalMin` → `S.retalPend` con ref `R-NN`; RETAL_ESTANTE lo escribe en `tallerRegistro` (`tipo:'retal', usado:false`) e imprime la
  etiqueta de película. Etiquetas (`imprimir(tipo, items)` → `#print` + `@page{margin:0}`, Brother QL rollo 62 mm: pieza 62×29,
  retal 62×50, ítem 62×100, tarjeta 86×54; hoja de códigos A4) con **Code 128 B en SVG** (`code128`/`svgCode128`, tabla de 107
  patrones). Impresión silenciosa = Chrome `--kiosk-printing`. `AJ`: `operarios[] {codigo, nombre, clave, email, activo}`, `mensajes`
  (sinTrabajo/esperaVidrio/sinPedido), `autoImprimir`, `vidrioDirecto`, `estanteRetales` (editables en ⚙️ Ajustes). `ped()` obedece
  `tallerDia.activo` si la oficina lo fijó; `?pedido=<id>` abre ese pedido. `verify.mjs` sigue en verde (expone además `code128`,
  `pzIdx`, `opPor`, `etapaTipo`).
- **`punch.html` (raíz)**: iPad de la entrada, una sola función: «☀️ Llegué» / «🌙 Me voy» (cambia solo a salida desde las 13:00), toca
  tu nombre (+ clave si la tiene) → `tallerRegistro {tipo:'llegada'|'salida_dia', puesto:'punch', codigo, nombre, fecha, t}`. Código
  sin `?.`/`??` para Safari viejo; necesita sesión Google (la cuenta de la fábrica) y Firebase v10 (iOS 14 o más: probar en el iPad real).
- **`ops/fabricacion.html`** (admin, mosaico «Fabricación» que SUSTITUYE a Fábrica Interna, Fábrica ARTAL·Taller y Compra Directa en el
  Panel; `fabrica-interna.html` y `compras.html` siguen existiendo como «más opciones»): nivel 1 = contadores (Fábrica ARTAL / externa /
  comprado / listos / sin ruta) + alertas (ruta sin confirmar, avisos del taller con «Atendido», salida vencida) + **Puestos del taller
  de hoy** (selects corte/mesa + pedido activo → `tallerDia/{fecha}`; muestra quién marcó el punch); nivel 2 = lista con pestañas por
  quién fabrica (`clase(o)`: compra directa → comprado; `rutaDePedido` sin confirmar → sinruta); nivel 3 = pedido con la **ruta
  propuesta por reglas** (`ops/fabricacion-reglas.js`, puro: `rutaDeItem`/`rutaDePedido`/`cambiosRuta`; correderas E70/E100/E200/P92,
  P40, paños y fachadas → taller; galandaje/plegable → ALUCUFEL; cortinas/lamas → comprado; ducha/baranda → taller con vidrio de
  proveedor; `vidrioDirecto` si templado), select por ítem y «Confirmar ruta» (escribe `fabricantes.{iid}` + `rutaConfirmada`), avance
  del taller con quién/cuándo, «Mandar al taller hoy», hoja de corte, ficha, etiquetas. Reglas pensadas para pasar a ajustes editables.
- **`ops/fabrica-midia.html`** (solo lectura, roles taller/instalador/ayudante/chofer; el operario se enlaza por `email` en
  `AJ.operarios`): puesto de hoy, pedido activo y su avance, llegada/salida del punch, horas en puesto (entradas/salidas de pared),
  marcas del día. **`ops/mi-espacio.html`** (todos los roles): Mi día (de fábrica o de obra según el rol), Mensajería, Pedir material,
  Academia, Puntos, dotación recibida (`rrhhDotacion` propia) y «Mi empleo · llega en 2027» (tarjetas apagadas, sin inventar nada).
  Enlace «🙋 Mi espacio» en el menú ☰ de Instalación; ambas en `paginas.js`.
- **Reglas** (`firestore.rules`, banco 183/183): `tallerDia` read operativo()||taller(), write oficina(); `tallerRegistro` read
  operativo()||taller(), create taller()||oficina()||obra(), update oficina()||taller(), delete admin; `taller()` en `orders` puede tocar
  `taller, partesFabrica, itemsListosFabrica, status, fabListo`. **Pegar a mano en Firebase Console.** Cuenta de las paredes y del punch:
  un usuario con rol `taller` (p. ej. fabrica@…) con sesión Google en cada Chrome/iPad.
- **Pendiente / por probar con Dylan**: impresión real en la Brother (tamaños de etiqueta), lectura de los Code 128 con el escáner
  real, el iPad viejo con Firebase v10, horas de la semana en Mi día de fábrica (hoy solo el día), reglas de ruta a ajustes editables,
  mosaico «Mi espacio» para el equipo en el Panel de obra. Compras directas siguen naciendo en `compras.html` (convertirlas en pedidos
  normales toca servidor: segundo paso).

## Taller por ÍTEM + etiquetas con QR + escaneo con la cámara en Transportes e Instalación (Dylan 2026-12-30)

Dylan: «el encargado imprime una página con los códigos de barras de las referencias que va a cortar; al terminar de cortar un ítem lo escanea
y aparece listo para ensamblar; el ensamblador tiene su hoja y marca cada ítem que completa; calidad imprime las etiquetas finales que viajan;
el chofer escanea al cargar (se marca cargado solo) y el instalador al descargar valida el material recibido; también etiquetas de las cajas
de accesorios». Compras cerradas: 1 MeLE Quieter 4C sin ventilador para las DOS pantallas, 3 Tera Pro 2D inalámbricos (corte, mesa, inventario
de la fábrica), 1 Brother QL-820NWBc.
- **`taller.html`**: el código del ítem `IT:<ped4>:<cod>` es la marca principal. Grupos nuevos en `orders.taller`: `cor.{cod}` (cortado) y
  `cajas.{n}`. `etapaTipo`: cortado = `cor[cod]` o todas sus barras marcadas o sin cortes. `itemEscaneado(p4, cod)`: en corte → `cor`
  («listo para ensamblar»); en la mesa → `terminarItem` = `ens` + `vid` (sinVidrio si `AJ.vidrioDirecto`) + `her` de una vez («listo para
  calidad»); si ya está terminado solo lo deja elegido. `A:APROBADO` exige `ens`, marca `cal`, llama `alAprobar` e IMPRIME la etiqueta final.
  Acciones: corte `HOJA, BARRA_CORTADA (guía), RETAL_ESTANTE, IMPRIMIR, MEDIDA_DISTINTA, FALTA_MATERIAL, DESHACER, SALIR`; mesa `ENSAMBLADO
  (= ítem terminado), APROBADO, RECHAZADO, ETIQUETA, CAJA, HOJA, FALTA_MATERIAL, DESHACER, SALIR` (VIDRIO_PUESTO/HERRAJES_OK/SIN_VIDRIO siguen
  aceptados). `AJ.escaneoPiezas` (apagado) vuelve a exigir las piezas `PZ:` antes de terminar. **Hoja de códigos del pedido**
  (`hojaPedidoHTML`, `imprimir('hojaPedido',[p])`: A4, un código por ítem; botón en las dos paredes y en Oficina → «Códigos y etiquetas»).
  **Etiqueta final** 62×100 con QR (`qrcode-generator` por CDN, `qrSVG`; sin librería devuelve '') = `ops/escanear.html?s=IT|<orderId>|<iid>|<cod>`
  + Code 128 `IT:<ped4>:<cod>`. **Caja de accesorios** (`cajaDeTipos` = herrajes del despiece sin felpa/escuadras; `crearCaja` en la mesa = una
  por ítem, `crearCajaPedido` en Oficina = todo el pedido; etiqueta `etqCajaHTML` con QR `CJ|<orderId>|<n>` + `CJ:<ped4>:<n>`; escanearla en
  la pared muestra el contenido). **Una PC, dos pantallas**: `parsearCodigo` quita el prefijo del escáner («C:» corte, «M:» mesa, configurado
  en el propio escáner) y, si el código es de la otra pared, lo reenvía por `BroadcastChannel('artal-taller')`; la sesión del operario va en
  `artal_taller_op_<pared>` (`cargarOp` en `ir()`). Pared de corte: lista de ítems (por cortar / cortado) sobre la guía de barras; mesa: pasos
  Cortado → Terminado en la mesa → Calidad, con vidrio y herrajes a la vista mientras no está terminado. `fabricacion.html` `avanceTaller`
  cuenta `cor` y `her` («cortados n de m», «terminados n de m · para calidad»). `verify.mjs` (`TALLER OK`): prefijo, `cor` = etapa 1 con firma,
  hoja, etiqueta final, QR vacío en sandbox, caja.
- **`ops/escaner.js`**: `parsearEtiqueta(txt)` (URL del QR, `IT|…`/`CJ|…`, `IT:`/`CJ:` cortos, prefijo C:/M:), `buscarPedido(lista, et)` (por
  orderId o por `ped4De`), `iidDeCod(o, cod)`, `abrirEscaner({titulo, ayuda, onCodigo, onCerrar})` (pantalla completa: `BarcodeDetector` si
  existe, si no ZXing 0.18.6 por unpkg; casilla manual para teclear o para un escáner en modo teclado; `api.mensaje/cuerpo/cerrar`),
  `botonEscaner(texto, fn)` (flotante `.esc-fab`, encima del ✉️ de Mensajería). **`ops/escanear.html`** = destino del QR leído con una cámara
  cualquiera: chofer → `chofer.html?s=`, instalador/ayudante → `instalacion.html?s=`, otros eligen (en `paginas.js`).
- **Transportes**: botón «📷 Escanear para cargar» (`alEscanearChofer`): ítem → `itemStatus.{iid} = {estado:'cargado', escaneado:true, por,
  fecha}`; la pantalla del escáner lista los ítems del pedido y «🚚 Salir en ruta» abre `marcarEnRuta(id)` (con todos a bordo vibra); caja →
  `cajasCargadas.{n}` y muestra el contenido; `cargadosHTML` en la tarjeta («📷 Cargados por escaneo: 3 de 5 · faltan …»). **Instalación**:
  botón «📷 Escanear material» (`alEscanearInst`): los ítems leídos se apuntan por pedido (`escRecep`) y «✅ Material recibido · n de m» hace
  UNA `marcarEntregado` con las partes de esos ítems (`desde:'instalacion-escaneo'`, sin firma: la firma es la cuenta que escanea) +
  movimiento; caja → `cajasRecibidas.{n}` + contenido. `?s=` en la URL abre el escáner con esa etiqueta. Reglas sin cambios (`obra()` ya
  escribe `itemStatus`, `cajas*`; `taller()` escribe `taller`). Probado en navegador con `?demo=1` (corte, prefijo cruzado, mesa, aprobado con
  QR, caja, rechazo) y el escáner en 375 px (sin cámara → casilla manual); Transportes e Instalación reales requieren sesión: los verá Dylan.
- **Pendiente**: inventario de la fábrica con escáner (crear ítem → etiqueta única → escanear para Tomar / Agregar stock); configurar
  prefijo/sufijo en los Tera Pro al recibirlos; probar la Brother real y el QR con la cámara del teléfono.

## Compras directas en Transportes + Fabricación v2 (Dylan 2026-12-29, maqueta validada «Construye así»)

Dylan: «¿por qué ya no puedo registrar en Compras directas? … Comprado hecho no debería estar dentro de Fabricación sino en Transportes: ahí
se gestionan los pedidos hechos y ahí mismo se verifica el transporte» + «mejora significativamente la estética y practicidad de Fabricación y
Transportes». Maqueta: tableros 8–10 del lienzo de la fábrica (https://claude.ai/artifact/8d59zjt3Ay3d5TygG9jsXV).
- **`ops/compra-form.js`** (nuevo): el formulario de compra directa sacado ENTERO de `compras.html` como módulo. `montarCompraForm({ root, db,
  storage, usuario, getCompra, alGuardar })` pinta el formulario (mismos ids `c-*` y mismos campos en `orders`: `docType COMPRA_DIRECTA`,
  `status`, `envio`, `instalacion/sinInstalacion/trabajoId`, `pedidoVinculado*`, `repartos`, `compraPdfs`…) y deja en `window` las
  funciones de los `onclick` (`onClienteSel`, `registrarCompra`, `editarCompra`, `cambiarEstadoCompra(id, nuevo, alCancelar)`,
  `eliminarCompra`…). Exporta `compraArchivosDe`, `lblEstado`, `PROVEEDORES_SEED`, `FORM_CSS`. **Estado por defecto = «📦 Ya se puede buscar»
  (listo_para_cargar)**; «⏳ El proveedor avisa» = pendiente_proveedor. Layout en rejilla de 3 columnas con chips para «¿Qué es esta compra?»
  y «¿Cómo llega?». `compras.html` queda como acceso directo (aviso arriba + el mismo módulo + su lista con filtros).
- **`ops/chofer.html` (Transportes)**: pestañas píldora con conteo `🛒 Compras · N` (SOLO oficina: admin o quien entra sin rol de obra,
  `esOficina`) · `📍 Para buscar · N` (pestaña propia: compras + material del equipo por PARADA, antes era una sección de En espera) ·
  `En espera · N` (solo pedidos de fábrica) · `🚚 En ruta · N` · `✓ Entregado`. `#veh-chip`: «🚗 Hilux · te toca a ti · N pedidos con tu
  vehículo» (`vehiculoDeEmail`). Pestaña Compras = `#compras-panel` con el formulario (`montarCompraForm`) y `renderCompras()`: por recoger
  agrupadas por parada (`paradasParaBuscar`, botón «En ruta con las N»), esperando al proveedor (`compraPendienteHTML` con «📦 Ya se puede
  buscar»), en ruta y entregadas en los últimos 30 días («ver todas»), buscador `#compras-busq`; cada compra usa la MISMA tarjeta del chofer
  (`orderCardHTML`: En ruta / Entregado / recepción con firma) + `compraEditHTML` (adjuntos, ✏ Editar, 🗑 Eliminar, select de estado).
  `#compras` en la URL abre la pestaña (Fabricación enlaza así). **Trampa**: una compra puede pintarse en `#orders-list` y en `#compras-list`
  con los mismos ids `recepcion-/firma-` → `setTab` vacía la lista que no se ve. Tarjeta: `En ruta` amarillo + `Entregado` verde de
  contorno a media anchura cada uno, «No está listo» en su fila. `hayFormularioAbierto` mira las dos listas. El botón provisional
  «Registrar una compra directa» (c5ea193) se quitó.
- **`ops/fabricacion.html` v2**: el snapshot EXCLUYE `COMPRA_DIRECTA`; `clase()` = taller | externa | sinruta (sin «comprado»); barra de botones
  (Paredes, Punch, Códigos, Ajustes, «Compras → Transportes», ALUCUFEL); «Hoy en el taller» en UNA línea (corte / mesa con el punch, pedido
  activo) con «Cambiar» que despliega los selects (`editDia`); 4 KPIs; alertas con borde de color y botón; lista como tabla con pestañas con
  conteo + buscador (`busq`) y barra de avance de 5 etapas (`avanceTaller(o).frac`: corte = media si hay barras, llena si hay ensamble;
  ensamble/vidrio/herrajes/calidad = marcados ÷ ítems del taller); pedido abierto con las 5 etapas como fichas (`.et.cur/.done`), ruta por
  ítem (un ítem con ruta «comprado» enlaza «registrar la compra →» a Transportes), avisos, acciones. `fabOpciones` conserva «Comprado hecho»
  como ruta de un ítem del cuaderno (no crea compra: se registra en Transportes).
- **Dos fallos del primer uso real (Dylan 2026-12-29, compra de Suplax para «Artal Dominicana — Oficina sucursal Sdgo»)**: (1) la obra
  escrita a mano no volvía a aparecer: las obras conocidas SIN pedido solo salían con «Ver todas las obras» → ahora el grupo «Otras obras de
  este cliente (oficina, almacén, sin pedido)» sale siempre y detrás del botón quedan solo los pedidos completados; (2) «Quién lo lleva»
  solo decía «la oficina decide»: `iniciarVehiculos` guardaba UN solo `onChange` (el de la página) y el formulario, que se suscribía
  después, nunca recibía la lista de `equipo` → `ops/vehiculos.js` lleva ahora una lista de suscriptores (`subs`/`avisar`) y el
  formulario repinta el selector de envío al llegar vehículos y personas mientras nadie lo haya tocado (`envioTocado`); la suscripción
  va al FINAL de `montarCompraForm` (el callback puede dispararse en el acto: TDZ real de `pintarEnvio`). Guías de la Academia
  actualizadas ese día: `guia-transportes` (curso «Transportes y compras», lección 01 reescrita, lección nueva `guia-transportes-05`
  «Compras (oficina)»), `guia-compras` (remite a Transportes) y `guia-fabrica` (curso «Fabricación…», lección nueva `guia-fabrica-05`).
- **«Dónde se entrega» (Dylan 2026-12-29, «quiero poder registrar ubicación y entrar link de Google Maps»)**: el formulario tiene
  «Dónde se entrega (dirección)» y «Enlace de Google Maps o coordenadas» → `orders.direccion` / `orders.gps` (los MISMOS campos que los
  trabajos: `instalacionAlListo` ya los copia al trabajo que crea). `gpsOk` acepta enlace https (o pegado sin https: `gpsNorm` lo
  antepone) o coordenadas «19.4512, -70.6975», con pista en vivo; al elegir una obra vinculada a un pedido se prellenan desde él. En
  Transportes `ubicacionHTML(o)` pinta la dirección y los botones «📍 Abrir en Maps» / «🚗 Waze» en la tarjeta (compra y pedido).
- Probado con Firestore simulado por import map (arnés `ops/_pr/*` + `_prueba-tr/fab.html`, borrados): Fabricación (guardar puestos,
  buscador, atender aviso, confirmar ruta con lamas → comprado), Transportes oficina (pestañas y conteos, chip, registrar compra → doc
  correcto, pendiente → listo, editar/cancelar, En ruta con el modal del viaje, cambio de pestaña sin duplicados) y chofer a 375 px (sin
  Compras, Para buscar por parada, dos botones). Las páginas reales exigen sesión: las verá Dylan.

## Perfilería y accesorios — resumen para cotizar al proveedor (2026-11-01, primer paso de la fábrica propia)

Dylan: la fábrica interna propia arranca a inicios de 2027 y ALUCUFEL pasa a secundario; el módulo de producción (barras,
accesorios, medidas de vidrio, hoja de corte al validar la ficha) se construirá APARTE sin alterar el flujo actual. Lo primero,
pedido «de momento»: un botón en el cuaderno que descargue la lista resumida de perfilería y accesorios para pedir cotización al
proveedor de perfiles. Botón lateral **«🧱 Perfilería y accesorios»** (`abrirPerfileria`, script clásico, bloque "PERFILERÍA Y
ACCESORIOS" antes de `generateSummary`): respeta la selección ☑ (`idsOperacion`) y `validateAllCards`; abre un modal con el texto
(`perfileriaTexto`), «📋 Copiar texto» y «⬇ Descargar PDF» (`perfileriaPDF`: jsPDF solo texto, buscable, A4 paginado; sustituye
«→» por «->» porque la fuente estándar no lo tiene). `calcPerfileria(ids)` → `{items, perfiles (por serie+rol: mm, ml, piezas,
barras), series, vidrios, accesorios}`; `perfElemento(st)` calcula UN elemento con **geometría** (marco = 2A+2H; hojas = n ×
perímetro con el ancho repartido A/n; montante OB con 2 hojas; semi-fijo con `semifijo_ancho`; galandaje: riel = 2 × anchoMarco,
tubos `gal_tubo`; paño fijo: marco + divisiones "T" + junquillos, vidrio real con `calcVidrioPanoFijo`; paños adosados; plegable
por `PLEG_ESQUEMAS`; puerta flotante = vidrio + kit botella) y `perfFachadaGrid(st)` recorre columnas/filas/fajas con mini-states
(`celdaMini`: cor*/gal*/puerta/ventana/osci/proy/pleg/pflot/pf/mc; louvers/vacio/fus sin perfilería) + tubos de la grilla (serie
«Tubo 100 x 45»). `perfSerie`: `tipo_aluminio` / `alu` / fijación del paño fijo / P40 ventana o puerta. Barras = ml × 1.10 ÷ 6.40 m
(`PERF_BARRA_MM`, `PERF_DESPERDICIO`), redondeo arriba por serie y rol. Vidrios: medida de HOJA con nota «descuento por definir»
salvo Paño Fijo (descuento real). Accesorios GENÉRICOS (rodamientos 2/hoja, bisagras 2 ventana / 3 puerta (3 si H > 1500),
manija, kit OB, compases, pestillos, cerradura, escuadras 4 marco + 4 hoja, felpa 2 × perímetro, mosquitera marco + tela m²,
carros/bisagras de galandaje y plegable). Ducha, baranda, lamas, cortinas, mosquiteras y CAD quedan «no incluido». Todo lo que
es supuesto está en `PERF_SUPUESTOS` y se imprime al final. **Pendiente (preguntas enviadas al usuario el 2026-11-01)**: series y
referencias reales de perfil por rol, largo de barra y desperdicio, descuentos de vidrio por serie/tipo, solapes de hojas,
referencias de accesorios por serie, formato que pide el proveedor, y el diseño del módulo de producción (hoja de corte).
`verify.mjs`: `perfElemento` para los 30 tipos + una fachada compuesta (`PERFILERIA OK: 31`).
**Nº de proyecto para proveedores (2026-11-03, regla de Dylan: los proveedores nunca ven el cliente)**: el modal tiene
«Proveedor» (default Euroamerica, recordado en `localStorage.artal_perf_proveedor`), «Nº de proyecto» y «Ocultar nombre del
proyecto y ubicación» (marcado por defecto). `perfileriaTexto(res, {id, proveedor, ocultar})` arma la versión PARA EL PROVEEDOR:
«PEDIDO DE PERFILERÍA Y ACCESORIOS — Euroamerica / Nº DE PROYECTO: PRY-2026-003», nunca cliente ni teléfono (sin opts sigue la
versión interna). El número (formato `PRY_RE` = PRY-AAAA-NNN) se guarda con el proyecto en `header.idProveedor`
(`idProyectoProveedor`, getAppJSON/restoreData; Hoja en blanco y "Nuevo proyecto de este cliente" lo vacían: cada villa lleva el
suyo). `siguienteIdProveedor()` = máximo entre `PRY_RESERVADOS[año]` (números asignados fuera del cuaderno; 2026 → 2) y los
`idProveedor` de los proyectos guardados, + 1; `idProveedorUsadoPorOtro` avisa si el número ya lo tiene otro proyecto. Al copiar o
descargar valida el formato y lo guarda. PDF «Pedido <Proveedor> <ID>.pdf» con membrete (logo `.brand-logo` + filete azul).
**El registro ID → cliente NO va en el repo (es público)**: vive en la memoria local `artal-registro-ids-proyecto`.
**ID visible en todo el sistema interno (mismo día, Dylan: «en Historial y las rutas internas se mantienen cliente y proyecto, pero
con el ID visible para hacer siempre la relación»)**: línea `#header-idproy` bajo las fechas del encabezado («Nº proyecto:
PRY-2026-003 · cambiar», `editarIdProyecto` con `prompt` + formato + aviso de duplicado; también sale en la hoja impresa, sin el
«cambiar»), número junto al nombre en las listas de proyectos (`idProyDe`: «Abrir proyecto», «Abrir otro proyecto de este cliente» y
las del duplicado), ficha `?orderId=` («Nº proyecto: …» en `#ro-header`) y **`orders.idProyecto`** en cada pedido nuevo y en
«Actualizar el original». Asignación automática con `asegurarIdProyecto()` al GUARDAR (`finalizarGuardadoProyecto`) y al ENVIAR
(`enviarOrden`); un proyecto nunca guardado no consume número. Mostrarlo en Historial, Instalación, Fábrica, etc. es del área sistema.
**Preasignados sin nombres en el código** (repo público): `PRY_PREASIGNADOS` = huella FNV-1a (`pryHuella`) de
`normNombreKey(cliente)|normNombreKey(obra)` → ID; `idPreasignado` se consulta al restaurar, al guardar/enviar (`asegurarIdProyecto`),
en el modal de perfilería y en las listas. Hoy: Sienna Villa C-3 → PRY-2026-001 y D-2 → PRY-2026-002 (nombres solo en la memoria
local). Para preasignar otro: calcular la huella en el navegador con `pryHuella('cliente','obra')`, agregarla y subir `PRY_RESERVADOS`.
Varias huellas pueden llevar el MISMO número (la misma villa guardada con otro nombre; 2026-11-03 una segunda huella
apunta al 001); `idProveedorUsadoPorOtro` no avisa de repetido cuando el número viene de la huella.

## PDF / Impresión

- **El PDF de una obra grande tardaba 3,5 min y se caía la pestaña (Dylan 2026-12-10, probado por él EN LA MAC con Chrome: «se abre
  la página pdf pero no se descarga»; reproducido aquí con las 9 villas reales, 27 hojas: 8 s por hoja, la pestaña del navegador se
  cerró antes de terminar)**. Causa: html2canvas CLONA EL DOCUMENTO ENTERO en cada llamada, y en `printing-sheets` el documento
  sigue teniendo las 86 tarjetas ocultas de `#main-canvas`, el menú y las otras 26 hojas. Arreglo: `ignoreElements` en la llamada
  (todo lo que no sea la hoja en curso: `#sidebar`, `#main-canvas`, `#fachada-editor`, toasts, `#pdf-listo`, `#pdf-prog`, las otras
  `.print-sheet`) → **13 s en total (0,5 s por hoja), 3,6 MB, sin errores**. Mientras genera, `pdfProgreso(i, n, t0)` muestra arriba
  el aviso fijo `#pdf-prog` («Generando PDF… hoja 5 de 27 · ≈ 40 s», barra amarilla) porque el menú con el botón está oculto en
  `printing-sheets`; se quita en el `finally`. Resolución: ≤ 12 hojas escala 2 / 0.9, más hojas 1.6 / 0.86. Lección: medir el
  tiempo de html2canvas con el DOM real de una obra grande, no con una tarjeta; y `document.hidden` no era el motivo (la pestaña
  estaba al frente).
- **Blindaje de la exportación (Dylan 2026-12-11: «aún no se descarga el PDF de las 9 villas, se queda frizado en la página… 3
  minutos»; con el código del 16:52 el mismo proyecto tarda 12 s, así que lo más probable es que corriera la versión de las 16:16,
  cuya fase de preparación no mostraba nada → comprobar el sello «Versión» del menú lateral antes de buscar otra causa)**. Tres
  defensas en `index.html`: (1) TODA la preparación (armar hojas, reemplazar campos, rasterizar los 86 dibujos, componer fotos) va
  dentro del `try/finally` de `exportPDF` (`blankedPlaceholders`/`fieldReplacements`/`drawingReplacements`/`notasVacias` se declaran
  antes del `try`): un error en esa fase antes dejaba la página en `printing-sheets` con el botón bloqueado para siempre (pantalla
  «congelada»); ahora sale el alert y la pantalla vuelve. (2) `pdfProgreso(i, n, t0, txt)` también en la preparación: «Preparando el
  PDF… armando las hojas» y «… dibujo k de N». (3) `saveProgress` no hace nada mientras `body.printing-sheets` (el DOM es el del PDF:
  orden por casa, campos reemplazados → daba un «cambio real» falso que subía a la nube), y `mergeCloudProject` del proyecto abierto
  se reintenta a los 6 s mientras se genera (un `restoreData` a mitad rompía la exportación; en la captura de Dylan llegaban
  actualizaciones de la nube cada ~26 s). Probado en navegador con las 9 villas: 27 hojas en 12,5 s con una llegada de la nube y un
  tick de autosave a los 2 s (0 restauraciones durante, firma intacta, la versión se aplica al terminar) y con un error forzado en
  la preparación (alert + pantalla normal).
- **Entrega del PDF: barra «📄 PDF listo» y nada de `pdf.save()` (Dylan 2026-12-10: «al generar el PDF se abre la página pero no se
  descarga; en el caso de las 9 villas ¿es porque pesa mucho o hay un fallo?»)**. Las dos cosas: en iPadOS `pdf.save()` abre el PDF
  en una pestaña y no lo guarda, y la obra de 9 villas (28 hojas a escala 2, calidad 0.9) pasaba de 20 MB y agotaba la memoria de
  Safari. Ahora `exportPDF` escribe el progreso en el botón («Generando PDF… hoja 5 / 28»), usa resolución según el tamaño (≤ 8
  hojas: escala 2 / 0.9; 9–20: 1.6 / 0.86; > 20: 1.4 / 0.82), libera cada lienzo (`canvas.width = 0`) y termina con
  **`entregarPdf(pdf, nombre, {paginas})`** (función APARTE: el guardrail prohíbe `createObjectURL` dentro de `exportPDF`): arma el
  blob y una barra fija `#pdf-listo` (nombre, páginas, MB). En iPhone/iPad (`esIOS()`: UA iPad/iPhone, o Mac con pantalla táctil =
  iPadOS «de escritorio») NO abre nada solo: botón «📥 Guardar / compartir» → `navigator.share({files})` (hoja nativa: Archivos,
  AirDrop, WhatsApp; exige un toque de la persona, por eso no puede dispararse al terminar la generación) y «Abrir»; la barra sigue
  tras compartir por si cancela. En computadora descarga directo con `<a download>` del blob y la barra ofrece «Volver a descargar».
  Probado con jsPDF/html2canvas sustituidos y el click del enlace interceptado (sin descarga real): Mac → 1 click con `download`;
  iPad simulado → 0 clicks, `navigator.share` con el archivo. **Pendiente de ver en el iPad real de Dylan.**
- **«🙈 PDF sin nombre ni teléfono del cliente» (Dylan 2026-12-10: «para cuando quiero enviar a alguien que no quiero que vea nombre
  y número de teléfono»)**: casilla `#pdf-anon` bajo las salidas del menú lateral (`.sb-anon`, en memoria, no se guarda). Con ella
  marcada, `exportPDF` pone `body.pdf-anon` durante la captura y el reemplazo del campo `#header-cliente` por `<span>` escribe
  «Cliente reservado» en vez del nombre; `buildPdfTitle` omite el cliente del nombre del archivo y `printCasaMeta.cli` queda vacío
  (la cabecera de cada casa no lo imprime). El teléfono ya nunca sale en el PDF (`.hf-telefono` oculto en `printing-sheets`).
  `pdfSinCliente()` es la única lectura de la casilla. Probado con jsPDF y html2canvas sustituidos (sin descarga): la captura dice
  «Cliente reservado», sin teléfono, archivo «Villa prueba presupuesto.pdf»; sin la casilla todo igual que antes.
- `exportPDF()` → `buildPrintSheets()` reorganiza el DOM en **hojas de 4 ítems (2×2)** dentro de
  `#print-area`: encabezado solo en la hoja 1, firmas al fondo de la última. La fachada
  panorámica del CAD ocupa fila completa (cuenta como 2 slots).
- **Auditoría de impresión 2026-10-29 (usuario: "varias personas me dicen que al imprimir hay datos que no se ven
  claro")**. Simulación real: réplica de `exportPDF` con `pdf.output('arraybuffer')` enviada por POST a un receptor
  local (`scratchpad/receiver.js`, puerto 8766 — NUNCA `pdf.save()`), páginas rasterizadas con PyMuPDF a 85/300 dpi.
  Fallos encontrados y corregidos, todos en `index.html`:
  1. **Texto de los dibujos en Times**: los `<text>` SVG pedían `font-family="Arimo"` y, al rasterizar el SVG como
     `<img>` (fuera del DOM), la web font no existe → serif. Ahora todos llevan `Arimo, Helvetica, Arial, sans-serif`
     (Arimo es métricamente igual a Arial) y la rasterización inyecta `<style>text{font-family:…}</style>`.
  2. **Dibujos chicos y borrosos, cotas de planta ilegibles, cota de alto cortada en hojas de 1 ítem**: el SVG tiene
     `width="100%"` → como `<img>` medía 300×150 y se rasterizaba en un lienzo 2:1 (márgenes vacíos, poca resolución,
     recorte por la derecha). Ahora se recorta el `viewBox` al contenido real (`getBBox` + 5), se fijan `width/height` =
     viewBox × K (≈1000 px en el lado mayor) y se quita `vector-effect: non-scaling-stroke` (en la imagen grande las
     líneas quedaban en hilos de 1 px). `.drawing-area` en 2×2 pasa de 34 a **46 mm**.
  3. **Columna que se ensanchaba y recortaba el dibujo vecino**: los `<span>` que reemplazan a los `<input>` llevaban
     `width` fijo en px medido en la hoja INICIAL (p. ej. 2 ítems agrandados) y al cambiar de hoja hacían crecer su
     columna (`1fr` = minmax(auto,1fr)). Ahora el reemplazo se hace DESPUÉS de paginar, con `max-width:100%` (textarea
     `width:100%`), y la grilla usa `minmax(0,1fr)`.
  4. **Contenido cortado al pie** (4 por hoja era fijo y `imgH = min(pageH, …)` recorta a 297 mm): `reflowPrintSheets()`
     es ahora un **empaquetador por altura medida** que reconstruye las hojas: en cada una prueba 4 → 3 → 2 → 1
     tarjetas midiendo `scrollHeight` contra 297 mm; con 2 intenta primero apiladas y agrandadas (`two-item`, 88 mm),
     luego lado a lado con dibujo de 70 mm (`one-row`), luego normal; con 1, agrandada (`single-item`, 140 mm) y si no
     cabe **compacta** (`.compact`, 90 mm, 86 % de ancho); si ni así cabe con las firmas, las firmas van a una hoja
     propia. Marca `.last` antes de medir (las notas del proyecto y las firmas se miden con la última hoja). Nunca
     "4 → 1 por achicar" (la primera versión colapsaba la hoja 1 a un solo ítem). Filas desde arriba
     (`align-content: start`, sin `min-height: 200mm`).
  5. **Recuadro gris de notas vacías**: un `<textarea>` vacío lo dibuja html2canvas como caja punteada → se oculta
     durante la captura (`notasVacias`).
  Orden en `exportPDF`: placeholders → notas vacías → fuentes listas → `reflowPrintSheets` → reemplazo de campos →
  `reflowPrintSheets` otra vez → rasterizar SVG (mide la caja definitiva) → captura. Verificado con 10 ítems de todos los
  tipos (hojas 2/4/3/1), 1 ítem (compacta) y 2 ítems (`one-row`); cotas de planta legibles a 300 dpi. La ficha
  `?orderId=` de ALUCUFEL usa el mismo `exportPDF` (botón "Imprimir / PDF" de `order-preview.js`), así que hereda todo.
- **El PDF se genera por código (jsPDF + html2canvas, CDN), NO con `window.print()`.** Motivo:
  Safari (Mac e iPad) agrega siempre su propio pie de página (URL, fecha, número de página) al
  imprimir una web, y **no hay forma de desactivarlo** desde CSS ni JS — es una limitación de
  Safari, no un bug del código. `exportPDF()` arma las hojas con `buildPrintSheets()`, captura
  cada `.print-sheet` con `html2canvas` (`scale:2`), arma un PDF con `jsPDF` (una imagen JPEG
  por página, `calidad 0.9` — **JPEG, no PNG**: con PNG una sola página con degradados de
  vidrio pesaba ~15-50MB) y dispara la descarga con `pdf.save()`. Trade-off aceptado: el texto
  del PDF ya no es seleccionable/buscable (es una imagen), a cambio de que se ve idéntico en
  cualquier navegador y sin pie de página.
- Las reglas CSS que dan forma al PDF (tamaño de tarjetas, grid 2×2, etc.) están bajo el
  selector **`body.printing-sheets`** (sin `@media print`): tienen que aplicar en pantalla
  normal para que `html2canvas` las capture bien, no solo durante una impresión real. Solo
  `@page { margin: 0 }` sigue dentro de `@media print` (por si alguna vez se usa
  `window.print()` de respaldo).
- **Teardown** restaura el DOM original (mismo orden) después de generar el PDF (bloque
  `try/finally` en `exportPDF()`). Antes de generar se regeneran todos los resúmenes y se
  fuerza la vista de resumen (`.show-on-lock`) para que el PDF nunca muestre los menús.
- El logo va **incrustado en `index.html` como `data:image/png;base64,...`**, no como
  `<img src="logo.png">`: si se carga como archivo aparte (sobre todo abriendo la app por
  doble clic, protocolo `file://`), el canvas de `html2canvas` queda "contaminado" y el
  navegador bloquea `canvas.toDataURL()` con `SecurityError: Tainted canvases may not be
  exported`. `logo.png` se mantiene en la carpeta solo como archivo fuente por si hay que
  regenerar el base64 (con `base64 -i logo.png`), pero el HTML ya no lo referencia.
- **html2canvas + `<input>` con `placeholder`: bug conocido.** Si un input tiene atributo
  `placeholder` Y valor a la vez, html2canvas dibuja ambos textos superpuestos (se ve como
  texto cortado/recortado arriba del campo) — sin importar el margen/line-height que se le
  ponga, porque el problema es de renderizado de html2canvas, no de CSS. `exportPDF()` quita
  el atributo `placeholder` de **todos** los inputs dentro de `#print-area` antes de capturar
  (tengan o no valor) y lo restaura en el `finally`. Si se agrega un input nuevo con
  `placeholder` a una tarjeta, no hace falta tocar nada — ya lo cubre el `querySelectorAll`.
- **html2canvas + fuente web (Arimo) todavía cargando: otro bug de texto recortado/desplazado.**
  Si `html2canvas` captura antes de que Arimo (Google Fonts) termine de cargar, dibuja con la
  fuente de reemplazo del navegador — que tiene métricas (alto de línea, ascendente/descendente)
  distintas — dentro de cajas ya calculadas para Arimo, y el texto sale cortado o corrido
  (reproducido en el encabezado del proyecto). `exportPDF()` hace `await document.fonts.ready`
  antes de capturar cada hoja (no agrega demora si las fuentes ya cargaron).
- **Nunca usar `requestAnimationFrame` dentro de `exportPDF()`** (se probó y se revirtió): en una
  pestaña sin foco/en segundo plano el navegador puede no dispararlo nunca, colgando la
  generación del PDF para siempre (botón atascado en "Generando PDF…"). El único espera-a-que-
  se-asiente-el-layout seguro acá es un `setTimeout` plano (150ms). Por el mismo motivo, esperar
  a que cargue una imagen con `img.decode()` tampoco es seguro: para un SVG con `width="100%"`
  (sin tamaño intrínseco absoluto, como los de esta app) `decode()` puede quedarse colgado para
  siempre en vez de resolver o rechazar — usar `onload`/`onerror` con un `Promise.race` contra un
  timeout si hace falta esperar una imagen.
- **html2canvas no usa el renderizado nativo del navegador para `<input>`/`<textarea>`** — los
  vuelve a dibujar él mismo con su propio motor de texto, y ese motor falla de dos formas: en
  `<textarea>` no hace salto de línea (una nota larga sale como una sola línea cortada a la
  mitad de la oración); en `<input>` el texto sale desplazado/recortado verticalmente (se vio en
  el encabezado del proyecto: "CLIENTE"/"COLOR·ACABADO" etc. con la parte de arriba de las
  letras del VALOR cortada, mientras las etiquetas — que no son inputs — se veían bien). Ninguna
  de las dos se arregla con CSS (ni `height:auto`, ni `overflow:visible`, ni forzar alto por JS
  vía `scrollHeight`) porque el problema es del renderizado de html2canvas, no del layout real.
  `exportPDF()` reemplaza **todo campo con texto** dentro de `#print-area` (`input[type="text"]`
  y `textarea`), solo durante la captura, por un `<span>`/`<div>` con el mismo valor (que sí se
  dibuja con el texto normal del navegador, sin el motor propio de html2canvas) — oculta el
  campo real (`display:none`, nunca lo destruye) y lo restaura en el `finally`, **antes** de
  `teardownPrintSheets()` (si no, el reemplazo viajaría de vuelta a la tarjeta real y quedaría un
  texto duplicado visible en la edición normal).
- **`exportPDF()` catch: mostrar `e.message` a secas puede imprimir literalmente "undefined".**
  Errores de `html2canvas` (ej. una imagen que falla por CORS) no siempre son un `Error` de JS
  normal y pueden no tener `.message` — el catch ahora hace `console.error(e)` (para poder
  diagnosticar el error real) y arma el mensaje del `alert` con fallbacks (`e.message || e.name
  || e` como string || "error desconocido").
- **Encabezado del proyecto** (`.project-header`): grid de 2 filas por `grid-template-areas`
  (fila 1 = datos cortos: cliente/material/color/fecha; fila 2 = datos largos: nombre del
  proyecto/ubicación, que necesitan más ancho). El logo abarca ambas filas
  (`grid-area: logo`). Mismo esquema en pantalla y en `body.printing-sheets` (solo cambian
  gaps/alineación). El campo `header-ubicacion` se guarda/restaura igual que los demás en
  `getAppJSON`/`restoreData`/`resetNotebook`.
- **Hoja con un solo ítem**: `buildPrintSheets()` le agrega la clase `single-item` al
  `.sheet-grid` cuando el grupo tiene 1 sola tarjeta (no panorámica), para que se agrande y
  centre en la página en vez de quedar chica y pegada a la esquina.
- **Dibujos deformados en el PDF al capturar con `html2canvas`** (capas — vidrio, marco
  extruido, líneas de apertura — visiblemente desalineadas entre sí, no solo en correderas/
  galandajes: se vio igual en ventanas, puertas, y paño fijo adosado). Reportado por el usuario,
  confirmado extrayendo el JPEG embebido de PDFs reales (la vista previa de baja resolución no
  alcanza para verlo) — **nunca se pudo reproducir en Chrome/Puppeteer**, parece específico de
  Safari (el dispositivo real del usuario). Se descartaron con evidencia dos causas que NO son
  responsables: las líneas de medida técnica (`dimLineH`/`dimLineV`, A/B test visual idéntico) y
  el paño fijo (ese commit no toca nada de correderas).
  **Arreglo actual** (en `exportPDF()`): reemplazar cada `<svg>` de `.drawing-area` por una
  imagen antes de capturar — pero el SVG como `<img src="data:image/svg+xml,...">` directo NO
  alcanza (`html2canvas` lo captura en blanco); hace falta rasterizarlo A UN PNG real primero
  (vía un `<canvas>` intermedio, `ctx.drawImage(imgConSvg,...)` + `canvas.toDataURL('image/png')`)
  y usar ESE PNG. Probado en correderas, galandajes, ventanas (con y sin paño fijo), puertas,
  baranda y vidrio de ducha — todos correctos en las pruebas locales.
  **Nota importante sobre una falsa alarma en el camino**: en una ronda de prueba, el usuario
  reportó "aparecen ítems que no tienen nada que ver con mi proyecto" — parecía un bug nuevo y
  grave, pero **resultó ser contaminación de archivos**: al llamar a `exportPDF()` real (no la
  réplica manual de bytes) durante las pruebas en este mismo Mac del usuario, se dispararon
  descargas reales a su Desktop/Downloads, mezclándose con sus PDFs reales. Se identificaron y
  borraron 2 archivos así (`...presupuesto.pdf`, `...presupuesto 20.09.10.pdf` — el sufijo
  "presupuesto" los delataba: el proyecto real del usuario siempre está en modo Fabricación). Por
  esto, **NUNCA llamar a `exportPDF()` real durante pruebas en la máquina del usuario** — usar
  solo la réplica manual (`pdf.output('arraybuffer')` sin `.save()`) para extraer bytes sin
  disparar una descarga real.
  Errores de implementación encontrados en el camino (evitar si se retoma esto):
  `requestAnimationFrame` en cualquier punto de `exportPDF()` puede no dispararse nunca en una
  pestaña sin foco, colgando la generación para siempre; `img.decode()` puede colgarse para
  siempre con un SVG de `width="100%"` (usar `onload`/`onerror` + `Promise.race` con timeout);
  un Blob URL (`URL.createObjectURL`) para la imagen intermedia también sale en blanco con
  `html2canvas` (usar `data:image/svg+xml;charset=utf-8,` + `encodeURIComponent` en su lugar).
  También se probó (y se descartó) subir el alto del `.drawing-area` de corredera/galandaje
  (clase `plan-view-card`, 44mm en vez de 34mm) — no era la causa real, no hizo falta.
  **Confirmado por el usuario en su dispositivo real (Safari)**: "PROBE Y FUNCIONA" — la
  deformación de capas ya no ocurre.
  **Segundo problema encontrado tras el arreglo anterior: el dibujo salía estirado** (proporción
  incorrecta, no ya "descompuesto" sino deformado como imagen). Causa: el `<img>` de reemplazo
  usaba `width:100%; height:100%; object-fit:contain` para encajar en `.drawing-area` —
  `html2canvas` **no respeta `object-fit` de forma confiable** (otra limitación del mismo tipo
  que las de arriba) y estira la imagen para llenar la caja entera. **Arreglo**: calcular a mano,
  en JS, el tamaño en píxeles que mantiene la proporción real dentro del contenedor
  (`container.getBoundingClientRect()` para la caja + `naturalWidth`/`naturalHeight` de la
  imagen cargada → `fitScale = Math.min(boxW/w, boxH/h)`) y fijarlo como `width`/`height`
  explícitos en px (no porcentaje, no `object-fit`) — así no queda nada por interpretar del lado
  de `html2canvas`. Verificado visualmente (réplica manual de bytes, nunca `exportPDF()` real)
  comparando el PDF extraído contra el dibujo en vivo para `cor2` y `win_ob` + paño fijo abajo:
  proporciones coinciden.
  **Tercer problema: el vidrio salía sin color** (solo el degradado del panel, líneas/texto/
  flechas se veían bien). Causa: el `<rect>` del vidrio es el único elemento del dibujo que
  lleva `filter="url(#shadow-${uid})"` (la sombra, `feDropShadow`) además de su
  `fill="url(#glass-${uid})"` — Safari, al pintar el SVG como `<img>` (fuera del DOM en vivo,
  contexto distinto al de renderizado normal), no siempre resuelve ese `filter` y, por spec,
  dejar de pintar el elemento **completo** que lo referencia, no solo el efecto de sombra.
  **Arreglo**: quitar `filter="url(#shadow-...)"` del string del SVG (regex) solo para esta
  rasterización, antes de convertirlo a data URI — la sombra es decorativa y se pierde sin
  problema en el PDF, el `fill` con gradiente no se toca. **Confirmado por el usuario en su
  dispositivo real**: "probado, funciona" — los 3 problemas (capas desalineadas, estirado, y
  vidrio sin color) quedan resueltos.
- Grosores en el resumen se muestran con `espesorLabel`: `3/8" (10mm)`, `1/2" (12mm)`, `3+3`…

## Cotización para cliente (PDF formal desde el cuaderno)

Salida NUEVA y aparte de la hoja interna de fabricación 2×2: un **PDF formal para el cliente**
estilo "Devis" (una fila por ítem con **el dibujo del cuaderno** + Cant + Descripción + Ancho +
Alto + Precio unit. + Precio total), con el encabezado azul de ARTAL + franja de contacto. Pedido
explícito del usuario a partir de una foto de un Devis de la competencia ("cada ítem debe salir del
cuaderno de relevo y solo agregamos precio; al final transporte, instalación y líneas a mano").

- **Módulo autocontenido en `index.html`** (no toca las plantillas de tarjeta ni `exportPDF`): botón
  lateral "💲 Cotización cliente" → `openCotizCliente()` abre un overlay (`#cotiz-cli-ov`) que lista
  cada ítem con su `renderSVG(id)` en miniatura, medidas (`state.ancho`/`alto`/`cantidad`) y un
  **input de precio** por ítem. Debajo: Transporte, Instalación, **toggle de ITBIS**
  (`incluido`/`agregar 18%`/`ninguno`) y **"+ línea manual"** para vender cosas que no están en el
  cuaderno (desc + cant + precio). Total en vivo.
- **Persistencia:** el precio por ítem vive en `cardsState[id].precioCliente` (viaja solo en
  `getAppJSON`, que guarda `cardsState[id]` completo); la config global en `cotizCli`
  (`{transporte, instalacion, itbisModo, itbisPct, lineas:[]}`), agregada a `getAppJSON`/
  `restoreData`. Ambos viajan a `orders` → **preparado para mapear a `/v5/cotizacion` de Citrus**
  cuando llegue el token (ver `[[artal-citrus-erp-integracion]]`).
- **PDF (`czGenerarPDF`)**: arma un contenedor fuera de pantalla con el layout formal (mismos colores
  de marca que la cotización de `ops/ventas-cotizacion.html`), **rasteriza cada SVG a PNG con la
  MISMA técnica que `exportPDF`** (quitar `filter="url(#shadow-...)"`, cargar como `<img>` data-URI,
  dibujar en canvas ×3, reemplazar el SVG — por los líos de Safari con SVG+filtros), luego
  `html2canvas` (scale 2) + `jsPDF` (una imagen JPEG partida en páginas A4 por offset). Los ítems
  CAD (`type==='draw'`) no tienen SVG (usan canvas) → se muestran como texto "Fachada compuesta".
- **Verificación:** `node verify.mjs` en verde (RENDER OK 73 / FAIL 0, guardrail exportPDF OK) + prueba
  visual en navegador (panel + PDF real extraído con PyMuPDF). **Trampa de test encontrada:** parchar
  `jsPDF.prototype.save` NO intercepta la descarga (jsPDF no lo tiene en el prototype) — al probar
  `czGenerarPDF` se descargó un PDF real a Downloads; se verificó su contenido y se borró. Para probar
  sin descargar, usar `pdf.output('arraybuffer')`/`'bloburl'` en una réplica, nunca dejar correr
  `.save()` real en la máquina del usuario (misma regla que `exportPDF`).

## Proyectos guardados

- `getProjects` normaliza estructuras corruptas y **fusiona clientes/obras duplicados** con
  `normNombreKey` (ignora mayúsculas, tildes Y separadores/conectores: Gabor = GABOR,
  "STEVE Y ALAIN" = "STEVE/ALAIN" = "Steve & Alain", "Marise y Ricky" = "Marise Ricky"). La
  misma clave se usa al **guardar** (`saveProject`/`mergeCloudProject`) para caer en el
  cliente/obra existente en vez de crear un duplicado, y en `ops/clients.js` (`norm`) para el
  lado Firestore (datalist de proyecto del cuaderno + pantallas de ops). Solo compara; el nombre
  mostrado es el original. Dedup de obras dentro de un cliente conserva la de `fechaModificacion`
  más reciente. `saveProject/loadProject/deleteProject/updateClientList/
  updateObraList/backupAllProjects`. Menú lateral: "Clientes" → "Proyecto".
- **Autoguardado: SOLO escribe cuando el contenido cambió de verdad (2026-09-05, segunda pérdida
  real de trabajo — proyecto "Sienna C-3", 2 horas perdidas dos veces).** El autoguardado
  multi-capa anterior (commit 6a49232) tenía una bomba de tiempo: el guardado periódico (cada 8 s)
  y el `beforeunload` escribían SIEMPRE, hubiera cambios o no, y `getAppJSON()` ponía
  `_syncUpdatedAt = Date.now()` en cada escritura. Cualquier pestaña/dispositivo que tuviera el
  proyecto abierto sin tocarlo (pestaña de fondo en la Mac, app del Dock del iPad, otra pestaña de
  Safari — `_openedCli/_openedObra` persisten en `artal_live_progression`, así que "abierto" dura
  hasta que se hace Hoja en blanco) re-subía su copia VIEJA a la nube cada 8 s con hora NUEVA, y
  `mergeCloudProject`/`loadProgress` la tomaban como "la más reciente", pisando las ediciones
  reales del otro dispositivo. Arreglo (`saveProgress`, `contentSigOf`, `restoreData`,
  `getAppJSON`):
  - `contentSigOf(json)` = `JSON.stringify` del estado SIN los campos que cambian solos
    (`_syncUpdatedAt`, `fechaModificacion`, `_openedCli`, `_openedObra`). `saveProgress` compara
    contra `_lastContentSig`: si es igual, **no escribe nada** (ni live, ni `artal_projects`, ni
    nube) y no toca ningún reloj. `_lastChangeTs` (reloj del ÚLTIMO CAMBIO REAL) solo avanza con un
    cambio real; `getAppJSON` usa `_syncUpdatedAt: _lastChangeTs || Date.now()`.
  - `restoreData` fija la línea base al final (`_lastContentSig` = firma de lo recién restaurado,
    `_lastChangeTs` = el reloj que traía el guardado): abrir un proyecto sin editarlo NUNCA lo
    re-sube. `_lastLiveOpened` fuerza una sola escritura del estado en vivo (para persistir qué
    proyecto está abierto) sin cambiar el reloj.
  - `autosaveOpenedProject`: si otra pestaña de ESTE dispositivo dejó una versión más nueva, no la
    pisa — guarda la pantalla como `"<obra> (conflicto HH:MM)"` (nunca se pierde ninguna).
  - `mergeCloudProject`, proyecto abierto y versión más nueva en la nube (ahora solo pasa con un
    cambio REAL en otro dispositivo): `confirm()` para cargarla; la pantalla actual se guarda antes
    como versión en la nube.
  - **Historial de versiones en la nube** (`proyectosGuardados/{id}/versiones/{updatedAt}`,
    `saveProjectVersionToCloud` en el script módulo): una versión por cambio real (máx. una cada 3
    min por proyecto), forzada en "Guardar proyecto", conflictos y restauraciones; se conservan las
    15 más recientes (poda con `getDocs`+`deleteDoc`). Botón **"🕘 Versiones anteriores"** en el menú
    lateral (`mostrarVersionesAnteriores`, script clásico, usa `window.listProjectVersions`):
    lista fecha/hora, nº de ítems, motivo y dispositivo, y restaura una (la pantalla actual se
    guarda antes como versión; la restaurada pasa a ser la más nueva, `_lastContentSig =
    '__restaurada__'`). Requiere `match /proyectosGuardados/{id}/versiones/{v} { allow write: if
    puedeEscribir(); }` en `firestore.rules` (la escritura NO se hereda del padre) — pegar a mano
    en Firebase Console. Sin la regla, la escritura falla en silencio (try/catch) y la lista sale
    vacía; nada más se rompe.
  - Verificado en navegador (localhost): reloj estable tras 3 ciclos de autosave sin cambios y tras
    recargar + 10 s; avanza (y se escribe local) con un cambio real. `verify.mjs` no cubre esto.
  - **Memoria POR PESTAÑA del proyecto abierto (`sessionStorage['artal_tab_opened']`).** Bug real
    (mismo día): con dos pestañas/ventanas del cuaderno en el mismo navegador, cada una con un
    proyecto distinto, `artal_live_progression` (localStorage, compartido) queda con el último que
    se escribió — al hacer Cmd+R en la pestaña de "Sienna C-3" aparecía "puerta de entrada woof
    woof" de la otra. `saveProgress` guarda en `sessionStorage` (no se comparte entre pestañas)
    qué proyecto tiene abierto ESTA pestaña; `loadProgress`, si ese proyecto difiere del que trae
    el estado en vivo, restaura el de la pestaña desde `artal_projects` (donde el autoguardado lo
    deja con cada cambio) y avisa por `console.warn`. Además, cargar la página ya NO reescribe el
    estado en vivo (`_lastLiveOpened` se fija al valor restaurado) para no pisar el de otra
    pestaña, y `finalizarGuardadoProyecto` llama a `saveProgress()` de inmediato para persistir
    el proyecto recién guardado sin esperar al tick de 8 s. Probado con dos pestañas reales
    (cada una vuelve a su proyecto tras recargar). Hoja en blanco sin proyecto abierto sigue
    dependiendo solo del estado en vivo compartido (no hay nada por pestaña que restaurar).
- **SINCRONIZACIÓN FASE 1: el relevo nace en la nube (Dylan 2026-12-10, «en el iPad tomamos medidas y días después Anny no las ve en
  el cuaderno de su computadora; no es sostenible»)**. Auditoría: el relevo solo subía a la nube si alguien pulsaba «Guardar proyecto»
  (`scheduleProjectAutosave` exige `openedProjectCli`), mientras el menú decía «✓ Guardado (sin proyecto)» en verde; en la computadora la
  versión nueva entraba en localStorage sin aviso y, con el proyecto abierto, salía un `confirm` que al cancelarse hacía que el próximo
  cambio pisara la del iPad. Bloque «SINCRONIZACIÓN FASE 1» del script clásico (antes de `saveProgress`): (1) **`autoCrearProyecto`**:
  con cliente + obra + ≥ 1 tarjeta y sin proyecto abierto, 4 s después del último cambio (sin foco en las casillas de cliente/obra) crea
  el proyecto bajo la clave normalizada, lo abre y lo sube (`motivoVersion 'creado automáticamente'`); NUNCA pisa uno que ya existe con
  ese nombre (`_autoCrearEstado 'existe'`) ni crea uno con nombre parecido (`sonSospechosos` → `'parecido'`: ahí decide la persona con
  «Guardar»); se dispara desde `saveProgress` y desde el `input` de cliente/obra; no corre en `readonly-view` ni con `?orderId=`.
  (2) **Recepción automática** (`mergeCloudProject`, proyecto abierto): si `_lastChangeTs <= incomingTs` (esta pantalla no editó después
  de la versión que llega) se aplica sola con `nubeToast` «🔄 … se actualizó desde otro dispositivo»; si la persona está escribiendo
  (`activeElement` dentro de una tarjeta, el encabezado, el editor de fachada o el menú) se reintenta a los 6 s; solo con cambios propios
  más nuevos queda el `confirm` de siempre. `mergeCloudProjects` (proyecto NO abierto) avisa con toast «☁️ Llegó / Se actualizó X · Cliente»
  y botón «Abrir» (`abrirProyectoDesdeNube`; hasta 3 por lote, más = «Llegaron N proyectos»); la lista «Abrir» muestra «· hace 2 h» en
  los proyectos tocados en los últimos 3 días. (3) **Estado honesto** (`updateSavedStatusBadge`, expuesta en `window`): «○ Hoja vacía» /
  «⚠ Solo en este dispositivo: escribe cliente y obra…» / «⚠ Ya existe…» / «⚠ Nombre parecido…» / «⚠ Guardado aquí · SIN sesión» /
  «⏳ … sin subir a la nube todavía (motivo)» (cola `artal_sync_pendientes`) / «✓ En la nube · hace 5 s» (`window._nubeSubidas` lo escribe
  el módulo en cada subida OK, o el `_syncUpdatedAt` del guardado); clase `.warn` ámbar en el menú y en `#st-save`. Con tarjetas y sin
  salida a la nube aparece `#nube-banner` (rojo, sticky arriba de `#main-canvas`, se crea antes de `#casas-bar`) con el motivo y el botón
  «☁️ Iniciar sesión» (`window.entrarParaNube`); oculto en `printing-sheets` y `readonly-view`. `haceTxt(ts)` y `nubeToast(html, {accion,
  onAccion})` son helpers nuevos. `verify.mjs` no cubre esto (todo depende del DOM); probado en navegador con la nube simulada: creación
  automática, «existe» sin pisar, «parecido», llegada aplicada sola sin confirm, conflicto real con confirm, toast «Abrir», badge «En la
  nube · hace 9 s», banner visible al desplazarse. Fase 2 (fusión por tarjeta) DESCARTADA por Dylan («nunca trabajan dos a la vez»);
  fase 3 («Relevos en curso» en el Panel leyendo `proyectosGuardados`) aprobada, área sistema.
- **`backupAllProjects()` en iPad: "copia creada" pero no aparece en ningún lado.** Caso real
  reportado por el usuario. Causa: un `<a download>` con un `data:` URI (todo el JSON de todos
  los proyectos codificado como texto en la URL) es poco confiable en iOS/iPadOS Safari para
  archivos grandes (16 proyectos ya puede ser varios MB una vez url-encoded) — puede fallar en
  silencio o guardarse en una carpeta "Descargas" escondida dentro de la app Archivos, sin que
  el usuario sepa que existe. **Arreglo**: el JSON se arma como `Blob` (no `data:` URI) y, si el
  navegador soporta compartir archivos (`navigator.canShare({files:[...]})` — Safari en
  iOS/iPadOS sí, es la respuesta directa a "agrégame opción para elegir dónde guardar"),
  dispara el selector nativo (`navigator.share`) para que el usuario elija a mano el destino
  (Archivos, iCloud Drive, etc.); si no hay soporte (navegadores de escritorio), cae a la
  descarga de siempre pero con `URL.createObjectURL(blob)` en vez de `data:` URI — más
  confiable para archivos grandes en cualquier navegador. `AbortError` (el usuario cerró el
  selector sin elegir) no se trata como error.
- **Desplegable "Abrir otro proyecto de este cliente": REGLA DEFINITIVA = manda la CLAVE (2026-09-17).**
  Dos rondas de casos reales: (1) obras de "Woof Woof" bajo "Nicolas & Laura Reymondin" y su D-2 bajo
  otra clave; (2) "Sienna Villa C-3" listado bajo "Yanina". Causa raíz: el fallo viejo del autoguardado
  (corregido el 16) escribía la pantalla de OTRO trabajo dentro del proyecto abierto, dejando en
  `jsonData.header.cliente/obra` un cliente ajeno. Una primera reparación (esa mañana) confió en ese
  encabezado y MOVIÓ proyectos — error: agravó el caso 2. Ahora: `proyectoCoherente(data, cli, obra)`
  (encabezado interno vacío o igual a la clave); `fillHeaderObraSel` lista solo obras guardadas BAJO
  LA CLAVE del cliente escrito y coherentes (value = `clave + OBRA_SEL_SEP + obra`);
  `repararProyectosGuardados()` (arranque + inicio de sesión) YA NO mueve nada: `normalizarHeadersProyectos`
  corrige el encabezado interno para que diga su clave (`_headerCorregido`) y re-sube a la nube bajo la
  misma clave. Para lo que ya quedó bajo el cliente equivocado: botón del menú lateral **"↪ Mover a otro
  cliente"** (`moverProyectoSeleccionado` → modal con datalist de clientes → `moverProyecto`, local +
  nube, y corrige el encabezado interno). Las versiones en la nube (`…/versiones`) sobreviven al
  borrado del doc, así que un contenido pisado se recupera con "Versiones anteriores".
- **El autoguardado al proyecto abierto se DESENGANCHA si cambia la cabecera (2026-09-16).** Caso
  real: obras "Villa 11 barandas"/"ALTEA VILLA 11 ventanas" aparecían bajo el cliente "Yess figaro"
  — la hoja de un proyecto abierto se reutilizó cambiando cliente/nombre en la cabecera y (a) el
  autosave seguía escribiendo la pantalla nueva dentro del proyecto viejo (`autosaveOpenedProject`
  usa `openedProjectCli/Obra`) y (b) al Guardar antes de cambiar el nombre quedaba la obra vieja
  bajo el cliente nuevo. Ahora `openedMatchesHeader()`/`detachIfHeaderChanged()` (en
  `scheduleProjectAutosave` y `autosaveOpenedProject`): si cliente u obra de la cabecera ya no
  coinciden (`normNombreKey`) con el proyecto abierto, se pone `openedProject* = null` (badge "sin
  guardar") y no se escribe nada hasta Guardar. Y `saveProject()` con cliente NUEVO avisa si esa
  obra ya existe con OTRO cliente (una sola vez). Reparar datos ya mezclados: herramienta de
  duplicados → "Mover un proyecto al cliente correcto" (`dedupMoverProyecto`, propaga a la nube)
  o Eliminar (también borra en la nube).
- **Aviso "se parece mucho a…" solo la PRIMERA vez (bug real 2026-09-14).** `saveProject()` avisaba
  si el cliente/obra se parecía a uno existente comprobando `cliKey === cliente` — también cierto
  cuando ya existe con esa misma grafía ("Yanina" guardada, parecida a "Janina") → preguntaba en
  cada guardado. Ahora usa `cliExistente`/`obraExistente` (¿calzó alguno por `normNombreKey`?) y
  solo pregunta cuando de verdad es nuevo; tras aceptar y guardar, no vuelve a salir.
- **Ofrecer hoja en blanco después de guardar.** Pedido explícito del usuario: la persona
  siguiente que abre la app se encuentra la última tarjeta guardada todavía en pantalla (por el
  autosave `artal_live_progression`) y no sabe si es un proyecto ajeno ya guardado o algo a
  medio hacer — "cada vez que entramos estamos con el miedo de borrar algo por inadvertencia".
  `saveProject()`, después del `alert()` de éxito, hace `confirm('¿Dejar la hoja en blanco para
  el próximo proyecto?')` — **es una pregunta, no automático**: guardar seguido mientras se
  sigue midiendo el mismo proyecto (el uso normal, ver el punto de "Aviso antes de reemplazar"
  más abajo) puede responder que no y seguir exactamente donde estaba, sin perder tarjetas. Si
  acepta, llama a `clearNotebookToBlank()` — la misma lógica que ya usaba `resetNotebook()`
  ("Hoja en blanco" del menú lateral), extraída a una función compartida para no duplicarla;
  `resetNotebook()` sigue pidiendo su propio `confirm()` antes de llamarla (dos confirmaciones
  con textos distintos, cada una en su contexto — no se fusionaron).
- **Aviso antes de reemplazar un proyecto guardado.** Caso real reportado por el usuario: en la
  obra tomó medidas en una hoja, la mandó a fábrica (guardada), y luego en **otra hoja** (otra
  pestaña/sesión, para la parte de barandas) puso el **mismo** Cliente + Nombre de Proyecto y le
  dio Guardar — `saveProject()` sobrescribió en silencio la entrada anterior en
  `artal_projects`, perdiendo más de una hora de trabajo ya enviado a fábrica. `saveProject()`
  ahora compara contra `openedProjectKey` (variable en memoria: el cliente+proyecto de la hoja
  que está realmente abierta en esta sesión, seteada por `loadProject()` al abrir un proyecto
  existente, o por el propio `saveProject()` tras guardar). Si el nombre de destino **ya existe**
  en `artal_projects` y **no** es el proyecto que esta hoja tiene abierto, `confirm()` antes de
  pisarlo ("Ya existe un proyecto... ¿Seguro que quieres reemplazarlo?") — cancelar aborta el
  guardado sin tocar nada. Guardar repetidamente el mismo proyecto ya abierto (el caso normal de
  uso, guardar seguido mientras se mide) **no pregunta** — solo el caso de colisión de nombre
  entre hojas distintas. `resetNotebook()` ("Hoja en blanco") limpia `openedProjectKey` a `null`
  para no arrastrar por error el "proyecto abierto" de la hoja anterior. (Nota: el separador
  `cliente + '|' + obra` usado para armar `openedProjectKey`/`targetKey` tiene que ser
  **idéntico** en `saveProject()` y `loadProject()` — si difiere, la comparación nunca coincide y
  el aviso saldría siempre, incluso guardando tu propio proyecto abierto.)
- **Campo CLIENTE con autocompletar (`<input list="cliente-datalist">`)**: sugiere los clientes
  ya guardados (vía `<datalist>`, poblado por `updateClientList()` junto con el `<select>` de
  "Abrir proyecto") para evitar que el mismo cliente quede duplicado por una variación de
  mayúsculas/tildes/espacios al escribirlo a mano — pero sigue siendo un campo de texto libre
  (a diferencia de un `<select>`), así que registrar un cliente nuevo simplemente escribiéndolo
  sigue funcionando igual que antes.
- **Campo NOMBRE DEL PROYECTO con autocompletar + auto-normalización, fuente Firestore.**
  Motivo: la "obra" de un pedido enviado a fábrica/cotización (`enviarOrden()`) es lo que agrupa
  "Carpetas por obra" en `ops/historial.html` (ver más abajo) — si dos envíos de la misma obra
  real usan un nombre levemente distinto, terminan en dos carpetas separadas. `<input
  list="obra-datalist">` sugiere las obras ya conocidas PARA el cliente escrito en ese momento
  (`refreshObraDatalist()`, recalculado con el evento `input` del campo CLIENTE), usando
  `buildClientMap` de `ops/clients.js` (mismas dos fuentes que ya usa `ops/compras.html`:
  colección `clientes` + `orders`, con `onSnapshot` — solo se activa con sesión iniciada, ver
  `startFsClientListeners()`, las reglas de Firestore exigen auth para leer). Además,
  `enviarOrden()` pasa `cliente`/`obra` por `normalizarCliente`/`normalizarObra` (mismas
  funciones) **antes** de escribir el pedido: si el texto coincide con uno ya conocido salvo
  mayúsculas/espacios, se guarda con la grafía "canónica" en vez de la recién escrita — sin
  tocar nombres realmente distintos. Esto es la fuente `orders`/`clientes` de Firestore
  (multi-dispositivo), **distinta** del datalist de CLIENTE de arriba (que usa `artal_projects`
  local, un solo dispositivo) — se mantienen separados a propósito.
- **Sincronización de proyectos guardados entre dispositivos (iPad, computadora, etc.).**
  Pedido explícito del usuario: que un proyecto guardado en un dispositivo aparezca solo en los
  demás, ya que toda la plataforma vive en Firebase. **Diseño clave: `localStorage
  ['artal_projects']` sigue siendo la única fuente que lee/escribe todo el código existente
  (`getProjects`, `saveProject`, `loadProject`, `deleteProject`, `updateClientList`,
  `importJSON`, etc.) — nada de eso cambió.** Firestore (colección nueva `proyectosGuardados`,
  un doc por proyecto, ID `sanitizeDocIdPart(cliente)+'__'+sanitizeDocIdPart(obra)` — sanea `/` y
  otros caracteres inválidos en un ID de Firestore, a diferencia de `normClienteKey` que solo
  recorta/minúsculas) funciona **solo como transporte en segundo plano**:
  - `saveProject()` sigue escribiendo local igual que siempre, y además llama (best-effort,
    silencioso sin sesión/señal) a `window.syncProjectToCloud(cliKey, obraKey, jsonData)`.
    `deleteProject()` igual con `window.deleteProjectFromCloud(cliente, obra)`.
  - `getAppJSON()` agrega `header._syncUpdatedAt = Date.now()` (reloj real, a diferencia de
    `fechaModificacion` que es solo texto de fecha sin hora) — viaja solo con el resto del blob,
    es la base para decidir qué versión es más nueva.
  - `startFsProjectsListener()` (script módulo, arranca solo con sesión iniciada, igual que
    `startFsClientListeners()`): `onSnapshot(collection(db,'proyectosGuardados'))`, ignora
    `hasPendingWrites` (eco de la propia escritura) y `removed` (el borrado **no** se propaga
    solo a otros dispositivos — a propósito, para que un dispositivo que estuvo offline mucho
    tiempo no "pierda" un proyecto sin aviso al reconectar; gap conocido, no un bug), y llama a
    `window.mergeCloudProject(cliente, obra, jsonData)` (script clásico, para poder usar
    `getProjects()`/`updateClientList()` directo) — que solo sobreescribe el local si
    `_syncUpdatedAt` entrante es más nuevo, **y si el proyecto no es el que esta hoja tiene
    abierto ahora mismo** (`openedProjectKey`): si lo es, no lo pisa (perdería ediciones sin
    guardar en pantalla) y en cambio `alert()` una vez avisando que se actualizó en otro
    dispositivo, invitando a reabrirlo desde "Abrir proyecto".
  - `bulkSyncProjectsUnaVez()` (mismo patrón/flag que `bulkSyncClientesUnaVez`): sube una sola
    vez, por dispositivo, todos los proyectos que ya existían localmente antes de este cambio.
  - Proyecto que supere ~900KB (límite real de Firestore: 1 MiB por documento) no se sincroniza
    a la nube (solo un `console.warn`, el guardado local nunca se ve afectado).
  - **Riesgo aceptado, no resuelto**: si dos dispositivos editan el MISMO proyecto sin conexión
    al mismo tiempo, gana el que tenga `_syncUpdatedAt` más reciente (reloj del cliente, no del
    servidor) al reconectar — el otro se pierde de la nube (aunque sigue intacto en el
    `localStorage` de ese dispositivo hasta que reciba el snapshot ganador). Sin merge tipo
    CRDT; poco probable en el uso real (una persona por obra) pero posible.
  - `ops/firebase-config.js` ahora usa `initializeFirestore(app, {localCache:
    persistentLocalCache({tabManager: persistentMultipleTabManager()})})` en vez de
    `getFirestore(app)` — habilita persistencia offline (necesaria para que esta sincronización
    funcione de verdad al recuperar señal) con soporte multi-pestaña (varias pantallas de
    `ops/*.html` ya se abren a la vez; el manager de una sola pestaña rompería con
    `failed-precondition` en la segunda). Cambio compartido por TODAS las páginas de `ops/`, no
    solo por el cuaderno.
  - **`node verify.mjs` no prueba nada de esto**: su regex de extracción es `<script>` exacto,
    nunca toca el `<script type="module">` donde vive toda esta lógica de Firestore — cualquier
    cambio futuro acá necesita probarse a mano (dos sesiones/perfiles con la misma cuenta
    Google), no alcanza con correr `verify.mjs` en verde.
  - `firestore.rules` necesita `match /proyectosGuardados/{id} { allow write: if
    puedeEscribir(); }` (la lectura ya la cubre la regla general) — **recordar pegarlo a mano en
    Firebase Console → Firestore Database → Reglas**, igual que cualquier cambio a este archivo
    (no se despliega solo con el push a GitHub Pages).
  - **Confirmado por el usuario en producción**: guardó un proyecto en un dispositivo y apareció
    solo en otro sin recargar manualmente. Funciona.
  - **El BORRADO sí se propaga (Dylan 2026-12-09: «borré en el iPad varios duplicados y en la compu siguen apareciendo… todo debe
    sincronizarse»)**. Antes el listener ignoraba `removed` a propósito. Ahora `deleteProjectFromCloud` NO borra el doc: escribe una
    **lápida** (`setDoc merge` con `eliminado:true, eliminadoEn, eliminadoPor` y `jsonData: deleteField()`; las `versiones` se conservan).
    `startFsProjectsListener` junta `removed` y docs con `eliminado` en `borrados` y llama `window.aplicarBorradosNube(lista)` (script
    clásico): quita el proyecto local (clave por `normNombreKey`) salvo que su `_syncUpdatedAt` sea posterior a `eliminadoEn` (se editó
    aquí después: se conserva y volverá a subir); si es el proyecto ABIERTO no toca la pantalla, lo desengancha (badge «sin guardar») y
    avisa; lo quitado va a `localStorage.artal_proyectos_eliminados` (últimos 5). Un dispositivo que lo edite después lo re-sube entero
    (`setDoc` sin merge) y la lápida desaparece. `nube.total` no cuenta lápidas. **Huérfanos** (`detectarHuerfanosNube`, en cada snapshot
    del servidor): proyecto local con `_syncUpdatedAt`, que no está en la nube, no está en la cola de pendientes ni abierto, en un
    dispositivo que ya hizo el bulkSync → aviso amarillo en `#nube-estado` con «Quitarlos de aquí también» (confirm) / «Volver a
    subirlos». Nunca se quitan solos. Los 3 duplicados de Palmeras borrados a mano el 8/12 (ya sin doc) recibieron lápida por REST.
    Probado en navegador `aplicarBorradosNube` (mayúsculas, local más nuevo, abierto, papelera); el listener en vivo requiere sesión.
  - **Subida a la nube CON RESULTADO + cola de pendientes (Dylan 2026-12-08, caso «Las palmeras de coson» PRY-2026-044 tomado en
    el iPad desde Safari: él guardó, el aviso dijo «guardado en la memoria» y la nube se quedó con la versión del 5/12 con solo la casa
    C1; lo de hoy nunca llegó y no se puede saber por qué desde aquí)**. Causas posibles que antes morían en la consola:
    sin sesión (ITP de Safari), cuenta dada de baja en `usuarios` (`activo:false` → `miembro()` falso → TODO rechazado en
    silencio; `artaldom.rd@…` está de baja, la activa es `dylan.r.rd@…`), sin señal (con caché persistente `setDoc` no resuelve
    nunca), o proyecto > 0,9 MB. Ahora (`<script type="module">`): `syncProjectToCloud(cliente, obra, json, opts)` devuelve
    `{ok, motivo, pendiente}` (tope `SYNC_TIMEOUT_MS` 8 s con `Promise.race`; `motivoHumano(e)`), y lo que no sube queda en
    `localStorage.artal_sync_pendientes` (`syncPendienteSet/Quitar`); `reintentarSyncPendientes(manual)` lo reintenta con la copia
    local más reciente (`getProjects`) al entrar la sesión, al leer la nube, con el evento `online` y cada 60 s; `nube.bloqueo` se
    fija con `permission-denied` o cuando `usuarios/{email}` no existe o tiene `activo:false` (se comprueba en `onAuthStateChanged`).
    `pintarEstadoNube` pinta en `#nube-estado`: normal («☁️ N proyectos en la nube · email»), amarillo con la lista de pendientes y
    «reintentar ahora», o rojo «la cuenta X está dada de baja… Cambiar de cuenta» (`cambiarCuentaNube` = `signOut` + entrar).
    `finalizarGuardadoProyecto` es `async`: hace todo lo local, y si no es silencioso espera la subida y el alert dice «✓ guardado en
    este dispositivo y en la nube» o «⚠️ guardado SOLO en este dispositivo. No subió a la nube: <motivo>. Queda en espera…». La
    versión del historial la fuerza el propio sync (`opts.forzarVersion`). `verify.mjs` no cubre el módulo; probado en navegador sin
    sesión (alert, cola, aviso amarillo) y sintaxis del módulo con `node --check`. Pendiente de ver en el iPad de Dylan qué motivo
    muestra.
  - **Botón "☁️ Iniciar sesión (ver proyectos de la nube)" en la barra lateral (2026-10-13, usuario: "en el
    iPad no me salen los clientes y obras")**: Safari en iPad borra localStorage, IndexedDB y la sesión de
    Firebase tras ~7 días sin usar el sitio (ITP) → `artal_projects` vacío y sin sesión; el listener de la
    nube solo arranca con sesión y el cuaderno no tenía ningún sitio para entrar (solo pedía Google al enviar
    a fábrica). Ahora `#btn-nube-sesion` + línea `#nube-estado` (módulo: `pintarEstadoNube(user)` en
    `onAuthStateChanged`, `entrarParaNube()` con `signInWithPopup` y `signInWithRedirect` de respaldo en la
    app del Dock/standalone o si el popup se bloquea). Con sesión el botón se oculta y la línea dice
    "☁️ N proyectos en la nube · email"; `startFsProjectsListener` llama `updateClientList()` tras cada
    lote y, si la lectura falla por reglas, lo muestra en rojo en esa línea en vez de solo en consola.
    Ocultos en la ficha `?orderId=` (`body.readonly-view`).
    **Segunda vuelta el mismo día ("me conecté y la página se queda en blanco")**: con el local vacío, el
    primer snapshot trae TODOS los proyectos y `mergeCloudProject` los procesaba uno por uno, releyendo y
    reescribiendo el blob entero cada vez (O(N²) de JSON en el hilo principal → iPad congelado = pantalla
    en blanco). Ahora el listener junta el lote y, en un `setTimeout`, llama `mergeCloudProjects(items)`
    (script clásico): una lectura, un merge, una escritura (60 proyectos / 1,7 MB en 24 ms en pruebas); los
    proyectos abiertos en esta hoja se delegan a `mergeCloudProject` (su `confirm()`). Si no caben en
    localStorage (Safari ≈ 5 MB) lo dice en rojo en `#nube-estado` con el tamaño.
    **Tercera vuelta ("auth/multi-factor-auth-required")**: las cuentas admin tienen 2FA (`ops/mfa.js`) y
    el cuaderno no lo pedía. `entrarGoogle(usarRedirect)` (módulo) envuelve `signInWithPopup`/`Redirect`
    y, con ese error, importa `./ops/mfa.js` y llama `resolverMFASignIn(e)` (misma ventana del Panel para
    el código de 6 dígitos); `getRedirectResult(auth)` al arrancar cubre la vuelta de la redirección
    (app del Dock). Lo usan los 3 sitios que piden sesión: botón ☁️, `enviarOrden` y la ficha `?orderId=`.
    "cancelado" (cerró la ventana del código) no muestra alerta.
  - **Trampa real encontrada: la app agregada al Dock/pantalla de inicio del iPad usa
    almacenamiento AISLADO de Safari en el mismo dispositivo** (limitación conocida de iOS para
    apps "Agregadas a Inicio") — un proyecto creado solo ahí adentro no aparece en Safari ni se
    sincroniza a la nube hasta que:
    (a) se **cierra del todo** esa app (deslizarla hacia arriba en el selector de apps, no solo
    salir) y se vuelve a abrir — fuerza al service worker (`sw.js`, estrategia red-primero) a
    traer el código actualizado; o
    (b) si el proyecto quedó atrapado ahí con código viejo: abrirlo en esa misma app y usar
    **"Exportar archivo"** (exporta SOLO el proyecto abierto, a diferencia de "Copia de
    seguridad" que exporta todos) → **"Importar archivo"** desde Safari para traerlo al
    contexto que sí sincroniza. Caso real: obra "Papito" creada solo en el Dock, rescatada así.
    **Recomendación al usuario**: preferir Safari normal para el cuaderno en vez del ícono del
    Dock, salvo que se confirme que éste se actualiza solo de forma confiable.

## Plataforma de Operaciones (`ops/`)

App aparte, sobre **Firebase** (proyecto `artal-operaciones`: Firestore + Auth con Google
Sign-In + Storage + Cloud Messaging + Cloud Functions), para el flujo cotización → fábrica →
chofer/instalador. Vive en la carpeta `ops/` y se enlaza con el cuaderno de medidas (`index.html`)
a través de la colección `orders` de Firestore — **no toca el cuaderno en sí** salvo por
adiciones puntuales y explícitas (ver más abajo).

### Flujo real del negocio

- **Cotización**: el cuaderno manda la ficha a `orders` (`docType` que empieza con `COT`,
  `status:'solicitada'`) → **ALUCUFEL** (contratista externo) sube su PDF de costo
  (`status:'costeada'`) → la encargada de cotizaciones arma el precio final en Citrus (externo,
  no integrado) y sube el PDF final al cliente (`status:'enviada_cliente'`, pantalla
  `ops/cotizaciones.html`).
- **Fabricación**: el cuaderno manda la ficha directo (`docType` que empieza con `FAB`,
  `status:'pendiente_fabrica'`) cuando el cliente ya aprobó — no pasa por cotización.
  `ops/alucufel/fabrica.html` → `en_fabrica` → `listo_para_cargar` (o `parcialmente_listo`, ver
  abajo) → chofer e instalador trabajan **en paralelo**, no en secuencia.
- **Compra Directa** (`ops/compras.html`): para artículos ya hechos que se compran a un
  proveedor externo (tubos, puertas, vidrios) y no pasan por fábrica. Se sube la orden de compra
  en PDF y el pedido entra directo a `status:'listo_para_cargar'` con `docType:'COMPRA_DIRECTA'`
  (sin `appJSON`/`items` del cuaderno — chofer/instalador/historial lo detectan por `docType` y
  muestran el link al PDF en vez de la ficha técnica).
- **Estado `parcialmente_listo`**: fábrica puede marcar solo una parte de los ítems como listos
  (checklist `checklist=fabrica` en el visor de la ficha, escribe
  `itemsListosFabrica.{itemId}`) y mandar el pedido a chofer/instalador antes de terminar el
  resto — quedan visibles en verde/naranja en la ficha técnica que ve el chofer.
- **ALUCUFEL vs. taller/oficina propia (`destino`).** No todo lo que se manda a fábrica o
  cotización lo maneja ALUCUFEL — parte lo hace ARTAL internamente, y eso NO debe aparecer en
  las páginas de ALUCUFEL. Campo `destino: 'alucufel' | 'interno'` en cada pedido de `orders`,
  para Cotización y para Fabricación por igual.
  - **`index.html`**: `enviarOrden(destino, btnEl)` guarda `destino` en ambos modos. El botón
    único de antes se reemplaza por un par fijo (`.destino-row`, siempre visible — ya no
    depende de `body.doc-fab`) cuyo **texto** cambia según el modo (`setDocType()` actualiza
    `#btn-destino-alucufel-text` / `#btn-destino-interno-text`): "ALUCUFEL" / "Oficina ARTAL" en
    Cotización, "Fábrica ALUCUFEL" / "Fábrica Interna" en Fabricación — mismos dos botones,
    mismas dos funciones, solo cambia la etiqueta visible.
  - **Fabricación interna**: `ops/alucufel/fabrica.html` excluye `destino === 'interno'` de su
    tablero (mismo patrón ya usado para excluir `directoInstalacion`).
    `ops/fabrica-interna.html` (nuevo, top-level en `ops/`, NO dentro de `ops/alucufel/` — para
    no repetir el bug de rutas relativas de esa subcarpeta) es una copia del mismo tablero de
    `ops/alucufel/fabrica.html` (Pendiente → En fábrica → Parcialmente listo/Listo para cargar →
    Completado) pero filtrado a `destino === 'interno'`, con `requireAuth([])` (solo
    gerencia/admin — decisión explícita del usuario, sin rol dedicado todavía). Tile nuevo en
    `ops/index.html` ("Fábrica Interna") con su propio badge, mismo criterio que el de ALUCUFEL
    (comentario sin atender o pedido recién llegado a `pendiente_fabrica`) pero separado por
    `destino`.
  - **Cotización interna**: `ops/alucufel/cotizaciones.html` (el contratista sube su costo)
    excluye `destino === 'interno'` de su query de `status:'solicitada'` — a ALUCUFEL nunca le
    llegan. Esas quedan **sin costo de contratista** para siempre (no hay "fábrica interna" para
    cotizaciones, todavía) — `ops/cotizaciones.html` (pantalla interna de precio final) las
    incorpora directo a su lista "Por costear/enviar" junto con las ya `costeada`
    (`render()` filtra `status==='costeada' || (status==='solicitada' && destino==='interno')`)
    — `porEnviarCardHTML` ya mostraba "(sin PDF del contratista)" cuando falta, así que no hizo
    falta tocar la plantilla, solo el filtro. La encargada sube el precio final directo, sin
    pasar por ALUCUFEL. Esto es a propósito una solución simple: cuando se conecte el ERP nuevo
    al Panel de Control, cotización interna se manejará ahí en vez de acá.
  - **Reenvío desde el cuaderno con un pedido de fábrica ya abierto (2026-09-22, usuario; caso Riviera Coson 4
    duplicado)**: `enviarOrden()` (Fabricación o directo a Instalación) consulta `orders` por cliente+obra; si hay un
    pedido FAB no completado, `elegirReenvio()` (overlay propio, 3 opciones) pregunta: **Actualizar el original**
    (`updateDoc`: items/appJSON/material/color, `fichaActualizada/Por/Version`, y `comentarioParaFabrica` "📐 FICHA
    ACTUALIZADA…" sin atender para que fábrica lo vea en rojo; conserva estado, partes marcadas e historial), **Enviar
    como pedido NUEVO** (segunda tanda; confirm extra) o **Cancelar**. Sin pedido abierto envía como siempre. Hecho en
    esta sesión de sistema con autorización explícita ("es algo relacionado entre los dos"). `order-preview.js`
    "Reenviar" y `cotizaciones.html` "A ALUCUFEL / Oficina interna" también avisan antes de duplicar.
  - **`aprobarYEnviarFabrica(id, destino)`** en `ops/cotizaciones.html` (cliente aprobó la
    cotización → crea el pedido de fábrica aparte) también pide destino — dos botones ("A
    ALUCUFEL" / "Oficina interna") en vez de uno solo. Este es un **segundo punto de creación**
    de pedidos de fábrica además de `enviarOrden()` en el cuaderno — si se agrega un tercero en
    el futuro, recordar setear `destino` ahí también (buscar `addDoc(collection(db, 'orders')`
    para encontrar todos los puntos de creación).

### `ops/alucufel/` — ALUCUFEL unificado

ALUCUFEL (contratista + fábrica) tiene **una sola carpeta con un solo link** en vez de dos
pantallas sueltas: `ops/alucufel/index.html` (hub con dos tarjetas) → `cotizaciones.html`
(antes `ops/contratista.html`) y `fabrica.html` (antes `ops/fabrica.html`, movido aquí). Antes
de mandar cualquier link nuevo a Alucufel, es este: `.../ops/alucufel/index.html`.

### Rutas relativas: `ops/paths.js` → `rootPath(archivo)`

**Lección aprendida (bug real, ya corregido):** al mover `fabrica.html`/`cotizaciones.html` a
`ops/alucufel/` (un nivel más profundo que el resto de `ops/*.html`), las rutas fijas
`'../index.html'`, `'../sw.js'`, `'../logo.png'` en los módulos **compartidos**
(`order-preview.js`, `notifications.js`, `auth-common.js`) dejaron de apuntar a la raíz del
sitio — "Ver hoja" abría el Panel de Control en vez de la ficha técnica, y "Activar
notificaciones" fallaba en silencio. Los tres módulos ahora usan `rootPath('index.html')` /
`rootPath('sw.js')` / `rootPath('logo.png')` de `ops/paths.js`, que calcula la ruta según la
profundidad real de `location.pathname` bajo `ops/` (1 nivel → `../`, 2 niveles → `../../`,
etc.). **Cualquier módulo compartido de `ops/` que necesite referenciar algo de la raíz del
sitio debe usar `rootPath()`, nunca una ruta `'../...'` fija** — si se agrega otra subcarpeta
dentro de `ops/` en el futuro, esto evita que se repita el mismo bug.

### Roles y usuarios

- `usuarios/{email}` (Firestore): `nombre`, `rol` (string o array — `requireAuth` normaliza
  ambos a array), `fcmToken` (se llena solo al aceptar notificaciones). `admin` siempre pasa
  cualquier chequeo de rol. Roles: `admin, contratista, fabrica, cotizaciones, chofer,
  instalador`.
- Login con Google (`ops/auth-common.js`, `requireAuth(rolesPermitidos)`) — cada persona entra
  con su propia cuenta (ya no hay logins compartidos: Andrea/Rolanny tienen las suyas). El
  nombre autenticado (`usuario.nombre`) se usa para dejar registro de quién hizo cada acción
  (ej. `creadoPorNombre` en citas y compras), sin selectores manuales.
- La asignación de chofer/instalador a un pedido (`ops/historial.html`) es **informativa**, no
  restringe acceso — cualquier chofer/instalador ve todos los pedidos por si hay que cubrirse.
- **Usuarios y roles (`ops/usuarios.html`, solo admin, 2FA en cada entrada; 2026-09-13).** Gestiona
  `usuarios/{email}` (nombre, `rol` string|array, `activo`) y los **permisos por página**:
  `paginasExtra` / `paginasBloqueadas` (ids del catálogo). El catálogo vive en **`ops/paginas.js`**
  (`PAGINAS`: id = ruta relativa a `ops/`, título, grupo, `roles` = los del `requireAuth` de esa
  página; `puedeVer`, `daElRol`, `aplicarPermisosEnlaces`). `requireAuth()` aplica los permisos AL
  ENTRAR (bloqueada rebota aunque el rol la dé; extra abre aunque no) y esconde los enlaces/mosaicos
  no permitidos en todos los hubs; `erp.html` ya no usa `TILES_POR_ROL`. **Al crear una pantalla
  nueva en `ops/`: agregarla a `PAGINAS` con los mismos roles que su `requireAuth`.** Las pantallas
  compartidas leen el espejo no sensible `equipo/{email}` (nombre, rol, activo), nunca `usuarios`
  (solo lo lee su dueño o admin). Cloud Functions de apoyo (admin): `usuariosInfo` (último acceso,
  2FA real), `pushPrueba`, `mfaReset`, `mfaConfig`, `equipoSync`; trigger `sincronizarEquipo`.

### Instalación (`ops/instalacion.html`) — pantalla única con pestañas

Antes eran DOS pantallas separadas que confundían (`ops/instalaciones.html` "Agenda de Instalación"
= planificar, calendario+GPS+agendar; `ops/instalador.html` "Trabajo en Obra" = ejecutar,
recordatorios+obras+firma), más un hub `ops/instalacion.html` que solo linkeaba a ambas. A pedido
del usuario ("se me hace difícil entender entre las dos... todo en una sola pantalla"), se fusionó
en **`ops/instalacion.html`**. **Simplificada a 2 pestañas (2026-08-22, antes eran 3)** por pedido
del usuario ("muy compleja"): **🗓️ Calendario día a día** (agenda de `instalaciones` con fecha+hora
—antes solo mostraba la hora— + **rejilla del mes COLAPSABLE**: botón `toggleCalendario`/`calAbierto`
muestra/oculta el `tab-cal` con la rejilla mensual, "por programar" y el modal completo de agendar/
editar) y **🏗️ Obras asignadas** (antes "Por instalar": obras `orders` listas → tarjeta unificada
con firma/biometría + avance parcial + "📅 Agendar" + "📦 Solo recoger" + "↩ No está listo").
`setTab` ahora solo maneja `dia`/`inst` (el `tab-cal` vive dentro de "día a día"). **Recordatorios
ya NO van sueltos** (sobrecargaban): se quitó la sección "🔔 Recordatorios" + "+ Recordatorio"; ahora
hay un botón **🔔 Recordatorio por cada trabajo y cada obra** (`abrirRecTrabajo`/`abrirRecObra` →
`recCtx` → la cita guarda `instalacionId`/`orderId`) y sus recordatorios se ven **en línea dentro de
la tarjeta** (`recInlineHTML`, filtrando `recsCache` por ese id). `recCardHTML`/`recEtapaRow` quedan
como código muerto inofensivo. Enlace **🗂️ Historial** en el encabezado (a `historial.html`, admin)
para ver/corregir trabajos ya entregados o verificar datos meses después. Badge de "día a día" =
trabajos de hoy. Combina: `jobCardHTML` (instalaciones), `orderCardHTML` (firma),
`cambiarEstado`+`movimientosInstalaciones` (auditoría), `marcarSinInstalacion`, etc. Un solo juego
de listeners (`instalaciones`, `orders` x2, `citas`, `usuarios`, `clientes`). `requireAuth(['instalador',
'ayudante'])`, admin gestiona todo. **`esOficina` (2026-09-28)**: admin o quien entra por permiso de página sin rol de obra
(instalador/ayudante/chofer), p. ej. Sara Inés → puede crear, editar, eliminar, agendar y reprogramar trabajos, «Solo recoger»,
y en la conversación habla como gerencia; Historial, «Marcar listo (admin)» y «Eliminar obra» siguen solo admin. Los roles de
obra NO son permisos de ver: Andrea y Anny quedaron sin instalador/ayudante (siguen entrando como admin).
**Papelera con registro (usuario 2026-09-28, «botones borrar con record de los hechos»)**: `ops/papelera.js` →
`borrarConRegistro({coleccion,id,datos,resumen,usuario,pantalla})` guarda la copia completa en `papelera` (regla solo
CREAR, a prueba de manipulación) y luego borra; la usan `eliminarJob` (+ movimiento 'eliminado' en `movimientosInstalaciones`),
`borrarRec` y `eliminarOrden` de Instalación, `borrarCita` de Calendario y `eliminarPedido` de Historial. Historial →
Auditoría tiene el desplegable «🗑 Eliminados (papelera)» con «↩ Restaurar» (admin; `restaurarDePapelera` reescribe el doc
con su id original y deja un registro 'restaurado'). Timestamps se guardan como ISO en la copia. El tile del Panel ("Instalación") ya apunta aquí.
**`ops/instalaciones.html` e `ops/instalador.html` siguen existiendo como respaldo** (accesibles por
URL directa) hasta confirmar en producción; el hub que las enlazaba se reemplazó por esta pantalla.
Fotos/PDF adjuntos vía `fotos.js` (acepta imágenes y PDF, opt-in `pdf:true`).

### Transportes (`ops/chofer.html`) — pestañas En espera / En ruta / Entregado

- **Partes por ítem: una sola regla para fábrica, chofer, oficina y Mi día (Dylan 2026-11-24, caso de las dos barandas: fábrica interna no
  marcaba partes, el chofer recibió solo accesorios y el pedido quedó «entregado» completo).** Módulo `ops/partes.js`: `PARTES_SETS` (espejo
  del cuaderno, por categoría; `categoriaDeTipo(type)` o por el texto del ítem), `partesDeItem`, `listasFabrica` (lo que fábrica marcó;
  `itemsListosFabrica` viejo = todas), `recibidas` (`recibidoPartes`, respaldo `entregaPartes`), `restoPorRecoger` (listas − recibidas),
  `faltaEnFabrica`, `faltaEnObra`, `entregaCompleta`, `estadoEntrega` («Entregado en parte · listo en fábrica sin recoger: … · aún en
  fábrica: …»), `partesTxt`, `partesFabricaHTML` + `PARTES_CSS` (chips por ítem para las dos fábricas), `cambiosParte`/`cambiosItemTodo`/
  `cambiosListoParaCargar` (sin nada marcado = todo; con partes = `listo_para_cargar` si está todo, si no `parcialmente_listo`).
  **Regla**: *un pedido está entregado cuando todas las partes de todos sus ítems llegaron a la obra*; `entregado:true` sigue siendo
  «hubo al menos una entrega», `entregaCompleta`/`entregaFaltan` dicen si falta algo. `envios.js → marcarEntregado(…, {partes})` acumula lo
  recibido (`recibidoPartes` = `entregaPartes`), guarda `entregas[] {partes, resto, completa}` y solo completa el pedido si llegó todo.
  `chofer-pendientes.js → restoPendiente` usa esa regla; `functions/index.js` la espeja (`PARTES_SETS_SRV`, `restoPendienteSrv`) y manda push
  «📦 Entrega en parte» a admin. **Fábrica interna y ALUCUFEL = la misma tarjeta**: chips de partes por ítem (`partesToggle`, `partesTodo`,
  «todo listo»), un solo botón «✅ Listo para cargar» (sin «Parcialmente listo» ni «Marcar ítems listos»; la hoja `?checklist=fabrica` sigue
  escribiendo los mismos campos); al tocar una parte en un pedido ya listo/parcial el estado se recalcula. **Transportes**: «Para buscar»
  agrupado por PARADA (proveedor, `.parada` con botón «En ruta con las N» → `marcarEnRuta(id, extraIds)` preselecciona en el modal del
  viaje), tarjetas de compra compactas (`.compra-card`), «Qué recoger» por ítem (verde listo / gris en fábrica / ✓ en obra), «Entregado»
  siempre activo → recepción por partes prellenada con lo que fábrica marcó (`recepcionPartesHTML`, `rcToggle`, `rcLeer`, `rcResumen`), quien
  recibe = instalador asignado o cliente (datalist; el chofer solo si tiene rol instalador), firma; `confirmarEntrega` → `marcarEntregado`
  con `partes` + `itemStatus.{iid}` 'problema' (faltantes = lo que fábrica marcó y no entregó → alerta roja en el Panel y push a fábrica) o
  'cargado'; un problema anterior se cierra solo cuando esa parte llega (`resuelto`). Lo de fábrica interna sin marcar va plegado
  (`fabricaInternaRowHTML`). Pestaña Entregado: «⚠ Entregado en parte · …» en ámbar. **Panel**: tarjeta `ep:` «Entrega en parte — falta material
  en fábrica» con «Pedir fecha a fábrica» (instrucción `comentarioParaFabrica`) y «Ya lo sé» (`entregaParcialAtendida`); la de `itemStatus` se
  titula «El chofer no recibió lo que fábrica marcó listo» y detalla ítem/faltantes/quién. **Instalación**: línea ámbar con `estadoEntrega` en la
  tarjeta del pedido. **Mi día** (chofer): «Cargar: obra · recoger estructura de B1…», una línea por PARADA de compras (`ref 'parada:'`), sin
  duplicados, los vencidos plegados en «Pendientes antiguos (N)» y fuera las frases del informe dirigidas a gerencia («no mandó parte», «ver
  A2», preguntas). `shared.css`: `overscroll-behavior-x: none` (el deslizar del trackpad ya no navega atrás). Probado con Firestore simulado
  (`ops/_prueba-transportes.html`, borrada) y en Node (`partes.js`, 19 casos): parcial → diferencia → resto → completo. Datos: el pedido de las
  barandas quedó como entrega en parte (accesorios en obra; estructura y vidrios en fábrica interna, `parcialmente_listo`).

- La pantalla se ve como **"Transportes"** (título, tile del Panel de Control), pero el rol
  Firestore sigue siendo `chofer` internamente (`requireAuth(['chofer'])`, campos
  `asignadoChoferEmail`/`asignadoChoferNombre`, nombre de archivo `chofer.html`) — cambiar eso
  implicaría migrar el campo `rol` de usuarios ya existentes en Firestore, no vale la pena solo
  por el texto visible.
- **Pestañas**: "En espera" (`!entregado && !enRuta`), "En ruta" (`!entregado && enRuta`),
  "Entregado" (`entregado === true`) — mismo patrón de tabs que `ops/alucufel/fabrica.html`. La
  pestaña "Entregado" es de solo lectura (sin formulario de recepción/firma ni botones de
  acción), muestra fecha y quién recibió. La query de Firestore incluye `status:'completado'`
  además de `listo_para_cargar`/`parcialmente_listo` para que un pedido ya completado no
  desaparezca de esta pantalla — sigue visible en "Entregado" (mismo criterio que usa
  `ops/alucufel/fabrica.html` con su tab "Enviados", que también guarda `completado`
  indefinidamente; `ops/historial.html` es el lugar para buscar histórico viejo).
- **Botón "En ruta"** (`marcarEnRuta`): el chofer lo marca apenas recoge el pedido — solo
  informativo (badge azul + borde de tarjeta azul), no bloquea ni exige nada para después
  marcar "Entregado".
  **«↩ No va en ruta» (Dylan 2026-11-05, caso Daria — Casa naranjitos marcado por inadvertencia)**: en la pestaña En ruta
  (y en un entregado con «resto en ruta») el botón `quitarDeRuta(id)` deshace la marca de UN pedido: vuelve a En espera
  (`enRuta:false`, campos `viaje*` a null, `enRutaDeshecho {por, fechaISO, viajeId, eraResto}`) y lo saca del viaje
  (`viajes.pedidos/pedidosIds/obras/obrasKeys`, `quitados[]`); si su obra queda sin pedidos a bordo el costo se reparte de
  nuevo entre las obras restantes y se actualiza `viajeCosto/viajeObras` en sus pedidos; si el viaje queda vacío se borra
  con `borrarConRegistro` (papelera). Los demás pedidos del viaje no cambian.
- **Bug real corregido: una Compra Directa entregada quedaba mostrando "Listo para
  cargar/instalar" para siempre.** Causa: `confirmarEntrega()` solo ponía `status:'completado'`
  si `instalado === true` — pero `ops/instalador.html` **excluye explícitamente**
  `docType === 'COMPRA_DIRECTA'` de su cola (esos pedidos, ej. a un almacén propio, nunca pasan
  por instalador), así que `instalado` nunca se cumplía y el pedido se quedaba atascado en
  `status:'listo_para_cargar'` aunque `entregado` sí fuera `true` — cualquier pantalla que
  mostrara el estado leyendo `status` (badges de `ops/historial.html`/`ops/compras.html`) seguía
  diciendo "Listo para cargar/instalar" para siempre. **Arreglo**: `confirmarEntrega()` ahora
  también da por cumplida la condición si `docType === 'COMPRA_DIRECTA'` **o** si un admin ya
  marcó el pedido `sinInstalacion:true` desde `ops/instalaciones.html` (botón "📦 Solo recoger",
  `marcarSinInstalacion()`) — antes ese campo solo se usaba para ocultar el pedido de la lista
  de Instalaciones, no estaba conectado a la lógica de `chofer.html` que decide si el pedido
  queda `completado`. **Pedidos ya atascados de antes de este arreglo** no se corrigen solos —
  hay que cambiarles el estado a mano una vez desde el desplegable de `ops/historial.html`
  (`cambiarEstado`).

### Historial (`ops/historial.html`) — mosaicos agrupados por tipo de documento

- **Caso real reportado**: el mosaico "Completadas" (pestaña Pedidos) mezclaba Fabricaciones y
  Compras Directas completadas sin poder distinguirlas — porque ambos tipos pueden llegar al
  mismo `status:'completado'` (ver `STATUS_OPTIONS_BY_TYPE`), y el filtro de cada mosaico
  original solo miraba `status`, nunca `docType`. El mismo problema, sin reportar todavía,
  existía igual en "Lista para cargar/instalar" (`listo_para_cargar` también lo comparten
  Fabricación y Compra Directa).
- **Arreglo**: cada entrada de `CATEGORIES` ahora puede pedir, además de `statuses`, un `tipo`
  (función que confirma el `docType` — `esFabricacion`/`esCompraDirecta`/`esCotizacion`,
  definidas contra el mismo criterio que ya usa `orderCardHTML`/`STATUS_OPTIONS_BY_TYPE`).
  `matchesCategory(cat, o)` centraliza el chequeo (statuses + tipo), usado tanto por
  `renderTiles()` (conteo) como por `render()` (listado) — antes cada uno repetía la condición a
  mano. **Cada pedido cae en exactamente un mosaico específico** (verificado con casos de
  prueba: ningún tipo+status queda sin mosaico ni matchea dos a la vez).
- **Mosaicos reorganizados en 3 grupos con encabezado** (`CATEGORY_GROUPS`, div
  `.cat-group-label` antes de cada fila de `.cat-grid`) en vez de una sola grilla plana de 7:
  "Todos" queda aparte arriba; **Cotización** (Pendiente, Enviada al cliente); **Fabricación**
  (Pendiente, Parcialmente lista, Lista para cargar, Completada); **Compra Directa** (Lista para
  cargar, Entregada) — 9 mosaicos en total, cada uno de un solo tipo de documento.
  `#cat-grid` pasó de tener la clase `.cat-grid` fija en el HTML a ser un contenedor vacío que
  `renderTiles()` llena con varios `<div class="cat-grid">` (uno por grupo) + sus etiquetas.
- **`progresoExtra()`** (texto inline "Entregado ✓ · Instalado ✓" en cada tarjeta) ahora también
  muestra "🚚 En ruta" cuando `enRuta && !entregado` — coherencia con el badge/estado que ya usa
  `ops/chofer.html` ("Transportes"), sin agregar un mosaico nuevo para eso (evita duplicar la
  granularidad de Transportes acá, que es para auditoría/búsqueda, no para operar el día a día).

### Ficha técnica compartida (visor de solo lectura + checklists)

- `index.html?orderId=X` carga un pedido de Firestore en modo solo lectura
  (`body.readonly-view`) — usado por `ops/order-preview.js` (`openOrderPreview(orderId, role)`,
  modal con iframe). **No reenvía nada al cuaderno local**, solo pinta `orderData.appJSON`.
- `&checklist=fabrica|chofer|instalador` inyecta, por DOM, un recuadro en cada tarjeta ya
  renderizada (`injectChecklist` → `injectFabricaChecklist` / `injectChoferChecklist` /
  `injectInstaladorChecklist` en `index.html`) — **sin tocar ninguna plantilla de tarjeta**:
  - `fabrica`: **por ítem, checkboxes de PARTES** (marco/hojas/vidrios/accesorios, según el tipo)
    — ver "Partes de fábrica" abajo. Escribe `partesFabrica.{id}` (`{marco:true, hojas:false, …}`)
    y **deriva** `itemsListosFabrica.{id}` = true solo cuando TODAS las partes están marcadas.
  - `chofer`: botones Cargado/Problema → `itemStatus.{id}`, **con el resumen de partes de fábrica
    arriba** (qué recoge / qué falta).
  - `instalador`: checklist de etapas por tipo de elemento (`STAGE_SETS`/`getStageSetKey`) →
    `itemStatusInstalador.{id}`.
  - **sin rol** (abrir la ficha desde el Panel/Cotizaciones/Historial): si el pedido ya está en
    flujo de fábrica (`en_fabrica`/`parcialmente_listo`/`listo_para_cargar`/`completado` o hay
    datos de partes), `injectPartesResumen` agrega una caja de SOLO LECTURA con lo que marcó fábrica.
- Este visor se registra **después** de `loadProgress()` (dentro de su propio
  `DOMContentLoaded`) para que el autosave local nunca pise los datos del pedido de Firestore.

#### Modo lectura rediseñado (`buildReadonlyView`, 2026-09-07)

Pedido del usuario con captura real desde el celular del instalador: la ficha era el cuaderno de
edición con los controles escondidos — encabezado de 5 casillas aplastado (nombres cortados),
"Abrir otro proyecto"/"Nuevo proyecto de este cliente" visibles, placeholders "Ref. (ej: PV1)" /
"Ubicación (ej: …)" que parecían campos por llenar, dibujo con aire, checklist al final.
"Proponme mejoras consistentes" → propuesta A (cuaderno) aplicada tal cual:

- `buildReadonlyView(role, orderData)` (script módulo, justo antes del visor `?orderId=`; se llama
  después de `restoreData` y antes de `injectChecklist`): inserta `#ro-header` (pill
  FABRICACIÓN/COTIZACIÓN, obra grande, cliente, línea "📍 ubicación · Material · Acabado · fechas",
  logo chico) antes de `.project-header`; por tarjeta agrega `.ro-head` (Ref grande · tipo ·
  📍 ubicación, solo lo que tenga valor) y `.ro-notes` (solo si la nota tiene texto); llama
  `generateSummary` por si acaso; ajusta el alto de `.drawing-area` a la proporción real del
  viewBox (150–460 px, `fitDrawings` + resize). Pone `body.ro-role-{rol}`.
- **Aviso de riel empotrado en la cabecera de cada tarjeta** (2026-09-18): `avisoRielTarjeta(id)`
  (script clásico, expuesto en `window`) devuelve "Riel empotrado: +55 mm bajo el suelo (E200) → hueco
  2695 mm" para correderas/galandajes sueltos con `penetracionRiel` o las celdas con riel de una
  fachada ("col. 2 …"); `buildReadonlyView` lo pinta como `.ro-riel` (verde, ancho completo) dentro
  de `.ro-head`. El resumen y el dibujo ya lo traían; esto lo destaca para el instalador.
- Los 4 recuadros inyectados (`injectFabricaChecklist/Chofer/Instalador/PartesResumen`) llevan
  clase `.ro-checklist`. **El orden lo da CSS con `order` de flex** (`.item-card` ya es flex
  column): `.ro-head` −4 → vías + dibujo −3 → `.ro-checklist` −2 → `.summary-box` −1 → `.ro-notes` 2
  (2026-09-18, usuario: "primero el dibujo y después la lista de pasos"; antes el dibujo iba al final).
  No se tocó ninguna plantilla de tarjeta.
- CSS bajo **`body.readonly-view:not(.printing-sheets)`** (importante: "Imprimir / PDF" de la
  ficha usa el mismo body → sin el `:not` el PDF perdería encabezado/ref/notas): oculta
  `.doc-type-bar`, `.project-header`, `#header-obra-sel`, `#btn-nuevo-proy-cliente`,
  `.medida-toggle`, `.card-ref-row`, el input de ubicación, `.notes-area`, `.signature-section`;
  texto 14 px y casillas de 22 px en el checklist. `body.printing-sheets` oculta `#ro-header` y
  `.ro-*`. El banner `#perfil-u-banner` (perfil U + resina + tornillos) se oculta para
  `ro-role-fabrica` y `ro-role-chofer`; instalador y sin rol lo ven.
- Como todo vive en el script módulo, `verify.mjs` no lo cubre: probar en navegador simulando
  (`document.body.classList.add('readonly-view'); window.buildReadonlyView('instalador', {docType:'FAB'})`).
- Pendiente del lado sistema (propuesta B, otra sesión): mostrar resina/tornillos/perfil U en la
  tarjeta de obra de `ops/instalacion.html` (el cuaderno tendría que guardar esos totales en el
  pedido al enviarlo) y bajar la barra del modal de `ops/order-preview.js` sin "Reenviar" para
  instalador/chofer.

#### Partes de fábrica (`partesFabrica`, marco/hojas/vidrios/accesorios)

Pedido explícito del usuario: fábrica (ALUCUFEL) necesita marcar **qué partes** de cada ítem está
enviando (una corredera = marco + hojas + vidrios + accesorios), no solo "listo/no listo", y que la
oficina (Panel) y el chofer vean exactamente eso (qué recoger / qué falta). En `index.html`:
`PARTES_SETS` (por categoría de `getCategoriaByType`, con `PARTES_DEFAULT` de respaldo) define las
partes por tipo; `getPartesFabrica(itemState)` las resuelve. `injectFabricaChecklist` renderiza un
checkbox por parte + "Marcar TODAS"; al cambiar, escribe `partesFabrica.{id}` (objeto con claves
ASCII `marco/hojas/vidrios/accesorios/herrajes/perfiles/estructura/tela/mecanismo`) **y**
`itemsListosFabrica.{id}` (booleano derivado = todas marcadas). **`itemsListosFabrica` sigue siendo
la fuente** que leen el flujo `parcialmente_listo` (`ops/alucufel/fabrica.html`,
`ops/fabrica-interna.html`), los badges del Panel y el flag `listo` del chofer — no se tocó nada de
eso. `partesResumenHTML` (chips ✓/○ + "Enviando: … · Falta: …") se usa en la caja de solo lectura y
dentro del checklist del chofer. **Compat**: órdenes viejas con solo `itemsListosFabrica[id]=true`
(sin `partesFabrica`) se muestran con todas las partes marcadas; al tocar una casilla se migran a
`partesFabrica`. CAD (`type:'draw'`) y tipos sin mapear caen a `PARTES_DEFAULT`. `verify.mjs` sí
cubre esto (vive en el `<script>` clásico).

### Clientes/obras: autocompletar y normalización (`ops/clients.js`)

Para evitar que "Pablo" y "PABLO" terminen como clientes distintos (con cientos de trabajos al
año, esto importa): `buildClientMap()` agrupa los `cliente`/`obra` de todos los `orders` ya
existentes sin importar mayúsculas/espacios. Se usa en `ops/compras.html` (datalist +
normaliza al guardar), `ops/historial.html` (datalist en el buscador, que ya era
case-insensitive) e `index.html` (ver "Guardar → Campo NOMBRE DEL PROYECTO con autocompletar",
sección "Proyectos guardados" más arriba).

### Carpetas por obra: navegación Cliente → Obra → Documentos (`ops/historial.html`)

Pedido explícito del usuario: la pestaña mostraba TODOS los documentos de TODAS las obras a la
vez (una lista larga que había que desfilar). Un primer intento la colapsó en un acordeón
(carpetas cerradas por defecto, clic para expandir en el mismo lugar) pero el usuario pidió algo
más parecido al **Panel de Control** (`ops/index.html`): tarjetas (`.card-link`/`.grid`, mismas
clases de `shared.css`) organizadas en 3 niveles, cada uno una pantalla propia dentro de
`#carpetas-list`:

1. **Clientes** (`renderCarpetasClientes`) — un card 👤 por cliente, con cuántas obras y
   documentos tiene en total. Es el nivel de entrada (`carpetaNivel = 'clientes'` al inicio y
   cada vez que se hace clic en la pestaña "Carpetas por obra", ver `setVista`).
2. **Obras** (`renderCarpetasObras`) — al abrir un cliente, un card 📁 por **proyecto** suyo
   (ver "Agrupar por proyecto" más abajo — puede incluir varias obras fusionadas), con la
   cantidad total de documentos y la etiqueta del tipo del documento más reciente. Botón
   "← Clientes" para volver.
3. **Documentos** (`renderCarpetasDocs`) — al abrir un proyecto, la ficha completa de siempre:
   enlaces "Ver ficha"/PDFs/firmas por documento, dentro de un solo `.carpeta` expandido. Si el
   proyecto fusiona varias obras, cada documento muestra además su propio texto de obra original
   (`.carpeta-doc-obra`, ej. "Casa Aarón barandas") cuando difiere del título de la carpeta, para
   no perder esa distinción. Botón "← {Cliente}" para volver.

`renderCarpetas()` sigue agrupando TODOS los pedidos por `cliente+'|||'+obra` (normalizado, ver
abajo) en `carpetasArr` (módulo, sin filtrar) en cada render — sigue siendo la fuente que usan
los 3 niveles.

**Agrupación insensible a mayúsculas/acentos (`normTexto`).** Antes la clave de agrupación era
`.toLowerCase()` a secas, así que "Casa Aarón" y "casa aaron" (mismo nombre, un acento de
diferencia) quedaban en dos carpetas separadas — reportado por el usuario con un caso real
("Casa Aarón barandas" / "Casa arron completivo" / "Casa Aarón" bajo el mismo cliente). La clave
de `carpetasArr` ahora usa `normTexto(s)` (`trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,
'')`, el mismo truco estándar de "descomponer y quitar los diacríticos") en vez de
`.toLowerCase()` — aplicado también al filtro de búsqueda y a la comparación de cliente
seleccionado en `renderCarpetasObras`. Esto solo une carpetas cuyo nombre es **exactamente el
mismo** salvo mayúsculas/acentos — el paso siguiente (`agruparPorProyecto`) es el que junta
nombres genuinamente distintos que son la misma obra.

**Agrupar por proyecto (`agruparPorProyecto`, `mismoProyecto`).** Pedido explícito del usuario:
una obra medida/cotizada en partes (ej. "Casa Aarón ventanas" + "Casa Aarón barandas", o "Altea
Villa 11 ventanas" + "Altea Villa 11 barandas") es UN solo proyecto para el negocio, aunque cada
parte se haya guardado con un nombre de obra distinto — deben verse en la misma carpeta al nivel
de Obras. `renderCarpetasObras`/`renderCarpetasDocs` corren `agruparPorProyecto` sobre las obras
YA agrupadas por `normTexto` de un mismo cliente, uniendo (unión-búsqueda, para que la
transitividad funcione: A+B y B+C → A/B/C juntos aunque A y C solas no calcen) las que
`mismoProyecto(wa, wb)` considera el mismo proyecto, comparando palabra por palabra (nunca por
caracteres — "Casa Bel" nunca matchea "Casa Beltrán"), con dos patrones:
  1. **Extensión**: todas las palabras de la obra más corta calzan al principio de la más larga
     (ej. "Casa Aarón" + "Casa Aarón barandas").
  2. **Mismo largo, difieren solo en la última palabra** (ej. "Altea Villa 11 ventanas" +
     "Altea Villa 11 barandas" — ninguna es prefijo de la otra). Exige al menos 3 palabras: con
     solo 2 ("Villa Marisa" vs "Villa Castillo") la primera palabra sola no es suficiente
     evidencia de que sea el mismo sitio — probado con ese caso exacto para no fusionarlo.
La obra con menos palabras del grupo resultante es la "raíz": su texto es el nombre del
proyecto (el título del card en Obras y el encabezado en Documentos); `rootKey` (el texto de la
raíz, unión de sus palabras normalizadas) es la clave estable que usa `data-okey`/
`carpetaObraSel` para sobrevivir a que el array se reordene entre renders.

**Sin botón de combinar manual.** Hubo un `"🔗 Combinar con otra"` (con `confirm()`, reescribía
`cliente`/`obra` de todos los documentos de una carpeta para unirla con otra) — se quitó a
pedido explícito del usuario una vez que la navegación Cliente → Obra + el agrupado automático
por proyecto (de arriba) dejaron todo lo suficientemente organizado como para no necesitarlo. Si
alguna vez hace falta unir dos carpetas que `agruparPorProyecto` no detecta como el mismo
proyecto, hay que hacerlo a mano editando `cliente`/`obra` de los pedidos correspondientes en
Firestore (no hay una herramienta de autoservicio para eso). **Idea pendiente, pedida
explícitamente por el usuario pero marcada "eventualmente" (no urgente):** una opción para mover
un documento/proyecto a otra carpeta a mano, por si alguna vez queda mal clasificado — no
implementada todavía.

**Navegación por `data-*`, no por texto embebido en el `onclick`.** Los cards de Cliente/Obra
necesitan la clave real (`normTexto(cliente)` / `normTexto(cliente)+'|||'+normTexto(obra)`) para
sobrevivir a que `carpetasArr` se reordene entre renders (por búsqueda, o porque llegó un pedido
nuevo y cambió "el más reciente primero") — un índice fijo apuntaría a otro cliente distinto en
el siguiente render. En vez de interpolar ese texto libre dentro de las comillas del `onclick`
(que rompería el atributo si el nombre trae una comilla doble), el valor va en un atributo
`data-ckey`/`data-okey` (escapado con `esc()`, como cualquier otro texto en el HTML) y
`carpetaAbrirCliente(this)`/`carpetaAbrirObra(this)` lo leen de `this.dataset` — el navegador ya
lo decodifica de vuelta al texto original sin que el código tenga que escaparlo a mano.

`carpetaNivel`/`carpetaClienteSel`/`carpetaObraSel` (módulo) solo se resetean al nivel Clientes
en `setVista('carpetas')` (clic en la pestaña) — un refresco en vivo de Firestore
(`onSnapshot` → `renderCarpetas()`) nunca saca al usuario de la obra que está mirando.

### Integración con Citrus ERP (solo lectura; 2026-09-17/18)

Citrus es el sistema fiscal (facturación, NCF, contabilidad). **Decisión del usuario: Citrus factura, el Panel LEE;
nada del Panel escribe en Citrus** (la casilla "Enviar a Citrus" de CxP está escondida con `CITRUS_ESCRITURA=false`).
**Excepción (usuario 2026-09-26): las COTIZACIONES sí se crean desde el Panel.** `citrusCrearCotizacion` (onRequest,
roles cotizaciones/admin, secretos Citrus): por cada línea crea un ítem de servicio (`POST /v5/item`, `idSecItemTipo: 3`,
igual que hace Anny en la pantalla de Citrus, que crea un ítem por línea) y luego `POST /v5/cotizacion` con TiendaId 1,
MonedaId 1, Tipo 'C', Estatus 'Pendiente Aprobacion', `NombreCliente` libre (+ `ClienteId` si `clientes/{id}.citrusId`),
`Monto` sin ITBIS e `Impuesto1` = 18 % solo si se pide; detalles `{ItemId, DocSec, ItemDescripcion, ItemPrecio,
ItemCantidad, Impuesto1, Nota, Estatus:'N', EstatusDespacho:'S'}`. Vendedor: `usuarios/{email}.citrusVendedorId`, si no
coincidencia del nombre del usuario con `vendedor/extraccionDatos` (prod: 2 Andrea, 3 Dylan, 5 Rolanny/Anny, 4 Mabelin,
6 Sara), si no 1. Devuelve id, número (`Nombre` del reporte, ej. "Cotización #590"), PDF Base64 (`GET
/v5/cotizacion/{id}/reporte`) y deja rastro en `citrusCotizacionesPanel`. `entorno:'test'` en el body fuerza testapi.
Probado de punta a punta en testapi el 26/09 (ítems 4 y 5, Cotización #1). Primer botón: «🍊 Crear cotización en Citrus» en
`ops/calculador-precio-venta.html` (líneas = telas + transporte; cliente con datalist de `clientes`). Las FACTURAS siguen
siendo solo de Citrus.
Todo vive en `functions/index.js` (bloque Citrus) y en `ops/citrus.html` (sección 4 "Importar de Citrus al Panel").
- `citrusRead`/`citrusWrite`: puente genérico (token en secretos `CITRUS_TOKEN`/`CITRUS_TOKEN_PROD`, entorno
  `CITRUS_ENV` en `functions/.env`, hoy `prod`). Token JWT directo en `Authorization`, sin "Bearer".
- `importarDeCitrus({entidad, aplicar, desde, …})` (núcleo) ← `citrusImportar` (botones, admin) y
  `citrusSincronizarDiario` (6:30/12:30/17:30 RD, solo en prod; registro en `citrusSync/{fecha}` y `/ultimo`;
  `citrusSincronizarAhora` a pedido). Entidades → colección: `cliente`→`clientes/{nombre}` (enlace por
  citrusId/documento/nombre, solo rellena vacíos), `suplidor`→`proveedores`, `factura-suplidor`→`contaMovimientos/
  citrus-fs-{Id}` (solo CxP a crédito), `diario`→`contaMovimientos/citrus-dj-{Id}` (gastos de banco/Gasto/asientos/
  cargos con débito 5xxx-6xxx; concepto/beneficiario/NCF parseados del texto; categoría = cuenta contable),
  `banco`→`bancosMovimientos/citrus-bk-{asiento}-{línea}` (cuentas vinculadas por `bancosCuentas.citrusCuenta`;
  saldoInicial 0 → saldo = contable), `factura-cliente`→`contaMovimientos/citrus-fc-{Id}` (ingresos; fiscales vs
  proformas; líneas; fecha de cobro deducida de `recibo` por cliente: exacta o 'estimada' FIFO), `cxc`→`contaCuentas/
  citrus-cxc-{Id}` (facturas 'Facturada'; se saldan solas al cobrarse). `resumenClientesCitrus` escribe
  `clientes/{id}.citrusResumen` (ventas, última, por cobrar, anticipo) que muestra `clientes.html`.
  Ítems/productos NO se importan (decisión: son líneas de cotización sin código).
- Reglas fijas: nunca borra; nunca duplica (citrusId → NCF → fecha+monto solo contra registros MANUALES, nunca entre
  importados); anuladas no se crean y si se anulan después el concepto recibe "⚠ ANULADA en Citrus"; Citrus manda en
  los campos fiscales, el Panel conserva concepto/categoría/notas/comprobantes editados; `cobradoManual:true` en un
  ingreso protege un cobro confirmado a mano; `igualJSON` compara con claves ordenadas (Firestore reordena mapas).
- `citrusReportes` (admin o contable): estado de resultados + detalle + balance + serie mensual de un periodo, tal
  cual Citrus; lo usa "📊 Cifras oficiales de Citrus" en `contabilidad-reportes.html` con "📄 Informe PDF"
  (jsPDF+autotable). Los reportes operativos del Panel (`contabilidad-reportes`, `ventas-reportes`) suman SIN ITBIS
  (`monto − itbis`).
- **Tablero del ERP** (`ops/erp.html`, "Hoy en ARTAL", 2026-09-18): lee `tablero/erp` (lo escribe `tableroErp()` en cada
  sync: mes en curso, mes anterior, año, dinero disponible por cuenta, pendientes con terceros y 12 meses, todo de los
  reportes oficiales de Citrus) + conteos en vivo de `orders`/`instalaciones` (cotizaciones, fábrica, listos, agendados).
- Trampas: `extraccionDatos` pagina de 1000 (`request.indiceDePagina`) — LEER TODAS las páginas (el diario tiene
  3.800+); `cuenta-contable` y `factura-suplidor` `/buscar` paginan de 25 (`xxxWhere.cantidadPorPagina`);
  `hoySantoDomingo()` devuelve `{fecha, domingo}`; un parche python con `assert` fallido no escribe el archivo →
  verificar con grep antes de desplegar. Detalle histórico en la memoria `artal-citrus-erp-integracion`.

### Parte diario: seguimiento, costo de obras e informe de cierre (2026-09-22)

- **Tres pantallas, tres públicos.** `ops/parte-diario.html` es SOLO el formulario del encargado (Wilson/Miki;
  admin puede hacerlo "como" alguien con `?vista=encargado&como=EMAIL&fecha=`). Gerencia usa
  `ops/parte-diario-seguimiento.html` (admin: estado del día por encargado, qué hizo el equipo, 14 días,
  ⚙️ encargados/supervisor/desde/bloqueo plegado; `rrhhConfig/parteDiario`). Los costos viven en Contabilidad:
  `ops/contabilidad-obras.html` (por obra = mano de obra + transporte, por persona, informes de cierre, CSV).
- **Viajes del camión** (`viajes/{id}`): en Transportes, "En ruta" abre un modal con vehículo, recorrido (rutas
  del calculador + locales, km editables, ida y vuelta) y qué otros pedidos van en el mismo camión. Costo =
  combustible (`config/preciosCombustible`, MICM) + desgaste + peajes + fijos del día (seguro+depreciación/365),
  repartido a partes iguales entre las obras a bordo (`obras[].costo`, `obrasKeys`); cada pedido guarda
  `viajeId/viajeCosto/viajeObras`. Catálogos duplicados de `ops/calculador-obra.html`: si cambian tarifas, cambiar
  los tres archivos. Regla del usuario: solo cuentan los viajes del camión cargado con material.
- **Informe de cierre**: Cloud Function `informeObraAlCompletar` (trigger `instalaciones`, `estado` pasa a
  `completado`) escribe `informesObra/{instalacionId}` (partes con ese `obraKey` desde el informe anterior de la
  obra + viajes + total + acumulado), manda un mensaje interno (`mensajes`, remitente "Sistema ARTAL") a los admins
  activos con push y enlace `historial.html?cliente=&obra=` (Historial abre la carpeta sola y muestra los informes
  dentro). `obraKey` = norm(cliente)|norm(obra) (misma normalización en parte-diario, chofer y la función).
- **Regla única de "misma obra"** (`ops/obras-util.js` ↔ `mismaObra()` en functions/index.js; si cambia una, cambiar la
  otra): mismo cliente y nombre igual / prefijo / ≥ 2 palabras significativas en común con el mismo número si lo hay.
  La usan el informe de cierre (partes, viajes, informes previos, pedidos), Historial (`mismoProyecto`, regla 3) y
  Costo de obras (filas por proyecto, "incluye: …"). Caso real 2026-09-22: "Villa 11 barandas" vs "ALTEA VILLA 11
  barandas/ventanas" dejaba el informe en 0. **Presentación**: el mensaje a gerencia es un resumen de 6 líneas con
  enlace a `ops/informe-obra.html?id={instalacionId}` (tiles mano de obra / transporte / total, tablas por persona,
  día, viaje y pedidos, avisos de qué faltó y "↻ Recalcular" → `informeObraRecalcular`, admin/contable; borra el
  mensaje anterior y regenera). `informesObra` guarda `obrasIncluidas`, `otrasObrasCliente`, `resumen`, `detalleTexto`.
  **Deploy de functions**: el módulo Inbox exige los secretos `WHATSAPP_*` (creados con valor `PENDIENTE` el
  2026-09-22 hasta que se configure Meta) y `WHATSAPP_GRAPH_VERSION` en `functions/.env`; sin eso el deploy
  no-interactivo aborta — leer el log y confirmar `EXIT 0` antes de depender de un deploy.
- **Jornada de instalación = 9 h** (usuario 2026-09-22; antes 8): `rrhhConfig/parteDiario.horasJornada = 9` manda y
  `JORNADA_H = 9` es el respaldo en parte-diario, seguimiento, costo de obras y `generarInformeObra`. Costo por hora =
  costo por día de RRHH ÷ 9; extras = horas por encima de 9 al 135 %; el parte nuevo carga 9 h por persona. Los partes
  enviados antes del cambio se recalcularon (`jornadaRecalculada`) con el costo por día vigente en RRHH ese día.
- **Feriado que SÍ se trabaja** (usuario 2026-09-22, ej. jueves 24/09 Las Mercedes): gerencia lo avisa en el comunicado de
  Mensajería marcando «🗓️ se trabaja un feriado» + fecha (lista de `rrhhFeriados`); el mensaje guarda `feriadoTrabajado` y
  se escribe `rrhhFeriadosTrabajados/{fecha}`. Todas las piezas lo leen: `parte-gate.js` (bloqueo), `parte-diario.html`
  (se exige el parte, aviso «Feriado trabajado»), seguimiento, aviso de Instalación, `recordarParteDiario` (push 6:00/6:30),
  y el COSTO: ese día todas las horas al `factorFeriado` (2 = 200 %, recargo legal) en Costo de obras y en el informe de
  cierre, sin sumarle el de extras. Regla nueva `rrhhFeriadosTrabajados` (publicar a mano).
- **Bloqueo por parte pendiente** (`ops/parte-gate.js` desde `requireAuth`): ventana de 7 días laborables, hoy cuenta
  desde las 6:00 pm; NO bloquea `parte-diario.html` ni `chofer.html` (Wilson es chofer: entregar no espera al parte;
  `SIN_BLOQUEO_PARTE` en auth-common.js). El encargado corrige sus partes hasta 6 días laborables atrás; un día pendiente de la ventana del bloqueo
  siempre se puede cargar (`ajustarMinFecha`); los avisos del formulario e Instalación usan la misma ventana de 7 días.
- **Horas al validar el trabajo → parte BORRADOR (usuario 2026-09-27: «los informes salen en 0 porque el parte llega a las 6 pm»).**
  En Instalación, marcar «completado» (`cambiarEstado` y la biometría) abre `#modal-val`: quiénes estuvieron (RRHH con rol
  instalador/ayudante, prechecados los asignados + quien valida) y horas SIN prellenar (usuario 27/09: «deja en 0 por defecto y obliga a poner otro número»: no se completa con una persona marcada en 0). Se escriben como líneas
  `{tipo:'obra', obraKey, obraLabel, horas, costoHora, origenValidacion: instId}` en `partesDiarios/{fecha}_{encargado}` del
  encargado dueño (`encargadoParaParte`: el usuario si es encargado, si no un encargado asignado, si no el jefe). Si el parte
  no existe se crea con **`borrador: true`** (nota vacía, `creado` provisional). **Un borrador NO es parte enviado**: lo ignoran
  parte-gate, el aviso de Instalación, `recordarParteDiario`, Seguimiento («⏳ Borrador en curso» / «✗ Falta (hay borrador)»),
  `puntos.js` y `diasPendientes`/`incluidoPorOtro` del formulario; Costo de obras e informes SÍ lo suman (horas reales).
  **Ventana de horas (video del usuario 2026-10-01, Miki atascado)**: la lista incluye a TODO el equipo de obra, también al
  jefe de parte (Wilson) aunque el parte sea de otro encargado (antes se lo excluía y Miki no podía marcarlo); el aviso de
  «escribe las horas» se muestra DENTRO de la ventana (`#val-error`, `valError()`), no solo como alert; la casilla de horas es
  amarilla, 16 px (sin zoom en iOS) y recibe el foco al abrir.
  `parte-diario.html` carga el borrador (líneas «✓ validado» + resto del equipo con obra por elegir) y al Enviar quita
  `borrador` y pone `creado` = hora real del envío. «Sin horas ahora» completa sin líneas (comportamiento anterior).
  Re-validar el mismo trabajo reemplaza sus líneas (`origenValidacion`). `instalaciones.horasValidacion*` guarda copia.
- **Recálculo automático del informe de cierre**: `informeObraAlCambiarParte` (trigger `partesDiarios`) y
  `informeObraAlCambiarViaje` (trigger `viajes`) buscan `informesObra` de los últimos 45 días cuya obra calce (`mismaObra`) con
  las líneas/obras tocadas, borran su mensaje y regeneran con `generarInformeObra(id, inst, {push:false})`. Así un parte o viaje
  que llega después de completado el trabajo ya no deja el informe en 0.
- **Gastos fijos de pago automático**: `contaRecurrentes.pago === 'automatico'` → la función
  `gastosFijosAutomaticos` (7:30 am RD) crea el movimiento sola el día de pago; los manuales siguen con
  "Registrar este mes".

### Costo de obras: MOTOR ÚNICO `ops/costo-obras.js` (Dylan 2026-12-27, «empieza por el motor único… que todo se conecte»)

Análisis previo: informe https://claude.ai/artifact/P98dk4iTbRzTjMy4M8G6Rb (13 informes de cierre en 0, 241 h de obra sin informe, 8 viajes
con obras que no casaban, extras por parte en vez de por día, dos fórmulas copiadas que ya diferían: factor 1 en pantalla vs 1,35 en el
servidor). Causa de fondo: el costo se colgaba de un TEXTO «Cliente — Obra» escrito en cuatro sitios; ahora se cuelga del TRABAJO.
- **`ops/costo-obras.js`** (ESM, importa `obras-util.js`): `DEFAULTS` (jornada 9, extras 1,35, feriado 2, divisor 23,83), `configDe(cfg)`,
  `costoHoraFicha`, `costearLineas({partes, costosPartes, empleados, config, feriadosTrab})` (extras **por persona y DÍA sumando todos los
  partes**; taller/oficina/transporte reparten la jornada pero van a «general»; `borrador` marcado; costo congelado → línea vieja → ficha),
  `resolverTrabajo(item, trabajos)` (`trabajoId` → pedidos a bordo ↔ `orderId/orderIds` → `mismaObra`; con varios trabajos de la misma obra
  gana el que cubre la fecha, luego el abierto, luego el más reciente: `elegirPorFecha`), `agruparCostos({lineas, viajes, trabajos,
  enPeriodo})` → `{grupos, general, viajesSinObra}`, `informeDe({trabajo, lineas, viajes, trabajos, desde, hasta})` (mío = mi `trabajoId`,
  o mi pedido, o sin ids por nombre con ESTE trabajo), `fechaCierreDe` (último día trabajado), `huellaParte`/`huellaViaje`,
  `TRABAJOS_SIN_INFORME` (medicion, levantamiento, preparacion_taller) y `esTrabajoSinInforme`.
- **El servidor usa el MISMO archivo**: `functions/sync-compartido.js` copia `ops/obras-util.js` y `ops/costo-obras.js` a
  `functions/compartido/*.mjs` (predeploy en `firebase.json`; `--check` falla si están desactualizadas; las copias van en git); `index.js`
  (CommonJS) las carga con `motorCosto()` = `import()` memoizado. **Regla: toda fórmula de costo vive en `ops/costo-obras.js`; en
  `index.js` no se escribe ninguna.** `generarInformeObra`: `costearLineas` + `informeDe` sobre `trabajosParaMotor()` (instalaciones
  proyectadas); el PRIMER informe se fecha el **último día trabajado** (`fechaCierreDe`, nunca después de hoy ni antes del informe
  anterior) y guarda `fechaValidacion`; el mensaje dice «Trabajo realizado hasta el … · validado el …» y avisa de horas en borrador;
  `motor:'costo-obras.js'` en el doc. `informeObraAlCompletar` salta `esTrabajoSinInforme`. Recalculan también
  **`informeObraAlCongelarCosto`** (partesCostos; corrige la carrera con `congelarCostoParte`) e **`informeObraAlCambiarFeriado`**
  (rrhhFeriadosTrabajados); `huellaLineasObra` mira todas las líneas con horas (taller/transporte reparten extras); `recalcularInformesDeObras`
  casa por `trabajoId`, por pedido del viaje o por nombre. 🔴 Deploy pendiente.
- **Partes con id**: `parte-diario.html` (`obrasDisponibles` guarda `trabajoId` del trabajo —abierto antes que cerrado, luego el más
  reciente—; `elegirObra`, `prellenarHoras` y el envío lo escriben en cada línea de obra; «Otra obra (escribir)» lo deja vacío) e
  `instalacion.html` (horas al validar: `trabajoId: c.id`). Las líneas anteriores no lo tienen y caen a la regla de nombre.
- **Regresión** (`scratchpad/motor-test.mjs`, datos reales): 66 de 70 informes reproducidos al centavo; los 4 restantes son extras por día
  (Nathalie, YURI) y dos informes viejos que estaban MAL en Firestore (Ducret 30/09 y Anahata 25/09 se generaron antes de que llegara el
  parte del día y nunca se recalcularon). Casos sintéticos: 6 h + 6 h en dos partes = 3 extras al 135 %; taller reparte la jornada; feriado ×2.
- **Pantalla `ops/contabilidad-obras.html` reescrita sobre el motor** (Dylan «dale, constrúyelo», maqueta
  https://claude.ai/artifact/CjU9dNNHgLPUJxsJcbZyKK): no calcula nada a mano (`costearLineas` + `agruparCostos`). Periodo (este mes, mes
  pasado, 90 días, año, todo, desde/hasta; partes y viajes se suscriben `where fecha >= desde`), buscador (obra, cliente, persona, PRY),
  chips Todas / Abiertas / Cerradas / Con avisos, KPIs, bloque **Avisos** (viaje sin obra reconocida → select de trabajos + «Asignar», solo
  admin: escribe `viajes/{id}.obras[i].trabajoId` y el servidor recalcula; trabajo completado sin informe o con horas después del informe →
  «Generar / Recalcular informe» (`informeObraRecalcular` con ID token); borrador; sin costo; sin trabajo reconocido), tabla por obra con
  estado del trabajo, «incluye: …», PRY y columna Informe, detalle con partes (costo/h, parte de, borrador, feriado), viajes («asignado») e
  informes, pestañas Por persona (obras ya agrupadas), **Costo general** e Informes (los generados con la fórmula anterior se marcan),
  CSV con trabajo y «SIN OBRA RECONOCIDA», nota del costo por hora. `estados.js` para la etiqueta del trabajo. Probada con Firestore simulado
  por import map y los datos reales (asignar viaje, filtros, pestañas, periodo «todo», buscador).

- **Almacén / taller PARA una obra y viajes internos (Dylan 2026-12-27: «si se trabaja en almacén para una obra que quede registrado;
  si es limpiar u organizar, general»)**: una línea de parte de tipo `taller` o `almacen` puede llevar `obraKey/obraLabel/trabajoId`
  (`TIPOS_CON_OBRA`, `lineaConObra`) → el motor la cuenta en la obra con `lugar:'taller'|'almacen'`; sin obra va a costo general. En Mi
  día, al elegir Taller o Almacén se abre «¿para qué obra?» (`abrirObraParaLugar`: «Trabajo general del almacén», la lista de obras u
  «Otra obra»); el chip dice «📦 Almacén · para Cliente — Obra». Un viaje cuyo destino es el almacén / taller de ARTAL (`esDestinoInterno`:
  cliente «artal» + obra almacén/taller/oficina) es **transporte interno** (`viajesInternos`, `transporteInterno`; pestaña Costo general),
  nunca «sin obra» ni de una obra. **Reparto entre varios trabajos de la misma obra** (`elegirPorFecha`): el que cubre la fecha (21 días
  antes de su primera fecha → cierre + 2 días) y, entre varios, el que cerró antes; los viajes se resuelven CON su fecha. La pantalla usa
  `resolverTrabajo` del motor en `perteneceA` (misma lógica). Admin tiene «↻ Recalcular los N informes del periodo» en la pestaña Informes.
- **Datos corregidos el 27/12 (con OK de Dylan, script `scratchpad/corregir.py`)**: viajes asignados por `trabajoId` (Jean louis, MDSGE →
  Lomita, Salome NAMI SUSHI, GABOR — ALOHA 1 → Aloha, ASVASTA → trabajo de enero, Jean Pierre → trabajo nuevo); «ALTEA — Altea 11» →
  «Nolwenn y Lionel — ALTEA VILLA 11» (partes, viajes, 5 pedidos); Katana → «Vanessa — Katana Sushi» (2 trabajos, partes, viaje, 4 pedidos);
  las 71 h de «Almacén Artal» → actividad `almacen` sin obra; Gabord = GABOR (personal): los viajes del 14 y 21/12 NO llevaron el material
  (quitado de los viajes con el costo repartido de nuevo; los 2 pedidos vuelven a «por recoger» con `entregaDeshecha`); Aloha parte 1/2 +
  parte 2 = UN trabajo `MnqbepFAjqHSYPCKsCoo` «Villa Aloha-1 (Gabor) Fabricacion» (misiones, comentarios, fotos, pedidos y equipo unidos;
  la parte 1/2 en la papelera); trabajos nuevos `jeanpierre-vidrio-insulado-2026` (completado 28/09, cot. 569, reemplazo en taller) y
  `asvasta-cilindros-2027` (pendiente 15/01/2027). Tras ello: 0 viajes sin obra reconocida.

### Feriados trasladados al lunes (Ley 139-97) — caso del lunes 9/11/2026 (2026-11-12)

Wilson tuvo que rellenar el parte del lunes 9/11 (feriado: Constitución, 6/11 viernes → se celebra el lunes 9) porque `rrhhFeriados` tenía
el 6/11 nominal: el viernes 6 se trabajó normal y el sistema trató el lunes como laborable (push 18:00/18:30, bloqueo de parte-gate,
partes «ausente» de Wilson y Miki, 4 ausencias en `rrhhAsistencia` desde esos partes, −10 puntos a cada uno). **Código**
(`ops/rrhh-asistencia.html`): `feriadoObservado(fecha)` — movibles `01-06, 01-26, 05-01, 11-06, 08-16` (este último no en año de toma de
posesión, `y % 4 === 0`): martes/miércoles → lunes anterior, jueves/viernes → lunes siguiente, sábado/domingo se quedan; `agregarFeriado`
y `cargarFeriadosRD` guardan `fecha` = observada + `fechaOriginal` + `trasladado:true` y la lista dice «(trasladado del vie 6 nov)». Todos
los consumidores (parte-gate, recordarParteDiario, puntos, Instalación, Coordinador) leen `fecha`, así que basta con la fecha observada.
**Datos**: la corrección del doc `LzeFWc5fdCGgiivAWdqq` (6/11 → 9/11), el borrado de los 2 partes «ausente» del 9/11, de las 4 ausencias
de RRHH y de los 2 eventos `__parte__2026-11-09` (−10) requieren permiso explícito de Dylan (el clasificador bloqueó las escrituras).

### Feriados: calendario cargado hasta 2027 y cargador para cualquier año (2026-11-12 noche)

Dylan: «asegúrate de manera definitiva de que ya no saldrá absolutamente nada los próximos feriados». Auditoría: TODO lo que exige o
evalúa el parte lee `rrhhFeriados.fecha` (observada) y respeta `rrhhFeriadosTrabajados`: `recordarParteDiario` (18:00/18:30 y el aviso
de las 17:30), `parte-gate.js`, `puntos.js` (`esLaborable`), `coordinadorInformeDiario` (no publica), `parte-diario.html` /
`parte-diario-seguimiento.html` / Instalación (aviso), Caja y Panel (arqueo). El único hueco era el CALENDARIO: solo estaba cargado 2026
(lista escrita a mano en `cargarFeriadosRD`) → el 1/1/2027 el sistema habría exigido el parte. Hecho: los 12 feriados de 2027 cargados
ya trasladados (Reyes → lun 4/1, Duarte → lun 25/1; Viernes Santo 26/3; Corpus 27/5; Trabajo, Constitución y Navidad caen en sábado y se
quedan), y `cargarFeriadosRD` ahora genera cualquier año (`feriadosRD(y)` con `pascua(y)` para Viernes Santo y Corpus) y carga este año y
el próximo (botón «Cargar feriados RD (este año y el próximo)» en RRHH → Asistencia). Cada diciembre basta con pulsarlo. Mi día en un
feriado no trabajado ya no fuerza «Cerrar el día» a las 15:00 (`feriadoHoy` en `vistaInicial`). Datos del 9/11 limpiados del todo
(partes, asistencia, puntos y `partesCostos` huérfanos).

### Misiones por obra + fotos en la conversación (2026-11-12)

Dylan (captura de Vero solucentro — Jardines de la bonita): «agregar a este mismo trabajo un nuevo trabajo… permitir a un trabajo ya
creado agregarle más misiones, eso evita crear más trabajos de la misma villa» y «que las fotos aparezcan en el texto directamente en
el momento que se suben».
- **Misiones** (`instalaciones.misiones[] {id, titulo, estado 'pendiente'|'terminada', creadoPor, creadoEmail, fechaISO, terminadaPor,
  terminadaFechaISO}`): en `jobCardHTML` bloque «🎯 Misiones de esta obra · n de m terminadas» (`misionesHTML`, `misionesGuardar` relee el
  doc y escribe el array + movimiento): ✓ por misión (`misionToggle`), «+ Agregar» (`misionAgregar(id, titulo?)`: una misión nueva en un
  trabajo completado lo REABRE pendiente sin fecha, y quita `enPausa`), ✕ solo oficina (`misionQuitar`). «Obra terminada» con misiones
  pendientes pide confirmar (`cambiarEstado`). Fila compacta: chip «🎯 N misiones». **«+ Trabajo»**: al elegir en el buscador o en «Obra
  existente» un trabajo ABIERTO aparece `#tr-mision-sug` («ya tiene un trabajo abierto… ➕ Agregar como misión», `trAgregarMision`) para
  no duplicar la villa. **Mi día**: el plan muestra «N misiones: …» y en «Cerrar el día» la obra (Terminada/Pausada) lista sus misiones
  pendientes como fichas «terminadas hoy» (`resMision`, `item.misionesHechas[]`); `aplicarObras` las marca terminadas (todas si la obra
  queda terminada). Coordinador: `trabajo().misiones` «PENDIENTE: … · terminada: …». Datos: Jardines de la bonita (`fT9NUMEGk0JJnWtGFHvp`)
  recibió 2 misiones (terminar el techo grande; desmontaje de vidrios y prensas de suelo para que el cliente cambie las cerámicas).
  **«+ Agregar» que no agregaba + detalle y fotos por misión (Dylan 2026-11-21, captura «Escribe qué hay que hacer» con texto escrito)**:
  causa = el botón leía la casilla en el clic, pero al tocarlo la casilla perdía el foco, un snapshot repintaba la tarjeta vacía y el botón
  leía nada. Ahora el borrador vive en `misionBorr[jobId]` (título, detalle, archivos, detalle abierto; oyente `input` global para
  `mision-nueva-*`/`mision-det-*`), `misionesHTML` lo vuelve a pintar tras cada repintado, el botón lleva `onmousedown preventDefault`
  (no roba el foco) y tras guardar se quita el foco y se llama `renderJobPanel()` para que la misión se vea al instante. Enlace
  «＋ Agregar detalle o foto» (`misionMas`) abre textarea de detalle + «📷 Foto» (`misionAdj`/`misionQuitarAdj`, miniaturas pendientes);
  `misionAgregar` sube con `subirFotos(files, 'instalaciones/<id>')` y guarda `m.detalle` y `m.fotos[] {url, tipo, nombre, por}` SOLO en
  la misión (no en `fotos[]` de la obra: una foto `img` en la galería haría que `instalacionActividad` pasara el trabajo a en_proceso).
  La fila muestra el detalle y las fotos (`.coment-fotos`, el visor usa el título `.mtitulo` como pie). `misionEnviando` evita el doble
  envío; botón «⏳ Subiendo…». Probado con Firestore simulado (`ops/_prueba-misiones.html`, borrada): texto conservado tras repintar,
  clic y Enter envían, detalle + foto guardados, título vacío avisa sin guardar.
- **Conversación tipo WhatsApp (Dylan 2026-11-12, «si escriben "listo, ventana instalada" y suben foto, la foto se sube justo después
  y con un clic se agranda»)**: el compositor del hilo lleva «📷 Foto» (solo `instalaciones`) + «Enviar ➤»; los archivos elegidos se ven
  como miniaturas pendientes (`hiloPend`, `hiloAdjuntar`, `hiloQuitarAdj`) y `hiloEnviar` sube con `subirFotos` y escribe UN mensaje
  `{texto, fotos[]}` (texto vacío → «📷»), sumando las fotos también a la galería `fotos` del trabajo en el mismo `updateDoc`.
  **Visor** `#foto-lb` (`lbAbrir/lbCerrar/lbMover`, delegación de clic en `.coment-fotos a` y `.fotos-thumbs .foto-thumb a` con `<img>`;
  PDF/documentos siguen abriendo aparte): pantalla completa, ‹ › entre las fotos del mismo mensaje o de la galería, pie «Miki · fecha ·
  1 / 2», Esc/flechas. Probado con una página temporal (borrada). Jardines de la bonita: misión del techo grande marcada terminada
  (según foto y comentario de Miki) y misión nueva «Techo reinstalado (estructura de madera frente a la piscina)».
- **Todas las fotos dentro de la conversación (Dylan: «siguen apareciendo arriba»)**: la tarjeta del trabajo ya NO lleva la galería ni el
  botón «Agregar foto/PDF» arriba; `hiloHTML` arma una línea de tiempo con los mensajes y las fotos de `fotos[]` que no estén en ningún
  mensaje, cada una en su momento de subida (`fotoFechaISO`: el nombre del archivo en Storage lleva el epoch en ms, `…%2F1792416081715_x.jpg`),
  agrupando en un bloque «📷 N fotos · fecha» las subidas con menos de 10 min de diferencia; sin fecha reconocible van al principio.
  Borrar (✕ sobre la foto) solo oficina. Los pedidos (`orders`) conservan su galería.
- **Fotos en el hilo**: `ops/fotos.js` `__subirFotos` llama al gancho `window.__alSubirFotos(coleccion, id, nuevas, campo)` si existe;
  Instalación lo define (`fotos.js?v=20261112`): cada subida a `instalaciones` añade un mensaje a `comentariosInstalador` con `fotos[]
  {url, tipo, nombre}` y texto «📷 N fotos»; `hiloHTML` pinta las fotos dentro del mensaje (`.coment-fotos`, 150×110, abren en pestaña).
  Push y `instalacionActividad` lo tratan como un comentario más. Guía `guia-instalacion-02` (apartados «Misiones» y «Fotos»).

### Reuniones: autoguardado y «atrás» que no saca de la página (2026-11-12, reunión de Miki perdida)

Dylan: «las preguntas no las veo enteras, tengo que deslizar hacia los lados, y si lo hago fuerte me echa la página hacia atrás y
pierdo todo el proceso de la reunión». Diagnóstico: la pregunta era un `<input>` de una línea (deslizar dentro + llegar al borde =
gesto «atrás» de Safari) y el editor vivía solo en memoria; además el `onSnapshot` de `rrhhReuniones` llamaba `render()` también en
`vista === 'editar'`, reconstruyendo el formulario y perdiendo lo tecleado desde la última acción. Lo de Miki no llegó a Firestore
(el doc solo tenía el guion de la noche anterior). Cambios en `ops/rrhh-reuniones.html` (área reuniones, hechos desde la sesión de
sistema con OK de Dylan): (1) pregunta en `<textarea class="preg-q">` que crece (`autoAlto`, también en `resize`; sin ancho no mide);
(2) **autoguardado**: cada `input`/`change` pasa el DOM a `edit` (`leerEdit`), deja copia en `localStorage.artal_reunion_borrador`
y 1,5 s después escribe en Firestore (`autoGuardar`: una reunión nueva se crea con `addDoc` en el primer autoguardado y pasa a
«Editar»; `autoguardada` = ms; una sola escritura a la vez, `autoPromesa`/`autoPendiente`; reintento al volver `online`); estado
«✓ Guardado hh:mm» en `.autosave`; `tocado()` encola el guardado al agregar/quitar bloques; «Guardar y cerrar» espera al autoguardado
en curso (si no, una nueva se creaba dos veces) y crea el recordatorio; «← Salir» (antes Cancelar) guarda lo último y sale; (3) el
snapshot NO repinta en `editar`; (4) **trampa del atrás**: `armarTrampaAtras()` deja un `pushState` al entrar, `popstate` en edición
lo vuelve a poner y muestra un toast; `soltarTrampaAtras()` al salir/guardar; `beforeunload` avisa si hay algo sin subir; (5) banner
«Reunión de X con texto sin subir» en inicio (`borradorBannerHTML`, solo si falló la nube: Continuar / Descartar). Probado en
local con Firebase simulado (`ops/_prueba-reuniones.html`, borrada) a 390 px: pregunta en 2 líneas sin scroll lateral, foco
conservado tras el guardado, 2 escrituras por 2 ediciones, atrás → sigue en la reunión, Salir → timeline.

### Fotos: quién la subió (2026-11-12)

`requireAuth` deja `window.__fotoAutor {nombre, email}` y `fotos.js` (`subirFotos`) graba `por`/`porEmail` en cada foto, PDF o
documento subido desde cualquier pantalla. En la conversación de la obra (`hiloHTML`) el bloque de fotos sueltas dice «📷 Miki · 3
fotos · fecha» (`autorFoto`: `por` grabado o, en las fotos viejas sin autor, quien escribió en el hilo (no gerencia) dentro de ±15 min
de la subida); los bloques solo se agrupan si son del mismo autor; los mensajes con fotos copian `por` en cada foto.
`fotos.js?v=20261112b` en Instalación.

### Obras: abrir al llegar, cerrar al irse — obligatorio desde el parte (2026-11-12)

Dylan: «obligar al equipo a usar los botones: hoy llegan, pulsan retomar, hacen lo que se debe hacer y antes de irse marcan
terminado o "volvemos otro día" (con un nombre más serio)». Nombres finales en Instalación: pendiente «▶ Empezamos hoy»; en proceso
«✅ Obra terminada» (principal), «▶ Retomamos hoy» (`retomarHoy`: fecha = ahora + `retomas[{hoy:true}]`, en_proceso/inicioReal si
faltaban, movimiento «Retomamos hoy») y «⏸ Pausar obra» (`toggleRetomar`/`retomarJob`, movimiento «Obra pausada: vuelven el …»).
**La obligación vive en Mi día**: en «Cerrar el día» (paso 1, «¿Cómo quedó el día?») cada ítem `inst:` lleva tres estados
`estadoObra` = terminada | pausa (+ `regreso` AAAA-MM-DD, fichas Mañana / El lunes / fecha) | nofui (+ motivo); `pasoSiguiente(1)` y
`enviarParte` exigen todos, y si el parte trae horas en una obra abierta que no estaba en lo previsto la añade y vuelve al paso 1.
Tras guardar el parte de HOY, `aplicarObras(items)` escribe en `instalaciones` lo mismo que los botones: terminada → completado
(`validadoPor/validadoFecha/estadoPor/estadoFecha`, `cerradoDesde:'parte'`) y el trigger `pedidoSigueTrabajo` cierra el pedido;
pausa CON fecha → `fecha` = regreso 08:00, `retomas` arrayUnion (`desde:'parte'`), en_proceso + inicioReal si faltaban, asignado el que envía;
pausa SIN fecha (opcional, Dylan: «no siempre sabrán cuándo podrán retomar») → `fecha: null`, `enPausa:true`, `pausadoDesde/Por` (sale
del plan diario y de los pendientes hasta «Retomamos hoy» o una fecha; en Instalación botón «Sin fecha todavía» = `pausarSinFecha`;
`retomarHoy`/`retomarJob` ponen `enPausa:false`);
movimiento en `movimientosInstalaciones` en ambos casos. El acuse nocturno (`parteAcuseCoordinador`) y el informe matinal
(`coordinador.js` `previsto[]`) distinguen «obra TERMINADA / PAUSADA (vuelven el …) / no fueron». Guías `guia-instalacion-02` y
`guia-parte-diario-01` actualizadas. Probado en `?demo=midia`: Niza → completado, Plaza Manuela → en proceso con fecha del lunes.

### «Gestionar el día» sin candado (2026-11-12 noche; sustituye al candado de la sección siguiente)

Dylan, al ver el botón «Cerrar el día · a las 5:30» en el demo de la mañana: «¿por qué a las 8 am le permitiríamos cerrar el día? mejor
cambiar "cerrar el día" por gestionar el día, para que se puedan ir rellenando informaciones eventualmente», y sobre el candado: «cancela
esto; lo que importa es que se pueda volver desde la pantalla hacia atrás o desde Mi día pasar a cerrar». Hecho en `parte-diario.html`:
la vista `cerrar` se llama **«Gestionar el día»** (título, botón `#btn-ir-cerrar` visible todo el día, recorrido demo, notas de
movimientos «desde Mi día»); se quitaron `pintarCierreFijo`, el `popstate` con `pushState`, el `beforeunload`, el toast de `setVista('plan')`
y la línea `#cierre-fijo`. Se conserva el BORRADOR local (`guardarCierre`/`restaurarCierre`, clave `artal_midia_cierre_*`) y `cierreEnCurso`
solo decide que `vistaInicial` abra en «Gestionar el día» si hay algo a medias. **Trampa real**: los oyentes `input/change/click` que
guardan el borrador van en fase de CAPTURA (`true`): el `onclick` de un chip repinta el paso y en burbujeo el botón ya no cuelga de
`#v-cerrar` (`closest` → null → no se guardaba); solo «funcionaba» antes porque `renderResumen()` fallaba en el onclick. Guía
`guia-parte-diario-01`: apartado «GESTIONAR EL DÍA: A CUALQUIER HORA». Lección de método: cuando Dylan pone dos opciones sobre la mesa,
recomendar y preguntar, no elegir por él (memoria `feedback-opciones-sobre-la-mesa`).

### «Cerrar el día» fijo hasta enviar, con borrador en el teléfono (2026-11-12, caso Miki) — CANDADO RETIRADO la misma noche, ver arriba

Dylan: «la página Mi día que el equipo tiene que llenar mañana y tarde necesito que esté fija, que no se pueda quitar hasta terminar el
proceso; Miki estaba rellenando, le dio a algo sin querer, se le cerró y ya no sale». Causa: el cierre (paso, obras, dos líneas, horas,
nota) vivía solo en memoria y la página tenía tres salidas sin aviso (flecha ‹ a Instalación, «Mi plan» del menú, gesto «atrás»). En
`ops/parte-diario.html` (bloque junto a `irCerrar`): `guardarCierre()` escribe en `localStorage` (`artal_midia_cierre_<email>_<fecha>`:
`{t, paso, resumen, lineas, nota}`) 250 ms después de cualquier `input`/`change`/`click` dentro de `#v-cerrar` o `#sheet` y en cada
`setPaso`; SOLO para el encargado (no admin, no vista previa) y el parte de HOY en pasos 1–3 (`cierreAplica`). Al primer guardado el
cierre queda **en curso** (`cierreEnCurso`, `pintarCierreFijo`): se ocultan la flecha ‹, «📋 Mi plan» (`#btn-mi-plan`) y la fecha
(`#p-fecha-wrap`), aparece la línea «🔒 Se va guardando en tu teléfono · para salir, termina y toca Enviar parte» (`#cierre-fijo`),
`setVista('plan')` se rechaza con un toast (`toastMd`), `popstate` repone el `pushState({cierreFijo:1})` y `beforeunload` avisa.
`restaurarCierre(ex)` (desde `cargarParte`, tras `prepararResumen`) fusiona el borrador sobre el parte cargado (ítems por `ref`, líneas
completas conservando las `origenValidacion` del borrador de Firestore, nota, paso) y `vistaInicial` abre directo en «Cerrar el día» a
cualquier hora si hay cierre en curso; si el parte de hoy ya se envió DESPUÉS del borrador (`ex.resumen` y `actualizado > t`), el
borrador se descarta. `enviarParte` → `limpiarCierre()` al confirmar el `setDoc` (se liberan flecha, menú y atrás). Probado en
`?demo=midia` a 390 px: toque → guardado y bloqueo; recarga en paso 2 con texto → vuelve al paso 2 con el texto y las obras marcadas;
recarga en paso 3 → horas y obra elegida en la hoja; atrás → toast y sigue; enviar → clave borrada y flecha visible. Lo tecleado por
Miki el 12/11 antes de este cambio no se guardó en ningún sitio (no es recuperable).

### Auditoría completa del sistema (2026-11-12 noche → 13): fallos, fricción y capa «Mi día» en todo ops/

Dylan: «auditoría completa: fallos, procesos complicados, mejoras; obra maestra al 100 %; todo el sistema con la línea de Mi día:
botones sencillos, claros y visibles, textos concisos». Método: chequeo mecánico propio (`scratchpad/auditoria/mecanica.mjs`: sintaxis de
los 92 HTML + 26 módulos, manejadores inline sin función en `window`, enlaces rotos, ids duplicados, imports de Firestore sin importar,
colecciones sin regla) + 5 revisores por área (obra, oficina, ERP/RRHH, servidor/reglas, transversal) + 5 ejecutores con archivos
disjuntos. Criterio y reglas de los ejecutores en el scratchpad (`CRITERIO.md`, `EJECUTOR.md`); preguntas para Dylan en
`preguntas-dylan.md` (35). Commits: bb19687 (urgentes), 2cf5653 (obra), 8efd862 (oficina), 774ac0c (servidor), 98eedd1 (ERP+transversal).
**Fallos reales encontrados y corregidos**: Mi día con `?bloqueo=1` (a donde parte-gate manda al encargado con parte pendiente desde las
6 pm) quedaba VACÍA (`#tab-parte` no existía desde el rediseño) — probable causa de «Wilson no ve bien la página»; en Mensajería las
casillas «Requiere firma» y «Se trabaja un feriado» no llegaban al mensaje (`let` del módulo asignados desde `onchange`); los chips de
motivo/regreso/misión del paso 1 no se marcaban (`renderResumen` fuera de `window`) y, al arreglarlo, el borrador local dejaba de
guardarse (oyentes en burbujeo con el botón ya repintado → ahora en CAPTURA); los lectores del informe podían dar órdenes al
Coordinador; «Empezamos hoy»/reprogramar no sacaban la obra de Pausadas; «No está listo» del chofer sin motivo; la Hilux no completaba
«solo recoger»; cierre manual escribía `fechaEntrega` (nadie la leía); PIN saltable con `?embed=1`; botones Volver que rebotaban a
no-admin; mapas de estado con códigos crudos y textos engañosos; fechas en UTC; `callerAdmin` sin mirar `activo`/`cuentaPrueba`;
correos personales y cédulas en el repo público (correos → `rrhhConfig/coordinador` y `envios`; `firma.html` pendiente de decisión).
**Estándar aplicado**: `ops/estados.js` (`etiquetaPedido`/`etiquetaTrabajo`, único diccionario de nombres de estado);
`envios.js` `marcarEntregado()` (única escritura de Entregado: Transportes, Instalación, Mi día); un `.btn-primaria` por vista o
tarjeta, secundarios `.acciones-sec`, administrativo en `details.mas`; textos de ayuda ≤ 1 línea (el detalle va a las guías de la
Academia); capa móvil general en `shared.css` (`?v=20261113`: inputs 16 px, botones ≥ 44 px, tablas con scroll; excluye Mi día);
consultas acotadas en Panel, ERP, Calendario, Compras, Producción, Costo de obras, Seguimiento y triggers (ninguna pantalla baja una
colección entera). Índices compuestos creados por API: `mensajes(tipo, fecha)` e `instalaciones(estado, validadoFecha desc)`.
**Pendiente de Dylan**: deploy de functions (lista en el informe; afecta a casi todo `index.js` → `firebase deploy --only functions`),
pegar `firestore.rules`, y las 35 decisiones de `preguntas-dylan.md` (cotización no aprobada, firma del chofer, huella vs Obra
terminada, Sara/contable, qué ve ALUCUFEL por regla, firma.html, mosaicos del Panel, nombres «Terminada/En obra», etc.).
**Corrección 13/11 (Dylan: «en ningún momento di la orden de quitar esto»)**: la auditoría quitó los segundos botones «🏠 Panel» de 13
páginas y Sara (Panel en `paginasExtra`) se quedó sin camino al Panel y al Calendario; restaurados tal cual (9168acd). Regla: una auditoría
no elimina botones/enlaces/páginas sin pedirlo, y los accesos se comprueban contra `usuarios` reales (memoria `feedback-no-quitar-sin-orden`).
**Trampa nueva**: `chatBot` solo acepta `Origin` del sitio (artaldominicana.com y la Pages del repo del sitio) → la maqueta b2b local
ya no puede usar el bot. Verificación: sin sesión solo se probó Mi día (demo) y la sintaxis/handlers de todo; las pantallas con login
las verá Dylan o se prueban con una clave de espejo renovada.

### «The client has already been terminated» en iPhone → reconexión sola (2026-11-20, caso Miki)

Miki, en la conversación de una obra (Instalación) desde Safari iOS, tocó «Enviar» y salió «No se pudo enviar: The client has already
been terminated». Es Firebase: Safari cierra el almacén local (IndexedDB) de una pestaña que lleva un rato en segundo plano, el SDK apaga
el cliente de esa pestaña y desde ahí toda lectura/escritura falla hasta recargar. Nada en `ops/` llama a `terminate`. Dylan eligió
(opciones 1 + 4): `ops/firebase-config.js` exporta `clienteTerminado(e)` y `reconectar()` (toast «🔄 Reconectando…» + `location.reload()`,
tope de una recarga cada 30 s vía `sessionStorage.artal_reconexion`) y un `unhandledrejection` global que recarga cualquier pantalla si
ese error se escapa. `instalacion.html` `hiloEnviar`: con ese error guarda `{col, id, texto}` en `sessionStorage.artal_hilo_reintento`,
recarga y, al volver, deja el texto en la casilla (`hiloBorradores`), abre la obra (`abrirJob`) y avisa «✅ Conectado de nuevo… toca
Enviar» (fotos elegidas NO sobreviven a la recarga). Los demás errores salen en español (`errorHumano`: sin conexión / sin permiso /
texto técnico). No se cambió la caché persistente multi-pestaña.

### Mi día para todo el equipo + chips que no se marcaban (2026-11-12 noche)

Dylan: «habilita la página Mi día a Roosevelt (como instalador) y a Emerson como ayudante, que puedan ver el programa del día cada día»
y «en su página principal, donde encuentran el botón Mi día». (1) `parte-diario.html`: `requireAuth(['instalador','ayudante'])`
(también en `paginas.js`); `soloPlan()` = no admin, no vista previa y no está en `rrhhConfig/parteDiario.encargados` → `vistaInicial`
abre siempre en «Mi plan», sin botón «Cerrar el día» (`irCerrar` lo ignora); el parte sigue siendo de los encargados. (2) Instalación:
botón amarillo `#btn-mi-dia` (`.btn-primaria`, enlace a `parte-diario.html`) arriba de `<main>`, visible a instalador/ayudante/chofer
no admin; el enlace del menú ☰ sigue. (3) Informe matinal: `functions/coordinador.js` `LECTORES` (Miki, Roosevelt, Emerson) se suman a
`destinatarios` del mensaje `informe_coordinador` (la regla de `mensajes` solo deja leer al destinatario); `coordinador-chat.js` manda
la contestación del chat solo a `DESTINATARIOS` + quien preguntó (los lectores no reciben el hilo). Deploy pendiente de Dylan
(`coordinadorInformeDiario`, `coordinadorInformeAhora`, `coordinadorRespuestaProcesar`). **Bug real del rediseño del 11/11**: los chips
del paso 1 (motivo, «¿Qué día vuelven?», misiones) llaman `renderResumen()` desde el `onclick` y la función no estaba en `window` →
guardaban el valor pero NO se pintaban seleccionados (parte de «se nos hizo difícil»); ahora `window.renderResumen` y las dos cajas de
texto usan `resTexto(k, v)`. Guía `guia-parte-diario-01`: apartado «QUIÉN VE MI DÍA». Pendiente de decisión de Dylan: «Gestionar el día»
(botón visible todo el día) y si el candado del cierre aplica solo desde las 15:00.

### Revisión de los partes de Miki y Wilson (2026-11-12) → tres arreglos en «Cerrar el día»

Dylan: «verifica los datos rellenados por Miki y Wilson, identifica posibles fallos o procesos mal hechos». Fallos del SISTEMA
corregidos en `ops/parte-diario.html`: (1) `aplicarObras` marcaba «en proceso» con `inicioReal` = hoy una obra PENDIENTE a la que
nadie fue solo por elegir «Pausada» (Riviera Coson 2 y Aridia Portillos quedaron «en proceso desde el 12/11»): ahora `yaEmpezada`
(en_proceso o inicioReal) decide; una obra sin empezar sigue pendiente (con fecha nueva o `enPausa`) y el botón del paso 1 dice
«📅 Otro día» + «sin empezar · ¿fueron hoy?» en vez de «⏸ Pausada». (2) Los recordatorios marcados «✓ Hecho» en el paso 1 no se
aplicaban (solo las obras) y volvían a salir al día siguiente: `aplicarObras` ahora completa las `citas` con la misma escritura que
`regCitaHecha` (`completadoDesde:'mi-dia'`). (3) `enviarParte` avisa con `confirm` si una persona tiene dos filas en la misma obra
(una «✓ validado» + otra escrita a mano → horas dobles; pasó el 5/11 con Yunairy ×2 para Miki/Emerson y Jade ×2 para Wilson).
Fallos de DATOS vistos (corrección con OK de Dylan): Miki 12/11 cargó 8 h a «Almacén Artal» cuando fue a montar la puerta en AMARES
(camino del Limón) y Miki 5/11 cargó 8 h a «MIRKO — COCOLOBA» (obra cerrada el 13/10) mientras Emerson iba a «STEVE Y ALAIN — Villa
Cocoloba». Al cerrar el día, Miki puso «Pausada sin fecha» a sus 8 obras abiertas → todas con `enPausa:true` (desaparecen del plan
de todos hasta «Retomamos hoy»).

### Mi día: menos frenos en «Cerrar el día» (2026-11-12 noche, Wilson y Miki «se nos hizo difícil»)

Revisión a 360 px (Android) y 390 px: sin desbordes, botones ≥ 40 px, inputs 16 px → el problema era de FLUJO, no visual. Cambios en
`ops/parte-diario.html`: (1) abrir la pantalla ya no crea el borrador ni bloquea (`setPaso` solo guarda si `cierreEnCurso`; antes el
`guardarCierre()` de `setPaso` arrancaba el candado nada más abrir a las 15:00). (2) `planDeHoy` marca `opcional` las obras «en
proceso» sin cita para hoy y los recordatorios vencidos; en el paso 1 van plegados en `details.mas` «Otras obras abiertas (N) · toca
solo si estuviste hoy» y sin respuesta = sin cambios (no bloquean `pasoSiguiente(1)` ni `enviarParte`, y no se guardan en
`resumen.items`). Lo previsto para hoy (agendado, atrasado, entregas, material) sigue siendo obligatorio. (3) `prellenarHoras()` (al
pasar al paso 3): si nadie tocó las filas, cada persona recibe una fila por obra marcada Terminada/Pausada en el paso 1 con la jornada
repartida (redondeo a 0,5 h); las filas «✓ validado» no se tocan. (4) La hoja «¿dónde estuvo?» pone las ACTIVIDADES (taller, almacén,
oficina, transporte…) arriba y las obras debajo (antes quedaban al fondo tras 10 obras). Instalación: mosaico «⏸ Pausadas · en espera
de volver» incluye `enPausa` (y Hoy / Sin fecha las excluyen); `fechaTxtJob` dice «⏸ En pausa desde el … · hasta nuevo aviso».

### Capa de claridad en todas las pantallas (2026-11-12)

Dylan: «revisa todo el sistema y opera mejoras similares en todas las áreas: procesos más claros, cortos y sencillos; eficiencia,
fluidez y rapidez; que mañana cada persona entienda cómo proceder». Hecho esta noche, con el mismo lenguaje que «Mi día»:
- **`ops/shared.css` (bloque «CAPA DE CLARIDAD» al final, versión `?v=20261112` en las 86 páginas)**: cabecera de UNA línea (52 px,
  sticky, logo 26, título con elipsis; en ≤ 640 px se ocultan el nombre de usuario y los textos de 🔔/⏻/‹, quedan iconos de 36 px);
  `.actions button` 48 px y 15 px; **`.btn-deshacer` pasa a texto subrayado a lo ancho** (secundario que no compite); clases nuevas
  para todas las pantallas: `.btn-primaria` (amarillo ARTAL, ancho completo), `.acciones-sec` (fila de secundarios como texto azul),
  `details.mas` («⋯ Más opciones» plegado). Probado con una página de prueba temporal en móvil y escritorio (borrada).
- **Instalación (`jobCardHTML`)**: UNA acción principal por estado — pendiente «▶ Empezamos hoy»; en proceso «✅ Terminamos»
  (`cambiarEstado(id,'completado')`, abre la ventana de horas) — y secundarios como texto («🙋 Lo tomo yo», «↩ Volvemos otro día»
  = `toggleRetomar`, «🔔 Recordatorio»); el `admin-row` (select de estado, reprogramar, editar, eliminar) va dentro de `details.mas`
  (abierto para oficina, plegado para el equipo). La fila de acciones del pedido (`orderCardHTML`) pasa a `.acciones-sec`.
- **Transportes**: `.btn-enruta` amarillo (principal al cargar), «Entregado» verde (principal al descargar), «No está listo» / «No va
  en ruta» como texto por la capa común; «Entregado» deshabilitado en gris plano.
- Guías `guia-instalacion-02` y `guia-transportes-01` con el apartado «CAMBIO 12/11/2026». El comunicado al equipo quedó redactado
  para que Dylan lo envíe (no se mandó solo: es un mensaje en su nombre).
- Pendiente (segunda vuelta, misma lógica): pantallas de oficina (Cotizaciones, Compras, Historial, Panel) y Fábrica interna; no se
  tocaron esta noche porque no se pueden verificar sin sesión (espejos con clave vencida).

### «Mi día»: plan + pendientes de registro + resumen del día en el parte (2026-11-11)

Dylan (tras la reunión de seguimiento de Wilson): «que su parte diario lo haga directo en la sesión del Coordinador: a las 5:30 le aparece
el recuadro, lo rellena y pone "lo que se pudo cumplir hoy" y "lo que no se cumplió"; de ahí el Coordinador me hace el informe matinal;
mismo proceso para Wilson y Miki, cada uno por su lado, y se cruzan». UN SOLO ENVÍO: todo vive en `ops/parte-diario.html` (título «Mi día ·
Parte diario de obra», enlace de Instalación «📋 Mi día · Parte diario»), solo para el encargado que está viendo su propio parte (no admin):
- **Arriba `#mi-dia`** (`renderMiDia`): el informe matinal de hoy dirigido a él (`mensajes` tipo `informe_coordinador`, consulta
  `destinatarios array-contains` + filtro en memoria; si el texto nombra a la persona se muestran sus líneas y el completo plegado; abrirlo o
  verlo escribe el MISMO acuse que Mensajería, `acuses.<clave> {leido, fecha, desde:'mi-dia'}` → puntos y seguimiento lo cuentan igual), los
  avisos del Coordinador de ayer/hoy, **🎯 Previsto hoy** (`planDeHoy`: trabajos asignados agendados hoy / atrasados / en proceso sin retoma
  futura; recordatorios asignados hasta hoy; si tiene rol chofer: pedidos en ruta por entregar, listos por cargar (`esMioPedido`: sin chofer o él,
  no externo/hilux/contratista) y pedidos de material en estado `chofer`) y **🧹 Pendientes de registro** (`pendientesRegistro`: pedido ≥ 1 día
  en ruta → botón «Entregado ✓» `regEntregado` (entregado, fechaEntregado, recepcionInstalador, entregas[], `entregadoDesde:'mi-dia'`);
  trabajo ≥ 5 días en proceso sin retoma → enlace a Instalación; recordatorio vencido → «Hecho ✓» `regCitaHecha` (completadoPor / completada)).
- **Abajo `#resumen-dia`** (`renderResumen`, antes de la nota): una fila por cosa prevista con ✅ / ❌ (`resumenActual.items {ref, label, hecho,
  motivo, nota}`; ❌ abre el select `MOTIVOS` material/cliente/otra_obra/lluvia/personal/oficina/transporte/otro + detalle) y dos cajas «✅ Lo que se
  pudo cumplir hoy» / «❌ Lo que NO se cumplió hoy». En el parte de HOY `enviarParte` EXIGE: todo marcado, motivo en cada ❌ y las dos cajas (≥ 3
  caracteres; «Nada» vale). Se guarda en el MISMO doc: `partesDiarios.resumen {items[], cumplido, noCumplido, fechaISO, por}`; al reabrir un parte
  con resumen se muestra tal cual; si el plan crece durante el día se suman ítems sin perder lo marcado. Correcciones de días pasados no lo exigen.
- **Servidor** (`functions/index.js`): `parteDiario1730` (onSchedule 17:30 L–S) = `recordarParteDiario(false, texto)` con el aviso «Antes de salir:
  parte y resumen del día»; `parteAcuseCoordinador` (onDocumentWritten partesDiarios): parte no borrador con `resumen.fechaISO` ≠ `acuseCoordinador`
  → mensaje `aviso_coordinador` SIN IA («Recibido, Wilson. Tu parte … llegó a las 17:42: N personas, X h. Cumplido: … No cumplido: … (motivo).
  Mañana tienes a tu nombre: …») y marca `acuseCoordinador`. `functions/coordinador.js`: `parte()` lleva `resumen {cumplido, noCumplido, previsto[],
  enviadoA}` y `FORMATO_INFORME` pide cruzar los resúmenes de Wilson y Miki entre sí y con el plan de ayer, citando sus palabras. Deploy pendiente
  de Dylan: `firebase deploy --only functions:parteDiario1730,functions:parteAcuseCoordinador,functions:coordinadorInformeDiario,functions:coordinadorInformeAhora`.
- Guía `guia-parte-diario-01` actualizada. Probado en `?demo=1` (plan, ❌ con motivo, validación en tres pasos, envío). Sin reglas nuevas (todo son
  colecciones que el instalador ya escribe: partesDiarios, orders, citas, acuses de mensajes).
- **Rediseño visual 2026-11-12 (Dylan: «pantalla cargada que cansa la vista»; maqueta aprobada)**: la página es ahora «Mi día» con dos
  vistas (`vista` plan | cerrar, `setVista`; `vistaInicial`: plan antes de las 15:00 para el encargado, cerrar desde las 15:00, con
  `?cerrar=1` (push de las 17:30), `?fecha=` o para admin). Cabecera compacta `header.hd` (‹, logo, título/fecha, avatar que abre `#menu`
  con fecha/encargado/Mi plan/cerrar sesión). **Plan** (`renderMiDia` → `#mi-dia`): tarjeta «Tu plan de hoy» = líneas del informe matinal que
  nombran a la persona (sin «Ayer…», sin el prefijo «Wilson →») + lo del sistema que no esté ya en esas líneas, con punto azul/rojo/gris;
  «Ver el informe completo ›» abre la hoja `#sheet` (y acusa); «Te falta cerrar» (`pendientesRegistro` → `{titulo, sub, accion, fn|href}`)
  con botón redondo Entregado / Hecho / Retomar; «Del Coordinador» = último aviso. **Cerrar el día** en 3 pasos (`setPaso`, barra `.steps`;
  `pasoSiguiente(1|2)` valida): 1 `#paso1` «¿Qué se hizo hoy?» una tarjeta por ítem con ✓ Hecho / No y fichas de motivo; 2 `#paso2` «En dos
  líneas» (`#res-cumplido`, `#res-nocumplido`) + «Mañana tienes»; 3 `#paso3` «Horas del equipo»: por fila chip de obra/actividad (toca →
  `abrirObraSheet` con obras agrupadas + actividades), − / + sobre un `<input number>`, ✕ = quitar; `abrirPersonaSheet`, Igual que el último,
  nota plegada; CTA «Enviar parte y resumen» → `#paso-ok` (check grande). Días pasados sin resumen entran directo en el paso 3. Colores en
  variables `--md-*` con tema claro por defecto y oscuro por `prefers-color-scheme` (Dylan vio la maqueta en oscuro y la aprobó así: sigue el
  ajuste del teléfono). `shared.css` sigue cargado (login/widgets) pero `body`/`header` se sobrescriben.
- Revisión de eficiencia (noche del 12/11): `renderMiDia` agrupa los repintados en 60 ms (al arrancar llegan 15 snapshots); «Entregado» de
  Mi día aplica la misma regla que Transportes (compra directa / «solo recoger» → `status: completado`); la tarjeta del pedido en
  Instalación conserva «🙋 Lo tomo yo» como botón principal. **Pendiente**: la suscripción a `mensajes` (`destinatarios array-contains`)
  baja todos los mensajes de la persona (≈ 90 para Wilson); acotarla por fecha exige un índice compuesto `mensajes(destinatarios
  CONTAINS, fecha)` que hay que crear en Firebase Console o con `firebase deploy --only firestore:indexes` (no hay archivo de índices).
- **Simulación guiada `parte-diario.html?demo=midia`** (sin login; para presentarla al equipo): el modo demo trae un día completo
  (informe matinal de ejemplo, trabajos de hoy/atrasado/en proceso, pedido en ruta, recordatorio vencido, material al chofer) y una barra
  inferior con 12 pasos (`PASOS`, `tourGo(n)`, «🔊 Leer» con `speechSynthesis` es-MX): 7:50 informe → previsto → pendientes → un toque
  Entregado/Hecho → durante el día → 5:30 aviso (banner simulado) → ✅/❌ con motivos → horas → enviar → acuse del Coordinador (inyectado en
  el store demo) → informe de mañana cruzado → fin. Los nombres del demo son solo de pila (Wilson/Miki) con correos y sueldos ficticios.
  Video narrado (voz Paulina de macOS + ffmpeg de `imageio-ffmpeg`, pantallas del tour a 750×1624) entregado a Dylan el 11/11 por el chat.

### Puntos del equipo y encuesta de satisfacción del cliente (2026-09-24)

Primer paso del sistema de Nivel / bonificaciones (memoria `artal-nivel-rango-gamificacion`). Ledger `puntos` (ya lo
alimentaba la Academia) + `puntosConfig/general` {visibleEquipo, desde, horaLimiteParte, diasVencido, reglas{…}} +
`puntosConfig/ultimaEvaluacion`. **Modo silencioso**: `visibleEquipo=false` → el equipo ve "Próximamente" en
`ops/puntos.html` y no hay enlace; admin ve todo. Solo cuentan eventos con `fechaEvento ≥ desde` (24/09/2026);
el total puede ser negativo.
- `functions/puntos.js` (fábrica montada en index.js): `puntosEvaluarDiario` (23:45 RD) → `evaluarDia(D)` escribe eventos
  con id determinista `{emailKey}__{tipo}__{ref}` (idempotente): `parte` (a tiempo / tarde / falta; incluido en el parte de
  otro encargado = cumplido; el veredicto de un día no cambia si el parte llega después), `trabajo` (completado el día
  agendado / 1 día / 2+; solo asignados con rol de obra), `trabajo_vencido` (una vez, > diasVencido), `msg` (comunicados
  de 48–72 h: acuse < 24 h / sin acuse; se saltan `informe_obra` y `encuesta`). `puntosEvaluarAhora` (POST admin {fecha}).
  `encuestaAlCompletar` (instalación → completado, cliente no interno) crea `encuestas/{token}` + `instalaciones.encuestaToken/
  Url/Estado` y avisa a los asignados; `encuestaRespondida` aplica `encuesta{1..5}` a cada asignado (origen `cliente`),
  marca `puntosAplicados`, escribe `instalaciones.encuestaGeneral` y manda Mensajería + push a admins (tipo `encuesta`).
- **Enlace corto (usuario 27/09: «no diga -sudo.github.io/mesures-artel…»)**: `encuestaAlCompletar` genera un código de 8
  caracteres (sin 0/O/1/I/L) y la URL `https://artaldominicana.com/e/CODIGO`; en el repo del sitio `artaldomrd-sudo/artal-web`
  (dominio) hay `e/index.html` + `404.html` que redirigen a `ops/satisfaccion.html?t=CODIGO` (commit 92e1315 de ese repo,
  hecho desde la sesión de sistema con permiso). Las encuestas anteriores conservan su enlace largo, que sigue funcionando.
- `ops/satisfaccion.html?t=TOKEN`: página PÚBLICA (sin sesión, sin shared.css) ES/EN/FR: estrellas general + puntualidad /
  limpieza / trato, ¿recomendaría?, comentario, nombre. Reglas: `encuestas` get público por id, update solo pendiente →
  respondida con `respuesta` acotada (`respuestaEncuestaValida`); `puntosConfig` admin; `puntos` create también admin
  (puntos manuales `supervisor`).
- `ops/puntos.html`: admin → 👥 Equipo (ranking, puntos manuales con motivo, borrar evento), ⭐ Encuestas (WhatsApp `wa.me` /
  copiar), ⚙️ Reglas (visibleEquipo, desde, valores, "Evaluar esa fecha ahora"), 👤 vista de cada persona. Equipo → solo lo
  suyo. Enlace `#link-puntos` en el menú de Instalación (admin siempre; equipo cuando visibleEquipo). Tarjeta del trabajo
  completado: bloque «⭐ Encuesta al cliente» (WhatsApp con teléfono de `clientes` si existe, copiar) o estrellas si respondió.
  Guía `guia-puntos` en la Academia con `roles:['admin']` hasta que se active; entonces quitar esa restricción.
- **Ayudantes también ganan (usuario 2026-09-27, caso Emerson: nunca lo asignan en la agenda pero sí está en el parte).**
  (1) «Quien está en el parte, cuenta»: `trabajo` y `encuesta` van a los asignados Y a toda persona con horas en el parte
  (enviado o borrador) de esa obra (`personasEnObra`, `mismaObra`, ventana desde el día agendado hasta el cierre / +2 días;
  las líneas se enlazan por `rrhhEmpleados.correo`). `encuestas.participantes` guarda a quién se aplicó.
  (2) `jornada` (por día y persona, desde los partes del día): **día trabajado** +2 por aparecer con horas en algún parte,
  sin importar cuántas (usuario 27/09: «hay que hacerlo de manera más genérica», el parte solo recoge obras registradas y
  muchos días van a sitios que no son obra), horas extra +1 si el total del día pasa la jornada; `falta` −5 si un día
  laborable está 'ausente' en `rrhhAsistencia` (registro manual de gerencia) sin horas y sin `rrhhPermisos` aprobado.
  **El parte diario NO alimenta RRHH con presencias ni horas (usuario 27/09)**: es información de obra (costos, dónde
  estaban); se quitó la escritura de presente/horasParte en `rrhhAsistencia` (los 39 registros viejos `origen:'parte_diario'`
  se borraron el 28/09, respaldo en el scratchpad). **Sí llega la AUSENCIA (usuario 28/09)**: persona con línea 'ausente' y
  sin horas → `rrhhAsistencia/{empId}_{fecha}` estado 'ausente'; por eso `falta` en puntos lee solo `rrhhAsistencia`. Lo
  demás compartido con RRHH es el feriado trabajado. La nómina la hace la contable con sus propios datos.
  (3) `valoracion`: en `#modal-val` de Instalación cada persona marcada lleva 👍 / 👌 / ⚠️ (motivo obligatorio con ⚠️, nunca
  la fila propia) → `valoracionesEquipo/{instId}_{empleadoId}` → trigger `valoracionEquipoAplicar` escribe +3 / 0 / −3
  (id determinista: cambiar la valoración reemplaza el evento). (4) Al revés, `valoracion_enc`: en la tarjeta del trabajo
  completado, quien trabajó (asignado o con horas validadas) y no es el encargado ve «🤝 ¿Cómo se portó X contigo?» 👍/👌/⚠️
  (⚠️ pide comentario) → `valoracionesEncargado/{instId}_{emailKeyAutor}` → `valoracionEncargadoAplicar` da +3 / 0 / −3 al
  encargado (`encargadoDelTrabajo`: validadoPorEmail → horasValidacionParte → asignado que es encargado de parte).
  **SIEMPRE anónimo entre ellos (usuario 27/09: «crearía muchos conflictos»)**: las dos colecciones solo las leen admin y el
  autor (regla `valoracionPropia`, excluidas del read general), el detalle del evento no nombra a nadie («El encargado del
  trabajo…» / «Un compañero…»), el `ref` del evento inverso lleva un hash del autor (los docs de `puntos` los lee cualquier
  usuario con sesión) y el comentario del ayudante solo lo ve gerencia (desplegable «🤝 Cómo valora el equipo a sus
  encargados» en 👥 Equipo de puntos.html). Límite: con un solo ayudante en el trabajo, el encargado puede deducirlo.
  Reglas nuevas: jornadaCompleta, jornadaMedia, horasExtra, faltaSinPermiso, valoracionBien, valoracionFlojo,
  valoracionEncBien, valoracionEncFlojo. Verificado 27/09 corriendo `evaluarDia` localmente sobre un puente REST
  (scratch `fsrest.cjs`, el Admin SDK no acepta la credencial de firebase-tools para Firestore): Emerson +10 por Anahata
  «contado por tus horas en el parte». (La primera versión exigía jornada completa/media y daba 0 casi siempre porque los
  partes cargan 3–4 h por persona y obra; por eso se volvió genérica.)
- Pendiente acordado: repartir las horas "Transporte" del chofer entre las obras de sus viajes del día (usuario 24/09,
  todavía sin confirmar). Transportes NO entra en los puntos por decisión del usuario. Pendiente «más adelante» (usuario
  27/09): punteo mañana/tarde con GPS (memoria `artal-punteo-gps-pendiente`).

### Calculador de precio de venta (`ops/calculador-precio-venta.html`, 2026-09-26)

Enlazado desde Cotizaciones (rol `cotizaciones`). Una línea por producto; la primera es **Tela de mosquitera**: ancho × alto
(mm) + cantidad → precio de venta grande, con detalle (m², corte real del rollo, costo de la tela). Parámetros compartidos
en `calculadores/telaMosquitera` (rule `calculadores` puedeEscribir): rollo 48" × 100 pies = 1.22 × 30.48 m a RD$ 6,500
(26/09/2026), desperdicio 20 %, margen de corte 10 cm por lado, precio de venta por m² (propuesto RD$ 450) y mínimo por pieza
(RD$ 500). Regla de corte: el lado corto va en el ancho del rollo y se corta el lado largo + margen del largo del rollo; si cabe
entera en el ancho se corta solo el lado corto; los dos lados por encima → bloqueo. Precio = máx(m² × precio/m², mínimo, costo real del corte ÷ (1 − margenMin)) — usuario 26/09: nunca por debajo del 50 % de margen bruto.
**Rollos con referencia y color (2026-11-20, Dylan: «R-001 negro 48", R-002 gris 48", R-003 negro 60", R-004 gris 60"; evitará fallos
operativos»)**: `calculadores/telaMosquitera.rollos[] {ref, color, ancho, largo, costo, fecha}` (tabla editable en «Rollo y precio», `setRollo`/
`agregarRollo`/`quitarRollo`; `ancho/largo/costo` sueltos quedan solo de respaldo si la lista está vacía, `derivar()`); cada fila de tela lleva
`color` (select con los colores de la lista) y `calcFila` prueba SOLO los rollos de ese color, usa el más barato que sirva (`rollos()`, útil =
ancho − 20) y la celda dice «usar rollo R-003 (negro 60")»; sin rollo de ese color o sin ninguno que sirva → bloqueada. El resumen copiable
lleva color y referencia. Sembrados los 4 rollos (60" = 1.52 m, 100 ft; costos de R-002/003/004 provisionales = 6,500, confirmar).
**Bloqueo** (`maxCorto` = ANCHO ÚTIL del rollo = ancho del rollo − 20 mm, derivado desde 2026-11-20 (`anchoUtil()`, campo de solo lectura): 1220 → 1200 (Dylan 2026-11-04 «déjalo en 1200 el ancho útil», así que 1220 × 2500 sigue bloqueada) y 1500 → 1480 (Anny cambió el rollo a 1.50 m y una tela de 1400 seguía bloqueada por el 1200 fijo): si el lado largo pasa el ancho del rollo y el corto supera el ancho útil, «No se puede fabricar» y sin precio (antes se calculaban dos tiras; el usuario no quiere vender lo que no se puede hacer). **Foco al escribir (2026-11-04)**: `calcular()`/`calcularV()` ya no reconstruyen las filas en cada tecla (eso destruía el `<input>` y solo dejaba escribir un dígito): la celda de precio tiene id `fp-i`/`fpv-i` y se reemplaza sola; las filas se reconstruyen solo cuando cambia su número. **Transporte + instalación** (usuario 26/09): en Las Terrenas, por nº de telas (no bloqueadas): 1–3 RD$ 2,500 · 4–6 3,000 · 7–10 3,500 · 11–13 4,500 · 14–16 5,500; más allá +1,000 por cada 3 telas (`tramos[]`, `extraPor3`, editables). Fuera de Las Terrenas → «cotizar aparte» (Calculador de obra). TOTAL = tela + transporte; ITBIS opcional sobre el total. Copiar resumen. **Solo admin ve costo, margen, precio/m² y el bloque «⚙️ Rollo y precio»** (usuario 26/09: «empleados no tienen por qué ver esto»); el equipo ve precio, m² y corte. Sin ancho Y alto no hay precio (antes el margen mínimo daba precio con el alto vacío). Para agregar otro producto: otra tarjeta `.prod` con su propio doc en
`calculadores/`.
**Segunda tarjeta "🪟 Ventana Security Lamas" (2026-10-15, autorización puntual del usuario para tocar el Panel desde la
sesión del cuaderno)**: líneas `filasV` {lama 4"/3", ancho, alto (mm de fabricación), cant, vidrio esmerilado/evergreen/
negro, marco blanco/negro, mosquitera}; doc `calculadores/ventanaLamas` (`DEFV`: `cstd` 900, `cstdneg` 900 (supuesto),
`cmed` 1100, `cmedneg` 1150 RD$/pie² — costos reales de Forti Ventanas dados por el usuario; `cmosq` 0 por ventana (por
definir); `pventa` 1,950 RD$/pie² (de la cotización 556 de ARTAL: 5 ventanas a medida vendidas a 1,880–2,060/pie²,
≈ 42 % de margen bruto sobre el costo de Forti); `min` 5,000; `margenmin` 40; `tol` 6 mm para reconocer una estándar;
`secmax` 914). `calcFilaV`: estándar si A × H calza con el catálogo (`lvEstandar(lama)`), pie² = A×H/92,903, costo =
pie² × costo/pie² (+ mosquitera), precio = máx(pie² × pventa, mínimo, costo ÷ (1 − margen)). Solo admin ve costo, margen
y `#cfgv`. Avisos: estándar con vidrio negro (costo asumido), secciones > 1 (supuesto). **Citrus**: el bloque "🍊 Crear
la cotización en Citrus" salió de la tarjeta de tela y es compartido: `ultimasLineas = [...lineasTela, ...lineasVent]`
(`armarLineas()` desde `calcular` y `calcularV`). Resumen propio `#resumenv` ("Instalación y transporte: cotizar aparte").
Pendiente: actualizar la guía del calculador en la Academia (vive en Firestore, sesión de sistema).

### Auditoría del sistema (2026-09-28) y correcciones críticas (2026-09-29)

Informe completo en la memoria `artal-auditoria-2026-09-28` (fallos, incoherencias, seguridad, limpieza, orden de trabajo).
Corregidos los 6 críticos el 29/09: (1) `encuestaRespondida` guarda por `puntosFecha`/`puntosAplicados != null` (con 3★ = 0
puntos el trigger se repetía sin fin); (2) 24 páginas del ERP tenían `oninput="render()"` a una función del módulo no
expuesta → se agregó `window.render = render` (o renderNomina/renderCandidatos/renderComisiones/renderLista) antes de la
declaración; (3) Instalación enlaza los trabajos con el pedido abierto de la misma obra (`pedidoAbiertoDeObra`, regla
`mismaObra`) al crearlos (rápido y agendar) y al completar aunque no traigan `orderId`, y cierra el pedido; se corrigieron a
mano Woof Woof y Plaza Manuela; (4) el modo demo de `parte-diario.html` ya no trae nombres, correos ni sueldos reales;
(5) `extraerFactura` (contable/cotizaciones), `academiaRedactar` (capacitador) y `actualizarPreciosCombustibleAhora`
(admin) exigen ID token — los llamadores mandan `Authorization: Bearer`; (6) `generarInformeObra` conserva la
`fechaCierre` original al recalcular (ventanas estables, `previos` solo anteriores, sale de los 45 días), ACTUALIZA el
mensaje de gerencia existente en vez de borrarlo y recrearlo (conserva acuses), no manda push en recálculos, y los triggers
de parte/viaje solo recalculan si cambió la huella de obra/horas/costo (una nota o el envío del borrador ya no regeneran).

### Cuentas espejo para pruebas de gerencia (2026-09-30)

Usuario: «una opción mucho más práctica para verificar fallos o ver cómo se porta la página de cada uno». El equipo sigue
entrando con Google; gerencia tiene por cada persona real una **cuenta espejo** `espejo.<local>@artal.test` (`usuarios/{espejo}`
con `cuentaPrueba:true`, `espejoDe: correoReal`, mismos `rol`/`activo`/`paginasExtra`/`paginasBloqueadas`) que entra con
correo+contraseña y ve la plataforma con las reglas de Firestore reales. Piezas: `espejoCrear` (onRequest admin; crear /
`clave` / `borrar`; la contraseña se devuelve UNA vez y no se guarda), `sincronizarEquipo` (los espejos NUNCA van a `equipo` →
no salen en listas de instaladores, puntos, calendario; y copia roles/permisos del real a su espejo al cambiar), `equipoSync`
los excluye. Pantalla de acceso (`auth-common.js`): enlace discreto «Entrar con usuario y contraseña» SOLO en dispositivos con
`localStorage.artal_espejos='1'` (casilla en Usuarios y roles → «🪞 Cuentas espejo», o abrir cualquier pantalla con
`?espejos=1`; `?espejos=0` lo quita). Requiere el proveedor **Correo electrónico/contraseña** habilitado en Firebase
Authentication (lo habilita el usuario). **Identidad heredada (mismo día, usuario: «en la de Wilson no veo las reuniones»)**: `requireAuth` devuelve
`usuario.email` = correo de la persona REAL (`espejoDe`), `usuario.emailAuth` = correo del espejo (lo usan pin-gate,
biometria y notifications para su propio doc), `usuario.esEspejo` y un banner morado fijo «🪞 Vista espejo de X — solo
para mirar». Así reuniones, acuses, «Para ti», encargado del parte y parte-gate se comportan como la persona. Las reglas
hacen al espejo **solo lectura** (`esEspejo()` + `escribiendo()` dentro de `alguno()`/`puedeEscribir()`, y en
academiaProgreso, notas, acuses de mensajes, valoraciones y puntos) salvo su propio doc de `usuarios`; `correoEfectivo()`
da el correo real para leer reuniones/valoraciones «propias». Banco de pruebas: 45 casos (11 de espejo). No se crean
espejos de admins (piden 2FA). Herramientas locales (no versionadas): `herramientas/servidor.js` (servidor estático
`http://127.0.0.1:8787`, `.claude/launch.json` «ops-local») y `herramientas/.espejos.json` (credenciales generadas por script).

### «👁 Ver como…»: entrar a la pantalla de cualquiera con un toque (2026-11-03)

Dylan: «necesito simplificar significativamente la entrada a cuentas espejo; ver la pantalla de Wilson o quien sea en cualquier momento,
rápido y fácil» (había escrito el usuario espejo en el selector de Google). Botón **«👁 Ver como…»** en la cabecera del Panel: lista del
equipo (usuarios activos con rol, sin admin) → `ops/ver-como.js` → `POST espejoCrear {email, accion:'acceso'}` (devuelve la clave guardada
en `espejosClaves/{espejo}` sin rotarla; si no existe el espejo o la clave, lo crea/rota y la guarda; `crear`/`clave` también la guardan;
regla `espejosClaves` false para todos) → deja `{email, password, t}` en localStorage `artal_vercomo_<n>` y abre en otra pestaña la
pantalla de inicio de esa persona (`paginaInicio`: obra → instalacion.html, fábrica/contratista → alucufel/, oficina → index.html si lo
tiene en paginasExtra o erp.html) con `?vercomo=<n>`. **`ops/firebase-config.js`**: si la pestaña trae `?vercomo` (o `sessionStorage
artal_vercomo`), usa una SEGUNDA app de Firebase (`'vercomo'`) con `browserSessionPersistence` y Firestore en memoria, entra sola con
esas credenciales (las borra al leerlas, caducan a los 10 min), limpia la dirección y exporta `verComoActivo` / `salirVerComo()`. La
sesión real de Dylan en las demás pestañas no se toca. La franja morada del espejo (`auth-common.js`) lleva «✕ Salir de la vista».
Probado en local con el espejo de Emerson. Requiere desplegar `espejoCrear` y pegar las reglas.

### Correcciones ALTO de la auditoría (2026-09-30)

- Los push del sistema ya apuntan a `ops/instalacion.html`; `instalador.html`, `instalaciones.html` y `ayudante.html` quedaron
  como redirecciones (fuera del catálogo `paginas.js`). Se retiró el recordatorio viejo (`procesarRecordatorios`, campos
  `recordarAntesMin`/`recordatorioEnviado`).
- Asignación de instalador en pedidos: todos los escritores (Instalación, Fábrica interna, Historial) escriben AMBOS formatos
  (`asignadosInstalador[]` + `asignadoInstaladorEmail/Nombre`); 14 pedidos viejos migrados al array.
- `informeObraAlCompletar` regenera el informe al re-completar un trabajo reabierto (ya no lo frena `informeObraId`).
- Historial: `normTexto` colapsa espacios y las carpetas casan informes con `mismaObra` (antes nombre exacto).
- Transportes: los fijos del vehículo (seguro+depreciación/365) se cobran una vez por vehículo y día (`fijosYaCobrados`); el
  Calculador de obra usa el precio MICM vivo también en los viajes extra. (El medio peaje en ida sola ya era igual en ambos.)
- Calendario: «Equipo de instalación» + pedido crea un TRABAJO en `instalaciones` (orderId enlazado, origen 'calendario'),
  no una cita; sin pedido sigue siendo recordatorio.
- `reprogramarJob` pone `fechaFin: null`. Puntos: la falta respeta `rrhhVacaciones`; `puntosEvaluarDiario` corre a las 00:10
  evaluando el día anterior; la ventana de comunicados sale del día D (mensajes de D−2), no de «ahora».
- Datos pendientes de decisión del usuario: trabajo Yomayra—Xcape pendiente con fecha 25/09; 4 pedidos listos sin agendar
  (Altea 11 ventanas ×2, Dinorah A5 201, Jean Pierre); 10 citas de gerencia vencidas; usuario romain.jardinier sin nombre ni
  rol; 179/183 clientes sin teléfono; «cliente jeffrey» sin ficha; informe «Artal —» en 0 (no es obra).

### Contadores de cotizaciones unificados (2026-10-01)

Usuario: el hub de ALUCUFEL marcaba «4» en Cotizaciones sin nada que costear (eran 4 solicitudes `destino:'interno'` que
ALUCUFEL nunca ve). Regla única ahora: **cada contador cuenta exactamente lo que lista su página**. ALUCUFEL hub:
solicitadas sin `interno`; fábrica sin `interno` ni `directoInstalacion`. Panel (`index.html`) y ERP (`erp.html`)
«Cotizaciones» = `costeada` + (`solicitada` y `interno`), que es lo que `cotizaciones.html` muestra como pendiente de la
oficina. Dato visto: 3 solicitudes internas de «Katana sushi» con el mismo nombre (posible duplicado).

### Trabajos automáticos desde fábrica y «Empezamos hoy» (2026-10-01)

Usuario: «debería haber una manera más sencilla de que aparezcan en Instalación desde que fábrica lo marca listo, sin yo
tener que agendar». Plan: Wilson será el encargado de programación en unas semanas; la herramienta se diseña para que el
equipo se autogestione. (1) `instalacionAlListo` (trigger `orders`): al pasar a listo_para_cargar/parcialmente_listo un
pedido de fabricación (no compra directa, no «solo recoger») crea un trabajo `sin_fecha` enlazado (`orderId`, `orderIds[]`,
`origen:'auto_fabrica'`, asignados = los del pedido); si ya hay un trabajo ABIERTO de la misma obra (`mismaObra`) engancha el
pedido a ese (`orderIds`). (2) Instalación: botón **«▶ Empezamos hoy»** en trabajos pendientes (equipo): pasa a en_proceso,
`inicioReal`, `fechaOriginal`, fecha = hoy, suma al que lo toca como asignado, movimiento en auditoría. `jobsDeOrden(oid)` /
`ordenesDeJob(j)` manejan varios pedidos por trabajo (completar sincroniza TODOS los pedidos). (3) Puntos: «a tiempo» se mide
contra el día en que empezaron si es posterior al agendado; `trabajo_vencido` no aplica si lo tocaron (`inicioReal` o
en_proceso). Datos 01/10: Xcape puesto en proceso desde el 30/09; trabajo «ALTEA VILLA 11 ventanas» creado cubriendo los dos
pedidos (en proceso desde 24/09); trabajo del completivo de Woof Woof (BETEP) creado sin fecha. Pendiente 2ª vuelta: aviso
8 am a asignados cuando un trabajo con fecha vencida sigue pendiente («¿se hizo / hoy / reprogramar?»).

### En proceso automático por actividad + «Retomar» (2026-10-01)

Usuario (captura de Gregory — Riviera Coson 4): «este trabajo empezó y se está completando pero falta por terminar, está en
espera; debería haber un botón Retomar para el día que van a regresar, y marcarse en proceso automáticamente cuando se inició:
lo sabes porque han enviado fotos y comentarios del proceso». (1) Trigger `instalacionActividad` (`functions/index.js`, junto a
`instalacionAlListo`): un trabajo `pendiente` pasa a `en_proceso` cuando entra un comentario del EQUIPO (`deRol` ≠ 'gerencia')
o una FOTO (`tipo:'img'`; un PDF de la oficina no cuenta); `inicioReal` = el comentario del equipo más antiguo (no la hora del
trigger), `inicioDetectado` 'comentario'|'foto', `estadoPor` 'Sistema ARTAL', `fechaOriginal` si tenía fecha, y si no tenía
fecha toma la del inicio; deja movimiento en `movimientosInstalaciones`. Probado en vivo con un doc temporal (borrado).
(2) Instalación: en proceso NO salen «Lo tomo yo» ni «Empezamos hoy» (solo en pendiente); sale **«↩ Retomar»** (`toggleRetomar`/
`retomarJob`): fila con fecha-hora (default mañana 8:00) → `fecha` = día de regreso, `retomas[]` (arrayUnion con ISO), suma a
quien lo toca como asignado, movimiento «Retomar: vuelven el …». La cabecera de la tarjeta (`fechaTxtJob`) dice «🔧 En proceso
desde el 18 sept · ⏸ en espera de volver» (fecha pasada) / «· ↩ vuelven el 2 oct» (futura) / «· hoy en la obra». Los puntos
siguen midiendo «a tiempo» contra la fecha vigente (la de regreso). (3) Datos corregidos: Gregory — Riviera Coson 4 (en proceso
desde 18/09, comentario de Roosevelt) y Sol de Arena — Edificio 2 (desde 28/09). Guía `guia-instalacion-01` actualizada.

### El pedido sigue al trabajo: Fábrica interna automática (2026-10-01)

Usuario: «en Fábrica interna seguimos con el modelo de tomar pedidos… si se instaló ya no debe estar como tomar pedido»;
luego: «ALUCUFEL marca listo para entregar, ese empuje automático no lo quiero; solo con fábrica interna». Reglas:
- `pedidoSigueTrabajo` (trigger `instalaciones`): trabajo → **completado** cierra los pedidos de la obra (enlace directo
  `orderId/orderIds` + `mismaObra`; `pedidosDelTrabajo` enlaza de paso) con dos salvaguardas: si queda OTRO trabajo abierto de
  la misma obra (obra por partes, Plaza Manuela) no cierra nada; un pedido de ALUCUFEL solo se cierra si ya estaba
  listo/parcialmente listo. Trabajo → **en_proceso**: solo pedidos `destino:'interno'` en Pendiente/En fábrica pasan a
  `listo_para_cargar` (`listoAutomatico:'instalacion_en_proceso'`). Campos: `cierreAutomatico`, `cierreAutomaticoTrabajo`,
  `listoAutomatico`, `listoAutomaticoTrabajo`. `cambiarEstado` en Instalación aplica las mismas salvaguardas del lado cliente.
- `pedidoEntregadoInterno` (trigger `orders`): pedido interno en Pendiente/En fábrica que el chofer marca En ruta o Entregado →
  `listo_para_cargar` (`listoAutomatico:'en_ruta'|'entregado'`). Para eso Transportes (`chofer.html`) ahora LISTA los pedidos
  internos aún no marcados listos (aviso azul «Fábrica interna — la oficina todavía no lo marcó listo»); los de ALUCUFEL no
  aparecen hasta que fábrica los marque.
- Tableros (`fabrica-interna.html` y `alucufel/fabrica.html`): `rioAbajo(id,o)` (lee `instalaciones` + campos del pedido) pinta
  chips «🚚 En ruta/Entregado dd mmm · 🔧 En instalación desde … · ✅ Instalado …» y la nota «⚙️ Cerrado/Marcado listo
  automáticamente». En la interna, un pedido Pendiente que ya salió no muestra «Tomar pedido» sino «Listo para cargar».
- NO hay aviso de «pedidos sin movimiento» (usuario 2026-10-01, se construyó y se quitó el mismo día): un pedido en fábrica
  está validado y cobrado; puede esperar meses por material en contenedor o por una instalación lejana. Tampoco se unifican
  los dos tableros (son fábricas distintas).
- Datos 01/10 (validados): Marisol Acosta A5-105 y Altea 11 barandas cerrados con su fecha real de instalación; Plaza Manuela
  reabierto (obra por partes, trabajo en proceso desde 28/08). Los dos tableros siguen separados a propósito.

### Coordinador de Obras (agente IA) y campos que le dan de comer (2026-10-02)

Dylan entregó la definición del agente «Coordinador de Obras» (Wilson = interlocutor, Dylan valida) y pidió construirlo. Vive
FUERA del repo (`.claude/agents/coordinador-obras.md` + `coordinador-obras.datos.md`, mapa de colecciones/estados/pantallas) y
lee/escribe Firestore con `scripts/ops/{leer,escribir,borrar}.js` (REST sin dependencias, sesión de `firebase login`, registro
local de escrituras; también fuera del repo). Tarea programada de la app de escritorio `coordinador-obras-matinal` (lun–sáb
6:30): SOLO lectura + publica el informe en `mensajes` (`remitenteEmail:'coordinador@artal'`, `tipo:'informe_coordinador'`,
destinatarios Wilson y Dylan) → trigger `mensajeCoordinadorPush` manda el push. Tres campos nuevos del Panel pedidos para él:
- **Anticipo recibido** (`orders.anticipo {recibido, monto, moneda, fecha, nota, validadoPor…}`): la oficina lo marca en
  `cotizaciones.html` (tarjeta «Enviada al cliente», `anticipoHTML`) o en `historial.html` (pedidos FAB directos del cuaderno);
  `aprobarYEnviarFabrica` lo copia al pedido de fábrica y avisa (sin bloquear) si se manda a fábrica sin anticipo. **Solo
  gerencia (admin) lo ve** (Dylan 2026-10-06: «no es información relevante para nadie más que Anny y yo»): caja en Cotizaciones solo
  admin, caja/chip en Fábrica interna e Historial (páginas admin); NADA en ALUCUFEL ni en Instalación. Pendiente (Dylan, mismo
  día): una sola entrada — el anticipo se registra en Citrus y viaja al Panel (cuenta 200204 / recibos) en vez de marcarse dos veces.
- **El anticipo sigue a la obra, no al documento (Dylan 2026-12-16, caso Heinz: el anticipo de 441,000 quedó en la cotización y el pedido de
  fábrica mandado directo desde el cuaderno decía 0; «el sistema automáticamente debería vincularlo cuando pase a fábrica»)**:
  `espejarAnticipoEnFab` copia el pago de la cotización también a los pedidos FAB ABIERTOS de la MISMA obra (`mismaObra`, mismo cliente) aunque
  no tengan `cotizacionOrigenId`; y el trigger nuevo **`anticipoSigueAFabrica`** (onDocumentCreated orders, FAB sin `cotizacionOrigenId`)
  hereda al nacer el anticipo de la cotización de la misma obra (`espejoDe`). Nunca pisa un pago propio del pedido. **Deploy pendiente.**
  Regla de Dylan para los montos de una obra: no todas las obras tienen UNA cotización (Aloha = cot. 335 completa + 358 baranda + 418
  transporte e instalación + 635 modificación de mamparas); el Panel no guarda el monto contratado, vive en Citrus (`Monto` = base,
  `Impuesto1` = ITBIS). El resumen para el banco del 16/12 se armó a mano con esas cotizaciones (scratchpad, no versionado).
- **Pago completo (Dylan 2026-10-27, caso Niza: Marie Hélène Dentressangle pagó en efectivo ventanas + shutters, factura al
  contado nº 290 de Citrus, que la sync de anticipos nunca trae porque solo lee la entidad `anticipo`)**: la caja pasó a un módulo
  compartido **`ops/anticipo-ui.js`** (`montarAnticipoUI({pedidosDelCliente})` → `anticipoHTML(id,o)`, `anticipoChipHTML`,
  `anticipoResumen`, `anticipoPedidoFn`; lo usan cotizaciones.html, historial.html y fabrica-interna.html — esta última escribía
  `anticipo` con updateDoc, ya no). «Tipo de pago: Anticipo / Pago completo»; con completo se piden monto, forma de pago
  (efectivo/transferencia/cheque/tarjeta), nº de factura Citrus (texto libre) y nota, y «La misma factura también cubre:» lista los
  pedidos ABIERTOS del mismo cliente (`mismoCliente`: misma `clienteId` o mismo nombre) con monto opcional (vacío = «incluido en la
  factura»). Todo va por `anticipoPedido` acción `marcar` con `tipo:'completo'`, `formaPago`, `facturaCitrus`, `pedidos:[{orderId,
  monto|null}]` → una entrada manual por pedido (`manualId` base_id6, `facturaPedidos` = grupo) y `anticipoDesdeLista` deriva
  `anticipo.tipo` ('completo' si hay alguna entrada completa; sin campo = anticipo), `formaPago`, `facturaCitrus`, `moneda`;
  `anticipo.recibido` sigue igual para el Coordinador, chips y avisos. Chips: «💵 Pagado completo · fact. 290» (azul) vs «💰 Anticipo
  recibido» (verde). La sync de Citrus NO pisa un pedido pagado completo: el anticipo queda `pendiente` con motivo «ya está marcado
  PAGO COMPLETO… revisa si es otro pago o un duplicado»; el Panel marca «💵 YA PAGADO COMPLETO» en el candidato. Niza aplicado el
  27/10 con los montos de la factura 290 (ventanas 202,000 · shutters 109,200; total 335,000 con transporte 30,000 y descuento 6,200).
  **Segunda vuelta pendiente**: leer las facturas al contado de Citrus y proponerlas solas (como los anticipos).
- **Fecha estimada de salida de fábrica** (`fechaSalidaEstimada`, `…Original`, `fechaSalidaPor`, `fechaSalidaCambios[]`): en
  `fabrica-interna.html` y `alucufel/fabrica.html` «Tomar pedido» abre una fila con fecha OBLIGATORIA (`tomarAbrir`/`tomarPedido`);
  la tarjeta en fábrica muestra «📅 Salida estimada: … (en N días / vencida)» con «Cambiar» (`salidaHTML`/`fijarSalida`): máximo
  7 días (`SALIDA_MARGEN_DIAS`) respecto a la primera estimación, si no, hablar con la oficina. Es estimación, no promesa
  (usuario). Instalación la muestra en la línea del pedido.
- **Idioma del cliente** (`clientes.idioma` es|fr|en|it|de|otro, default es): selector en la ficha de `clientes.html`.

### Carga lenta en el teléfono (2026-10-05)

Usuario: «en el teléfono la plataforma tiene dificultad en cargar». Medido en producción con el espejo de Miki: tras el login la
pantalla se quedaba 15–20 s en «Entrando…». Causa: `parte-gate.js` hacía por cada día de la ventana (6–7) una lectura + una
consulta de `partesDiarios`, EN SERIE (≈12 viajes; 4,3 s con buena conexión). Ahora `partesPendientes` hace 3 consultas en
paralelo (`rrhhFeriados`, `rrhhFeriadosTrabajados`, `partesDiarios where fecha in <días>`) y resuelve en memoria: 0,9 s. Si la
consulta de partes falla (sin red / permiso) NO bloquea (antes contaba el día como pendiente). `auth-common.js` descarga
`mfa.js` y `parte-gate.js` en paralelo con la lectura de `usuarios`. Regla: en móvil cada viaje a Firestore cuesta ~0,4 s; nunca
encadenar lecturas por día/por ítem en el arranque de una pantalla.

### Capturas de Wilson 2026-10-06: tres fallos corregidos

- **Parte diario: enviar un BORRADOR no hacía nada** (Wilson, 30/09). `parte-diario.html` usaba `deleteField()` sin importarlo ni
  declararlo → ReferenceError antes del `try`, sin alerta. Importado y declarado. Además el estado decía «✓ Enviado» para un
  borrador (`parteGuardado` existía): ahora «📝 Borrador — falta ENVIAR». Lección: cuando una función «no hace nada» en el
  teléfono, buscar primero identificadores sin importar en el `<script type="module">` (el checker de sintaxis no los detecta).
- **Transportes**: un pedido `completado`/`instalado` que nunca pasó por «Entregado» se quedaba en «En espera» para siempre
  (Marisol Acosta, Altea 11 barandas, cerrados por instalación). Ahora en espera/ruta solo salen pedidos no completados; el aviso
  «en ruta sin entregar» usa la MISMA lista filtrada (antes contaba pedidos que la pestaña no mostraba); un pedido con `enRuta`
  se ve siempre aunque fábrica lo haya devuelto a `en_fabrica`.
- **Panel de admin lento en el teléfono**: `index.html` se bajaba `orders` entero (1,1 MB; 52 completados + 36 cotizaciones
  enviadas con toda la ficha) y 797 `citas` (718 hechas). Ahora `orders where status in ESTADOS_ACTIVOS` y citas = abiertas
  (`completada == false`) ∪ últimos 45 días (las antiguas sin el campo `completada` no se pueden consultar por igualdad).
  Regla general: ninguna pantalla se suscribe a una colección entera si solo necesita los activos.

### Contratistas externos de instalación (Delvis, 2026-10-06)

Dylan: «agregar a Delvis como contratista y en trabajos de fábrica interna elegirlo como instalador asignado cuando se trata
de shutters». `rrhhConfig/contratistasExternos` → `lista[] {id, nombre, empresa, telefono, especialidad, activo}` (legible por
todos los roles operativos, se edita con `scripts/ops/escribir.js` o a mano; sin UI todavía). `fabrica-interna.html` e
`historial.html` listan la `lista` en el selector de instalador bajo «Contratistas externos» con valor `contratista:<id>`
(`opcionesInstalador`/`instaladorDeValor`); el pedido guarda `asignadosInstalador [{email:'contratista:delvis', nombre:'Delvis
(contratista)', externo:true}]`. No son empleados: no están en `equipo`, así que puntos, partes y RRHH los ignoran; el trabajo
automático de Instalación nace con ellos como asignados (informativo). Fábrica interna muestra además la caja completa de
anticipo en los pedidos FAB abiertos (misma `anticipoHTML` que Historial). Dato: Yomayra Rosado — Xcape apartamento b2b
(shutters, interno) cerrado como instalado el 22/09/2026 por Delvis (`cierreManual:'instalado_por_contratista'`).

### Enganche pedido ↔ ficha de cliente ↔ Citrus (2026-10-06)

Dylan: en Citrus la clienta de Xcape es «Pink Networking» (nombre comercial/facturación) y en el Panel «Yomayra Rosado»;
«debemos usar en oficina el nombre de facturación y poder poner el nombre de la clienta como referencia para el equipo», y
cruzar por teléfono/RNC «aunque se marque mal el nombre». Diseño (cero campos obligatorios nuevos para el equipo):
- `clientes/{id}`: `nombre` = **referencia** (equipo), `nombreFacturacion` (razón social Citrus; lo rellena la importación de
  clientes al enlazar por citrusId/documento/nombre y lo pone en `alias`), `alias[]` (otros nombres), `telefono`, `documento`,
  `idioma`. Ficha editable en `clientes.html` (campos «Nombre de referencia», «Nombre de facturación», «Otros nombres»); la
  tarjeta muestra «🧾 factura: …» cuando difiere.
- **Cuaderno (`index.html`, tocado desde la sesión de sistema con autorización excepcional de Dylan)**: casilla «TELÉFONO / RNC
  DEL CLIENTE» (`#header-telefono`, área `telefono` en la fila 2 del encabezado, también en `printing-sheets`), `header.telefono` y
  `header.clienteId` en `getAppJSON`/`restoreData`/`clearNotebookToBlank`/`nuevoProyectoMismoCliente`. El módulo reconoce la ficha
  al escribir (`buscarFicha`: teléfono 10 dígitos / documento / nombre-facturación-alias; `refreshFichaCliente` guarda
  `dataset.clienteId`, rellena el teléfono vacío y suma los nombres de las fichas al datalist). `enviarOrden` manda
  `clienteTelefono`, `clienteId`, `clienteFacturacion`. **El teléfono/RNC es dato de OFICINA, nunca lo ve ALUCUFEL
  (usuario 2026-10-16)**: `body.printing-sheets .hf-telefono { display:none }` (la hoja de fabricación/cotización y el
  PDF de la ficha no lo imprimen; el grid de impresión ya no reserva el área `telefono`) y `enviarOrden` manda
  `appJSON: appJSONEnvio` (copia sin `header.telefono`) en el pedido nuevo y en "Actualizar el original", así la ficha
  `?orderId=` que abren fábrica/chofer/instalador no lo trae; `clienteTelefono` sigue arriba del pedido solo para el
  enganche con la ficha del cliente (las pantallas de `ops/alucufel/` no lo muestran). **Formato único "+1 (809)
  204-4903" (usuario 2026-10-17)**: `formatearTelefono(v)` (módulo, junto a `tel10`; expuesta en `window`) — se
  escribe como sea y al salir de la casilla (`blur`) queda así; 11 dígitos que empiezan por 1 pierden el 1; un RNC
  (9 dígitos) o una cédula no se tocan. `restoreData` también lo aplica. Cuaderno y servidor comparan solo dígitos.
- Trigger `pedidoEnlazarCliente` (orders): si el pedido no trae `clienteId`, lo resuelve por teléfono → documento → nombre/alias y
  escribe `clienteId`, `clienteFacturacion`, `clienteEnlace`; si cruzó por teléfono/documento con otro nombre, ese nombre entra como
  alias de la ficha (aprende). Los campos operativos `cliente`/`obra` NO se tocan: el equipo sigue viendo el nombre de referencia.
- `pedidoEntregadoInterno` ahora: Entregado por el chofer ⇒ `listo_para_cargar` para CUALQUIER destino (Dylan: «lo que ALUCUFEL le
  entregó se marca como listo»); «En ruta» solo empuja internos. ECO 83 pasado a listo a mano (06/10).
- **Historial → «👤 Sin ficha de cliente → Vincular»** (`fichaHTML`/`vincularFicha`): la oficina elige la ficha (datalist por nombre,
  facturación o alias) UNA vez; el nombre del pedido entra como alias de la ficha y los siguientes cruzan solos. «cambiar» desvincula.
- **Anticipo automático desde Citrus** (`aplicarAnticiposCitrus`, al final de `sincronizarCitrus`, 6:30/12:30/17:30 y «Sincronizar
  ahora»): **fuente = entidad `anticipo` de Citrus** (`{Id, ClienteId, Monto, Fecha, Descripcion, Estatus}`; la primera versión leía el
  asiento del diario, cuya descripción es automática «Emisión de anticipo número: N Cliente: X Concepto:» con el concepto VACÍO —
  el texto de Anny vive en `Descripcion` del anticipo). Ficha por `citrusId == ClienteId`; anticipos con fecha anterior a
  `HISTORICO_ANTES_DE` (2026-09-01) se registran `historico` sin tarjeta (la primera pasada aplicó 11 anticipos viejos de ECO 83 y otros
  a la única obra abierta por la regla «único»: se revirtieron y se reinició el registro el 08/10). Candidatos = pedidos abiertos de esa
  ficha; si no hay por nombre exacto, **aproximados** (`pedidoAproximaFicha`: palabras ≥ 5 letras de los nombres de la ficha contra
  cliente+obra del pedido, «Pablo Spina» ↔ «PABLO — Villa quitaespuelas 3») que NUNCA se aplican por «único», solo si la descripción
  nombra la obra; la cotización cede ante su pedido FAB (por `cotizacionOrigenId` o misma obra); varios anticipos por pedido se
  acumulan en `anticipos[]` (`anticipo.monto` = total). Al aplicar o confirmar, el pedido recibe `clienteId`/`clienteFacturacion` y
  el nombre del pedido entra como alias de la ficha. Si no hay pedidos abiertos, la tarjeta lista como contexto los cerrados de los
  últimos 90 días (🔒, no se aplican solos). `obraCoincideTexto` también compara sin espacios («quita espuelas» ≈ «quitaespuelas»).
  Simulacro del 08/10 contra datos reales: 92 anticipos, 73 históricos, 13 recientes. Para inspeccionar Citrus desde la Mac:
  `firebase functions:secrets:access CITRUS_TOKEN_PROD` + `curl -H "Authorization: $TOKEN" https://api.citrus.com.do/v5/<entidad>/extraccionDatos`
  (entidad `anticipo`: Id, ClienteId, Monto, Fecha, Descripcion, Estatus; `cotizacion`: Id, ClienteId, NombreCliente, Monto, sin obra). Reglas: `citrusCotizacionNumero` = «cot. N» →
  `obraCoincideTexto(obra, descripción)` (palabras propias, números deben coincidir; quita «70%» y «cot. 590» antes) → único abierto →
  monto = % × total (`totalCotizacion`/`precioTotal`, ±2 %) → si no, **pendiente**. Registro `anticiposCitrus/{asientoId}` {estado
  aplicado|pendiente|manual|ignorado|anulado, candidatos[]}; un asiento se aplica una vez; anulado en Citrus → se quita del pedido.
  Panel (admin): tarjeta `ac:` «Anticipo en Citrus sin obra» con un botón por obra (`notifAnticipoAsignar`) e «ignorar». Regla
  nueva `anticiposCitrus` solo admin (pegar a mano). Anny no cambia nada: sigue poniendo obra / «cot. N» / % en la descripción.

### Encuesta de satisfacción → reseña en Google (2026-12-27, arranque del plan de marketing de enero)

Dylan: «vamos a arrancar» el plan de marketing (recomendación de la sesión de sistema: sin anuncios pagados en enero, Markifact en plan de
prueba hasta agotar los 50 créditos y luego Pro US$ 39/mes; la palanca gratis más fuerte es que la ficha de Google «Artal dominicana» tenía
**0 reseñas** con más de 100 obras entregadas). Primer paso, en `ops/satisfaccion.html`: en la pantalla de «¡Gracias!» (y en «ya
respondida»), si la nota general es **4 o 5 estrellas** (`RESENA_DESDE`), aparece la caja ámbar `.resena` «¿Nos regalas 30 segundos más?»
con el botón azul «⭐ Dejar mi reseña en Google» → enlace oficial `GOOGLE_RESENA` = `https://search.google.com/local/writereview?placeid=
ChIJ76j7AwD7ro4RRqL_x1v3RGg` (el `newReviewUri` de la ficha, location 9517417544941640107; dueña en Google: artaldom.rd@gmail.com).
Con 1–3 estrellas no se ofrece (la queja se queda en la encuesta interna). Textos ES/EN/FR en `T` (`resenaTit/resenaTxt/resenaBtn`). Sin
escritura nueva en Firestore (la regla de `encuestas` no cambia); no se registra el clic. Probado con `?t=demo`: 5★ → caja en ES y FR; 3★ →
sin caja. Pendientes del plan: completar la ficha (categorías, fotos, descripción EN/FR), conectar Instagram/Facebook Organic y Search
Console en Markifact, informe mensual de marketing.

### Tipo de trabajo en Instalación y filtro de encuestas (2026-10-08)

Dylan (capturas de encuestas enviadas a dos tomas de medidas): «ahora es muy general, se mezclan todos los tipos de trabajo».
`instalaciones.tipoTrabajo` obligatorio al crear: `instalacion` (pedido de fábrica interna/ALUCUFEL) · `reparacion_artal` ·
`servicio_post` · `medicion` · `reemplazo_dano` · `preparacion_obra` · `reparacion_otra` · `preparacion_taller` («Preparación de
pedido en taller Terrenas», 2026-11-01; armado/corte en el taller antes de ir a obra: no mueve pedidos ni lleva encuesta; también en
`TIPOS_TXT` del informe de cierre) · `levantamiento` («Levantamiento (visita técnica de obra)», 2026-11-04: ir a ver la obra antes de cotizar o planificar; sin encuesta, no mueve pedidos; también en `TIPOS_TXT` y en `crear_trabajo` del Coordinador) (`TIPOS_TRABAJO`/`TIPO_ICONO`,
`tipoDeJob(j)`: sin campo pero con pedido enlazado = instalación). «+ Trabajo» (equipo) tiene el select + «Obra existente»
(pedidos abiertos de `ordersCache`; rellena cliente/obra/dirección/GPS y engancha `orderId`/`orderIds`; obligatorio para
instalación y preparación de obra); el modal de gerencia tiene `#job-tipo`; Calendario y el trigger `instalacionAlListo` ponen
`instalacion`. La tarjeta muestra el chip del tipo. **Encuesta solo para `reparacion_artal`, `reparacion_otra` e `instalacion`**
(`encuestaAplica` en la tarjeta y en `encuestaAlCompletar`, que marca `encuestaEstado:'no_aplica'` + `encuestaMotivo` en los
demás). Las dos encuestas ya creadas para mediciones (Valeria Tifa, Yonatan Burgos) quedaron canceladas.

### Toma de medidas → pop-up bloqueante en el Panel (2026-10-09)

Dylan: «cuando se manda a un chico a tomar medidas, al validar el trabajo debe aparecer como pop-up en el Panel de admin y no
cerrarse hasta que alguien valide que tomó en cuenta las medidas». Ruta: trabajo `tipoTrabajo:'medicion'` → al completar (si no hay
fotos, Instalación avisa antes) → trigger `medicionAOficina` pone `medicionPendienteOficina:true` + `medicionFotos` y manda push a
los admins → `ops/index.html` abre `#modal-mediciones` (sin botón de cerrar; `renderMediciones()` en cada snapshot de
`instalaciones`; botones «Volver a mostrar en 15 / 30 / 60 min» que lo ocultan en ese navegador con `localStorage` y vuelve solo —
Dylan 2026-10-09 — y tarjeta `md:` de respaldo en el centro de notificaciones): cliente/obra, quién y cuándo validó, notas, miniaturas de fotos/PDF (aviso rojo si no hay), último mensaje,
enlaces a Instalación y al cuaderno, y «✓ Tomé en cuenta las medidas» → `medicionPendienteOficina:false`, `medicionAtendidaPor/
Email/Fecha` + movimiento en `movimientosInstalaciones`. La tarjeta de Instalación muestra «⏳ la oficina aún no las tomó en
cuenta» / «tomadas en cuenta por X». Las mediciones ya completadas (Valeria Tifa, Yonatan Burgos, YURI dreamhouse) se marcaron
pendientes el 09/10 como arranque. **Una medición no genera informe de cierre** (`informeObraAlCompletar` la salta; el de YURI se
borró con su mensaje). «+ Trabajo» con tipo reparación / servicio post / reemplazo lista también **trabajos anteriores** (`job:<id>`
→ `trabajoOrigenId`, hereda `orderId`), y la tarjeta muestra «🔗 Sobre el trabajo: …» (caso Carlos Paraíso 201).

### Toma de medidas con seguimiento (2026-10-13, «marcar atendido es porque estamos gestionando estas medidas»)

`instalaciones.medicionEstado`: `pendiente_oficina` (pop-up del Panel) → **«📥 Recibido → a Cotizaciones, por cotizar»** (`por_cotizar`:
tarjeta en la sección «📏 Medidas recibidas — por cotizar» de `cotizaciones.html`, con días esperando: amarillo ≥ 3, rojo ≥ 7; suma al
contador Cotizaciones del Panel) · **«📥 Recibido → enlazar a ese pedido»** (`para_pedido`, `medicionPedidoId`; el pedido recibe
`medicionInstalacionId/medicionFotos/medicionNotas` y un `comentarioParaFabrica` sin atender → fábrica lo ve en rojo y recibe push) ·
**«✖ No se cotiza»** (`descartada`, motivo obligatorio). Cualquier persona de oficina puede marcar (Sara incluida); queda
`medicionRecibidaPor/Fecha` y movimiento en auditoría. **Cierre automático**: `medicionAlCotizar` (onDocumentCreated orders, COT o FAB
no compra) pasa a `cotizada` las `por_cotizar` de la misma obra (`mismaObra`) con `medicionCotizacionId`; en Cotizaciones también
«✓ Ya está cotizada» (manual) y «✖ No se cotiza». La tarjeta de Instalación muestra el estado (`medicionEstadoHTML`). `medicionAOficina`
pone `medicionEstado:'pendiente_oficina'`. Los campos viejos `medicionAtendidaPor/Fecha` se leen como `por_cotizar` (compat).

### Instalación: mosaicos + lista compacta + tarjeta al tocar (2026-10-09, opción A validada por Dylan)

«Reorganiza las pestañas como en Historial para que quepan más obras». La pestaña Agenda día a día ya no apila tarjetas
completas: `#inst-tiles` (`FILTROS_INST`, dos grupos: **Hoy** = hoy en obra / sin fecha / atrasados; **Seguimiento** = todos
abiertos / por empezar / en proceso / en espera de volver / mediciones por entregar / completados 7 días), lista compacta
`jobRowHTML` (punto rojo si hay mensaje nuevo o medición pendiente, chip de tipo, asignados, fecha, inicio de las notas) y la
tarjeta grande de siempre (`jobCardHTML`) en el panel `#job-panel` al tocar una fila (`abrirJob`/`cerrarJob`; no se repinta
mientras se escribe en un campo). Filtro recordado en `localStorage.artal_inst_filtro`; por defecto oficina → «Todos abiertos»,
equipo → «Hoy en obra». Sin «Solo los míos» (Dylan: «no es necesario de momento»). Por agendar e Historial no cambian.

### «+ Trabajo»: buscador de todo el historial + «Crear cliente» (2026-10-19)

Dylan: «en + Trabajo ponme un campo de búsqueda con todo el historial de obras y clientes… en reparaciones por lo usual es de
obras ya entregadas». En el modal rápido de Instalación, encima de Cliente: `#tr-busq` (`trBuscar`/`trEntradas`/`trElegir`)
busca por palabras (sin tildes) en cliente, obra, dirección, nombre de facturación, alias y teléfono, agrupando por
cliente+obra las cuatro fuentes: trabajos (`allJobs`), pedidos activos (`ordersCache`), pedidos COMPLETADOS (`ordersHist`,
`getDocs where status==completado` UNA vez al tocar el buscador — H1) y fichas `clientes` (`cargarClientes`). Cada resultado
dice qué tiene (📦 pedido abierto · 🔧 trabajo con fecha/tipo · ✅ pedido completado · 🧾 solo cotización · 👤 ficha) y al
elegirlo rellena cliente/obra/dirección/GPS y engancha igual que el select «Obra existente»: pedido abierto → `trOrderId`;
trabajo → `trJobOrigenId` + `trPedidoRef`; pedido cerrado o cotización → solo `trPedidoRef` (nunca se reabre). Botón
«+ Crear cliente» (`trNuevoClienteToggle`/`trNuevoClienteGuardar`): ficha mínima en `clientes/{nombre en minúsculas}` (mismo id
que clientes.html) con nombre/teléfono/dirección, `origen:'instalacion'`; si ya existe una con ese nombre se usa esa. El select
«Obra existente» sigue igual (pedidos abiertos + trabajos anteriores). Probado con el espejo de Emerson (solo lectura: el
guardado de ficha no se pudo ejercitar ahí).

### Compra Directa vinculada al pedido (2026-10-20)

Dylan: «en el selector de obras de compras directas deberían aparecer las obras existentes para seleccionar y que se vincule
directo… por defecto las obras en curso y un botón + obras para ver todo el historial». En `ops/compras.html` el select
`#c-obra-sel` lista primero los PEDIDOS del cliente (`pedidosDelCliente`, cotización/fabricación, nunca compras; `ordersCache`
ahora lleva `_id`) con valor `order:<id>`: por defecto solo los abiertos («📦 Obras en curso…»); «➕ Ver todas las obras
(historial: N)» (`toggleObrasTodas`/`obrasTodas`) despliega los pedidos completados y las «Otras obras conocidas» del
`clientMap`; al editar una compra cuya obra no está en curso se despliega solo. Elegir un pedido guarda
`pedidoVinculadoId/Tipo/Obra` (cliente y obra se copian del pedido, sin normalizar) y la tarjeta de la compra muestra
«🔗 Vinculada al pedido: Fabricación … · estado». En Instalación (`orderCardHTML`) la tarjeta del pedido lista sus compras
vinculadas («🛒 Compra directa vinculada: … · entregada/en ruta/estado») y la tarjeta de la compra dice a qué pedido va.
«Eliminar» en Compras pasa ahora por `borrarConRegistro` (papelera con nombre; antes borraba sin rastro — caso Aloha 1 de
ECO 83: la compra no existía en Firestore ni en la papelera). La página es solo admin: no se pudo probar con el espejo de
Emerson, solo con el checker de sintaxis.
**Compra para VARIAS obras (mismo día, captura «Lingotes para clientes Altea y Gabor»)**: botón «📦 Compra para varias obras
(repartir)» (`toggleReparto`, filas `repFilas` cliente + obra (pedidos del cliente / otras obras) + cantidad, «Repartido: N de M
artículos»); se guarda `repartos: [{cliente, obra, pedidoVinculadoId, pedidoVinculadoTipo, cantidad}]` + `multiObra:true`
(cliente/obra principales = primera fila). Historial (`renderCarpetas`) mete la compra en la carpeta de CADA obra del reparto
(`entradas`, `docs[].reparto`) y la tarjeta dice «📦 Compra repartida entre N obras»; Instalación la lista en la tarjeta de cada
pedido vinculado con «para esta obra: N». **Un nombre de obra no puede ser GPS ni enlace** (`esGpsTexto` en `ops/clients.js`:
http/www, maps.app.goo.gl, google…/maps, share.google, waze, «18.47, -69.89»): Compras (obra nueva) y los dos formularios de
trabajo de Instalación lo bloquean con alerta, y `buildClientMap` lo filtra de las listas de obras. Datos corregidos 2026-10-20
(`obraAnterior` guarda el enlace, que pasó a `gps`): compras de ALTEA (→ «Altea 11» repartida ALTEA/Altea 11 + GABOR/Anahata
Villa 5, cantidades por poner), Sophie, Jean Pierre (vinculada a su cotización) y el trabajo de la tienda Woof Woof.

### Nómina: pedidos de la contable (2026-09-30)

- **Feriado / descanso trabajado = UN día adicional** (`factor: 1.00` en `tiposIngreso`, antes 2.00): el sueldo mensual ya
  paga ese día, así el total del día queda al 200 %. Las nóminas ya guardadas conservan el factor viejo en cada ítem
  (`factor` viaja dentro del ítem): hay que volver a elegir el concepto en la nómina abierta para que tome el nuevo.
- **Volante** (HTML y texto de Mensajería): INGRESOS → Total ingresos → DEDUCCIONES → Total deducciones → Neto (filas
  `.vsec`/`.vsub2`).
- **Pestaña «Reporte del mes»** (`renderReporte`, `imprimirReporte`, `csvReporte`): consolidado por empleado de todas las
  nóminas GUARDADAS del mes (`rrhhNominas.periodo`, usa el `calc` guardado) + detalle por nómina con sus ítems; CSV con `;`.
- **Pago de vacaciones desde Vacaciones** (`rrhh-vacaciones.html`: `pagoMonto`, `pagoFecha`, `pagoFuera`): al generar la
  nómina del período donde cae `pagoFecha` (mensual / q1 día ≤ 15 / q2 día > 15) se agrega el ingreso GRAVABLE «Pago de
  vacaciones» y, si `pagoFuera`, la deducción «Adelanto de vacaciones ya pagado» por el mismo monto (neto igual, ISR/TSS
  correctos). Ítems con `vacId`; se reconstruyen en cada `generarNomina` (`conVacaciones`).

### Datos sensibles FUERA de `orders`: ordersPrivado / ordersPago (2026-12-03)

Dylan: «nadie debería poder ver informaciones sensibles como teléfono de cliente y anticipo sin que nosotros lo elijamos, NUNCA».
`orders` lo lee todo el operativo (ALUCUFEL, chofer, instaladores, ayudantes) y una regla de Firestore no puede ocultar campos sueltos, así
que lo sensible vive en dos colecciones aparte, unidas por el mismo id del pedido:
- **`ordersPrivado/{orderId}`** (lee y escribe `oficina()`; borra admin): `clienteTelefono`, `notaInterna*`, `cotizacionFinalPdf*` (la
  cotización que recibió el cliente, con precios), `contratistaPdf*` (el costo que cotizó ALUCUFEL), `precioTotal`/`totalCotizacion`,
  `cotizCli` y `precios {itemId: precioCliente}` del cuaderno.
- **`ordersPago/{orderId}`** (lee SOLO admin = Anny y Dylan; escribe SOLO el servidor): `anticipo`, `anticipos[]`.
- **Trigger `ordersPrivadoMover`** (functions/index.js, `PRIV_CAMPOS`/`PAGO_CAMPOS`): en cada escritura de `orders` saca esos campos
  (también `appJSON.cotizCli` y `appJSON.cardsState.*.precioCliente`, con `FieldPath`) y los deja en su colección; un pedido nuevo con
  `cotizacionOrigenId` o `reenvioDe` hereda teléfono y pago del original. Así el cuaderno (`index.html`, otra área) sigue mandando
  `clienteTelefono` sin cambios y ALUCUFEL sigue subiendo `contratistaPdfUrl` a `orders`: duran un instante ahí.
- **Servidor**: `anticipoPedidoAplicar`/`Quitar` y `espejarAnticipoEnFab` escriben en `ordersPago` (`listaAnticipos(p, o)` cae a
  `orders.anticipos` si el doc de pago no existe todavía); `aplicarAnticiposCitrus` y el Coordinador (`functions/coordinador.js`,
  `anticipoDe(o)`) unen el pago; `pedidoEnlazarCliente` lee el teléfono de `ordersPrivado` cuando ya no está en el pedido.
- **Pantallas**: `ops/orders-privado.js` → `escucharPrivado(cb)` (suscribe a las dos colecciones, cada una falla en silencio si el rol no
  puede), `conPrivado(mapa, id, o)` y `guardarPrivado(id, datos)`. Cotizaciones (`ordersRaw`/`fabRaw` + `mezclar()`), Historial
  (`mezclarOrders()`) y Fábrica interna (`unirOrders` envuelve cada doc en `{id, data: () => conPrivado(...)}`) unen antes de pintar; la
  nota interna y el PDF al cliente se guardan con `guardarPrivado`; «aprobar y enviar a fábrica» y «Reenviar» ya no copian teléfono ni
  anticipo (los hereda el servidor). `anticipo-ui.js` no cambió: recibe el pedido ya unido.
- **Reglas de `orders`** (`protegidosObra()`/`protegidosFabrica()`): oficina escribe todo; obra (cuaderno, Instalación, Transportes, Mi
  día) todo menos cliente/obra/docType/destino/clienteId/pago/precios/notas/PDFs; ALUCUFEL (`fabrica`/`contratista`) además sin
  appJSON/items/idProyecto/teléfono/medición/entregado/instalado/asignados; crear = oficina u obra sin `anticipo*`; borrar = solo admin.
  Además: `clientes` fuera de la lectura general (`oficina() || obra()`), borrar `citas`/`instalaciones` solo oficina, `partesDiarios`
  solo lo escribe su encargado (`encargadoEmail` = su correo; otro instalador solo crea un `borrador:true` o toca `lineas`/
  `incluidosEmails`/`actualizado`/`editadoPor`), `rrhhAsistencia` el encargado solo con `estado:'ausente'`. Banco
  `herramientas/probar-reglas.py`: 164/164.
- **Migración** (scratchpad `migrar-privado.mjs`, REST con la sesión de firebase-tools): 199 pedidos, 112 con algo sensible (58 teléfonos,
  40 notas, 78 PDFs al cliente, 58 costos de ALUCUFEL, 35 pagos; 0 precios del cuaderno). Respaldo completo en
  `herramientas/respaldos/orders-<fecha>.json` (fuera de git). Hasta que se peguen las reglas y se desplieguen las functions, la oficina
  no ve teléfono/anticipo/PDFs y guardar nota interna o PDF al cliente falla por permisos.
- **Pendiente de decisión**: `contable` (Yunairy, externa) está en `oficina()` → lee `ordersPrivado`; el equipo de obra sigue leyendo
  `clientes` (teléfono) para la encuesta por WhatsApp y el cuaderno; `costoPdf` solo se protege al llegar (ALUCUFEL no lo relee).

### Bloqueo provisional por rol en firestore.rules (2026-09-29)

Usuario: «cada quien solo puede ver lo que le pertenece… haz un bloqueo provisional». Antes cualquier sesión leía TODO y
cualquier no-lector escribía en cualquier colección. Ahora, por GRUPOS (funciones `finanzas` admin+contable, `rrhh`
admin+contable, `ventas` admin+cotizaciones+contable, `oficina` admin+contable+cotizaciones+comunicaciones, `obra`
admin+instalador+ayudante+chofer, `operativo` = oficina|obra|fabrica|contratista): la lectura general solo cubre lo operativo
no sensible (orders, instalaciones, citas, clientes, equipo, mensajes, notas, inventario*, academia*, puntosConfig, feriados,
turnos, rrhhConfig, departamentos/cargos/sucursales, proyectosGuardados, calculadores, especificaciones, productosUnidades,
tasas); bancos*/conta*/activos*/informesObra/rrhhNominas/rrhhPrestamos solo finanzas; rrhh* solo rrhh (rrhhEmpleados también
lo lee instalador: el parte y la ventana de horas necesitan nombre/correo/costo — PENDIENTE mover el costo al servidor);
partesDiarios finanzas/oficina/instalador; viajes finanzas/chofer; ventas*/productos*/produccionObras/tablero ventas;
`puntos` SOLO admin lee (beta); `papelera` solo admin; `encuestas` list solo admin; `mensajes` update del equipo solo
`acuses`; `solicitudesWeb` oficina; inbox* solo roles inbox. **Al crear una colección nueva hay que darle regla de lectura
explícita** (ya no hereda la general). **Probar SIEMPRE las reglas antes de mandarlas a pegar** con
`python3 herramientas/probar-reglas.py` (herramienta LOCAL, carpeta `herramientas/` no versionada — el repo es público; banco
de 34 casos por rol contra la API de pruebas de Firebase Rules, sin desplegar; agregar un caso por cada regla nueva). Publicadas por el usuario el 2026-09-29 con 34/34. Roles, PIN y parte-gate siguen siendo además controles de interfaz. Consecuencias
conocidas: en Instalación un ayudante no puede leer rrhhEmpleados/partesDiarios (los onSnapshot tienen manejador de error y
no los necesita); el cuaderno (index.html) lee rrhhEmpleados para el calculador de transporte → un usuario solo-cotizaciones
no lo verá (área cuaderno, pendiente).

**Revisión completa 2026-10-09/13 (informe `herramientas/auditoria-2026-10-09.md`, no versionado; bloques A–J con estado).**
Corregido y en producción: A1–A10 (solo trabajos tipo `instalacion` mueven pedidos — `esTrabajoInstalacion` en functions =
`tipoDeJob` en Instalación; por nombre de obra solo se cierran pedidos ya listos; `parcialmente_instalado` cierra; Reabrir solo
revierte lo que ese trabajo cerró (`cierreAutomaticoTrabajo`, `cierreEstadoAnterior`); reparación/medición no heredan `orderId`
(`pedidoReferenciaId`); nunca dos trabajos abiertos del mismo pedido; «No está listo» con motivo e instrucción a fábrica; cambio
manual de estado en Historial/Compras con aviso y registro), B1–B4 (anticipos SOLO vía `anticipoPedido` onRequest admin:
aplicar/quitar/marcar/ignorar recalculan desde `anticipos[]`, espejo COT→FAB, «único» acotado, pendientes reevaluados en cada sync,
desplegable de cualquier pedido en la tarjeta del Panel), C1–C3 (Vincular ficha; `citrusId` nunca cambia de dueño y cruza por
facturación/alias; lo anulado en Citrus queda `anulado:true`, `monto:0`, `montoOriginal` — NUNCA dejar `undefined` en un campo:
Firestore rechaza el documento y la sync entera de esa entidad falla), F1–F3 (`mensajes` legible solo por destinatario/remitente o
admin/comunicaciones, consultas acotadas en `ops/mensajes-lectura.js`; `mensajePush` avisa de todo comunicado; espejos sin push),
G1–G3 (`miembro()` en reglas = doc en `usuarios` y `activo != false`; espejo no se quita `cuentaPrueba`; **`rrhhEmpleados` solo
RRHH; el equipo lee `empleadosPublico` (espejo sin sueldo, trigger `espejoEmpleados`); el costo por hora NO va en las líneas del
parte: `congelarCostoParte` lo fija en `partesCostos/{parteId}` (solo finanzas) y lo leen Costo de obras e informe de cierre**).
Inventario: la gestión la tiene también quien entra por permiso de página sin rol de obra (Sara Inés). Índice compuesto
`contaMovimientos (origen, tipo, fecha)` creado por API para el tablero del ERP.

**Beta de puntos oculto al equipo (usuario 29/09)**: en Instalación, `betaPuntos()` = admin o `visibleEquipo`; si es falso no
se muestran las estrellas del cliente en la tarjeta, ni el bloque «🤝 ¿Cómo se portó…?», ni los botones 👍/👌/⚠️ de la ventana
de horas (la ventana de horas sí). puntos.html solo consulta `puntos` si es admin.

### Academia: edición en pantalla e imágenes en medio del texto (2026-10-28)

Dylan, con un video de Anny en la Academia: «editar los textos directamente en pantalla, imágenes de referencia EN MEDIO del
texto y que cada apartado pueda llevar su imagen». El contenido sigue siendo texto plano (`contenido`) con dos marcas que
interpreta `contenidoHTML(l, editor)` en `academia.html`: una línea corta TODA EN MAYÚSCULAS (se ignora un paréntesis final) es
título de apartado (`h4.sec`), y `[img:N]` / `[img:N|pie de foto]` muestra en ese punto el adjunto Nº N de `fotos[]` (1 = el
primero; `imgsDe`). Las imágenes referenciadas no se repiten en las miniaturas del pie (`imagenesUsadas`). Solo `esAutor`
(admin/capacitador): doble clic en el texto → `editarContenidoInline` (textarea con «🖼️ Insertar imagen aquí» = picker de los
adjuntos que inserta el token en el cursor; Ctrl+Enter guarda, Esc cancela; `inlineEditando` hace que `render()` no repinte
mientras se edita); cada `h4.sec` lleva «🖼️ imagen» (`imagenParaSeccion`: picker que inserta `[img:N]` justo debajo, sin entrar
en edición); cada figura tiene «✕ quitar de aquí» (`quitarImagenInline`, sigue adjunta); doble clic en el título de la lección y
en título/descripción del curso → `inlineTexto` (contenteditable, Enter guarda, Esc cancela; `guardarCampoLeccion`/`guardarCampoCurso`).
Las imágenes se siguen subiendo con «📎 Agregar foto/PDF» (fotos.js) y luego se colocan. **Nunca miniaturas** (Dylan, mismo
día: «como miniatura se abre en otra página; quiero que aparezca dentro del texto para ilustrar, como un PowerPoint»): toda imagen
se ve grande dentro del texto (en su marca o, si no se colocó, al final, rotulada «sin colocar» para el editor); solo PDF/
documentos quedan como tarjeta. Tocar una imagen abre un **lightbox** en la misma página (`verImagen`, ‹ › entre las de la
lección, Esc). Botón **«▶ Presentación»** (`presentar`): la lección en diapositivas a pantalla completa, un apartado (línea en
mayúsculas) por diapositiva con sus imágenes grandes, flechas/teclado/deslizar, contador, «Imágenes de referencia» al final con las
no colocadas; sin apartados, trozos de ~14 líneas. Probado con el espejo de Emerson (solo lectura): títulos, figuras en línea,
lightbox, presentación y el editor (abrir, picker, insertar, cancelar); el guardado solo con cuenta real.

### Academia: guías de la plataforma (2026-09-22)

`ops/academia.html` está abierta a todo el equipo interno (no a ALUCUFEL) y nunca se bloquea por parte pendiente. La
portada agrupa por categoría: las categorías que empiezan por "Guías" van primero, en verde y sin progreso (consulta
libre); el resto son cursos con avance/examen. Buscador de dudas (busca en títulos y texto de lecciones). Hay 22 guías
(una por módulo, ids `guia-*` en `academiaCursos`, lecciones `guia-*-NN`) redactadas desde el código: **al cambiar el
comportamiento de una pantalla, actualizar su guía** (desde la Academia como capacitador, o re-corriendo el script
`guias.py` de la sesión con el texto nuevo).

### Fichas ilustradas de producto (`ops/fichas/`, 2026-10-21)

Dylan: «cuando pido fotos de ilustración es para que quede similar a la ficha técnica del fabricante, una hoja intuitiva y
bonita». La Academia muestra las lecciones como texto plano con miniaturas al pie, así que las fichas de producto viven como
páginas propias: `ops/fichas/security-lamas.html` (primera; plantilla para shutters, mosquiteras, plegables…): cabecera azul
con logo e ilustración, chips de especificaciones, bloques numerados con la imagen junto al texto, tablas, pasos numerados,
listas ✓/✕, cadena de funcionamiento; responsive y lista para imprimir a PDF. Las imágenes son recortes de los esquemas de la
ficha del fabricante (sin logo ni contacto; fuente citada como FT-FV-01) subidos a Storage `academiaLecciones/guia-security-
lamas-NN/` con token de descarga (subida por REST con la credencial de firebase-tools: el PATCH de
`firebaseStorageDownloadTokens` no está permitido, pero la respuesta del upload ya trae `downloadTokens`). La guía
`guia-security-lamas` (categoría «Guías · Productos», 5 lecciones) enlaza la ficha como adjunto tipo «pdf» en la lección 1 (así
`fotosThumbsHTML` pinta una tarjeta 📄 clicable) y el comunicado del 2026-10-21 apunta a la guía.

### Pedidos de material del equipo a la oficina (`solicitudesMaterial`, 2026-11-01; flujo simplificado 2026-11-02)

Dylan: «el equipo me pide herramientas, tornillos, lo que sea por WhatsApp o de boca, no puedo seguir así»; al día siguiente: «más
fluidez, está muy complejo». FLUJO ACTUAL: el equipo pide porque sabe que falta (nadie verifica stock; Roosevelt NO es oficina —
la verificación vendrá cuando haya una persona dedicada al almacén). **pedida → la oficina (Sara y Dylan; Anny fuera a propósito)
elige 📲 «Pedir al proveedor por WhatsApp» (abre `wa.me` con el pedido; estado `pedido_proveedor`; luego adjunta factura u orden de
compra con fotos.js y «Enviar al chofer») o 🚚 «Pasar directo al chofer» (compra en persona; estado `chofer`) → el chofer ve el pedido
con sus adjuntos en el mismo tablero, lo compra/retira en su ruta y marca «Recogido» → «Entregada»** (con entrada al inventario si el
pedido venía de un ítem; precio opcional). «No se compra» exige motivo. Estados viejos `vista/comprando/lista` solo se muestran.
Quién atiende: `rrhhConfig/solicitudesMaterial {compras:[oficina], chofer:[…], inventario:[reservado]}`, editable en «⚙️ Quién
atiende» (admin). Proveedores con WhatsApp = `rrhhConfig/contratistasExternos.lista` (la de suplidor-wa.js) + «Otro número…».
- **Módulo compartido `ops/solicitudes-material.js`**: `crearSolicitud`, `sumarse`, `cambiarEstado`, `darEntradaInventario`,
  `mensajeProveedor` (texto WhatsApp sin precios ni datos de clientes), `escucharConfig/escucharProveedores/escucharSolicitudes`,
  `esGestor` (admin, oficina sin rol de obra, lista compras), `rolEn` (`chofer` = rol chofer o lista), `montarPedir` (modal con
  unidad en desplegable `UNIDADES` + empaque del ítem preseleccionado y equivalencia «1 funda = 100 unidades»), `montarAcciones`
  (formularios proveedor / chofer / recogido / entregada / rechazada), `solicitudCardHTML({usuario, gestor, chofer})` con adjuntos
  (`fotosThumbsHTML`/`fotoAddBtnHTML`, colección `solicitudesMaterial`, `pdf:true`), `listaChoferTxt` (lo que está «Para el chofer»).
- **`ops/inventario.html`**: botón «🙋 Pedir» en cada ítem, «Pedir algo que no está en la lista», `<details>` «Mis pedidos».
- **`ops/solicitudes-material.html`**: KPIs (urgentes, por decidir, con el proveedor, para el chofer), pestañas Pendientes / Entregadas
  / No se compran, filtros (hoy, 🚚 para el chofer, persona), «🚚 Lista para el chofer», «⚙️ Quién atiende» (Oficina / Chofer).
- **Panel**: mosaico «🙋 Pedidos de material» (badge = `pedida`) y tarjeta solo para urgentes sin decidir.
- **Push `solicitudMaterialPush`**: nuevo → oficina; `pedido_proveedor` → solicitante; `chofer` → chofer + solicitante; `recogido`
  → solicitante + oficina; `entregada`/`rechazada` → solicitante; `cancelada` → oficina. Nunca al autor del cambio.
- **Coordinador**: `pedidosMaterialAbiertos` + regla (urgentes en pedida, >2 días en pedida, >3 días en chofer).
- Regla `solicitudesMaterial`: read `operativo()`, create/update `oficina() || obra()`, delete admin. Guía `guia-inventario-03`.
- **Unidades al entregar (2026-11-03, Dylan: «2 fundas» sumaba 2 unidades al stock)**: el pedido guarda la unidad elegida y una
  foto del ítem (`itemUnidad/itemEmpaque/itemPorCaja`); `factorInventario(s, item)` da 1 (misma unidad), `porCaja` (el pedido viene en
  el empaque del ítem) o null. Al marcar «Entregada», `prepararEntrada` lee el ítem actual y rellena «Entran al inventario (en
  unidades)» = cantidad × factor con la línea «2 fundas × 100 = 200 unidades»; si es null, campo vacío y aviso rojo (hay que
  escribirlo). El movimiento `restock` y `entradaInventario.detalle` guardan esa equivalencia. «📤 Tomar» de `inventario.html` tiene
  el mismo selector unidades / fundas×N que «Agregar stock» y convierte antes de restar. Comunicados del 03/11 con el
  funcionamiento completo a Sara, Dylan (copia de sistema) y Roosevelt (cómo tomar y pedir).
- **Ruta simplificada (2026-11-03, Dylan: «mente de empresario, eficiencia y rapidez»)**. Diagnóstico con datos reales: 7 pedidos,
  6 sin decidir (todos reposición de tornillos de Roosevelt para el mismo proveedor), uno pedido dos veces; 5 estados con un toque de
  persona distinta cada uno. Cambios: (1) **decidir varios juntos** — casillas `.sol-sel` en los pedidos por decidir (`POR_DECIDIR`) del
  tablero, «☑ Seleccionarlos todos», barra fija «📲 Pedir al proveedor / 🚚 Al chofer» → `mensajeProveedorVarios` (un WhatsApp con la
  lista) + `pedirVariosAlProveedor` / `pasarVariosAlChofer` (`loteN/loteIndice`: el chofer recibe UN aviso por lote); (2) **chofer en un
  toque**: en estado `chofer` el botón es «✅ Lo traje» = entregada directa con la entrada al inventario convertida (sin pasar por
  `recogido`, que queda solo para pedidos viejos); el proveedor: «🚚 Lo retira el chofer» / «✅ Ya llegó»; (3) **formulario de llegada
  corto**: casilla «Entra al almacén» + cantidad convertida + «Precio total pagado» (el costo unitario se deriva = precio ÷ cantidad;
  `entregadaA` = quien pidió y los sumados, sin preguntar); (4) **sin duplicados**: `montarPedir({getAbierta})` — si la pieza tiene un
  pedido abierto, el botón de Inventario dice «🙋 Ya pedido» (`marcarPedidos`, tras cada render y cada cambio de pedidos) y el modal
  suma a ese pedido (`sumarse`) con la unidad fija; nota y obra plegadas en «＋ Nota u obra»; (5) **menos avisos**
  (`solicitudMaterialPush`): quien pidió solo en `entregada`/`rechazada`; oficina en nuevo, `entregada` y `cancelada`; chofer en
  `chofer` (uno por lote); `pedido_proveedor` sin aviso. Guía `guia-inventario-03` reescrita. Reposición automática por mínimo
  descartada por ahora: 66 de 90 ítems con mínimo están por debajo (mínimos sin ajustar).
- **Pago anticipado al proveedor (2026-11-03, caso Jaraba Import)**: estados nuevos `por_pagar` y `pagado` (en `ABIERTOS`; la consulta
  `in` admite 10 valores, van 9). **Lo que se SUBE con fotos.js mueve el pedido** (trigger `solicitudMaterialPush`, antes del «mismo
  estado → return»): en `pedido_proveedor` el archivo es la cotización → todo el lote (`loteProveedor`, lo pone `pedirVariosAlProveedor`)
  pasa a `por_pagar` con `cotizacion` y se crea UNA cita para la lista `rrhhConfig/solicitudesMaterial.pagos` (Anny): recordatorio sin
  fecha, `fijada:true`, `origen:'pedido_material'`, `solicitudIds`, `pushTitulo/pushCuerpo/pushUrl` (`enviarNotificacionCita` los usa:
  push «💳 Pagar pedido pendiente — proveedor» que abre Pedidos de material); `pagoCitaId` en cada pedido. En `por_pagar` el archivo es el
  comprobante → lote a `pagado` (`comprobantePago`), cita `completada:true, fijada:false`, push a la oficina (sin la lista pagos) «valida
  listo para recoger». La oficina toca **«✅ Validar: listo para recoger»** (`solValidar`, todo el lote → `chofer` con `pagoValidado`,
  nota «Pagado: retirar en …», un aviso al chofer por lote). En `chofer` el archivo es la factura de compra (`facturaCompra`); sin pago
  validado, «Lo traje» pide la foto de la factura (confirm para seguir sin ella). La tarjeta enlaza Cotización / Pago / Factura y la
  etiqueta del 📎 cambia por estado (`LBL_SUBIR`). «🚚 Sin pago anticipado: lo compra el chofer» = el camino viejo. KPI y filtro «💳 Por
  pagar / validar», columna «💳 Pagos» en ⚙️ Quién atiende, `rolEn().pagos`. Proveedor `jaraba-import` = Edwin Jaraba (Jaraba Import,
  `instala:false`, `pagoAnticipado:true`) en `rrhhConfig/contratistasExternos`. **Informe de costo de obra**: sus destinatarios
  excluyen `rrhhConfig/avisos.sinCostoObras` (Anny y Sara).
  Adjuntos en Storage bajo `solicitudesMaterial/{id}/` (las reglas de Storage no están en el repo: si la subida falla, revisarlas).
- **«⚙️ Cambiar estado» a mano (2026-11-04, Dylan: «una posibilidad de cambiar el estado directamente de la plataforma», tras dos
  pedidos marcados como hechos sin serlo)**: botón punteado en cada tarjeta para gestores (`opts.gestor`), también en pedidos cerrados
  (reabrir una entregada/cancelada por error). `solForm(id,'estado')` → select de los 8 estados vivos + motivo obligatorio →
  `solOkEstado`: `cambiarEstado(id, estado, usuario, {estadoManual:{de,a,por,email,fechaISO,nota}, rechazoMotivo?}, 'Cambio manual:
  X → Y · motivo')`. Solo cambia la etiqueta (no abre WhatsApp, no mueve inventario, no crea cita de pago); si el pedido ya tenía
  `entradaInventario` avisa que no se deshace. La tarjeta muestra «⚙️ Estado corregido a mano por X: motivo». El push de
  `solicitudMaterialPush` reacciona igual que a cualquier cambio de estado (p. ej. `chofer` avisa al chofer). `ESTADO_TXT.cancelada`
  pasó a «Cancelada» (ya no solo la cancela quien pidió). Guía `guia-inventario-03` actualizada.
- **Abrir WhatsApp NO marca el pedido (2026-11-04, Dylan: «por entrar a WhatsApp el pedido se marca hecho automáticamente, no debe ser
  automático»; los 5 pedidos marcados así el 03–04/11 se devolvieron a `pedida`)**: en la tarjeta suelta `solOkProveedor` abre WhatsApp,
  guarda el proveedor elegido en `pendProv[id]` y pinta la caja amarilla «¿Enviaste el mensaje?» → `solConfirmarProveedor(id)` es el
  único que llama a `cambiarEstado('pedido_proveedor')` (historial «envío confirmado»); «No, todavía no» cierra sin tocar nada. En el
  lote (`abrirLote('proveedor')` del tablero) el botón pasa a «Abrir WhatsApp» y, tras abrirlo, el cuerpo del modal se vuelve la
  confirmación y el mismo botón «✅ Sí, lo envié: marcar los N» ejecuta `pedirVariosAlProveedor`; Cancelar deja todo en «Pedida».
  **El mensaje al proveedor ya no lleva la nota de quien pidió** (`mensajeProveedor`/`mensajeProveedorVarios` sin `s.nota`).
  **Proveedor por defecto desde el inventario**: `crearSolicitud` guarda `itemProveedor` (texto libre `inventario.proveedor`, confidencial
  del ítem; `montarPedir` lo pasa desde `itemSel`; los 8 pedidos existentes se rellenaron a mano); `proveedorDe(texto, provs)` casa por
  palabra ≥ 4 letras (sin «import/ferretería/almacén…») contra nombre+empresa de la lista `rrhhConfig/contratistasExternos`, y
  `proveedorPorDefecto(lista, provs)` devuelve el id solo si TODOS los pedidos apuntan al mismo. Los dos formularios preseleccionan ese
  proveedor («· el del inventario para esta pieza»; si el texto no casa con ninguno, aviso ámbar «el inventario dice X, no está en la
  lista»). Trampa propia: `fs.consultar(col, {filtros:[…]})` recibe un OBJETO; pasarle un array devuelve la colección entera (hoy
  revirtió 3 pedidos de más, restaurados a mano).
- **Correcciones: nada es irreversible (2026-11-04, caso puntas PH2 ×2 «unidades» metidas en el lote de Jaraba y cotización subida:
  «todo está automatizado y no permite revertir errores; que el programa esté preparado»)**. En `solicitudes-material.js`:
  `editarPedido(id, usuario, s, {cantidad, unidad, nota, urgencia})` (botón «✏️ Corregir»: oficina siempre, quien pidió en `pedida`;
  guarda `corregido` + historial «Corregido: cantidad 2 → 2 · unidad unidades → cajas»), `sacarDelLote(id, usuario, s, motivo)`
  (botón «↩ Sacar de este pedido al proveedor» en pedido_proveedor/por_pagar/pagado → `pedida`, limpia proveedor/lote/cotización/
  pagoCitaId, `sacadoDeLote`, y `citaQuitarPedido` quita el id de `citas.solicitudIds`; cita cerrada si queda vacía),
  `deshacerLote(lista, usuario, motivo)` (botones «↩ Cotización equivocada» por_pagar→pedido_proveedor con `cotizacionAnulada` y cita
  cerrada; «↩ Comprobante equivocado» pagado→por_pagar con `comprobanteAnulado` y cita reabierta; «↩ Validado por error» chofer→pagado;
  siempre TODO el lote en ese estado; campo `deshecho`), `revertirEntradaInventario(s, usuario, motivo)` (casilla en «⚙️ Cambiar
  estado» cuando hay `entradaInventario`: `increment(-n)` + movimiento `ajuste` negativo + `entradaInventarioRevertida`). «⚙️ Cambiar
  estado» admite «aplicar a los otros N del lote» y cierra/reabre la cita según salga de / vuelva a `por_pagar`. La tarjeta muestra
  «📦 Va junto con …» (`opts.todas`) para que se vea qué arrastra una cotización. Datos del 04/11: lote de Jaraba devuelto a
  `pedido_proveedor` (cotización anulada, cita `daliVu…` cerrada), puntas PH2 → `pedida` con 2 cajas (inventario: empaque caja × 10).
  Guía `guia-inventario-03`, apartado «CORREGIR UN ERROR». Sin cambios en functions.

### Pedidos de material: tres caminos y «Para buscar» por parada (2026-11-28)

Dylan: «los pedidos que hace Roosevelt aparecen en Mi día; deberían aparecer en "Tienes cosas para buscar" junto con las compras
directas, es el mismo proceso (un pedido a buscar o ir a comprar); y administración debe poder elegir comprarlo nosotros (Inés en el
supermercado)». Y tras la maqueta: «en Mi día no deben aparecer los pedidos detallados, solo una línea "Pedidos por buscar" arriba,
apartada, que lleva a Transportes». Maqueta validada: https://claude.ai/artifact/KR2cUhJaeguacFiA2Tvby9.
- **Una pregunta por pedido en «Pedida», «¿Cómo se consigue?»** (`accionesHTML` en `ops/solicitudes-material.js`): 📲 Proveedor
  (WhatsApp, como siempre) · 🚚 **Lo busca el chofer** (`solForm(id,'chofer')`: el sitio es OBLIGATORIO → `s.parada {id, nombre, alias[],
  por, fechaISO}`; `paradaOpciones(provs, def)` = proveedores de `contratistasExternos` + «Otro sitio…» + «Donde él vea»
  (`PARADA_LIBRE`); `paradaDesde(valor, provs, otro)` nombra la parada como la EMPRESA («Jaraba Import») y deja el nombre de la persona
  como alias; preselección = `proveedorPorDefecto` del inventario o el proveedor ya pedido) · 🏢 **Lo compra la oficina** (estado NUEVO
  `oficina`, `solForm(id,'oficina')` → `s.compraOficina {email, nombre, lugar, por, fechaISO}` + `atiende` = la responsable; quién =
  `getPersonas` de `montarAcciones` (lista `compras` de «⚙️ Quién atiende» con nombres de `equipo`, quien decide preseleccionado)) ·
  ✖ No se compra. Varios a la vez: barra de selección con 📲 / 🚚 (`abrirLote('chofer')` pide la parada, `pasarVariosAlChofer(ids, nota,
  usuario, parada)`) / 🏢 (`abrirLote('oficina')`, `compraOficinaVarios(ids, persona, lugar, usuario)`).
- **Estado `oficina`** («La compra la oficina», `#1e7d4f`): en `ESTADOS`/`ABIERTOS` (10 justos para el `in`), tarjeta con «✅ Ya lo compré»
  (mismo formulario `entregada`: inventario convertido, precio, factura; guarda `compradoPor`) y «🚚 Mejor lo busca el chofer» (vuelve al
  camino 2 con parada y deja `compraOficinaDeshecha`). `materialDeOficina(sols, email)` alimenta el bloque **«🛍️ Te toca comprar»**
  arriba del tablero (`#toca-comprar` en `solicitudes-material.html`, `tocaComprado(id)` abre el formulario de la tarjeta); KPI «Compra la
  oficina» y filtros «🙋 Por decidir» / «🏢 Compra la oficina». Push (`solicitudMaterialPush`): `oficina` → UN aviso por lote a
  `compraOficina.email` («🏢 Te toca comprar…»), nunca al que decidió si es la misma persona; `chofer` dice la parada. Lo de la oficina
  NUNCA sale en Transportes, la banda ni Mi día.
- **Transportes (`ops/chofer.html`)**: `matChofer` (onSnapshot `estado == 'chofer'`) entra en «🛒 Para buscar» con `paradasParaBuscar(compras,
  material)` de `ops/chofer-pendientes.js`: compras directas (`orders.proveedor`, texto libre) y material (`parada.nombre` + `alias`, o el
  proveedor pagado: `paradaMaterial`) caen en la MISMA parada si comparten una palabra significativa del sitio (≥ 4 letras, sin «import»,
  «ferretería»… `GENERICAS`): «jaraba» ↔ «Edwin Jaraba (Jaraba Import)». Tarjeta `materialCardHTML` (qué × cuánto, quién pidió, «ya pagado»
  o «comprar y traer la factura», adjuntos con `fotos.js`, un solo botón «✅ Lo traje» → `solForm(id,'entregada')` de `montarAcciones`); sin
  «En ruta» (no es un viaje); el botón de parada «En ruta con las N compras» solo cuenta compras. «En espera (N)» suma el material.
  `pendientesChofer(orders, material)` → `r.material`; `resumenParaBuscar(p)` → «6 cosas en 3 paradas: Jaraba, Suplax, Euroamerica · 1 resto…».
- **Banda de Instalación**: `resumenParaBuscar` + detalle «3 compras directas · 2 pedidos de material del equipo»; SIEMPRE abre Transportes
  (se quitó el desvío a `solicitudes-material.html`). **Mi día**: `planDeHoy` ya no mete compras por parada, «Cargar/Recoger el resto» ni
  «Comprar / retirar» sueltos: un solo ítem `{ref:'buscar', buscar:true}` que `renderMiDiaAhora` pinta como tarjeta `.buscar-card` («🚚 Pedidos
  por buscar · N cosas en M paradas…») ARRIBA del plan, enlazada a `chofer.html`; en «Cerrar el día» es una línea Hecho/No; `tipoDe('buscar')`
  = Transporte. «Entregar: obra» (en ruta) sigue en el plan. Coordinador: consulta también `chofer`/`oficina`, campos `donde`, `compra`,
  `desdeDecision`; alerta `oficina` > 3 días. `listaChoferTxt` lleva la parada. Guía `guia-inventario-03` («CAMBIOS DEL 28/11/2026»).
  Probado con Firestore simulado por import map (`ops/_prueba-material.html`, `_stub-fs.js`, `_stub-fb.js`, borrados): 32 comprobaciones
  (tres caminos, parada obligatoria, lote, paradas mezcladas, «Lo traje» con inventario y vencimiento, «Ya lo compré», oficina → chofer).
  Deploy de functions pendiente de Dylan (`solicitudMaterialPush`, `coordinadorInformeDiario`, `coordinadorInformeAhora`).

### Notificaciones del Panel: el mensaje completo y «Ver conversación» a LA obra (2026-11-28)

Dylan: «quiero abrir la notificación y entender de una qué se marcó como problema; "Ver conversación" me lleva a Instalación pero a
nada en específico». En `ops/index.html`: `mensajesHTML(cms)` pinta los mensajes sin atender (los 3 últimos) como mini conversación
(`.n-msg`: quién, hora, texto y FOTOS en miniatura `.n-fotos`, PDF como enlace; un mensaje que es solo «📷» dice «📷 N fotos» y las
muestra); una tarjeta por pedido/trabajo con todos sus mensajes («3 mensajes de Miki»), campo `n.html` que `renderNotifs` inserta sin
escapar. `urlObra(col, id)`: trabajo → `instalacion.html?job=<id>`; pedido → su trabajo abierto en `instCache` si lo tiene, si no
`instalacion.html?order=<id>`; lo usan las tarjetas de mensajes, «Problema reportado por el chofer/instalador» y «Entrega en parte».
`ops/instalacion.html`: `abrirPorEnlace` lee `?job=`/`?order=` al arrancar (y los quita de la dirección con `replaceState`);
`intentarAbrirPorEnlace()` al final de `renderTodo` abre el panel del trabajo (`abrirJob`) y baja al hilo, o para un pedido abre su
trabajo (`jobsDeOrden`) o la pestaña «Por agendar» con la tarjeta `#ord-<id>` resaltada. Servidor (`functions/`):
`avisarComentarioInstalador(nuevos, lugar, docData, urlObra)` → el push de un mensaje abre esa obra (`?order=` desde el trigger de
`orders`, `?job=` desde el de `instalaciones`) también para gerencia, y el cuerpo dice «📷 N fotos» cuando el mensaje trae fotos.
`sw.js` (área cuaderno) abre la URL tal cual (`clients.openWindow`), no se tocó. Probado el render de la tarjeta con el código real
(`ops/_prueba-tarjeta.html`, borrada). Deploy pendiente: `enviarNotificacionPedido`, `enviarNotificacionComentarioInstalacion`.

### Instalación: reabrir con tres salidas, casilla limpia al enviar y banda de mensajes fina (2026-11-30)

Dylan (obra Steve y Alain, captura desde el teléfono): «al reabrir solo permite "por empezar"; debe proponer en proceso o por fallos a
rectificar», «la línea roja de mensajes pendientes no debería estar aquí: en la página principal del Panel, o una línea fina arriba»,
«después de enviar un texto se me queda escrito». En `ops/instalacion.html`: (1) en «Más opciones» de un trabajo completado,
`.reabrir-opts` «↩ Reabrir la obra como: ▶ En proceso · 🔧 Por fallos a rectificar · ⏳ Por empezar» → `reabrirJob(id, modo)`:
confirm (o `prompt` «¿Qué hay que rectificar?»), `cambiarEstado(id, estado, true)` (limpia validación y devuelve los pedidos que ese trabajo
cerró, como siempre) + `reabiertoMotivo` ('en proceso' | 'rectificacion' | 'por empezar'), fecha de hoy + `retomas` (`desde:'reabrir'`) e
`inicioReal` si faltaba para los dos primeros, `fecha:null`/`sin_fecha` para el tercero; «rectificar» guarda `rectificacion {texto, por,
fechaISO}`, un movimiento `estado:'rectificacion'` y crea la misión «Rectificar: …» (`misionAgregar`); `fechaTxtJob` antepone «🔧 Reabierta
por fallos a rectificar: …» mientras la obra siga abierta (`fechaTxtJobBase` es la de antes). (2) `hiloEnviar` vacía la casilla y los
borradores ANTES de `await updateDoc` (con LTE el snapshot local repintaba la tarjeta con el borrador antes de la confirmación y el
texto «se quedaba»); si el envío falla, el texto y las fotos pendientes vuelven a la casilla. (3) `ops/mensajeria-widget.js`: `enPanel`
(`/ops/` o `/ops/index.html`) → banda roja grande como antes; en cualquier otra pantalla `#msg-top.fina` (22 px, sin salto ni parpadeo,
`body.msg-top-fina`). Sin cambios de servidor ni reglas.

### Mi día: cada obra se cierra en su tarjeta (2026-12-02)

Dylan, con capturas de «Ver como» Miki/Wilson: «no le veo sentido a Mi día + la página 2 de "lo que se cumplió / lo que no": si en una
misión de una obra no pudimos hacer algo no hay dónde marcarlo; que los campos estén directamente para cada obra», y «la página
desorganizada como antes». Diagnóstico: el plan ponía primero las FRASES del informe del Coordinador (prosa) y «Te falta cerrar» arrastraba
meses. Maqueta validada (https://claude.ai/artifact/G2hDhPJg2GPGP7gQAD2EmV). Decisión: «la obra lo más sencillo posible: solo la obra y
botón Terminada / Pausada; al validar aparece 1 campo: qué se cumplió y, si algo no, qué y por qué»; las horas como último paso.
- `ops/parte-diario.html`: **una sola pantalla**. `renderMiDiaAhora` pinta `#plan-box` con `#plan-items` y llama a `renderResumen()`,
  que ahora pinta AHÍ las tarjetas de cierre (`.item`): obra = título + tipo/misiones + `[✅ Terminada] [⏸ Pausada | 📅 Otro día]` + enlace
  `.nofui-link` «No fuimos hoy»; al elegir: Terminada → misiones ✓ + campo único (opcional); Pausada → «¿Qué día vuelven?» (Sin fecha /
  Mañana / El lunes / `input date`) + misiones + campo OBLIGATORIO; No fuimos → motivo (`MOTIVOS`) + campo. Entregas/recordatorios: Hecho /
  No (+ motivo y campo). El campo escribe `items[i].nota` (`resNota`); `resObra`/`resSet` ya no borran la nota al cambiar de botón. Quien no es
  encargado (`soloPlan()`) ve las tarjetas sin botones; admin ve «Vista de gerencia». Título «Tu plan de hoy · N de M cerradas»; el botón
  `#btn-ir-cerrar` dice «Enviar el parte del día ›» (amarillo cuando todo está cerrado) y `irCerrar()` → `validarCierre()` (estado en
  cada ítem, motivo con No/No fuimos, nota ≥ 3 letras con Pausada; si falta, vuelve a `plan` con alert) → `prellenarHoras()` → paso 3.
  «Pedidos por buscar» (`ref 'buscar'`) ya no es una línea del cierre (`prepararResumen` y la sincronización lo filtran).
- Las frases del informe (`lineasMias`) salen de la lista: botón `.coord-link` «📋 Lo que te dice el Coordinador (N) ›» → `verInforme`
  (el acuse se hace al abrirlo, no al pintar).
- «Gestionar el día» queda solo con las horas: `#paso1`/`#paso2`/`.steps` eliminados; `setPaso(n)` coerciona `n < 3 → 3`, pinta
  `renderLoMarcado()` (card «Lo que marcaste hoy» + «‹ Cambiar algo en Mi día») y `renderParte()`. `pasoSiguiente()` = validar + horas.
  `enviarParte` → `validarCierre()` y `Object.assign(resumenActual, resumenTexto(items))`: `resumen.cumplido` = «Obra: terminada — nota ·
  Entrega: hecho» y `resumen.noCumplido` = «Obra: pausada, vuelven el … — nota · Obra: no fueron (motivo)» (o «Nada»), así el Coordinador
  (`coordinador.js`), el acuse nocturno (`parteAcuseCoordinador`) y Seguimiento siguen leyendo lo mismo. **Sin cambios en functions.**
- `vistaInicial`: siempre `plan` (se quitó la regla de las 15:00 y `?cerrar=1`); solo `?fecha=` de un día pasado (`?bloqueo=1`, corregir)
  y admin abren en las horas. Borrador del teléfono: `cierreAplica()` admite `vista === 'plan'`; los oyentes de captura incluyen
  `#plan-items`; `renderMiDiaAhora`/`renderResumen` no repintan mientras se escribe en una tarjeta (`activeElement`).
- «Te falta cerrar»: lo de ≤ 7 días a la vista; lo más viejo (`viejo: true` en `pendientesRegistro`: pedido en ruta > 7 d, obra en proceso
  > 7 d sin retoma (umbral 3 d, antes 5), recordatorio vencido > 7 d) plegado en `details.mas` «Más antiguos (N) · hay que cerrarlos»
  (Dylan: Wilson tiene que cerrarlos, es su responsabilidad).
- Demo: tour reescrito (12 pasos; «Cierra cada obra en su tarjeta», «Horas del equipo y enviar»); `demoResumen` pone la nota de Niza.
- Probado a 375 px en `?demo=1` (toques reales): Terminada → campo; Otro día → chips + campo obligatorio; Hecho; borrador sobrevive a la
  recarga; «Enviar el parte del día» bloquea sin nota de la pausada, abre horas con «Lo que marcaste hoy» y filas prellenadas; el parte
  guardado trae `items[].nota/regreso` y `cumplido/noCumplido` generados; `aplicarObras` cierra Niza y pone fecha a Riviera; `?fecha=`
  abre horas de un día pasado; `?demo=midia` recorre los 12 pasos sin error. Roosevelt desbloqueado (`paginasBloqueadas: []`, él y su
  espejo). Comunicado a Wilson por Mensajería (datos viejos: parte del 28/11 en borrador, recordatorios y obras en proceso).

### Mi día: la obra en proceso es obra de hoy, pausar sin fecha, Coordinador por obra (2026-12-02, segunda vuelta)

Dylan (captura de Miki): «"Te falta cerrar" no tiene sentido porque justamente se está trabajando este día con eso (Daria en proceso
desde el 25/11 sin fecha de hoy); "Del Coordinador" es innecesario; "Lo que te dice el Coordinador" es demasiado texto». Decisiones:
«tienen la obligación de poner Terminada o Pausada en cada obra; NO deben elegir cuándo regresan: la obra reaparece cuando la oficina la
agenda» y «pantalla + Coordinador».
- `planDelDia(dia)`: **ESTRICTO por fecha** (decisión final de Dylan la misma tarde, tras ver Plaza Manuela y La Palmerie en el plan de
  Miki: «número 2: pausa todo lo que queda en proceso que no esté agendado hoy; de ahora en adelante todo se marcará correctamente»):
  solo la obra con fecha de ese día o retomada ese día; una obra en proceso sin fecha NO sale (la oficina la agenda). Hubo una hora en
  que `enProcesoHoy` metía toda obra en proceso: se quitó. `pendientesRegistro` ya no lista obras (solo pedidos en ruta y recordatorios
  vencidos; lo de > 7 días plegado en «Más antiguos»). **Datos 2/12**: Stacy — La Palmerie (levantamiento) → completado por Dylan;
  Plaza Manuela → `enPausa:true, fecha:null` (`pausadoDesdeLimpieza`); Pablo — Villa quitaespuelas 3 (fecha 4/12) y Vero — Jardines de la
  bonita (5/12) se dejaron con su fecha futura (no salen hasta ese día). Daria, Delvis y Aloha parte 2 tenían fecha de hoy.
- **Pausada = sin fecha**: se quitaron los chips «¿Qué día vuelven?»; `aplicarObras` pone siempre `enPausa:true, fecha:null` (la oficina
  la agenda desde Instalación/Calendario y reaparece ese día). `regreso` queda solo en resúmenes viejos. La tarjeta dice «Queda en pausa ·
  la oficina la agenda de nuevo». En Instalación el equipo CONSERVA «Retomamos hoy» / «Empezamos hoy» (Dylan 2026-12-02: «esos botones
  sí se pueden dejar»); lo que no elige el equipo es una fecha futura de regreso.
- Se quitó la tarjeta «Del Coordinador» (era el acuse nocturno).
- **Instrucción del Coordinador dentro de cada obra**: `functions/coordinador.js` `FORMATO_INFORME` exige al final un bloque
  `PARA CADA UNO` con líneas `@Nombre · Cliente — Obra: instrucción (≤ 15 palabras)` (`—` si no hay obra). En Mi día,
  `coordLineasDe(inf)` las lee (compat: sin bloque, recorta las frases «- Nombre … → Obra: tarea» de siempre), `casaObra(a, b)`
  (normaliza y compara por inclusión o ≥ 60 % de palabras ≥ 4 letras en común, sin «casa/villa/parte…») casa cada línea con la tarjeta
  (`coordParaObra(label)` → `.coord-line` azul dentro de la obra); las que no casan van en «📋 Del Coordinador, además». **Oculto tras
  «📋 Ver detalles del Coordinador ▾»** (Dylan, mismo día: «lo ideal sería que aparezca directo en la obra oculto en un botón»): `.ver-det`
  → `coordToggle(ref)` (`coordAbiertos`, sobrevive a los repintados) muestra la línea corta + los párrafos «- …» del informe que nombran la
  obra (`coordDetalleObra`, máx. 4, sin el bloque PARA CADA UNO); sin nada del Coordinador no hay botón. El enlace
  «📋 Informe del Coordinador de hoy ›» abre `informeHtml(m)`: «Para ti hoy» arriba y el informe por secciones plegables (`details.inf-sec`,
  título = texto en MAYÚSCULAS antes de «(», «—» o «:»; la primera abierta; la cabecera INFORME MATINAL y PARA CADA UNO no se listan).
  **Deploy pendiente de Dylan**: `firebase deploy --only functions:coordinadorInformeDiario,functions:coordinadorInformeAhora`.
- Probado en `?demo=1`: Plaza Manuela (en proceso) en el plan; sin «Del Coordinador»; informe viejo → líneas recortadas en Niza y
  Riviera; informe con `PARA CADA UNO` → línea exacta en cada obra y la sin obra en «además»; sheet con 5 secciones y «Para ti hoy».

### Partes del día: pop-up para gerencia en el Panel (2026-12-10)

Dylan: «necesito recibir un reporte a mi página cada día desde que rellenan y que me aparezca como pop-up cuando abro mi página; ahí
decido qué hacer: marcar leído, poner comentario o tomar decisión con estas informaciones. De momento no recibo nada de esto». Diagnóstico:
el `resumen` del parte (estado por obra, nota «hicimos / queda pendiente», misiones, horas) ya se llenaba bien, pero nadie se lo mostraba a
gerencia (acuse nocturno apagado el 4/12, informe matinal solo al día siguiente, Seguimiento hay que ir a buscarlo). Maqueta validada
(https://claude.ai/artifact/FBjobY9eXEweoAJU598UMK).
- **`ops/index.html`, bloque «PARTES DEL DÍA»** (tras los snapshots de feriados) + `#modal-partes` (antes de `#modal-mediciones`, mismo
  mecanismo de posponer: `artal_partes_posponer_hasta`, 15 min / 1 h / «Mañana»). Fuente: `partesDiarios where fecha in [hoy, ayer,
  anteayer]` (hora RD), sin `borrador`, con `resumen.items`, y sin **`leidoGerencia.<correo>`** (marca POR PERSONA: Anny y Dylan leen cada
  uno lo suyo). Por parte: encargado, hora de envío, con quién, horas por persona (`⚠ N h extra` sobre `rrhhConfig/parteDiario.horasJornada`),
  y por obra: estado (`pdEstadoChip`), la nota partida en «✅ Hicimos / ⏳ Queda pendiente» cuando trae esos títulos (`pdNotaHtml`; si no, «Lo
  que escribió»), misiones terminadas y las que siguen pendientes (el trabajo se lee con `getDoc` bajo demanda, `pdInst`), y si ya está
  agendada. **Botones**: «✓ Leído» (`leidoGerencia`), «💬 Comentar a X» (va al hilo de la obra con `deRol:'gerencia'` —misma escritura que
  «responder» del centro de notificaciones, el servidor avisa al equipo—; con varias obras un select; sin obra → `mensajes` tipo
  `comentario_parte`; copia en `partesDiarios.comentariosGerencia[]`), «⚡ Decidir sobre esta obra» (solo trabajos abiertos): **Agendar el
  regreso** (datetime, default siguiente día laborable 8:00, misma escritura que `reprogramarJob`), **Agregar misión** (sugiere la primera
  línea de «queda pendiente»; reabre un trabajo completado como `misionAgregar`), **Instrucción a fábrica** (`comentarioParaFabrica*` en los
  pedidos de la obra), **Pedir material** (enlace) y **Darla por terminada** (completado + validado, `cerradoDesde:'panel-parte'`; los pedidos
  los cierra `pedidoSigueTrabajo`). Cada decisión deja movimiento en `movimientosInstalaciones`. Desde las 7 pm de un día laborable, línea roja
  «⚠ Sin parte hoy: Miki (hay un borrador sin enviar)» con los encargados de `rrhhConfig/parteDiario.encargados` (`desde` ≤ hoy). No repinta
  mientras se escribe en un campo del modal. Tarjeta `pd:` en el centro de notificaciones como respaldo («Ver y decidir» → `partesVer()`).
- **Horas en una obra que cierra OTRO encargado (Dylan 2026-12-20, parte de Miki del 19/12: «¿por qué está sin obra?»)**: por la jerarquía
  del parte, Miki solo pudo cargar 5 h en Lomita Maravilla 18 (la lleva Wilson) y el pop-up decía «Sin obras marcadas en el resumen».
  `pdSoloHorasHtml(p, obras)` pinta una fila ⏱ por cada obra de las `lineas` sin tarjeta de cierre en ese parte: «5 h de Miki · la cierra
  Wilson, que todavía no envió su parte» / «…en su parte: pausada» / «…que no la marcó en su parte» / «obra ya cerrada o sin trabajo
  abierto» (trabajo por `cliente|obra` normalizado contra `instCache`, `responsableParte` de `ops/parte-responsable.js`, el otro parte del
  mismo día en `partesCache`). El texto «Sin obras marcadas» solo queda cuando no hay ni tarjetas ni horas en obra.
- **functions `parteDiarioGerenciaPush`** (onDocumentWritten partesDiarios): push a `admin` cuando cambia `resumen.fechaISO` de un parte no
  borrador («📋 Parte de Roosevelt · jue 10 dic — Heinz: pausada · 18 h del equipo. Ábrelo en el Panel…»). **Deploy pendiente de Dylan.**
- Sin cambios de reglas (admin ∈ `oficina()` escribe `partesDiarios`). Probado con el código real del bloque y Firestore simulado
  (`ops/_prueba-partes.html`, borrada): dos partes reales del 10/12, nota en dos columnas, horas extra, «sin parte» de Miki, agendar / misión
  sugerida / fábrica / comentar / leído (desaparece) / terminar. El Panel real requiere sesión admin: lo verá Dylan.
- **Datos Heinz 10/12**: el trabajo del 4/12 (`YskMq…`) lo cerró Roosevelt desde Mi día; el de las 3 PV (`othOjV…`, auto_fabrica 8/12) sigue
  abierto en proceso, por agendar, con las dos misiones del parte de Roosevelt (silicón blanco por dentro, puño izquierdo). No se reabrió el
  del 4/12 (devolvería el primer pedido a «parcialmente listo»).

### Mi día: Miki bloqueado por horas en una obra fuera del plan (2026-12-06)

Dylan (capturas del sábado 5/12): «Miki me dijo que está bloqueado en esta página». Datos: Miki no tenía parte del 5/12; cargó 4 h en
«ECO 83 — Villa Aloha-1 (Gabor) Fabricación parte 1/2» (trabajo `FY4S…`, en proceso, `enPausa`, sin fecha, asignado a él) → la obra no
estaba en `planDelDia` (estricto por fecha). Bucle: «Enviar parte» añadía la obra al cierre (bloque `faltan` de `enviarParte`) y llamaba
`setPaso(1)` (paso que ya no existe desde el 2/12: se quedaba en las horas con la obra «sin marcar»); al pulsar otra vez, `validarCierre` →
«Falta cerrar…» → `setVista('plan')` → el filtro M1 de `renderResumen` la QUITABA del cierre por no estar en el plan → ninguna tarjeta para
cerrarla → vuelta a empezar. Arreglo en `ops/parte-diario.html`: el ítem añadido por horas lleva `porHoras:true`; M1 lo conserva; la tarjeta
se pinta en Mi día con la etiqueta «no estaba agendada hoy · le cargaste horas, di cómo quedó»; el aviso manda a Mi día (`setVista('plan')`);
si la fila de horas se quita después, el ítem sale solo del cierre. De paso: «2 misiónes» → «2 misiones». Probado en `?demo=1` (Plaza
Manuela, en proceso sin fecha de hoy): horas → Enviar → tarjeta en Mi día → Pausada + nota → Enviar → parte enviado con la obra en el resumen.

### Horas del parte: sin duplicados, tope 9 h + 3 extras, obra siempre con nombre (2026-12-04, altos 1–3 de la auditoría)

Dylan: «si el parte destino ya está enviado, no añadir a quien ya tiene horas en esa obra (o sustituir) y avisar; un empleado no puede
trabajar más de 9 h en un día (a menos que haya 1/2/3 horas extras) pero duplicar horas es imposible».
- **Instalación (`#modal-val`)**: al cargar horas al parte del encargado que lleva la obra, una persona que ya tiene fila en esa obra se
  SUSTITUYE (no se apila), aunque el parte ya esté enviado (`horasSobreParteEnviado:true` en el trabajo); el total del día por persona
  (este parte + los de los demás encargados, `otros`) no pasa de `horasJornada + 3` = 12 h: se recorta o se descarta con aviso.
- **Mi día (`enviarParte`)**: dos filas de la misma persona en la misma obra BLOQUEAN (antes `confirm`); `MAX_H` = jornada + 3 contando
  los otros partes del día → bloquea con la lista de quién se pasa.
- **Lista de obras (`obrasDisponibles`)**: si un cliente tiene obras con nombre, no se ofrece el cliente a secas (caso «Vero solucentro»
  vs «Vero solucentro — Jardines de la bonita»); la obra escrita a mano exige «Cliente — Obra»; `keyCasa(k, j)` casa una línea vieja con
  solo cliente contra los trabajos de ese cliente (`ajenas`/`faltan`).
- **`aplicarObras`**: salta la obra si al enviar ya la lleva otro encargado (`responsableParte` ≠ encargado del parte) o ya está completada.

### Altos 4–13 de la auditoría de Instalación/Transportes (2026-12-04)

- **Seguimiento** (`guardarConfig`): conserva el ORDEN guardado de los encargados (es la jerarquía del parte), los nuevos van al final con
  `desde` = hoy (antes se reordenaba alfabéticamente y `desde` quedaba vacío → el bloqueo exigía 6 días atrás).
- **Transportes**: `listasParaRecoger`/`nadaMarcadoEnFabrica` (`ops/partes.js`): un pedido listo (o en ruta) sin NINGUNA parte marcada por
  fábrica se recoge/recibe completo (`queRecogerHTML`, `recepcionPartesHTML`, `fotoPartes` de chofer-pendientes; las pantallas de fábrica
  siguen con `listasFabrica`). `render(docs)` no repinta si hay un formulario de recepción abierto o foco dentro de la lista
  (`hayFormularioAbierto`, `renderDiferido` → `renderSiPendiente()` al cerrar). `sacarDelViaje(id, o)` (extraído de «No va en ruta») lo
  usa también «No está listo» sobre un pedido en ruta: sale del viaje y se reparte el costo antes de volver a fábrica.
- **Instalación**: `completarPedidosReferenciados` solo trae los pedidos de trabajos ABIERTOS (+ el abierto en el panel, llamado desde
  `abrirJob`) en lotes de 10 en paralelo (antes ≈100 lecturas en serie por los 107 completados).
- **Historial / servidor**: «cambiar» ficha escribe `clienteEnlace:'desvinculado'` y `pedidoEnlazarCliente` no re-enlaza con esa bandera.
- **Parte**: `incluidosEmails` (Mi día e Instalación) solo con quien tiene horas > 0 y no está «ausente» (puntos daba +10 y −5 el mismo día).

### El Coordinador ya no habla solo con el equipo (Dylan 2026-12-04)

Dylan: «con esta dinámica ya el coordinador no es necesario que envíe mensajes en la página de los chicos, esto usa tokens y genera
doble trabajo; que yo le dé órdenes al coordinador es suficiente y, si le pido que envíe algo, que lo haga, pero que no sea automático».
Hecho: (1) `rrhhConfig/coordinador` → `destinatarios` = Dylan y Anny, `lectores` = [] (el informe matinal `coordinadorInformeDiario` sigue
existiendo, solo para gerencia; el bloque PARA CADA UNO del formato se conserva); (2) `parteAcuseCoordinador` apagada con
`ACUSE_NOCTURNO_APAGADO = true` (la función se conserva para no borrarla del proyecto; deploy pendiente); (3) Mi día ya no se suscribe a
`mensajes` (`informesMios` queda vacío → desaparecen «Ver detalles del Coordinador», «Informe del Coordinador de hoy» y «Del Coordinador,
además»; el código de pintado sigue ahí, inerte) ni dice «En unos minutos el Coordinador te contesta»; el tour del demo perdió los dos
pasos del Coordinador. El chat de Mensajería con el Coordinador no cambia: Dylan da las órdenes y `mensaje_interno` manda al equipo solo
cuando él lo pide. Guía `guia-parte-diario-01` sin la viñeta del Coordinador. El índice `mensajes(destinatarios, fecha)` del M5 queda sin uso.

### Auditoría del Coordinador de Obras (2026-12-08): qué se mantiene y qué se canceló

Dylan: «auditoría del funcionamiento y uso al día de hoy del coordinador; las funciones que mantenemos y lo que cancelamos». Datos: 50
informes (32 de la Cloud Function, ningún día laborable sin informe desde el 30/10, ≈ 42 k tokens de entrada cada uno, ≈ US$ 0,17); el chat
«Responder al Coordinador» tuvo 32 respuestas, todas de Dylan, entre el 1 y el 11/11 y ninguna después; el acuse nocturno (29 avisos) quedó
apagado y verificado el 4/12; el agente local de esta app (rutina `coordinador-obras-matinal` + `scripts/ops`) es el canal real de órdenes
(655 escrituras registradas). Decisiones de Dylan: (1) **se quita el bloque «PARA CADA UNO»** del formato (`FORMATO_INFORME` y `REGLAS` de
`functions/coordinador.js`; nadie del equipo lo recibía); (2) **el chat de Mensajería se MANTIENE y se mejorará** («para acostumbrarnos a
trabajar desde ahí; cuando vendamos el sistema el tercero debe poder usarlo al 100 %»); (3) **el único interlocutor es Dylan**: Wilson no
trabaja todavía con la herramienta (PERSONA de `coordinador.js`, `sistemaChat` de `coordinador-chat.js`, los dos documentos del agente y una
lección en `coordinadorConfig/lecciones`); los destinatarios del informe siguen siendo Dylan y Anny (`rrhhConfig/coordinador`, sin cambio);
(4) la rutina local de 8:05 sigue activa como «traer el informe aquí»; si la Mac está dormida falla sin consecuencias (el informe ya está en
Mensajería). **Deploy pendiente de Dylan**: `coordinadorInformeDiario`, `coordinadorInformeAhora`, `coordinadorRespuestaProcesar`.

### Medios de la auditoría de Instalación/Transportes + hora prevista en Mi día (2026-12-04)

- **Mi día en orden del día con la hora en el título** (Dylan: «en la página de Wilson le aparece primero Delvis y después Vero
  solucentro, en orden del día es al revés; agrega los horarios previstos en el título con un color visible»): `planDelDia` añade a cada
  ítem `ts` (hora de `j.fecha` si es de ese día; si entra por una retoma de hoy, la hora de la retoma solo ORDENA) y `hora`
  (`horaPrevista(v)`: «8:00 am», vacío a medianoche = agendada sin hora); orden = lo propio primero y dentro por `ts` (sin hora al final).
  `horaChip(h)` pinta el chip amarillo `.hora-chip` (⏰ 8:00 am) delante del título en las tarjetas de cierre (`itemHtml` usa `pl.hora` del
  plan), en las de solo lectura (`roHtml`) y en el programa de un día (`renderDia`); `renderResumen` pinta `resumenActual.items` en el orden
  del plan (`pos`), sin reordenar el array. El demo (`ts(n, h)`) lleva horas distintas.
- **Medios M1–M19** (todos salvo los 4 de DATOS, que esperan el OK de Dylan por ítem): M1 `renderResumen` quita del cierre lo que ya no
  está en el plan (`instListo`); M2 `setVista('plan')` vuelve la fecha a hoy (no para admin/vista previa); M3 recarga al cambiar el día
  (cada 60 s, si nadie escribe); M4 «Otro día» en obra sin empezar → `porAgendar:true, enPausa:false, fecha:null` («📅 Por agendar» en
  Instalación; `reprogramarJob` y `instalacionActividad` lo quitan); M5 mensajes de Mi día acotados a 30 días con el índice
  `mensajes(destinatarios CONTAINS, fecha ASC)` creado por API el 2026-12-04 (script `indice.js` del scratchpad: token de firebase-tools +
  REST de índices); M6 `estadoEntrega` = «Entregado» si la entrega es anterior a las partes (sin `recibidoPartes`/`entregaPartes`); M7
  `marcarSinInstalacion` cierra (`status:'completado'`, `cierreAutomatico:'solo_recoger_entregado'`) si ya estaba entregado; M8
  `confirmarEntrega` bloquea una entrega sin ninguna parte y `confirmarInstalacionBio` pide confirmar con entrega parcial; M9
  `ESTADOS_RESTO` incluye `completado`; M10 Transportes baja activos + `fechaEntregado >= 120 días` y «Año/Todo» cargan el resto una vez
  (`cargarEntregadosViejos`); M12/M13 misiones por `m.id` (índice solo para misiones viejas sin id) y `misionAgregar(id, tituloDado)` no
  arrastra el borrador; M14 Instalación baja `estado in [pendiente, en_proceso]` + `validadoFecha >= 90 días` (`jobsUnir`; un `?job=`
  viejo se trae con `__traerJob` y queda en `jobsExtra`); servidor (deploy pendiente de Dylan): M15 acuse nocturno lee la retoma como
  objeto, M16 `procesarRecurrencias` consulta solo `repetirGenerado == false` (Calendario y el servidor siempre lo escriben), M17 la
  ocurrencia generada lleva `generadaPorServidor:true` y `enviarNotificacionCita` no manda push por ella, M18 `procesarRecordatoriosMulti`
  apaga los avisos de trabajos completados y citas hechas (y `reprogramarJob` rearma `recordatoriosPendientes`), M19 `instalacionActividad`
  pone `enPausa:false`. Trampa propia (dos veces): un comentario `//` al final de un reemplazo se come el resto de una línea larga → usar `/* */`.

### Fabricante por ítem (y por elemento) en un solo pedido — caso Lomita Maravilla (2026-12-05)

**⚠️ PENDIENTE DE AJUSTE (Dylan, mismo día, al ver el resultado)**: «ALUCUFEL no debe saber que una obra no es totalmente de él: le debe
aparecer una orden normal como siempre, solo que modificamos el nombre [de la obra] y dejamos el número de teléfono (que ellos no ven) como
vínculo de obra» → la parte de ALUCUFEL descrita abajo (filtro `fabsDe`, aviso «Solo una parte…», `?fab=` en la ficha) hay que REHACERLA
como pedido hijo normal enlazado por teléfono (memoria `artal-fabricante-por-item-pendiente`, orden de prioridad). Y el bloque «Quién
fabrica» de Fábrica interna: «sí, pero sin complicar procesos, de la manera más sencilla posible». Hasta entonces, no seguir construyendo
sobre esta parte.

Dylan: «Lomita Maravilla 18 (Michael Dentressangle) se hace una parte con Euroamerica como fabricante, un shutter fabricado por Delvis y las
ventilaciones por ALUCUFEL; hay que unir todo y permitir todo el flujo de entrega». Maqueta validada («dale, oficina asigna, oficina marca
por Delvis y Euroamerica»). **Un solo pedido y un solo trabajo**; el fabricante se decide ítem por ítem y, en una fachada compuesta o un ítem
con paño adosado, por ELEMENTO. Todo lo comparten `ops/partes.js`, la ficha del cuaderno (`index.html`, bloque `getPartesFabrica`) y el
espejo del servidor (`partesSetSrv`/`fabDeSrv` en functions): **si cambia uno, cambiar los tres**.
- **Datos (`orders`)**: `fabricantes.{iid}` = `'taller'` | `'alucufel'` | id de suplidor de `rrhhConfig/contratistasExternos.lista` |
  `'comprado'`; `fabricantes.{iid}/{el}` para un elemento; `fabricantesMeta.{fab} = {nombre, instala}` (lo escribe la oficina al asignar);
  `fabSalida.{fab}` (AAAA-MM-DD), `fabListo.{fab} = {fechaISO, por, instalado?}`. Sin asignar = `fabDefault(o)` (taller si `destino
  interno`, si no alucufel) → los pedidos de siempre no cambian. Reglas: los cuatro campos están en `protegidosObra()` (solo oficina).
- **Elementos** (`elementosDeItem(st)` → `partesDeItem` con claves `<el>__<parte>`: `fa__marco`, `c2r1__hojas`, `tubos__tubos`,
  `arriba__louvers`): fachada = faja arriba (`fa`, «Ventilación superior (faja)» si louvers/tubos), celdas `c{col}r{fila}` (nombre por
  `CELDA_NOM_P`; `vacio`/`fus` no cuentan; `pflot` = vidrio + kit), faja abajo (`fb`), tubos de refuerzo (`tubos`, si hay alguno marcado);
  suelto con paño = `base` + `arriba`/`abajo`. **Compat**: `tieneClavesPlanas` → un ítem con marcas planas (`marco`…) o `recibidoPartes`
  planas sigue plano (ningún pedido viejo cambia). `esCompuesto`, `labelParte` (`l` = «Elemento · Parte», `pl` = solo la parte).
- **Helpers**: `fabDe(o, iid, k)`, `fabMeta`, `fabInstala`, `fabsDe(o)` (fabricantes presentes), `itemsDeFab`, `partesDeFab`, `fabCorto`
  (sufijo «(Euroamerica)» en `partesTxt` cuando hay varios). `listasParaRecoger` EXCLUYE lo de un fabricante con `instala` (Delvis trae e
  instala: no se recoge). `cambiosItemTodo(o, iid, soloFab)` y `cambiosListoParaCargar(o, soloFab)` marcan solo lo de ese fabricante; el
  `status` es GLOBAL (`listo_para_cargar` solo cuando todos marcaron todo, si no `parcialmente_listo`). `partesFabricaHTML(id, o,
  {soloFab})` agrupa por elemento, etiqueta `.pf-fab` y deja grises (sin clic) las partes de otro fabricante.
- **Fábrica interna** (`ops/fabrica-interna.html`): entra todo pedido con algo que no sea de ALUCUFEL (`fabsDe(o).some(f => f !==
  'alucufel')`). Bloque `fabricantesHTML` «🏷️ Quién fabrica cada ítem · Euroamerica + Delvis + ALUCUFEL» (`details`, abierto si pendiente
  o sin asignar): select por ítem (`fabOpciones()` = taller, ALUCUFEL, suplidores activos —`instala` = `s.instala !== false` y no es de
  vidrio/tubos/perfiles ni de pago anticipado—, comprado), sub-fila por elemento («igual que el ítem»), «Todos los ítems →» (`fabSet(id,
  '*', fab)` borra los overrides por elemento), y una línea por fabricante con estado (en fábrica / parcial n de m / listo / ✓ en la obra),
  «📲 Pedir por WhatsApp» (`fabPedirWA`: `armarMensajeSuplidor(id, o, sup, ids)` con solo sus ítems + `enviadoASuplidor[].items`),
  «✅ Listo en X» (`fabListo`: `cambiosItemTodo(…, fab)` + `fabListo.{fab}` + status derivado), «✅ X lo trajo e instaló» (`fabInstalado`:
  partes listas + `marcarEntregado(… via 'contratista', quien, partes de sus ítems, desde 'fabrica-interna-contratista')`), fecha de salida
  (`fabSalidaSet`). Las chips del taller: `partesFabricaHTML(id, o, {soloFab:'taller'})`; «Listo para cargar» usa `soloFab 'taller'` cuando hay
  varios fabricantes.
- **ALUCUFEL** (`ops/alucufel/fabrica.html`): ve el pedido si `fabsDe(o).includes('alucufel')`; aviso «Solo una parte de esta obra es de
  ALUCUFEL (N de M ítems)»; chips y «Listo para cargar» con `soloFab 'alucufel'`; «Ver hoja» abre la ficha con `openOrderPreview(id, null,
  {fab:'alucufel'})` → `order-preview.js` añade `&fab=` → en el cuaderno `injectFabricaChecklist` filtra por `FAB_PARAM` (`fabDeFicha`), los
  ítems ajenos dicen «Este ítem no es tuyo: lo fabrica X» y el guardado es **parte por parte** (`partesFabrica.{iid}.{k}`, ya no el objeto
  entero) para no pisar lo de otro fabricante. Push: `enviarNotificacionPedido` 0) avisa a `fabrica` cuando ALUCUFEL entra en `fabsDeSrv`
  de un pedido que no era suyo («Nuevo pedido de fabricación (una parte) · N ítems para ALUCUFEL»).
- **Transportes**: «Qué recoger» y la recepción muestran «📍 Euroamerica» por pieza cuando hay varios fabricantes y «lo trae e instala
  Delvis» en lo del contratista (sin casilla). **Instalación**: `fabricantesResumenHTML(o)` en la tarjeta del pedido (una línea por
  fabricante: ✓ en la obra / listo · lo recoge Transportes / parcial / en fábrica · salida / lo trae e instala X); `pedidosSinEntregar`
  ignora pedidos cuyo material es todo de contratistas que instalan. **Panel**: badges ALUCUFEL / Fábrica interna por `fabsDe`.
  **Coordinador**: `pedido().fabricantes` («Euroamerica 9 ítems (listo) · ALUCUFEL 2 (en fábrica, salida …) · Delvis 1 (trae e instala)») +
  regla. **Mi día / estadoEntrega**: «falta: tela/lamas de S1 (Delvis)».
- Probado en Node con las funciones reales (`partes-test.mjs` 8 casos; `lomita-test.mjs`: asignar → ALUCUFEL marca lo suyo → listo en
  Euroamerica → chofer recoge sin el shutter → Delvis instaló → entrega completa), `verify.mjs` 304, banco de reglas 168/168. Guías
  `guia-fabrica-02/04`, `guia-transportes-04`, `guia-instalacion-02`. **Datos pendientes (el clasificador bloqueó las escrituras)**: dar
  de alta a Euroamerica en «⚙️ Suplidores» (teléfono) y asignar los fabricantes de Lomita desde Fábrica interna — es el camino normal de
  la oficina. Deploy de functions y pegar reglas: Dylan.

### Material recibido al empezar la obra + «Eliminar pedido» reforzado + datos de la fase 4 (2026-12-04/05)

Fase 3 de la auditoría (caso Heinz 3/12: Winston trajo el material, se instaló y el pedido siguió «parcialmente listo» sin entrega). Versión
final de Dylan (5/12): «cuando una obra se programa es porque el material debe haber llegado; el instalador marca que el material llegó, quién
recibió y quién trajo, y ya». En `ops/instalacion.html`, bloque «Material recibido al empezar» antes de `empezarHoy`: `pedidosSinEntregar(j)`
(pedidos del trabajo — `ordenesDeJob` → `ordersCache` — no compra directa, no entregados, no `directoInstalacion`, no completados, `viaDe(o) !==
'contratista'`), `materialAlEmpezar(j)` (solo `tipoDeJob(j) === 'instalacion'`; sin pendientes no pregunta) abre `#modal-mat` con dos campos:
«¿Quién lo recibió?» (prellenado con `usuario.nombre`) y «¿Quién lo trajo?» (texto libre, obligatorio) y un solo botón «✅ Material recibido ·
empezar»; Cancelar no escribe nada y la obra NO se marca empezada (regla firme: «no se puede empezar obra sin recibir el material»; no existe
ninguna opción «todavía no ha llegado»). `registrarMaterial` tras escribir el trabajo: `marcarEntregado(db, id, o, usuario, {via, quien, firma:
null, desde:'instalacion-empezar', recibio, nota})` de `envios.js` por pedido + movimiento «Material recibido en la obra al empezar · recibió X
· lo trajo Y»; `viaDeTexto` deduce la vía de envios.js del texto (camión/Wilson → camion, guagua, Hilux/Dylan → hilux, resto externo).
Historia del 4/12: una primera versión con 5 opciones de vía y «Todavía no ha llegado» (marca `empezoSinMaterial` en trabajo y pedido, chip,
aviso en Transportes, tarjeta `sm:` del Panel y alerta del Coordinador) se quitó por completo el 5/12 (Dylan recibió el push «Entrega en
parte» de Aloha, que venía de la corrección de datos de la fase 4, y fijó la regla); ningún documento llegó a tener la marca. Guía
`guia-instalacion-02`, apartado «MATERIAL RECIBIDO EN LA OBRA». Probado en Node con Firestore y DOM simulados (`mat-test.mjs`, 6 casos).
Trampa: `cerrarMaterial` se declara `const` y luego `window.cerrarMaterial` (el enlace Cancelar la llama desde el HTML).
**Es la vía de EMERGENCIA, no el proceso (Dylan 2026-12-05: «estos ajustes de instalación no deben minimizar la importancia de que fábrica y
Transportes hagan su trabajo correctamente; es en caso de emergencia para que se pueda empezar una instalación aunque hayan fallado los demás
encargados»)**: el modal lleva un aviso ámbar que lo dice, la nota de la entrega y el movimiento dicen «Transportes no había registrado la
entrega», Transportes muestra en el pedido entregado la caja «⚠️ Entrega registrada por el instalador al empezar la obra» (`entregadoDesde ===
'instalacion-empezar'`, campo que ya escribía `marcarEntregado`) y el Panel saca la tarjeta `ie:` «Entrega registrada por el instalador, no por
Transportes · revisa quién falló» (se cierra con la ✕ por usuario). Datos Aloha 5/12 (OK de Dylan): pedido parte 1/2 (fG8k) a entrega
completa y `listo_para_cargar`; misión «Ventilaciones de tubo 20x40 de toda la obra…» en el trabajo de todo el equipo (Mnqb); pedido parte 2
(jWWk) con chofer Wilson y salida estimada lunes 7/12; recordatorio a Wilson el lunes 7/12 7:00 «Recoger en ALUCUFEL las ventilaciones…».
**«🗑 Eliminar este pedido (solo duplicados)»** (4443c7a, caso Shirley: Anny borró el pedido de fábrica por inadvertencia): `eliminarOrden` dice
qué se borra (el pedido entero, no el trabajo), qué cuelga de él (compras vinculadas, trabajos, viaje, material entregado) y exige escribir
ELIMINAR en un `prompt`. **Fase 4 (datos, OK de Dylan por ítem)**: Plaza Manuela (servicio de instalación de obra vendida por su padre,
pausada por el cliente, fábrica interna), Shirley restaurado desde la papelera (compras vinculadas, cotización «ya en fábrica», trabajo de
instalación enlazado; los vidrios se recogen el lunes), Toni unificado (compra directa de lamas + puerta P40 de ALUCUFEL en una obra), Angelo
asignado a Wilson sin fecha, Stacy como trabajo nuevo (reemplazo de vidrio ajeno), Cocoloba, Vero 3/12, misiones «Echo» duplicadas, Aloha
(fG8k entrega parcial con `entregaFaltan` y nota «Faltan las ventilaciones de tubo 20x40…»; SNpe y nYgj entregados completos). Lecciones de
Aloha 1 para el producto: memoria `artal-lecciones-aloha-1`.

### Quién lleva el parte de cada obra: Roosevelt tercer encargado (2026-12-03)

Dylan: «Roosevelt tomará más responsabilidades en obras pequeñas… cada encargado se encarga de su parte; si ponemos todo el equipo en una
obra hay que ver cómo uno solo se hace responsable; si en la obra hay un solo encargado es el que se encarga» y «todo el equipo puede ver
todas las obras asignadas del día como referencia, pero cada quien se encarga de lo suyo y le aparece eso de primero». Caso del día: Heinz
agendada «todo el equipo»; Roosevelt + Emerson fueron; Miki (en Vero) la cerró «Pausada» desde su plan con un dato de segunda mano y
Roosevelt tuvo que deshacerlo con «Empezamos hoy». Decisiones (AskUserQuestion): jerarquía automática Wilson › Miki › Roosevelt (sin
campo nuevo), el otro encargado ve la obra en solo lectura sin bloquearlo, día de ayudante sin que lo incluyan = se le exige el parte como
a todos. Datos: Roosevelt en `rrhhConfig/parteDiario.encargados` (`desde: 2026-12-03`); el parte de Miki del 3/12 quedó solo con Wilson y
Miki en Vero (Heinz y sus 9 h de Roosevelt/Emerson salieron: lo hace Roosevelt); Heinz asignada a Roosevelt + Emerson y agendada 4/12 8:00
con una `retomas[]` de hoy para que siguiera en su plan; recordatorios viejos de Roosevelt (4) y Miki (1) cerrados por gerencia.
- **`ops/parte-responsable.js`** (único sitio de la regla en el navegador; `functions/coordinador.js` la repite en `llevaParte`):
  `encargadosOrdenados(cfg)` (jefe primero, luego el orden de la lista), `encargadosAsignados(job, cfg)`, `responsableParte(job, cfg)` →
  el de más rango asignado o `null` (solo ayudantes). Probado en Node (9 casos).
- **Mi día (`parte-diario.html`)**: `planDelDia(dia, todos)` devuelve TODAS las obras del día con `mio`, `lleva`, `cerrable` (quien mira es
  el que la lleva), `otros`, `variosEnc`, propias primero; `planDeHoy` usa `todos`. Solo lo `cerrable` entra en `resumenActual.items`
  (botones, validación, `aplicarObras`, parte). `renderResumen` pinta debajo de lo propio las de solo lectura (`roHtml`: «📋 La lleva X», quiénes
  van, `marcaDe`: lo que X marcó en su parte de hoy con hora y nota, o «todavía sin cerrar») y, tras `.sec-otras` «Las demás obras del equipo
  hoy», las que no son suyas; la propia con varios encargados lleva «📋 Tú llevas el parte». `enviarParte`: el chequeo «trabajaste en X: di cómo quedó» solo mira
  obras propias. **Las horas NO siguen la jerarquía (Dylan 2026-12-04, caso Miki en 3 obras: Gregory suya, Vero y Delvis con Wilson → el
  bloqueo «la lleva Wilson: las horas van en SU parte» le impidió enviar)**: la jerarquía decide quién CIERRA la obra; las horas las pone
  cada encargado donde estuvo (las suyas y las de los ayudantes que anduvieron con él). Se quitó el bloqueo `ajenas` de `enviarParte`;
  sigue prohibido que la misma persona figure dos veces en la MISMA obra (`dupEnviado`/`dupBorrador`, mensaje «ya la puso X en su parte»)
  y el tope de 12 h/día cuenta todos los partes. En Instalación `encargadoParaParte` = quien valida si es encargado → el que lleva la obra →
  jefe, y el filtro `enOtro` de la ventana de horas es persona + MISMA obra (antes persona a secas). Guía `guia-parte-diario-04` reescrita
  («Las horas las pone cada uno donde estuvo»). `aplicarObras` «Pausada» respeta una obra ya agendada por la
  oficina para un día futuro (`yaAgendada`: no la deja sin fecha; caso Heinz). Bug real: la retoma es un objeto `{fecha}` y `planDelDia` le
  pasaba el objeto entero a `ymdDe` → nunca casaba. Demo: `i9` Daria — Casa naranjitos (la lleva Miki) para ver el bloque de abajo.
- **Instalación**: chip «📋 Parte: Roosevelt» (`parteChipHTML`) en cada trabajo abierto; `encargadoParaParte` = `responsableParte` (antes: yo si
  soy encargado, si no el jefe). **«⏸ Pausar obra» no hacía nada** (Dylan desde la obra Vero, mismo día): un snapshot repintaba la tarjeta y la
  fila «¿Qué día vuelven?» volvía a esconderse → `retomarAbiertas` (Set) la mantiene abierta en los repintados, `scrollIntoView`, y Guardar /
  «Sin fecha todavía» la cierran.
- **Coordinador**: `recogerDatos` lee `rrhhConfig/parteDiario`, cada trabajo lleva `llevaParte` («sin encargado asignado» si no hay) y REGLAS
  explica la jerarquía y que PARA CADA UNO va dirigido a quien lleva la obra. **Deploy pendiente de Dylan** (coordinadorInformeDiario/Ahora,
  coordinadorRespuestaProcesar).
- Guías: `guia-parte-diario-04` reescrita («Quién lleva el parte de cada obra») y apartado en `guia-instalacion-02`. Probado en navegador
  (`?demo=1`, 375 px): propias con botones, Daria debajo «La lleva Miki · todavía sin cerrar», Altea «Sin encargado asignado», el envío con Miki
  en Daria bloqueado con el aviso, y sin esa fila enviado OK.

### Mi día: solo lo del día + «Semanas anteriores» y «Mi semana» (2026-12-01)

Dylan: «Mi día debe mostrar exclusivamente los trabajos asignados al día; debió ser lógico desde el principio», más un botón pequeño a cada
lado de «Mi día» en Instalación. Decidido con él: plan **estrictamente con fecha de hoy** (un atrasado desaparece de Mi día: sigue en
Instalación → Atrasados y en el informe); día pasado = **lo registrado ese día**; Mi semana = **7 días**.
- `ops/parte-diario.html`: `planDelDia(dia)` (trabajos míos pendiente/en_proceso no en pausa con `ymdDe(fecha) === dia` o última
  `retomas[]` === dia — «Empezamos hoy» / «Retomamos hoy» ponen la fecha —, y recordatorios con esa fecha; sin rama «atrasado», sin
  `opcional`); `planDeHoy()` = `planDelDia(hoy)` + lo del chofer (Entregar en ruta, «Pedidos por buscar»). Se quitó «Pendientes antiguos».
  «Te falta cerrar» (`pendientesRegistro`) NO cambia: ahí siguen el recordatorio vencido, el pedido en ruta ≥ 1 día y la obra en proceso
  ≥ 5 días sin retoma. Consecuencia: una obra en proceso solo sale en el plan (y en el paso 1 de Gestionar el día) si ese día tiene fecha;
  si estuvieron en otra, cargan horas en el paso 3 y el sistema la añade (lógica que ya existía). `esDeQuien`/`esCitaDeQuien` usan
  `encargadoSel().email` (gerencia y vista previa `?como=` ven la semana/los días del encargado elegido).
- Vistas nuevas (`setVista` maneja 5: plan · cerrar · semana · anteriores · dia; `vistaInicial` lee `?v=semana|anteriores` y
  `?dia=AAAA-MM-DD` antes de las reglas de hora; `renderTodo` repinta la activa): `renderSemana()` (7 días, `.dia-row` con conteo y hasta
  3 nombres, feriado); `renderAnteriores()` (28 días agrupados por semana, sin domingos salvo parte; encargado: ✓ enviado hh:mm / ✗ falta /
  borrador / feriado / «incluido en el parte de otro»; no encargado: nº de trabajos reconstruidos; «Otro día» `input date`);
  `abrirDia(f, desde)` (hoy → plan) y `renderDia()`: futuro = `planDelDia(f)` solo lectura; pasado = parte (`partes`, o `getDoc` una vez
  en `partesExtra` si es anterior a 45 días) con `resumen.items` (✅ terminada / ⏸ pausa + regreso / ❌ no fueron + motivo / ✓✗ hecho),
  las dos líneas, horas (`lineas` > 0, total, nota, hora de envío) y «✏️ Corregir el parte» (`irFecha`, solo encargado no espejo y dentro
  de la ventana `fechaLimiteCorreccion` o día pendiente); sin parte → `trabajosDelDiaPasado(f)` (fecha / validadoFecha / retoma ese día)
  + «Ese día no se envió parte» y «Enviar el parte de ese día». Título «Mi día de ese día» / «Programa del día» y subtítulo con la fecha.
- `ops/instalacion.html`: `#midia-row` = «‹ Semanas anteriores» (`?v=anteriores`) · «📋 Mi día» (`#btn-mi-dia`, flex 1) · «Mi semana ›»
  (`?v=semana`), `.btn-midia-sec`; la visibilidad por rol pasó de `#btn-mi-dia` a `#midia-row`. Cabe en 360 px.
- Demo: `i4` Riviera Coson 2 con fecha de hoy (`fechaOriginal` ayer), `i6`/`i7` futuros, `i8` completado ayer y un parte de ayer con
  `resumen` para «Semanas anteriores»; narración del paso 2 del tour actualizada. **En `?demo=midia` el tour fuerza `setVista('plan')`:
  para probar las vistas usar `?demo=1&v=semana|anteriores` o `?demo=1&dia=…`.** Probado a 360/375 px: plan solo con lo de hoy (Plaza
  Manuela pasa a «Te falta cerrar»), semana, anteriores, día pasado con y sin parte, «Otro día», hoy → plan, Gestionar el día paso 1 solo
  con lo de hoy. Guía `guia-parte-diario-01` actualizada. Sin cambios de servidor ni reglas.
  **Fallo visto por Dylan en la vista previa de Miki (mismo día)**: tras tocar en «Gestionar el día» queda un borrador local
  (`cierreEnCurso`) y `vistaInicial` lo atendía ANTES que `?v=`/`?dia=` → «Semanas anteriores» y «Mi semana» abrían lo de hoy. Ahora los
  parámetros de los botones se leen primero; sin parámetros el borrador sigue abriendo Gestionar el día. El título de un día pasó de «Mi
  día de ese día» a la fecha larga («Lunes, 30 de noviembre») con subtítulo «Lo que se registró ese día» / «Programa de ese día».
  **El borrador de cierre ya no decide la vista (Dylan, mismo día: «si uno presiona un botón por inadvertencia y no completa, ¿dejará
  el borrador? solo la página Mi día debe tenerlo»)**: `vistaInicial` ya no mira `cierreEnCurso` (se quitó el salto a `cerrar`); el
  borrador sigue guardándose y se restaura SOLO al entrar en «Gestionar el día» (`irCerrar` retoma el paso guardado), el botón dice
  «Gestionar el día · tienes algo a medias», y al arrancar se borran los borradores de OTROS días (`artal_midia_cierre_<email>_<fecha>`).
  La regla de la hora (encargado desde las 15:00 abre en Gestionar el día) no cambia.

### Fotos del hilo de la obra: ✕ por foto pendiente, envío único y borrar solo lo propio (2026-11-30)

Dylan (misma obra Steve y Alain): «subir fotos se demora, lo hice varias veces: se enviaron 5 (bien) pero tengo 10 repetidas en espera; el
botón quitar no hace nada; mejor una cruz roja en cada foto para retirarlas una por una; y el botón rojo de borrar fotos ya enviadas,
quítalo o déjalo solo a quien subió la foto». En `ops/instalacion.html`: (1) `hiloPendHTML` pinta cada pendiente en `.pend-item` con su
`button.pend-del` (✕ roja 22 px, `hiloQuitarAdj(col, id, i)` quita esa; sin índice = «quitar todas»; antes era un `<a href="#">`);
`hiloAdjuntar` no duplica (`mismoArchivo`: nombre + tamaño + `lastModified`). (2) `hiloEnviar`: `hiloEnviando[key]` (junto a
`hiloBorradores`) hace que un segundo toque mientras suben las fotos no haga nada (ni avisa); la casilla y las pendientes se vacían ANTES
de `subirFotos` (caja «⏳ Subiendo N archivos…») y si falla vuelven texto y archivos (sin duplicar); el botón se libera en `finally`
buscando el textarea de nuevo por id (la tarjeta se repinta durante la subida). Cada foto del mensaje guarda `por` y `porEmail`. (3)
Borrar una foto enviada: `puedeBorrar = col === 'instalaciones'` (ya no `esOficina`) y la ✕ solo sale si `fotoEsMia(f)` (`porEmail` ==
correo del usuario, o `por` == su nombre en fotos viejas sin correo); llama a `hiloBorrarFoto(col, id, url)` que la quita de `fotos[]` Y del
`comentariosInstalador[].fotos` donde iba (el `__borrarFoto` genérico de `fotos.js` solo tocaba la galería y la foto seguía viéndose en el
hilo); un mensaje que era solo «📷» queda «📷 (foto quitada)» (no se borra el mensaje: `leidoPor` cuenta mensajes). Gerencia ya no puede
borrar fotos ajenas desde el hilo (Dylan eligió «solo quien la subió»). Probado en Node con las funciones reales extraídas del archivo y
Firestore/DOM simulados (`scratchpad/hilo-test.mjs`, 27 comprobaciones: sin duplicados, ✕ por índice, 3 toques = 1 mensaje, fallo de
subida restaura, borrar propia/ajena/vieja). Sin cambios de servidor ni reglas.

### Trabajos con Claude a medias (`sesionesClaude`, 2026-11-01)

**ELIMINADO (Dylan 2026-12-28: «borra pendientes con claude, no es necesario»)**: se quitaron `ops/sesiones-claude.html`, el
mosaico y la tarjeta del Panel, la entrada de `paginas.js`, la regla `sesionesClaude` y el hook local `sesion-sync.sh`. La colección
`sesionesClaude` queda huérfana en Firestore (borrarla cuando se quiera); la herramienta local `herramientas/sesiones-claude/` no se tocó.
El texto de abajo queda solo como historia.

Dylan: «empiezo algo en una sesión de Claude y lo dejo varios días sin retomar, no es sostenible». `herramientas/sesiones-claude/sync.js`
(local, no versionado; sin dependencias) lee los transcripts de la app (`~/.claude/projects/*/*.jsonl`, cabeza 256 KB + cola 4–32 MB,
7 s para 37 sesiones) y sube por sesión: `titulo` (custom-title / agent-name), `area` (`.claude/session-area/<sid>`), `inicio`,
`ultimaActividad`, `ultimoPedido`, `ultimaRespuesta` (1800 caracteres: por regla termina con lo pendiente), `esperandoRespuesta`,
`viva`/`vivaEstado` (`~/.claude/sessions/*.json`), `rutina` (informes matinales / recordatorios → `estado: 'archivada'` al nacer).
`estado` (`abierta|terminada|archivada`), `estadoFecha` y `nota` los pone Dylan en el Panel y el sync NO los pisa; una «terminada» con
actividad posterior vuelve a «abierta». Se dispara desde los hooks del repo: `area-sesion.sh` (UserPromptSubmit) hace `--solo <sid>` en
segundo plano + un repaso completo como mucho cada hora; `sesion-sync.sh` (Stop, en `settings.local.json`) sube el recap final del turno.
Pantalla `ops/sesiones-claude.html` (solo admin, `requireAuth([])`): KPIs, pestañas A medias / Terminadas / Archivadas, filtro por área,
tarjeta con «Lo último que pediste» y «Dónde quedó Claude», botones Terminada / Archivar / Volver y nota. Panel: mosaico «🧠 Trabajos con
Claude a medias» con badge y una tarjeta de notificación cuando hay abiertas con 3+ días sin tocar. Regla `sesionesClaude` solo admin.

### Inventario: encargado de almacén por lista (2026-11-07)

Dylan: «Roosevelt va a trabajar en el inventario: agregar ítems, modificar, ajustar cantidades y todo lo que le permita hacer el
inventario correctamente». Las reglas ya dejaban escribir a `obra()` en `inventario`, `categoriasInventario`, `subgruposInventario`,
`bultosHerramientas` y `movimientosInventario`; lo que faltaba era la pantalla. `rrhhConfig/solicitudesMaterial.inventario` (la lista
«reservada») es ahora la lista de encargados de almacén: `esEncargadoInventario(usuario, cfg)` en `solicitudes-material.js` (admin, oficina
sin rol de obra, o quien está en la lista) → en `inventario.html` `esAdmin` pasa a `let` y `aplicarEncargado()` lo recalcula al llegar la
configuración (muestra `#admin-tools` y repinta): crear/editar/eliminar ítems, agregar stock, precio, historial, categorías y secciones.
**NO lo convierte en gestor de pedidos de material**: `esGestor` ya solo mira `compras` (antes sumaba `inventario`). La casilla «Registrar
la compra como gasto» solo está activa para admin/contable (`puedeGasto`; la regla de `contaMovimientos` es `finanzas()`). Columna
«📦 Inventario» en «⚙️ Quién atiende» (se guarda con las demás). Roosevelt agregado a la lista el 2026-11-07.

### Inventario: bulto de herramientas fácil (2026-11-30)

Dylan: «¿cómo creo un bulto nuevo como el de Wilson y Miki?» y «facilita ese proceso, que sea intuitivo». Antes solo `equipo1`/`equipo2`
(fijos en `SUBGRUPOS_HERR`) tenían el nivel «🎒 Bulto»; una sección creada con «+ Nueva sección» en Herramientas («Equipo 3 (Roosevelt)»,
doc de `subgruposInventario`) salía sin bulto. En `ops/inventario.html`: `subgruposDeCat` da `hijos: SUBGRUPOS_BULTO` (y emoji 👷) a toda
sección personalizada de la categoría Herramientas; en el nivel 2 de Herramientas el cuadro de agregar es **«🎒 Nuevo bulto»**
(`nuevoBulto(catKey)`: un `prompt` «¿De quién es?», label «Equipo N (Nombre)» con N = nº de equipos + 1, `bulto:true`; el id se genera
con `doc(collection(...))` ANTES de `setDoc` y `abrirBultoCuandoLlegue` hace que el snapshot de `subgruposInventario` abra ese bulto solo
(`subSel`, `subSel2='bulto'`); el snapshot local llega antes de que la escritura resuelva, por eso no sirve esperar el id). Dentro del
bulto (nivel 4), para `esAdmin` (encargado de almacén): `.bulto-acc` con **«📥 Meter herramientas al bulto»** (`abrirMeterAlBulto` → modal
`#bulto-overlay`/`#bulto-box`, `renderMeterAlBulto`: buscador, lista «Fuera del bulto» con casillas y de dónde viene cada una, plegable «En
este bulto» con «↪ Sacar»; `bultoMover` = `updateDoc inventario/{id} {subgrupo: equipo, subgrupo2:'bulto', bultoMovido{desde,por,fechaISO}}`;
`bultoSacar` → `subgrupo:'comunes', subgrupo2:null`; `refrescarModalBulto()` al llegar ítems) y **«➕ Herramienta nueva en este bulto»**
(`abrirNuevoItem`, que ya preselecciona categoría/sección/sub-sección donde se está parado). Probado con una copia de la página con import
map y Firestore/auth simulados (`ops/_prueba-inv.html`, stubs borrados; el stub avisa con `setTimeout` como el real: avisar en línea
rompía por TDZ de `let` posteriores): crear → abre el bulto, mover 2, sacar 1, formulario ubicado. Guía `guia-inventario-01`, apartado
«BULTO DE HERRAMIENTAS DE CADA EQUIPO».
**Segunda vuelta (mismo día, Dylan: «no deja agregar ítem nuevo, solo seleccionar existentes; son herramientas nuevas con precio
nuevo y marca diferente» y «quita precio de venta y todo lo innecesario»)**: dentro del bulto el botón PRINCIPAL es «➕ Herramienta
nueva en este bulto» (`abrirNuevoItem`, preubicado) y «📥 Traer una que ya existe (Comunes u otro equipo)» es secundario (`.bulto-sec`).
`esCatHerramienta(key)` / `esHerramienta(item)` (categoría cuyo label casa /herramient/i): la tarjeta no muestra empaque, mínimo,
vencimiento, venta ni margen (solo Costo para admin), dice «Cantidad» en vez de «Existencia», sin «📤 Tomar» ni «💲 Precio», y
«📥 Agregar otra» en vez de «Agregar stock»; el formulario NUEVO oculta los bloques `.solo-material` (unidad, empaques, vencimiento,
mínimo, precio de venta) con `modoHerramientaNuevo()` (llamado desde `onNuevoCatChange`), «Costo (lo que costó la herramienta)»,
«Cantidad» y «Marca / modelo (opcional)» en vez de Color; el formulario EDITAR oculta unidad/empaques/mínimo/vencimiento. Probado con
la copia simulada: alta de «Taladro inalámbrico — Makita 18V» desde el bulto (queda `subgrupo` = equipo, `subgrupo2:'bulto'`, venta 0).
**Nota del bulto (mismo día, Dylan: «costo total del bulto + contenido»)**: `resumenBulto(items)` → cantidad de herramientas (suma de
`cantidad`), costo total (`costo × cantidad`, solo admin/encargado) y nombres («Martillo ×2 · Taladro Makita»); `tileHTML` admite un 5º
parámetro `descPropia`: el cuadro de cada equipo (nivel 2) y el cuadro «Bulto de herramientas» (nivel 3) lo muestran, y dentro del bulto
va la caja amarilla `.bulto-nota` arriba de la foto. Probado con la copia simulada (dos bultos).

### Inventario: fecha de vencimiento por lote (2026-11-11)

Dylan: «agrega campo de colocar fecha de vencimiento cuando registramos entrada de silicón, uretano, masilla u otros productos del
tipo». En `ops/solicitudes-material.js` (helpers exportados, los usa `inventario.html`): `caducaDe(item)` = `item.caduca` true/false
manual o, sin marca, sección `selladores`/`pintura` o nombre que casa `CADUCA_RE` (silic|uretan|masill|sellad|adhesiv|pintur|spray|
espuma|…); `lotesDe`, `lotesMenos(item, n)` (FIFO: descuenta del lote que vence antes), `vencimientoDe(item, 60)` (`clase`
vencido | pronto ≤ 60 d | ok, `txt`), `fechaCortaISO`. Datos: `inventario.lotes[] {vencimiento:'AAAA-MM-DD', cantidad, fechaISO}`
(arrayUnion al entrar; reescrito al tomar), `inventario.caduca` (casilla «⏳ Producto con fecha de vencimiento» en Nuevo y Editar;
en Editar aparece marcada si se dedujo, con nota «deducido del nombre/sección»), `movimientosInventario.vencimiento`. «📥 Agregar
stock» muestra «Fecha de vencimiento del lote que entra» solo si `caducaDe` y la EXIGE (para saltarla hay que desmarcar la casilla en
Editar); «Lo traje / Ya llegó» de un pedido de material (`prepararEntrada` lee el ítem → fila `sf-invvenc-row`, `darEntradaInventario(…,
vencimiento)`) igual. Tarjeta: `vencHTML` → `.stock-warn.venc` «⛔ Vencido: N u (lote del dd/mm/aaaa)», `.stock-warn.pronto` «⏳ Vence
en N d», línea «⏳ Vence: dd/mm/aaaa (N) · …», o «Sin fecha de vencimiento registrada» si caduca y hay stock sin lotes (los ítems que
ya existían arrancan así hasta la próxima entrada). Un ajuste de conteo en Editar NO toca los lotes. Historial muestra «⏳ vence …».
Guía `guia-inventario-01` actualizada. Versión del módulo `?v=20261111` en inventario.html y solicitudes-material.html.

### Inventario: unidad de conteo + empaques (2026-10-28)

Dylan (captura de la tapita negra 3/8: había puesto «paquetes» como unidad y 2000 como existencia; en realidad tiene 7 fundas de
100): «entro cantidad por funda, cantidad de fundas y se calcula el total». Los formularios de ítem nuevo y de edición
(`ops/inventario.html`) tienen ahora: **Unidad de conteo** (lo que se cuenta: unidades, tubos, latas, metros…; `unidad`) y la
casilla **«📦 Viene en empaques»** que abre: Tipo de empaque (`empaque`: caja/funda/paquete/rollo/bulto/saco/blíster + «➕ otro…»,
`EMPAQUES_DEFAULT` + los ya usados), Unidades por empaque (`porCaja`, mismo campo de siempre), Empaques completos y Sueltas →
«Existencia total» calculada sola (`recalcEmpaque`), que es lo que se guarda en `cantidad`; sin la casilla, un solo campo
«Existencia actual». `empaqueBoxHTML(pre, suf, item)` arma el bloque en edición (en «nuevo» está en el HTML con ids
`nuevo-conemp/empaque/porcaja/empaques/sueltas/total`; los handlers reciben el prefijo CON guion: `toggleEmpaque('nuevo-')`),
`leerCantidad(pre, suf)` devuelve `{empaque, porCaja, cantidad}` para guardar. La tarjeta dice «📦 7 fundas × 100 + 🔓 3 sueltas»
y «Mínimo: 250 unidades (≈ 3 fundas)» (`empaqueDe` = `empaque` o «caja» si solo hay `porCaja`, `plural`); «+ Agregar» ofrece
«fundas ×100» o unidades. Dato corregido: tapita negra 3/8 → 7 fundas × 100 = 700 (ajuste −1300 registrado); las 5 tapitas pasan
de unidad «unidad» a «unidades».

### Notificaciones y badges

- Push real vía Cloud Messaging + Cloud Function `enviarNotificacionCita` (dispara con cada
  documento nuevo en `citas/`) — requiere "Agregar a inicio" en iPhone (limitación de Apple, no
  hay forma de evitarlo). Un solo `sw.js` en la raíz maneja tanto el cascarón offline del
  cuaderno como el listener `push`.
- `ops/index.html` (Panel de Control) muestra círculos rojos (`tile-badge`/`setBadge`) con la
  cantidad de pedidos que necesitan atención *ahora* en cada sección (no un historial de todo lo
  pasado) — ALUCUFEL y Cotizaciones cuentan `status==='costeada'`, comentarios de fábrica sin
  atender, etc.
- **Centro de notificaciones del Panel: ✕ en TODAS las tarjetas (2026-09-18).** Cada tarjeta de
  `buildNotifs()` lleva una `key` estable (`cf:`/`it:`/`cm:`/`cot:`/`sw:` + id del documento + huella
  del texto; los recordatorios usan el id de la cita, compatible con lo ya guardado) y la ✕ la agrega a
  `usuarios/{email}.notifOcultas` (`notifOcultar`): se esconde SOLO para ese usuario (Andrea quita los
  mensajes de obra, Dylan las cotizaciones por enviar…), la tarea sigue pendiente para los demás. Si
  llega un comentario nuevo en el mismo pedido cambia la huella y vuelve a salir. Pie "N ocultas por ti ·
  volver a mostrar" (`notifMostrarOcultas`); al guardar se podan las claves de tarjetas que ya no existen.

### Programa de instalación de la semana: pestaña del Calendario (Dylan 2026-12-14)

Dylan: «una pantalla para que administración pueda ver el programa de instalación de la semana; se puede integrar a calendario una
pestaña "Programa de Instalación"» → maqueta validada («dale, pestaña en calendario, arrastrar también y lo vamos probando»).
`ops/calendario.html` tiene arriba dos pestañas (`.vista-tabs`, `setVistaCal`): «📅 Agenda» (todo lo de siempre, envuelto en
`#vista-agenda`) y «🔧 Programa de instalación» (`#vista-programa`); se recuerda en `localStorage.artal_cal_vista` y `?v=programa` la abre
directo. El módulo **`ops/programa-instalacion.js`** (`montarPrograma({db, usuario, cont, getOrders, esc})`, CSS inyectado `#pg-css`):
- **Datos**: `instalaciones where estado in [pendiente, en_proceso, sin_fecha]`, `equipo` (activos con rol instalador/ayudante; filas en el
  orden de `rrhhConfig/parteDiario.encargados` → Wilson › Miki › Roosevelt, luego instaladores, luego ayudantes), `rrhhFeriados`, y los
  pedidos activos del Calendario (`ordersCache`, vía `getOrders`; el listener de orders llama `programa.render()`).
- **Semana** lun–sáb (dom solo si hay algo), ‹ › y «volver a esta semana»; KPIs (trabajos, sin equipo, material aún en fábrica, abiertas sin
  fecha). **Por día**: tarjeta por obra (hora o «sin hora», cliente — obra, tipo, estado, Nº PRY, equipo con chips, misiones pendientes,
  material por pedido con `partes.js` (`entregaCompleta`/`estadoEntrega`/`fabsDe`: ✓ en la obra · en fábrica + salida estimada · listo
  para cargar · en ruta · lo trae e instala X · compra directa) y avisos que salen solos: sin equipo (rojo), material que sale de fábrica
  ese día o después, y choque de horario SOLO si se pisan: la misma persona en otra obra a la MISMA hora, o una de las dos sin hora;
  dos obras el mismo día a horas distintas no avisan y el aviso es una afirmación, no una pregunta (Dylan 2026-12-15 con captura)). **Por persona**: cuadrícula persona × día
  + fila «Sin equipo»; **arrastrar** (Pointer Events, ratón e iPad; `touch-action:none` en la celda, umbral 8 px, fantasma `.pg-ghost`,
  `td.drop`): a otro día = mover conservando la hora; a otra fila = pasar la obra de una persona a otra (confirm; a «Sin equipo» = quitarla);
  toque corto abre la obra en Instalación. **Abiertas sin fecha** (`details#pg-sinfecha`: sin fecha, `enPausa` o `porAgendar`; material
  listo primero, pausadas al final) con «📅 Agendar» en línea (día/hora + chips de equipo; sin equipo pide confirm).
- **Escrituras = las de Instalación**: `cambiosFecha` (= `reprogramarJob`: fecha, fechaFin null, modoFecha 'unica', recordatoriosEnviados [],
  recordatoriosPendientes, enPausa false, pausadoDesde null, porAgendar false; `sin_fecha` → pendiente), `cambiosEquipo` (= «Lo tomo yo»:
  `asignados` + `instaladorEmail/Nombre`), y siempre un movimiento en `movimientosInstalaciones` con «… desde el Programa de instalación».
  No hay push al equipo (igual que reprogramar desde Instalación): la obra aparece en Mi día el día agendado.
- **Las obras TERMINADAS de la semana también se ven (Dylan 2026-12-15, captura: «cuando un día ya pasó marca todo el equipo como
  libre, ¿por qué?»)**: antes solo se bajaban las abiertas y al terminar una obra desaparecía del día. `suscribirCerrados()` se
  suscribe por semana a `instalaciones where validadoFecha in [lunes, lunes+7)` (un solo campo, como Instalación; se renueva en
  `pgSemana`) y se quedan las `completado`/`parcialmente_instalado`; `diaDe(j)` las pinta en su `fecha` si cae en la semana, si no el
  día en que se validaron. En la vista por día salen como `obraTerminadaHTML` (`.pg-ob.done`: «✓ COMPLETADO · validada por X el d mes
  a las h», equipo, solo «Abrir en Instalación»); en la cuadrícula `.pg-cel.done` con ✓, sin arrastre (solo abre) y fuera de la fila
  «Sin equipo». La cabecera de un día PASADO dice «N trabajos · todos terminados» (sin «libres»), y vacío «Ningún trabajo registrado
  ese día» sin el enlace de agendar; hoy vacío dice «Nada agendado para hoy»; el futuro sigue igual. Los KPIs y «N trabajos agendados»
  siguen contando solo las abiertas (+ «· M terminados» en la cabecera de la semana). Probado con Firestore simulado.
- **Todas las fuentes combinadas (Dylan 2026-12-15: «verifica que todas las rutas estén conectadas para que todas las informaciones
  sean combinadas»)**. Auditoría de lo que el programa lee frente a lo que escriben las demás pantallas; huecos cerrados:
  (1) **terminadas por las dos vías** (`suscribirSemana`: `validadoFecha` en la semana Y `fecha` en la semana, unidas por id: una obra
  agendada el lunes y validada semanas después seguía sin verse); (2) **partes diarios de la semana** (`partesDiarios where fecha` texto
  AAAA-MM-DD en el rango; `parteDelDia(k)` agrupa líneas `tipo:'obra'` por `obraKey` → personas y horas, y `resumen.items[]` → estado
  terminada / pausa / nofui + nota + motivo): cada tarjeta lleva la línea `.pg-parte` «📋 Parte: Miki 9 h · Emerson 9 h · ⏸ pausada —
  «nota»»; una obra que SOLO está en el parte ese día (típico: pausada desde Mi día → `fecha null`, se iba del día en que se trabajó)
  sale como tarjeta `.pg-ob.parte` «Trabajaron según el parte de Miki · sin tarjeta agendada ese día · ⏸ en pausa… / sigue abierta /
  agendada de nuevo para el …»; en la cuadrícula `.pg-cel.parte` «📋 9 h Delvis» por persona (las líneas llevan nombre, no correo → por
  primer nombre, `parteCasa` = id del ítem del resumen o `mismaObra` de `ops/obras-util.js`); un día pasado sin tarjetas pero con parte
  dice «N obras según el parte»; los borradores cuentan, marcados; (3) **atrasadas** (`atrasada(j)`: abierta, fecha anterior a esta
  semana, no en pausa): antes no salían en ningún sitio del programa; ahora encabezan «📋 Abiertas sin fecha o atrasadas» en rojo
  («⚠ ATRASADA: agendada el 4 dic y no se cerró / en proceso y sin fecha de regreso», botón «Reagendar»); (4) una obra abierta en un
  día pasado de la semana lleva aviso «Ese día ya pasó y la obra sigue en proceso / por empezar…»; (5) material: `salidaDe(o)` lee
  `fechaSalidaEstimada` o la primera `fabSalida.{fab}` (fabricante por ítem), y un pedido `directoInstalacion` cuenta como «sin material
  de fábrica»; (6) `fechaDe` acepta Timestamp, Date o texto ISO (como `tsMs` de Instalación). Probado con Firestore simulado (parte con
  pausada sin fecha, parte terminada, borrador, atrasada, salida por fabricante, semana anterior vacía).
- **Mi día ↔ Instalación ↔ Programa: una sola verdad (Dylan 2026-12-15: «revisa que Mi día e Instalación también estén conectados;
  es OBLIGATORIO que todo esté conectado y que no haya duplicados»)**. Auditoría de escritores/lectores de `instalaciones`, `citas`,
  `orders`, `partesDiarios` y arreglos: (1) **`parteCierre`** en la obra (`aplicarObras` de Mi día lo escribe en las tres salidas:
  `{fecha, estado terminada|pausa|nofui, motivo, motivoTxt, nota, por, porEmail, fechaISO}`): Instalación lo pinta en la tarjeta
  (`parteCierreHTML`: «📋 Parte del lun 14 dic · Miki: ⏸ pausada — «nota»») y el Programa en la lista de abajo; es el mismo dato en las
  tres pantallas, sin buscar el parte. (2) **«No fuimos» ya escribe en la obra**: antes no tocaba nada y la obra quedaba con la fecha de
  ese día → «atrasada» sin motivo; ahora va como la pausada (sin empezar → `porAgendar`; empezada → `enPausa`) y guarda `noFuimos` =
  el mismo `parteCierre`; Instalación dice «📅 Por agendar · el equipo no fue el día previsto: faltó material» y el Programa igual.
  (3) **«Atrasados» de Instalación = la regla del Programa** (abierta, día pasado, sin pausa; también la «en proceso» que nadie cerró,
  que antes caía en «Pausadas · en espera de volver» sin que nadie la pausara); «Pausadas» = solo `enPausa`; la cabecera de una en
  proceso con el día pasado dice «⚠ el día pasó y no se cerró (Terminada / Pausada)». (4) **Sin duplicados por obra**: los dos
  formularios de Instalación («+ Trabajo» y el modal de gerencia) avisan con `confirm` si ya hay un trabajo ABIERTO del mismo tipo para
  la misma obra (`mismaObra`); antes solo se sugería la misión si la obra venía del buscador. (5) **Recordatorio «Hecho» por persona
  también en Instalación** (`marcarRecHecho`): antes cerraba para todos un recordatorio de varias personas; ahora `completadoPor` como
  Mi día y Calendario. (6) El Calendario, al agendar un pedido, también pone `porAgendar:false` (el Programa ya no lista dos veces una
  obra con fecha y la marca vieja). (7) **Servidor** `instalacionAlListo`: el instalador que la oficina pone en el PEDIDO pasa al
  TRABAJO enlazado si este no tiene equipo (caso Lomita Maravilla: agendada para el día siguiente «sin equipo» con Wilson en el pedido);
  nunca pisa un equipo ya puesto. **Deploy pendiente.** Datos revisados el 15/12 (16 abiertas, 115 cerradas, 112 pedidos, 32
  recordatorios, 28 partes): sin partes huérfanos, sin horas dobles, sin pedidos cerrados con trabajo abierto; Aloha parte 1/2 y parte 2
  son dos trabajos de la misma obra a propósito (obra por partes).
- **Vista por día DESLIZANTE (Dylan 2026-12-19: «a medida que pasen los días vaya apareciendo el día actual arriba; los días anteriores
  quedan en un botón que al dar clic sube al día anterior y otra vez sube otro, como una página deslizante; búsqueda por fecha; sencillo»)**:
  la vista «Por día» ya no es la semana lun–sáb sino HOY + 6 días (sin domingos) con cabecera fija `.pg-weeknav.dia` («‹ Días anteriores» ·
  «Hoy · sábado 19 de diciembre» · «📅 Buscar fecha»). `pgAtras()` suma uno a `diasAtras` (salta el domingo), el día aparece ENCIMA con la
  animación `.pg-dia.nuevo` y la página se desliza hasta él (`reciénRevelado` → `scrollIntoView`); `pgBuscar(ymd)` añade ese día (`.buscado`,
  🔎) y se desliza; «volver a hoy» (`pgHoy`) lo pliega todo. `diasVista()` = los días pintados; `rangoDatos()` = semana de la cuadrícula ∪
  esos días, y `suscribirSemana()` solo renueva las suscripciones si el rango cambió (`rangoA/rangoB`; `enRango` sustituye a `enSemana`,
  `diaDe` usa el rango). Lo ATRASADO (fecha anterior a HOY, misma regla que Instalación) que no se está mostrando en ningún día de arriba va
  en «Abiertas sin fecha o atrasadas»; al desplegar su día sube a él. La vista «Por persona» sigue siendo la semana con ‹ Anterior / Siguiente ›.
  KPI «trabajos en los días que se ven». Probado con Firestore simulado: inicial, 2 clics atrás, buscar −9 días (una suscripción nueva), hoy, cuadrícula.
- **Vista por día COMPACTA (Dylan 2026-12-25, captura: «no me parece fluida, no es eficiente de leer»; maqueta validada)**: antes cada día
  vacío repetía una tarjeta «Todo el equipo libre. Hay 17 obras abiertas sin fecha abajo · Agendar una ›». Ahora: (1) la cabecera dice «Nada
  agendado hasta el <último día visible>» cuando no hay trabajos; (2) UNA línea de resumen `.pg-resumen` («📋 17 obras abiertas sin fecha ·
  2 atrasadas · 5 con el material listo para instalar → agendar ↓»), único acceso a la sección de abajo; (3) los días vacíos consecutivos
  (pasados o futuros) van en UNA tira `.pg-tira` («VIE 25 hoy 🎉 Navidad · SÁB 26 — sin trabajos agendados» / «— sin trabajos registrados»
  si todos son pasados; la tira lleva `id="pg-d-<primer día>"` y `data-dias`, y el desplazamiento de «Días anteriores»/«Buscar fecha» la
  encuentra por `data-dias`); (4) tarjeta con cabecera solo en los días con obra o con horas según el parte, igual que antes. «Por persona» y
  «Abiertas sin fecha» no cambian. **Fallo del mismo día**: la pestaña «Agenda» mostraba el programa encima porque `#vista-agenda{display:flex}`
  y `#vista-programa{display:flex}` le ganaban al atributo `hidden` → ahora `:not([hidden])` + `[hidden]{display:none!important}`. Probado con
  Firestore simulado (semana vacía, semana con obras, tres días anteriores, feriado).
- **Caché del módulo**: `calendario.html` importa `./programa-instalacion.js?v=AAAAMMDD`; **al cambiar el módulo hay que subir ese número**
  (Dylan 2026-12-19 seguía viendo la vista de la semana aunque Pages ya servía la nueva: el navegador se quedó con la copia anterior).
- `render(forzar)`: los snapshots no repintan mientras se escribe en una casilla del programa (salvo casillas de marcar); las acciones
  propias pasan `true` (en Safari un botón no roba el foco: sin eso, tras «Guardar» la pantalla se quedaba sin refrescar).
- Probado con Firestore simulado por import map (`ops/_prueba-programa.html` + `ops/_pr/fs-stub.js`, borrados): 13 trabajos reales de la
  semana 14–19/12, avisos, cuadrícula, arrastre a otro día y a otra persona, Mover, Asignar, Agendar pausada y sin fecha (escrituras
  idénticas a Instalación). La página real es solo admin: la prueba con sesión la hace Dylan. **Pendiente**: guía de la Academia
  (`guia-calendario`, apartado «Programa de instalación»).

### Citas de mañana por confirmar: pop-up para Sara + mensaje de WhatsApp (2026-12-02)

Dylan: «esta semana dos clientes se olvidaron de citas agendadas; que un día antes a Sara le llegue un pop-up para que escriba al
cliente, con un mensaje pre-establecido en español o francés que pueda copiar y pegar en WhatsApp». Maqueta validada
(https://claude.ai/artifact/HNFxkWHnhkZqAmtXZ4PCKg). Decisiones: entran TODAS las citas de tipo «Cita» (no recordatorios); aviso a las
8:30 del día antes, y el sábado cubre domingo y lunes; solo Sara (lista editable en Firestore).
- **`ops/citas-confirmar.js`** (lo importa `mensajeria-widget.js`, así sale en las 32 pantallas de ops/ que llevan el widget): con sesión,
  lee `rrhhConfig/citasConfirmar.personas` (correos; también vale el espejo `espejo.<local>@artal.test`); si la persona está, se suscribe
  a `citas` con `fecha` entre mañana 00:00 y el último día objetivo 23:59 (`diasObjetivo`: sábado → domingo y lunes) y filtra en memoria
  `tipo === 'cita'`, no completada, sin `confirmacionCliente`. Pop-up `#cc-ov` (modal; en móvil hoja inferior): por cita hora, título,
  asignados, cliente, teléfono (`clientes/<nombre en minúsculas>.telefono` o `cita.telefono`, 10 dígitos), pestañas Español / Français
  (francés por defecto si la ficha dice `idioma:'fr'`), textarea editable con `mensajeCita(d, lang, manana)` («…confirmar la cita de
  mañana jueves 3 de diciembre a las 8:30 a. m. ¿Nos confirma?» / «…le rendez-vous de demain jeudi 3 décembre à 8h30. Pouvez-vous nous le
  confirmer ?»; si no es literalmente mañana dice «del lunes 8…»), «📋 Copiar mensaje» (clipboard, con respaldo `execCommand`), «Abrir
  WhatsApp con el mensaje» (`wa.me/1<tel>?text=`, solo con teléfono), «✓ Cliente confirmó» / «Escrito, sin respuesta» → `updateDoc`
  `citas/{id}.confirmacionCliente {estado:'confirmada'|'sin_respuesta', por, email, fechaISO, idioma, mensaje}`. «Más tarde» = 1 h en ese
  navegador (`localStorage.artal_citas_confirmar_snooze`; `?confirmar=1` lo ignora). Se resuscribe a medianoche. No sale en la ficha
  `readonly-view`. La regla de `citas` (`oficina() || obra()`) ya deja escribir a Sara.
- **Calendario**: la tarjeta de la cita muestra «✓ Cliente confirmó · Sara» o «✉ Escrito, sin respuesta · Sara» junto a la hora.
- **functions `citasConfirmarAviso`** (onSchedule `30 8 * * 1-6` RD): mismas citas y mismas personas → `enviarPushUsuario` «📅 N citas de
  mañana por confirmar» con las 3 primeras y enlace `ops/calendario.html?confirmar=1`. **Deploy pendiente de Dylan.**
- Dato: `rrhhConfig/citasConfirmar = {personas:[Sara], hora:'08:30'}` (sin correos en el repo). Probado con Firestore simulado
  (`ops/_prueba-citas.html`, borrada): 2 citas de mañana (recordatorio, pasado mañana y ya confirmada quedan fuera), francés automático
  por la ficha, retocar el texto actualiza el enlace de WhatsApp, confirmar escribe el doc y quita la tarjeta, «Más tarde» respeta la hora.
- **Segunda vuelta (Dylan 2026-12-09, video: «Inés no puede cambiar el estado desde ahí»)**: al tocar «Escrito, sin respuesta» la cita
  salía del pop-up para siempre y en el Calendario el estado era solo texto; el modal no tenía el campo. Ahora `confirmacionCliente.estado`
  tiene cuatro valores (sin campo = por confirmar · `sin_respuesta` · `confirmada` · `no_puede`; `CONF_ESTADOS`, `confEstado`,
  `confEstadoTxt`, `setConfirmacion` en `citas-confirmar.js`, única escritura desde el navegador salvo el modal) y se toca desde: (1) la
  tarjeta del Calendario (`confChipsHTML(c)`: fila «Confirmación con el cliente» con cuatro chips, para cualquiera de oficina, en toda cita
  de tipo Cita futura y no hecha; el mismo chip otra vez = quitar; «✖ No puede» abre `modificarCita`; «📲 Escribir al cliente» despliega el
  panel ES/FR + Copiar + WhatsApp en la tarjeta, `inlineAbiertos` + `refrescarConfInline()` al final de `render()` para que sobreviva a los
  repintados; citas pasadas/hechas siguen con el texto junto a la hora); (2) el pop-up, que ahora lista también las `sin_respuesta` de
  mañana en «Todavía sin respuesta» con «✓ Ya confirmó» / «✖ No puede · reprogramar» / «📲 Volver a escribir» (fuera del Calendario,
  «No puede» ofrece abrir calendario.html); (3) el modal: casilla «El cliente ya confirmó esta cita» (`alAgendar:true`, solo tipo Cita;
  texto «· Anny, al agendar») y en `guardarCita`, al EDITAR, cambiar la fecha borra la confirmación (`deleteField`) y desmarcar la casilla
  de una confirmada también. `citasConfirmarAviso` (servidor) no cambió. Probado con Firestore simulado (`ops/_prueba-cal.html` + stubs
  `ops/_pr/`, borrados): pop-up con la sección nueva, «Ya confirmó» desde el pop-up, chips (quitar / Escrito / No puede → Modificar),
  reprogramar borra el campo, cita nueva con casilla, desmarcar al editar, editar solo el título no toca el campo, recordatorio sin casilla.

### Calendario (`ops/calendario.html`) — secciones por persona de gerencia

- **Etapas y completado por persona (`etapas` / `completadoPor` en `citas/{id}`).** Un recordatorio
  puede tener **varias etapas**, cada una asignada a una persona distinta (ej. «Verificar pago» →
  Andrea, «Poner orden de fabricación» → Anny) — `etapas: [{titulo, nombre, email, hecha,
  fechaHecha}]`. Cada persona marca SU etapa (`completarEtapa(id, idx)`); el recordatorio solo
  queda `completada:true` cuando TODAS las etapas están hechas. Si NO hay etapas pero el
  recordatorio va a **varias personas** (`asignados.length > 1`), se completa **por persona** vía
  `completadoPor: [email…]` (`asistioCitaPersona(id, email)`) — así, si una marca hecho, **no
  desaparece para las demás** (sigue `completada:false` hasta que todas marquen). Un recordatorio
  de una sola persona sin etapas sigue con el botón "✓ Hecho" clásico (`asistioCita`, flag
  `completada`). `citaCompletadaCalc(c)` centraliza el "¿está todo hecho?" y `reabrirCita` resetea
  etapas + `completadoPor`. `fechaHecha` de cada etapa es un **ISO string, NO `serverTimestamp()`**
  (Firestore rechaza `serverTimestamp()` dentro de arrays). El modal tiene una sección "Etapas /
  tareas (opcional)" (`window.etapasDraft`, `agregarEtapa`/`quitarEtapa`/`etapaSetPersona`,
  `personasParaEtapas()` según gerencia vs instalación); las personas de las etapas se unen a
  `asignados` al guardar (para filtros/notificaciones). **Mismo modelo espejado en
  `ops/instalador.html`** (recordatorios `asignadoA:'instalador'`): `recCardHTML` renderiza el
  checklist, `completarEtapaRec`/`asistioRecPersona` + `recsCache`. La Cloud Function de push no
  cambió (notifica a todos los `asignados` al crear).
- El botón/modal para crear un evento dice **"Nuevo evento"** (antes "Nueva cita") porque
  siempre pudo crear una Cita O un Recordatorio (toggle `tipoEvento`) — "cita" era impreciso.
  Nombres internos (`window.abrirNuevaCita`, `guardarCita`, ids `cita-*`, colección Firestore
  `citas`) NO se tocaron, solo el texto visible.
- **Semanal por DÍAS (2026-10-21, Dylan: «lunes y martes debo chequear el correo… al marcar hecho el lunes que se ponga al
  próximo»)**: con «Cada semana» aparece la fila «¿Qué días de la semana?» (casillas Lun…Dom → `repetirDias` [0=dom…6=sáb];
  marcar un día pasa el modo a «Al marcarlo hecho» si estaba en automático). `nextDiaSemana(base, dias, cada)` (calendario.html
  y functions/index.js, idéntica; en el servidor el día se calcula en hora RD) da el próximo día marcado después de la fecha y,
  agotada la semana, salta «cada N» semanas al primero. `addPeriodo` recibe `dias`; `rollRecurrente`/`procesarRecurrencias`
  copian `repetirDias` a la ocurrencia nueva. Sin días marcados = mismo día de la semana, como antes.
- **Recordatorio "A la hora"** (`value="0"` en `#cita-recordar`, primero de la lista): exige un
  ajuste en la Cloud Function `enviarRecordatorios` (`functions/index.js`,
  `procesarRecordatoriosMulti`) — corre cada 5 minutos, y el filtro `ahora <= fecha` original
  solo mandaba el push si el tick caía **antes o exactamente en** la hora del evento; con offset
  0 esa ventana es prácticamente un instante, así que la mayoría de las veces el tick de 5 min
  cae un poco DESPUÉS y el recordatorio se marcaba "enviado" sin mandarse. Se agregó
  `GRACE_MS = 15 * 60000` y el filtro pasó a `ahora <= fecha + GRACE_MS` (en el envío y en el
  cálculo de `recordatoriosPendientes`) — dentro de esa ventana igual se manda, más allá se
  sigue descartando como recordatorio viejo. Aplica a **todos** los offsets, no solo 0 (mismo
  tipo de gap que ya podía pasarle a cualquiera si el tick caía justo tarde), sin tocar
  `procesarRecordatorios` (la función singular vieja, solo de compatibilidad — ningún flujo
  actual escribe `recordarAntesMin`, todo pasa por el array `recordatorios`).
- **"¿Para quién es?" → "Gerencia"** (antes "Para mí (gerente)"): al elegir Gerencia aparecen
  checkboxes con **Anny / Dylan / Sara** fijos (`GERENCIA` en calendario.html; a propósito, no
  derivados de `usuarios` con rol admin). **Andrea dada de baja el 2026-10-20** (Dylan: «ya no trabaja aquí, Sara Inés la
  reemplaza en todos lados»): sin botón/casilla/leyenda en el Calendario, sus 63 recordatorios abiertos (caja, pagos, Yunairy…)
  reasignados a Sara (`reasignadoDeAndrea` guarda cómo estaban), `usuarios`/`equipo` con `activo:false` y `rol:[]`, cuenta
  deshabilitada en Firebase Auth (Identity Toolkit `accounts:update disableUser`), fuera de `firma.html` y del selector
  «pagado por» de Caja (`pagadoPorDe`/`setPagadoPor`: Dylan / Sara Inés / Anny; un movimiento viejo con «Andrea» conserva el
  valor como opción «(baja)»). **Sara Inés (2026-09-28)** no es admin: `adminsCache` incluye a quien
  esté en `GERENCIA` casando por PRIMER NOMBRE contra `equipo` (`esPersonaGerencia`, alias anny/rolanny), y
  `personaGerencia(nombre)` resuelve el correo para el push. Sara ya tenía `paginasExtra` con calendario e
  instalación. Pestaña y color propios (#9b59b6).
- **Varias personas por evento** (`asignados: [{email, nombre}]`, reemplaza a los viejos campos
  singulares `asignadoEmail`/`asignadoNombre`): tanto "¿Quién de gerencia?" como "¿Quién del
  equipo de instalación?" son ahora **checkboxes** (`.personas-group`, no `<select>`) — se puede
  marcar más de una persona para el mismo evento/recordatorio, cada una recibe su propio push.
  `guardarCita()` arma `asignados` a partir de las casillas marcadas; para gerencia busca el
  email de cada nombre en `adminsCache` (fallback a `auth.currentUser.email` si esa persona no
  tiene un `usuarios` doc con rol admin coincidente — mismo estilo silencioso que el resto de la
  sincronización con Firestore de esta app). **Compatibilidad con eventos viejos** (un solo
  campo, de antes de esto): `asignadosDe(c)` es la ÚNICA función que debe leer quién está
  asignado a un evento (la usan `citaCardHTML`, `esDePersona`, `modificarCita`) — si no hay
  `asignados`, arma un array de 1 a partir de `asignadoEmail`/`asignadoNombre`.
  - **Cloud Functions también actualizadas** (`functions/index.js`): `enviarNotificacionCita`
    (push inmediato al crear) y `procesarRecordatoriosMulti` (recordatorios programados) ahora
    mandan un push **por cada persona** en `asignados` (helper `emailsAsignados(cita)`, misma
    lógica de compatibilidad que `asignadosDe()` del lado del cliente) — antes solo le llegaba a
    una. `instalaciones` (colección aparte, `ops/instalaciones.html`) no se tocó, sigue con un
    solo `instaladorEmail`. **Recordar desplegar** (`firebase deploy --only functions`) — ver
    nota de deploy pendiente más abajo.
- **"Gerente" (genérico, sin persona) ya no es una opción válida — se normaliza a "Dylan".**
  Antes de tener el selector Andrea/Anny/Dylan, los eventos de gerencia se guardaban con
  `asignadoNombre:'Gerente'` sin distinguir quién. Pedido explícito del usuario: sacar esa
  opción de la vista y que lo que hoy dice "Gerente" se lea como Dylan. `asignadosDe(c)` hace
  esta normalización automáticamente para cualquier evento con `asignadoA==='gerente'`
  (`normalizaNombreGerencia`: nombre vacío o `'gerente'` case-insensitive → `'Dylan'`,
  conservando el email real que ya tuviera guardado) — como es la única función que lee quién
  está asignado, la normalización aplica sola en la tarjeta, el filtro por persona, y el
  formulario de "Modificar" (que ya no necesita inyectar una opción "Gerente" dinámica). Al
  guardar de nuevo un evento viejo así (aunque sea sin cambiar nada), `guardarCita()` escribe
  `asignados:[{nombre:'Dylan',...}]` de verdad — se corrige solo con el uso normal, sin
  necesidad de una migración manual de datos en Firestore.
- **Secciones Todos/Anny/Andrea/Dylan** (`#persona-tabs`, `filtroPersona`, `citasParaFiltro()`):
  filtra `allCitas` por `asignadoA==='gerente' && asignadosDe(c).some(p => p.nombre===persona)`
  — se aplica tanto a los puntos de la grilla (`renderGrid()`) como a la lista de eventos
  (`render()`), en las dos vistas (mes y día). Un evento asignado al equipo de instalación
  **no** entra en ninguna de las 3 secciones personales (solo se ve en "Todos") — no es "de"
  ninguna de las 3 personas de gerencia, es del equipo de instalación.

## Reordenar tarjetas (arrastrar desde la manecilla)

- **Bug real corregido, reportado por el usuario: "no puedo desplazar mis cuadros".** El
  mecanismo de arrastre (`initDragAndDrop`) usaba el HTML5 Drag and Drop nativo
  (`dragstart`/`dragover`/`drop`/`dragend`) — pero la tarjeta se creaba con
  `card.setAttribute('draggable', 'false')` y **nada la volvía a poner en `true`**: la manecilla
  (`.drag-handle`) solo tocaba una bandera JS (`handleClicked`) que `dragstart` consultaba, pero
  el atributo `draggable` en sí — lo único que el navegador mira para permitir empezar un
  arrastre nativo — nunca se activaba. El arrastre nunca pudo funcionar, en ningún dispositivo.
  Además, aunque se hubiera arreglado ese detalle, el HTML5 Drag and Drop nativo **no funciona
  con gestos táctiles en iOS Safari** (el dispositivo real de campo para "toma de medidas", ver
  encabezado de este archivo) — los eventos `dragstart`/`dragover`/`drop` no se disparan desde
  touch.
- **Arreglo**: `initDragAndDrop` se reescribió con **Pointer Events**
  (`pointerdown`/`pointermove`/`pointerup`/`pointercancel`), que unifican mouse y touch en el
  mismo modelo de eventos — sin depender del Drag and Drop nativo del navegador. Reutiliza tal
  cual `getDragAfterElement(container, y, x)` (la lógica de "insertar antes de la tarjeta más
  cercana al puntero", ya existía y no tenía el bug — el problema era solo el disparador). El
  `pointerdown` tiene que empezar en `.drag-handle` (`e.target.closest('.drag-handle')`) — el
  resto de la tarjeta no es agarrable, a propósito, para no interferir con seleccionar texto en
  las notas o tocar los demás controles. `.drag-handle` tiene `touch-action: none` en CSS para
  que el navegador no intente hacer scroll de la página mientras se arrastra en iPad.
- Se eliminó la bandera global `handleClicked` y el atributo `draggable` (ya no hacen falta con
  Pointer Events) — la manecilla ahora es un ícono ☰ simple, sin `onmousedown`/`ontouchstart`
  inline (todo el manejo vive en `initDragAndDrop`).
- El orden de las tarjetas en el DOM (`#item-list`) ya se guardaba/restauraba de antes
  (`getAppJSON` arma `data.order` a partir del DOM vivo; `restoreData` lo usa para reconstruir
  las tarjetas en ese mismo orden, con `Object.keys(...).sort(...)` solo como respaldo para
  datos viejos sin ese campo) — no hizo falta tocar esa parte, el arreglo del arrastre solo
  necesitaba que las tarjetas SE PUDIERAN mover en el DOM para que ese mecanismo ya existente
  tuviera algo que guardar. Confirmado en vivo: reordenar y guardar/restaurar conserva el orden
  nuevo.

## Convenciones aprendidas (para no repetir errores)

- **Medidas sospechosas (cm escritos como mm), 2026-09-07.** Caso real: columna de fachada "99" → el
  resumen/PDF decía 99 mm cuando eran 990. `medidasSospechosas(state)` (junto a `validateAllCards`)
  devuelve la lista de anchos/altos > 0 y < `MEDIDA_MIN_MM` (200; fajas y paños adosados 100):
  ancho/alto genéricos + paños adosados; en `fachada_grid` cada columna/fila/faja; en `cerramiento`
  cada panel; CAD y baranda exentos (medidas derivadas). Se usa en: `updateState('ancho'/'alto')`
  (`marcarMedidasSospechosas` → `error-pulse` + title "¿99 cm? escribe 990"), `toggleLock` (no deja
  fijar, `alertaMedidasSospechosas`), `validateAllCards` (bloquea guardar/enviar/PDF) y el pop-up de la
  fachada (`gridWarnInner` en `#grid-warn-${id}`, refrescado por `gridDraw`). Pedido explícito:
  "bloquea para que no vuelva a suceder" — nunca convertir automáticamente, solo avisar y bloquear.
- Verificar SIEMPRE con `verify.mjs` antes de dar por bueno un dibujo.
- Flechas negras siempre; cromado = `#8d99a4`, negro = `#111111`.
- En vidrio oscuro, herrajes negros pierden contraste (por eso se cuida el tamaño de las marcas).
- Al añadir un campo nuevo al `state`, incluirlo en la lista blanca de re-render de `updateState`
  (si no, el dibujo no se actualiza al cambiar el menú). **Bug real (2026-09-05, con foto):** `vidrio`
  y `espesor` NO estaban en esa lista — al elegir "Láminas de Louver" en una puerta suelta el estado
  cambiaba pero el dibujo seguía en vidrio hasta el próximo redibujo por otro motivo (la Fachada
  Compuesta sí lo dibujaba porque usa su propio `gridDraw`). Agregados los dos (`espesor` porque
  auto-selecciona el tipo de vidrio).
- El grosor auto-selecciona el tipo de vidrio: `3+3/4+4/5+5/6+6` → laminado; `10mm/12mm` → templado.
- El tipo de aluminio del encabezado se aplica por defecto a ítems nuevos (correderas/
  galandajes) vía `headerAluminio` — no es "memoria" en vivo, no se actualiza si el ítem ya
  existe.
- **El color/acabado del encabezado SÍ es "memoria" en vivo** (a diferencia del tipo de
  aluminio): `triggerGlobalUpdate()` (disparado por el `oninput` de `#header-color`) aplica
  `headerAcabado()` a **todos** los ítems existentes (no solo a los nuevos), pisando incluso un
  color elegido a mano en un ítem individual — un cambio manual por ítem se mantiene hasta el
  próximo cambio del encabezado, que vuelve a pisar todo (comportamiento pedido explícitamente:
  "si arriba pongo blanco que todo me salga blanco"). Se salta los ítems `type==='draw'` (CAD),
  que guardan su color por módulo en `window['cadItems'+id]`, no en `cardsState[id]`.
  `headerAcabado()` reconoce, en este orden: negro/blanco/grafito(antracita)/madera por palabra;
  código RAL por hex, por la palabra "RAL", o por un número de 4 dígitos suelto (para que
  "Gris 7039" tome el RAL, no un gris genérico) — `ralHex()`/`RAL_HEX` tiene una tabla chica de
  códigos RAL comunes en aluminio (7039, 7016, 9010, 9016, etc.); un código no listado cae a un
  gris genérico `#8a8f94`, no es la carta RAL completa. En el resumen/PDF, `ralLabel(r)` (helper
  local de `generateSummary`) antepone "RAL " solo si el texto guardado no empieza ya con esa
  palabra — evita "RAL RAL 7039" cuando el usuario escribe el "RAL" a mano en el encabezado.
- **SIN vidrio por defecto en ítems nuevos + "TIPO DE VIDRIO" en el encabezado (2026-09-17,
  reemplaza el default "Laminado 4+4" / "templado 10mm").** Todo ítem nuevo (suelto, panel de
  ducha, paño adosado, celda/global de fachada) arranca con `vidrio: ''`/`espesor: ''` y los
  selectores tienen la opción vacía "-- Tipo de Vidrio --" (baranda y paño adosado incluidos);
  el resumen de fachada/ducha dice "vidrio sin especificar" en rojo si falta. La casilla
  `#header-vidrio` (texto libre con datalist: "Laminado 5+5", "Templado 10mm", "Láminas de
  Louver"…) se interpreta con `headerVidrio()` → `{vidrio, espesor}` y, como el color, es
  **memoria en vivo**: `triggerGlobalVidrio()` (oninput) lo aplica a TODOS los ítems (paneles,
  paños adosados, global de la fachada borrando los overrides por celda) y `addItem`/`facadeAddPanel`/
  paño nuevo lo toman por defecto (`aplicarHeaderVidrio`). Vacío = no toca nada. Viaja en
  `header.vidrio` (getAppJSON/restoreData/clear/heredar en nueva parte y nuevo proyecto del cliente)
  y la ficha lo muestra ("Vidrio: …"). Layout del encabezado: 6 columnas, área `vidrio` entre
  material y color (pantalla y `printing-sheets`).
- **Casilla TIPO DE MATERIAL CANCELADA + RESUMEN DEL RELEVO al pie (Dylan 2026-12-08, tercera vuelta: «en una obra casi
  nunca tenemos un solo tipo de material… mejor cancelamos esta casilla; al validar todos los ítems que se haga un listado
  de las series y tipologías presentes en el relevo, y en pie de página un conteo por tipología y un conteo global»)**. El
  encabezado queda Cliente / Vidrio / Color / Fechas (grid de 5 áreas en pantalla e impreso); `#header-material` sigue en el
  DOM como `<input type="hidden">` y `refreshRelevoResumen()` lo rellena solo con las series presentes («E100, E200, P40
  puerta») para que `header.material`, `orders.material` y la línea «Material:» de la ficha sigan con dato. `headerAluminio()`
  ya no lee ninguna casilla: devuelve la serie de la ÚLTIMA corredera/galandaje de la hoja (default que se propaga a una
  corredera nueva); `perfSerie` sin serie → «serie por definir». `triggerGlobalMaterial` y la entrada `material` de
  `HEADER_OPCIONES` se borraron. **Bloque `#relevo-resumen`** (`.relevo-resumen`, antes de las notas del proyecto): visible
  SOLO con ≥ 1 ítem y TODOS validados (`relevoResumenCalc(cardsState).todosValidados`); filas «Series / perfiles» (chips;
  `relevoSeriesDe(st)`: `tipo_aluminio` de corredera/galandaje/plegable —vacío cuenta como «N ítems sin serie elegida» en
  rojo—, `fijacion` del paño fijo y de los paños adosados, P40 ventana/puerta de las abisagradas, `alu` de celdas y fajas de la
  fachada compuesta con el MISMO nombre que el ítem suelto, `mosqSerie`; ducha/baranda/cortina/lamas no aportan) y
  «Tipologías» («1 × Corredera 2 Hojas (3 ud.)» por `label`, suma de `cantidad`) + «Total: 7 unidades» (solo unidades, Dylan mismo día: «marca solo 11 unidades»; `relevoResumenCalc` sigue devolviendo `items` por si hace falta).
  Se refresca al principio de `saveProgress` (cubre validar, borrar, restaurar, vaciar). PDF: `buildPrintSheets` lo pega en la
  última hoja antes de las notas y las firmas, `reflowPrintSheets` lo lleva en la `cola`. En la ficha `?orderId=` se ve igual
  (todo está validado). `verify.mjs`: `RELEVO RESUMEN OK` (6 ítems mixtos, 4 de 5 validados oculto, hoja vacía oculto).
- **Encabezado con DESPLEGABLES: Material / Vidrio / Color (Dylan 2026-12-08: «en lugar de permitir escribir manualmente…
  un menú deslizante con todo lo que tenemos en memoria; solo seleccionar y se pone en todo por default»)**: `HEADER_OPCIONES`
  (material: series P92/E70/E100/E200/C400/E63/P40 ventana/P40 puerta/Titan; vidrio: las 9 del datalist; color: Blanco/Negro/
  Natural / Plata/Grafito (Antracita)/Madera/Inox (Champagne) + «RAL…» + «Otro…»). Cada `<select id="header-X-sel">` solo ESCRIBE
  el texto en la casilla `#header-X` de siempre (`headerSelCambio`): el dato guardado sigue siendo texto (`header.material/vidrio/
  color`), así proyectos viejos, PDF, ficha y Panel no cambian; la casilla queda oculta (`.hf-oculto`) salvo con «Otro…» / «RAL…»
  (RAL pone «RAL » y el datalist `#ral-datalist` sugiere los códigos de `RAL_HEX`). `syncHeaderSelects()` pone el desplegable
  según el texto (coincidencia exacta con una opción; texto con «RAL» → RAL; otro texto → «Otro…» con el texto visible) y se llama
  en `restoreData`, `clearNotebookToBlank`, `nuevoProyectoMismoCliente`, la herencia de «Nueva parte» y al final de `loadProgress`.
  **El material pasa a ser «memoria» en vivo como el color y el vidrio**: `triggerGlobalMaterial()` aplica `headerAluminio()` a todas
  las correderas y galandajes (C400 solo correderas; P40/Titan/E63 no tocan nada; la fachada sigue por celda). En impresión y
  `readonly-view` el select se oculta y `exportPDF` sigue reemplazando la casilla por el span. Los selectores por panel de la puerta
  dicen ahora «Vidrio / Grosor / Color: igual que la puerta» (antes «el de la tarjeta», Dylan preguntó qué significaba).
  **Mismo día, segunda vuelta**: (1) **C400 fuera de los selectores** (Dylan: «es de ADM y no se usa por el momento»): quitada de
  `HEADER_OPCIONES.material`, de `ALU_MASTER`/`ALU_POR_CELDA` de la fachada y del select de la corredera suelta (que la conserva
  solo si la tarjeta ya la tenía); `headerAluminio`/`PENETRACION_MM` la siguen reconociendo para proyectos guardados. (2) **Negro
  mate / Negro brillo**: la clave `negro` de siempre pasa a llamarse «Negro mate» (los proyectos viejos se leen así: supuesto, es el
  habitual) y nace `negro_brillo` (`FINISHES`: mismo tono con reflejo más marcado) en el encabezado, los dos `colorPerfilSel`, `ACAB`
  de la fachada, los 4 mapas de texto del resumen y `headerAcabado` (`negro` + «brillo/gloss» → `negro_brillo`). Las lamas de
  seguridad siguen solo blanco/negro.
- **Notas del proyecto al pie** (`#notas-proyecto-box`/`#notas-proyecto`, antes de las firmas;
  mismo pedido): `header.notas`; en el PDF `buildPrintSheets` mueve la caja a la última hoja antes
  de las firmas SOLO si tiene texto (exportPDF ya reemplaza el textarea por un div); en la ficha
  (`buildReadonlyView`) sale como `.ro-notas-proyecto` debajo de las tarjetas.
- **El toggle "Medida: Fabricación/Cotización" (`.medida-toggle`) solo tiene sentido en el
  cuaderno de Cotización** (para marcar qué ítems ya tienen medida de fabricación) — en el
  cuaderno de Fabricación es redundante, todo lo que hay ahí ya es medida de fabricación por
  definición. Se oculta con CSS puro (`body.doc-fab .medida-toggle { display:none }`), no
  quitando el elemento del DOM ni tocando `insertarMarcaMedida` — `setDocType(type)` agrega/quita
  la clase `doc-fab` en `<body>` según `type` empiece con "FAB", así que cubre los 3 casos por
  igual: click en el botón COTIZACIÓN/FABRICACIÓN de arriba, `restoreData` al abrir un proyecto
  guardado, y tarjetas agregadas después (la regla CSS no depende de cuándo se creó la tarjeta).
- **`state.mosquitera` no es un booleano — el valor real depende del tipo de ítem.** Bug real
  reportado con foto (oscilobatiente 590×1595mm con "Mosquitera Fija" elegida, el resumen
  mostraba "Mosquitera: Sin" al fijar la tarjeta). Causa: `getMenuOpciones` usa DOS selects
  distintos de mosquitera según el tipo (línea ~2827) — `mosqCon` (correderas/galandajes:
  únicos valores `''`/`'con'`) vs `mosqFijaAmov` (`win_abat`/`win_souf`/`win_ob`: únicos valores
  `''`/`'fija'`/`'amovible'`) — pero `generateSummary` formateaba el resumen con
  `state.mosquitera === 'con' ? 'Integrada' : 'Sin'` en los dos lugares donde se imprime
  (rama CAD y rama genérica), sin contemplar `'fija'`/`'amovible'`: cualquier valor que no fuera
  exactamente `'con'` caía al `else` y mostraba "Sin", aunque el usuario sí hubiera elegido
  mosquitera. **Arreglo**: `mosquiteraLabel(m)` (helper local de `generateSummary`, junto a
  `espesorLabel`/`ralLabel`) mapea los 3 valores reales (`con`→Integrada, `fija`→Fija,
  `amovible`→Amovible), usado en los dos `specs.push('Mosquitera: ...')`. Verificado en vivo con
  los 4 casos (`fija`, `amovible`, `con` en corredera, vacío → no se muestra la línea).

## Inbox omnicanal (WhatsApp Cloud API, multiusuario) — 2026-09-22

Bandeja compartida sobre el número de WhatsApp de la empresa con varios agentes, CRM, notas
internas, asignación, presencia, plantillas, reglas, IA, SLA, dashboard y auditoría. **Diseño
completo y decisiones en `ops/inbox-DISEÑO.md`** (leerlo antes de tocar el módulo). Piezas:
- `functions/inbox.js` (fábrica, montada al final de `functions/index.js` con
  `Object.assign(exports, require('./inbox')({ anthropicKey }))`): `inboxWebhookMeta` (WhatsApp +
  Instagram, firma X-Hub-Signature-256), `inboxEnviar`, `inboxMarcarLeido`,
  `inboxIniciarConversacion`, `inboxSincronizarPlantillas`, `inboxProbarCanal`,
  `inboxMensajeNuevo` (reglas + push + IA), `inboxVigilanteSla` (cada 5 min),
  `inboxFusionarContactos`. Secretos obligatorios antes de desplegar: `WHATSAPP_TOKEN`,
  `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`. El token NUNCA va a Firestore.
- Pantallas: `ops/inbox.html` (bandeja 4 paneles; `?demo=1` = datos en memoria sin auth ni Meta,
  `?c=<id>` abre una conversación), `ops/inbox-contactos.html`, `ops/inbox-config.html`,
  `ops/inbox-dashboard.html`, `ops/inbox-auditoria.html`; módulo común `ops/inbox-core.js`
  (constantes, permisos, `llamar()` a funciones con idToken, presencia, timeline+auditoría).
- Roles nuevos en `usuarios.html`/`paginas.js`/`auth-common.js`: `inbox_admin`, `inbox_supervisor`,
  `inbox_agente`, `inbox_lector` (admin = Owner). Reglas en `firestore.rules` (bloque INBOX):
  los mensajes reales solo los escribe el servidor; desde el navegador solo notas internas.
- Los mensajes usan el modelo unificado en inglés (`direction`, `sender_type`, `is_internal_note`…);
  el resto del módulo va en español como la plataforma. Nunca simular WhatsApp: si la API no lo
  permite (foto de perfil, borrar/editar enviados, grupos, "escribiendo" del cliente) se dice.
- **Coexistencia (decisión 2026-09-22)**: el número sigue en la app del teléfono. Webhook: `smb_message_echoes`
  → `ecoWA` (saliente «📱 App del teléfono», sin reglas/IA), `history` → `historialWA` (set+merge por trozos,
  `metadata.historial=true` → `inboxMensajeNuevo` lo ignora), `smb_app_state_sync` → `agendaWA`.
  `inboxSincronizarApp` (solo Owner) pide historial/agenda a Meta; botón en Configuración → Canales.
- Canales: WhatsApp e Instagram implementados (Instagram requiere App Review). Email/Messenger/web
  chat/SMS SOLO diseñados, no funcionan todavía.
- `verify.mjs` no cubre nada de esto. Comprobar sintaxis con `node --check functions/inbox.js` y el
  extractor de `<script type="module">` (scratch `check-html.mjs`); probar la UI con `?demo=1`.

## Plataforma B2B mayorista (`b2b/`) — cuarta área (2026-09-30)

Pedido del usuario: convertir a ARTAL en **mayorista** para empresas de aluminio, decoración,
arquitectos e ingenieros, con espacio cliente (RNC o particular con cédula), catálogo en línea,
carrito, **retiro en local o delivery a la obra/taller** (la fuerza de venta), programa de fidelidad
y asesoría por chatbot/operador. Estilo visual = `sitio-web/index.html` (tokens azul/amarillo,
cristal, Archivo + Inter, píldora de nav, orbes); organización de catálogo tipo Louis Vuitton
(categorías claras, producto grande y limpio, mega menú, ficha con variantes).
- **Área de sesión `b2b`** (sesión "Plataforma B2B Artal Dominicana"); el hook `area-sesion.sh` la
  guarda como cuarta área junto a cuaderno/sistema/sitio. Producción sigue siendo `main`.
- **Un solo archivo `b2b/index.html`** (SPA con hash-router, sin build): vistas `#inicio`,
  `#catalogo[/cat]`, `#producto/id`, `#carrito`, `#checkout` (3 pasos: datos → entrega retiro/delivery
  → pago), `#pedido-ok/num`, `#registro`, `#cuenta[/sec]`, `#fidelidad`, `#delivery`, `#asesoria`.
  Datos en memoria (`CATS`, `PRODUCTOS` ~45 ítems de MUESTRA con escalas mayoristas `ESC` 1/10/50,
  `NIVELES` Bronce→Platino, `DELIVERY_ZONAS`); persistencia solo en `localStorage`
  (`artal_b2b_cart/cuenta/pedidos`); `demoLogin()` = cuenta "Aluminios del Este" nivel Oro.
  Fotos reutilizadas de `../sitio-web/productos/`; lo que no tiene foto se dibuja con `ilus(tipo, acabado)`
  (SVG por código con la paleta `PAL` del acabado, mismo criterio que el cuaderno). Chat = respuestas
  fijas por intención (búsqueda de producto ANTES que delivery/precios, con `STOP` de palabras vacías).
- **Bilingüe ES/EN (2026-09-30)**: selector ES/EN en la nav (`setLang`, `localStorage.artal_b2b_lang`). Todo
  texto de vista pasa por `t('texto en español')` / `tf('… {x}', {x})`; el HTML estático usa `data-t` /
  `data-tp` (placeholder) y `staticTexts()`. El diccionario vive en **`b2b/i18n-en.js`** (`window.ARTAL_EN`,
  clave = el español tal cual; incluye nombres/descripciones/fichas de productos, categorías, niveles, zonas y
  chat). Clave que falte → se muestra el español. El chat entiende palabras clave en ambos idiomas. Al agregar
  texto nuevo: envolver en `t()` y sumar la línea al diccionario. Otros idiomas (FR) = otro archivo igual.
- **Fotos de ilustración**: el usuario las irá subiendo a `b2b/img/` (ninguna definitiva por ahora); para usar
  una, poner `img:'img/archivo.jpg'` en el producto o categoría en vez de `ilus:`.
- **Universos (2026-10-01)**: tiendas por familia con diseño propio, estilo "tienda de vendedor" de Amazon pero
  **SIN datos del proveedor** (regla explícita del usuario: "que sea un universo distinto… para que el cliente se sienta
  cómodo", nada de marcas ni nombres del suplidor; el material del catálogo del proveedor se recorta y se presenta como
  colección ARTAL). `MARCAS` = `wpc` (Puertas & Gabinetes WPC: azul/blanco, fotos en `img/wpc/` recortadas con PIL desde
  el catálogo — 24 puertas KMB/KM-Q/KF + 5 gabinetes + corte/ficha/collage) y `sellado` (Sellado & Pegado: pizarra +
  ámbar; los cartuchos se dibujan con `ilus('cartucho', color, {fam, salchicha})` con banda por familia `SELLADO_FAM`
  — `FOTOS_SELLADO = true` (2026-10-01) usa las fotos reales recortadas en `img/sellado/` (`<fam>.jpg`, `<fam>-570.jpg` salchichas, `famImg()`), en cuya etiqueta se ve la marca del fabricante (usuario 2026-10-01: "no importa, deja la marca"); `false` vuelve a los dibujos; los productos son los del proveedor NP1 pero renombrados por función: Sellador SMP
  Construcción, Adhesivo de montaje 320 kg, automotriz, duchas, marino, RTV roja 300 °C, masilla acrílica, silicona
  universal). Rutas `#universo/<id>` (portada `UNI_HOME`), `#universo/<id>/<cat>` (grilla) y `#universo/<id>/tecnologia`
  (guía `UNI_GUIA`); `uniShell()` pone la barra propia (← ARTAL Pro · Universo · pestañas); las categorías con `marca`
  (`puertas-wpc`, `gabinetes-wpc`, `selladores`, `adhesivos`) redirigen al universo desde `#catalogo/<cat>`, y
  `#producto/<id>` de un producto con `marca` se renderiza dentro del shell (truco `_inUni` en `VISTAS.producto`).
  `render()` pone `body.en-universo uni-bg-<id>` (oculta los orbes, fondo propio). Portada: sección "Universos" con dos
  tarjetas + sello `.marca-badge` en las categorías; mega menú con bloque "Universos". Colores nuevos en `COLORES`/`.sw-*`.
- **Paneles y pisos PVC propios (2026-10-01)**: fotos de los slides de ARTAL recortadas por color en `img/pvc/` (`pl-*` planchas
  acanaladas 16 × 290, `p3v-*` paneles 3 vías 22 × 290, `piso-*` pisos 19 × 122, `ambiente-*`). Productos `wp-plancha` (16
  colores), `wp-3vias` (5) y `piso-pvc` (7, categoría nueva `pisos-pvc`) usan **`imgs: {color: ruta}`**: `prodImg(p, color)`
  elige la foto del color, los thumbs de la ficha muestran una por color y `swAttr(p, c)` pinta el swatch con la foto
  (`.sw-img`) en ficha y filtros. Para cualquier producto con foto por acabado basta con rellenar `imgs`.
- **Tubos: gama completa generada (2026-10-01, "agrega todo tipo de tubos")**: `TUBOS_DEF` = `[tipo, a, b, nombre en
  pulgadas, espesores, extra]` (rectangulares 20×40 … 4"×8", cuadrados 20×20 … 4"×4", redondos ¾" … 4", efecto madera) →
  `PRODUCTOS` los genera con precio de muestra ≈ perímetro × 9.2 (× 13.5 madera) × factor de espesor, `medidas` = espesores
  (`medLabel:'Espesor'`, la ficha traduce el prefijo) y `serie` Rectangular/Cuadrado/Redondo/Efecto madera para los filtros.
  Fotos en `img/tubos/` (`familia.jpg` categoría, sin logo del proveedor; `cuadrado-negro.jpg` como `imgs.negro` del 2"×2";
  `rect-madera.jpg` efecto madera). Los nombres en inglés se generan y se pegan al final de `i18n-en.js` (si cambia
  `TUBOS_DEF`, regenerar ese bloque).
- **Es una MAQUETA (v0.1)**: precios de muestra, sin Firebase todavía. Siguiente paso previsto: catálogo,
  cuentas y pedidos en Firestore (misma consola que `ops/`), validación de RNC, pagos reales.
- Servidor local propio: `.claude/launch.json` → `b2b-local` (`herramientas/servidor-b2b.js`, puerto
  8795, sirve la raíz del repo) porque `ops-local` (8787) suele estar ocupado por la otra sesión.
  Abrir `http://127.0.0.1:8795/b2b/`. Sintaxis del `<script>`: `node -e` con `new Function` (no hay
  `verify.mjs` para esta área).

### Enviar pedido a suplidor por WhatsApp (Fábrica interna, 2026-10-29)

Dylan: «en Fábrica Interna un botón 📲 Enviar a suplidor por WhatsApp con la lista de suplidores». Módulo `ops/suplidor-wa.js`:
la lista de suplidores ES `rrhhConfig/contratistasExternos.lista[]` (la de Delvis), con campo nuevo `instala` (`!== false` =
también aparece como instalador asignable en Fábrica interna/Historial; un suplidor de vidrio/tubos va `instala:false`);
`escucharSuplidores`, `telWa` (10 dígitos RD → +1), `armarMensajeSuplidor(id,o,sup)` (cliente de referencia, obra, aviso de
`fichaParcial`, material/acabado, vidrio del encabezado, ítems de `order.items` + `appJSON.inputsData[id].ref`, fecha estimada
de salida, nota de oficina sin atender, enlace `urlFicha` con `rootPath`; **nunca teléfono/RNC, precios ni anticipo**),
`suplidorBotonHTML` (botón + select solo activos con teléfono + «👁 Ver mensaje» + aclaración de que WhatsApp abre con el texto y
hay que tocar Enviar), `montarSuplidorWA({getOrder, usuario})` (abre `wa.me/<tel>?text=` en pestaña nueva y anota
`orders.enviadoASuplidor[] {proveedorId, nombre, fecha ISO, por}` con `arrayUnion`), `enviadoChipHTML` («📲 Enviado a X el
dd/mm hh:mm», un chip por suplidor, title «reenviado»), y la gestión `suplidoresAdminHTML`/`montarSuplidoresAdmin` (tabla editable
en `#sup-admin-box` de `fabrica-interna.html`; `setDoc merge` de `lista`, solo admin por la regla de rrhhConfig). Historial muestra
el botón en FAB `destino:'interno'` no completados. No se puede probar en navegador con el espejo (páginas admin): checker +
mensaje generado con el pedido real de Niza. Guía `guia-fabrica-04` en la Academia.

### ALUCUFEL: «Listo completo» sin envío ni chofer obligatorios (2026-11-11)

Mabelin (ALUCUFEL, vía Dylan): «al marcar un pedido como listo completo, que no sea obligatorio asignarle el chofer en ese
momento; pónganmela como último paso», y Dylan: «que pueda elegir el modo de envío pero sin que sea una obligación». En
`ops/alucufel/fabrica.html`: «Listo para cargar (completo)» y «Parcialmente listo» vuelven a llamar directo a
`listoParaCargar`/`parcialmenteListo` (solo `confirm`, sin la pantalla «¿Cómo se envía?» que abría `abrirEnvio` desde el
2026-11-03); el pedido queda sin `envio` → `viaDe` lo trata como camión (Wilson en Transportes, como antes). En los pedidos
listos/parcialmente listos no entregados la tarjeta dice «Cómo se envía: 🚚 Camión ARTAL (por defecto; la oficina lo organiza) ·
elegir otra forma (opcional)» (`abrirEnvio(id,'cambiar')`, el mismo selector de siempre) y la fila «Chofer (opcional, último paso
— normalmente lo pone la oficina)» solo aparece en esos estados, al final de la tarjeta. La compra directa («📦 Marcar enviado»)
sigue pidiendo la vía (ALUCUFEL es quien la manda). Guía `guia-fabrica-02` actualizada.

### Academia: apartados e ilustraciones en las 24 guías (2026-10-29)

Dylan: «convierte los títulos de sección a mayúsculas» → las 86 lecciones viejas no tenían títulos; se les ESCRIBIERON (opción 1,
validada): 80 apartados en las 28 lecciones de 2+ bloques (`apartados.js`, respaldo del texto previo en el scratchpad), y las 58 de
un bloque quedaron sin apartado (la presentación las muestra en una diapositiva). Luego «cómo insertar ilustraciones coherentes»
→ herramienta local **`herramientas/academia-capturas/`** (no versionada): `cap.js` (Chrome headless por DevTools Protocol, sin
dependencias; entra con una cuenta espejo de `herramientas/.espejos.json`, viewport móvil 412 px, `specs.json` con `url/ready/pre/
hi/crop`; recorte por selector en coordenadas de documento con `captureBeyondViewport`; oculta banner espejo y `#msg-fab`),
`anota.py` (recuadro rojo sobre los `hi`), `hoja.py` (hoja de contacto para revisar), `pictos/picto.html` (tarjeta pictograma
412 px: banda azul ARTAL + emoji + título + texto, variante `tipo=pasos`) y `sube.js` (sube a Storage `academiaLecciones/<id>/`,
agrega a `fotos[]` y coloca `[img:N|pie]` bajo el apartado o `inicio:true` al principio; `reemplazar:true` cambia la url).
**Regla de estilo**: captura real de la pantalla cuando el apartado habla de una pantalla o botón (recuadro rojo en lo que nombra,
pie = lo que hay que hacer); pictograma cuando es una regla o concepto. Resultado: 125 imágenes en 89 lecciones (82 con imagen de
pantalla o pictograma; las 7 de pantallas solo-admin llevan pictogramas por apartado). **Límites**: los espejos de Wilson y
Roosevelt tienen la contraseña cambiada (renovarla por Identity Toolkit fue denegado → lo hace Dylan desde Usuarios y roles →
Cuentas espejo); sin Wilson no hay capturas de Transportes (pictogramas); las pantallas de Contabilidad/Bancos/Solicitudes piden
PIN al espejo de Sara (pictogramas); Panel, Historial, Calendario, RRHH, Usuarios, ERP, Puntos, Fábrica interna son solo admin →
pictogramas que Dylan puede sustituir con sus capturas (`sube.js` con `reemplazar`). Pendientes de dato: «Los botones de cada
pedido» (Instalación 2, sin pedidos listos) y «Horas ya validadas» (Parte diario 1).

### Pedido ↔ trabajo: sin duplicados ni huérfanos (Dylan 2026-12-27, «limpiar cualquier imperfección… que todo se conecte»)

Auditoría de las conexiones pedido ↔ trabajo con datos reales (227 pedidos, 132 trabajos) tras los casos Shirley (trabajo duplicado),
Mauro (trabajo abierto de un pedido solo de fabricación) y Jean Louis (horas en el día equivocado). Hallazgos y arreglos:
- **Pedido restaurado desde la papelera creaba un segundo trabajo**: al volver a escribirse de golpe con `status` listo, `instalacionAlListo`
  lo veía «recién listo»; el trabajo real de la obra no estaba enlazado por id y el enganche por `mismaObra` solo miraba trabajos con
  `tipoTrabajo:'instalacion'` (uno creado a mano sin pedido podía no tenerlo). Ahora: (1) `restaurado` = documento que NACE ya entregado /
  en ruta / instalado o con `fechaListoParaCargar` de hace más de un día → no se crea trabajo (como mucho se engancha); (2) el enganche
  acepta trabajos abiertos de la obra sin tipo (`esInstOSinTipo`), nunca medición/reparación.
- **Pedido cerrado o «solo recoger» con trabajo automático sin arrancar**: mismo trigger, bloque `cerradoAhora` (FAB → completado, o
  `sinInstalacion` → true; una compra directa que se completa al entregarse NO cuenta): un trabajo `auto_fabrica`, pendiente, sin fecha,
  sin equipo, sin misiones, sin mensajes ni fotos y sin otros pedidos se quita con copia en `papelera` (formato de `borrarConRegistro`:
  `tipo:'eliminado', coleccion, docId, datos, resumen, por:'Sistema ARTAL', pantalla:'functions/instalacionAlListo'`) + movimiento; si el
  trabajo ya tiene vida, solo recibe `pedidoCerradoAviso` y un movimiento «el pedido se cerró y este trabajo sigue abierto».
- **Horas al validar van al día del trabajo**: la ventana de horas de Instalación (`abrirValidacion`) ya tenía «Día del trabajo» pero
  proponía hoy; ahora propone la fecha agendada (o la última retoma) si es anterior a hoy, con el texto «Van al parte del mié 24 dic…».
- **Datos**: Shirley (duplicado borrado, misión vieja cerrada), Mauro (trabajo quitado, pedido `sinInstalacion`), Plaza Manuela (trabajo
  borrado con historial completo en la papelera, pedido cerrado con nota), MDSGE → enganchado al trabajo de Michael (Lomita Maravilla),
  Altea Villa 11 (misión pendiente en trabajo completado), Jean Louis (parte borrador del 26 borrado: las horas estaban en el del 24).
  Los registros de papelera escritos por script llevan `docId` (no `id`) para que «↩ Restaurar» de Historial funcione.
- **La compra directa DICE qué es (Dylan 2026-12-27: «se debe crear la manera de registrar cómo es la compra directa: si es un trabajo en
  sí se crea el trabajo, si pertenece a un trabajo existente se vincula»)**: en `ops/compras.html` el bloque «¿Qué es esta compra?» (fichas
  obligatorias cuando hay cliente): 🏬 Material sin instalación (`instalacion:'ninguna'`, `sinInstalacion:true`) · 🔧 Un trabajo: hay que
  instalarlo (`'nueva'` → el servidor crea o engancha el trabajo) · 🔗 Para un trabajo que ya existe (`'existente'` + `trabajoId`/`trabajoObra`,
  select con los trabajos abiertos del cliente, los de la misma obra primero; Compras añade la compra a `orderIds` del trabajo al guardar y el
  servidor lo repite). Una compra repartida entre obras es siempre material. `instalacionAlListo`: `modo = instalacion || (pedidoVinculadoId ?
  'nueva' : 'ninguna')` para las compras viejas. La tarjeta de la compra muestra la elección.
- **Decisiones A–E del informe del 27/12 (Dylan: «construye las decisiones que propones»)**: (A) Historial → cambiar a «Completado» un
  pedido de fábrica con la obra abierta avisa con nombre y estado del trabajo y recuerda que un PAGO no cierra el pedido (se anota con Anny);
  Instalación muestra «⚠ El pedido de esta obra se cerró en la oficina y el trabajo sigue abierto» cuando el servidor dejó `pedidoCerradoAviso`.
  (B) Historial → «↩ Restaurar» dice en qué estado vuelve el pedido (estado, entregado, instalado) y si la obra ya tiene trabajo abierto (se
  engancha, no se crea) o, para un trabajo, si quedarían dos. (C) Compras preselecciona «para un trabajo que ya existe» cuando el cliente tiene
  un trabajo abierto de la MISMA obra y la oficina no eligió nada. (D) RRHH → Asistencia → «🏖️ Cierre de la empresa»: desde / hasta / motivo /
  sábados → un doc por día laborable en `rrhhFeriados` con `cierre:true, cierreDesde, cierreHasta` (la lista los marca «cierre de la empresa»).
  (E) El mismo botón borra los eventos `parte` y `falta` de `puntos` de los días del cierre ya pasados (regla: un cierre cargado tarde no deja
  puntos negativos). `instAbiertas` (Historial) = trabajos abiertos para esos avisos.
- **Dinorah — A5 201 y Carolyn Valerio — Amares cerrados (Dylan 2026-12-27, «ok ciérralo así ya»)**: eran instalaciones hechas antes de los
  trabajos automáticos (1/10) con horas y viajes sin trabajo. Trabajos creados completados `dinorah-a5-201-2026` (29/09, Wilson + Miki +
  Roosevelt + Emerson 5 h c/u, compras ALUCUFEL + Blinds, viajes 23 y 28/09) y `amares-carolyn-2026` (6/11, Roosevelt 9 h, compra Everdoor,
  viaje 3/11); «AMARES SRL — AMARES SRL carolyn» pasó a «Carolyn Valerio — Amares» (la cotización y la ficha) en pedido, viaje y parte. El
  servidor (ya con el motor) generó los dos informes; el de Amares nació sin la mano de obra porque el parte se enlazó segundos después de crear
  el trabajo y el recálculo no encontró aún el informe → se corrige con «Generar / Recalcular informe» en Costo de obras (o el recálculo masivo).
  **Lección**: al crear un trabajo completado por script, enlazar primero partes y viajes y crear el trabajo al final.
- Quedan abiertos a propósito: Pablo — Quitaespuelas 3 (pedido pagado y cerrado, obra en pausa con misiones: falta una cabina de ducha),
  Aloha 1 parte 1/2 y parte 2 (obra por partes) y «Delvis — Instalación para Delvis» (sin pedido, manual). Los pedidos en `pendiente_fabrica`
  (Artal Dominicana — Fachada LOCAL TERRENAS, Gregory — Riviera Coson Villa 3) tendrán trabajo al quedar listos.

### Vehículos de la empresa: fin de «Dylan en la Hilux» (Dylan 2026-12-25, maqueta validada)

Dylan: «la Hilux es mi vehículo personal, puede estar por defecto asignado a mí pero también existe la posibilidad de usar otro vehículo,
igual con los demás; el vehículo por defecto es el que suelen usar pero no significa que sea "Dylan en la Hilux": es Dylan, vehículo:
Hilux; trabájalo como si fuese para Milim». Antes la vía de envío `hilux` llevaba su nombre fijo en el código (y `camion` el de Wilson),
y los vehículos F-01/F-02/F-03 con sus costos estaban copiados a mano en Transportes, el Calculador de obra y Dotación.
- **`ops/vehiculos.js`**: lista única `rrhhConfig/vehiculos.lista[] {id, nombre, tipo, responsableEmail, responsableNombre, activo,
  precioKey, rendKmGal, precioGal, mantCadaKm, mantCosto, seguroAnual, depreAnual}`; `iniciarVehiculos(db, cb)` (lee la lista y el
  `equipo` activo), `vehiculos()`, `vehiculoDe(id)`, `vehiculoDefault()` (el primero activo), `vehiculoDeEmail(email)` (el vehículo del
  que la persona es responsable), `responsableDe(v)`, `vehiculoPorTexto(t)` (reconoce un vehículo o a su responsable en un texto libre),
  `VEH_DEFAULT` (respaldo con los tres de siempre, SIN responsables: repo público) y `VIA_LEGADO = {camion:'F-01', hilux:'F-03'}`.
  Administración: `montarVehiculosAdmin` → tarjeta plegable «⚙️ Vehículos de la empresa» en **Transportes** (solo admin): nombre, tipo,
  responsable habitual (del equipo), activo, y plegable de costos (combustible del MICM, km/gal, seguro, depreciación, mantenimiento).
- **`ops/envios.js`**: UNA vía **`vehiculo`** («🚗 Vehículo de la empresa») reemplaza a `camion` y `hilux`; `viaDe` las lee como
  `vehiculo` (compat con lo guardado). `envio = { via:'vehiculo', vehiculoId, vehiculoNombre, quien, quienEmail, … }`; `envioVehiculo(o)`
  (elegido → legado → primero de la lista), `envioConductor(o)` (persona elegida o responsable habitual del vehículo), `esMiVehiculo(o,
  email)`, `envioTxt` → «🚗 Hilux · Dylan». `selectorEnvioHTML` muestra bajo la vía dos casillas, Vehículo y «Quién lo lleva» (la persona
  salta al responsable al cambiar de vehículo: `window.__envioVehCambio`); sin lista (ALUCUFEL no lee `rrhhConfig`) dice «la oficina
  decide». `vaEnTransportes` = vehiculo | guagua. `VIAS_ALUCUFEL` = vehiculo, guagua, externo. Guagua pasa a llamarse «Guagua / encomienda».
- **Pantallas**: Transportes = chip «🚗 Hilux · Dylan · te toca a ti» en la tarjeta (conductor = quien mira) y el viaje propone por defecto
  el vehículo del que la persona es responsable (luego el último usado); Panel = tarjeta «🚗 Para llevar · Hilux · Dylan» para el conductor
  (`vh:`; «✅ Entregado» usa `marcarEntregado` de envios.js, antes escribía a mano); Fábrica interna, ALUCUFEL y Compras = el selector nuevo;
  Instalación = «quién lo trajo» se reconoce contra la lista (`viaDeTexto`, antes buscaba «wilson»/«dylan» en el texto); Mi día = un
  envío con otro conductor no es «mío»; Calculador de obra y Dotación leen la misma lista. El calculador del **cuaderno** (`index.html`)
  conserva su copia (otra área).
- **Servidor** (`functions/index.js`): `viaEnvioSrv` normaliza `camion`/`hilux` → `vehiculo`; `vehiculoSrv(o)` resuelve vehículo y
  conductor desde `rrhhConfig/vehiculos`; `avisarEnvio` manda al conductor «🚗 Para llevar · <vehículo>» (abre Transportes) y a los demás
  choferes «Listo en fábrica» como antes; `rrhhConfig/envios.hilux` queda sin uso. **Deploy pendiente.** Sin cambios de reglas
  (`rrhhConfig` ya la escribe admin y la leen oficina y obra).
- **Compra directa vinculada → trabajo de instalación (Dylan 2026-12-25, caso Jean Louis)**: 4 rollers comprados a «Blinds company» para la
  cotización del cliente, entregados el 21/12 e instalados por Wilson el 24/12 sin que existiera trabajo (la cotización quedó
  `enviada_cliente`, nunca pasó a fábrica) → Wilson no pudo cargar la obra en su parte. `instalacionAlListo` ya no descarta toda compra
  directa: una compra con `pedidoVinculadoId` (material para la obra de un cliente) crea o engancha el trabajo como un pedido de fábrica;
  las compras sueltas (almacén, repartos) siguen sin trabajo. Datos: trabajo «Jean louis — 4 rollers blackout» creado en proceso con fecha
  24/12 y Wilson asignado; la obra «pendiente» de la compra y la cotización pasó a llamarse «4 rollers blackout» (`obraAnterior`).

### Automatismos, paso 1: el informe matinal IA deja de llegar solo (Dylan 2026-12-22)

Dylan validó en la sesión del Coordinador un análisis de todo lo que el sistema hace solo y un plan en 3 pasos (traspaso en
`HANDOFF-coordinador.md`, no versionado). Criterio para todo automatismo: avisa de algo que una persona no vería a tiempo, termina en
UNA acción de UNA persona, no repite otra pantalla y es una REGLA FIJA, no juicio de IA. Pensado como producto (Milim): avisos
configurables por empresa. **Hecho el 22/12 (paso 1)**: `functions/coordinador.js` ya no exporta `coordinadorInformeDiario` (sin
horario; `coordinadorInformeAhora` se queda para «📝 Hacer informe ahora» de `ops/coordinador.html`) y el clima salió del guion y del
código (Dylan: «nunca es 100 % real, puede confundir»; nada consulta Open-Meteo); `parteAcuseCoordinador` (apagado desde el 4/12) y
`inboxVigilanteSla` (cada 5 min sobre un módulo nunca conectado a Meta) se borraron. La rutina local de la app la quita la sesión del
Coordinador. 🔴 Deploy pendiente: `firebase deploy --only functions` (confirmar la eliminación de `parteAcuseCoordinador`).
**Paso 2 (siguiente)**: las 4 cosas que solo hacía el informe, como tarjetas de regla fija en `buildNotifs` del Panel con umbrales en
`rrhhConfig/avisos`: A fábrica con salida vencida o > 48 h sin fecha; B cotización sin respuesta (7 d sin costear / 15 d sin
respuesta del cliente, plantilla WhatsApp ES/FR/EN como `citas-confirmar.js`, prioridad a las que tienen medición; **maqueta antes**);
C material atascado (`pedida` > 2 d, `chofer`/`oficina` > 3 d); D trabajo atrasado. **Paso 3**: desanclar el chat del Coordinador del
informe (`coordinador-chat.js` exige `informeId`; la regla de `coordinadorRespuestas` compara con el informe) para que funcione a demanda.

### Coordinador de Obras: el informe matinal es una Cloud Function (2026-10-30)

Dylan: «hoy no hubo informe… vamos a pasar el informe a una cloud function». La rutina local de la app de Claude solo corría con la
app abierta a las 7:50 (faltaron el 25 y el 30/10, otros días salió tarde). Ahora `functions/coordinador.js` (montado al final de
`index.js`): **`coordinadorInformeDiario`** (onSchedule `50 7 * * 1-6` RD, secreto `ANTHROPIC_API_KEY`) junta los datos del panel con
un lector sobre el Admin SDK (`'=='`/`'in'` a Firestore, `'!='` en memoria): trabajos abiertos y completados recientes, pedidos de
fábrica y compras directas abiertos, cotizaciones, partes de ayer/anteayer/hoy, viajes de 3 días, recordatorios abiertos, anticipos
de Citrus sin obra, vacaciones vigentes, feriados y el informe anterior; pide el clima a Open-Meteo (port de `scripts/ops/clima.js`,
Las Terrenas + GPS de los trabajos próximos); llama a Claude (`claude-sonnet-4-6`, ~27 k tokens de entrada) con el guion del agente
resumido en `SISTEMA` (persona, reglas de planificación, lecciones aprendidas de `coordinador-obras.datos.md`, formato con A…/M…) y
publica en `mensajes` el mismo documento que `scripts/ops/publicar-informe.js` (`tipo:'informe_coordinador'`, remitente
`coordinador@artal`, destinatarios Wilson y Dylan; `mensajePush` manda el push) + `generadoPor:'cloud-function'`, `modelo`, `tokens`.
No corre domingos ni feriados no trabajados; un informe por día (si existe el asunto de hoy, no repite). **`coordinadorInformeAhora`**
(onRequest, admin con ID token): `{fecha?, soloPrueba?: true → devuelve el texto sin publicar, forzar?: true}`. Prueba local sin publicar:
`ANTHROPIC_API_KEY=$(firebase functions:secrets:access ANTHROPIC_API_KEY) node scripts/ops/probar-coordinador.js` (lector REST de
`fs-rest.js`; `generarInforme({lector, …})` es agnóstico del SDK). La rutina local `coordinador-obras-matinal` queda DESACTIVADA (solo
«Run now» a mano); el agente a demanda sigue existiendo y lee el informe del día en `mensajes` para ejecutar «haz A2 / envía M1». Las
sesiones de la rutina no se pueden agrupar en la barra lateral: la app las cuelga de la rutina (panel de Rutinas).
**Lecciones en Firestore (01/11/2026)**: el informe repetía alertas ya resueltas (PABLO en pausa, Toni = TESEMATIN…) porque `SISTEMA` era
fijo. Ahora el guion está partido en `PERSONA` / `REGLAS` / `LECCIONES_BASE` / `FORMATO_INFORME` y `sistemaInforme(lecciones)`;
`cargarLecciones(lector)` lee `coordinadorConfig/lecciones.texto` (respaldo `LECCIONES_BASE` si no existe; `leccionesOrigen` en el mensaje
publicado). Las escriben el chat (abajo) y el agente local con `scripts/ops/lecciones.js ver|agregar|reemplazar|pull` (local, fuera del
repo). `max_tokens` 8000 y pie «⚠️ INFORME CORTADO» si `stop_reason === 'max_tokens'` (el del 31/10 se cortó con 4500). Destinatarios:
Wilson + `dylan.r.rd@gmail.com` (la cuenta `artaldom.rd` está dada de baja; hasta el 31/10 Dylan no recibía el informe).

### Responder al Coordinador desde Mensajería (2026-11-01)

Dylan: «poder hacer eso mismo desde la plataforma, respondiendo al informe como a un mensaje, sin abrir la app de Claude». Piezas:
- **`ops/mensajes.html`**: bajo un mensaje `tipo:'informe_coordinador'` va el hilo (`hiloCoordinadorHTML`: respuestas propias en burbujas
  azules desde `coordinadorRespuestas`, contestaciones del agente en blancas = `mensajes` tipo `respuesta_coordinador` con
  `enRespuestaA`) y la caja «💬 Responder al Coordinador» (`enviarRespuestaCoordinador`; destinatarios del informe y admin; un espejo solo
  mira; `coordDraft` conserva el texto entre repintados). Crea `coordinadorRespuestas` {informeId, informeAsunto, texto, por, porEmail,
  fecha, estado:'pendiente', destinatariosInforme (= destinatarios del informe, lo exige la regla)}. Suscripción: admin → toda la
  colección; resto → `destinatariosInforme array-contains correo`. Iconos 🗓️ (informe) / 🤖 (respuesta) en la bandeja.
- **`functions/coordinador-chat.js`** (montado tras `coordinador.js` en `index.js`): trigger **`coordinadorRespuestaProcesar`**
  (onDocumentCreated `coordinadorRespuestas/{id}`, secreto ANTHROPIC_API_KEY, 540 s, 1 GiB). Comprueba que el autor es admin o
  destinatario (si no, `estado:'rechazada'`), junta informe + hilo anterior + `recogerDatos` del panel + lecciones + lista `equipo`,
  y corre el bucle de tool use con `claude-sonnet-4-6` (máx. 12 pasos; el contexto grande va con `cache_control` ephemeral).
  Herramientas = sección 5 «haces solo»: `consultar_panel`/`obtener_documento` (lista blanca de colecciones), `reprogramar_trabajo`
  (fecha + `fechaOriginal` + `movimientosInstalaciones`), `anotar_trabajo`, `cambiar_estado_pedido` (SOLO entre
  pendiente_fabrica/en_fabrica/parcialmente_listo/listo_para_cargar; `estadoManualPor` = «Coordinador de Obras (IA)»),
  `fijar_salida_pedido` (`fechaSalidaCambios`), `instruccion_fabrica` (`comentarioParaFabrica*`), `crear_recordatorio` (citas,
  mismos campos que Calendario, `origen:'coordinador_chat'`), `mensaje_interno` (solo correos activos de `equipo`, tipo
  `aviso_coordinador`), `anotar_leccion` (añade «- (dd/mm/aaaa, Nombre vía Mensajería) …» al doc), `redactar_para_cliente` (NO envía:
  texto + enlace wa.me con el teléfono de `clientes`). Nada de dinero, borrados, cierres ni usuarios. Cada escritura → fila en
  **`coordinadorAcciones`** {respuestaId, informeId, herramienta, coleccion, docId, entrada, antes, resumen, por, porEmail, fecha}.
  Resultado → `mensajes` {tipo:'respuesta_coordinador', asunto «↩️ <asunto del informe>», enRespuestaA, respuestaId, destinatarios =
  los del informe + autor, acciones, tokens} (push por `mensajePush`) y `coordinadorRespuestas` → `procesada` (resultado, mensajeId,
  acciones[], tokens, pasos) | `error` (y un mensaje ⚠️ al autor). Prueba real 01/11: respuesta → contestación en 6 s con push,
  `leccionesOrigen:'firestore'`.
- **Reglas** (`firestore.rules`, banco local 87/87): `coordinadorRespuestas` create = miembro no espejo, admin o
  `token.email in destinatariosInforme`, `estado=='pendiente'`, `porEmail == token.email`, texto 1–4000, claves acotadas y
  `destinatariosInforme == get(mensajes/informeId).destinatarios`; read = admin o correo en `destinatariosInforme`; update/delete
  false (solo servidor). `coordinadorAcciones` read admin, write false. `coordinadorConfig` read/write admin.
- **Costo**: la API se paga con los 200 USD/mes de créditos incluidos en el plan Ultra de Dylan (activados el 01/11/2026 con «Comenzar»
  en console.anthropic.com → Facturación); recarga automática apagada a propósito. Antes solo había 10 USD de créditos comprados el
  29/07/2026 (0.66 gastados en 3 meses). El informe cuesta ≈ 0.15 USD; una respuesta 0.10–0.20.
- El agente local lee lo que hizo el chat (`coordinadorRespuestas`, `mensajes tipo=respuesta_coordinador`, `coordinadorAcciones`) antes
  de actuar a demanda: ver `.claude/agents/coordinador-obras.datos.md`.

### Coordinador (chat): asigna equipo, marca entregas externas y escribe sin códigos (2026-11-11)

Dylan: «necesito que el coordinador pueda asignar instaladores a un trabajo, me está pidiendo que lo haga yo; además me pone códigos
que no conozco, su forma de expresarse debe ser clara». En `functions/coordinador-chat.js`: (1) herramienta **`asignar_equipo`**
(`instalaciones.asignados` + `instaladorEmail/Nombre`, como «Lo tomo yo»; solo correos de `equipo` con rol de obra; modo `reemplazar`
| `sumar`; movimiento en `movimientosInstalaciones` y fila en `coordinadorAcciones`); (2) **`marcar_entrega_externa`**: pedido listo
para cargar que llegó SIN el camión (Delvis, transportista, el cliente) → `entregado:true, transporteExterno:true, recepcionInstalador
{nombre, firma:null}, notaEntrega, entregas[]`, sin completar el pedido; (3) bloque «CÓMO ESCRIBIR LA RESPUESTA» en `sistemaChat`
(nunca ids ni nombres de campos, frases cortas, «quién / en qué pantalla / con qué botón») y la red de seguridad `sinIds(texto)` que
borra cualquier id de Firestore (20 caracteres con ≥ 2 mayúsculas y ≥ 2 minúsculas) que se cuele en el texto que lee una persona (los
ids siguen en `coordinadorAcciones`); el pie del mensaje ya no repite el pedido entero. `FORMATO_INFORME` del informe matinal lleva la
misma regla. **Fábrica interna**: botón «📦 Llegó sin el camión (entregado)» (`entregaExterna`, pestaña Enviados, pedidos listos no
entregados) con los mismos campos; caso real: shutters de Niza (Marie Hélène) traídos por Delvis el 11/11, marcado a mano ese día.
Deploy de functions pendiente de Dylan.

### Medición → cotización: enlace por identidad, propuesta «¿es esta?» y seguimiento (2026-11-11)

Dylan (caso Franyer — Casa triángulo): «creé el trabajo en el cuaderno, debemos hacer que se vincule automáticamente para que haya un
seguimiento». El enlace automático (`medicionAlCotizar`) fallaba porque `mismaObra` compara el cliente EXACTO («Franyer» del cuaderno vs
«FRANYER PEÑA CRUZ» del trabajo). Ahora, en `functions/index.js`: (0) si el pedido trae `medicionInstalacionId` (cuaderno abierto desde
«Abrir el cuaderno para cotizar», que ahora pasa `?medicion=<id>&cliente=&obra=&telefono=&direccion=`) enlaza por id; (1) coincidencia exacta → `cotizada` como antes y el pedido recibe
`medicionInstalacionId/Ids, medicionFotos[], medicionNotas, medicionPor, medicionFecha`; (2) sin exacta, `mismoClienteAprox` (nombres
iguales, prefijo palabra a palabra o misma primera palabra ≥ 4 letras) + `mismaObraNombre` (la parte de obra de `mismaObra`, refactorizada)
→ `medicionPosible {orderId, docType, cliente, obra, destino, status, idProyecto, fechaISO}` en el trabajo y la tarjeta «por cotizar» de
`cotizaciones.html` pregunta «❓ ¿Es la cotización de estas medidas? ✓ Sí, es esta / No, es otra obra» (`medicionConfirmarPosible` enlaza
y copia la ficha al pedido; rechazar guarda `medicionPosibleRechazadas[]`); (3) un pedido FAB con `cotizacionOrigenId` hereda la medición
de su cotización. **Seguimiento**: trigger `medicionSeguirPedido` (orders, cambio de `status` o `enviadaAFabrica`) escribe en el trabajo
`medicionCotizacionEstado` + `medicionPasos[] {estado, doc, orderId, destino, fechaISO}`; Instalación (`medicionCadenaHTML`) muestra
«🔗 Medidas → Cotización enviada a ALUCUFEL (11 nov) → Costeada → Enviada al cliente → Aprobada → En fábrica → Instalada» con «⚠ N días sin
avanzar» (7 solicitada / 15 enviada al cliente); Cotizaciones (`medidasHTML`) e Historial (`progresoExtra`) muestran «📏 Medidas de Wilson
del 7 nov · ver foto»; el Coordinador recibe `medidasTomadas` en cada cotización y una regla de alerta con los mismos plazos. Deploy de
functions pendiente de Dylan.

**Lado CUADERNO (`index.html`, 2026-11-11)**: `arrancarDesdeMedicion()` (bloque junto al Nº de proyecto; se llama al final de
`loadProgress`, nunca con `?orderId=`): lee `?medicion=&cliente=&obra=&telefono=&direccion=`, limpia esos parámetros con
`history.replaceState` ANTES de nada (un refresco no vuelve a vaciar la hoja), si hay tarjetas pregunta «¿Guardar y dejar la hoja en
blanco para cotizar las medidas de X?» (cancelar = no toca nada; aceptar = `saveProgress()` + `clearNotebookToBlank()`; sin tarjetas
vacía sin preguntar para soltar el proyecto abierto), rellena CLIENTE (`clienteGuardadoComo`: si calza por `normNombreKey` con un
cliente de `artal_projects` usa la grafía guardada → «Abrir otro proyecto de este cliente» lo lista), NOMBRE DEL PROYECTO, TELÉFONO
(`formatearTelefono`) y UBICACIÓN, y guarda `medicionIdActual` → `header.medicionId` (getAppJSON/restoreData; Hoja en blanco y «Nuevo
proyecto de este cliente» lo vacían, igual que `idProveedor`). Chip `#medicion-chip` bajo el encabezado («📏 Cotizando las medidas tomadas
en obra · cliente — obra», ✕ = `quitarMedicion()` con confirm; oculto en `printing-sheets` y `readonly-view`). `enviarOrden` manda
`medicionInstalacionId` + `medicionInstalacionIds:[id]` en el pedido nuevo y en «Actualizar el original». Probado en navegador
(`?medicion=PRUEBA&cliente=Franyer%20Pe%C3%B1a&obra=Casa%20triangulo&telefono=8498168472`): encabezado, chip, URL limpia, refresco sin
re-disparo, confirm con tarjetas, grafía guardada «FRANYER PEÑA», ✕; sin enviar nada.

### Nº de proyecto PRY-AAAA-NNN visible en el Panel (2026-11-03)

Dylan: «los proveedores nunca ven el cliente; los pedidos a proveedores llevan un Nº de proyecto. En el sistema interno se mantienen
cliente y proyecto, pero con el número VISIBLE al lado para hacer siempre la relación nombre ↔ ID». El cuaderno lo asigna
(`appJSON.header.idProveedor`, commit 91cc275) y cada pedido lo copia en `orders.idProyecto`. Módulo común **`ops/proyecto-id.js`**:
`idProyectoDe(o)` = `orders.idProyecto` → `appJSON.header.idProveedor` (o `jsonData.header` de un proyecto guardado) → `''`;
`idsProyectoObra(orders, {cliente, obra, ids})` = números de los pedidos enlazados por id y, si no hay enlace, de la misma obra
(`mismaObra`); `pryChipHTML(id | [ids], {ocultarSin})` = recuadro azul monoespaciado o «sin Nº» gris punteado (nunca se inventa).
Dónde: Historial (tarjeta, carpetas Obra/Documentos, buscador de Pedidos y de Carpetas encuentra «PRY-…»), Instalación (fila y
tarjeta del trabajo vía `pryDeJob`: orderId/orderIds/pedidoReferenciaId → misma obra; tarjeta del pedido; recuadro «Llega a Las
Terrenas»), Fábrica interna, ALUCUFEL fábrica (también «🛒 Compra para…») y cotizaciones, Transportes, Cotizaciones, Compras (la
compra toma el del pedido vinculado o de sus repartos; el selector de pedido muestra el número), Informe de obra (cabecera y tabla de
pedidos; informes anteriores leen sus pedidos una vez) y Costo de obras (consulta liviana `orders where idProyecto > ''`). Las
compras directas sin número propio no muestran «sin Nº» (`ocultarSin`). **Registro**: pestaña «Nº de proyecto» de Historial (solo
admin, como toda la página): una fila por número y obra desde `orders` + `proyectosGuardados` (leídos una vez al abrir la pestaña,
«↻ Recargar proyectos»), columnas Nº | cliente | proyecto | ubicación | proveedor (destino + `enviadoASuplidor`) | fecha | estado,
buscador, «⬇ Exportar CSV» (`;`, BOM) y aviso rojo si un número aparece en dos obras distintas (`mismaObra`); tocar el proyecto
abre su carpeta. Functions: `idProyectoSrv(o)` (espejo) → `generarInformeObra` guarda `pedidos[].idProyecto` e `idProyecto[]`;
el Coordinador (`functions/coordinador.js`, `idProy`) recibe `idProyecto` en cada pedido («sin Nº» si falta) y en cada trabajo, y la
regla de REGLAS (compartida con el chat): a un proveedor SOLO el número, nunca cliente ni dirección; si dice «sin Nº», avisar a la
oficina en vez de inventarlo. Sin colecciones nuevas (no cambian las reglas). Guía Academia `guia-historial-06`.

### Dotación del equipo (`ops/rrhh-dotacion.html`, rol `dotacion`, 2026-11-03)

Dylan (2026-11-02): Sara gestiona los uniformes y el equipo de protección entregados a cada persona, pero «no debe poder ver salarios ni
ninguna información de otro empleado»; lo registrado «se envía a RRHH». Las herramientas del bulto siguen en Inventario; esto es lo
personal (camisetas, pantalones, botas, lentes, guantes, casco, arnés, chaleco, mochila).
- **Acceso**: `requireAuth(['dotacion', 'contable'])` + `requirePin`. Rol nuevo **`dotacion`** (en `usuarios.html` ROLES, `paginas.js`
  con roles `["dotacion","contable"]`, `homePorRol` → `rrhh-dotacion.html` si es su único rol). Sara y su espejo lo tienen además de los
  suyos. Mosaicos: `erp.html` (`tile-dotacion`, visible por `puedeVer`; Sara entra por ahí porque `rrhh.html` es solo admin) y `rrhh.html`.
  La página lee los nombres de **`empleadosPublico`** (activos) y NUNCA `rrhhEmpleados`.
- **Datos**: `rrhhDotacionCatalogo/{id}` {nombre, categoria 'Uniforme'|'EPP (protección)'|'Equipo', tallas[], vidaUtilMeses (0 = al
  romperse), costoRef, activo} — sembrado con ids `camiseta` (6 m), `pantalon` (12), `botas` (12), `lentes` (0), `guantes` (3), `casco`
  (36), `arnes` (36), `chaleco` (12), `mochila` (24). `rrhhDotacion/{id}` {empleadoId, empleadoNombre, **empleadoCorreo** (la regla de
  firma), articuloId, articulo, categoria, talla, cantidad, vidaUtilMeses y costoRef copiados, fecha, estado
  `entregado|devuelto|perdido|danado`, estadoFecha/estadoNota/estadoPor, revisarRRHH (true en perdido/dañado), entregadoPor,
  **firmaEmpleado** null | {fechaISO, metodo 'pin'|'biometria', nombre}, nota, loteId}. Cada entrega y cada cambio de estado crea un
  `rrhhEventos` **tipo `'dotacion'`** (`dotacionId`) con `writeBatch`.
- **Pestañas**: Entregas (filtros persona/artículo/estado incl. «por firmar»; botones ↩ Devuelto / ⚠ Perdido / 💔 Dañado con fecha y
  nota obligatoria salvo devuelto), Por persona (en poder agrupado por artículo+talla, última entrega, reposición = última +
  vidaUtil: `rep-ok` > 30 d, `rep-pronto` ≤ 30 d, `rep-vencida`; «+ Entregar» prellenado), Artículos (catálogo, desactivar sin
  borrar). KPIs: en poder, por firmar, reposición vencida, por revisar (solo RRHH).
- **Firma del empleado** (`instalacion.html`, bloque autocontenido «👕 Dotación por confirmar» bajo `#llegadas`): consulta
  `rrhhDotacion where empleadoCorreo == usuario.email`, lista las `entregado` sin firma; «✍️ Lo recibí» → `confirmarBiometria` si la
  tiene registrada, si no `requirePin(usuario, {siempre:true})` → escribe solo `firmaEmpleado`. Un espejo no firma.
- **Expediente** (`rrhh-empleados.html`): sección «Dotación» en la ficha (en poder con reposición, firma, devueltos/perdidos con su
  nota y «revisar con RRHH») y, al **Desactivar**, `confirm` con la lista de lo que tiene en su poder y debe devolver.
- **Reglas** (`firestore.rules`): `dotacion() = rrhh() || alguno(['dotacion'])`; `rrhhDotacion` read `dotacion()` o el propio
  (`empleadoCorreo == correoEfectivo()`), create/delete `dotacion()`, update `dotacion()` o el propio con `obra()` y
  `affectedKeys().hasOnly(['firmaEmpleado'])`; `rrhhDotacionCatalogo` read/write `dotacion()`; `rrhhEventos` create también para
  `dotacion()` si `tipo == 'dotacion'` (read/update/delete siguen `rrhh()`). Banco `herramientas/probar-reglas.py`: +20 casos,
  117/117. Guía Academia `guia-dotacion` (4 lecciones, roles admin/contable/dotacion). Pérdidas: solo marca para RRHH, nunca
  descuento en nómina (no se tocó nómina).
- **Tarjetas de combustible y de banco (mismo día, Dylan: «tarjetas de combustible y de crédito banco: número sin el CVV, vencimiento,
  motivo, el vehículo del que son responsables»)**: categoría `Tarjeta` en el catálogo con `tipoTarjeta` 'combustible'|'banco' y
  `emisor` (sin tallas ni vida útil); ids sembrados `tarjeta-total` (Total Energies) y `tarjeta-banco`. La fila de entrega muestra número,
  `vencimiento` (input month → 'AAAA-MM'; OPCIONAL desde 2026-11-11, Dylan: «no todas las tarjetas de combustible traen fecha»; sin él, la tarjeta no tiene reposición), vehículo (`VEHICULOS` F-01/F-02/F-03 fijos, mismos que Transportes/calculador) y uso;
  `tarjetaDeFila` guarda `entrega.tarjeta = {tipo, emisor, numero, vencimiento, vehiculoId, vehiculoNombre, uso}`. **Banco: solo
  «•••• 1234»** (últimos 4; el número completo nunca se guarda); combustible: el número completo agrupado de 4. `reposicion()` de una
  tarjeta = último día del mes de vencimiento. En «Por persona» cada tarjeta es su propia fila (clave con el id). Perdida/dañada: el
  aviso y el evento dicen «BLOQUEAR LA TARJETA con el emisor». La ficha del empleado y el bloque de firma de Instalación muestran el
  número enmascarado, vencimiento y vehículo.

### Academia: edición por BLOQUE e imágenes en cualquier punto (2026-11-03)

Dylan (video de Anny, análisis del 01/11): «editar cada párrafo por separado y poner fotos en cualquier parte del texto». El contenido
sigue siendo texto plano con marcas; nada que migrar. En `ops/academia.html`:
- **Render por bloques** (`contenidoHTML(l, editor)`): una línea = un bloque (`.blk` con `data-i` = índice de línea): párrafo (`.txt`),
  apartado (`h4.sec.blk`, línea en MAYÚSCULAS), línea de imagen (`.fig-row`), línea en blanco (`.blk-blank`). Sin saltos de línea entre
  elementos (`.cont` es `white-space: pre-wrap`; también `fig-tools` se genera sin `\n`). Para el editor (admin/capacitador): lápiz
  `.blk-pen` al pasar el ratón (siempre visible al 55 % en táctil), doble clic en el bloque, y un `.blk-gap` «＋» después de cada
  línea (y uno con `data-after="-1"` al principio).
- **Marca de imagen ampliada** `[img:N|pie|al|tam]` (`IMG_RE_SRC`, `parseImg`, `imgTok`): `al` = izq|centro|der (izq/der = `float` con
  el texto al lado, 45 % por defecto), `tam` = 40|65|100 (% del ancho). `[img:N]` y `[img:N|pie]` viejas siguen iguales; `imgTok` omite
  los valores por defecto. La presentación (`presPintar`) usa el mismo parser. Botones bajo la figura (`.fig-tools`): ◧ ▣ ◨ · S M L ·
  ↑ ↓ (`moverBloque`, salta líneas en blanco) · ✕ quitar; pie editable con doble clic (`editarPie` → `inlineTexto`; se quitan `|` y `]`).
- **Editar un bloque** (`editarBloque` → `bloqueEditor`): textarea auto-crecible en el sitio del bloque; Enter guarda, Shift+Enter =
  salto (crea otro bloque al guardar: `splice` de varias líneas), Esc cancela, 🗑 Quitar. Un apartado se guarda en MAYÚSCULAS. Usa el
  mismo `inlineEditando` para que `render()` no pise la edición. `guardarLineas` colapsa 3+ líneas en blanco.
- **«＋» entre bloques** (`abrirGap` → `.gap-menu`): 📝 Texto / 🔠 Apartado (`nuevoBloque`, inserta tras la línea `i`; un apartado
  lleva una línea en blanco antes si hace falta) / 🖼️ Imagen (`gapImagen`: picker de las adjuntas, «📎 Subir foto nueva» =
  `fotoAddBtnHTML` + `gapPend` → `colocarFotosPendientes()` al inicio de `render()` coloca sola cada foto nueva en ese punto, y
  «🔗 Pegar dirección web» → `agregarFotoPorUrl` de `fotos.js` guarda `{url, nombre, tipo:'img', externa:true}` SIN copiar a Storage; el
  editor la marca «🔗 externa» con el aviso). «📝 Editar todo el texto» (botón) conserva el editor de la lección entera
  (`editarContenidoInline`); el doble clic sobre el contenedor ya no abre ese editor. `imagenParaSeccion` se quitó (lo cubre el «＋»).
- **Sin tablas**: las lecciones no las usan y Dylan no las pidió; sería un formato aparte. Probado en
  `herramientas/prueba-academia-bloques.html` (copia de las funciones con Firebase simulado: editar, apartado nuevo, imagen por ＋,
  izq/40 %, mover, pie, URL externa, borrar; 9 guardados) — no en producción (la clave del espejo estaba vencida).
