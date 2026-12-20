/* FICHA DE CADA OBRA — se llena a mano (todo es opcional; lo que quede vacío no se muestra).
 *   ubicacion   : (Dylan 2026-12-19: no se publica la ubicación; dejar vacío)
 *   tipo        : tipo de obra, p. ej. "Villa privada", "Edificio de apartamentos", "Hotel"
 *   sistemas    : lo que se instaló, p. ej. "Correderas E100 y E200, barandas de vidrio, muro cortina"
 *   descripcion : 1 o 2 frases sobre la obra (lo que pidió el cliente y la solución)
 * Las fotos de cada obra van en obras/<carpeta>/ y se listan en obras-data.js.
 * Después de editar este archivo:  node sitio-web/_build/generar.mjs  (actualiza las páginas en español, inglés y francés).
 * Si escribes ubicación, tipo, sistemas o descripción, agrega su traducción en i18n.js (o pídela). */
window.OBRAS_INFO = {
  'villa-1': { ubicacion: '', tipo: "Villa privada con vista a la montaña", sistemas: "Correderas E70 y E100 de 2, 4 y 8 hojas, barandas de vidrio en terraza y escalera, y techo de aluminio", descripcion: '' },   // Villa Mirador
  'villa-2': { ubicacion: '', tipo: "Villa privada frente al mar", sistemas: "Escalera con huellas y baranda de vidrio, muro cortina gris grafito, puertas y ventanas corredizas E70 y E100, puertas corredizas empotradas (galandaje), puertas plegables y piscina con pared de vidrio", descripcion: '' },   // Villa Infinito Azul
  'villa-3': { ubicacion: '', tipo: "Villa con vista al mar", sistemas: "Puertas corredizas E200, barandas de vidrio, muro cortina y celosía de sombra para la piscina", descripcion: '' },   // Villa Esperanza Residences
  'villa-4': { ubicacion: '', tipo: "Villa privada en la montaña", sistemas: "Correderas E100 negras (una de 8 hojas y 16 m), muro cortina, fachada fija, ventilación con tubos de aluminio, espejos y mampara", descripcion: '' },   // Villa Panorama
  'villa-5': { ubicacion: '', tipo: "Villas en residencial", sistemas: "Correderas E70 gris grafito, ventanas oscilobatientes y barandas de vidrio", descripcion: '' },   // Residencial Vista Mar
  'villa-6': { ubicacion: '', tipo: "Villa privada", sistemas: "Correderas E100 negro mate, vidrio reflectivo, fachada de entrada en muro cortina y puerta de aluminio", descripcion: '' },   // Villa Reflejo
  'villa-7': { ubicacion: '', tipo: "Plaza comercial y residencial", sistemas: "Fachadas de vidrio flotante en la plaza, correderas E70 blancas en los apartamentos, correderas E70 y E100 gris grafito y barandas de vidrio en el residencial", descripcion: '' },   // Plaza & Residencial
};
