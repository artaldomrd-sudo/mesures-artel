// Generador del sitio web de ARTAL (sin dependencias).  Uso:  node sitio-web/_build/generar.mjs
//
// Qué hace, siempre a partir de los mismos datos que usa la página:
//  1. Escribe DENTRO de index.html el portafolio, el Antes/Después, las historias y la vitrina del inicio
//     (entre <!--pre--> … <!--/pre-->), para que Google, WhatsApp y cualquier lector sin JavaScript los vean.
//  2. Pone en el <head> las etiquetas de buscadores y redes (canonical, hreflang, Open Graph, datos estructurados).
//  3. Crea en.html y fr.html (inglés y francés) traduciendo el HTML con i18n.js.
//  4. Crea una página por producto en fichas/ (español), fichas/en/ y fichas/fr/.
//  5. Escribe estilos.css (el CSS principal de index.html, para las fichas), sitemap.xml y robots.txt.
//  6. Lista en _build/faltan-traducciones.json los textos que aún no tienen traducción.
//
// La carpeta _build no se publica (GitHub Pages ignora las carpetas que empiezan por «_»).
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://artaldominicana.com';
const LANGS = ['es', 'en', 'fr'];
const f = p => path.join(ROOT, p);
const leer = p => fs.readFileSync(f(p), 'utf8');
const escribir = (p, s) => { fs.mkdirSync(path.dirname(f(p)), { recursive: true }); fs.writeFileSync(f(p), s); };

// ---------- datos ----------
const ctx = { window: {} }; ctx.globalThis = ctx; vm.createContext(ctx);
for (const js of ['obras-data.js', 'obras-info.js', 'historias-data.js', 'productos-data.js', 'i18n.js', 'render.js']) vm.runInContext(leer(js), ctx, { filename: js });
const W = ctx.window;
const { OBRAS, HISTORIAS, PRODUCTOS, ACAB, I18N } = W;
const R = W.ArtalRender || ctx.ArtalRender;
const esc = R.esc;

// ---------- textos propios de cada idioma (título, descripción…) ----------
const META = {
  es: { locale: 'es_DO', title: 'ARTAL Dominicana — Ventanas, puertas y fachadas de aluminio y vidrio a medida',
    desc: 'Fabricamos e instalamos ventanas, puertas, correderas, barandas, fachadas y vidrio de ducha de aluminio y vidrio a la medida, en toda la República Dominicana.' },
  en: { locale: 'en_US', title: 'ARTAL Dominicana — Custom aluminum & glass windows, doors and façades',
    desc: 'Bespoke aluminum and glass windows, sliding doors, glass railings, façades and shower enclosures — measured, built and installed anywhere in the Dominican Republic.' },
  fr: { locale: 'fr_FR', title: 'ARTAL Dominicana — Fenêtres, portes et façades sur mesure en aluminium et verre',
    desc: 'Fenêtres, baies coulissantes, garde-corps en verre, façades et parois de douche en aluminium et verre, fabriqués et posés sur mesure dans toute la République dominicaine.' }
};
const urlHome = l => l === 'es' ? SITE + '/' : SITE + '/' + l;
const urlFicha = (l, k) => SITE + '/fichas/' + (l === 'es' ? '' : l + '/') + k;
const OG_IMG = SITE + '/obras/villa-4/01.jpg';   // la Villa 2 nunca de portada (dueño)
const TEL = '+18492606106';

// ---------- traducción del HTML (misma lógica que el motor de idiomas de la página) ----------
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ' };
const dec = s => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1));
  return ENT[e] !== undefined ? ENT[e] : m;
});
const encT = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const encA = s => encT(s).replace(/"/g, '&quot;');
const ATR_TRAD = ['alt', 'placeholder', 'aria-label', 'title', 'data-tip'];
const usados = { en: new Set(), fr: new Set() };
const faltan = { en: new Map(), fr: new Map() };   // texto -> dónde

function trad(texto, lang, donde) {
  const k = texto.trim();
  if (!k || lang === 'es') return null;
  if (!/[A-Za-zÁÉÍÓÚáéíóúñÑ]/.test(k)) return null;             // números, símbolos
  if (W.I18N_NEUTRO.test(k) || Object.values(META).some(m => m.title === k || m.desc === k)) return null;
  const D = I18N[lang];
  // anotar las piezas que faltan (también dentro de un texto compuesto)
  const piezas = k.split(/ · | — | \| |: /).map(x => x.trim()).filter(Boolean);
  const sueltas = D[k] !== undefined ? [] : (piezas.length > 1 ? piezas : [k]).filter(x => D[x] === undefined && !W.I18N_NEUTRO.test(x) && !/^Foto \d+$/.test(x) && !/^(·\s*)?\d+\s+(páginas|página|fotos|foto)$/.test(x));
  sueltas.forEach(x => { if (!faltan[lang].has(x)) faltan[lang].set(x, donde); });
  const t = W.I18N_TR(lang, k);
  return t == null ? null : texto.replace(k, t);
}
// Traduce un documento HTML: nodos de texto + atributos visibles. No toca <script>, <style> ni comentarios.
function traducirHTML(html, lang, donde) {
  if (lang === 'es') return html;
  return html.replace(/<(script|style)\b[\s\S]*?<\/\1>|<!--[\s\S]*?-->|<[^>]+>|[^<]+/g, m => {
    if (m[0] !== '<') { const t = trad(dec(m), lang, donde); return t === null ? m : encT(t); }
    if (m.startsWith('<!--') || /^<(script|style)\b/i.test(m)) return m;
    // atributos
    let out = m.replace(/\s([a-z-]+)="([^"]*)"/gi, (am, n, v) => {
      if (!ATR_TRAD.includes(n.toLowerCase())) return am;
      const t = trad(dec(v), lang, donde + ' [' + n + ']'); return t === null ? am : ` ${n}="${encA(t)}"`;
    });
    if (/^<meta\b/i.test(m) && /name="description"|property="og:(title|description)"/i.test(m)) {
      out = out.replace(/content="([^"]*)"/, (am, v) => { const t = trad(dec(v), lang, donde + ' [meta]'); return t === null ? am : `content="${encA(t)}"`; });
    }
    return out;
  });
}

// ---------- utilidades HTML ----------
function rellenar(html, id, contenido) {
  const re = new RegExp(`(<[a-z]+\\b[^>]*\\bid="${id}"[^>]*>)(<!--pre-->[\\s\\S]*?<!--/pre-->)?`);
  const m = html.match(re); if (!m) throw new Error('No encuentro el contenedor #' + id);
  let open = m[1]; if (!/data-pre=/.test(open)) open = open.replace(/>$/, ' data-pre="1">');
  return html.replace(re, open + '<!--pre-->' + contenido + '<!--/pre-->');
}
function bloque(html, nombre, contenido, antesDe) {
  const re = new RegExp(`<!--${nombre}-->[\\s\\S]*?<!--/${nombre}-->`);
  const b = `<!--${nombre}-->\n${contenido}\n<!--/${nombre}-->`;
  if (re.test(html)) return html.replace(re, b);
  const i = html.indexOf(antesDe); if (i < 0) throw new Error('No encuentro ' + antesDe);
  return html.slice(0, i) + b + '\n' + html.slice(i);
}
function hreflangs(urlDe) {
  return LANGS.map(l => `<link rel="alternate" hreflang="${l}" href="${urlDe(l)}">`).join('\n') + `\n<link rel="alternate" hreflang="x-default" href="${urlDe('es')}">`;
}
function ogTags({ lang, title, desc, url, img, tipo = 'website' }) {
  const m = META[lang];
  return [`<link rel="canonical" href="${url}">`, hreflangs.length ? '' : '',
    `<meta property="og:type" content="${tipo}">`, `<meta property="og:site_name" content="ARTAL Dominicana">`,
    `<meta property="og:locale" content="${m.locale}">`,
    ...LANGS.filter(l => l !== lang).map(l => `<meta property="og:locale:alternate" content="${META[l].locale}">`),
    `<meta property="og:title" content="${encA(title)}">`, `<meta property="og:description" content="${encA(desc)}">`,
    `<meta property="og:url" content="${url}">`, `<meta property="og:image" content="${img}">`,
    `<meta property="og:image:alt" content="${encA(title)}">`,
    `<meta name="twitter:card" content="summary_large_image">`].filter(Boolean).join('\n');
}
function negocioLD(lang) {
  return {
    '@context': 'https://schema.org', '@type': 'HomeAndConstructionBusiness', '@id': SITE + '/#empresa',
    name: 'ARTAL Dominicana', url: urlHome(lang), logo: SITE + '/logo.png', image: OG_IMG, telephone: TEL,
    description: META[lang].desc, foundingDate: '2021', priceRange: '$$$',
    address: { '@type': 'PostalAddress', addressLocality: 'Las Terrenas', addressRegion: 'Samaná', addressCountry: 'DO' },
    areaServed: [{ '@type': 'Country', name: 'República Dominicana' }],
    sameAs: ['https://www.instagram.com/artaldom.rd/'],
    contactPoint: { '@type': 'ContactPoint', telephone: TEL, contactType: 'customer service', availableLanguage: ['Spanish', 'English', 'French'] }
  };
}
const ld = o => `<script type="application/ld+json">${JSON.stringify(o)}</script>`;

// ---------- 1. index.html: contenido escrito + cabecera de buscadores ----------
const VISIBLES = [];     // productos con tarjeta en la portada (en su orden)
let index = leer('index.html');
index.replace(/class="tile prod[^"]*" data-prod="([a-z0-9-]+)"/g, (m, k) => { if (PRODUCTOS[k] && !VISIBLES.includes(k)) VISIBLES.push(k); return m; });

index = rellenar(index, 'obra-grid', R.gridPrincipal(OBRAS));
index = rellenar(index, 'adGrid', R.adHTML());
index = rellenar(index, 'hist-row', R.histHTML(HISTORIAS));
index = index.replace(/<title>[\s\S]*?<\/title>/, `<title>${encT(META.es.title)}</title>`)
  .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${encA(META.es.desc)}">`);
function seoHome(lang) {
  return ogTags({ lang, title: META[lang].title, desc: META[lang].desc, url: urlHome(lang), img: OG_IMG }) + '\n'
    + hreflangs(urlHome) + '\n' + ld(negocioLD(lang));
}
index = bloque(index, 'seo', seoHome('es'), '</head>');
escribir('index.html', index);

// ---------- 2. en.html / fr.html ----------
for (const lang of ['en', 'fr']) {
  let h = index.replace(/<html lang="es">/, `<html lang="${lang}">`);
  h = h.replace(/<title>[\s\S]*?<\/title>/, `<title>${encT(META[lang].title)}</title>`)
    .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${encA(META[lang].desc)}">`);
  h = bloque(h, 'seo', seoHome(lang), '</head>');
  const ocultas = []; h = h.replace(/<section[^>]*\bhidden>[\s\S]*?<\/section>/g, m => { ocultas.push(m); return '<!--OCULTA' + (ocultas.length - 1) + '-->'; });
  h = traducirHTML(h, lang, 'portada');
  h = h.replace(/<!--OCULTA(\d+)-->/g, (m, i) => ocultas[+i]);
  h = h.replace(/href="fichas\/([a-z0-9-]+)"/g, `href="fichas/${lang}/$1"`);
  // selector de idioma: marcar el idioma de esta página
  h = h.replace(/(<a href="[^"]*" hreflang="(es|en|fr)" data-lang="\2")( class="on")?>/g, (m, ini, l) => ini + (l === lang ? ' class="on"' : '') + '>');
  escribir(lang + '.html', h);
}

// ---------- 3. estilos.css (para las fichas) ----------
const css = index.match(/<style>([\s\S]*?)<\/style>/)[1];
escribir('estilos.css', '/* Generado por _build/generar.mjs a partir del <style> principal de index.html. No editar a mano. */\n' + css.trim() + '\n');

// ---------- 4. páginas de producto ----------
const GALERIA = { correderas: ['puertas-corredizas-e70', 'puertas-corredizas-e100', 'puertas-corredizas-e200', 'ventanas-corredizas-e70'],
  puertas: ['puertas-abisagradas', 'puertas-de-vidrio'], ventanas: ['ventanas-oscilobatientes', 'ventanas-proyectadas', 'ventanas-corredizas-e70'],
  plegables: ['villa-2'], mamparas: ['panos-fijos', 'mamparas'], ducha: ['mamparas'], barandas: ['barandas-de-vidrio'],
  muros: ['fachadas-techos', 'villa-7'], shutters: ['shutters'], cortinas: ['cortinas'], toldos: ['cortinas'], espejos: ['espejos'],
  estructuras: ['fachadas-techos'], lamas: [] };
const PDFS = { lamas: 'productos/lamas/ficha-tecnica-security-lamas.pdf' };
const nombreProd = (k, p) => { const m = index.match(new RegExp(`data-prod="${k}"[\\s\\S]*?<h3>([\\s\\S]*?)</h3>`)); return m ? dec(m[1]).trim() : p.cat; };
const resumenProd = (k, p) => { const m = index.match(new RegExp(`data-prod="${k}"[\\s\\S]*?</h3><p>([\\s\\S]*?)</p>`)); return m ? dec(m[1]).trim() : ''; };
const fotoProd = p => (p.series && p.series[0] && p.series[0].foto) || (p.tipos && p.tipos[0] && p.tipos[0].img) || (p.muestras && p.muestras[0] && p.muestras[0].img) || 'obras/villa-4/01.jpg';

const ICO = {
  wa: '<svg viewBox="0 0 24 24"><path d="M17.5 14.4c-.3-.1-1.7-.9-2-1s-.5-.1-.7.1-.7 1-.9 1.2-.3.2-.6.1a8.2 8.2 0 0 1-2.4-1.5 9 9 0 0 1-1.7-2.1c-.2-.3 0-.5.1-.6l.5-.5c.1-.2.2-.3.3-.5s0-.4 0-.5-.7-1.6-.9-2.2-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4a3.4 3.4 0 0 0-1 2.5 6 6 0 0 0 1.2 3.1 13.5 13.5 0 0 0 5.2 4.6c.7.3 1.3.5 1.7.6.7.2 1.4.2 1.9.1.6-.1 1.7-.7 2-1.4.2-.7.2-1.2.1-1.4z"/></svg>',
  pdf: '<svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M12 18v-6M9 15l3 3 3-3"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M19 12H5M11 18l-6-6 6-6"/></svg>'
};

function fichaPagina(k) {
  const p = PRODUCTOS[k];
  const nombre = nombreProd(k, p);
  const resumen = resumenProd(k, p);
  const pdf = PDFS[k] && fs.existsSync(f(PDFS[k])) ? PDFS[k] : null;
  const fichasRicas = (p.series || []).some(s => (s.ficha || []).length >= 4) || !!p.tipos || !!pdf;
  const secciones = [];
  if (p.feats && p.feats.length) secciones.push(`<div class="fx-feats">${p.feats.map(x => `<span>${esc(x)}</span>`).join('')}</div>`);
  for (const s of p.series || []) {
    secciones.push(`<section class="fx-serie">
      <div class="fx-serie-img"><img src="{P}${esc(s.foto)}" alt="${esc(s.nombre)}" loading="lazy"></div>
      <div class="fx-serie-txt">
        <h2>${esc(s.nombre)}</h2>
        ${s.sub ? `<p>${esc(s.sub)}</p>` : ''}
        ${(s.ficha || []).length ? `<div class="ficha-t">Ficha técnica</div><div class="ficha">${s.ficha.map(r => `<div class="ficha-row"><span class="k">${esc(r[0])}</span><span class="v">${esc(r[1])}</span></div>`).join('')}</div>` : ''}
      </div>
    </section>`);
  }
  if (p.tipos) secciones.push(`<section class="fx-tipos">${p.tipos.map(t => `<div class="fx-tipo"><img src="{P}${esc(t.img)}" alt="${esc(t.n)}" loading="lazy"><div><h3>${esc(t.n)}</h3><p>${esc(t.d)}</p></div></div>`).join('')}</section>`);
  const extra = [];
  if (p.aperturas) extra.push(`<div class="fx-bloque"><h3>Configuraciones de apertura</h3><ul class="pm-aper">${p.aperturas.map(a => `<li>${esc(a)}</li>`).join('')}</ul></div>`);
  if (p.acabados) extra.push(`<div class="fx-bloque"><h3>${esc(p.acabadosLbl || 'Acabados disponibles')}</h3><div class="pm-swatches">${p.acabados.map(a => `<div class="pm-sw"><span class="c" style="background:${ACAB[a] || '#ccc'}"></span>${esc(a)}</div>`).join('')}</div></div>`);
  if (p.muestras) extra.push(`<div class="fx-bloque"><h3>Muestras de color reales</h3><div class="pm-muestras">${p.muestras.map(m => `<div class="pm-mu"><img src="{P}${esc(m.img)}" alt="${esc(m.n)}" loading="lazy">${esc(m.n)}</div>`).join('')}</div></div>`);
  if (extra.length) secciones.push(`<div class="fx-extra">${extra.join('')}</div>`);
  if (p.paginas) secciones.push(`<section class="fx-paginas"><h2>${esc(p.paginasTitulo || 'Ficha técnica')}</h2><div class="fx-pags">${p.paginas.map((src, i) => `<a href="{P}${esc(src)}" target="_blank" rel="noopener"><img src="{P}${esc(src)}" alt="${esc((p.paginasCaps || [])[i] || 'Ficha técnica')}" loading="lazy"><span>${esc((p.paginasCaps || [])[i] || '')}</span></a>`).join('')}</div></section>`);
  // fotos de obra relacionadas
  const fotosObra = [];
  for (const slug of GALERIA[k] || []) { const o = OBRAS.find(x => x.slug === slug); if (o) o.fotos.slice(0, 4).forEach((src, i) => fotosObra.push({ src, alt: R.altFoto(o, i) })); }
  if (fotosObra.length) secciones.push(`<section class="fx-obras"><h2>En nuestras obras</h2><div class="fx-galeria">${fotosObra.slice(0, 8).map(x => `<img src="{P}${esc(x.src)}" alt="${esc(x.alt)}" loading="lazy">`).join('')}</div></section>`);

  const botones = [
    pdf ? `<a class="btn" href="{P}${pdf}" download>${ICO.pdf} Descargar ficha técnica (PDF)</a>` : '',
    `<a class="btn ${pdf ? 'btn-sec' : ''} fx-wa" data-wa="${fichasRicas ? 'cot' : 'ficha'}" href="#" target="_blank" rel="noopener">${ICO.wa} ${fichasRicas ? 'Cotizar por WhatsApp' : 'Solicitar ficha técnica'}</a>`,
    fichasRicas ? `<a class="btn btn-sec fx-wa" data-wa="ficha" href="#" target="_blank" rel="noopener">Solicitar ficha técnica detallada</a>` : ''
  ].filter(Boolean).join('');

  return { nombre, resumen, foto: fotoProd(p), cuerpo: `
<main class="fx">
  <div class="wrap">
    <a class="fx-volver" href="{HOME}#materiales">${ICO.back} Todos los productos</a>
    <section class="fx-hero">
      <div class="fx-hero-txt">
        <span class="eyebrow">${esc(p.cat)}</span>
        <h1>${esc(nombre)}</h1>
        <p class="lead">${esc(p.intro || resumen)}</p>
        <div class="actions">${botones}</div>
      </div>
      <div class="fx-hero-img"><img src="{P}${esc(fotoProd(p))}" alt="${esc(nombre)} · ARTAL Dominicana" fetchpriority="high"></div>
    </section>
    ${secciones.join('\n    ')}
    <section class="fx-cta">
      <h2>¿Lo quieres para tu proyecto?</h2>
      <p>Medimos en tu obra, fabricamos a la medida e instalamos con nuestro propio equipo en toda la República Dominicana.</p>
      <div class="actions"><a class="btn" href="{HOME}#contacto">Cotiza gratis</a><a class="btn btn-sec fx-wa" data-wa="cot" href="#" target="_blank" rel="noopener">${ICO.wa} WhatsApp</a></div>
    </section>
  </div>
</main>` };
}

const FX_CSS = `
.fx{padding:124px 0 30px}
.fx-volver{display:inline-flex;align-items:center;gap:8px;font-weight:600;color:var(--azul);margin:0 0 18px;text-decoration:none}
.fx-volver svg{width:18px;height:18px;stroke:currentColor;fill:none;stroke-width:2.2}
.fx-hero{display:grid;grid-template-columns:1.05fr 1fr;gap:40px;align-items:center}
.fx-hero .eyebrow{display:inline-block;font-weight:700;font-size:14px;color:var(--azul);margin-bottom:10px}
.fx-hero h1{font-size:clamp(40px,5vw,72px);font-weight:800;font-variation-settings:'wdth' 118;letter-spacing:-.035em;line-height:.95;margin:0 0 18px;color:var(--noche)}
.fx-hero .lead{color:var(--tinta-2);font-size:19px;margin-bottom:26px;max-width:36em}
.fx-hero .actions{display:flex;gap:12px;flex-wrap:wrap;align-items:flex-start}
.fx-hero .btn svg{width:18px;height:18px;fill:currentColor;stroke:none}
.fx-hero .btn[download] svg{fill:none;stroke:currentColor;stroke-width:2}
.btn.btn-sec{background:#fff;color:var(--noche);border:2px solid var(--noche)}.btn.btn-sec:hover{background:var(--cielo)}
.fx-hero-img{border-radius:4px;overflow:hidden;aspect-ratio:4/3;background:var(--cielo)}
.fx-hero-img img{width:100%;height:100%;object-fit:cover;display:block}
.fx-feats{display:flex;flex-wrap:wrap;gap:10px;margin:32px 0 4px}
.fx-feats span{padding:9px 16px;border-radius:999px;background:var(--cielo);font-weight:600;font-size:14px;color:var(--noche)}
.fx-serie{display:grid;grid-template-columns:1fr 1.15fr;gap:36px;padding:40px 0 0;margin-top:40px;border-top:3px solid var(--amarillo);align-items:start}
.fx-serie-img{border-radius:4px;overflow:hidden;background:#fff;aspect-ratio:4/3;display:grid;place-items:center;border:1px solid var(--linea)}
.fx-serie-img img{width:100%;height:100%;object-fit:contain}
.fx-serie h2,.fx-paginas h2,.fx-obras h2,.fx-cta h2{font-weight:800;font-variation-settings:'wdth' 112;letter-spacing:-.02em;color:var(--noche);font-size:30px;margin:0 0 10px;line-height:1.05}
.fx-serie p{color:var(--tinta-2);margin:0 0 18px}
.fx-tipos{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:18px;margin-top:40px}
.fx-tipo{display:grid;grid-template-columns:120px 1fr;gap:16px;padding:16px;align-items:center;border:1px solid var(--linea);border-radius:4px}
.fx-tipo img{width:120px;height:120px;object-fit:contain;background:#fff;border-radius:4px}
.fx-tipo h3{font-size:18px;margin:0 0 4px;color:var(--noche)}
.fx-tipo p{margin:0;color:var(--tinta-2);font-size:15px}
.fx-extra{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:18px;margin-top:40px}
.fx-bloque{padding:24px;background:var(--cielo);border-radius:4px}
.fx-bloque h3{font-size:18px;margin:0 0 14px;color:var(--noche)}
.fx-paginas,.fx-obras{margin-top:56px}
.fx-pags{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:14px}
.fx-pags a{display:block;border-radius:4px;overflow:hidden;background:#fff;border:1px solid var(--linea)}
.fx-pags img{width:100%;aspect-ratio:1/1.414;object-fit:cover;display:block}
.fx-pags span{display:block;padding:8px 10px;font-size:13px;color:var(--tinta-2)}
.fx-galeria{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px}
.fx-galeria img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:4px;display:block}
.fx-cta{margin-top:64px;padding:56px 40px;text-align:center;background:var(--noche);color:#fff;border-radius:4px}
.fx-cta h2{color:var(--amarillo);font-size:40px}
.fx-cta p{color:#C9DCEC;margin:0 auto 24px;max-width:560px}
.fx-cta .actions{display:flex;gap:12px;justify-content:center;flex-wrap:wrap}
.fx-cta .btn svg{width:18px;height:18px;fill:currentColor}
.fx-pie{margin:48px 0 0;padding:26px 0;background:var(--noche);color:#C9DCEC;font-size:14px}
.fx-pie .wrap{display:flex;justify-content:space-between;flex-wrap:wrap;gap:12px}
.fx-pie a{color:#fff;font-weight:600}
.nav.fx-nav{position:fixed;top:0;left:0;right:0;background:var(--noche);box-shadow:0 10px 30px -18px rgba(0,0,0,.6)}
.nav.fx-nav .bar{min-height:76px}.nav.fx-nav .brand{padding:5px 10px}.nav.fx-nav .brand img{height:40px}
@media(max-width:900px){.fx-hero,.fx-serie{grid-template-columns:minmax(0,1fr)}.fx-hero .btn{width:100%}.fx-hero-img{order:-1}.fx{padding-top:92px}.fx-tipo{grid-template-columns:90px 1fr}.fx-tipo img{width:90px;height:90px}.fx-cta{padding:36px 20px}.fx-cta h2{font-size:30px}.nav.fx-nav nav>a{display:inline-flex}.nav.fx-nav .burger{display:none}.nav.fx-nav nav{gap:0}.nav.fx-nav nav>a{padding:10px;font-size:15px}.nav.fx-nav .cta-nav{display:inline-flex;min-height:40px;padding:0 14px;font-size:14px;margin-left:4px}.nav.fx-nav .lang-switch{display:none}}
`;

function paginaProducto(k, lang) {
  const { nombre, resumen, foto, cuerpo } = fichaPagina(k);
  const P = lang === 'es' ? '../' : '../../';
  const HOME = lang === 'es' ? P : P + lang;
  const p = PRODUCTOS[k];
  const descEs = (p.intro || resumen || '').slice(0, 300);
  const titleEs = nombre === p.cat ? `${nombre} | ARTAL Dominicana` : `${nombre} — ${p.cat} | ARTAL Dominicana`;
  const linkLang = l => (lang === 'es' ? '' : '../') + (l === 'es' ? '' : l + '/') + k;
  const LD = [{ '@context': 'https://schema.org', '@type': 'Product', name: nombre, description: descEs, image: SITE + '/' + foto,
      brand: { '@type': 'Brand', name: 'ARTAL Dominicana' }, manufacturer: { '@id': SITE + '/#empresa' }, url: urlFicha(lang, k) },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'ARTAL Dominicana', item: urlHome(lang) },
      { '@type': 'ListItem', position: 2, name: nombre, item: urlFicha(lang, k) }] }];
  let h = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${encT(titleEs)}</title>
<meta name="description" content="${encA(descEs)}">
<!--seo-->
${ogTags({ lang, title: titleEs, desc: descEs, url: urlFicha(lang, k), img: SITE + '/' + foto, tipo: 'product' })}
${hreflangs(l => urlFicha(l, k))}
${LD.map(ld).join('\n')}
<!--/seo-->
<link rel="icon" type="image/png" sizes="32x32" href="${P}favicon-32.png">
<link rel="apple-touch-icon" sizes="180x180" href="${P}apple-touch-icon-180.png">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Archivo:ital,wdth,wght@0,75..125,400..900&display=swap" rel="stylesheet">
<link rel="stylesheet" href="${P}estilos.css">
<style>${FX_CSS}</style>
<script async src="https://www.googletagmanager.com/gtag/js?id=G-9YN2RSW01V"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','G-9YN2RSW01V');</script>
</head>
<body>
<header class="nav fx-nav" id="nav">
  <div class="bar">
    <a href="{HOME}" class="brand" aria-label="ARTAL Dominicana, inicio"><img src="${P}logo.png" alt="ARTAL Dominicana"></a>
    <nav id="menu" aria-label="Principal">
      <a href="{HOME}#obra">Proyectos</a>
      <a href="{HOME}#materiales">Productos</a>
      <a href="{HOME}#contacto" class="btn cta-nav">Pedir cotización</a>
      <div class="lang-switch" id="lang-switch">
        <a href="${linkLang('es')}" data-lang="es" class="${lang === 'es' ? 'on' : ''}"><span class="flag">🇩🇴</span><span>ES</span></a>
        <a href="${linkLang('en')}" data-lang="en" class="${lang === 'en' ? 'on' : ''}"><span class="flag">🇺🇸</span><span>EN</span></a>
        <a href="${linkLang('fr')}" data-lang="fr" class="${lang === 'fr' ? 'on' : ''}"><span class="flag">🇫🇷</span><span>FR</span></a>
      </div>
    </nav>
  </div>
</header>
${cuerpo}
<footer class="fx-pie">
  <div class="wrap"><span>© ${new Date().getFullYear()} ARTAL Dominicana SRL · Santo Domingo · Las Terrenas · toda la República Dominicana</span>
  <span><a href="https://wa.me/18492606106" target="_blank" rel="noopener">WhatsApp · +1 (849) 260-6106</a></span></div>
</footer>
<script>
(function(){
  var prod=${JSON.stringify(nombre)};
  var T=${JSON.stringify({ cot: 'Hola ARTAL, me interesa: ', ficha: 'Hola ARTAL, quisiera la ficha técnica de: ' })};
  document.querySelectorAll('.fx-wa').forEach(function(a){
    var txt=a.getAttribute('data-txt')||T[a.dataset.wa]; a.href='https://wa.me/18492606106?text='+encodeURIComponent(txt+document.querySelector('h1').textContent.trim());
    a.addEventListener('click',function(){ if(window.gtag) gtag('event','whatsapp_ficha',{producto:prod,tipo:a.dataset.wa}); });
  });
  document.querySelectorAll('#lang-switch a').forEach(function(a){a.addEventListener('click',function(){try{localStorage.setItem('artal_lang',a.dataset.lang)}catch(e){}});});
})();
</script>
</body>
</html>
`;
  h = h.split('{P}').join(P).split('{HOME}').join(HOME);
  if (lang !== 'es') {
    h = h.replace('<html lang="es">', `<html lang="${lang}">`);
    // texto del mensaje de WhatsApp
    const wt = { cot: I18N[lang]['Hola ARTAL, me interesa: '], ficha: I18N[lang]['Hola ARTAL, quisiera la ficha técnica de: '] };
    if (wt.cot && wt.ficha) h = h.replace(/var T=\{[^}]*\};/, 'var T=' + JSON.stringify(wt) + ';');
    else { trad('Hola ARTAL, me interesa: ', lang, 'ficha ' + k); trad('Hola ARTAL, quisiera la ficha técnica de: ', lang, 'ficha ' + k); }
    h = traducirHTML(h, lang, 'ficha ' + k);
  } else traducirHTML(h, 'es', 'ficha ' + k);
  return h;
}
for (const k of VISIBLES) for (const lang of LANGS) escribir(`fichas/${lang === 'es' ? '' : lang + '/'}${k}.html`, paginaProducto(k, lang));

// ---------- 5. sitemap.xml y robots.txt ----------
const hoy = new Date().toISOString().slice(0, 10);
const urlSet = [urlHome, ...VISIBLES.map(k => l => urlFicha(l, k))];
const sm = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urlSet.flatMap(u => LANGS.map(l => `  <url><loc>${u(l)}</loc><lastmod>${hoy}</lastmod>${LANGS.map(x => `<xhtml:link rel="alternate" hreflang="${x}" href="${u(x)}"/>`).join('')}</url>`)).join('\n')}
</urlset>
`;
escribir('sitemap.xml', sm);
escribir('robots.txt', `User-agent: *\nAllow: /\nDisallow: /_build/\n\nSitemap: ${SITE}/sitemap.xml\n`);

// ---------- 6. informe ----------
// textos que solo aparecen al vuelo (pies de foto de las obras, modal de producto, historias)
for (const o of OBRAS) { if (R.OCULTAR.includes(o.slug)) continue; for (const lang of ['en', 'fr']) { trad(R.nombreDe(o), lang, 'obra ' + o.slug); trad(o.catLabel, lang, 'obra ' + o.slug); (o.caps || []).forEach(c => { const l = R.capLimpia(c); if (l) trad(l, lang, 'pie de foto ' + o.slug); }); } }
for (const [slug, inf] of Object.entries(W.OBRAS_INFO || {})) for (const lang of ['en', 'fr']) ['ubicacion', 'tipo', 'sistemas', 'descripcion'].forEach(c => inf[c] && trad(inf[c], lang, 'obras-info ' + slug));
for (const hh of HISTORIAS) for (const lang of ['en', 'fr']) { trad(hh.titulo, lang, 'historia'); (hh.slides || []).forEach(s => s.cap && trad(s.cap, lang, 'historia')); }
const out = {};
for (const lang of ['en', 'fr']) out[lang] = Object.fromEntries(faltan[lang]);
escribir('_build/faltan-traducciones.json', JSON.stringify(out, null, 1));
console.log(`Listo: index.html, en.html, fr.html, ${VISIBLES.length * 3} fichas (${VISIBLES.join(', ')}), estilos.css, sitemap.xml, robots.txt`);
console.log(`Sin traducción: EN ${faltan.en.size} · FR ${faltan.fr.size}  →  _build/faltan-traducciones.json`);
