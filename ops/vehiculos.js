// Vehículos de la empresa (Dylan 2026-12-25: «la Hilux es mi vehículo personal, puede estar por defecto asignada a mí pero también
// existe la posibilidad de usar otro vehículo; igual con los demás… trabájalo como si fuese para Milim, una plataforma de uso general»).
// Antes la vía de envío «hilux» llevaba el nombre de Dylan fijo en el código y «camion» el de Wilson; los vehículos F-01/F-02/F-03 con
// sus costos estaban copiados a mano en Transportes, el Calculador de obra y Dotación. Ahora UNA lista en Firestore:
//   rrhhConfig/vehiculos = { lista: [{ id, nombre, tipo, responsableEmail, responsableNombre, activo, precioKey, rendKmGal, precioGal,
//                                       mantCadaKm, mantCosto, seguroAnual, depreAnual }], actualizado }
// la edita administración en Transportes («⚙️ Vehículos de la empresa») y la leen el selector de envío (envios.js), el Panel, el viaje
// de Transportes, el Calculador de obra, Dotación y el servidor (functions: vehiculoSrv). Sin doc (o sin permiso de lectura, p. ej.
// ALUCUFEL, que no lee rrhhConfig) se usa VEH_DEFAULT: nombres y costos de respaldo, SIN responsables (repo público: los correos
// viven solo en Firestore). El calculador del cuaderno (index.html) tiene su propia copia: es otra área.
import { doc, collection, onSnapshot, setDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js';

export const VEH_DEFAULT = [
    { id: 'F-01', nombre: 'Camión Kia K2700', tipo: 'camion', precioKey: 'Gasoil Óptimo', rendKmGal: 36, precioGal: 293.10, mantCadaKm: 5000, mantCosto: 10000, seguroAnual: 69500, depreAnual: 197997, activo: true },
    { id: 'F-02', nombre: 'Minivan KYC V3', tipo: 'minivan', precioKey: 'Gasolina Premium', rendKmGal: 40, precioGal: 341.10, mantCadaKm: 0, mantCosto: 0, seguroAnual: 69500, depreAnual: 186225, activo: true },
    { id: 'F-03', nombre: 'Camioneta Hilux', tipo: 'camioneta', precioKey: 'Gasoil Óptimo', rendKmGal: 45, precioGal: 293.10, mantCadaKm: 0, mantCosto: 0, seguroAnual: 100000, depreAnual: 0, activo: true },
];
// Las vías viejas guardadas en pedidos («camion» = el camión con Wilson, «hilux» = la camioneta de Dylan) se leen como estos vehículos.
export const VIA_LEGADO = { camion: 'F-01', hilux: 'F-03' };
export const TIPOS_VEH = { camion: 'Camión', camioneta: 'Camioneta', minivan: 'Minivan', carro: 'Carro', moto: 'Moto', otro: 'Otro' };
export const COMBUSTIBLES = ['Gasoil Óptimo', 'Gasoil Regular', 'Gasolina Premium', 'Gasolina Regular', 'GLP'];   // claves de config/preciosCombustible

let lista = null;      // null = todavía sin leer o sin permiso → respaldo
let personasEq = [];   // equipo activo [{ email, nombre }] para «quién lo lleva»
let iniciado = false;
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Completa un vehículo guardado con los costos de respaldo del mismo id (una lista editada a mano puede traer campos vacíos).
function completar(v) {
    const base = VEH_DEFAULT.find(d => d.id === v.id) || {};
    const num = (k) => (typeof v[k] === 'number' && !isNaN(v[k])) ? v[k] : (Number(v[k]) || base[k] || 0);
    return { ...base, ...v, precioKey: v.precioKey || base.precioKey || 'Gasoil Óptimo', rendKmGal: num('rendKmGal'), precioGal: num('precioGal'), mantCadaKm: num('mantCadaKm'), mantCosto: num('mantCosto'), seguroAnual: num('seguroAnual'), depreAnual: num('depreAnual') };
}
export function vehiculosTodos() { return (lista || VEH_DEFAULT).map(completar); }
export function vehiculos() { return vehiculosTodos().filter(v => v.activo !== false); }
export const hayListaVehiculos = () => Array.isArray(lista);
export function vehiculoDe(id) { if (!id) return null; const v = vehiculosTodos().find(x => x.id === id); return v || null; }
export function vehiculoDefault() { return vehiculos()[0] || null; }
// El vehículo del que esta persona es responsable (su vehículo por defecto al salir en ruta).
export function vehiculoDeEmail(email) { const e = String(email || '').toLowerCase(); if (!e) return null; return vehiculos().find(v => String(v.responsableEmail || '').toLowerCase() === e) || null; }
export const responsableDe = (v) => v && (v.responsableEmail || v.responsableNombre) ? { email: String(v.responsableEmail || '').toLowerCase(), nombre: v.responsableNombre || '' } : { email: '', nombre: '' };
export const vehiculoTxt = (v) => v ? v.nombre : 'Vehículo de la empresa';
export const combustibleDe = (v) => /gasolina/i.test(v && v.precioKey || '') ? 'Gasolina' : /glp/i.test(v && v.precioKey || '') ? 'GLP' : 'Gasoil';
export function personas() { return personasEq; }
// ¿Este texto libre («lo trajo Wilson en el camión») nombra un vehículo o a su responsable? → el vehículo; si no, null.
export function vehiculoPorTexto(t) {
    const s = String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    if (!s) return null;
    for (const v of vehiculos()) {
        const palabras = String(v.nombre || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/\s+/).filter(p => p.length >= 4);
        if (palabras.some(p => s.includes(p))) return v;
        const r = String(v.responsableNombre || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/\s+/)[0];
        if (r && r.length >= 3 && new RegExp('\\b' + r + '\\b').test(s)) return v;
    }
    if (/\bcamion\b/.test(s)) return vehiculos().find(v => v.tipo === 'camion') || null;
    return null;
}

// Arranque: lee la lista (en vivo) y el equipo activo. `onChange` se llama en cada cambio con la lista activa.
// (2026-12-29) Varios módulos de la misma página pueden suscribirse (Transportes + el formulario de compra): todos reciben cada cambio,
// no solo el primero que llamó. Antes el segundo llamador solo recibía la lista de ese instante y «Quién lo lleva» quedaba vacío.
const subs = [];
const avisar = () => subs.forEach(f => { try { f(vehiculos()); } catch (e) { console.error('vehiculos onChange', e); } });
export function iniciarVehiculos(db, onChange) {
    if (onChange) subs.push(onChange);
    if (iniciado) { if (onChange) onChange(vehiculos()); return; }
    iniciado = true;
    onSnapshot(doc(db, 'rrhhConfig', 'vehiculos'), (s) => { lista = s.exists() && Array.isArray(s.data().lista) ? s.data().lista : null; avisar(); }, () => { lista = null; avisar(); });
    onSnapshot(collection(db, 'equipo'), (s) => {
        personasEq = s.docs.filter(d => d.data().activo !== false && (d.data().nombre || '').trim()).map(d => ({ email: d.id.toLowerCase(), nombre: d.data().nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
        avisar();
    }, () => { });
}

// ---------------------------------------------------------------- Administración (Transportes → ⚙️ Vehículos de la empresa; solo admin)
const fmtN = (n) => (Number(n) || 0).toLocaleString('es-DO');
export function vehiculosAdminHTML() {
    const vs = vehiculosTodos();
    const persOpts = (sel) => `<option value="">— nadie fijo —</option>` + personas().map(p => `<option value="${esc(p.email)}" ${p.email === String(sel || '').toLowerCase() ? 'selected' : ''}>${esc(p.nombre)}</option>`).join('');
    const filas = vs.map((v, i) => `<tr style="${v.activo === false ? 'opacity:.55' : ''}">
        <td><input data-i="${i}" data-k="nombre" value="${esc(v.nombre)}" style="width:150px"></td>
        <td><select data-i="${i}" data-k="tipo" style="width:110px">${Object.entries(TIPOS_VEH).map(([k, t]) => `<option value="${k}" ${v.tipo === k ? 'selected' : ''}>${t}</option>`).join('')}</select></td>
        <td><select data-i="${i}" data-k="responsableEmail" style="width:150px">${persOpts(v.responsableEmail)}</select></td>
        <td style="text-align:center"><input type="checkbox" data-i="${i}" data-k="activo" ${v.activo !== false ? 'checked' : ''}></td>
    </tr>`).join('');
    const costos = vs.map((v, i) => `<tr style="${v.activo === false ? 'opacity:.55' : ''}"><td style="font-weight:bold">${esc(v.nombre)}</td>
        <td><select data-i="${i}" data-k="precioKey" style="width:140px">${COMBUSTIBLES.map(c => `<option ${v.precioKey === c ? 'selected' : ''}>${c}</option>`).join('')}</select></td>
        <td><input type="number" data-i="${i}" data-k="rendKmGal" value="${v.rendKmGal}" style="width:62px"></td>
        <td><input type="number" data-i="${i}" data-k="precioGal" value="${v.precioGal}" style="width:76px" title="Respaldo si el MICM no da precio"></td>
        <td><input type="number" data-i="${i}" data-k="seguroAnual" value="${v.seguroAnual}" style="width:84px"></td>
        <td><input type="number" data-i="${i}" data-k="depreAnual" value="${v.depreAnual}" style="width:84px"></td>
        <td><input type="number" data-i="${i}" data-k="mantCadaKm" value="${v.mantCadaKm}" style="width:66px"></td>
        <td><input type="number" data-i="${i}" data-k="mantCosto" value="${v.mantCosto}" style="width:76px"></td></tr>`).join('');
    return `<details id="veh-admin" style="margin:0 0 14px;background:#fff;border:1.5px solid #dde3ea;border-radius:12px;padding:10px 14px;">
        <summary style="cursor:pointer;font-weight:bold;color:#0A3D62;font-size:14px;">⚙️ Vehículos de la empresa <span style="font-weight:normal;color:#667;font-size:12.5px;">(${vehiculos().length} activos${hayListaVehiculos() ? '' : ' · lista de respaldo, todavía sin guardar'})</span></summary>
        <p style="margin:8px 0 4px;font-size:12.5px;color:#556;">Cada vehículo tiene un <b>responsable habitual</b>: es la persona que sale por defecto cuando un pedido se manda «en vehículo de la empresa» y el vehículo que se le propone al salir en ruta. Se puede cambiar en cada envío.</p>
        <div style="overflow:auto;"><table style="border-collapse:collapse;font-size:13px;min-width:560px;" id="veh-tabla">
            <thead><tr style="color:#667;font-size:12px;text-align:left;"><th>Nombre</th><th>Tipo</th><th>Responsable habitual</th><th>Activo</th></tr></thead>
            <tbody>${filas || '<tr><td colspan="4" style="color:#889;padding:6px;">Sin vehículos todavía.</td></tr>'}</tbody></table></div>
        <details style="margin-top:8px;font-size:13px;"><summary style="cursor:pointer;color:#0A3D62;">Costos para el viaje y el calculador (RD$)</summary>
            <div style="overflow:auto;margin-top:6px;"><table style="border-collapse:collapse;font-size:12.5px;min-width:760px;" id="veh-costos">
            <thead><tr style="color:#667;font-size:11.5px;text-align:left;"><th>Vehículo</th><th>Combustible (MICM)</th><th>km/gal</th><th>RD$/gal respaldo</th><th>Seguro/año</th><th>Depreciación/año</th><th>Mant. cada km</th><th>Costo mant.</th></tr></thead>
            <tbody>${costos}</tbody></table></div>
            <p style="margin:6px 0 0;font-size:12px;color:#667;">El precio del galón llega en vivo del MICM según el combustible; el de respaldo solo se usa si no hay dato. Seguro y depreciación se reparten por día (÷ 365) en cada viaje.</p>
        </details>
        <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;align-items:center;">
            <button onclick="vehAdminAgregar()" style="background:#fff;color:#0A3D62;border:1.5px solid #0A3D62;border-radius:7px;padding:7px 11px;font-weight:bold;font-family:'Arimo';font-size:12.5px;cursor:pointer;">＋ Vehículo</button>
            <button onclick="vehAdminGuardar()" style="background:#f6b93b;color:#1b2730;border:none;border-radius:7px;padding:8px 12px;font-weight:bold;font-family:'Arimo';font-size:13px;cursor:pointer;">Guardar lista</button>
            <span id="veh-admin-msg" style="font-size:12px;color:#667;"></span>
        </div>
    </details>`;
}
export function montarVehiculosAdmin({ db, contenedorId, usuario }) {
    const pintar = () => { const c = document.getElementById(contenedorId); if (!c) return; const abierto = !!(c.querySelector('#veh-admin') && c.querySelector('#veh-admin').open); c.innerHTML = vehiculosAdminHTML(); if (abierto) c.querySelector('#veh-admin').open = true; };
    const leerTabla = () => {
        const out = vehiculosTodos().map(v => ({ ...v }));
        document.querySelectorAll('#veh-tabla [data-i], #veh-costos [data-i]').forEach(el => {
            const i = Number(el.dataset.i), k = el.dataset.k; if (!out[i]) return;
            out[i][k] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? (Number(el.value) || 0) : el.value.trim();
        });
        out.forEach(v => { const p = personas().find(x => x.email === String(v.responsableEmail || '').toLowerCase()); v.responsableNombre = p ? p.nombre : (v.responsableEmail ? v.responsableNombre || '' : ''); });
        return out;
    };
    window.vehAdminAgregar = () => {
        lista = leerTabla();
        const n = lista.length + 1; let id = 'V-' + String(n).padStart(2, '0'); while (lista.some(v => v.id === id)) id = 'V-' + String(++n).padStart(2, '0');
        lista.push({ id, nombre: '', tipo: 'carro', responsableEmail: '', responsableNombre: '', activo: true, precioKey: 'Gasolina Premium', rendKmGal: 0, precioGal: 0, mantCadaKm: 0, mantCosto: 0, seguroAnual: 0, depreAnual: 0 });
        pintar(); const d = document.getElementById('veh-admin'); if (d) d.open = true;
        const ult = document.querySelector('#veh-tabla tbody tr:last-child input'); if (ult) ult.focus();
    };
    window.vehAdminGuardar = async () => {
        const l = leerTabla().filter(v => (v.nombre || '').trim());
        const msg = document.getElementById('veh-admin-msg');
        try {
            await setDoc(doc(db, 'rrhhConfig', 'vehiculos'), { lista: l, actualizado: serverTimestamp(), actualizadoPor: (usuario && usuario.nombre) || '' }, { merge: true });
            if (msg) { msg.textContent = '✓ Guardado'; setTimeout(() => { msg.textContent = ''; }, 2500); }
        } catch (e) { alert('No se pudo guardar la lista de vehículos: ' + (e && e.message ? e.message : e)); }
    };
    iniciarVehiculos(db, pintar);
    pintar();
}
