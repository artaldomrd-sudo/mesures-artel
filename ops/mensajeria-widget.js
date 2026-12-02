// Botón flotante de "Mensajería ARTAL" — se inyecta en cualquier pantalla de ops/ que lo importe,
// para que TODO usuario (desde su propia pantalla) pueda llegar a los mensajes que le corresponden.
//
// Uso (una línea al final del <script type="module"> de la página, o un módulo suelto):
//   import './mensajeria-widget.js';
//
// Es autónomo: escucha la sesión por su cuenta (no depende del requireAuth de la página) y muestra
// un círculo rojo con la cantidad de mensajes sin leer del usuario actual. Al tocar, abre
// mensajes.html (resolviendo la ruta según la profundidad de la página bajo ops/).
import { auth, db } from './firebase-config.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.13.0/firebase-auth.js';
import { suscribirMensajes, esParaMi } from './mensajes-lectura.js';
import './citas-confirmar.js';   // pop-up «Citas de mañana por confirmar» para quien esté en rrhhConfig/citasConfirmar (2026-12-02)

// Ruta a un archivo dentro de ops/ desde la página actual (ops/*.html → 'x.html';
// ops/alucufel/*.html → '../x.html'). Distinta de rootPath() de paths.js, que apunta a la RAÍZ
// del sitio (un nivel arriba de ops/).
function opsPath(file) {
    const carpeta = location.pathname.replace(/[^/]*$/, '');
    const i = carpeta.indexOf('/ops/');
    if (i === -1) return file;
    const prof = carpeta.slice(i + 5).split('/').filter(Boolean).length;
    return '../'.repeat(prof) + file;
}

const sanitKey = (email) => String(email || '').toLowerCase().replace(/[.@]/g, '_');

// No mostrar el botón en la propia pantalla de mensajes (sería redundante).
const enMensajes = /\/mensajes\.html$/.test(location.pathname);
// La banda roja grande (salta y parpadea) solo en la página principal del Panel; en el resto, línea fina (Dylan 2026-11-30).
const enPanel = /\/ops\/(index\.html)?$/.test(location.pathname);

let btn, badge, top;
function inyectar() {
    if (btn || enMensajes) return;
    if (!document.getElementById('msg-widget-styles')) {
        const st = document.createElement('style');
        st.id = 'msg-widget-styles';
        st.textContent = `
        #msg-fab { position: fixed; right: 16px; bottom: 16px; z-index: 900; display: flex; align-items: center; gap: 8px;
            background: var(--artal-blue, #1C4E7A); color: #fff; border: none; border-radius: 26px; padding: 11px 16px 11px 14px;
            font-family: 'Arimo', sans-serif; font-weight: bold; font-size: 13.5px; cursor: pointer; text-decoration: none;
            box-shadow: 0 6px 18px rgba(0,0,0,.22); transition: transform .08s, box-shadow .12s; }
        #msg-fab:hover { transform: translateY(-2px); box-shadow: 0 9px 24px rgba(0,0,0,.28); }
        #msg-fab .ic { font-size: 17px; line-height: 1; }
        #msg-fab .badge { position: absolute; top: -5px; right: -3px; min-width: 20px; height: 20px; padding: 0 5px;
            background: #e2211c; color: #fff; border-radius: 11px; font-size: 11.5px; font-weight: bold; line-height: 20px;
            text-align: center; box-shadow: 0 0 0 2px #fff; display: none; }
        #msg-fab .badge.show { display: block; }
        @media (max-width: 560px) { #msg-fab .lbl { display: none; } #msg-fab { padding: 12px; border-radius: 50%; } }
        /* Banda roja arriba (Dylan 2026-11-02: «que incite a la persona a meterse a leer»): fija, salta cada 2 s y parpadea; se oculta sin mensajes nuevos. */
        #msg-top { position: fixed; left: 0; right: 0; top: 0; z-index: 950; display: none; justify-content: center; align-items: center; gap: 10px;
            background: #e2211c; color: #fff; font-family: 'Arimo', sans-serif; font-weight: bold; font-size: 14.5px; padding: 10px max(16px, env(safe-area-inset-right, 0px)) 10px max(16px, env(safe-area-inset-left, 0px));
            text-decoration: none; box-shadow: 0 4px 14px rgba(226,33,28,.35); animation: msgTopFlash 1.6s ease-in-out infinite; }
        #msg-top.show { display: flex; }
        #msg-top .ico { display: inline-block; animation: msgTopJump 2s ease-in-out infinite; font-size: 18px; }
        #msg-top .cta { font-weight: normal; opacity: .92; font-size: 13px; }
        @keyframes msgTopFlash { 0%, 100% { background: #e2211c; } 50% { background: #ff4d3d; } }
        @keyframes msgTopJump { 0%, 60%, 100% { transform: translateY(0); } 15% { transform: translateY(-7px) scale(1.15); } 30% { transform: translateY(0); } 45% { transform: translateY(-3px); } }
        @media (prefers-reduced-motion: reduce) { #msg-top, #msg-top .ico { animation: none; } }
        body.msg-top-on { padding-top: 44px !important; }
        /* Fuera del Panel (Dylan 2026-11-30: «una línea fina arriba del todo para no tomar tanto espacio»): 22 px, sin salto ni parpadeo. */
        #msg-top.fina { padding: 3px max(12px, env(safe-area-inset-right, 0px)) 3px max(12px, env(safe-area-inset-left, 0px)); font-size: 12px; gap: 6px; box-shadow: none; animation: none; min-height: 22px; }
        #msg-top.fina .ico { animation: none; font-size: 13px; }
        #msg-top.fina .cta { display: none; }
        body.msg-top-fina { padding-top: 22px !important; }
        `;
        document.head.appendChild(st);
    }
    btn = document.createElement('a');
    btn.id = 'msg-fab';
    btn.href = opsPath('mensajes.html');
    btn.title = 'Mensajería ARTAL';
    btn.innerHTML = `<span class="ic">✉️</span><span class="lbl">Mensajes</span><span class="badge" id="msg-fab-badge"></span>`;
    document.body.appendChild(btn);
    badge = document.getElementById('msg-fab-badge');
    top = document.createElement('a');
    top.id = 'msg-top'; top.href = opsPath('mensajes.html'); top.title = 'Abrir Mensajería';
    document.body.appendChild(top);
}

function setBadge(n) {
    if (!badge) return;
    badge.textContent = n > 99 ? '99+' : String(n);
    badge.classList.toggle('show', n > 0);
    if (top) {
        top.innerHTML = n > 0 ? `<span class="ico">✉️</span><span>${n} nuevo${n === 1 ? '' : 's'} mensaje${n === 1 ? '' : 's'} en Mensajería</span><span class="cta">· toca para leer</span>` : '';
        top.classList.toggle('show', n > 0);
        top.classList.toggle('fina', !enPanel);
        document.body.classList.toggle('msg-top-on', n > 0 && enPanel);
        document.body.classList.toggle('msg-top-fina', n > 0 && !enPanel);
    }
}

onAuthStateChanged(auth, (user) => {
    if (!user || !user.email) return;
    inyectar();
    const miEmail = String(user.email || '').toLowerCase();
    const miKey = sanitKey(miEmail);
    // F1: solo se bajan los mensajes que son para mí (reglas por destinatario); el conteo es de los no leídos.
    suscribirMensajes(db, { email: miEmail }, (lista) => {
        let n = 0;
        lista.forEach((m) => {
            if (!esParaMi(m, miEmail)) return;
            if (String(m.remitenteEmail || '').toLowerCase() === miEmail) return;   // lo que yo mismo envié no cuenta como "sin leer"
            const ac = (m.acuses || {})[miKey];
            if (!ac || ac.leido !== true) n++;
        });
        setBadge(n);
    });
});
