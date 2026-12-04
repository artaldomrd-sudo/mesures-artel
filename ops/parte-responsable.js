// Quién lleva el PARTE DIARIO de una obra (Dylan 2026-12-03, con Roosevelt como tercer encargado).
//
// Regla: de los encargados del parte (rrhhConfig/parteDiario.encargados) que están ASIGNADOS al trabajo, lo lleva el de más
// rango. El orden de la lista ES la jerarquía (el `jefe` siempre primero): Wilson › Miki › Roosevelt. Un solo encargado asignado
// = él, automático. Sin ningún encargado asignado → null (la oficina tiene que poner uno; mientras, las horas van al jefe).
// Consecuencia (Dylan): si se asigna «todo el equipo» a una obra, el parte es de Wilson; la asignación tiene que decir quién va.
//
// Lo usan Mi día (ops/parte-diario.html: botones Terminada / Pausada solo al responsable, las demás obras del día en solo lectura
// «La lleva X», y el envío rechaza horas de una obra que lleva otro) e Instalación (chip «📋 Parte: X» y la ventana de horas al
// validar). El servidor (functions/coordinador.js) repite la misma regla en `llevaParte`: si cambia aquí, cambiar allá.

const em = (v) => String((v && v.email) || v || '').trim().toLowerCase();

// Lista de encargados en orden de rango: el jefe primero, luego el orden en que están guardados.
export function encargadosOrdenados(cfg) {
    const lista = (cfg && Array.isArray(cfg.encargados) ? cfg.encargados : []).filter((e) => e && e.email);
    const jefe = em(cfg && cfg.jefe);
    if (!jefe) return lista;
    return [...lista.filter((e) => em(e) === jefe), ...lista.filter((e) => em(e) !== jefe)];
}

export function esEncargadoParte(email, cfg) {
    const e = em(email);
    return !!e && encargadosOrdenados(cfg).some((x) => em(x) === e);
}

// Encargados asignados al trabajo, en orden de rango (asignados[] o, si no hay, instaladorEmail).
export function encargadosAsignados(job, cfg) {
    const asig = new Set((Array.isArray(job && job.asignados) && job.asignados.length ? job.asignados : (job && job.instaladorEmail ? [{ email: job.instaladorEmail }] : [])).map(em).filter(Boolean));
    return encargadosOrdenados(cfg).filter((e) => asig.has(em(e)));
}

// El encargado que lleva el parte de esta obra: { email, nombre } o null.
export function responsableParte(job, cfg) {
    const r = encargadosAsignados(job, cfg)[0];
    return r ? { email: String(r.email), nombre: r.nombre || String(r.email) } : null;
}
