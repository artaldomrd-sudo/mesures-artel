// PARTES DE UN PEDIDO — una sola regla para fábrica, Transportes, Instalación y el Panel (Dylan 2026-11-24, caso Shirley:
// fábrica interna no marcaba partes, el chofer recibió solo accesorios y el pedido quedó «entregado» completo).
//
//   «Un pedido está entregado cuando TODAS las partes de TODOS sus ítems han llegado a la obra.»
//
// Datos en `orders`:
//   partesFabrica.{iid}.{k}  = true   → lo que FÁBRICA marcó listo (interna o ALUCUFEL; mismo campo que la hoja ?checklist=fabrica).
//   itemsListosFabrica.{iid} = bool   → derivado: todas las partes del ítem marcadas (lo leen parcialmente_listo, badges, etc.).
//   recibidoPartes.{iid}     = [k…]   → lo que ya LLEGÓ a la obra (acumulado entrega tras entrega). Es la verdad.
//   entregaPartes            = igual que recibidoPartes (compat con el push «resto por recoger» del servidor y entregas viejas).
//   entregaCompleta          = bool   → todas las partes recibidas. `entregado: true` sigue significando «hubo al menos una entrega».
//   entregaFaltan            = texto  → «vidrios de B1 y B2» (lo que aún no ha llegado), para Instalación / Historial / Panel.
// Lo que fábrica marcó y el chofer NO recibió va a itemStatus.{iid} (estado 'problema', faltantes[]) → alerta roja en el Panel y
// push a fábrica (functions/index.js, enviarNotificacionPedido 3).
// El servidor espeja PARTES_SETS y restoPorRecoger en functions/index.js (restoPendienteSrv): si cambia una regla, cambiar la otra.

export const PARTES_SETS = {
    corredera: [{ k: 'marco', l: 'Marco' }, { k: 'hojas', l: 'Hojas' }, { k: 'vidrios', l: 'Vidrios' }, { k: 'accesorios', l: 'Accesorios' }],
    galandaje: [{ k: 'marco', l: 'Marco' }, { k: 'hojas', l: 'Hojas' }, { k: 'vidrios', l: 'Vidrios' }, { k: 'accesorios', l: 'Accesorios' }],
    plegable: [{ k: 'marco', l: 'Marco/Riel' }, { k: 'hojas', l: 'Hojas' }, { k: 'vidrios', l: 'Vidrios' }, { k: 'accesorios', l: 'Bisagras/Carros/Cierres' }],
    ventana: [{ k: 'marco', l: 'Marco' }, { k: 'hojas', l: 'Hojas' }, { k: 'vidrios', l: 'Vidrios' }, { k: 'accesorios', l: 'Accesorios' }],
    puerta_vidrio: [{ k: 'marco', l: 'Marco' }, { k: 'hojas', l: 'Hojas' }, { k: 'vidrios', l: 'Vidrios' }, { k: 'accesorios', l: 'Accesorios' }],
    fachada: [{ k: 'marco', l: 'Marco' }, { k: 'vidrios', l: 'Vidrios' }, { k: 'accesorios', l: 'Accesorios' }],
    fachada_grid: [{ k: 'marco', l: 'Marco' }, { k: 'hojas', l: 'Hojas' }, { k: 'vidrios', l: 'Vidrios' }, { k: 'accesorios', l: 'Accesorios' }],
    mampara: [{ k: 'vidrios', l: 'Vidrios' }, { k: 'herrajes', l: 'Herrajes' }, { k: 'accesorios', l: 'Accesorios' }],
    ducha: [{ k: 'perfiles', l: 'Perfiles' }, { k: 'vidrios', l: 'Vidrios' }, { k: 'herrajes', l: 'Herrajes' }, { k: 'accesorios', l: 'Accesorios' }],
    cerramiento: [{ k: 'vidrios', l: 'Vidrios' }, { k: 'herrajes', l: 'Herrajes' }, { k: 'accesorios', l: 'Accesorios' }],
    baranda: [{ k: 'estructura', l: 'Estructura/Postes' }, { k: 'vidrios', l: 'Vidrios/Tableros' }, { k: 'accesorios', l: 'Accesorios' }],
    cortina: [{ k: 'tela', l: 'Tela/Lamas' }, { k: 'mecanismo', l: 'Mecanismo' }, { k: 'accesorios', l: 'Accesorios' }],
    mosquitera: [{ k: 'marco', l: 'Marco/Perfil' }, { k: 'tela', l: 'Tela' }, { k: 'accesorios', l: 'Accesorios' }],
    lamas: [{ k: 'marco', l: 'Marco' }, { k: 'vidrios', l: 'Lamas de vidrio' }, { k: 'accesorios', l: 'Operadores/clips' }, { k: 'tela', l: 'Mosquitera (si lleva)' }],
};
export const PARTES_DEFAULT = [{ k: 'marco', l: 'Marco' }, { k: 'hojas', l: 'Hojas' }, { k: 'vidrios', l: 'Vidrios' }, { k: 'accesorios', l: 'Accesorios' }];
export const PARTE_TXT = { marco: 'marco', hojas: 'hojas', vidrios: 'vidrios', accesorios: 'accesorios', herrajes: 'herrajes', perfiles: 'perfiles', estructura: 'estructura', tela: 'tela', mecanismo: 'mecanismo', todo: 'completo' };

// Categoría a partir del `type` del cuaderno (espejo reducido de getCategoriaByType de index.html).
export function categoriaDeTipo(t) {
    t = String(t || '');
    if (!t) return '';
    if (t === 'fachada_grid') return 'fachada_grid';
    if (t === 'pleg') return 'plegable';
    if (t === 'mosq') return 'mosquitera';
    if (t === 'win_lamas') return 'lamas';
    if (t.startsWith('cort_')) return 'cortina';
    if (t.startsWith('cor')) return 'corredera';
    if (t.startsWith('gal')) return 'galandaje';
    if (t.startsWith('win_') || t === 'door_abat') return 'ventana';
    if (t === 'door_glass' || t === 'door_slide' || t === 'door_slide_conn' || t === 'door_flot') return 'puerta_vidrio';
    if (t === 'mamp_fija') return 'mampara';
    if (t === 'ducha_cab') return 'ducha';
    if (t === 'ducha_facade') return 'cerramiento';
    if (t === 'baranda_bal') return 'baranda';
    if (t === 'fachada_din' || t === 'draw') return 'fachada';
    return '';
}
// Categoría por el texto del ítem («Baranda de Vidrio», «Corredera 2 Hojas»…) cuando no hay appJSON.
function categoriaDeTexto(s) {
    s = String(s || '').toLowerCase();
    if (/baranda/.test(s)) return 'baranda';
    if (/corredera/.test(s)) return 'corredera';
    if (/galandaje/.test(s)) return 'galandaje';
    if (/plegable/.test(s)) return 'plegable';
    if (/mosquitera/.test(s)) return 'mosquitera';
    if (/lamas/.test(s)) return 'lamas';
    if (/cortina|shutter|persiana|enrollable/.test(s)) return 'cortina';
    if (/ducha/.test(s)) return 'cerramiento';
    if (/mampara/.test(s)) return 'mampara';
    if (/puerta flotante|puerta de vidrio/.test(s)) return 'puerta_vidrio';
    if (/fachada|paño fijo|pano fijo/.test(s)) return 'fachada';
    if (/ventana|puerta/.test(s)) return 'ventana';
    return '';
}
const itemDe = (o, iid) => (Array.isArray(o && o.items) ? o.items : []).find(x => String(x.id) === String(iid)) || {};
const estadoDe = (o, iid) => (((o || {}).appJSON || {}).cardsState || {})[iid] || {};

// ---- ELEMENTOS de un ítem compuesto (Dylan 2026-12-05: «una fachada compuesta que lleva paño fijo + corredera + paño lateral detalla
// los elementos correspondientes… permite entregar el paño fijo y después la ventilación; válido también con tubo de refuerzo») ----
// Una Fachada Compuesta (`fachada_grid`) se descompone en sus celdas (columna × fila), sus fajas y sus tubos; un ítem suelto con paño
// adosado (`panoArriba` / `panoAbajo`) en el ítem base + cada paño. Cada elemento tiene sus propias partes; la clave compuesta es
// `<elemento>__<parte>` («c1r1__marco», «fa__louvers», «tubos__tubos», «arriba__vidrios») para que `partesFabrica.{iid}.{k}` y
// `recibidoPartes.{iid}[]` sigan funcionando igual. Un ítem que YA tiene marcas con claves planas (pedidos anteriores) sigue plano.
const CELDA_NOM_P = { pf: 'Paño fijo', mc: 'Módulo muro cortina', cor2: 'Corredera 2 hojas', cor3: 'Corredera 3 hojas', cor4: 'Corredera 4 hojas', cor4_cent: 'Corredera 4 hojas (central)', cor6_cent: 'Corredera 6 hojas (central)', cor6_lat: 'Corredera 6 hojas', gal1: 'Galandaje 1 hoja', gal2_lat: 'Galandaje 2 hojas', gal2_cent: 'Galandaje 2 hojas (central)', gal3_3v: 'Galandaje 3 hojas', gal4_2v: 'Galandaje 4 hojas', gal4_4v: 'Galandaje 4 hojas', gal6_3v: 'Galandaje 6 hojas', puerta: 'Puerta abisagrada', ventana: 'Ventana abisagrada', osci: 'Oscilobatiente', proy: 'Ventana proyectada', louvers: 'Louver', pflot: 'Puerta flotante', pleg: 'Plegable' };
const partesRelleno = (vidrio) => vidrio === 'louvers' ? ['louvers', 'Louvers'] : vidrio === 'tubos2040' ? ['tubos', 'Tubos 20x40'] : ['vidrios', 'Vidrios'];
function partesCelda(celda, vidrio) {
    if (!celda || celda === 'vacio' || celda === 'fus') return null;
    if (celda === 'louvers') return [['marco', 'Marco'], ['louvers', 'Louvers']];
    if (celda === 'pf' || celda === 'mc') return [['marco', 'Marco'], partesRelleno(vidrio)];
    if (celda === 'pflot') return [['vidrios', 'Vidrio'], ['accesorios', 'Kit botella / herrajes']];
    return [['marco', 'Marco'], ['hojas', 'Hojas'], partesRelleno(vidrio), ['accesorios', 'Accesorios']];
}
const esVentilacion = (f) => f && (f.vidrio === 'louvers' || f.vidrio === 'tubos2040' || f.celda === 'louvers');
// [{el, nombre, partes:[[k,l]]}] o null si el ítem no es compuesto.
export function elementosDeItem(st) {
    if (!st || typeof st !== 'object') return null;
    const out = [];
    if (st.type === 'fachada_grid') {
        const fa = st.fajaArriba, fb = st.fajaAbajo;
        if (fa && fa.celda !== 'vacio') out.push({ el: 'fa', nombre: esVentilacion(fa) ? 'Ventilación superior (faja)' : 'Faja superior', partes: partesCelda(fa.celda || 'pf', fa.vidrio) || [['marco', 'Marco'], ['vidrios', 'Vidrios']] });
        (Array.isArray(st.cols) ? st.cols : []).forEach((c, ci) => {
            const rows = Array.isArray(c.rows) ? c.rows : [];
            rows.forEach((r, ri) => {
                const partes = partesCelda(r.celda, r.vidrio || st.vidrio); if (!partes) return;
                const nom = CELDA_NOM_P[r.celda] || 'Elemento';
                out.push({ el: `c${ci + 1}r${ri + 1}`, nombre: `${nom} (col. ${ci + 1}${rows.length > 1 ? ', fila ' + (ri + 1) : ''})`, partes });
            });
        });
        if (fb && fb.celda !== 'vacio') out.push({ el: 'fb', nombre: esVentilacion(fb) ? 'Ventilación inferior (faja)' : 'Faja inferior', partes: partesCelda(fb.celda || 'pf', fb.vidrio) || [['marco', 'Marco'], ['vidrios', 'Vidrios']] });
        const t = st.tubos || {};
        if (['sup', 'inf', 'izq', 'der', 'entre', 'entreH'].some(k => t[k] === true)) out.push({ el: 'tubos', nombre: 'Tubos de refuerzo' + (t.medida ? ' ' + t.medida : ''), partes: [['tubos', 'Tubos']] });
        return out.length ? out : null;
    }
    if (st.panoArriba || st.panoAbajo) {
        const cat = categoriaDeTipo(st.type);
        const base = (PARTES_SETS[cat] || PARTES_DEFAULT).map(p => [p.k, p.l]);
        out.push({ el: 'base', nombre: st.label || st.type || 'Ítem', partes: base });
        if (st.panoArriba) out.push({ el: 'arriba', nombre: st.panoArriba.vidrio === 'louvers' || st.panoArriba.vidrio === 'tubos2040' ? 'Ventilación superior (paño)' : 'Paño fijo arriba', partes: [['marco', 'Marco'], partesRelleno(st.panoArriba.vidrio)] });
        if (st.panoAbajo) out.push({ el: 'abajo', nombre: st.panoAbajo.vidrio === 'louvers' || st.panoAbajo.vidrio === 'tubos2040' ? 'Ventilación inferior (paño)' : 'Paño fijo abajo', partes: [['marco', 'Marco'], partesRelleno(st.panoAbajo.vidrio)] });
        return out;
    }
    return null;
}
const esClavePlana = (k) => k !== 'todo' && !String(k).includes('__');
// ¿El ítem ya tiene marcas con claves planas (marco/hojas…)? Entonces no se descompone (compat con pedidos anteriores a 2026-12-05).
function tieneClavesPlanas(o, iid) {
    const pf = ((o || {}).partesFabrica || {})[iid];
    if (pf && typeof pf === 'object' && Object.keys(pf).some(esClavePlana)) return true;
    const r = ((o || {}).recibidoPartes || (o || {}).entregaPartes || {})[iid];
    return Array.isArray(r) && r.some(esClavePlana);
}
// Las partes que componen un ítem: [{k, l, el?, elNombre?, pl?}]. Compuesto → una entrada por elemento × parte.
export function partesDeItem(o, iid) {
    const st = estadoDe(o, iid);
    const els = elementosDeItem(st);
    if (els && !tieneClavesPlanas(o, iid)) return els.flatMap(e => e.partes.map(([k, l]) => ({ k: e.el + '__' + k, l: e.nombre + ' · ' + l, el: e.el, elNombre: e.nombre, pl: l })));
    const cat = categoriaDeTipo(st.type) || categoriaDeTexto(itemDe(o, iid).tipo);
    return PARTES_SETS[cat] || PARTES_DEFAULT;
}
export const esCompuesto = (o, iid) => partesDeItem(o, iid).some(p => p.el);

// ---- FABRICANTE por ítem (y por elemento) — Dylan 2026-12-05, caso Lomita Maravilla: «una parte con Euroamerica como fabricante, un
// shutter fabricado por Delvis y las ventilaciones por ALUCUFEL; hay que unir todo y permitir todo el flujo de entrega». Un solo pedido
// y un solo trabajo; la OFICINA asigna quién fabrica cada ítem (`fabricantes.{iid}` = 'taller' | 'alucufel' | id de suplidor de
// rrhhConfig/contratistasExternos | 'comprado'; `fabricantes.{iid}/{el}` para un elemento concreto) y guarda `fabricantesMeta.{fab} =
// {nombre, instala}`. Sin asignar: 'taller' si el pedido es interno, 'alucufel' si no (= el comportamiento de siempre). ALUCUFEL ve
// y marca solo sus ítems; por Euroamerica (suplidor) y Delvis (contratista que instala) marca la oficina.
export const FAB_FIJOS = { taller: { nombre: 'Taller ARTAL', instala: false }, alucufel: { nombre: 'ALUCUFEL', instala: false }, comprado: { nombre: 'Comprado hecho', instala: false } };
export const fabDefault = (o) => (o && o.destino === 'interno') ? 'taller' : 'alucufel';
export function fabDe(o, iid, k) {
    const f = (o && o.fabricantes) || {};
    if (k && String(k).includes('__')) { const v = f[iid + '/' + String(k).split('__')[0]]; if (v) return v; }
    return f[iid] || fabDefault(o);
}
export function fabMeta(o, fab) {
    const m = ((o && o.fabricantesMeta) || {})[fab];
    return { id: fab, nombre: (m && m.nombre) || (FAB_FIJOS[fab] || {}).nombre || fab, instala: m ? m.instala === true : false };
}
export const fabInstala = (o, iid, k) => fabMeta(o, fabDe(o, iid, k)).instala;
// Fabricantes presentes en el pedido (ítems y elementos), con el de por defecto si no hay nada asignado.
export function fabsDe(o) {
    const set = new Set();
    itemsDe(o).forEach(iid => { const ps = partesDeItem(o, iid); ps.forEach(p => set.add(fabDe(o, iid, p.k))); if (!ps.length) set.add(fabDe(o, iid)); });
    if (!set.size) set.add(fabDefault(o));
    return [...set];
}
export const tieneFab = (o, fab) => fabsDe(o).includes(fab);
// Ítems (iid) que tienen alguna parte de ese fabricante.
export const itemsDeFab = (o, fab) => itemsDe(o).filter(iid => partesDeItem(o, iid).some(p => fabDe(o, iid, p.k) === fab));
// Partes de un ítem que son de ese fabricante (sin fab = todas).
export const partesDeFab = (o, iid, fab) => partesDeItem(o, iid).filter(p => !fab || fabDe(o, iid, p.k) === fab);
export const fabCorto = (o, iid, k) => fabsDe(o).length > 1 ? ' (' + fabMeta(o, fabDe(o, iid, k)).nombre.split(' (')[0] + ')' : '';
export const labelParte = (o, iid, k) => { const p = partesDeItem(o, iid).find(x => x.k === k); return p ? p.l : (PARTE_TXT[k] || k); };
// Referencia visible del ítem: «B1 · Baranda de Vidrio» (ref del cuaderno + tipo).
export function refItem(o, iid) {
    const it = itemDe(o, iid);
    const ref = ((((o || {}).appJSON || {}).inputsData || {})[iid] || {}).ref || '';
    return [ref, it.tipo || ('Ítem ' + iid)].filter(Boolean).join(' · ');
}
export const itemsDe = (o) => (Array.isArray(o && o.items) ? o.items : []).map(it => String(it.id));

// Lo que fábrica marcó listo de un ítem (claves). 'todo' en un pedido viejo = todas las partes del ítem.
export function listasFabrica(o, iid) {
    const pf = ((o || {}).partesFabrica || {})[iid];
    if (pf && typeof pf === 'object') { const l = Object.keys(pf).filter(k => pf[k] === true); if (l.length) return l; }
    return ((o || {}).itemsListosFabrica || {})[iid] === true ? partesDeItem(o, iid).map(p => p.k) : [];
}
// (auditoría 2026-12-03, alto 5) Lo que el CHOFER puede recoger/recibir de un ítem: lo que fábrica marcó, o, si en TODO el pedido no hay
// ninguna parte marcada y el pedido ya está listo para cargar (fábrica interna pasada a listo por el servidor sin marcar partes, caso
// Aloha parte 2), el ítem completo. Así «Entregado» no deja el pedido «en parte: todo en fábrica» para siempre. Las pantallas de fábrica
// siguen usando `listasFabrica` (ahí «nada marcado» sí significa nada marcado).
export function nadaMarcadoEnFabrica(o) { return !!o && o.docType !== 'COMPRA_DIRECTA' && itemsDe(o).every(iid => !listasFabrica(o, iid).length); }
export function listasParaRecoger(o, iid) {
    const sinContratista = (ks) => ks.filter(k => !fabInstala(o, iid, k));   // lo de Delvis (trae e instala) no se recoge
    const l = listasFabrica(o, iid); if (l.length) return sinContratista(l);
    return nadaMarcadoEnFabrica(o) && (o.status === 'listo_para_cargar' || o.enRuta === true) ? sinContratista(partesDeItem(o, iid).map(p => p.k)) : [];
}
// Lo que ya llegó a la obra de un ítem (claves).
export function recibidas(o, iid) {
    const r = ((o || {}).recibidoPartes || (o || {}).entregaPartes || {})[iid];
    if (!Array.isArray(r)) return [];
    return r.includes('todo') ? partesDeItem(o, iid).map(p => p.k) : r.slice();
}
// Lo que fábrica ya tiene listo y todavía no ha llegado a la obra: [{iid, ref, partes:[k]}] (solo pedidos de fábrica).
export function restoPorRecoger(o) {
    if (!o || o.docType === 'COMPRA_DIRECTA') return [];
    const out = [];
    itemsDe(o).forEach(iid => {
        const ya = recibidas(o, iid);
        const faltan = listasFabrica(o, iid).filter(k => !ya.includes(k));
        if (faltan.length) out.push({ iid, ref: refItem(o, iid), partes: faltan });
    });
    return out;
}
// Lo que fábrica aún no marcó listo (sigue en fábrica): [{iid, ref, partes:[k]}].
export function faltaEnFabrica(o) {
    if (!o || o.docType === 'COMPRA_DIRECTA') return [];
    const out = [];
    itemsDe(o).forEach(iid => {
        const listas = listasFabrica(o, iid), ya = recibidas(o, iid);
        const faltan = partesDeItem(o, iid).map(p => p.k).filter(k => !listas.includes(k) && !ya.includes(k));
        if (faltan.length) out.push({ iid, ref: refItem(o, iid), partes: faltan });
    });
    return out;
}
// Lo que aún no ha llegado a la obra (en fábrica o listo sin recoger): [{iid, ref, partes:[k]}].
export function faltaEnObra(o) {
    if (!o || o.docType === 'COMPRA_DIRECTA') return [];
    const out = [];
    itemsDe(o).forEach(iid => {
        const ya = recibidas(o, iid);
        const faltan = partesDeItem(o, iid).map(p => p.k).filter(k => !ya.includes(k));
        if (faltan.length) out.push({ iid, ref: refItem(o, iid), partes: faltan });
    });
    return out;
}
export const entregaCompleta = (o) => !!o && (o.docType === 'COMPRA_DIRECTA' ? o.entregado === true : (o.entregado === true && !faltaEnObra(o).length));
// Texto corto: «vidrios de B1 y B2 · estructura de B2».
export function partesTxt(o, lista) {
    const porParte = new Map();
    lista.forEach(r => r.partes.forEach(k => { const l = labelParte(o, r.iid, k).toLowerCase(); if (!porParte.has(l)) porParte.set(l, []); const ref = ((r.ref || '').split(' · ')[0] || ('ítem ' + r.iid)) + fabCorto(o, r.iid, k); if (!porParte.get(l).includes(ref)) porParte.get(l).push(ref); }));
    return [...porParte.entries()].map(([l, refs]) => l + ' de ' + refs.join(' y ')).join(' · ');
}
// Estado de la entrega para pintar: {clave, txt}.
export function estadoEntrega(o) {
    if (!o || o.entregado !== true) return { clave: 'no', txt: '' };
    // (auditoría 2026-12-03, M6) Una entrega de antes de las partes (sin `recibidoPartes` ni `entregaPartes`) no es «en parte»: es «Entregado».
    if (o.docType !== 'COMPRA_DIRECTA' && o.recibidoPartes === undefined && o.entregaPartes === undefined) return { clave: 'completa', txt: 'Entregado' };
    if (entregaCompleta(o)) return { clave: 'completa', txt: 'Entregado completo' };
    const fab = faltaEnFabrica(o), resto = restoPorRecoger(o);
    const partes = [];
    if (resto.length) partes.push('listo en fábrica sin recoger: ' + partesTxt(o, resto));
    if (fab.length) partes.push('aún en fábrica: ' + partesTxt(o, fab));
    return { clave: 'parcial', txt: 'Entregado en parte · ' + partes.join(' · ') };
}
export const todasLasPartesListas = (o) => !faltaEnFabrica(o).length && !itemsDe(o).some(iid => listasFabrica(o, iid).length < partesDeItem(o, iid).length);

// ---- Chips de partes por ítem para las tarjetas de FÁBRICA (interna y ALUCUFEL: la misma pantalla) ----
const escH = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// `soloFab`: solo las partes de ese fabricante (ALUCUFEL ve lo suyo; el taller lo suyo). Las de otro fabricante se muestran grises y
// sin clic. Un ítem compuesto se agrupa por elemento (paño fijo col. 1 · marco · vidrios…).
export function partesFabricaHTML(id, o, { editable = true, soloFab = null } = {}) {
    const items = itemsDe(o); if (!items.length) return '';
    const varios = fabsDe(o).length > 1 || (soloFab && fabsDe(o)[0] !== soloFab);
    const filas = items.map(iid => {
        const listas = listasFabrica(o, iid), ya = recibidas(o, iid), setTodo = partesDeItem(o, iid);
        const set = soloFab ? setTodo.filter(p => fabDe(o, iid, p.k) === soloFab) : setTodo;
        if (!set.length) return '';
        const completo = set.every(p => listas.includes(p.k) || ya.includes(p.k));
        const chip = (p) => {
            const enObra = ya.includes(p.k), ok = enObra || listas.includes(p.k), suyo = !soloFab || fabDe(o, iid, p.k) === soloFab;
            const st = ok ? 'background:#e7f7ee;border-color:#1e8449;color:#145c39;' : 'background:#fff;border-color:#cfd8e3;color:#35424f;';
            const click = editable && !enObra && suyo ? `onclick="partesToggle('${id}','${iid}','${p.k}')"` : '';
            return `<button type="button" class="pf-chip" ${click} ${enObra ? 'disabled title="Ya está en la obra"' : (!suyo ? 'disabled' : '')} style="${st}">${ok ? '✓' : '○'} ${escH(p.el ? p.pl : p.l)}${enObra ? ' · en obra' : ''}</button>`;
        };
        let chips;
        if (set.some(p => p.el)) {
            const els = []; set.forEach(p => { let e = els.find(x => x.el === p.el); if (!e) { e = { el: p.el, nombre: p.elNombre, ps: [] }; els.push(e); } e.ps.push(p); });
            chips = els.map(e => `<div class="pf-el"><span class="pf-eln">${escH(e.nombre)}${varios ? ` <span class="pf-fab">${escH(fabMeta(o, fabDe(o, iid, e.ps[0].k)).nombre)}</span>` : ''}</span><div class="pf-chips">${e.ps.map(chip).join('')}</div></div>`).join('');
        } else chips = `<div class="pf-chips">${set.map(chip).join('')}</div>`;
        const fabTag = varios && !set.some(p => p.el) ? ` <span class="pf-fab">${escH(fabMeta(o, fabDe(o, iid, set[0].k)).nombre)}</span>` : '';
        return `<div class="pf-item"><div class="pf-ref">${escH(refItem(o, iid))}${fabTag}${completo ? ' <span style="color:#1e8449;font-weight:bold;">· completo</span>' : ''}${editable && !completo ? ` <a href="#" onclick="partesTodo('${id}','${iid}');return false;" style="font-size:12px;font-weight:normal;color:#1f6aa5;margin-left:6px;">todo listo</a>` : ''}</div>${chips}</div>`;
    }).join('');
    const fab = faltaEnFabrica(o), resto = restoPorRecoger(o);
    const resumen = !fab.length ? '<span style="color:#1e8449;font-weight:bold;">Todo marcado listo.</span>'
        : (resto.length || itemsDe(o).some(iid => listasFabrica(o, iid).length) ? `<b>Listo para cargar:</b> ${escH(partesTxt(o, resto.length ? resto : []) || 'nada todavía')} · <span style="color:#b9770e;"><b>sigue en fábrica:</b> ${escH(partesTxt(o, fab))}</span>` : '<span style="color:#8a93a0;">Nada marcado todavía: marca lo que ya está hecho.</span>');
    return `<div class="pf-box"><div class="pf-t">Partes listas · lo que marques es lo que el chofer vendrá a recoger</div>${filas}<div class="pf-res">${resumen}</div></div>`;
}
export const PARTES_CSS = `
    .pf-box { margin-top: 10px; background: #f6f8fa; border-radius: 12px; padding: 10px 12px; }
    .pf-t { font-size: 12.5px; font-weight: bold; color: #0A3D62; margin-bottom: 6px; }
    .pf-item { padding: 6px 0; border-top: 1px solid #e6eaef; } .pf-item:first-of-type { border-top: 0; }
    .pf-ref { font-size: 13.5px; font-weight: bold; color: #1b2733; margin-bottom: 5px; }
    .pf-chips { display: flex; flex-wrap: wrap; gap: 6px; }
    .pf-chip { border: 2px solid; border-radius: 10px; padding: 7px 10px; font-size: 13px; font-weight: bold; font-family: 'Arimo', Arial, sans-serif; cursor: pointer; min-height: 36px; }
    .pf-chip:disabled { cursor: default; opacity: .85; }
    .pf-res { font-size: 12.5px; color: #35424f; margin-top: 8px; line-height: 1.45; }
    .pf-el { margin-top: 5px; } .pf-eln { display: block; font-size: 12.5px; color: #35424f; margin-bottom: 3px; }
    .pf-fab { display: inline-block; background: #eaf3fb; color: #1f6aa5; border-radius: 10px; padding: 1px 8px; font-size: 11.5px; font-weight: bold; margin-left: 4px; }`;

// Escrituras de fábrica (interna y ALUCUFEL): una parte, o todo el ítem. Mantienen itemsListosFabrica derivado.
export function cambiosParte(o, iid, k, valor) {
    const set = partesDeItem(o, iid);
    const listas = new Set(listasFabrica(o, iid));
    if (valor) listas.add(k); else listas.delete(k);
    const cambios = {};
    set.forEach(p => { cambios[`partesFabrica.${iid}.${p.k}`] = listas.has(p.k); });
    cambios[`itemsListosFabrica.${iid}`] = set.every(p => listas.has(p.k));
    return cambios;
}
// `soloFab`: marca solo las partes de ese fabricante (las de otro quedan como están).
export function cambiosItemTodo(o, iid, soloFab = null) {
    const cambios = {};
    const listas = new Set(listasFabrica(o, iid));
    partesDeItem(o, iid).forEach(p => { if (!soloFab || fabDe(o, iid, p.k) === soloFab) listas.add(p.k); cambios[`partesFabrica.${iid}.${p.k}`] = listas.has(p.k); });
    cambios[`itemsListosFabrica.${iid}`] = partesDeItem(o, iid).every(p => listas.has(p.k));
    return cambios;
}
// Estado del pedido según lo marcado (lo usa «Listo para cargar» en las dos fábricas): si no hay nada marcado se marca todo.
// `soloFab` (ALUCUFEL / taller): sin nada marcado se marca todo LO DE ESE fabricante; el estado del pedido es GLOBAL («listo» solo
// cuando todos los fabricantes marcaron todo).
export function cambiosListoParaCargar(o, soloFab = null) {
    const cambios = {};
    const mios = soloFab ? itemsDeFab(o, soloFab) : itemsDe(o);
    const nadaMarcado = !mios.some(iid => listasFabrica(o, iid).some(k => !soloFab || fabDe(o, iid, k) === soloFab));
    if (nadaMarcado) mios.forEach(iid => Object.assign(cambios, cambiosItemTodo(o, iid, soloFab)));
    const simulado = nadaMarcado ? (() => { const pf = JSON.parse(JSON.stringify(o.partesFabrica || {})), il = { ...(o.itemsListosFabrica || {}) }; Object.entries(cambios).forEach(([k, v]) => { const m = k.match(/^partesFabrica\.(.+?)\.(.+)$/); if (m) { pf[m[1]] = pf[m[1]] || {}; pf[m[1]][m[2]] = v; } const n = k.match(/^itemsListosFabrica\.(.+)$/); if (n) il[n[1]] = v; }); return { ...o, partesFabrica: pf, itemsListosFabrica: il }; })() : o;
    const completo = todasLasPartesListas(simulado);
    cambios.status = completo ? 'listo_para_cargar' : 'parcialmente_listo';
    return { cambios, completo, nadaMarcado };
}
