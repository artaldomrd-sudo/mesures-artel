// Programa de instalación de la semana — pestaña «🔧 Programa de instalación» del Calendario (Dylan 2026-12-14: «una pantalla
// para que administración pueda ver el programa de instalación de la semana»; maqueta validada: pestaña en Calendario, arrastrar
// también, «lo vamos probando»). Solo oficina (la página es admin / paginasExtra). El equipo sigue con Mi día e Instalación.
//
// Qué muestra: los trabajos ABIERTOS de `instalaciones` con fecha en la semana (lun–sáb, dom solo si hay algo), por día o en una
// cuadrícula por persona; misiones pendientes, dónde está el material de sus pedidos y avisos que salen solos (sin equipo, material
// que sale de fábrica el mismo día, la misma persona en dos obras a la misma hora o con una sin hora). Abajo, las abiertas sin
// fecha / en pausa, con «Agendar». Escribe EXACTAMENTE lo mismo que Instalación: «📅 Mover» = `reprogramarJob` (fecha, fechaFin
// null, modoFecha 'unica', avisos rearmados, enPausa false, porAgendar false), «👷 Asignar» = `asignados` + instaladorEmail/Nombre
// («Lo tomo yo»), y deja movimiento en `movimientosInstalaciones`. Arrastrar una celda de la cuadrícula a otro día = Mover; a otra
// fila = pasar la obra de una persona a otra (con confirm).
import { etiquetaTrabajo } from './estados.js';
import { estadoEntrega, entregaCompleta, fabsDe, fabMeta, itemsDeFab } from './partes.js';
import { idsProyectoObra, pryChipHTML } from './proyecto-id.js';
import { mismaObra, normTxt } from './obras-util.js';
import {
    collection, query, where, onSnapshot, addDoc, updateDoc, doc, Timestamp, serverTimestamp
} from 'https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js';

const TIPOS = { instalacion: 'Instalación', reparacion_artal: 'Reparación', servicio_post: 'Servicio post', medicion: 'Toma de medidas', reemplazo_dano: 'Reemplazo', preparacion_obra: 'Preparación de obra', reparacion_otra: 'Reparación (otra empresa)', servicio_dominique: 'Servicio Dominique', preparacion_taller: 'Taller Terrenas', levantamiento: 'Levantamiento' };
const TIPO_CLASE = { servicio_post: 'post', reparacion_artal: 'rep', reparacion_otra: 'rep', reemplazo_dano: 'rep', medicion: 'med', levantamiento: 'med' };
const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const DIAS_L = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const MESES_C = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const COLORES = ['#1C4E7A', '#2C6BA4', '#9b59b6', '#8a93a0', '#16a085', '#b9770e', '#c0392b'];

const CSS = `
#vista-programa:not([hidden]){display:flex;flex-direction:column;gap:12px}
.pg-weeknav{display:flex;align-items:center;justify-content:space-between;background:#fff;border-radius:var(--radius);box-shadow:var(--shadow);padding:10px 14px;gap:8px}
.pg-weeknav button{background:var(--artal-blue);color:#fff;border:none;border-radius:8px;padding:8px 12px;font-weight:bold;cursor:pointer;font-family:'Arimo';min-height:40px}
.pg-weeknav button.hoy{background:#fff;color:var(--artal-blue);border:1.5px solid var(--artal-blue)}
.pg-weeknav b{color:var(--artal-blue);font-size:15px;text-align:center}
.pg-weeknav small{display:block;font-weight:normal;color:#6b7684;font-size:12px}
.pg-weeknav.dia{position:sticky;top:54px;z-index:5}
.pg-weeknav small a{color:var(--artal-blue);font-weight:bold;text-decoration:none}
.pg-busca{display:flex;gap:6px;align-items:center}.pg-busca input{padding:7px 8px;border:1.5px solid var(--artal-blue);border-radius:8px;font-family:'Arimo';font-size:14px;min-height:40px}
.pg-dia.nuevo{animation:pgSlide .35s ease-out}.pg-dia.buscado .pg-dia-h{border-bottom-color:var(--artal-yellow)}.pg-dia.buscado .pg-dia-h b::before{content:"🔎 "}
@keyframes pgSlide{from{opacity:0;transform:translateY(-14px)}to{opacity:1;transform:none}}
@media (max-width:640px){.pg-weeknav.dia{flex-wrap:wrap;justify-content:center;text-align:center;position:static}.pg-weeknav.dia b{order:-1;width:100%}}
.pg-kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
.pg-kpi{background:#fff;border-radius:var(--radius);box-shadow:var(--shadow);padding:10px 12px}
.pg-kpi b{display:block;font-size:22px;color:var(--artal-blue);line-height:1.1}
.pg-kpi span{font-size:11.5px;color:#6b7684}
.pg-kpi.warn b{color:#e67e22}.pg-kpi.red b{color:#e74c3c}
.pg-vista{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.pg-vista .lbl{font-size:12px;color:#6b7684;margin-right:4px}
.pg-vista button{padding:7px 12px;border:1.5px solid #e2e7ee;background:#fff;color:#1f2a36;border-radius:20px;font-size:12.5px;cursor:pointer;font-family:'Arimo';font-weight:bold;min-height:36px}
.pg-vista button.on{border-color:var(--artal-blue);background:var(--artal-light);color:var(--artal-blue)}
.pg-vista .sp{flex:1}
.pg-vista label{font-size:12.5px;color:#6b7684;display:flex;gap:6px;align-items:center}
.pg-leyenda{display:flex;gap:14px;flex-wrap:wrap;font-size:12px;color:#6b7684;align-items:center;padding:0 4px}
.pg-leyenda i{display:inline-block;width:12px;height:12px;border-radius:3px;margin-right:5px;vertical-align:-1px}
.pg-dia{display:flex;flex-direction:column;gap:8px}
.pg-dia-h{display:flex;align-items:baseline;gap:10px;margin-top:8px;padding-bottom:4px;border-bottom:2px solid #e2e7ee;flex-wrap:wrap}
.pg-dia-h b{font-size:13px;color:var(--artal-blue);text-transform:uppercase;letter-spacing:.5px}
.pg-dia-h.hoy b::after{content:"HOY";background:var(--artal-yellow);color:#1C4E7A;font-size:10px;padding:2px 7px;border-radius:10px;margin-left:8px}
.pg-dia-h span{font-size:12px;color:#6b7684}
.pg-dia-h .fer{font-size:11px;color:#9b59b6;font-weight:bold}
.pg-vacio{background:#fff;border:1px dashed #d6dde6;border-radius:var(--radius);padding:12px 14px;color:#6b7684;font-size:13px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
.pg-vacio a{color:var(--artal-blue);font-weight:bold;text-decoration:none;font-size:12.5px}
.pg-ob{background:#fff;border-radius:var(--radius);box-shadow:var(--shadow);padding:12px 14px;border-left:6px solid var(--artal-blue);display:flex;flex-direction:column;gap:6px}
.pg-ob.proc{border-left-color:#2ecc71}.pg-ob.alerta{border-left-color:#e74c3c}.pg-ob.done{border-left-color:#9fb6a8;background:#f6f9f7;box-shadow:none;opacity:.92}
.pg-vacio.pasado{background:transparent;border-style:dotted;color:#8a95a3}
/* Vista por día compacta (Dylan 2026-12-25, maqueta validada): resumen una vez arriba, los días vacíos en UNA tira, tarjetas solo donde hay obra. */
.pg-resumen{background:#fff4d6;border:1.5px solid #f6b93b;border-radius:var(--radius);padding:10px 14px;font-size:14px;color:#1b2730}
.pg-resumen a{color:var(--artal-blue);font-weight:bold;text-decoration:none}
.pg-tira{background:#fff;border-radius:var(--radius);box-shadow:var(--shadow);padding:10px 14px;display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center;font-size:13.5px;color:#6b7684}
.pg-tira .d{color:var(--artal-blue);font-weight:bold;text-transform:uppercase;font-size:12.5px;letter-spacing:.4px;white-space:nowrap}
.pg-tira .d small{color:#6b7684;font-weight:normal;text-transform:none;letter-spacing:0;margin-left:4px}
.pg-tira .d.hoy small{background:var(--artal-yellow);color:#1C4E7A;font-size:10px;padding:2px 7px;border-radius:10px;font-weight:bold}
.pg-tira .fer{color:#9b59b6;font-weight:bold}.pg-tira.nuevo{animation:pgSlide .35s ease-out}.pg-tira .d.buscado::before{content:"🔎 "}
.pg-parte{font-size:12.5px;color:#1f2a36;background:#fbf7ea;border-radius:8px;padding:5px 8px;line-height:1.4}.pg-parte .est{font-weight:bold;color:#7a5a00}
.pg-ob.parte{border-left-color:#d9b03a;background:#fffdf5;box-shadow:none}
.pg-ob .top{display:flex;gap:8px;align-items:flex-start;flex-wrap:wrap}
.pg-ob .hora{font-weight:bold;color:var(--artal-blue);min-width:56px;font-size:14px}
.pg-ob .hora.sin{color:#6b7684;font-weight:normal;font-size:12px}
.pg-ob .tit{flex:1;min-width:0}
.pg-ob .tit b{font-size:15px;color:#1f2a36;display:block}
.pg-ob .tit small{color:#6b7684;font-size:12px}
.pg-chip{display:inline-block;font-size:10.5px;font-weight:bold;padding:2px 8px;border-radius:10px;background:var(--artal-light);color:var(--artal-blue);text-transform:uppercase;letter-spacing:.3px;white-space:nowrap}
.pg-chip.proc{background:#eafaf1;color:#1e8449}.pg-chip.done{background:#e6efe9;color:#4e6b5a}.pg-chip.pausa{background:#eef0f3;color:#5b6a78}
.pg-chip.post{background:#f3e8fb;color:#7d3c98}.pg-chip.rep{background:#fff3e6;color:#b9600f}.pg-chip.med{background:#e8f6f3;color:#117a65}
.pg-eq{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.pg-eq .lbl{font-size:12px;color:#6b7684}
.pg-p{display:inline-flex;align-items:center;gap:5px;font-size:12.5px;font-weight:bold;padding:3px 9px 3px 4px;border-radius:14px;background:var(--artal-light);color:var(--artal-blue)}
.pg-p i{width:20px;height:20px;border-radius:50%;display:grid;place-items:center;font-style:normal;font-size:10px;color:#fff}
.pg-p.add{background:transparent;border:1.5px dashed var(--artal-blue);color:var(--artal-blue);padding:3px 9px;cursor:pointer;font-family:'Arimo';min-height:30px}
.pg-p.falta{background:#fdecea;color:#e74c3c;border:1.5px solid #e74c3c;padding:3px 9px}
.pg-mis{font-size:12.5px;color:#1f2a36;display:flex;flex-direction:column;gap:2px}
.pg-mis div::before{content:"🎯 ";font-size:11px}
.pg-mat{font-size:12.5px;display:flex;gap:6px;flex-wrap:wrap;align-items:center;color:#1f2a36}
.pg-mat .ok{color:#1e8449;font-weight:bold}.pg-mat .fab{color:#e67e22;font-weight:bold}.pg-mat .ext{color:#9b59b6;font-weight:bold}.pg-mat .mut{color:#6b7684}
.pg-aviso{font-size:12.5px;background:#fdecea;color:#e74c3c;border-radius:8px;padding:6px 10px;font-weight:bold}
.pg-aviso.warn{background:#fff3e6;color:#b9600f}
.pg-acc{display:flex;gap:6px;flex-wrap:wrap;margin-top:2px}
.pg-acc button,.pg-acc a{padding:8px 10px;border:1.5px solid var(--artal-blue);background:transparent;color:var(--artal-blue);border-radius:8px;font-weight:bold;font-size:12px;cursor:pointer;font-family:'Arimo';text-decoration:none;min-height:36px;display:inline-flex;align-items:center;gap:4px}
.pg-acc button.pri{background:var(--artal-yellow);border-color:var(--artal-yellow);color:#1C4E7A}
.pg-inl{background:var(--artal-light);border-radius:10px;padding:10px 12px;display:flex;flex-direction:column;gap:8px}
.pg-inl .row{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.pg-inl .row>span{font-size:12.5px;color:#6b7684;min-width:70px}
.pg-inl input{font-family:'Arimo';font-size:14px;padding:7px 8px;border:1px solid #d6dde6;border-radius:8px;background:#fff;color:#1f2a36;min-height:40px}
.pg-inl .chips{display:flex;gap:6px;flex-wrap:wrap}
.pg-inl .chips button{padding:6px 10px;border-radius:14px;border:1.5px solid #d6dde6;background:#fff;color:#1f2a36;font-family:'Arimo';font-size:12.5px;cursor:pointer;min-height:34px}
.pg-inl .chips button.on{border-color:var(--artal-blue);background:var(--artal-blue);color:#fff}
.pg-inl .fin{display:flex;gap:6px;justify-content:flex-end;flex-wrap:wrap}
.pg-inl .fin button{padding:8px 14px;border-radius:8px;border:none;font-family:'Arimo';font-weight:bold;cursor:pointer;min-height:38px}
.pg-inl .fin .g{background:var(--artal-yellow);color:#1C4E7A}.pg-inl .fin .c{background:transparent;color:#6b7684}
.pg-grid{background:#fff;border-radius:var(--radius);box-shadow:var(--shadow);padding:10px;overflow-x:auto}
.pg-grid table{border-collapse:separate;border-spacing:4px;width:100%;min-width:640px}
.pg-grid th{font-size:11px;color:#6b7684;text-transform:uppercase;letter-spacing:.5px;padding:4px;text-align:center;font-weight:bold}
.pg-grid th.hoy{color:var(--artal-blue)}
.pg-grid td{vertical-align:top;background:#f3f5f8;border-radius:8px;padding:6px;min-width:90px;height:60px;transition:background .1s}
.pg-grid td.drop{background:#fff3c4;outline:2px dashed var(--artal-yellow)}
.pg-grid td.per{background:transparent;min-width:84px;font-weight:bold;color:var(--artal-blue);font-size:13px;white-space:nowrap;padding-top:10px}
.pg-grid td.per small{display:block;color:#6b7684;font-weight:normal;font-size:11px}
.pg-grid td.per.sin{color:#e74c3c}
.pg-cel{font-size:11.5px;line-height:1.25;border-radius:6px;padding:4px 6px;margin-bottom:4px;background:var(--artal-light);color:#1f2a36;border-left:3px solid var(--artal-blue);cursor:grab;user-select:none;-webkit-user-select:none;touch-action:none}
.pg-cel.proc{border-left-color:#2ecc71}.pg-cel.post{border-left-color:#9b59b6}.pg-cel.rep{border-left-color:#e67e22}.pg-cel.med{border-left-color:#117a65}
.pg-cel.x3{background:#fff3e6;border-left-color:#e67e22}
.pg-cel.sin{background:#fdecea;border-left-color:#e74c3c}.pg-cel.done{background:#f1f5f2;border-left-color:#9fb6a8;color:#5b6a78;cursor:pointer}.pg-cel.parte{background:#fbf7ea;border-left-color:#d9b03a;color:#5b4a1a;cursor:pointer}
.pg-cel b{display:block;color:var(--artal-blue);font-size:11px}
.pg-cel.libre{background:transparent;border:1px dashed #d6dde6;color:#6b7684;text-align:center;cursor:default;touch-action:auto}
.pg-cel.arrastrando{opacity:.4}
.pg-ghost{position:fixed;z-index:9999;pointer-events:none;background:#fff;border:1.5px solid var(--artal-blue);border-radius:8px;padding:6px 10px;font-size:12px;font-weight:bold;color:var(--artal-blue);box-shadow:0 6px 20px rgba(0,0,0,.2);transform:translate(-50%,-120%)}
.pg-grid .pie{font-size:11.5px;color:#6b7684;padding:6px 4px 0;display:flex;gap:12px;flex-wrap:wrap}
.pg-grid .pie i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:4px;vertical-align:-1px}
details.pg-sec{display:flex;flex-direction:column;gap:8px}
details.pg-sec>summary{list-style:none;cursor:pointer;background:#fff;border-radius:var(--radius);box-shadow:var(--shadow);padding:12px 14px;font-weight:bold;color:var(--artal-blue);display:flex;justify-content:space-between;align-items:center;gap:8px}
details.pg-sec>summary::-webkit-details-marker{display:none}
details.pg-sec>summary small{color:#6b7684;font-weight:normal;font-size:12px}
details.pg-sec>summary .ar{color:#6b7684;transition:transform .15s}
details.pg-sec[open]>summary .ar{transform:rotate(90deg)}
.pg-sf{background:#fff;border-radius:10px;box-shadow:var(--shadow);padding:10px 14px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;border-left:4px solid #d6dde6}
.pg-sf.pausa{border-left-color:#8a93a0}.pg-sf.listo{border-left-color:#2ecc71}.pg-sf.atras{border-left-color:#e74c3c;background:#fff7f6}
.pg-sf .t{flex:1;min-width:180px}
.pg-sf .t b{display:block;font-size:14px;color:#1f2a36}
.pg-sf .t small{color:#6b7684;font-size:12px}
.pg-sf .pg-acc{margin:0}
.pg-sf .pg-inl{flex-basis:100%}
@media (max-width:520px){.pg-kpis{grid-template-columns:repeat(2,1fr)}.pg-ob .hora{min-width:0}}
`;

export function montarPrograma({ db, usuario, cont, getOrders, esc }) {
    if (!cont) return;
    if (!document.getElementById('pg-css')) { const st = document.createElement('style'); st.id = 'pg-css'; st.textContent = CSS; document.head.appendChild(st); }
    const E = esc || ((s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));

    // ---------- estado ----------
    let jobs = [], equipo = [], feriados = new Map();
    let vista = (() => { try { return localStorage.getItem('artal_prog_vista') || 'dia'; } catch (_) { return 'dia'; } })();
    let conMisiones = true;
    let semanaIni = lunesDe(new Date());
    /* Vista por día «deslizante» (Dylan 2026-12-19: «a medida que pasen los días vaya apareciendo el día actual arriba; los días
       anteriores quedan en un botón que al dar clic sube al día anterior, y otra vez sube otro; búsqueda por fecha»): se muestran HOY y los
       6 días siguientes; `diasAtras` = cuántos días anteriores se han desplegado; `fechaBuscada` = un día concreto pedido con el buscador. */
    let diasAtras = 0, fechaBuscada = null, buscadorAbierto = false, reciénRevelado = '';
    const hoy0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
    /* Días que pinta la vista por día: la fecha buscada (si está fuera), los anteriores desplegados, hoy y 6 días más. Sin domingos salvo
       que sea hoy, la fecha buscada o un día desplegado a propósito. */
    function diasVista() {
        const h = hoy0(), out = [];
        for (let i = diasAtras; i >= 1; i--) out.push(addD(h, -i));
        for (let i = 0; i <= 6; i++) { const d = addD(h, i); if (d.getDay() === 0 && i > 0) continue; out.push(d); }
        if (fechaBuscada && !out.some(d => ymd(d) === ymd(fechaBuscada))) out.push(new Date(fechaBuscada));
        return out.sort((a, b) => a - b);
    }
    /* Rango de datos que hay que tener cargado: la semana de la cuadrícula ∪ los días de la vista por día. */
    function rangoDatos() {
        const ds = diasVista(); let a = new Date(semanaIni), b = addD(semanaIni, 7);
        if (ds[0] < a) a = new Date(ds[0]); const u = addD(ds[ds.length - 1], 1); if (u > b) b = u;
        return [a, b];
    }
    let rangoA = null, rangoB = null;
    const abiertos = {};   // id → 'mover' | 'asignar' | 'agendar' (panel en línea abierto)
    const sel = {};        // id → Set de correos marcados en el panel de equipo
    let drag = null;

    // ---------- helpers de fecha ----------
    function lunesDe(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); const dow = (x.getDay() + 6) % 7; x.setDate(x.getDate() - dow); return x; }
    const addD = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
    const pad = (n) => String(n).padStart(2, '0');
    const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const fechaDe = (j) => { const v = j && j.fecha; if (!v) return null; if (v.toDate) return v.toDate(); if (v instanceof Date) return v; const d = new Date(v); return isNaN(d) ? null : d; };
    const sinHora = (d) => d.getHours() === 0 && d.getMinutes() === 0;
    const horaTxt = (d) => sinHora(d) ? '' : d.toLocaleTimeString('es-DO', { hour: 'numeric', minute: '2-digit' }).replace(/\s?([ap])\.?\s?m\.?/i, ' $1m').toLowerCase();
    const fechaLarga = (d) => `${DIAS_L[d.getDay()]} ${d.getDate()} de ${['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][d.getMonth()]}`;
    const hoyYmd = ymd(new Date());
    function nSemana(d) { const x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const dn = x.getUTCDay() || 7; x.setUTCDate(x.getUTCDate() + 4 - dn); const y0 = new Date(Date.UTC(x.getUTCFullYear(), 0, 1)); return Math.ceil(((x - y0) / 86400000 + 1) / 7); }
    const dtLocal = (d) => `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const sigLaborable = () => { const d = new Date(); d.setDate(d.getDate() + 1); while (d.getDay() === 0 || feriados.has(ymd(d))) d.setDate(d.getDate() + 1); d.setHours(8, 0, 0, 0); return d; };

    // ---------- helpers de trabajo ----------
    const ordenesDe = (j) => [...new Set([j.orderId, ...(Array.isArray(j.orderIds) ? j.orderIds : [])].filter(Boolean))];
    const tipoDe = (j) => j.tipoTrabajo || (ordenesDe(j).length ? 'instalacion' : '');
    const asignadosDe = (j) => Array.isArray(j.asignados) && j.asignados.length ? j.asignados.filter(a => a && a.email) : (j.instaladorEmail ? [{ email: j.instaladorEmail, nombre: j.instaladorNombre || '' }] : []);
    const misionesPend = (j) => (Array.isArray(j.misiones) ? j.misiones : []).filter(m => m && m.estado !== 'terminada');
    const lugar = (j) => [j.cliente, j.obra].filter(Boolean).join(' — ') || 'Sin nombre';
    const abierto = (j) => ['pendiente', 'en_proceso', 'sin_fecha'].includes(j.estado || 'pendiente');
    const persona = (email) => equipo.find(u => u.email === String(email || '').toLowerCase());
    const nombreCorto = (a) => { const u = persona(a.email); const n = (u && u.nombre) || a.nombre || a.email || ''; return n.split(' ')[0]; };
    const colorDe = (email) => { const i = equipo.findIndex(u => u.email === String(email || '').toLowerCase()); return COLORES[(i < 0 ? 6 : i) % COLORES.length]; };
    const chipPersona = (a) => `<span class="pg-p" title="${E(a.email)}"><i style="background:${colorDe(a.email)}">${E(nombreCorto(a).slice(0, 1).toUpperCase())}</i>${E(nombreCorto(a))}</span>`;
    const enRango = (j) => { const f = fechaDe(j); return f && rangoA && f >= rangoA && f < rangoB && !(j.enPausa === true && f < new Date(hoyYmd + 'T00:00')); };
    const enSemana = enRango;
    const sinFecha = (j) => { const f = fechaDe(j); return !f || j.enPausa === true; };   /* porAgendar siempre va con fecha null; con fecha, la obra está en su día (no dos veces) */
    /* Atrasada: abierta, con fecha anterior a ESTA semana y sin estar en pausa. Antes no salía en ningún sitio del programa (ni en los
       días de la semana ni en «sin fecha»): la oficina no la veía hasta buscarla en Instalación. */
    const atrasada = (j) => { const f = fechaDe(j); return !!f && f < hoy0() && j.enPausa !== true && ['pendiente', 'en_proceso'].includes(j.estado || 'pendiente'); };   /* antes de HOY, como «Atrasados» de Instalación */

    function materialDe(j) {
        const orders = getOrders ? getOrders() : [];
        return ordenesDe(j).map(id => {
            const x = orders.find(o => o.id === id); const o = x && x.data;
            if (!o) return { cls: 'ok', txt: '✓ pedido cerrado' };
            if (o.directoInstalacion === true) return { cls: 'ok', txt: '✓ directo a instalación (sin material de fábrica)' };
            if (o.docType === 'COMPRA_DIRECTA') return o.entregado === true ? { cls: 'ok', txt: '✓ compra directa en la obra' } : { cls: 'ext', txt: 'compra directa pendiente' + (o.proveedor ? ' · ' + o.proveedor : '') };
            if (entregaCompleta(o)) return { cls: 'ok', txt: '✓ en la obra' };
            if (o.entregado === true) { const e = estadoEntrega(o); return e.clave === 'completa' ? { cls: 'ok', txt: '✓ en la obra' } : { cls: 'fab', txt: '⚠ ' + (e.txt || 'entregado en parte') }; }
            const fabs = fabsDe(o); const contratista = fabs.find(f => fabMeta(o, f).instala);
            const partes = [];
            if (o.enRuta === true) partes.push({ cls: 'fab', txt: '🚚 en ruta' });
            else if (o.status === 'listo_para_cargar') partes.push({ cls: 'fab', txt: 'listo para cargar · lo recoge Transportes' });
            else if (o.status === 'parcialmente_listo') partes.push({ cls: 'fab', txt: 'parcialmente listo' });
            else if (['pendiente_fabrica', 'en_fabrica'].includes(o.status)) { const s = o.fechaSalidaEstimada || Object.values(o.fabSalida || {}).filter(Boolean).sort()[0] || ''; partes.push({ cls: 'fab', txt: '⏳ en fábrica' + (s ? ' · salida estimada ' + s.slice(8, 10) + '/' + s.slice(5, 7) : '') + (o.destino === 'interno' ? ' (interna)' : fabs.includes('alucufel') ? ' (ALUCUFEL)' : '') }); }
            else partes.push({ cls: 'mut', txt: etiquetaPedidoCorta(o) });
            if (contratista) partes.push({ cls: 'ext', txt: 'lo trae e instala ' + fabMeta(o, contratista).nombre.split(' (')[0] + ' (' + itemsDeFab(o, contratista).length + ' ítem' + (itemsDeFab(o, contratista).length === 1 ? '' : 's') + ')' });
            return partes.length === 1 ? partes[0] : { cls: 'fab', txt: partes.map(p => p.txt).join(' · ') };
        });
    }
    function etiquetaPedidoCorta(o) { return ({ solicitada: 'cotización solicitada', costeada: 'cotización costeada', enviada_cliente: 'cotización enviada al cliente', parcialmente_instalado: 'parcialmente instalado' })[o.status] || (o.status || '').replace(/_/g, ' '); }
    const salidaDe = (o) => o.fechaSalidaEstimada || Object.values(o.fabSalida || {}).filter(Boolean).sort()[0] || '';
    const matSaleElMismoDia = (j, f) => ordenesDe(j).some(id => { const x = (getOrders ? getOrders() : []).find(o => o.id === id); const o = x && x.data; return o && !o.entregado && ['pendiente_fabrica', 'en_fabrica'].includes(o.status) && salidaDe(o) && salidaDe(o) >= ymd(f); });

    // ---------- datos ----------
    /* Las obras TERMINADAS de la semana que se mira (Dylan 2026-12-15, captura: «cuando un día ya pasó marca todo el equipo como
       libre»): antes solo se bajaban las abiertas, así que al terminar una obra desaparecía del día y el día quedaba «vacío». Se
       suscribe por semana a `validadoFecha` dentro del rango (misma consulta de un solo campo que Instalación) y se pintan como
       terminadas, sin acciones. */
    let cerradosV = [], cerradosF = [], cerrados = [], partes = [], unsubs = [];
    const esTerm = (j) => j.estado === 'completado' || j.estado === 'parcialmente_instalado';
    const unirCerrados = () => { const m = new Map(); cerradosV.concat(cerradosF).forEach(j => m.set(j.id, j)); cerrados = [...m.values()]; render(); };
    function suscribirSemana() {
        const [a, b] = rangoDatos();
        if (rangoA && ymd(a) === ymd(rangoA) && ymd(b) === ymd(rangoB)) return;   /* mismo rango: nada que renovar */
        rangoA = a; rangoB = b;
        unsubs.forEach(u => { try { u(); } catch (e) { /* nada */ } }); unsubs = [];
        const col = collection(db, 'instalaciones');
        /* (1) validadas esta semana (aunque estuvieran agendadas antes) y (2) agendadas esta semana aunque se validaran después:
           las dos consultas son de un solo campo (sin índice compuesto). */
        unsubs.push(onSnapshot(query(col, where('validadoFecha', '>=', a), where('validadoFecha', '<', b)), (s) => { cerradosV = s.docs.map(d => ({ id: d.id, ...d.data() })).filter(esTerm); unirCerrados(); }, () => { cerradosV = []; }));
        unsubs.push(onSnapshot(query(col, where('fecha', '>=', a), where('fecha', '<', b)), (s) => { cerradosF = s.docs.map(d => ({ id: d.id, ...d.data() })).filter(esTerm); unirCerrados(); }, () => { cerradosF = []; }));
        /* (3) PARTES DIARIOS de la semana (Dylan 2026-12-15: «todas las informaciones combinadas»): lo que de verdad hizo el equipo
           cada día — quién estuvo en qué obra y cuántas horas, y cómo la dejó (terminada / pausada / no fueron, con su nota). Sin esto
           una obra pausada desde Mi día (fecha null) desaparecía del día en que se trabajó. `fecha` es texto AAAA-MM-DD. */
        unsubs.push(onSnapshot(query(collection(db, 'partesDiarios'), where('fecha', '>=', ymd(a)), where('fecha', '<', ymd(b))), (s) => { partes = s.docs.map(d => ({ id: d.id, ...d.data() })); render(); }, () => { partes = []; }));
    }
    suscribirSemana();
    /* Lo que el parte registró un día: una entrada por obra con las personas y sus horas y, si el encargado la cerró en Mi día, el
       estado (terminada / pausa / nofui) y la nota. Los borradores también cuentan (son horas reales), marcados. */
    function parteDelDia(k) {
        const obras = new Map();
        const ent = (key, label) => { if (!obras.has(key)) obras.set(key, { key, label: label || key, personas: [], items: [], encargados: new Set(), borrador: false }); return obras.get(key); };
        partes.filter(p => p.fecha === k).forEach(p => {
            const encU = persona(p.encargadoEmail); const enc = encU ? (encU.nombre || '').split(' ')[0] : String(p.encargadoEmail || '').split('@')[0];
            (Array.isArray(p.lineas) ? p.lineas : []).forEach(l => {
                if (!l || l.tipo !== 'obra' || !l.obraKey || !(Number(l.horas) > 0)) return;
                const e = ent(l.obraKey, l.obraLabel); e.personas.push({ nombre: String(l.nombre || '').split(' ')[0], horas: Number(l.horas) }); e.encargados.add(enc); if (p.borrador) e.borrador = true;
            });
            const items = p.resumen && Array.isArray(p.resumen.items) ? p.resumen.items : [];
            items.filter(it => it && it.estadoObra && /^inst:/.test(it.ref || '')).forEach(it => {
                const key = [...obras.keys()].find(kk => normTxt(obras.get(kk).label) === normTxt(it.label)) || normTxt(it.label).replace(' — ', '|');
                const e = ent(key, it.label); e.items.push({ id: String(it.ref).slice(5), estado: it.estadoObra, nota: it.nota || '', motivo: it.motivo || '', por: p.resumen.por || enc });
            });
        });
        return [...obras.values()];
    }
    const parteCasa = (e, j) => e.items.some(it => it.id === j.id) || (() => { const [c, o] = e.key.split('|'); return c && mismaObra(j.cliente, j.obra, c, o || ''); })();
    const MOTIVO_TXT = { material: 'faltó material', cliente: 'por el cliente', otra_obra: 'estaban en otra obra', lluvia: 'lluvia', personal: 'motivo personal', oficina: 'por la oficina', transporte: 'transporte', otro: 'otro motivo' };
    const estadoParteTxt = (it) => ({ terminada: '✅ terminada', pausa: '⏸ pausada', nofui: '❌ no fueron' + (it.motivo ? ' (' + (MOTIVO_TXT[it.motivo] || it.motivo) + ')' : '') })[it.estado] || it.estado;
    function parteLineaHTML(entradas) {
        if (!entradas.length) return '';
        const pers = []; entradas.forEach(e => e.personas.forEach(x => pers.push(`${E(x.nombre)} ${x.horas} h`)));
        const its = entradas.flatMap(e => e.items);
        const borr = entradas.some(e => e.borrador);
        return `<div class="pg-parte">📋 <b>Parte${borr ? ' (borrador)' : ''}:</b> ${pers.length ? pers.join(' · ') : 'sin horas cargadas'}${its.length ? ' · ' + its.map(it => `<span class="est">${E(estadoParteTxt(it))}</span>${it.nota ? ' — «' + E(it.nota) + '»' : ''}`).join(' · ') : ''}</div>`;
    }
    /* Obra que está en el parte del día pero no tenía tarjeta ese día (p. ej. pausada desde Mi día: su fecha quedó vacía). */
    function parteExtraHTML(e, k) {
        const j = jobs.find(x => e.items.some(it => it.id === x.id)) || jobs.find(x => parteCasa(e, x)) || cerrados.find(x => parteCasa(e, x));
        const f = j ? fechaDe(j) : null;
        let donde = '';
        if (j && esTerm(j)) donde = '✓ ya cerrada';
        else if (j && j.enPausa === true) donde = '⏸ en pausa, sin fecha · está abajo en «Abiertas sin fecha»';
        else if (j && f && ymd(f) > k) donde = '📅 agendada de nuevo para el ' + f.toLocaleDateString('es-DO', { day: 'numeric', month: 'short' });
        else if (j) donde = 'sigue abierta';
        return `<div class="pg-ob parte" ${j ? `id="pg-ob-x-${j.id}"` : ''}>
            <div class="top"><span class="hora sin">parte</span><div class="tit"><b>${E(e.label)}</b><small>Trabajaron según el parte${e.encargados.size ? ' de ' + E([...e.encargados].join(', ')) : ''} · sin tarjeta agendada ese día${donde ? ' · ' + donde : ''}</small></div></div>
            ${parteLineaHTML([e])}
            ${j ? `<div class="pg-acc">${j.enPausa === true ? '<a href="#pg-sinfecha" onclick="document.getElementById(\'pg-sinfecha\').open=true">Ver abajo ›</a>' : ''}<a href="instalacion.html?job=${encodeURIComponent(j.id)}">Abrir en Instalación ›</a></div>` : ''}
        </div>`;
    }
    const terminada = esTerm;
    const validadoDe = (j) => j.validadoFecha && j.validadoFecha.toDate ? j.validadoFecha.toDate() : (j.validadoFecha ? new Date(j.validadoFecha) : null);
    /* Día en que se pinta una obra: la abierta por su fecha; la terminada por su fecha si cae en la semana, si no por el día en que se validó. */
    const diaDe = (j) => { if (!terminada(j)) return fechaDe(j); const f = fechaDe(j); if (f && rangoA && f >= rangoA && f < rangoB) return f; return validadoDe(j) || f; };
    onSnapshot(query(collection(db, 'instalaciones'), where('estado', 'in', ['pendiente', 'en_proceso', 'sin_fecha'])), (s) => { jobs = s.docs.map(d => ({ id: d.id, ...d.data() })).filter(abierto); render(); }, (e) => { cont.innerHTML = `<p class="empty">No se pudieron leer los trabajos: ${E(e.message)}</p>`; });
    // Filas en el orden del parte diario: los encargados según `rrhhConfig/parteDiario.encargados` (Wilson › Miki › Roosevelt), luego el
    // resto de instaladores y al final los ayudantes.
    let equipoCrudo = [], encargados = [];
    const ordenarEquipo = () => {
        const rango = (u) => { const r = Array.isArray(u.rol) ? u.rol : [u.rol]; const i = encargados.indexOf(u.email); return i >= 0 ? i : (r.includes('instalador') ? 100 : 200); };
        equipo = equipoCrudo.slice().sort((a, b) => rango(a) - rango(b) || String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es'));
    };
    onSnapshot(collection(db, 'equipo'), (s) => {
        equipoCrudo = s.docs.map(d => ({ email: d.id.toLowerCase(), ...d.data() })).filter(u => u.activo !== false).filter(u => { const r = Array.isArray(u.rol) ? u.rol : [u.rol]; return r.includes('instalador') || r.includes('ayudante'); });
        ordenarEquipo(); render();
    }, () => {});
    onSnapshot(doc(db, 'rrhhConfig', 'parteDiario'), (d) => { const c = d.exists && d.exists() ? d.data() : null; encargados = ((c && c.encargados) || []).map(e => String(e.email || '').toLowerCase()).filter(Boolean); ordenarEquipo(); render(); }, () => {});
    onSnapshot(collection(db, 'rrhhFeriados'), (s) => { feriados = new Map(s.docs.map(d => [d.data().fecha, d.data().nombre || 'Feriado']).filter(x => x[0])); render(); }, () => {});

    // ---------- render ----------
    // `forzar` = repintado por una acción propia (Mover, Asignar, cambiar de vista…). Sin él (snapshots de Firestore) no se repinta
    // mientras la persona escribe en una casilla del programa (en Safari un botón no roba el foco: sin esta distinción, tras «Guardar»
    // la pantalla se quedaba sin refrescar porque la casilla de fecha seguía con el foco).
    function render(forzar) {
        if (!cont || cont.hidden) return;
        const ae = document.activeElement;
        if (!forzar && ae && cont.contains(ae) && /^(INPUT|SELECT|TEXTAREA)$/.test(ae.tagName) && !['checkbox', 'radio'].includes(ae.type)) return;
        const delaSemana = jobs.filter(enSemana).sort((a, b) => fechaDe(a) - fechaDe(b));
        const cerrSem = cerrados.filter(j => !jobs.some(x => x.id === j.id) && diaDe(j)).sort((a, b) => diaDe(a) - diaDe(b));
        const todas = delaSemana.concat(cerrSem).sort((a, b) => diaDe(a) - diaDe(b));   /* abiertas + terminadas: lo que se pinta por día y por persona */
        const hayDom = todas.some(j => diaDe(j).getDay() === 0 && diaDe(j) >= semanaIni && diaDe(j) < addD(semanaIni, 7));
        const diasSem = []; for (let i = 0; i < (hayDom ? 7 : 6); i++) diasSem.push(addD(semanaIni, i));
        const dias = vista === 'dia' ? diasVista() : diasSem;
        const diasSet = new Set(dias.map(ymd));
        /* Abajo va lo que no tiene fecha y lo ATRASADO que no se está mostrando en ningún día de arriba (en la vista por día, los días
           pasados no desplegados). */
        const sinF = jobs.filter(j => { const f = fechaDe(j); if (!f) return sinFecha(j); if (enRango(j) && diasSet.has(ymd(f))) return false; return sinFecha(j) || atrasada(j); });
        const enDias = delaSemana.filter(j => diasSet.has(ymd(fechaDe(j))));
        const fin = diasSem[diasSem.length - 1];
        const porDia = (d) => todas.filter(j => ymd(diaDe(j)) === ymd(d));
        const porPersonaDia = {}; todas.forEach(j => asignadosDe(j).forEach(a => { const k = a.email.toLowerCase() + '|' + ymd(diaDe(j)); (porPersonaDia[k] = porPersonaDia[k] || []).push(j); }));
        const orders = getOrders ? getOrders() : [];
        const sinEquipo = enDias.filter(j => !asignadosDe(j).length).length;
        const enFabrica = enDias.filter(j => materialDe(j).some(m => m.cls === 'fab')).length;
        const rangoTxt = `${semanaIni.getDate()} ${semanaIni.getMonth() !== fin.getMonth() ? MESES_C[semanaIni.getMonth()] + ' ' : ''}– ${fin.getDate()} ${MESES_C[fin.getMonth()]} ${fin.getFullYear()}`;

        const hoyD = hoy0(); const fechaLargaTxt = (d) => DIAS_L[d.getDay()] + ' ' + d.getDate() + ' de ' + ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][d.getMonth()];
        const cabDia = `<div class="pg-weeknav dia"><button type="button" onclick="pgAtras()" title="Muestra el día anterior encima de lo que ya se ve">‹ Días anteriores</button>
            <b>Hoy · ${fechaLargaTxt(hoyD)}<small>${enDias.length ? enDias.length + ' trabajo' + (enDias.length === 1 ? '' : 's') + ' en los días que se ven' : 'Nada agendado hasta el ' + DIAS_L[dias[dias.length - 1].getDay()].toLowerCase() + ' ' + dias[dias.length - 1].getDate()}${diasAtras ? ' · ' + diasAtras + ' día' + (diasAtras === 1 ? '' : 's') + ' anterior' + (diasAtras === 1 ? '' : 'es') + ' desplegado' + (diasAtras === 1 ? '' : 's') : ''}${(diasAtras || fechaBuscada) ? ' · <a href="#" onclick="pgHoy();return false">volver a hoy</a>' : ''}</small></b>
            <span class="pg-busca">${buscadorAbierto ? `<input type="date" id="pg-fecha-busca" value="${fechaBuscada ? ymd(fechaBuscada) : ''}" onchange="pgBuscar(this.value)"><button type="button" class="hoy" onclick="pgBuscarToggle()">✕</button>` : `<button type="button" class="hoy" onclick="pgBuscarToggle()">📅 Buscar fecha</button>`}</span></div>`;
        let h = vista === 'dia' ? cabDia : `
        <div class="pg-weeknav"><button type="button" onclick="pgSemana(-1)">‹ Anterior</button><b>Semana ${nSemana(semanaIni)} · ${rangoTxt}<small>${delaSemana.length} trabajo${delaSemana.length === 1 ? '' : 's'} agendado${delaSemana.length === 1 ? '' : 's'}${cerrSem.length ? ' · ' + cerrSem.length + ' terminado' + (cerrSem.length === 1 ? '' : 's') : ''}${ymd(semanaIni) !== ymd(lunesDe(new Date())) ? ' · <a href="#" onclick="pgSemana(0);return false" style="color:var(--artal-blue);font-weight:bold">volver a esta semana</a>' : ''}</small></b><button type="button" onclick="pgSemana(1)">Siguiente ›</button></div>
        <div class="pg-kpis"><div class="pg-kpi"><b>${enDias.length}</b><span>${vista === 'dia' ? 'trabajos en los días que se ven' : 'trabajos esta semana'}</span></div><div class="pg-kpi ${sinEquipo ? 'red' : ''}"><b>${sinEquipo}</b><span>sin equipo asignado</span></div><div class="pg-kpi ${enFabrica ? 'warn' : ''}"><b>${enFabrica}</b><span>con material aún en fábrica</span></div><div class="pg-kpi"><b>${sinF.length}</b><span>sin fecha o atrasadas</span></div></div>
        <div class="pg-vista"><span class="lbl">Ver:</span><button type="button" class="${vista === 'dia' ? 'on' : ''}" onclick="pgVista('dia')">Por día</button><button type="button" class="${vista === 'per' ? 'on' : ''}" onclick="pgVista('per')">Por persona</button><span class="sp"></span><label><input type="checkbox" ${conMisiones ? 'checked' : ''} onchange="pgMisiones(this.checked)"> Mostrar misiones</label></div>
        <div class="pg-leyenda"><span><i style="background:#1C4E7A"></i>Por empezar</span><span><i style="background:#2ecc71"></i>En proceso</span><span><i style="background:#e74c3c"></i>Falta algo (equipo / material)</span></div>`;

        if (vista === 'dia') {
            // Resumen UNA sola vez (antes cada día vacío repetía «Hay 17 obras abiertas sin fecha abajo · Agendar una»).
            const nAtras = sinF.filter(atrasada).length, nListo = sinF.filter(j => !atrasada(j) && materialDe(j).some(m => m.cls === 'ok')).length;
            if (sinF.length) h += `<div class="pg-resumen">📋 <b>${sinF.length} obra${sinF.length === 1 ? '' : 's'} abierta${sinF.length === 1 ? '' : 's'} sin fecha</b>${nAtras ? ' · ' + nAtras + ' atrasada' + (nAtras === 1 ? '' : 's') : ''}${nListo ? ' · ' + nListo + ' con el material listo para instalar' : ''} → <a href="#pg-sinfecha" onclick="document.getElementById('pg-sinfecha').open=true">agendar ↓</a></div>`;
            // Días vacíos consecutivos → una tira; día con obra (o con horas según el parte) → cabecera + tarjetas, como siempre.
            const bloques = []; let tira = null;
            dias.forEach(d => {
                const lista = porDia(d); const k = ymd(d); const fer = feriados.get(k);
                const parteDia = parteDelDia(k);
                const extrasParte = parteDia.filter(e => !lista.some(j => parteCasa(e, j)));
                const pasado = k < hoyYmd;
                if (!lista.length && !extrasParte.length) { if (!tira) { tira = { tipo: 'tira', dias: [] }; bloques.push(tira); } tira.dias.push({ d, k, fer, pasado }); return; }
                tira = null;
                const libres = equipo.filter(u => !lista.some(j => asignadosDe(j).some(a => a.email.toLowerCase() === u.email))).map(u => (u.nombre || u.email).split(' ')[0]);
                const nTerm = lista.filter(terminada).length;
                const nParte = extrasParte.length;
                /* Un día pasado describe lo que se hizo (no quién estaba «libre»); hoy y el futuro siguen diciendo quién queda libre. */
                const resumen = lista.length
                    ? `${lista.length} trabajo${lista.length === 1 ? '' : 's'}` + (pasado
                        ? (nTerm ? ` · ${nTerm === lista.length ? (lista.length === 1 ? 'terminado' : 'todos terminados') : nTerm + ' terminado' + (nTerm === 1 ? '' : 's')}` : '')
                        : (nTerm ? ` · ${nTerm} terminado${nTerm === 1 ? '' : 's'}` : '') + (libres.length === 0 ? ' · todo el equipo ocupado' : libres.length < equipo.length ? ' · libre' + (libres.length > 1 ? 's' : '') + ': ' + libres.join(', ') : ''))
                    : nParte + ' obra' + (nParte === 1 ? '' : 's') + ' según el parte';
                bloques.push({ tipo: 'dia', html: `<div class="pg-dia ${k === reciénRevelado ? 'nuevo' : ''} ${fechaBuscada && k === ymd(fechaBuscada) ? 'buscado' : ''}" id="pg-d-${k}"><div class="pg-dia-h ${k === hoyYmd ? 'hoy' : ''}"><b>${DIAS_L[d.getDay()]} ${d.getDate()}</b><span>${E(resumen)}</span>${fer ? `<span class="fer">🎉 ${E(fer)}</span>` : ''}</div>
                    ${lista.map(j => obraHTML(j, porPersonaDia, parteDia.filter(e => parteCasa(e, j)))).join('')}${extrasParte.map(e => parteExtraHTML(e, k)).join('')}</div>` });
            });
            h += bloques.map(bl => {
                if (bl.tipo === 'dia') return bl.html;
                const todosPasados = bl.dias.every(x => x.pasado);
                const ids = bl.dias.map(x => x.k);
                return `<div class="pg-tira ${ids.includes(reciénRevelado) ? 'nuevo' : ''}" id="pg-d-${ids[0]}" data-dias="${ids.join(' ')}">${bl.dias.map(x => `<span class="d ${x.k === hoyYmd ? 'hoy' : ''} ${fechaBuscada && x.k === ymd(fechaBuscada) ? 'buscado' : ''}">${DIAS[x.d.getDay()]} ${x.d.getDate()}${x.k === hoyYmd ? '<small>hoy</small>' : ''}</span>${x.fer ? `<span class="fer">🎉 ${E(x.fer)}</span>` : ''}`).join('')}<span>— ${todosPasados ? 'sin trabajos registrados' : 'sin trabajos agendados'}</span></div>`;
            }).join('');
        } else {
            h += gridHTML(dias, todas, porPersonaDia);
        }

        // abiertas sin fecha: material listo primero, pausadas al final
        const peso = (j) => atrasada(j) ? -1 : j.enPausa === true ? 2 : materialDe(j).some(m => m.cls === 'ok') ? 0 : 1;
        const sinOrd = sinF.slice().sort((a, b) => peso(a) - peso(b) || lugar(a).localeCompare(lugar(b), 'es'));
        h += `<details class="pg-sec" id="pg-sinfecha" open><summary><span>📋 Abiertas sin fecha o atrasadas <small>· ${sinOrd.length} obra${sinOrd.length === 1 ? '' : 's'}${sinOrd.filter(atrasada).length ? ' · ' + sinOrd.filter(atrasada).length + ' atrasada' + (sinOrd.filter(atrasada).length === 1 ? '' : 's') : ''} · la oficina decide cuándo</small></span><span class="ar">›</span></summary>
            ${sinOrd.length ? sinOrd.map(sinFechaHTML).join('') : '<div class="pg-vacio"><span>No hay obras abiertas sin fecha.</span></div>'}</details>`;
        cont.innerHTML = h;
        if (vista === 'per') activarArrastre();
        if (reciénRevelado) { const k = reciénRevelado; const el = document.getElementById('pg-d-' + k) || Array.from(cont.querySelectorAll('.pg-tira[data-dias]')).find(t => t.dataset.dias.split(' ').includes(k)); reciénRevelado = ''; if (el) setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30); }
    }

    function obraHTML(j, porPersonaDia, parteObra) {
        if (terminada(j)) return obraTerminadaHTML(j, parteObra);
        const f = fechaDe(j); const asg = asignadosDe(j); const t = tipoDe(j); const mis = misionesPend(j); const mat = materialDe(j);
        const estado = j.enPausa === true ? 'pausa' : (j.estado === 'en_proceso' ? 'proc' : 'pend');
        const diaPasado = ymd(f) < hoyYmd;
        const avisos = [];
        if (!asg.length) avisos.push(['', '⚠ Agendado sin equipo. Nadie lo verá en Mi día hasta que se asigne.']);
        if (matSaleElMismoDia(j, f)) avisos.push(['warn', '⚠ El material sale de fábrica ese día o después: Transportes tiene que recogerlo antes, o la fecha no se cumple.']);
        /* Solo cuando los horarios se PISAN (misma hora, o una de las dos sin hora: no se puede saber). Dos obras el mismo día
           a horas distintas es lo normal y no avisa (Dylan 2026-12-15). Las personas con el mismo choque van en un solo aviso. */
        if (diaPasado && estado !== 'pausa') avisos.push(['warn', j.estado === 'en_proceso'
            ? '⚠ Ese día ya pasó y la obra sigue en proceso sin nueva fecha: el encargado debe cerrarla (Terminada / Pausada) en Mi día, o la oficina reagendarla.'
            : '⚠ Ese día ya pasó y la obra sigue «por empezar»: nadie la marcó empezada ni cerrada. Reagendar o cerrar.']);
        const choques = new Map();
        asg.forEach(a => {
            const otros = (porPersonaDia[a.email.toLowerCase() + '|' + ymd(f)] || []).filter(x => x.id !== j.id);
            otros.forEach(x => {
                const fx = fechaDe(x); const mismaHora = !sinHora(f) && !sinHora(fx) && fx.getTime() === f.getTime();
                const sinSaber = sinHora(f) || sinHora(fx);
                if (!mismaHora && !sinSaber) return;
                const k = x.id + '|' + (mismaHora ? 'h' : 's');
                if (!choques.has(k)) choques.set(k, { x, mismaHora, nombres: [] });
                choques.get(k).nombres.push(nombreCorto(a));
            });
        });
        choques.forEach(({ x, mismaHora, nombres }) => {
            const quien = nombres.length > 1 ? nombres.slice(0, -1).join(', ') + ' y ' + nombres[nombres.length - 1] : nombres[0];
            avisos.push(['warn', mismaHora
                ? `⚠ ${E(quien)} también ${nombres.length > 1 ? 'están' : 'está'} en ${E(lugar(x))} a la misma hora (${horaTxt(f)}).`
                : `⚠ ${E(quien)} también ${nombres.length > 1 ? 'tienen' : 'tiene'} ${E(lugar(x))} ese día y ${sinHora(f) ? 'esta obra' : 'esa'} no tiene hora: pon la hora para ver si se pisan.`]);
        });
        const pry = idsProyectoObra(getOrders ? getOrders() : [], { cliente: j.cliente, obra: j.obra, ids: [j.orderId, j.pedidoReferenciaId, ...(Array.isArray(j.orderIds) ? j.orderIds : [])] });
        const ab = abiertos[j.id];
        return `<div class="pg-ob ${estado === 'proc' ? 'proc' : ''} ${!asg.length ? 'alerta' : ''}" id="pg-ob-${j.id}">
            <div class="top"><span class="hora ${sinHora(f) ? 'sin' : ''}">${horaTxt(f) || 'sin hora'}</span><div class="tit"><b>${E(lugar(j))}</b><small>${E(TIPOS[t] || 'Tipo sin definir')}${j.estado === 'en_proceso' && j.inicioReal && j.inicioReal.toDate ? ' · en proceso desde el ' + j.inicioReal.toDate().toLocaleDateString('es-DO', { day: 'numeric', month: 'short' }) : ''}${ordenesDe(j).length > 1 ? ' · ' + ordenesDe(j).length + ' pedidos' : ''}</small></div><span class="pg-chip ${estado}">${E(etiquetaTrabajo(j))}</span>${TIPO_CLASE[t] ? `<span class="pg-chip ${TIPO_CLASE[t]}">${E(TIPOS[t])}</span>` : ''}${pry.length ? pryChipHTML(pry, { ocultarSin: true }) : ''}</div>
            <div class="pg-eq"><span class="lbl">Equipo:</span>${asg.length ? asg.map(chipPersona).join('') : '<span class="pg-p falta">⚠ sin equipo asignado</span>'}<button type="button" class="pg-p add" onclick="pgAbrir('${j.id}','asignar')">${asg.length ? '+ persona' : '+ asignar'}</button></div>
            ${conMisiones && mis.length ? `<div class="pg-mis">${mis.map(m => `<div>${E(m.titulo)}</div>`).join('')}</div>` : ''}
            ${mat.length ? `<div class="pg-mat">📦 Material: ${mat.map(m => `<span class="${m.cls}">${E(m.txt)}</span>`).join('<span class="mut">·</span>')}</div>` : ''}
            ${parteLineaHTML(parteObra || [])}
            ${avisos.map(a => `<div class="pg-aviso ${a[0]}">${a[1]}</div>`).join('')}
            <div class="pg-acc">${!asg.length ? `<button type="button" class="pri" onclick="pgAbrir('${j.id}','asignar')">👷 Asignar equipo</button>` : ''}<button type="button" onclick="pgAbrir('${j.id}','mover')">📅 Mover</button><a href="instalacion.html?job=${encodeURIComponent(j.id)}">Abrir en Instalación ›</a></div>
            ${ab === 'mover' ? moverHTML(j) : ab === 'asignar' ? asignarHTML(j) : ''}
        </div>`;
    }
    /* Obra ya terminada en la semana: se muestra como registro (quién fue, cuándo se validó), sin Mover / Asignar. */
    function obraTerminadaHTML(j, parteObra) {
        const f = diaDe(j); const asg = asignadosDe(j); const t = tipoDe(j); const v = validadoDe(j);
        const pry = idsProyectoObra(getOrders ? getOrders() : [], { cliente: j.cliente, obra: j.obra, ids: [j.orderId, j.pedidoReferenciaId, ...(Array.isArray(j.orderIds) ? j.orderIds : [])] });
        const cuando = v ? v.toLocaleDateString('es-DO', { day: 'numeric', month: 'short' }) + (sinHora(v) ? '' : ' a las ' + horaTxt(v)) : '';
        return `<div class="pg-ob done" id="pg-ob-${j.id}">
            <div class="top"><span class="hora ${sinHora(f) ? 'sin' : ''}">${horaTxt(f) || 'sin hora'}</span><div class="tit"><b>${E(lugar(j))}</b><small>${E(TIPOS[t] || 'Tipo sin definir')}${cuando ? ' · ✓ validada' + (j.validadoPor ? ' por ' + E(String(j.validadoPor).split(' ')[0]) : '') + ' el ' + E(cuando) : ''}</small></div><span class="pg-chip done">✓ ${E(etiquetaTrabajo(j))}</span>${TIPO_CLASE[t] ? `<span class="pg-chip ${TIPO_CLASE[t]}">${E(TIPOS[t])}</span>` : ''}${pry.length ? pryChipHTML(pry, { ocultarSin: true }) : ''}</div>
            <div class="pg-eq"><span class="lbl">Equipo:</span>${asg.length ? asg.map(chipPersona).join('') : '<span class="pg-p">sin equipo registrado</span>'}</div>
            ${parteLineaHTML(parteObra || [])}
            <div class="pg-acc"><a href="instalacion.html?job=${encodeURIComponent(j.id)}">Abrir en Instalación ›</a></div>
        </div>`;
    }
    const moverHTML = (j) => `<div class="pg-inl"><div class="row"><span>Nuevo día</span><input type="datetime-local" id="pg-fecha-${j.id}" value="${dtLocal(fechaDe(j) || sigLaborable())}"></div><div class="fin"><button type="button" class="c" onclick="pgCerrar('${j.id}')">Cancelar</button><button type="button" class="g" onclick="pgMover('${j.id}')">Guardar</button></div></div>`;
    function chipsEquipo(j) {
        if (!sel[j.id]) sel[j.id] = new Set(asignadosDe(j).map(a => a.email.toLowerCase()));
        return `<div class="chips">${equipo.map(u => `<button type="button" class="${sel[j.id].has(u.email) ? 'on' : ''}" onclick="pgChip('${j.id}','${E(u.email)}',this)">${E((u.nombre || u.email).split(' ')[0])}</button>`).join('')}</div>`;
    }
    const asignarHTML = (j) => `<div class="pg-inl"><div class="row"><span>Equipo</span>${chipsEquipo(j)}</div><div class="fin"><button type="button" class="c" onclick="pgCerrar('${j.id}')">Cancelar</button><button type="button" class="g" onclick="pgAsignar('${j.id}')">Asignar</button></div></div>`;
    function sinFechaHTML(j) {
        const asg = asignadosDe(j); const mat = materialDe(j); const mis = misionesPend(j); const t = tipoDe(j);
        const atr = atrasada(j);
        const cls = atr ? 'atras' : j.enPausa === true ? 'pausa' : mat.some(m => m.cls === 'ok') ? 'listo' : '';
        const det = [TIPOS[t] || 'Tipo sin definir'];
        if (atr) det.push('⚠ ATRASADA: agendada el ' + fechaDe(j).toLocaleDateString('es-DO', { day: 'numeric', month: 'short' }) + (j.estado === 'en_proceso' ? ', en proceso y sin fecha de regreso' : ' y no se cerró'));
        if (j.enPausa === true) det.push('⏸ En pausa' + (j.pausadoDesde && j.pausadoDesde.toDate ? ' desde el ' + j.pausadoDesde.toDate().toLocaleDateString('es-DO', { day: 'numeric', month: 'short' }) : ''));
        else if (j.porAgendar === true) det.push('📅 por agendar · el equipo no fue' + (j.noFuimos && j.noFuimos.motivoTxt ? ': ' + j.noFuimos.motivoTxt : ''));
        /* Lo que marcó el encargado en Mi día (parteCierre, lo escribe aplicarObras): un solo dato, el mismo que ve Instalación. */
        if (j.parteCierre && j.parteCierre.estado) { const p = j.parteCierre; det.push('📋 ' + (p.por ? String(p.por).split(' ')[0] + ' ' : '') + (p.fecha ? 'el ' + p.fecha.slice(8, 10) + '/' + p.fecha.slice(5, 7) : '') + ': ' + (p.estado === 'terminada' ? 'terminada' : p.estado === 'pausa' ? 'pausada' : 'no fueron') + (p.nota ? ' — «' + p.nota + '»' : '')); }
        mat.forEach(m => det.push(m.txt));
        if (conMisiones && mis.length) det.push(mis.length + ' misión' + (mis.length > 1 ? 'es' : '') + ': ' + mis.map(m => m.titulo).join(' · '));
        det.push(asg.length ? asg.map(nombreCorto).join(', ') : '<span style="color:#e74c3c;font-weight:bold">sin equipo</span>');
        const ab = abiertos[j.id] === 'agendar';
        return `<div class="pg-sf ${cls}" id="pg-ob-${j.id}"><div class="t"><b>${E(lugar(j))}</b><small>${det.map((x, i) => i === det.length - 1 ? x : E(x)).join(' · ')}</small></div>
            <div class="pg-acc"><button type="button" class="${cls === 'listo' || cls === 'atras' ? 'pri' : ''}" onclick="pgAbrir('${j.id}','agendar')">📅 ${atr ? 'Reagendar' : 'Agendar' + (j.enPausa === true ? ' regreso' : '')}</button><a href="instalacion.html?job=${encodeURIComponent(j.id)}">Abrir ›</a></div>
            ${ab ? `<div class="pg-inl"><div class="row"><span>Día</span><input type="datetime-local" id="pg-fecha-${j.id}" value="${dtLocal(sigLaborable())}"></div><div class="row"><span>Equipo</span>${chipsEquipo(j)}</div><div class="fin"><button type="button" class="c" onclick="pgCerrar('${j.id}')">Cancelar</button><button type="button" class="g" onclick="pgAgendar('${j.id}')">Agendar</button></div></div>` : ''}
        </div>`;
    }

    function gridHTML(dias, lista, porPersonaDia) {
        const celda = (j, per) => {
            const t = tipoDe(j); const f = diaDe(j); const k = per ? per + '|' + ymd(f) : '';
            const x3 = per && (porPersonaDia[k] || []).length >= 3;
            const fin = terminada(j);
            const cls = ['pg-cel', fin ? 'done' : (j.estado === 'en_proceso' ? 'proc' : ''), TIPO_CLASE[t] || '', x3 ? 'x3' : '', per ? '' : 'sin'].join(' ');
            const sub = (j.obra && j.cliente) ? j.obra : (misionesPend(j)[0] || {}).titulo || TIPOS[t] || '';
            return `<div class="${cls}" data-id="${j.id}" data-per="${E(per || '')}" data-dia="${ymd(f)}" ${fin ? 'data-done="1"' : ''} title="${E(lugar(j))}${fin ? ' · terminada' : ' · arrastra a otro día o persona'}">${fin ? '✓ ' : ''}<b>${horaTxt(f) ? horaTxt(f) + ' ' : ''}${E((j.cliente || j.obra || 'Sin nombre').slice(0, 26))}</b>${E(String(sub).slice(0, 34))}</div>`;
        };
        /* Horas del parte de una persona en una obra que ese día no tenía tarjeta suya (las líneas del parte llevan nombre, no correo → por primer nombre). */
        const parteCel = (u, d) => {
            const k = ymd(d); const n1 = normTxt((u.nombre || u.email).split(' ')[0]);
            return parteDelDia(k).filter(e => !lista.some(j => ymd(diaDe(j)) === k && parteCasa(e, j) && asignadosDe(j).some(a => a.email.toLowerCase() === u.email)))
                .map(e => ({ e, p: e.personas.find(x => normTxt(x.nombre) === n1) })).filter(x => x.p)
                .map(({ e, p }) => { const j = jobs.find(x => e.items.some(it => it.id === x.id)) || jobs.find(x => parteCasa(e, x)) || cerrados.find(x => parteCasa(e, x)); return `<div class="pg-cel parte" title="Según el parte: ${E(e.label)} · ${p.horas} h${e.borrador ? ' (borrador)' : ''}" ${j ? `onclick="location.href='instalacion.html?job=${encodeURIComponent(j.id)}'"` : ''}><b>📋 ${p.horas} h ${E(String(e.label.split(' — ')[0]).slice(0, 22))}</b>${E(String(e.label.split(' — ')[1] || '').slice(0, 34))}</div>`; }).join('');
        };
        const filas = equipo.map(u => {
            const r = Array.isArray(u.rol) ? u.rol : [u.rol];
            return `<tr><td class="per">${E((u.nombre || u.email).split(' ')[0])}<small>${E(r.filter(x => ['chofer', 'instalador', 'ayudante'].includes(x)).join(' · ') || 'equipo')}</small></td>${dias.map(d => { const l = (porPersonaDia[u.email + '|' + ymd(d)] || []).sort((a, b) => fechaDe(a) - fechaDe(b)); const pc = parteCel(u, d); return `<td data-dia="${ymd(d)}" data-per="${E(u.email)}">${l.map(j => celda(j, u.email)).join('')}${pc}${(l.length || pc) ? '' : '<div class="pg-cel libre">libre</div>'}</td>`; }).join('')}</tr>`;
        }).join('');
        const sinEq = lista.filter(j => !asignadosDe(j).length && !terminada(j));
        const filaSin = `<tr><td class="per sin">Sin equipo<small>hay que asignar</small></td>${dias.map(d => { const l = sinEq.filter(j => ymd(fechaDe(j)) === ymd(d)); return `<td data-dia="${ymd(d)}" data-per="">${l.map(j => celda(j, '')).join('')}</td>`; }).join('')}</tr>`;
        return `<div class="pg-grid"><table><tr><th></th>${dias.map(d => `<th class="${ymd(d) === hoyYmd ? 'hoy' : ''}">${DIAS[d.getDay()]} ${d.getDate()}${feriados.has(ymd(d)) ? ' 🎉' : ''}</th>`).join('')}</tr>${filas}${sinEq.length || true ? filaSin : ''}</table>
            <div class="pie"><span><i style="background:#2ecc71"></i>en proceso</span><span><i style="background:#9fb6a8"></i>terminada</span><span><i style="background:#d9b03a"></i>horas del parte sin tarjeta</span><span><i style="background:#e67e22"></i>3 obras el mismo día</span><span><i style="background:#e74c3c"></i>sin equipo</span><span>Arrastra una obra a otro día para moverla, o a otra persona para pasársela · tocar abre la obra</span></div></div>`;
    }

    // ---------- arrastrar (Pointer Events: ratón e iPad) ----------
    function activarArrastre() {
        cont.querySelectorAll('.pg-cel[data-id]').forEach(el => {
            if (el.dataset.done) { el.onclick = () => { location.href = 'instalacion.html?job=' + encodeURIComponent(el.dataset.id); }; return; }   /* terminada: solo abre */
            el.onpointerdown = (e) => iniciarDrag(e, el);
        });
    }
    function iniciarDrag(e, el) {
        if (e.button !== undefined && e.button !== 0) return;
        drag = { el, id: el.dataset.id, per: el.dataset.per, dia: el.dataset.dia, x0: e.clientX, y0: e.clientY, activo: false, ghost: null, over: null, pid: e.pointerId };
        const mover = (ev) => {
            if (!drag) return;
            if (!drag.activo) { if (Math.hypot(ev.clientX - drag.x0, ev.clientY - drag.y0) < 8) return; drag.activo = true; el.classList.add('arrastrando'); const g = document.createElement('div'); g.className = 'pg-ghost'; g.textContent = el.querySelector('b').textContent; document.body.appendChild(g); drag.ghost = g; try { el.setPointerCapture(ev.pointerId); } catch (_) { } }
            drag.ghost.style.left = ev.clientX + 'px'; drag.ghost.style.top = ev.clientY + 'px';
            const tgt = document.elementFromPoint(ev.clientX, ev.clientY); const td = tgt && tgt.closest ? tgt.closest('td[data-dia]') : null;
            if (drag.over && drag.over !== td) drag.over.classList.remove('drop');
            if (td && td !== drag.over) td.classList.add('drop');
            drag.over = td || null;
            ev.preventDefault();
        };
        const soltar = async (ev) => {
            el.removeEventListener('pointermove', mover); el.removeEventListener('pointerup', soltar); el.removeEventListener('pointercancel', soltar);
            const d = drag; drag = null; if (!d) return;
            if (d.ghost) d.ghost.remove(); el.classList.remove('arrastrando'); if (d.over) d.over.classList.remove('drop');
            if (!d.activo) { if (ev.type === 'pointerup') location.href = 'instalacion.html?job=' + encodeURIComponent(d.id); return; }
            if (!d.over) return;
            const nDia = d.over.dataset.dia, nPer = d.over.dataset.per;
            if (nDia === d.dia && nPer === d.per) return;
            await soltarEn(d.id, d.per, nPer, d.dia, nDia);
        };
        el.addEventListener('pointermove', mover); el.addEventListener('pointerup', soltar); el.addEventListener('pointercancel', soltar);
    }
    async function soltarEn(id, perDe, perA, diaDe, diaA) {
        const j = jobs.find(x => x.id === id); if (!j) return;
        const cambios = {}; const notas = [];
        if (diaA !== diaDe) {
            const f = fechaDe(j); const nf = new Date(diaA + 'T' + (f ? pad(f.getHours()) + ':' + pad(f.getMinutes()) : '08:00'));
            Object.assign(cambios, cambiosFecha(j, nf)); notas.push('Movida al ' + fechaLarga(nf) + (horaTxt(nf) ? ' ' + horaTxt(nf) : ''));
        }
        if (perA !== perDe) {
            const uA = persona(perA), uDe = persona(perDe);
            if (!perA) { if (!confirm('¿Quitar a ' + (uDe ? nombreCorto(uDe) : perDe) + ' de esta obra?')) return; }
            else if (!confirm((perDe ? `¿Pasar la obra de ${uDe ? nombreCorto(uDe) : perDe} a ${nombreCorto(uA)}?` : `¿Asignar la obra a ${nombreCorto(uA)}?`) + (diaA !== diaDe ? '\n(y moverla al ' + fechaLarga(new Date(diaA + 'T12:00')) + ')' : ''))) return;
            let lista = asignadosDe(j).filter(a => a.email.toLowerCase() !== perDe);
            if (perA && !lista.some(a => a.email.toLowerCase() === perA)) lista.push({ email: perA, nombre: (uA && uA.nombre) || '' });
            Object.assign(cambios, cambiosEquipo(lista)); notas.push('Equipo: ' + (lista.length ? lista.map(nombreCorto).join(', ') : 'sin asignar'));
        }
        await escribir(j, cambios, notas.join(' · ') + ' · desde el Programa de instalación');
    }

    // ---------- escrituras (las mismas que Instalación) ----------
    const cambiosFecha = (j, nf) => ({ fecha: Timestamp.fromDate(nf), fechaFin: null, modoFecha: 'unica', recordatoriosEnviados: [], recordatoriosPendientes: Array.isArray(j.recordatorios) && j.recordatorios.length > 0, enPausa: false, pausadoDesde: null, porAgendar: false, ...(j.estado === 'sin_fecha' ? { estado: 'pendiente' } : {}) });
    const cambiosEquipo = (lista) => ({ asignados: lista.map(a => ({ email: a.email, nombre: a.nombre || '' })), instaladorEmail: lista.length ? lista[0].email : null, instaladorNombre: lista.length ? (lista[0].nombre || '') : null });
    async function escribir(j, cambios, nota) {
        try {
            await updateDoc(doc(db, 'instalaciones', j.id), cambios);
            await addDoc(collection(db, 'movimientosInstalaciones'), { instalacionId: j.id, cliente: j.cliente || '', obra: j.obra || '', estado: cambios.estado || j.estado || 'pendiente', nota, por: usuario.nombre, porEmail: usuario.email, fecha: serverTimestamp() });
        } catch (e) { alert('No se pudo guardar: ' + (e && e.message ? e.message : e)); }
    }

    // ---------- acciones ----------
    window.pgSemana = (n) => { semanaIni = n === 0 ? lunesDe(new Date()) : addD(semanaIni, 7 * n); suscribirSemana(); render(true); };
    /* «‹ Días anteriores»: cada clic despliega un día más arriba (salta el domingo) y la página se desliza hasta él. */
    window.pgAtras = () => { diasAtras += 1; if (addD(hoy0(), -diasAtras).getDay() === 0) diasAtras += 1; reciénRevelado = ymd(addD(hoy0(), -diasAtras)); suscribirSemana(); render(true); };
    window.pgHoy = () => { diasAtras = 0; fechaBuscada = null; buscadorAbierto = false; suscribirSemana(); render(true); window.scrollTo({ top: 0, behavior: 'smooth' }); };
    window.pgBuscarToggle = () => { buscadorAbierto = !buscadorAbierto; if (!buscadorAbierto) fechaBuscada = null; render(true); const i = document.getElementById('pg-fecha-busca'); if (i) i.focus(); };
    window.pgBuscar = (v) => { if (!v) { fechaBuscada = null; render(true); return; } const d = new Date(v + 'T00:00:00'); if (isNaN(d)) return; fechaBuscada = d; reciénRevelado = ymd(d); suscribirSemana(); render(true); };
    window.pgVista = (v) => { vista = v; try { localStorage.setItem('artal_prog_vista', v); } catch (_) { } render(true); };
    window.pgMisiones = (v) => { conMisiones = !!v; render(true); };
    window.pgAbrir = (id, que) => { abiertos[id] = abiertos[id] === que ? null : que; if (que !== 'mover') delete sel[id]; render(true); const el = document.getElementById('pg-ob-' + id); const inp = el && el.querySelector('input[type=datetime-local]'); if (inp) inp.focus(); };
    window.pgCerrar = (id) => { abiertos[id] = null; delete sel[id]; render(true); };
    window.pgChip = (id, email, btn) => { if (!sel[id]) sel[id] = new Set(); if (sel[id].has(email)) sel[id].delete(email); else sel[id].add(email); btn.classList.toggle('on', sel[id].has(email)); };
    window.pgMover = async (id) => {
        const j = jobs.find(x => x.id === id); const inp = document.getElementById('pg-fecha-' + id); if (!j || !inp || !inp.value) { alert('Elige el día y la hora.'); return; }
        const nf = new Date(inp.value); abiertos[id] = null; inp.blur();
        await escribir(j, cambiosFecha(j, nf), 'Movida al ' + fechaLarga(nf) + (horaTxt(nf) ? ' ' + horaTxt(nf) : '') + ' · desde el Programa de instalación');
        render(true);
    };
    window.pgAsignar = async (id) => {
        const j = jobs.find(x => x.id === id); if (!j) return;
        const lista = [...(sel[id] || [])].map(e => { const u = persona(e); return { email: e, nombre: (u && u.nombre) || '' }; });
        abiertos[id] = null; delete sel[id];
        await escribir(j, cambiosEquipo(lista), 'Equipo asignado: ' + (lista.length ? lista.map(nombreCorto).join(', ') : 'sin asignar') + ' · desde el Programa de instalación');
        render(true);
    };
    window.pgAgendar = async (id) => {
        const j = jobs.find(x => x.id === id); const inp = document.getElementById('pg-fecha-' + id); if (!j || !inp || !inp.value) { alert('Elige el día y la hora.'); return; }
        const nf = new Date(inp.value); const lista = [...(sel[id] || [])].map(e => { const u = persona(e); return { email: e, nombre: (u && u.nombre) || '' }; });
        if (!lista.length && !confirm('Vas a agendarla SIN equipo: nadie la verá en Mi día hasta que se asigne. ¿Seguir?')) return;
        abiertos[id] = null; delete sel[id];
        await escribir(j, { ...cambiosFecha(j, nf), ...cambiosEquipo(lista) }, 'Agendada para el ' + fechaLarga(nf) + (horaTxt(nf) ? ' ' + horaTxt(nf) : '') + ' · equipo: ' + (lista.length ? lista.map(nombreCorto).join(', ') : 'sin asignar') + ' · desde el Programa de instalación');
        render(true);
    };

    return { render };
}
