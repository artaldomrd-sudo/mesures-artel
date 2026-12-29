// Reglas de RUTA de fabricación (Dylan 2026-12-29, maqueta v3): quién fabrica cada ítem de un pedido se propone SOLO y el encargado
// confirma en Fabricación. Es un módulo puro (sin DOM ni Firebase) para poder probarlo en Node y, más adelante, mover las reglas a
// ajustes editables. Fabricantes: 'taller' (Fábrica ARTAL), 'alucufel', 'comprado', o el id de un suplidor de contratistasExternos.
export const RUTA_REGLAS = {
    tallerSeries: ['E70', 'E100', 'E200', 'P92', ''],           // correderas que el taller sabe cortar (series con fórmula)
    vidrioDirecto: ['templado'],                                 // vidrio que no pasa por el taller: va directo a la obra
    celdasTaller: ['pf', 'mc', 'cor2', 'cor3', 'cor4', 'cor4_cent', 'cor6_cent', 'cor6_lat', 'puerta', 'ventana', 'osci', 'proy', 'vacio', 'louvers', 'chapa', 'alucobond', 'fus'],
};
const norm = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
// → { fab, motivo, vidrioDirecto } para una tarjeta del cuaderno (state de cardsState).
export function rutaDeItem(st, R = RUTA_REGLAS) {
    if (!st) return null;
    const t = st.type || '', cat = st.categoria || '';
    const vid = String(st.vidrio || '').toLowerCase();
    const vidrioDirecto = R.vidrioDirecto.some(v => vid.includes(v));
    const r = (fab, motivo) => ({ fab, motivo, vidrioDirecto });
    if (t === 'foto') return null;
    if (cat === 'corredera' || /^cor\d/.test(t)) { const s = norm(st.tipo_aluminio); return R.tallerSeries.map(norm).includes(s) ? r('taller', s ? `corredera ${s}: fórmula de corte en el taller` : 'corredera sin serie: el taller asume E70') : r('alucufel', `corredera ${st.tipo_aluminio}: el taller no tiene esa serie`); }
    if (['win_abat', 'win_ob', 'win_proy', 'win_souf', 'door_abat'].includes(t)) return r('taller', 'P40: fórmula de corte en el taller');
    if (t === 'fachada_din' || cat === 'fachada') { const f = st.fijacion || 'p40'; return (f === 'p40' || f === 'p40_puerta') ? r('taller', 'paño fijo P40') : r('taller', 'paño fijo sin perfil: solo vidrio (se pide) y montaje'); }
    if (t === 'fachada_grid') { const cel = []; (st.cols || []).forEach(c => (c.rows || []).forEach(x => cel.push(x.celda || 'pf'))); ['fajaArriba', 'fajaAbajo'].forEach(k => { if (st[k] && st[k].celda) cel.push(st[k].celda); }); const raras = [...new Set(cel.filter(c => !R.celdasTaller.includes(c)))]; return raras.length ? r('alucufel', 'fachada con ' + raras.join(', ') + ': sin fórmula de corte en el taller') : r('taller', 'fachada compuesta de paños, correderas y abisagradas'); }
    if (cat === 'galandaje' || cat === 'plegable' || t === 'pleg') return r('alucufel', (cat === 'plegable' ? 'plegable E63' : 'galandaje') + ': sin fórmula de corte en el taller todavía');
    if (cat === 'cortina' || cat === 'lamas' || t === 'win_lamas') return r('comprado', cat === 'lamas' ? 'security lamas: las fabrica Forti' : 'cortina: se compra hecha');
    if (cat === 'cerramiento' || cat === 'baranda' || t === 'door_flot') return r('taller', (cat === 'baranda' ? 'baranda' : 'vidrio de ducha / puerta flotante') + ': vidrio y herrajes de proveedor, montaje del taller');
    if (cat === 'mosquitera' || t === 'mosq') return r('taller', 'mosquitera: bareta de screen en el taller');
    return r('taller', 'sin regla específica: lo mira el taller');
}
// Ruta de todo el pedido: por ítem (id de tarjeta) y resumen. `o.fabricantes` ya asignados mandan sobre la propuesta.
export function rutaDePedido(o, R = RUTA_REGLAS) {
    const cs = (o && o.appJSON && o.appJSON.cardsState) || {}, inp = (o && o.appJSON && o.appJSON.inputsData) || {};
    const order = (o && o.appJSON && Array.isArray(o.appJSON.order) && o.appJSON.order.length) ? o.appJSON.order : Object.keys(cs);
    const items = Array.isArray(o && o.items) ? o.items.map(it => String(it.id)) : order;
    const asig = (o && o.fabricantes) || {};
    const filas = [];
    items.forEach(iid => {
        const st = cs[iid]; const prop = st ? rutaDeItem(st, R) : { fab: 'taller', motivo: 'ítem sin ficha del cuaderno', vidrioDirecto: false };
        if (!prop) return;
        const it = (o.items || []).find(x => String(x.id) === iid) || {};
        filas.push({ iid, ref: (inp[iid] && inp[iid].ref) || it.ref || it.label || iid, label: it.label || (st && st.label) || '', propuesta: prop.fab, motivo: prop.motivo, vidrioDirecto: prop.vidrioDirecto, asignado: asig[iid] || '', fab: asig[iid] || prop.fab });
    });
    const porFab = {}; filas.forEach(f => { porFab[f.fab] = (porFab[f.fab] || 0) + 1; });
    const confirmada = !!(o && o.rutaConfirmada) || (filas.length > 0 && filas.every(f => f.asignado));
    return { filas, porFab, confirmada, vidrioDirecto: filas.filter(f => f.vidrioDirecto).map(f => f.ref) };
}
// Cambios para Firestore al confirmar (fabricantes.{iid} por ítem + rutaConfirmada).
export function cambiosRuta(ruta, elegidos, quien) {
    const c = {}; ruta.filas.forEach(f => { c['fabricantes.' + f.iid] = (elegidos && elegidos[f.iid]) || f.fab; });
    c.rutaConfirmada = { por: quien || '', fechaISO: new Date().toISOString(), resumen: ruta.filas.map(f => f.ref + '→' + ((elegidos && elegidos[f.iid]) || f.fab)).join(' · ') };
    return c;
}
