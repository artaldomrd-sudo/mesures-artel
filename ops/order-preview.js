// Modal de vista previa de una hoja (index.html?orderId=X dentro de un iframe), con botones
// Imprimir (reusa exportPDF() de index.html a través del iframe) y Reenviar (duplica el pedido
// tal cual, como un envío nuevo). Compartido por todas las pantallas de ops/.
import { db } from './firebase-config.js';
import { rootPath } from './paths.js';
import { etiquetaPedido } from './estados.js';   // (auditoría 2026-11-12) nombres únicos de estado
import { collection, addDoc, doc, getDoc, getDocs, query, where, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js';

function closePreview() {
    const el = document.getElementById('order-preview-overlay');
    if (el) el.remove();
    window.removeEventListener('message', onMessage);
}

let currentIframe = null;
function onMessage(ev) {
    if (!ev.data || ev.data.type !== 'artal-order-loaded' || ev.source !== currentIframe.contentWindow) return;
    const printBtn = document.getElementById('preview-print-btn');
    if (printBtn) { printBtn.disabled = false; printBtn.textContent = 'Imprimir / PDF'; }
}

function ensureStyles() {
    if (document.getElementById('order-preview-styles')) return;
    const style = document.createElement('style');
    style.id = 'order-preview-styles';
    style.textContent = `
        #order-preview-overlay button { min-height: 40px; }
        @media (max-width: 600px) {
            #order-preview-overlay { padding: 0 !important; }
            #order-preview-overlay > div { max-width: 100% !important; height: 100vh !important; border-radius: 0 !important; }
            #order-preview-overlay .preview-toolbar { flex-wrap: wrap; gap: 8px !important; padding: 10px !important; }
            #order-preview-overlay .preview-toolbar b { width: 100%; }
        }`;
    document.head.appendChild(style);
}

// (auditoría 2026-11-12) «Reenviar» solo para admin/cotizaciones (los roles los deja cada página en window.__artalRoles o se pasan
// en opts.roles) y nunca cuando la ficha se abre con checklist (fábrica, chofer, instalador).
function puedeReenviar(role, opts) {
    if (role) return false;
    const roles = (opts && Array.isArray(opts.roles)) ? opts.roles : (Array.isArray(window.__artalRoles) ? window.__artalRoles : []);
    return roles.includes('admin') || roles.includes('cotizaciones');
}

export function openOrderPreview(orderId, role, opts) {
    ensureStyles();
    const conReenvio = puedeReenviar(role, opts);
    const overlay = document.createElement('div');
    overlay.id = 'order-preview-overlay';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.6);z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px;';
    const src = rootPath('index.html') + '?orderId=' + orderId + (role ? '&checklist=' + role : '') + (opts && opts.fab ? '&fab=' + encodeURIComponent(opts.fab) : '');   // fab (2026-12-05): la ficha marca solo lo de ese fabricante
    overlay.innerHTML = `
        <div style="background:#f3f4f6;border-radius:10px;width:100%;max-width:1000px;height:92vh;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 10px 40px rgba(0,0,0,0.4);">
            <div class="preview-toolbar" style="display:flex;justify-content:space-between;align-items:center;padding:10px 16px;background:#0A3D62;color:#fff;font-family:Arimo,sans-serif;flex-wrap:wrap;gap:10px;">
                <b>Ficha técnica</b>
                <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <button id="preview-print-btn" disabled style="padding:9px 14px;border:none;border-radius:8px;background:#2ecc71;color:#fff;font-weight:bold;cursor:pointer;font-family:Arimo;">Cargando…</button>
                    ${conReenvio ? '<button id="preview-resend-btn" style="padding:9px 14px;border:none;border-radius:8px;background:#F6B93B;color:#0A3D62;font-weight:bold;cursor:pointer;font-family:Arimo;">Reenviar</button>' : ''}
                    <button id="preview-close-btn" style="padding:9px 14px;border:1.5px solid #fff;border-radius:8px;background:transparent;color:#fff;cursor:pointer;font-family:Arimo;">✕ Cerrar</button>
                </div>
            </div>
            <iframe id="preview-iframe" src="${src}" style="flex:1;border:none;width:100%;"></iframe>
        </div>`;
    document.body.appendChild(overlay);

    currentIframe = document.getElementById('preview-iframe');
    window.addEventListener('message', onMessage);

    document.getElementById('preview-close-btn').onclick = closePreview;
    document.getElementById('preview-print-btn').onclick = () => {
        if (currentIframe.contentWindow.exportPDF) currentIframe.contentWindow.exportPDF();
    };
    const rb = document.getElementById('preview-resend-btn'); if (rb) rb.onclick = () => reenviarOrden(orderId);
}

async function reenviarOrden(orderId) {
    const snap = await getDoc(doc(db, 'orders', orderId));
    if (!snap.exists()) { alert('No se encontró el pedido.'); return; }
    const o = snap.data();
    const isFab = (o.docType || '').indexOf('FAB') === 0;
    const destino = isFab ? 'fábrica' : 'el contratista';
    // Reenviar CREA UN PEDIDO NUEVO (un duplicado), no reemplaza el existente. Caso real 2026-09-22: "Gregory —
    // Riviera Coson 4" apareció dos veces en Instalación porque alguien reenvió la ficha el 07/09 sin querer.
    // Si ya hay pedidos abiertos de la misma obra, se avisa con nombre y estado antes de duplicar.
    let abiertos = [];
    try {
        const qs = await getDocs(query(collection(db, 'orders'), where('cliente', '==', o.cliente || ''), where('obra', '==', o.obra || '')));
        abiertos = qs.docs.filter(d => d.id !== orderId && ((d.data().docType || '').indexOf('FAB') === 0) === isFab && d.data().status !== 'completado').map(d => d.data());
        if (!isFab || o.status !== 'completado') abiertos.push(o);   // el propio pedido también sigue vivo
    } catch (_) { abiertos = [o]; }
    const lista = abiertos.map(x => `• ${x.docType || ''} · ${etiquetaPedido(x)}${x.entregado ? ' · entregado' : ''}`).join('\n');
    const msg = abiertos.length
        ? `⚠ ATENCIÓN: "${o.cliente} — ${o.obra}" YA tiene ${abiertos.length} pedido(s) en curso:\n${lista}\n\nReenviar crea OTRO pedido igual (un duplicado que aparecerá dos veces en fábrica, Transportes e Instalación). Solo hazlo si ${destino} perdió la ficha y necesita una nueva.\n\n¿Crear el pedido duplicado de todos modos?`
        : `¿Reenviar "${o.cliente} — ${o.obra}" tal cual, como un pedido nuevo a ${destino}?`;
    if (!confirm(msg)) return;

    const btn = document.getElementById('preview-resend-btn');
    if (btn) { btn.disabled = true; btn.textContent = 'Enviando…'; }
    try {
        await addDoc(collection(db, 'orders'), {
            cliente: o.cliente,
            obra: o.obra,
            docType: o.docType,
            material: o.material,
            color: o.color,
            status: isFab ? 'pendiente_fabrica' : 'solicitada',
            items: o.items,
            totalItems: o.totalItems,
            appJSON: o.appJSON,
            destino: o.destino || 'alucufel',
            // (auditoría 2026-11-12) la identidad del pedido viaja completa, como hace aprobarYEnviarFabrica en cotizaciones.html.
            ...(o.idProyecto ? { idProyecto: o.idProyecto } : {}),
            ...(o.clienteId ? { clienteId: o.clienteId } : {}), ...(o.clienteFacturacion ? { clienteFacturacion: o.clienteFacturacion } : {}),
            // (2026-12-03) teléfono y anticipo ya no viajan en `orders`: el servidor los hereda del original por `reenvioDe` (ordersPrivadoMover).
            ...(o.direccion ? { direccion: o.direccion } : {}), ...(o.gps ? { gps: o.gps } : {}),
            ...(o.medicionInstalacionId ? { medicionInstalacionId: o.medicionInstalacionId } : {}),
            ...(Array.isArray(o.medicionInstalacionIds) && o.medicionInstalacionIds.length ? { medicionInstalacionIds: o.medicionInstalacionIds } : {}),
            reenvioDe: orderId, reenviadoEn: serverTimestamp(),
            ...(isFab ? { fechaCotizado: serverTimestamp() } : { fechaSolicitada: serverTimestamp() })
        });
        alert('Reenviado correctamente.');
    } catch (e) {
        alert('No se pudo reenviar: ' + e.message);
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Reenviar'; }
    }
}
