// GENERADO por functions/sync-compartido.js desde ops/costo-obras.js — NO EDITAR AQUÍ.
// =====================================================================================================
// MOTOR ÚNICO DEL COSTO DE OBRAS (Dylan 2026-12-27: «empieza por el motor único»).
// Lo usan la pantalla Costo de obras (ops/contabilidad-obras.html) y el informe de cierre del servidor
// (functions/index.js → copia en functions/compartido/costo-obras.mjs, que escribe functions/sync-compartido.js
// en cada deploy). NO hay otra fórmula en el sistema: si cambia algo del costo, cambia aquí.
//
// Reglas (todas con su motivo):
//  · Costo = horas × costo por hora CONGELADO el día del parte (partesCostos); si falta, el de la línea (partes
//    viejos) y si no, la ficha actual (costo empresa con cargas ÷ 23,83 días ÷ jornada).
//  · Jornada 9 h (Dylan 2026-09-22). Las horas por encima de la jornada van al factor de extras (1,35) y se
//    calculan POR PERSONA Y DÍA SUMANDO TODOS LOS PARTES (antes era por parte: 6 h con Wilson + 6 h con Miki
//    sumaban 12 h sin extras). Las horas de taller/oficina/transporte cuentan para el total del día (reparten la
//    jornada) pero su costo va a «costo general», no a una obra.
//  · Feriado trabajado (rrhhFeriadosTrabajados): todas las horas al factor de feriado (2), sin sumarle extras.
//  · Un borrador (horas cargadas al validar, parte no enviado) cuenta, pero marcado `borrador:true`.
//  · La OBRA es el TRABAJO de Instalación, no el texto: una línea casa con un trabajo por `trabajoId`; si no lo
//    trae (partes anteriores al 2026-12-27 o escritos a mano) cae a la regla de nombre `mismaObra`. Un viaje casa
//    por `obras[].trabajoId`, si no por los PEDIDOS a bordo (`obras[].pedidos` ↔ trabajo.orderId / orderIds) y si
//    no por nombre. Lo que no casa con nada se lista aparte («sin obra reconocida») para que la oficina lo asigne.
//  · Trabajos internos (toma de medidas, levantamiento, preparación en taller) NO generan informe de costo de
//    obra; sus horas se ven como costo general.
//  · Almacén y taller (Dylan 2026-12-27): una línea de taller o almacén PUEDE llevar obra (preparación o fabricación
//    para una obra) → cuenta como costo de esa obra con `lugar: 'taller'|'almacen'`; sin obra es costo general (limpiar,
//    organizar, mejorar el almacén). Un viaje cuyo destino es el almacén o el taller de ARTAL es transporte interno
//    (costo general), no una obra.
// =====================================================================================================
import { normTxt, obraKeyDe, mismaObra, agruparObras } from './obras-util.mjs';

export const DEFAULTS = Object.freeze({ jornada: 9, factorExtra: 1.35, factorFeriado: 2, divisorMes: 23.83 });

// Tipos de trabajo (instalaciones.tipoTrabajo) que no son una obra realizada → sin informe de cierre.
export const TRABAJOS_SIN_INFORME = new Set(['medicion', 'levantamiento', 'preparacion_taller']);
export const esTrabajoSinInforme = (j) => !!j && TRABAJOS_SIN_INFORME.has(String(j.tipoTrabajo || ''));

export const TIPOS_LINEA = Object.freeze({
    obra: '🏗️ Obra', taller: '🔧 Taller / fábrica interna', almacen: '📦 Almacén', transporte: '🚚 Transporte / compras',
    oficina: '🏢 Oficina', capacitacion: '🎓 Capacitación', sin_trabajo: '🌧️ Sin trabajo (lluvia / sin material)', ausente: '🚫 Ausente / permiso'
});
export const tipoLineaLabel = (t) => TIPOS_LINEA[t] || String(t || '');
// Tipos de línea que pueden llevar obra además de «obra»: trabajo en taller o almacén PARA una obra.
export const TIPOS_CON_OBRA = new Set(['obra', 'taller', 'almacen']);
export const lineaConObra = (l) => !!l && TIPOS_CON_OBRA.has(String(l.tipo || '')) && !!(l.trabajoId || l.obraKey);
// Destino interno de un viaje (almacén / taller de la empresa): transporte general, no de una obra.
export const esDestinoInterno = (cliente, obra) => { const c = normTxt(cliente), o = normTxt(obra); return /\bartal\b/.test(c) && /almacen|taller|oficina/.test(o); };

const n2 = (v) => { const x = parseFloat(v); return Number.isFinite(x) ? x : 0; };
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;
const r1 = (x) => Math.round((Number(x) || 0) * 10) / 10;

// Configuración efectiva: lo guardado en rrhhConfig/parteDiario con los MISMOS valores por defecto en todas partes
// (antes la pantalla caía a factor 1 y el servidor a 1,35 → cifras distintas).
export function configDe(cfg) {
    const c = cfg || {};
    return {
        jornada: n2(c.horasJornada) > 0 ? n2(c.horasJornada) : DEFAULTS.jornada,
        factorExtra: n2(c.factorExtra) > 0 ? n2(c.factorExtra) : DEFAULTS.factorExtra,
        factorFeriado: n2(c.factorFeriado) > 0 ? n2(c.factorFeriado) : DEFAULTS.factorFeriado
    };
}

// Costo por hora según la ficha de RRHH (costo empresa con cargas; si falta, el sueldo base a secas).
export function costoHoraFicha(emp, jornada) {
    if (!emp) return 0;
    const dia = n2(emp.costoDiaReal) > 0 ? n2(emp.costoDiaReal) : (n2(emp.sueldoBase) > 0 ? n2(emp.sueldoBase) / DEFAULTS.divisorMes : 0);
    return r2(dia / (n2(jornada) > 0 ? n2(jornada) : DEFAULTS.jornada));
}

// Cliente y obra de una línea del parte (obraLabel «Cliente — Obra»; si no, la obraKey «cliente|obra»).
export function clienteObraDeLinea(l) {
    const lab = String((l && l.obraLabel) || ''); const i = lab.indexOf(' — ');
    if (i > 0) return { cliente: lab.slice(0, i).trim(), obra: lab.slice(i + 3).trim() };
    const k = String((l && l.obraKey) || ''); const j = k.indexOf('|');
    return j >= 0 ? { cliente: k.slice(0, j), obra: k.slice(j + 1) } : { cliente: k || lab, obra: '' };
}

// ---------------------------------------------------------------------------------------------------
// 1 · Costear las líneas de los partes. Devuelve una línea costeada por cada línea de cada parte.
//   partes: [{id, fecha, encargadoNombre|encargadoEmail, borrador, lineas:[{empleadoId, nombre, tipo, obraKey,
//            obraLabel, horas, trabajoId?, costoHora?}]}]
//   costosPartes: {parteId: {empleadoId: costoHora}}   empleados: {id: ficha} | [{id,...}]
//   config: rrhhConfig/parteDiario (crudo)             feriadosTrab: Set|array de fechas AAAA-MM-DD
// ---------------------------------------------------------------------------------------------------
export function costearLineas({ partes, costosPartes, empleados, config, feriadosTrab }) {
    const C = configDe(config);
    const fer = feriadosTrab instanceof Set ? feriadosTrab : new Set(feriadosTrab || []);
    const emp = Array.isArray(empleados) ? Object.fromEntries(empleados.map((e) => [e.id, e])) : (empleados || {});
    const costos = costosPartes || {};
    // Total de horas por persona y DÍA sumando todos los partes (ausente no cuenta).
    const totDia = new Map();
    (partes || []).forEach((p) => (p.lineas || []).forEach((l) => {
        if (!l || l.tipo === 'ausente') return;
        const k = p.fecha + '|' + l.empleadoId; totDia.set(k, (totDia.get(k) || 0) + n2(l.horas));
    }));
    const out = [];
    (partes || []).forEach((p) => {
        const pid = p.id || p._id || '';
        (p.lineas || []).forEach((l) => {
            if (!l) return;
            const h = l.tipo === 'ausente' ? 0 : n2(l.horas);
            const tot = totDia.get(p.fecha + '|' + l.empleadoId) || 0, share = tot > 0 ? h / tot : 0;
            const normales = Math.min(tot, C.jornada) * share, extras = Math.max(0, tot - C.jornada) * share;
            const ch = n2((costos[pid] || {})[l.empleadoId]) || n2(l.costoHora) || costoHoraFicha(emp[l.empleadoId], C.jornada);
            const feriado = fer.has(p.fecha);
            const costo = feriado ? ch * h * C.factorFeriado : ch * normales + ch * extras * C.factorExtra;
            const conObra = lineaConObra(l);
            const { cliente, obra } = conObra ? clienteObraDeLinea(l) : { cliente: '', obra: '' };
            out.push({
                ...l, horas: h, parteId: pid, fecha: p.fecha, encargado: p.encargadoNombre || p.encargadoEmail || '', borrador: p.borrador === true,
                cliente, obra, interno: !conObra, lugar: l.tipo === 'obra' ? '' : String(l.tipo || ''), horasNorm: normales, horasExtra: extras, feriado, costoHora: ch, costo, sinCosto: h > 0 && !(ch > 0)
            });
        });
    });
    return out;
}

// ---------------------------------------------------------------------------------------------------
// 2 · ¿A qué trabajo pertenece? Devuelve { trabajo, via } o { trabajo: null, via: null }.
//   via = 'id' (trabajoId) · 'pedido' (pedido a bordo del viaje) · 'nombre' (mismaObra).
//   `trabajos` = lista de instalaciones (abiertas y cerradas) con {id, cliente, obra, orderId, orderIds, estado}.
// ---------------------------------------------------------------------------------------------------
export function resolverTrabajo(item, trabajos, idx) {
    const I = idx || indiceTrabajos(trabajos);
    if (item && item.trabajoId && I.porId.has(item.trabajoId)) return { trabajo: I.porId.get(item.trabajoId), via: 'id' };
    const peds = Array.isArray(item && item.pedidos) ? item.pedidos : [];
    for (const pid of peds) { const j = I.porPedido.get(pid); if (j) return { trabajo: j, via: 'pedido' }; }
    const cli = item && item.cliente, obra = item && item.obra;
    if (cli) {
        // Por nombre: entre los trabajos que casan se prefiere el que NO es interno, y el más reciente por fecha.
        const cand = I.lista.filter((j) => !esTrabajoSinInforme(j) && mismaObra(cli, obra, j.cliente, j.obra));
        if (cand.length) return { trabajo: elegirPorFecha(cand, item && item.fecha), via: 'nombre' };
    }
    return { trabajo: null, via: null };
}
const ms = (j) => Math.max(tsMs(j.fecha), tsMs(j.validadoFecha), tsMs(j.fechaCreacion));
// Varios trabajos de la misma obra (obra por partes) y una línea sin trabajoId: gana el trabajo cuyo período cubre la
// fecha de la línea (desde su fecha agendada o creación − 1 día hasta su validación + 2 días) y, entre varios, el que cerró
// antes después de esa fecha; si ninguno cubre, el abierto; si no, el más reciente que ya hubiera empezado; si no, el más reciente.
function elegirPorFecha(cand, fecha) {
    if (cand.length === 1) return cand[0];
    const f = tsMs(fecha);
    // Período de un trabajo: desde 21 días antes de su primera fecha conocida (el material y la preparación van antes de la
    // instalación) hasta su cierre + 2 días; un trabajo sin ninguna fecha no cubre nada. Entre varios que cubren gana el que
    // cerró antes después de esa fecha (la línea es de ese tramo); los abiertos al final.
    const ini = (j) => { const v = [tsMs(j.fecha), tsMs(j.fechaCreacion), tsMs(j.inicioReal)].filter(Boolean); return v.length ? Math.min(...v) : Infinity; };
    const fin = (j) => (j.estado === 'completado' ? (tsMs(j.validadoFecha) || tsMs(j.estadoFecha) || tsMs(j.fecha) || Infinity) : Infinity);
    if (f) {
        const cubre = cand.filter((j) => f >= ini(j) - 21 * 86400000 && f <= fin(j) + 2 * 86400000);
        if (cubre.length) return cubre.sort((a, b) => fin(a) - fin(b) || ms(b) - ms(a))[0];
        const ab = cand.filter(abierto); if (ab.length) return ab.sort((a, b) => ms(b) - ms(a))[0];
        const antes = cand.filter((j) => ini(j) <= f); if (antes.length) return antes.sort((a, b) => ms(b) - ms(a))[0];
    }
    return cand.slice().sort((a, b) => ms(b) - ms(a))[0];
}
function tsMs(v) { if (!v) return 0; if (typeof v === 'number') return v; if (v.seconds) return v.seconds * 1000; if (typeof v.toMillis === 'function') return v.toMillis(); const t = Date.parse(v); return Number.isFinite(t) ? t : 0; }
export function indiceTrabajos(trabajos) {
    const lista = Array.isArray(trabajos) ? trabajos : Object.entries(trabajos || {}).map(([id, j]) => ({ id, ...j }));
    const porId = new Map(), porPedido = new Map();
    lista.forEach((j) => {
        porId.set(j.id, j);
        const ped = [].concat(j.orderId || [], Array.isArray(j.orderIds) ? j.orderIds : []).filter(Boolean);
        // Si un pedido está en dos trabajos (obra por partes), gana el trabajo ABIERTO y si no el más reciente.
        ped.forEach((pid) => { const prev = porPedido.get(pid); if (!prev || mejor(j, prev)) porPedido.set(pid, j); });
    });
    return { lista, porId, porPedido };
}
const abierto = (j) => (j.estado || 'pendiente') !== 'completado' && j.estado !== 'cancelado';
const mejor = (a, b) => (abierto(a) && !abierto(b)) || (abierto(a) === abierto(b) && ms(a) > ms(b));

// ---------------------------------------------------------------------------------------------------
// 3 · Agrupar el costo por trabajo (pantalla). Devuelve { grupos, general, viajesSinObra, lineas }.
//   grupos: [{ id, trabajo|null, label, cliente, obra, nombres[], horas, extras, costo, transporte, viajes, personas:Set,
//             dias:Set, desde, hasta, sinCosto, conBorrador, total, estado }]
//   general: [{ tipo, label, horas, extras, costo, personas, dias }]   (taller, almacén, transporte, oficina…)
//   viajesSinObra: [{ viajeId, fecha, cliente, obra, costo, vehiculo, chofer, i }]  obras de viajes sin trabajo reconocido
//   enPeriodo(fecha) filtra partes y viajes; si falta, entra todo.
// ---------------------------------------------------------------------------------------------------
export function agruparCostos({ lineas, viajes, trabajos, enPeriodo }) {
    const enP = typeof enPeriodo === 'function' ? enPeriodo : () => true;
    const idx = indiceTrabajos(trabajos);
    const grupos = new Map(), general = new Map(), viajesSinObra = [], viajesInternos = [];
    const grupoDe = (key, base) => { if (!grupos.has(key)) grupos.set(key, { id: key, ...base, nombres: new Set(), horas: 0, extras: 0, costo: 0, transporte: 0, viajes: 0, personas: new Set(), dias: new Set(), desde: '', hasta: '', sinCosto: false, conBorrador: false, vias: new Set() }); return grupos.get(key); };
    const L = (lineas || []).filter((l) => enP(l.fecha));
    // Líneas de obra que no casan con ningún trabajo → se agrupan entre sí por nombre (regla de siempre).
    const sueltas = [];
    L.forEach((l) => {
        if (l.tipo === 'ausente') return;
        if (l.interno) {
            const g = general.get(l.tipo) || { tipo: l.tipo, label: tipoLineaLabel(l.tipo), horas: 0, extras: 0, costo: 0, personas: new Set(), dias: new Set(), conBorrador: false };
            g.horas += l.horas; g.extras += l.horasExtra; g.costo += l.costo; g.personas.add(l.nombre); g.dias.add(l.fecha); if (l.borrador) g.conBorrador = true; general.set(l.tipo, g); return;
        }
        const { trabajo, via } = resolverTrabajo(l, null, idx);
        if (!trabajo) { sueltas.push(l); return; }
        sumarLinea(grupoDe('t:' + trabajo.id, { trabajo, cliente: trabajo.cliente || l.cliente, obra: trabajo.obra || l.obra, estado: trabajo.estado || 'pendiente' }), l, via);
    });
    if (sueltas.length) {
        const items = [...new Map(sueltas.map((l) => [l.obraKey || obraKeyDe(l.cliente, l.obra), { key: l.obraKey || obraKeyDe(l.cliente, l.obra), cliente: l.cliente, obra: l.obra }])).values()];
        const deKey = new Map(); agruparObras(items).forEach((g, gi) => g.items.forEach((x) => deKey.set(x.key, { gi, g })));
        sueltas.forEach((l) => { const { gi, g } = deKey.get(l.obraKey || obraKeyDe(l.cliente, l.obra)); sumarLinea(grupoDe('n:' + gi, { trabajo: null, cliente: g.cliente, obra: g.obra, estado: '' }), l, 'nombre'); });
    }
    // Viajes: la parte de cada obra a bordo va al trabajo que casa (id → pedido → nombre); si no casa con ningún trabajo
    // pero sí con un grupo de partes por nombre, va a ese grupo; si no, queda «sin obra reconocida».
    (viajes || []).filter((v) => enP(v.fecha)).forEach((v) => (v.obras || []).forEach((o, i) => {
        if (!o.trabajoId && esDestinoInterno(o.cliente, o.obra)) { viajesInternos.push({ viajeId: v.id || v._id, i, fecha: v.fecha, cliente: o.cliente || '', obra: o.obra || '', costo: n2(o.costo), vehiculo: v.vehiculoNombre || v.vehiculoId || '', chofer: v.choferNombre || '', pedidos: o.pedidos || [] }); return; }
        const { trabajo, via } = resolverTrabajo({ ...o, fecha: v.fecha }, null, idx);   // con la fecha del viaje: decide entre varios trabajos de la misma obra
        let g = null;
        if (trabajo) g = grupoDe('t:' + trabajo.id, { trabajo, cliente: trabajo.cliente || o.cliente, obra: trabajo.obra || o.obra, estado: trabajo.estado || 'pendiente' });
        else { for (const x of grupos.values()) if (!x.trabajo && mismaObra(o.cliente, o.obra, x.cliente, x.obra)) { g = x; break; } }
        if (!g) { viajesSinObra.push({ viajeId: v.id || v._id, i, fecha: v.fecha, cliente: o.cliente || '', obra: o.obra || '', costo: n2(o.costo), vehiculo: v.vehiculoNombre || v.vehiculoId || '', chofer: v.choferNombre || '', pedidos: o.pedidos || [] }); return; }
        g.transporte += n2(o.costo); g.viajes++; g.nombres.add([o.cliente, o.obra].filter(Boolean).join(' — ')); if (via) g.vias.add(via);
    }));
    const lista = [...grupos.values()].map((g) => ({ ...g, label: [g.cliente, g.obra].filter(Boolean).join(' — '), nombres: [...g.nombres], personas: [...g.personas], dias: [...g.dias].sort(), vias: [...g.vias], total: g.costo + g.transporte }))
        .filter((g) => g.horas > 0 || g.transporte > 0).sort((a, b) => b.total - a.total);
    const gen = [...general.values()].map((g) => ({ ...g, personas: [...g.personas], dias: [...g.dias].sort() })).sort((a, b) => b.costo - a.costo);
    return { grupos: lista, general: gen, viajesSinObra, viajesInternos, transporteInterno: viajesInternos.reduce((s, v) => s + v.costo, 0), lineas: L };
}
function sumarLinea(g, l, via) {
    g.horas += l.horas; g.extras += l.horasExtra; g.costo += l.costo; g.personas.add(l.nombre); g.dias.add(l.fecha);
    g.nombres.add([l.cliente, l.obra].filter(Boolean).join(' — ')); if (via) g.vias.add(via);
    if (!g.desde || l.fecha < g.desde) g.desde = l.fecha; if (!g.hasta || l.fecha > g.hasta) g.hasta = l.fecha;
    if (l.sinCosto) g.sinCosto = true; if (l.borrador) g.conBorrador = true;
}

// ---------------------------------------------------------------------------------------------------
// 4 · Informe de cierre de UN trabajo (servidor y pantalla). Devuelve la parte numérica del informe.
//   { trabajo, lineas (ya costeadas), viajes, trabajos, desde (exclusivo, '' = desde siempre), hasta (inclusivo) }
//   Entran: líneas con trabajoId = este trabajo; líneas SIN trabajoId cuya obra casa por nombre y que NO estén
//   marcadas para otro trabajo; viajes por id / pedido / nombre con la misma regla.
// ---------------------------------------------------------------------------------------------------
export function informeDe({ trabajo, lineas, viajes, trabajos, desde, hasta }) {
    const idx = indiceTrabajos(trabajos || [trabajo]);
    if (!idx.porId.has(trabajo.id)) { idx.porId.set(trabajo.id, trabajo); idx.lista.push(trabajo); }
    const enV = (f) => f && (!desde || f > desde) && (!hasta || f <= hasta);
    // Mío si: trae mi trabajoId; o trae el de OTRO (→ no); o uno de sus pedidos es mío; o, sin ids, casa por nombre con ESTE
    // trabajo (regla de siempre: los partes de la obra entran en el informe de la obra, sin importar cuántos trabajos tenga).
    const misPedidos = new Set([].concat(trabajo.orderId || [], Array.isArray(trabajo.orderIds) ? trabajo.orderIds : []).filter(Boolean));
    const esMio = (item) => {
        if (item.trabajoId) return item.trabajoId === trabajo.id;
        const peds = Array.isArray(item.pedidos) ? item.pedidos : [];
        if (peds.some((p) => misPedidos.has(p))) return true;
        if (peds.length && peds.some((p) => idx.porPedido.has(p))) return false;   // el pedido es de otro trabajo
        return !!item.cliente && mismaObra(item.cliente, item.obra, trabajo.cliente, trabajo.obra);
    };
    const personas = {}, dias = {}, obrasIncluidas = {}, otrasObrasCliente = {}; let horas = 0, horasExtra = 0, costoMO = 0; const sinCosto = new Set(); let conBorrador = false;
    (lineas || []).forEach((l) => {
        if (l.interno || l.tipo === 'ausente' || !enV(l.fecha)) return;
        if (!esMio(l)) { if (normTxt(l.cliente) === normTxt(trabajo.cliente)) { const k = l.obraLabel || l.obraKey; otrasObrasCliente[k] = (otrasObrasCliente[k] || 0) + l.horas; } return; }
        const k = l.obraLabel || l.obraKey; obrasIncluidas[k] = (obrasIncluidas[k] || 0) + l.horas;
        horas += l.horas; horasExtra += l.horasExtra; costoMO += l.costo; if (l.sinCosto) sinCosto.add(l.nombre); if (l.borrador) conBorrador = true;
        const per = personas[l.nombre] = personas[l.nombre] || { nombre: l.nombre, horas: 0, costo: 0, dias: new Set() };
        per.horas += l.horas; per.costo += l.costo; per.dias.add(l.fecha); dias[l.fecha] = (dias[l.fecha] || 0) + l.horas;
    });
    const detViajes = [];
    (viajes || []).filter((v) => enV(v.fecha)).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha))).forEach((v) => {
        const o = (v.obras || []).find((x) => esMio(x) && !(!x.trabajoId && esDestinoInterno(x.cliente, x.obra))); if (!o) return;
        detViajes.push({ viajeId: v.id || v._id, fecha: v.fecha, vehiculo: v.vehiculoNombre || v.vehiculoId || '', ruta: v.rutaNombre || '', kmTot: v.kmTot || 0, costoViaje: v.costoTotal || 0, obrasEnViaje: (v.obras || []).length, costo: n2(o.costo), chofer: v.choferNombre || '' });
    });
    const costoTransporte = detViajes.reduce((s, v) => s + v.costo, 0);
    const listaDias = Object.keys(dias).sort().map((f) => ({ fecha: f, horas: r1(dias[f]) }));
    const C = configDe(null);
    return {
        manoObra: {
            horas: r1(horas), horasExtra: r1(horasExtra), diasPersona: r1(horas / C.jornada), costo: r2(costoMO),
            personas: Object.values(personas).sort((a, b) => b.horas - a.horas).map((p) => ({ nombre: p.nombre, horas: r1(p.horas), costo: r2(p.costo), dias: p.dias.size })),
            dias: listaDias, sinCosto: [...sinCosto], conBorrador
        },
        transporte: { viajes: detViajes.length, costo: r2(costoTransporte), detalle: detViajes },
        total: r2(costoMO + costoTransporte),
        obrasIncluidas: Object.entries(obrasIncluidas).map(([nombre, h]) => ({ nombre, horas: r1(h) })),
        otrasObrasCliente: Object.entries(otrasObrasCliente).map(([nombre, h]) => ({ nombre, horas: r1(h) })),
        ultimoDiaTrabajado: listaDias.length ? listaDias[listaDias.length - 1].fecha : ''
    };
}

// Fecha del informe = último día con horas en esa ventana; si no hay, la fecha de validación del trabajo; si no, hoy.
export function fechaCierreDe(trabajo, ultimoDiaTrabajado, hoy) {
    if (ultimoDiaTrabajado && ultimoDiaTrabajado <= hoy) return ultimoDiaTrabajado;
    const v = trabajo && trabajo.validadoFecha; const t = tsMs(v);
    if (t) { const d = new Date(t - 4 * 3600000); const f = d.toISOString().slice(0, 10); if (f <= hoy) return f; }
    return hoy;
}

// Huella de un parte para decidir si hay que recalcular informes: TODAS las líneas con horas (las de taller y transporte
// cambian el reparto de extras de las de obra) + fecha + borrador.
export const huellaParte = (p) => JSON.stringify(p ? [p.fecha, p.borrador === true, ((Array.isArray(p.lineas) ? p.lineas : []).map((l) => [l.empleadoId, l.tipo, l.trabajoId || l.obraKey || l.obraLabel || '', n2(l.horas)]).sort())] : null);
export const huellaViaje = (v) => JSON.stringify(v ? [v.fecha, v.costoTotal, (v.obras || []).map((o) => [o.trabajoId || '', o.cliente, o.obra, o.costo, (o.pedidos || []).slice().sort()])] : null);

export { normTxt, obraKeyDe, mismaObra, agruparObras };
// Lista de tipos para la hoja «¿dónde estuvo?» de Mi día (orden de uso).
export const TIPOS_ACTIVIDAD = [['obra', '🏗️ Obra'], ['taller', '🔧 Taller'], ['almacen', '📦 Almacén'], ['transporte', '🚚 Transporte / compras'], ['oficina', '🏢 Oficina'], ['capacitacion', '🎓 Capacitación'], ['sin_trabajo', '🌧️ Sin trabajo'], ['ausente', '🚫 Ausente']];
