/* Plantillas compartidas del sitio (rediseño 2026-12, propuesta B).
   Las usan la página (al cargar) y _build/generar.mjs (que las escribe dentro del HTML para que
   Google, WhatsApp y cualquier lector sin JavaScript vean el portafolio, el Antes/Después y las historias).
   Si cambias una plantilla aquí, vuelve a correr: node sitio-web/_build/generar.mjs */
(function (root) {
  const OCULTAR = ['decoracion'];                 // colecciones retiradas de momento
  const NOMBRE_OVR = {   // nombres de las obras principales (Dylan 2026-12-19)
    'villa-1': 'Villa Mirador', 'villa-2': 'Villa Infinito Azul', 'villa-3': 'Villa Esperanza Residences', 'villa-4': 'Villa Panorama',
    'villa-5': 'Residencial Vista Mar', 'villa-6': 'Villa Reflejo', 'villa-7': 'Plaza & Residencial' };
  const PRINCIPAL = ['villa-4', 'villa-1', 'villa-3', 'villa-5', 'villa-6', 'villa-7', 'villa-2'];
  // Obra que abre la sección en grande y su foto [obra, nº de foto]. Villa 2 nunca va de portada (dueño).
  const DESTACADA = ['villa-4', 11];
  // Portada de cada obra en la rejilla (nº de foto). La Villa 2 usa una foto secundaria, nunca la piscina.
  const PORTADA = { 'villa-1': 14, 'villa-2': 15, 'villa-7': 2 };
  // Una línea por obra para la tarjeta
  const LINEA = {
    'villa-4': 'Correderas E100 negras, muro cortina, fachada fija con ventilación de tubos, espejos y mampara. La corredera de 16 metros vive aquí.',
    'villa-1': 'Correderas, barandas de vidrio, techo de aluminio',
    'villa-3': 'Paños fijos, correderas y puertas',
    'villa-5': 'Correderas, ventanas y pérgolas',
    'villa-6': 'Puerta de entrada a doble altura',
    'villa-7': 'Fachadas de vidrio, correderas y barandas',
    'villa-2': 'Muro cortina, escalera y barandas de vidrio'
  };
  // Antes / Después: ar = proporción del marco (ancho/alto), pos = encuadre de las fotos
  const COMPARACIONES = [
    // sa/oa y sb/ob: escala y origen (transform) de cada foto para que las líneas del antes y del después
    // (pasamanos, suelo, horizonte, puerta) queden a la misma altura y el deslizador muestre una continuidad.
    { a: 'antes-despues/c1a.jpg', b: 'antes-despues/c1b.jpg', la: 'Antes', lb: 'Después', ar: '16/11', pos: '50% 62%', sb: 1.2, ob: '50% 2.7%',
      titulo: 'Baranda de vidrio con base tipo U', desc: 'Una terraza con baranda de madera y columnas de concreto. Quitamos todo y montamos vidrio templado sobre base de aluminio tipo U: la vista completa, sin barrotes.' },
    { a: 'antes-despues/c2a.jpg', b: 'antes-despues/c2b.jpg', la: 'Antes', lb: 'Después', ar: '1/1', pos: '50% 58%', sa: 1.17, oa: '16.5% 50.6%',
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

  const nombreDe = o => NOMBRE_OVR[o.slug] || o.nombre;
  const infoDe = o => ((root.OBRAS_INFO || {})[o.slug]) || {};
  const visibles = OBRAS => (OBRAS || []).filter(o => !OCULTAR.includes(o.slug));
  const principales = OBRAS => PRINCIPAL.map(s => visibles(OBRAS).find(o => o.slug === s)).filter(Boolean);
  const diversas = OBRAS => visibles(OBRAS).filter(o => !PRINCIPAL.includes(o.slug));
  const portadaDe = o => o.fotos[PORTADA[o.slug] !== undefined ? PORTADA[o.slug] : 0] || o.fotos[0];
  const lineaDe = o => LINEA[o.slug] || infoDe(o).sistemas || o.catLabel;

  // Texto alternativo descriptivo: «Villa Mirador — Puerta corrediza E100 · ARTAL Dominicana»
  function altFoto(o, i) {
    const cap = capLimpia(o.caps && o.caps[i]);
    return nombreDe(o) + (cap ? ' — ' + cap : '') + ' · ARTAL Dominicana';
  }
  // Tarjeta de obra (abre la galería al tocar)
  function obraCard(o, extra) {
    const i = PORTADA[o.slug] !== undefined ? PORTADA[o.slug] : 0;
    return `<article class="card-obra tile reveal in${extra ? ' ' + extra : ''}" data-slug="${esc(o.slug)}" tabindex="0" role="button" aria-label="${esc(nombreDe(o))}: ver la galería">
      <img src="${esc(portadaDe(o))}" alt="${esc(altFoto(o, i))}" loading="lazy">
      <div class="tx"><h3>${esc(nombreDe(o))}</h3><p>${esc(lineaDe(o))}</p><span class="count">${camIco}${o.n} ${o.n === 1 ? 'foto' : 'fotos'}</span></div>
    </article>`;
  }
  // La obra destacada, a todo lo ancho
  function obraDestacada(OBRAS) {
    const o = visibles(OBRAS).find(x => x.slug === DESTACADA[0]); if (!o) return '';
    const i = Math.min(DESTACADA[1], o.fotos.length - 1);
    const inf = infoDe(o);
    return `<article class="obra-hero card-obra reveal in" data-slug="${esc(o.slug)}" tabindex="0" role="button" aria-label="${esc(nombreDe(o))}: ver la galería">
      <img src="${esc(o.fotos[i])}" alt="${esc(altFoto(o, i))}" loading="lazy">
      <div class="tx"><div class="wrap"><p class="big">${esc(nombreDe(o))}</p><p class="sub">${esc(LINEA[o.slug] || inf.sistemas || '')}</p><span class="count">${camIco}${o.n} fotos</span></div></div>
    </article>`;
  }
  // Rejilla de la portada: destacada + las cuatro siguientes
  function gridPrincipal(OBRAS) {
    const ps = principales(OBRAS).filter(o => o.slug !== DESTACADA[0]).slice(0, 4);
    return obraDestacada(OBRAS) + `<div class="obra-4">${ps.map(o => obraCard(o)).join('')}</div>`;
  }
  // Todas las obras: las principales y luego las colecciones diversas por grupo
  function gridTodas(OBRAS) {
    const grupos = [], gs = {};
    diversas(OBRAS).forEach(o => { if (gs[o.catLabel] == null) { gs[o.catLabel] = grupos.length; grupos.push({ label: o.catLabel, items: [] }); } grupos[gs[o.catLabel]].items.push(o); });
    return `<div class="obra-group-h"><span>Obras principales</span></div><div class="obra-4">${principales(OBRAS).map(o => obraCard(o)).join('')}</div>`
      + grupos.map(g => `<div class="obra-group-h"><span>${esc(g.label)}</span></div><div class="obra-4">${g.items.map(o => obraCard(o)).join('')}</div>`).join('')
      + `<button type="button" class="card-volver lnk">Ver menos</button>`;
  }
  const gridDiversas = gridTodas;   // compatibilidad con el nombre anterior

  // Antes / Después con deslizador (la foto «después» se descubre arrastrando la línea)
  function adHTML() {
    return COMPARACIONES.map((c, i) => `
    <div class="ad-item reveal in${i === 0 ? ' ad-main' : ''}">
      <div class="ad-cmp" style="--ar:${c.ar};--pos:50%">
        <img class="ad-img ad-a" src="${esc(c.a)}" alt="${esc(c.titulo + ' — ' + c.la)}" loading="lazy" style="object-position:${c.pos}${c.sa ? `;transform:scale(${c.sa});transform-origin:${c.oa}` : ''}" draggable="false">
        <div class="ad-clip"><img class="ad-img ad-b" src="${esc(c.b)}" alt="${esc(c.titulo + ' — ' + c.lb)}" loading="lazy" style="object-position:${c.pos}${c.sb ? `;transform:scale(${c.sb});transform-origin:${c.ob}` : ''}" draggable="false"></div>
        <span class="ad-tag">${esc(c.la)}</span><span class="ad-tag b">${esc(c.lb)}</span>
        <span class="ad-line" aria-hidden="true"><span class="ad-hint i"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></span><span class="ad-knob"><svg viewBox="0 0 24 24"><path d="M9 6l-6 6 6 6M15 6l6 6-6 6"/></svg></span><span class="ad-hint d"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></span></span>
        <input class="ad-range" type="range" min="0" max="100" value="50" aria-label="${esc(c.titulo + ': deslizar para comparar')}">
      </div>
      <div class="ad-cap"><h3>${esc(c.titulo)}</h3><p>${esc(c.desc)}</p></div>
    </div>`).join('');
  }

  function histHTML(H) {
    return (H || []).map((h, i) => `<button class="hist-item" data-i="${i}" type="button">
      <span class="hist-ring"><img src="${esc(h.cover)}" alt="${esc(h.titulo)}" loading="lazy"></span>
      <span class="lbl">${esc(h.titulo)}</span></button>`).join('');
  }

  root.ArtalRender = { OCULTAR, NOMBRE_OVR, DESTACADA, PORTADA, capLimpia, infoDe, PRINCIPAL, COMPARACIONES, esc, nombreDe, visibles, principales, diversas, altFoto,
    portadaDe, lineaDe, obraCard, obraDestacada, gridPrincipal, gridTodas, gridDiversas, adHTML, histHTML };
})(typeof window !== 'undefined' ? window : globalThis);
