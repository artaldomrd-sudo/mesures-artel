/* FICHA DE CADA OBRA — se llena a mano (todo es opcional; lo que quede vacío no se muestra).
 *   ubicacion   : dónde está la obra, p. ej. "Las Terrenas, Samaná"
 *   tipo        : tipo de obra, p. ej. "Villa privada", "Edificio de apartamentos", "Hotel"
 *   sistemas    : lo que se instaló, p. ej. "Correderas E100 y E200, barandas de vidrio, muro cortina"
 *   descripcion : 1 o 2 frases sobre la obra (lo que pidió el cliente y la solución)
 * Las fotos de cada obra van en obras/<carpeta>/ y se listan en obras-data.js.
 * Después de editar este archivo:  node sitio-web/_build/generar.mjs  (actualiza las páginas en español, inglés y francés).
 * Si escribes ubicación, tipo, sistemas o descripción, agrega su traducción en i18n.js (o pídela). */
window.OBRAS_INFO = {
  'villa-1': { ubicacion: '', tipo: '', sistemas: '', descripcion: '' },   // Villa frente al mar
  'villa-2': { ubicacion: '', tipo: '', sistemas: '', descripcion: '' },   // Villa contemporánea
  'villa-3': { ubicacion: '', tipo: '', sistemas: '', descripcion: '' },   // Residencia moderna
  'villa-4': { ubicacion: '', tipo: '', sistemas: '', descripcion: '' },   // Villa panorámica
  'villa-5': { ubicacion: '', tipo: '', sistemas: '', descripcion: '' },   // Villa con pérgola
  'villa-6': { ubicacion: '', tipo: '', sistemas: '', descripcion: '' },   // Residencia minimalista
  'villa-7': { ubicacion: '', tipo: '', sistemas: '', descripcion: '' },   // Edificios
};
