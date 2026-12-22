// ============================================================================
// INBOX OMNICANAL — backend (Cloud Functions v2). Eje: WhatsApp Cloud API (Meta).
// ----------------------------------------------------------------------------
// Este módulo se exporta como FÁBRICA: index.js hace
//     Object.assign(exports, require('./inbox')({ anthropicKey }));
// para compartir el secreto ANTHROPIC_API_KEY ya declarado allí (declararlo dos veces
// con defineSecret rompería el deploy).
//
// Colecciones Firestore (todas con prefijo `inbox`):
//   inboxCanales/{id}           whatsapp | instagram | email … (ids de Meta; el TOKEN va en secretos)
//   inboxContactos/{id}         CRM: una persona, varias identidades (wa_…, ig_…, email)
//   inboxConversaciones/{id}    hilo por canal, con asignación/estado/prioridad/tags/SLA
//     /mensajes/{id}            MODELO UNIFICADO de mensaje (campos en inglés, ver mensajeBase)
//     /eventos/{id}             timeline (asignada, transferida, nota, estado…)
//   inboxIndiceMensajes/{extId} external_message_id → {conversacionId, mensajeId} (para statuses)
//   inboxAuditoria/{id}         audit log (solo crear)
//   inboxPresencia/{email}      quién ve / escribe qué conversación (latido cada 15 s)
//   inboxEquipos, inboxTags, inboxRespuestasRapidas, inboxPlantillas, inboxReglas, inboxConfig
//   inboxEstadisticas/{YYYY-MM-DD}  contadores diarios para el dashboard
//   inboxContador/general       secuencia de números de conversación (#1234)
//   inboxFusiones/{id}          copia previa de una fusión de contactos (para deshacer)
//
// Secretos que hay que crear ANTES del primer deploy (firebase functions:secrets:set NOMBRE):
//   WHATSAPP_TOKEN        token permanente de System User de Meta Business (permisos
//                         whatsapp_business_messaging + whatsapp_business_management;
//                         si se conecta Instagram con el mismo usuario de sistema, también
//                         instagram_business_manage_messages)
//   WHATSAPP_APP_SECRET   "App Secret" de la app de Meta → firma X-Hub-Signature-256 del webhook
//   WHATSAPP_VERIFY_TOKEN cadena inventada que se pega también en Meta al registrar el webhook
// ============================================================================
const { onRequest } = require('firebase-functions/v2/https');
const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { defineSecret, defineString } = require('firebase-functions/params');
const { getFirestore, FieldValue, Timestamp } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');
const { getMessaging } = require('firebase-admin/messaging');
const { getAuth } = require('firebase-admin/auth');
const crypto = require('crypto');

module.exports = function crearInbox({ anthropicKey }) {
    const db = getFirestore();
    const waToken = defineSecret('WHATSAPP_TOKEN');
    const waAppSecret = defineSecret('WHATSAPP_APP_SECRET');
    const waVerifyToken = defineSecret('WHATSAPP_VERIFY_TOKEN');
    // Versión de la Graph API. Meta mantiene cada versión ~2 años; se cambia aquí sin tocar código.
    const GRAPH_VERSION = defineString('WHATSAPP_GRAPH_VERSION', { default: 'v23.0' });
    const GRAPH = () => 'https://graph.facebook.com/' + GRAPH_VERSION.value();
    const BASE_URL = 'https://artaldomrd-sudo.github.io/mesures-artel/';
    const VENTANA_MS = 24 * 3600 * 1000;   // ventana de servicio de WhatsApp (24 h desde el último mensaje del cliente)

    // ------------------------------------------------------------------ utilidades
    const ahora = () => Timestamp.now();
    const msDe = (t) => (t && typeof t.toMillis === 'function') ? t.toMillis() : (t ? new Date(t).getTime() : 0);
    const soloDigitos = (s) => String(s || '').replace(/\D/g, '');
    const claveDia = (d) => { d = d || new Date(); const p = new Date(d.getTime() - 4 * 3600000); return p.toISOString().slice(0, 10); }; // día en RD (UTC-4)
    const tokens = (...partes) => {
        const set = new Set();
        partes.filter(Boolean).forEach((p) => String(p).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9@+]+/).forEach((w) => { if (w.length >= 2) set.add(w.slice(0, 40)); }));
        return [...set].slice(0, 300);
    };
    async function graph(path, opts, token) {
        const r = await fetch(GRAPH() + path, { ...(opts || {}), headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json', ...((opts && opts.headers) || {}) } });
        const t = await r.text();
        let j = null; try { j = JSON.parse(t); } catch (_) { j = { raw: t }; }
        if (!r.ok) { const e = new Error((j && j.error && (j.error.message + (j.error.error_data && j.error.error_data.details ? ' — ' + j.error.error_data.details : ''))) || ('Meta ' + r.status)); e.meta = j && j.error; e.status = r.status; throw e; }
        return j;
    }
    // Errores de Meta más comunes, traducidos para el agente (código → texto).
    const ERRORES_META = {
        131047: 'Fuera de la ventana de 24 h: el cliente no ha escrito en las últimas 24 horas. Solo se puede enviar una PLANTILLA aprobada.',
        131026: 'No se pudo entregar: el número no tiene WhatsApp o bloqueó a la empresa.',
        131051: 'Tipo de mensaje no soportado por WhatsApp.',
        131056: 'Demasiados mensajes a este mismo número en poco tiempo (límite de Meta). Espera unos minutos.',
        130429: 'Límite de envío de Meta alcanzado. Reintenta en unos minutos.',
        131042: 'Problema de pago/facturación en la cuenta de WhatsApp Business (Meta).',
        133010: 'El número de teléfono no está registrado en la Cloud API.',
        132000: 'La plantilla no existe, no está aprobada o le faltan parámetros.',
        132001: 'La plantilla no existe en ese idioma.',
        132012: 'Los parámetros de la plantilla no coinciden con lo aprobado.',
        190: 'El token de WhatsApp caducó o es inválido: hay que regenerarlo en Meta y actualizar el secreto WHATSAPP_TOKEN.',
        100: 'Parámetro inválido (revisa el número o el contenido).',
        10: 'El token no tiene permiso (whatsapp_business_messaging).'
    };
    const textoErrorMeta = (e) => (e && e.meta && ERRORES_META[e.meta.code]) ? ERRORES_META[e.meta.code] + ' (' + e.meta.code + ')' : String((e && e.message) || e);

    // Quién llama (Bearer idToken) + su nivel en el inbox. Roles de la plataforma → nivel:
    //   admin → owner · inbox_admin → admin · inbox_supervisor → supervisor · inbox_agente → agente
    //   inbox_lector / lector → lector (solo lectura, no puede enviar).
    async function quienLlama(req) {
        const h = req.headers.authorization || ''; const m = h.match(/^Bearer (.+)$/); if (!m) return null;
        try {
            const decoded = await getAuth().verifyIdToken(m[1]); const email = decoded.email; if (!email) return null;
            const s = await db.collection('usuarios').doc(email).get(); if (!s.exists) return null;
            const d = s.data(); if (d.activo === false) return null;
            const roles = Array.isArray(d.rol) ? d.rol : [d.rol];
            const nivel = roles.includes('admin') ? 'owner' : roles.includes('inbox_admin') ? 'admin' : roles.includes('inbox_supervisor') ? 'supervisor'
                : roles.includes('inbox_agente') ? 'agente' : (roles.includes('inbox_lector') || roles.includes('lector')) ? 'lector' : null;
            if (!nivel) return null;
            return { email, nombre: d.nombre || email, roles, nivel, equipos: Array.isArray(d.inboxEquipos) ? d.inboxEquipos : [] };
        } catch (_) { return null; }
    }
    const puedeEnviar = (q) => q && ['owner', 'admin', 'supervisor', 'agente'].includes(q.nivel);
    const esAdminInbox = (q) => q && ['owner', 'admin'].includes(q.nivel);

    async function auditar(accion, actor, objetoTipo, objetoId, detalle) {
        try { await db.collection('inboxAuditoria').add({ accion, actorEmail: (actor && actor.email) || 'sistema', actorNombre: (actor && actor.nombre) || 'Sistema', objetoTipo, objetoId: objetoId || null, detalle: detalle || null, at: ahora() }); }
        catch (e) { console.warn('auditar', e && e.message); }
    }
    async function evento(convId, tipo, actor, detalle, extra) {
        try { await db.collection('inboxConversaciones').doc(convId).collection('eventos').add({ tipo, actorTipo: actor ? 'agent' : 'system', actorEmail: (actor && actor.email) || null, actorNombre: (actor && actor.nombre) || 'Sistema', detalle: detalle || null, ...(extra || {}), at: ahora() }); }
        catch (e) { console.warn('evento', e && e.message); }
    }
    async function estadistica(campos) {
        const upd = {}; Object.entries(campos).forEach(([k, v]) => { upd[k] = FieldValue.increment(v); });
        try { await db.collection('inboxEstadisticas').doc(claveDia()).set(upd, { merge: true }); } catch (e) { console.warn('estadistica', e && e.message); }
    }
    async function siguienteNumero() {
        const ref = db.collection('inboxContador').doc('general');
        return db.runTransaction(async (tx) => { const s = await tx.get(ref); const n = ((s.exists && s.data().ultimo) || 1000) + 1; tx.set(ref, { ultimo: n }, { merge: true }); return n; });
    }
    async function configSla() {
        const s = await db.collection('inboxConfig').doc('sla').get();
        const d = s.exists ? s.data() : {};
        return { primera: { urgent: 10, high: 30, normal: 60, low: 240, ...((d && d.primeraRespuestaMin) || {}) }, resolucion: { urgent: 240, high: 480, normal: 1440, low: 2880, ...((d && d.resolucionMin) || {}) } };
    }

    // ------------------------------------------------------------------ push interno
    function tokensDeDoc(data) {
        const out = [], vistos = new Set();
        const mapa = (data && data.fcmTokens && typeof data.fcmTokens === 'object') ? data.fcmTokens : {};
        for (const v of Object.values(mapa)) { const t = v && v.token; if (t && !vistos.has(t)) { vistos.add(t); out.push(t); } }
        if (data && data.fcmToken && !vistos.has(data.fcmToken)) out.push(data.fcmToken);
        return out;
    }
    async function pushA(emails, title, body, url) {
        for (const email of [...new Set((emails || []).filter(Boolean))]) {
            try {
                const s = await db.collection('usuarios').doc(email).get(); if (!s.exists) continue;
                for (const token of tokensDeDoc(s.data())) {
                    const link = BASE_URL + (url || 'ops/inbox.html');
                    try { await getMessaging().send({ token, notification: { title, body }, data: { title, body, url: url || 'ops/inbox.html' }, webpush: { notification: { title, body, icon: BASE_URL + 'logo.png' }, fcmOptions: { link } } }); }
                    catch (e) { console.warn('push inbox', email, e && e.code); }
                }
            } catch (e) { console.warn('pushA', email, e && e.message); }
        }
    }
    async function emailsPorNivel(...niveles) {
        const snap = await db.collection('usuarios').get(); const out = [];
        snap.docs.forEach((d) => { const r = d.data().rol; const rs = Array.isArray(r) ? r : [r]; if (d.data().activo === false) return; if (rs.includes('admin') || rs.some((x) => niveles.includes(x))) out.push(d.id); });
        return out;
    }
    async function emailsDeEquipo(equipoId) {
        if (!equipoId) return [];
        const s = await db.collection('inboxEquipos').doc(equipoId).get();
        return s.exists && Array.isArray(s.data().miembros) ? s.data().miembros : [];
    }

    // ------------------------------------------------------------------ contactos
    // Identidad → contacto. Id determinista por identidad (wa_<dígitos>, ig_<id>, em_<hash>) y, si
    // ese contacto fue FUSIONADO en otro, se sigue el puntero `fusionadoEn`.
    async function contactoPorIdentidad(canal, valor, datos) {
        const id = canal === 'whatsapp' ? 'wa_' + soloDigitos(valor) : canal === 'instagram' ? 'ig_' + soloDigitos(valor) : 'em_' + crypto.createHash('sha1').update(String(valor).toLowerCase()).digest('hex').slice(0, 20);
        const ref = db.collection('inboxContactos').doc(id);
        const s = await ref.get();
        if (s.exists) {
            const d = s.data();
            if (d.fusionadoEn) { const f = await db.collection('inboxContactos').doc(d.fusionadoEn).get(); if (f.exists) { await f.ref.set({ ultimoContacto: ahora() }, { merge: true }); return { id: f.id, ...f.data() }; } }
            const upd = { ultimoContacto: ahora() };
            if (datos && datos.nombrePerfil && !d.nombre) upd.nombre = datos.nombrePerfil;
            if (datos && datos.nombrePerfil) upd['canales.' + canal + '.nombrePerfil'] = datos.nombrePerfil;
            if (datos && datos.username) upd['canales.' + canal + '.username'] = datos.username;
            await ref.set(upd, { merge: true });
            return { id, ...d, ...upd };
        }
        const nuevo = {
            nombre: (datos && datos.nombrePerfil) || '', telefono: canal === 'whatsapp' ? '+' + soloDigitos(valor) : '', email: canal === 'email' ? String(valor).toLowerCase() : '',
            empresa: '', tags: [], notas: '', instagramId: canal === 'instagram' ? String(valor) : '',
            canales: { [canal]: { id: String(valor), nombrePerfil: (datos && datos.nombrePerfil) || '', username: (datos && datos.username) || '' } },
            identidades: [{ canal, valor: String(valor) }],
            creado: ahora(), actualizado: ahora(), ultimoContacto: ahora(), fusionadoEn: null, posiblesDuplicados: [],
            buscar: tokens(datos && datos.nombrePerfil, valor, canal === 'whatsapp' ? '+' + soloDigitos(valor) : '')
        };
        await ref.set(nuevo);
        await estadistica({ contactosNuevos: 1 });
        // Sugerencia de coincidencia (NUNCA fusión automática): mismo nombre de perfil en otro contacto,
        // o mismo teléfono/email en un contacto creado a mano (sin identidad de canal).
        if (nuevo.nombre || nuevo.telefono || nuevo.email) {
            try {
                let otros = new Set();
                if (nuevo.nombre) (await db.collection('inboxContactos').where('nombre', '==', nuevo.nombre).limit(5).get()).docs.forEach((d) => otros.add(d.id));
                if (nuevo.telefono) (await db.collection('inboxContactos').where('telefono', '==', nuevo.telefono).limit(5).get()).docs.forEach((d) => otros.add(d.id));
                if (nuevo.email) (await db.collection('inboxContactos').where('email', '==', nuevo.email).limit(5).get()).docs.forEach((d) => otros.add(d.id));
                otros.delete(id);
                otros = [...otros];
                if (otros.length) { await ref.set({ posiblesDuplicados: otros }, { merge: true }); for (const o of otros) await db.collection('inboxContactos').doc(o).set({ posiblesDuplicados: FieldValue.arrayUnion(id) }, { merge: true }); }
            } catch (e) { console.warn('duplicados', e && e.message); }
        }
        return { id, ...nuevo };
    }

    // ------------------------------------------------------------------ conversaciones
    // Conversación abierta de un contacto en un canal (puntero `conversacionAbierta.<canal>` en el
    // contacto). Si está cerrada/resuelta hace < 72 h se REABRE; si no, se crea una nueva.
    async function conversacionPara(contacto, canal, canalId, extra) {
        const refC = db.collection('inboxContactos').doc(contacto.id);
        const abiertaId = contacto.conversacionAbierta && contacto.conversacionAbierta[canal];
        if (abiertaId) {
            const s = await db.collection('inboxConversaciones').doc(abiertaId).get();
            if (s.exists) {
                const d = s.data();
                if (!['closed', 'resolved'].includes(d.estado)) return { id: s.id, ...d, nueva: false };
                if (Date.now() - msDe(d.actualizado) < 72 * 3600000) {
                    await s.ref.set({ estado: 'open', reabiertaAt: ahora(), resueltaAt: null, resolucionSeg: null, actualizado: ahora() }, { merge: true });
                    await evento(s.id, 'reabierta', null, 'El cliente volvió a escribir');
                    return { id: s.id, ...d, estado: 'open', nueva: false };
                }
            }
        }
        const numero = await siguienteNumero();
        const sla = await configSla();
        const prioridad = 'normal';
        const ref = db.collection('inboxConversaciones').doc();
        const data = {
            numero, contactoId: contacto.id, contactoNombre: contacto.nombre || '', contactoTelefono: contacto.telefono || '', contactoEmail: contacto.email || '',
            canal, canalId: canalId || null, estado: 'open', prioridad, asignadoA: null, asignadoNombre: null, equipoId: null, tags: [],
            ultimoMensaje: null, ultimoEntranteAt: null, ultimoSalienteAt: null, ventanaHasta: null, noLeidos: 0,
            primeraRespuestaAt: null, primeraRespuestaSeg: null, resueltaAt: null, resolucionSeg: null,
            contadorEntrantes: 0, contadorSalientes: 0, historialAgentes: [],
            sla: { objetivoPrimeraMin: sla.primera[prioridad], objetivoResolucionMin: sla.resolucion[prioridad], vencePrimeraAt: Timestamp.fromMillis(Date.now() + sla.primera[prioridad] * 60000), venceResolucionAt: Timestamp.fromMillis(Date.now() + sla.resolucion[prioridad] * 60000), primeraVencida: false, resolucionVencida: false },
            ia: null, creado: ahora(), actualizado: ahora(), buscar: tokens('#' + numero, contacto.nombre, contacto.telefono, contacto.email, ...(contacto.tags || [])),
            ...(extra || {})
        };
        await ref.set(data);
        await refC.set({ ['conversacionAbierta.' + canal]: ref.id }, { merge: true });
        await evento(ref.id, 'nueva', null, 'Nueva conversación por ' + canal);
        await estadistica({ conversacionesNuevas: 1, ['porCanal.' + canal]: 1 });
        return { id: ref.id, ...data, nueva: true };
    }

    // Modelo unificado de mensaje (independiente del canal). Los campos siguen la abstracción pedida.
    function mensajeBase(conv, o) {
        return {
            conversation_id: conv.id, contact_id: conv.contactoId, channel: conv.canal,
            direction: o.direction, sender_type: o.sender_type, sender_id: o.sender_id || null, sender_name: o.sender_name || null,
            external_message_id: o.external_message_id || null, content: o.content || '', message_type: o.message_type || 'text',
            media: o.media || null, status: o.status || 'received', created_at: o.created_at || ahora(), delivered_at: null, read_at: null, failed_at: null, error: null,
            reply_to: o.reply_to || null, reactions: {}, is_internal_note: false, metadata: o.metadata || {}
        };
    }
    async function guardarMensaje(conv, msg, docId) {
        const col = db.collection('inboxConversaciones').doc(conv.id).collection('mensajes');
        const ref = docId ? col.doc(docId) : col.doc();
        if (docId) { try { await ref.create(msg); } catch (e) { if (e && e.code === 6) return null; throw e; } } else await ref.set(msg);   // code 6 = ALREADY_EXISTS (webhook repetido)
        if (msg.external_message_id) await db.collection('inboxIndiceMensajes').doc(idExterno(msg.external_message_id)).set({ conversacionId: conv.id, mensajeId: ref.id, canal: conv.canal }, { merge: true });
        return ref.id;
    }
    const idExterno = (s) => String(s).replace(/\//g, '_').slice(0, 1400);
    function resumenTexto(msg) {
        if (msg.message_type === 'text') return String(msg.content || '').slice(0, 160);
        const m = { image: '📷 Imagen', video: '🎥 Video', audio: '🎤 Audio', document: '📄 Documento', sticker: '🩵 Sticker', location: '📍 Ubicación', contacts: '👤 Contacto', interactive: '🔘 ' + (msg.content || 'Respuesta'), button: '🔘 ' + (msg.content || 'Botón'), template: '📋 ' + (msg.content || 'Plantilla'), reaction: '👍 Reacción', unsupported: '⚠️ Mensaje no soportado', order: '🛒 Pedido' };
        return (m[msg.message_type] || msg.message_type) + (msg.media && msg.media.caption ? ' · ' + String(msg.media.caption).slice(0, 120) : '');
    }

    // ------------------------------------------------------------------ media de WhatsApp → Storage
    // Meta entrega una URL temporal (~5 min) que exige el token: se descarga y se guarda en el bucket
    // del proyecto (inbox/{conv}/{msg}.ext) con un token de descarga tipo Firebase (misma forma de URL
    // que el resto de la plataforma). Best-effort: si falla, el mensaje queda con media.pendiente.
    async function descargarMediaWA(mediaId, token, convId, msgId, mime) {
        const info = await graph('/' + mediaId, { method: 'GET' }, token);
        const r = await fetch(info.url, { headers: { 'Authorization': 'Bearer ' + token } });
        if (!r.ok) throw new Error('descarga media ' + r.status);
        const buf = Buffer.from(await r.arrayBuffer());
        const ext = ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4', 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/aac': 'aac', 'audio/amr': 'amr', 'application/pdf': 'pdf' })[String(mime || info.mime_type).split(';')[0]] || 'bin';
        const bucket = getStorage().bucket();
        const path = 'inbox/' + convId + '/' + msgId + '.' + ext;
        const dtoken = crypto.randomUUID();
        await bucket.file(path).save(buf, { metadata: { contentType: info.mime_type || mime || 'application/octet-stream', metadata: { firebaseStorageDownloadTokens: dtoken } } });
        return { url: 'https://firebasestorage.googleapis.com/v0/b/' + bucket.name + '/o/' + encodeURIComponent(path) + '?alt=media&token=' + dtoken, path, size: buf.length, mime_type: info.mime_type || mime };
    }

    // ------------------------------------------------------------------ WEBHOOK de Meta (WhatsApp + Instagram)
    // Un solo endpoint. GET = verificación (hub.challenge). POST = eventos, firmados con
    // X-Hub-Signature-256 (HMAC-SHA256 del cuerpo crudo con el App Secret). Responde 200 SIEMPRE y rápido
    // (si no, Meta reintenta y desactiva el webhook); el trabajo pesado se hace igual dentro del handler
    // porque Cloud Functions termina la instancia al responder — por eso se procesa antes de responder,
    // pero con try/catch por evento para que un evento raro no tumbe los demás.
    const inboxWebhookMeta = onRequest({ secrets: [waToken, waAppSecret, waVerifyToken], timeoutSeconds: 60, memory: '512MiB' }, async (req, res) => {
        if (req.method === 'GET') {
            if (req.query['hub.mode'] === 'subscribe' && req.query['hub.verify_token'] === waVerifyToken.value().trim()) { res.status(200).send(req.query['hub.challenge']); return; }
            res.status(403).send('verify token incorrecto'); return;
        }
        if (req.method !== 'POST') { res.status(405).send('POST'); return; }
        const firma = req.get('x-hub-signature-256') || '';
        const esperado = 'sha256=' + crypto.createHmac('sha256', waAppSecret.value().trim()).update(req.rawBody || Buffer.from('')).digest('hex');
        if (firma.length !== esperado.length || !crypto.timingSafeEqual(Buffer.from(firma), Buffer.from(esperado))) { console.warn('webhook: firma inválida'); res.status(401).send('firma'); return; }
        const body = req.body || {};
        try {
            if (body.object === 'whatsapp_business_account') await procesarWhatsapp(body, waToken.value().trim());
            else if (body.object === 'instagram') await procesarInstagram(body, waToken.value().trim());
            else console.log('webhook objeto ignorado', body.object);
        } catch (e) { console.error('webhook', e); }
        res.status(200).send('EVENT_RECEIVED');
    });

    async function procesarWhatsapp(body, token) {
        for (const entry of body.entry || []) for (const ch of entry.changes || []) {
            const v = ch.value || {};
            try {
                if (ch.field === 'messages') {
                    const nombres = {}; (v.contacts || []).forEach((c) => { nombres[c.wa_id] = c.profile && c.profile.name; });
                    const phoneNumberId = v.metadata && v.metadata.phone_number_id;
                    for (const m of v.messages || []) { try { await entranteWA(m, nombres[m.from], phoneNumberId, token); } catch (e) { console.error('entranteWA', m && m.id, e); } }
                    for (const st of v.statuses || []) { try { await estadoWA(st); } catch (e) { console.error('estadoWA', st && st.id, e); } }
                    for (const er of v.errors || []) console.warn('webhook errors', JSON.stringify(er));
                } else if (ch.field === 'smb_message_echoes') {
                    // COEXISTENCIA: mensajes que el equipo mandó desde la app WhatsApp Business del teléfono.
                    for (const m of v.message_echoes || []) { try { await ecoWA(m, v.metadata && v.metadata.phone_number_id, token); } catch (e) { console.error('ecoWA', m && m.id, e); } }
                } else if (ch.field === 'history') {
                    // COEXISTENCIA: historial del teléfono (hasta 180 días), llega en trozos con fase/progreso.
                    for (const h of v.history || []) { try { await historialWA(h, v.metadata || {}, token); } catch (e) { console.error('historialWA', e); } }
                    for (const er of v.errors || []) { console.warn('history error', JSON.stringify(er)); if (er.code === 2593109) await db.collection('inboxCanales').doc('whatsapp').set({ historial: { rechazado: true, error: er.message || er.title || 'El negocio no compartió el historial desde la app', at: ahora() } }, { merge: true }); }
                } else if (ch.field === 'smb_app_state_sync') {
                    // COEXISTENCIA: agenda de contactos del teléfono (add = nuevo o editado, remove = borrado).
                    for (const st of v.state_sync || []) { try { await agendaWA(st); } catch (e) { console.error('agendaWA', e); } }
                    await db.collection('inboxCanales').doc('whatsapp').set({ agenda: { ultimoLote: (v.state_sync || []).length, at: ahora() } }, { merge: true });
                } else if (ch.field === 'message_template_status_update') {
                    // Aprobada / rechazada / pausada: se refleja en inboxPlantillas por id de plantilla.
                    const q = await db.collection('inboxPlantillas').where('metaId', '==', String(v.message_template_id)).limit(1).get();
                    const upd = { estado: v.event, motivoRechazo: v.reason || null, estadoActualizado: ahora() };
                    if (v.event === 'APPROVED') upd.aprobadaAt = ahora();
                    if (!q.empty) await q.docs[0].ref.set(upd, { merge: true });
                    else await db.collection('inboxPlantillas').doc(String(v.message_template_id)).set({ metaId: String(v.message_template_id), nombre: v.message_template_name, idioma: v.message_template_language, ...upd }, { merge: true });
                } else if (ch.field === 'phone_number_quality_update' || ch.field === 'phone_number_name_update') {
                    await db.collection('inboxCanales').doc('whatsapp').set({ calidad: v.current_limit || null, eventoCalidad: v.event || null, actualizadoMeta: ahora() }, { merge: true });
                } else if (ch.field === 'account_update' || ch.field === 'account_review_update') {
                    await db.collection('inboxCanales').doc('whatsapp').set({ eventoCuenta: v.event || v.decision || null, actualizadoMeta: ahora() }, { merge: true });
                }
            } catch (e) { console.error('cambio', ch.field, e); }
        }
    }

    // Mensaje ENTRANTE de WhatsApp → contacto → conversación → mensaje unificado.
    async function entranteWA(m, nombrePerfil, phoneNumberId, token) {
        const contacto = await contactoPorIdentidad('whatsapp', m.from, { nombrePerfil });
        // Reacción: no es un mensaje nuevo, se cuelga del mensaje reaccionado.
        if (m.type === 'reaction') {
            const idx = await db.collection('inboxIndiceMensajes').doc(idExterno(m.reaction.message_id)).get();
            if (idx.exists) {
                const { conversacionId, mensajeId } = idx.data();
                const ref = db.collection('inboxConversaciones').doc(conversacionId).collection('mensajes').doc(mensajeId);
                if (m.reaction.emoji) await ref.set({ ['reactions.' + m.from]: { emoji: m.reaction.emoji, at: ahora() } }, { merge: true });
                else await ref.set({ ['reactions.' + m.from]: FieldValue.delete() }, { merge: true });
                await db.collection('inboxConversaciones').doc(conversacionId).set({ actualizado: ahora() }, { merge: true });
            }
            return;
        }
        const conv = await conversacionPara(contacto, 'whatsapp', phoneNumberId);
        const ts = m.timestamp ? Timestamp.fromMillis(Number(m.timestamp) * 1000) : ahora();
        const { content, media, message_type, metadata } = contenidoWA(m);
        if (m.context && m.context.id) { const idx = await db.collection('inboxIndiceMensajes').doc(idExterno(m.context.id)).get(); if (idx.exists) metadata.reply_to_local = idx.data().mensajeId; }
        const msg = mensajeBase(conv, { direction: 'inbound', sender_type: 'contact', sender_id: contacto.id, sender_name: contacto.nombre || nombrePerfil || m.from, external_message_id: m.id, content, message_type, media, status: 'received', created_at: ts, reply_to: (m.context && m.context.id) || null, metadata });
        const docId = await guardarMensaje(conv, msg, 'wa_' + idExterno(m.id));
        if (!docId) return;   // ya lo teníamos (Meta reintentó el webhook)
        await guardarMediaSiHace(media, token, conv.id, docId);
        const ventana = Timestamp.fromMillis(msDe(ts) + VENTANA_MS);
        await db.collection('inboxConversaciones').doc(conv.id).set({
            ultimoMensaje: { texto: resumenTexto(msg), tipo: message_type, direccion: 'inbound', at: ts, de: msg.sender_name },
            ultimoEntranteAt: ts, ventanaHasta: ventana, ultimoEntranteExtId: m.id, noLeidos: FieldValue.increment(1), contadorEntrantes: FieldValue.increment(1), actualizado: ahora(),
            contactoNombre: contacto.nombre || nombrePerfil || conv.contactoNombre || '',
            ...(conv.estado === 'waiting_customer' ? { estado: 'waiting_agent' } : {})
        }, { merge: true });
        await estadistica({ entrantes: 1, ['entrantesPorCanal.whatsapp']: 1 });
    }

    // Contenido de un mensaje de WhatsApp (entrante, eco o historial) → {content, media, message_type, metadata}.
    function contenidoWA(m) {
        let content = '', media = null, message_type = m.type || 'unknown', metadata = {};
        if (m.type === 'text') content = (m.text && m.text.body) || '';
        else if (['image', 'video', 'audio', 'document', 'sticker'].includes(m.type)) { const x = m[m.type] || {}; media = { id: x.id, mime_type: x.mime_type, sha256: x.sha256, caption: x.caption || '', filename: x.filename || '', voice: !!x.voice, animated: !!x.animated, pendiente: !!x.id }; content = x.caption || ''; }
        else if (m.type === 'location') { media = { latitude: m.location.latitude, longitude: m.location.longitude, name: m.location.name || '', address: m.location.address || '' }; content = m.location.name || (m.location.latitude + ', ' + m.location.longitude); }
        else if (m.type === 'contacts') { media = { contacts: m.contacts }; content = (m.contacts || []).map((c) => (c.name && c.name.formatted_name) || '').filter(Boolean).join(', '); }
        else if (m.type === 'interactive') { const r = m.interactive.button_reply || m.interactive.list_reply || {}; content = r.title || ''; metadata.interactive = { tipo: m.interactive.type, id: r.id, title: r.title, description: r.description }; }
        else if (m.type === 'button') { content = m.button.text; metadata.button = { payload: m.button.payload }; }
        else if (m.type === 'media_placeholder') { message_type = 'unsupported'; content = '📎 Archivo del historial (Meta solo entrega los de los últimos 14 días)'; }
        else if (m.type === 'order') { content = 'Pedido del catálogo'; metadata.order = m.order; }
        else if (m.type === 'system') { content = (m.system && m.system.body) || 'Evento del sistema'; metadata.system = m.system; }
        else { message_type = 'unsupported'; content = 'Mensaje no soportado (' + (m.type || '?') + ')'; metadata.errors = m.errors || null; }
        if (m.context) { metadata.context = m.context; }
        if (m.referral) metadata.referral = m.referral;
        return { content, media, message_type, metadata };
    }
    async function guardarMediaSiHace(media, token, convId, docId) {
        if (!(media && media.id)) return;
        try { const f = await descargarMediaWA(media.id, token, convId, docId, media.mime_type); await db.collection('inboxConversaciones').doc(convId).collection('mensajes').doc(docId).set({ media: { ...media, ...f, pendiente: false } }, { merge: true }); }
        catch (e) { console.warn('media', media.id, e && e.message); }
    }

    // ECO (coexistencia): el equipo respondió desde la app del teléfono. Se registra como saliente
    // del "teléfono" (no sabemos qué persona lo escribió: la app no lo dice), cuenta como respuesta
    // de la empresa (primera respuesta, ventana no cambia) y NO dispara reglas ni IA.
    async function ecoWA(m, phoneNumberId, token) {
        const contacto = await contactoPorIdentidad('whatsapp', m.to, {});
        const conv = await conversacionPara(contacto, 'whatsapp', phoneNumberId);
        const ts = m.timestamp ? Timestamp.fromMillis(Number(m.timestamp) * 1000) : ahora();
        const c = contenidoWA(m);
        const msg = mensajeBase(conv, { direction: 'outbound', sender_type: 'system', sender_id: 'telefono', sender_name: '📱 App del teléfono', external_message_id: m.id, content: c.content, message_type: c.message_type, media: c.media, status: 'sent', created_at: ts, reply_to: (m.context && m.context.id) || null, metadata: { ...c.metadata, eco: true } });
        const docId = await guardarMensaje(conv, msg, 'wa_' + idExterno(m.id));
        if (!docId) return;
        await guardarMediaSiHace(c.media, token, conv.id, docId);
        const upd = { ultimoMensaje: { texto: resumenTexto(msg), tipo: c.message_type, direccion: 'outbound', at: ts, de: 'App del teléfono' }, ultimoSalienteAt: ts, contadorSalientes: FieldValue.increment(1), actualizado: ahora(), ultimoRespondioPor: 'telefono', ultimoRespondioNombre: 'App del teléfono', noLeidos: 0 };
        if (!conv.primeraRespuestaAt) { upd.primeraRespuestaAt = ts; upd.primeraRespuestaSeg = Math.max(0, Math.round((msDe(ts) - msDe(conv.creado)) / 1000)); upd.primeraRespuestaPor = 'telefono'; }
        if (['open', 'waiting_agent', 'pending'].includes(conv.estado)) upd.estado = 'waiting_customer';
        await db.collection('inboxConversaciones').doc(conv.id).set(upd, { merge: true });
        await estadistica({ salientes: 1, salientesTelefono: 1, ['salientesPorCanal.whatsapp']: 1 });
    }

    // HISTORIAL (coexistencia): hilos del teléfono. Un hilo = un contacto; se vuelca en su conversación
    // (se crea una si no hay). Se usa set+merge (no create) porque Meta manda primero un
    // media_placeholder y después otro webhook con el mismo id y el archivo. Nada de esto suma
    // no leídos, ni dispara reglas/IA (metadata.historial = true), ni mueve la ventana de 24 h
    // salvo que el mensaje sea más reciente que lo que ya tenía la conversación.
    async function historialWA(h, metadata, token) {
        const negocio = soloDigitos(metadata.display_phone_number || '');
        const meta = h.metadata || {};
        await db.collection('inboxCanales').doc('whatsapp').set({ historial: { fase: meta.phase ?? null, trozo: meta.chunk_order ?? null, progreso: meta.progress ?? null, at: ahora(), rechazado: false } }, { merge: true });
        for (const th of h.threads || []) {
            const contacto = await contactoPorIdentidad('whatsapp', th.id, {});
            const msgs = (th.messages || []).slice().sort((a, b) => Number(a.timestamp) - Number(b.timestamp));
            if (!msgs.length) continue;
            const ultimoTs = Number(msgs[msgs.length - 1].timestamp) * 1000;
            const conv = await conversacionPara(contacto, 'whatsapp', metadata.phone_number_id, { estado: Date.now() - ultimoTs > 7 * 86400000 ? 'closed' : 'open', importadaDelTelefono: true });
            const convRef = db.collection('inboxConversaciones').doc(conv.id);
            let entrantes = 0, salientes = 0, ultimoEntrante = 0, ultimo = null;
            for (const m of msgs) {
                const saliente = negocio && soloDigitos(m.from) === negocio;
                const ts = Timestamp.fromMillis(Number(m.timestamp) * 1000);
                const c = contenidoWA(m);
                const stMeta = ((m.history_context && m.history_context.status) || '').toLowerCase();
                const status = saliente ? ({ delivered: 'delivered', read: 'read', played: 'read', sent: 'sent', pending: 'accepted', error: 'failed' }[stMeta] || 'sent') : 'received';
                const msg = mensajeBase(conv, { direction: saliente ? 'outbound' : 'inbound', sender_type: saliente ? 'system' : 'contact', sender_id: saliente ? 'telefono' : contacto.id, sender_name: saliente ? '📱 App del teléfono (historial)' : (contacto.nombre || m.from), external_message_id: m.id, content: c.content, message_type: c.message_type, media: c.media, status, created_at: ts, reply_to: (m.context && m.context.id) || null, metadata: { ...c.metadata, historial: true, fase: meta.phase ?? null } });
                const docId = 'wa_' + idExterno(m.id);
                const ref = convRef.collection('mensajes').doc(docId);
                const previo = await ref.get();
                if (previo.exists && !(previo.data().message_type === 'unsupported' && c.message_type !== 'unsupported')) continue;   // ya estaba (salvo placeholder → archivo real)
                await ref.set(msg, { merge: true });
                await db.collection('inboxIndiceMensajes').doc(idExterno(m.id)).set({ conversacionId: conv.id, mensajeId: docId, canal: 'whatsapp' }, { merge: true });
                await guardarMediaSiHace(c.media, token, conv.id, docId);
                if (saliente) salientes++; else { entrantes++; ultimoEntrante = Math.max(ultimoEntrante, msDe(ts)); }
                if (!ultimo || msDe(ts) > msDe(ultimo.at)) ultimo = { texto: resumenTexto(msg), tipo: c.message_type, direccion: saliente ? 'outbound' : 'inbound', at: ts, de: saliente ? 'App del teléfono' : (contacto.nombre || m.from) };
            }
            const cur = (await convRef.get()).data() || {};
            const upd = { contadorEntrantes: FieldValue.increment(entrantes), contadorSalientes: FieldValue.increment(salientes), actualizado: ahora() };
            if (ultimo && (!cur.ultimoMensaje || msDe(ultimo.at) > msDe(cur.ultimoMensaje.at))) upd.ultimoMensaje = ultimo;
            if (ultimoEntrante && (!cur.ultimoEntranteAt || ultimoEntrante > msDe(cur.ultimoEntranteAt))) { upd.ultimoEntranteAt = Timestamp.fromMillis(ultimoEntrante); upd.ventanaHasta = Timestamp.fromMillis(ultimoEntrante + VENTANA_MS); }
            await convRef.set(upd, { merge: true });
        }
    }

    // AGENDA (coexistencia): contactos del teléfono. Solo completa el nombre si el contacto no lo tenía
    // y guarda el nombre de la agenda aparte (canales.whatsapp.nombreAgenda). Borrar en el teléfono
    // NO borra aquí (el CRM conserva el historial).
    async function agendaWA(st) {
        if (st.type !== 'contact' || !st.contact || !st.contact.phone_number) return;
        const tel = soloDigitos(st.contact.phone_number); if (tel.length < 8) return;
        if (st.action === 'remove') { await db.collection('inboxContactos').doc('wa_' + tel).set({ 'canales.whatsapp.nombreAgenda': FieldValue.delete() }, { merge: true }).catch(() => { }); return; }
        const nombre = st.contact.full_name || st.contact.first_name || '';
        const c = await contactoPorIdentidad('whatsapp', tel, { nombrePerfil: '' });
        const upd = { 'canales.whatsapp.nombreAgenda': nombre, buscar: FieldValue.arrayUnion(...tokens(nombre)) };
        if (!c.nombre && nombre) upd.nombre = nombre;
        await db.collection('inboxContactos').doc(c.id).set(upd, { merge: true });
        if (!c.nombre && nombre) { const q = await db.collection('inboxConversaciones').where('contactoId', '==', c.id).get(); for (const d of q.docs) await d.ref.set({ contactoNombre: nombre }, { merge: true }); }
    }

    // Estado de un mensaje SALIENTE (sent / delivered / read / failed) → se actualiza el mensaje.
    async function estadoWA(st) {
        const idx = await db.collection('inboxIndiceMensajes').doc(idExterno(st.id)).get();
        if (!idx.exists) { console.log('status sin mensaje local', st.id, st.status); return; }
        const { conversacionId, mensajeId } = idx.data();
        const ts = st.timestamp ? Timestamp.fromMillis(Number(st.timestamp) * 1000) : ahora();
        const ref = db.collection('inboxConversaciones').doc(conversacionId).collection('mensajes').doc(mensajeId);
        const cur = await ref.get(); const rango = { accepted: 0, sent: 1, delivered: 2, read: 3, failed: 9 };
        const upd = {};
        if (st.status === 'failed') { upd.status = 'failed'; upd.failed_at = ts; upd.error = (st.errors || []).map((e) => (ERRORES_META[e.code] || e.title || e.message || '') + ' (' + e.code + ')').join(' · ') || 'Fallo'; }
        else if ((rango[st.status] || 0) >= (rango[(cur.exists && cur.data().status) || 'accepted'] || 0)) { upd.status = st.status; if (st.status === 'delivered') upd.delivered_at = ts; if (st.status === 'read') { upd.read_at = ts; if (!(cur.exists && cur.data().delivered_at)) upd.delivered_at = ts; } }
        if (st.conversation) upd['metadata.meta_conversation'] = { id: st.conversation.id, origen: st.conversation.origin && st.conversation.origin.type, expira: st.conversation.expiration_timestamp ? Timestamp.fromMillis(Number(st.conversation.expiration_timestamp) * 1000) : null };
        if (st.pricing) upd['metadata.pricing'] = st.pricing;
        if (Object.keys(upd).length) await ref.set(upd, { merge: true });
        if (st.status === 'failed') await db.collection('inboxConversaciones').doc(conversacionId).set({ ultimoFallo: { at: ts, error: upd.error, mensajeId }, actualizado: ahora() }, { merge: true });
    }

    // Instagram Messaging API (misma app de Meta, objeto 'instagram'): entry[].messaging[]
    // {sender:{id}, recipient:{id}, timestamp(ms), message:{mid,text,attachments[],is_echo,reply_to}}.
    // Requiere cuenta profesional de Instagram vinculada al Business Manager y el permiso
    // instagram_business_manage_messages (App Review). Solo se cubre DM; los comentarios entrarían por
    // el campo `comments` (respuesta privada: POST /{ig-user-id}/messages con recipient.comment_id).
    async function procesarInstagram(body, token) {
        for (const entry of body.entry || []) {
            const igUserId = entry.id;
            for (const ev of entry.messaging || []) {
                try {
                    if (ev.message && !ev.message.is_echo) {
                        const senderId = ev.sender.id;
                        let perfil = {}; try { perfil = await graph('/' + senderId + '?fields=name,username', { method: 'GET' }, token); } catch (_) { }
                        const contacto = await contactoPorIdentidad('instagram', senderId, { nombrePerfil: perfil.name || perfil.username || '', username: perfil.username || '' });
                        const conv = await conversacionPara(contacto, 'instagram', igUserId);
                        const ts = ev.timestamp ? Timestamp.fromMillis(Number(ev.timestamp)) : ahora();
                        const att = (ev.message.attachments || [])[0];
                        const message_type = att ? ({ image: 'image', video: 'video', audio: 'audio', file: 'document', share: 'text', story_mention: 'text', reel: 'video', ig_reel: 'video' }[att.type] || 'unsupported') : 'text';
                        const media = att ? { url: att.payload && att.payload.url, mime_type: null, tipoIg: att.type, pendiente: false } : null;
                        const msg = mensajeBase(conv, { direction: 'inbound', sender_type: 'contact', sender_id: contacto.id, sender_name: contacto.nombre || senderId, external_message_id: ev.message.mid, content: ev.message.text || (att ? att.type : ''), message_type, media, status: 'received', created_at: ts, reply_to: (ev.message.reply_to && ev.message.reply_to.mid) || null, metadata: { instagram: { igUserId } } });
                        const docId = await guardarMensaje(conv, msg, 'ig_' + idExterno(ev.message.mid));
                        if (!docId) continue;
                        // Instagram también tiene ventana de 24 h (extendible a 7 días con la etiqueta HUMAN_AGENT, requiere permiso aparte).
                        await db.collection('inboxConversaciones').doc(conv.id).set({ ultimoMensaje: { texto: resumenTexto(msg), tipo: message_type, direccion: 'inbound', at: ts, de: msg.sender_name }, ultimoEntranteAt: ts, ventanaHasta: Timestamp.fromMillis(msDe(ts) + VENTANA_MS), noLeidos: FieldValue.increment(1), contadorEntrantes: FieldValue.increment(1), actualizado: ahora(), contactoNombre: contacto.nombre || conv.contactoNombre || '', ...(conv.estado === 'waiting_customer' ? { estado: 'waiting_agent' } : {}) }, { merge: true });
                        await estadistica({ entrantes: 1, ['entrantesPorCanal.instagram']: 1 });
                    } else if (ev.read) {
                        // Lectura del cliente: marca leídos los salientes anteriores a ese instante (Instagram no da id por mensaje).
                        const q = await db.collection('inboxConversaciones').where('canal', '==', 'instagram').where('contactoId', '==', 'ig_' + soloDigitos(ev.sender.id)).limit(1).get();
                        if (!q.empty) { const ms = await q.docs[0].ref.collection('mensajes').where('direction', '==', 'outbound').where('status', 'in', ['accepted', 'sent', 'delivered']).get(); for (const d of ms.docs) await d.ref.set({ status: 'read', read_at: ahora() }, { merge: true }); }
                    }
                } catch (e) { console.error('instagram ev', e); }
            }
        }
    }

    // ------------------------------------------------------------------ ENVIAR (agente → cliente)
    // POST { conversacionId, tipo:'text'|'image'|'video'|'audio'|'document'|'location'|'contacts'|
    //        'interactive'|'template'|'reaction', texto, media:{url,caption,filename}, plantilla:{nombre,
    //        idioma, parametros:[...], header?}, interactive:{...}, responderA: mensajeId, ubicacion, emoji }
    // Reglas: solo niveles owner/admin/supervisor/agente; fuera de la ventana de 24 h SOLO plantilla
    // (WhatsApp) — se verifica aquí y además Meta lo rechaza (131047). El mensaje se escribe con el
    // AGENTE como remitente interno (sender_id = su email); el cliente solo ve el número de la empresa.
    const inboxEnviar = onRequest({ secrets: [waToken], cors: true, timeoutSeconds: 60 }, async (req, res) => {
        if (req.method !== 'POST') { res.status(405).json({ error: 'POST' }); return; }
        const q = await quienLlama(req);
        if (!puedeEnviar(q)) { res.status(403).json({ error: 'Tu rol no permite enviar mensajes en el inbox.' }); return; }
        const b = req.body || {};
        try {
            const convRef = db.collection('inboxConversaciones').doc(String(b.conversacionId || ''));
            const cs = await convRef.get(); if (!cs.exists) { res.status(404).json({ error: 'conversación no existe' }); return; }
            const conv = { id: cs.id, ...cs.data() };
            if (['closed'].includes(conv.estado) && b.tipo !== 'template') { res.status(400).json({ error: 'La conversación está cerrada: reábrela para escribir.' }); return; }
            const tipo = b.tipo || 'text';
            const ventanaAbierta = conv.ventanaHasta && msDe(conv.ventanaHasta) > Date.now();
            if ((conv.canal === 'whatsapp' || conv.canal === 'instagram') && !ventanaAbierta && tipo !== 'template') {
                res.status(400).json({ error: conv.canal === 'whatsapp' ? 'Fuera de la ventana de 24 h: el cliente no ha escrito en las últimas 24 horas. Envía una plantilla aprobada para retomar la conversación.' : 'Fuera de la ventana de 24 h de Instagram.', codigo: 'ventana' }); return;
            }
            if (conv.canal === 'instagram' && tipo !== 'text' && tipo !== 'image') { res.status(400).json({ error: 'Por Instagram esta versión solo envía texto e imágenes.' }); return; }
            const canal = await db.collection('inboxCanales').doc(conv.canal).get();
            const cfg = canal.exists ? canal.data() : {};
            let payload, content = '', media = null, message_type = tipo, metadata = {};
            const to = conv.canal === 'whatsapp' ? soloDigitos(conv.contactoTelefono) : (conv.contactoId || '').replace(/^ig_/, '');
            if (tipo === 'text') { content = String(b.texto || '').trim(); if (!content) { res.status(400).json({ error: 'texto vacío' }); return; } payload = { type: 'text', text: { preview_url: true, body: content } }; }
            else if (['image', 'video', 'audio', 'document', 'sticker'].includes(tipo)) { const m = b.media || {}; if (!m.url) { res.status(400).json({ error: 'falta media.url' }); return; } media = { url: m.url, caption: m.caption || '', filename: m.filename || '', mime_type: m.mime_type || null }; content = m.caption || ''; payload = { type: tipo, [tipo]: { link: m.url, ...(m.caption && tipo !== 'audio' && tipo !== 'sticker' ? { caption: m.caption } : {}), ...(tipo === 'document' && m.filename ? { filename: m.filename } : {}) } }; }
            else if (tipo === 'location') { const u = b.ubicacion || {}; media = { latitude: Number(u.latitude), longitude: Number(u.longitude), name: u.name || '', address: u.address || '' }; content = u.name || ''; payload = { type: 'location', location: { latitude: media.latitude, longitude: media.longitude, name: media.name, address: media.address } }; }
            else if (tipo === 'contacts') { media = { contacts: b.contactos || [] }; content = 'Contacto'; payload = { type: 'contacts', contacts: b.contactos || [] }; }
            else if (tipo === 'reaction') { const idx = await convRef.collection('mensajes').doc(String(b.mensajeId || '')).get(); if (!idx.exists || !idx.data().external_message_id) { res.status(400).json({ error: 'mensaje sin id externo' }); return; } payload = { type: 'reaction', reaction: { message_id: idx.data().external_message_id, emoji: b.emoji || '' } }; content = b.emoji || ''; metadata.reaccionA = b.mensajeId; }
            else if (tipo === 'interactive') {
                const it = b.interactive || {};
                if (it.tipo === 'button') { const botones = (it.botones || []).slice(0, 3).map((x, i) => ({ type: 'reply', reply: { id: String(x.id || 'btn' + i).slice(0, 256), title: String(x.title || '').slice(0, 20) } })); payload = { type: 'interactive', interactive: { type: 'button', ...(it.header ? { header: { type: 'text', text: String(it.header).slice(0, 60) } } : {}), body: { text: String(it.body || '').slice(0, 1024) }, ...(it.footer ? { footer: { text: String(it.footer).slice(0, 60) } } : {}), action: { buttons: botones } } }; content = it.body + ' [' + botones.map((x) => x.reply.title).join(' | ') + ']'; }
                else { const secciones = (it.secciones || []).map((s) => ({ title: String(s.title || '').slice(0, 24), rows: (s.rows || []).slice(0, 10).map((r, i) => ({ id: String(r.id || 'row' + i).slice(0, 200), title: String(r.title || '').slice(0, 24), ...(r.description ? { description: String(r.description).slice(0, 72) } : {}) })) })); payload = { type: 'interactive', interactive: { type: 'list', ...(it.header ? { header: { type: 'text', text: String(it.header).slice(0, 60) } } : {}), body: { text: String(it.body || '').slice(0, 1024) }, ...(it.footer ? { footer: { text: String(it.footer).slice(0, 60) } } : {}), action: { button: String(it.boton || 'Ver opciones').slice(0, 20), sections: secciones } } }; content = it.body + ' [lista]'; }
                metadata.interactive = it;
            }
            else if (tipo === 'template') {
                const p = b.plantilla || {}; if (!p.nombre) { res.status(400).json({ error: 'falta plantilla.nombre' }); return; }
                const comps = [];
                if (p.header && p.header.tipo && p.header.tipo !== 'text') comps.push({ type: 'header', parameters: [{ type: p.header.tipo, [p.header.tipo]: { link: p.header.url } }] });
                else if (p.header && p.header.texto) comps.push({ type: 'header', parameters: [{ type: 'text', text: p.header.texto }] });
                if (Array.isArray(p.parametros) && p.parametros.length) comps.push({ type: 'body', parameters: p.parametros.map((t) => ({ type: 'text', text: String(t) })) });
                (p.botones || []).forEach((bt, i) => { if (bt && bt.tipo === 'url' && bt.texto) comps.push({ type: 'button', sub_type: 'url', index: String(bt.index != null ? bt.index : i), parameters: [{ type: 'text', text: String(bt.texto) }] }); });
                payload = { type: 'template', template: { name: p.nombre, language: { code: p.idioma || 'es' }, ...(comps.length ? { components: comps } : {}) } };
                content = p.textoRenderizado || ('Plantilla ' + p.nombre); metadata.plantilla = { nombre: p.nombre, idioma: p.idioma || 'es', parametros: p.parametros || [] };
            }
            else { res.status(400).json({ error: 'tipo no soportado: ' + tipo }); return; }
            // Responder citando un mensaje (context) — WhatsApp.
            if (b.responderA) { const r = await convRef.collection('mensajes').doc(String(b.responderA)).get(); if (r.exists && r.data().external_message_id) { payload.context = { message_id: r.data().external_message_id }; metadata.reply_to_local = b.responderA; } }

            // Envío real.
            let extId = null;
            if (conv.canal === 'whatsapp') {
                if (!cfg.phoneNumberId) { res.status(400).json({ error: 'WhatsApp no está configurado (falta phoneNumberId en Configuración del inbox).' }); return; }
                const r = await graph('/' + cfg.phoneNumberId + '/messages', { method: 'POST', body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to, ...payload }) }, waToken.value().trim());
                extId = r.messages && r.messages[0] && r.messages[0].id;
            } else if (conv.canal === 'instagram') {
                if (!cfg.igUserId) { res.status(400).json({ error: 'Instagram no está configurado.' }); return; }
                const igMsg = tipo === 'text' ? { text: content } : { attachment: { type: 'image', payload: { url: media.url } } };
                const r = await graph('/' + cfg.igUserId + '/messages', { method: 'POST', body: JSON.stringify({ recipient: { id: to }, message: igMsg }) }, waToken.value().trim());
                extId = r.message_id || null;
            } else { res.status(400).json({ error: 'El canal ' + conv.canal + ' todavía no tiene adaptador de envío.' }); return; }

            if (tipo === 'reaction') { await convRef.collection('mensajes').doc(String(b.mensajeId)).set({ ['reactions.empresa']: { emoji: b.emoji || '', at: ahora(), por: q.email } }, { merge: true }); res.status(200).json({ ok: true }); return; }
            const msg = mensajeBase(conv, { direction: 'outbound', sender_type: 'agent', sender_id: q.email, sender_name: q.nombre, external_message_id: extId, content, message_type, media, status: 'accepted', reply_to: payload.context ? payload.context.message_id : null, metadata });
            const docId = await guardarMensaje(conv, msg);
            const upd = { ultimoMensaje: { texto: resumenTexto(msg), tipo: message_type, direccion: 'outbound', at: msg.created_at, de: q.nombre }, ultimoSalienteAt: msg.created_at, contadorSalientes: FieldValue.increment(1), actualizado: ahora(), historialAgentes: FieldValue.arrayUnion(q.email), ultimoRespondioPor: q.email, ultimoRespondioNombre: q.nombre, ultimoFallo: null };
            if (!conv.primeraRespuestaAt) { upd.primeraRespuestaAt = msg.created_at; upd.primeraRespuestaSeg = Math.max(0, Math.round((Date.now() - msDe(conv.creado)) / 1000)); upd.primeraRespuestaPor = q.email; }
            if (!conv.asignadoA) { upd.asignadoA = q.email; upd.asignadoNombre = q.nombre; await evento(conv.id, 'asignada', q, 'Se asignó a sí mismo al responder', { a: q.email, aNombre: q.nombre }); }
            if (['open', 'waiting_agent', 'pending'].includes(conv.estado)) upd.estado = 'waiting_customer';
            if (conv.estado === 'resolved') upd.estado = 'open';
            await convRef.set(upd, { merge: true });
            await estadistica({ salientes: 1, ['salientesPorCanal.' + conv.canal]: 1, ['salientesPorAgente.' + q.email.replace(/[.@]/g, '_')]: 1 });
            await auditar('mensaje_enviado', q, 'conversacion', conv.id, { tipo, extId });
            res.status(200).json({ ok: true, mensajeId: docId, externalId: extId });
        } catch (e) {
            console.error('inboxEnviar', e);
            res.status(e.status === 400 ? 400 : 502).json({ error: textoErrorMeta(e), meta: e.meta || null });
        }
    });

    // Marcar leídos los mensajes del cliente (doble check azul) + indicador "escribiendo…" hacia el
    // cliente (WhatsApp lo muestra ~25 s; se manda al empezar a escribir). Best-effort.
    const inboxMarcarLeido = onRequest({ secrets: [waToken], cors: true }, async (req, res) => {
        if (req.method !== 'POST') { res.status(405).json({ error: 'POST' }); return; }
        const q = await quienLlama(req); if (!q) { res.status(403).json({ error: 'no autorizado' }); return; }
        try {
            const cs = await db.collection('inboxConversaciones').doc(String(req.body.conversacionId || '')).get();
            if (!cs.exists) { res.status(404).json({ error: 'no existe' }); return; }
            const conv = cs.data();
            const upd = { noLeidos: 0 }; if (q.nivel !== 'lector') upd['leidoPor.' + q.email.replace(/[.@]/g, '_')] = ahora();
            await cs.ref.set(upd, { merge: true });
            const canal = await db.collection('inboxCanales').doc('whatsapp').get(); const cfg = canal.exists ? canal.data() : {};
            if (conv.canal === 'whatsapp' && conv.ultimoEntranteExtId && cfg.phoneNumberId && cfg.marcarLeido !== false) {
                const body = { messaging_product: 'whatsapp', status: 'read', message_id: conv.ultimoEntranteExtId };
                if (req.body.escribiendo) body.typing_indicator = { type: 'text' };
                try { await graph('/' + cfg.phoneNumberId + '/messages', { method: 'POST', body: JSON.stringify(body) }, waToken.value().trim()); } catch (e) { console.warn('read/typing', e && e.message); }
            }
            res.status(200).json({ ok: true });
        } catch (e) { res.status(500).json({ error: String((e && e.message) || e) }); }
    });

    // Iniciar una conversación desde la empresa (solo con plantilla, regla de WhatsApp) hacia un número
    // que todavía no escribió. Crea contacto + conversación y luego usa la misma vía de envío.
    const inboxIniciarConversacion = onRequest({ secrets: [waToken], cors: true }, async (req, res) => {
        if (req.method !== 'POST') { res.status(405).json({ error: 'POST' }); return; }
        const q = await quienLlama(req); if (!puedeEnviar(q)) { res.status(403).json({ error: 'no autorizado' }); return; }
        try {
            const tel = soloDigitos(req.body.telefono); if (tel.length < 8) { res.status(400).json({ error: 'teléfono inválido (incluye código de país, ej. 18092345678)' }); return; }
            const contacto = await contactoPorIdentidad('whatsapp', tel, { nombrePerfil: req.body.nombre || '' });
            if (req.body.nombre && !contacto.nombre) await db.collection('inboxContactos').doc(contacto.id).set({ nombre: req.body.nombre, buscar: FieldValue.arrayUnion(...tokens(req.body.nombre)) }, { merge: true });
            const canal = await db.collection('inboxCanales').doc('whatsapp').get();
            const conv = await conversacionPara({ ...contacto, nombre: contacto.nombre || req.body.nombre || '' }, 'whatsapp', canal.exists ? canal.data().phoneNumberId : null, { asignadoA: q.email, asignadoNombre: q.nombre, historialAgentes: [q.email], iniciadaPorEmpresa: true });
            await auditar('conversacion_iniciada', q, 'conversacion', conv.id, { telefono: '+' + tel });
            res.status(200).json({ ok: true, conversacionId: conv.id, nueva: conv.nueva });
        } catch (e) { res.status(500).json({ error: String((e && e.message) || e) }); }
    });

    // ------------------------------------------------------------------ Plantillas (sincronizar desde Meta)
    // GET /{WABA_ID}/message_templates → inboxPlantillas. Meta NO devuelve "fecha de aprobación": se guarda
    // la fecha en que la vimos aprobada aquí (primera sync o webhook message_template_status_update).
    const inboxSincronizarPlantillas = onRequest({ secrets: [waToken], cors: true, timeoutSeconds: 120 }, async (req, res) => {
        if (req.method !== 'POST') { res.status(405).json({ error: 'POST' }); return; }
        const q = await quienLlama(req); if (!esAdminInbox(q)) { res.status(403).json({ error: 'solo administradores del inbox' }); return; }
        try {
            const canal = await db.collection('inboxCanales').doc('whatsapp').get(); const cfg = canal.exists ? canal.data() : {};
            if (!cfg.wabaId) { res.status(400).json({ error: 'Falta el WABA ID en la configuración.' }); return; }
            let url = '/' + cfg.wabaId + '/message_templates?fields=id,name,status,category,language,components,quality_score,rejected_reason&limit=100', total = 0;
            const vistos = new Set();
            while (url) {
                const r = await graph(url, { method: 'GET' }, waToken.value().trim());
                for (const t of r.data || []) {
                    vistos.add(String(t.id));
                    const body = (t.components || []).find((c) => c.type === 'BODY'); const header = (t.components || []).find((c) => c.type === 'HEADER');
                    const vars = body ? (body.text.match(/\{\{\d+\}\}/g) || []).length : 0;
                    const ref = db.collection('inboxPlantillas').doc(String(t.id)); const prev = await ref.get();
                    const doc = { metaId: String(t.id), nombre: t.name, estado: t.status, categoria: t.category, idioma: t.language, componentes: t.components || [], cuerpo: body ? body.text : '', headerTipo: header ? header.format : null, variables: vars, calidad: t.quality_score ? t.quality_score.score : null, motivoRechazo: t.rejected_reason || null, sincronizado: ahora() };
                    if (t.status === 'APPROVED' && !(prev.exists && prev.data().aprobadaAt)) doc.aprobadaAt = ahora();
                    await ref.set(doc, { merge: true }); total++;
                }
                url = r.paging && r.paging.next ? r.paging.next.replace(GRAPH(), '') : null;
                if (url && url.startsWith('http')) url = url.replace(/^https:\/\/graph\.facebook\.com\/v[\d.]+/, '');
            }
            // Las que ya no existen en Meta se marcan como eliminadas (no se borran, por historial).
            const todas = await db.collection('inboxPlantillas').get();
            for (const d of todas.docs) if (!vistos.has(d.id) && d.data().estado !== 'ELIMINADA') await d.ref.set({ estado: 'ELIMINADA', sincronizado: ahora() }, { merge: true });
            await auditar('plantillas_sincronizadas', q, 'canal', 'whatsapp', { total });
            res.status(200).json({ ok: true, total });
        } catch (e) { res.status(502).json({ error: textoErrorMeta(e) }); }
    });

    // Probar credenciales / leer datos del número: GET /{PHONE_NUMBER_ID}?fields=…  (solo admin del inbox).
    const inboxProbarCanal = onRequest({ secrets: [waToken], cors: true }, async (req, res) => {
        if (req.method !== 'POST') { res.status(405).json({ error: 'POST' }); return; }
        const q = await quienLlama(req); if (!esAdminInbox(q)) { res.status(403).json({ error: 'solo administradores del inbox' }); return; }
        try {
            const cfg = req.body || {};
            if (!cfg.phoneNumberId) { res.status(400).json({ error: 'falta phoneNumberId' }); return; }
            const info = await graph('/' + cfg.phoneNumberId + '?fields=display_phone_number,verified_name,quality_rating,messaging_limit_tier,name_status,code_verification_status,platform_type', { method: 'GET' }, waToken.value().trim());
            let perfil = null; try { perfil = (await graph('/' + cfg.phoneNumberId + '/whatsapp_business_profile?fields=about,address,description,email,profile_picture_url,websites,vertical', { method: 'GET' }, waToken.value().trim())).data[0]; } catch (_) { }
            let waba = null; if (cfg.wabaId) { try { waba = await graph('/' + cfg.wabaId + '?fields=name,currency,timezone_id,account_review_status,message_template_namespace', { method: 'GET' }, waToken.value().trim()); } catch (e) { waba = { error: textoErrorMeta(e) }; } }
            const doc = { tipo: 'whatsapp', phoneNumberId: String(cfg.phoneNumberId), wabaId: cfg.wabaId ? String(cfg.wabaId) : null, displayPhone: info.display_phone_number || null, verifiedName: info.verified_name || null, calidad: info.quality_rating || null, nivelMensajes: info.messaging_limit_tier || null, estadoNombre: info.name_status || null, perfil: perfil || null, waba: waba || null, activo: true, conectadoPor: q.email, conectadoAt: ahora(), ultimoTest: ahora(), errorTest: null };
            if (cfg.guardar) { await db.collection('inboxCanales').doc('whatsapp').set(doc, { merge: true }); await auditar('canal_conectado', q, 'canal', 'whatsapp', { phoneNumberId: doc.phoneNumberId }); }
            res.status(200).json({ ok: true, ...doc });
        } catch (e) { if (req.body && req.body.guardar) await db.collection('inboxCanales').doc('whatsapp').set({ ultimoTest: ahora(), errorTest: textoErrorMeta(e) }, { merge: true }); res.status(502).json({ error: textoErrorMeta(e) }); }
    });

    // Coexistencia: pedir a Meta que mande el historial del teléfono y/o la agenda de contactos
    // (POST /{PHONE_NUMBER_ID}/smb_app_data, sync_type 'history' | 'smb_app_state_sync'). La
    // respuesta solo trae un request_id: los datos llegan después por webhook, en trozos. Meta lo
    // permite UNA vez por incorporación y dentro de las 24 h siguientes; si el negocio no aceptó
    // compartir el historial desde la app, llega el error 2593109 al webhook.
    const inboxSincronizarApp = onRequest({ secrets: [waToken], cors: true }, async (req, res) => {
        if (req.method !== 'POST') { res.status(405).json({ error: 'POST' }); return; }
        const q = await quienLlama(req); if (!q || q.nivel !== 'owner') { res.status(403).json({ error: 'solo el Owner (admin de la plataforma)' }); return; }
        try {
            const canal = await db.collection('inboxCanales').doc('whatsapp').get(); const cfg = canal.exists ? canal.data() : {};
            if (!cfg.phoneNumberId) { res.status(400).json({ error: 'WhatsApp sin configurar.' }); return; }
            const tipos = Array.isArray(req.body.tipos) && req.body.tipos.length ? req.body.tipos : ['smb_app_state_sync', 'history'];
            const out = {};
            for (const t of tipos) {
                try { out[t] = await graph('/' + cfg.phoneNumberId + '/smb_app_data', { method: 'POST', body: JSON.stringify({ messaging_product: 'whatsapp', sync_type: t }) }, waToken.value().trim()); }
                catch (e) { out[t] = { error: textoErrorMeta(e) }; }
            }
            await db.collection('inboxCanales').doc('whatsapp').set({ coexistencia: { pedidoAt: ahora(), pedidoPor: q.email, respuesta: out } }, { merge: true });
            await auditar('coexistencia_sync_pedida', q, 'canal', 'whatsapp', { tipos, out });
            res.status(200).json({ ok: true, respuesta: out });
        } catch (e) { res.status(502).json({ error: textoErrorMeta(e) }); }
    });

    // ------------------------------------------------------------------ Reglas + IA + push (al llegar un mensaje)
    // Trigger por cada mensaje creado. Solo actúa sobre ENTRANTES (los salientes ya pasaron por inboxEnviar).
    const inboxMensajeNuevo = onDocumentCreated({ document: 'inboxConversaciones/{convId}/mensajes/{msgId}', secrets: [anthropicKey, waToken], timeoutSeconds: 120, memory: '512MiB' }, async (event) => {
        const msg = event.data && event.data.data(); if (!msg || msg.direction !== 'inbound' || msg.is_internal_note || (msg.metadata && msg.metadata.historial)) return;
        const convRef = db.collection('inboxConversaciones').doc(event.params.convId);
        const cs = await convRef.get(); if (!cs.exists) return;
        let conv = { id: cs.id, ...cs.data() };
        const esPrimero = (conv.contadorEntrantes || 0) <= 1;
        // 1) Reglas de automatización (por orden). Condiciones AND; acciones en secuencia.
        try {
            const rs = await db.collection('inboxReglas').where('activa', '==', true).get();
            const reglas = rs.docs.map((d) => ({ id: d.id, ...d.data() })).filter((r) => (r.disparador || 'mensaje_entrante') === 'mensaje_entrante' || (r.disparador === 'conversacion_nueva' && esPrimero)).sort((a, b) => (a.orden || 0) - (b.orden || 0));
            const contacto = (await db.collection('inboxContactos').doc(conv.contactoId).get()).data() || {};
            const texto = String(msg.content || '').toLowerCase();
            for (const r of reglas) {
                if (r.soloPrimerMensaje && !esPrimero) continue;
                const ok = (r.condiciones || []).every((c) => {
                    const v = String(c.valor || '').toLowerCase();
                    if (c.campo === 'texto_contiene') return v.split('|').some((p) => p.trim() && texto.includes(p.trim()));
                    if (c.campo === 'canal') return conv.canal === v;
                    if (c.campo === 'tag_contacto') return (contacto.tags || []).map((t) => String(t).toLowerCase()).includes(v);
                    if (c.campo === 'sin_asignar') return !conv.asignadoA;
                    if (c.campo === 'prioridad') return conv.prioridad === v;
                    if (c.campo === 'fuera_horario') { const h = (new Date(Date.now() - 4 * 3600000)).getUTCHours(); const [a, b2] = (c.valor || '8-18').split('-').map(Number); return h < a || h >= b2; }
                    if (c.campo === 'tipo_mensaje') return msg.message_type === v;
                    return true;
                });
                if (!ok) continue;
                const upd = {};
                for (const a of r.acciones || []) {
                    if (a.tipo === 'asignar_equipo') {
                        upd.equipoId = a.valor; const eq = await db.collection('inboxEquipos').doc(a.valor).get(); upd.equipoNombre = eq.exists ? eq.data().nombre : a.valor;
                        // SLA por equipo (Configuración → SLA): manda sobre el de la prioridad.
                        const slaCfg = (await db.collection('inboxConfig').doc('sla').get()).data() || {}; const pe = (slaCfg.porEquipo || {})[a.valor];
                        if (pe && pe.primera) { upd['sla.objetivoPrimeraMin'] = pe.primera; upd['sla.vencePrimeraAt'] = Timestamp.fromMillis(msDe(conv.creado) + pe.primera * 60000); }
                        if (pe && pe.resolucion) { upd['sla.objetivoResolucionMin'] = pe.resolucion; upd['sla.venceResolucionAt'] = Timestamp.fromMillis(msDe(conv.creado) + pe.resolucion * 60000); }
                        await evento(conv.id, 'asignada_equipo', null, 'Regla «' + r.nombre + '»: asignada al equipo ' + upd.equipoNombre, { equipoId: a.valor });
                    }
                    else if (a.tipo === 'asignar_agente') { const u = await db.collection('equipo').doc(a.valor).get(); upd.asignadoA = a.valor; upd.asignadoNombre = u.exists ? u.data().nombre : a.valor; upd.historialAgentes = FieldValue.arrayUnion(a.valor); await evento(conv.id, 'asignada', null, 'Regla «' + r.nombre + '»: asignada a ' + upd.asignadoNombre, { a: a.valor }); }
                    else if (a.tipo === 'agregar_tag') { upd.tags = FieldValue.arrayUnion(a.valor); await evento(conv.id, 'tag', null, 'Regla «' + r.nombre + '»: etiqueta ' + a.valor); }
                    else if (a.tipo === 'prioridad') { upd.prioridad = a.valor; const sla = await configSla(); upd['sla.objetivoPrimeraMin'] = sla.primera[a.valor] || 60; upd['sla.vencePrimeraAt'] = Timestamp.fromMillis(msDe(conv.creado) + (sla.primera[a.valor] || 60) * 60000); await evento(conv.id, 'prioridad', null, 'Regla «' + r.nombre + '»: prioridad ' + a.valor); }
                    else if (a.tipo === 'estado') upd.estado = a.valor;
                    else if (a.tipo === 'notificar_supervisores') await pushA(await emailsPorNivel('inbox_supervisor', 'inbox_admin'), 'Inbox · regla «' + r.nombre + '»', (conv.contactoNombre || conv.contactoTelefono) + ': ' + resumenTexto(msg), 'ops/inbox.html?c=' + conv.id);
                    else if (a.tipo === 'respuesta_automatica' && a.valor && conv.canal === 'whatsapp') { try { await enviarSistemaWA(conv, String(a.valor), 'bot', 'Regla «' + r.nombre + '»'); } catch (e) { console.warn('respuesta_automatica', e && e.message); } }
                }
                if (Object.keys(upd).length) { upd.actualizado = ahora(); await convRef.set(upd, { merge: true }); conv = { ...conv, ...upd }; }
                if (r.detener) break;
            }
        } catch (e) { console.error('reglas', e); }
        // 2) Push interno: al agente asignado (o al equipo, o a supervisores si nadie).
        try {
            const titulo = (conv.contactoNombre || conv.contactoTelefono || 'Cliente') + ' · ' + (conv.canal === 'whatsapp' ? 'WhatsApp' : conv.canal);
            let dest = conv.asignadoA ? [conv.asignadoA] : (conv.equipoId ? await emailsDeEquipo(conv.equipoId) : []);
            if (!dest.length && esPrimero) dest = await emailsPorNivel('inbox_supervisor', 'inbox_admin');
            if (dest.length) await pushA(dest, titulo, resumenTexto(msg), 'ops/inbox.html?c=' + conv.id);
        } catch (e) { console.warn('push', e && e.message); }
        // 3) IA (solo si está activada en Configuración → IA). Sugerencia ≠ respuesta automática.
        try { await procesarIA(conv, msg); } catch (e) { console.error('ia', e); }
    });

    // Envío hecho por el SISTEMA (regla o bot), sin agente. Queda registrado como sender_type 'bot'.
    async function enviarSistemaWA(conv, texto, senderType, motivo) {
        const canal = await db.collection('inboxCanales').doc('whatsapp').get(); const cfg = canal.exists ? canal.data() : {};
        if (!cfg.phoneNumberId) throw new Error('WhatsApp sin configurar');
        const r = await graph('/' + cfg.phoneNumberId + '/messages', { method: 'POST', body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to: soloDigitos(conv.contactoTelefono), type: 'text', text: { preview_url: false, body: texto } }) }, waToken.value().trim());
        const extId = r.messages && r.messages[0] && r.messages[0].id;
        const msg = mensajeBase(conv, { direction: 'outbound', sender_type: senderType || 'bot', sender_id: 'bot', sender_name: motivo || 'Respuesta automática', external_message_id: extId, content: texto, message_type: 'text', status: 'accepted', metadata: { automatica: true, motivo } });
        await guardarMensaje(conv, msg);
        await db.collection('inboxConversaciones').doc(conv.id).set({ ultimoMensaje: { texto: texto.slice(0, 160), tipo: 'text', direccion: 'outbound', at: msg.created_at, de: 'Bot' }, ultimoSalienteAt: msg.created_at, contadorSalientes: FieldValue.increment(1), actualizado: ahora() }, { merge: true });
        await evento(conv.id, 'respuesta_automatica', null, motivo || 'Respuesta automática');
        await estadistica({ salientes: 1, salientesBot: 1 });
    }

    // IA sobre la conversación: clasificar intención/sentimiento, sugerir equipo, resumir y proponer
    // una respuesta. TODO queda en conv.ia como SUGERENCIA; solo se manda al cliente si
    // inboxConfig/ia.respuestaAutomatica === true Y la conversación no tiene agente asignado Y ningún
    // agente ha respondido todavía (separación explícita "AI suggestion" vs "AI automated response").
    async function procesarIA(conv, msg) {
        const cs = await db.collection('inboxConfig').doc('ia').get(); const cfg = cs.exists ? cs.data() : {};
        if (!cfg.activo) return;
        const ms = await db.collection('inboxConversaciones').doc(conv.id).collection('mensajes').orderBy('created_at', 'desc').limit(30).get();
        const hilo = ms.docs.map((d) => d.data()).reverse().filter((m) => !m.is_internal_note).map((m) => (m.direction === 'inbound' ? 'CLIENTE' : (m.sender_type === 'bot' ? 'BOT' : 'AGENTE ' + (m.sender_name || ''))) + ': ' + (m.message_type === 'text' ? m.content : '[' + m.message_type + '] ' + (m.content || ''))).join('\n');
        const equipos = (await db.collection('inboxEquipos').get()).docs.map((d) => d.data().nombre + ' (id ' + d.id + ')').join(', ') || 'ninguno';
        const sistema = (cfg.instrucciones || 'Eres el asistente interno del equipo de atención de ARTAL Dominicana (aluminio y vidrio, República Dominicana).') +
            '\nAnaliza la conversación con el cliente y devuelve SOLO un JSON con esta forma exacta, sin texto alrededor:\n' +
            '{"intencion":"ventas|soporte|reserva|reclamo|cotizacion|informacion|otro","sentimiento":"positivo|neutral|negativo","urgencia":"low|normal|high|urgent","equipoSugeridoId":"id de equipo o null","resumen":"2-3 frases en español con lo que el cliente quiere y qué está esperando","datos":{"nombre":null,"email":null,"empresa":null,"fecha":null,"producto":null},"respuestaSugerida":"respuesta breve y cálida en el idioma del cliente, sin inventar precios ni plazos"}\n' +
            'Equipos disponibles: ' + equipos + '.';
        const r = await fetch('https://api.anthropic.com/v1/messages', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-api-key': anthropicKey.value(), 'anthropic-version': '2023-06-01', 'anthropic-beta': 'server-side-fallback-2026-07-01' },
            body: JSON.stringify({ model: cfg.modelo || 'claude-opus-5', max_tokens: 1200, fallbacks: 'default', output_config: { effort: 'low' }, system: sistema, messages: [{ role: 'user', content: 'Conversación #' + conv.numero + ' por ' + conv.canal + ':\n' + hilo }] })
        });
        const j = await r.json();
        if (!r.ok) { console.warn('ia api', JSON.stringify(j).slice(0, 300)); return; }
        if (j.stop_reason === 'refusal') return;
        const texto = (j.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
        let out = null; try { out = JSON.parse(texto.slice(texto.indexOf('{'), texto.lastIndexOf('}') + 1)); } catch (_) { console.warn('ia json', texto.slice(0, 200)); return; }
        const ia = { resumen: out.resumen || null, resumenAt: ahora(), intencion: out.intencion || null, sentimiento: out.sentimiento || null, urgencia: out.urgencia || null, equipoSugeridoId: out.equipoSugeridoId || null, datos: out.datos || null, respuestaSugerida: out.respuestaSugerida || null, modelo: j.model || cfg.modelo || 'claude-opus-5' };
        await db.collection('inboxConversaciones').doc(conv.id).set({ ia }, { merge: true });
        if (cfg.respuestaAutomatica === true && !conv.asignadoA && !conv.primeraRespuestaAt && ia.respuestaSugerida && conv.canal === 'whatsapp') {
            await enviarSistemaWA(conv, ia.respuestaSugerida, 'bot', 'Respuesta automática de IA');
            await auditar('ia_respuesta_automatica', null, 'conversacion', conv.id, { modelo: ia.modelo });
        }
    }

    // El vigilante de SLA (cada 5 min) se quitó el 2026-12-22: el módulo nunca se conectó a Meta y un horario sobre colecciones vacías
    // solo gasta ejecuciones. Si el Inbox se activa, los vencimientos de SLA se recalculan al escribir la conversación (inboxMensajeNuevo).

    // ------------------------------------------------------------------ Fusión de contactos (con deshacer)
    // Fusiona `origen` DENTRO de `destino`: identidades y tags se unen, las conversaciones del origen
    // pasan al destino, el origen queda con fusionadoEn (no se borra) y en inboxFusiones queda la copia
    // previa para deshacer. Es un endpoint (y no cliente directo) para hacerlo de forma atómica.
    const inboxFusionarContactos = onRequest({ cors: true }, async (req, res) => {
        if (req.method !== 'POST') { res.status(405).json({ error: 'POST' }); return; }
        const q = await quienLlama(req); if (!puedeEnviar(q)) { res.status(403).json({ error: 'no autorizado' }); return; }
        const { origenId, destinoId, deshacerId } = req.body || {};
        try {
            if (deshacerId) {
                const f = await db.collection('inboxFusiones').doc(String(deshacerId)).get(); if (!f.exists || f.data().deshecha) { res.status(404).json({ error: 'fusión no encontrada o ya deshecha' }); return; }
                const fd = f.data();
                await db.collection('inboxContactos').doc(fd.origenId).set(fd.origenAntes);
                await db.collection('inboxContactos').doc(fd.destinoId).set(fd.destinoAntes);
                for (const cid of fd.conversacionesMovidas || []) await db.collection('inboxConversaciones').doc(cid).set({ contactoId: fd.origenId, contactoNombre: fd.origenAntes.nombre || '' }, { merge: true });
                await f.ref.set({ deshecha: true, deshechaPor: q.email, deshechaAt: ahora() }, { merge: true });
                await auditar('contactos_fusion_deshecha', q, 'contacto', fd.destinoId, { origenId: fd.origenId });
                res.status(200).json({ ok: true }); return;
            }
            if (!origenId || !destinoId || origenId === destinoId) { res.status(400).json({ error: 'origen/destino inválidos' }); return; }
            const [o, dst] = await Promise.all([db.collection('inboxContactos').doc(origenId).get(), db.collection('inboxContactos').doc(destinoId).get()]);
            if (!o.exists || !dst.exists) { res.status(404).json({ error: 'contacto no existe' }); return; }
            const od = o.data(), dd = dst.data();
            const convs = await db.collection('inboxConversaciones').where('contactoId', '==', origenId).get();
            const fus = await db.collection('inboxFusiones').add({ origenId, destinoId, origenAntes: od, destinoAntes: dd, conversacionesMovidas: convs.docs.map((d) => d.id), por: q.email, porNombre: q.nombre, at: ahora(), deshecha: false });
            const identidades = [...(dd.identidades || [])]; (od.identidades || []).forEach((i) => { if (!identidades.some((x) => x.canal === i.canal && x.valor === i.valor)) identidades.push(i); });
            const nuevo = { nombre: dd.nombre || od.nombre || '', telefono: dd.telefono || od.telefono || '', email: dd.email || od.email || '', empresa: dd.empresa || od.empresa || '', instagramId: dd.instagramId || od.instagramId || '', notas: [dd.notas, od.notas].filter(Boolean).join('\n---\n'), tags: [...new Set([...(dd.tags || []), ...(od.tags || [])])], canales: { ...(od.canales || {}), ...(dd.canales || {}) }, identidades, conversacionAbierta: { ...(od.conversacionAbierta || {}), ...(dd.conversacionAbierta || {}) }, posiblesDuplicados: (dd.posiblesDuplicados || []).filter((x) => x !== origenId), actualizado: ahora(), buscar: tokens(dd.nombre, od.nombre, dd.telefono, od.telefono, dd.email, od.email, dd.empresa, od.empresa, ...(dd.tags || []), ...(od.tags || [])) };
            await dst.ref.set(nuevo, { merge: true });
            await o.ref.set({ fusionadoEn: destinoId, fusionadoAt: ahora(), fusionId: fus.id, posiblesDuplicados: [] }, { merge: true });
            for (const d of convs.docs) await d.ref.set({ contactoId: destinoId, contactoNombre: nuevo.nombre, buscar: FieldValue.arrayUnion(...tokens(nuevo.nombre, nuevo.telefono, nuevo.email)) }, { merge: true });
            await auditar('contactos_fusionados', q, 'contacto', destinoId, { origenId, fusionId: fus.id });
            res.status(200).json({ ok: true, fusionId: fus.id });
        } catch (e) { console.error('fusionar', e); res.status(500).json({ error: String((e && e.message) || e) }); }
    });

    return { inboxWebhookMeta, inboxEnviar, inboxMarcarLeido, inboxIniciarConversacion, inboxSincronizarPlantillas, inboxProbarCanal, inboxSincronizarApp, inboxMensajeNuevo, inboxFusionarContactos };
};
