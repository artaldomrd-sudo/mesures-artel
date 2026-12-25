// Cómo llega el material (2026-11-03, Dylan: «tenemos 4 formas de recibir materiales… vamos a reconstruir los caminos»). Campo
// `orders.envio = { via, quien, nota, por, fechaISO }`. Lo eligen ALUCUFEL al marcar listo (y sus compras directas), la oficina en
// Compras y en Fábrica interna. Lo leen Transportes, Instalación, el Panel (Hilux) y el push (functions/index.js → viaEnvioSrv: si
// cambia una regla, cambiar la otra).
//   vehiculo    → un vehículo de la empresa (ops/vehiculos.js) con quién lo lleva: `envio.vehiculoId` + `envio.quienEmail`/`quien`; sin
//                 persona, el responsable habitual del vehículo. Sale en Transportes (a todos los choferes; «te toca a ti» al conductor),
//                 en el Panel como «Para llevar · <vehículo> · <persona>» para el conductor, y el push va al conductor.
//                 (Dylan 2026-12-25: reemplaza a «camion» = Camión ARTAL (Wilson) y a «hilux» = Dylan en la Hilux, que llevaban los
//                 nombres fijos en el código; las dos se siguen leyendo como vehículo F-01 / F-03 — VIA_LEGADO.)
//   guagua      → Transportes y TODO el equipo de obra en Instalación; cualquiera marca «Recibido». Push a obra + gerencia.
//   externo     → el equipo asignado a esa obra lo recibe en la obra (Instalación). Push a ese equipo.
//   contratista → lo trae e instala un contratista (Delvis): no es tarea de nadie de ARTAL; solo se informa.
// Sin `envio`: vehículo de la empresa por defecto (el primero de la lista), salvo que el pedido esté asignado a un contratista externo.
import { doc, updateDoc, serverTimestamp, arrayUnion } from 'https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js';
import { fotoPartes, restoPendiente, restoTxt } from './chofer-pendientes.js';   // (auditoría 2026-11-12) importación circular inofensiva: solo se usa dentro de funciones
import { itemsDe, recibidas, partesDeItem, faltaEnObra, partesTxt } from './partes.js';
import { vehiculos, vehiculoDe, vehiculoDefault, responsableDe, personas, VIA_LEGADO, hayListaVehiculos } from './vehiculos.js';

export const VIAS = {
    vehiculo: { ico: '🚗', txt: 'Vehículo de la empresa', corto: 'Vehículo' },
    guagua: { ico: '🚌', txt: 'Guagua / encomienda', corto: 'Guagua' },
    externo: { ico: '🚛', txt: 'Transporte externo', corto: 'Transporte externo', pideQuien: 'Transportista (nombre)' },
    contratista: { ico: '🧰', txt: 'Lo trae e instala el contratista', corto: 'Contratista', pideQuien: 'Contratista (nombre)' },
};
export const VIAS_ALUCUFEL = ['vehiculo', 'guagua', 'externo'];   // lo que puede elegir ALUCUFEL

export function viaDe(o) {
    const v = o && o.envio && o.envio.via;
    if (v && VIA_LEGADO[v]) return 'vehiculo';
    if (v && VIAS[v]) return v;
    const asig = Array.isArray(o && o.asignadosInstalador) ? o.asignadosInstalador : [];
    if (asig.some(a => a && (a.externo === true || String(a.email || '').startsWith('contratista:')))) return 'contratista';
    return 'vehiculo';
}
// El vehículo del envío: el elegido, el que corresponde a una vía vieja («camion»/«hilux»), o el primero de la lista. Puede ser null
// si la empresa no tiene vehículos cargados (entonces solo se dice «vehículo de la empresa»).
export function envioVehiculo(o) {
    const e = (o && o.envio) || {};
    return vehiculoDe(e.vehiculoId) || (VIA_LEGADO[e.via] ? vehiculoDe(VIA_LEGADO[e.via]) : null) || (e.vehiculoNombre ? { id: e.vehiculoId || '', nombre: e.vehiculoNombre } : null) || vehiculoDefault();
}
// Quién lo lleva: la persona elegida en el envío o el responsable habitual del vehículo. { email, nombre } (vacíos si nadie).
export function envioConductor(o) {
    const e = (o && o.envio) || {};
    if (viaDe(o) !== 'vehiculo') return { email: '', nombre: '' };
    if (e.quienEmail || (e.quien && !VIA_LEGADO[e.via])) return { email: String(e.quienEmail || '').toLowerCase(), nombre: e.quien || '' };
    return responsableDe(envioVehiculo(o));
}
export const esMiVehiculo = (o, email) => { const c = envioConductor(o); return !!c.email && c.email === String(email || '').toLowerCase(); };
export function quienDe(o) {
    if (viaDe(o) === 'vehiculo') return envioConductor(o).nombre;
    if (o && o.envio && o.envio.quien) return o.envio.quien;
    const asig = Array.isArray(o && o.asignadosInstalador) ? o.asignadosInstalador : [];
    const c = asig.find(a => a && (a.externo === true || String(a.email || '').startsWith('contratista:')));
    return c ? String(c.nombre || '').replace(/\s*\(contratista\)\s*/i, '') : '';
}
export const envioTxt = (o) => {
    const v = viaDe(o), q = quienDe(o);
    if (v === 'vehiculo') { const veh = envioVehiculo(o); return `🚗 ${veh ? veh.nombre : 'Vehículo de la empresa'}${q ? ' · ' + q : ''}`; }
    return `${VIAS[v].ico} ${VIAS[v].corto}${q ? ' · ' + q : ''}`;
};
// ¿Va en Transportes (pantalla del chofer)? Todo lo que lleva un vehículo de la empresa o llega por guagua.
export const vaEnTransportes = (o) => ['vehiculo', 'guagua'].includes(viaDe(o));
// ¿Se recibe desde Instalación? (guagua → todo el equipo de obra; externo → los asignados a esa obra, o todo el equipo si no hay)
export function seRecibeEnInstalacion(o, email) {
    const v = viaDe(o);
    if (v === 'guagua') return true;
    if (v !== 'externo') return false;
    const asig = (Array.isArray(o.asignadosInstalador) ? o.asignadosInstalador : []).map(a => String(a && a.email || '').toLowerCase()).filter(e => e.includes('@'));
    if (o.asignadoInstaladorEmail) asig.push(String(o.asignadoInstaladorEmail).toLowerCase());
    return !asig.length || asig.includes(String(email || '').toLowerCase());
}

// Selector reutilizable: radios + vehículo/persona para «vehículo de la empresa» + campo «quién» cuando la vía lo pide.
// `prefijo` hace únicos los ids. Las personas salen del equipo activo (vehiculos.js → personas()) más los responsables de la lista.
function personasSelector() {
    const m = new Map(); personas().forEach(p => m.set(p.email, p.nombre));
    vehiculos().forEach(v => { const r = responsableDe(v); if (r.email && !m.has(r.email)) m.set(r.email, r.nombre || r.email); });
    return Array.from(m, ([email, nombre]) => ({ email, nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}
export function selectorEnvioHTML(prefijo, o, vias = Object.keys(VIAS)) {
    const actual = viaDe(o || {}), q = (o && o.envio && o.envio.quien) || quienDe(o || {});
    const vs = vehiculos(), veh = envioVehiculo(o || {}), cond = envioConductor(o || {});
    const pers = personasSelector();
    const esc = (x) => String(x == null ? '' : x).replace(/"/g, '&quot;');
    const vehRow = vs.length
        ? `<div id="${prefijo}-veh-row" style="display:${actual === 'vehiculo' ? 'grid' : 'none'};grid-template-columns:1fr 1fr;gap:8px;margin:0 0 2px 26px;">
            <label style="display:grid;gap:3px;font-size:12px;color:#667;margin:0;">Vehículo<select id="${prefijo}-veh" onchange="window.__envioVehCambio('${prefijo}')" style="padding:8px;border:1.5px solid #ddd;border-radius:8px;font-size:14px;font-family:inherit;">${vs.map(v => `<option value="${esc(v.id)}" ${veh && v.id === veh.id ? 'selected' : ''}>${esc(v.nombre)}</option>`).join('')}</select></label>
            <label style="display:grid;gap:3px;font-size:12px;color:#667;margin:0;">Quién lo lleva <span id="${prefijo}-resp" style="color:#889;"></span><select id="${prefijo}-pers" style="padding:8px;border:1.5px solid #ddd;border-radius:8px;font-size:14px;font-family:inherit;"><option value="">— la oficina decide —</option>${pers.map(p => `<option value="${esc(p.email)}" ${p.email === cond.email ? 'selected' : ''}>${esc(p.nombre)}</option>`).join('')}</select></label>
           </div>`
        : `<div id="${prefijo}-veh-row" style="display:${actual === 'vehiculo' ? 'block' : 'none'};margin:0 0 2px 26px;font-size:12.5px;color:#667;">La oficina decide el vehículo y quién lo lleva.</div>`;
    return `<div class="envio-sel" style="display:grid;gap:6px;">
        ${vias.map(v => `<label style="display:flex;gap:8px;align-items:center;font-size:14px;font-weight:normal;margin:0;padding:7px 10px;border:1.5px solid #e3e8ee;border-radius:8px;cursor:pointer;background:#fff;"><input type="radio" name="${prefijo}-via" value="${v}" ${v === actual ? 'checked' : ''} onchange="window.__envioViaCambio('${prefijo}', this.value)" style="width:18px;height:18px;min-height:0;margin:0;flex:none;"> <span>${VIAS[v].ico} ${VIAS[v].txt}</span></label>${v === 'vehiculo' ? vehRow : ''}`).join('')}
        <div id="${prefijo}-quien-row" style="display:${['externo', 'contratista'].includes(actual) ? 'block' : 'none'};"><input type="text" id="${prefijo}-quien" value="${esc(['externo', 'contratista'].includes(actual) ? q : '')}" placeholder="¿Quién lo lleva? (nombre)" style="width:100%;box-sizing:border-box;padding:9px;border:1.5px solid #ddd;border-radius:8px;font-size:14px;font-family:inherit;"></div>
    </div>`;
}
if (typeof window !== 'undefined') {
    window.__envioViaCambio = (prefijo, via) => {
        const q = document.getElementById(prefijo + '-quien-row'); if (q) q.style.display = ['externo', 'contratista'].includes(via) ? 'block' : 'none';
        const r = document.getElementById(prefijo + '-veh-row'); if (r) r.style.display = via === 'vehiculo' ? (r.querySelector('select') ? 'grid' : 'block') : 'none';
    };
    // Al cambiar de vehículo, la persona pasa a ser su responsable habitual (editable).
    window.__envioVehCambio = (prefijo) => {
        const vs = document.getElementById(prefijo + '-veh'), ps = document.getElementById(prefijo + '-pers'), lbl = document.getElementById(prefijo + '-resp');
        if (!vs || !ps) return;
        const r = responsableDe(vehiculoDe(vs.value));
        if (r.email && Array.from(ps.options).some(op => op.value === r.email)) ps.value = r.email;
        if (lbl) lbl.textContent = r.nombre ? '(habitual: ' + r.nombre + ')' : '';
    };
}
// Lee el selector → objeto `envio` (o null si no se eligió nada).
export function leerSelectorEnvio(prefijo, usuario) {
    const r = document.querySelector(`input[name="${prefijo}-via"]:checked`); if (!r) return null;
    const via = r.value; const qEl = document.getElementById(prefijo + '-quien');
    const out = { via, quien: ['externo', 'contratista'].includes(via) && qEl ? qEl.value.trim() : '', por: (usuario && usuario.nombre) || '', fechaISO: new Date().toISOString() };
    if (via === 'vehiculo') {
        const vs = document.getElementById(prefijo + '-veh'), ps = document.getElementById(prefijo + '-pers');
        const veh = vs ? vehiculoDe(vs.value) : null;
        if (veh) { out.vehiculoId = veh.id; out.vehiculoNombre = veh.nombre; }
        if (ps && ps.value) { out.quienEmail = ps.value; out.quien = (ps.options[ps.selectedIndex] || {}).text || ''; }
    }
    return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// UNA sola escritura de «Entregado» (auditoría 2026-11-12: la hacían por su cuenta Transportes, Instalación («Recibido») y
// Mi día («Entregado»), cada una con un juego de campos distinto). Escribe lo que escribía Transportes:
//   entregado, fechaEntregado, enRuta:false, restoEnRuta:false, recepcionInstalador {nombre, firma, fecha[, via]},
//   recibidoPartes / entregaPartes (acumulado de lo que ya llegó a la obra), entregaCompleta, entregaFaltan, entregas[] (arrayUnion
//   con partes y resto), y status:'completado' solo si llegó TODO y el pedido no necesita instalador (compra directa / «solo
//   recoger») o ya está instalado. Lo demás lo hacen los triggers
//   del servidor (pedidoSigueTrabajo / pedidoEntregadoInterno).
// opts: { via, recibio, firma (dataURL o null), nota, desde ('mi-dia', 'instalacion'…), quien, partes { iid: [k…] } (lo recibido ahora) }
// fs: opcional, { doc, updateDoc, serverTimestamp, arrayUnion } para quien tenga su propio Firestore (Mi día en modo demo).
export async function marcarEntregado(db, orderId, o, usuario, opts = {}, fs = null) {
    const F = fs || { doc, updateDoc, serverTimestamp, arrayUnion };
    o = o || {};
    const recibio = String(opts.recibio || (usuario && usuario.nombre) || '').trim();
    const chofer = (usuario && usuario.nombre) || '';
    const noNecesitaInstalador = o.docType === 'COMPRA_DIRECTA' || o.sinInstalacion === true;
    const ahoraISO = new Date().toISOString();
    // Partes que llegan en ESTA entrega: lo que marcó el chofer (opts.partes = { iid: [k…] }) o, si nadie marcó nada (Mi día,
    // Instalación, entrega externa), lo que fábrica tenía listo. Se ACUMULA sobre lo ya recibido (2026-11-24, caso Shirley).
    const esCompra = o.docType === 'COMPRA_DIRECTA';
    const ahora = esCompra ? {} : (opts.partes && typeof opts.partes === 'object' ? opts.partes : fotoPartes(o));
    const acumulado = {};
    itemsDe(o).forEach(iid => { const u = new Set([...recibidas(o, iid), ...(Array.isArray(ahora[iid]) ? ahora[iid] : [])]); const set = partesDeItem(o, iid).map(p => p.k); const l = set.filter(k => u.has(k)); if (l.length) acumulado[iid] = l; });
    const despues = { ...o, entregado: true, recibidoPartes: acumulado, entregaPartes: acumulado };
    const falta = esCompra ? [] : faltaEnObra(despues);
    const entregaCompleta = esCompra ? true : !falta.length;
    const completa = entregaCompleta && (o.instalado === true || noNecesitaInstalador);
    const resto = restoPendiente(despues);
    const ahoraTxt = esCompra ? '' : partesTxt(o, Object.entries(ahora).map(([iid, partes]) => ({ iid, ref: (((o.appJSON || {}).inputsData || {})[iid] || {}).ref || ('ítem ' + iid), partes: Array.isArray(partes) ? partes : [] })).filter(r => r.partes.length));
    const entrega = { fechaISO: ahoraISO, recibio, chofer, partes: ahoraTxt, resto: resto.length ? restoTxt(resto) : '', completa: entregaCompleta };
    if (opts.via) { entrega.via = opts.via; entrega.quien = opts.quien || ''; }
    const datos = {
        entregado: true, fechaEntregado: F.serverTimestamp(), enRuta: false, restoEnRuta: false,
        recepcionInstalador: { nombre: recibio, firma: opts.firma || null, fecha: F.serverTimestamp(), ...(opts.via ? { via: opts.via } : {}) },
        recibidoPartes: acumulado, entregaPartes: acumulado,
        entregaCompleta, entregaFaltan: entregaCompleta ? '' : partesTxt(o, falta),
        entregas: F.arrayUnion(entrega),
        ...(opts.nota ? { notaEntrega: opts.nota } : {}),
        ...(opts.desde ? { entregadoDesde: opts.desde } : {}),
        ...(completa ? { status: 'completado' } : {})
    };
    await F.updateDoc(F.doc(db, 'orders', orderId), datos);
    return datos;
}
