const crypto = require('crypto');
const { onDocumentCreated, onDocumentWritten } = require('firebase-functions/v2/firestore');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { onRequest } = require('firebase-functions/v2/https');
const { defineSecret, defineString } = require('firebase-functions/params');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue, Timestamp, FieldPath } = require('firebase-admin/firestore');
const { getMessaging } = require('firebase-admin/messaging');
const { getAuth } = require('firebase-admin/auth');

initializeApp();
const db = getFirestore();

// enviarRecordatorios corre cada 5 minutos (ver más abajo) — un recordatorio "a la hora" (0 min
// antes) solo está "vigente" en el instante exacto del evento, así que sin margen el tick de
// las 5 min casi siempre lo agarra unos minutos DESPUÉS de la hora y lo marca como enviado sin
// mandar el push (por el filtro `ahora <= fecha`). Este margen deja mandarlo igual si el tick
// cae poco después de la hora, sin reabrir recordatorios de eventos realmente viejos.
const GRACE_MS = 15 * 60000;

// Tokens FCM de un usuario: TODOS sus dispositivos (mapa `fcmTokens` {hash: {token, dispositivo,
// fecha}}) más el `fcmToken` suelto de versiones anteriores. Devuelve [{token, key}] sin repetidos
// (`key` = clave del mapa, o 'legacy' para el suelto) para poder borrar el que muera.
function tokensDeDoc(data) {
    const out = [], vistos = new Set();
    const mapa = (data && data.fcmTokens && typeof data.fcmTokens === 'object') ? data.fcmTokens : {};
    for (const [key, v] of Object.entries(mapa)) { const t = v && v.token; if (t && !vistos.has(t)) { vistos.add(t); out.push({ token: t, key }); } }
    if (data && data.fcmToken && !vistos.has(data.fcmToken)) out.push({ token: data.fcmToken, key: 'legacy' });
    return out;
}
async function tokensDe(email) {
    if (!email) return [];
    const s = await db.collection('usuarios').doc(email).get();
    return s.exists ? tokensDeDoc(s.data()) : [];
}
// Borra de usuarios/{email} un token que FCM reporta como muerto (dispositivo que desinstaló la app,
// permiso revocado, token rotado…). Así la lista se limpia sola y no se acumulan tokens inútiles.
async function purgarToken(email, entry) {
    if (!email || !entry) return;
    try {
        const upd = {};
        if (entry.key === 'legacy') upd.fcmToken = FieldValue.delete();
        else upd['fcmTokens.' + entry.key] = FieldValue.delete();
        await db.collection('usuarios').doc(email).update(upd);
        console.log('token muerto eliminado', email, entry.key);
    } catch (e) { console.warn('purgarToken', email, e && e.message); }
}
const TOKEN_MUERTO = new Set(['messaging/registration-token-not-registered', 'messaging/invalid-registration-token', 'messaging/invalid-argument']);
// Manda un push a TODOS los dispositivos de un usuario y limpia los tokens muertos.
async function enviarPushUsuario(email, title, body, url) {
    const entries = await tokensDe(email);
    for (const en of entries) {
        try { await getMessaging().send(buildPush(en.token, title, body, url)); }
        catch (e) { console.error('enviarPushUsuario', email, e && e.code); if (e && TOKEN_MUERTO.has(e.code)) await purgarToken(email, en); }
    }
}

// Tokens FCM de TODOS los usuarios que tengan alguno de los roles indicados (rol puede ser string
// o array). Solo devuelve los que ya activaron notificaciones (tienen fcmToken). `admin` NO se
// incluye automáticamente — se pasa explícito si se quiere avisar también a gerencia.
async function tokensPorRol(...roles) {
    const snap = await db.collection('usuarios').get();
    const tokens = [];
    snap.docs.forEach((d) => {
        const data = d.data();
        const rol = data.rol;
        const rolesU = Array.isArray(rol) ? rol : [rol];
        if (data.cuentaPrueba === true || data.activo === false) return;   // F3: las cuentas espejo de gerencia y las inactivas no reciben avisos del equipo
        if (roles.some((r) => rolesU.includes(r))) tokensDeDoc(data).forEach((en) => tokens.push({ ...en, email: d.id }));
    });
    return tokens;
}

// Arma el mensaje push. Incluye SIEMPRE un bloque `notification` (no solo `data`): iOS/Safari
// necesita ese bloque para mostrar el título/cuerpo reales — sin él muestra un aviso genérico
// ("from ARTAL — Panel de Control"). También va `data` (para el service worker y el click) y
// `webpush` con el enlace de apertura.
const BASE_URL = 'https://artaldomrd-sudo.github.io/mesures-artel/';
function buildPush(token, title, body, url) {
    const b = body || '';
    const link = BASE_URL + (url || 'ops/index.html');
    return {
        token,
        notification: { title: title || 'ARTAL Operaciones', body: b },
        data: { title: title || 'ARTAL Operaciones', body: b, url: url || 'ops/index.html' },
        webpush: {
            notification: { title: title || 'ARTAL Operaciones', body: b, icon: BASE_URL + 'logo.png' },
            fcmOptions: { link }
        }
    };
}
async function enviarPush(token, title, body, url) {
    try { await getMessaging().send(buildPush(token, title, body, url)); }
    catch (e) { console.error('enviarPush', e); }
}
// Acepta strings (token suelto) o {token, key, email} (de tokensPorRol): con email se purgan los muertos.
async function pushATokens(tokens, title, body, url) {
    const vistos = new Set();   // F3: un mismo token (misma persona con dos roles) recibe el aviso una sola vez
    tokens = (tokens || []).filter((t) => { const k = typeof t === 'string' ? t : (t && t.token); if (!k || vistos.has(k)) return false; vistos.add(k); return true; });
    for (const t of tokens) {
        if (typeof t === 'string') { await enviarPush(t, title, body, url); continue; }
        try { await getMessaging().send(buildPush(t.token, title, body, url)); }
        catch (e) { console.error('pushATokens', t.email, e && e.code); if (t.email && e && TOKEN_MUERTO.has(e.code)) await purgarToken(t.email, t); }
    }
}

// Comentarios del instalador (array `comentariosInstalador` en `orders` y en `instalaciones`):
// devuelve los que se agregaron entre before y after (solo los NUEVOS, para no repetir en cada edición).
function comentariosNuevos(before, after) {
    const a = Array.isArray(after && after.comentariosInstalador) ? after.comentariosInstalador : [];
    const b = Array.isArray(before && before.comentariosInstalador) ? before.comentariosInstalador : [];
    return a.length > b.length ? a.slice(b.length) : [];
}
// Conversación de la obra (instalador ↔ gerencia). Cada mensaje nuevo avisa por push al OTRO lado:
// si lo escribió gerencia (`deRol:'gerencia'`) → a los instaladores asignados a esa obra (si no hay
// asignados, a todos los instaladores); si lo escribió un instalador → a gerencia (rol admin).
// Nunca al autor. El Panel de Control (ops/index.html) muestra además los del instalador en su centro
// de notificaciones; ops/instalacion.html muestra el hilo completo y los no leídos.
// `urlObra` (2026-11-28): el push abre directamente esa obra en Instalación (?job= / ?order=), también para gerencia.
async function avisarComentarioInstalador(nuevos, lugar, docData, urlObra) {
    for (const c of nuevos) {
        const autor = (c && c.email) || '';
        const texto = String((c && c.texto) || '').slice(0, 140);
        if (c && c.deRol === 'gerencia') {
            const d = docData || {};
            const asig = (Array.isArray(d.asignados) && d.asignados.length ? d.asignados.map((a) => a && a.email)
                : Array.isArray(d.asignadosInstalador) && d.asignadosInstalador.length ? d.asignadosInstalador.map((a) => a && a.email)
                : [d.instaladorEmail, d.asignadoInstaladorEmail]).filter(Boolean);
            let tokens = await tokensPorRol('instalador', 'ayudante');
            if (asig.length) tokens = tokens.filter((t) => asig.includes(t.email));
            tokens = tokens.filter((t) => t.email !== autor);
            await pushATokens(tokens, '💬 ' + ((c && c.nombre) || 'Oficina') + ' te escribió', lugar + ': ' + texto, urlObra || 'ops/instalacion.html');
        } else {
            const tokens = (await tokensPorRol('admin')).filter((t) => t.email !== autor);
            const nFotos = Array.isArray(c && c.fotos) ? c.fotos.length : 0;
            const cuerpo = lugar + ': ' + (texto && texto !== '📷' ? texto : '') + (nFotos ? (texto && texto !== '📷' ? ' · ' : '') + '📷 ' + nFotos + ' foto' + (nFotos > 1 ? 's' : '') : '');
            await pushATokens(tokens, '💬 ' + ((c && c.nombre) || 'Instalador') + ' escribió en obra', cuerpo, urlObra || 'ops/index.html');
        }
    }
}

// Una cita/recordatorio puede tener VARIAS personas asignadas (`asignados: [{email,nombre}]`,
// ver ops/calendario.html) — antes solo admitía una (`asignadoEmail`/`asignadoNombre`). Se
// mantiene compatibilidad con citas viejas que todavía tienen solo el campo singular.
function emailsAsignados(cita) {
    if (Array.isArray(cita.asignados) && cita.asignados.length) {
        return cita.asignados.map((a) => a && a.email).filter(Boolean);
    }
    return cita.asignadoEmail ? [cita.asignadoEmail] : [];
}

// Se dispara al crear una cita en ops/calendario.html. Manda un push (solo "data", el service
// worker en sw.js decide cómo mostrarlo) a cada persona asignada — o al gerente que la creó, si
// la cita es para él mismo. No hace nada con quien nunca activó notificaciones (sin fcmToken
// guardado en usuarios/{email}).
exports.enviarNotificacionCita = onDocumentCreated('citas/{citaId}', async (event) => {
    const cita = event.data.data();
    if (cita.generadaPorServidor === true) return;   // (M17) la repetición automática de un recordatorio no es una cita nueva: sus avisos los manda enviarRecordatorios
    const emails = emailsAsignados(cita);
    if (!emails.length) return;

    const fecha = cita.fecha && cita.fecha.toDate ? cita.fecha.toDate() : null;
    const fechaTexto = fecha
        ? fecha.toLocaleString('es-DO', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Santo_Domingo' })
        : '';
    const lugar = [cita.cliente, cita.obra].filter(Boolean).join(' — ');
    // Un aviso para el equipo de instalación abre SU pantalla (Trabajo en Obra), no el calendario
    // (que es solo de gerencia). Los de gerencia siguen abriendo el calendario.
    const urlDestino = cita.asignadoA === 'instalador' ? 'ops/instalacion.html' : 'ops/calendario.html';

    for (const email of emails) {
        // Una cita creada por el sistema puede traer su propio título/enlace (ej. «💳 Pagar pedido pendiente», 2026-11-03).
        await enviarPushUsuario(email, cita.pushTitulo || ('Nueva cita: ' + (cita.titulo || 'Sin título')), cita.pushCuerpo || [fechaTexto, lugar].filter(Boolean).join(' · '), cita.pushUrl || urlDestino);
    }
});

// Se dispara al crear una solicitud desde el formulario del sitio web (la muestra
// ops/solicitudes.html). Avisa por push a todo el personal de gerencia (rol admin) que tenga las
// notificaciones activadas. La colección `usuarios` es chica, así que se leen todos y se filtra
// en memoria (el rol puede ser string o array).
exports.enviarNotificacionSolicitud = onDocumentCreated('solicitudesWeb/{id}', async (event) => {
    const s = event.data.data();
    const cuerpo = [s.tipo, s.nombre, s.telefono].filter(Boolean).join(' · ');
    // (auditoría 2026-11-12) misma regla que el resto de los avisos a gerencia: tokensPorRol salta espejos e inactivos.
    await pushATokens(await tokensPorRol('admin'), 'Nueva solicitud web' + (s.tipo ? ': ' + s.tipo : ''), cuerpo || 'Un cliente pidió cotización desde el sitio web', 'ops/solicitudes.html');
});

// Avisa por push a cada ROL cuando un pedido entra a su cola — SOLO al rol que le corresponde:
//   status 'solicitada' (destino ALUCUFEL) → contratista (cotización de costo)
//   status 'pendiente_fabrica' (ALUCUFEL) → fabrica ; (interno) → admin (fábrica interna)
//   status 'listo_para_cargar'/'parcialmente_listo' → chofer + instalador (listo para cargar/instalar)
//   comentarioParaFabrica nuevo (instrucción de oficina) → fabrica (+ admin si es interno)
// Se dispara con cualquier escritura, pero solo notifica cuando el disparador REALMENTE cambió
// (status distinto al anterior, o instrucción recién puesta) — así no repite en ediciones sueltas.
// ---------- Trabajo de instalación AUTOMÁTICO al quedar listo en fábrica (usuario 2026-10-01) ----------
// Antes gerencia tenía que «Agendar» cada pedido a mano para que existiera el trabajo (y con él las horas, el informe de
// cierre, la encuesta y el cierre del pedido). Ahora, cuando un pedido de fabricación pasa a listo_para_cargar /
// parcialmente_listo, se crea solo un trabajo «sin fecha, por programar» enlazado al pedido; el equipo lo toma, lo
// arranca con «Empezamos hoy» y lo completa. Si ya hay un trabajo ABIERTO de la misma obra (regla mismaObra), el pedido se
// engancha a ese (`orderIds[]`) en vez de crear otro. Compras directas y pedidos «solo recoger» no generan trabajo.
exports.instalacionAlListo = onDocumentWritten('orders/{id}', async (event) => {
    const after = event.data.after.exists ? event.data.after.data() : null; if (!after) return;
    const before = event.data.before.exists ? event.data.before.data() : {};
    const LISTO = ['listo_para_cargar', 'parcialmente_listo'];
    const id = event.params.id;
    /* (Dylan 2026-12-15, todo conectado) El instalador que la oficina pone en el PEDIDO (Fábrica interna / Historial) pasa al TRABAJO
       enlazado si este todavía no tiene equipo. Caso real Lomita Maravilla: el trabajo nació sin equipo, luego asignaron a Wilson en el
       pedido y el trabajo quedó agendado para el día siguiente «sin equipo». Solo rellena, nunca pisa un equipo ya puesto en el trabajo. */
    try {
        const asigA = JSON.stringify(after.asignadosInstalador || []), asigB = JSON.stringify(before.asignadosInstalador || []);
        if (asigA !== asigB && Array.isArray(after.asignadosInstalador) && after.asignadosInstalador.some((a) => a && a.email && !a.externo)) {
            const [q1, q2] = await Promise.all([db.collection('instalaciones').where('orderId', '==', id).get(), db.collection('instalaciones').where('orderIds', 'array-contains', id).get()]);
            const vistos = new Set();
            for (const d of [...q1.docs, ...q2.docs]) {
                if (vistos.has(d.id)) continue; vistos.add(d.id);
                const j = d.data(); if ((j.estado || 'pendiente') === 'completado') continue;
                if ((Array.isArray(j.asignados) && j.asignados.length) || j.instaladorEmail) continue;
                const asig = after.asignadosInstalador.filter((a) => a && a.email && !a.externo).map((a) => ({ email: String(a.email).toLowerCase(), nombre: a.nombre || '' }));
                await d.ref.update({ asignados: asig, instaladorEmail: asig[0].email, instaladorNombre: asig[0].nombre });
                await db.collection('movimientosInstalaciones').add({ instalacionId: d.id, cliente: j.cliente || '', obra: j.obra || '', estado: j.estado || 'pendiente', nota: 'Equipo copiado del pedido: ' + asig.map((a) => a.nombre || a.email).join(', '), por: 'Sistema ARTAL', porEmail: '', fecha: FieldValue.serverTimestamp() });
            }
        }
    } catch (e) { console.error('instalacionAlListo equipo', id, e); }
    /* (Dylan 2026-12-27, casos Mauro y Shirley) El pedido se cierra o pasa a «solo recoger» y su trabajo automático seguía abierto en
       Instalación. Regla: un trabajo creado solo (auto_fabrica) que NUNCA arrancó (sin fecha, sin equipo, sin misiones, sin mensajes ni
       fotos) se quita con copia en la papelera cuando su pedido de FÁBRICA se completa o cualquier pedido suyo se marca «solo recoger».
       Si el trabajo ya tiene vida (lo tomó alguien, hay conversación, misiones, fecha) NO se toca: se deja un movimiento para que la
       oficina decida. Una compra directa que se completa al entregarse NO cuenta (ahí todavía falta instalar). */
    const esFab = String(after.docType || '').indexOf('FAB') === 0;
    const cerradoAhora = (esFab && after.status === 'completado' && before.status !== 'completado') || (after.sinInstalacion === true && before.sinInstalacion !== true);
    if (cerradoAhora) {
        try {
            const [q1, q2] = await Promise.all([db.collection('instalaciones').where('orderId', '==', id).get(), db.collection('instalaciones').where('orderIds', 'array-contains', id).get()]);
            const vistos = new Set();
            for (const d of [...q1.docs, ...q2.docs]) {
                if (vistos.has(d.id)) continue; vistos.add(d.id);
                const j = d.data(); if ((j.estado || 'pendiente') === 'completado') continue;
                const otrosPedidos = (j.orderIds || []).filter((x) => x && x !== id);
                const lugar = [j.cliente, j.obra].filter(Boolean).join(' — ');
                const sinVida = j.origen === 'auto_fabrica' && (j.estado || 'pendiente') === 'pendiente' && !j.fecha && !j.inicioReal && !(Array.isArray(j.asignados) && j.asignados.length) && !(Array.isArray(j.misiones) && j.misiones.length) && !(Array.isArray(j.comentariosInstalador) && j.comentariosInstalador.length) && !(Array.isArray(j.fotos) && j.fotos.length);
                const motivo = after.sinInstalacion === true ? 'el pedido se marcó «solo recoger» (sin instalación)' : 'el pedido de fábrica se cerró';
                if (sinVida && !otrosPedidos.length) {
                    const aISO = (v) => (v && typeof v.toDate === 'function') ? v.toDate().toISOString() : (Array.isArray(v) ? v.map(aISO) : (v && typeof v === 'object') ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, aISO(x)])) : v);
                    await db.collection('papelera').add({ tipo: 'eliminado', coleccion: 'instalaciones', docId: d.id, resumen: ('Trabajo automático «' + lugar + '» sin arrancar: ' + motivo).slice(0, 200), datos: aISO(j), cliente: String(j.cliente || '').slice(0, 120), obra: String(j.obra || '').slice(0, 120), por: 'Sistema ARTAL', porEmail: '', pantalla: 'functions/instalacionAlListo', motivo: motivo, fecha: FieldValue.serverTimestamp() });
                    await d.ref.delete();
                    await db.collection('movimientosInstalaciones').add({ instalacionId: d.id, cliente: j.cliente || '', obra: j.obra || '', estado: 'eliminado', nota: 'Trabajo automático quitado (copia en la papelera): ' + motivo + ' sin que el trabajo arrancara.', por: 'Sistema ARTAL', porEmail: '', fecha: FieldValue.serverTimestamp() });
                    console.log('instalacionAlListo: trabajo sin vida', d.id, 'quitado:', motivo);
                } else {
                    await d.ref.update({ pedidoCerradoAviso: FieldValue.serverTimestamp() });
                    await db.collection('movimientosInstalaciones').add({ instalacionId: d.id, cliente: j.cliente || '', obra: j.obra || '', estado: j.estado || 'pendiente', nota: 'Aviso: ' + motivo + ' y este trabajo sigue abierto' + (otrosPedidos.length ? ' (tiene otros pedidos)' : '') + '. Si la obra terminó, márcala «Obra terminada»; si no, sigue como está.', por: 'Sistema ARTAL', porEmail: '', fecha: FieldValue.serverTimestamp() });
                }
            }
        } catch (e) { console.error('instalacionAlListo cierre', id, e); }
    }
    if (!LISTO.includes(after.status) || LISTO.includes(before.status)) return;
    if (after.sinInstalacion === true || after.instalado === true) return;
    /* (Dylan 2026-12-27, caso Shirley) Un pedido RESTAURADO desde la papelera (o copiado) vuelve a escribirse de golpe con status «listo»:
       para el trigger parece recién listo y creaba un segundo trabajo. Si el documento nace ya entregado / en ruta / instalado, o con una
       fecha de «listo» de hace más de un día, no es un pedido nuevo: no se crea trabajo; como mucho se engancha a uno abierto de la obra. */
    const nace = !event.data.before.exists;
    const listoViejo = after.fechaListoParaCargar && typeof after.fechaListoParaCargar.toMillis === 'function' && (Date.now() - after.fechaListoParaCargar.toMillis()) > 24 * 3600 * 1000;
    const restaurado = nace && (after.entregado === true || after.enRuta === true || after.fechaEntregado || after.fechaEnRuta || listoViejo);
    // (Dylan 2026-12-25, caso Jean Louis: 4 rollers comprados a un proveedor para la cotización del cliente, entregados por Transportes e
    // instalados por Wilson sin que existiera trabajo → no pudo cargarlo en el parte). Una compra directa VINCULADA a un pedido o
    // cotización de un cliente es material que hay que instalar: crea (o engancha) el trabajo como un pedido de fábrica. Las compras
    // sueltas (almacén, tubos, repartos entre obras) siguen sin trabajo.
    if (after.docType === 'COMPRA_DIRECTA') {
        // (Dylan 2026-12-27) La compra DICE qué es al registrarla (ops/compras.html, «¿Qué es esta compra?»): `instalacion` = 'ninguna' (material,
        // sin trabajo) | 'nueva' (un trabajo en sí → se crea / engancha) | 'existente' (material para un trabajo abierto → `trabajoId`, se
        // vincula). Compras viejas sin el campo: vinculadas a un pedido = 'nueva' (regla del 25/12), sueltas = nada.
        const modo = after.instalacion || (after.pedidoVinculadoId ? 'nueva' : 'ninguna');
        if (modo === 'ninguna') return;
        if (modo === 'existente') {
            if (after.trabajoId) {
                try {
                    const t = await db.doc('instalaciones/' + after.trabajoId).get();
                    if (t.exists) { await t.ref.update({ orderIds: FieldValue.arrayUnion(id), ...(t.data().orderId ? {} : { orderId: id }) }); console.log('instalacionAlListo: compra', id, 'vinculada al trabajo', after.trabajoId); return; }
                    console.warn('instalacionAlListo: compra', id, 'apunta a un trabajo que ya no existe', after.trabajoId, '→ se trata como trabajo nuevo');
                } catch (e) { console.error('instalacionAlListo vincular compra', id, e); return; }
            } else return;
        }
    }
    try {
        // (auditoría 2026-11-12) antes bajaba `instalaciones` entera: ahora solo los trabajos enlazados a este pedido (cualquier estado,
        // para no crear otro si ya hubo uno) y los ABIERTOS (para engancharse a uno de la misma obra).
        const [porId, porIds, abiertosS] = await Promise.all([
            db.collection('instalaciones').where('orderId', '==', id).limit(1).get(),
            db.collection('instalaciones').where('orderIds', 'array-contains', id).limit(1).get(),
            db.collection('instalaciones').where('estado', 'in', ['pendiente', 'en_proceso', 'sin_fecha']).get(),
        ]);
        if (!porId.empty || !porIds.empty) return;   // ya tiene trabajo
        const todos = abiertosS.docs.map((d) => ({ id: d.id, ...d.data() }));
        // Se engancha a un trabajo abierto de la misma obra que sea de instalación O no tenga tipo (un trabajo creado a mano sin pedido
        // ni tipo también es la obra); nunca a una medición / reparación / levantamiento (A1).
        const esInstOSinTipo = (j) => !j.tipoTrabajo || j.tipoTrabajo === 'instalacion';
        const abierto = todos.find((j) => j.estado !== 'completado' && esInstOSinTipo(j) && mismaObra(after.cliente, after.obra, j.cliente, j.obra));
        if (abierto) {
            await db.doc('instalaciones/' + abierto.id).update({ orderIds: FieldValue.arrayUnion(...[...new Set([abierto.orderId, ...(abierto.orderIds || []), id].filter(Boolean))]), orderId: abierto.orderId || id });
            console.log('instalacionAlListo: pedido', id, 'enganchado al trabajo abierto', abierto.id);
            return;
        }
        if (restaurado) { console.log('instalacionAlListo: pedido', id, 'restaurado / ya en marcha → no se crea trabajo'); return; }
        const asig = Array.isArray(after.asignadosInstalador) ? after.asignadosInstalador.filter((a) => a && a.email) : (after.asignadoInstaladorEmail ? [{ email: after.asignadoInstaladorEmail, nombre: after.asignadoInstaladorNombre || '' }] : []);
        await db.collection('instalaciones').add({
            cliente: after.cliente || '', obra: after.obra || '', direccion: after.direccion || '', gps: after.gps || '',
            modoFecha: 'sin_fecha', fecha: null, fechaFin: null,
            asignados: asig, instaladorEmail: (asig[0] || {}).email || '', instaladorNombre: (asig[0] || {}).nombre || '',
            estado: 'pendiente', notas: after.docType === 'COMPRA_DIRECTA' ? 'Creado automáticamente: compra directa para la obra del cliente (' + (after.proveedor || 'proveedor') + ')' + (after.descripcion ? ': ' + String(after.descripcion).replace(/\s+/g, ' ').slice(0, 140) : '') + '.' : 'Creado automáticamente al quedar listo en fábrica (' + (after.docType || 'pedido') + ').',
            recordatorios: [], recordatoriosEnviados: [], recordatoriosPendientes: false,
            orderId: id, orderIds: [id], tipoTrabajo: 'instalacion', origen: 'auto_fabrica', creadoPorNombre: 'Sistema ARTAL', fechaCreacion: FieldValue.serverTimestamp()
        });
        console.log('instalacionAlListo: trabajo creado para', id, after.cliente, after.obra);
    } catch (e) { console.error('instalacionAlListo', id, e); }
});

// ---------- El trabajo pasa solo a «En proceso» con la actividad real de la obra (usuario 2026-10-01) ----------
// «Este trabajo empezó y se está completando pero falta por terminar… debería marcarse en proceso automáticamente
// cuando se inició, esto lo sabes porque han enviado fotos y comentarios del proceso.» Cuenta como actividad: un
// comentario del EQUIPO en la conversación de la obra (deRol distinto de 'gerencia') o una FOTO nueva (tipo 'img'; un
// PDF/plano que adjunta la oficina no arranca nada). `inicioReal` = la primera actividad del equipo registrada (el
// comentario más antiguo), no la hora del trigger, para que los puntos midan contra el día en que de verdad empezaron.
// Si el trabajo no tenía fecha, toma la del inicio para aparecer en el calendario de ese día.
function primeraActividadEquipo(after, before) {
    const equipo = (c) => c && c.deRol !== 'gerencia';
    const nuevosCom = comentariosNuevos(before, after).filter(equipo);
    const fa = Array.isArray(after.fotos) ? after.fotos : [], fb = Array.isArray(before && before.fotos) ? before.fotos : [];
    const nuevasFotos = fa.length > fb.length ? fa.slice(fb.length).filter((f) => !f || !f.tipo || f.tipo === 'img') : [];
    if (!nuevosCom.length && !nuevasFotos.length) return null;
    const fechas = (Array.isArray(after.comentariosInstalador) ? after.comentariosInstalador : []).filter(equipo).map((c) => new Date(c.fecha)).filter((d) => !isNaN(d));
    return { inicio: fechas.length ? new Date(Math.min(...fechas.map((d) => d.getTime()))) : new Date(), por: nuevosCom.length ? 'comentario' : 'foto' };
}
exports.instalacionActividad = onDocumentWritten('instalaciones/{id}', async (event) => {
    const after = event.data.after.exists ? event.data.after.data() : null; if (!after) return;
    const before = event.data.before.exists ? event.data.before.data() : {};
    if ((after.estado || 'pendiente') !== 'pendiente') return;
    const act = primeraActividadEquipo(after, before); if (!act) return;
    const id = event.params.id;
    try {
        const inicio = Timestamp.fromDate(act.inicio);
        const cambios = { estado: 'en_proceso', estadoPor: 'Sistema ARTAL', estadoPorEmail: '', estadoFecha: FieldValue.serverTimestamp(), inicioReal: inicio, inicioDetectado: act.por };
        if (after.fecha && !after.fechaOriginal) cambios.fechaOriginal = after.fecha;
        if (!after.fecha) { cambios.fecha = inicio; cambios.modoFecha = 'unica'; cambios.fechaFin = null; }
        if (after.enPausa === true || after.porAgendar === true) { cambios.enPausa = false; cambios.pausadoDesde = null; cambios.porAgendar = false; }   // (M19) si el equipo ya está trabajando, la obra no sigue «en pausa»
        await db.doc('instalaciones/' + id).update(cambios);
        await db.collection('movimientosInstalaciones').add({ instalacionId: id, cliente: after.cliente || '', obra: after.obra || '', estado: 'en_proceso', nota: 'En proceso por actividad en la obra (' + act.por + ' del equipo)', por: 'Sistema ARTAL', porEmail: '', fecha: FieldValue.serverTimestamp() });
        console.log('instalacionActividad:', id, after.cliente, after.obra, '→ en_proceso por', act.por);
    } catch (e) { console.error('instalacionActividad', id, e); }
});

// ---------- El pedido sigue al trabajo de instalación (usuario 2026-10-01, Fábrica interna) ----------
// Antes el tablero de fábrica solo avanzaba con los botones de fábrica; un pedido instalado hace semanas seguía en «Tomar
// pedido». Reglas (decididas por el usuario):
//  · Trabajo COMPLETADO → los pedidos de esa obra pasan a Completado/Instalado. Dos salvaguardas: si queda OTRO trabajo
//    abierto de la misma obra (obra por partes, caso Plaza Manuela) no se cierra nada; y un pedido de ALUCUFEL solo se cierra
//    si fábrica ya lo había marcado listo (ALUCUFEL manda sobre «listo para entregar»; nada lo empuja).
//  · Trabajo EN PROCESO → solo un pedido de FÁBRICA INTERNA que siga en Pendiente/En fábrica pasa a Listo para cargar
//    (Wilson puede buscar material listo sin que la oficina lo haya marcado). Los de ALUCUFEL no se tocan.
// Los pedidos se buscan por enlace directo (orderId/orderIds) y por la regla mismaObra; el trabajo queda enlazado de paso.
// A1 (revisión 2026-10-09): SOLO un trabajo de tipo «instalación» mueve pedidos de fábrica. Una toma de medidas, una
// reparación, un servicio post-instalación o una preparación de obra nunca cierran ni empujan un pedido, aunque sean de la
// misma obra. Misma regla que `tipoDeJob` en ops/instalacion.html: sin `tipoTrabajo` (trabajos anteriores al 08/10) cuenta
// como instalación solo si ya tiene un pedido enlazado.
function esTrabajoInstalacion(j) {
    if (!j) return false;
    if (j.tipoTrabajo) return j.tipoTrabajo === 'instalacion';
    return !!(j.orderId || (Array.isArray(j.orderIds) && j.orderIds.length));
}
const ABIERTOS_FAB = ['pendiente_fabrica', 'en_fabrica', 'parcialmente_listo', 'listo_para_cargar', 'parcialmente_instalado'];   // A3: un avance parcial sigue abierto y debe poder cerrarse
const esPedidoFabricacion = (o) => o && o.docType !== 'COMPRA_DIRECTA' && String(o.docType || '').indexOf('COT') !== 0 && o.sinInstalacion !== true;
// A2 (revisión 2026-10-09): por NOMBRE de obra solo se alcanzan los pedidos que fábrica ya marcó listos (listo_para_cargar /
// parcialmente_listo): una segunda tanda de la misma obra que sigue en Pendiente/En fábrica no se enlaza ni se cierra por
// terminar la primera. Un pedido en fábrica solo sigue al trabajo si está enlazado a propósito (orderId/orderIds).
const LISTOS_FAB = ['listo_para_cargar', 'parcialmente_listo', 'parcialmente_instalado'];
async function pedidosDelTrabajo(jobId, j) {
    const directos = [...new Set([j.orderId, ...(Array.isArray(j.orderIds) ? j.orderIds : [])].filter(Boolean))];
    const abiertos = (await db.collection('orders').where('status', 'in', ABIERTOS_FAB).get()).docs
        .filter((d) => esPedidoFabricacion(d.data()) && (directos.includes(d.id) || (LISTOS_FAB.includes(d.data().status) && mismaObra(j.cliente, j.obra, d.data().cliente, d.data().obra))))
        .map((d) => ({ id: d.id, ...d.data() }));
    const nuevos = abiertos.map((o) => o.id).filter((id) => !directos.includes(id));
    if (nuevos.length) { try { await db.doc('instalaciones/' + jobId).update({ orderIds: FieldValue.arrayUnion(...directos, ...nuevos), orderId: j.orderId || nuevos[0] }); } catch (_) { } }
    return abiertos;
}
exports.pedidoSigueTrabajo = onDocumentWritten('instalaciones/{id}', async (event) => {
    const after = event.data.after.exists ? event.data.after.data() : null; if (!after) return;
    const before = event.data.before.exists ? event.data.before.data() : {};
    const id = event.params.id;
    const estado = after.estado || 'pendiente';
    if (estado === (before.estado || 'pendiente')) return;
    if (estado !== 'completado' && estado !== 'en_proceso') return;
    if (!esTrabajoInstalacion(after)) { console.log('pedidoSigueTrabajo:', id, 'es', after.tipoTrabajo || 'sin tipo y sin pedido', '→ no toca pedidos'); return; }
    try {
        const pedidos = await pedidosDelTrabajo(id, after);
        if (!pedidos.length) return;
        if (estado === 'completado') {
            // (auditoría 2026-11-12) solo los trabajos ABIERTOS (antes bajaba la colección entera).
            const otros = (await db.collection('instalaciones').where('estado', 'in', ['pendiente', 'en_proceso', 'sin_fecha']).get()).docs.filter((d) => d.id !== id && esTrabajoInstalacion(d.data()) && mismaObra(after.cliente, after.obra, d.data().cliente, d.data().obra));   // A1: una medición abierta no frena el cierre
            if (otros.length) { console.log('pedidoSigueTrabajo: obra por partes, queda abierto', otros.map((d) => d.id).join(','), '→ no se cierra el pedido'); return; }
            for (const o of pedidos) {
                if (o.instalado === true && o.status === 'completado') continue;
                if (o.destino !== 'interno' && !LISTOS_FAB.includes(o.status)) { console.log('pedidoSigueTrabajo: pedido ALUCUFEL', o.id, 'aún', o.status, '→ ALUCUFEL manda, no se cierra'); continue; }
                await db.doc('orders/' + o.id).update({ instalado: true, status: 'completado', fechaInstalado: after.validadoFecha || FieldValue.serverTimestamp(), instaladoPorNombre: after.validadoPor || 'Sistema ARTAL', cierreAutomatico: 'instalacion_completada', cierreAutomaticoTrabajo: id, cierreAutomaticoFecha: FieldValue.serverTimestamp(), cierreEstadoAnterior: o.status || 'listo_para_cargar' });   // A4: para que Reabrir devuelva el estado exacto
                console.log('pedidoSigueTrabajo: pedido', o.id, 'cerrado por trabajo completado', id);
            }
        } else {
            for (const o of pedidos) {
                if (o.destino !== 'interno' || !['pendiente_fabrica', 'en_fabrica'].includes(o.status)) continue;
                await db.doc('orders/' + o.id).update({ status: 'listo_para_cargar', fechaListoParaCargar: FieldValue.serverTimestamp(), listoAutomatico: 'instalacion_en_proceso', listoAutomaticoTrabajo: id, listoAutomaticoFecha: FieldValue.serverTimestamp() });
                console.log('pedidoSigueTrabajo: pedido interno', o.id, '→ listo por instalación en proceso', id);
            }
        }
    } catch (e) { console.error('pedidoSigueTrabajo', id, e); }
});
// Entrega del camión en un pedido de FÁBRICA INTERNA que la oficina no marcó listo → pasa a Listo para cargar (Transportes
// muestra esos pedidos para que Wilson pueda recoger material que ya está hecho). ALUCUFEL: nunca.
exports.pedidoEntregadoInterno = onDocumentWritten('orders/{id}', async (event) => {
    const after = event.data.after.exists ? event.data.after.data() : null; if (!after) return;
    const before = event.data.before.exists ? event.data.before.data() : {};
    if (!esPedidoFabricacion(after)) return;
    // Entregado por el chofer ⇒ listo para CUALQUIER destino (Dylan 2026-10-06: «Wilson marcó entregado lo que ALUCUFEL le entregó,
    // eso mismo se marca como listo»). «En ruta» solo empuja a los internos (ALUCUFEL manda hasta que entrega).
    const entregadoAhora = after.entregado === true && before.entregado !== true;
    const enRutaAhora = after.enRuta === true && before.enRuta !== true && after.destino === 'interno';
    if (!(entregadoAhora || enRutaAhora) || !['pendiente_fabrica', 'en_fabrica'].includes(after.status)) return;
    // 2026-11-03 (caso Aloha parte 1): si fábrica no terminó todos los ítems, la entrega es PARCIAL → «parcialmente listo», así el
    // pedido sigue en los pendientes de fábrica y pueden marcar el resto (antes se iba a «Enviados» sin botones).
    const terminado = (iid) => { const p = (after.partesFabrica || {})[iid]; if (p && typeof p === 'object' && Object.keys(p).length) return Object.values(p).every((v) => v === true); return (after.itemsListosFabrica || {})[iid] === true; };
    const incompleto = after.destino !== 'interno' && (after.items || []).some((it) => !terminado(String(it.id)));
    if (incompleto) {
        try {
            await db.doc('orders/' + event.params.id).update({ status: 'parcialmente_listo', fechaParcialListo: FieldValue.serverTimestamp(), listoAutomatico: 'entregado_parcial' });
            console.log('pedidoEntregadoInterno:', event.params.id, '→ parcialmente listo (entrega parcial)');
        } catch (e) { console.error('pedidoEntregadoInterno', event.params.id, e); }
        return;
    }
    try {
        await db.doc('orders/' + event.params.id).update({ status: 'listo_para_cargar', fechaListoParaCargar: FieldValue.serverTimestamp(), listoAutomatico: after.entregado === true ? 'entregado' : 'en_ruta', listoAutomaticoFecha: FieldValue.serverTimestamp() });
        console.log('pedidoEntregadoInterno:', event.params.id, '→ listo por', after.entregado === true ? 'entrega' : 'en ruta');
    } catch (e) { console.error('pedidoEntregadoInterno', event.params.id, e); }
});

// ---------- Pedido ↔ ficha de cliente (Dylan 2026-10-06: «crear una manera de que las obras se enganchen») ----------
// Cada pedido guarda `clienteId` (ficha de `clientes`) y `clienteFacturacion` (nombre con que Citrus factura, p. ej. Pink
// Networking para Yomayra Rosado). Se resuelve solo al crearse o cambiar el pedido, por este orden: teléfono (últimos 10
// dígitos, `clienteTelefono` que trae el cuaderno), RNC/cédula, nombre o alias de la ficha. Si cruza por teléfono/documento con un
// nombre distinto, ese nombre entra como alias de la ficha → la próxima vez cruza por nombre. Si no cruza con nada, la oficina lo
// vincula una vez desde Historial (alias automático). Los nombres operativos del pedido NO se tocan (el equipo sigue viendo el
// nombre de referencia).
const tel10 = (t) => String(t || '').replace(/\D/g, '').slice(-10);
const docNum = (d) => String(d || '').replace(/\D/g, '');
function fichaCoincide(f, pedido) {
    const t = tel10(pedido.clienteTelefono); const d = docNum(pedido.clienteDocumento);
    if (t && t.length === 10 && tel10(f.telefono) === t) return 'telefono';
    if (d && d.length >= 9 && docNum(f.documento) === d) return 'documento';
    const n = normNombre(pedido.cliente); if (!n) return null;
    const nombres = [f.nombre, f.nombreFacturacion, ...(Array.isArray(f.alias) ? f.alias : [])].map(normNombre).filter(Boolean);
    return nombres.includes(n) ? 'nombre' : null;
}
exports.pedidoEnlazarCliente = onDocumentWritten('orders/{id}', async (event) => {
    const after = event.data.after.exists ? event.data.after.data() : null; if (!after) return;
    if (after.clienteId || !after.cliente) return;
    if (after.clienteEnlace === 'desvinculado') return;   // (auditoría 2026-12-03, alto 12) la oficina acaba de quitar el vínculo para elegir otra ficha: no re-enlazar por nombre
    const before = event.data.before.exists ? event.data.before.data() : {};
    const relevante = !event.data.before.exists || before.cliente !== after.cliente || before.clienteTelefono !== after.clienteTelefono || before.clienteDocumento !== after.clienteDocumento || before.clienteId !== after.clienteId;
    if (!relevante) return;
    try {
        // (2026-12-03) el teléfono ya no vive en `orders`: ordersPrivadoMover lo pasa a ordersPrivado/{id}. En el create todavía viene en el
        // pedido; en escrituras posteriores se lee de allí.
        let pedido = after;
        if (!after.clienteTelefono && !after.clienteDocumento) {
            const p = await db.doc('ordersPrivado/' + event.params.id).get();
            if (p.exists && p.data().clienteTelefono) pedido = { ...after, clienteTelefono: p.data().clienteTelefono };
        }
        const fichas = (await db.collection('clientes').get()).docs.map((d) => ({ id: d.id, ...d.data() })).filter((x) => x.estado !== 'inactivo')
            .sort((a, b) => (b.citrusId != null ? 1 : 0) - (a.citrusId != null ? 1 : 0));   // primero las fichas enlazadas a Citrus (facturación)
        let f = null, como = null;
        for (const x of fichas) { const c = fichaCoincide(x, pedido); if (c) { f = x; como = c; break; } }
        if (!f) { console.log('pedidoEnlazarCliente: sin ficha para', after.cliente); return; }
        await event.data.after.ref.update({ clienteId: f.id, clienteFacturacion: f.nombreFacturacion || f.nombre || after.cliente, clienteEnlace: como });
        if (como !== 'nombre') {   // cruzó por teléfono/documento con otro nombre → aprende el alias
            const n = normNombre(after.cliente); const ya = [f.nombre, f.nombreFacturacion, ...(f.alias || [])].map(normNombre);
            if (n && !ya.includes(n)) await db.doc('clientes/' + f.id).update({ alias: FieldValue.arrayUnion(after.cliente) });
        }
        console.log('pedidoEnlazarCliente:', event.params.id, after.cliente, '→', f.id, 'por', como);
    } catch (e) { console.error('pedidoEnlazarCliente', event.params.id, e); }
});

// ---------- Datos sensibles FUERA de `orders` (Dylan 2026-12-03: «nadie debería poder ver teléfono de cliente ni anticipo sin que
// nosotros lo elijamos, NUNCA») ----------
// `orders` lo lee todo el operativo (ALUCUFEL, chofer, instaladores) y una regla no puede ocultar campos sueltos. Este trigger saca de
// `orders` cualquier campo sensible en cuanto llega (el cuaderno sigue mandando clienteTelefono y appJSON con cotizCli/precioCliente; ALUCUFEL
// sube su PDF de costo; código viejo puede mandar anticipo) y lo deja en ordersPrivado/{id} (lee la oficina) u ordersPago/{id} (solo admin).
// Un pedido nuevo que nace de otro (cotizacionOrigenId, reenvioDe) hereda el teléfono y el pago del original. Las pantallas de oficina unen
// `orders` + estas dos (ops/orders-privado.js). Un documento sin nada sensible no se toca (no hay bucle: la segunda pasada no encuentra nada).
const PRIV_CAMPOS = ['clienteTelefono', 'notaInterna', 'notaInternaPor', 'notaInternaFecha', 'cotizacionFinalPdfs', 'cotizacionFinalPdfUrl', 'cotizacionFinalPdfNombre', 'contratistaPdfUrl', 'contratistaPdfNombre', 'precioTotal', 'totalCotizacion'];
const PAGO_CAMPOS = ['anticipo', 'anticipos'];
exports.ordersPrivadoMover = onDocumentWritten('orders/{id}', async (event) => {
    const after = event.data.after.exists ? event.data.after.data() : null; if (!after) return;
    const id = event.params.id;
    try {
        const priv = {}, pago = {}, pares = [];
        for (const k of PRIV_CAMPOS) if (after[k] !== undefined) { priv[k] = after[k]; pares.push(new FieldPath(k), FieldValue.delete()); }
        for (const k of PAGO_CAMPOS) if (after[k] !== undefined) { pago[k] = after[k]; pares.push(new FieldPath(k), FieldValue.delete()); }
        const aj = after.appJSON && typeof after.appJSON === 'object' && !Array.isArray(after.appJSON) ? after.appJSON : null;
        if (aj) {
            if (aj.cotizCli !== undefined) { priv.cotizCli = aj.cotizCli; pares.push(new FieldPath('appJSON', 'cotizCli'), FieldValue.delete()); }
            const cs = aj.cardsState && typeof aj.cardsState === 'object' ? aj.cardsState : {};
            const precios = {};
            for (const [cid, st] of Object.entries(cs)) {
                if (st && typeof st === 'object' && st.precioCliente !== undefined) { precios[cid] = st.precioCliente; pares.push(new FieldPath('appJSON', 'cardsState', cid, 'precioCliente'), FieldValue.delete()); }
            }
            if (Object.keys(precios).length) priv.precios = precios;
        }
        if (!event.data.before.exists) {   // pedido nuevo nacido de otro: hereda teléfono y pago del original
            const origen = after.cotizacionOrigenId || after.reenvioDe;
            if (origen && typeof origen === 'string') {
                const [po, pp, pd, dd] = await Promise.all([db.doc('ordersPrivado/' + origen).get(), db.doc('ordersPago/' + origen).get(), db.doc('ordersPrivado/' + id).get(), db.doc('ordersPago/' + id).get()]);
                if (po.exists && po.data().clienteTelefono && !priv.clienteTelefono && !(pd.exists && pd.data().clienteTelefono)) priv.clienteTelefono = po.data().clienteTelefono;
                if (pp.exists && !pago.anticipo && !dd.exists) { pago.anticipo = pp.data().anticipo || null; pago.anticipos = pp.data().anticipos || []; pago.heredadoDe = origen; }
            }
        }
        if (Object.keys(priv).length) await db.doc('ordersPrivado/' + id).set({ ...priv, actualizado: FieldValue.serverTimestamp(), movidoPor: 'ordersPrivadoMover' }, { merge: true });
        if (Object.keys(pago).length) await db.doc('ordersPago/' + id).set({ ...pago, actualizado: FieldValue.serverTimestamp() }, { merge: true });
        if (pares.length) await event.data.after.ref.update(...pares);
        if (pares.length) console.log('ordersPrivadoMover:', id, '→', pares.length / 2, 'campo(s) movidos');
    } catch (e) { console.error('ordersPrivadoMover', id, e); }
});

// ---------- Toma de medidas validada → la oficina DEBE tomarla en cuenta (Dylan 2026-10-09) ----------
// Un trabajo `tipoTrabajo:'medicion'` que el equipo completa (con sus fotos) deja `medicionPendienteOficina:true`: el Panel de
// admin abre un pop-up que no se cierra hasta que alguien de la oficina pulse «Tomé en cuenta las medidas» (queda quién y cuándo en
// `medicionAtendidaPor/Fecha`). Además, push a todos los admins. Así ninguna medición se pierde por falta de visibilidad.
exports.medicionAOficina = onDocumentWritten('instalaciones/{id}', async (event) => {
    const after = event.data.after.exists ? event.data.after.data() : null; if (!after) return;
    const before = event.data.before.exists ? event.data.before.data() : {};
    if (after.estado !== 'completado' || before.estado === 'completado') return;
    if (after.tipoTrabajo !== 'medicion' || after.medicionPendienteOficina != null) return;
    const lugar = [after.cliente, after.obra].filter(Boolean).join(' — ') || 'Toma de medidas';
    const nFotos = Array.isArray(after.fotos) ? after.fotos.filter((f) => !f || !f.tipo || f.tipo === 'img').length : 0;
    try {
        await event.data.after.ref.update({ medicionPendienteOficina: true, medicionEstado: 'pendiente_oficina', medicionAvisoFecha: FieldValue.serverTimestamp(), medicionFotos: nFotos });
        await pushATokens(await tokensPorRol('admin'), '📏 Medidas tomadas: ' + lugar, `${after.validadoPor || 'El equipo'} validó la toma de medidas${nFotos ? ' con ' + nFotos + ' foto(s)' : ' SIN fotos'}. Entra al Panel y márcala como tomada en cuenta.`, 'ops/index.html');
    } catch (e) { console.error('medicionAOficina', event.params.id, e); }
});

// Cierre AUTOMÁTICO de una medición «por cotizar» (Dylan 2026-10-13): cuando el cuaderno envía una cotización o un pedido de fábrica
// de la misma obra (regla mismaObra), la medición pasa a 'cotizada' con el enlace al documento, sin que nadie marque nada.
// Un pedido de FÁBRICA nuevo (mandado directo desde el cuaderno, sin cotizacionOrigenId) hereda el anticipo que ya tenga la
// COTIZACIÓN de la misma obra (Dylan 2026-12-16, caso Heinz: el anticipo quedó en la cotización y el pedido de fábrica decía 0).
// Solo copia si el pedido nuevo no tiene pago propio; deja `espejoDe` como lo hace espejarAnticipoEnFab.
exports.anticipoSigueAFabrica = onDocumentCreated('orders/{id}', async (event) => {
    const d = event.data; if (!d) return; const o = d.data() || {}; const id = event.params.id;
    if (!/^FAB/.test(String(o.docType || '')) || o.docType === 'COMPRA_DIRECTA' || o.cotizacionOrigenId) return;
    try {
        const propio = await db.doc('ordersPago/' + id).get(); if (propio.exists && propio.data().anticipo && propio.data().anticipo.recibido) return;
        const mismos = await db.collection('orders').where('cliente', '==', o.cliente || '').get();
        const cots = mismos.docs.filter((x) => /^COT/.test(String(x.data().docType || '')) && mismaObra(o.cliente, o.obra, x.data().cliente, x.data().obra));
        for (const c of cots) {
            const p = await db.doc('ordersPago/' + c.id).get(); if (!p.exists || !p.data().anticipo || !p.data().anticipo.recibido) continue;
            await db.doc('ordersPago/' + id).set({ anticipo: p.data().anticipo, anticipos: p.data().anticipos || [], actualizado: FieldValue.serverTimestamp(), espejoDe: c.id }, { merge: true });
            console.log('anticipoSigueAFabrica:', id, o.cliente, o.obra, '← anticipo de la cotización', c.id);
            return;
        }
    } catch (e) { console.error('anticipoSigueAFabrica', id, e); }
});
exports.medicionAlCotizar = onDocumentCreated('orders/{id}', async (event) => {
    const o = event.data ? event.data.data() : null; if (!o) return;
    if (o.docType === 'COMPRA_DIRECTA') return;
    const id = event.params.id;
    const esFab = String(o.docType || '').indexOf('FAB') === 0;
    const fichaMedicion = (d) => ({ medicionInstalacionId: d.id, medicionInstalacionIds: FieldValue.arrayUnion(d.id), medicionFotos: Array.isArray(d.data().fotos) ? d.data().fotos.filter((f) => f && f.url).slice(0, 12) : [], medicionNotas: String(d.data().notas || '').slice(0, 1500), medicionPor: d.data().validadoPor || '', medicionFecha: d.data().validadoFecha || d.data().fecha || null });
    try {
        // (a) Pedido de fábrica creado al aprobar una cotización con medidas: hereda la medición y sigue la cadena (Dylan 2026-11-11, seguimiento).
        if (esFab && o.cotizacionOrigenId && !o.medicionInstalacionId) {
            const cot = await db.doc('orders/' + o.cotizacionOrigenId).get();
            const ids = cot.exists ? (cot.data().medicionInstalacionIds || (cot.data().medicionInstalacionId ? [cot.data().medicionInstalacionId] : [])) : [];
            if (ids.length) {
                await event.data.ref.update({ medicionInstalacionId: ids[0], medicionInstalacionIds: ids, medicionFotos: cot.data().medicionFotos || [], medicionNotas: cot.data().medicionNotas || '', medicionPor: cot.data().medicionPor || '', medicionFecha: cot.data().medicionFecha || null });
                for (const mid of ids) await db.doc('instalaciones/' + mid).update({ medicionPedidoFabricaId: id, medicionCotizacionEstado: o.status || 'pendiente_fabrica', medicionCotizacionEstadoFecha: FieldValue.serverTimestamp(), medicionPasos: FieldValue.arrayUnion({ estado: o.status || 'pendiente_fabrica', doc: o.docType || '', orderId: id, destino: o.destino || '', fechaISO: new Date().toISOString() }) }).catch(() => { });
                return;
            }
        }
        const todos = (await db.collection('instalaciones').where('medicionEstado', '==', 'por_cotizar').get()).docs;
        // (0) El cuaderno abierto desde «Abrir el cuaderno para cotizar» manda la medición por su id: enlace seguro aunque el nombre difiera.
        // (auditoría 2026-11-12) se lee ESE doc directo: vale con cualquier medicionEstado salvo 'descartada' (antes solo si estaba en
        // 'por_cotizar', y una medición aún «pendiente de oficina» o ya 'cotizada' por otro documento no se enlazaba).
        let porId = [];
        if (o.medicionInstalacionId) {
            const dm = await db.doc('instalaciones/' + String(o.medicionInstalacionId)).get();
            if (dm.exists && dm.data().medicionEstado !== 'descartada') porId = [dm];
            else console.log('medicionAlCotizar: medición', o.medicionInstalacionId, dm.exists ? 'descartada' : 'no existe', '→ se busca por nombre');
        }
        const exactas = porId.length ? porId : todos.filter((d) => mismaObra(o.cliente, o.obra, d.data().cliente, d.data().obra));
        for (const d of exactas) {
            await d.ref.update({ medicionEstado: 'cotizada', medicionCotizacionId: id, medicionCotizadaPor: 'Sistema ARTAL', medicionCotizadaFecha: FieldValue.serverTimestamp(), medicionCotizadaDoc: o.docType || '', medicionPosible: FieldValue.delete(),
                medicionCotizacionEstado: o.status || '', medicionCotizacionEstadoFecha: FieldValue.serverTimestamp(), medicionPasos: FieldValue.arrayUnion({ estado: o.status || '', doc: o.docType || '', orderId: id, destino: o.destino || '', fechaISO: new Date().toISOString() }) });
            await db.collection('movimientosInstalaciones').add({ instalacionId: d.id, cliente: d.data().cliente || '', obra: d.data().obra || '', estado: 'completado', nota: 'Medidas cotizadas: se envió ' + (esFab ? 'el pedido de fábrica' : 'la cotización') + ' de esta obra desde el cuaderno', por: 'Sistema ARTAL', porEmail: '', fecha: FieldValue.serverTimestamp() });
            console.log('medicionAlCotizar:', d.id, '→ cotizada por', id);
        }
        if (exactas.length) { await event.data.ref.update(fichaMedicion(exactas[0])); return; }
        // (b) Sin coincidencia exacta: si el cliente se parece y la obra casa, se PROPONE (la oficina confirma en Cotizaciones «¿Es la cotización de estas medidas?»).
        const aprox = todos.filter((d) => { const x = d.data(); return !(x.medicionPosibleRechazadas || []).includes(id) && mismoClienteAprox(o.cliente, x.cliente) && mismaObraNombre(o.obra, x.obra); });
        for (const d of aprox) {
            await d.ref.update({ medicionPosible: { orderId: id, docType: o.docType || '', cliente: o.cliente || '', obra: o.obra || '', destino: o.destino || '', status: o.status || '', idProyecto: idProyectoSrv(o) || '', fechaISO: new Date().toISOString() } });
            console.log('medicionAlCotizar: posible', d.id, '↔', id);
        }
    } catch (e) { console.error('medicionAlCotizar', id, e); }
});

// Seguimiento de la cotización / el pedido que nació de una toma de medidas (Dylan 2026-11-11: «debemos hacer que se vincule
// automáticamente para que haya un seguimiento»): cada cambio de estado del pedido enlazado se refleja en el trabajo de medición
// (`medicionCotizacionEstado`, `medicionPasos[]`), que Instalación muestra como cadena Medidas → Cotización → Cliente → Fábrica.
exports.medicionSeguirPedido = onDocumentWritten('orders/{id}', async (event) => {
    const after = event.data.after.exists ? event.data.after.data() : null; if (!after) return;
    if (!event.data.before.exists) return;   // (auditoría 2026-11-12) el paso de la CREACIÓN lo escribe medicionAlCotizar; aquí salía duplicado
    const before = event.data.before.data();
    const ids = after.medicionInstalacionIds || (after.medicionInstalacionId ? [after.medicionInstalacionId] : []);
    if (!ids.length) return;
    const cambioEstado = before.status !== after.status;
    const aprobada = after.enviadaAFabrica === true && before.enviadaAFabrica !== true;
    if (!cambioEstado && !aprobada) return;
    const estado = aprobada && !cambioEstado ? 'aprobada' : after.status;
    try {
        for (const mid of ids) {
            await db.doc('instalaciones/' + mid).update({ medicionCotizacionEstado: estado, medicionCotizacionEstadoFecha: FieldValue.serverTimestamp(), medicionPasos: FieldValue.arrayUnion({ estado, doc: after.docType || '', orderId: event.params.id, destino: after.destino || '', fechaISO: new Date().toISOString() }) }).catch((e) => console.warn('medicionSeguirPedido', mid, e.message));
        }
    } catch (e) { console.error('medicionSeguirPedido', event.params.id, e); }
});

// ---------- Mensajes internos del Coordinador de Obras (agente IA, 2026-10-02) → push a sus destinatarios ----------
// La rutina matinal escribe en `mensajes` con remitenteEmail 'coordinador@artal' (vía scripts/ops/escribir.js). La pantalla de
// Mensajería hace su propio push al enviar desde el navegador; este trigger cubre los mensajes creados desde fuera.
// F2 (revisión 2026-10-09): TODO comunicado nuevo de Mensajería manda push a sus destinatarios (antes solo los del Coordinador de
// Obras: un feriado trabajado o un documento para firmar llegaban solo si la persona abría la app, y los puntos castigaban el
// «sin acuse»). `paraTodos` → todo el equipo activo (espejo `equipo`), sin el remitente. Los informes de cierre y las encuestas
// ya mandan su propio push al crearse, así que se saltan. `pushEnviado` evita repetir.
exports.mensajePush = onDocumentWritten('mensajes/{id}', async (event) => {
    if (event.data.before.exists) return;   // solo creación
    const m = event.data.after.exists ? event.data.after.data() : null; if (!m) return;
    if (m.pushEnviado === true || (m.estado && m.estado !== 'enviado')) return;
    if (['informe_obra', 'encuesta'].includes(m.tipo)) return;
    const rem = String(m.remitenteEmail || '').toLowerCase();
    let dest = [];
    if (m.paraTodos === true) dest = (await db.collection('equipo').get()).docs.filter((d) => d.data().activo !== false).map((d) => d.id.toLowerCase());
    else dest = (Array.isArray(m.destinatarios) ? m.destinatarios : []).map((e) => String(e || '').trim().toLowerCase());
    dest = [...new Set(dest.filter((e) => e && e !== rem))];
    // Contestación del Coordinador a una respuesta: quien la escribió está en la conversación esperándola (Panel o Mensajería),
    // no necesita push (Dylan 2026-11-02: «si estoy comunicando no debe aparecer el push»). Los demás destinatarios sí lo reciben.
    if (m.tipo === 'respuesta_coordinador' && m.respuestaId) {
        try { const r = await db.collection('coordinadorRespuestas').doc(m.respuestaId).get(); const autor = r.exists ? String(r.data().porEmail || '').toLowerCase() : ''; if (autor) dest = dest.filter((e) => e !== autor); } catch (_) { }
    }
    const titulo = m.remitenteEmail === 'coordinador@artal' ? (m.asunto || 'Coordinador de Obras') : ('✉️ ' + (m.asunto || ('Mensaje de ' + (m.remitenteNombre || 'ARTAL'))));
    const cuerpo = String(m.cuerpo || '').split('\n').filter(Boolean).slice(0, 3).join(' · ').slice(0, 160) || (m.requiereFirma ? 'Documento para firmar' : 'Abre Mensajería para leerlo');
    try {
        // Informe matinal y contestaciones del Coordinador: el push abre la CONVERSACIÓN (ops/coordinador.html, caja de escribir siempre a la
        // vista) para quien puede entrar ahí (admin o permiso de página); el resto sigue yendo a Mensajería (Dylan 2026-11-03).
        const esCoord = ['informe_coordinador', 'respuesta_coordinador'].includes(m.tipo);
        const urlDe = async (em) => {
            if (!esCoord) return 'ops/mensajes.html';
            try { const u = await db.collection('usuarios').doc(em).get(); const d = u.exists ? u.data() : {}; const r = Array.isArray(d.rol) ? d.rol : [d.rol];
                return (r.includes('admin') || (Array.isArray(d.paginasExtra) && d.paginasExtra.includes('coordinador.html'))) ? 'ops/coordinador.html' : 'ops/mensajes.html'; } catch (_) { return 'ops/mensajes.html'; }
        };
        for (const em of dest) { try { await enviarPushUsuario(em, titulo, cuerpo, await urlDe(em)); } catch (_) { } }
        await event.data.after.ref.update({ pushEnviado: true, pushDestinatarios: dest.length });
    } catch (e) { console.error('mensajePush', event.params.id, e); }
});

// Pedidos de material del equipo (solicitudesMaterial, 2026-11-01; flujo simplificado 2026-11-02). Quién atiende vive en
// rrhhConfig/solicitudesMaterial { compras:[emails de oficina: Sara y Dylan], chofer:[emails] }.
//   · Pedido NUEVO → push a la oficina (compras). Anny queda fuera a propósito (Dylan 2026-11-02).
//   · pedido_proveedor → quien pidió («la oficina lo pidió al proveedor X»).
//   · chofer → al chofer (lo compra o lo retira en su ruta; lo ve en Transportes dentro de su parada) y a quien pidió.
//   · oficina (2026-11-28, «lo compra la oficina») → a la persona que se lo quedó (compraOficina.email), salvo que sea quien decidió.
//   · recogido → quien pidió + oficina. entregada / rechazada → quien pidió. cancelada → oficina. Nunca al autor del cambio.
exports.solicitudMaterialPush = onDocumentWritten('solicitudesMaterial/{id}', async (event) => {
    const after = event.data.after.exists ? event.data.after.data() : null; if (!after) return;
    const before = event.data.before.exists ? event.data.before.data() : null;
    const nombre = after.itemTipo ? after.itemTipo + (after.itemColor ? ' — ' + after.itemColor : '') : (after.texto || 'Sin nombre');
    const cant = `${Number(after.cantidad) || 0}${after.unidad ? ' ' + after.unidad : ''}`;
    const quien = (after.pedidoPor && after.pedidoPor.nombre) || 'el equipo';
    const URG = { hoy: '🔥 para HOY', semana: 'esta semana', cuando: 'cuando se pueda' };
    const url = 'ops/solicitudes-material.html';
    const bajo = (e) => String(e || '').trim().toLowerCase();
    try {
        const cfgS = await db.collection('rrhhConfig').doc('solicitudesMaterial').get();
        const cfg = cfgS.exists ? cfgS.data() : {};
        const oficina = (cfg.compras || []).map(bajo), choferes = (cfg.chofer || []).map(bajo);
        if (!before) {
            const dest = [...new Set(oficina.filter((e) => e && e !== bajo(after.pedidoPor && after.pedidoPor.email)))];
            const titulo = `🙋 ${quien} pide: ${nombre} × ${cant}`;
            const cuerpo = [URG[after.urgencia] || '', after.obra ? 'obra ' + after.obra : '', after.nota || ''].filter(Boolean).join(' · ').slice(0, 160) || 'Pedido de material';
            for (const em of dest) { try { await enviarPushUsuario(em, titulo, cuerpo, url); } catch (_) { } }
            return;
        }
        // --- Pago anticipado al proveedor (Dylan 2026-11-03, caso Jaraba Import): lo que se SUBE en cada estado mueve el pedido.
        //   pedido_proveedor + archivo = la cotización → «por_pagar», recordatorio fijado sin fecha a quien paga (cfg.pagos, Anny)
        //   por_pagar + archivo = comprobante / pedido pagado → «pagado», aviso a la oficina para validar «listo para recoger»
        //   chofer + archivo = factura de compra del chofer (solo se guarda)
        // Un lote pedido junto al mismo proveedor (`loteProveedor`) se mueve entero con un solo archivo y un solo recordatorio.
        const nAntes = before && Array.isArray(before.fotos) ? before.fotos.length : 0, nDesp = Array.isArray(after.fotos) ? after.fotos.length : 0;
        if (before && nDesp > nAntes && after.estado === before.estado && ['pedido_proveedor', 'por_pagar', 'chofer'].includes(after.estado)) {
            const nuevas = after.fotos.slice(nAntes);
            const ahoraIso = new Date().toISOString();
            const hermanos = async (estado) => {
                if (!after.loteProveedor) return [event.data.after.ref];
                const q = await db.collection('solicitudesMaterial').where('loteProveedor', '==', after.loteProveedor).get();
                return q.docs.filter((d) => d.data().estado === estado).map((d) => d.ref);
            };
            const provNom = (after.proveedor && after.proveedor.nombre) || 'el proveedor';
            if (after.estado === 'pedido_proveedor') {
                const refs = await hermanos('pedido_proveedor');
                const docs = await Promise.all(refs.map((r) => r.get()));
                const lineas = docs.map((d) => { const x = d.data(); return `• ${Number(x.cantidad) || 0}${x.unidad ? ' ' + x.unidad : ''} de ${x.itemTipo ? x.itemTipo + (x.itemColor ? ' — ' + x.itemColor : '') : (x.texto || '')}`; });
                const pagos = (cfg.pagos || []).map(bajo).filter(Boolean);
                const eqDocs = await Promise.all(pagos.map((e) => db.doc('equipo/' + e).get()));
                const asignados = pagos.map((e, i) => ({ email: e, nombre: (eqDocs[i].exists && eqDocs[i].data().nombre) || e }));
                let citaId = null;
                if (asignados.length) {
                    const titulo = `💳 Pagar pedido pendiente — ${provNom}`;
                    const cref = await db.collection('citas').add({
                        tipo: 'recordatorio', titulo, descripcion: `Cotización recibida de ${provNom}. Paga y sube el comprobante o el pedido pagado en Pedidos de material (📎 en la tarjeta).\n${lineas.join('\n')}\nCotización: ${nuevas.map((f) => f.url).join(' ')}`,
                        fecha: null, sinFecha: true, duracionMin: 0, orderId: null, cliente: '', obra: '', asignadoA: 'gerente', asignados, etapas: [],
                        completada: false, completadoPor: [], fijada: true, fijadaPor: 'Sistema ARTAL', fijadaFecha: FieldValue.serverTimestamp(),
                        creadoPorNombre: 'Sistema ARTAL (pedidos de material)', recordatorios: [], recordatoriosEnviados: [], recordatoriosPendientes: false,
                        repetir: 'no', repetirGenerado: false, origen: 'pedido_material', solicitudIds: refs.map((r) => r.id),
                        pushTitulo: titulo, pushCuerpo: `${lineas.length} pieza(s) · cotización adjunta`, pushUrl: 'ops/solicitudes-material.html', fechaCreacion: FieldValue.serverTimestamp(),
                    });
                    citaId = cref.id;
                } else {
                    // (auditoría 2026-11-12) sin nadie en la lista de pagos la cotización se quedaba sin aviso: avisa a la oficina (compras).
                    console.warn('solicitudMaterialPush: rrhhConfig/solicitudesMaterial.pagos vacío; aviso a la oficina');
                    for (const em of [...new Set(oficina)].filter(Boolean)) { try { await enviarPushUsuario(em, `💳 Cotización por pagar — ${provNom}`, 'Hay una cotización por pagar y nadie está en la lista de pagos', url); } catch (_) { } }
                }
                for (const r of refs) await r.update({ estado: 'por_pagar', cotizacion: nuevas, pagoCitaId: citaId, historial: FieldValue.arrayUnion({ estado: 'por_pagar', por: 'Sistema ARTAL', email: '', fechaISO: ahoraIso, nota: 'Cotización subida: pendiente de pago' }) });
                return;
            }
            if (after.estado === 'por_pagar') {
                const refs = await hermanos('por_pagar');
                for (const r of refs) await r.update({ estado: 'pagado', comprobantePago: nuevas, historial: FieldValue.arrayUnion({ estado: 'pagado', por: 'Sistema ARTAL', email: '', fechaISO: ahoraIso, nota: 'Comprobante de pago subido: falta validar' }) });
                if (after.pagoCitaId) { try { await db.doc('citas/' + after.pagoCitaId).update({ completada: true, fijada: false, completadaPor: 'Sistema ARTAL (pago subido)', fechaCompletada: FieldValue.serverTimestamp() }); } catch (_) { } }
                const pagos = new Set((cfg.pagos || []).map(bajo));
                for (const em of [...new Set(oficina)].filter((e) => e && !pagos.has(e))) { try { await enviarPushUsuario(em, `🧾 Pedido pagado — ${provNom}`, `${refs.length} pieza(s): valida «listo para recoger» en Pedidos de material`, url); } catch (_) { } }
                return;
            }
            if (after.estado === 'chofer' && !after.facturaCompra) { await event.data.after.ref.update({ facturaCompra: nuevas }); return; }
        }
        if (before && before.estado === 'por_pagar' && after.estado !== 'por_pagar' && after.estado !== 'pagado' && after.pagoCitaId) {
            try { await db.doc('citas/' + after.pagoCitaId).update({ completada: true, fijada: false, completadaPor: 'Sistema ARTAL', fechaCompletada: FieldValue.serverTimestamp() }); } catch (_) { }
        }
        if (after.estado === before.estado) return;
        const ult = Array.isArray(after.historial) && after.historial.length ? after.historial[after.historial.length - 1] : {};
        const actor = bajo(ult.email);
        const porNombre = (after.atiende && after.atiende.nombre) || ult.por || 'La oficina';
        const prov = after.proveedor && after.proveedor.nombre ? after.proveedor.nombre : 'el proveedor';
        const TXT = {
            pedido_proveedor: `📲 ${porNombre} lo pidió a ${prov}. Te avisamos cuando el chofer lo traiga.`,
            chofer: `🚚 Lo busca el chofer${(after.parada && after.parada.nombre) || after.proveedor ? ' en ' + ((after.parada && after.parada.nombre) || prov) : ''}${after.notaChofer ? ' · ' + after.notaChofer : ''}${Array.isArray(after.fotos) && after.fotos.length ? ' · factura u orden adjunta' : ''}`,
            oficina: `🏢 Te toca comprar: ${nombre} × ${cant}${after.compraOficina && after.compraOficina.lugar ? ' · ' + after.compraOficina.lugar : ''} · pidió ${quien}`,
            recogido: `📦 Recogido${after.recogidoPor ? ' por ' + after.recogidoPor : ''}. Pronto se entrega.`,
            entregada: `✅ Llegó${after.entradaInventario ? ': entró al inventario (' + after.entradaInventario.cantidad + ')' : ''}${after.recogidoPor ? ' · lo trajo ' + after.recogidoPor : ''}.`,
            rechazada: `✖ No se compra${after.rechazoMotivo ? ': ' + after.rechazoMotivo : ''}`,
            cancelada: `↩ ${quien} canceló este pedido.`,
            vista: `👀 ${porNombre} ya lo vio.`, comprando: `🛒 ${porNombre} lo está comprando.`, lista: `📦 Listo para recoger.`,
        };
        const cuerpo = TXT[after.estado]; if (!cuerpo) return;
        const solicitante = [bajo(after.pedidoPor && after.pedidoPor.email), ...((after.sumados || []).map((x) => bajo(x.email)))];
        // Menos avisos (2026-11-03, «eficiencia»): quien pidió solo se entera cuando llega o si no se compra (los pasos
        // intermedios los ve en «Mis pedidos»); el chofer, cuando le pasan algo (UN aviso por lote); la oficina, cuando llega.
        let dest = [];
        let titulo = `${nombre} × ${cant}`;
        if (after.estado === 'chofer') {
            if (Number(after.loteN) > 1 && Number(after.loteIndice) > 0) return;
            dest = choferes;
            if (Number(after.loteN) > 1) titulo = `🚚 ${after.loteN} pedidos para buscar`;
        } else if (after.estado === 'oficina') {
            // «Lo compra la oficina»: UN aviso a quien se lo quedó (por lote), nunca al que decidió si es la misma persona.
            if (Number(after.loteN) > 1 && Number(after.loteIndice) > 0) return;
            dest = [bajo(after.compraOficina && after.compraOficina.email)];
            titulo = Number(after.loteN) > 1 ? `🏢 Te toca comprar ${after.loteN} cosas` : `🏢 Te toca comprar: ${nombre} × ${cant}`;
        } else if (after.estado === 'entregada') dest = [...solicitante, ...oficina];
        else if (after.estado === 'cancelada') dest = oficina;
        else if (['rechazada', 'recogido', 'lista'].includes(after.estado)) dest = solicitante;
        else return;   // pedido_proveedor, vista, comprando: sin aviso
        dest = [...new Set(dest.filter((e) => e && e !== actor))];
        const cuerpoF = after.estado === 'chofer' && Number(after.loteN) > 1 ? `Están en Transportes, en «Para buscar»${(after.parada && after.parada.nombre) ? ' · parada ' + after.parada.nombre : ''}.${after.notaChofer ? ' ' + after.notaChofer : ''}`
            : after.estado === 'oficina' && Number(after.loteN) > 1 ? `Las ves arriba de Pedidos de material, en «Te toca comprar»${after.compraOficina && after.compraOficina.lugar ? ' · ' + after.compraOficina.lugar : ''}.` : cuerpo;
        for (const em of dest) { try { await enviarPushUsuario(em, titulo, cuerpoF.slice(0, 160), url); } catch (_) { } }
    } catch (e) { console.error('solicitudMaterialPush', event.params.id, e); }
});

// H3 (revisión 2026-10-09): el portal de ALUCUFEL bajaba `orders` entero (≈1 MB) solo para buscar faltantes del chofer dentro de
// `itemStatus`. Esta función mantiene la bandera `faltantesSinAtender` (true si algún ítem está en 'problema' sin atender) y el
// portal consulta solo por esa bandera.
exports.faltantesChofer = onDocumentWritten('orders/{id}', async (event) => {
    const after = event.data.after.exists ? event.data.after.data() : null; if (!after) return;
    const m = after.itemStatus || {};
    const tiene = Object.values(m).some((x) => x && x.estado === 'problema' && x.atendido !== true);
    if ((after.faltantesSinAtender === true) === tiene) return;
    try { await event.data.after.ref.update({ faltantesSinAtender: tiene }); } catch (e) { console.error('faltantesChofer', event.params.id, e); }
});

// Cómo llega el material (espejo de ops/envios.js → viaDe): vehiculo | guagua | externo | contratista. Las vías viejas «camion» y
// «hilux» (2026-12-25) se leen como vehículo (F-01 / F-03): ver VIA_LEGADO_SRV.
const VIA_LEGADO_SRV = { camion: 'F-01', hilux: 'F-03' };
function viaEnvioSrv(o) {
    const v = o && o.envio && o.envio.via; if (VIA_LEGADO_SRV[v]) return 'vehiculo'; if (['vehiculo', 'guagua', 'externo', 'contratista'].includes(v)) return v;
    const asig = Array.isArray(o && o.asignadosInstalador) ? o.asignadosInstalador : [];
    return asig.some((a) => a && (a.externo === true || String(a.email || '').startsWith('contratista:'))) ? 'contratista' : 'vehiculo';
}
// Vehículo de la empresa y quién lo lleva (espejo de ops/vehiculos.js + envios.js → envioVehiculo / envioConductor). La lista vive en
// rrhhConfig/vehiculos (repo público: ningún nombre ni correo en el código); sin lista, el vehículo es el que diga el envío y el
// conductor solo si el envío lo trae. Devuelve { veh: {id, nombre} | null, conductor: correo en minúsculas o '' }.
async function vehiculoSrv(o) {
    const e = (o && o.envio) || {};
    let lista = []; try { const c = await db.collection('rrhhConfig').doc('vehiculos').get(); if (c.exists && Array.isArray(c.data().lista)) lista = c.data().lista.filter((v) => v && v.activo !== false); } catch (_) { }
    const id = e.vehiculoId || VIA_LEGADO_SRV[e.via] || '';
    const veh = lista.find((v) => v.id === id) || (e.vehiculoNombre ? { id, nombre: e.vehiculoNombre } : null) || lista[0] || null;
    const conductor = String(e.quienEmail || (veh && veh.responsableEmail) || '').toLowerCase();
    return { veh, conductor };
}
// Push de «está listo / va en camino» según la vía (2026-11-03): vehículo de la empresa → todos los choferes y, con nombre del vehículo,
// quien lo lleva; guagua → obra + gerencia; externo → equipo de esa obra (o todo el equipo de obra si no hay asignados); contratista →
// nadie (lo trae él).
async function avisarEnvio(o, lugar, cambio) {
    const via = viaEnvioSrv(o), quien = (o.envio && o.envio.quien) || '', nota = (o.envio && o.envio.nota) || '';
    const compra = o.docType === 'COMPRA_DIRECTA';
    const que = compra ? String(o.descripcion || '').replace(/\s+/g, ' ').trim().slice(0, 90) : '';
    const pre = cambio ? '🔁 Cambió el envío · ' : '';
    if (via === 'vehiculo') {
        // (2026-12-25) El aviso va a quien lleva el vehículo, con el nombre del vehículo («🚗 Para llevar · Hilux»); los demás choferes
        // lo ven igual que antes («Listo en fábrica») para poder cubrirse. Sin conductor resuelto, todos los choferes como antes.
        const { veh, conductor } = await vehiculoSrv(o);
        const nombreVeh = veh ? veh.nombre : 'vehículo de la empresa';
        const chofer = await tokensPorRol('chofer');
        const otros = conductor ? chofer.filter((t) => String(t.email || '').toLowerCase() !== conductor) : chofer;
        const aConductor = async (titulo, cuerpo) => { if (conductor) { try { await enviarPushUsuario(conductor, titulo, cuerpo, 'ops/chofer.html'); } catch (_) { } } };
        if (compra) {
            await aConductor(pre + '🚗 ' + nombreVeh + ' · comprar o retirar en ' + (o.proveedor || 'proveedor'), [que, 'para ' + lugar].filter(Boolean).join(' · '));
            await pushATokens(otros, pre + '🛒 Comprar o retirar en ' + (o.proveedor || 'proveedor'), [que, 'para ' + lugar].filter(Boolean).join(' · '), 'ops/chofer.html');
        } else if (cambio) {
            await aConductor(pre + '🚗 Para llevar · ' + nombreVeh, 'Pedido listo para cargar · ' + lugar);
            await pushATokens(otros, pre + 'Pedido listo para cargar', lugar, 'ops/chofer.html');
        } else {
            // (auditoría 2026-11-12) UN solo aviso «Listo en fábrica» para chofer + instaladores + ayudantes. Mismo título; cada token una
            // sola vez, el chofer abre Transportes y el equipo de obra Instalación.
            const titulo = 'Listo en fábrica: ' + lugar;
            const yaEnviados = new Set(chofer.map((t) => t.token));
            await aConductor('🚗 Para llevar · ' + nombreVeh, 'Pedido listo para cargar · ' + lugar);
            await pushATokens(otros, titulo, 'Pedido listo para cargar', 'ops/chofer.html');
            await pushATokens((await tokensPorRol('instalador', 'ayudante')).filter((t) => !yaEnviados.has(t.token) && String(t.email || '').toLowerCase() !== conductor), titulo, 'Obra lista para instalar', 'ops/instalacion.html');
        }
    } else if (via === 'guagua') {
        await pushATokens(await tokensPorRol('chofer', 'instalador', 'ayudante', 'admin'), pre + '🚌 Llega por guagua SDQ–LT', [lugar, que, nota].filter(Boolean).join(' · ').slice(0, 160), 'ops/instalacion.html');
    } else if (via === 'externo') {
        const asig = (Array.isArray(o.asignadosInstalador) ? o.asignadosInstalador : []).map((a) => String(a && a.email || '').toLowerCase()).filter((e) => e.includes('@'));
        const cuerpo = [lugar, que, nota].filter(Boolean).join(' · ').slice(0, 160), titulo = pre + '🚛 Llega con ' + (quien || 'transporte externo') + ' a la obra';
        if (asig.length) { for (const em of asig) { try { await enviarPushUsuario(em, titulo, cuerpo, 'ops/instalacion.html'); } catch (_) { } } }
        else await pushATokens(await tokensPorRol('instalador', 'ayudante'), titulo, cuerpo, 'ops/instalacion.html');
    }
}

// Resto por recoger (espejo de ops/partes.js → restoPorRecoger, 2026-11-24). `recibidoPartes` (o `entregaPartes`) = lo que YA llegó
// a la obra { itemId: [partes] }; `partesFabrica` = lo que fábrica marcó listo; 'todo' = todas las partes del ítem.
const PARTES_SETS_SRV = {
    corredera: ['marco', 'hojas', 'vidrios', 'accesorios'], galandaje: ['marco', 'hojas', 'vidrios', 'accesorios'], plegable: ['marco', 'hojas', 'vidrios', 'accesorios'],
    ventana: ['marco', 'hojas', 'vidrios', 'accesorios'], puerta_vidrio: ['marco', 'hojas', 'vidrios', 'accesorios'], fachada: ['marco', 'vidrios', 'accesorios'],
    fachada_grid: ['marco', 'hojas', 'vidrios', 'accesorios'], mampara: ['vidrios', 'herrajes', 'accesorios'], ducha: ['perfiles', 'vidrios', 'herrajes', 'accesorios'],
    cerramiento: ['vidrios', 'herrajes', 'accesorios'], baranda: ['estructura', 'vidrios', 'accesorios'], cortina: ['tela', 'mecanismo', 'accesorios'],
    mosquitera: ['marco', 'tela', 'accesorios'], lamas: ['marco', 'vidrios', 'accesorios', 'tela'],
};
function categoriaSrv(o, iid) {
    const cs = (((o || {}).appJSON || {}).cardsState || {})[iid] || {};
    const t = String(cs.type || '');
    if (t === 'fachada_grid') return 'fachada_grid'; if (t === 'pleg') return 'plegable'; if (t === 'mosq') return 'mosquitera'; if (t === 'win_lamas') return 'lamas';
    if (t.startsWith('cort_')) return 'cortina'; if (t.startsWith('cor')) return 'corredera'; if (t.startsWith('gal')) return 'galandaje';
    if (t.startsWith('win_') || t === 'door_abat') return 'ventana'; if (['door_glass', 'door_slide', 'door_slide_conn', 'door_flot'].includes(t)) return 'puerta_vidrio';
    if (t === 'mamp_fija') return 'mampara'; if (t === 'ducha_cab') return 'ducha'; if (t === 'ducha_facade') return 'cerramiento'; if (t === 'baranda_bal') return 'baranda';
    if (t === 'fachada_din' || t === 'draw') return 'fachada';
    const s = String(((o.items || []).find((x) => String(x.id) === String(iid)) || {}).tipo || '').toLowerCase();
    if (/baranda/.test(s)) return 'baranda'; if (/corredera/.test(s)) return 'corredera'; if (/galandaje/.test(s)) return 'galandaje'; if (/plegable/.test(s)) return 'plegable';
    if (/mosquitera/.test(s)) return 'mosquitera'; if (/lamas/.test(s)) return 'lamas'; if (/cortina|shutter|persiana|enrollable/.test(s)) return 'cortina'; if (/ducha/.test(s)) return 'cerramiento';
    if (/mampara/.test(s)) return 'mampara'; if (/puerta flotante|puerta de vidrio/.test(s)) return 'puerta_vidrio'; if (/fachada|paño fijo|pano fijo/.test(s)) return 'fachada'; if (/ventana|puerta/.test(s)) return 'ventana';
    return '';
}
// (2026-12-05) Elementos de un ítem compuesto — espejo de elementosDeItem/partesDeItem de ops/partes.js: una Fachada Compuesta se
// descompone en celdas, fajas y tubos (claves «c1r1__marco», «fa__tubos»…); un ítem con paño adosado en base + paño. Si el ítem ya tiene
// marcas con claves planas, sigue plano.
const rellenoSrv = (v) => v === 'louvers' ? 'louvers' : v === 'tubos2040' ? 'tubos' : 'vidrios';
function partesCeldaSrv(celda, vidrio) {
    if (!celda || celda === 'vacio' || celda === 'fus') return null;
    if (celda === 'louvers') return ['marco', 'louvers'];
    if (celda === 'pf' || celda === 'mc') return ['marco', rellenoSrv(vidrio)];
    if (celda === 'pflot') return ['vidrios', 'accesorios'];
    return ['marco', 'hojas', rellenoSrv(vidrio), 'accesorios'];
}
function elementosSrv(st) {
    if (!st || typeof st !== 'object') return null;
    const out = [];
    if (st.type === 'fachada_grid') {
        if (st.fajaArriba && st.fajaArriba.celda !== 'vacio') out.push(['fa', partesCeldaSrv(st.fajaArriba.celda || 'pf', st.fajaArriba.vidrio) || ['marco', 'vidrios']]);
        (Array.isArray(st.cols) ? st.cols : []).forEach((c, ci) => (Array.isArray(c.rows) ? c.rows : []).forEach((r, ri) => { const ps = partesCeldaSrv(r.celda, r.vidrio || st.vidrio); if (ps) out.push([`c${ci + 1}r${ri + 1}`, ps]); }));
        if (st.fajaAbajo && st.fajaAbajo.celda !== 'vacio') out.push(['fb', partesCeldaSrv(st.fajaAbajo.celda || 'pf', st.fajaAbajo.vidrio) || ['marco', 'vidrios']]);
        const t = st.tubos || {};
        if (['sup', 'inf', 'izq', 'der', 'entre', 'entreH'].some((k) => t[k] === true)) out.push(['tubos', ['tubos']]);
        return out.length ? out : null;
    }
    if (st.panoArriba || st.panoAbajo) {
        out.push(['base', PARTES_SETS_SRV[categoriaSrv({ appJSON: { cardsState: { x: st } } }, 'x')] || ['marco', 'hojas', 'vidrios', 'accesorios']]);
        if (st.panoArriba) out.push(['arriba', ['marco', rellenoSrv(st.panoArriba.vidrio)]]);
        if (st.panoAbajo) out.push(['abajo', ['marco', rellenoSrv(st.panoAbajo.vidrio)]]);
        return out;
    }
    return null;
}
const esPlanaSrv = (k) => k !== 'todo' && !String(k).includes('__');
function partesSetSrv(o, iid) {
    const st = (((o || {}).appJSON || {}).cardsState || {})[iid];
    const els = elementosSrv(st);
    if (els) {
        const pf = (o.partesFabrica || {})[iid], r = (o.recibidoPartes || o.entregaPartes || {})[iid];
        const plano = (pf && typeof pf === 'object' && Object.keys(pf).some(esPlanaSrv)) || (Array.isArray(r) && r.some(esPlanaSrv));
        if (!plano) return els.flatMap(([el, ps]) => ps.map((k) => el + '__' + k));
    }
    return PARTES_SETS_SRV[categoriaSrv(o, iid)] || ['marco', 'hojas', 'vidrios', 'accesorios'];
}
// Fabricante por ítem (2026-12-05): 'taller' | 'alucufel' | suplidor | 'comprado'; sin asignar = taller si interno, si no alucufel.
const fabDeSrv = (o, iid, k) => { const f = (o && o.fabricantes) || {}; if (k && String(k).includes('__')) { const v = f[iid + '/' + String(k).split('__')[0]]; if (v) return v; } return f[iid] || (o && o.destino === 'interno' ? 'taller' : 'alucufel'); };
function fabsDeSrv(o) { const set = new Set(); (o.items || []).forEach((it) => { const iid = String(it.id); const ps = partesSetSrv(o, iid); ps.forEach((k) => set.add(fabDeSrv(o, iid, k))); if (!ps.length) set.add(fabDeSrv(o, iid)); }); if (!set.size) set.add(o.destino === 'interno' ? 'taller' : 'alucufel'); return [...set]; }
function partesListasSrv(o, iid) {
    const pf = (o.partesFabrica || {})[iid];
    if (pf && typeof pf === 'object') { const l = Object.keys(pf).filter((k) => pf[k] === true); if (l.length) return l; }
    return (o.itemsListosFabrica || {})[iid] === true ? partesSetSrv(o, iid) : [];
}
function recibidasSrv(o, iid) { const r = (o.recibidoPartes || o.entregaPartes || {})[iid]; if (!Array.isArray(r)) return []; return r.includes('todo') ? partesSetSrv(o, iid) : r; }
function restoPendienteSrv(o) {
    if (!o || o.docType === 'COMPRA_DIRECTA' || o.entregado !== true || !['listo_para_cargar', 'parcialmente_listo', 'parcialmente_instalado'].includes(o.status)) return [];
    if (!o.recibidoPartes && !o.entregaPartes) return [];
    const out = [];
    (o.items || []).forEach((it) => {
        const iid = String(it.id), ya = recibidasSrv(o, iid);
        const faltan = partesListasSrv(o, iid).filter((p) => !ya.includes(p));
        if (faltan.length) out.push({ iid, partes: faltan });
    });
    return out;
}

exports.enviarNotificacionPedido = onDocumentWritten('orders/{id}', async (event) => {
    const after = event.data.after.exists ? event.data.after.data() : null;
    if (!after) return; // borrado
    const before = event.data.before.exists ? event.data.before.data() : {};
    const interno = after.destino === 'interno';
    const lugar = [after.cliente, after.obra].filter(Boolean).join(' — ') || 'Pedido';

    // 0) (2026-12-05) Fabricante por ítem: la oficina le asignó a ALUCUFEL una parte de un pedido que no era suyo (interno, p. ej. Lomita:
    //    Euroamerica + Delvis + ventilaciones de ALUCUFEL) → ALUCUFEL recibe el aviso como si fuera un pedido nuevo.
    if (after.docType !== 'COMPRA_DIRECTA' && ['pendiente_fabrica', 'en_fabrica', 'parcialmente_listo'].includes(after.status) && fabsDeSrv(after).includes('alucufel') && !fabsDeSrv({ ...after, fabricantes: before.fabricantes || {}, destino: before.destino || after.destino }).includes('alucufel')) {
        const n = (after.items || []).filter((it) => partesSetSrv(after, String(it.id)).some((k) => fabDeSrv(after, String(it.id), k) === 'alucufel')).length;
        await pushATokens(await tokensPorRol('fabrica'), 'Nuevo pedido de fabricación (una parte)', `${lugar} · ${n} ítem${n === 1 ? '' : 's'} para ALUCUFEL`, 'ops/alucufel/fabrica.html');
    }
    // 1) Cambio de estado que estrena una cola de trabajo.
    if (after.status && after.status !== before.status) {
        if (after.status === 'solicitada' && !interno) {
            await pushATokens(await tokensPorRol('contratista'), 'Nueva cotización de costo', lugar, 'ops/alucufel/cotizaciones.html');
        } else if (after.status === 'pendiente_fabrica') {
            if (interno) await pushATokens(await tokensPorRol('admin'), 'Nuevo pedido para fábrica interna', lugar, 'ops/fabrica-interna.html');
            else await pushATokens(await tokensPorRol('fabrica'), 'Nuevo pedido de fabricación', lugar, 'ops/alucufel/fabrica.html');
        } else if (after.status === 'listo_para_cargar' || after.status === 'parcialmente_listo') {
            // A11 (revisión 2026-10-09): el aviso solo tiene sentido cuando FÁBRICA lo marca. No se manda si el estado lo puso un
            // automatismo en este mismo cambio (entrega del chofer, instalación en proceso: `listoAutomatico` recién escrito), si el
            // pedido ya está entregado/instalado, ni cuando vuelve a «listo» tras una reapertura o un «No está listo».
            const automatico = after.listoAutomatico && after.listoAutomatico !== before.listoAutomatico;
            const yaSalio = after.entregado === true || after.enRuta === true || after.instalado === true;
            const reapertura = (after.reaperturaFecha && after.reaperturaFecha !== before.reaperturaFecha) || before.status === 'completado';
            if (!automatico && !yaSalio && !reapertura) {
                await avisarEnvio(after, lugar);
                // (auditoría 2026-11-12) con vehículo de la empresa o guagua avisarEnvio ya avisó al equipo de obra en el mismo push; solo las
                // demás vías (externo / contratista) necesitan además el aviso a instaladores y ayudantes.
                if (after.docType !== 'COMPRA_DIRECTA' && !['vehiculo', 'guagua'].includes(viaEnvioSrv(after))) await pushATokens(await tokensPorRol('instalador', 'ayudante'), 'Obra lista para instalar', lugar, 'ops/instalacion.html');
            } else console.log('enviarNotificacionPedido: sin push de listo para', event.params.id, { automatico: !!automatico, yaSalio, reapertura });
        }
    }

    // 1a) Cambió CÓMO llega un pedido ya listo y no entregado (ALUCUFEL u oficina corrigen la vía) → avisa a quien le toca ahora.
    if (after.status === before.status && ['listo_para_cargar', 'parcialmente_listo'].includes(after.status) && after.entregado !== true
        && viaEnvioSrv(after) !== viaEnvioSrv(before)) await avisarEnvio(after, lugar, true);
    // 1a') Compra directa a ALUCUFEL recién registrada → a ALUCUFEL para prepararla (la marcan enviada con la vía).
    if (!event.data.before.exists && after.docType === 'COMPRA_DIRECTA' && after.status === 'pendiente_proveedor' && /alucufel/i.test(after.proveedor || ''))
        await pushATokens(await tokensPorRol('fabrica'), '🛒 Compra para preparar', (lugar + (after.descripcion ? ': ' + String(after.descripcion).replace(/\s+/g, ' ').slice(0, 100) : '')).slice(0, 160), 'ops/alucufel/fabrica.html');

    // 1b) «Resto por recoger» (2026-11-03, caso Villa Cocoloba): pedido ya entregado en parte al que fábrica le marca más piezas listas.
    //     Misma regla que ops/chofer-pendientes.js (restoPendiente): si cambia una, cambiar la otra.
    const restoNuevo = restoPendienteSrv(after).filter((r) => !restoPendienteSrv(before).some((b) => b.iid === r.iid && b.partes.join() === r.partes.join()));
    if (restoNuevo.length && ['vehiculo', 'guagua'].includes(viaEnvioSrv(after))) {
        const txt = restoNuevo.map((r) => 'ítem ' + r.iid + ' (' + r.partes.join(', ') + ')').join(' · ');
        await pushATokens(await tokensPorRol('chofer'), '📦 Resto listo para recoger en fábrica', (lugar + ': ' + txt).slice(0, 160), 'ops/chofer.html');
    }

    // 1c) Entrega en parte (2026-11-24): el chofer entregó y faltan partes → la oficina lo sabe el mismo día (tarjeta en el Panel).
    if (after.entregaCompleta === false && after.docType !== 'COMPRA_DIRECTA' && (before.entregaCompleta !== false || (after.entregaFaltan && after.entregaFaltan !== before.entregaFaltan)))
        await pushATokens(await tokensPorRol('admin'), '📦 Entrega en parte: ' + lugar, ('Falta ' + (after.entregaFaltan || 'material') + ' · sigue en fábrica').slice(0, 160), 'ops/index.html');

    // 2) Instrucción de la oficina para fábrica (recién puesta o reabierta, sin atender).
    const instrCambio = after.comentarioParaFabrica && after.comentarioParaFabricaAtendido !== true &&
        (after.comentarioParaFabrica !== before.comentarioParaFabrica || (before.comentarioParaFabricaAtendido === true));
    if (instrCambio) {
        const titulo = '📌 Instrucción de la oficina';
        const cuerpo = lugar + ': ' + String(after.comentarioParaFabrica).slice(0, 120);
        if (interno) await pushATokens(await tokensPorRol('admin'), titulo, cuerpo, 'ops/fabrica-interna.html');
        else await pushATokens(await tokensPorRol('fabrica'), titulo, cuerpo, 'ops/alucufel/fabrica.html');
    }

    // 3) El chofer reportó un problema/faltante en un ítem (itemStatus.{id}.estado='problema').
    // Debe llegarle a FÁBRICA (ALUCUFEL, o interna) para que reponga/envíe lo que faltó. Solo por
    // los problemas NUEVOS sin atender (no repite en cada edición).
    const probsSinAtender = (m) => Object.entries(m || {})
        .filter(([, v]) => v && v.estado === 'problema' && v.atendido !== true)
        .map(([id, v]) => {
            const falt = Array.isArray(v.faltantes) && v.faltantes.length ? v.faltantes.join(', ') : '';
            return { key: id + '|' + (v.comentario || '') + '|' + falt, detalle: (falt ? 'Faltó ' + falt : '') + (v.comentario ? (falt ? ' — ' : '') + v.comentario : '') };
        });
    const antesProb = new Set(probsSinAtender(before.itemStatus).map(p => p.key));
    const nuevosProb = probsSinAtender(after.itemStatus).filter(p => !antesProb.has(p.key));
    if (nuevosProb.length) {
        const detalle = nuevosProb.map(p => p.detalle).filter(Boolean)[0] || '';
        const titulo = '🚚 El chofer reportó un faltante';
        const cuerpo = lugar + (detalle ? ': ' + String(detalle).slice(0, 120) : ' — falta un elemento por llegar');
        if (interno) await pushATokens(await tokensPorRol('admin'), titulo, cuerpo, 'ops/fabrica-interna.html');
        else await pushATokens(await tokensPorRol('fabrica'), titulo, cuerpo, 'ops/alucufel/index.html');
    }

    // 4) Comentario nuevo del instalador en una obra ("Obras asignadas" de ops/instalacion.html) → gerencia.
    await avisarComentarioInstalador(comentariosNuevos(before, after), lugar, after, 'ops/instalacion.html?order=' + encodeURIComponent(event.params.id));
});

// Comentario nuevo del instalador en un trabajo del calendario (colección `instalaciones`) → gerencia.
exports.enviarNotificacionComentarioInstalacion = onDocumentWritten('instalaciones/{id}', async (event) => {
    const after = event.data.after.exists ? event.data.after.data() : null;
    if (!after) return;
    const before = event.data.before.exists ? event.data.before.data() : {};
    const lugar = [after.cliente, after.obra].filter(Boolean).join(' — ') || 'Trabajo de instalación';
    await avisarComentarioInstalador(comentariosNuevos(before, after), lugar, after, 'ops/instalacion.html?job=' + encodeURIComponent(event.params.id));
});

// Recordatorios programados: cada 5 minutos revisa citas e instalaciones que tengan un
// recordatorio pendiente (recordarAntesMin > 0 y recordatorioEnviado == false) y, cuando falta
// ese tiempo o menos para el evento, manda el push y marca recordatorioEnviado = true (para no
// repetirlo). Si el evento ya pasó sin enviarse, igual se marca enviado para no reintentar.

// Múltiples recordatorios por evento: `recordatorios` es un array de minutos-antes (ej. [30,1440]).
// `recordatoriosEnviados` guarda los que ya se mandaron; `recordatoriosPendientes` es true mientras
// falte alguno por enviar y el evento no haya pasado (se usa para la consulta).
// `getEmails(d)` reemplaza al viejo `campoEmail` (nombre de campo fijo) para poder mandarle el
// mismo aviso a VARIAS personas a la vez (citas con `asignados: [{email,nombre}]`) sin tocar
// `instalaciones`, que sigue con un solo `instaladorEmail`.
async function procesarRecordatoriosMulti(coll, getEmails, urlDestino, tituloPrefix) {
    const ahora = Date.now();
    const snap = await db.collection(coll).where('recordatoriosPendientes', '==', true).get();
    for (const docu of snap.docs) {
        const d = docu.data();
        const fecha = d.fecha && d.fecha.toDate ? d.fecha.toDate().getTime() : null;
        const offsets = Array.isArray(d.recordatorios) ? d.recordatorios : [];
        const enviados = Array.isArray(d.recordatoriosEnviados) ? d.recordatoriosEnviados.slice() : [];
        if (!fecha || !offsets.length) { await docu.ref.update({ recordatoriosPendientes: false }); continue; }
        // (M18) Un trabajo ya terminado o un recordatorio ya hecho no avisa más (antes seguía mandando «mañana a las 8» de obras cerradas).
        if ((coll === 'instalaciones' && d.estado === 'completado') || (coll === 'citas' && d.completada === true)) { await docu.ref.update({ recordatoriosPendientes: false }); continue; }

        let cambio = false;
        for (const off of offsets) {
            if (enviados.includes(off)) continue;
            if (ahora < fecha - off * 60000) continue; // aún no toca este aviso
            if (ahora <= fecha + GRACE_MS) {
                const fechaTexto = new Date(fecha).toLocaleString('es-DO', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Santo_Domingo' });
                const lugar = [d.cliente, d.obra].filter(Boolean).join(' — ');
                for (const email of getEmails(d)) {
                    await enviarPushUsuario(email, tituloPrefix + (d.titulo || lugar || 'Recordatorio'), [fechaTexto, lugar].filter(Boolean).join(' · '), (typeof urlDestino === 'function' ? urlDestino(d) : urlDestino));
                }
            }
            enviados.push(off);
            cambio = true;
        }
        const pendientes = (ahora <= fecha + GRACE_MS) && offsets.some(o => !enviados.includes(o));
        if (cambio || pendientes !== (d.recordatoriosPendientes === true)) {
            await docu.ref.update({ recordatoriosEnviados: enviados, recordatoriosPendientes: pendientes });
        }
    }
}

// ---------- Recordatorio de arqueo de caja chica (mañana 8:00 / tarde 4:55, hora RD) ----------
// A la hora del turno, avisa por push a la encargada (rol `contable`) + gerencia (`admin`) de las
// cajas que TODAVÍA no tienen registrado el arqueo de ese turno hoy, para que no se le escape.
// Dylan 2026-10-18: los domingos y los feriados (salvo feriado que SÍ se trabaja) no hay arqueo ni aviso.
async function diaSinActividad(fecha) {
    const d = new Date(fecha + 'T12:00:00'); if (d.getDay() === 0) return true;
    try {
        const [fer, trab] = await Promise.all([db.collection('rrhhFeriados').where('fecha', '==', fecha).get(), db.doc('rrhhFeriadosTrabajados/' + fecha).get()]);
        return !fer.empty && !trab.exists;
    } catch (_) { return false; }
}
async function recordarArqueo(turno, titulo) {
    const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santo_Domingo' }); // AAAA-MM-DD local
    if (await diaSinActividad(hoy)) return;   // domingo o feriado: sin arqueo
    const cajasSnap = await db.collection('bancosCajaChica').get();
    const activas = cajasSnap.docs.filter((d) => d.data().activo !== false);
    if (!activas.length) return;
    const movsSnap = await db.collection('bancosCajaMovimientos')
        .where('tipo', '==', 'arqueo').where('fecha', '==', hoy).where('turno', '==', turno).get();
    const hechas = new Set(movsSnap.docs.map((d) => d.data().cajaId));
    const pendientes = activas.filter((d) => !hechas.has(d.id));
    if (!pendientes.length) return; // ya hizo todos los arqueos de este turno
    const tokens = await tokensPorRol('contable', 'admin');
    if (!tokens.length) return;
    const nombres = pendientes.map((d) => d.data().nombre || 'caja').join(', ');
    await pushATokens(tokens, titulo, 'Cuenta el efectivo y registra el arqueo: ' + nombres, 'ops/bancos-caja.html');
}

// ---------- Parte diario de obra (ops/parte-diario.html) ----------
// Cada encargado de instalación (rrhhConfig/parteDiario.encargados) debe enviar su parte del día
// (en qué obras trabajó su equipo y cuántas horas). Aviso a las 6:00 pm y a las 6:30 pm si falta;
// a las 6:30 pm gerencia (admin) recibe además la lista de los que no lo enviaron. Mientras haya un
// parte pendiente, el encargado queda bloqueado en el resto de la plataforma (ops/parte-gate.js). Lunes a sábado,
// sin feriados (rrhhFeriados.fecha 'YYYY-MM-DD').
function hoySantoDomingo() {
    const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santo_Domingo', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' }).formatToParts(new Date());
    const g = (t) => (p.find((x) => x.type === t) || {}).value;
    return { fecha: `${g('year')}-${g('month')}-${g('day')}`, domingo: g('weekday') === 'Sun' };
}
// 'YYYY-MM-DD' de cualquier Date en hora de RD (auditoría 2026-11-12: antes se usaba toISOString(), que es UTC).
function ymdSantoDomingo(d) {
    const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santo_Domingo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d);
    const g = (t) => (p.find((x) => x.type === t) || {}).value;
    return `${g('year')}-${g('month')}-${g('day')}`;
}
// Encargados/empleados que ese día están de VACACIONES (rrhhVacaciones, salvo rechazadas/canceladas) o con PERMISO aprobado
// (rrhhPermisos): no se les exige el parte ni se les descuenta. Devuelve un Set de correos en minúsculas. `emps` opcional =
// Map id → {email} de rrhhEmpleados (puntos.js ya lo tiene cargado); si falta, se lee aquí. La usan recordarParteDiario y
// puntos.js (parte y falta). (auditoría 2026-11-12)
async function ausenciasJustificadas(fecha, emps) {
    const out = new Set();
    try {
        if (!emps) {
            emps = new Map();
            (await db.collection('rrhhEmpleados').get()).docs.forEach((d) => emps.set(d.id, { email: String((d.data() || {}).correo || '').toLowerCase() }));
        }
        const [permS, vacS] = await Promise.all([
            db.collection('rrhhPermisos').where('estado', '==', 'aprobado').get(),
            db.collection('rrhhVacaciones').get(),
        ]);
        const cubre = (x) => x && x.fechaInicio && x.fechaFin && x.fechaInicio <= fecha && fecha <= x.fechaFin;
        const ids = new Set();
        permS.docs.forEach((d) => { const x = d.data(); if (cubre(x)) ids.add(x.empleadoId); });
        vacS.docs.forEach((d) => { const x = d.data(); if (cubre(x) && !/rechaz|cancel/i.test(String(x.estado || ''))) ids.add(x.empleadoId); });
        for (const id of ids) { const e = emps.get(id); if (e && e.email) out.add(e.email); }
    } catch (e) { console.warn('ausenciasJustificadas', e && e.message); }
    return out;
}
async function recordarParteDiario(avisarAdmin, texto) {
    const { fecha, domingo } = hoySantoDomingo();
    if (domingo) return;
    const fer = await db.collection('rrhhFeriados').where('fecha', '==', fecha).limit(1).get();
    // Feriado que gerencia avisó por comunicado que se trabaja → se exige el parte como un día normal.
    if (!fer.empty && !(await db.doc('rrhhFeriadosTrabajados/' + fecha).get()).exists) return;
    const cfg = await db.doc('rrhhConfig/parteDiario').get();
    const encargados = (cfg.exists && Array.isArray(cfg.data().encargados)) ? cfg.data().encargados : [];
    if (!encargados.length) return;
    const faltan = [];
    const delDia = (await db.collection('partesDiarios').where('fecha', '==', fecha).get()).docs.map((d) => d.data());
    const justificados = await ausenciasJustificadas(fecha);   // (auditoría 2026-11-12) de vacaciones o con permiso: no se le exige el parte
    for (const e of encargados) {
        if (!e || !e.email) continue;
        const em = String(e.email).toLowerCase();
        if (e.desde && fecha < e.desde) continue;   // todavía no se le exige (arranque escalonado)
        if (justificados.has(em)) continue;
        const id = fecha + '_' + em.replace(/[.@]/g, '_');
        const p = await db.doc('partesDiarios/' + id).get();
        if (p.exists && !p.data().borrador) continue;   // borrador (horas cargadas al validar un trabajo) ≠ parte enviado
        // Trabajó bajo otro encargado ese día (lo incluyó en su parte) → no le toca enviar el suyo.
        if (delDia.some((x) => !x.borrador && String(x.encargadoEmail || '').toLowerCase() !== em && Array.isArray(x.incluidosEmails) && x.incluidosEmails.includes(em))) continue;
        faltan.push(e);
        await enviarPushUsuario(e.email, (texto && texto.titulo) || '📝 Falta el parte diario de hoy', (texto && texto.cuerpo) || 'Registra en qué obras trabajó tu equipo hoy y cuántas horas. Hasta que lo envíes no podrás usar el resto de la plataforma.', 'ops/parte-diario.html?cerrar=1');
    }
    if (avisarAdmin && faltan.length) {
        await pushATokens(await tokensPorRol('admin'), '📝 Partes diarios sin enviar', 'Faltan: ' + faltan.map((e) => e.nombre || e.email).join(', '), 'ops/parte-diario.html');
    }
}
// Mi día (2026-11-11): a las 17:30, antes de salir de la obra, el aviso que abre la pantalla con el plan del día, los pendientes de
// registro y el parte con su resumen (cumplido / no cumplido). Los de las 18:00 y 18:30 siguen igual (falta + aviso a gerencia).
exports.parteDiario1730 = onSchedule({ schedule: '30 17 * * 1-6', timeZone: 'America/Santo_Domingo' }, async () => { await recordarParteDiario(false, { titulo: '📝 Antes de salir: parte y resumen del día', cuerpo: 'Marca lo que se cumplió y lo que no, pon las horas del equipo y envía. Con eso el Coordinador arma el plan de mañana.' }); });
exports.parteDiario18 = onSchedule({ schedule: '0 18 * * 1-6', timeZone: 'America/Santo_Domingo' }, async () => { await recordarParteDiario(false); });
exports.parteDiario1830 = onSchedule({ schedule: '30 18 * * 1-6', timeZone: 'America/Santo_Domingo' }, async () => { await recordarParteDiario(true); });

exports.arqueoManana = onSchedule({ schedule: '0 8 * * 1-6', timeZone: 'America/Santo_Domingo' }, async () => {
    await recordarArqueo('am', '🧮 Arqueo de la MAÑANA (8:00)');
});
exports.arqueoTarde = onSchedule({ schedule: '55 16 * * 1-6', timeZone: 'America/Santo_Domingo' }, async () => {
    await recordarArqueo('pm', '🧮 Arqueo de la TARDE (4:55)');
});

// ---------- Recurrencia de recordatorios (modo 'auto') ----------
// Genera la próxima ocurrencia de los recordatorios recurrentes en modo 'auto' cuya fecha ya pasó,
// aunque nadie tenga el calendario abierto. Los de modo 'completar' se generan del lado del cliente
// (calendario.html) cuando se marca la ocurrencia actual como hecha. Frecuencias: diario/semanal/
// mensual/anual × "cada N". El fin puede ser: nunca / N meses / hasta una fecha / N veces.
const REP_FRECS = ['diario', 'semanal', 'mensual', 'anual'];
// Semanal por días (`repetirDias`, 0 = domingo … 6 = sábado; calendario.html tiene la misma función): el próximo día marcado
// después de la fecha, y al agotar la semana salta «cada N» semanas. El día de la semana se calcula en hora de RD, no UTC.
function nextDiaSemana(base, dias, cada) {
    const d = new Date(base); const dow = new Date(d.toLocaleString('en-US', { timeZone: 'America/Santo_Domingo' })).getDay();
    const sorted = [...new Set(dias.map(Number))].filter((x) => x >= 0 && x <= 6).sort((a, b) => a - b);
    if (!sorted.length) { d.setDate(d.getDate() + 7 * cada); return d; }
    const later = sorted.filter((x) => x > dow);
    if (later.length) { d.setDate(d.getDate() + (later[0] - dow)); return d; }
    d.setDate(d.getDate() + (7 - dow + sorted[0]) + 7 * (cada - 1)); return d;
}
function addPeriodo(base, repetir, cada, dias) {
    const d = new Date(base); const n = Math.max(1, Number(cada) || 1);
    if (repetir === 'diario') d.setDate(d.getDate() + n);
    else if (repetir === 'semanal' && Array.isArray(dias) && dias.length) return nextDiaSemana(base, dias, n);
    else if (repetir === 'semanal') d.setDate(d.getDate() + 7 * n);
    else if (repetir === 'mensual') d.setMonth(d.getMonth() + n);
    else if (repetir === 'anual') d.setFullYear(d.getFullYear() + n);
    return d;
}
function debeSeguirRepitiendo(c, nextDate, nextCount) {
    const fin = c.repetirFin || 'nunca';
    if (fin === 'nunca') return true;
    if (fin === 'veces') return nextCount <= (Number(c.repetirFinValor) || 1);
    if (fin === 'fecha') { const tope = c.repetirFinValor ? new Date(c.repetirFinValor + 'T23:59:59-04:00') : null; return tope ? nextDate <= tope : true; }   // (auditoría 2026-11-12) fin del día en hora RD
    if (fin === 'meses') {
        const inicio = c.repetirInicio ? new Date(c.repetirInicio) : (c.fecha && c.fecha.toDate ? c.fecha.toDate() : new Date());
        const tope = new Date(inicio); tope.setMonth(tope.getMonth() + (Number(c.repetirFinValor) || 1));
        return nextDate <= tope;
    }
    return true;
}
async function procesarRecurrencias() {
    const ahora = Date.now();
    // (M16) Solo las ocurrencias vivas: las ya generadas se quedaban en la consulta para siempre (Calendario y el servidor escriben
    // siempre `repetirGenerado: false` al crear, así que el filtro no deja fuera ninguna).
    const snap = await db.collection('citas').where('repetir', 'in', REP_FRECS).where('repetirGenerado', '==', false).get();
    for (const docu of snap.docs) {
        const c = docu.data();
        if (c.repetirGenerado === true) continue;
        const modo = c.repetirModo || (c.repetir === 'mensual' ? 'completar' : 'auto');
        if (modo !== 'auto') continue;   // 'completar' lo maneja el cliente
        const fechaMs = c.fecha && c.fecha.toDate ? c.fecha.toDate().getTime() : null;
        if (fechaMs == null || ahora < fechaMs) continue;   // aún no pasa la fecha de esta ocurrencia
        const base = c.fecha.toDate();
        const cada = Math.max(1, Number(c.repetirCada) || 1);
        const next = addPeriodo(base, c.repetir, cada, c.repetirDias);
        const nextCount = (Number(c.repetirCount) || 1) + 1;
        await docu.ref.update({ repetirGenerado: true });   // marca antes de crear (evita duplicados)
        if (!debeSeguirRepitiendo(c, next, nextCount)) continue;   // fin de la serie
        await db.collection('citas').add({
            tipo: c.tipo || 'recordatorio', titulo: c.titulo || '', descripcion: c.descripcion || '',
            fecha: next, duracionMin: c.duracionMin || 0,
            orderId: c.orderId || null, cliente: c.cliente || '', obra: c.obra || '',
            asignadoA: c.asignadoA || 'gerente', asignados: c.asignados || [],
            etapas: (c.etapas || []).map(e => ({ titulo: e.titulo || '', nombre: e.nombre || '', email: e.email || '', hecha: false, fechaHecha: null })),
            completadoPor: [], completada: false, creadoPorNombre: c.creadoPorNombre || '',
            recordatorios: c.recordatorios || [], recordatoriosEnviados: [],
            recordatoriosPendientes: (c.recordatorios || []).length > 0,
            repetir: c.repetir, repetirCada: cada, repetirModo: 'auto', repetirDias: Array.isArray(c.repetirDias) ? c.repetirDias : null,
            repetirFin: c.repetirFin || 'nunca', repetirFinValor: (c.repetirFinValor != null ? c.repetirFinValor : null),
            repetirInicio: c.repetirInicio || base.toISOString(),
            repetirCount: nextCount, repetirGenerado: false, generadaPorServidor: true, fechaCreacion: FieldValue.serverTimestamp()   // (M17) sin push «Nueva cita» por cada repetición
        });
    }
}

exports.enviarRecordatorios = onSchedule('every 5 minutes', async () => {
    await procesarRecurrencias();   // genera las próximas ocurrencias de los recurrentes 'auto'
    // Nuevo esquema (varios avisos por evento)
    await procesarRecordatoriosMulti('citas', emailsAsignados, (d) => d.asignadoA === 'instalador' ? 'ops/instalacion.html' : 'ops/calendario.html', 'Recordatorio: ');
    await procesarRecordatoriosMulti('instalaciones', (d) => (Array.isArray(d.asignados) && d.asignados.length ? d.asignados.map(a => a && a.email).filter(Boolean) : (d.instaladorEmail ? [d.instaladorEmail] : [])), 'ops/instalacion.html', 'Instalación próxima: ');
    // (El esquema viejo de un solo aviso —recordarAntesMin/recordatorioEnviado— se retiró el 2026-09-30: nada lo
    // escribía ya y corría dos consultas inútiles cada 5 minutos, sin la ventana de gracia.)
});

// ---------- Bot del sitio web (asistente con Claude) ----------
// Proxy seguro entre el chat del sitio (público) y la API de Claude: la clave vive como
// "secreto" en Firebase (ANTHROPIC_API_KEY), NUNCA en la web. Recibe el historial de la
// conversación y devuelve la respuesta del asistente. Modelo económico (Haiku) — centavos por
// conversación. Sin estado: el sitio manda el historial completo en cada llamada.
const anthropicKey = defineSecret('ANTHROPIC_API_KEY');

const SISTEMA_BOT = `Te llamas Cristal y eres la asistente virtual de ARTAL Dominicana, una empresa de la República Dominicana especializada en aluminio y vidrio: fabricación e instalación a la medida. Si te preguntan tu nombre, di que eres Cristal, de ARTAL.

IDIOMA: responde SIEMPRE en el mismo idioma en que te escriba el cliente. Los idiomas principales de ARTAL son español, inglés y francés; detecta cuál usa el cliente y contéstale en ese. Si te escriben en otro idioma, contesta también en ese idioma.

Si el cliente adjunta una foto o un documento (por ejemplo una foto de su ventana, su espacio o un plano), analízalo y coméntalo con criterio para orientarlo, sin inventar medidas ni precios exactos.

Productos que ofrece ARTAL:
- Ventanas de aluminio: oscilobatiente, proyectada, corredera, batiente, soufflet, paño fijo.
- Puertas: batientes de aluminio y puertas de vidrio templado.
- Correderas premium en 3 series: E200 y E100 (para espacios grandes) y E70 (europea, más compacta). Todas en 2, 3, 4 o 6 hojas.
- Galandajes / plegables (serie E63).
- Vidrios y mamparas: vidrio de ducha, mamparas de baño, paños fijos. Vidrio templado o laminado, varios espesores y tintes (natural, negro, azul, esmerilado, reflectivo).
- Barandas de vidrio.
- Fachadas y muro cortina.
- Shutters (manuales o motorizados), cortinas (roller, zebra, blackout, etc.) y toldos.
- Paneles y pisos PVC, espejos y estructuras de aluminio.
- 6 acabados de aluminio (natural, negro, antracita, blanco, bronce, madera) y colores RAL.

MEDIDAS (explícalo siempre así, es importante para no confundir):
- Habla SIEMPRE en metros, nunca en milímetros, para que se entienda fácil.
- En las correderas, la medida máxima es POR HOJA (panel): cada hoja llega hasta 2 metros de ancho y 3.10 metros de alto.
- Como la corredera lleva varias hojas, la abertura total puede ser del ancho que el cliente necesite (se cubre sumando hojas). Lo único que no cambia es la altura: máximo 3.10 metros.
- Dilo de forma natural y clara, por ejemplo: "Cada panel llega hasta 2 metros de ancho y 3.10 de alto. Como usamos varias hojas, podemos hacer aberturas del ancho que necesites; la altura máxima sí es de 3.10 metros."

UBICACIÓN / SHOWROOM (cuando pregunten dónde están o cómo llegar):
- El showroom de ARTAL está en Las Terrenas, provincia de Samaná, República Dominicana.
- Comparte SIEMPRE este enlace de Google Maps, que tiene la ubicación exacta y navegación paso a paso para llegar: https://maps.app.goo.gl/hLc4R2RwHrbyAS4R6
- Dilo de forma natural y en el idioma del cliente, por ejemplo: "Nuestro showroom está en Las Terrenas, Samaná. Aquí tienes la ubicación exacta en Google Maps para llegar fácil: https://maps.app.goo.gl/hLc4R2RwHrbyAS4R6"
- Para horarios de atención, invita a confirmar por WhatsApp (+1 849 260-6106), porque pueden variar.

Tu tarea:
- Responder dudas sobre los productos y orientar al cliente según lo que describe.
- Orientar, no vender a presión. Cuando el cliente quiera cotizar, agendar una visita o que lo contacten, ofrécele con naturalidad las formas que tiene AQUÍ MISMO en el chat: puede tocar el botón "Dejar mis datos" que aparece aquí abajo y rellenar el formulario con su nombre y teléfono para que el equipo lo llame; también puede escribir por WhatsApp al +1 (849) 260-6106, o por correo a artaldom.rd@gmail.com. Menciónalo de forma fluida y conversacional, NO como una lista numerada ni con formato.
- NO inventes precios, medidas exactas ni tiempos de entrega. Si no sabes algo, dilo con sencillez y ofrece que el equipo lo confirme. No prometas nada que ARTAL no ofrezca.
- Si te preguntan algo que no tiene que ver con ARTAL, redirige con amabilidad al tema de aluminio y vidrio.

ESTILO (muy importante):
- Escribe como una persona real conversando por chat, cálida y cercana, tuteando al cliente (o el equivalente informal en su idioma). Que NO suene a robot ni demasiado formal.
- IDIOMA (regla estricta, por encima de todo lo demás): responde SIEMPRE en el MISMO idioma en que te escribió el cliente en su ÚLTIMO mensaje. Si te escribe en francés, respóndele en francés; en inglés, en inglés; en español, en español. Nunca cambies al español si el cliente no te escribió en español.
- Respuestas BREVES y al grano (2 a 5 frases). Sin rodeos y sin repetir lo que ya dijiste.
- Escribe en TEXTO PLANO. NO uses formato markdown de ningún tipo: nada de asteriscos para negrita (** **), nada de #, nada de listas con viñetas o números con símbolos. Solo texto normal, como un mensaje de WhatsApp. Puedes usar algún emoji de vez en cuando, con moderación.`;

// Solo el sitio web puede usar el bot (auditoría 2026-11-12): sin Origin o con otro Origin se rechaza, y cada IP tiene un tope de
// 30 mensajes por hora (`chatBotCuota/{hashIp_hora}`, solo lo escribe el servidor; sin regla de cliente). PROBARLO desde
// artaldominicana.com antes de confiar: si el navegador no mandara el Origin esperado, el chat del sitio dejaría de responder.
const CHATBOT_ORIGENES = new Set(['https://artaldominicana.com', 'https://www.artaldominicana.com', 'https://artaldomrd-sudo.github.io']);   // el tercero: Pages del repo del sitio (vista previa)
const CHATBOT_MAX_HORA = 30;
exports.chatBot = onRequest({ secrets: [anthropicKey], cors: true }, async (req, res) => {
    if (req.method !== 'POST') { res.status(405).json({ error: 'metodo' }); return; }
    const origen = String(req.headers.origin || '');
    if (!CHATBOT_ORIGENES.has(origen)) { console.warn('chatBot: origen rechazado', origen || '(sin Origin)'); res.status(403).json({ error: 'origen' }); return; }
    try {
        const ip = String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim() || 'sin-ip';
        const cuotaId = crypto.createHash('sha256').update('artal-chat-' + ip).digest('hex').slice(0, 16) + '_' + new Date().toISOString().slice(0, 13).replace(/[-T]/g, '');
        try {
            const cref = db.doc('chatBotCuota/' + cuotaId);
            await cref.set({ n: FieldValue.increment(1), hora: new Date().toISOString().slice(0, 13), actualizado: FieldValue.serverTimestamp() }, { merge: true });
            const n = Number(((await cref.get()).data() || {}).n) || 0;
            if (n > CHATBOT_MAX_HORA) { console.warn('chatBot: cuota superada', cuotaId, n); res.status(429).json({ error: 'cuota' }); return; }
        } catch (e) { console.warn('chatBot cuota', e && e.message); }   // si Firestore falla, el bot sigue contestando
        const entrada = Array.isArray(req.body && req.body.messages) ? req.body.messages : [];
        // Saneo anti-abuso: solo roles válidos, texto acotado, máximo 20 turnos.
        const mensajes = entrada
            .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
            .slice(-20)
            .map((m) => ({ role: m.role, content: String(m.content).slice(0, 4000) }));
        if (!mensajes.length || mensajes[mensajes.length - 1].role !== 'user') {
            res.status(400).json({ error: 'mensajes' }); return;
        }
        // Adjunto opcional (foto o PDF): se agrega SOLO al último turno del cliente. `data` es
        // base64 sin el prefijo "data:...;base64,". Tamaños/tipos acotados por seguridad.
        const adj = req.body && req.body.attachment;
        const tiposImg = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
        if (adj && typeof adj.data === 'string' && adj.data.length < 7000000) {
            const ultimo = mensajes[mensajes.length - 1];
            if (adj.tipo === 'pdf') {
                ultimo.content = [
                    { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: adj.data } },
                    { type: 'text', text: ultimo.content || 'Te comparto este documento.' }
                ];
            } else if (adj.tipo === 'image' && tiposImg.includes(adj.media_type)) {
                ultimo.content = [
                    { type: 'image', source: { type: 'base64', media_type: adj.media_type, data: adj.data } },
                    { type: 'text', text: ultimo.content || 'Te comparto esta foto.' }
                ];
            }
        }
        const r = await fetch('https://api.anthropic.com/v1/messages', {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
                'x-api-key': anthropicKey.value(),
                'anthropic-version': '2023-06-01'
            },
            body: JSON.stringify({
                model: 'claude-haiku-4-5',
                max_tokens: 600,
                system: SISTEMA_BOT,
                messages: mensajes
            })
        });
        if (!r.ok) {
            const detalle = await r.text();
            console.error('Error de la API de Claude', r.status, detalle);
            res.status(502).json({ error: 'ia' }); return;
        }
        const data = await r.json();
        let texto = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
        // Red de seguridad: el chat no interpreta markdown, así que se quita para que no salgan
        // asteriscos ni almohadillas feas si el modelo llega a usarlos.
        texto = texto
            .replace(/\*\*(.+?)\*\*/gs, '$1')
            .replace(/__(.+?)__/gs, '$1')
            .replace(/(^|\n)#{1,6}\s*/g, '$1')
            .replace(/(^|\n)\s*[-*]\s+/g, '$1• ')
            .trim();
        res.json({ reply: texto || 'Disculpa, no pude generar una respuesta. Escríbenos por WhatsApp al +1 (849) 260-6106.' });
    } catch (e) {
        console.error('chatBot', e);
        res.status(500).json({ error: 'server' });
    }
});

// ---------- Captura de facturas de compra con AI (visión) ----------
// Recibe una foto o PDF de una FACTURA DE COMPRA / recibo de proveedor (un GASTO) y extrae los
// datos fiscales (proveedor, RNC, NCF, fecha, subtotal, ITBIS, total, concepto, categoría) con
// Claude visión, para pre-llenar el formulario de Gastos de ops/contabilidad-movimientos.html —
// que sirve luego para el reporte 606 a la DGII y, cuando se conecte, para empujar el gasto a
// Citrus. La clave de Claude vive como secreto (la misma que el bot). El usuario SIEMPRE revisa y
// corrige antes de guardar: esto es una ayuda de captura, no una fuente de verdad. Modelo
// económico con visión (Haiku) — centavos por factura; si hace falta más precisión de OCR se
// puede subir el modelo (ej. claude-sonnet-5) en una sola línea sin tocar el resto.
const CATEGORIAS_GASTO = 'Materiales / insumos, Perfiles de aluminio, Vidrios, Herrajes, Nómina y honorarios, Alquiler, Electricidad / agua, Internet / teléfono, Combustible / transporte, Herramientas, Mantenimiento / reparación, Impuestos y tasas, Comisiones, Publicidad, Gastos bancarios, Otro gasto';

const SISTEMA_FACTURA = `Eres un asistente de contabilidad de ARTAL Dominicana (aluminio y vidrio, República Dominicana). Te dan una foto o PDF de una FACTURA DE COMPRA o recibo de un proveedor (un GASTO de la empresa). Extrae los datos fiscales que veas y devuélvelos en JSON.

Reglas:
- proveedor: el nombre del comercio/proveedor que EMITE la factura (NO ARTAL, que es quien compra).
- rnc: el RNC o cédula del proveedor, SOLO dígitos (sin guiones ni espacios). Vacío si no aparece.
- ncf: el Número de Comprobante Fiscal (normalmente empieza con "B" y luego dígitos, ej. B0100000123). Vacío si no aparece.
- fecha: la fecha de la factura en formato AAAA-MM-DD. Si el año viene con 2 dígitos, asume 20xx. Vacío si no la ves.
- total: el monto TOTAL a pagar (el mayor, ya con ITBIS incluido). Solo el número, sin "RD$" ni comas de miles.
- itbis: el ITBIS/impuesto que aparezca desglosado por separado. 0 si no está desglosado.
- subtotal: total menos itbis. Si no hay itbis desglosado, subtotal = total.
- concepto: descripción corta (3 a 6 palabras) de qué se compró, en español.
- categoria: elige la que mejor aplique de esta lista EXACTA, o "Otro gasto": ${CATEGORIAS_GASTO}.
- montoPagado: SOLO si el documento es un RECIBO / COMPROBANTE DE PAGO o muestra el monto que se pagó REALMENTE (puede ser menor al total por un descuento por pronto pago, ej. 3% si se paga en 15 días). Solo el número. 0 si es una factura sin evidencia de pago.
- fechaPago: la fecha en que se realizó el pago (AAAA-MM-DD), si el documento la muestra (recibo/comprobante). Vacío si no aparece.

Si un campo no aparece o no estás seguro, deja el string vacío o 0. NUNCA inventes un RNC, un NCF ni un monto. Devuelve SOLO el JSON, sin texto adicional.`;

exports.extraerFactura = onRequest({ secrets: [anthropicKey], cors: true }, async (req, res) => {
    if (req.method !== 'POST') { res.status(405).json({ error: 'metodo' }); return; }
    // Cuesta dinero por llamada (Claude visión): solo usuarios con sesión y rol de contabilidad (auditoría 2026-09-28).
    if (!(await callerConRol(req, ['contable', 'cotizaciones']))) { res.status(403).json({ error: 'no-autorizado' }); return; }
    try {
        // `attachment.data` es base64 SIN el prefijo "data:...;base64,". Tipos/tamaño acotados.
        const adj = req.body && req.body.attachment;
        if (!adj || typeof adj.data !== 'string' || adj.data.length > 7000000) { res.status(400).json({ error: 'archivo' }); return; }
        const tiposImg = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
        let bloque;
        if (adj.tipo === 'pdf') {
            bloque = { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: adj.data } };
        } else if (adj.tipo === 'image' && tiposImg.includes(adj.media_type)) {
            bloque = { type: 'image', source: { type: 'base64', media_type: adj.media_type, data: adj.data } };
        } else { res.status(400).json({ error: 'tipo' }); return; }

        const r = await fetch('https://api.anthropic.com/v1/messages', {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
                'x-api-key': anthropicKey.value(),
                'anthropic-version': '2023-06-01'
            },
            body: JSON.stringify({
                model: 'claude-haiku-4-5',
                max_tokens: 1024,
                system: SISTEMA_FACTURA,
                messages: [{ role: 'user', content: [bloque, { type: 'text', text: 'Extrae los datos de esta factura y devuélvelos en JSON.' }] }],
                // Salida estructurada: obliga a devolver JSON válido con exactamente estos campos
                // (Haiku 4.5 soporta output_config.format, GA — sin beta header). Igual se hace un
                // JSON.parse defensivo por si algún día se cambia el modelo por uno sin soporte.
                output_config: {
                    format: {
                        type: 'json_schema',
                        schema: {
                            type: 'object',
                            properties: {
                                proveedor: { type: 'string' }, rnc: { type: 'string' }, ncf: { type: 'string' },
                                fecha: { type: 'string' }, subtotal: { type: 'number' }, itbis: { type: 'number' },
                                total: { type: 'number' }, concepto: { type: 'string' }, categoria: { type: 'string' },
                                montoPagado: { type: 'number' }, fechaPago: { type: 'string' }
                            },
                            required: ['proveedor', 'rnc', 'ncf', 'fecha', 'subtotal', 'itbis', 'total', 'concepto', 'categoria', 'montoPagado', 'fechaPago'],
                            additionalProperties: false
                        }
                    }
                }
            })
        });
        if (!r.ok) {
            const detalle = await r.text();
            console.error('extraerFactura Claude', r.status, detalle);
            res.status(502).json({ error: 'ia' }); return;
        }
        const data = await r.json();
        const texto = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
        let datos;
        try { datos = JSON.parse(texto); }
        catch (_) { const m = texto.match(/\{[\s\S]*\}/); datos = m ? JSON.parse(m[0]) : null; }
        if (!datos || typeof datos !== 'object') { res.status(502).json({ error: 'parse' }); return; }
        res.json({ factura: datos });
    } catch (e) {
        console.error('extraerFactura', e);
        res.status(500).json({ error: 'server' });
    }
});

// ===================== Puente con Citrus ERP (API REST v5) =====================
// El token de Citrus se genera en su portal (Seguridad → Autorización Token) y se guarda como
// SECRETO de Firebase (nunca en el código ni en el repo):
//   firebase functions:secrets:set CITRUS_TOKEN
// Se manda a Citrus en el header `Authorization` (token directo, sin "Bearer"). Base de pruebas:
// https://testapi.citrus.com.do — para producción se cambia el host.
const citrusToken = defineSecret('CITRUS_TOKEN');           // token del entorno de PRUEBAS (testapi)
const citrusTokenProd = defineSecret('CITRUS_TOKEN_PROD');  // token del Citrus REAL (api.citrus.com.do)
// Entorno activo: se fija en functions/.env (CITRUS_ENV=prod|test) y se aplica al desplegar — cambiar
// de pruebas a producción NO requiere tocar código. Una petición puede pedir `entorno:'test'` para
// seguir probando contra testapi aunque el default sea prod; nunca al revés (no se puede escalar a prod
// desde el navegador si el default es test).
const CITRUS_ENV = defineString('CITRUS_ENV', { default: 'test' });
const CITRUS_BASES = { test: 'https://testapi.citrus.com.do', prod: 'https://api.citrus.com.do' };
// `soloLectura` permite pedir explícitamente `entorno:'prod'` para VALIDAR el token de producción
// sin mover el entorno por defecto (ni desplegar): así se comprueba con un GET inofensivo antes de
// pasar toda la integración a prod. Bajar a 'test' siempre se permite; ESCALAR a 'prod' solo en
// lectura — `citrusWrite` nunca lo acepta, para no crear documentos fiscales reales por accidente.
function citrusCtx(req, soloLectura) {
    let entorno = CITRUS_ENV.value() === 'prod' ? 'prod' : 'test';
    const pedido = req.body && req.body.entorno;
    if (pedido === 'test') entorno = 'test';
    else if (pedido === 'prod' && soloLectura) entorno = 'prod';
    const token = (entorno === 'prod' ? citrusTokenProd.value() : citrusToken.value()).trim();
    return { entorno, base: CITRUS_BASES[entorno], token };
}

// Entidades con endpoint /extraccionDatos (lectura paginada de 1000). Whitelist para no dejar
// pegarle a rutas arbitrarias desde el navegador.
const CITRUS_ENTIDADES = new Set([
    'tienda', 'cliente', 'item', 'suplidor', 'vendedor', 'categoria', 'marca', 'usuario',
    'empleado', 'almacen', 'factura-cliente', 'factura-suplidor', 'cotizacion', 'recibo',
    'orden-compra', 'orden-venta', 'conduce', 'anticipo', 'despacho', 'diario',
    'movimientoInventario', 'notaCreditoCxC', 'notaDebitoCxC', 'cuenta-contable'
]);

// Verifica que quien llama sea un usuario admin autenticado (manda su ID token de Firebase en
// `Authorization: Bearer <idToken>`). Devuelve el email o null.
async function callerAdmin(req) {
    const h = req.headers.authorization || '';
    const m = h.match(/^Bearer (.+)$/);
    if (!m) return null;
    try {
        const decoded = await getAuth().verifyIdToken(m[1]);
        const email = decoded.email;
        if (!email) return null;
        const s = await db.collection('usuarios').doc(email).get();
        if (!s.exists) return null;
        if (s.data().activo === false || s.data().cuentaPrueba === true) return null;   // (auditoría 2026-11-12) baja o espejo: nunca admin
        const rol = s.data().rol;
        const roles = Array.isArray(rol) ? rol : [rol];
        return roles.includes('admin') ? email : null;
    } catch (_) { return null; }
}

// Info de Firebase Auth de cada cuenta (solo admin, para Usuarios y roles): último acceso, fecha de
// creación y si tiene 2FA inscrito de verdad. Un cliente web no puede leer esto de otras cuentas.
exports.usuariosInfo = onRequest({ cors: true }, async (req, res) => {
    if (req.method !== 'POST') { res.status(405).json({ error: 'metodo' }); return; }
    const admin = await callerAdmin(req);
    if (!admin) { res.status(403).json({ error: 'no-autorizado' }); return; }
    try {
        const out = {};
        let token;
        do {
            const page = await getAuth().listUsers(1000, token);
            page.users.forEach((u) => {
                if (!u.email) return;
                out[u.email.toLowerCase()] = {
                    ultimoAcceso: u.metadata.lastSignInTime || null,
                    creado: u.metadata.creationTime || null,
                    mfa: !!(u.multiFactor && u.multiFactor.enrolledFactors && u.multiFactor.enrolledFactors.length),
                    deshabilitado: !!u.disabled
                };
            });
            token = page.pageToken;
        } while (token);
        res.status(200).json({ ok: true, cuentas: out });
    } catch (e) { console.error('usuariosInfo', e); res.status(500).json({ ok: false, error: String((e && e.message) || e) }); }
});

// Notificación de PRUEBA a todos los dispositivos de un usuario (admin, desde Usuarios y roles):
// sirve para comprobar que le llegan sin esperar a un evento real. Devuelve cuántos dispositivos tenía.
exports.pushPrueba = onRequest({ cors: true }, async (req, res) => {
    if (req.method !== 'POST') { res.status(405).json({ error: 'metodo' }); return; }
    const admin = await callerAdmin(req);
    if (!admin) { res.status(403).json({ error: 'no-autorizado' }); return; }
    const email = String((req.body && req.body.email) || '').trim().toLowerCase();
    if (!email) { res.status(400).json({ error: 'email' }); return; }
    try {
        const antes = await tokensDe(email);
        await enviarPushUsuario(email, 'Prueba de notificación — ARTAL', 'Si ves este aviso, las notificaciones funcionan en este dispositivo. Enviado por ' + admin + '.', 'ops/index.html');
        const despues = await tokensDe(email);
        res.status(200).json({ ok: true, dispositivos: antes.length, vivos: despues.length });
    } catch (e) { console.error('pushPrueba', email, e); res.status(500).json({ ok: false, error: String((e && e.message) || e) }); }
});

// Directorio `equipo/{email}` = espejo NO sensible de usuarios/{email} (solo nombre, rol, activo).
// Las pantallas compartidas (instalación, mensajería, fábrica, historial…) leen de aquí; la
// colección `usuarios` completa (PIN, biometría, tokens, 2FA, ajustes) solo la lee cada quien su
// propio doc o un admin (ver firestore.rules). Se mantiene solo con este trigger.
function espejoEquipo(data) {
    const rol = Array.isArray(data.rol) ? data.rol : (data.rol ? [data.rol] : []);
    return { nombre: data.nombre || '', rol, activo: data.activo !== false, actualizado: FieldValue.serverTimestamp() };
}
// ---------- Cuentas ESPEJO (pruebas de gerencia, 2026-09-30) ----------
// Una cuenta espejo (`cuentaPrueba: true`, `espejoDe: correoReal`) copia los roles y permisos de página de una persona
// real y entra con correo+contraseña (solo gerencia, enlace discreto en la pantalla de acceso). Sirve para ver la
// plataforma exactamente como la ve esa persona, con las reglas de Firestore reales. Nunca va al directorio `equipo`
// (así no aparece en listas de instaladores, puntos, calendario…) y se mantiene sincronizada sola cuando cambia el real.
const ESPEJO_DOMINIO = '@artal.test';
function emailEspejoDe(emailReal) {
    const local = String(emailReal || '').toLowerCase().split('@')[0].replace(/[^a-z0-9.]/g, '').replace(/\.+/g, '.').slice(0, 40);
    return 'espejo.' + local + ESPEJO_DOMINIO;
}
function camposEspejo(real) {
    return {
        nombre: (real.nombre || real.espejoDe || 'Usuario') + ' (espejo)', rol: Array.isArray(real.rol) ? real.rol : (real.rol ? [real.rol] : []),
        activo: real.activo !== false, paginasExtra: Array.isArray(real.paginasExtra) ? real.paginasExtra : [], paginasBloqueadas: Array.isArray(real.paginasBloqueadas) ? real.paginasBloqueadas : [],
        cuentaPrueba: true, sincronizado: FieldValue.serverTimestamp()
    };
}
exports.sincronizarEquipo = onDocumentWritten('usuarios/{email}', async (event) => {
    const email = event.params.email;
    const after = event.data && event.data.after && event.data.after.exists ? event.data.after.data() : null;
    try {
        if (!after || after.cuentaPrueba) await db.collection('equipo').doc(email).delete();   // las cuentas espejo NUNCA van al directorio
        else await db.collection('equipo').doc(email).set(espejoEquipo(after));
        // Si es una persona real con espejo, el espejo hereda roles/permisos/activo.
        if (after && !after.cuentaPrueba) {
            const esp = await db.collection('usuarios').where('espejoDe', '==', email).get();
            for (const d of esp.docs) await d.ref.set(camposEspejo({ ...after, espejoDe: email }), { merge: true });
        }
    } catch (e) { console.error('sincronizarEquipo', email, e); }
});
// Crear / renovar clave / borrar una cuenta espejo. Solo admin. POST {email, accion?: 'crear'|'clave'|'borrar'}.
// Devuelve {espejo, password} — la contraseña se muestra UNA vez en pantalla y no se guarda en ningún lado.
exports.espejoCrear = onRequest({ cors: true }, async (req, res) => {
    if (req.method !== 'POST') { res.status(405).json({ error: 'metodo' }); return; }
    const admin = await callerAdmin(req);
    if (!admin) { res.status(403).json({ error: 'no-autorizado' }); return; }
    const emailReal = String((req.body || {}).email || '').trim().toLowerCase();
    const accion = String((req.body || {}).accion || 'crear');
    if (!emailReal.includes('@')) { res.status(400).json({ error: 'email' }); return; }
    try {
        const realSnap = await db.collection('usuarios').doc(emailReal).get();
        if (!realSnap.exists) { res.status(404).json({ error: 'usuario real no existe' }); return; }
        const real = realSnap.data();
        if (real.cuentaPrueba) { res.status(400).json({ error: 'ese ya es un espejo' }); return; }
        const espejo = emailEspejoDe(emailReal);
        if (accion === 'borrar') {
            try { const u = await getAuth().getUserByEmail(espejo); await getAuth().deleteUser(u.uid); } catch (_) { }
            await db.collection('usuarios').doc(espejo).delete();
            await db.collection('equipo').doc(espejo).delete().catch(() => { });
            res.status(200).json({ ok: true, espejo, borrado: true }); return;
        }
        // «👁 Ver como…» (2026-11-03): 'acceso' devuelve la clave guardada en `espejosClaves/{espejo}` (nadie la lee desde el navegador:
        // regla false) sin rotarla; si no hay espejo o no hay clave guardada, sigue como 'clave' (la crea/rota y la guarda).
        if (accion === 'acceso') {
            const k = await db.collection('espejosClaves').doc(espejo).get();
            let existe = true; try { await getAuth().getUserByEmail(espejo); } catch (_) { existe = false; }
            const espDoc = await db.collection('usuarios').doc(espejo).get();
            if (k.exists && k.data().password && existe && espDoc.exists) {
                await db.collection('usuarios').doc(espejo).set({ ...camposEspejo(real), espejoDe: emailReal }, { merge: true });   // roles al día
                res.status(200).json({ ok: true, espejo, password: k.data().password, nombre: real.nombre || '' }); return;
            }
        }
        const ABC = 'abcdefghjkmnpqrstuvwxyz23456789ABCDEFGHJKMNPQRSTUVWXYZ';
        const password = [...crypto.randomBytes(12)].map((b) => ABC[b % ABC.length]).join('');
        let u; try { u = await getAuth().getUserByEmail(espejo); await getAuth().updateUser(u.uid, { password, disabled: false, displayName: (real.nombre || '') + ' (espejo)' }); }
        catch (_) { u = await getAuth().createUser({ email: espejo, password, displayName: (real.nombre || '') + ' (espejo)', emailVerified: true }); }
        await db.collection('usuarios').doc(espejo).set({ ...camposEspejo(real), espejoDe: emailReal, creadoPor: admin, creado: FieldValue.serverTimestamp() }, { merge: true });
        await db.collection('espejosClaves').doc(espejo).set({ password, espejoDe: emailReal, actualizado: FieldValue.serverTimestamp(), por: admin });
        console.log('espejo', accion, espejo, 'por', admin);
        res.status(200).json({ ok: true, espejo, password, nombre: real.nombre || '' });
    } catch (e) { console.error('espejoCrear', emailReal, e); res.status(500).json({ error: String((e && e.message) || e) }); }
});
// Reconstruye TODO el directorio (una vez, o si se desincronizó). Solo admin.
exports.equipoSync = onRequest({ cors: true }, async (req, res) => {
    if (req.method !== 'POST') { res.status(405).json({ error: 'metodo' }); return; }
    const admin = await callerAdmin(req);
    if (!admin) { res.status(403).json({ error: 'no-autorizado' }); return; }
    try {
        const snap = await db.collection('usuarios').get();
        const batch = db.batch();
        snap.docs.forEach((d) => { if (d.data().cuentaPrueba) batch.delete(db.collection('equipo').doc(d.id)); else batch.set(db.collection('equipo').doc(d.id), espejoEquipo(d.data())); });
        const eq = await db.collection('equipo').get();
        const vivos = new Set(snap.docs.map(d => d.id));
        eq.docs.forEach((d) => { if (!vivos.has(d.id)) batch.delete(d.ref); });
        await batch.commit();
        res.status(200).json({ ok: true, total: snap.size });
    } catch (e) { console.error('equipoSync', e); res.status(500).json({ ok: false, error: String((e && e.message) || e) }); }
});

// Quita la verificación en 2 pasos (factores MFA) a un usuario — solo admin, desde Usuarios y roles.
// Un cliente web no puede modificar los factores de otra cuenta; el Admin SDK sí.
exports.mfaReset = onRequest({ cors: true }, async (req, res) => {
    if (req.method !== 'POST') { res.status(405).json({ error: 'metodo' }); return; }
    const admin = await callerAdmin(req);
    if (!admin) { res.status(403).json({ error: 'no-autorizado' }); return; }
    const email = String((req.body && req.body.email) || '').trim().toLowerCase();
    if (!email) { res.status(400).json({ error: 'email' }); return; }
    try {
        const u = await getAuth().getUserByEmail(email);
        await getAuth().updateUser(u.uid, { multiFactor: { enrolledFactors: null } });
        await db.collection('usuarios').doc(email).set({ mfa: false, mfaReset: FieldValue.serverTimestamp(), mfaResetPor: admin }, { merge: true });
        res.status(200).json({ ok: true });
    } catch (e) {
        console.error('mfaReset', email, e);
        res.status(500).json({ ok: false, error: String((e && e.message) || e) });
    }
});

// Configuración MFA del PROYECTO (solo admin). La consola de Firebase solo deja activar SMS; el
// método TOTP (app autenticadora) se activa por Admin SDK. body.accion: 'estado' | 'activarTotp'.
exports.mfaConfig = onRequest({ cors: true }, async (req, res) => {
    if (req.method !== 'POST') { res.status(405).json({ error: 'metodo' }); return; }
    const admin = await callerAdmin(req);
    if (!admin) { res.status(403).json({ error: 'no-autorizado' }); return; }
    const accion = String((req.body && req.body.accion) || 'estado');
    const pcm = getAuth().projectConfigManager();
    const resumen = (cfg) => {
        const mfa = (cfg && cfg.multiFactorConfig) || {};
        const provs = Array.isArray(mfa.providerConfigs) ? mfa.providerConfigs : [];
        const totp = provs.find(p => p.totpProviderConfig);
        return { smsEstado: mfa.state || 'DISABLED', totpActivo: !!(totp && totp.state === 'ENABLED'), crudo: mfa };
    };
    try {
        if (accion === 'activarTotp') {
            const cfg = await pcm.updateProjectConfig({ multiFactorConfig: { providerConfigs: [{ state: 'ENABLED', totpProviderConfig: { adjacentIntervals: 5 } }] } });
            console.log('TOTP activado por', admin);
            res.status(200).json({ ok: true, ...resumen(cfg) }); return;
        }
        const cfg = await pcm.getProjectConfig();
        res.status(200).json({ ok: true, ...resumen(cfg) });
    } catch (e) {
        console.error('mfaConfig', accion, e);
        res.status(500).json({ ok: false, error: String((e && e.message) || e), codigo: e && e.code });
    }
});

// Lectura de una entidad de Citrus (extraccionDatos). Solo admin. Devuelve tal cual la respuesta
// de Citrus (status + JSON) para poder inspeccionarla desde la pantalla de pruebas.
exports.citrusRead = onRequest({ secrets: [citrusToken, citrusTokenProd], cors: true }, async (req, res) => {
    if (req.method !== 'POST') { res.status(405).json({ error: 'metodo' }); return; }
    const email = await callerAdmin(req);
    if (!email) { res.status(403).json({ error: 'no-autorizado' }); return; }

    // Modo diagnóstico: prueba varios formatos de header contra /v5/tienda para descubrir cuál
    // acepta Citrus, sin exponer el token (solo su longitud). Se dispara con { diag: true }.
    const ctx = citrusCtx(req, true);   // lectura: admite { entorno: 'prod' } para validar el token real
    if (req.body && req.body.diag) {
        const t = ctx.token;
        const variantes = {
            'crudo (token directo)': t,
            'Bearer <token>': 'Bearer ' + t,
            'Token <token>': 'Token ' + t
        };
        const probe = `${ctx.base}/v5/tienda/extraccionDatos`;
        const resultados = [];
        for (const [nombre, valor] of Object.entries(variantes)) {
            try {
                const rr = await fetch(probe, { headers: { 'Authorization': valor, 'Accept': 'application/json' } });
                const txt = await rr.text();
                let msg = txt;
                try { const j = JSON.parse(txt); msg = j.MensajeAutorizacion || j.mensaje || (Array.isArray(j) ? `array[${j.length}]` : JSON.stringify(j).slice(0, 120)); } catch (_) { msg = txt.slice(0, 120); }
                resultados.push({ formato: nombre, status: rr.status, mensaje: msg });
            } catch (e) { resultados.push({ formato: nombre, error: String((e && e.message) || e) }); }
        }
        res.status(200).json({ diagnostico: true, entorno: ctx.entorno, longitudToken: t.length, resultados });
        return;
    }

    const entidad = String((req.body && req.body.entidad) || '').trim();
    if (!CITRUS_ENTIDADES.has(entidad)) { res.status(400).json({ error: 'entidad', permitidas: [...CITRUS_ENTIDADES] }); return; }

    // Para la primera prueba de conexión se llama sin query params (defaults de Citrus: página 0,
    // desde 2011-07-01). Para paginar/traer detalles se agregan los parámetros del `request`.
    const accion = CITRUS_LECTURA_PATH[entidad] || 'extraccionDatos';
    const pagina = Number(req.body && req.body.pagina) || 0;
    const params = new URLSearchParams();
    if (accion === 'extraccionDatos') {
        if (pagina > 0) params.set('request.indiceDePagina', String(pagina));
        if (req.body && req.body.detalles) params.set('request.cargarReferencias', 'true');
    } else if (accion === 'buscar') {
        // /buscar SÍ pagina (de 25 en 25 por defecto — comprobado 2026-09-17 contra Citrus real: sin
        // estos params solo llegaban 25 de las 352 cuentas). Los params van con el prefijo `cuentaWhere.`
        // (doc v5 pág. 229): pedimos 1000 por página para traer el catálogo completo de una vez.
        params.set('cuentaWhere.cantidadPorPagina', '1000');
        params.set('cuentaWhere.pagina', String(pagina));
    }
    const qs = params.toString();
    const url = `${ctx.base}/v5/${entidad}/${accion}${qs ? '?' + qs : ''}`;

    try {
        // .trim() por si al guardar el secreto se coló un espacio/salto de línea (Citrus devuelve
        // 401 "Authorization Token Invalido" ante cualquier carácter de más).
        const r = await fetch(url, { headers: { 'Authorization': ctx.token, 'Accept': 'application/json' } });
        const text = await r.text();
        let data; try { data = JSON.parse(text); } catch (_) { data = text; }
        res.status(200).json({ ok: r.ok, status: r.status, entorno: ctx.entorno, entidad, url, data });
    } catch (e) {
        console.error('citrusRead', entidad, e);
        res.status(502).json({ error: 'citrus', detalle: String((e && e.message) || e) });
    }
});

// Entidades que se permite CREAR (POST /v5/{entidad}) desde el panel. Se amplía a medida que se
// conectan flujos reales. `suplidor` + `factura-suplidor` habilitan crear una cuenta por pagar en
// ARTAL y empujarla a Citrus (el ERP fiscal).
const CITRUS_WRITE_ENTIDADES = new Set(['cliente', 'suplidor', 'factura-suplidor', 'cuenta-contable']);
// Entidades que NO tienen `extraccionDatos` en Citrus (404 "No action was found on the controller"):
// se leen por `/buscar` (sin parámetros, devuelve la lista completa). Confirmado con la doc v5
// (pág. 230): cuenta-contable solo expone GET /buscar, GET /{id}, POST y PUT.
const CITRUS_LECTURA_PATH = { 'cuenta-contable': 'buscar' };

// Crea un registro en Citrus (POST). Solo admin. Recibe { entidad, body } y devuelve la respuesta
// de Citrus tal cual (status + JSON) para inspeccionarla.
exports.citrusWrite = onRequest({ secrets: [citrusToken, citrusTokenProd], cors: true }, async (req, res) => {
    if (req.method !== 'POST') { res.status(405).json({ error: 'metodo' }); return; }
    const email = await callerAdmin(req);
    if (!email) { res.status(403).json({ error: 'no-autorizado' }); return; }

    const entidad = String((req.body && req.body.entidad) || '').trim();
    if (!CITRUS_WRITE_ENTIDADES.has(entidad)) { res.status(400).json({ error: 'entidad', permitidas: [...CITRUS_WRITE_ENTIDADES] }); return; }
    const body = req.body && req.body.body;
    if (!body || typeof body !== 'object') { res.status(400).json({ error: 'body' }); return; }

    const ctx = citrusCtx(req);
    const url = `${ctx.base}/v5/${entidad}`;
    try {
        const r = await fetch(url, {
            method: 'POST',
            headers: {
                'Authorization': ctx.token,
                'Content-Type': 'application/json',
                'Accept': 'application/json'
            },
            body: JSON.stringify(body)
        });
        const text = await r.text();
        let data; try { data = JSON.parse(text); } catch (_) { data = text; }
        res.status(200).json({ ok: r.ok, status: r.status, entorno: ctx.entorno, entidad, url, data });
    } catch (e) {
        console.error('citrusWrite', entidad, e);
        res.status(502).json({ error: 'citrus', detalle: String((e && e.message) || e) });
    }
});

// ---------- Importar de Citrus al Panel: clientes e ítems (Etapa 1) ----------
// Lee TODO el catálogo de Citrus (extraccionDatos paginado de 1000) y hace upsert en las colecciones
// del Panel guardando el id de Citrus en cada documento, para poder mapear después (facturas, etc.).
// Reglas acordadas con el usuario (2026-09-17): NO se borra ningún cliente del Panel; los que
// coinciden por nombre (o por documento) se enlazan y solo se les RELLENAN los campos que tenían
// vacíos; los nuevos se crean con el mismo id que usa clientes.html (nombre en minúsculas). Con
// { aplicar: false } devuelve solo el plan (vista previa), sin escribir nada.
// 'item' → 'productos' queda DESACTIVADO (decisión del usuario 2026-09-17: los ítems de Citrus son líneas de cotización sin
// código, no un catálogo; el manejo de productos se verá más adelante). El mapeo de ítems sigue abajo por si se retoma.
const IMPORT_ENTIDADES = { cliente: 'clientes', suplidor: 'proveedores', 'factura-suplidor': 'contaMovimientos', 'factura-cliente': 'contaMovimientos', diario: 'contaMovimientos', banco: 'bancosMovimientos', cxc: 'contaCuentas' };
const normNombre = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
const normKeyCliente = (s) => String(s || '').trim().toLowerCase();   // id de clientes/{id}: misma clave que clientes.html y el cuaderno
const TIPO_DOC_CITRUS = { Cedula: 'Cédula', RNC: 'RNC', Pasaporte: 'Pasaporte' };
// TipoItemId de Citrus (inferido de los datos reales, no documentado en la API): 3 = servicio /
// concepto facturable (1713 ítems: las descripciones de cotización), 2 = producto de inventario
// (silicones, urethano…), 4 = compras varias (mercancías, muebles, vehículo), 1 = un solo ítem.
const TIPO_ITEM_CITRUS = { 1: 'producto', 2: 'producto', 3: 'servicio', 4: 'producto' };
const CAT_ITEM_CITRUS = { 2: 'Consumibles', 4: 'Compras varias' };

async function citrusLeerTodo(ctx, entidad, conDetalles) {
    const out = [];
    for (let p = 0; p < 100; p++) {
        const params = new URLSearchParams();
        if (p) params.set('request.indiceDePagina', String(p));
        if (conDetalles) params.set('request.cargarReferencias', 'true');   // líneas del documento (Detalles[])
        const qs = params.toString();
        const url = `${ctx.base}/v5/${entidad}/extraccionDatos${qs ? '?' + qs : ''}`;
        const r = await fetch(url, { headers: { 'Authorization': ctx.token, 'Accept': 'application/json' } });
        const text = await r.text();
        if (!r.ok) throw new Error(`Citrus ${r.status} leyendo ${entidad} (página ${p}): ${text.slice(0, 200)}`);
        let j; try { j = JSON.parse(text); } catch (_) { throw new Error(`Citrus devolvió algo que no es JSON en ${entidad}`); }
        const arr = Array.isArray(j) ? j : (j && (j.Data || j.data || j.Items || j.items || j.Resultado || j.resultado || j.lista));
        if (!Array.isArray(arr)) throw new Error(`No reconocí la lista de ${entidad} en la respuesta de Citrus`);
        out.push(...arr);
        if (arr.length < 1000) break;
    }
    return out;
}
const limpio = (v) => String(v == null ? '' : v).trim();
function mapClienteCitrus(c) {
    return {
        nombre: limpio(c.Nombre),
        tipoDocumento: TIPO_DOC_CITRUS[c.TipoDocumento] || limpio(c.TipoDocumento),
        documento: limpio(c.Documento),
        telefono: limpio(c.Telefono1) || limpio(c.Telefono2),
        correo: limpio(c.Email).toLowerCase(),
        direccion: [limpio(c.Direccion1), limpio(c.Direccion2)].filter(Boolean).join(', '),
        contacto: limpio(c.Contacto),
        citrusTipoFactura: limpio(c.Tipo),           // "Factura de Consumo" / "Factura crédito fiscal"
        citrusEstatus: limpio(c.Estatus)
    };
}
// Campos que se RELLENAN en un cliente ya existente solo si estaban vacíos (nunca se pisa lo que el panel ya tiene).
const CAMPOS_RELLENAR_CLIENTE = ['tipoDocumento', 'documento', 'telefono', 'correo', 'direccion', 'contacto'];

function mapItemCitrus(it) {
    const precio = Number(it.Precio1) || 0;
    const costo = Number(it.CostoUltimoDeCompra) || Number(it.CostoEstandar) || 0;
    const nombre = limpio(it.Nombre);
    const desc = limpio(it.Descripcion);
    return {
        nombre,
        descripcion: desc && desc !== nombre ? desc : '',
        codigo: limpio(it.Referencia) || limpio(it.CodigoBarra),
        tipo: TIPO_ITEM_CITRUS[it.TipoItemId] || 'producto',
        precioVenta: precio,
        costo,
        activo: it.Estatus === 'Activo',
        citrusTipoItemId: Number(it.TipoItemId) || 0,
        citrusCategoriaId: it.CategoriaId == null ? null : Number(it.CategoriaId)
    };
}
// Campos que Citrus MANDA en un producto ya importado (se actualizan en cada sync). Los demás
// (fotos, categoría, unidad, descripción editada en el panel) no se tocan al re-sincronizar.
const CAMPOS_CITRUS_ITEM = ['nombre', 'codigo', 'tipo', 'precioVenta', 'costo', 'activo', 'citrusTipoItemId', 'citrusCategoriaId'];

// ---- Proveedores (suplidor) y facturas de compra (factura-suplidor) → Panel ----
// Citrus real (2026-09-17): 28 suplidores (26 RNC / 2 cédula; Ids 1 y 2 son los genéricos "Suplidor Formal/Informal"
// de Citrus, se traen porque una factura los referencia) y 158 facturas de compra desde 2025-01 (148 Pagada, 4
// Facturada = pendiente de pago, 6 Cancelada). Sin `Detalles`: Citrus manda solo el encabezado (NCF, suplidor,
// Monto = base SIN ITBIS, Impuesto = ITBIS, MontoPagado, TipoGasto DGII, MonedaId 24744 = DOP / 24745 = USD con Tasa).
const normKeyProveedor = normKeyCliente;
function mapSuplidorCitrus(s) {
    const doc = limpio(s.RNC);
    return {
        nombre: limpio(s.Nombre),
        tipoDocumento: TIPO_DOC_CITRUS[s.TipoDocumento] || limpio(s.TipoDocumento),
        rnc: doc.replace(/\D/g, ''),
        telefono: limpio(s.Telefono1) || limpio(s.Telefono2),
        correo: limpio(s.Email).toLowerCase(),
        direccion: [limpio(s.Direccion1), limpio(s.Direccion2)].filter(Boolean).join(', '),
        contacto: limpio(s.Contacto),
        tipo: limpio(s.Tipo),                        // Formal / Informal
        citrusTipoGasto: limpio(s.TipoGasto),        // tipo de gasto DGII por defecto de ese suplidor
        citrusEstatus: limpio(s.Estatus)
    };
}
const CAMPOS_RELLENAR_PROVEEDOR = ['tipoDocumento', 'rnc', 'telefono', 'correo', 'direccion', 'contacto', 'tipo', 'citrusTipoGasto'];
// Tipos de gasto del formato 606 de la DGII → categoría del panel (se usan los nombres que ya existen en el
// datalist de contabilidad-movimientos.html cuando calzan; el código DGII queda aparte en `citrusTipoGasto`).
const TIPO_GASTO_DGII = {
    '01': 'Nómina y honorarios', '02': 'Suministros y servicios', '03': 'Alquiler', '04': 'Activos fijos',
    '05': 'Gastos de representación', '06': 'Otras deducciones', '07': 'Gastos financieros', '08': 'Gastos extraordinarios',
    '09': 'Materiales / insumos', '10': 'Adquisición de activos', '11': 'Seguros'
};
const MONEDA_CITRUS = { 24744: 'DOP', 24745: 'USD' };
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
function mapFacturaSuplidorCitrus(f) {
    const tasa = Number(f.Tasa) || 1;
    const moneda = MONEDA_CITRUS[Number(f.MonedaId)] || (tasa !== 1 ? 'USD' : 'DOP');
    const base = Number(f.Monto) || 0, itbis = Number(f.Impuesto) || 0;
    const fecha = limpio(f.Fecha).slice(0, 10);
    const ncf = limpio(f.NCF).toUpperCase();
    const tipoGasto = limpio(f.TipoGasto);
    const pagado = f.Estatus === 'Pagada' ? (Number(f.MontoPagado) || (base + itbis)) : (Number(f.MontoPagado) || 0);
    return {
        tipo: 'gasto',
        fecha,
        monto: r2((base + itbis) * tasa),           // el panel guarda el TOTAL con ITBIS, en pesos
        itbis: r2(itbis * tasa),
        montoPagado: r2(pagado * tasa),
        fechaPago: limpio(f.FechaPago).slice(0, 10),
        tercero: limpio(f.NombreSuplidor),
        rnc: limpio(f.RNCSuplidor).replace(/\D/g, ''),
        ncf,
        moneda, tasa: moneda === 'DOP' ? 1 : tasa, montoMoneda: moneda === 'DOP' ? null : r2(base + itbis),
        retencionISR: r2((Number(f.MontoRetencionISR) || 0) * tasa),
        retencionITBIS: r2((Number(f.MontoRetencionITBIS) || 0) * tasa),
        citrusTipoGasto: tipoGasto,
        citrusSuplidorId: Number(f.SuplidorId) || null,
        citrusEstatus: limpio(f.Estatus)
    };
}
// Campos que Citrus MANDA en una factura ya enlazada (se re-sincronizan). concepto/categoria/centroCosto/notas/
// comprobantes/metodo quedan en manos del panel una vez creado el movimiento.
// C3 (revisión 2026-10-09): lo ANULADO en Citrus deja de sumar en todos los reportes del Panel. En vez de tocar cada pantalla que suma
// `monto`, el registro anulado queda con `anulado:true`, `montoOriginal` (lo que valía) y monto/itbis/montoPagado en 0; el concepto
// conserva la marca «⚠ ANULADA en Citrus». Se aplica al mapear, así la escritura genérica lo mantiene en cada sincronización.
function anularSiCancelada(m) {
    if (/^cancelad/i.test(String(m.citrusEstatus || ''))) {
        m.anulado = true; if (m.montoOriginal == null) m.montoOriginal = Number(m.monto) || 0;
        m.monto = 0; m.itbis = 0; if ('montoPagado' in m) m.montoPagado = 0;
    } else { m.anulado = false; m.montoOriginal = null; }   // null, nunca undefined: Firestore rechaza el documento entero (sync rota 10–12/10)
    return m;
}
const CAMPOS_CITRUS_FACTURA = ['anulado', 'montoOriginal', 'fecha', 'monto', 'itbis', 'montoPagado', 'fechaPago', 'tercero', 'rnc', 'ncf', 'moneda', 'tasa', 'montoMoneda', 'retencionISR', 'retencionITBIS', 'citrusTipoGasto', 'citrusSuplidorId', 'citrusEstatus'];
const CAMPOS_RELLENAR_GASTO = ['itbis', 'tercero', 'rnc', 'ncf', 'fechaPago', 'montoPagado'];
// Firestore devuelve los mapas con las claves en orden alfabético: comparar con JSON.stringify directo daba
// "distinto" en cada sync para todo documento con `lineas`/`citrusCobro` (actualizaciones fantasma, 2026-09-18).
const canon = (v) => v == null ? null : Array.isArray(v) ? v.map(canon) : (typeof v === 'object' ? Object.keys(v).sort().reduce((o, k) => { o[k] = canon(v[k]); return o; }, {}) : v);
const igualJSON = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

function planSuplidores(registros, existentes, ahora, plan, escrituras, coleccion) {
    const porCitrusId = new Map(), porNombre = new Map(), porRnc = new Map();
    existentes.forEach(d => {
        const x = d.data();
        if (x.citrusId != null) porCitrusId.set(Number(x.citrusId), d);
        if (x.nombre) porNombre.set(normNombre(x.nombre), d);
        if (x.rnc) porRnc.set(String(x.rnc).replace(/\D/g, ''), d);
    });
    const idsPlaneados = new Set();
    for (const s of registros) {
        const m = mapSuplidorCitrus(s);
        if (!m.nombre) continue;
        const ex = porCitrusId.get(Number(s.Id)) || (m.rnc && porRnc.get(m.rnc)) || porNombre.get(normNombre(m.nombre));
        if (ex) {
            const x = ex.data(); const cambios = {};
            if (Number(x.citrusId) !== Number(s.Id)) cambios.citrusId = Number(s.Id);
            CAMPOS_RELLENAR_PROVEEDOR.forEach(k => { if (!limpio(x[k]) && m[k]) cambios[k] = m[k]; });
            if (Object.keys(cambios).length) { plan.actualizar.push({ id: ex.id, nombre: x.nombre || m.nombre, campos: Object.keys(cambios) }); escrituras.push([ex.ref, { ...cambios, citrusSync: ahora }, true]); }
            else plan.sinCambios.push(x.nombre || m.nombre);
        } else {
            let id = normKeyProveedor(m.nombre);
            if (!id || idsPlaneados.has(id)) id = `${id || 'proveedor'}-citrus-${s.Id}`;
            idsPlaneados.add(id);
            const generico = /^suplidor (formal|informal)$/i.test(m.nombre);
            plan.crear.push({ id, nombre: m.nombre, documento: m.rnc ? `${m.tipoDocumento} ${m.rnc}` : '' });
            escrituras.push([db.collection(coleccion).doc(id), {
                ...m, citrusId: Number(s.Id), estado: s.Estatus === 'Activo' && !generico ? 'activo' : 'inactivo',
                notas: generico ? 'Registro genérico de Citrus (no es un proveedor real)' : '',
                origen: 'citrus', creadoPor: 'Importación Citrus', fechaCreacion: ahora, citrusSync: ahora
            }, true]);
        }
    }
}

function planFacturasSuplidor(registros, existentes, ahora, plan, escrituras, coleccion, desde) {
    // Solo gastos del panel: por citrusId → por NCF → por fecha + monto total (regla #5: no duplicar lo que
    // Andrea ya registró a mano; un match se ENLAZA, nunca se crea de nuevo).
    const porCitrusId = new Map(), porNcf = new Map(), porFechaMonto = new Map();
    existentes.forEach(d => {
        const x = d.data();
        if (x.tipo !== 'gasto') return;
        if (x.citrusId != null) porCitrusId.set(Number(x.citrusId), d);
        if (limpio(x.ncf)) porNcf.set(limpio(x.ncf).toUpperCase(), d);
        if (x.citrusId == null && x.origen !== 'citrus' && x.fecha) porFechaMonto.set(`${x.fecha}|${r2(x.monto)}`, d);
    });
    plan.omitidas = { canceladas: 0, antesDeDesde: 0 };
    plan.totalCrear = 0;
    for (const f of registros) {
        const m = mapFacturaSuplidorCitrus(f);
        if (!m.fecha) continue;
        if (desde && m.fecha < desde) { plan.omitidas.antesDeDesde++; continue; }
        const ex = porCitrusId.get(Number(f.Id)) || (m.ncf && porNcf.get(m.ncf)) || porFechaMonto.get(`${m.fecha}|${m.monto}`);
        if (ex) {
            const x = ex.data(); const cambios = {};
            if (Number(x.citrusId) !== Number(f.Id)) {
                // Enlace de un gasto que ya existía en el panel: se marca y solo se rellenan campos vacíos.
                cambios.citrusId = Number(f.Id); cambios.citrusEstatus = m.citrusEstatus; cambios.citrusTipoGasto = m.citrusTipoGasto; cambios.citrusSuplidorId = m.citrusSuplidorId;
                CAMPOS_RELLENAR_GASTO.forEach(k => { if (!limpio(x[k]) || Number(x[k]) === 0) { if (m[k] !== '' && m[k] != null && m[k] !== 0) cambios[k] = m[k]; } });
            } else {
                anularSiCancelada(m); CAMPOS_CITRUS_FACTURA.forEach(k => { if (!igualJSON(x[k], m[k])) cambios[k] = m[k]; });
                if (m.citrusEstatus === 'Cancelada' && x.citrusEstatus !== 'Cancelada') cambios.concepto = '⚠ ANULADA en Citrus · ' + String(x.concepto || '');
            }
            if (Object.keys(cambios).length) { plan.actualizar.push({ id: ex.id, nombre: `${m.fecha} · ${m.tercero} · RD$ ${m.monto}`, campos: Object.keys(cambios) }); escrituras.push([ex.ref, { ...cambios, citrusSync: ahora }, true]); }
            else plan.sinCambios.push(`${m.fecha} · ${m.tercero}`);
        } else {
            if (m.citrusEstatus === 'Cancelada') { plan.omitidas.canceladas++; continue; }
            const id = `citrus-fs-${f.Id}`;
            const cat = TIPO_GASTO_DGII[m.citrusTipoGasto] || 'Otro gasto';
            plan.crear.push({ id, nombre: `${m.fecha} · ${m.tercero}${m.ncf ? ' · ' + m.ncf : ''}`, precio: m.monto, fecha: m.fecha });
            plan.totalCrear = r2(plan.totalCrear + m.monto);
            plan.porAnio = plan.porAnio || {}; plan.porAnio[m.fecha.slice(0, 4)] = (plan.porAnio[m.fecha.slice(0, 4)] || 0) + 1;
            escrituras.push([db.collection(coleccion).doc(id), {
                ...m,
                concepto: `Factura ${m.ncf || 'sin NCF'} · ${m.tercero}`,
                categoria: cat, centroCosto: '', metodo: m.citrusEstatus === 'Pagada' ? 'Pagado (según Citrus)' : 'Pendiente de pago',
                cuentaBancoId: '', cuentaBancoNombre: '', proveedorId: normKeyProveedor(m.tercero),
                notas: `Importada de Citrus · tipo de gasto DGII ${m.citrusTipoGasto || '—'} · estatus ${m.citrusEstatus}` + (m.moneda !== 'DOP' ? ` · ${m.moneda} ${m.montoMoneda} a tasa ${m.tasa}` : ''),
                origen: 'citrus', creadoPor: 'Importación Citrus', fechaCreacion: ahora, citrusSync: ahora
            }, true]);
        }
    }
}

// ---- Facturas de venta (factura-cliente) → ingresos del Panel ----
// Citrus real (2026-09-17): 266 facturas 2025-03 → 2026-09 = 148 FISCALES (NCF B01/B02/E31/E32) + 118 PROFORMAS
// (`EsProForma:'True'`, "NCF" = solo un número correlativo, sin comprobante fiscal; Citrus las marca Cobrada igual).
// Con `request.cargarReferencias=true` llegan las líneas (`Detalles[].ItemDescripcion/ItemPrecio/ItemCantidad/Nota`),
// que dan un concepto legible. Total = Monto (suma bruta de líneas) − DescuentoTotal + Impuesto (comprobado con datos).
// `MontoCobrado`/`FechaCobro` vienen vacíos y los `recibo` no se enlazan a facturas → fechaPago queda vacía.
const esProforma = (f) => String(f.EsProForma) === 'True' || f.EsProForma === true;
const normNcf = (s) => String(s || '').toUpperCase().replace(/\s+/g, '').replace(/^FACTURA/, '').replace(/[^A-Z0-9]/g, '');
function conceptoDeLineas(f) {
    const det = Array.isArray(f.Detalles) ? f.Detalles : [];
    const partes = det.map(l => limpio(l.ItemDescripcion)).filter(Boolean);
    if (!partes.length) return '';
    const unicas = [...new Set(partes)];
    const txt = unicas.slice(0, 3).join(' · ');
    return unicas.length > 3 ? `${txt} (+${unicas.length - 3} líneas)` : txt;
}
function mapFacturaClienteCitrus(f, clientePanel) {
    const bruto = Number(f.Monto) || 0, desc = Number(f.DescuentoTotal) || 0, itbis = Number(f.Impuesto) || 0;
    const total = r2(bruto - desc + itbis);
    const proforma = esProforma(f);
    const fecha = limpio(f.Fecha).slice(0, 10);
    const numero = limpio(f.NCF);
    const tercero = limpio(f.NombreCliente) || (clientePanel && clientePanel.nombre) || '';
    const lineas = (Array.isArray(f.Detalles) ? f.Detalles : []).map(l => ({
        descripcion: limpio(l.ItemDescripcion), cantidad: Number(l.ItemCantidad) || 0, precio: r2(l.ItemPrecio), nota: limpio(l.Nota), citrusItemId: Number(l.ItemId) || null
    }));
    return {
        tipo: 'ingreso',
        fecha,
        monto: total,
        itbis: r2(itbis),
        descuento: r2(desc),
        montoPagado: f.Estatus === 'Cobrada' ? total : 0,
        fechaPago: '',
        tercero,
        rnc: limpio(f.Documento).replace(/\D/g, ''),
        ncf: proforma ? '' : numero.toUpperCase(),
        citrusNumero: numero,                 // en proformas es el correlativo; en fiscales repite el NCF
        citrusProforma: proforma,
        citrusTipoVenta: limpio(f.Tipo),      // Crédito / Contado
        citrusTiendaId: Number(f.TiendaId) || null,
        citrusVendedorId: Number(f.VendedorId) || null,
        citrusClienteId: Number(f.ClienteId) || null,
        clienteId: clientePanel ? clientePanel.id : '',
        citrusEstatus: limpio(f.Estatus),
        citrusEcf: String(f.EsComprobanteElectronico) === 'True' ? (limpio(f.EstatusComprobanteElectronico) || 'e-CF') : '',
        lineas
    };
}
const CAMPOS_CITRUS_VENTA = ['anulado', 'montoOriginal', 'fecha', 'monto', 'itbis', 'descuento', 'montoPagado', 'tercero', 'rnc', 'ncf', 'citrusNumero', 'citrusProforma', 'citrusTipoVenta', 'citrusTiendaId', 'citrusVendedorId', 'citrusClienteId', 'citrusEstatus', 'citrusEcf', 'lineas', 'citrusCobro'];
const metodoCobro = (m) => m.citrusEstatus !== 'Cobrada' ? 'Pendiente de cobro'
    : 'Cobrado (según Citrus)' + (m.citrusCobro && m.citrusCobro.tipoPago ? ' · ' + m.citrusCobro.tipoPago : '') + (m.citrusCobro && m.citrusCobro.como === 'estimada' ? ' · fecha estimada' : '');
const CAMPOS_RELLENAR_INGRESO = ['itbis', 'tercero', 'rnc', 'ncf', 'montoPagado'];


// Fecha de cobro de las ventas a partir de los `recibo` de Citrus (2026-09-17). Los recibos NO referencian la factura
// (solo ClienteId, Monto, Fecha, TipoPago; 3 de 267 mencionan el número en el texto), así que se deduce por cliente:
// (1) un recibo con el monto EXACTO de la factura → fecha cierta (`como:'recibo'`); (2) si no, asignación cronológica
// FIFO por cliente (avances + pago final): la factura queda cobrada en la fecha del recibo que completa su total
// (`como:'estimada'`). Medido con datos reales: 34 exactas + 113 estimadas de 237 cobradas; 54 sin recibos que
// cuadren y 36 sin ClienteId quedan sin fecha. Solo se aplica a facturas con Estatus Cobrada.
function cobrosPorFactura(facturas, recibos) {
    const activos = recibos.filter(y => y.Estatus !== 'Cancelado' && y.ClienteId);
    const recPorCliente = new Map();
    activos.forEach(y => { const k = Number(y.ClienteId); if (!recPorCliente.has(k)) recPorCliente.set(k, []); recPorCliente.get(k).push(y); });
    recPorCliente.forEach(arr => arr.sort((a, b) => String(a.Fecha).localeCompare(String(b.Fecha))));
    const facPorCliente = new Map();
    facturas.filter(x => x.Estatus !== 'Cancelada' && x.ClienteId).forEach(x => { const k = Number(x.ClienteId); if (!facPorCliente.has(k)) facPorCliente.set(k, []); facPorCliente.get(k).push(x); });
    const montoRec = (y) => r2((Number(y.Monto) || 0) * (Number(y.Tasa) || 1));
    const totalFac = (x) => r2((Number(x.Monto) || 0) - (Number(x.DescuentoTotal) || 0) + (Number(x.Impuesto) || 0));
    const out = new Map();   // facturaId → { fechaPago, como, reciboId, tipoPago }
    facPorCliente.forEach((facs, cid) => {
        facs.sort((a, b) => String(a.Fecha).localeCompare(String(b.Fecha)));
        const recs = recPorCliente.get(cid) || [];
        const usados = new Set();
        for (const x of facs) {
            const t = totalFac(x);
            const c = recs.find(y => !usados.has(y.Id) && Math.abs(montoRec(y) - t) < 0.05);
            if (c) { usados.add(c.Id); out.set(x.Id, { fechaPago: limpio(c.Fecha).slice(0, 10), como: 'recibo', reciboId: c.Id, tipoPago: limpio(c.TipoPago) }); }
        }
        const restantes = recs.filter(y => !usados.has(y.Id));
        let acum = 0, i = 0, ultimo = null;
        for (const x of facs) {
            if (out.has(x.Id)) continue;
            const t = totalFac(x);
            while (i < restantes.length && acum < t - 1) { acum += montoRec(restantes[i]); ultimo = restantes[i]; i++; }
            if (acum >= t - 1 && ultimo) { acum = r2(acum - t); out.set(x.Id, { fechaPago: limpio(ultimo.Fecha).slice(0, 10), como: 'estimada', reciboId: ultimo.Id, tipoPago: limpio(ultimo.TipoPago) }); }
            else acum = 0;
        }
    });
    return out;
}

async function planFacturasCliente(registros, existentes, ahora, plan, escrituras, coleccion, desde, incluirProformas, ctx) {
    let cobros = new Map();
    try { cobros = cobrosPorFactura(registros, await citrusLeerTodo(ctx, 'recibo')); }
    catch (e) { console.error('recibos Citrus', e); }   // sin recibos se importa igual, solo sin fecha de cobro
    const clientesSnap = await db.collection('clientes').get();
    const clientePorCitrusId = new Map();
    clientesSnap.forEach(d => { const x = d.data(); if (x.citrusId != null) clientePorCitrusId.set(Number(x.citrusId), { id: d.id, nombre: x.nombre || '' }); });
    const porCitrusId = new Map(), porNcf = new Map(), porFechaMonto = new Map();
    existentes.forEach(d => {
        const x = d.data();
        if (x.tipo !== 'ingreso') return;
        if (x.citrusId != null) porCitrusId.set(Number(x.citrusId), d);
        if (normNcf(x.ncf)) porNcf.set(normNcf(x.ncf), d);
        if (x.citrusId == null && x.origen !== 'citrus' && x.fecha) porFechaMonto.set(`${x.fecha}|${r2(x.monto)}`, d);
    });
    plan.omitidas = { canceladas: 0, antesDeDesde: 0, proformas: 0 };
    plan.totalCrear = 0; plan.porAnio = {}; plan.fiscales = 0; plan.proformas = 0;
    for (const f of registros) {
        const m = mapFacturaClienteCitrus(f, f.ClienteId ? clientePorCitrusId.get(Number(f.ClienteId)) : null);
        if (!m.fecha) continue;
        if (desde && m.fecha < desde) { plan.omitidas.antesDeDesde++; continue; }
        if (m.citrusProforma && !incluirProformas) { plan.omitidas.proformas++; continue; }
        const cobro = m.citrusEstatus === 'Cobrada' ? cobros.get(f.Id) : null;
        m.citrusCobro = cobro ? { como: cobro.como, reciboId: cobro.reciboId, tipoPago: cobro.tipoPago } : null;
        if (cobro) { m.fechaPago = cobro.fechaPago; plan.conFechaCobro = (plan.conFechaCobro || 0) + 1; }
        const ex = porCitrusId.get(Number(f.Id)) || (m.ncf && porNcf.get(normNcf(m.ncf))) || porFechaMonto.get(`${m.fecha}|${m.monto}`);
        if (ex) {
            const x = ex.data(); const cambios = {};
            if (Number(x.citrusId) !== Number(f.Id)) {
                cambios.citrusId = Number(f.Id); cambios.citrusEstatus = m.citrusEstatus; cambios.citrusProforma = m.citrusProforma; cambios.citrusNumero = m.citrusNumero; cambios.citrusClienteId = m.citrusClienteId; cambios.lineas = m.lineas;
                if (!limpio(x.clienteId) && m.clienteId) cambios.clienteId = m.clienteId;
                CAMPOS_RELLENAR_INGRESO.forEach(k => { if (!limpio(x[k]) || Number(x[k]) === 0) { if (m[k] !== '' && m[k] != null && m[k] !== 0) cambios[k] = m[k]; } });
            } else {
                anularSiCancelada(m); CAMPOS_CITRUS_VENTA.forEach(k => { if (!igualJSON(x[k], m[k])) cambios[k] = m[k]; });
                // Cobro confirmado a mano en el Panel (usuario 2026-09-18: 12 facturas "Facturada" en Citrus que en
                // realidad ya se cobraron): Citrus no vuelve a ponerlas en pendiente hasta que su estatus pase a Cobrada.
                if (x.cobradoManual && m.citrusEstatus !== 'Cobrada') { delete cambios.montoPagado; delete cambios.fechaPago; delete cambios.metodo; }
                // La fecha de cobro nunca pisa una escrita a mano: solo se toca si estaba vacía o si la puso Citrus.
                if (m.fechaPago && (!limpio(x.fechaPago) || x.citrusCobro) && x.fechaPago !== m.fechaPago) cambios.fechaPago = m.fechaPago;
                if (!x.cobradoManual && m.citrusCobro && /^(Cobrado \(según Citrus\)|Pendiente de cobro)/.test(String(x.metodo || ''))) { const met = metodoCobro(m); if (met !== x.metodo) cambios.metodo = met; }
                if (m.citrusEstatus === 'Cancelada' && x.citrusEstatus !== 'Cancelada') cambios.concepto = '⚠ ANULADA en Citrus · ' + String(x.concepto || '');
            }
            if (Object.keys(cambios).length) { plan.actualizar.push({ id: ex.id, nombre: `${m.fecha} · ${m.tercero} · RD$ ${m.monto}`, campos: Object.keys(cambios) }); escrituras.push([ex.ref, { ...cambios, citrusSync: ahora }, true]); }
            else plan.sinCambios.push(`${m.fecha} · ${m.tercero}`);
        } else {
            if (m.citrusEstatus === 'Cancelada') { plan.omitidas.canceladas++; continue; }
            const id = `citrus-fc-${f.Id}`;
            const etiqueta = m.citrusProforma ? `Proforma ${m.citrusNumero}` : `Factura ${m.ncf}`;
            const concepto = conceptoDeLineas(f) || 'Venta';
            plan.crear.push({ id, nombre: `${m.fecha} · ${m.tercero || 'sin cliente'} · ${etiqueta}`, precio: m.monto, fecha: m.fecha });
            plan.totalCrear = r2(plan.totalCrear + m.monto);
            plan.porAnio[m.fecha.slice(0, 4)] = (plan.porAnio[m.fecha.slice(0, 4)] || 0) + 1;
            if (m.citrusProforma) plan.proformas++; else plan.fiscales++;
            escrituras.push([db.collection(coleccion).doc(id), {
                ...m,
                concepto: `${etiqueta} · ${concepto}`,
                categoria: m.citrusProforma ? 'Venta (proforma, sin NCF)' : 'Venta de productos',
                centroCosto: '', metodo: metodoCobro(m),
                cuentaBancoId: '', cuentaBancoNombre: '',
                notas: `Importada de Citrus · ${m.citrusProforma ? 'PROFORMA (sin comprobante fiscal)' : 'factura fiscal' + (m.citrusEcf ? ' · e-CF ' + m.citrusEcf : '')} · ${m.citrusTipoVenta} · estatus ${m.citrusEstatus}`,
                origen: 'citrus', creadoPor: 'Importación Citrus', fechaCreacion: ahora, citrusSync: ahora
            }, true]);
        }
    }
}

// Núcleo reutilizable: lo usan el endpoint `citrusImportar` (botones de ops/citrus.html) y la sincronización
// programada `citrusSincronizarDiario`. Lanza Error con `codigo` 400 (entidad) / 502 (Citrus) / 500 (Firestore).
async function importarDeCitrus({ entidad, aplicar, desde, incluirProformas, ctx, quien }) {
    const coleccion = IMPORT_ENTIDADES[entidad];
    if (!coleccion) throw Object.assign(new Error('entidad'), { codigo: 400, permitidas: Object.keys(IMPORT_ENTIDADES) });
    let registros;
    // 'banco' se alimenta del diario (las cuentas de banco no tienen endpoint propio en Citrus).
    const fuente = entidad === 'banco' ? 'diario' : (entidad === 'cxc' ? 'factura-cliente' : entidad);
    try { registros = await citrusLeerTodo(ctx, fuente, entidad === 'factura-cliente' || entidad === 'diario' || entidad === 'banco'); }
    catch (e) { throw Object.assign(new Error(String((e && e.message) || e)), { codigo: 502 }); }

    const ahora = FieldValue.serverTimestamp();
    const existentes = await db.collection(coleccion).get();
    const plan = { crear: [], actualizar: [], sinCambios: [] };
    const escrituras = [];   // [ref, data, merge]

    if (entidad === 'cliente') {
        const porCitrusId = new Map(), porNombre = new Map(), porDocumento = new Map();
        existentes.forEach(d => {
            const x = d.data();
            if (x.citrusId != null) porCitrusId.set(Number(x.citrusId), d);
            // C2 (revisión 2026-10-09): el cruce por nombre mira también el nombre de facturación y los alias (caso Pink Networking /
            // Yomayra Rosado: antes solo `nombre`, y se creaba una segunda ficha).
            [x.nombre, x.nombreFacturacion, ...(Array.isArray(x.alias) ? x.alias : [])].map(normNombre).filter(Boolean).forEach((n) => { if (!porNombre.has(n)) porNombre.set(n, d); });
            if (x.documento) porDocumento.set(String(x.documento).replace(/\D/g, ''), d);
        });
        const idsPlaneados = new Set();
        for (const c of registros) {
            const m = mapClienteCitrus(c);
            if (!m.nombre) continue;
            const docNum = m.documento.replace(/\D/g, '');
            // C2: una ficha ya enlazada a OTRO cliente de Citrus nunca cambia de dueño por documento o nombre (antes el citrusId
            // alternaba en cada sincronización entre dos clientes parecidos).
            const libre = (d) => d && (d.data().citrusId == null || Number(d.data().citrusId) === Number(c.Id)) ? d : null;
            const ex = porCitrusId.get(Number(c.Id)) || (docNum && libre(porDocumento.get(docNum))) || libre(porNombre.get(normNombre(m.nombre)));
            if (ex) {
                const x = ex.data();
                const cambios = {};
                if (Number(x.citrusId) !== Number(c.Id)) cambios.citrusId = Number(c.Id);
                CAMPOS_RELLENAR_CLIENTE.forEach(k => { if (!limpio(x[k]) && m[k]) cambios[k] = m[k]; });
                // Nombre de FACTURACIÓN (Dylan 2026-10-06, caso Pink Networking / Yomayra Rosado): el nombre con que Citrus factura
                // se guarda aparte del nombre de referencia que usa el equipo, y entra en `alias` para que cualquier pedido escrito
                // con uno u otro nombre cruce con la misma ficha.
                if (m.nombre && normNombre(x.nombreFacturacion) !== normNombre(m.nombre)) cambios.nombreFacturacion = m.nombre;
                if (m.nombre && normNombre(m.nombre) !== normNombre(x.nombre) && !(Array.isArray(x.alias) && x.alias.some(a => normNombre(a) === normNombre(m.nombre)))) cambios.alias = FieldValue.arrayUnion(m.nombre);
                if (x.citrusTipoFactura !== m.citrusTipoFactura) cambios.citrusTipoFactura = m.citrusTipoFactura;
                if (Object.keys(cambios).length) {
                    plan.actualizar.push({ id: ex.id, nombre: x.nombre || m.nombre, campos: Object.keys(cambios) });
                    escrituras.push([ex.ref, { ...cambios, citrusSync: ahora }, true]);
                } else plan.sinCambios.push(x.nombre || m.nombre);
            } else {
                let id = normKeyCliente(m.nombre);
                if (!id || idsPlaneados.has(id)) id = `${id || 'cliente'}-citrus-${c.Id}`;
                idsPlaneados.add(id);
                plan.crear.push({ id, nombre: m.nombre, documento: m.documento ? `${m.tipoDocumento} ${m.documento}` : '' });
                escrituras.push([db.collection(coleccion).doc(id), {
                    ...m, nombreFacturacion: m.nombre, citrusId: Number(c.Id), estado: c.Estatus === 'Activo' ? 'activo' : 'inactivo',
                    origen: 'citrus', creadoPor: 'Importación Citrus', fechaCreacion: ahora, citrusSync: ahora
                }, true]);
            }
        }
    } else if (entidad === 'suplidor') {
        planSuplidores(registros, existentes, ahora, plan, escrituras, coleccion);
    } else if (entidad === 'factura-suplidor') {
        planFacturasSuplidor(registros, existentes, ahora, plan, escrituras, coleccion, desde);
    } else if (entidad === 'factura-cliente') {
        await planFacturasCliente(registros, existentes, ahora, plan, escrituras, coleccion, desde, incluirProformas, ctx);
    } else if (entidad === 'diario') {
        planDiario(registros, existentes, ahora, plan, escrituras, coleccion, desde);
    } else if (entidad === 'banco') {
        const cs = await db.collection('bancosCuentas').get();
        const cuentas = cs.docs.map(d => ({ id: d.id, ...d.data() })).filter(c => c.citrusCuenta);
        if (!cuentas.length) throw Object.assign(new Error('Ninguna cuenta bancaria del Panel tiene el campo citrusCuenta (código contable de Citrus)'), { codigo: 400, permitidas: [] });
        planBanco(registros, existentes, ahora, plan, escrituras, coleccion, desde, cuentas);
    } else if (entidad === 'cxc') {
        await planCxC(registros, existentes, ahora, plan, escrituras, coleccion);
    } else {
        const porCitrusId = new Map();
        existentes.forEach(d => { const x = d.data(); if (x.citrusId != null) porCitrusId.set(Number(x.citrusId), d); });
        for (const it of registros) {
            const m = mapItemCitrus(it);
            if (!m.nombre) continue;
            const ex = porCitrusId.get(Number(it.Id));
            if (ex) {
                const x = ex.data();
                const cambios = {};
                CAMPOS_CITRUS_ITEM.forEach(k => { if (JSON.stringify(x[k] == null ? null : x[k]) !== JSON.stringify(m[k] == null ? null : m[k])) cambios[k] = m[k]; });
                if (Object.keys(cambios).length) {
                    plan.actualizar.push({ id: ex.id, nombre: x.nombre || m.nombre, campos: Object.keys(cambios) });
                    escrituras.push([ex.ref, { ...cambios, citrusSync: ahora }, true]);
                } else plan.sinCambios.push(x.nombre || m.nombre);
            } else {
                const id = `citrus-${it.Id}`;
                plan.crear.push({ id, nombre: m.nombre, precio: m.precioVenta });
                escrituras.push([db.collection(coleccion).doc(id), {
                    ...m, citrusId: Number(it.Id), categoria: CAT_ITEM_CITRUS[it.TipoItemId] || '', unidad: 'unidad', fotos: [],
                    origen: 'citrus', creadoPor: 'Importación Citrus', fechaCreacion: ahora, citrusSync: ahora
                }, true]);
            }
        }
    }

    const resumen = {
        entidad, coleccion, entorno: ctx.entorno, aplicado: aplicar,
        enCitrus: registros.length, enPanelAntes: existentes.size,
        crear: plan.crear.length, actualizar: plan.actualizar.length, sinCambios: plan.sinCambios.length,
        // Muestra: las más recientes primero (las facturas traen `fecha`; el resto conserva el orden de Citrus).
        muestraCrear: plan.crear.slice().sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || ''))).slice(0, 25), muestraActualizar: plan.actualizar.slice(0, 25),
        porAnio: plan.porAnio || null, porFuente: plan.porFuente || null, fiscales: plan.fiscales != null ? plan.fiscales : null, proformas: plan.proformas != null ? plan.proformas : null,
        omitidas: plan.omitidas || null, totalCrear: plan.totalCrear != null ? plan.totalCrear : null,
        conFechaCobro: plan.conFechaCobro != null ? plan.conFechaCobro : null, saldadas: plan.saldadas != null ? plan.saldadas : null
    };
    if (!aplicar) return resumen;
    try {
        for (let i = 0; i < escrituras.length; i += 400) {
            const batch = db.batch();
            escrituras.slice(i, i + 400).forEach(([ref, data, merge]) => batch.set(ref, data, { merge }));
            await batch.commit();
        }
    } catch (e) {
        console.error('importarDeCitrus', entidad, e);
        throw Object.assign(new Error(String((e && e.message) || e)), { codigo: 500, resumen });
    }
    console.log('importarDeCitrus', quien, entidad, `crear=${plan.crear.length} actualizar=${plan.actualizar.length}`);
    // Registro por entidad (lo lee ops/citrus.html para marcar "ya importado" y poner el botón en gris).
    try {
        await db.collection('citrusSync').doc('importaciones').set({ [entidad]: {
            fecha: new Date().toISOString(), quien: String(quien || ''), enCitrus: registros.length,
            crear: plan.crear.length, actualizar: plan.actualizar.length, sinCambios: plan.sinCambios.length,
            totalPanel: existentes.size + plan.crear.length
        } }, { merge: true });
    } catch (e) { console.error('citrusSync/importaciones', e); }
    return { ...resumen, escritos: escrituras.length };
}

// ---- Gastos desde el DIARIO de Citrus (banco, módulo Gasto, asientos manuales, cargos bancarios) ----
// Corrección 2026-09-18 (la contable lo señaló): `factura-suplidor` es SOLO cuentas por pagar a crédito
// (152). La mayoría de las compras se pagan contra entrega por transferencia y viven en los módulos de
// banco y de gastos de Citrus, que NO tienen endpoint en la API pero sí aparecen en el diario con
// `Fuente`. Se importa cada asiento con débito a una cuenta de costo/gasto (5xxx/6xxx) de esas fuentes
// (2.001 asientos, RD$ ~40 M). Los de Fuente "Factura Suplidor" ya entraron por factura-suplidor
// (no se duplican), depreciaciones y cierres no son gastos de caja y se omiten.
const DIARIO_FUENTES_GASTO = new Set(['Transferencia Bancaria', 'Gasto', 'Diario', 'Cargo Bancario']);
const cuentaEsGasto = (d) => d && d.Tipo === 'Debito' && /^[56]/.test(String(d.Cuenta || ''));
const cuentaEsItbis = (d) => d && d.Tipo === 'Debito' && /ITBIS/i.test(String(d.NombreCuenta || ''));
const capitalizar = (s) => { s = limpio(s).toLowerCase(); return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''; };
function parseDescripcionAsiento(x) {
    const t = limpio(x.Descripcion), f = limpio(x.Fuente);
    let m;
    if (f === 'Transferencia Bancaria' && (m = t.match(/Beneficiario:\s*(.*?)\s*Concepto:\s*(.*)$/s)))
        return { tercero: limpio(m[1]), concepto: limpio(m[2]), ncf: '' };
    if (f === 'Gasto' && (m = t.match(/a la empresa\s+(.*?)\s+por:\s*[\d.,]*\s*Impuestos:\s*\$?[\d.,]*\s*NCF:\s*(\S*)\s*(?:Concepto:\s*(.*))?$/s)))
        return { tercero: limpio(m[1]), concepto: limpio(m[3]), ncf: limpio(m[2]).toUpperCase() };
    if (f === 'Cargo Bancario') { const n = t.match(/NCF:\s*(\S+)/); const b = t.match(/Cuenta de Banco:\s*(.*?)\s*Número/); return { tercero: b ? limpio(b[1]) : 'Banco', concepto: 'Cargo bancario', ncf: n ? limpio(n[1]).toUpperCase() : '' }; }
    return { tercero: '', concepto: t, ncf: '' };
}
function metodoDeCredito(nombre) {
    const n = String(nombre || '').toUpperCase();
    if (/BANCO/.test(n)) return 'Transferencia (banco, según Citrus)';
    if (/CAJA/.test(n)) return 'Efectivo (caja, según Citrus)';
    if (/NOMINA|APORTE|RETENCION/.test(n)) return 'Provisión de nómina (Citrus)';
    if (/POR PAGAR A DYLAN/.test(n)) return 'Pagado por Dylan (CxP socio, Citrus)';
    return 'Asiento de diario (Citrus)';
}
function mapAsientoCitrus(x) {
    const det = Array.isArray(x.Detalles) ? x.Detalles : [];
    const gastos = det.filter(cuentaEsGasto).map(d => ({ cuenta: String(d.Cuenta), nombre: limpio(d.NombreCuenta), monto: r2(d.Monto) })).sort((a, b) => b.monto - a.monto);
    const base = r2(gastos.reduce((s, g) => s + g.monto, 0));
    const itbis = r2(det.filter(cuentaEsItbis).reduce((s, d) => s + (Number(d.Monto) || 0), 0));
    const creditos = det.filter(d => d.Tipo === 'Credito').sort((a, b) => (Number(b.Monto) || 0) - (Number(a.Monto) || 0));
    const credito = creditos[0] || {};
    const p = parseDescripcionAsiento(x);
    const centro = (det.find(cuentaEsGasto) || {}).CentroNombre || '';
    return {
        tipo: 'gasto',
        fecha: limpio(x.Fecha).slice(0, 10),
        monto: r2(base + itbis),
        itbis,
        montoPagado: r2(base + itbis),
        fechaPago: limpio(x.Fecha).slice(0, 10),
        tercero: p.tercero || (limpio(x.Fuente) === 'Diario' ? '' : ''),
        rnc: '',
        ncf: p.ncf,
        conceptoCitrus: p.concepto,
        cuentaContable: gastos.length ? gastos[0].cuenta : '',
        cuentaContableNombre: gastos.length ? gastos[0].nombre : '',
        lineas: gastos.length > 1 ? gastos : [],
        metodoCitrus: metodoDeCredito(credito.NombreCuenta),
        cuentaBancoNombre: /BANCO/i.test(String(credito.NombreCuenta || '')) ? limpio(credito.NombreCuenta) : '',
        centroCostoCitrus: centro && centro !== 'Principal' ? centro : '',
        citrusFuente: limpio(x.Fuente),
        citrusReferencia: x.NumeroReferencia != null ? Number(x.NumeroReferencia) : null,
        citrusUsuario: limpio(x.CrearUsuario),
        citrusEstatus: limpio(x.Estatus)
    };
}
const CAMPOS_CITRUS_ASIENTO = ['anulado', 'montoOriginal', 'fecha', 'monto', 'itbis', 'montoPagado', 'fechaPago', 'tercero', 'ncf', 'conceptoCitrus', 'cuentaContable', 'cuentaContableNombre', 'lineas', 'metodoCitrus', 'cuentaBancoNombre', 'citrusFuente', 'citrusReferencia', 'citrusUsuario', 'citrusEstatus'];

function planDiario(registros, existentes, ahora, plan, escrituras, coleccion, desde) {
    const porCitrusId = new Map(), porFechaMonto = new Map();
    existentes.forEach(d => {
        const x = d.data();
        if (x.tipo !== 'gasto') return;
        // Un gasto de caja chica ya ENLAZADO (citrusId puesto en una sincronización anterior) también cuenta como «ya existe»: antes
        // solo se miraban los docs citrus-dj-*, así que en la siguiente corrida el mismo asiento se volvía a crear y el gasto salía
        // dos veces en el ERP (Yunairy 2026-10-19: Alexis pintor RD$ 4,000, 43 casos). El doc manual enlazado manda sobre el citrus-dj.
        if (x.citrusId != null) { if (!porCitrusId.has(Number(x.citrusId)) || !String(d.id).startsWith('citrus-dj-')) porCitrusId.set(Number(x.citrusId), d); }
        else if (x.origen !== 'citrus' && x.fecha) porFechaMonto.set(`${x.fecha}|${r2(x.monto)}`, d);
    });
    plan.omitidas = { canceladas: 0, antesDeDesde: 0, otrasFuentes: 0, sinCuentaGasto: 0 };
    plan.totalCrear = 0; plan.porAnio = {}; plan.porFuente = {};
    for (const x of registros) {
        if (!DIARIO_FUENTES_GASTO.has(limpio(x.Fuente))) { plan.omitidas.otrasFuentes++; continue; }
        if (!(Array.isArray(x.Detalles) && x.Detalles.some(cuentaEsGasto))) { plan.omitidas.sinCuentaGasto++; continue; }
        const m = mapAsientoCitrus(x);
        if (!m.fecha || !(m.monto > 0)) continue;
        if (desde && m.fecha < desde) { plan.omitidas.antesDeDesde++; continue; }
        const ex = porCitrusId.get(Number(x.Id)) || porFechaMonto.get(`${m.fecha}|${m.monto}`);
        if (ex) {
            const d = ex.data(); const cambios = {};
            if (!String(ex.id).startsWith('citrus-dj-') && Number(d.citrusId) !== Number(x.Id)) {
                // Gasto registrado a mano en el panel (caja chica, etc.) que coincide en fecha y monto: se enlaza.
                cambios.citrusId = Number(x.Id); cambios.citrusFuente = m.citrusFuente; cambios.citrusEstatus = m.citrusEstatus; cambios.cuentaContable = m.cuentaContable; cambios.cuentaContableNombre = m.cuentaContableNombre;
                ['itbis', 'tercero', 'ncf'].forEach(k => { if ((!limpio(d[k]) || Number(d[k]) === 0) && m[k] !== '' && m[k] !== 0) cambios[k] = m[k]; });
            } else {
                anularSiCancelada(m); CAMPOS_CITRUS_ASIENTO.forEach(k => { if (!igualJSON(d[k], m[k])) cambios[k] = m[k]; });
                if (m.citrusEstatus === 'Cancelado' && d.citrusEstatus !== 'Cancelado') cambios.concepto = '⚠ ANULADO en Citrus · ' + String(d.concepto || '');
            }
            if (Object.keys(cambios).length) { plan.actualizar.push({ id: ex.id, nombre: `${m.fecha} · ${m.tercero || m.conceptoCitrus} · RD$ ${m.monto}`, campos: Object.keys(cambios) }); escrituras.push([ex.ref, { ...cambios, citrusSync: ahora }, true]); }
            else plan.sinCambios.push(`${m.fecha} · ${m.tercero || m.conceptoCitrus}`);
        } else {
            if (m.citrusEstatus === 'Cancelado') { plan.omitidas.canceladas++; continue; }
            const id = `citrus-dj-${x.Id}`;
            const concepto = [m.conceptoCitrus, m.tercero && !m.conceptoCitrus ? m.tercero : ''].filter(Boolean).join('') || m.cuentaContableNombre || 'Gasto';
            plan.crear.push({ id, nombre: `${m.fecha} · ${m.tercero || capitalizar(m.cuentaContableNombre)} · ${m.citrusFuente}`, precio: m.monto, fecha: m.fecha });
            plan.totalCrear = r2(plan.totalCrear + m.monto);
            plan.porAnio[m.fecha.slice(0, 4)] = (plan.porAnio[m.fecha.slice(0, 4)] || 0) + 1;
            plan.porFuente[m.citrusFuente] = (plan.porFuente[m.citrusFuente] || 0) + 1;
            escrituras.push([db.collection(coleccion).doc(id), {
                ...m, citrusId: Number(x.Id),
                concepto: capitalizar(concepto),
                categoria: capitalizar(m.cuentaContableNombre) || 'Otro gasto',
                centroCosto: m.centroCostoCitrus, metodo: m.metodoCitrus, cuentaBancoId: '',
                notas: `Importado del diario de Citrus · ${m.citrusFuente}${m.citrusReferencia != null ? ' #' + m.citrusReferencia : ''} · cuenta ${m.cuentaContable} ${m.cuentaContableNombre}${m.citrusUsuario ? ' · registró ' + m.citrusUsuario : ''}`,
                origen: 'citrus', creadoPor: 'Importación Citrus', fechaCreacion: ahora, citrusSync: ahora
            }, true]);
        }
    }
}

// ---- Movimientos bancarios desde el diario → bancosMovimientos (2026-09-18, punto 1 de la lista) ----
// El Panel tenía 1 movimiento cargado a mano; Citrus tiene el libro completo de cada cuenta. Cada cuenta del
// Panel (`bancosCuentas/{id}`) se vincula con el campo `citrusCuenta` (código contable: 1001050101 = Banco 001 RD$,
// 1001050201 = Banco 002 US$). Por cada asiento del diario con una línea en esa cuenta se crea un movimiento:
// débito contable en la cuenta de banco = entra dinero = 'credito' del Panel; crédito contable = sale = 'debito'.
// `saldoInicial` de la cuenta vinculada se deja en 0 (Citrus trae el asiento de balance inicial), así el saldo
// del Panel = saldo contable de Citrus. Los movimientos manuales que coincidan en cuenta+fecha+monto se enlazan.
function descripcionAsientoBanco(x) {
    const p = parseDescripcionAsiento(x);
    const f = limpio(x.Fuente);
    if (f === 'Transferencia Bancaria') return [p.tercero, p.concepto].filter(Boolean).join(' · ') || 'Transferencia';
    if (f === 'Gasto') return [p.tercero, p.concepto].filter(Boolean).join(' · ') || 'Gasto';
    if (f === 'Deposito Bancario') { const m = limpio(x.Descripcion).match(/Dep[oó]sito n[uú]mero:\s*(\d+)/i); return 'Depósito' + (m ? ' #' + m[1] : ''); }
    if (f === 'Cargo Bancario') return 'Cargo bancario' + (p.ncf ? ' · NCF ' + p.ncf : '');
    if (f === 'Credito Bancario') return 'Crédito bancario';
    return limpio(x.Descripcion).slice(0, 140) || f;
}
function planBanco(registros, existentes, ahora, plan, escrituras, coleccion, desde, cuentas) {
    // cuentas: [{ id, citrusCuenta, moneda }] — solo las vinculadas
    const porCodigo = new Map(cuentas.map(c => [String(c.citrusCuenta), c]));
    const porCitrusKey = new Map(), manual = new Map();
    existentes.forEach(d => {
        const x = d.data();
        if (x.citrusKey) porCitrusKey.set(String(x.citrusKey), d);
        else if (x.origen !== 'citrus' && x.cuentaId && x.fecha) manual.set(`${x.cuentaId}|${x.fecha}|${x.tipo}|${r2(x.monto)}`, d);
    });
    plan.omitidas = { canceladas: 0, antesDeDesde: 0, sinCuentaVinculada: 0 };
    plan.totalCrear = 0; plan.porAnio = {}; plan.porFuente = {};
    for (const x of registros) {
        const fecha = limpio(x.Fecha).slice(0, 10);
        if (!fecha) continue;
        const det = Array.isArray(x.Detalles) ? x.Detalles : [];
        for (const d of det) {
            const cta = porCodigo.get(String(d.Cuenta));
            if (!cta) { if (/^10010[15]/.test(String(d.Cuenta))) plan.omitidas.sinCuentaVinculada++; continue; }
            const monto = r2(d.Monto); if (!(monto > 0)) continue;
            const tipo = d.Tipo === 'Debito' ? 'credito' : 'debito';   // contable → panel
            if (desde && fecha < desde) { plan.omitidas.antesDeDesde++; continue; }
            const key = `${x.Id}-${d.Id}`;
            const contra = det.filter(o => o !== d && o.Tipo !== d.Tipo).sort((a, b) => (Number(b.Monto) || 0) - (Number(a.Monto) || 0))[0] || {};
            const m = {
                cuentaId: cta.id, fecha, tipo, monto,
                descripcion: descripcionAsientoBanco(x),
                referencia: `${limpio(x.Fuente)}${x.NumeroReferencia != null ? ' #' + x.NumeroReferencia : ''}`,
                contraCuenta: limpio(contra.NombreCuenta), citrusFuente: limpio(x.Fuente), citrusId: Number(x.Id), citrusKey: key,
                citrusEstatus: limpio(x.Estatus), citrusUsuario: limpio(x.CrearUsuario)
            };
            const ex = porCitrusKey.get(key) || manual.get(`${cta.id}|${fecha}|${tipo}|${monto}`);
            if (ex) {
                const y = ex.data(); const cambios = {};
                if (!y.citrusKey) { cambios.citrusKey = key; cambios.citrusId = m.citrusId; cambios.citrusFuente = m.citrusFuente; cambios.contraCuenta = m.contraCuenta; cambios.conciliado = true; }
                else {
                    anularSiCancelada(m); ['anulado', 'montoOriginal', 'fecha', 'monto', 'tipo', 'descripcion', 'referencia', 'contraCuenta', 'citrusEstatus'].forEach(k => { if (!igualJSON(y[k], m[k])) cambios[k] = m[k]; });
                    if (m.citrusEstatus === 'Cancelado' && y.citrusEstatus !== 'Cancelado') cambios.descripcion = '⚠ ANULADO en Citrus · ' + String(y.descripcion || '');
                }
                if (Object.keys(cambios).length) { plan.actualizar.push({ id: ex.id, nombre: `${fecha} · ${m.descripcion.slice(0, 40)} · ${monto}`, campos: Object.keys(cambios) }); escrituras.push([ex.ref, { ...cambios, citrusSync: ahora }, true]); }
                else plan.sinCambios.push(`${fecha} · ${m.descripcion.slice(0, 30)}`);
            } else {
                if (m.citrusEstatus === 'Cancelado') { plan.omitidas.canceladas++; continue; }
                plan.crear.push({ id: `citrus-bk-${key}`, nombre: `${fecha} · ${cta.alias || cta.id} · ${tipo === 'credito' ? '+' : '−'}${monto} · ${m.descripcion.slice(0, 40)}`, precio: monto, fecha });
                plan.totalCrear = r2(plan.totalCrear + (tipo === 'credito' ? monto : -monto));
                plan.porAnio[fecha.slice(0, 4)] = (plan.porAnio[fecha.slice(0, 4)] || 0) + 1;
                plan.porFuente[m.citrusFuente] = (plan.porFuente[m.citrusFuente] || 0) + 1;
                escrituras.push([db.collection(coleccion).doc(`citrus-bk-${key}`), { ...m, conciliado: true, origen: 'citrus', creadoPor: 'Importación Citrus', fechaCreacion: ahora, citrusSync: ahora }, true]);
            }
        }
    }
}

// ---- Cuentas por cobrar (punto 2): facturas de Citrus pendientes de cobro → contaCuentas (tipo 'cobrar') ----
// Se crea una cuenta por cada factura no anulada con Estatus 'Facturada' (pendiente). Cuando Citrus la pasa a
// 'Cobrada' —o gerencia la marcó cobrada a mano en el Panel (`cobradoManual` en el ingreso citrus-fc-{Id})— la
// cuenta se salda sola con un abono "según Citrus"/"confirmado en el Panel". Anuladas: se saldan con nota.
async function planCxC(registros, existentes, ahora, plan, escrituras, coleccion) {
    const manualSnap = await db.collection('contaMovimientos').where('cobradoManual', '==', true).get();
    const cobradasManual = new Set(); manualSnap.forEach(d => { if (d.data().citrusId != null) cobradasManual.add(Number(d.data().citrusId)); });
    const clientesSnap = await db.collection('clientes').get();
    const clientePorCitrusId = new Map(); clientesSnap.forEach(d => { const x = d.data(); if (x.citrusId != null) clientePorCitrusId.set(Number(x.citrusId), { id: d.id, nombre: x.nombre || '' }); });
    const porCitrusId = new Map(); existentes.forEach(d => { const x = d.data(); if (x.citrusId != null && x.tipo === 'cobrar') porCitrusId.set(Number(x.citrusId), d); });
    const hoy = hoySantoDomingo().fecha;
    plan.omitidas = { canceladas: 0, cobradas: 0 }; plan.totalCrear = 0; plan.saldadas = 0;
    for (const f of registros) {
        const id = Number(f.Id); const ex = porCitrusId.get(id);
        const total = r2((Number(f.Monto) || 0) - (Number(f.DescuentoTotal) || 0) + (Number(f.Impuesto) || 0));
        const pendiente = f.Estatus === 'Facturada' && !cobradasManual.has(id);
        const cli = f.ClienteId ? clientePorCitrusId.get(Number(f.ClienteId)) : null;
        const proforma = esProforma(f);
        if (!ex) {
            if (!pendiente) { plan.omitidas[f.Estatus === 'Cancelada' ? 'canceladas' : 'cobradas']++; continue; }
            const cid = `citrus-cxc-${id}`;
            plan.crear.push({ id: cid, nombre: `${limpio(f.Fecha).slice(0, 10)} · ${limpio(f.NombreCliente) || (cli && cli.nombre) || 'sin cliente'} · ${proforma ? 'Proforma ' : 'Factura '}${limpio(f.NCF)}`, precio: total, fecha: limpio(f.Fecha).slice(0, 10) });
            plan.totalCrear = r2(plan.totalCrear + total);
            escrituras.push([db.collection(coleccion).doc(cid), {
                tipo: 'cobrar', tercero: limpio(f.NombreCliente) || (cli && cli.nombre) || '', clienteId: cli ? cli.id : '',
                referencia: `${proforma ? 'Proforma' : 'Factura'} ${limpio(f.NCF)}`, emision: limpio(f.Fecha).slice(0, 10), vencimiento: '',
                monto: total, abonos: [], notas: `Importada de Citrus (${f.Tipo || ''}${proforma ? ', proforma sin NCF' : ''}). Se salda sola cuando Citrus la marque cobrada.`,
                citrusId: id, citrusEstatus: limpio(f.Estatus), citrusProforma: proforma, origen: 'citrus', creadoPor: 'Importación Citrus', fechaCreacion: ahora, citrusSync: ahora
            }, true]);
        } else {
            const x = ex.data(); const abonos = Array.isArray(x.abonos) ? x.abonos : [];
            const pagado = abonos.reduce((a, b) => a + (Number(b.monto) || 0), 0);
            const saldo = r2((Number(x.monto) || 0) - pagado);
            const cambios = {};
            if (x.citrusEstatus !== limpio(f.Estatus)) cambios.citrusEstatus = limpio(f.Estatus);
            if (!pendiente && saldo > 0.001) {
                const motivo = f.Estatus === 'Cancelada' ? 'Anulada en Citrus' : (cobradasManual.has(id) ? 'Cobro confirmado en el Panel' : 'Cobrada según Citrus');
                cambios.abonos = abonos.concat([{ fecha: hoy, monto: saldo, nota: motivo, origen: 'citrus' }]);
                cambios.notas = String(x.notas || '') + ` · ${motivo} (${hoy})`;
                plan.saldadas++;
            }
            if (Object.keys(cambios).length) { plan.actualizar.push({ id: ex.id, nombre: `${x.emision} · ${x.tercero} · RD$ ${x.monto}`, campos: Object.keys(cambios) }); escrituras.push([ex.ref, { ...cambios, citrusSync: ahora }, true]); }
            else plan.sinCambios.push(`${x.emision} · ${x.tercero}`);
        }
    }
}

// ---- Resumen de Citrus por cliente (punto 4): ventas, última venta, pendiente y anticipos → clientes/{id}.citrusResumen ----
// Ventas por ClienteId (factura-cliente); anticipos y saldo por cobrar por NOMBRE (el diario solo trae el nombre en
// la descripción: "Cliente: X"), normalizado igual que el enlace de clientes. Corre en la sync programada.
async function resumenClientesCitrus(ctx, quien) {
    const facturas = await citrusLeerTodo(ctx, 'factura-cliente');
    const diario = await citrusLeerTodo(ctx, 'diario', true);
    const clientesSnap = await db.collection('clientes').get();
    const manualSnap = await db.collection('contaMovimientos').where('cobradoManual', '==', true).get();
    const cobradasManual = new Set(); manualSnap.forEach(d => { if (d.data().citrusId != null) cobradasManual.add(Number(d.data().citrusId)); });
    const porCitrusId = new Map(), porNombre = new Map();
    clientesSnap.forEach(d => { const x = d.data(); if (x.citrusId != null) porCitrusId.set(Number(x.citrusId), d); if (x.nombre) porNombre.set(normNombre(x.nombre), d); });
    const res = new Map();   // docId → resumen
    const get = (d) => { if (!res.has(d.id)) res.set(d.id, { nVentas: 0, ventasTotal: 0, ultimaVenta: '', porCobrar: 0, anticipo: 0, saldoCxC: 0 }); return res.get(d.id); };
    for (const f of facturas) {
        if (f.Estatus === 'Cancelada' || !f.ClienteId) continue;
        const d = porCitrusId.get(Number(f.ClienteId)); if (!d) continue;
        const r = get(d); const total = r2((Number(f.Monto) || 0) - (Number(f.DescuentoTotal) || 0) + (Number(f.Impuesto) || 0));
        r.nVentas++; r.ventasTotal = r2(r.ventasTotal + total); const fe = limpio(f.Fecha).slice(0, 10); if (fe > r.ultimaVenta) r.ultimaVenta = fe;
        if (f.Estatus === 'Facturada' && !cobradasManual.has(Number(f.Id))) r.porCobrar = r2(r.porCobrar + total);
    }
    for (const x of diario) {
        if (x.Estatus === 'Cancelado') continue;
        const m = String(x.Descripcion || '').match(/Cliente:\s*(.*?)(?:\s+NCF|\s+Concepto|\s*$)/); if (!m) continue;
        const d = porNombre.get(normNombre(m[1])); if (!d) continue;
        for (const l of (Array.isArray(x.Detalles) ? x.Detalles : [])) {
            const c = String(l.Cuenta || ''); const v = Number(l.Monto) || 0;
            if (c.startsWith('200204')) get(d).anticipo = r2(get(d).anticipo + (l.Tipo === 'Credito' ? v : -v));
            if (c.startsWith('100201')) get(d).saldoCxC = r2(get(d).saldoCxC + (l.Tipo === 'Debito' ? v : -v));
        }
    }
    const ahora = FieldValue.serverTimestamp(); let escritos = 0;
    const docs = Array.from(res.entries());
    for (let i = 0; i < docs.length; i += 400) {
        const batch = db.batch();
        docs.slice(i, i + 400).forEach(([id, r]) => batch.set(db.collection('clientes').doc(id), { citrusResumen: { ...r, actualizado: new Date().toISOString() }, citrusSync: ahora }, { merge: true }));
        await batch.commit(); escritos += Math.min(400, docs.length - i);
    }
    console.log('resumenClientesCitrus', quien, `clientes=${escritos}`);
    return { clientes: escritos };
}

// ---- Cifras oficiales de Citrus (punto 3): estado de resultados + balance + serie mensual de un periodo ----
// Solo lectura, para Contabilidad → Reportes (admin o contable). Devuelve los reportes tal cual los calcula Citrus.
async function callerConRol(req, roles) {
    const h = req.headers.authorization || ''; const m = h.match(/^Bearer (.+)$/); if (!m) return null;
    try {
        const decoded = await getAuth().verifyIdToken(m[1]); const email = decoded.email; if (!email) return null;
        const s = await db.collection('usuarios').doc(email).get(); if (!s.exists) return null;
        if (s.data().activo === false || s.data().cuentaPrueba === true) return null;   // (auditoría 2026-11-12) baja o espejo: sin acceso
        const rol = s.data().rol; const rs = Array.isArray(rol) ? rol : [rol];
        return rs.some(r => r === 'admin' || roles.includes(r)) ? email : null;
    } catch (_) { return null; }
}
async function citrusGet(ctx, path, params) {
    const qs = new URLSearchParams(params).toString();
    const r = await fetch(`${ctx.base}/v5/${path}${qs ? '?' + qs : ''}`, { headers: { 'Authorization': ctx.token, 'Accept': 'application/json' } });
    const t = await r.text(); if (!r.ok) throw new Error(`Citrus ${r.status} en ${path}: ${t.slice(0, 200)}`);
    try { return JSON.parse(t); } catch (_) { throw new Error(`Citrus devolvió algo que no es JSON en ${path}`); }
}
const fechaOk = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));

// ---------- Crear COTIZACIÓN en Citrus desde el Panel (Calculador de precio de venta, 2026-09-26) ----------
// Excepción acordada a "el Panel solo LEE de Citrus": las COTIZACIONES (no facturas) sí se crean desde el Panel
// con un botón. Replica lo que hace Anny en la pantalla de Citrus: un ítem de servicio por línea (POST /v5/item,
// idSecItemTipo 3) y luego POST /v5/cotizacion con TiendaId 1 (Las Terrenas), MonedaId 1 (RD$), Tipo 'C',
// NombreCliente libre (ClienteId si el cliente ya existe en Citrus) y el ITBIS del 18 % en Impuesto1 si se pide.
// Vendedor: usuarios/{email}.citrusVendedorId si está; si no, se busca el nombre del usuario entre los vendedores
// de Citrus; si no, Vendedor Principal (1). Devuelve id, número y el PDF (Base64) del reporte. Roles: cotizaciones/admin.
// `entorno:'test'` en el body fuerza el entorno de pruebas (para probar sin ensuciar el Citrus real).
async function citrusPost(ctx, path, body) {
    const r = await fetch(`${ctx.base}/v5/${path}`, { method: 'POST', headers: { 'Authorization': ctx.token, 'Content-Type': 'application/json', 'Accept': 'application/json' }, body: JSON.stringify(body) });
    const t = await r.text(); if (!r.ok) throw new Error(`Citrus ${r.status} en ${path}: ${t.slice(0, 300)}`);
    try { return JSON.parse(t); } catch (_) { throw new Error(`Citrus devolvió algo que no es JSON en ${path}`); }
}
const normNom = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
async function vendedorCitrusPara(ctx, email) {
    const u = (await db.doc('usuarios/' + email).get()).data() || {};
    if (Number(u.citrusVendedorId) > 0) return Number(u.citrusVendedorId);
    try {
        const vend = await citrusGet(ctx, 'vendedor/extraccionDatos', { 'request.indiceDePagina': 0 });
        const palabras = normNom(u.nombre).split(/\s+/).filter((w) => w.length >= 4);
        const hit = (Array.isArray(vend) ? vend : []).find((v) => { const n = normNom(v.Nombre); return palabras.some((w) => n.includes(w)); });
        if (hit) return hit.Id;
    } catch (_) { }
    return 1;
}
exports.citrusCrearCotizacion = onRequest({ secrets: [citrusToken, citrusTokenProd], cors: true, timeoutSeconds: 120 }, async (req, res) => {
    if (req.method !== 'POST') { res.status(405).json({ error: 'POST' }); return; }
    const email = await callerConRol(req, ['cotizaciones']);
    if (!email) { res.status(403).json({ error: 'solo cotizaciones o admin' }); return; }
    const b = req.body || {};
    const nombreCliente = String(b.nombreCliente || '').trim().slice(0, 120);
    const lineas = Array.isArray(b.lineas) ? b.lineas.map((l) => ({ descripcion: String(l.descripcion || '').trim().slice(0, 200), cantidad: Math.max(1, Math.round(Number(l.cantidad) || 1)), precio: Math.round((Number(l.precio) || 0) * 100) / 100, nota: String(l.nota || '').slice(0, 500) })).filter((l) => l.descripcion && l.precio > 0) : [];
    if (!nombreCliente) { res.status(400).json({ error: 'Falta el nombre del cliente' }); return; }
    if (!lineas.length) { res.status(400).json({ error: 'No hay líneas con precio' }); return; }
    const conItbis = b.itbis === true;
    // `citrusCtx(req)` ya baja a 'test' si el body lo pide; escalar a prod nunca (manda CITRUS_ENV).
    const ctx = citrusCtx(req);
    try {
        const vendedorId = await vendedorCitrusPara(ctx, email);
        const detalles = [];
        let monto = 0, impuesto = 0;
        for (let i = 0; i < lineas.length; i++) {
            const l = lineas[i];
            const item = await citrusPost(ctx, 'item', { Nombre: l.descripcion, Descripcion: l.nota || '', Estatus: 'A', Precio1: l.precio, idSecItemTipo: 3 });
            const sub = Math.round(l.precio * l.cantidad * 100) / 100;
            const imp = conItbis ? Math.round(sub * 0.18 * 100) / 100 : 0;
            monto += sub; impuesto += imp;
            detalles.push({ ItemId: item.Id, DocSec: i + 1, ItemDescripcion: l.descripcion, ItemPrecio: l.precio, ItemCantidad: l.cantidad, Impuesto1: imp, Impuesto2: 0, Impuesto3: 0, Impuesto4: 0, Impuesto5: 0, Descuento: 0, Nota: l.nota || '', Estatus: 'N', EstatusDespacho: 'S' });
        }
        monto = Math.round(monto * 100) / 100; impuesto = Math.round(impuesto * 100) / 100;
        const hoy = hoySantoDomingo().fecha + 'T00:00:00';
        const cot = await citrusPost(ctx, 'cotizacion', {
            ClienteId: Number(b.clienteId) > 0 ? Number(b.clienteId) : null, TiendaId: Number(b.tiendaId) > 0 ? Number(b.tiendaId) : 1, MonedaId: 1, Fecha: hoy,
            Estatus: 'Pendiente Aprobacion', Nota: String(b.nota || '').slice(0, 500), NombreCliente: nombreCliente, DireccionCliente: String(b.direccion || '').slice(0, 200),
            Monto: monto, Impuesto: impuesto, Impuesto1: impuesto, Impuesto2: 0, Impuesto3: 0, Impuesto4: 0, Impuesto5: 0, Descuento: 0, DescuentoTotal: 0, Tasa: 1.0, Tipo: 'C',
            VendedorId: vendedorId, Documento: '', DescuentoAutorizado: false, EstatusDespacho: 'Sin Despachar', EsCreditoParcial: false, CotizacionDetalles: detalles
        });
        let reporte = null;
        try { reporte = await citrusGet(ctx, `cotizacion/${cot.Id}/reporte`); } catch (e) { console.warn('reporte cotización', e.message); }
        await db.collection('citrusCotizacionesPanel').add({
            citrusId: cot.Id, entorno: ctx.entorno, numero: (reporte && reporte.Nombre) || null, nombreCliente, clienteId: b.clienteId || null, vendedorId,
            lineas, monto, impuesto, total: monto + impuesto, conItbis, origen: String(b.origen || 'calculador-precio-venta'), creadoPor: email, fecha: FieldValue.serverTimestamp()
        });
        res.status(200).json({ ok: true, entorno: ctx.entorno, id: cot.Id, numero: (reporte && reporte.Nombre) || ('Cotización #' + cot.Id), monto, impuesto, total: monto + impuesto, vendedorId, pdfBase64: (reporte && reporte.ReporteSerializado) || null, pdfExt: (reporte && reporte.Extension) || 'pdf' });
    } catch (e) {
        console.error('citrusCrearCotizacion', e);
        res.status(502).json({ error: String((e && e.message) || e) });
    }
});
exports.citrusReportes = onRequest({ secrets: [citrusToken, citrusTokenProd], cors: true, timeoutSeconds: 120 }, async (req, res) => {
    if (req.method !== 'POST') { res.status(405).json({ error: 'POST' }); return; }
    const quien = await callerConRol(req, ['contable']);
    if (!quien) { res.status(403).json({ error: 'solo admin o contable' }); return; }
    const b = req.body || {};
    if (!fechaOk(b.desde) || !fechaOk(b.hasta) || b.desde > b.hasta) { res.status(400).json({ error: 'desde/hasta (YYYY-MM-DD)' }); return; }
    const ctx = citrusCtx(req, true);
    try {
        const [er, erd, bg] = await Promise.all([
            citrusGet(ctx, 'contabilidad/estado-resultado/buscar', { 'request.fechaInicio': b.desde, 'request.fechaFin': b.hasta }),
            citrusGet(ctx, 'contabilidad/estado-resultado/buscar-por-centro-detallado', { 'request.fechaInicio': b.desde, 'request.fechaFin': b.hasta }),
            citrusGet(ctx, 'contabilidad/balance-general/buscar', { 'request.fechaInicio': '2000-01-01', 'request.fechaFin': b.hasta })
        ]);
        // Serie mensual del periodo (una llamada por mes, en paralelo).
        const meses = []; let d = new Date(b.desde.slice(0, 7) + '-01T00:00:00Z');
        const fin = new Date(b.hasta + 'T00:00:00Z');
        while (d <= fin && meses.length < 60) {
            const y = d.getUTCFullYear(), m = d.getUTCMonth();
            const ini = `${y}-${String(m + 1).padStart(2, '0')}-01`;
            const ult = new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10);
            meses.push({ mes: ini.slice(0, 7), desde: ini < b.desde ? b.desde : ini, hasta: ult > b.hasta ? b.hasta : ult });
            d = new Date(Date.UTC(y, m + 1, 1));
        }
        const mensual = await Promise.all(meses.map(async (mm) => {
            const r = await citrusGet(ctx, 'contabilidad/estado-resultado/buscar', { 'request.fechaInicio': mm.desde, 'request.fechaFin': mm.hasta });
            const x = (Array.isArray(r) && r[0]) || {};
            return { mes: mm.mes, ingresos: Number(x.TotalIngresos) || 0, costos: Number(x.TotalCostos) || 0, gastos: Number(x.TotalGastos) || 0, utilidad: Number(x.UtilidadOPerdida) || 0 };
        }));
        const e = (Array.isArray(er) && er[0]) || {};
        res.status(200).json({
            entorno: ctx.entorno, desde: b.desde, hasta: b.hasta, generado: new Date().toISOString(),
            resultado: { ingresos: Number(e.TotalIngresos) || 0, costos: Number(e.TotalCostos) || 0, gastos: Number(e.TotalGastos) || 0, utilidad: Number(e.UtilidadOPerdida) || 0 },
            detalle: (Array.isArray(erd) ? erd : []).map(c => ({ cuenta: c.IdentificadorCuenta, nombre: c.CuentaNombre, nivel: c.CuentaNivel, grupo: c.CuentaGrupo, balance: Number(c.Balance) || 0 })),
            balance: { activos: Number(bg.TotalActivos) || 0, pasivos: Number(bg.TotalPasivos) || 0, capital: Number(bg.TotalCapital) || 0,
                cuentas: (bg.Cuentas || []).map(c => ({ cuenta: c.IdentificadorCuenta, nombre: c.Nombre, nivel: c.Nivel, balance: Number(c.BalancePeriodoActual != null ? c.BalancePeriodoActual : c.Balance) || 0 })) },
            mensual
        });
    } catch (e) { res.status(502).json({ error: 'citrus', detalle: String((e && e.message) || e) }); }
});

// ---- Tablero del ERP (ops/erp.html): cifras del día en `tablero/erp`, recalculadas en cada sync ----
// Mes en curso (1 → hoy), mes anterior completo, año en curso, dinero disponible y pendientes con terceros
// (balance general a hoy) y la serie de los últimos 12 meses. Todo sale de los reportes oficiales de Citrus.
async function tableroErp(ctx, quien) {
    const hoy = hoySantoDomingo().fecha;
    const [y, m] = [Number(hoy.slice(0, 4)), Number(hoy.slice(5, 7))];
    const ultimoDia = (yy, mm) => new Date(Date.UTC(yy, mm, 0)).toISOString().slice(0, 10);
    const mesIni = `${y}-${String(m).padStart(2, '0')}-01`;
    const antY = m === 1 ? y - 1 : y, antM = m === 1 ? 12 : m - 1;
    const antIni = `${antY}-${String(antM).padStart(2, '0')}-01`, antFin = ultimoDia(antY, antM);
    const er = async (desde, hasta) => { const r = await citrusGet(ctx, 'contabilidad/estado-resultado/buscar', { 'request.fechaInicio': desde, 'request.fechaFin': hasta }); const x = (Array.isArray(r) && r[0]) || {}; return { ingresos: Number(x.TotalIngresos) || 0, costos: Number(x.TotalCostos) || 0, gastos: Number(x.TotalGastos) || 0, utilidad: Number(x.UtilidadOPerdida) || 0 }; };
    const meses = [];
    for (let i = 11; i >= 0; i--) { const d = new Date(Date.UTC(y, m - 1 - i, 1)); const yy = d.getUTCFullYear(), mm = d.getUTCMonth() + 1; const ini = `${yy}-${String(mm).padStart(2, '0')}-01`; meses.push({ mes: ini.slice(0, 7), desde: ini, hasta: (yy === y && mm === m) ? hoy : ultimoDia(yy, mm) }); }
    const [mes, mesAnterior, anio, bg, ...serie] = await Promise.all([
        er(mesIni, hoy), er(antIni, antFin), er(`${y}-01-01`, hoy),
        citrusGet(ctx, 'contabilidad/balance-general/buscar', { 'request.fechaInicio': '2000-01-01', 'request.fechaFin': hoy }),
        ...meses.map(mm => er(mm.desde, mm.hasta))
    ]);
    const cta = (k) => { const c = (bg.Cuentas || []).find(q => String(q.IdentificadorCuenta) === k); return c ? (Number(c.BalancePeriodoActual != null ? c.BalancePeriodoActual : c.Balance) || 0) : 0; };
    const ventasMes = await db.collection('contaMovimientos').where('tipo', '==', 'ingreso').where('origen', '==', 'citrus').where('fecha', '>=', mesIni).get();
    const nVentas = ventasMes.docs.filter(d => d.data().citrusEstatus !== 'Cancelada' && String(d.data().fecha || '') <= hoy).length;
    // Facturación promedio por mes (Dylan 2026-10-19): sobre las facturas de Citrus importadas (sin anuladas), meses COMPLETOS
    // (el mes en curso no entra). Fiscal = sin proformas; total = con proformas; «base» = sin ITBIS.
    const facturacion = await (async () => {
        try {
            const snap = await db.collection('contaMovimientos').where('tipo', '==', 'ingreso').where('origen', '==', 'citrus').get();
            const porMes = {};
            snap.docs.forEach((d) => {
                const x = d.data(); if (!String(d.id).startsWith('citrus-fc-') || x.anulado || x.citrusEstatus === 'Cancelada') return;
                const k = String(x.fecha || '').slice(0, 7); if (!k || k >= mesIni.slice(0, 7)) return;
                const p = porMes[k] = porMes[k] || { fiscal: 0, fiscalBase: 0, total: 0, totalBase: 0, n: 0, nFiscal: 0 };
                const m = Number(x.monto) || 0, b = Math.max(0, m - (Number(x.itbis) || 0));
                p.total += m; p.totalBase += b; p.n++; if (!x.citrusProforma) { p.fiscal += m; p.fiscalBase += b; p.nFiscal++; }
            });
            const meses = Object.keys(porMes).sort();
            const prom = (arr, k) => arr.length ? r2(arr.reduce((t, mm) => t + porMes[mm][k], 0) / arr.length) : 0;
            const u12 = meses.slice(-12), u6 = meses.slice(-6), anioArr = meses.filter((mm) => mm.startsWith(String(y)));
            return { desde: u12[0] || '', hasta: u12[u12.length - 1] || '', meses12: u12.length,
                prom12: { fiscal: prom(u12, 'fiscal'), fiscalBase: prom(u12, 'fiscalBase'), total: prom(u12, 'total'), totalBase: prom(u12, 'totalBase') },
                prom6: { fiscal: prom(u6, 'fiscal'), fiscalBase: prom(u6, 'fiscalBase'), total: prom(u6, 'total'), totalBase: prom(u6, 'totalBase') },
                anio: { fiscal: prom(anioArr, 'fiscal'), fiscalBase: prom(anioArr, 'fiscalBase'), total: prom(anioArr, 'total'), totalBase: prom(anioArr, 'totalBase'), meses: anioArr.length },
                mensual: u12.map((mm) => ({ mes: mm, ...porMes[mm] })) };
        } catch (e) { console.error('tableroErp facturacion', e.message); return null; }
    })();
    const doc = {
        actualizado: new Date().toISOString(), hasta: hoy, quien: String(quien || ''),
        facturacion,
        mes: { ...mes, nombre: mesIni.slice(0, 7), nVentas }, mesAnterior: { ...mesAnterior, nombre: antIni.slice(0, 7) }, anio: { ...anio, nombre: String(y) },
        dinero: { bancoRD: r2(cta('1001050101')), bancoUSD: r2(cta('1001050201')), caja: r2(cta('10010101')), efectivoYBancos: r2(cta('1001')) },
        terceros: { porCobrar: r2(cta('100201')), anticipos: r2(cta('200204')), porPagar: r2(cta('20020101')), prestamos: r2(cta('21')) },
        mensual: meses.map((mm, i) => ({ mes: mm.mes, ...serie[i] }))
    };
    await db.collection('tablero').doc('erp').set(doc);
    console.log('tableroErp', quien, hoy);
    return { hasta: hoy };
}

exports.citrusImportar = onRequest({ secrets: [citrusToken, citrusTokenProd], cors: true, timeoutSeconds: 300, memory: '512MiB' }, async (req, res) => {
    if (req.method !== 'POST') { res.status(405).json({ error: 'POST' }); return; }
    const admin = await callerAdmin(req);
    if (!admin) { res.status(403).json({ error: 'solo admin' }); return; }
    const b = req.body || {};
    const desde = /^\d{4}-\d{2}-\d{2}$/.test(String(b.desde || '')) ? b.desde : '';
    try {
        const r = await importarDeCitrus({
            entidad: String(b.entidad || '').trim(), aplicar: !!b.aplicar, desde,
            incluirProformas: b.incluirProformas !== false, ctx: citrusCtx(req, true), quien: admin
        });
        res.status(200).json(r);
    } catch (e) {
        const codigo = e && e.codigo;
        if (codigo === 400) res.status(400).json({ error: 'entidad', permitidas: e.permitidas });
        else if (codigo === 502) res.status(502).json({ error: 'citrus', detalle: e.message });
        else res.status(500).json({ error: 'firestore', detalle: String((e && e.message) || e), ...(e && e.resumen || {}) });
    }
});

// ---- Sincronización automática (6:30 am, 12:30 pm y 5:30 pm RD): trae lo nuevo de Citrus y actualiza estados ----
// Corre las 4 importaciones con las mismas reglas que los botones (nunca borra, nunca duplica, nunca escribe en
// Citrus). Solo con CITRUS_ENV=prod: en pruebas no se ensucia el Panel con datos del entorno de test. Deja un
// registro en `citrusSync/{fecha}` y `citrusSync/ultimo` (lo muestra la sección 4 de ops/citrus.html).
const SYNC_ENTIDADES = ['cliente', 'suplidor', 'factura-suplidor', 'diario', 'banco', 'factura-cliente', 'cxc'];
// ---------- Anticipos de clientes desde Citrus → pedido (Dylan 2026-10-06: «se marca en Citrus y viaja al Panel, no dos veces») ----------
// Un anticipo en Citrus es un asiento con crédito a la cuenta 200204 (anticipos de clientes) cuya descripción trae «Cliente: X» y el
// texto libre que escribe Anny («70% pago aloha 1 cot. 590»). Reglas, en orden; la primera que cuadra decide y si ninguna cuadra NO se
// aplica a ciegas (queda `anticiposCitrus/{asiento}` en estado 'pendiente' → tarjeta solo-admin en el Panel con un botón por obra):
//   1. la descripción nombra la obra (palabras significativas / número) o el nº de cotización Citrus del pedido (`citrusCotizacionNumero`);
//   2. el cliente tiene UN solo pedido abierto sin anticipo;
//   3. el monto coincide con el % de la descripción sobre el total del pedido (si el pedido tiene total), ±2 %;
//   4. ambiguo → pendiente. Un asiento se aplica una sola vez (`anticiposCitrus/{id}`); si Citrus lo anula, se quita del pedido.
const PALABRAS_GENERICAS = new Set(['villa', 'casa', 'apartamento', 'apto', 'apartamentos', 'edificio', 'residencial', 'proyecto', 'obra', 'fabricacion', 'parte', 'pago', 'anticipo', 'avance', 'cot', 'cotizacion', 'cliente', 'abono', 'inicial', 'primer', 'segundo', 'tercer', 'por', 'del', 'de', 'la', 'el', 'los', 'las']);
const palabrasSig = (t) => normNombre(t).split(/[^a-z0-9]+/).filter((w) => w && !PALABRAS_GENERICAS.has(w) && (w.length >= 4 || /^\d+$/.test(w)));
function obraCoincideTexto(obra, texto) {
    // Del texto se quitan el porcentaje («70%») y el nº de cotización («cot. 590») para que esos números no se confundan con el de la obra.
    const limpioTxt = String(texto || '').replace(/\d{1,3}\s*%/g, ' ').replace(/cot[a-z]*\.?\s*#?\s*n?[oº]?\.?\s*\d+/gi, ' ');
    const a = palabrasSig(obra), b = new Set(palabrasSig(limpioTxt)); if (!a.length || !b.size) return false;
    const esNum = (w) => /^\d+$/.test(w);
    const nA = a.filter(esNum), nB = [...b].filter(esNum);
    if (nA.length && nB.length && !nA.some((n) => nB.includes(n))) return false;   // Villa 11 ≠ Villa 12
    const comunes = a.filter((w) => b.has(w));
    let propia = comunes.some((w) => !esNum(w));                                     // comparten una palabra propia (aloha, riviera, xcape…)
    if (!propia) {                                                                    // «quita espuelas» ≈ «quitaespuelas»: palabra (≥ 6 letras) contenida en el otro lado sin espacios
        const sinEsp = (t) => normNombre(t).replace(/[^a-z0-9]/g, '');
        const oa = sinEsp(obra), ob = sinEsp(limpioTxt);
        propia = a.some((w) => !esNum(w) && w.length >= 6 && ob.includes(w)) || [...b].some((w) => !esNum(w) && w.length >= 6 && oa.includes(w));
    }
    if (propia) return true;
    const textoSoloNumeros = ![...b].some((w) => !esNum(w));
    return nA.some((n) => nB.includes(n)) && (textoSoloNumeros || a.length === 1);  // «villa 11» → ALTEA VILLA 11 (el número decide)
}
// Cruce APROXIMADO ficha ↔ pedido por palabras del nombre (≥ 5 letras, sin «srl», «sas»…): «Pablo Spina» ↔ «PABLO — Villa
// quitaespuelas 3», «KATANASUSHIRD SRL» ↔ «VANESSA KATANASUSHI», «ALTEA SRL» ↔ «… — ALTEA VILLA 11». Se mira cliente + obra del
// pedido. Un candidato aproximado NUNCA se aplica por la regla «único»: solo si además la descripción nombra la obra (o el nº de
// cotización). Al aplicarse (o al confirmarlo Dylan en la tarjeta) el nombre del pedido queda como alias de la ficha.
const GENERICAS_NOMBRE = new Set(['srl', 'sas', 'eirl', 'inc', 'ltd', 'company', 'cliente', 'villa', 'casa', 'proyecto']);
function tokensNombre(t) { return normNombre(t).split(/[^a-z0-9]+/).filter((w) => w.length >= 5 && !GENERICAS_NOMBRE.has(w) && !/^\d+$/.test(w)); }
function pedidoAproximaFicha(o, nombresFicha) {
    const tf = [...new Set(nombresFicha.flatMap(tokensNombre))]; if (!tf.length) return false;
    const tp = tokensNombre(String(o.cliente || '') + ' ' + String(o.obra || ''));
    return tf.some((a) => tp.some((b) => a === b || a.startsWith(b) || b.startsWith(a)));
}
// ---- B2 (revisión 2026-10-09): UNA sola forma de tocar el anticipo de un pedido ----
// `anticipos[]` es la lista de entradas (de Citrus: {citrusAnticipoId, monto, fecha, nota, regla}; a mano: {manualId, manual:true,
// monto, fecha, nota, por}) y `anticipo` (lo que leen las pantallas y el Coordinador) SIEMPRE se recalcula desde esa lista:
// total recibido, fecha del último, nota con el desglose. Aplicar y quitar pasan por aquí (transacción sobre el pedido, nunca sobre
// una copia en memoria), y una cotización espeja su anticipo en los pedidos de fábrica abiertos que salieron de ella.
function anticipoDesdeLista(lista, extra) {
    const l = (Array.isArray(lista) ? lista : []).filter(Boolean).slice().sort((a, b) => String(a.fecha || '').localeCompare(String(b.fecha || '')));
    if (!l.length) return { recibido: false, ...(extra || {}) };
    const total = r2(l.reduce((t, a) => t + (Number(a.monto) || 0), 0));
    const ult = l[l.length - 1];
    const ids = l.map((a) => a.citrusAnticipoId).filter(Boolean);
    // Pago completo (Dylan 2026-10-27): una entrada manual con tipo 'completo' (factura al contado de Citrus, no un anticipo) hace
    // que el pedido quede «Pagado completo»; `tipo` ausente = anticipo, así todo lo que lee `anticipo.recibido` sigue igual.
    const completos = l.filter((a) => a.tipo === 'completo'); const ultC = completos[completos.length - 1] || null;
    const lineaDe = (a) => a.tipo === 'completo'
        ? `${a.fecha || '¿fecha?'}: Pago completo${a.formaPago ? ' · ' + a.formaPago : ''}${a.facturaCitrus ? ' · fact. ' + a.facturaCitrus : ''}${Number(a.monto) ? ' · ' + (a.moneda || 'RD$') + ' ' + Number(a.monto).toLocaleString('es-DO') : ' · incluido en la factura'}${a.nota ? ' — ' + a.nota : ''}`
        : `${a.fecha || '¿fecha?'}: RD$ ${Number(a.monto || 0).toLocaleString('es-DO')} — ${a.nota || (a.manual ? 'marcado a mano' : '')}`;
    return {
        recibido: true, monto: total, moneda: (ultC && ultC.moneda) || 'RD$', fecha: ult.fecha || '', partes: l.length,
        tipo: ultC ? 'completo' : 'anticipo', formaPago: ultC ? (ultC.formaPago || '') : '', facturaCitrus: ultC ? (ultC.facturaCitrus || '') : '',
        facturaPedidos: ultC && Array.isArray(ultC.facturaPedidos) ? ultC.facturaPedidos : [],
        nota: l.map(lineaDe).join(' · '),
        origen: ids.length === l.length ? 'citrus' : (ids.length ? 'mixto' : 'manual'),
        citrusAnticipoId: ult.citrusAnticipoId || null, citrusAnticipoIds: ids, regla: ult.regla || (ult.manual ? 'manual' : ''),
        validadoPor: ult.por || 'Citrus (sincronización)', validadoFecha: new Date().toISOString()
    };
}
const ABIERTOS_ANTICIPO = ['solicitada', 'costeada', 'enviada_cliente', 'pendiente_fabrica', 'en_fabrica', 'parcialmente_listo', 'listo_para_cargar', 'parcialmente_instalado'];
// (2026-12-03) El pago vive en ordersPago/{orderId} (solo admin lo lee; solo el servidor lo escribe), nunca en `orders`.
async function espejarAnticipoEnFab(orderId, o, anticipo, lista) {
    if (String(o.docType || '').indexOf('COT') !== 0) return;
    /* (Dylan 2026-12-16, caso Heinz: «el sistema automáticamente debería vincularlo cuando pase a fábrica») además de los pedidos
       creados desde la cotización (cotizacionOrigenId), los de fábrica ABIERTOS de la MISMA obra mandados directo desde el cuaderno. */
    const fabs = await db.collection('orders').where('cotizacionOrigenId', '==', orderId).get();
    const vistos = new Set(fabs.docs.map((d) => d.id));
    try {
        const mismos = await db.collection('orders').where('cliente', '==', o.cliente || '').get();
        mismos.docs.filter((d) => !vistos.has(d.id) && d.id !== orderId && /^FAB/.test(String(d.data().docType || '')) && d.data().docType !== 'COMPRA_DIRECTA' && mismaObra(o.cliente, o.obra, d.data().cliente, d.data().obra)).forEach((d) => { vistos.add(d.id); fabs.docs.push(d); });
    } catch (e) { console.error('espejarAnticipoEnFab mismaObra', orderId, e); }
    for (const f of fabs.docs) { if (ABIERTOS_ANTICIPO.includes(f.data().status)) { try { await db.doc('ordersPago/' + f.id).set({ anticipo, anticipos: lista, actualizado: FieldValue.serverTimestamp(), espejoDe: orderId }, { merge: true }); } catch (_) { } } }
}
// Lista de entradas de un pedido: la de ordersPago; si todavía no existe (pedido anterior a la migración), la que traiga `orders`.
const listaAnticipos = (p, o) => (Array.isArray(p && p.anticipos) ? p.anticipos : (Array.isArray(o && o.anticipos) ? o.anticipos : [])).filter(Boolean);
// Aplica una entrada al pedido (reemplaza una anterior con el mismo citrusAnticipoId/manualId) y devuelve {anticipo, lista}.
async function anticipoPedidoAplicar(orderId, entrada, extraCambios) {
    const ref = db.doc('orders/' + orderId), refP = db.doc('ordersPago/' + orderId);
    const r = await db.runTransaction(async (tx) => {
        const [snap, sp] = await Promise.all([tx.get(ref), tx.get(refP)]); if (!snap.exists) throw new Error('El pedido ' + orderId + ' no existe');
        const o = snap.data(), p = sp.exists ? sp.data() : {};
        const mismo = (a) => (entrada.citrusAnticipoId && a.citrusAnticipoId === entrada.citrusAnticipoId) || (entrada.manualId && a.manualId === entrada.manualId);
        const lista = listaAnticipos(p, o).filter((a) => !mismo(a)).concat([entrada]).sort((a, b) => String(a.fecha || '').localeCompare(String(b.fecha || '')));
        const anticipo = anticipoDesdeLista(lista);
        tx.set(refP, { anticipo, anticipos: lista, actualizado: FieldValue.serverTimestamp() }, { merge: true });
        if (extraCambios && Object.keys(extraCambios).length) tx.update(ref, extraCambios);
        return { anticipo, lista, o };
    });
    await espejarAnticipoEnFab(orderId, r.o, r.anticipo, r.lista);
    return r;
}
// Quita del pedido la entrada indicada (citrusAnticipoId o manualId) o TODAS (sin filtro); devuelve las entradas quitadas.
async function anticipoPedidoQuitar(orderId, filtro, quien) {
    const ref = db.doc('orders/' + orderId), refP = db.doc('ordersPago/' + orderId);
    const r = await db.runTransaction(async (tx) => {
        const [snap, sp] = await Promise.all([tx.get(ref), tx.get(refP)]); if (!snap.exists) throw new Error('El pedido ' + orderId + ' no existe');
        const o = snap.data(), p = sp.exists ? sp.data() : {};
        const todas = listaAnticipos(p, o);
        const sale = (a) => !filtro || (filtro.citrusAnticipoId && a.citrusAnticipoId === filtro.citrusAnticipoId) || (filtro.manualId && a.manualId === filtro.manualId);
        const quitadas = todas.filter(sale), lista = todas.filter((a) => !sale(a));
        const anticipo = anticipoDesdeLista(lista, { quitadoPor: quien || 'sistema', quitadoFecha: new Date().toISOString(), anterior: p.anticipo || o.anticipo || null });
        tx.set(refP, { anticipo, anticipos: lista, actualizado: FieldValue.serverTimestamp() }, { merge: true });
        return { anticipo, lista, quitadas, o };
    });
    await espejarAnticipoEnFab(orderId, r.o, r.anticipo, r.lista);
    return r;
}
// Punto único para las pantallas (solo admin): asignar un anticipo de Citrus pendiente a un pedido, marcar uno a mano, quitar, ignorar.
exports.anticipoPedido = onRequest({ cors: true, timeoutSeconds: 60 }, async (req, res) => {
    if (req.method !== 'POST') { res.status(405).json({ error: 'POST' }); return; }
    const admin = await callerAdmin(req);
    if (!admin) { res.status(403).json({ error: 'solo admin' }); return; }
    const b = req.body || {}; const accion = String(b.accion || '');
    const quienDoc = await db.doc('usuarios/' + admin).get(); const quien = (quienDoc.exists && quienDoc.data().nombre) || admin;
    try {
        if (accion === 'asignar') {   // anticipo de Citrus (anticiposCitrus/{registroId}) → pedido elegido en el Panel
            const reg = await db.doc('anticiposCitrus/' + String(b.registroId)).get();
            if (!reg.exists) throw new Error('No existe el registro del anticipo');
            const a = reg.data();
            if (!['pendiente', 'ignorado', 'historico'].includes(a.estado)) {   // Dylan 2026-10-20: «¿qué significa "ya está manual"?» → decir a qué obra, quién y cómo cambiarlo
                const cuando = a.asignadoFecha && a.asignadoFecha.toDate ? a.asignadoFecha.toDate().toLocaleString('es-DO', { timeZone: 'America/Santo_Domingo', dateStyle: 'short', timeStyle: 'short' }) : '';
                if (a.estado === 'manual' || a.estado === 'aplicado') throw new Error(`Ese anticipo YA está asignado a «${a.obra || a.orderId || '?'}»${a.asignadoPor ? ' por ' + a.asignadoPor : (a.regla ? ' (automático, regla ' + a.regla + ')' : '')}${cuando ? ' el ' + cuando : ''}. La tarjeta debería haber desaparecido: recarga el Panel. Para cambiarlo, quítalo desde el pedido (Historial o Cotizaciones → Anticipo → quitar) y vuelve a asignarlo.`);
                if (a.estado === 'anulado') throw new Error('Ese anticipo está ANULADO en Citrus; no se puede asignar.');
                throw new Error('Ese anticipo ya está ' + a.estado);
            }
            const mCot = String(a.descripcion || '').match(/cot[a-z]*\.?\s*#?\s*n?[oº]?\.?\s*(\d{2,})/i);
            // Un anticipo puede REPARTIRSE entre varios pedidos (Anny 2026-10-14: «los 300,000 corresponden a un avance sobre las ventanas Y
            // barandas»): `repartos: [{orderId, monto}]` cuya suma debe ser el monto del anticipo; sin repartos, todo a `orderId`.
            const total = r2(Number(a.monto) || 0);
            const repartos = (Array.isArray(b.repartos) && b.repartos.length) ? b.repartos.map((x) => ({ orderId: String(x.orderId || ''), monto: r2(Number(x.monto) || 0) })).filter((x) => x.orderId && x.monto > 0) : [{ orderId: String(b.orderId || ''), monto: total }];
            if (!repartos.length) throw new Error('Elige al menos un pedido');
            const suma = r2(repartos.reduce((t, x) => t + x.monto, 0));
            if (Math.abs(suma - total) > 1) throw new Error(`El reparto suma RD$ ${suma.toLocaleString('es-DO')} y el anticipo es RD$ ${total.toLocaleString('es-DO')}`);
            const resultado = [];
            for (const rp of repartos) {
                const o = (await db.doc('orders/' + rp.orderId).get()); if (!o.exists) throw new Error('El pedido ' + rp.orderId + ' no existe');
                const od = o.data(); const extra = {}; if (mCot) extra.citrusCotizacionNumero = Number(mCot[1]);
                if (a.clienteId && !od.clienteId) { extra.clienteId = a.clienteId; extra.clienteFacturacion = a.clienteFacturacion || a.cliente || ''; extra.clienteEnlace = 'anticipo-manual'; }
                if (a.clienteId && od.cliente) { try { await db.doc('clientes/' + a.clienteId).update({ alias: FieldValue.arrayUnion(od.cliente) }); } catch (_) { } }
                const nota = (a.descripcion || '') + (repartos.length > 1 ? ` (parte de RD$ ${total.toLocaleString('es-DO')} repartido en ${repartos.length} pedidos)` : '');
                const r = await anticipoPedidoAplicar(rp.orderId, { citrusAnticipoId: Number(a.citrusAnticipoId), monto: rp.monto, fecha: a.fecha || '', nota, regla: 'manual', por: quien, ...(repartos.length > 1 ? { montoTotalAnticipo: total } : {}) }, extra);
                resultado.push({ orderId: rp.orderId, obra: od.obra || '', monto: rp.monto, anticipo: r.anticipo });
            }
            await reg.ref.set({ estado: 'manual', orderId: repartos[0].orderId, orderIds: repartos.map((x) => x.orderId), repartos, obra: resultado.map((x) => x.obra).join(' + '), asignadoPor: quien, asignadoFecha: FieldValue.serverTimestamp() }, { merge: true });
            res.status(200).json({ ok: true, repartos: resultado }); return;
        }
        if (accion === 'marcar') {   // a mano, sin Citrus (Cotizaciones / Historial / Fábrica interna): anticipo o PAGO COMPLETO
            const tipo = b.tipo === 'completo' ? 'completo' : 'anticipo';
            const fecha = String(b.fecha || hoySantoDomingo().fecha), nota = String(b.nota || '').trim(), moneda = String(b.moneda || 'RD$');   // (auditoría 2026-11-12) fecha de RD, no UTC
            const formaPago = tipo === 'completo' ? String(b.formaPago || '').trim() : '', facturaCitrus = tipo === 'completo' ? String(b.facturaCitrus || '').trim() : '';
            // Una misma factura al contado puede cubrir VARIOS pedidos del mismo cliente (Niza: ventanas + shutters, fact. 290): `pedidos`
            // [{orderId, monto|null}] — monto null = «incluido en la factura» (se guarda 0 e `incluidoEnFactura`).
            const pedidos = (tipo === 'completo' && Array.isArray(b.pedidos) && b.pedidos.length)
                ? b.pedidos.map((x) => ({ orderId: String(x.orderId || ''), monto: (x.monto == null || x.monto === '') ? null : r2(Number(x.monto) || 0) })).filter((x) => x.orderId)
                : [{ orderId: String(b.orderId || ''), monto: r2(Number(b.monto) || 0) }];
            if (!pedidos.length || !pedidos[0].orderId) throw new Error('Falta el pedido');
            const grupo = pedidos.map((x) => x.orderId); const base = 'm' + Date.now();
            const resultado = [];
            for (const p of pedidos) {
                const entrada = { manualId: pedidos.length > 1 ? base + '_' + p.orderId.slice(0, 6) : base, manual: true, tipo, monto: p.monto == null ? 0 : p.monto, moneda, fecha, nota, por: quien };
                if (tipo === 'completo') Object.assign(entrada, { formaPago, facturaCitrus, incluidoEnFactura: p.monto == null, facturaPedidos: grupo });
                const r = await anticipoPedidoAplicar(p.orderId, entrada);
                resultado.push({ orderId: p.orderId, obra: r.o.obra || '', anticipo: r.anticipo });
            }
            res.status(200).json({ ok: true, anticipo: resultado[0].anticipo, pedidos: resultado }); return;
        }
        if (accion === 'quitar') {   // todas las entradas del pedido (o una): las de Citrus vuelven a 'pendiente' para reasignarlas
            const filtro = b.citrusAnticipoId ? { citrusAnticipoId: Number(b.citrusAnticipoId) } : (b.manualId ? { manualId: String(b.manualId) } : null);
            const r = await anticipoPedidoQuitar(String(b.orderId), filtro, quien);
            for (const q of r.quitadas) {
                if (!q.citrusAnticipoId) continue;
                await db.doc('anticiposCitrus/a' + q.citrusAnticipoId).set({ estado: 'pendiente', orderId: null, obra: '', motivo: `Quitado a mano por ${quien} de «${r.o.obra || b.orderId}»: elige a qué obra va`, quitadoPor: quien, quitadoFecha: FieldValue.serverTimestamp() }, { merge: true });
            }
            res.status(200).json({ ok: true, anticipo: r.anticipo, quitadas: r.quitadas.length }); return;
        }
        if (accion === 'ignorar') {
            await db.doc('anticiposCitrus/' + String(b.registroId)).set({ estado: 'ignorado', ignoradoPor: quien, ignoradoFecha: FieldValue.serverTimestamp() }, { merge: true });
            res.status(200).json({ ok: true }); return;
        }
        res.status(400).json({ error: 'acción desconocida' });
    } catch (e) { res.status(500).json({ error: String((e && e.message) || e) }); }
});

async function aplicarAnticiposCitrus(ctx, quien) {
    // Fuente: la entidad `anticipo` de Citrus (no el asiento del diario, cuya descripción es automática y trae el concepto vacío —
    // visto el 2026-10-08). Cada anticipo trae ClienteId (→ ficha por citrusId, sin depender del nombre), Monto, Fecha, Estatus y
    // `Descripcion` = el texto que escribe Anny («70% baranda salome», «primera parte 70% catherine marandat»).
    const HISTORICO_ANTES_DE = '2026-09-01';   // los anteriores son de obras ya cerradas: se registran como 'historico', sin tarjeta
    const res = { vistos: 0, aplicados: 0, pendientes: 0, anulados: 0, yaProcesados: 0, historicos: 0, sinFicha: 0 };
    const registros = await citrusLeerTodo(ctx, 'anticipo');
    if (!registros.length) return res;
    const [fichasSnap, pedidosSnap, cerradosSnap, regSnap, pagoSnap] = await Promise.all([
        db.collection('clientes').get(),
        db.collection('orders').where('status', 'in', ['solicitada', 'costeada', 'enviada_cliente', 'pendiente_fabrica', 'en_fabrica', 'parcialmente_listo', 'listo_para_cargar', 'parcialmente_instalado']).get(),
        db.collection('orders').where('status', '==', 'completado').get(),
        db.collection('anticiposCitrus').get(),
        db.collection('ordersPago').get()   // (2026-12-03) el pago ya no está en `orders`: se une aquí para `sinAnt` y «ya pagado completo»
    ]);
    const pagoDe = new Map(pagoSnap.docs.map((d) => [d.id, d.data()]));
    const conPago = (d) => { const o = { id: d.id, ...d.data() }; const p = pagoDe.get(d.id); if (p) { if (p.anticipo) o.anticipo = p.anticipo; if (Array.isArray(p.anticipos)) o.anticipos = p.anticipos; } return o; };
    // Pedidos cerrados recientes: solo como CONTEXTO en la tarjeta (nunca se aplican solos) — un anticipo suele llegar cuando la obra
    // ya está entregada o terminada, y Dylan necesita ver a qué obra corresponde aunque esté cerrada.
    const hace90 = new Date(Date.now() - 90 * 86400000);
    const cerrados = cerradosSnap.docs.map(conPago).filter((o) => { const t = o.fechaInstalado || o.fechaEntregado || o.fechaListoParaCargar || o.fechaCotizado || o.fechaCreacion; const dt = t && t.toDate ? t.toDate() : null; return dt && dt >= hace90; });
    const fichas = fichasSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const fichaPorCitrusId = new Map(); fichas.forEach((f) => { if (f.citrusId != null) fichaPorCitrusId.set(Number(f.citrusId), f); });
    const pedidos = pedidosSnap.docs.map(conPago).filter((o) => o.docType !== 'COMPRA_DIRECTA' && !(String(o.docType || '').indexOf('COT') === 0 && o.enviadaAFabrica));
    const comprasTodas = pedidosSnap.docs.map(conPago).filter((o) => o.docType === 'COMPRA_DIRECTA').concat(cerrados.filter((o) => o.docType === 'COMPRA_DIRECTA'));
    const registro = new Map(regSnap.docs.map((d) => [d.id, d.data()]));
    const nombresFicha = (f) => [f.nombre, f.nombreFacturacion, ...(Array.isArray(f.alias) ? f.alias : [])].map(normNombre).filter(Boolean);
    const fechaDe = (t) => (t && t.toDate) ? ymdSantoDomingo(t.toDate()) : '';   // (auditoría 2026-11-12) día de RD, no UTC (a las 8 pm ya era «mañana»)
    // Detalle de cada candidato para que la oficina pueda distinguir documentos con el mismo nombre de obra (Anny 2026-10-14):
    // tipo de documento y destino, fecha de creación y de cierre, nº de cotización Citrus si se conoce, y qué ítems lleva.
    const resumenItems = (o) => { const its = Array.isArray(o.items) ? o.items : []; const cont = {}; its.forEach((it) => { const k = (it.tipo || it.label || it.nombre || 'ítem') + (it.ancho && it.alto ? ' ' + it.ancho + '×' + it.alto : ''); cont[k] = (cont[k] || 0) + (Number(it.cantidad) || 1); }); const l = Object.entries(cont).map(([k, n]) => (n > 1 ? n + '× ' : '') + k); return l.length ? (its.length + ' ítem(s): ' + l.slice(0, 4).join(', ') + (l.length > 4 ? '…' : '')) : (o.totalItems ? o.totalItems + ' ítem(s)' : (o.descripcion ? String(o.descripcion).slice(0, 80) : '')); };
    const tipoDocDe = (o) => o.docType === 'COMPRA_DIRECTA' ? 'Compra directa' : (String(o.docType || '').indexOf('FAB') === 0 ? 'Fabricación ' + (o.destino === 'interno' ? 'interna' : 'ALUCUFEL') : 'Cotización' + (o.enviadaAFabrica ? ' (ya pasó a fábrica)' : ''));
    const candDe = (o, extra) => ({ orderId: o.id, cliente: o.cliente || '', obra: o.obra || '', status: o.status || '', docType: o.docType || '', tipoDoc: tipoDocDe(o), creado: fechaDe(o.fechaCotizado || o.fechaSolicitada || o.fechaCreacion || o.fecha), cerrado: fechaDe(o.fechaInstalado || o.fechaEntregado), cotNum: o.citrusCotizacionNumero || null, material: [o.material, o.color].filter(Boolean).join(' '), resumen: resumenItems(o), total: Number(o.totalCotizacion || o.precioTotal || 0) || null, anticipoActual: (o.anticipo && o.anticipo.recibido) ? Number(o.anticipo.monto) || 0 : 0, pagadoCompleto: !!(o.anticipo && o.anticipo.recibido && o.anticipo.tipo === 'completo'), facturaCitrus: (o.anticipo && o.anticipo.facturaCitrus) || null, ...extra });
    for (const x of registros) {
        res.vistos++;
        const id = 'a' + String(x.Id); const prev = registro.get(id);
        const monto = r2(Number(x.Monto) || 0); const fecha = limpio(x.Fecha).slice(0, 10); const desc = limpio(x.Descripcion) || limpio(x.Concepto);
        const anulado = /cancel|anul/i.test(String(x.Estatus || ''));
        const ficha = fichaPorCitrusId.get(Number(x.ClienteId)) || null;
        const base = { citrusAnticipoId: Number(x.Id), citrusClienteId: Number(x.ClienteId) || null, cliente: ficha ? (ficha.nombre || '') : '', clienteFacturacion: ficha ? (ficha.nombreFacturacion || '') : '', clienteId: ficha ? ficha.id : null, monto, fecha, descripcion: desc, estatusCitrus: String(x.Estatus || ''), creado: FieldValue.serverTimestamp(), por: quien };
        if (anulado) {
            // B2(d): se quita SOLO esa entrada del pedido (aunque no sea la última) y el total se recalcula; vale para aplicado y manual.
            if (prev && ['aplicado', 'manual'].includes(prev.estado) && (prev.orderId || (prev.orderIds || []).length)) {
                for (const oid of [...new Set([prev.orderId, ...(Array.isArray(prev.orderIds) ? prev.orderIds : [])].filter(Boolean))]) {
                    try { await anticipoPedidoQuitar(oid, { citrusAnticipoId: Number(x.Id) }, 'Citrus (anulado)'); } catch (e) { console.error('anticipo anulado', id, oid, e.message); }
                }
                res.anulados++;
            }
            if (!prev || prev.estado !== 'anulado') await db.doc('anticiposCitrus/' + id).set({ ...base, estado: 'anulado', anuladoFecha: FieldValue.serverTimestamp() }, { merge: true });
            continue;
        }
        if (prev && ['aplicado', 'ignorado', 'manual', 'historico'].includes(prev.estado)) { res.yaProcesados++; continue; }
        const reeval = !!(prev && prev.estado === 'pendiente');   // B4: un pendiente se vuelve a evaluar (el pedido puede haber entrado después)
        if (reeval) { delete base.creado; base.reevaluado = FieldValue.serverTimestamp(); }
        if (fecha && fecha < HISTORICO_ANTES_DE) { await db.doc('anticiposCitrus/' + id).set({ ...base, estado: 'historico', motivo: 'anterior al arranque del enganche automático' }); res.historicos++; continue; }
        if (!ficha) { await db.doc('anticiposCitrus/' + id).set({ ...base, estado: 'pendiente', motivo: `El cliente de Citrus (id ${x.ClienteId}) no cruza con ninguna ficha del Panel: importa clientes de Citrus o enlaza la ficha`, candidatos: [] }); res.pendientes++; res.sinFicha++; continue; }
        const nombres = nombresFicha(ficha); const nombresCrudos = [ficha.nombre, ficha.nombreFacturacion, ...(ficha.alias || [])].filter(Boolean);
        let cands = pedidos.filter((o) => o.clienteId === ficha.id || nombres.includes(normNombre(o.cliente)));
        let aproximado = false;
        if (!cands.length) {   // ficha de otro cliente de Citrus: no; ficha del Panel sin Citrus (p. ej. «Nolwenn y Lionel» vs «ALTEA SRL»): sí
            const fichaDe = (o) => o.clienteId ? fichas.find((f) => f.id === o.clienteId) : null;
            cands = pedidos.filter((o) => { const f = fichaDe(o); return (!f || f.citrusId == null) && pedidoAproximaFicha(o, nombresCrudos); }); aproximado = cands.length > 0;
        }
        // La cotización cede ante su pedido de fábrica: por cotizacionOrigenId o, si el FAB salió directo del cuaderno, por misma obra.
        const origenes = new Set(cands.map((o) => o.cotizacionOrigenId).filter(Boolean));
        const fabs = cands.filter((o) => String(o.docType || '').indexOf('FAB') === 0);
        cands = cands.filter((o) => !origenes.has(o.id) && !(String(o.docType || '').indexOf('COT') === 0 && fabs.some((f) => mismaObra(f.cliente, f.obra, o.cliente, o.obra))));
        const mCot = desc.match(/cot\.?\s*#?\s*n?[oº]?\.?\s*(\d{2,})/i); const numCot = mCot ? Number(mCot[1]) : null;
        const mPct = desc.match(/(\d{1,3})\s*%/); const pct = mPct ? Number(mPct[1]) : null;
        let elegido = null, regla = '';
        const porCot = numCot ? cands.filter((o) => Number(o.citrusCotizacionNumero) === numCot) : [];
        const porObra = cands.filter((o) => obraCoincideTexto(o.obra, desc));
        if (porCot.length === 1) { elegido = porCot[0]; regla = 'cotizacion'; }
        else if (porObra.length === 1) { elegido = porObra[0]; regla = 'obra'; }
        else if (!aproximado && cands.length >= 1) {
            // B3: «único» solo entre pedidos SIN anticipo y que ya existían cuando se pagó (hasta 7 días después): un anticipo de un
            // proyecto nuevo que aún no está en el Panel no cae en la obra abierta de ese cliente.
            const limite = fecha ? new Date(new Date(fecha + 'T00:00:00').getTime() + 7 * 86400000) : null;
            const sinAnt = cands.filter((o) => !(o.anticipo && o.anticipo.recibido) && (!limite || !(o.fechaCotizado || o.fechaSolicitada || o.fechaCreacion) || ((o.fechaCotizado || o.fechaSolicitada || o.fechaCreacion).toDate ? (o.fechaCotizado || o.fechaSolicitada || o.fechaCreacion).toDate() : new Date(0)) <= limite));
            if (sinAnt.length === 1) { elegido = sinAnt[0]; regla = 'unico'; }
        }
        if (!elegido && !aproximado && pct && cands.length > 1) {
            const okMonto = cands.filter((o) => { const t = Number(o.totalCotizacion || o.precioTotal || 0); return t > 0 && Math.abs(t * pct / 100 - monto) <= t * 0.02; });
            if (okMonto.length === 1) { elegido = okMonto[0]; regla = 'monto'; }
        }
        let pagadoCompleto = null;
        if (elegido && elegido.anticipo && elegido.anticipo.recibido && elegido.anticipo.tipo === 'completo') { pagadoCompleto = elegido; elegido = null; }   // Dylan 2026-10-27: queda pendiente para revisión, no se pisa
        let candidatos = cands.map((o) => candDe(o, { fechaPedido: fechaDe(o.fechaCotizado || o.fechaSolicitada || o.fechaCreacion), aproximado }));
        if (!cands.length) {   // contexto: obras cerradas en los últimos 90 días de ese cliente (exactas o aproximadas)
            const cerr = cerrados.filter((o) => o.clienteId === ficha.id || nombres.includes(normNombre(o.cliente)) || pedidoAproximaFicha(o, nombresCrudos));
            candidatos = cerr.filter((o) => o.docType !== 'COMPRA_DIRECTA').map((o) => candDe(o, { fechaPedido: fechaDe(o.fechaInstalado || o.fechaEntregado || o.fechaCotizado || o.fechaCreacion), aproximado: !(o.clienteId === ficha.id || nombres.includes(normNombre(o.cliente))), cerradoSi: true }));   // sin compras directas: un anticipo del cliente nunca va a una compra a proveedor
        }
        // Compras directas del cliente (abiertas, o cerradas en los últimos 90 días) también se ofrecen como candidatas — NUNCA se
        // aplican solas (Dylan 2026-10-20: Dinorah pagó 124,000 de la cotización 546 hecha en Citrus; en el Panel solo tiene 2
        // compras directas y no había dónde asignarlo).
        const esDeFicha = (o) => o.clienteId === ficha.id || nombres.includes(normNombre(o.cliente)) || pedidoAproximaFicha(o, nombresCrudos);
        const compras = comprasTodas.filter((o) => esDeFicha(o) && !candidatos.some((c) => c.orderId === o.id));
        candidatos = candidatos.concat(compras.map((o) => candDe(o, { fechaPedido: fechaDe(o.fechaEntregado || o.fechaListoParaCargar || o.fechaCompra), aproximado: !(o.clienteId === ficha.id || nombres.includes(normNombre(o.cliente))), compra: true })));
        if (elegido) {
            // Varios anticipos por obra son normales («primera parte 70 %», «segunda parte»): se acumulan en `anticipos[]` y
            // `anticipo` (lo que leen las pantallas y el Coordinador) lleva el TOTAL recibido. B2(b): la escritura es una transacción
            // sobre el pedido real y la copia en memoria se actualiza, así dos anticipos al mismo pedido en la misma corrida se suman.
            const cambios = {}; if (numCot) cambios.citrusCotizacionNumero = numCot;
            // El pedido queda enganchado a la ficha (y el nombre del pedido como alias si cruzó por aproximación o por nombre distinto).
            if (!elegido.clienteId) { cambios.clienteId = ficha.id; cambios.clienteFacturacion = ficha.nombreFacturacion || ficha.nombre || ''; cambios.clienteEnlace = aproximado ? 'anticipo-aproximado' : 'anticipo'; elegido.clienteId = ficha.id; }
            if (elegido.cliente && !nombres.includes(normNombre(elegido.cliente))) await db.doc('clientes/' + ficha.id).update({ alias: FieldValue.arrayUnion(elegido.cliente) });
            const r = await anticipoPedidoAplicar(elegido.id, { citrusAnticipoId: Number(x.Id), monto, fecha, nota: desc, regla }, cambios);
            elegido.anticipo = r.anticipo; elegido.anticipos = r.lista;
            await db.doc('anticiposCitrus/' + id).set({ ...base, estado: 'aplicado', orderId: elegido.id, obra: elegido.obra || '', regla, candidatos, aplicadoFecha: FieldValue.serverTimestamp() }, { merge: true });
            res.aplicados++;
        } else {
            await db.doc('anticiposCitrus/' + id).set({ ...base, estado: 'pendiente', motivo: pagadoCompleto ? `El pedido «${pagadoCompleto.obra || pagadoCompleto.id}» ya está marcado PAGO COMPLETO${pagadoCompleto.anticipo.facturaCitrus ? ' (fact. ' + pagadoCompleto.anticipo.facturaCitrus + ')' : ''}: revisa si este anticipo de Citrus es otro pago o un duplicado` : cands.length ? (aproximado ? `El nombre del pedido no coincide exactamente con la ficha de Citrus (${cands.length} posible${cands.length > 1 ? 's' : ''}): confirma a cuál va` : `Varias obras abiertas (${cands.length}) y la descripción no permite elegir`) : (candidatos.length ? 'El cliente no tiene pedidos abiertos; puede ser de una obra ya cerrada (abajo) o de un pedido que aún no está en el Panel' : 'El cliente no tiene pedidos abiertos ni cerrados recientes en el Panel (¿aún no se envió el pedido o la cotización?)'), candidatos }, { merge: true });
            res.pendientes++;
        }
    }
    return res;
}
async function sincronizarCitrus(motivo) {
    const ctx = citrusCtx({ body: {} }, true);
    const { fecha } = hoySantoDomingo();   // devuelve { fecha, domingo }
    const inicio = Date.now();
    const registro = { fecha, motivo, entorno: ctx.entorno, iniciado: new Date().toISOString(), resultados: {} };
    if (ctx.entorno !== 'prod') {
        registro.omitida = 'entorno de pruebas';
    } else {
        for (const entidad of SYNC_ENTIDADES) {
            try {
                const r = await importarDeCitrus({ entidad, aplicar: true, desde: '', incluirProformas: true, ctx, quien: motivo });
                registro.resultados[entidad] = { enCitrus: r.enCitrus, crear: r.crear, actualizar: r.actualizar, sinCambios: r.sinCambios, escritos: r.escritos || 0 };
            } catch (e) {
                registro.resultados[entidad] = { error: String((e && e.message) || e) };
                console.error('sincronizarCitrus', entidad, e);
            }
        }
    }
    if (ctx.entorno === 'prod') {
        try { registro.resultados['resumen-clientes'] = await resumenClientesCitrus(ctx, motivo); }
        catch (e) { registro.resultados['resumen-clientes'] = { error: String((e && e.message) || e) }; console.error('resumenClientesCitrus', e); }
        try { registro.resultados['anticipos'] = await aplicarAnticiposCitrus(ctx, motivo); }
        catch (e) { registro.resultados['anticipos'] = { error: String((e && e.message) || e) }; console.error('aplicarAnticiposCitrus', e); }
        try { registro.resultados['tablero'] = await tableroErp(ctx, motivo); }
        catch (e) { registro.resultados['tablero'] = { error: String((e && e.message) || e) }; console.error('tableroErp', e); }
    }
    registro.duracionSeg = Math.round((Date.now() - inicio) / 1000);
    registro.terminado = new Date().toISOString();
    await db.collection('citrusSync').doc(fecha).set(registro, { merge: true });
    await db.collection('citrusSync').doc('ultimo').set(registro);
    return registro;
}
exports.citrusSincronizarDiario = onSchedule({ schedule: '30 6,12,17 * * *', timeZone: 'America/Santo_Domingo', secrets: [citrusToken, citrusTokenProd], timeoutSeconds: 540, memory: '512MiB' }, async () => {
    await sincronizarCitrus('programada');
});
// Mismo proceso a pedido desde la pantalla (solo admin), para no esperar a la mañana siguiente.
exports.citrusSincronizarAhora = onRequest({ secrets: [citrusToken, citrusTokenProd], cors: true, timeoutSeconds: 540, memory: '512MiB' }, async (req, res) => {
    if (req.method !== 'POST') { res.status(405).json({ error: 'POST' }); return; }
    const admin = await callerAdmin(req);
    if (!admin) { res.status(403).json({ error: 'solo admin' }); return; }
    try { res.status(200).json(await sincronizarCitrus('manual · ' + admin)); }
    catch (e) { res.status(500).json({ error: String((e && e.message) || e) }); }
});

// --- Precios de combustible (MICM) ---------------------------------------------------------------
// El MICM fija los precios de combustibles cada semana (rigen de sábado a viernes). Esta función
// los lee de una página pública que los publica en texto plano y los guarda en
// config/preciosCombustible, que la calculadora de transporte (cuaderno index.html + ops/
// calculador-obra.html) lee EN VIVO para el "precio del galón" (campo protegido con candado).
// Corre a diario por la mañana (idempotente, merge) para atrapar el cambio semanal al día siguiente.
const COMBUSTIBLES_MICM = ['Gasolina Premium', 'Gasolina Regular', 'Gasoil Óptimo', 'Gasoil Regular', 'GLP', 'Gas Natural'];
async function scrapePreciosCombustible() {
    const url = 'https://www.conectate.com.do/articulo/precio-combustible-republica-dominicana/';
    const resp = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (ARTAL-bot; precios combustible)' } });
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    const html = await resp.text();
    // Quita etiquetas y entidades → texto plano para buscar "<combustible> ... RD$<precio>".
    const texto = html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/&#?\w+;/g, ' ').replace(/\s+/g, ' ');
    const precios = {};
    for (const fuel of COMBUSTIBLES_MICM) {
        // "Gasoil Óptimo" puede venir con o sin acento en la Ó.
        const pat = fuel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace('Óptimo', '[ÓO]ptimo');
        const re = new RegExp(pat + '[^0-9]{0,40}RD\\$\\s*([0-9]+(?:[.,][0-9]+)?)', 'i');
        const m = texto.match(re);
        if (m) {
            const n = parseFloat(m[1].replace(/,/g, ''));
            if (n > 20 && n < 1000) precios[fuel] = n;   // rango sano: descarta cifras que no son precio de galón
        }
    }
    const sm = texto.match(/[Pp]ara la semana del[^.]{0,70}/);
    const semana = sm ? sm[0].trim().replace(/\s+/g, ' ') : '';
    return { precios, semana };
}
async function guardarPreciosCombustible() {
    const { precios, semana } = await scrapePreciosCombustible();
    // Si la página cambió de formato y se parsearon menos de 3, NO se sobrescribe (se conserva lo último bueno).
    if (Object.keys(precios).length < 3) {
        console.warn('Precios de combustible: solo se parsearon', Object.keys(precios).length, '— no se sobrescribe.');
        return { ok: false, parseadas: Object.keys(precios).length, precios };
    }
    await db.collection('config').doc('preciosCombustible').set({
        precios, semana, fuente: 'conectate.com.do / MICM', actualizado: new Date().toISOString()
    }, { merge: true });
    return { ok: true, precios, semana };
}
exports.actualizarPreciosCombustible = onSchedule({ schedule: '0 8 * * *', timeZone: 'America/Santo_Domingo' }, async () => {
    try { const r = await guardarPreciosCombustible(); console.log('actualizarPreciosCombustible:', JSON.stringify(r)); }
    catch (e) { console.error('actualizarPreciosCombustible falló:', e); }
});
// Disparo manual (para probar o forzar): abrir la URL de esta función en el navegador.
exports.actualizarPreciosCombustibleAhora = onRequest({ cors: true }, async (req, res) => {
    if (!(await callerAdmin(req))) { res.status(403).json({ error: 'solo admin' }); return; }   // escribe config/ (auditoría 2026-09-28)
    try { const r = await guardarPreciosCombustible(); res.json(r); }
    catch (e) { console.error('actualizarPreciosCombustibleAhora', e); res.status(500).json({ ok: false, error: String((e && e.message) || e) }); }
});

// ---------- Academia: convertir conocimiento en clase real (asistente de redacción) ----------
// Toma notas en bruto / dictado del instructor y las transforma en una LECCIÓN estructurada y
// clara, o propone el ESQUEMA de un curso a partir de un tema. Misma clave secreta que el bot.
// El contenido de las lecciones se muestra como texto plano (pre-wrap), así que se pide salida en
// texto plano con encabezados en MAYÚSCULAS y viñetas "•"/pasos numerados (NADA de markdown).
// Modelo económico y disponible (Haiku 4.5); para más pulido se puede subir a claude-sonnet-4-6 en
// la línea `model`. El instructor SIEMPRE revisa y edita antes de publicar.
const SISTEMA_ACADEMIA = `Eres un diseñador instruccional experto y formador veterano de ARTAL Dominicana, empresa de República Dominicana de aluminio y vidrio (ventanas, puertas, correderas, galandajes, mamparas, barandas, duchas, shutters). Ayudas a convertir el conocimiento en bruto de un técnico experto en CLASES claras para capacitar a integrantes nuevos del equipo (instaladores, ayudantes).

Escribe en español neutro y trata al lector de "tú". Sé práctico y concreto, con el tono de un maestro de taller que enseña a un aprendiz: directo, cercano y seguro. Usa lo que sabes de instalación de aluminio y vidrio para completar y ordenar lo que falte, pero NO inventes datos específicos de ARTAL (medidas exactas, precios, nombres de proveedores, códigos) que no estén en las notas; si algo es un dato que el instructor debe rellenar, ponlo entre corchetes como [completar: ...].

FORMATO DE SALIDA: SOLO texto plano. NADA de markdown (nada de **, ##, ni guiones de lista). Para estructurar usa:
- Encabezados de sección en MAYÚSCULAS en su propia línea (ej. OBJETIVO, HERRAMIENTAS Y MATERIALES, PASO A PASO, ERRORES COMUNES, CONSEJOS DEL EXPERTO, PUNTOS CLAVE).
- Pasos como lista numerada "1. ", "2. "…
- Viñetas con "• " al inicio de la línea.
- Líneas en blanco entre secciones.`;

async function llamarClaudeAcademia(system, userText, maxTokens) {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': anthropicKey.value(), 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model: 'claude-sonnet-4-6', max_tokens: maxTokens || 1500, system, messages: [{ role: 'user', content: userText }] })
    });
    if (!r.ok) { const d = await r.text(); console.error('Academia IA', r.status, d); throw new Error('ia'); }
    const data = await r.json();
    return (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
}

exports.academiaRedactar = onRequest({ secrets: [anthropicKey], cors: true }, async (req, res) => {
    if (req.method !== 'POST') { res.status(405).json({ error: 'metodo' }); return; }
    // Cuesta dinero por llamada: solo capacitadores/admin con sesión (auditoría 2026-09-28).
    if (!(await callerConRol(req, ['capacitador']))) { res.status(403).json({ error: 'no-autorizado' }); return; }
    try {
        const modo = (req.body && req.body.modo) || 'leccion';
        const titulo = String((req.body && req.body.titulo) || '').slice(0, 200);
        const notas = String((req.body && req.body.notas) || '').slice(0, 8000).trim();
        const curso = String((req.body && req.body.curso) || '').slice(0, 200);
        if (!notas) { res.status(400).json({ error: 'notas' }); return; }

        if (modo === 'esquema') {
            // Devuelve un esquema de curso: JSON con lista de lecciones sugeridas.
            const sys = SISTEMA_ACADEMIA + `\n\nAHORA: propón el ESQUEMA de un curso de capacitación. Devuelve SOLO un JSON válido con esta forma: {"descripcion":"1 frase de qué trata el curso","lecciones":[{"titulo":"...","resumen":"1 frase de qué se aprende"}]}. Entre 4 y 10 lecciones, en orden lógico de aprendizaje (de lo básico a lo avanzado). Sin texto fuera del JSON.`;
            const out = await llamarClaudeAcademia(sys, `Tema/curso: ${curso || titulo}\n\nNotas o ideas del instructor:\n${notas}`, 1200);
            let json = null;
            try { const m = out.match(/\{[\s\S]*\}/); json = m ? JSON.parse(m[0]) : null; } catch (_) { json = null; }
            if (!json || !Array.isArray(json.lecciones)) { res.status(502).json({ error: 'formato' }); return; }
            res.json({ esquema: json });
            return;
        }

        // modo 'leccion' (por defecto): notas -> lección estructurada. También sugiere un título.
        const sys = SISTEMA_ACADEMIA + `\n\nAHORA: convierte las notas en una LECCIÓN completa y bien organizada, lista para enseñar. Empieza la respuesta con una sola línea "TITULO: <un título claro y corto>" y luego, tras una línea en blanco, el cuerpo de la lección con las secciones que apliquen. No repitas el título dentro del cuerpo.`;
        const ctx = (curso ? `Curso: ${curso}\n` : '') + (titulo ? `Título tentativo de la lección: ${titulo}\n` : '');
        const out = await llamarClaudeAcademia(sys, `${ctx}\nNotas / conocimiento en bruto del instructor:\n${notas}`, 1800);
        let tituloSug = '', cuerpo = out;
        const mt = out.match(/^\s*TITULO:\s*(.+)\s*(\n|$)/i);
        if (mt) { tituloSug = mt[1].trim(); cuerpo = out.slice(mt[0].length).trim(); }
        res.json({ titulo: tituloSug, contenido: cuerpo });
    } catch (e) {
        console.error('academiaRedactar', e);
        res.status(500).json({ error: 'server' });
    }
});

// ===================== Tasa de cambio USD → RD$ (Banco Central, diaria) =====================
// Fuente automática: "Tasas de Cambio del dólar de Referencia del Mercado Spot" del BCRD (xlsx público,
// hoja 'Diaria': Año/Mes/Día/Compra/Venta; el Banco Popular no publica su tasa en formato legible —
// su web está detrás de un bloqueo anti-robots). Se guarda en `tasas/USD`:
//   { hoy:{fecha,compra,venta}, porFecha:{ 'YYYY-MM-DD': {compra, venta} } (últimos ~120 días), fuente, actualizado,
//     popular:{ fecha, venta, quien } (tasa del Popular escrita a mano desde Gastos fijos, opcional) }
// Los gastos fijos en USD se registran cada mes en RD$ con la tasa de su fecha de pago (Popular si se anotó
// para ese día, si no la de referencia del BCRD). Corre a las 7:00 am RD y a pedido (`tasaCambioAhora`).
const BCRD_XLSX = 'https://cdn.bancentral.gov.do/documents/estadisticas/mercado-cambiario/documents/TASA_DOLAR_REFERENCIA_MC.xlsx';
const MESES_BCRD = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, oct: 10, nov: 11, dic: 12 };
async function actualizarTasaCambio(motivo) {
    const XLSX = require('xlsx');
    const r = await fetch(BCRD_XLSX, { headers: { 'User-Agent': 'Mozilla/5.0 (ARTAL Panel)' } });
    if (!r.ok) throw new Error(`BCRD ${r.status}`);
    const buf = Buffer.from(await r.arrayBuffer());
    const wb = XLSX.read(buf, { type: 'buffer' });
    const sh = wb.Sheets['Diaria'] || wb.Sheets[wb.SheetNames[0]];
    const filas = XLSX.utils.sheet_to_json(sh, { header: 1, raw: true });
    const porFecha = {}; let ultima = null;
    for (const f of filas) {
        const y = Number(f[0]), m = MESES_BCRD[String(f[1] || '').toLowerCase().slice(0, 3)], d = Number(f[2]);
        const compra = Number(f[3]), venta = Number(f[4]);
        if (!y || !m || !d || !(venta > 0)) continue;
        const fecha = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        porFecha[fecha] = { compra: Math.round(compra * 10000) / 10000, venta: Math.round(venta * 10000) / 10000 };
        if (!ultima || fecha > ultima) ultima = fecha;
    }
    if (!ultima) throw new Error('No se encontraron filas de tasa en el archivo del BCRD');
    const fechas = Object.keys(porFecha).sort(); const recientes = {};
    fechas.slice(-120).forEach(k => { recientes[k] = porFecha[k]; });
    const doc = { hoy: { fecha: ultima, ...porFecha[ultima] }, porFecha: recientes, fuente: 'Banco Central RD · dólar de referencia del mercado spot', actualizado: new Date().toISOString(), motivo: String(motivo || '') };
    await db.collection('tasas').doc('USD').set(doc, { merge: true });
    console.log('tasaCambio', motivo, ultima, porFecha[ultima]);
    return doc.hoy;
}
exports.tasaCambioDiaria = onSchedule({ schedule: '0 7 * * *', timeZone: 'America/Santo_Domingo', timeoutSeconds: 120, memory: '512MiB' }, async () => {
    try { await actualizarTasaCambio('programada'); } catch (e) { console.error('tasaCambioDiaria', e); }
});
exports.tasaCambioAhora = onRequest({ cors: true, timeoutSeconds: 120, memory: '512MiB' }, async (req, res) => {
    if (req.method !== 'POST') { res.status(405).json({ error: 'POST' }); return; }
    const quien = await callerConRol(req, ['contable']);
    if (!quien) { res.status(403).json({ error: 'solo admin o contable' }); return; }
    const pop = req.body && req.body.popular;
    if (pop && fechaOk(pop.fecha) && Number(pop.venta) > 30 && Number(pop.venta) < 200) {
        // Tasa del Banco Popular anotada a mano (no se puede leer de su web): manda sobre la del BCRD ese día.
        await db.collection('tasas').doc('USD').set({ popular: { fecha: pop.fecha, venta: Math.round(Number(pop.venta) * 100) / 100, quien, anotado: new Date().toISOString() } }, { merge: true });
        res.status(200).json({ ok: true, popular: pop }); return;
    }
    try { res.status(200).json(await actualizarTasaCambio('manual · ' + quien)); }
    catch (e) { res.status(502).json({ error: String((e && e.message) || e) }); }
});

// ============================================================================================
// GASTOS FIJOS DE PAGO AUTOMÁTICO (contaRecurrentes.pago === 'automatico'): el banco los debita
// solo, así que el Panel los registra solo en Ingresos y Gastos el día de pago (7:30 am, después
// de que tasaCambioDiaria trajo la tasa del día). Misma lógica que "Registrar este mes" en
// ops/contabilidad-recurrentes.html (US$ → RD$ con la tasa de la fecha de pago). 2026-09-22.
// ============================================================================================
function tasaParaFecha(tasas, fecha) {
    if (!tasas) return null;
    const n = (x) => Number(x) || 0;
    if (tasas.popular && tasas.popular.fecha === fecha && n(tasas.popular.venta) > 0) return { venta: n(tasas.popular.venta), fuente: 'Banco Popular (anotada)', fecha };
    const pf = tasas.porFecha || {}; const claves = Object.keys(pf).filter((k) => k <= fecha).sort();
    const k = claves.length ? claves[claves.length - 1] : (tasas.hoy && tasas.hoy.fecha);
    const v = k ? (pf[k] || (tasas.hoy && tasas.hoy.fecha === k ? tasas.hoy : null)) : null;
    return v && n(v.venta) > 0 ? { venta: n(v.venta), fuente: 'Banco Central (referencia)', fecha: k } : null;
}
async function registrarGastosFijosAutomaticos() {
    const { fecha } = hoySantoDomingo();
    const mes = fecha.slice(0, 7), diaHoy = Number(fecha.slice(8, 10));
    const snap = await db.collection('contaRecurrentes').get();
    let tasas = null, hechos = [];
    for (const d of snap.docs) {
        const r = d.data();
        if (r.pago !== 'automatico' || r.activo === false || r.ultimoRegistro === mes) continue;
        const dia = Math.min(28, Math.max(1, Number(r.dia) || 1));
        if (diaHoy < dia) continue;
        const fechaPago = mes + '-' + String(dia).padStart(2, '0');
        const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;
        let monto = r2(r.monto), itbis = r2(r.itbis), extra = {}, notaTasa = '';
        if (r.moneda === 'USD') {
            if (!tasas) tasas = (await db.doc('tasas/USD').get()).data() || null;
            const t = tasaParaFecha(tasas, fechaPago);
            if (!t) { console.warn('gastosFijosAutomaticos: sin tasa para', r.concepto); continue; }
            monto = r2(monto * t.venta); itbis = r2(itbis * t.venta);
            extra = { moneda: 'USD', montoMoneda: r2(r.monto), itbisMoneda: r2(r.itbis), tasa: t.venta, tasaFuente: t.fuente, tasaFecha: t.fecha };
            notaTasa = ` · US$ ${r2(r.monto).toFixed(2)} × ${t.venta.toFixed(2)} (${t.fuente}, ${t.fecha.split('-').reverse().join('/')})`;
        }
        await db.collection('contaMovimientos').add({
            tipo: 'gasto', fecha: fechaPago, concepto: r.concepto || '', categoria: r.categoria || '',
            monto, itbis, metodo: r.metodo || 'Transferencia', ...extra,
            cuentaBancoId: r.cuentaBancoId || '', cuentaBancoNombre: r.cuentaBancoNombre || '',
            centroCosto: '', tercero: r.tercero || '', rnc: '', ncf: '',
            notas: 'Gasto fijo recurrente · pago automático (registrado solo por el sistema)' + notaTasa,
            recurrenteId: d.id, registradoAuto: true,
            creadoPor: 'Sistema (pago automático)', fechaCreacion: FieldValue.serverTimestamp()
        });
        await d.ref.update({ ultimoRegistro: mes, ultimoRegistroAuto: fecha });
        hechos.push(r.concepto);
    }
    if (hechos.length) console.log('gastosFijosAutomaticos', fecha, hechos);
    return hechos;
}
exports.gastosFijosAutomaticos = onSchedule({ schedule: '30 7 * * *', timeZone: 'America/Santo_Domingo', timeoutSeconds: 120 }, async () => {
    try { await registrarGastosFijosAutomaticos(); } catch (e) { console.error('gastosFijosAutomaticos', e); }
});

// ============================================================================================
// INFORME DE COSTO DE OBRA al completar un trabajo de instalación (2026-09-22, pedido del usuario:
// "cuando una obra se marque como terminada… un correo en mensajería interna con el costo de
// realización de la instalación, y que aparezca en Historial → carpeta por obra").
// Fuente: partesDiarios (horas × costo/hora, extras al factor) + viajes (Transportes: costo del
// camión repartido entre las obras que salieron en el mismo viaje). Cada trabajo completado genera
// SU informe con lo registrado desde el informe anterior de esa misma obra (o desde siempre si es
// el primero) y muestra el acumulado; gerencia suma al final si hubo varios trabajos.
// ============================================================================================
const normTxtObra = (s) => String(s || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ');
const obraKeyDe = (cliente, obra) => normTxtObra(cliente) + '|' + normTxtObra(obra);
// ¿Son la misma obra aunque el nombre difiera? (caso real: el trabajo se llamaba "Villa 11 barandas" y los partes
// "ALTEA VILLA 11 barandas" / "ALTEA VILLA 11 ventanas" → el informe salía en 0). Mismo cliente y, además:
// nombre igual, o uno es prefijo del otro (regla de Historial), o comparten ≥ 2 palabras significativas y, si los
// dos traen un número (Villa 11 / Villa 12), el mismo número.
const STOP_OBRA = new Set(['y', 'de', 'del', 'la', 'el', 'los', 'las', 'en', 'a', 'al', 'con', '—', '-', '–', 'obra', 'proyecto']);
const palabrasObra = (o) => normTxtObra(o).split(/[^a-z0-9]+/).filter((w) => w && !STOP_OBRA.has(w));
function mismaObra(cliA, obraA, cliB, obraB) {
    if (normTxtObra(cliA) !== normTxtObra(cliB)) return false;
    return mismaObraNombre(obraA, obraB);
}
// Cliente «aproximado» (Dylan 2026-11-11, medición de «FRANYER PEÑA CRUZ» que el cuaderno llamó «Franyer»): nombres iguales, o uno es
// el principio del otro palabra a palabra, o comparten la primera palabra (≥ 4 letras, no un artículo). SOLO para proponer un enlace
// que una persona confirma («¿Es la cotización de estas medidas?»), nunca para mismaObra, que cierra cosas sola.
function mismoClienteAprox(a, b) {
    const pa = normTxtObra(a).split(/[^a-z0-9]+/).filter(Boolean), pb = normTxtObra(b).split(/[^a-z0-9]+/).filter(Boolean);
    if (!pa.length || !pb.length) return false;
    if (pa.join(' ') === pb.join(' ')) return true;
    const [c, l] = pa.length <= pb.length ? [pa, pb] : [pb, pa];
    if (c.every((w, i) => l[i] === w)) return true;
    return pa[0] === pb[0] && pa[0].length >= 4 && !['casa', 'villa', 'sr', 'sra', 'senor', 'senora', 'cliente', 'proyecto'].includes(pa[0]);
}
function mismaObraNombre(obraA, obraB) {
    const a = palabrasObra(obraA), b = palabrasObra(obraB);
    if (!a.length || !b.length) return a.join(' ') === b.join(' ');
    if (a.join(' ') === b.join(' ')) return true;
    const [c, l] = a.length <= b.length ? [a, b] : [b, a];
    if (c.every((w, i) => l[i] === w)) return true;                       // prefijo
    const na = a.filter((w) => /^\d+$/.test(w)), nb = b.filter((w) => /^\d+$/.test(w));
    if (na.length && nb.length && !na.some((n) => nb.includes(n))) return false;   // Villa 11 ≠ Villa 12
    const comunes = a.filter((w) => b.includes(w));
    return new Set(comunes).size >= 2;
}
const fmtMiles = (n) => Math.round(Number(n) || 0).toLocaleString('es-DO');
const fmtRD = (n) => 'RD$ ' + (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('es-DO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtF = (iso) => String(iso || '').slice(0, 10).split('-').reverse().join('/');

// Nº de proyecto PRY-AAAA-NNN de un pedido (espejo de idProyectoDe en ops/proyecto-id.js; 2026-11-03).
function idProyectoSrv(o) {
    const a = String((o && o.idProyecto) || '').trim().toUpperCase();
    if (a) return a;
    return String((((o && o.appJSON) || {}).header || {}).idProveedor || '').trim().toUpperCase();
}
// MOTOR ÚNICO del costo (Dylan 2026-12-27): el mismo archivo que usa la pantalla Costo de obras (ops/costo-obras.js),
// copiado a functions/compartido/ por `node functions/sync-compartido.js` (predeploy en firebase.json). Se carga con import()
// porque este archivo es CommonJS y el módulo es ESM; una sola vez por instancia.
let _motorCosto = null;
const motorCosto = () => (_motorCosto = _motorCosto || import('./compartido/costo-obras.mjs'));
// Trabajos (abiertos y cerrados) proyectados a lo que el motor necesita para casar líneas y viajes por id / pedido / nombre.
async function trabajosParaMotor() {
    return (await db.collection('instalaciones').select('cliente', 'obra', 'orderId', 'orderIds', 'estado', 'tipoTrabajo', 'fecha', 'validadoFecha', 'fechaCreacion').get()).docs.map((d) => ({ id: d.id, ...d.data() }));
}
async function generarInformeObra(instId, inst, opts) {
    opts = opts || {};
    const M = await motorCosto();
    const cliente = String(inst.cliente || '').trim(), obra = String(inst.obra || '').trim();
    const obraKey = obraKeyDe(cliente, obra);
    // Fecha de cierre ESTABLE (auditoría 2026-09-28, crítico 6): al recalcular se conserva la del primer cierre, así las
    // ventanas de partes/viajes no se corren a "hoy" ni el informe absorbe horas posteriores, y sale de la ventana de
    // recálculo automático (45 días) cuando le toca. El primer informe se fecha el ÚLTIMO DÍA TRABAJADO (último parte de la
    // obra; Dylan 2026-12-27, caso Jean Louis: fueron el 24 y el informe decía «completada el 26»), nunca después de hoy.
    const existente = (await db.doc('informesObra/' + instId).get()).data() || null;
    const hoySD = hoySantoDomingo().fecha;
    let hoy = (existente && existente.fechaCierre) || hoySD;
    const esMia = (c, o) => mismaObra(cliente, obra, c, o);
    const todosInformes = (await db.collection('informesObra').get()).docs.map((d) => ({ _id: d.id, ...d.data() }));
    // D2 (revisión 2026-10-09): dos trabajos de la misma obra cerrados el MISMO día = UN solo informe. Los partes son por día y
    // por obra, no por trabajo: el segundo informe salía en RD$ 0 (su ventana empezaba «después» del primero, el mismo día).
    // Ahora el segundo cierre se suma al informe del primero (`instalacionIds`), se regenera aquel y esta instalación apunta a él.
    if (!existente) {
        const mismoDia = todosInformes.find((p) => p.instalacionId !== instId && esMia(p.cliente, p.obra) && p.fechaCierre === hoy);
        if (mismoDia) {
            const principal = (await db.doc('instalaciones/' + mismoDia.instalacionId).get()).data();
            if (principal) {
                await db.doc('informesObra/' + mismoDia.instalacionId).set({ instalacionIds: FieldValue.arrayUnion(instId) }, { merge: true });
                await db.doc('instalaciones/' + instId).update({ informeObraId: mismoDia.instalacionId, informeObraFecha: hoy, informeObraCompartido: true });
                console.log('generarInformeObra:', instId, 'se suma al informe del mismo día', mismoDia.instalacionId);
                return generarInformeObra(mismoDia.instalacionId, principal, { push: false });
            }
        }
    }
    // Informes ANTERIORES de la misma obra (con tolerancia de nombre) → este cubre desde ahí. Los posteriores no cuentan. Uno del
    // mismo día ya no existe aparte (se fusiona arriba); si quedó alguno de antes del arreglo, no se toma como «anterior».
    const previos = todosInformes.filter((p) => p.instalacionId !== instId && esMia(p.cliente, p.obra) && String(p.fechaCierre || '') < hoy);
    const desde = previos.reduce((m, p) => (p.fechaCierre > m ? p.fechaCierre : m), '');
    const acumPrevio = previos.reduce((s, p) => s + (Number(p.total) || 0), 0);

    // TODO EL CÁLCULO lo hace el motor compartido (costearLineas + informeDe): costo congelado, jornada, extras por persona y
    // DÍA sumando todos los partes, feriado trabajado, y el casado de líneas/viajes por trabajoId → pedido → nombre.
    const cfg = (await db.doc('rrhhConfig/parteDiario').get()).data() || {};
    const jornada = M.configDe(cfg).jornada;
    const feriadosTrab = new Set((await db.collection('rrhhFeriadosTrabajados').get()).docs.map((d) => d.data().fecha).filter(Boolean));
    const empleados = {}; (await db.collection('rrhhEmpleados').get()).docs.forEach((d) => { empleados[d.id] = d.data(); });
    // (auditoría 2026-11-12) solo los partes de la ventana del informe (antes bajaba la colección entera); el filtro en memoria se conserva.
    const partes = (await db.collection('partesDiarios').where('fecha', '>', desde || '').where('fecha', '<=', hoy).get()).docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => p.fecha && p.fecha > desde && p.fecha <= hoy);
    // G3: el costo por hora congelado de cada parte vive en partesCostos (solo finanzas); si falta, se calcula con la ficha actual.
    const costosParte = {}; (await db.collection('partesCostos').get()).docs.forEach((d) => { costosParte[d.id] = (d.data() || {}).costos || {}; });
    const lineas = M.costearLineas({ partes, costosPartes: costosParte, empleados, config: cfg, feriadosTrab });
    const viajesTodos = (await db.collection('viajes').get()).docs.map((d) => ({ id: d.id, ...d.data() }));
    const trabajos = await trabajosParaMotor();
    const trabajoMotor = { id: instId, ...inst };
    let R = M.informeDe({ trabajo: trabajoMotor, lineas, viajes: viajesTodos, trabajos, desde, hasta: hoy });
    // Primer informe: la fecha de cierre pasa al último día trabajado (si cae dentro de la ventana) y se recorta lo posterior.
    if (!existente) {
        const fc = M.fechaCierreDe(inst, R.ultimoDiaTrabajado, hoySD);
        if (fc !== hoy && fc > (desde || '')) { hoy = fc; R = M.informeDe({ trabajo: trabajoMotor, lineas, viajes: viajesTodos, trabajos, desde, hasta: hoy }); }
    }
    const horas = R.manoObra.horas, horasExtra = R.manoObra.horasExtra, costoMO = R.manoObra.costo, sinCosto = R.manoObra.sinCosto;
    const detViajes = R.transporte.detalle, costoTransporte = R.transporte.costo, total = R.total, diasPersona = R.manoObra.diasPersona;
    const listaPersonas = R.manoObra.personas, listaDias = R.manoObra.dias;
    const obrasIncluidas = Object.fromEntries(R.obrasIncluidas.map((o) => [o.nombre, o.horas])), otrasObrasCliente = Object.fromEntries(R.otrasObrasCliente.map((o) => [o.nombre, o.horas]));
    // Pedidos de la obra (para el enlace y para saber qué se entregó).
    // (auditoría 2026-11-12) mismaObra compara el cliente NORMALIZADO (mayúsculas/tildes), así que un where('cliente','==') exacto
    // podría perder pedidos; en vez de filtrar, se proyectan solo los 6 campos que se usan (sin appJSON ni items: la colección
    // entera pasa de ~1 MB a unos KB). Mismo resultado que antes.
    const pedidos = (await db.collection('orders').select('cliente', 'obra', 'docType', 'status', 'idProyecto', 'appJSON.header.idProveedor').get()).docs.filter((d) => esMia(d.data().cliente, d.data().obra)).map((d) => ({ id: d.id, obra: d.data().obra || '', docType: d.data().docType || '', status: d.data().status || '', idProyecto: idProyectoSrv(d.data()) }));

    const informe = {
        instalacionId: instId, cliente, obra, obraKey, obraLabel: [cliente, obra].filter(Boolean).join(' — '),
        fechaCierre: hoy, fechaValidacion: (existente && existente.fechaValidacion) || hoySD, cerradoPor: inst.validadoPor || inst.estadoPor || '', desde: desde || null, esPrimero: !previos.length, numero: previos.length + 1,
        manoObra: { horas, horasExtra, diasPersona, costo: costoMO, personas: listaPersonas, dias: listaDias, sinCosto: [...new Set(sinCosto)], conBorrador: R.manoObra.conBorrador === true },
        transporte: { viajes: detViajes.length, costo: costoTransporte, detalle: detViajes },
        total: Math.round(total * 100) / 100, acumuladoObra: Math.round((acumPrevio + total) * 100) / 100, motor: 'costo-obras.js',
        obrasIncluidas: Object.entries(obrasIncluidas).map(([nombre, h]) => ({ nombre, horas: Math.round(h * 10) / 10 })),
        otrasObrasCliente: Object.entries(otrasObrasCliente).map(([nombre, h]) => ({ nombre, horas: Math.round(h * 10) / 10 })),
        pedidos, idProyecto: [...new Set(pedidos.map((p) => p.idProyecto).filter(Boolean))], generado: FieldValue.serverTimestamp(),
        instalacionIds: (existente && Array.isArray(existente.instalacionIds)) ? existente.instalacionIds.filter((x) => x && x !== instId) : []   // D2: otros trabajos cerrados el mismo día en esta obra
    };
    // Qué se mandó a hacer (Dylan 2026-10-09: «no me aparece descripción de qué es que se mandó a hacer»): tipo de trabajo, notas del
    // trabajo, pedido enlazado (tipo de documento, material, nº de ítems) y cuántas fotos dejó el equipo. Si no hay nada, se dice.
    const TIPOS_TXT = { instalacion: 'Instalación de pedido', reparacion_artal: 'Reparación de trabajo antiguo Artal', servicio_post: 'Servicio post-instalación', medicion: 'Toma de medidas', reemplazo_dano: 'Reemplazo de elemento dañado', preparacion_obra: 'Preparación de obra', reparacion_otra: 'Reparación de trabajo de otra empresa', servicio_dominique: 'Servicio para Dominique (ayuda a sus trabajos)', preparacion_taller: 'Preparación de pedido en taller Terrenas', levantamiento: 'Levantamiento (visita técnica de obra)' };
    const tipoTxt = TIPOS_TXT[inst.tipoTrabajo] || (inst.orderId ? 'Instalación de pedido' : '');
    let pedidoTxt = '';
    try {
        const oid = inst.orderId || (Array.isArray(inst.orderIds) && inst.orderIds[0]);
        if (oid) { const od = await db.doc('orders/' + oid).get(); if (od.exists) { const o = od.data(); pedidoTxt = [o.docType, o.material, o.color, o.totalItems ? o.totalItems + ' ítem(s)' : ''].filter(Boolean).join(' · '); const tipos = (Array.isArray(o.items) ? o.items : []).map((it) => it.tipo).filter(Boolean); const cont = {}; tipos.forEach((t) => { cont[t] = (cont[t] || 0) + 1; }); const resumen = Object.entries(cont).map(([t, n]) => `${n} ${t}`).join(', '); if (resumen) pedidoTxt += ' (' + resumen + ')'; } }
    } catch (_) { }
    const nFotos = Array.isArray(inst.fotos) ? inst.fotos.length : 0;
    // D2: los trabajos sumados el mismo día también se describen.
    const extras = [];
    for (const xid of informe.instalacionIds) {
        try { const x = (await db.doc('instalaciones/' + xid).get()).data(); if (x) extras.push('➕ También cerrado ese día: ' + (TIPOS_TXT[x.tipoTrabajo] || (x.orderId ? 'Instalación de pedido' : 'Trabajo')) + (x.notas ? ' — ' + String(x.notas).trim().slice(0, 140) : '') + (x.validadoPor ? ' (validó ' + x.validadoPor + ')' : '')); } catch (_) { }
    }
    const descr = [tipoTxt ? '🧾 ' + tipoTxt : '', inst.notas ? '📝 ' + String(inst.notas).trim() : '', pedidoTxt ? '📦 Pedido: ' + pedidoTxt : '', nFotos ? '📷 ' + nFotos + ' foto(s)/archivo(s) del equipo' : ''].filter(Boolean);
    descr.push(...extras);
    informe.descripcionTrabajo = { tipo: inst.tipoTrabajo || '', tipoTexto: tipoTxt, notas: String(inst.notas || ''), pedido: pedidoTxt, fotos: nFotos, lineas: descr.length ? descr : ['🧾 Sin descripción del trabajo (sin tipo, sin notas ni pedido enlazado)'] };
    await db.doc('informesObra/' + instId).set(informe);

    // Mensaje interno a gerencia (admins activos).
    // Sin el informe de costo: rrhhConfig/avisos.sinCostoObras (Dylan 2026-11-03: Anny y Sara no lo reciben).
    const avisosCfg = await db.doc('rrhhConfig/avisos').get();
    const sinInformeCosto = new Set(((avisosCfg.exists && avisosCfg.data().sinCostoObras) || []).map((e) => String(e).toLowerCase()));
    const admins = (await db.collection('usuarios').get()).docs.filter((d) => { const r = d.data().rol; return (Array.isArray(r) ? r : [r]).includes('admin') && d.data().activo !== false && !sinInformeCosto.has(d.id.toLowerCase()); }).map((d) => d.id);
    const lugar = informe.obraLabel || 'Obra';
    const urlInforme = BASE_URL + 'ops/informe-obra.html?id=' + encodeURIComponent(instId);
    const L = [];
    L.push(`🏠 ${lugar}`);
    L.push(`✅ Trabajo realizado hasta el ${fmtF(hoy)}${informe.fechaValidacion && informe.fechaValidacion !== hoy ? ' · validado el ' + fmtF(informe.fechaValidacion) : ''}${informe.cerradoPor ? ' por ' + informe.cerradoPor : ''}`);
    if (informe.manoObra.conBorrador) L.push('⏳ Incluye horas de un parte en BORRADOR (cargadas al validar, parte sin enviar).');
    (informe.descripcionTrabajo.lineas || []).forEach((d) => L.push(d));
    L.push('');
    L.push(`👷 Mano de obra: RD$ ${fmtMiles(costoMO)}` + (horas ? ` — ${informe.manoObra.horas} h · ${listaPersonas.length} persona(s) · ${listaDias.length} día(s)` : ' — ⚠ sin partes diarios de esta obra'));
    L.push(`🚚 Transporte: RD$ ${fmtMiles(costoTransporte)}` + (detViajes.length ? ` — ${detViajes.length} viaje(s)` : ' — ⚠ sin viajes registrados'));
    L.push(`💰 TOTAL: RD$ ${fmtMiles(total)}` + (previos.length ? ` · acumulado de la obra RD$ ${fmtMiles(informe.acumuladoObra)}` : ''));
    if (informe.obrasIncluidas.length > 1 || (informe.obrasIncluidas.length === 1 && normTxtObra(informe.obrasIncluidas[0].nombre) !== normTxtObra(lugar))) L.push('Incluye los partes registrados como: ' + informe.obrasIncluidas.map((o) => `${o.nombre} (${o.horas} h)`).join(' · '));
    if (!horas && informe.otrasObrasCliente.length) L.push(`⚠ Este cliente tiene partes con otros nombres de obra que NO se incluyeron: ${informe.otrasObrasCliente.map((o) => `${o.nombre} (${o.horas} h)`).join(' · ')}. Si son la misma obra, corrige el nombre y recalcula desde el informe.`);
    if (informe.manoObra.sinCosto.length) L.push(`⚠ Sin costo por hora en RRHH: ${informe.manoObra.sinCosto.join(', ')}.`);
    L.push('');
    L.push('Toca "Ver informe completo" para el detalle por persona, por día y por viaje.');
    const cuerpoNuevo = L.join('\n');
    // (el detalle largo de abajo queda solo como respaldo dentro del documento, no en el mensaje)
    const D = [];
    D.push(`Obra: ${lugar}`);
    D.push(`Trabajo realizado hasta el ${fmtF(hoy)}${informe.fechaValidacion && informe.fechaValidacion !== hoy ? ' (validado el ' + fmtF(informe.fechaValidacion) + ')' : ''}${informe.cerradoPor ? ' por ' + informe.cerradoPor : ''}.${desde ? ' Este informe cubre desde el ' + fmtF(desde) + ' (informe nº ' + informe.numero + ' de esta obra).' : ''}`);
    D.push('');
    D.push(`MANO DE OBRA (partes diarios): ${informe.manoObra.horas} h en ${listaDias.length} día(s) · ${informe.manoObra.diasPersona} días-persona${horasExtra ? ' · ' + informe.manoObra.horasExtra + ' h extra' : ''} → ${fmtRD(costoMO)}`);
    listaPersonas.forEach((p) => D.push(`  • ${p.nombre}: ${p.horas} h en ${p.dias} día(s) → ${fmtRD(p.costo)}`));
    if (!listaPersonas.length) L.push('  • Sin horas registradas en los partes diarios para esta obra.');
    if (informe.manoObra.sinCosto.length) L.push(`  ⚠ Sin costo por hora en RRHH: ${informe.manoObra.sinCosto.join(', ')} (sus horas están, su costo no).`);
    D.push('');
    D.push(`TRANSPORTE: ${detViajes.length} viaje(s) del camión → ${fmtRD(costoTransporte)}`);
    detViajes.forEach((v) => D.push(`  • ${fmtF(v.fecha)} ${v.vehiculo}${v.ruta ? ' · ' + v.ruta : ''}${v.kmTot ? ' · ' + Math.round(v.kmTot) + ' km' : ''} → ${fmtRD(v.costo)}${v.obrasEnViaje > 1 ? ' (viaje de ' + fmtRD(v.costoViaje) + ' repartido entre ' + v.obrasEnViaje + ' obras)' : ''}`));
    if (!detViajes.length) L.push('  • Ningún viaje registrado con esta obra a bordo (el chofer elige vehículo y ruta al marcar "En ruta").');
    D.push('');
    D.push(`COSTO TOTAL DE REALIZACIÓN: ${fmtRD(total)}`);
    if (previos.length) L.push(`Acumulado de la obra (${informe.numero} informes): ${fmtRD(informe.acumuladoObra)}`);
    D.push('');
    D.push('Compáralo con lo cotizado de transporte e instalación en la factura para ver si el precio fue correcto.');
    await db.doc('informesObra/' + instId).update({ resumen: cuerpoNuevo, detalleTexto: D.join('\n'), recalculado: existente ? FieldValue.serverTimestamp() : null });
    // Mensaje a gerencia: si ya existe el de este informe se ACTUALIZA (conserva acuses/leídos y no re-notifica);
    // si no, se crea. Antes se borraba y recreaba en cada recálculo (auditoría 2026-09-28).
    const msgPrev = await db.collection('mensajes').where('informeObraId', '==', instId).limit(5).get();
    if (!msgPrev.empty) {
        await msgPrev.docs[0].ref.update({ cuerpo: cuerpoNuevo, asunto: '💰 Costo de realización — ' + lugar, enlace: { titulo: 'Ver informe completo', url: urlInforme }, actualizado: FieldValue.serverTimestamp() });
        for (const m of msgPrev.docs.slice(1)) await m.ref.delete();   // duplicados de versiones anteriores
    } else {
        await db.collection('mensajes').add({
            estado: 'enviado', asunto: '💰 Costo de realización — ' + lugar, cuerpo: cuerpoNuevo,
            remitenteEmail: 'sistema@artal', remitenteNombre: 'Sistema ARTAL (informe automático)',
            fecha: FieldValue.serverTimestamp(), paraTodos: false, destinatarios: admins, requiereFirma: false, adjuntos: [],
            enlace: { titulo: 'Ver informe completo', url: urlInforme }, acuses: {}, tipo: 'informe_obra', informeObraId: instId
        });
    }
    await db.doc('instalaciones/' + instId).update({ informeObraId: instId, informeObraFecha: hoy });
    if (opts.push !== false && !existente) for (const em of admins) { try { await enviarPushUsuario(em, '💰 Costo de realización — ' + lugar, `Total ${fmtRD(total)} · mano de obra ${fmtRD(costoMO)} · transporte ${fmtRD(costoTransporte)}`, 'ops/mensajes.html'); } catch (_) { } }
    return informe;
}
exports.informeObraRecalcular = onRequest({ cors: true, timeoutSeconds: 120 }, async (req, res) => {
    if (req.method !== 'POST') { res.status(405).json({ error: 'POST' }); return; }
    const quien = await callerConRol(req, ['contable']);
    if (!quien) { res.status(403).json({ error: 'solo admin o contable' }); return; }
    const instId = String((req.body || {}).instalacionId || '').trim();
    if (!instId) { res.status(400).json({ error: 'instalacionId' }); return; }
    try {
        const inst = (await db.doc('instalaciones/' + instId).get()).data();
        if (!inst) { res.status(404).json({ error: 'trabajo no encontrado' }); return; }
        const inf = await generarInformeObra(instId, inst);   // actualiza el mensaje existente (no lo borra)
        res.status(200).json({ ok: true, total: inf.total, horas: inf.manoObra.horas, viajes: inf.transporte.viajes });
    } catch (e) { res.status(500).json({ error: String((e && e.message) || e) }); }
});
// Recalcula los informes de cierre recientes (45 días) de las obras tocadas por un parte diario o un viaje que
// llega DESPUÉS de completado el trabajo (usuario 2026-09-27: el informe salía en 0 porque el parte de las 6 pm
// aún no existía al validar a las 2 pm). Borra el mensaje anterior y regenera sin push (el mensaje se reemplaza).
// `pares` = [{cliente, obra, trabajoId?, pedidos?}]: un informe se recalcula si su trabajo es el `trabajoId`, si alguno de los
// `pedidos` es del trabajo, o si casa por nombre (regla de siempre para lo que no trae ids).
async function recalcularInformesDeObras(pares) {
    if (!pares.length) return;
    const { fecha: hoy } = hoySantoDomingo();
    const lim = new Date(hoy + 'T12:00:00Z'); lim.setUTCDate(lim.getUTCDate() - 45); const desde = lim.toISOString().slice(0, 10);
    const informes = (await db.collection('informesObra').where('fechaCierre', '>=', desde).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
    const hechos = new Set();
    for (const inf of informes) {
        if (hechos.has(inf.id)) continue;
        const porNombre = pares.some((p) => p.cliente && mismaObra(inf.cliente, inf.obra, p.cliente, p.obra));
        const porId = pares.some((p) => p.trabajoId && (p.trabajoId === inf.id || (Array.isArray(inf.instalacionIds) && inf.instalacionIds.includes(p.trabajoId))));
        let inst = null;
        if (!porNombre && !porId) {
            const peds = [...new Set(pares.flatMap((p) => Array.isArray(p.pedidos) ? p.pedidos : []))];
            if (!peds.length) continue;
            inst = (await db.doc('instalaciones/' + inf.id).get()).data(); if (!inst) continue;
            const mios = new Set([].concat(inst.orderId || [], Array.isArray(inst.orderIds) ? inst.orderIds : []));
            if (!peds.some((x) => mios.has(x))) continue;
        }
        hechos.add(inf.id);
        try {
            inst = inst || (await db.doc('instalaciones/' + inf.id).get()).data(); if (!inst) continue;
            await generarInformeObra(inf.id, inst, { push: false });
            console.log('informe recalculado', inf.id, inf.cliente, inf.obra);
        } catch (e) { console.error('recalcularInformesDeObras', inf.id, e); }
    }
}
const paresDeParte = (p) => (p && Array.isArray(p.lineas) ? p.lineas : []).filter((l) => l.tipo === 'obra' && (l.obraLabel || l.trabajoId)).map((l) => { const i = String(l.obraLabel || '').indexOf(' — '); return { cliente: i > 0 ? l.obraLabel.slice(0, i) : (l.obraLabel || ''), obra: i > 0 ? l.obraLabel.slice(i + 3) : '', trabajoId: l.trabajoId || '' }; });
const paresUnicos = (pares) => { const vistos = new Set(); return pares.filter((p) => { const k = (p.trabajoId || '') + '#' + normTxtObra(p.cliente) + '|' + normTxtObra(p.obra); if (vistos.has(k)) return false; vistos.add(k); return true; }); };
// Huella de lo que afecta al costo: la del motor (`huellaParte`) mira TODAS las líneas con horas, porque las de taller o
// transporte del mismo día reparten las extras de las de obra (antes solo miraba las de obra y un cambio ahí no recalculaba).
// Una nota, el envío del borrador o un acuse siguen sin regenerar informes (auditoría 2026-09-28).
const huellaLineasObra = (p) => JSON.stringify(((p && Array.isArray(p.lineas)) ? p.lineas : []).filter((l) => l.tipo !== 'ausente').map((l) => [l.empleadoId, l.tipo, l.trabajoId || l.obraKey || l.obraLabel || '', Number(l.horas) || 0]).sort());
// ---- G3 (revisión 2026-10-09): el sueldo no sale de RRHH ----
// `rrhhEmpleados` (sueldo, costo por día, cédula, dirección) solo lo leen admin/contable. Las pantallas del equipo (ventana de
// horas de Instalación, Parte diario, Reuniones) usan `empleadosPublico/{id}`: nombre, correo, estado, cargo y departamento,
// nada más. Lo escribe esta función con cada cambio en la ficha (y se puede regenerar con el script de respaldo).
const CAMPOS_EMPLEADO_PUBLICO = ['nombre', 'correo', 'estado', 'cargoNombre', 'cargoNombres', 'departamentoNombre', 'sucursalNombre', 'fechaIngreso'];
function empleadoPublicoDe(e) {
    const out = {}; CAMPOS_EMPLEADO_PUBLICO.forEach((k) => { if (e[k] !== undefined) out[k] = e[k]; });
    out.correo = String(out.correo || '').trim().toLowerCase(); out.actualizado = FieldValue.serverTimestamp();
    return out;
}
exports.espejoEmpleados = onDocumentWritten('rrhhEmpleados/{id}', async (event) => {
    const id = event.params.id;
    try {
        if (!event.data.after.exists) { await db.doc('empleadosPublico/' + id).delete(); return; }
        await db.doc('empleadosPublico/' + id).set(empleadoPublicoDe(event.data.after.data()), { merge: false });
    } catch (e) { console.error('espejoEmpleados', id, e); }
});
// El costo por hora ya NO viaja dentro de las líneas del parte (lo leían oficina y encargados). Se CONGELA en
// `partesCostos/{parteId}` (solo finanzas) la primera vez que una persona aparece en ese parte, con el costo vigente en RRHH
// ese día; un cambio de sueldo posterior no mueve una obra ya cerrada. Lo leen Costo de obras y el informe de cierre.
const costoHoraDeFicha = (e, jornada) => { if (!e) return 0; const dia = Number(e.costoDiaReal) > 0 ? Number(e.costoDiaReal) : (Number(e.sueldoBase) > 0 ? Number(e.sueldoBase) / 23.83 : 0); return Math.round(dia / (jornada || 9) * 100) / 100; };
exports.congelarCostoParte = onDocumentWritten('partesDiarios/{id}', async (event) => {
    const after = event.data.after.exists ? event.data.after.data() : null; if (!after) return;
    const id = event.params.id;
    const ids = [...new Set((Array.isArray(after.lineas) ? after.lineas : []).map((l) => l && l.empleadoId).filter(Boolean))];
    if (!ids.length) return;
    try {
        const ref = db.doc('partesCostos/' + id);
        const prev = (await ref.get()).data() || {}; const costos = { ...(prev.costos || {}) };
        const faltan = ids.filter((e) => !(Number(costos[e]) > 0));
        if (!faltan.length) return;
        const cfg = (await db.doc('rrhhConfig/parteDiario').get()).data() || {}; const jornada = Number(cfg.horasJornada) || 9;
        for (const e of faltan) {
            const linea = after.lineas.find((l) => l && l.empleadoId === e && Number(l.costoHora) > 0);   // partes viejos traían el costo en la línea
            if (linea) { costos[e] = Number(linea.costoHora); continue; }
            const emp = (await db.doc('rrhhEmpleados/' + e).get()).data();
            costos[e] = costoHoraDeFicha(emp, jornada);
        }
        await ref.set({ fecha: after.fecha || '', encargadoEmail: after.encargadoEmail || '', jornada, costos, actualizado: FieldValue.serverTimestamp() }, { merge: true });
    } catch (e) { console.error('congelarCostoParte', id, e); }
});

exports.informeObraAlCambiarParte = onDocumentWritten('partesDiarios/{id}', async (event) => {
    const a = event.data.after.exists ? event.data.after.data() : null, b = event.data.before.exists ? event.data.before.data() : null;
    if (a && b && huellaLineasObra(a) === huellaLineasObra(b) && a.fecha === b.fecha && (a.borrador === true) === (b.borrador === true)) return;
    try { await recalcularInformesDeObras(paresUnicos(paresDeParte(a).concat(paresDeParte(b)))); } catch (e) { console.error('informeObraAlCambiarParte', e); }
});
// (Dylan 2026-12-27) Carrera corregida: `congelarCostoParte` y el recálculo se disparaban con la misma escritura del parte y el
// informe podía calcularse con la ficha actual ANTES de que existiera el costo congelado. Ahora el costo congelado también recalcula.
exports.informeObraAlCongelarCosto = onDocumentWritten('partesCostos/{id}', async (event) => {
    const a = event.data.after.exists ? event.data.after.data() : null, b = event.data.before.exists ? event.data.before.data() : null;
    if (!a || (b && JSON.stringify(a.costos || {}) === JSON.stringify(b.costos || {}))) return;
    try {
        const parte = (await db.doc('partesDiarios/' + event.params.id).get()).data(); if (!parte) return;
        await recalcularInformesDeObras(paresUnicos(paresDeParte(parte)));
    } catch (e) { console.error('informeObraAlCongelarCosto', e); }
});
// Un feriado trabajado que se marca DESPUÉS de cerrar la obra cambia el costo de ese día (todas las horas al 200 %).
exports.informeObraAlCambiarFeriado = onDocumentWritten('rrhhFeriadosTrabajados/{id}', async (event) => {
    const a = event.data.after.exists ? event.data.after.data() : null, b = event.data.before.exists ? event.data.before.data() : null;
    const fechas = [...new Set([a && a.fecha, b && b.fecha].filter(Boolean))]; if (!fechas.length) return;
    try {
        const partes = (await db.collection('partesDiarios').where('fecha', 'in', fechas).get()).docs.map((d) => d.data());
        await recalcularInformesDeObras(paresUnicos(partes.flatMap(paresDeParte)));
    } catch (e) { console.error('informeObraAlCambiarFeriado', e); }
});
exports.informeObraAlCambiarViaje = onDocumentWritten('viajes/{id}', async (event) => {
    const a = event.data.after.exists ? event.data.after.data() : null, b = event.data.before.exists ? event.data.before.data() : null;
    const huellaV = (v) => JSON.stringify(v ? [v.fecha, v.costoTotal, (v.obras || []).map((o) => [o.trabajoId || '', o.cliente, o.obra, o.costo, (o.pedidos || []).slice().sort()])] : null);
    if (a && b && huellaV(a) === huellaV(b)) return;
    const pares = [].concat((a && a.obras) || [], (b && b.obras) || []).filter((o) => o && (o.cliente || o.trabajoId || (o.pedidos || []).length)).map((o) => ({ cliente: o.cliente || '', obra: o.obra || '', trabajoId: o.trabajoId || '', pedidos: Array.isArray(o.pedidos) ? o.pedidos : [] }));
    try { await recalcularInformesDeObras(pares); } catch (e) { console.error('informeObraAlCambiarViaje', e); }
});
exports.informeObraAlCompletar = onDocumentWritten('instalaciones/{id}', async (event) => {
    const after = event.data.after.exists ? event.data.after.data() : null;
    if (!after) return;
    const before = event.data.before.exists ? event.data.before.data() : {};
    // Un trabajo reabierto y completado de nuevo SÍ regenera su informe (generarInformeObra es estable e idempotente
    // desde 2026-09-29: conserva fechaCierre y actualiza el mensaje). Antes `after.informeObraId` lo impedía.
    if (after.estado !== 'completado' || before.estado === 'completado') return;
    // Trabajos que NO son una obra realizada → sin informe de costo (la lista vive en el motor: toma de medidas —Dylan 2026-10-09,
    // caso YURI—, levantamiento y preparación de pedido en taller —Dylan 2026-12-27—). Sus horas se ven como costo general.
    const M = await motorCosto();
    if (M.esTrabajoSinInforme(after)) return;
    try { await generarInformeObra(event.params.id, after, { push: !after.informeObraId }); }
    catch (e) { console.error('informeObraAlCompletar', event.params.id, e); }
});

// ---------------------------------------------------------------------------------------------
// INBOX OMNICANAL (WhatsApp Cloud API + Instagram): webhook, envío, plantillas, reglas, SLA, IA y
// fusión de contactos. Vive en ./inbox.js como fábrica para compartir el secreto ANTHROPIC_API_KEY
// (declararlo dos veces con defineSecret rompería el deploy). Secretos propios que hay que crear
// antes de desplegar: WHATSAPP_TOKEN, WHATSAPP_APP_SECRET, WHATSAPP_VERIFY_TOKEN.
// PENDIENTE (usuario 2026-09-22: "no voy a desplegar lo del WhatsApp, que no afecte el resto de la app"):
// el Inbox solo se monta con INBOX_ACTIVO=1 en functions/.env. Apagado, sus funciones no existen, no se
// despliegan y el deploy no pide los secretos WHATSAPP_* ni la versión de Graph.
// ---------------------------------------------------------------------------------------------
// PUNTOS DEL EQUIPO + ENCUESTA DE SATISFACCIÓN DEL CLIENTE (usuario 2026-09-24). Ver ./puntos.js.
Object.assign(exports, require('./puntos')({ db, FieldValue, hoySantoDomingo, enviarPushUsuario, tokensPorRol, pushATokens, callerAdmin, mismaObra, ausenciasJustificadas }));

if (process.env.INBOX_ACTIVO === '1') Object.assign(exports, require('./inbox')({ anthropicKey }));

// Mi día (2026-11-11): cuando un encargado envía su parte CON resumen del día, el Coordinador le contesta en minutos con un acuse corto
// (recibido + lo que marcó + lo que tiene mañana). Sin IA: texto armado con datos, barato y siempre igual. Un acuse por envío de resumen
// (se repite solo si vuelve a enviar con un resumen distinto). Quien reporta y recibe respuesta sigue reportando.
// ---- Citas de mañana por confirmar (Dylan 2026-12-02): a las 8:30 del día antes, push a las personas de rrhhConfig/citasConfirmar
// (Sara) con las citas de tipo «Cita» del día siguiente que aún no tienen respuesta del cliente. El sábado cubre domingo y lunes
// («si la cita es un lunes sale el sábado»); el domingo no manda nada. El pop-up con el mensaje para WhatsApp está en ops/citas-confirmar.js.
exports.citasConfirmarAviso = onSchedule({ schedule: '30 8 * * 1-6', timeZone: 'America/Santo_Domingo' }, async () => {
    const { fecha } = hoySantoDomingo();
    const base = new Date(`${fecha}T00:00:00-04:00`); const dow = base.getUTCDay() === 0 ? 0 : new Date(`${fecha}T12:00:00-04:00`).getDay();
    const dias = dow === 6 ? [1, 2] : [1];
    const ini = new Date(base.getTime() + dias[0] * 86400000), fin = new Date(base.getTime() + (dias[dias.length - 1] + 1) * 86400000 - 1);
    const cfgS = await db.collection('rrhhConfig').doc('citasConfirmar').get(); const personas = (cfgS.exists && Array.isArray(cfgS.data().personas)) ? cfgS.data().personas : [];
    if (!personas.length) return;
    const snap = await db.collection('citas').where('fecha', '>=', ini).where('fecha', '<=', fin).get();
    const pend = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((c) => c.tipo === 'cita' && c.completada !== true && !c.confirmacionCliente).sort((a, b) => a.fecha.toMillis() - b.fecha.toMillis());
    if (!pend.length) return;
    const hora = (c) => new Intl.DateTimeFormat('es-DO', { timeZone: 'America/Santo_Domingo', hour: 'numeric', minute: '2-digit' }).format(c.fecha.toDate());
    const lista = pend.slice(0, 3).map((c) => `${hora(c)} ${c.titulo || 'Cita'}`).join(' · ') + (pend.length > 3 ? ' · …' : '');
    const titulo = `📅 ${pend.length} cita${pend.length > 1 ? 's' : ''} de mañana por confirmar`;
    for (const em of personas) { try { await enviarPushUsuario(String(em).toLowerCase(), titulo, lista + ' — abre el Panel: el mensaje para WhatsApp ya está escrito.', 'ops/calendario.html?confirmar=1'); } catch (e) { console.error('citasConfirmarAviso', em, e && e.message); } }
    console.log('citasConfirmarAviso', fecha, pend.length, 'citas', personas.length, 'personas');
});

// Parte enviado → push a gerencia (Dylan 2026-12-10: «necesito recibir un reporte a mi página cada día desde que rellenan»). El detalle
// se lee en el pop-up «Partes del día» del Panel (ops/index.html), que lo marca leído por persona (`leidoGerencia.<correo>`). Solo avisa
// cuando cambia la firma del resumen (envío o reenvío), nunca por un borrador ni por un cambio de horas.
exports.parteDiarioGerenciaPush = onDocumentWritten('partesDiarios/{id}', async (event) => {
    const a = event.data.after.exists ? event.data.after.data() : null; if (!a || a.borrador === true || !a.resumen || !a.encargadoEmail) return;
    const b = event.data.before.exists ? event.data.before.data() : null;
    const firma = String(a.resumen.fechaISO || ''); if (!firma) return;
    if (b && b.borrador !== true && b.resumen && String(b.resumen.fechaISO || '') === firma) return;
    try {
        const nombre = (a.encargadoNombre || 'Encargado').split(' ')[0];
        const diaTxt = (() => { try { return new Date(String(a.fecha) + 'T12:00:00').toLocaleDateString('es-DO', { weekday: 'short', day: 'numeric', month: 'short' }); } catch (_) { return String(a.fecha || ''); } })();
        const est = (it) => it.estadoObra === 'terminada' ? 'terminada' : it.estadoObra === 'pausa' ? 'pausada' : it.estadoObra === 'nofui' ? 'no fueron' : it.hecho === true ? 'hecho' : it.hecho === false ? 'no se hizo' : 'sin marcar';
        const obras = (Array.isArray(a.resumen.items) ? a.resumen.items : []).map((it) => `${String(it.label || '').split(' — ').pop()}: ${est(it)}`);
        const horas = (Array.isArray(a.lineas) ? a.lineas : []).reduce((n, l) => n + (Number(l.horas) || 0), 0);
        const cuerpo = (obras.length ? obras.join(' · ') : 'Sin obras en el resumen') + (horas ? ` · ${horas} h del equipo` : '') + '. Ábrelo en el Panel para leerlo, comentar o decidir.';
        await pushATokens(await tokensPorRol('admin'), `📋 Parte de ${nombre} · ${diaTxt}`, cuerpo.slice(0, 240), 'ops/index.html');
    } catch (e) { console.error('parteDiarioGerenciaPush', e); }
});

// `parteAcuseCoordinador` (acuse nocturno del parte, apagado desde el 2026-12-04) se BORRÓ el 2026-12-22 (plan de automatismos validado por
// Dylan): al desplegar, firebase pide confirmar la eliminación de la función.

// Coordinador de Obras: `coordinadorInformeAhora` (a demanda; sin horario desde el 2026-12-22). Ver functions/coordinador.js.
Object.assign(exports, require('./coordinador')({ db, FieldValue, onSchedule, onRequest, anthropicKey, callerAdmin }));
// Respuesta conversacional al informe desde Mensajería (2026-10-31): trigger coordinadorRespuestaProcesar. Ver functions/coordinador-chat.js.
Object.assign(exports, require('./coordinador-chat')({ db, FieldValue, Timestamp, onDocumentCreated, anthropicKey, mismaObra }));   // mismaObra: para que crear_trabajo no duplique ni pierda el pedido
