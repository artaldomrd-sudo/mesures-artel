// Qué tiene que buscar el chofer (2026-11-03, Dylan: «no podemos permitir que siga sucediendo; todo más sencillo de entender y ver»).
// Lo comparten Transportes (chofer.html) e Instalación (banda arriba para quien tiene rol chofer). La misma regla vive en
// functions/index.js (push «Resto listo para recoger»): si cambia una, cambiar la otra.
//
// «RESTO POR RECOGER»: un pedido de fábrica que se entregó en parte (marcos primero, hojas/vidrios después) quedaba para siempre en
// la pestaña Entregado aunque ALUCUFEL marcara después el resto listo (caso Villa Cocoloba, 2026-11-03). Ahora cada entrega guarda
// qué piezas se llevó (`entregaPartes` = { itemId: ['marco', 'hojas', …] }, 'todo' = el ítem completo) y el pedido vuelve a
// «En espera» cuando fábrica marca piezas que no estaban en esa foto. `restoEnRuta` = el chofer ya salió a buscar el resto.

import { vaEnTransportes } from './envios.js';
import { listasFabrica, recibidas, restoPorRecoger, PARTE_TXT as _PARTE_TXT, labelParte, listasParaRecoger } from './partes.js';

// 2026-11-24 (caso Shirley): la regla vive en partes.js y se calcula contra lo RECIBIDO en obra (`recibidoPartes`), no contra la
// foto de lo que fábrica decía tener listo. `entregaPartes` se sigue escribiendo con el mismo valor (compat servidor y entregas viejas).
export const PARTE_TXT = _PARTE_TXT;
const ESTADOS_RESTO = ['listo_para_cargar', 'parcialmente_listo', 'parcialmente_instalado', 'completado'];   // (M9) el resto sigue visible aunque la instalación ya cerró el pedido

// Piezas que fábrica tiene listas de un ítem ('todo' de un pedido viejo = todas las partes del ítem).
export const partesListas = (o, iid) => listasFabrica(o, iid);
// Foto de lo que hay listo AHORA (se guardaba al entregar; hoy marcarEntregado guarda lo recibido).
export function fotoPartes(o) {
    const out = {};
    (o.items || []).forEach(it => { const iid = String(it.id); const l = listasParaRecoger(o, iid); if (l.length) out[iid] = l; });   // (alto 5) sin partes marcadas y pedido listo → todo
    return out;
}
// Lo que fábrica marcó listo y todavía no llegó a la obra: [{ iid, nombre, partes: [...] }]. Solo pedidos de fábrica ya entregados en parte y no cerrados.
export function restoPendiente(o) {
    if (!o || o.docType === 'COMPRA_DIRECTA' || o.entregado !== true || !ESTADOS_RESTO.includes(o.status)) return [];
    if (!o.recibidoPartes && !o.entregaPartes) return [];   // entregas viejas sin foto: no se inventa un resto (ver migración 2026-11-03)
    return restoPorRecoger(o).map(r => { const it = (o.items || []).find(x => String(x.id) === r.iid) || {}; return { iid: r.iid, nombre: (it.tipo || 'Ítem ' + r.iid) + (it.ubicacion ? ' · ' + it.ubicacion : ''), partes: r.partes, labels: r.partes.map(k => labelParte(o, r.iid, k)) }; });
}
export const restoTxt = (resto) => resto.map(r => `ítem ${r.iid} ${r.nombre} (${(r.labels || r.partes.map(p => PARTE_TXT[p] || p)).join(', ')})`).join(' · ');

// Lo que Transportes muestra en cada pestaña (misma regla que su render).
export function visibleEnTransportes(o) {
    if (o.directoInstalacion === true) return false;
    // Cómo llega (envios.js): a Transportes lo que va en un vehículo de la empresa (el conductor lo ve marcado «te toca a ti») o llega
    // por guagua. Lo que va con transporte externo o lo trae el contratista no es tarea del chofer (las entregas viejas siguen en «Entregado»).
    if (o.entregado !== true && !vaEnTransportes(o)) return false;
    if (['pendiente_fabrica', 'en_fabrica'].includes(o.status) && !((o.destino === 'interno' && o.docType !== 'COMPRA_DIRECTA') || o.enRuta === true)) return false;
    return o.entregado === true || (o.status !== 'completado' && o.instalado !== true);
}
export function pestanaDe(o) {
    if (!visibleEnTransportes(o)) return null;
    if (o.entregado === true) return restoPendiente(o).length ? (o.restoEnRuta === true ? 'ruta' : 'espera') : 'entregado';
    return o.enRuta === true ? 'ruta' : 'espera';
}
// Pedidos de material del equipo que la oficina pasó al chofer (2026-11-28, Dylan: «es el mismo tipo de proceso que las compras
// directas»). Se agrupan en la MISMA parada que las compras: `parada` elegida al pasarlo al chofer, o el proveedor al que se pagó.
export const paradaMaterial = (s) => (s && s.parada && s.parada.nombre) || (s && s.proveedor && s.proveedor.nombre) || '';
const normParada = (x) => String(x || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim();
// Palabras que identifican un sitio («jaraba», «suplax», «euroamerica»): ≥ 4 letras y sin genéricos. La oficina escribe el proveedor de
// una compra directa a mano («jaraba import», «Jaraba») y el material trae el nombre de la lista («Edwin Jaraba (Jaraba Import)»): con
// una palabra significativa en común van a la MISMA parada.
const GENERICAS = new Set(['import', 'imports', 'importadora', 'ferreteria', 'almacen', 'tienda', 'suplidor', 'proveedor', 'comercial', 'grupo', 'casa', 'centro', 'srl', 'eirl', 'dominicana', 'republica', 'santo', 'domingo', 'terrenas']);
const palabrasSitio = (x) => normParada(x).split(' ').filter(w => w.length >= 4 && !GENERICAS.has(w));
// Paradas (sitios) con lo que hay que buscar en cada una: compras directas (`orders`) + material (`solicitudesMaterial` en «chofer»).
export function paradasParaBuscar(compras, material) {
    const paradas = [];
    const add = (nombres, kind, x) => {
        const textos = (Array.isArray(nombres) ? nombres : [nombres]).map(n => String(n || '').trim()).filter(Boolean);
        const claves = new Set(textos.map(normParada)), palabras = new Set(textos.flatMap(palabrasSitio));
        let pa = paradas.find(p => [...claves].some(c => p.claves.has(c)) || [...palabras].some(w => p.palabras.has(w)));
        if (!pa) { pa = { key: textos[0] ? normParada(textos[0]) : 'sin sitio', nombre: textos[0] || 'Sitio sin indicar', claves: new Set(), palabras: new Set(), compras: [], material: [] }; paradas.push(pa); }
        claves.forEach(c => pa.claves.add(c)); palabras.forEach(w => pa.palabras.add(w));
        if (kind === 'material' && textos[0]) pa.nombre = textos[0];   // el nombre de la lista de proveedores («Jaraba Import») gana al texto libre de la compra («jaraba»)
        pa[kind].push(x);
    };
    (compras || []).forEach(o => add(o.proveedor, 'compras', o));
    (material || []).forEach(s => add([paradaMaterial(s), ...((s.parada && Array.isArray(s.parada.alias)) ? s.parada.alias : [])], 'material', s));
    return paradas.sort((a, b) => (b.compras.length + b.material.length) - (a.compras.length + a.material.length));
}
// Una frase para la banda de inicio y Mi día: «6 cosas en 3 paradas: Jaraba, Suplax, Euroamerica».
export function resumenParaBuscar(p) {
    const paradas = paradasParaBuscar(p.compras, p.material || []);
    const cosas = p.compras.length + (p.material || []).length;
    const nombres = paradas.map(x => x.nombre).slice(0, 3).join(', ') + (paradas.length > 3 ? '…' : '');
    const partes = [];
    if (cosas) partes.push(`${cosas} cosa${cosas > 1 ? 's' : ''} en ${paradas.length} parada${paradas.length > 1 ? 's' : ''}${nombres ? ': ' + nombres : ''}`);
    if (p.restos.length) partes.push(`${p.restos.length} resto${p.restos.length > 1 ? 's' : ''} listo${p.restos.length > 1 ? 's' : ''} en fábrica`);
    if (p.pedidos.length) partes.push(`${p.pedidos.length} pedido${p.pedidos.length > 1 ? 's' : ''} listo${p.pedidos.length > 1 ? 's' : ''} para cargar`);
    return { cosas, paradas, total: cosas + p.restos.length + p.pedidos.length, txt: partes.join(' · ') };
}
// Resumen para la banda de Instalación y Mi día: lo que el chofer tiene que buscar ahora (pedidos de fábrica + compras + material).
export function pendientesChofer(orders, material) {
    const r = { compras: [], pedidos: [], restos: [], material: (material || []).filter(s => s && s.estado === 'chofer') };
    orders.forEach(o => {
        if (pestanaDe(o) !== 'espera') return;
        if (o.docType === 'COMPRA_DIRECTA') r.compras.push(o);
        else if (['pendiente_fabrica', 'en_fabrica'].includes(o.status)) return;   // fábrica interna aún sin marcar listo: se ve en Transportes, no cuenta como tarea
        else if (o.entregado === true) r.restos.push(o);
        else r.pedidos.push(o);
    });
    return r;
}
