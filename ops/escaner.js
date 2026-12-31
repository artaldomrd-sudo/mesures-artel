// Escáner con la cámara del teléfono (2026-12-30, Dylan: «el chofer escanea el ítem al cargarlo; si no tiene escáner, desde su app con la
// cámara, aún mejor: el instalador que descarga hará lo mismo para validar el material recibido»). Lee el QR y el código de barras
// (Code 128) de las etiquetas que imprime el taller (taller.html): etiqueta final del ítem y etiqueta de la caja de accesorios.
//   QR     → https://…/ops/escanear.html?s=IT|<orderId>|<iid>|<cod>   ·   …?s=CJ|<orderId>|<n>
//   Code128 → IT:<ped4>:<cod>   ·   CJ:<ped4>:<n>   (ped4 = últimos 4 caracteres del Nº de proyecto, como en el taller)
// Motor: BarcodeDetector del navegador si existe (Chrome/Android, Safari recientes); si no, ZXing por CDN. Siempre con casilla para
// teclear el código a mano (o para un escáner USB/Bluetooth en modo teclado).

export const ESCANER_CSS = `
.esc-fab{position:fixed;right:14px;bottom:88px;z-index:60;background:#0A3D62;color:#fff;border:0;border-radius:999px;padding:12px 16px;font:700 15px Arimo,Arial,sans-serif;box-shadow:0 6px 18px #0005;display:flex;align-items:center;gap:8px;cursor:pointer}
.esc-fab:active{transform:scale(.97)}
.esc-ov{position:fixed;inset:0;background:#0b1620;z-index:1000;display:flex;flex-direction:column;color:#fff;font-family:Arimo,Arial,sans-serif}
.esc-top{display:flex;justify-content:space-between;align-items:center;padding:12px 14px;background:#0A3D62}
.esc-top b{font-size:17px} .esc-top button{background:transparent;color:#fff;border:1px solid #ffffff66;border-radius:8px;padding:6px 12px;font-size:15px}
.esc-cam{position:relative;flex:0 0 46vh;background:#000;overflow:hidden}
.esc-cam video{width:100%;height:100%;object-fit:cover;display:block}
.esc-cam .mira{position:absolute;left:50%;top:50%;width:68%;max-width:360px;aspect-ratio:1.4;transform:translate(-50%,-50%);border:3px solid #F2B705;border-radius:14px;box-shadow:0 0 0 2000px #0006}
.esc-cam .est{position:absolute;left:0;right:0;bottom:0;padding:8px 12px;font-size:13px;background:#0008;text-align:center}
.esc-body{flex:1;overflow:auto;padding:12px 14px;background:#fff;color:#1a1a1a;border-radius:16px 16px 0 0;margin-top:-12px}
.esc-body h3{margin:0 0 6px;font-size:16px;color:#0A3D62}
.esc-manual{display:flex;gap:6px;margin:8px 0 10px}
.esc-manual input{flex:1;padding:10px;border:1.5px solid #cfd9e2;border-radius:9px;font-size:16px}
.esc-manual button{background:#0A3D62;color:#fff;border:0;border-radius:9px;padding:0 14px;font-weight:700}
.esc-msg{padding:10px 12px;border-radius:10px;margin:0 0 10px;font-weight:700}
.esc-msg.ok{background:#e4f5ea;color:#1e6b3a} .esc-msg.warn{background:#fff4d6;color:#8a5a00} .esc-msg.mal{background:#fde8e8;color:#9b1c1c} .esc-msg.az{background:#e3eef8;color:#0A3D62}
.esc-items{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:6px}
.esc-items div{border:1px solid #cfd9e2;border-radius:9px;padding:7px 9px;font-size:13px;background:#f6f8fb}
.esc-items div.si{background:#e4f5ea;border-color:#b7dfc6}
.esc-items b{display:block;font-size:15px}
.esc-acc{display:flex;gap:8px;margin-top:12px;flex-wrap:wrap}
.esc-acc button{flex:1;min-width:160px;padding:12px;border-radius:10px;border:0;font-weight:700;font-size:15px}
.esc-acc .p{background:#F2B705;color:#1a1a1a} .esc-acc .g{background:#eef2f6;color:#0A3D62}
`;

function ponerCSS() { if (typeof document === 'undefined' || document.getElementById('esc-css')) return; const s = document.createElement('style'); s.id = 'esc-css'; s.textContent = ESCANER_CSS; document.head.appendChild(s); }

export const ped4De = o => String((o && (o.idProyecto || (o.appJSON && o.appJSON.header && o.appJSON.header.idProveedor))) || (o && o.id) || '').replace(/\W/g, '').slice(-4).toUpperCase() || 'XXXX';

// Texto leído → { tipo:'IT'|'CJ', orderId, iid, cod, ped4, n } o null. Acepta la URL del QR, el texto largo con «|», el código corto
// del taller con «:» y el prefijo de escáner «C:»/«M:».
export function parsearEtiqueta(txt) {
    let t = String(txt || '').trim(); if (!t) return null;
    try { if (/^https?:\/\//i.test(t)) { const u = new URL(t); t = u.searchParams.get('s') || t; } } catch (e) { }
    t = t.replace(/^(C|M):(?=(IT|CJ)[:|])/i, '');
    let m = t.match(/^(IT|CJ)\|([^|]*)\|([^|]*)(?:\|(.*))?$/i);
    if (m) { const tipo = m[1].toUpperCase(); return tipo === 'IT' ? { tipo, orderId: m[2], iid: m[3], cod: m[4] || '', ped4: '', n: '' } : { tipo, orderId: m[2], iid: '', cod: '', ped4: '', n: m[3] }; }
    m = t.match(/^(IT|CJ):([A-Z0-9]{1,8}):(.+)$/i);
    if (m) { const tipo = m[1].toUpperCase(); return tipo === 'IT' ? { tipo, orderId: '', iid: '', cod: m[3], ped4: m[2].toUpperCase(), n: '' } : { tipo, orderId: '', iid: '', cod: '', ped4: m[2].toUpperCase(), n: m[3] }; }
    return null;
}
// Busca el pedido de una etiqueta en una lista [{id, data()}] o [{id, data}] (por id del QR o por ped4 del código corto).
export function buscarPedido(lista, et) {
    const dat = x => typeof x.data === 'function' ? x.data() : x.data;
    if (!et) return null;
    if (et.orderId && et.orderId !== 'local') { const x = lista.find(d => d.id === et.orderId); return x ? { id: x.id, o: dat(x) } : null; }
    const c = lista.filter(d => ped4De({ ...dat(d), id: d.id }) === et.ped4);
    if (c.length === 1) return { id: c[0].id, o: dat(c[0]) };
    if (c.length > 1 && et.cod) { const x = c.find(d => iidDeCod(dat(d), et.cod)); if (x) return { id: x.id, o: dat(x) }; }
    return null;
}
// iid del ítem cuyo código (referencia del cuaderno / código del taller) es `cod`.
export function iidDeCod(o, cod) {
    const inp = ((o || {}).appJSON || {}).inputsData || {}, items = Array.isArray(o && o.items) ? o.items : [];
    const k = Object.keys(inp).find(i => String(inp[i].ref || '').trim() === cod); if (k) return k;
    const it = items.find(i => String(i.ref || '').trim() === cod || String(i.id) === cod); return it ? String(it.id) : '';
}

let ZX = null;
async function cargarZXing() {
    if (typeof window === 'undefined') return null; if (window.ZXing) return window.ZXing; if (ZX) return ZX;
    ZX = new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://unpkg.com/@zxing/library@0.18.6/umd/index.min.js'; s.onload = () => ok(window.ZXing); s.onerror = () => no(new Error('No se pudo cargar el lector de códigos (sin conexión).')); document.head.appendChild(s); });
    return ZX;
}

// Abre la cámara a pantalla completa. onCodigo(texto, et) se llama por cada lectura nueva (la misma lectura no se repite en 2,5 s).
// Devuelve { cerrar, mensaje(txt, clase), cuerpo(html) } para que la pantalla que lo usa pinte su estado debajo del visor.
export function abrirEscaner({ titulo = 'Escanear', ayuda = 'Apunta al QR o al código de barras de la etiqueta.', onCodigo, onCerrar } = {}) {
    ponerCSS();
    const ov = document.createElement('div'); ov.className = 'esc-ov';
    ov.innerHTML = `<div class="esc-top"><b>📷 ${titulo}</b><button type="button" data-x>✕ Cerrar</button></div>
    <div class="esc-cam"><video playsinline muted autoplay></video><div class="mira"></div><div class="est">Abriendo la cámara…</div></div>
    <div class="esc-body"><div class="esc-msg az" data-msg>${ayuda}</div><form class="esc-manual" data-f><input type="text" placeholder="o teclea / escanea aquí el código" autocomplete="off"><button type="submit">OK</button></form><div data-cuerpo></div></div>`;
    document.body.appendChild(ov);
    const video = ov.querySelector('video'), est = ov.querySelector('.est'), msg = ov.querySelector('[data-msg]'), cuerpo = ov.querySelector('[data-cuerpo]'), inp = ov.querySelector('input');
    let vivo = true, stream = null, timer = 0, lector = null, ult = '', ultT = 0;
    const api = {
        cerrar() { if (!vivo) return; vivo = false; clearInterval(timer); try { if (lector) lector.reset(); } catch (e) { } try { if (stream) stream.getTracks().forEach(t => t.stop()); } catch (e) { } ov.remove(); if (onCerrar) onCerrar(); },
        mensaje(txt, clase) { msg.className = 'esc-msg ' + (clase || 'az'); msg.innerHTML = txt; },
        cuerpo(html) { cuerpo.innerHTML = html || ''; },
        get overlay() { return ov; }
    };
    const leido = txt => { const t = String(txt || '').trim(); if (!t) return; const now = Date.now(); if (t === ult && now - ultT < 2500) return; ult = t; ultT = now; try { if (navigator.vibrate) navigator.vibrate(60); } catch (e) { } onCodigo(t, parsearEtiqueta(t), api); };
    ov.querySelector('[data-x]').onclick = api.cerrar;
    ov.querySelector('[data-f]').onsubmit = e => { e.preventDefault(); leido(inp.value); inp.value = ''; };
    (async () => {
        try {
            if ('BarcodeDetector' in window) {
                let fmts = []; try { fmts = await window.BarcodeDetector.getSupportedFormats(); } catch (e) { }
                if (fmts.includes('qr_code')) {
                    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
                    if (!vivo) { stream.getTracks().forEach(t => t.stop()); return; }
                    video.srcObject = stream; await video.play().catch(() => { });
                    const det = new window.BarcodeDetector({ formats: fmts.filter(f => ['qr_code', 'code_128'].includes(f)) });
                    est.textContent = 'Cámara lista · acerca la etiqueta';
                    timer = setInterval(async () => { if (!vivo || video.readyState < 2) return; try { const r = await det.detect(video); if (r && r.length) leido(r[0].rawValue); } catch (e) { } }, 220);
                    return;
                }
            }
            const Z = await cargarZXing(); if (!vivo) return;
            const hints = new Map(); hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.QR_CODE, Z.BarcodeFormat.CODE_128]);
            lector = new Z.BrowserMultiFormatReader(hints, 250);
            est.textContent = 'Cámara lista · acerca la etiqueta';
            await lector.decodeFromVideoDevice(null, video, (res) => { if (res && vivo) leido(res.getText()); });
        } catch (e) {
            est.textContent = 'Sin cámara: teclea el código abajo.';
            api.mensaje('No se pudo abrir la cámara (' + (e && e.message || e) + '). Da permiso a la cámara en el navegador, o teclea el código.', 'warn');
            setTimeout(() => inp.focus(), 50);
        }
    })();
    return api;
}

// Botón flotante «📷 Escanear» para una pantalla.
export function botonEscaner(texto, onclick) { ponerCSS(); const b = document.createElement('button'); b.className = 'esc-fab'; b.type = 'button'; b.innerHTML = '📷 ' + (texto || 'Escanear'); b.onclick = onclick; document.body.appendChild(b); return b; }
