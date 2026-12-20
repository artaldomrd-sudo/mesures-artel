/* Plantillas compartidas del sitio.
   Las usan la página (al cargar) y _build/generar.mjs (que las escribe dentro del HTML para que
   Google, WhatsApp y cualquier lector sin JavaScript vean el portafolio, el Antes/Después y las historias).
   Si cambias una plantilla aquí, vuelve a correr: node sitio-web/_build/generar.mjs */
(function (root) {
  const OCULTAR = ['decoracion'];                 // colecciones retiradas de momento
  const NOMBRE_OVR = {   // nombres de las obras principales (Dylan 2026-12-19)
    'villa-1': 'Villa Mirador', 'villa-2': 'Villa Infinito Azul', 'villa-3': 'Villa Esperanza Residences', 'villa-4': 'Villa Panorama',
    'villa-5': 'Residencial Vista Mar', 'villa-6': 'Villa Reflejo', 'villa-7': 'Plaza & Residencial' };  // renombres
  const PRINCIPAL = ['villa-1', 'villa-2', 'villa-3', 'villa-4', 'villa-5', 'villa-6', 'villa-7'];
  // Vitrina del hero: [obra, nº de foto, nombre]
  const SHOW = [['villa-2', 0, ''], ['villa-5', 0, ''], ['villa-4', 0, ''], ['villa-3', 0, ''], ['villa-6', 0, ''], ['puertas-corredizas-e100', 0, 'Puertas corredizas E100']];   // '' = el nombre de la obra
  // Antes / Después: ar = proporción del marco (ancho/alto), pos = encuadre de las fotos
  const COMPARACIONES = [
    { a: 'antes-despues/c1a.jpg', b: 'antes-despues/c1b.jpg', la: 'Antes', lb: 'Después', ar: '1/1', pos: '50% 62%',
      titulo: 'Baranda de vidrio con base tipo U', desc: 'De baranda de madera con columnas de concreto a baranda de vidrio con base tipo U.' },
    { a: 'antes-despues/c2a.jpg', b: 'antes-despues/c2b.jpg', la: 'Antes', lb: 'Después', ar: '1/1', pos: '50% 58%',
      titulo: 'Puerta de aluminio con divisiones + techo', desc: 'De una puerta de madera a una puerta de aluminio con divisiones y techo.' },
    { a: 'antes-despues/c3a.jpg', b: 'antes-despues/c3b.jpg', la: 'Abierta', lb: 'Cerrada', ar: '1/1', pos: '55% 50%',
      titulo: 'Corredera E100 de esquina', desc: 'La misma corredera de esquina, mostrada abierta y cerrada.' }
  ];

  // Pies de foto: salen del nombre del archivo; aquí se limpian para la galería y el texto alternativo.
  // '' = sin pie (nombres internos de la obra, capturas de pantalla).
  const CAP_LIMPIO = {
    'Mahana': '', 'Mahina': '', 'Altea': '', 'Villacoson': '', 'Villaalain': '', 'Portada': '', 'Portadaseccion': '',
    'Fachada baño': 'Fachada del baño', 'Barandas': 'Barandas de vidrio', 'Baranda terraza': 'Baranda de la terraza', 'Baranda detalles': 'Detalle de baranda',
    'Escalera': 'Escalera con baranda de vidrio', 'Fachada Escalera': 'Fachada de la escalera', 'Puerta corrediza 4 hojas': 'Puerta corrediza de 4 hojas',
    'Puerta corrediza 2 hojas E100': 'Puerta corrediza E100 de 2 hojas', 'Puerta corrediza 4 hojas E100': 'Puerta corrediza E100 de 4 hojas',
    'Puerta corrediza sala': 'Puerta corrediza del salón', 'Techo Aluminio': 'Techo de aluminio', 'Terraza fachada': 'Fachada de la terraza',
    'Baranda de vidrio Escalera huellas de vidrio': 'Escalera con huellas y baranda de vidrio', 'Baranda murocortina': 'Baranda y muro cortina',
    'Carbonita escalera zoom': 'Detalle de escalera con baranda de vidrio', 'Carbonita piscina': 'Piscina', 'Carbonita plegable galandage': 'Puerta plegable',
    'Carbonita plegable soufflet': 'Ventana soufflet', 'Escaleras huellas de vidrio': 'Escalera con huellas de vidrio', 'Frente Villa': 'Fachada principal',
    'Puertas corredizas Muro cortina gris grafito': 'Puertas corredizas y muro cortina gris grafito',
    'Espejos mampara y fachada fija con ventilacion superior': 'Espejos, mampara y fachada fija con ventilación superior',
    'Puerta corredera E100 con ventilacion superior': 'Puerta corrediza E100 con ventilación superior', 'Puerta corrediza 8 hojas 16 metros': 'Puerta corrediza de 8 hojas y 16 metros',
    'Vista aerea puertas correderas E100 negra': 'Vista aérea · puertas corredizas E100 negras', 'Plaza sabrina aereo': 'Plaza comercial · vista aérea',
    'Plaza sabrinaaereo': 'Plaza comercial · vista aérea', 'Residencial plazasabrina': 'Residencial', 'Residencial sabrinaaereo': 'Residencial · vista aérea',
    'Residencialsabrina': 'Residencial', 'Puerta E70 y Fachada superior': 'Puerta E70 con fachada superior', 'Corrediza E70': 'Corredera E70',
    'E70 Blanca': 'Corredera E70 blanca', 'E70 negra con ventilacion': 'Corredera E70 negra con ventilación', 'Puerta fachada': 'Puerta de fachada',
    'Puerta con divisiones Blancas': 'Puerta con divisiones blancas', 'Puerta de servicio ventilacion Blanca': 'Puerta de servicio con ventilación, blanca',
    'Puerta local basura': 'Puerta del cuarto de basura', 'Puerta ventilacion color grafito': 'Puerta con ventilación, color grafito',
    'Puerta Ventilacion+cerradura inteligente': 'Puerta con ventilación y cerradura inteligente', 'Puertacondivisiones': 'Puerta con divisiones',
    'Puertadivisiones': 'Puerta con divisiones', 'PuertaTitan': 'Puerta Titán', 'Puerta suspendida con parte fija+ Mampara de ducha': 'Puerta suspendida con fijo y mampara de ducha',
    'Viñera': 'Cava de vinos de vidrio', 'Puerta corrediza 4 hojas Frente': 'Puerta corrediza de 4 hojas, vista frontal',
    'Puerta corrediza 4 hojas lateral': 'Puerta corrediza de 4 hojas, vista lateral', 'Puerta pocket door 4 hojas': 'Puerta corrediza empotrada (pocket) de 4 hojas',
    'E100': 'Corredera E100', 'Estructura': 'Estructura de aluminio', 'Estructuramurocortina': 'Estructura de muro cortina', 'Murocortina': 'Muro cortina',
    'Palillera mahina': 'Celosía de aluminio', 'Palillera Mahina': 'Celosía de aluminio', 'Techo perfileria muro cortina color grafito': 'Techo con perfilería de muro cortina gris grafito',
    'Techoalu': 'Techo de aluminio', 'Techoreflectivo': 'Techo de vidrio reflectivo', 'Fachada tubos': 'Fachada de tubos de aluminio', 'Tubos estructura': 'Estructura de tubos de aluminio',
    'Shutter negro': 'Shutter negro', 'Esquina en perfileria de muro cortina': 'Esquina en perfilería de muro cortina', 'Shutter 6 metros de ancho': 'Shutter de 6 metros de ancho', 'Tu proyecto en mente ?': '¿Tienes un proyecto en mente?'
  };
  function capLimpia(c) {
    c = String(c || '').normalize('NFC').trim();
    if (!c || /^Captura de pantalla/i.test(c)) return '';
    if (CAP_LIMPIO[c] !== undefined) return CAP_LIMPIO[c];
    const sin = c.replace(/(\s+\d+|(?<=[a-z])\d+)$/, '').trim();   // «Mahana1», «Barandas 1» → sin número; «E100» se queda
    if (CAP_LIMPIO[sin] !== undefined) return CAP_LIMPIO[sin];
    return sin;
  }
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const camIco = '<svg viewBox="0 0 24 24"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>';
  const gridIco = '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>';

  const nombreDe = o => NOMBRE_OVR[o.slug] || o.nombre;
  // ficha de la obra (obras-info.js, se llena a mano)
  const infoDe = o => ((root.OBRAS_INFO || {})[o.slug]) || {};
  const visibles = OBRAS => (OBRAS || []).filter(o => !OCULTAR.includes(o.slug));
  const principales = OBRAS => PRINCIPAL.map(s => visibles(OBRAS).find(o => o.slug === s)).filter(Boolean);
  const diversas = OBRAS => visibles(OBRAS).filter(o => !PRINCIPAL.includes(o.slug));

  // Texto alternativo descriptivo: «Villa frente al mar — Puerta corrediza E100 · ARTAL Dominicana»
  function altFoto(o, i) {
    const cap = capLimpia(o.caps && o.caps[i]);
    return nombreDe(o) + (cap ? ' — ' + cap : '') + ' · ARTAL Dominicana';
  }
  function obraCard(o) {
    return `<article class="card-obra reveal in" data-slug="${esc(o.slug)}">
      <img class="ph" src="${esc(o.fotos[0])}" alt="${esc(altFoto(o, 0))}" loading="lazy">
      <div class="glass-sheen"></div>
      <div class="meta">
        <span class="tag">${esc(o.catLabel)}</span>
        <h3>${esc(nombreDe(o))}</h3>${infoDe(o).tipo ? `
        <span class="loc">${esc(infoDe(o).tipo)}</span>` : ''}
        <span class="count">${camIco}${o.n} <span>${o.n === 1 ? 'foto' : 'fotos'}</span></span>
      </div>
    </article>`;
  }
  function diversasCard(OBRAS) {
    const dv = diversas(OBRAS);
    const cov = (visibles(OBRAS).find(o => o.slug === 'fachadas-techos') || dv[0] || {}).fotos;
    if (!cov) return '';
    return `<article class="card-obra card-diversas reveal in">
      <img class="ph" src="${esc(cov[0])}" alt="Realizaciones diversas de ARTAL Dominicana" loading="lazy">
      <div class="glass-sheen"></div>
      <div class="meta">
        <span class="tag">Más trabajos</span>
        <h3>Realizaciones diversas</h3>
        <span class="count">${gridIco}${dv.length} <span>colecciones</span></span>
      </div>
    </article>`;
  }
  function gridPrincipal(OBRAS) { return principales(OBRAS).map(obraCard).join('') + diversasCard(OBRAS); }
  function gridDiversas(OBRAS) {
    const grupos = [], gs = {};
    diversas(OBRAS).forEach(o => { if (gs[o.catLabel] == null) { gs[o.catLabel] = grupos.length; grupos.push({ label: o.catLabel, items: [] }); } grupos[gs[o.catLabel]].items.push(o); });
    return `<button type="button" class="card-volver"><svg viewBox="0 0 24 24"><path d="M19 12H5M11 18l-6-6 6-6"/></svg> Volver a proyectos</button>`
      + grupos.map(g => `<div class="obra-group-h"><span class="dot"></span>${esc(g.label)}</div>` + g.items.map(obraCard).join('')).join('');
  }

  // Antes / Después con deslizador (la foto «después» se descubre arrastrando la línea)
  function adHTML() {
    return COMPARACIONES.map((c, i) => `
    <div class="ad-item glass reveal in">
      <div class="ad-cmp" style="--ar:${c.ar};--pos:50%">
        <img class="ad-img ad-a" src="${esc(c.a)}" alt="${esc(c.titulo + ' — ' + c.la)}" loading="lazy" style="object-position:${c.pos}">
        <div class="ad-clip"><img class="ad-img ad-b" src="${esc(c.b)}" alt="${esc(c.titulo + ' — ' + c.lb)}" loading="lazy" style="object-position:${c.pos}"></div>
        <span class="ad-tag">${esc(c.la)}</span><span class="ad-tag b">${esc(c.lb)}</span>
        <span class="ad-line" aria-hidden="true"><span class="ad-knob"><svg viewBox="0 0 24 24"><path d="M9 6l-6 6 6 6M15 6l6 6-6 6"/></svg></span></span>
        <input class="ad-range" type="range" min="0" max="100" value="50" aria-label="${esc(c.titulo + ': deslizar para comparar')}">
      </div>
      <div class="ad-cap"><h4>${esc(c.titulo)}</h4><p>${esc(c.desc)}</p></div>
    </div>`).join('');
  }

  function histHTML(H) {
    return (H || []).map((h, i) => `<button class="hist-item" data-i="${i}">
      <span class="hist-ring"><img src="${esc(h.cover)}" alt="${esc(h.titulo)}" loading="lazy"></span>
      <span class="lbl">${esc(h.titulo)}</span></button>`).join('');
  }

  function heroItems(OBRAS) {
    const ALL = visibles(OBRAS);
    return SHOW.map(([slug, i, nom]) => { const o = ALL.find(x => x.slug === slug); return o ? { o, src: o.fotos[i] || o.fotos[0], nom: nom || nombreDe(o) } : null; }).filter(Boolean);
  }
  function heroSlides(OBRAS) {
    return heroItems(OBRAS).map((it, i) => `<figure class="hs-slide${i === 0 ? ' on' : ''}"><img src="${esc(it.src)}" alt="${esc(it.nom + ' · ARTAL Dominicana')}" ${i ? 'loading="lazy"' : 'fetchpriority="high"'}></figure>`).join('');
  }
  function heroDots(OBRAS) {
    return heroItems(OBRAS).map((_, i) => `<button type="button" aria-label="Foto ${i + 1}"${i === 0 ? ' class="on"' : ''}></button>`).join('');
  }

  root.ArtalRender = { OCULTAR, NOMBRE_OVR, capLimpia, infoDe, PRINCIPAL, SHOW, COMPARACIONES, esc, nombreDe, visibles, principales, diversas, altFoto,
    obraCard, diversasCard, gridPrincipal, gridDiversas, adHTML, histHTML, heroItems, heroSlides, heroDots };
})(typeof window !== 'undefined' ? window : globalThis);
