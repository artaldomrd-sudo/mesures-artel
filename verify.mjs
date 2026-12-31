// Verificación del app ARTAL (index.html).
// Uso:  node verify.mjs
// - Extrae el <script> de index.html
// - Comprueba sintaxis
// - Renderiza renderSVG para todos los tipos (normal y CAD) y reporta errores.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const code = scripts.join('\n');

// 1) Sintaxis
try { new vm.Script(code, { filename: 'index.inline.js' }); }
catch (e) { console.error('SYNTAX ERROR:', e.message); process.exit(1); }
console.log('SYNTAX OK');

// 1b) Guardrail de exportPDF(): estos 3 bugs de PDF (capas desalineadas, dibujo estirado,
// vidrio sin color) costaron varias rondas de prueba en el dispositivo real del usuario
// (Safari/iPad) para diagnosticar — ver CLAUDE.md, sección "PDF / Impresión". Si algún cambio
// futuro en exportPDF() borra sin querer alguno de estos arreglos (o reintroduce un patrón ya
// descartado por colgarse/fallar), esto debe fallar ruidosamente en vez de dejar que el bug
// vuelva en silencio.
{
  const start = code.indexOf('async function exportPDF()');
  if (start === -1) { console.error('GUARDRAIL: no se encontró exportPDF()'); process.exit(1); }
  const braceStart = code.indexOf('{', start);
  let depth = 0, i = braceStart;
  for (; i < code.length; i++) {
    if (code[i] === '{') depth++;
    else if (code[i] === '}') { depth--; if (depth === 0) { i++; break; } }
  }
  const body = code.slice(start, i);
  // Los comentarios explican a propósito los patrones prohibidos (para que no se repita el
  // error) — si no se excluyen, esas mismas explicaciones harían "pasar" un check de ausencia
  // (ej. el comentario que dice "nunca usar requestAnimationFrame" contiene la palabra prohibida).
  const codeOnly = body.split('\n').filter(line => !/^\s*\/\//.test(line)).join('\n');
  const checks = [
    ['stroke-width en px → unidades al rasterizar (líneas gordas en el PDF, 2026-12-09)', codeOnly.includes("stroke-width:' + (parseFloat(n) * 0.32)")],
    ['rasteriza el SVG a PNG vía <canvas> (drawImage)', /ctx2d\.drawImage\(/.test(codeOnly)],
    ['quita el filter de sombra antes de rasterizar (si no, Safari no pinta el vidrio)', /replace\(\/\\s\*filter="url\\\(#shadow-/.test(codeOnly)],
    ['calcula width\\/height explícitos en vez de depender de object-fit', /fitScale\s*=\s*Math\.min/.test(codeOnly)],
    ['espera la carga de la imagen con onload\\/onerror + timeout (no img.decode())', /loader\.onload/.test(codeOnly) && !/\.decode\(/.test(codeOnly)],
    ['usa data URI para el SVG intermedio (no Blob URL, que Safari captura en blanco)', /data:image\/svg\+xml/.test(codeOnly) && !/createObjectURL/.test(codeOnly)],
    ['no usa requestAnimationFrame (puede no dispararse nunca en pestaña sin foco)', !/requestAnimationFrame/.test(codeOnly)],
    ['no depende de object-fit (html2canvas no lo respeta de forma confiable)', !/object-fit/.test(codeOnly)],
  ];
  const failed = checks.filter(([, ok]) => !ok);
  if (failed.length) {
    console.error('GUARDRAIL exportPDF() FALLÓ — se perdió un arreglo conocido:');
    failed.forEach(([label]) => console.error('  - ' + label));
    process.exit(1);
  }
  console.log('GUARDRAIL exportPDF() OK (' + checks.length + ' checks)');
}

// 2) Stubs mínimos de DOM y ejecución
const el = () => ({ value: '', innerHTML: '', style: {}, classList: { add() {}, remove() {}, toggle() {} }, appendChild() {}, addEventListener() {}, getContext() { return {}; }, querySelector() { return el(); }, querySelectorAll() { return []; } });
const document = { getElementById: () => el(), querySelector: () => el(), querySelectorAll: () => [], createElement: () => el(), addEventListener() {}, body: el() };
const ctx = { document, console, setTimeout, clearTimeout, Date, Math, JSON, parseInt, parseFloat, isNaN, localStorage: { getItem: () => null, setItem() {}, removeItem() {} } };
ctx.addEventListener = () => {}; ctx.matchMedia = () => ({ matches: false, addListener() {} });
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(code + '\n;globalThis.__render=function(id,st){cardsState[id]=st;return renderSVG(id);};globalThis.DOOR_TIPOLOGIAS=DOOR_TIPOLOGIAS;globalThis.GRID_PLANTILLAS=GRID_PLANTILLAS;globalThis.relevoResumenCalc=relevoResumenCalc;globalThis.parseUnidades=parseUnidades;globalThis.__setTema=setPlanoTema;globalThis.__tema=planoTema;', ctx);   // los `const` del script no son globales del contexto: se exponen a mano

const types = ['cor2', 'cor3', 'cor4_cent', 'cor4_lat', 'cor6_cent', 'cor6_lat',
  'gal1', 'gal2_cent', 'gal2_lat', 'gal3_3v', 'gal4_2v', 'gal4_4v', 'gal6_3v',
  'win_abat', 'win_ob', 'win_proy', 'win_souf', 'door_abat', 'mamp_fija', 'door_glass',
  'door_slide', 'door_slide_conn', 'fachada_din', 'cort_roller', 'cort_shutter', 'cort_ondas', 'pleg', 'mosq', 'door_flot', 'win_lamas'];

let ok = 0, fail = 0;
for (const t of types) for (const id of ['card1', 'temp']) {
  try {
    const st = { type: t, categoria: ctx.getCategoriaByType(t), ancho: 1200, alto: 2100, orientacion: 'I', panos: 2, penetracionRiel: true, color_vidrio: 'natural', vidrio: 'templado', tirador: 'redondo', herraje_color: 'cromado', cerr_luna: true, cerr_piso: true };
    ctx.__render(id, st); ok++;
  } catch (e) { fail++; console.error(`  ${t} (${id}):`, e.message); }
}
// Vidrio de Ducha (constructor) con varios paneles
try {
  ctx.__render('facade', { type: 'ducha_facade', categoria: 'cerramiento', alto: 2000, paneles: [
    { tipo: 'fijo', ancho: 700, color_vidrio: 'natural', herraje_color: 'cromado', fijacion: 'moldura', moldura_color: 'negro' },
    { tipo: 'deslizante', ancho: 900, orientacion: 'I', color_vidrio: 'natural', herraje_color: 'cromado', tirador: 'redondo', cerr_luna: true, cerr_piso: true },
    { tipo: 'deslizante_conn', ancho: 900, orientacion: 'D', color_vidrio: 'natural', herraje_color: 'negro', tirador: '5', cerr_luna: true },
    { tipo: 'puerta', ancho: 700, orientacion: 'D', bisagras: 'bisagra', color_vidrio: 'natural', herraje_color: 'negro', tirador: '8', cerr_piso: true, moldura: 'blanco' },
  ] }); ok++;
} catch (e) { fail++; console.error('  ducha_facade:', e.message); }

// Vidrio de Ducha en esquina a 90° (lado A + lado B, con puerta/deslizante en cada lado)
for (const k of [1, 2, 3]) for (const giro of [1, 2, 3, 4]) {
  try { ctx.__render('facade', { type: 'ducha_facade', categoria: 'cerramiento', alto: 2000, esquinaAfter: k, esquinaGiro: giro, paneles: [
    { tipo: 'fijo', ancho: 700, color_vidrio: 'natural', herraje_color: 'cromado', fijacion: 'conectores' },
    { tipo: 'puerta', ancho: 700, orientacion: 'D', color_vidrio: 'natural', herraje_color: 'negro', tirador: '8' },
    { tipo: 'deslizante', ancho: 900, orientacion: 'I', color_vidrio: 'natural', herraje_color: 'cromado', tirador: 'redondo' },
    { tipo: 'fijo', ancho: 600, color_vidrio: 'natural', herraje_color: 'cromado', fijacion: 'moldura', moldura_color: 'negro' },
  ] }); ok++; }
  catch (e) { fail++; console.error('  ducha esquina k=' + k + ' giro=' + giro + ':', e.message); }
}
// Paño Fijo adosado (arriba/abajo): tipos con vista de planta (win_abat/win_ob/door_abat,
// donde la vista de planta se reubica al final) y uno sin ella (win_proy), en las 3
// combinaciones (solo arriba, solo abajo, ambos) para no repetir la regresión donde el paño
// de abajo quedaba pegado después de la vista de planta en vez de después de la ventana.
// Galandajes proporcionales: hueco + ancho de marco, tubos, por fuera / por dentro, vista de afuera / adentro
for (const t of ['gal1', 'gal2_lat', 'gal2_cent', 'gal3_3v', 'gal4_2v', 'gal4_4v', 'gal6_3v']) {
  for (const [inst, vista, tubo, o] of [['fuera', 'afuera', 'lat_sup45', 'D'], ['dentro', 'adentro', 'sup', 'I'], ['fuera', 'adentro', 'lat', 'I']]) {
    try { ctx.__render('card1', { type: t, categoria: 'galandaje', ancho: 3000, alto: 2400, anchoMarco: 4200, orientacion: o, gal_install: inst, gal_sheetrock: 'no', vista, gal_tubo: tubo, mosquitera: 'con', tipo_aluminio: 'E100', penetracionRiel: true, vidrio: 'templado', color_vidrio: 'natural' }); ok++; }
    catch (e) { fail++; console.error(`  galandaje ${t} ${inst}/${vista}/${tubo}:`, e.message); }
  }
}
// Abisagradas de 2 hojas: hoja principal (manija) izq/der × orientación
// Oscilobatiente 2 hojas SIN montante: 1 OB + 1 semi-fijo batiente (2026-10-21) — suelta I/D × lado OB × ancho dado/mitad, y celda de fachada
for (const o of ['I', 'D']) for (const hp of ['der', 'izq']) for (const sfa of [0, 500]) {
  try { ctx.__render('card1', { type: 'win_ob', categoria: 'ventana', ancho: 1400, alto: 1200, apertura: 'adentro_2sf', hoja_principal: hp, semifijo_ancho: sfa, orientacion: o, vista: 'adentro', vidrio: 'templado', espesor: '10mm' }); ok++; } catch (e) { fail++; console.error('  OB semifijo suelta', o, hp, sfa, e.message); }
}
for (const hp of ['der', 'izq']) {
  try { ctx.__render('card1', { type: 'fachada_grid', categoria: 'fachada_grid', cols: [{ w: 1400, rows: [{ h: 1200, celda: 'osci', alu: 'p40_ventana', apertura: 'adentro_2sf', hoja_principal: hp, semifijo_ancho: 500 }] }, { w: 900, rows: [{ h: 1200, celda: 'pf', alu: 'p40_ventana' }] }], verPlanta: true, tubos: {} }); ok++; } catch (e) { fail++; console.error('  OB semifijo fachada', hp, e.message); }
}
// Puerta abisagrada + SEMI-FIJO (2026-10-20): suelta (ancho dado y mitad, I/D, adentro/afuera) y celda de fachada (lado izq/der)
for (const o of ['I', 'D']) for (const ap of ['adentro_1', 'afuera_1']) for (const sfa of [0, 400]) {
  try { ctx.__render('card1', { type: 'door_abat', categoria: 'ventana', ancho: 1500, alto: 2200, apertura: ap, orientacion: o, semifijo: 'si', semifijo_ancho: sfa, vidrio: 'templado', espesor: '10mm' }); ok++; } catch (e) { fail++; console.error('  semifijo suelto', o, ap, sfa, e.message); }
}
for (const lado of ['izq', 'der']) {
  try { ctx.__render('card1', { type: 'fachada_grid', categoria: 'fachada_grid', cols: [{ w: 1500, rows: [{ h: 2200, celda: 'puerta', alu: 'p40_puerta', apertura: 'adentro_1', lado, semifijo: 'si', semifijo_ancho: 450 }] }, { w: 1000, rows: [{ h: 2200, celda: 'pf', alu: 'p40_ventana' }] }], verPlanta: true, tubos: {} }); ok++; } catch (e) { fail++; console.error('  semifijo fachada', lado, e.message); }
}
for (const t of ['door_abat', 'win_abat', 'win_ob']) for (const hp of ['izq', 'der']) for (const o of ['I', 'D']) {
  try { ctx.__render('card1', { type: t, categoria: 'ventana', ancho: 1600, alto: 2200, orientacion: o, apertura: 'adentro_2', hoja_principal: hp, vidrio: 'templado', color_vidrio: 'natural' }); ok++; }
  catch (e) { fail++; console.error(`  ${t} 2 hojas ppal ${hp}/${o}:`, e.message); }
}
// Puerta abisagrada con PANELES / travesaños / montante / tipologías (2026-12-05): cada tipología del catálogo en 1 hoja (I/D),
// 2 hojas y puerta + semi-fijo; layout personalizado (franja der. + chapa vertical + tubos + colores distintos); celda de fachada
// (lado izq/der, con tipología y con layout propio); resumen, partes y perfilería no deben lanzar.
{
  const tips = ctx.DOOR_TIPOLOGIAS; if (!Array.isArray(tips) || tips.length < 8) { fail++; console.error('  DOOR_TIPOLOGIAS incompleto'); }
  const dibuja = (nombre, st) => {
    try {
      const svg = ctx.__render('card1', st);
      if (!svg.includes('<svg')) throw new Error('sin svg');
      const L = ctx.doorLayout(st), celdas = L.cols.reduce((a, c) => a + c.filas.length, 0);
      if (celdas > 1 && !svg.includes('door-drag')) throw new Error('sin travesaños arrastrables');
      ok++;
    } catch (e) { fail++; console.error('  puerta paneles ' + nombre + ':', e.message); }
  };
  for (const t of tips) {
    const base = { type: 'door_abat', categoria: 'ventana', ancho: 1000, alto: 2200, vidrio: 'templado', espesor: '10mm', color_vidrio: 'natural', color_perfil: 'negro', tipologia: t.id, hoja_layout: JSON.parse(JSON.stringify(t.layout)), tirador: 'manija' };
    for (const o of ['I', 'D']) dibuja(`${t.id} 1 hoja ${o}`, { ...base, apertura: 'adentro_1', orientacion: o });
    dibuja(`${t.id} 2 hojas`, { ...base, ancho: 1800, apertura: 'afuera_2', hoja_principal: 'izq', orientacion: 'I' });
    dibuja(`${t.id} semi-fijo`, { ...base, ancho: 1500, apertura: 'adentro_1', semifijo: 'si', semifijo_ancho: 450, orientacion: 'D' });
    try { const r = ctx.doorResumen({ ...base, apertura: 'adentro_1' }); if (!Array.isArray(r)) throw new Error('resumen'); ok++; } catch (e) { fail++; console.error('  doorResumen ' + t.id + ':', e.message); }
  }
  const custom = { type: 'door_abat', categoria: 'ventana', ancho: 1100, alto: 2300, vidrio: 'laminado', espesor: '4+4', color_vidrio: 'negro', color_perfil: 'blanco', tirador: 'barra120', hoja_layout: { cols: [{ w: 0.7, filas: [{ h: 0.4, relleno: 'vidrio', color_vidrio: 'acido' }, { h: 0.3, relleno: 'chapa', dir: 'v' }, { h: 0.3, relleno: 'tubos2040' }] }, { w: 0.3, filas: [{ h: 1, relleno: 'alucobond' }] }] } };
  dibuja('personalizada I', { ...custom, apertura: 'adentro_1', orientacion: 'I' });
  dibuja('personalizada D semi-fijo', { ...custom, apertura: 'afuera_1', orientacion: 'D', semifijo: 'si' });
  dibuja('personalizada con paño adosado', { ...custom, apertura: 'adentro_1', orientacion: 'I', panoArriba: { alto: 400, fijacion: 'p40', vidrio: 'templado' } });
  try {
    const tp = ctx.doorTipologiaDe({ ...custom, tipologia: 'trav' }); if (tp.tip || tp.ajustada) throw new Error('modificada → ninguna tipología marcada');
    const tp2 = ctx.doorTipologiaDe({ ...custom, tipologia: 'v4_tint', hoja_layout: JSON.parse(JSON.stringify(tips.find(t => t.id === 'trav').layout)) }); if (!tp2.tip || tp2.tip.id !== 'trav') throw new Error('id viejo con layout de 2 travesaños → trav');
    const d3 = ctx.doorResumen({ ...custom, tipologia: 'trav', hoja_layout: { cols: [{ w: 1, filas: [{ h: 0.5, relleno: 'vidrio' }, { h: 0.5, relleno: 'vidrio' }] }] } }, 900, 2150); if (!d3.some(l => /Tipología: <b>1 travesaño horizontal · 2 paneles de vidrio<\/b>/.test(l)) || !d3.some(l => /medidas de vidrio por verificar/.test(l))) throw new Error('descripción real: ' + d3.join(' | '));
    const L = ctx.doorLayout(custom); if (Math.abs(L.cols[0].w + L.cols[1].w - 1) > 1e-9 || ctx.doorMontante(L) !== 'der') throw new Error('normalización / montante');
    const r = ctx.doorResumen(custom, 1100, 2300); if (!r.some(l => /Tipología: <b>franja der\. · 2 travesaños horizontales · 4 paneles de /.test(l)) || !r.some(l => /Montante vertical: franja der\. 30 %/.test(l)) || !r.some(l => /Travesaños: <b>2<\/b>/.test(l)) || !r.some(l => /barra vertical 120 cm/.test(l))) throw new Error('resumen: ' + r.join(' | '));
    // getPartesFabrica vive en el <script type="module"> (no lo cubre verify): se prueba doorPartesExtra, que es lo que consulta
    const dx = ctx.doorPartesExtra(custom); if (!dx || !dx.trav || !dx.paneles || !dx.tubos || !dx.vidrios || dx.louver) throw new Error('partes extra: ' + JSON.stringify(dx));
    const sinV = ctx.doorPartesExtra({ ...custom, hoja_layout: { cols: [{ w: 1, filas: [{ h: 1, relleno: 'alucobond' }] }] } }); if (!sinV || sinV.vidrios || !sinV.paneles || sinV.trav) throw new Error('partes sin vidrio: ' + JSON.stringify(sinV));
    if (ctx.doorPartesExtra({ type: 'door_abat', categoria: 'ventana' }) !== null) throw new Error('puerta vieja no debe tener partes extra');
    if (ctx.doorLayoutActivo({ type: 'door_abat' }) || ctx.doorLayoutActivo({ type: 'door_abat', hoja_layout: { cols: [{ w: 1, filas: [{ h: 1, relleno: 'vidrio' }] }] } })) throw new Error('vidrio corrido no debe activar el layout');
    const pf = ctx.perfElemento({ ...custom, apertura: 'afuera_2' }); if (!pf.perfiles.some(p => /Travesaños/.test(p.rol)) || !pf.perfiles.some(p => /Montante vertical/.test(p.rol)) || pf.vidrios.length !== 2 || !pf.accesorios.some(a => /Chapa machihembrada/.test(a.nombre))) throw new Error('perfilería: ' + JSON.stringify(pf.perfiles.map(p => p.rol)));
    // operaciones del editor
    const L2 = ctx.doorLayout({}); ctx.doorLayoutOp(L2, 'rows', 0, null, '4'); if (L2.cols[0].filas.length !== 4) throw new Error('rows (menú: valor en 5º arg)');
    ctx.doorLayoutOp(L2, 'montante', null, null, 'izq'); if (L2.cols.length !== 2 || ctx.doorMontante(L2) !== 'izq' || L2.cols[1].filas.length !== 4) throw new Error('montante izq');
    ctx.doorLayoutOp(L2, 'montante', null, 'der'); if (ctx.doorMontante(L2) !== 'der' || L2.cols[0].filas.length !== 4) throw new Error('montante der');
    ctx.doorLayoutOp(L2, 'phfr', 0, 0, 0.1); if (Math.abs(L2.cols[0].filas[0].h - 0.1) > 1e-9 || Math.abs(L2.cols[0].filas.reduce((a, f) => a + f.h, 0) - 1) > 1e-9) throw new Error('phfr');
    ctx.doorLayoutOp(L2, 'prelleno', 0, 1, 'chapa'); ctx.doorLayoutOp(L2, 'igualar'); if (!L2.cols[1].filas.every(f => f.relleno === 'vidrio')) throw new Error('igualar');
    ctx.doorLayoutOp(L2, 'montante', null, ''); if (L2.cols.length !== 1 || L2.cols[0].filas.length !== 4) throw new Error('sin montante');
    ok++;
  } catch (e) { fail++; console.error('  puerta paneles (lógica):', e.message); }
  // Fachada compuesta v2 (editor sobre el plano, 2026-12-10): helpers puros + capa táctil
  try {
    const base = () => ({ type: 'fachada_grid', categoria: 'fachada_grid', cols: [], tubos: {}, vidrio: 'templado', espesor: '10mm', color_vidrio: 'natural', color_perfil: 'negro', ancho: 1610, alto: 2000 });
    for (const [k] of ctx.GRID_PLANTILLAS) {
      const st = base(); ctx.gridPlantilla(st, k, 1610, 2000);
      const sumW = st.cols.reduce((a, c) => a + c.w, 0); if (sumW !== 1610) throw new Error('plantilla ' + k + ' ancho ' + sumW);
      if (ctx.gridBandAlto(st) !== 2000) throw new Error('plantilla ' + k + ' alto ' + ctx.gridBandAlto(st));
      const f = ctx.gridFraseObra(st); if (!/[Vv]ista de afuera/.test(f)) throw new Error('frase ' + k);
      for (const vista of ['afuera', 'adentro']) ctx.__render('card1', { ...st, vistaGrid: vista });
    }
    const st = base(); ctx.gridPlantilla(st, 'puerta_pf', 1610, 2000);
    if (!/paño fijo 510 × 2000, a la izquierda|paño fijo 510 × 2000 · puerta 1100 × 2000, abre hacia adentro, hacia la izquierda \(bisagras a la derecha\)/.test(ctx.gridFraseObra(st))) throw new Error('frase: ' + ctx.gridFraseObra(st));
    if (!ctx.gridDividirAncho(st, 1, 0, 400)) throw new Error('dividir ancho'); if (st.cols.length !== 3 || st.cols[1].w !== 400 || st.cols[2].w !== 700 || st.cols[2].rows[0].celda !== 'puerta' || !st.cols[1].rows[0]._nuevo) throw new Error('dividir ancho: ' + JSON.stringify(st.cols));
    if (!ctx.gridUnirCols(st, 1, 0)) throw new Error('unir cols'); if (st.cols.length !== 2 || st.cols[1].w !== 1100 || st.cols[1].rows[0].celda !== 'puerta') throw new Error('unir: ' + JSON.stringify(st.cols));
    if (!ctx.gridDividirAlto(st, 1, 0, 400)) throw new Error('dividir alto'); if (st.cols[1].rows.length !== 2 || st.cols[1].rows[0].h !== 400 || st.cols[1].rows[1].celda !== 'puerta' || st.cols[1].rows[1].h !== 1600) throw new Error('dividir alto: ' + JSON.stringify(st.cols[1]));
    if (!ctx.gridMedidaRow(st, 1, 0, 300) || st.cols[1].rows[0].h !== 300 || st.cols[1].rows[1].h !== 1700) throw new Error('medida fila');
    if (!ctx.gridMedidaCol(st, 0, 600) || st.cols[0].w !== 600 || st.cols[1].w !== 1010) throw new Error('medida col');
    if (!ctx.gridUnirFilas(st, 1, 0) || st.cols[1].rows.length !== 1 || st.cols[1].rows[0].celda !== 'puerta' || st.cols[1].rows[0].h !== 2000) throw new Error('unir filas: ' + JSON.stringify(st.cols[1]));
    // puerta con louver arriba (span): dividir la puerta a lo ancho y a lo alto mantiene el módulo de arriba
    const s2 = base(); ctx.gridPlantilla(s2, 'puerta_louver', 2000, 2400);
    if (!ctx.gridDividirAncho(s2, 1, 1, 500)) throw new Error('dividir ancho bajo span'); if (s2.cols.length !== 3 || s2.cols[0].rows[0].span !== 3 || s2.cols[2].rows[0].celda !== 'fus' || s2.cols[2].rows[0].de !== 0 || s2.cols[2].rows[1].celda !== 'puerta') throw new Error('span: ' + JSON.stringify(s2.cols));
    if (!ctx.gridDividirAlto(s2, 2, 1, 600)) throw new Error('dividir alto bajo span'); if (s2.cols[2].rows.length !== 3) throw new Error('alto bajo span');
    if (ctx.gridDividirAlto(s2, 0, 0, 100) !== false && s2.cols[0].rows[0].span !== 3) throw new Error('span arriba');
    ctx.__render('card1', { ...s2 }); ctx.__render('card1', { ...s2, vistaGrid: 'adentro' });
    ctx.gridSetHueco(s2, 3000, 3000); if (s2.cols.reduce((a, c) => a + c.w, 0) !== 3000 || ctx.gridBandAlto(s2) !== 3000) throw new Error('hueco: ' + JSON.stringify(s2.cols));
    ctx.fedTestOn('card1'); const svgH = ctx.__render('card1', { ...st }); ctx.fedTestOn(null);
    const nCell = (svgH.match(/data-k="cell"/g) || []).length, nV = (svgH.match(/data-k="vdiv"/g) || []).length;
    if (!/fed-hits/.test(svgH) || nCell !== 2 || nV !== 1 || !/data-k="total"/.test(svgH)) throw new Error('capa táctil: ' + nCell + ' celdas, ' + nV + ' divisiones');
    if (/fed-hits/.test(ctx.__render('card1', { ...st }))) throw new Error('capa táctil fuera de edición');
    // color de la chapa independiente del perfil (celda de fachada y panel de puerta): el hex del color elegido aparece aunque el perfil sea blanco
    const sc = base(); sc.color_perfil = 'blanco'; sc.cols = [{ w: 900, rows: [{ h: 2000, celda: 'chapa', dir: 'v', color_chapa: 'negro', alu: '' }] }, { w: 1000, rows: [{ h: 2000, celda: 'puerta', alu: 'p40_puerta', apertura: 'adentro_1', lado: 'izq', hoja_layout: { cols: [{ w: 1, filas: [{ h: 0.5, relleno: 'vidrio' }, { h: 0.5, relleno: 'chapa', dir: 'h', color_chapa: 'madera' }] }] } }] }];
    const svgC = ctx.__render('card1', sc); if (!/#1a1a1a/.test(svgC) || !/#6b4a2b/.test(svgC)) throw new Error('color de chapa no se pinta');
    if (!/lamas verticales, color negro mate/.test(ctx.gridFraseObra(sc))) throw new Error('frase color chapa: ' + ctx.gridFraseObra(sc));
    const svgD = ctx.__render('card1', { type: 'door_abat', categoria: 'ventana', ancho: 1000, alto: 2100, color_perfil: 'blanco', vidrio: 'templado', espesor: '10mm', color_vidrio: 'natural', apertura: 'adentro_1', hoja_layout: { cols: [{ w: 1, filas: [{ h: 1, relleno: 'chapa', dir: 'h', color_chapa: 'negro' }] }] } }); if (!/#1a1a1a/.test(svgD)) throw new Error('color de chapa en puerta suelta');
    ok++; console.log('FACHADA V2 OK');
  } catch (e) { fail++; console.error('  fachada v2', e.message); }
  // Muro cortina (2026-12-15): reparto por listas, fusión de un rectángulo de módulos, separar, elemento con medida propia
  try {
    const st = { type: 'fachada_grid', categoria: 'fachada_grid', vidrio: 'templado', espesor: '10mm', color_vidrio: 'natural', color_perfil: 'negro', cols: [], tubos: {}, muro: { w: 3150, h: 5138, nc: 4, nr: 4 } };
    ctx.mcAsegurar(st); if (st.cols.length !== 4 || st.cols[0].rows.length !== 4 || !ctx.esMuroCortinaSt(st)) throw new Error('mcAsegurar');
    if (!ctx.mcAplicarReparto(st, [780, 780, 795, 795], [1040, 1366, 1366, 1366])) throw new Error('reparto');
    const rep = ctx.mcReparto(st); if (rep.cols.join() !== '780,780,795,795' || rep.rows.join() !== '1040,1366,1366,1366' || st.muro.w !== 3150 || ctx.gridBandAlto(st) !== 5138) throw new Error('reparto leído: ' + JSON.stringify(rep));
    // corredera sobre 2 columnas × 1 fila (abajo), muro sobre 2 columnas × 3 filas
    st.cols[0].rows[3].celda = 'cor2'; st.cols[0].rows[3].alu = 'P92';
    let err = ctx.mcFusionar(st, 0, 3, 1, 3); if (err) throw new Error('fusión h: ' + err);
    if (st.cols[0].rows[3].span !== 2 || st.cols[0].rows[3].celda !== 'cor2' || st.cols[1].rows[3].celda !== 'fus') throw new Error('fusión h resultado');
    err = ctx.mcFusionar(st, 2, 1, 3, 3); if (err) throw new Error('fusión rect: ' + err);
    const m = st.cols[2].rows[1]; if (m.span !== 2 || m._rb !== 3 || m.h !== 4098 || st.cols[2].rows.length !== 2 || st.cols[3].rows.length !== 2 || st.cols[3].rows[1].celda !== 'fus') throw new Error('fusión rect resultado: ' + JSON.stringify(st.cols[2].rows));
    m.celda = 'vacio';
    if (!ctx.mcFusionar(st, 0, 0, 2, 1)) throw new Error('debía rechazar un rectángulo que cruza una fusión');
    // mismo número de filas/columnas → solo medidas; las fusiones se conservan
    ctx.mcAplicarReparto(st, [800, 800, 800, 800], [1000, 1400, 1400, 1400]); if (st.cols[2].rows[1].h !== 4200 || st.cols[2].rows[1].span !== 2 || st.cols[0].rows[3].span !== 2) throw new Error('reparto conserva fusiones: ' + JSON.stringify(st.cols[2].rows));
    // elemento con medida propia: se dibuja y el resumen de m² lo descuenta
    st.cols[0].rows[3].elW = 1200; st.cols[0].rows[3].elH = 1100;
    const svg = ctx.__render('card1', st); if (!/<svg/.test(svg)) throw new Error('render muro cortina');
    ctx.fedTestOn('card1'); const svgH = ctx.__render('card1', st); ctx.fedTestOn(null); if ((svgH.match(/data-k="cell"/g) || []).length !== 10) throw new Error('capa táctil muro cortina (los huecos fus no llevan rect)');
    const mm = ctx.muroM2Real(st); if (Math.round(mm.otros) !== 1200 * 1100 || mm.nMc !== 3 + 3 + 1 + 1 || Math.round(mm.resto) !== 1600 * 1400 - 1200 * 1100) throw new Error('m² con elemento propio: ' + JSON.stringify({ otros: mm.otros, nMc: mm.nMc }));
    // separar: vuelve a los módulos del reparto base
    ctx.mcSeparar(st, 2, 1); if (st.cols[2].rows.length !== 4 || st.cols[3].rows.length !== 4 || st.cols[2].rows.some(r => r.celda !== 'mc')) throw new Error('separar: ' + JSON.stringify(st.cols[2].rows));
    // cambiar el número de módulos → grilla nueva, el elemento simple se conserva por posición
    st.cols[1].rows[0].celda = 'ventana'; ctx.mcAplicarReparto(st, [1000, 1000, 1000], [1200, 1200]); if (st.cols.length !== 3 || st.cols[1].rows[0].celda !== 'ventana' || st.cols[0].rows[1].celda !== 'mc') throw new Error('reparto con otro número');
    // perfilería del muro cortina (Dylan 2026-12-15): montantes continuos, travesaños entre montantes, barras de 6.40 con tapa y embellecedor
    const mk = (nc, nr, w, h) => ({ type: 'fachada_grid', categoria: 'fachada_grid', cantidad: 1, muro: { w: w * nc, h: h * nr, nc, nr, cols: Array(nc).fill(w), rows: Array(nr).fill(h), perfV: '6', perfH: '4' }, cols: Array.from({ length: nc }, () => ({ w, rows: Array.from({ length: nr }, () => ({ celda: 'mc', h, alu: '' })) })) });
    let mp = ctx.muroPerfiles(mk(4, 3, 1000, 1000)); if (mp.vert.n !== 5 || mp.vert.barras !== 3 || mp.hor.n !== 10 || !/2 × 4000/.test(mp.hor.largos) || mp.hor.barras !== 3 || mp.barras !== 6 || mp.tapas !== 6) throw new Error('muro 4×3 (suelo y plafón enteros): ' + JSON.stringify([mp.vert, mp.hor]));
    const stF = mk(4, 3, 1000, 1000); if (ctx.mcFusionar(stF, 1, 0, 2, 1)) throw new Error('fusión 2×2'); mp = ctx.muroPerfiles(stF); if (mp.vert.n !== 5 || mp.vert.ml !== 13 || mp.hor.n !== 8 || !/2 × 4000/.test(mp.hor.largos) || mp.hor.ml !== 14) throw new Error('muro con módulo 2×2: ' + JSON.stringify([mp.vert, mp.hor]));
    const stV = mk(3, 2, 1200, 1500); stV.cols[2].rows[1].celda = 'vacio'; mp = ctx.muroPerfiles(stV); if (mp.vert.n !== 4 || mp.vert.ml !== 10.5 || mp.hor.n !== 5 || !/1 × 3600/.test(mp.hor.largos) || !/1 × 2400/.test(mp.hor.largos)) throw new Error('muro con tapado: ' + JSON.stringify([mp.vert, mp.hor]));
    mp = ctx.muroPerfiles(mk(2, 1, 1500, 7000)); if (mp.vert.empalmes !== 3 || mp.vert.barras !== 4) throw new Error('empalmes: ' + JSON.stringify(mp.vert));
    // mismo perfil en los dos sentidos → barras compartidas; filas reales mandan sobre un reparto guardado viejo (caso LOCAL TERRENAS)
    const stT = { type: 'fachada_grid', categoria: 'fachada_grid', cantidad: 1, muro: { nr: 2, nc: 5, perfV: '4', perfH: '4', w: 12240, h: 2750, cols: [2160, 2200, 3580, 2200, 2100], rows: [1375, 1375] }, cols: [[2160, 'mc'], [2200, 'mc'], [3580, 'x'], [2200, 'mc'], [2100, 'mc']].map(([w, k]) => ({ w, rows: k === 'x' ? [{ celda: 'alucobond', h: 1100 }, { celda: 'vacio', h: 2900 }] : [{ celda: 'mc', h: 1700 }, { celda: 'mc', h: 2300 }] })) };
    mp = ctx.muroPerfiles(stT); if (!mp.compartidas || mp.vert.n !== 6 || mp.vert.ml !== 24 || mp.hor.n !== 8 || !/1 × 12240/.test(mp.hor.largos) || Math.round(mp.hor.ml * 100) !== 3314 || mp.barras !== 11) throw new Error('LOCAL TERRENAS: ' + JSON.stringify([mp.vert, mp.hor, mp.barras]));
    if (ctx.mcReparto(stT).rows.join() !== '1700,2300') throw new Error('mcReparto debe usar las filas reales: ' + ctx.mcReparto(stT).rows.join());
    const pfm = ctx.perfFachadaGrid(stF); if (pfm.perfiles.length !== 6 || pfm.vidrios.length !== 9 || pfm.perfiles.some(p => !/Muro cortina/.test(p.serie))) throw new Error('perfilería del muro: ' + pfm.perfiles.length + '/' + pfm.vidrios.length);
    if (ctx.muroPerfiles({ type: 'fachada_grid', cols: [{ w: 1000, rows: [{ h: 1000, celda: 'pf' }] }] }) !== null) throw new Error('fachada sin mc no calcula perfil de muro');
    ok++; console.log('MURO CORTINA OK');
  } catch (e) { fail++; console.error('  muro cortina', e.message); }
  // Agregar una hoja a un proyecto existente (2026-12-15): ids nuevos, orden al final, casa del destino, cabecera sin pisar
  try {
    const dest = { header: { cliente: 'C', obra: 'O', ubicacion: '', unidades: ['C1', 'C2'], unidadActiva: 'C1' }, itemId: 7, order: ['3', '7'], cardsState: { 3: { type: 'cor2', casa: 'C1' }, 7: { type: 'win_ob', casa: 'C2' } }, inputsData: { 3: { ref: 'PV1' }, 7: { ref: 'V1' } } };
    const hoja = { header: { cliente: 'x', obra: 'y', ubicacion: 'Calle 1', notas: 'nota' }, itemId: 2, order: ['2', '1'], cardsState: { 1: { type: 'door_abat', casa: 'Z', copiaDe: 'C1', tanda: 1 }, 2: { type: 'fachada_grid', cols: [] } }, inputsData: { 1: { ref: 'P1' }, 2: { ref: 'F1' } } };
    const r = ctx.mezclarHojaEnProyecto(dest, hoja, 'C2');
    if (r.nuevos.join() !== '8,9' || r.dest.order.join() !== '3,7,8,9' || r.dest.itemId !== 9) throw new Error('ids: ' + JSON.stringify(r.nuevos) + ' ' + r.dest.order.join());
    if (r.dest.cardsState[8].type !== 'fachada_grid' || r.dest.cardsState[9].type !== 'door_abat' || r.dest.inputsData[9].ref !== 'P1') throw new Error('orden de la hoja (F1 antes que P1)');
    if (r.dest.cardsState[9].casa !== 'C2' || r.dest.cardsState[9].copiaDe || r.dest.cardsState[9].tanda !== undefined || r.dest.header.unidadActiva !== 'C2') throw new Error('casa / marcas: ' + JSON.stringify(r.dest.cardsState[9]));
    if (r.dest.header.cliente !== 'C' || r.dest.header.obra !== 'O' || r.dest.header.ubicacion !== 'Calle 1' || r.dest.header.notas !== 'nota') throw new Error('cabecera: ' + JSON.stringify(r.dest.header));
    if (dest.order.length !== 2 || hoja.cardsState[1].copiaDe !== 'C1') throw new Error('no debe tocar los objetos de entrada');
    const r2 = ctx.mezclarHojaEnProyecto({ header: {}, cardsState: {}, inputsData: {} }, hoja); if (r2.nuevos.join() !== '1,2' || r2.dest.cardsState[2].casa !== undefined) throw new Error('destino vacío / sin casas');
    // 2026-12-21: una tarjeta que ya está IGUAL en el destino (misma id y estado, salvo el candado) no se duplica; `tarjetasContenidas` la reconoce.
    const d3 = { header: {}, itemId: 2, order: ['1', '2'], cardsState: { 1: { type: 'cor2', ancho: 1000, locked: true }, 2: { type: 'win_ob', ancho: 600 } }, inputsData: {} };
    const h3 = { header: {}, itemId: 3, order: ['1', '2', '3'], cardsState: { 1: { type: 'cor2', ancho: 1000 }, 2: { type: 'win_ob', ancho: 650 }, 3: { type: 'door_abat', ancho: 900 } }, inputsData: {} };
    const r3 = ctx.mezclarHojaEnProyecto(d3, h3);
    if (r3.repetidos.join() !== '1' || r3.nuevos.join() !== '3,4' || Object.keys(r3.dest.cardsState).length !== 4) throw new Error('repetidos: ' + JSON.stringify(r3));
    const c3 = ctx.tarjetasContenidas(h3.cardsState, d3.cardsState); if (c3.total !== 3 || c3.iguales !== 1 || c3.todas) throw new Error('contenidas parcial: ' + JSON.stringify(c3));
    const c4 = ctx.tarjetasContenidas({ 1: { type: 'cor2', ancho: 1000 } }, d3.cardsState); if (!c4.todas) throw new Error('contenidas total');
    if (ctx.tarjetasContenidas({}, d3.cardsState).todas) throw new Error('vacía no es contenida');
    // misma tarjeta pero con referencia / ubicación / notas distintas → NO es copia
    if (ctx.tarjetasContenidas({ 1: { type: 'cor2', ancho: 1000 } }, d3.cardsState, { 1: { ref: 'PV9' } }, { 1: { ref: 'PV1' } }).todas) throw new Error('ref distinta debe contar como distinta');
    if (!ctx.tarjetasContenidas({ 1: { type: 'cor2', ancho: 1000 } }, d3.cardsState, { 1: { ref: 'PV1', notes: '' } }, { 1: { ref: ' PV1 ' } }).todas) throw new Error('ref igual (espacios) debe contar como igual');
    const r4 = ctx.mezclarHojaEnProyecto({ ...d3, inputsData: { 1: { ref: 'A' } } }, { ...h3, inputsData: { 1: { ref: 'B' } } });
    if (r4.repetidos.length !== 0 || r4.nuevos.length !== 3) throw new Error('mezclar con ref distinta: ' + JSON.stringify(r4.repetidos));
    ok++; console.log('AGREGAR HOJA OK');
  } catch (e) { fail++; console.error('  agregar hoja', e.message); }
  for (const lado of ['izq', 'der']) for (const vista of ['afuera', 'adentro']) {
    try {
    const pfLay = { cols: [{ w: 1, filas: [{ h: 0.6, relleno: 'vidrio' }, { h: 0.4, relleno: 'chapa', dir: 'h' }] }] };
    const pf = { type: 'fachada_din', categoria: 'fachada', ancho: 1800, alto: 2200, panos: 2, union: 'T', fijacion: 'p40', vidrio: 'templado', espesor: '10mm', color_vidrio: 'natural', color_perfil: 'blanco', hoja_layout: pfLay };
    for (const o of ['I', 'D']) { const svg = ctx.__render('card1', { ...o === 'D' ? { orientacion: 'D' } : {}, ...pf }); if (!/door-drag/.test(svg)) throw new Error('sin paneles en el paño fijo suelto'); }
    const r = ctx.doorResumen(pf); if (!r.some(l => /Tipología: <b>1 travesaño horizontal · 2 paneles de vidrio y chapa machihembrada<\/b>/.test(l)) || !r.some(l => /^Paño: .*mismo reparto en los 2 paños/.test(l)) || !r.some(l => /900 × 1320 mm/.test(l))) throw new Error('resumen PF: ' + r.join(' | '));
    const svgF = ctx.__render('card1', { type: 'fachada_grid', categoria: 'fachada_grid', vistaGrid: vista, color_vidrio: 'natural', cols: [{ w: 1800, rows: [{ h: 2200, celda: 'pf', alu: 'P40 ventana', panos: 2, hoja_layout: pfLay }] }, { w: 1000, rows: [{ h: 2200, celda: 'puerta', alu: 'P40 puerta', apertura: 'adentro_1', lado, hoja_layout: pfLay }] }], verPlanta: true, tubos: {} });
    if (!/<line/.test(svgF)) throw new Error('fachada pf con paneles'); ok++;
  } catch (e) { fail++; console.error('  paño fijo con paneles', lado, vista, e.message); }
  try { const svg = ctx.__render('card1', { type: 'fachada_grid', categoria: 'fachada_grid', vistaGrid: vista, color_vidrio: 'natural', color_perfil: 'negro', cols: [{ w: 900, rows: [{ h: 2200, celda: 'chapa', dir: 'v' }] }, { w: 1200, rows: [{ h: 1400, celda: 'pf', alu: 'P40 ventana' }, { h: 800, celda: 'alucobond' }] }, { w: 1000, rows: [{ h: 2200, celda: 'puerta', alu: 'P40 puerta', apertura: 'adentro_1', lado }] }], fajaArriba: { h: 400, celda: 'chapa', dir: 'h' }, verPlanta: true, tubos: {} }); if (!/<line/.test(svg)) throw new Error('sin lamas'); ok++; } catch (e) { fail++; console.error('  fachada chapa/alucobond', lado, vista, e.message); }
  try { ctx.__render('card1', { type: 'fachada_grid', categoria: 'fachada_grid', vistaGrid: vista, color_vidrio: 'natural', cols: [{ w: 1000, rows: [{ h: 2200, celda: 'puerta', alu: 'P40 puerta', apertura: 'adentro_1', lado, tipologia: 'franja_acido', hoja_layout: JSON.parse(JSON.stringify(tips.find(t => t.id === 'franja').layout)), tirador: 'manija' }] }, { w: 1500, rows: [{ h: 2200, celda: 'puerta', alu: 'P40 puerta', apertura: 'adentro_1', lado, semifijo: 'si', semifijo_ancho: 450, hoja_layout: custom.hoja_layout, tirador: 'barra60' }] }, { w: 1800, rows: [{ h: 2200, celda: 'puerta', alu: 'P40 puerta', apertura: 'afuera_2', hoja_principal: 'izq', hoja_layout: tips.find(t => t.id === 'alu_trav').layout, tirador: 'redondo' }] }], verPlanta: true, tubos: {} }); ok++; } catch (e) { fail++; console.error('  puerta paneles fachada', lado, vista, e.message); }
  }
}
// Cortina Ondas Perfectas: blackout / visillo / doble × lateral / central × izq / der × mecanismo
for (const ot of ['blackout', 'visillo', 'doble']) for (const ap of ['central', 'izq', 'der', 'lateral']) for (const [ml, mec] of [['izq', 'motor'], ['der', 'motor'], ['izq', 'manual']]) {
  try { ctx.__render('card1', { type: 'cort_ondas', categoria: 'cortina', ancho: 3000, alto: 2600, orientacion: 'D', ondas_tipo: ot, ondas_apertura: ap, mecanismo: mec, motor_lado: ml, color_cortina: 'taupe', color_visillo: 'crudo', ondas_riel: 'pared' }); ok++; }
  catch (e) { fail++; console.error(`  ondas ${ot} ${ap} ${ml}/${mec}:`, e.message); }
}
// Puerta flotante (kit botella) en la Fachada Compuesta: 1 hoja izq/der adentro/afuera, 2 hojas, con tirador y cerradura
try { ctx.__render('card1', { type: 'fachada_grid', categoria: 'fachada_grid', vidrio: 'templado', espesor: '10mm', color_vidrio: 'natural', herraje_color: 'negro', verPlanta: true, cols: [{ w: 900, rows: [{ h: 2200, celda: 'pflot', apertura: 'adentro_1', lado: 'izq', tirador: '8', cerr_vidrio: 'luna' }] }, { w: 900, rows: [{ h: 2200, celda: 'pflot', apertura: 'afuera_1', lado: 'der', tirador: 'redondo', cerr_luna: 'si', cerr_piso: 'si' }] }, { w: 1800, rows: [{ h: 2200, celda: 'pflot', apertura: 'adentro_2', tirador: '12', cerr_digital: 'si', cerr_piso: 'si' }] }, { w: 1000, rows: [{ h: 2200, celda: 'pf', marco_abierto: 'izq' }] }, { w: 1000, rows: [{ h: 1000, celda: 'pf', marco_abierto: 'abajo', panos: 2 }, { h: 1200, celda: 'pf', marco_abierto: 'arriba', panos: 2, union: 'tope' }] }], fajaArriba: { h: 400, celda: 'pf' } }); ok++; }
catch (e) { fail++; console.error('  pflot fachada:', e.message); }
// Caso real (foto 2026-09-30): puerta flotante + PF con marco abierto + esquina, tubos entre columnas (integrado y suma): sin tubo en la junta vidrio/vidrio
for (const modo of ['integrado', 'suma']) {
  try { ctx.__render('card1', { type: 'fachada_grid', categoria: 'fachada_grid', vidrio: 'templado', espesor: '10mm', color_vidrio: 'natural', herraje_color: 'negro', verPlanta: true, esquinaLado: 'der', esquinaCols: 1, tubos: { entre: true, entreModo: modo, sup: true, medida: '100 x 45', incluidos: true }, cols: [{ w: 1030, rows: [{ h: 2295, celda: 'pflot', apertura: 'adentro_1', lado: 'izq', cerr_luna: 'si', cerr_piso: 'si' }] }, { w: 700, rows: [{ h: 2295, celda: 'pf', marco_abierto: 'izq' }] }, { w: 1575, rows: [{ h: 2505, celda: 'pf' }] }] }); ok++; }
  catch (e) { fail++; console.error('  pflot + junta vidrio ' + modo + ':', e.message); }
}
// Foto 2026-09-30: puerta flotante + columna PF (marco 3 lados) sobre muro vacío → el perfil no rodea el muro
try { ctx.__render('card1', { type: 'fachada_grid', categoria: 'fachada_grid', vidrio: 'templado', color_vidrio: 'natural', verPlanta: true, cols: [{ w: 870, rows: [{ h: 2525, celda: 'pflot', apertura: 'adentro_1', lado: 'izq', tirador: '12' }] }, { w: 1770, rows: [{ h: 1375, celda: 'pf', marco_abierto: 'izq', alu: 'p40_ventana' }, { h: 1150, celda: 'vacio' }] }] }); ok++; }
catch (e) { fail++; console.error('  pflot + pf sobre vacio:', e.message); }
// Puerta de ducha: siempre bisagras pared/vidrio aunque el panel guardado diga botella
try { ctx.__render('facade', { type: 'ducha_facade', categoria: 'cerramiento', alto: 2000, paneles: [{ tipo: 'fijo', ancho: 700, color_vidrio: 'natural', herraje_color: 'cromado', fijacion: 'conectores' }, { tipo: 'puerta', ancho: 700, orientacion: 'D', bisagras: 'botella', color_vidrio: 'natural', herraje_color: 'negro', tirador: '8' }] }); ok++; }
catch (e) { fail++; console.error('  ducha puerta bisagras:', e.message); }
// Mosquiteras: 4 tipos × 1/2 hojas × izq/der, más una sin medidas (caja completa)
for (const t of ['tela', 'fija', 'corredera', 'deslizante']) for (const h of [1, 2]) for (const o of ['I', 'D']) {
  try { ctx.__render('card1', { type: 'mosq', categoria: 'mosquitera', ancho: h === 2 ? 1800 : 900, alto: 1400, orientacion: o, mosq_tipo: t, mosq_hojas: h, mosq_tela: t === 'deslizante' ? 'plisada' : 'fibra', mosq_tela_color: 'negro', mosq_fijacion: t === 'tela' ? 'iman' : 'clips', tipo_aluminio: 'E70', color_perfil: 'negro' }); ok++; }
  catch (e) { fail++; console.error(`  mosquitera ${t} ${h}h/${o}:`, e.message); }
}
try { ctx.__render('card1', { type: 'mosq', categoria: 'mosquitera', ancho: 0, alto: 0 }); ok++; } catch (e) { fail++; console.error('  mosquitera sin medidas:', e.message); }
// Ventana Security Lamas (2026-10-15): lama 4"/3" × estándar / a medida ancha (3 secciones) × vidrios × marco, con/sin mosquitera
for (const pulg of ['4', '3']) for (const [a, h] of [[610, 552], [914, 1467], [2080, 880], [1750, 850]]) for (const v of ['esmerilado', 'evergreen', 'negro']) {
  try { ctx.__render('card1', { type: 'win_lamas', categoria: 'lamas', ancho: a, alto: h, lama_pulg: pulg, lama_vidrio: v, color_perfil: v === 'negro' ? 'negro' : 'blanco', mosquitera: a > 1000 ? 'con' : '' }); ok++; }
  catch (e) { fail++; console.error(`  lamas ${pulg}" ${a}x${h} ${v}:`, e.message); }
}
// Muro de cortina (2026-10-17): 5 × 4 módulos iguales con una puerta y una corredera cambiadas
try {
  const ws = Array.from({ length: 5 }, () => 1200), hs = Array.from({ length: 4 }, () => 800);
  const cols = ws.map(w => ({ w, rows: hs.map(h => ({ h, celda: 'pf', alu: 'p40_ventana' })) }));
  cols[2].rows[3] = { h: 800, celda: 'puerta', alu: 'p40_puerta', apertura: 'afuera_1', lado: 'der' };
  cols[0].rows[1] = { h: 800, celda: 'cor2', alu: 'P92', cor_interior: 'I' };
  ctx.__render('card1', { type: 'fachada_grid', categoria: 'fachada_grid', cols, muro: { w: 6000, h: 3200, nc: 5, nr: 4 }, vidrio: 'templado', verPlanta: true, tubos: { entre: true, entreH: true, entreModo: 'integrado', medida: '100 x 45', incluidos: true } }); ok++;
  // módulos 'mc' + fusión a lo ancho (corredera de 2 módulos, span) y a lo alto (puerta de 2 filas), con tubos en modo suma
  const mc = ws.map(w => ({ w, rows: hs.map(h => ({ h, celda: 'mc', alu: '' })) }));
  mc[1].rows[2] = { h: 800, celda: 'cor2', alu: 'P92', cor_interior: 'I', span: 2 }; mc[2].rows[2] = { celda: 'fus', h: 800, de: 1 };
  mc[4].rows.splice(2, 2, { h: 1600, celda: 'puerta', alu: 'p40_puerta', apertura: 'adentro_1', lado: 'izq' });
  ctx.__render('card1', { type: 'fachada_grid', categoria: 'fachada_grid', cols: mc, muro: { w: 6000, h: 3200, nc: 5, nr: 4, perfV: '6', perfH: '4' }, vidrio: 'templado', verPlanta: true, tubos: { entre: true, entreH: true, entreModo: 'suma', entreHModo: 'suma', medida: '100 x 45', incluidos: true } }); ok++;
  ctx.__render('card1', { type: 'fachada_grid', categoria: 'fachada_grid', cols: mc, muro: { w: 6000, h: 3200, nc: 5, nr: 4 }, verPlanta: true, fajaArriba: { h: 400, celda: 'proy', alu: 'p40_ventana' }, tubos: { entre: true, entreModo: 'integrado' } }); ok++;
} catch (e) { fail++; console.error('  muro de cortina 5x4:', e.message); }
try { ctx.__render('card1', { type: 'win_lamas', categoria: 'lamas', ancho: 1735, alto: 1150, lama_secciones: 3 }); ok++; } catch (e) { fail++; console.error('  lamas 3 secciones:', e.message); }
try { ctx.__render('card1', { type: 'win_lamas', categoria: 'lamas', ancho: 1735, alto: 1150, lama_secciones: 1 }); ok++; } catch (e) { fail++; console.error('  lamas 1 seccion:', e.message); }
try { ctx.__render('card1', { type: 'win_lamas', categoria: 'lamas', ancho: 0, alto: 0 }); ok++; } catch (e) { fail++; console.error('  lamas sin medidas:', e.message); }
// Plegables (acordeón): los 6 esquemas del fabricante × pliega izq/der × hacia afuera/adentro, con y sin
// paño adosado (faja de louvers arriba, como el plano V2 del usuario) y como celda de Fachada Compuesta.
for (const esq of ['330', '431', '550', '633', '651', '660', '761', '770', '844', '871', '880', '981', '990', '1055']) {
  for (const [o, ap, vista] of [['I', 'afuera', 'afuera'], ['D', 'adentro', 'adentro'], ['D', 'afuera', 'adentro']]) {
    try { ctx.__render('card1', { type: 'pleg', categoria: 'plegable', ancho: 4780, alto: 2500, orientacion: o, pleg_esquema: esq, pleg_apertura: ap, vista, tipo_aluminio: 'E63', vidrio: 'templado', espesor: '10mm', color_vidrio: 'natural', cerradura: 'llave', cierre: 'multipunto', panoArriba: esq === '550' ? { alto: 400, vidrio: 'louvers', fijacion: 'p40', color_perfil: 'negro' } : null }); ok++; }
    catch (e) { fail++; console.error(`  plegable ${esq} ${o}/${ap}/${vista}:`, e.message); }
  }
}
try {
  const st = { type: 'pleg', categoria: 'plegable', ancho: 4780, alto: 2500, pleg_esquema: '550', tipo_aluminio: 'E63' };
  const hoja = ctx.plegHojaMm(st), probs = ctx.plegProblemas(st);
  if (hoja !== 956 || probs.length !== 1) throw new Error(`hoja=${hoja} problemas=${probs.length} (esperado 956 mm y 1 aviso por > 850)`);
  const st2 = { ...st, pleg_esquema: '633' };
  if (ctx.plegProblemas(st2).length !== 0) throw new Error('633 (797 mm por hoja) no debería avisar');
  ok++;
} catch (e) { fail++; console.error('  plegable regla hoja máx:', e.message); }
try { ctx.__render('card1', { type: 'fachada_grid', categoria: 'fachada_grid', vidrio: 'templado', espesor: '10mm', color_vidrio: 'natural', verPlanta: true, cols: [{ w: 3000, rows: [{ h: 2500, celda: 'pleg', alu: 'E63', pleg_esquema: '431', lado: 'der', pleg_apertura: 'adentro' }] }, { w: 1000, rows: [{ h: 2500, celda: 'pf' }] }, { w: 1400, rows: [{ h: 1500, celda: 'osci', apertura: 'adentro_2', hoja_principal: 'izq' }] }, { w: 3000, rows: [{ h: 2500, celda: 'cor4_cent', alu: 'P92' }] }], fajaArriba: { h: 400, celda: 'louvers' } }); ok++; }
catch (e) { fail++; console.error('  plegable fachada:', e.message); }
// Fachada de esquina: giro hacia afuera y ángulos distintos de 90°, ala izquierda y derecha
for (const lado of ['izq', 'der']) for (const [giro, ang] of [['adentro', 90], ['afuera', 90], ['adentro', 135], ['afuera', 120]]) {
  try { ctx.__render('card1', { type: 'fachada_grid', categoria: 'fachada_grid', vidrio: 'templado', color_vidrio: 'natural', verPlanta: true, esquinaLado: lado, esquinaCols: 1, esquinaGiro: giro, esquinaAngulo: ang, cols: [{ w: 1200, rows: [{ h: 2400, celda: 'cor2', alu: 'P92', cor_interior: 'I' }] }, { w: 2400, rows: [{ h: 2400, celda: 'cor3', alu: 'P92', cor_interior: 'D' }] }, { w: 900, rows: [{ h: 2400, celda: 'puerta', alu: 'p40_puerta', apertura: 'adentro_1' }] }] }); ok++; }
  catch (e) { fail++; console.error(`  esquina ${lado}/${giro}/${ang}:`, e.message); }
}
// Vista INTERIOR de la fachada (vistaGrid 'adentro'): copia espejada con esquina, fusión a lo ancho, fajas con rango y sub-columnas, OB y galandaje
for (const lado of ['izq', 'der']) {
  try {
    const svg = ctx.__render('card1', { type: 'fachada_grid', categoria: 'fachada_grid', vistaGrid: 'adentro', vidrio: 'templado', color_vidrio: 'natural', verPlanta: true, esquinaLado: lado, esquinaCols: 1, tubos: { entre: true, entreModo: 'suma', medida: '100 x 45', incluidos: true },
      cols: [{ w: 1200, rows: [{ h: 2400, celda: 'cor2', alu: 'P92', cor_interior: 'D', mosquitera: 'con' }] }, { w: 1000, rows: [{ h: 1200, celda: 'osci', apertura: 'adentro_1', lado: 'der', span: 2 }, { h: 1200, celda: 'puerta', alu: 'p40_puerta', apertura: 'adentro_1', lado: 'izq', semifijo: 'si', semifijo_ancho: 400 }] }, { w: 1000, rows: [{ celda: 'fus', h: 1200, de: 1 }, { h: 1200, celda: 'gal2_lat', alu: 'E70', gal_pocket: 'der' }] }, { w: 900, rows: [{ h: 2400, celda: 'pf', marco_abierto: 'izq' }] }],
      fajaArriba: { h: 400, celda: 'pf', desde: 2, hasta: 3, align: 'izq' }, fajaAbajo: { h: 300, celda: 'proy', cols: [{ w: 1500, celda: 'proy' }, { w: 2600, celda: 'pf' }] } });
    if (!/VISTA INTERIOR/.test(svg) || !/>C1</.test(svg)) throw new Error('falta el rótulo de vista interior o la etiqueta C1');
    ok++;
  } catch (e) { fail++; console.error(`  vista interior ${lado}:`, e.message); }
}
// Ventilación tubos 20x40 (no-vidrio como louver): tarjeta suelta, paño adosado y celda de fachada
for (const t of ['win_abat', 'door_abat', 'fachada_din', 'cor2']) {
  try { ctx.__render('card1', { type: t, categoria: ctx.getCategoriaByType(t), ancho: 1000, alto: 2100, orientacion: 'D', vidrio: 'tubos2040', color_perfil: 'negro', panoArriba: t === 'win_abat' ? { alto: 300, vidrio: 'tubos2040', fijacion: 'p40', color_perfil: 'negro' } : null }); ok++; }
  catch (e) { fail++; console.error('  tubos2040 ' + t + ':', e.message); }
}
try { ctx.__render('card1', { type: 'fachada_grid', categoria: 'fachada_grid', vidrio: 'templado', espesor: '10mm', color_vidrio: 'natural', cols: [{ w: 1000, rows: [{ h: 2100, celda: 'puerta', alu: 'p40_puerta', vidrio: 'tubos2040' }] }, { w: 800, rows: [{ h: 2100, celda: 'pf', vidrio: 'tubos2040' }] }] }); ok++; }
catch (e) { fail++; console.error('  tubos2040 fachada:', e.message); }
const panoFixture = { alto: 400, vidrio: 'templado', espesor: '10mm', color_vidrio: 'esmerilado', fijacion: 'sin_marco', color_perfil: 'negro' };
for (const t of ['win_abat', 'win_ob', 'door_abat', 'win_proy']) {
  for (const combo of [{ panoArriba: panoFixture }, { panoAbajo: panoFixture }, { panoArriba: panoFixture, panoAbajo: panoFixture }]) {
    for (const orientacion of ['I', 'D']) {
      try {
        const st = { type: t, categoria: ctx.getCategoriaByType(t), ancho: 900, alto: 1200, orientacion, color_vidrio: 'natural', vidrio: 'templado', espesor: '10mm', color_perfil: 'natural', ...combo };
        ctx.__render('card1', st); ok++;
      } catch (e) { fail++; console.error(`  ${t} (${Object.keys(combo).join('+')}, ${orientacion}):`, e.message); }
    }
  }
}

// Fachada Compuesta (fachada_grid): grilla de columnas + fajas + tubos, con vista en planta.
// Cubre gridCell (todos los tipos de celda), fajas subdivididas y con división, tubos
// perimetrales NO incluidos (cotas corridas), tubo horizontal (suma al alto), y planViewAbatible
// vía gridColPlan en sus 3 variantes (1 hoja izq, 1 hoja der, 2 hojas) + corredera en planta.
for (const id of ['card1', 'temp']) {
  try {
    ctx.__render(id, {
      type: 'fachada_grid', categoria: 'fachada_grid', gridAlto: 2400, vidrio: 'templado', espesor: '10mm',
      color_vidrio: 'natural', herraje_color: 'cromado', color_perfil: 'negro', verPlanta: true, gridAlign: 'centro',
      cols: [
        { w: 1800, rows: [{ h: 2400, celda: 'cor2', alu: 'P92', manija: 'negro', cor_interior: 'D', mosquitera: 'con' }] },
        { w: 900, rows: [{ h: 2600, celda: 'puerta', alu: 'p40_puerta', apertura: 'afuera_1', lado: 'izq', cerradura: 'digital' }] },   // más alta que la banda: cada columna tiene su alto
        { w: 900, rows: [{ h: 2400, celda: 'puerta', alu: 'titan', apertura: 'adentro_1', lado: 'der' }] },
        { w: 1200, rows: [{ h: 2400, celda: 'ventana', alu: 'p40_ventana', apertura: 'adentro_2' }] },
        { w: 1000, rows: [{ h: 1200, celda: 'pf', alu: 'p40_ventana' }, { h: 600, celda: 'osci', alu: 'p40_ventana' }, { h: 600, celda: 'louvers', vidrio: 'louvers' }] },
        { w: 600, rows: [{ h: 2400, celda: 'vacio' }] },
        { w: 3600, rows: [{ h: 2400, celda: 'cor6_cent', alu: 'E200', cierre: 'multipunto_esquina' }] },
        { w: 3600, rows: [{ h: 2400, celda: 'cor6_lat', alu: 'P92', cor_interior: 'D' }] },
        { w: 2400, rows: [{ h: 2400, celda: 'gal2_lat', alu: 'P92', gal_pocket: 'der', gal_install: 'fuera', gal_sheetrock: 'no', mosquitera: 'con' }] },
        { w: 3000, rows: [{ h: 2400, celda: 'gal6_3v', alu: 'E200', mosquitera: 'con' }] },
        { w: 900, rows: [{ h: 2400, celda: 'gal1', alu: 'P92' }] },
        { w: 2000, rows: [{ h: 2400, celda: 'gal4_2v', alu: 'P92', gal_install: 'fuera' }] },
      ],
      fajaArriba: { h: 500, celda: 'proy', align: 'der', cols: [{ w: 2000, celda: 'proy', alu: 'p40_ventana' }, { w: 1500, celda: 'pf', alu: 'p40_ventana', vidrio: 'laminado', espesor: '4+4' }, { w: 1500, celda: 'proy', alu: 'p40_ventana' }] },
      fajaAbajo: { h: 400, celda: 'pf', alu: 'p40_ventana', division: 'perfil' },
      tubos: { sup: true, inf: true, izq: true, der: true, entre: true, entreH: true, medida: '100 x 45', incluidos: false },
    }); ok++;
  } catch (e) { fail++; console.error(`  fachada_grid (${id}):`, e.message); }
}
// Fachada de ESQUINA (en L): ala izquierda y ala derecha, con corredera (cierre multipunto de esquina)
// y puerta abisagrada en el ala, para cubrir la planta girada 90° y la cota por ala.
for (const esquinaLado of ['izq', 'der']) {
  try {
    ctx.__render('card1', {
      type: 'fachada_grid', categoria: 'fachada_grid', gridAlto: 2750, vidrio: 'templado', espesor: '10mm', color_vidrio: 'natural', verPlanta: true,
      esquinaLado, esquinaCols: 2,
      cols: [
        { w: 1200, rows: [{ h: 2750, celda: 'cor3', alu: 'P92', cierre: 'multipunto_esquina', cor_interior: esquinaLado === 'izq' ? 'I' : 'D' }] },
        { w: 900, rows: [{ h: 2750, celda: 'puerta', alu: 'p40_puerta', apertura: 'afuera_1', lado: 'der' }] },
        { w: 2500, rows: [{ h: 2750, celda: 'cor4', alu: 'E200', cor_interior: 'D', cierre: 'multipunto_esquina' }] },
        { w: 800, rows: [{ h: 2750, celda: 'pf', alu: 'p40_ventana' }] },
        { w: 2100, rows: [{ h: 2750, celda: 'gal3_3v', alu: 'P92', gal_pocket: 'izq', mosquitera: 'con' }] },
        { w: 2600, rows: [{ h: 2750, celda: 'gal4_4v', alu: 'P92', gal_pocket: 'der' }] },
      ],
      fajaArriba: { h: 400, celda: 'pf', alu: 'p40_ventana', division: 'perfil', esquinaSolo: 'frente' },
      fajaAbajo: { h: 300, celda: 'pf', alu: 'p40_ventana', esquinaSolo: 'ala' },
    }); ok++;
  } catch (e) { fail++; console.error(`  fachada_grid esquina ${esquinaLado}:`, e.message); }
}
// Faja superior LOCAL sobre algunas columnas (plano del usuario: corredera 2750 a toda altura + puerta 2150 +
// PF 2150 con faja PF 450 solo sobre las columnas 2 y 3, apoyada dentro del alto total) y una que NO cabe.
for (const h of [450, 900]) {
  try {
    ctx.__render('card1', { type: 'fachada_grid', categoria: 'fachada_grid', vidrio: 'templado', espesor: '10mm', color_vidrio: 'natural', verPlanta: true,
      cols: [{ w: 4000, rows: [{ h: 2750, celda: 'cor2', alu: 'E200' }] }, { w: 1000, rows: [{ h: 2150, celda: 'puerta', alu: 'p40_puerta', apertura: 'adentro_1', lado: 'izq' }] }, { w: 950, rows: [{ h: 2150, celda: 'pf', alu: 'p40_ventana' }] }],
      fajaArriba: { h, celda: 'pf', alu: 'p40_ventana', desde: 2, hasta: 3, division: 'perfil' } }); ok++;
  } catch (e) { fail++; console.error('  fachada_grid faja local ' + h + ':', e.message); }
}
// Caso mínimo (defaults de addItem: 1 columna corredera, sin fajas ni tubos)
try {
  ctx.__render('card1', { type: 'fachada_grid', categoria: 'fachada_grid', gridAlto: 2750, cols: [{ w: 2000, rows: [{ h: 2750, celda: 'cor2', alu: 'P92' }] }], vidrio: 'templado', espesor: '10mm', color_vidrio: 'natural', herraje_color: 'cromado', tubos: { medida: '100 x 45' }, verPlanta: true }); ok++;
} catch (e) { fail++; console.error('  fachada_grid (minimo):', e.message); }

// Perfilería y accesorios (2026-11-01): cada tipo debe calcular sin lanzar
{
  let pOk = 0, pFail = 0;
  for (const t of types) {
    try { const st = { type: t, categoria: ctx.getCategoriaByType(t), ancho: 1800, alto: 2100, cantidad: 2, apertura: t === 'win_ob' ? 'adentro_2sf' : 'afuera_1', semifijo: t === 'door_abat' ? 'si' : '', semifijo_ancho: 450, mosquitera: 'con', panos: 3, union: 'tope', fijacion: 'p40_puerta', gal_tubo: 'lat_sup45', anchoMarco: 2400, pleg_esquema: '431', cierre: 'multipunto', cerradura: 'llave', panoArriba: { alto: 400, fijacion: 'p40' } };
      const r = ctx.perfElemento(st); if (!r || !Array.isArray(r.perfiles)) throw new Error('sin resultado'); pOk++; }
    catch (e) { pFail++; console.error('  perfileria ' + t + ':', e.message); }
  }
  try { const g = ctx.perfFachadaGrid({ cols: [{ w: 1900, rows: [{ h: 2400, celda: 'cor2', alu: 'E100' }] }, { w: 1000, rows: [{ h: 2400, celda: 'puerta', alu: 'P40 puerta', apertura: 'afuera_1', semifijo: 'si', semifijo_ancho: 400 }] }, { w: 1500, rows: [{ h: 1200, celda: 'osci', alu: 'P40 ventana' }, { h: 1200, celda: 'pf', alu: 'P40 ventana', panos: 2, union: 'T' }] }], fajaArriba: { h: 400, celda: 'proy', alu: 'P40 ventana' }, tubos: { sup: true, izq: true, der: true, entre: true, entreH: true, medida: '100 x 45' } }); if (!g.perfiles.length) throw new Error('fachada sin perfiles'); pOk++; } catch (e) { pFail++; console.error('  perfileria fachada_grid:', e.message); }
  console.log(`PERFILERIA OK: ${pOk} FAIL: ${pFail}`); if (pFail) fail += pFail;
}
// Baranda v2 (2026-12-09): formas × fijaciones × pasamanos × extremos/esquinas + escalera con desnivel + despiece + perfilería
{
  const B = { type: 'baranda_bal', categoria: 'baranda', cantidad: 1, vidrio: 'templado', espesor: '12mm', color_vidrio: 'natural', color_perfil: 'negro', herraje_color: 'negro', alto: 1100 };
  const formas = { recto: [{ L: 3200 }], L: [{ L: 3200 }, { L: 1400, giro: 'der', angulo: 90 }], U: [{ L: 1200 }, { L: 3000, giro: 'der', angulo: 90, esquina: 'poste' }, { L: 1200, giro: 'der', angulo: 90, esquina: 'vuelta' }], libre: [{ L: 2000 }, { L: 1500, giro: 'izq', angulo: 135 }, { L: 2000, giro: 'der', angulo: 90 }] };
  for (const [forma, tramos] of Object.entries(formas)) for (const fij of ['base_u', 'prensa_suelo', 'conector_redondo', 'conector_cuadrado', 'conector_doble']) for (const pas of ['sin', 'u', 'tubo50', 'conector']) {
    try { const svg = ctx.__render('card1', { ...B, forma, fijacion: fij, pasamanos: pas, extIni: pas === 'u' ? 'poste' : 'pared', extFin: pas === 'sin' ? 'pared' : 'libre', tramos: JSON.parse(JSON.stringify(tramos)) }); if (!/V1/.test(svg)) throw new Error('sin V1'); ok++; }
    catch (e) { fail++; console.error('  baranda', forma, fij, pas, e.message); }
  }
  try { const svg = ctx.__render('card1', { ...B, locked: true, fijacion: 'base_u', pasamanos: 'u', tramos: JSON.parse(JSON.stringify(formas.L)) }); if (!/plan-view-layer/.test(svg) || !/VISTA 3D/.test(svg)) throw new Error('sin planta al validar'); ok++; } catch (e) { fail++; console.error('  baranda validada', e.message); }
  try { const r = ctx.relevoResumenCalc({ a: { ...B, locked: true, fijacion: 'prensa_suelo', pasamanos: 'tubo50', tramos: formas.L, cantidad: 2 }, b: { ...B, locked: true, fijacion: 'base_u', pasamanos: 'u', tramos: [{ L: 3200 }] } }); if (!r.barandas || r.barandas.n !== 3 || r.barandas.vidrios !== 8 || !r.barandas.perfilU || !r.barandas.remateU || !r.barandas.prensas) throw new Error(JSON.stringify(r.barandas)); ok++; } catch (e) { fail++; console.error('  barandas totales', e.message); }
  for (const d of [null, 2100]) try { ctx.__render('card1', { ...B, pose: 'escalera', fijacion: 'conector_cuadrado', pasamanos: 'tubo50', tramos: [{ L: 3360, desnivel: d }, { L: 1200, plataforma: true }] }); ok++; } catch (e) { fail++; console.error('  baranda escalera', d, e.message); }
  try {
    // despiece: base U recta pared/pared 3200 → 2 vidrios de 1570 (3200 − 20 − 20 − 20) / 2; L vidrio a vidrio: A termina a 0, B arranca con el espesor (12)
    const d1 = ctx.barandaDespiece({ ...B, fijacion: 'base_u', tramos: [{ L: 3200 }] });
    if (d1.vidrios.length !== 2 || d1.vidrios[0].ancho !== 1570) throw new Error('recta ' + JSON.stringify(d1.vidrios));
    const d2 = ctx.barandaDespiece({ ...B, fijacion: 'base_u', tramos: formas.L });
    if (d2.tramos[0].d.fin !== 0 || d2.tramos[1].d.ini !== 12 || d2.vidrios.length !== 3 || d2.vidrios[2].ancho !== 1368) throw new Error('L ' + JSON.stringify(d2.tramos.map(t => [t.d.ini, t.d.fin, t.d.ancho])));
    const d3 = ctx.barandaDespiece({ ...B, fijacion: 'prensa_suelo', extFin: 'poste', tramos: [{ L: 3200 }] });
    if (d3.tramos[0].d.fin !== 70 || d3.tramos[0].d.porVidrio !== 3) throw new Error('poste ' + JSON.stringify(d3.tramos[0].d));
    // compat: sin ctx = pared/pared de siempre (3200 prensa → 2 × 1570)
    const d4 = ctx.despieceTramo({ L: 3200 }, 'prensa_suelo'); if (d4.n !== 2 || d4.ancho !== 1570) throw new Error('compat ' + JSON.stringify(d4));
    // escalera: el largo del vidrio es la hipotenusa
    const d5 = ctx.barandaDespiece({ ...B, pose: 'escalera', fijacion: 'base_u', tramos: [{ L: 3360, desnivel: 2100 }] }); if (d5.tramos[0].Lef !== 3962) throw new Error('escalera ' + d5.tramos[0].Lef);
    // pasamanos y perfilería
    const pm = ctx.pasamanosBaranda({ ...B, pasamanos: 'tubo50', extFin: 'libre', tramos: formas.L }); if (!pm || pm.codos !== 1 || pm.tapas !== 1 || pm.mm !== 4600) throw new Error('pasamanos ' + JSON.stringify(pm));
    const pf = ctx.perfElemento({ ...B, fijacion: 'base_u', pasamanos: 'u', tramos: formas.L }); if (!pf.perfiles.some(p => /Perfil U base/.test(p.rol)) || !pf.perfiles.some(p => /Pasamanos/.test(p.rol)) || pf.vidrios.length !== 3) throw new Error('perfilería ' + JSON.stringify(pf.perfiles.map(p => p.rol)));
    console.log('BARANDA OK'); ok++;
  } catch (e) { fail++; console.error('  baranda despiece:', e.message); }
}
// Resumen del relevo (2026-12-08): series/tipologías presentes + conteos, solo con todos los ítems validados
try {
  const r = ctx.relevoResumenCalc({
    a: { type: 'cor2', categoria: 'corredera', label: 'Corredera 2 Hojas', tipo_aluminio: 'E100', cantidad: 2, locked: true },
    b: { type: 'cor3', categoria: 'corredera', label: 'Corredera 3 Hojas', tipo_aluminio: 'E100', cantidad: 1, locked: true },
    c: { type: 'door_abat', categoria: 'ventana', label: 'Puerta Abisagrada', cantidad: 1, locked: true, panoArriba: { fijacion: 'p40' } },
    d: { type: 'gal2_lat', categoria: 'galandaje', label: 'Galandaje 2 Hojas (Lat)', tipo_aluminio: '', cantidad: 1, locked: true },
    e: { type: 'fachada_grid', categoria: 'fachada_grid', label: 'Fachada Compuesta', cantidad: 1, locked: true, cols: [{ w: 2000, rows: [{ h: 2400, celda: 'cor2', alu: 'E200' }, { h: 400, celda: 'vacio', alu: 'E200' }] }], fajaArriba: { h: 400, celda: 'pf', alu: 'p40_ventana' } },
    f: { type: 'ducha_facade', categoria: 'cerramiento', label: 'Vidrio de Ducha', cantidad: 3, locked: true },
  });
  const esperado = JSON.stringify({ items: 6, unidades: 9, series: ['E100', 'P40 puerta', 'P40 ventana', 'E200'], sinSerie: 1, todos: true, tip: 6, cor2: 2 });
  const got = JSON.stringify({ items: r.items, unidades: r.unidades, series: r.series, sinSerie: r.sinSerie, todos: r.todosValidados, tip: r.tipologias.length, cor2: r.tipologias[0].unidades });
  if (got !== esperado) throw new Error('resultado ' + got + ' ≠ ' + esperado);
  const r2 = ctx.relevoResumenCalc({ a: { type: 'cor2', categoria: 'corredera', label: 'Corredera 2 Hojas', locked: false } });
  if (r2.todosValidados || r2.items !== 1) throw new Error('sin validar debería quedar oculto');
  if (ctx.relevoResumenCalc({}).todosValidados) throw new Error('hoja vacía no es «todo validado»');
  console.log('RELEVO RESUMEN OK'); ok++;
  // Casas / unidades (2026-12-09): nombres por rango y agrupado por tipología
  const pu = ctx.parseUnidades;
  const casos = [['C1-C9', 9, 'C1', 'C9'], ['101-110', 10, '101', '110'], ['Casa 1 a Casa 3', 3, 'Casa 1', 'Casa 3'], ['Villa A, Villa B, Villa A', 2, 'Villa A', 'Villa B'], ['01-03', 3, '01', '03']];
  for (const [txt, n, a, z] of casos) { const r = pu(txt); if (r.length !== n || r[0] !== a || r[r.length - 1] !== z) throw new Error('parseUnidades(' + txt + ') → ' + JSON.stringify(r)); }
  const rc = ctx.relevoResumenCalc({
    a: { type: 'win_ob', categoria: 'ventana', label: 'Oscilobatiente (OB)', ancho: 600, alto: 700, cantidad: 3, locked: true, casa: 'C1', orientacion: 'I' },
    b: { type: 'win_ob', categoria: 'ventana', label: 'Oscilobatiente (OB)', ancho: 600, alto: 700, cantidad: 5, locked: true, casa: 'C4', orientacion: 'I' },
    c: { type: 'cor2', categoria: 'corredera', label: 'Corredera 2 Hojas', ancho: 1140, alto: 890, cantidad: 1, locked: true, casa: 'C1', tipo_aluminio: 'E70' },
  });
  if (!rc.porCasa || rc.porCasa.C1 !== 4 || rc.porCasa.C4 !== 5 || rc.grupos.length !== 2 || rc.grupos[0].n !== 8 || rc.grupos[0].casas.C4 !== 5) throw new Error('resumen por casa ' + JSON.stringify({ porCasa: rc.porCasa, g: rc.grupos }));
  if (ctx.relevoResumenCalc({ a: { type: 'cor2', categoria: 'corredera', label: 'x', locked: true } }).porCasa !== null) throw new Error('sin casas no debe haber porCasa');
  console.log('CASAS OK'); ok++;
} catch (e) { fail++; console.error('  relevoResumenCalc:', e.message); }
// Foto anotada (2026-12-09): foto con los 5 tipos de trazo, etiqueta movida, sin foto (selector) y foto de otro dispositivo
try {
  const trazos = [{ t: 'line', x1: 50, y1: 800, x2: 820, y2: 900, c: '#2ecc71', w: 6 }, { t: 'dim', x1: 60, y1: 1100, x2: 840, y2: 1120, c: '#e74c3c', w: 6, fs: 40, txt: '2800' },
    { t: 'arrow', x1: 400, y1: 300, x2: 600, y2: 500, c: '#f39c12', w: 5 }, { t: 'text', x: 450, y: 1300, txt: 'Dos o 3 vidrios', c: '#fff', fs: 44, lx: 460, ly: 1320 }, { t: 'free', pts: [[10, 10], [40, 60], [90, 30]], c: '#111', w: 4 }];
  const a = ctx.__render('foto1', { type: 'foto', categoria: 'foto', fotoKey: 'fx', fotoUrl: 'https://ejemplo/x.jpg', fotoW: 900, fotoH: 1600, trazos });
  if (!/foto-wrap/.test(a) || !/data-lbl="1"/.test(a) || !/2800/.test(a) || !/<polygon/.test(a) || !/<polyline/.test(a)) throw new Error('faltan trazos en el SVG de la foto');
  const b = ctx.__render('foto2', { type: 'foto', categoria: 'foto', trazos: [] });
  if (!/foto-vacia/.test(b) || !/capture="environment"/.test(b)) throw new Error('sin selector de foto');
  const c = ctx.__render('foto3', { type: 'foto', categoria: 'foto', fotoKey: 'otro', fotoUrl: '', trazos: [] });
  if (!/otro dispositivo/.test(c)) throw new Error('sin aviso de foto en otro dispositivo');
  ok += 3;
} catch (e) { fail++; console.error('  foto anotada:', e.message); }
// Temas del plano (2026-12-09): todo lo de arriba corrió en «render» (default). Blueprint y arquitecto sobre una
// muestra de tipos + fachada compuesta + paño adosado; se comprueba que el tema deje su huella y que el acabado siga.
for (const tema of ['blueprint', 'arquitecto']) {
  ctx.__setTema(tema, { sinRedibujar: true });
  const muestra = [
    ['cor2', { type: 'cor2', categoria: 'corredera', ancho: 2000, alto: 1200, orientacion: 'I', color_perfil: 'negro', mosquitera: 'con', vidrio: 'templado', espesor: '10mm', color_vidrio: 'azul', tipo_aluminio: 'E100' }],
    ['win_ob', { type: 'win_ob', categoria: 'ventana', ancho: 1400, alto: 1200, apertura: 'adentro_2', orientacion: 'I', color_perfil: 'blanco', vidrio: 'templado', espesor: '10mm', vista: 'adentro' }],
    ['door_abat', { type: 'door_abat', categoria: 'ventana', ancho: 900, alto: 2130, apertura: 'adentro_1', orientacion: 'D', color_perfil: 'madera', tirador: 'manija', vidrio: 'laminado', espesor: '4+4', panoArriba: { alto: 400, vidrio: 'templado', espesor: '10mm', color_vidrio: 'natural', fijacion: 'p40', color_perfil: 'madera' } }],
    ['gal2_lat', { type: 'gal2_lat', categoria: 'galandaje', ancho: 1335, alto: 1100, anchoMarco: 2070, orientacion: 'I', color_perfil: 'negro', gal_tubo: 'lat', gal_install: 'dentro', gal_sheetrock: 'si', vista: 'afuera', vidrio: 'templado', espesor: '10mm' }],
    ['fachada_din', { type: 'fachada_din', categoria: 'fachada', ancho: 3395, alto: 2505, panos: 3, union: 'tope', fijacion: 'p40_puerta', color_perfil: 'grafito', vidrio: 'templado', espesor: '10mm' }],
    ['fachada_grid', { type: 'fachada_grid', categoria: 'fachada_grid', color_perfil: 'ral', color_ral: '7039', cols: [{ w: 1400, rows: [{ h: 1200, celda: 'osci', alu: 'p40_ventana', apertura: 'adentro_2', hoja_principal: 'der' }] }, { w: 2000, rows: [{ h: 1200, celda: 'cor2', alu: 'E100', cor_interior: 'I' }] }], verPlanta: true, tubos: {} }],
    ['ducha', { type: 'ducha_facade', categoria: 'cerramiento', alto: 2000, color_perfil: 'natural', paneles: [{ tipo: 'fijo', ancho: 800, vidrio: 'templado', espesor: '10mm', color_vidrio: 'natural', herraje_color: 'negro', fijacion: 'conectores', orientacion: 'I' }, { tipo: 'deslizante', ancho: 700, vidrio: 'templado', espesor: '10mm', color_vidrio: 'natural', herraje_color: 'negro', fijacion: 'conectores', orientacion: 'D' }] }],
  ];
  for (const [n, st] of muestra) {
    try {
      const out = ctx.__render('t_' + n, st);
      if (tema === 'blueprint' && !/bpgrid/.test(out)) throw new Error('sin fondo blueprint');
      if (tema === 'blueprint' && !/#f6b93b/.test(out) && n !== 'ducha') throw new Error('sin cotas amarillas');
      if (tema === 'arquitecto' && !/#12314B/.test(out)) throw new Error('sin tinta de arquitecto');
      if (/url\(#fin\d+\)/.test(out)) throw new Error('degradado de render dentro de otro tema');
      ok++;
    } catch (e) { fail++; console.error(`  tema ${tema} ${n}:`, e.message); }
  }
}
ctx.__setTema('render', { sinRedibujar: true });
try {
  const r = ctx.__render('t_r', { type: 'win_abat', categoria: 'ventana', ancho: 1000, alto: 1200, apertura: 'adentro_1', orientacion: 'I', color_perfil: 'negro', vidrio: 'templado', espesor: '10mm' });
  if (!/url\(#fin\d+\)/.test(r) || !/stroke="#1b2730"/.test(r) || !/rx="[\d.]+" fill="#ffffff" fill-opacity="0.94"/.test(r)) throw new Error('render sin degradado / chevrón con halo / etiqueta de cota');
  if (/flood-color="url/.test(r)) throw new Error('flood-color con url()');
  ok++;
} catch (e) { fail++; console.error('  tema render:', e.message); }

// ───────────── TALLER (taller.html): motor de cortes, aparte del cuaderno ─────────────
try {
  const thtml = fs.readFileSync(new URL('./taller.html', import.meta.url), 'utf8');
  const tcode = [...thtml.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n');
  new vm.Script(tcode);
  const tmod = [...thtml.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n');
  new vm.Script(tmod.replace(/^\s*import\s[^\n]*$/gm, ''));
  const tctx = { console, Math, JSON, Date, parseInt, parseFloat, isNaN, Infinity, Object, Array, String, Set, Number, setTimeout, localStorage: { getItem: () => null, setItem() {}, removeItem() {} } };
  tctx.globalThis = tctx; vm.createContext(tctx); vm.runInContext(tcode, tctx);
  const M = tctx.TALLER_MOTOR, A = (c, m) => { if (!c) throw new Error(m); };
  // E70 corredera 2 hojas 2435 × 2100 (hoja de Euroamerica): hoja = A/2 − 11 = 1206.5 × (H − 70) = 2030; vidrio hoja − 102
  const d = M.despiece({ cod: 'PV1', fam: 'cor', serie: 'E70', A: 2435, H: 2100, n: 1, hojas: 2, mosq: true, vid: 'Laminado 4+4' });
  const hs = d.P.find(p => p.k === 'hoja' && p.pos === 'HS'), vd = d.P.find(p => p.k === 'hoja' && p.pos === 'VD');
  A(hs.largo === 1206.5 && vd.largo === 2030, 'fórmula E70 hoja: ' + hs.largo + ' × ' + vd.largo);
  A(d.V[0].w === 1104.5 && d.V[0].h === 1928 && d.V[0].n === 2, 'vidrio E70: ' + JSON.stringify(d.V[0]));
  A(d.P.filter(p => p.k === 'marco').length === 4 && d.P.filter(p => p.k === 'scr').length === 4, 'marco y bareta de screen');
  // P40 ventana 790 × 490: hoja = marco − 49.6; tapa = hoja − 92.8; vidrio = hoja − 101.4
  const v = M.despiece({ cod: 'V1', fam: 'abat', serie: 'P40', A: 790, H: 490, n: 2, hojas: 1, vid: 'Laminado 4+4' });
  A(v.P.find(p => p.k === 'hojaV' && p.pos === 'HS').largo === 740.4 && v.P.find(p => p.k === 'tapa' && p.pos === 'HS').largo === 647.6, 'fórmula P40');
  A(v.V[0].w === 639 && v.V[0].n === 2 && v.P.length === 24, 'vidrio/piezas P40 ×2 ud');
  // Optimizador: cap = barra − sanear, viruta por corte; nunca se pasa de la barra
  const bars = M.optimizar(d.P, 6400); const cap = 6400 - M.AJ.sanear;
  A(bars.every(b => b.piezas.reduce((s, p) => s + p.largo, 0) + b.vir <= cap + 1e-6 && b.retal >= 0), 'barra pasada de largo');
  A(M.optimizar([{ largo: 3000, ang: 45 }, { largo: 3000, ang: 45 }, { largo: 280, ang: 45 }], 6400).length === 1, 'BFD: 3000+3000+280 (+3 virutas de 7) cabe en una barra de 6400 − 80');
  const b2 = M.optimizar([{ largo: 3160, ang: 45 }, { largo: 3160, ang: 45 }], 6400); A(b2.length === 2, 'dos de 3160 no caben (viruta)');
  // Del cuaderno al taller: fachada compuesta → celdas; fabricante ajeno se salta; cantidad
  const tipos = M.tiposDeOrden({ fabricantes: { '2': 'alucufel' }, appJSON: { order: ['1', '2', '3'], inputsData: { 1: { ref: 'PV1' } }, cardsState: {
    1: { type: 'cor3', categoria: 'corredera', ancho: 3000, alto: 2200, cantidad: 2, tipo_aluminio: 'E200', vidrio: 'laminado', espesor: '5+5' },
    2: { type: 'win_ob', categoria: 'ventana', ancho: 900, alto: 1200 },
    3: { type: 'fachada_grid', categoria: 'fachada_grid', cantidad: 1, vidrio: 'templado', espesor: '10mm', cols: [{ w: 1500, rows: [{ h: 2200, celda: 'cor2', alu: 'E100' }] }, { w: 900, rows: [{ h: 2200, celda: 'puerta', apertura: 'adentro_1' }] }, { w: 800, rows: [{ h: 1200, celda: 'pf' }, { h: 1000, celda: 'vacio' }] }], fajaArriba: { h: 400, celda: 'louvers' } } } } });
  A(tipos.map(t => t.cod).join() === 'PV1,FC·1,FC·2,FC·3', 'tipos de la orden: ' + tipos.map(t => t.cod).join());
  A(tipos[0].serie === 'E200' && tipos[0].hojas === 3 && tipos[0].n === 2 && tipos[1].serie === 'E100' && tipos[2].fam === 'pta' && tipos[3].fam === 'fijo', 'mapeo de celdas');
  // Modo explícito (pedidos de la nube): solo los ítems asignados a 'taller' por la oficina; sin asignar no entra (2026-12-28).
  const tx = M.tiposDeOrden({ fabricantes: { '1': 'taller', '2': 'alucufel' }, appJSON: { order: ['1', '2', '3'], cardsState: { 1: { type: 'cor2', categoria: 'corredera', ancho: 2000, alto: 1200 }, 2: { type: 'win_ob', categoria: 'ventana', ancho: 900, alto: 1200 }, 3: { type: 'win_abat', categoria: 'ventana', ancho: 900, alto: 1200 } } } }, true);
  A(tx.length === 1 && tx[0].fam === 'cor', 'explícito: solo el ítem asignado al taller (' + tx.length + ')');
  A(M.tiposDeOrden({ appJSON: { order: ['1'], cardsState: { 1: { type: 'cor2', categoria: 'corredera', ancho: 2000, alto: 1200 } } } }, true).length === 0, 'explícito: sin asignar no entra');
  const demo = M.pedidoDemo(), r = M.resumenPedido(demo);
  A(r.barras > 20 && r.piezas === 135 && r.largas.length === 0 && r.hc[0].barras.every(b => b.retal >= 0), 'demo: ' + r.barras + '/' + r.piezas);
  A(M.hojaCorte(demo).every(a => a.barraMm === (a.k === 'scr' ? 5900 : 6400)), 'bareta de screen en barra de 5900');
  M.aplicarAjustes({ sanear: 100, series: { E70: { hojaAlto: 72 } } });
  A(M.AJ.sanear === 100 && M.AJ.series.E70.hojaAlto === 72 && M.AJ.series.E70.perf.hoja.cod === 'CXP01' && M.AJ.series.P40.hoja === 49.6, 'aplicarAjustes conserva perfiles');
  // Flujo por ÍTEM (2026-12-30): código del ítem en corte = cortado; prefijo por escáner; hoja de códigos; etiqueta final y de caja.
  const pf = M.parsearCodigo('C:IT:AB12:PV1'); A(pf.pared === 'corte' && pf.txt === 'IT:AB12:PV1', 'prefijo de escáner de corte');
  A(M.parsearCodigo('m:A:APROBADO').pared === 'mesa' && M.parsearCodigo('IT:AB12:PV1').pared === '', 'prefijo mesa / sin prefijo');
  const p2 = M.pedidoDemo(); p2.taller = {}; const t0 = p2.tipos[0], hc2 = M.hojaCorte(p2);
  A(M.etapaTipo(t0, hc2, p2) === 0, 'demo: sin marcas, por cortar');
  M.marcar(p2, 'cor', t0.cod, true); A(M.etapaTipo(t0, hc2, p2) === 1, 'escaneo del ítem en corte = cortado (sin marcar barras)');
  A(M.H(p2).cor[t0.cod] && M.H(p2).cor[t0.cod].t, 'la marca de cortado lleva firma');
  const hoja = M.hojaPedidoHTML(p2); A(p2.tipos.every(t => hoja.includes('IT:' + M.ped4(p2) + ':' + t.cod)), 'hoja de códigos: un código por ítem');
  const etq = M.etqItemHTML({ p: p2, t: t0 }); A(etq.includes('IT:' + M.ped4(p2) + ':' + t0.cod) && etq.includes('lbl item'), 'etiqueta final con código del ítem');
  A(M.qrSVG('x', 20) === '', 'sin librería QR devuelve vacío (sandbox)');
  const cj = M.cajaDeTipos(p2.tipos); A(cj.items.length === p2.tipos.length && cj.contenido.length > 0 && !cj.contenido.some(x => /Felpa|Escuadras/.test(x.nom)), 'caja de accesorios: herrajes sin consumibles');
  A(M.etqCajaHTML({ p: p2, caja: { n: '1', ...cj } }).includes('CJ:' + M.ped4(p2) + ':1'), 'etiqueta de caja con código CJ');
  console.log('TALLER OK (' + r.barras + ' barras, ' + r.piezas + ' cortes en el ejemplo)');
} catch (e) { fail++; console.error('  TALLER:', e.message); }
console.log(`RENDER OK: ${ok} FAIL: ${fail}`);
process.exit(fail ? 1 : 0);
