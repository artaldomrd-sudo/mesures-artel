// Confirmación de citas con el cliente (Dylan 2026-12-02: «esta semana dos clientes se olvidaron de citas agendadas; que a Sara le
// llegue un pop-up el día antes para que escriba al cliente, con un mensaje pre-establecido en español o francés que pueda copiar
// y pegar en WhatsApp»). Se importa desde mensajeria-widget.js, así el pop-up sale en TODAS las pantallas de ops/ que llevan ese
// widget; el Calendario además importa los helpers de abajo para la fila de estado de cada cita.
//
// Reglas (Dylan 2026-12-02): entran todas las citas de tipo «Cita» (no los recordatorios) del día siguiente; el sábado también las
// del lunes (el domingo no se trabaja). El pop-up lo ve quien esté en `rrhhConfig/citasConfirmar.personas` (hoy: Sara). «Más tarde»
// lo esconde una hora en ese navegador. El aviso push de las 8:30 lo manda functions (citasConfirmarAviso) a las mismas personas.
//
// Segunda vuelta (Dylan 2026-12-09, video: «Inés no puede cambiar el estado desde ahí»): antes, al tocar «Escrito, sin respuesta» la
// cita salía del pop-up para siempre y en el Calendario el estado era solo texto. Ahora el estado es UN campo con cuatro valores
// (`confirmacionCliente.estado`: sin campo = por confirmar · sin_respuesta · confirmada · no_puede) que se toca desde cualquier sitio:
//  - fila de chips en la tarjeta del Calendario (`confChipsHTML`), para cualquiera de oficina y en toda cita futura;
//  - el pop-up vuelve a listar las «sin respuesta» en «Todavía sin respuesta» con ✓ Ya confirmó / ✖ No puede;
//  - «✖ No puede» abre «Modificar» para reprogramar; al cambiar la fecha el Calendario borra la confirmación (hay que pedirla otra vez);
//  - casilla «El cliente ya confirmó esta cita» en el modal (alAgendar:true) → no entra al pop-up.
import { auth, db } from './firebase-config.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.13.0/firebase-auth.js';
import { collection, query, where, onSnapshot, doc, getDoc, updateDoc, deleteField, Timestamp } from 'https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js';

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SNOOZE_KEY = 'artal_citas_confirmar_snooze';
const forzado = /[?&]confirmar=1/.test(location.search);

const DIAS_ES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES_ES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS_FR = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MESES_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const horaEs = (d) => { const h = d.getHours(), m = d.getMinutes(); const h12 = h % 12 || 12; return `${h12}:${String(m).padStart(2, '0')} ${h < 12 ? 'a. m.' : 'p. m.'}`; };
const horaFr = (d) => `${d.getHours()}h${String(d.getMinutes()).padStart(2, '0')}`;
const hora24 = (d) => `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fechaCorta = (iso) => { const d = iso ? new Date(iso) : null; if (!d || isNaN(d)) return ''; const hoy = new Date(); const mismo = ymd(d) === ymd(hoy); return (mismo ? 'hoy ' : `${d.getDate()}/${d.getMonth() + 1} `) + horaEs(d); };

// Mensajes para el cliente. `manana` = la cita es literalmente mañana; si no (lunes visto el sábado) se nombra el día.
export function mensajeCita(d, lang, manana) {
    if (lang === 'fr') {
        const cuando = manana ? `de demain ${DIAS_FR[d.getDay()]} ${d.getDate()} ${MESES_FR[d.getMonth()]}` : `du ${DIAS_FR[d.getDay()]} ${d.getDate()} ${MESES_FR[d.getMonth()]}`;
        return `Bonjour, nous vous écrivons de la part d'Artal Dominicana SRL pour confirmer le rendez-vous ${cuando} à ${horaFr(d)}. Pouvez-vous nous le confirmer ?`;
    }
    const cuando = manana ? `de mañana ${DIAS_ES[d.getDay()]} ${d.getDate()} de ${MESES_ES[d.getMonth()]}` : `del ${DIAS_ES[d.getDay()]} ${d.getDate()} de ${MESES_ES[d.getMonth()]}`;
    return `Saludos, le escribimos de Artal Dominicana SRL para confirmar la cita ${cuando} a las ${horaEs(d)} ¿Nos confirma?`;
}
// Días que toca confirmar hoy: mañana; el sábado, domingo y lunes (Dylan: «si la cita es un lunes sale el sábado»).
export function diasObjetivo(hoy) {
    const dow = hoy.getDay(); const offs = dow === 6 ? [1, 2] : [1];
    return offs.map((o) => { const d = new Date(hoy); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + o); return d; });
}

// Estados del campo `confirmacionCliente.estado`. `''` = sin campo (por confirmar).
export const CONF_ESTADOS = {
    '': { chip: 'Por confirmar', txt: 'Por confirmar con el cliente', cls: 'g' },
    sin_respuesta: { chip: '✉ Escrito', txt: '✉ Escrito, sin respuesta', cls: 'a' },
    confirmada: { chip: '✓ Confirmó', txt: '✓ Cliente confirmó', cls: 'v' },
    no_puede: { chip: '✖ No puede', txt: '✖ El cliente no puede ese día · reprogramar', cls: 'r' },
};
export const confEstado = (c) => { const cc = c && c.confirmacionCliente; return cc && CONF_ESTADOS[cc.estado] ? cc.estado : ''; };
// Texto «✓ Cliente confirmó · Sara, hoy 4:12 pm» (o «· Anny, al agendar»).
export function confEstadoTxt(c) {
    const e = confEstado(c); const cc = (c && c.confirmacionCliente) || {}; if (!e) return CONF_ESTADOS[''].txt;
    const quien = (cc.por || '').split(' ')[0]; const cuando = cc.alAgendar ? 'al agendar' : fechaCorta(cc.fechaISO);
    return CONF_ESTADOS[e].txt + (quien || cuando ? ' · ' + [quien, cuando].filter(Boolean).join(', ') : '');
}

const tel10 = (t) => { const d = String(t || '').replace(/\D/g, ''); return d.length === 11 && d[0] === '1' ? d.slice(1) : (d.length === 10 ? d : ''); };

let cfg = null, miEmail = '', miNombre = '', citas = [], lang = {}, textos = {}, clientesCache = {}, unsub = null, timer = null, intervalo = null;
const registro = new Map();          // id → cita (la última que pintó el Calendario o el pop-up), para los botones
const inlineAbiertos = new Set();    // tarjetas del Calendario con el panel «Escribir al cliente» desplegado
const waAbiertos = new Set();        // citas «sin respuesta» del pop-up con «Volver a escribir» desplegado

function esMio(personas) {
    const e = miEmail; if (!e) return false;
    const local = (x) => String(x || '').toLowerCase().split('@')[0].replace(/^espejo\./, '');
    return personas.some((p) => String(p).toLowerCase() === e || local(p) === local(e));
}

async function infoCliente(c) {
    const nombre = String(c.cliente || '').trim(); if (!nombre) return { tel: tel10(c.telefono), idioma: '' };
    const k = nombre.toLowerCase();
    if (!(k in clientesCache)) {
        try { const s = await getDoc(doc(db, 'clientes', k)); clientesCache[k] = s.exists() ? s.data() : null; } catch (_) { clientesCache[k] = null; }
    }
    const f = clientesCache[k] || {};
    return { tel: tel10(c.telefono || f.telefono), idioma: f.idioma || '' };
}

export function ccCss() {
    if (document.getElementById('cc-css')) return;
    const st = document.createElement('style'); st.id = 'cc-css';
    st.textContent = `
    #cc-ov { position: fixed; inset: 0; z-index: 9500; background: rgba(10,20,30,.55); display: flex; align-items: center; justify-content: center; padding: 12px; box-sizing: border-box; font-family: 'Arimo', Arial, sans-serif; }
    #cc-box { width: min(640px, 100%); max-height: 92vh; background: #fff; color: #1b2430; border-radius: 18px; box-shadow: 0 24px 60px rgba(0,0,0,.35); display: flex; flex-direction: column; overflow: hidden; }
    #cc-box .cc-h { padding: 16px 20px 12px; border-bottom: 1px solid #e6eaef; display: flex; align-items: center; gap: 12px; }
    #cc-box .cc-h b { display: block; font-size: 18px; } #cc-box .cc-h small { display: block; color: #6b7580; font-size: 13px; margin-top: 2px; }
    #cc-box .cc-body { padding: 14px 20px; overflow: auto; display: flex; flex-direction: column; gap: 12px; }
    .cc-cita { border: 1.5px solid #e6eaef; border-radius: 14px; padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; } .cc-cita.cc-sr { border-left: 4px solid #b9770e; }
    .cc-top { display: flex; align-items: center; gap: 12px; } .cc-hora { flex: none; width: 64px; text-align: center; background: #eaf1f8; color: #0A3D62; border-radius: 10px; padding: 8px 0; font-weight: bold; font-size: 17px; }
    .cc-t { flex: 1; min-width: 0; } .cc-t b { font-size: 15.5px; display: block; line-height: 1.3; } .cc-t small { color: #6b7580; font-size: 12.5px; }
    .cc-tabs { display: flex; gap: 8px; } .cc-tabs button { border-radius: 999px; padding: 7px 14px; font-size: 13px; font-weight: bold; border: 1.5px solid #e6eaef; background: #fff; color: #1b2430; cursor: pointer; font-family: inherit; } .cc-tabs button.on { background: #0A3D62; border-color: #0A3D62; color: #fff; }
    .cc-cita textarea, .cc-panel textarea { width: 100%; box-sizing: border-box; min-height: 64px; border: 1.5px solid #e6eaef; border-radius: 10px; padding: 10px 12px; font-size: 14.5px; font-family: inherit; color: #1b2430; background: #fff; resize: vertical; }
    .cc-acc { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .cc-acc button, .cc-acc a { min-height: 42px; border-radius: 12px; border: 1.5px solid #e6eaef; background: #fff; color: #6b7580; font-weight: bold; font-size: 13.5px; padding: 0 14px; font-family: inherit; cursor: pointer; display: inline-flex; align-items: center; text-decoration: none; }
    .cc-acc .cc-copiar { background: #f4c430; border-color: #f4c430; color: #0A3D62; } .cc-acc .cc-wa { background: #25d366; border-color: #25d366; color: #fff; } .cc-acc .cc-ok { background: #e6f4ec; border-color: #1e8449; color: #1e8449; } .cc-acc .cc-np { color: #c0392b; border-color: #c0392b; } .cc-acc .sp { flex: 1; }
    .cc-mas { min-height: 38px; border-radius: 999px; border: 1.5px solid #e6eaef; background: #fff; color: #6b7580; font-weight: bold; font-size: 13px; padding: 0 14px; font-family: inherit; cursor: pointer; }
    .cc-pie { font-size: 12.5px; color: #6b7580; }
    .cc-sub { font-size: 12px; text-transform: uppercase; letter-spacing: .05em; color: #6b7580; margin: 4px 0 0; display: flex; align-items: center; gap: 8px; } .cc-sub::after { content: ""; flex: 1; height: 1px; background: #e6eaef; }
    .cc-tag { font-size: 12px; font-weight: bold; border-radius: 8px; padding: 2px 7px; } .cc-tag.a { background: #fdf3e1; color: #b9770e; } .cc-tag.v { background: #e6f4ec; color: #1e8449; } .cc-tag.r { background: #fdecea; color: #c0392b; } .cc-tag.g { background: #f1f4f7; color: #6b7580; }
    /* Fila de estado en la tarjeta del Calendario */
    .cc-row { background: #f1f4f7; border-radius: 12px; padding: 9px 12px; display: flex; flex-direction: column; gap: 8px; margin-top: 4px; font-family: 'Arimo', Arial, sans-serif; }
    .cc-row .cc-lbl { font-size: 12px; color: #6b7580; display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap; } .cc-row .cc-lbl b { color: #1b2430; }
    .cc-row .cc-lbl b.a { color: #b9770e; } .cc-row .cc-lbl b.v { color: #1e8449; } .cc-row .cc-lbl b.r { color: #c0392b; }
    .cc-chips { display: flex; flex-wrap: wrap; gap: 6px; }
    .cc-chip { border: 1.5px solid #dfe5ec; background: #fff; color: #6b7580; border-radius: 999px; padding: 7px 12px; font: inherit; font-size: 13px; font-weight: bold; cursor: pointer; min-height: 36px; }
    .cc-chip.on.g { background: #e9edf2; border-color: #6b7580; color: #1b2430; } .cc-chip.on.a { background: #fdf3e1; border-color: #b9770e; color: #b9770e; } .cc-chip.on.v { background: #e6f4ec; border-color: #1e8449; color: #1e8449; } .cc-chip.on.r { background: #fdecea; border-color: #c0392b; color: #c0392b; }
    .cc-chip:disabled { opacity: .5; cursor: default; }
    .cc-escribir { align-self: flex-start; border: 0; background: transparent; color: #0A3D62; font: inherit; font-size: 13px; font-weight: bold; cursor: pointer; padding: 2px 0; text-decoration: underline; }
    .cc-panel { border: 1.5px dashed #dfe5ec; border-radius: 12px; padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; background: #fff; }
    .cc-aviso { background: #fdf3e1; color: #b9770e; border-radius: 10px; padding: 8px 11px; font-size: 13px; }
    @media (max-width: 480px) { #cc-ov { align-items: flex-end; padding: 0; } #cc-box { border-radius: 18px 18px 0 0; max-height: 94vh; } .cc-acc button, .cc-acc a { flex: 1 1 45%; justify-content: center; } .cc-acc .sp { display: none; } }`;
    document.head.appendChild(st);
}

function snoozed() { if (forzado) return false; try { return Number(localStorage.getItem(SNOOZE_KEY) || 0) > Date.now(); } catch (_) { return false; } }

// ---- Escritura del estado (única función que toca `confirmacionCliente` desde el navegador, salvo el modal del Calendario) ----
export async function setConfirmacion(id, estado, extra) {
    const quien = miNombre || (auth.currentUser && (auth.currentUser.displayName || auth.currentUser.email)) || '';
    const email = miEmail || (auth.currentUser && auth.currentUser.email) || '';
    const valor = estado ? { estado, por: quien, email: String(email).toLowerCase(), fechaISO: new Date().toISOString(), ...(extra || {}) } : deleteField();
    await updateDoc(doc(db, 'citas', id), { confirmacionCliente: valor });
    const c = registro.get(id); if (c) { if (estado) c.confirmacionCliente = valor; else delete c.confirmacionCliente; }
}

// Tocar un chip: el mismo estado otra vez = quitar (deshacer). «No puede» abre «Modificar» si estamos en el Calendario.
window.ccSetEstado = async function (id, estado, btn) {
    const c = registro.get(id); const actual = confEstado(c);
    const nuevo = estado === actual ? '' : estado;
    const chips = btn ? btn.closest('.cc-chips') : null; if (chips) chips.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    try {
        await setConfirmacion(id, nuevo, lang[id] ? { idioma: lang[id] } : null);
        if (nuevo === 'no_puede' && typeof window.modificarCita === 'function') setTimeout(() => window.modificarCita(id), 150);
    } catch (e) { alert('No se pudo guardar: ' + (e && e.message ? e.message : e)); }
    finally { if (chips) chips.querySelectorAll('button').forEach((b) => { b.disabled = false; }); }
};

// ---- Fila de estado para la tarjeta del Calendario ----
// `confChipsHTML(c)` → chips + «📲 Escribir al cliente» + hueco para el panel. Para citas futuras no hechas; las pasadas usan confEstadoTxt.
export function confChipsHTML(c) {
    ccCss(); registro.set(c.id, c);
    const e = confEstado(c);
    const chips = Object.entries(CONF_ESTADOS).map(([k, v]) => `<button type="button" class="cc-chip ${v.cls} ${k === e ? 'on' : ''}" onclick="ccSetEstado('${esc(c.id)}','${k}',this)">${v.chip}</button>`).join('');
    const abierto = inlineAbiertos.has(c.id);
    const aviso = e === 'no_puede' ? `<div class="cc-aviso">El cliente no puede ese día: cambia la fecha con «✏ Modificar». Al guardar la fecha nueva, la confirmación vuelve a «Por confirmar» y se pide otra vez la víspera.</div>` : '';
    return `<div class="cc-row" data-cc="${esc(c.id)}">
        <div class="cc-lbl"><span>Confirmación con el cliente</span><b class="${CONF_ESTADOS[e].cls}">${esc(confEstadoTxt(c))}</b></div>
        <div class="cc-chips">${chips}</div>
        <button type="button" class="cc-escribir" onclick="ccEscribirToggle('${esc(c.id)}')">${abierto ? '▲ Ocultar el mensaje' : '📲 Escribir al cliente (mensaje listo ES / FR)'}</button>
        <div class="cc-inline" id="cc-inline-${esc(c.id)}"></div>${aviso}
    </div>`;
}
window.ccEscribirToggle = function (id) {
    if (inlineAbiertos.has(id)) inlineAbiertos.delete(id); else inlineAbiertos.add(id);
    const row = document.querySelector(`.cc-row[data-cc="${CSS.escape(id)}"] .cc-escribir`); if (row) row.textContent = inlineAbiertos.has(id) ? '▲ Ocultar el mensaje' : '📲 Escribir al cliente (mensaje listo ES / FR)';
    pintarInline(id);
};
// El Calendario lo llama después de cada render (los paneles abiertos se vuelven a pintar).
export function refrescarConfInline() { inlineAbiertos.forEach((id) => { if (document.getElementById('cc-inline-' + id)) pintarInline(id); }); }

// Panel de mensaje (tabs ES/FR + texto + Copiar + WhatsApp [+ botones de estado]). Compartido por la tarjeta y el pop-up.
async function panelMensajeHTML(c, opts) {
    const d = c.fecha.toDate(); const inf = await infoCliente(c);
    const dias = diasObjetivo(new Date()); const manana = ymd(d) === ymd(dias[0]);
    const l = lang[c.id] || (inf.idioma === 'fr' ? 'fr' : 'es'); lang[c.id] = l;   // el idioma que se ve es el que se guarda con el estado
    const txt = textos[c.id + l] != null ? textos[c.id + l] : mensajeCita(d, l, manana);
    const wa = inf.tel ? `<a class="cc-wa" href="https://wa.me/1${inf.tel}?text=${encodeURIComponent(txt)}" target="_blank" rel="noopener">Abrir WhatsApp con el mensaje</a>` : '';
    const estados = opts && opts.estados ? `<span class="sp"></span><button type="button" class="cc-ok" data-estado="confirmada">✓ Cliente confirmó</button><button type="button" class="cc-no" data-estado="sin_respuesta">Escrito, sin respuesta</button>` : '';
    return { html: `<div class="cc-tabs"><button type="button" class="${l === 'es' ? 'on' : ''}" data-lang="es">Español</button><button type="button" class="${l === 'fr' ? 'on' : ''}" data-lang="fr">Français</button></div>
        <label><span class="cc-pie">Mensaje listo para pegar en WhatsApp (puedes retocarlo)${inf.tel ? '' : ' · sin teléfono en la ficha del cliente'}</span><textarea data-k="${esc(c.id + l)}">${esc(txt)}</textarea></label>
        <div class="cc-acc"><button type="button" class="cc-copiar">📋 Copiar mensaje</button>${wa}${estados}</div>`, inf, l };
}
function cablearPanel(el, c, repintar) {
    const id = c.id; const ta = el.querySelector('textarea'); if (!ta) return;
    ta.addEventListener('input', () => { textos[ta.dataset.k] = ta.value; const a = el.querySelector('.cc-wa'); if (a) a.href = a.href.replace(/\?text=.*$/, '?text=' + encodeURIComponent(ta.value)); });
    el.querySelectorAll('.cc-tabs button').forEach((b) => { b.onclick = () => { lang[id] = b.dataset.lang; repintar(); }; });
    const cp = el.querySelector('.cc-copiar'); if (cp) cp.onclick = async () => { try { await navigator.clipboard.writeText(ta.value); cp.textContent = '✓ Copiado'; } catch (_) { ta.select(); try { document.execCommand('copy'); cp.textContent = '✓ Copiado'; } catch (e2) { cp.textContent = 'Selecciona y copia'; } } setTimeout(() => { cp.textContent = '📋 Copiar mensaje'; }, 1800); };
    el.querySelectorAll('[data-estado]').forEach((b) => { b.onclick = async () => {
        b.disabled = true;
        try { await setConfirmacion(id, b.dataset.estado, { idioma: lang[id] || 'es', mensaje: ta.value }); }
        catch (e) { alert('No se pudo guardar: ' + (e && e.message ? e.message : e)); b.disabled = false; }
    }; });
}
async function pintarInline(id) {
    const box = document.getElementById('cc-inline-' + id); if (!box) return;
    if (!inlineAbiertos.has(id)) { box.innerHTML = ''; return; }
    const c = registro.get(id); if (!c || !c.fecha || !c.fecha.toDate) return;
    if (box.querySelector('textarea:focus')) return;
    const p = await panelMensajeHTML(c, { estados: false });
    box.innerHTML = `<div class="cc-panel">${p.html}</div>`;
    cablearPanel(box, c, () => pintarInline(id));
}

// ---- Pop-up «Citas de mañana por confirmar» ----
async function pintar() {
    ccCss();
    const pend = citas.filter((c) => !confEstado(c));
    const sinResp = citas.filter((c) => confEstado(c) === 'sin_respuesta');
    let ov = document.getElementById('cc-ov');
    if ((!pend.length && !sinResp.length) || snoozed()) { if (ov) ov.remove(); return; }
    if (!ov) { ov = document.createElement('div'); ov.id = 'cc-ov'; document.body.appendChild(ov); }
    if (ov.querySelector('textarea:focus')) return;   // escribiendo: no repintar
    const hoy = new Date(); const dias = diasObjetivo(hoy);
    citas.forEach((c) => registro.set(c.id, c));
    const cab = (c, inf) => {
        const d = c.fecha.toDate();
        const quien = (Array.isArray(c.asignados) ? c.asignados.map((a) => a && a.nombre).filter(Boolean) : []).join(', ');
        const sub = [quien, c.cliente ? 'cliente: ' + c.cliente : '', inf.tel ? '📞 ' + inf.tel : 'sin teléfono en la ficha', c.descripcion ? c.descripcion : ''].filter(Boolean).join(' · ');
        return `<div class="cc-top"><div class="cc-hora">${hora24(d)}</div><div class="cc-t"><b>${esc(c.titulo || 'Cita')}</b><small>${esc(DIAS_ES[d.getDay()])} ${d.getDate()} · ${esc(sub)}</small></div></div>`;
    };
    const paneles = await Promise.all(pend.map((c) => panelMensajeHTML(c, { estados: true })));
    const cards = pend.map((c, i) => `<div class="cc-cita" data-id="${esc(c.id)}">${cab(c, paneles[i].inf)}${paneles[i].html}</div>`).join('');
    // Todavía sin respuesta: las que ya se escribieron. Se cierran desde aquí cuando el cliente contesta (antes desaparecían).
    const infosSr = await Promise.all(sinResp.map(infoCliente));
    const panelesSr = await Promise.all(sinResp.map((c) => waAbiertos.has(c.id) ? panelMensajeHTML(c, { estados: false }) : null));
    const cardsSr = sinResp.map((c, i) => {
        const cc = c.confirmacionCliente || {}; const quien = (cc.por || '').split(' ')[0];
        return `<div class="cc-cita cc-sr" data-id="${esc(c.id)}">${cab(c, infosSr[i])}
            <div class="cc-pie"><span class="cc-tag a">✉ Escrito${quien ? ' · ' + esc(quien) : ''}${cc.fechaISO ? ' · ' + esc(fechaCorta(cc.fechaISO)) : ''}</span> · todavía sin respuesta del cliente</div>
            <div class="cc-acc"><button type="button" class="cc-ok" data-estado="confirmada">✓ Ya confirmó</button><button type="button" class="cc-np" data-estado="no_puede">✖ No puede · reprogramar</button><button type="button" class="cc-rewa">${waAbiertos.has(c.id) ? '▲ Ocultar' : '📲 Volver a escribir'}</button></div>
            ${panelesSr[i] ? `<div class="cc-panel">${panelesSr[i].html}</div>` : ''}
        </div>`;
    }).join('');
    const fechaTxt = dias.length > 1 ? `${DIAS_ES[dias[0].getDay()]} ${dias[0].getDate()} y ${DIAS_ES[dias[1].getDay()]} ${dias[1].getDate()}` : `${DIAS_ES[dias[0].getDay()]} ${dias[0].getDate()} de ${MESES_ES[dias[0].getMonth()]}`;
    const titulo = pend.length ? `📅 Citas de mañana por confirmar · ${pend.length}` : `📅 Citas de mañana · ${sinResp.length} sin respuesta`;
    ov.innerHTML = `<div id="cc-box"><div class="cc-h"><div style="flex:1;min-width:0"><b>${titulo}</b><small>${esc(fechaTxt)} · escríbele a cada cliente hoy para que no se olvide</small></div><button type="button" class="cc-mas">Más tarde</button></div><div class="cc-body">${cards}${sinResp.length ? `<p class="cc-sub">Todavía sin respuesta · ${sinResp.length}</p>${cardsSr}` : ''}<div class="cc-pie">Vuelve a salir hasta que cada cita tenga respuesta. El estado también se cambia desde la tarjeta de la cita en el Calendario.</div></div></div>`;
    ov.querySelector('.cc-mas').onclick = () => { try { localStorage.setItem(SNOOZE_KEY, String(Date.now() + 3600000)); } catch (_) { } ov.remove(); };
    ov.querySelectorAll('.cc-cita').forEach((card) => {
        const id = card.dataset.id; const c = registro.get(id);
        cablearPanel(card, c, pintar);
        card.querySelectorAll('.cc-acc > [data-estado]').forEach((b) => { if (b.closest('.cc-panel')) return; b.onclick = async () => {
            b.disabled = true;
            try {
                await setConfirmacion(id, b.dataset.estado, { idioma: lang[id] || 'es' });
                if (b.dataset.estado === 'no_puede') {
                    if (typeof window.modificarCita === 'function') { ov.remove(); setTimeout(() => window.modificarCita(id), 150); }
                    else if (confirm('Marcado: el cliente no puede ese día. ¿Abrir el Calendario para ponerle la fecha nueva?')) location.href = (location.pathname.includes('/ops/') ? location.pathname.replace(/[^/]*$/, '') : 'ops/') + 'calendario.html';
                }
            } catch (e) { alert('No se pudo guardar: ' + (e && e.message ? e.message : e)); b.disabled = false; }
        }; });
        const rw = card.querySelector('.cc-rewa'); if (rw) rw.onclick = () => { if (waAbiertos.has(id)) waAbiertos.delete(id); else waAbiertos.add(id); pintar(); };
    });
}

function suscribir() {
    if (unsub) { unsub(); unsub = null; }
    const dias = diasObjetivo(new Date()); const ini = dias[0]; const fin = new Date(dias[dias.length - 1]); fin.setHours(23, 59, 59, 999);
    unsub = onSnapshot(query(collection(db, 'citas'), where('fecha', '>=', Timestamp.fromDate(ini)), where('fecha', '<=', Timestamp.fromDate(fin))), (s) => {
        citas = s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((c) => c.tipo === 'cita' && c.completada !== true && c.fecha && c.fecha.toDate).sort((a, b) => a.fecha.toMillis() - b.fecha.toMillis());
        pintar();
    }, () => {});
    clearTimeout(timer); const t = new Date(); t.setHours(24, 0, 5, 0); timer = setTimeout(suscribir, t - Date.now());   // a medianoche cambia «mañana»
    if (!intervalo) intervalo = setInterval(() => { if (!snoozed() && !document.getElementById('cc-ov')) pintar(); }, 60000);
}

onAuthStateChanged(auth, async (user) => {
    if (!user || !user.email || document.body.classList.contains('readonly-view')) return;
    miEmail = String(user.email).toLowerCase(); miNombre = user.displayName || miEmail;
    try { const eq = await getDoc(doc(db, 'equipo', miEmail)); if (eq.exists() && eq.data().nombre) miNombre = eq.data().nombre; } catch (_) { }
    try { const s = await getDoc(doc(db, 'rrhhConfig', 'citasConfirmar')); cfg = s.exists() ? s.data() : null; } catch (_) { cfg = null; }
    const personas = (cfg && Array.isArray(cfg.personas)) ? cfg.personas : [];
    if (!esMio(personas)) return;   // el pop-up solo a las personas configuradas; los chips del Calendario funcionan para todos
    suscribir();
});
