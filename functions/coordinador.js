'use strict';
// Coordinador de Obras — informe matinal como Cloud Function (Dylan 2026-10-30: «vamos a pasar el informe a una cloud function»
// para que no dependa de tener la app de escritorio abierta a las 7:50). Antes lo generaba una rutina local de la app de Claude
// (`.claude/scheduled-tasks/coordinador-obras-matinal`, que queda solo para lanzarlo a mano) con el agente
// `.claude/agents/coordinador-obras.md` + `coordinador-obras.datos.md`. Esta función hace lo mismo en el servidor:
//   1. junta los datos del panel (trabajos, pedidos, cotizaciones, partes, viajes, recordatorios, anticipos sin obra, vacaciones),
//   2. pide el pronóstico a Open-Meteo (Las Terrenas + GPS de cada trabajo próximo),
//   3. le pide a Claude el informe con el mismo guion y las mismas lecciones aprendidas,
//   4. lo publica en Mensajería a Wilson y Dylan (`mensajes`, tipo `informe_coordinador`; el push lo manda `mensajePush`).
// Solo lectura del panel salvo ese mensaje. Un informe por día (si ya existe el asunto de hoy, no repite). No corre domingos ni
// feriados que no estén en `rrhhFeriadosTrabajados`.
//
// `generarInforme({ lector, ... })` recibe un lector abstracto ({consultar, obtener}) para poder probarlo en local con el REST de
// `scripts/ops/fs-rest.js` (el Admin SDK no acepta la credencial de firebase-tools); en la función se usa el Admin SDK.
//
// LECCIONES EN FIRESTORE (2026-10-31): el bloque «LECCIONES APRENDIDAS» del guion se lee de `coordinadorConfig/lecciones.texto`
// (lo escriben el chat de Mensajería — functions/coordinador-chat.js, herramienta anotar_leccion — y el agente local con
// `scripts/ops/lecciones.js`). Si el doc no existe o está vacío, se usa `LECCIONES_BASE` (las de siempre). Antes estaban fijas aquí y
// el informe repetía alertas que Dylan ya había resuelto en el archivo del agente (PABLO en pausa, Toni = TESEMATIN…).

// Dylan 2026-12-04: el informe va SOLO a gerencia (Dylan y Anny); el equipo no recibe nada automático del Coordinador (Mi día ya muestra
// sus obras; el informe repetía lo mismo y generaba doble trabajo). `lectores` queda vacío en rrhhConfig/coordinador; la estructura se conserva.
// DESTINATARIOS (quienes reciben el informe Y pueden dar órdenes al Coordinador: Wilson y gerencia) y LECTORES (quienes además lo
// LEEN en «Mi día» — Dylan 2026-11-12: Roosevelt y Emerson «que puedan ver el programa del día cada día»; Miki como encargado) viven
// en Firestore `rrhhConfig/coordinador` { destinatarios: [correos], lectores: [correos] } — el repo es público, aquí no van correos
// (auditoría 2026-11-12). Los lectores van en `destinatarios` del mensaje (la regla de `mensajes` solo deja leer al destinatario); las
// contestaciones del chat (coordinador-chat.js) van solo a `respondedores` (= destinatarios) + quien preguntó. Si el doc no existe:
// listas vacías y aviso en el log (nunca un valor fijo).
const DEST_CACHE_MS = 5 * 60000;
let _destCache = null;   // { t, destinatarios, lectores }
async function destinatarios(fuente) {
    if (_destCache && Date.now() - _destCache.t < DEST_CACHE_MS) return { destinatarios: _destCache.destinatarios, lectores: _destCache.lectores };
    const lector = fuente && typeof fuente.obtener === 'function' ? fuente : lectorAdmin(fuente);   // acepta el lector abstracto o la `db` del Admin SDK
    const limpia = (a) => (Array.isArray(a) ? a : []).map((e) => String(e || '').trim().toLowerCase()).filter((e) => e.includes('@'));
    let d = null;
    try { d = await lector.obtener('rrhhConfig', 'coordinador'); } catch (e) { console.warn('destinatarios: no se pudo leer rrhhConfig/coordinador', e && e.message); }
    const out = { destinatarios: limpia(d && d.destinatarios), lectores: limpia(d && d.lectores) };
    if (!out.destinatarios.length) console.warn('destinatarios: rrhhConfig/coordinador sin `destinatarios` → el informe del Coordinador no llega a nadie');
    _destCache = { t: Date.now(), ...out };
    return out;
}
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const DIAS_SEM = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const LAS_TERRENAS = { lat: 19.31, lng: -69.54 };
const TZ = 'America/Santo_Domingo';
const MODELO = 'claude-sonnet-4-6';

// ---------- fechas (RD = UTC−4 todo el año) ----------
const msRD = (d) => (d instanceof Date ? d.getTime() : Date.parse(d)) - 4 * 3600e3;
const ymdRD = (d = new Date()) => new Date(msRD(d)).toISOString().slice(0, 10);
const horaRD = (d = new Date()) => new Date(msRD(d)).toISOString().slice(11, 16);
const sumarDias = (ymd, n) => new Date(Date.parse(ymd + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const diaSemana = (ymd) => new Date(ymd + 'T12:00:00Z').getUTCDay();
const asuntoDe = (ymd) => `🗓️ Informe matinal — ${DIAS[diaSemana(ymd)]} ${+ymd.slice(8, 10)} de ${MESES[+ymd.slice(5, 7) - 1]}`;
const etiqueta = (ymd) => `${DIAS_SEM[diaSemana(ymd)]} ${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`;
// Cualquier representación de fecha (Timestamp, ISO, {seconds}) → ISO corto en hora RD, o ''.
function fechaTxt(v) {
    if (!v) return '';
    let ms = null;
    if (v.toDate) ms = v.toDate().getTime();
    else if (typeof v === 'object' && v.seconds != null) ms = v.seconds * 1000;
    else if (typeof v === 'object' && v._seconds != null) ms = v._seconds * 1000;
    else if (typeof v === 'string') { if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v; ms = Date.parse(v); }
    else if (typeof v === 'number') ms = v;
    if (ms == null || isNaN(ms)) return typeof v === 'string' ? v.slice(0, 16) : '';
    const d = new Date(ms - 4 * 3600e3).toISOString();
    return d.slice(11, 16) === '00:00' ? d.slice(0, 10) : d.slice(0, 16).replace('T', ' ');
}
const rec = (s, n) => (s == null ? '' : String(s).replace(/\s+/g, ' ').trim().slice(0, n));
// Nº de proyecto PRY-AAAA-NNN (2026-11-03; espejo de ops/proyecto-id.js): lo que ve un proveedor en lugar del cliente.
const idProy = (o) => String((o && o.idProyecto) || (((o && o.appJSON) || {}).header || {}).idProveedor || '').trim().toUpperCase();
const nombres = (arr) => (Array.isArray(arr) ? arr.map((a) => (a && (a.nombre || a.email)) || a).filter(Boolean).join(', ') : '');

// ---------- datos del panel ----------
async function recogerDatos(lector, hoy) {
    const ayer = sumarDias(hoy, diaSemana(hoy) === 1 ? -2 : -1);           // lunes mira el sábado
    const antes = sumarDias(ayer, diaSemana(ayer) === 1 ? -2 : -1);
    const [abiertos, completados, pedidos, cotiz, partes, viajes, citas, antic, vacas, feriados, feriadosTrab, informePrevio, solMaterial, parteCfg, pagos] = await Promise.all([
        // (auditoría 2026-11-12) abiertos por estado en el servidor (antes bajaba la colección entera y filtraba '!=' en memoria) y
        // completados: los 120 más recientes por validadoFecha (índice compuesto estado + validadoFecha desc; sin él, el lector
        // vuelve solo a la consulta sin orden, limitada a 400, y lo avisa en el log).
        lector.consultar('instalaciones', [['estado', 'in', ['pendiente', 'en_proceso', 'sin_fecha']]], 400),
        lector.consultar('instalaciones', [['estado', '==', 'completado']], 120, { campo: 'validadoFecha', dir: 'desc' }),
        lector.consultar('orders', [['status', 'in', ['pendiente_fabrica', 'en_fabrica', 'parcialmente_listo', 'listo_para_cargar']]], 300),
        lector.consultar('orders', [['status', 'in', ['solicitada', 'costeada', 'enviada_cliente']]], 300),
        lector.consultar('partesDiarios', [['fecha', 'in', [ayer, antes, hoy]]], 60),
        lector.consultar('viajes', [], 400),
        lector.consultar('citas', [['completada', '==', false]], 400),
        lector.consultar('anticiposCitrus', [['estado', '==', 'pendiente']], 50),
        lector.consultar('rrhhVacaciones', [], 200),
        lector.consultar('rrhhFeriados', [], 100),
        lector.consultar('rrhhFeriadosTrabajados', [], 100),
        lector.consultar('mensajes', [['tipo', '==', 'informe_coordinador']], 60),
        lector.consultar('solicitudesMaterial', [['estado', 'in', ['pedida', 'vista', 'comprando', 'lista', 'chofer', 'oficina']]], 100),
        lector.obtener('rrhhConfig', 'parteDiario').catch(() => null),   // encargados del parte, en orden de rango (2026-12-03)
        lector.consultar('ordersPago', [], 600).catch(() => []),   // (2026-12-03) el anticipo ya no viaja en `orders`: solo admin lo lee; aquí lo une el servidor
    ]);
    const pagoDe = new Map((pagos || []).map((p) => [p._id, p]));
    const anticipoDe = (o) => ((pagoDe.get(o._id) || {}).anticipo || o.anticipo || null);
    const hace3 = sumarDias(hoy, -3), mas3 = sumarDias(hoy, 3);
    // Quién lleva el PARTE de cada obra (misma regla que ops/parte-responsable.js; si cambia una, cambiar la otra): de los encargados
    // del parte asignados al trabajo, el de más rango (el jefe primero, luego el orden de la lista: Wilson › Miki › Roosevelt).
    const encsOrden = (() => { const l = (parteCfg && Array.isArray(parteCfg.encargados) ? parteCfg.encargados : []).filter((e) => e && e.email); const j = String((parteCfg && parteCfg.jefe) || '').toLowerCase(); return [...l.filter((e) => String(e.email).toLowerCase() === j), ...l.filter((e) => String(e.email).toLowerCase() !== j)]; })();
    const llevaParte = (t) => { const asig = new Set((Array.isArray(t.asignados) && t.asignados.length ? t.asignados : (t.instaladorEmail ? [{ email: t.instaladorEmail }] : [])).map((a) => String((a && a.email) || a || '').toLowerCase())); const r = encsOrden.find((e) => asig.has(String(e.email).toLowerCase())); return r ? (r.nombre || r.email) : ''; };
    const pryPorPedido = new Map([...pedidos, ...cotiz].map((o) => [o._id, idProy(o)]));
    const trabajo = (t) => ({
        id: t._id, cliente: t.cliente, obra: t.obra, estado: t.estado, tipo: t.tipoTrabajo || (t.orderId || (t.orderIds || []).length ? 'instalacion' : ''),
        fecha: fechaTxt(t.fecha), fechaFin: fechaTxt(t.fechaFin), inicioReal: fechaTxt(t.inicioReal), fechaOriginal: fechaTxt(t.fechaOriginal),
        asignados: nombres(t.asignados), llevaParte: llevaParte(t) || 'sin encargado asignado', pedidos: [t.orderId, ...(t.orderIds || [])].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i),
        idProyecto: [...new Set([t.orderId, t.pedidoReferenciaId, ...(t.orderIds || [])].filter(Boolean).map((id) => pryPorPedido.get(id)).filter(Boolean))].join(', '),
        notas: rec(t.notas, 220), direccion: rec(t.direccion, 80), gps: rec(t.gps, 40), origen: t.origen || '',
        misiones: Array.isArray(t.misiones) && t.misiones.length ? (t.misiones.filter((m) => m && m.estado !== 'terminada').map((m) => 'PENDIENTE: ' + rec(m.titulo, 80)).concat(t.misiones.filter((m) => m && m.estado === 'terminada').map((m) => 'terminada: ' + rec(m.titulo, 60))).join(' · ')) : '',
        retoma: Array.isArray(t.retomas) && t.retomas.length ? fechaTxt(t.retomas[t.retomas.length - 1]) : '',
        medicion: t.medicionEstado || '', validadoPor: t.validadoPor || '', validadoFecha: fechaTxt(t.validadoFecha), creado: fechaTxt(t.fechaCreacion),
        ultimoComentario: t.ultimoComentario ? rec((t.ultimoComentario.nombre ? t.ultimoComentario.nombre + ': ' : '') + (t.ultimoComentario.texto || ''), 160) : '',
    });
    // (2026-12-05) Fabricante por ítem: «Euroamerica 9 ítems (listo) · ALUCUFEL 2 (en fábrica, salida 11/12) · Delvis 1 (trae e instala)».
    const fabricantesTxt = (o) => {
        const f = o.fabricantes || {}; if (!Object.keys(f).length) return '';
        const meta = o.fabricantesMeta || {}, nombre = (fab) => (meta[fab] && meta[fab].nombre) || ({ taller: 'Taller ARTAL', alucufel: 'ALUCUFEL', comprado: 'comprado hecho' })[fab] || fab;
        const porFab = {};
        (o.items || []).forEach((it) => { const iid = String(it.id); const fab = f[iid] || (o.destino === 'interno' ? 'taller' : 'alucufel'); porFab[fab] = porFab[fab] || { n: 0, listos: 0 }; porFab[fab].n++; if ((o.itemsListosFabrica || {})[iid] === true) porFab[fab].listos++; });
        return Object.entries(porFab).map(([fab, x]) => `${nombre(fab).split(' (')[0]} ${x.n} ítem${x.n === 1 ? '' : 's'} (${meta[fab] && meta[fab].instala ? 'trae e instala' : x.listos === x.n ? 'listo' : x.listos ? x.listos + ' listos' : 'en fábrica'}${(o.fabSalida || {})[fab] ? ', salida ' + o.fabSalida[fab] : ''})`).join(' · ');
    };
    const pedido = (o) => ({
        id: o._id, idProyecto: idProy(o) || 'sin Nº', cliente: o.cliente, obra: o.obra, tipo: o.docType, status: o.status, destino: o.destino || '', items: o.totalItems || (o.items || []).length,
        fichaParcial: o.fichaParcial ? `${o.fichaParcial.enviados} de ${o.fichaParcial.total} ítems` : '',
        fechaSolicitud: fechaTxt(o.fechaCotizado || o.fechaSolicitada || o.fechaCreacion || o.fecha), enFabricaDesde: fechaTxt(o.fechaEnFabrica),
        salidaEstimada: o.fechaSalidaEstimada || '', listoDesde: fechaTxt(o.fechaListoParaCargar),
        enRuta: o.enRuta === true, entregado: o.entregado === true, instalado: o.instalado === true, transporteExterno: o.transporteExterno === true,
        fabricantes: fabricantesTxt(o),
        pago: anticipoDe(o) && anticipoDe(o).recibido ? (anticipoDe(o).tipo === 'completo' ? 'pagado completo' + (anticipoDe(o).facturaCitrus ? ' (fact. ' + anticipoDe(o).facturaCitrus + ')' : '') : 'anticipo ' + (anticipoDe(o).monto ? Math.round(anticipoDe(o).monto).toLocaleString('en-US') : '')) : 'sin anticipo registrado',
        instaladores: nombres(o.asignadosInstalador) || o.asignadoInstaladorNombre || '', chofer: o.asignadoChoferNombre || '',
        medidasTomadas: o.medicionInstalacionId ? 'sí, por ' + (o.medicionPor || 'el equipo') + (fechaTxt(o.medicionFecha) ? ' el ' + fechaTxt(o.medicionFecha) : '') : '',
        instruccionOficina: o.comentarioParaFabrica && !o.comentarioParaFabricaAtendido ? rec(o.comentarioParaFabrica, 160) : '',
        comentarioFabrica: o.comentarioFabrica && !o.comentarioFabricaAtendido ? rec(o.comentarioFabrica, 160) + (o.comentarioFabricaFecha ? ' (' + fechaTxt(o.comentarioFabricaFecha) + ')' : '') : '',
        proveedor: o.proveedor || '', pedidoVinculado: o.pedidoVinculadoObra || '', enviadoASuplidor: Array.isArray(o.enviadoASuplidor) && o.enviadoASuplidor.length ? o.enviadoASuplidor[o.enviadoASuplidor.length - 1].nombre + ' ' + fechaTxt(o.enviadoASuplidor[o.enviadoASuplidor.length - 1].fecha) : '',
        fechaEnviadaCliente: fechaTxt(o.fechaEnviadaCliente), fechaCosteada: fechaTxt(o.fechaCosteada),
    });
    const parte = (p) => ({
        fecha: p.fecha, encargado: p.encargadoNombre || p.encargado || '', borrador: p.borrador === true, enviado: fechaTxt(p.creado),
        incluidos: Array.isArray(p.incluidosEmails) ? p.incluidosEmails.length : (Array.isArray(p.personas) ? p.personas.length : ''),
        lineas: (Array.isArray(p.lineas) ? p.lineas : []).slice(0, 30).map((l) => rec([l.nombre || l.empleadoNombre || l.persona, l.obraLabel || l.obra || l.tipo, l.horas != null ? l.horas + ' h' : ''].filter(Boolean).join(' · '), 90)),
        nota: rec(p.nota, 160),
        // Resumen del día (Mi día, 2026-11-11): lo que cada encargado marcó como cumplido / no cumplido al cerrar la jornada.
        resumen: p.resumen ? {
            cumplido: rec(p.resumen.cumplido, 400), noCumplido: rec(p.resumen.noCumplido, 400),
            previsto: (Array.isArray(p.resumen.items) ? p.resumen.items : []).slice(0, 20).map((i) => (i.estadoObra === 'terminada' ? '✅ obra TERMINADA: ' : i.estadoObra === 'pausa' ? '⏸ obra PAUSADA (' + (i.regreso ? 'vuelven el ' + i.regreso : 'sin fecha de regreso: la oficina decide cuándo') + '): ' : i.estadoObra === 'nofui' ? '✖ no fueron: ' : (i.hecho ? '✅ ' : '❌ ')) + rec(i.label, 70) + (!i.hecho && i.motivo ? ' (' + i.motivo + (i.nota ? ': ' + rec(i.nota, 60) : '') + ')' : '')),
            enviadoA: fechaTxt(p.resumen.fechaISO),
        } : null,
    });
    const abiertosC = abiertos.map(trabajo);
    const recientes = completados.map(trabajo).filter((t) => (t.validadoFecha || t.fechaFin || t.fecha).slice(0, 10) >= hace3);
    const viajesC = viajes.filter((v) => (v.fecha || '').slice(0, 10) >= hace3).map((v) => ({ fecha: fechaTxt(v.fecha), chofer: v.choferNombre || '', vehiculo: v.vehiculoNombre || v.vehiculoId || '', ruta: v.rutaNombre || '', obras: (v.obras || []).map((o) => o.obra || o.nombre || o).join(' | ') }));
    const citasC = citas.map((c) => ({ titulo: rec(c.titulo, 90), fecha: fechaTxt(c.fecha), para: nombres(c.asignados) || c.asignadoNombre || '', obra: [c.cliente, c.obra].filter(Boolean).join(' — '), tipo: c.tipo || '' }))
        .filter((c) => !c.fecha || c.fecha.slice(0, 10) <= mas3).slice(0, 60);
    const vacasC = vacas.filter((v) => (v.fechaInicio || '') <= mas3 && (v.fechaFin || '') >= hoy).map((v) => `${v.empleadoNombre || ''} ${v.fechaInicio} → ${v.fechaFin}`);
    const previos = informePrevio.map((m) => ({ asunto: m.asunto, fecha: fechaTxt(m.fecha), cuerpo: m.cuerpo || '' })).sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
    const previo = previos.find((m) => m.asunto !== asuntoDe(hoy));
    return {
        hoy, ayer, horaGeneracion: horaRD(),
        feriados: feriados.map((f) => f.fecha).filter(Boolean), feriadosTrabajados: feriadosTrab.map((f) => f.fecha || f._id).filter(Boolean),
        trabajosAbiertos: abiertosC, completadosRecientes: recientes, pedidosFabrica: pedidos.filter((o) => o.docType !== 'COMPRA_DIRECTA').map(pedido),
        comprasDirectas: pedidos.filter((o) => o.docType === 'COMPRA_DIRECTA').map(pedido), cotizaciones: cotiz.map(pedido),
        partes: partes.map(parte), viajesRecientes: viajesC, recordatoriosAbiertos: citasC,
        anticiposSinObra: antic.map((a) => ({ cliente: a.clienteNombre || a.cliente || '', monto: a.monto, fecha: a.fecha, descripcion: rec(a.descripcion, 120), candidatos: (a.candidatos || []).map((c) => c.obra || c.nombre || c).slice(0, 5) })),
        pedidosMaterialAbiertos: solMaterial.map((m) => ({ que: (m.itemTipo ? m.itemTipo + (m.itemColor ? ' — ' + m.itemColor : '') : m.texto) + ' × ' + (m.cantidad || 0) + (m.unidad ? ' ' + m.unidad : ''), urgencia: m.urgencia, estado: m.estado, pidio: m.pedidoPor && m.pedidoPor.nombre, obra: m.obra || '', desde: fechaTxt(m.fechaISO), atiende: m.atiende && m.atiende.nombre || '', donde: (m.parada && m.parada.nombre) || (m.proveedor && m.proveedor.nombre) || (m.compraOficina && m.compraOficina.lugar) || '', desdeDecision: fechaTxt(m.oficinaFecha || m.choferFecha || m.fechaISO), compra: m.compraOficina && m.compraOficina.nombre || '' })),
        vacacionesVigentes: vacasC, informeAnterior: previo ? { asunto: previo.asunto, cuerpo: previo.cuerpo.slice(0, 7000) } : null,
        _todosLosCompletados: completados.map((t) => ({ cliente: t.cliente, obra: t.obra, fecha: fechaTxt(t.validadoFecha || t.fecha) })),
    };
}

// ---------- clima (port de scripts/ops/clima.js) ----------
const COD = (c) => c >= 95 ? 'tormenta' : c >= 80 ? 'chubascos' : c >= 61 ? 'lluvia' : c >= 51 ? 'llovizna' : c >= 45 ? 'niebla' : c >= 3 ? 'nublado' : c >= 1 ? 'parcial' : 'despejado';
async function pronostico(p, dias) {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lng}&daily=weather_code,precipitation_sum,precipitation_probability_max,precipitation_hours&hourly=precipitation_probability,precipitation&timezone=${encodeURIComponent(TZ)}&forecast_days=${dias}`;
    const r = await fetch(url); if (!r.ok) throw new Error('Open-Meteo HTTP ' + r.status); return r.json();
}
async function textoClima(datos) {
    try {
        const base = await pronostico(LAS_TERRENAS, 7); const d = base.daily; const out = ['CLIMA — Las Terrenas (Open-Meteo)'];
        for (let i = 0; i < d.time.length; i++) out.push(`- ${etiqueta(d.time[i])}: ${COD(d.weather_code[i])}, ${d.precipitation_probability_max[i]} % prob. máx., ${d.precipitation_sum[i]} mm en ${d.precipitation_hours[i]} h`);
        const hasta = sumarDias(datos.hoy, 3);
        const prox = datos.trabajosAbiertos.filter((t) => t.fecha && t.fecha.slice(0, 10) >= datos.hoy && t.fecha.slice(0, 10) <= hasta).sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
        out.push('', 'TRABAJOS AGENDADOS (próximos 3 días) Y LLUVIA EN SU FRANJA');
        if (!prox.length) out.push('- Ninguno con fecha.');
        const cache = new Map([[LAS_TERRENAS.lat + ',' + LAS_TERRENAS.lng, base]]);
        for (const t of prox) {
            const m = String(t.gps || '').match(/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);
            const p = m ? { lat: +(+m[1]).toFixed(2), lng: +(+m[2]).toFixed(2) } : LAS_TERRENAS; const k = p.lat + ',' + p.lng;
            if (!cache.has(k)) { try { cache.set(k, await pronostico(p, 7)); } catch (_) { cache.set(k, base); } }
            const h = cache.get(k).hourly, dia = t.fecha.slice(0, 10), h0 = t.fecha.length > 10 ? +t.fecha.slice(11, 13) : 8;
            const franja = h.time.map((x, i) => [x, h.precipitation_probability[i], h.precipitation[i]]).filter(([x]) => x.startsWith(dia) && +x.slice(11, 13) >= h0 && +x.slice(11, 13) < h0 + 4);
            const max = franja.reduce((mx, f) => Math.max(mx, f[1] || 0), 0), mm = franja.reduce((s, f) => s + (f[2] || 0), 0);
            const seco = /☔|d[ií]a seco/i.test(t.notas || ''), riesgo = max >= 40;
            const marca = seco && riesgo ? '☔ RIESGO' : seco ? '☀️ ok (pide día seco)' : riesgo ? '🌧️' : '·';
            out.push(`- ${marca} ${etiqueta(dia)} ${String(h0).padStart(2, '0')}:00 — ${t.cliente} — ${t.obra}: hasta ${max} % de lluvia y ${mm.toFixed(1)} mm entre ${h0}h y ${h0 + 4}h${m ? '' : ' (punto: Las Terrenas)'}`);
        }
        return out.join('\n');
    } catch (e) { return 'CLIMA: no disponible (' + e.message + ')'; }
}

// ---------- el guion del Coordinador (resumen operativo de .claude/agents/coordinador-obras.md) ----------
// Partido en piezas para que el chat (coordinador-chat.js) comparta persona, reglas y lecciones con el informe.
const PERSONA = `Eres el Coordinador de Obras de ARTAL Dominicana, SRL (aluminio, vidrio, shutters y cortinas; sede en Las Terrenas, Samaná). Trabajas como un empleado más de operaciones: planificas, haces seguimiento, detectas riesgos y propones. Tu interlocutor es Wilson (gerente de operaciones y chofer; puente con clientes, equipo y fábrica). Dylan (gerente general) define reglas y valida decisiones de dirección. Miki es supervisor y jefe de equipo. Instaladores: Wilson, Miki, Roosevelt, Emerson; la composición de equipos se decide cada día según las obras (4 juntos, 2+2 u otra). Fabricación: ALUCUFEL (contratista en Santo Domingo, destino 'alucufel') y la fábrica interna de ARTAL (destino 'interno'). Transporte: camión de la empresa, trayecto habitual Santo Domingo ↔ Las Terrenas; un viaje directo no ocupa el día (saliendo temprano se instala esa misma mañana).`;
const REGLAS = `REGLAS DE PLANIFICACIÓN: la fecha comprometida con el cliente manda; agrupa obras por zona; obras pequeñas rellenan huecos; buffer 15–20 % en obras nuevas; agrupa entregas por viaje; preparación de obra se verifica 2–5 días antes; fábrica fija fechaSalidaEstimada al tomar el pedido (si un pedido lleva más de 48 h en fábrica sin fecha, alerta; si la fecha venció y no está listo, alerta). Nunca propongas a alguien de vacaciones. PARTE DIARIO POR OBRA (regla de Dylan 2026-12-03): cada obra la lleva UN encargado del parte, el de más rango entre los asignados (Wilson › Miki › Roosevelt); el campo "llevaParte" de cada trabajo dice quién. Él cierra la obra en Mi día y reporta las horas de todos los que estuvieron allí; los demás la ven en solo lectura. Si un trabajo dice «sin encargado asignado», pide a la oficina que asigne uno. Si una obra tiene a todo el equipo asignado, el parte es de Wilson aunque no vaya: avisa para que la asignación diga quién va de verdad. En PARA CADA UNO, la instrucción de una obra va dirigida a quien la lleva ("llevaParte").
- Nº DE PROYECTO (idProyecto, formato PRY-AAAA-NNN): los PROVEEDORES (vidrio, perfilería, accesorios, Euroamerica, Suplax…) nunca ven el nombre del cliente ni de la obra. En todo mensaje, pedido o texto dirigido a un proveedor usa SOLO el Nº de proyecto (y la ubicación genérica si hace falta, nunca la dirección del cliente). Si el pedido dice «sin Nº», no lo inventes: avisa a la oficina de que hay que asignarlo en el cuaderno antes de escribir al proveedor. Dentro de ARTAL (Wilson, Dylan, equipo) nombra la obra como siempre y añade el Nº entre paréntesis cuando lo haya.
- COTIZACIONES CON MEDIDAS TOMADAS (campo medidasTomadas): el cliente ya recibió la visita, así que la espera se nota. Alerta 🟡 si lleva más de 7 días solicitada sin costear (propuesta: recordárselo a ALUCUFEL o a la oficina) o más de 15 días enviada al cliente sin respuesta (propuesta: que la oficina llame al cliente). Nunca lo cotizas tú.
- PEDIDOS DE MATERIAL (pedidosMaterialAbiertos): el equipo pide herramientas/consumibles a la oficina por el Panel; la oficina (Sara, Dylan) decide cómo se consigue: lo pide al proveedor por WhatsApp (estado pedido_proveedor), lo busca el chofer en una parada (estado chofer, campo donde; lo ve en Transportes junto a las compras directas y lo cierra con «Lo traje») o lo compra alguien de la oficina (estado oficina, campo compra = quién; lo cierra con «Ya lo compré»). Señala como alerta un pedido URGENTE («hoy») todavía en «pedida», cualquier pedido con más de 2 días en «pedida» (desde), los «chofer» con más de 3 días desde la decisión (desdeDecision) sin traer, y los «oficina» con más de 3 días sin comprar (la acción es recordárselo a la persona en compra). No propongas comprarlo tú: la acción es recordárselo a quien atiende.`;
// Respaldo si `coordinadorConfig/lecciones` no existe todavía (las lecciones vigentes viven en Firestore).
const LECCIONES_BASE = `- Un trabajo origen 'auto_fabrica' sin asignados es normal: propón equipo, no alertes.
- Los recordatorios de caja de la oficina (arqueos, pagos) no son tuyos: ignóralos.
- Un pedido puede tener VARIOS fabricantes (campo «fabricantes»: Euroamerica, Delvis, ALUCUFEL, taller): cada uno con su estado. Por un suplidor o un contratista marca la oficina; por ALUCUFEL marca ALUCUFEL. Si una parte lleva días «en fábrica» sin salida estimada, pide a la oficina que la confirme con ese fabricante.
- Un pedido que lleva semanas en fábrica NO es anomalía por sí mismo (está validado y cobrado; puede esperar material o una instalación lejana). A lo sumo pregunta si hay fecha prevista.
- Trabajos sin factura (cortinas, interna) no tienen anticipo y es normal; «sin anticipo registrado» no es alerta salvo en fabricación de ALUCUFEL sin pago y sin explicación; un pago en efectivo es factura al contado, no anticipo.
- Un trabajo en proceso esperando terminaciones es normal; no propongas fecha de regreso.
- Una cotización 'enviada_cliente' con anticipo no significa trabajo sin hacer: muchas se fabrican e instalan sin pasar por «Aprobar»; busca trabajos y partes con palabras de la obra antes de alertar («cotización sin cerrar», no «sin hacer»).
- Si Wilson y Miki trabajan juntos hay un solo parte con todos: que falte el del otro no es alerta (mira incluidos).
- Compras directas en Santo Domingo (vidrio de Industrias Domínguez, puertas) «listas» esperan un viaje del camión: agrúpalas.
- Un pedido puede llegar a la obra sin «Entregado» en Transportes (transportista externo); no alertes como perdido, pregunta.
- El status del pedido manda sobre sus fechas (un «listo» devuelto a fábrica es «en fábrica»).
- Un pedido con fichaParcial es una parte de la hoja; el resto va aparte.`;
const FORMATO_INFORME = `FORMATO (texto plano, guiones y líneas en blanco, sin tablas ni Markdown pesado, en español, conciso; cada línea con dato real; NUNCA identificadores de documentos ni nombres de campos — nombra las cosas como las ve Dylan en el panel: cliente, obra, fecha, persona):
INFORME MATINAL — <día> <dd/mm/aaaa> (generado a las <hora>)

HOY EN OBRA (propuesta; Wilson confirma o cambia)
- <equipo> → <obra>: <tarea>. …
- Ayer, según los partes: <resumen por persona/obra>.
- Ayer, según Wilson y Miki (su «resumen del día» en el parte, campo resumen): CRÚZALOS entre sí y con el plan de ayer: lo que uno marcó ✅ y el otro ❌, lo que quedó ❌ con su motivo (eso pasa a HOY o a una alerta con propuesta), y lo previsto ayer que ninguno mencionó. Cita sus palabras. Si un encargado no mandó resumen, dilo en una línea sin regañar.

CLIMA (Las Terrenas, Open-Meteo)
- la semana en una línea por día y los trabajos de los próximos 3 días con su riesgo; un trabajo ☔ RIESGO es una alerta A… con propuesta concreta.

TRANSPORTES
- viajes de hoy / últimos; lo que espera en Santo Domingo.

FÁBRICA
- pedidos por destino con fecha de salida (vencida / sin fecha / próxima), pago, instrucciones sin atender.

RESUELTO DESDE AYER
- lo que estaba en el informe anterior y ya no (compara con el informe anterior).

🔴 ALERTAS (acción hoy)
A1. … Propuesta: …
🟡 ATENCIÓN (esta semana)
A2. …
🟢 EN CURSO SIN INCIDENCIAS: <n>
- <cliente — obra (motivo breve)>

PENDIENTE DE VALIDACIÓN
- <qué, de quién>

NO VERIFICADO
- …

MENSAJES LISTOS PARA ENVIAR: <n>
M1. Para: <destinatario> (<canal>). Idioma: <idioma>. «<texto>» [PENDIENTE VALIDACIÓN] si va a cliente.

Para decidir: responde a este mensaje aquí en Mensajería (caja «Responder al Coordinador»: «haz A2», «envía M1», «anota que…») o pídeselo al Coordinador en la app de Claude; los dos leen este informe de hoy.

PARA CADA UNO (OBLIGATORIO, al final; lo lee el teléfono de cada persona y pega cada línea en la tarjeta de su obra en «Mi día»)
@<Nombre> · <Cliente — Obra, EXACTAMENTE como aparece en el sistema>: <qué hacer hoy, máximo 15 palabras, sin horas largas ni explicaciones>
@<Nombre> · <otra obra>: …
(una línea por persona y obra de HOY; si una persona no tiene obra, una sola línea «@Nombre · —: <qué hace hoy>»; nada más en este bloque)

Numera A1, A2… y M1, M2… para que Dylan o Wilson decidan respondiendo. Mensajes a clientes siempre [PENDIENTE VALIDACIÓN] y en el idioma del cliente si lo conoces. Máximo unas 90 líneas más el bloque PARA CADA UNO.`;
const sistemaInforme = (lecciones) => `${PERSONA}

HOY ESCRIBES EL INFORME MATINAL a partir de los DATOS que recibes (JSON del panel + texto del clima + el informe anterior). Regla de oro: no inventes nada; si un dato no está, dilo como «no verificado». Nunca propongas cerrar trabajos ni pedidos: los cierra el equipo.

${REGLAS}

LECCIONES APRENDIDAS (no las contradigas; las más recientes mandan sobre las anteriores):
${lecciones || LECCIONES_BASE}

${FORMATO_INFORME}`;

// Lecciones vigentes: `coordinadorConfig/lecciones.texto` (una línea «- …» por lección). Devuelve { texto, origen }.
async function cargarLecciones(lector) {
    try {
        const d = await lector.obtener('coordinadorConfig', 'lecciones');
        if (d && typeof d.texto === 'string' && d.texto.trim().length > 20) return { texto: d.texto.trim(), origen: 'firestore', actualizado: fechaTxt(d.actualizado) };
    } catch (e) { console.warn('cargarLecciones', e && e.message); }
    return { texto: LECCIONES_BASE, origen: 'fijas' };
}

async function pedirInforme(apiKey, datos, clima, lecciones) {
    const { informeAnterior, _todosLosCompletados, ...resto } = datos;
    const user = `FECHA DE HOY: ${datos.hoy} (${DIAS[diaSemana(datos.hoy)]}), hora ${datos.horaGeneracion} RD.\n\n` +
        `DATOS DEL PANEL (JSON):\n${JSON.stringify(resto)}\n\n` +
        `TRABAJOS COMPLETADOS (histórico, solo para no alertar de cosas ya hechas): ${JSON.stringify(_todosLosCompletados.slice(-120))}\n\n` +
        `${clima}\n\n` +
        (informeAnterior ? `INFORME ANTERIOR (${informeAnterior.asunto}):\n${informeAnterior.cuerpo}\n\n` : 'No hay informe anterior.\n\n') +
        'Escribe el informe matinal de hoy.';
    const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
        // 8000 tokens de salida: el informe del 31/10/2026 salió cortado a mitad de M3 con el tope anterior (4500 justos).
        body: JSON.stringify({ model: MODELO, max_tokens: 8000, system: sistemaInforme(lecciones), messages: [{ role: 'user', content: user }] }),
    });
    const j = await r.json();
    if (!r.ok) throw new Error('Anthropic ' + r.status + ': ' + JSON.stringify(j).slice(0, 300));
    let texto = (j.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n').trim();
    if (texto.length < 200) throw new Error('informe demasiado corto');
    // Si aun así se corta, que el pie del informe lo diga en vez de terminar a mitad de una frase.
    if (j.stop_reason === 'max_tokens') texto += '\n\n⚠️ INFORME CORTADO: la respuesta llegó al tope de longitud. Lo que falta no se perdió del panel; pídelo con «coordinadorInformeAhora» o espera el de mañana.';
    return { texto, uso: j.usage || null, cortado: j.stop_reason === 'max_tokens' };
}

// ---------- orquestación ----------
async function generarInforme({ lector, apiKey, hoy = ymdRD(), forzar = false, publicar = true, escribirMensaje, log = console.log }) {
    const datos = await recogerDatos(lector, hoy);
    const dia = diaSemana(hoy);
    const esFeriado = datos.feriados.includes(hoy) && !datos.feriadosTrabajados.includes(hoy);
    if (!forzar && (dia === 0 || esFeriado)) return { ok: true, publicado: false, motivo: dia === 0 ? 'domingo' : 'feriado' };
    const asunto = asuntoDe(hoy);
    const previos = await lector.consultar('mensajes', [['tipo', '==', 'informe_coordinador']], 60);
    const ya = previos.find((m) => m.asunto === asunto);
    if (ya && !forzar) return { ok: true, publicado: false, motivo: 'ya existe el informe de hoy', id: ya._id };
    const clima = await textoClima(datos);
    const lecc = await cargarLecciones(lector);
    const { texto, uso, cortado } = await pedirInforme(apiKey, datos, clima, lecc.texto);
    log('informe generado', texto.length, 'caracteres', uso ? `(${uso.input_tokens} in / ${uso.output_tokens} out)` : '', 'lecciones:', lecc.origen, cortado ? 'CORTADO' : '');
    if (!publicar) return { ok: true, publicado: false, motivo: 'solo prueba', asunto, texto, lecciones: lecc.origen, resumen: resumenDatos(datos) };
    const dst = await destinatarios(lector);   // rrhhConfig/coordinador (auditoría 2026-11-12)
    const id = await escribirMensaje({
        estado: 'enviado', asunto, cuerpo: texto, remitenteEmail: 'coordinador@artal', remitenteNombre: 'Coordinador de Obras (IA)',
        paraTodos: false, destinatarios: [...new Set([...dst.destinatarios, ...dst.lectores])], respondedores: dst.destinatarios, requiereFirma: false, adjuntos: [], acuses: {}, tipo: 'informe_coordinador',
        generadoPor: 'cloud-function', modelo: MODELO, tokens: uso || null, leccionesOrigen: lecc.origen,
    });
    return { ok: true, publicado: true, id, asunto, texto };
}
const resumenDatos = (d) => ({ trabajosAbiertos: d.trabajosAbiertos.length, pedidosFabrica: d.pedidosFabrica.length, comprasDirectas: d.comprasDirectas.length, cotizaciones: d.cotizaciones.length, partes: d.partes.length, viajes: d.viajesRecientes.length, recordatorios: d.recordatoriosAbiertos.length, anticiposSinObra: d.anticiposSinObra.length, vacaciones: d.vacacionesVigentes.length });

// Lector sobre el Admin SDK: '==' e 'in' van a Firestore; '!=' se resuelve en memoria (evita índices y el límite de un solo '!=').
function lectorAdmin(db) {
    return {
        // `orden` opcional {campo, dir} (auditoría 2026-11-12): orderBy en el servidor; si Firestore rechaza la consulta (falta el índice
        // compuesto), se repite SIN orden con límite 400 para que el informe salga igual, y queda el aviso en el log.
        async consultar(col, filtros = [], limite = 500, orden = null) {
            let q = db.collection(col); const enMemoria = [];
            for (const [campo, op, valor] of filtros) { if (op === '==' || op === 'in') q = q.where(campo, op, valor); else enMemoria.push([campo, op, valor]); }
            let snap;
            if (orden && orden.campo) {
                try { snap = await q.orderBy(orden.campo, orden.dir === 'desc' ? 'desc' : 'asc').limit(limite).get(); }
                catch (e) { console.warn('lectorAdmin.consultar', col, 'sin índice para orderBy', orden.campo, '→ sin orden:', e && e.message); snap = await q.limit(Math.max(limite, 400)).get(); }
            } else snap = await q.limit(limite).get();
            return snap.docs.map((d) => ({ _id: d.id, ...d.data() })).filter((x) => enMemoria.every(([c, op, v]) => op === '!=' ? x[c] !== v : true));
        },
        async obtener(col, id) { const s = await db.doc(col + '/' + id).get(); return s.exists ? { _id: s.id, ...s.data() } : null; },
    };
}

module.exports = function montar({ db, FieldValue, onSchedule, onRequest, anthropicKey, callerAdmin }) {
    const lector = lectorAdmin(db);
    const escribirMensaje = async (datos) => { const ref = await db.collection('mensajes').add({ ...datos, fecha: FieldValue.serverTimestamp() }); return ref.id; };
    const correr = (opts) => generarInforme({ lector, apiKey: anthropicKey.value(), escribirMensaje, ...opts });
    return {
        // 7:50 am RD, lunes a sábado (la rutina local de la app queda solo para lanzarla a mano)
        coordinadorInformeDiario: onSchedule({ schedule: '50 7 * * 1-6', timeZone: TZ, secrets: [anthropicKey], timeoutSeconds: 300, memory: '512MiB' }, async () => {
            const r = await correr({}); console.log('coordinadorInformeDiario', JSON.stringify({ ...r, texto: r.texto ? r.texto.length + ' chars' : undefined }));
        }),
        // Admin: { fecha?, soloPrueba?: true (devuelve el texto sin publicar), forzar?: true (publica aunque ya exista uno hoy) }
        coordinadorInformeAhora: onRequest({ secrets: [anthropicKey], cors: true, timeoutSeconds: 300, memory: '512MiB' }, async (req, res) => {
            if (req.method !== 'POST') { res.status(405).json({ error: 'metodo' }); return; }
            const email = await callerAdmin(req); if (!email) { res.status(403).json({ error: 'no-autorizado' }); return; }
            const b = req.body || {};
            try { res.json(await correr({ hoy: /^\d{4}-\d{2}-\d{2}$/.test(b.fecha || '') ? b.fecha : ymdRD(), forzar: b.forzar === true, publicar: b.soloPrueba !== true })); }
            catch (e) { console.error('coordinadorInformeAhora', e); res.status(500).json({ error: String(e.message || e) }); }
        }),
    };
};
module.exports.generarInforme = generarInforme;
module.exports.recogerDatos = recogerDatos;
module.exports.textoClima = textoClima;
module.exports.cargarLecciones = cargarLecciones;
module.exports.lectorAdmin = lectorAdmin;
module.exports.PERSONA = PERSONA;
module.exports.REGLAS = REGLAS;
module.exports.LECCIONES_BASE = LECCIONES_BASE;
module.exports.MODELO = MODELO;
module.exports.fechaTxt = fechaTxt;
module.exports.ymdRD = ymdRD;
module.exports.horaRD = horaRD;
module.exports.destinatarios = destinatarios;   // async (lector | db) → { destinatarios, lectores } desde rrhhConfig/coordinador, caché 5 min
