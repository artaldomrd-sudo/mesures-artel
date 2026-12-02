// Pop-up «Citas de mañana por confirmar» (Dylan 2026-12-02: «esta semana dos clientes se olvidaron de citas agendadas; que a Sara le
// llegue un pop-up el día antes para que escriba al cliente, con un mensaje pre-establecido en español o francés que pueda copiar
// y pegar en WhatsApp»). Se importa desde mensajeria-widget.js, así sale en TODAS las pantallas de ops/ que llevan ese widget.
//
// Reglas (decididas por Dylan 2026-12-02): entran todas las citas de tipo «Cita» (no los recordatorios) del día siguiente; el sábado
// también las del lunes (el domingo no se trabaja). Lo ve quien esté en `rrhhConfig/citasConfirmar.personas` (hoy: Sara). Vuelve a salir
// hasta que cada cita tenga respuesta («✓ Cliente confirmó» / «Escrito, sin respuesta»); «Más tarde» lo esconde una hora en ese
// navegador. El aviso push de las 8:30 lo manda functions (citasConfirmarAviso) a las mismas personas.
import { auth, db } from './firebase-config.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.13.0/firebase-auth.js';
import { collection, query, where, onSnapshot, doc, getDoc, updateDoc, Timestamp } from 'https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js';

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

const tel10 = (t) => { const d = String(t || '').replace(/\D/g, ''); return d.length === 11 && d[0] === '1' ? d.slice(1) : (d.length === 10 ? d : ''); };

let cfg = null, miEmail = '', miNombre = '', citas = [], lang = {}, textos = {}, clientesCache = {}, unsub = null, timer = null;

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

function css() {
    if (document.getElementById('cc-css')) return;
    const st = document.createElement('style'); st.id = 'cc-css';
    st.textContent = `
    #cc-ov { position: fixed; inset: 0; z-index: 9500; background: rgba(10,20,30,.55); display: flex; align-items: center; justify-content: center; padding: 12px; box-sizing: border-box; font-family: 'Arimo', Arial, sans-serif; }
    #cc-box { width: min(640px, 100%); max-height: 92vh; background: #fff; color: #1b2430; border-radius: 18px; box-shadow: 0 24px 60px rgba(0,0,0,.35); display: flex; flex-direction: column; overflow: hidden; }
    #cc-box .cc-h { padding: 16px 20px 12px; border-bottom: 1px solid #e6eaef; display: flex; align-items: center; gap: 12px; }
    #cc-box .cc-h b { display: block; font-size: 18px; } #cc-box .cc-h small { display: block; color: #6b7580; font-size: 13px; margin-top: 2px; }
    #cc-box .cc-body { padding: 14px 20px; overflow: auto; display: flex; flex-direction: column; gap: 12px; }
    .cc-cita { border: 1.5px solid #e6eaef; border-radius: 14px; padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; }
    .cc-top { display: flex; align-items: center; gap: 12px; } .cc-hora { flex: none; width: 64px; text-align: center; background: #eaf1f8; color: #0A3D62; border-radius: 10px; padding: 8px 0; font-weight: bold; font-size: 17px; }
    .cc-t { flex: 1; min-width: 0; } .cc-t b { font-size: 15.5px; display: block; line-height: 1.3; } .cc-t small { color: #6b7580; font-size: 12.5px; }
    .cc-tabs { display: flex; gap: 8px; } .cc-tabs button { border-radius: 999px; padding: 7px 14px; font-size: 13px; font-weight: bold; border: 1.5px solid #e6eaef; background: #fff; color: #1b2430; cursor: pointer; font-family: inherit; } .cc-tabs button.on { background: #0A3D62; border-color: #0A3D62; color: #fff; }
    .cc-cita textarea { width: 100%; box-sizing: border-box; min-height: 64px; border: 1.5px solid #e6eaef; border-radius: 10px; padding: 10px 12px; font-size: 14.5px; font-family: inherit; color: #1b2430; resize: vertical; }
    .cc-acc { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .cc-acc button, .cc-acc a { min-height: 42px; border-radius: 12px; border: 1.5px solid #e6eaef; background: #fff; color: #6b7580; font-weight: bold; font-size: 13.5px; padding: 0 14px; font-family: inherit; cursor: pointer; display: inline-flex; align-items: center; text-decoration: none; }
    .cc-acc .cc-copiar { background: #f4c430; border-color: #f4c430; color: #0A3D62; } .cc-acc .cc-wa { background: #25d366; border-color: #25d366; color: #fff; } .cc-acc .cc-ok { background: #e6f4ec; border-color: #1e8449; color: #1e8449; } .cc-acc .sp { flex: 1; }
    .cc-mas { min-height: 38px; border-radius: 999px; border: 1.5px solid #e6eaef; background: #fff; color: #6b7580; font-weight: bold; font-size: 13px; padding: 0 14px; font-family: inherit; cursor: pointer; }
    .cc-pie { font-size: 12.5px; color: #6b7580; }
    @media (max-width: 480px) { #cc-ov { align-items: flex-end; padding: 0; } #cc-box { border-radius: 18px 18px 0 0; max-height: 94vh; } .cc-acc button, .cc-acc a { flex: 1 1 45%; justify-content: center; } .cc-acc .sp { display: none; } }`;
    document.head.appendChild(st);
}

function snoozed() { if (forzado) return false; try { return Number(localStorage.getItem(SNOOZE_KEY) || 0) > Date.now(); } catch (_) { return false; } }

async function pintar() {
    css();
    const pend = citas.filter((c) => !c.confirmacionCliente);
    let ov = document.getElementById('cc-ov');
    if (!pend.length || snoozed()) { if (ov) ov.remove(); return; }
    if (!ov) { ov = document.createElement('div'); ov.id = 'cc-ov'; document.body.appendChild(ov); }
    if (ov.querySelector('textarea:focus')) return;   // escribiendo: no repintar
    const hoy = new Date(); const dias = diasObjetivo(hoy); const mananaYmd = ymd(dias[0]);
    const infos = await Promise.all(pend.map(infoCliente));
    const cards = pend.map((c, i) => {
        const d = c.fecha.toDate(); const inf = infos[i]; const manana = ymd(d) === mananaYmd;
        const l = lang[c.id] || (inf.idioma === 'fr' ? 'fr' : 'es');
        const txt = textos[c.id + l] != null ? textos[c.id + l] : mensajeCita(d, l, manana);
        const quien = (Array.isArray(c.asignados) ? c.asignados.map((a) => a && a.nombre).filter(Boolean) : []).join(', ');
        const sub = [quien, c.cliente ? 'cliente: ' + c.cliente : '', inf.tel ? '📞 ' + inf.tel : 'sin teléfono en la ficha', c.descripcion ? c.descripcion : ''].filter(Boolean).join(' · ');
        const wa = inf.tel ? `<a class="cc-wa" href="https://wa.me/1${inf.tel}?text=${encodeURIComponent(txt)}" target="_blank" rel="noopener">Abrir WhatsApp con el mensaje</a>` : '';
        return `<div class="cc-cita" data-id="${esc(c.id)}">
            <div class="cc-top"><div class="cc-hora">${hora24(d)}</div><div class="cc-t"><b>${esc(c.titulo || 'Cita')}</b><small>${esc(DIAS_ES[d.getDay()])} ${d.getDate()} · ${esc(sub)}</small></div></div>
            <div class="cc-tabs"><button type="button" class="${l === 'es' ? 'on' : ''}" data-lang="es">Español</button><button type="button" class="${l === 'fr' ? 'on' : ''}" data-lang="fr">Français</button></div>
            <label><span class="cc-pie">Mensaje listo para pegar en WhatsApp (puedes retocarlo)</span><textarea data-k="${esc(c.id + l)}">${esc(txt)}</textarea></label>
            <div class="cc-acc"><button type="button" class="cc-copiar">📋 Copiar mensaje</button>${wa}<span class="sp"></span><button type="button" class="cc-ok" data-estado="confirmada">✓ Cliente confirmó</button><button type="button" class="cc-no" data-estado="sin_respuesta">Escrito, sin respuesta</button></div>
        </div>`;
    }).join('');
    const fechaTxt = dias.length > 1 ? `${DIAS_ES[dias[0].getDay()]} ${dias[0].getDate()} y ${DIAS_ES[dias[1].getDay()]} ${dias[1].getDate()}` : `${DIAS_ES[dias[0].getDay()]} ${dias[0].getDate()} de ${MESES_ES[dias[0].getMonth()]}`;
    ov.innerHTML = `<div id="cc-box"><div class="cc-h"><div style="flex:1;min-width:0"><b>📅 Citas de mañana por confirmar · ${pend.length}</b><small>${esc(fechaTxt)} · escríbele a cada cliente hoy para que no se olvide</small></div><button type="button" class="cc-mas">Más tarde</button></div><div class="cc-body">${cards}<div class="cc-pie">Vuelve a salir hasta que cada cita tenga respuesta. Quien agenda la cita no tiene que hacer nada más.</div></div></div>`;
    ov.querySelector('.cc-mas').onclick = () => { try { localStorage.setItem(SNOOZE_KEY, String(Date.now() + 3600000)); } catch (_) { } ov.remove(); };
    ov.querySelectorAll('.cc-cita').forEach((card) => {
        const id = card.dataset.id; const ta = card.querySelector('textarea');
        ta.addEventListener('input', () => { textos[ta.dataset.k] = ta.value; const a = card.querySelector('.cc-wa'); if (a) a.href = a.href.replace(/\?text=.*$/, '?text=' + encodeURIComponent(ta.value)); });
        card.querySelectorAll('.cc-tabs button').forEach((b) => { b.onclick = () => { lang[id] = b.dataset.lang; pintar(); }; });
        card.querySelector('.cc-copiar').onclick = async () => { const b = card.querySelector('.cc-copiar'); try { await navigator.clipboard.writeText(ta.value); b.textContent = '✓ Copiado'; } catch (_) { ta.select(); try { document.execCommand('copy'); b.textContent = '✓ Copiado'; } catch (e2) { b.textContent = 'Selecciona y copia'; } } setTimeout(() => { b.textContent = '📋 Copiar mensaje'; }, 1800); };
        card.querySelectorAll('[data-estado]').forEach((b) => { b.onclick = async () => {
            b.disabled = true;
            try { await updateDoc(doc(db, 'citas', id), { confirmacionCliente: { estado: b.dataset.estado, por: miNombre, email: miEmail, fechaISO: new Date().toISOString(), idioma: lang[id] || 'es', mensaje: ta.value } }); }
            catch (e) { alert('No se pudo guardar: ' + (e && e.message ? e.message : e)); b.disabled = false; }
        }; });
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
    setInterval(() => { if (!snoozed() && !document.getElementById('cc-ov')) pintar(); }, 60000);
}

onAuthStateChanged(auth, async (user) => {
    if (!user || !user.email || document.body.classList.contains('readonly-view')) return;
    miEmail = String(user.email).toLowerCase(); miNombre = user.displayName || miEmail;
    try { const s = await getDoc(doc(db, 'rrhhConfig', 'citasConfirmar')); cfg = s.exists() ? s.data() : null; } catch (_) { cfg = null; }
    const personas = (cfg && Array.isArray(cfg.personas)) ? cfg.personas : [];
    if (!esMio(personas)) return;
    try { const eq = await getDoc(doc(db, 'equipo', miEmail)); if (eq.exists() && eq.data().nombre) miNombre = eq.data().nombre; } catch (_) { }
    suscribir();
});
