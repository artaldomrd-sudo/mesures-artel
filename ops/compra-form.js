// Formulario de COMPRA DIRECTA (artículos comprados hechos a un proveedor) — módulo compartido (2026-12-29).
// Antes vivía entero dentro de ops/compras.html; Dylan decidió que las compras se registran y se siguen en TRANSPORTES
// («ahí se gestionan los pedidos hechos y ahí mismo se verifica el transporte»), así que el formulario se monta en la pestaña
// «🛒 Compras» de ops/chofer.html y compras.html queda como acceso directo con el mismo módulo. Los ids `c-*` y los campos
// que escribe en `orders` (docType COMPRA_DIRECTA, status, envio, instalacion, repartos, pedidoVinculado*, compraPdfs…) no
// cambian: el servidor (instalacionAlListo), Historial, Instalación y Transportes los leen igual.
//
// montarCompraForm({ root, db, storage, usuario, getCompra, alGuardar }) → pinta el formulario dentro de `root` y deja en
// window las funciones que usan los onclick inline (onClienteSel, registrarCompra, editarCompra, cambiarEstadoCompra…).
// `getCompra(id)` devuelve la compra guardada (para editar / cambiar estado / eliminar); `alGuardar(id, datos)` es opcional.
import { collection, query, where, onSnapshot, getDocs, doc, setDoc, updateDoc, serverTimestamp, arrayUnion } from 'https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js';
import { ref, uploadBytes, getDownloadURL } from 'https://www.gstatic.com/firebasejs/10.13.0/firebase-storage.js';
import { idProyectoDe } from './proyecto-id.js';
import { borrarConRegistro } from './papelera.js';
import { mismaObra } from './obras-util.js';
import { buildClientMap, clientList, normalizarCliente, normalizarObra, esGpsTexto } from './clients.js';
import { selectorEnvioHTML, leerSelectorEnvio } from './envios.js';
import { iniciarVehiculos } from './vehiculos.js';
import { etiquetaPedido } from './estados.js';

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const lblEstado = (st) => st === 'pendiente_proveedor' ? 'Pendiente del proveedor' : etiquetaPedido(st);
// Archivos de una orden de compra (soporta el campo viejo compraPdfUrl singular).
export function compraArchivosDe(o) {
    const arr = Array.isArray(o && o.compraPdfs) ? o.compraPdfs.slice() : [];
    if (!arr.length && o && o.compraPdfUrl) arr.push({ url: o.compraPdfUrl, nombre: o.compraPdfNombre || 'orden de compra', tipo: o.compraArchivoTipo || 'pdf' });
    return arr;
}
export const PROVEEDORES_SEED = [
    'Industrias Domiguez', 'Jaraba', 'Plasticos comerciales', 'Plasticos y espejos',
    'Euroamerica', 'Blinds company', 'Alucufel', 'Ferreteria Suplax', 'StockAlu',
    'Delvis Shutters', 'Ferreteria Home Acosta', 'Ferreteria Hnos Esteban',
    'Ferreteria Virgomar', 'A2N hierro', 'Mundo del cristal'
];

export const FORM_CSS = `
.cf-box{background:#fff;border:2px solid #F2B705;border-radius:16px;padding:16px 18px;margin-bottom:14px;box-shadow:0 10px 24px -18px rgba(10,61,98,.4)}
.cf-box .cf-head{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px}
.cf-box .cf-head h2{margin:0;font-size:19px;color:#0A3D62;font-family:'Archivo','Inter','Arimo',sans-serif}
.cf-box .cf-head small{font-size:12.5px;color:#5b6b7b}
.cf-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px 12px}
.cf-grid .cf-f{display:flex;flex-direction:column;gap:4px;min-width:0}
.cf-grid .cf-f.w2{grid-column:span 2}.cf-grid .cf-f.w3{grid-column:1/-1}
.cf-box label{font-size:12px;font-weight:bold;color:#0A3D62;margin:0}
.cf-box input[type=text],.cf-box input[type=number],.cf-box input[type=file],.cf-box textarea,.cf-box select{width:100%;padding:10px;border:1.5px solid #d9dee5;border-radius:9px;font-family:'Arimo',sans-serif;font-size:14px;min-height:42px;box-sizing:border-box;background:#fff}
.cf-box textarea{min-height:44px;resize:vertical}
.cf-chips{display:flex;gap:6px;flex-wrap:wrap}
.cf-chips button{border-radius:999px;padding:8px 13px;font-weight:bold;font-family:'Arimo',sans-serif;font-size:13px;cursor:pointer;border:1.5px solid #cfd6de;background:#fff;color:#334;min-height:38px}
.cf-chips button.on{background:#0A3D62;color:#fff;border-color:#0A3D62}
.cf-chips button:disabled{opacity:.45;cursor:default}
.cf-lnk{background:#eef4fb;color:#1f6aa5;border:1px solid #cfe0f2;border-radius:999px;font-size:12px;font-weight:bold;padding:4px 12px;cursor:pointer;font-family:'Arimo',sans-serif}
.cf-lnk.amb{background:#fff7e0;color:#8a6d00;border-color:#f1d98a}
.cf-acts{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:12px}
.cf-acts .cf-submit{background:linear-gradient(180deg,#ffd634,#F2B705);color:#12314B;border:0;border-radius:12px;padding:0 20px;min-height:46px;font-weight:800;font-family:'Archivo','Inter','Arimo',sans-serif;font-size:15px;cursor:pointer}
.cf-acts .cf-cancel{background:#eef1f4;color:#556;border:0;border-radius:12px;padding:0 16px;min-height:46px;font-weight:bold;font-family:'Arimo',sans-serif;cursor:pointer}
.cf-hint{font-size:11.5px;color:#888;margin:0}
.cf-aviso{font-size:12px;color:#b9770e;background:#fff8e8;border:1.5px solid #F2B705;border-radius:7px;padding:7px 9px;margin-top:6px}
@media (max-width:760px){.cf-grid{grid-template-columns:1fr}.cf-grid .cf-f.w2{grid-column:auto}.cf-box input,.cf-box select,.cf-box textarea{font-size:16px}}
`;

function formHTML() {
    return `<div class="cf-box" id="compra-form-box">
    <div class="cf-head"><h2 id="form-title">Registrar una compra</h2><small>Lo que se compra hecho a un proveedor (tubos, puertas, vidrio…). Aparece en «Para buscar» o «En espera» según cómo llega.</small></div>
    <div class="cf-grid">
        <div class="cf-f"><label>Proveedor</label><select id="c-proveedor-sel" onchange="onProveedorSel()"></select><input type="text" id="c-proveedor" placeholder="Escribe el proveedor nuevo" autocomplete="off" style="display:none;margin-top:6px;"></div>
        <div class="cf-f"><label>Cliente</label><select id="c-cliente-sel" onchange="onClienteSel()"></select><input type="text" id="c-cliente" placeholder="Escribe el nombre del cliente nuevo" autocomplete="off" style="display:none;margin-top:6px;"><div id="c-cliente-aviso" class="cf-aviso" style="display:none;"></div></div>
        <div class="cf-f"><label>Obra (en curso primero)</label><select id="c-obra-sel" onchange="onObraSel()"></select><input type="text" id="c-obra" placeholder="Escribe la obra o dirección nueva" autocomplete="off" style="display:none;margin-top:6px;"><div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"><button type="button" class="cf-lnk" id="c-obra-todas" onclick="toggleObrasTodas()">➕ Ver todas las obras (historial)</button><button type="button" class="cf-lnk amb" id="c-rep-btn" onclick="toggleReparto()">📦 Para varias obras (repartir)</button></div></div>
        <div class="cf-f w3" id="c-repartos" style="display:none;background:#fffbea;border:1.5px dashed #f1d98a;border-radius:10px;padding:10px;">
            <div style="font-size:12px;color:#8a6d00;margin-bottom:6px;">A qué obras va y cuánto le toca a cada una.</div>
            <div id="c-rep-filas"></div>
            <div><button type="button" class="cf-lnk" onclick="repAddFila()">+ Otra obra</button></div>
            <div id="c-rep-total" style="font-size:12px;color:#556;margin-top:6px;"></div>
        </div>
        <div class="cf-f w2"><label>Dónde se entrega <span style="font-weight:normal;color:#888;">(dirección, opcional)</span></label><input type="text" id="c-direccion" placeholder="Ej: Av. 27 de Febrero 123, Santiago · local al lado de la ferretería" autocomplete="off"></div>
        <div class="cf-f"><label>Enlace de Google Maps o coordenadas</label><input type="text" id="c-gps" placeholder="https://maps.app.goo.gl/… o 19.45, -70.69" autocomplete="off"><p class="cf-hint" id="c-gps-hint"></p></div>
        <div class="cf-f w2"><label>Qué se compró</label><textarea id="c-descripcion" placeholder="Ej: 20 tubos de aluminio 100x45, 3 puertas de vidrio templado…"></textarea></div>
        <div class="cf-f"><label>Cantidad de artículos</label><input type="number" id="c-cantidad" min="1" value="1"></div>
        <div class="cf-f w2"><label>Orden de compra o factura <span style="font-weight:normal;color:#888;">(PDF o foto, opcional)</span></label><input type="file" id="c-pdf" accept="application/pdf,image/png,image/jpeg" multiple><div id="c-pdf-actual" style="font-size:12px;color:#666;margin-top:4px;display:none;"></div></div>
        <div class="cf-f"><label>Estado</label>
            <select id="c-status" style="display:none;"><option value="pendiente_proveedor">Pendiente del proveedor</option><option value="listo_para_cargar">Listo para cargar</option><option value="completado" disabled>Completado</option></select>
            <div class="cf-chips" id="c-status-fichas"><button type="button" data-v="listo_para_cargar" onclick="setEstadoCompra('listo_para_cargar')">📦 Ya se puede buscar</button><button type="button" data-v="pendiente_proveedor" onclick="setEstadoCompra('pendiente_proveedor')">⏳ El proveedor avisa</button></div>
            <div id="c-alu-nota" style="display:none;margin-top:6px;background:#eef4fb;border-radius:8px;padding:8px 10px;font-size:13px;color:#1f4e7a;">🏗️ Compra a ALUCUFEL: les llega a ellos; al mandarla la marcan enviada y eligen cómo llega.</div>
        </div>
        <div class="cf-f w2" id="c-inst-wrap"><label>¿Qué es esta compra?</label>
            <div class="cf-chips" id="c-inst-fichas"><button type="button" data-v="ninguna" onclick="setInstModo('ninguna')">🏬 Material sin instalación</button><button type="button" data-v="nueva" onclick="setInstModo('nueva')">🔧 Un trabajo: hay que instalarlo</button><button type="button" data-v="existente" onclick="setInstModo('existente')">🔗 Para un trabajo que ya existe</button></div>
            <select id="c-inst-trabajo" style="display:none;margin-top:6px;"></select>
            <p id="c-inst-hint" class="cf-hint"></p>
        </div>
        <div class="cf-f" id="c-envio-wrap"><label>¿Cómo llega?</label><div id="c-envio-box"></div></div>
    </div>
    <div class="cf-acts"><button type="button" class="cf-submit" id="c-btn" onclick="registrarCompra()">Registrar compra</button><button type="button" class="cf-cancel" id="c-cancel-btn" onclick="cancelarEdicion()" style="display:none;">Cancelar edición</button><span class="cf-hint">«El proveedor avisa» no le aparece al chofer; «Ya se puede buscar» sí.</span></div>
</div>`;
}

export function montarCompraForm({ root, db, storage, usuario, getCompra, alGuardar }) {
    if (!root) return;
    if (!document.getElementById('compra-form-css')) { const st = document.createElement('style'); st.id = 'compra-form-css'; st.textContent = FORM_CSS; document.head.appendChild(st); }
    root.innerHTML = formHTML();
    // Vehículos y equipo para «¿Cómo llega?» (2026-12-25). Llegan después de pintar el formulario: se repinta el selector mientras la
    // persona no lo haya tocado (Dylan 2026-12-29: «Quién lo lleva» solo decía «la oficina decide»).
    let envioTocado = false;   // la suscripción a vehículos va al final de montarCompraForm (su callback puede dispararse en el acto)
    const $ = id => document.getElementById(id);
    const NUEVO = '__nuevo__';
    let clientMap = new Map(), ordersCache = [], clientesCache = [];
    const ESTADOS_ABIERTOS = ['solicitada', 'costeada', 'enviada_cliente', 'pendiente_fabrica', 'en_fabrica', 'parcialmente_listo', 'listo_para_cargar', 'parcialmente_instalado', 'pendiente_proveedor'];
    let ordersAbiertos = [], ordersCompletados = [], completadosCargados = false;
    const unirOrders = () => { const m = new Map(); [...ordersCompletados, ...ordersAbiertos].forEach(o => m.set(o._id, o)); ordersCache = [...m.values()]; refreshClientMap(); refreshProveedores(); };
    onSnapshot(query(collection(db, 'orders'), where('status', 'in', ESTADOS_ABIERTOS)), (snap) => { ordersAbiertos = snap.docs.map(d => ({ _id: d.id, ...d.data() })); unirOrders(); }, () => {});
    async function cargarCompletados() {
        if (completadosCargados) return; completadosCargados = true;
        try { const snap = await getDocs(query(collection(db, 'orders'), where('status', '==', 'completado'))); ordersCompletados = snap.docs.map(d => ({ _id: d.id, ...d.data() })); unirOrders(); poblarObras(); }
        catch (e) { completadosCargados = false; console.warn('completados', e); }
    }
    onSnapshot(collection(db, 'clientes'), (snap) => { clientesCache = snap.docs.map(d => d.data()); refreshClientMap(); }, () => {});

    function refreshClientMap() {
        clientMap = buildClientMap(ordersCache, clientesCache);
        const sel = $('c-cliente-sel'); if (!sel) return;
        const prev = sel.value;
        sel.innerHTML = `<option value="">— Elige un cliente —</option>` + clientList(clientMap).map(c => `<option value="${esc(c.nombre)}">${esc(c.nombre)}</option>`).join('') + `<option value="${NUEVO}">➕ Escribir cliente nuevo…</option>`;
        if ([...sel.options].some(o => o.value === prev)) sel.value = prev;
        onClienteSel();
    }
    function clienteActual() { const sel = $('c-cliente-sel').value; return sel === NUEVO ? $('c-cliente').value.trim() : sel; }
    function onClienteSel() { const sel = $('c-cliente-sel').value; $('c-cliente').style.display = sel === NUEVO ? 'block' : 'none'; poblarObras(); checkClienteAviso(); poblarTrabajos(); }
    function checkClienteAviso() {
        const av = $('c-cliente-aviso'); const enModoNuevo = $('c-cliente-sel').value === NUEVO; const txt = $('c-cliente').value.trim();
        const existe = enModoNuevo && txt ? clientMap.get(txt.toLowerCase()) : null;
        if (existe) { av.innerHTML = `⚠ Este cliente ya existe como <b>${esc(existe.nombre)}</b>. Elígelo de la lista para no duplicarlo.`; av.style.display = 'block'; } else av.style.display = 'none';
    }
    const normObra = (s) => String(s || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');
    const tipoPedido = (o) => String(o.docType || '').startsWith('FAB') ? 'Fabricación' : (String(o.docType || '').startsWith('COT') ? 'Cotización' : (o.docType || ''));
    const msDe = (v) => v && v.toMillis ? v.toMillis() : (typeof v === 'string' ? Date.parse(v) || 0 : 0);
    function pedidosDelCliente(cliente) {
        const k = normObra(cliente); if (!k) return [];
        return ordersCache.filter(o => o._id && o.docType !== 'COMPRA_DIRECTA' && normObra(o.cliente) === k).sort((a, b) => msDe(b.fechaCreacion || b.createdAt || b.fecha) - msDe(a.fechaCreacion || a.createdAt || a.fecha));
    }
    const pedidoDe = (id) => ordersCache.find(o => o._id === id);
    // Dónde se entrega (Dylan 2026-12-29): dirección + enlace de Google Maps / Waze o coordenadas. Mismos campos `direccion` y `gps` que los
    // trabajos de Instalación, así el trabajo que crea el servidor (instalacionAlListo) los hereda y el chofer ve «Abrir en Maps».
    const gpsNorm = (t) => { const v = String(t || '').trim(); return /^(www\.|maps\.app\.goo\.gl|goo\.gl|maps\.google|waze\.com)/i.test(v) ? 'https://' + v : v; };   // enlace pegado sin https://
    const gpsOk = (t) => { const v = gpsNorm(t); return !v || /^https?:\/\//i.test(v) || /(-?\d{1,3}\.\d{3,})\s*,\s*(-?\d{1,3}\.\d{3,})/.test(v); };
    function pintarGpsHint() { const h = $('c-gps-hint'); if (!h) return; const v = $('c-gps').value.trim(); h.textContent = !v ? '' : gpsOk(v) ? '✓ El chofer tendrá el botón «Abrir en Maps».' : 'No lo reconozco: pega el enlace de Google Maps (empieza por https://) o las coordenadas «19.4512, -70.6975».'; h.style.color = !v || gpsOk(v) ? (v ? '#1e7d4f' : '#888') : '#b3261e'; }
    $('c-gps').addEventListener('input', pintarGpsHint);
    function prellenarUbicacion() { const v = $('c-obra-sel').value; if (!String(v).startsWith('order:')) return; const p = pedidoDe(v.slice(6)); if (!p) return; if (!$('c-direccion').value.trim() && (p.direccion || p.ubicacion)) $('c-direccion').value = p.direccion || p.ubicacion || ''; if (!$('c-gps').value.trim() && p.gps) { $('c-gps').value = p.gps; pintarGpsHint(); } }
    let obrasTodas = false;
    function poblarObras() {
        const sel = $('c-obra-sel'); if (!sel) return;
        const prev = sel.value;
        const entry = clientMap.get(clienteActual().toLowerCase());
        const obras = entry ? Array.from(entry.obras.values()) : [];
        const pedidos = pedidosDelCliente(clienteActual());
        const cubiertas = new Set(pedidos.map(o => normObra(o.obra)));
        const optPed = (o) => `<option value="order:${esc(o._id)}">${esc(o.obra || '')}${idProyectoDe(o) ? ' · ' + esc(idProyectoDe(o)) : ''} · ${esc(tipoPedido(o))} · ${esc(lblEstado(o.status))}</option>`;
        const abiertos = pedidos.filter(o => o.status !== 'completado'), cerrados = pedidos.filter(o => o.status === 'completado');
        const otras = obras.filter(o => !cubiertas.has(normObra(o)));
        // (Dylan 2026-12-29: escribió la obra «Oficina sucursal Sdgo» para una compra de ARTAL y después no aparecía) Las obras conocidas SIN
        // pedido (oficina, almacén, una obra escrita a mano) salen siempre; solo los pedidos ya completados van detrás de «Ver todas».
        const hayHist = cerrados.length > 0 || !completadosCargados;
        const btn = $('c-obra-todas');
        btn.style.display = hayHist ? 'inline-block' : 'none';
        btn.textContent = obrasTodas ? '➖ Ocultar pedidos completados' : (completadosCargados ? `➕ Ver pedidos completados (${cerrados.length})` : '➕ Ver pedidos completados (historial)');
        sel.innerHTML = `<option value="">— Elige una obra —</option>`
            + (abiertos.length ? `<optgroup label="📦 Obras en curso de este cliente (vincula la compra al pedido)">${abiertos.map(optPed).join('')}</optgroup>` : '')
            + (otras.length ? `<optgroup label="Otras obras de este cliente (oficina, almacén, sin pedido)">${otras.map(o => `<option value="${esc(o)}">${esc(o)}</option>`).join('')}</optgroup>` : '')
            + (obrasTodas && cerrados.length ? `<optgroup label="✅ Pedidos ya completados">${cerrados.map(optPed).join('')}</optgroup>` : '')
            + `<option value="${NUEVO}">➕ Escribir obra nueva…</option>`;
        if ([...sel.options].some(o => o.value === prev)) sel.value = prev;
        onObraSel();
    }
    function toggleObrasTodas() { obrasTodas = !obrasTodas; if (obrasTodas) cargarCompletados(); poblarObras(); }
    // ---- reparto entre varias obras ----
    let repartoOn = false, repFilas = [];
    const repOpcionesObra = (cliente, actual) => {
        const peds = pedidosDelCliente(cliente), cub = new Set(peds.map(o => normObra(o.obra)));
        const entry = clientMap.get(String(cliente || '').toLowerCase()); const otras = (entry ? Array.from(entry.obras.values()) : []).filter(o => !cub.has(normObra(o)));
        const op = (v, t) => `<option value="${esc(v)}"${v === actual ? ' selected' : ''}>${esc(t)}</option>`;
        return `<option value="">— Obra —</option>` + peds.filter(o => o.status !== 'completado').map(o => op('order:' + o._id, `${o.obra || ''} · ${tipoPedido(o)} · ${lblEstado(o.status)}`)).join('') + peds.filter(o => o.status === 'completado').map(o => op('order:' + o._id, `${o.obra || ''} · ${tipoPedido(o)} · completado`)).join('') + otras.map(o => op(o, o)).join('');
    };
    function repRender() {
        const cont = $('c-rep-filas');
        cont.innerHTML = repFilas.map((f, i) => `<div style="display:grid;grid-template-columns:1fr 1.4fr 70px 28px;gap:6px;margin-bottom:6px;align-items:center;">
            <select onchange="repSet(${i},'cliente',this.value)">${`<option value="">— Cliente —</option>` + clientList(clientMap).map(c => `<option value="${esc(c.nombre)}"${c.nombre === f.cliente ? ' selected' : ''}>${esc(c.nombre)}</option>`).join('')}</select>
            <select onchange="repSet(${i},'obraSel',this.value)">${repOpcionesObra(f.cliente, f.obraSel)}</select>
            <input type="number" min="0" step="1" placeholder="cant." value="${f.cantidad == null ? '' : esc(String(f.cantidad))}" oninput="repSet(${i},'cantidad',this.value)" style="padding:6px;">
            <button type="button" onclick="repQuitar(${i})" title="Quitar" style="border:none;background:#eee;border-radius:6px;cursor:pointer;height:28px;">✕</button>
        </div>`).join('');
        const sum = repFilas.reduce((a, f) => a + (Number(f.cantidad) || 0), 0), cant = parseInt($('c-cantidad').value, 10) || 0;
        $('c-rep-total').textContent = repFilas.length ? `Repartido: ${sum} de ${cant} artículo(s)${sum && cant && sum !== cant ? ' ⚠ no cuadra con la cantidad total' : ''}` : '';
    }
    function repSet(i, k, v) { const f = repFilas[i]; if (!f) return; if (k === 'cliente') { f.cliente = v; f.obraSel = ''; repRender(); } else if (k === 'obraSel') { f.obraSel = v; } else f.cantidad = v === '' ? null : Number(v); if (k !== 'cliente') repRender(); }
    function repQuitar(i) { repFilas.splice(i, 1); repRender(); }
    function repAddFila() { repFilas.push({ cliente: repFilas.length ? '' : clienteActual(), obraSel: repFilas.length ? '' : ($('c-obra-sel').value.startsWith('order:') ? $('c-obra-sel').value : ''), cantidad: null }); repRender(); }
    function toggleReparto(on) {
        repartoOn = on === undefined ? !repartoOn : !!on;
        $('c-repartos').style.display = repartoOn ? 'block' : 'none';
        $('c-rep-btn').textContent = repartoOn ? '➖ Una sola obra' : '📦 Para varias obras (repartir)';
        if (repartoOn && !repFilas.length) { repAddFila(); repAddFila(); }
        if (repartoOn) repRender();
    }
    $('c-cantidad').addEventListener('input', () => { if (repartoOn) repRender(); });
    function repartosDeFilas() {
        const out = [];
        for (const f of repFilas) {
            if (!f.cliente && !f.obraSel) continue;
            if (!f.cliente || !f.obraSel) { alert('En el reparto por obras falta el cliente o la obra de una fila.'); return null; }
            const ped = f.obraSel.startsWith('order:') ? pedidoDe(f.obraSel.slice(6)) : null;
            if (f.obraSel.startsWith('order:') && !ped) { alert('No se encontró uno de los pedidos del reparto.'); return null; }
            out.push({ cliente: ped ? (ped.cliente || f.cliente) : f.cliente, obra: ped ? (ped.obra || '') : f.obraSel, pedidoVinculadoId: ped ? ped._id : null, pedidoVinculadoTipo: ped ? tipoPedido(ped) : null, cantidad: f.cantidad == null ? null : Number(f.cantidad) });
        }
        if (out.length < 2) { alert('Para repartir la compra elige al menos dos obras (o desactiva el reparto).'); return null; }
        return out;
    }
    // ---- estado ----
    function pintarFichasEstado() {
        const st = $('c-status'); const wrap = $('c-status-fichas'); if (!st || !wrap) return;
        const bloqueado = st.disabled || st.value === 'completado';
        wrap.querySelectorAll('button[data-v]').forEach(b => { b.classList.toggle('on', b.dataset.v === st.value); b.disabled = bloqueado; });
        wrap.title = st.value === 'completado' ? 'Completada: el estado se cambia desde la tarjeta' : '';
    }
    function setEstadoCompra(v) { const st = $('c-status'); if (!st || st.disabled) return; st.value = v; pintarFichasEstado(); }
    // ---- ¿Qué es esta compra? (Dylan 2026-12-27) ----
    let instModo = '', instTrabajoSel = '', instCache = [];
    onSnapshot(query(collection(db, 'instalaciones'), where('estado', 'in', ['pendiente', 'en_proceso', 'sin_fecha'])), (s) => { instCache = s.docs.map(d => ({ id: d.id, ...d.data() })).filter(j => !j.tipoTrabajo || j.tipoTrabajo === 'instalacion'); poblarTrabajos(); }, () => {});
    const normC = (x) => String(x || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const trabajosDelCliente = () => { const c = normC(clienteActual()); return c ? instCache.filter(j => normC(j.cliente) === c) : []; };
    const obraActualTxt = () => { const v = $('c-obra-sel').value; if (v === NUEVO) return $('c-obra').value.trim(); if (String(v).startsWith('order:')) { const p = pedidoDe(v.slice(6)); return p ? (p.obra || '') : ''; } return v || ''; };
    const etiquetaTrabajo_ = (j) => j.enPausa ? 'en pausa' : j.estado === 'en_proceso' ? 'en proceso' : j.fecha ? 'agendado' : 'por programar';
    function poblarTrabajos() {
        const sel = $('c-inst-trabajo'); if (!sel) return;
        const lista = trabajosDelCliente(); const obra = obraActualTxt(), cli = clienteActual();
        const ord = lista.slice().sort((a, b) => (mismaObra(cli, obra, b.cliente, b.obra) ? 1 : 0) - (mismaObra(cli, obra, a.cliente, a.obra) ? 1 : 0));
        sel.innerHTML = '<option value="">— elige el trabajo —</option>' + ord.map(j => `<option value="${esc(j.id)}">${esc([j.cliente, j.obra].filter(Boolean).join(' — '))} · ${esc(etiquetaTrabajo_(j))}${mismaObra(cli, obra, j.cliente, j.obra) ? ' · misma obra' : ''}</option>`).join('');
        if (!instModo && ord.length && mismaObra(cli, obra, ord[0].cliente, ord[0].obra)) { instModo = 'existente'; instTrabajoSel = ord[0].id; }
        if (instTrabajoSel && [...sel.options].some(op => op.value === instTrabajoSel)) sel.value = instTrabajoSel;
        else if (instModo === 'existente' && ord.length && mismaObra(cli, obra, ord[0].cliente, ord[0].obra)) { sel.value = ord[0].id; instTrabajoSel = ord[0].id; }
        pintarInst();
    }
    function pintarInst() {
        const wrap = $('c-inst-fichas'); if (!wrap) return;
        wrap.querySelectorAll('button[data-v]').forEach(b => b.classList.toggle('on', b.dataset.v === instModo));
        $('c-inst-trabajo').style.display = instModo === 'existente' ? 'block' : 'none';
        const n = trabajosDelCliente().length;
        $('c-inst-hint').textContent = instModo === 'ninguna' ? 'No se crea trabajo de instalación; al entregarse queda completada.'
            : instModo === 'nueva' ? 'Al registrarla se crea el trabajo de instalación (por programar) o se engancha a uno abierto de la misma obra.'
            : instModo === 'existente' ? (n ? 'El material se verá en la tarjeta de ese trabajo y el pedido se cierra con la obra.' : 'Este cliente no tiene trabajos abiertos: elige «Un trabajo» o «Sin instalación».')
            : (clienteActual() ? 'Elige una de las tres opciones.' : '');
    }
    function setInstModo(v) { instModo = v; if (v !== 'existente') instTrabajoSel = ''; poblarTrabajos(); }
    $('c-inst-trabajo').addEventListener('change', function () { instTrabajoSel = this.value; });
    function onObraSel() { const sel = $('c-obra-sel').value; $('c-obra').style.display = sel === NUEVO ? 'block' : 'none'; poblarTrabajos(); prellenarUbicacion(); }
    $('c-cliente').addEventListener('input', () => { poblarObras(); checkClienteAviso(); });
    // ---- proveedores ----
    function refreshProveedores() {
        const sel = $('c-proveedor-sel'); if (!sel) return;
        const prev = sel.value; const map = new Map();
        PROVEEDORES_SEED.forEach(p => map.set(p.toLowerCase(), p));
        ordersCache.forEach(o => { const p = (o.proveedor || '').trim(); if (p && !map.has(p.toLowerCase())) map.set(p.toLowerCase(), p); });
        const lista = Array.from(map.values()).sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));
        sel.innerHTML = `<option value="">— Elige un proveedor —</option>` + lista.map(p => `<option value="${esc(p)}">${esc(p)}</option>`).join('') + `<option value="${NUEVO}">➕ Agregar proveedor nuevo…</option>`;
        if ([...sel.options].some(o => o.value === prev)) sel.value = prev;
        onProveedorSel();
    }
    const esAlucufel = (p) => /alucufel/i.test(String(p || ''));
    let editandoId = null;
    function onProveedorSel() {
        const sel = $('c-proveedor-sel').value;
        $('c-proveedor').style.display = sel === NUEVO ? 'block' : 'none';
        const alu = esAlucufel(proveedorActual()), st = $('c-status');
        $('c-alu-nota').style.display = alu ? 'block' : 'none';
        $('c-envio-wrap').style.display = alu ? 'none' : '';
        if (alu && !editandoId) { st.value = 'pendiente_proveedor'; st.disabled = true; } else if (!editandoId) st.disabled = false;
        pintarFichasEstado();
    }
    $('c-proveedor').addEventListener('input', () => onProveedorSel());
    const pintarEnvio = (o) => { $('c-envio-box').innerHTML = selectorEnvioHTML('c-env', o || {}, ['vehiculo', 'guagua', 'externo']); envioTocado = false; };
    $('c-envio-box').addEventListener('change', () => { envioTocado = true; });
    function proveedorActual() { const sel = $('c-proveedor-sel').value; return sel === NUEVO ? $('c-proveedor').value.trim() : sel; }

    // ---- guardar ----
    async function registrarCompra() {
        let repartos = null;
        if (repartoOn) { repartos = repartosDeFilas(); if (!repartos) return; }
        const obraSel = repartos ? (repartos[0].pedidoVinculadoId ? 'order:' + repartos[0].pedidoVinculadoId : repartos[0].obra) : $('c-obra-sel').value;
        const pedVinc = obraSel.startsWith('order:') ? pedidoDe(obraSel.slice(6)) : null;
        if (obraSel.startsWith('order:') && !pedVinc) { alert('No se encontró ese pedido. Vuelve a elegir la obra.'); return; }
        const obraRaw = pedVinc ? (pedVinc.obra || '') : (repartos ? obraSel : (obraSel === NUEVO ? $('c-obra').value : obraSel));
        if (esGpsTexto(obraRaw)) { alert('El nombre de la obra no puede ser una coordenada GPS ni un enlace de Maps. Escribe el nombre de la obra (ej. «Villa Aloha-1»); la ubicación va en el trabajo de Instalación.'); return; }
        const cliente = repartos ? repartos[0].cliente : (pedVinc ? (pedVinc.cliente || clienteActual()) : normalizarCliente(clienteActual(), clientMap));
        const obra = (pedVinc || repartos) ? obraRaw : normalizarObra(cliente, obraRaw, clientMap);
        const proveedor = proveedorActual();
        const cantidad = parseInt($('c-cantidad').value, 10) || 1;
        const descripcion = $('c-descripcion').value.trim();
        const direccion = $('c-direccion').value.trim(), gps = gpsNorm($('c-gps').value);
        if (!gpsOk(gps)) { alert('El enlace de ubicación no se reconoce. Pega el enlace de Google Maps (empieza por https://) o las coordenadas, por ejemplo «19.4512, -70.6975».'); return; }
        const files = Array.from($('c-pdf').files || []);
        const status = $('c-status').value;
        if (!cliente) { alert('Escribe el cliente.'); return; }
        if (!obra) { alert('Escribe la obra o ubicación.'); return; }
        if (!proveedor) { alert('Escribe el proveedor.'); return; }
        for (const f of files) {
            const okPdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name || '');
            const okImg = /^image\/(png|jpe?g)$/i.test(f.type) || /\.(png|jpe?g)$/i.test(f.name || '');
            if (!okPdf && !okImg) { alert('Cada archivo debe ser un PDF o una foto PNG/JPG.'); return; }
        }
        const btn = $('c-btn'); const txtBtn = editandoId ? 'Guardar cambios' : 'Registrar compra';
        btn.disabled = true; btn.textContent = 'Guardando…';
        try {
            const ref_ = editandoId ? doc(db, 'orders', editandoId) : doc(collection(db, 'orders'));
            const previo = editandoId ? ((getCompra && getCompra(editandoId)) || {}) : {};
            const modoInst = repartos ? 'ninguna' : instModo;
            if (!repartos && !modoInst) { alert('Di qué es esta compra: material sin instalación, un trabajo que hay que instalar, o material para un trabajo que ya existe.'); btn.disabled = false; btn.textContent = txtBtn; return; }
            if (modoInst === 'existente' && !instTrabajoSel) { alert('Elige el trabajo al que va este material.'); btn.disabled = false; btn.textContent = txtBtn; return; }
            const trabajoInst = modoInst === 'existente' ? instCache.find(j => j.id === instTrabajoSel) : null;
            const datos = { cliente, obra, proveedor, descripcion, totalItems: cantidad, status, direccion, gps,
                instalacion: modoInst, sinInstalacion: modoInst === 'ninguna', trabajoId: trabajoInst ? trabajoInst.id : null, trabajoObra: trabajoInst ? [trabajoInst.cliente, trabajoInst.obra].filter(Boolean).join(' — ') : null,
                pedidoVinculadoId: pedVinc ? pedVinc._id : null, pedidoVinculadoTipo: pedVinc ? tipoPedido(pedVinc) : null, pedidoVinculadoObra: pedVinc ? (pedVinc.obra || '') : null,
                repartos: repartos || null, multiObra: !!repartos };
            if (esAlucufel(proveedor)) { if (!editandoId) { datos.status = 'pendiente_proveedor'; datos.destino = 'alucufel'; } }
            else { const env = leerSelectorEnvio('c-env', usuario); if (env) { if (env.via === 'externo' && !env.quien) { alert('Escribe quién lo lleva (transportista).'); btn.disabled = false; btn.textContent = txtBtn; return; } env.marcadoPor = 'oficina'; datos.envio = env; } }
            if (files.length) {
                const subidos = [];
                for (let i = 0; i < files.length; i++) {
                    const file = files[i];
                    const esPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '');
                    const ext = esPdf ? 'pdf' : (/png/i.test(file.type + file.name) ? 'png' : 'jpg');
                    const contentType = esPdf ? 'application/pdf' : (ext === 'png' ? 'image/png' : 'image/jpeg');
                    const sufijo = i === 0 ? '' : ('-' + (i + 1));
                    const fileRef = ref(storage, `compras-pdfs/${ref_.id}${sufijo}.${ext}`);
                    await uploadBytes(fileRef, file, { contentType });
                    subidos.push({ url: await getDownloadURL(fileRef), nombre: file.name, tipo: esPdf ? 'pdf' : 'img' });
                }
                datos.compraPdfUrl = subidos[0].url; datos.compraPdfNombre = subidos[0].nombre; datos.compraArchivoTipo = subidos[0].tipo;
                datos.compraPdfs = (Array.isArray(previo.compraPdfs) ? previo.compraPdfs : []).concat(subidos);
            }
            if (status === 'listo_para_cargar' && previo.status !== 'listo_para_cargar') datos.fechaListoParaCargar = serverTimestamp();
            if (editandoId && (previo.status === 'completado' || previo.entregado === true)) delete datos.status;   // A10: editar una entregada no la reabre
            if (editandoId) await updateDoc(ref_, datos);
            else {
                await setDoc(ref_, { ...datos, docType: 'COMPRA_DIRECTA', creadoPorNombre: usuario.nombre, fechaCompra: serverTimestamp() });
                if (trabajoInst) { try { await updateDoc(doc(db, 'instalaciones', trabajoInst.id), { orderIds: arrayUnion(ref_.id) }); } catch (e) { console.warn('vincular compra al trabajo', e); } }
            }
            await setDoc(doc(db, 'clientes', cliente.toLowerCase()), { nombre: cliente, [`obras.${obra.toLowerCase()}`]: obra }, { merge: true });
            const eraEdicion = !!editandoId;
            cancelarEdicion();
            if (alGuardar) alGuardar(ref_.id, datos, eraEdicion);
            else alert(eraEdicion ? 'Compra actualizada.' : (status === 'listo_para_cargar' ? 'Compra registrada. Ya está disponible para chofer e instalador.' : 'Compra registrada como pendiente del proveedor. No le aparece al chofer todavía.'));
        } catch (e) { alert('No se pudo guardar la compra: ' + e.message); }
        finally { btn.disabled = false; btn.textContent = editandoId ? 'Guardar cambios' : 'Registrar compra'; }
    }
    function cancelarEdicion() {
        editandoId = null; obrasTodas = false; repFilas = []; toggleReparto(false);
        instModo = ''; instTrabajoSel = ''; pintarInst();
        $('c-cliente-sel').value = ''; $('c-cliente').value = ''; $('c-obra-sel').value = ''; $('c-obra').value = '';
        $('c-proveedor-sel').value = ''; $('c-proveedor').value = ''; $('c-cantidad').value = '1'; $('c-descripcion').value = ''; $('c-direccion').value = ''; $('c-gps').value = ''; pintarGpsHint();
        $('c-status').value = 'listo_para_cargar'; $('c-status').disabled = false; pintarFichasEstado(); pintarEnvio({});
        $('c-pdf').value = ''; $('c-pdf-actual').style.display = 'none';
        $('form-title').textContent = 'Registrar una compra'; $('c-btn').textContent = 'Registrar compra'; $('c-cancel-btn').style.display = 'none';
        onClienteSel(); onProveedorSel();
    }
    function editarCompra(id) {
        const o = getCompra && getCompra(id); if (!o) return;
        editandoId = id;
        const cliSel = $('c-cliente-sel');
        if ([...cliSel.options].some(op => op.value === o.cliente)) cliSel.value = o.cliente; else { cliSel.value = NUEVO; $('c-cliente').value = o.cliente || ''; }
        onClienteSel();
        const obraSel = $('c-obra-sel');
        const enLista = (v) => [...obraSel.options].some(op => op.value === v);
        if (!obrasTodas && !enLista(o.pedidoVinculadoId ? 'order:' + o.pedidoVinculadoId : o.obra)) { obrasTodas = true; cargarCompletados(); poblarObras(); }
        if (o.pedidoVinculadoId && enLista('order:' + o.pedidoVinculadoId)) obraSel.value = 'order:' + o.pedidoVinculadoId;
        else if (enLista(o.obra)) obraSel.value = o.obra;
        else { obraSel.value = NUEVO; $('c-obra').value = o.obra || ''; }
        onObraSel();
        pintarEnvio(o.envio ? o : {});
        const provSel = $('c-proveedor-sel');
        if ([...provSel.options].some(op => op.value === o.proveedor)) provSel.value = o.proveedor; else { provSel.value = NUEVO; $('c-proveedor').value = o.proveedor || ''; }
        onProveedorSel();
        $('c-cantidad').value = o.totalItems || 1; $('c-descripcion').value = o.descripcion || ''; $('c-direccion').value = o.direccion || ''; $('c-gps').value = o.gps || ''; pintarGpsHint();
        repFilas = Array.isArray(o.repartos) ? o.repartos.map(r => ({ cliente: r.cliente || '', obraSel: r.pedidoVinculadoId ? 'order:' + r.pedidoVinculadoId : (r.obra || ''), cantidad: r.cantidad == null ? null : r.cantidad })) : [];
        toggleReparto(repFilas.length > 0);
        instModo = o.instalacion || (o.sinInstalacion ? 'ninguna' : (o.trabajoId ? 'existente' : (o.pedidoVinculadoId ? 'nueva' : ''))); instTrabajoSel = o.trabajoId || ''; poblarTrabajos();
        const stSel = $('c-status'); stSel.value = o.status || 'pendiente_proveedor'; stSel.disabled = o.status === 'completado' || o.entregado === true; pintarFichasEstado();
        $('c-pdf').value = '';
        const actual = $('c-pdf-actual'); const arch = compraArchivosDe(o);
        actual.innerHTML = arch.length ? `Archivos actuales: ${arch.map(a => `<a href="${esc(a.url)}" target="_blank">${a.tipo === 'pdf' ? '📄' : '📎'} ${esc(a.nombre || 'ver')}</a>`).join(' · ')}. Los que subas se agregarán a estos.` : '';
        actual.style.display = arch.length ? 'block' : 'none';
        $('form-title').textContent = 'Editar compra'; $('c-btn').textContent = 'Guardar cambios'; $('c-cancel-btn').style.display = '';
        root.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    async function cambiarEstadoCompra(id, nuevo, alCancelar) {
        const o = getCompra && getCompra(id); if (!o || nuevo === o.status) return;
        let aviso = '';
        if (o.status === 'completado' || o.entregado === true) aviso = '\n\nOjo: el chofer ya la marcó ENTREGADA; volverá a aparecer en Transportes.';
        if (nuevo === 'completado' && o.entregado !== true) aviso = '\n\nSe cerrará sin pasar por Transportes (cierre manual).';
        if (!confirm('¿Cambiar "' + (o.cliente || '') + ' — ' + (o.obra || '') + '" a «' + lblEstado(nuevo) + '»?' + aviso)) { if (alCancelar) alCancelar(); return; }
        const datos = { status: nuevo, estadoManualPor: usuario.nombre, estadoManualPorEmail: usuario.email, estadoManualFecha: serverTimestamp(), estadoManualDesde: o.status || null };
        if (nuevo !== 'completado' && o.entregado === true) { datos.entregado = false; datos.enRuta = false; datos.fechaEnRuta = null; }
        if (nuevo === 'completado' && o.entregado !== true) { datos.entregado = true; datos.fechaEntregado = serverTimestamp(); datos.cierreManual = 'compras'; }
        if (nuevo === 'listo_para_cargar' && o.status !== 'listo_para_cargar') datos.fechaListoParaCargar = serverTimestamp();
        try { await updateDoc(doc(db, 'orders', id), datos); } catch (e) { alert('No se pudo cambiar el estado: ' + e.message); }
    }
    async function eliminarCompra(id) {
        const o = getCompra && getCompra(id); if (!o) return;
        if (!confirm(`¿Eliminar la compra de "${o.cliente || ''} — ${o.obra || ''}"? Queda una copia en la papelera (Historial → Auditoría), con tu nombre.`)) return;
        try { await borrarConRegistro({ coleccion: 'orders', id, datos: o, resumen: `Compra directa: ${o.cliente || ''} — ${o.obra || ''} · ${o.proveedor || ''} · ${(o.descripcion || '').slice(0, 80)}`, usuario, pantalla: 'compras' }); if (editandoId === id) cancelarEdicion(); }
        catch (e) { alert('No se pudo eliminar: ' + e.message); }
    }
    // Los onclick del HTML del formulario llaman a estas funciones por nombre.
    Object.assign(window, { onClienteSel, onObraSel, toggleObrasTodas, toggleReparto, repSet, repQuitar, repAddFila, setEstadoCompra, setInstModo, onProveedorSel, registrarCompra, cancelarEdicion, editarCompra, cambiarEstadoCompra, eliminarCompra });
    pintarFichasEstado(); pintarInst(); pintarEnvio({}); refreshProveedores();
    $('c-status').value = 'listo_para_cargar'; pintarFichasEstado();   // lo normal: ya se compró y se puede buscar
    iniciarVehiculos(db, () => { if (!envioTocado && document.getElementById('c-envio-box')) pintarEnvio(editandoId && getCompra ? (getCompra(editandoId) || {}) : {}); });
    return { editarCompra, cancelarEdicion, cambiarEstadoCompra, eliminarCompra, pedidoDe: (id) => pedidoDe(id), ordersConocidos: () => ordersCache };
}
