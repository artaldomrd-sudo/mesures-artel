// Datos sensibles de un pedido FUERA de `orders` (Dylan 2026-12-03: «nadie debería poder ver informaciones sensibles como teléfono de
// cliente y anticipo sin que nosotros lo elijamos, NUNCA»).
//
// `orders` lo lee todo el operativo (ALUCUFEL, chofer, instaladores, ayudantes) y las reglas de Firestore no pueden ocultar campos
// sueltos de un documento, así que lo sensible vive en dos colecciones aparte, con su propia regla de lectura:
//   ordersPrivado/{orderId} → OFICINA (admin, contable, cotizaciones, comunicaciones): clienteTelefono, notaInterna*, cotizacionFinalPdf*
//                             (la cotización que recibió el cliente, con precios), contratistaPdf* (el costo que cotizó ALUCUFEL),
//                             precioTotal / totalCotizacion, cotizCli y `precios` {itemId: precioCliente} del cuaderno.
//   ordersPago/{orderId}    → SOLO ADMIN (Anny y Dylan): anticipo, anticipos[]. Lo escribe únicamente el servidor (anticipoPedido, Citrus).
// El trigger `ordersPrivadoMover` (functions/index.js) saca de `orders` cualquier campo sensible que llegue (el cuaderno manda
// clienteTelefono y appJSON con precios; ALUCUFEL sube su PDF de costo) y lo deja aquí. Las pantallas de oficina leen `orders` y estas
// dos colecciones y las unen con `conPrivado`; para quien no puede leerlas, la suscripción falla en silencio y el pedido se ve sin esos datos.
import { db } from './firebase-config.js';
import { collection, doc, onSnapshot, setDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js';

export const CAMPOS_PRIVADO = ['clienteTelefono', 'notaInterna', 'notaInternaPor', 'notaInternaFecha', 'cotizacionFinalPdfs', 'cotizacionFinalPdfUrl', 'cotizacionFinalPdfNombre', 'contratistaPdfUrl', 'contratistaPdfNombre', 'precioTotal', 'totalCotizacion'];
export const CAMPOS_PAGO = ['anticipo', 'anticipos'];

// Suscribe a las dos colecciones y llama cb(mapa) con mapa.get(orderId) = { …privado, …pago }. Cada suscripción falla en silencio si
// el rol no puede leerla (p. ej. cotizaciones ve lo privado pero no el pago). Devuelve la función para desuscribirse.
export function escucharPrivado(cb) {
    const priv = new Map(), pago = new Map();
    const emitir = () => {
        const m = new Map();
        priv.forEach((v, k) => m.set(k, { ...v }));
        pago.forEach((v, k) => m.set(k, { ...(m.get(k) || {}), ...v }));
        cb(m);
    };
    const u1 = onSnapshot(collection(db, 'ordersPrivado'), (s) => { priv.clear(); s.docs.forEach((d) => priv.set(d.id, d.data())); emitir(); }, () => { });
    const u2 = onSnapshot(collection(db, 'ordersPago'), (s) => { pago.clear(); s.docs.forEach((d) => pago.set(d.id, d.data())); emitir(); }, () => { });
    return () => { u1(); u2(); };
}

// El pedido con sus datos privados encima (si el mapa los tiene). No modifica `o`.
export function conPrivado(mapa, id, o) {
    const p = mapa && mapa.get(id);
    return p ? { ...(o || {}), ...p } : (o || {});
}

// Escribe en ordersPrivado/{id} (fusiona). Solo oficina (regla). El pago NO se escribe desde el navegador: va por anticipoPedido.
export async function guardarPrivado(id, datos) {
    await setDoc(doc(db, 'ordersPrivado', id), { ...datos, actualizado: serverTimestamp() }, { merge: true });
}
