#!/usr/bin/env node
// Copia los módulos COMPARTIDOS del navegador (ops/*.js) a functions/compartido/*.mjs para que el servidor use
// exactamente el mismo código (motor del costo de obras, regla «misma obra»). Lo corre `firebase deploy` como
// predeploy (firebase.json) y se puede correr a mano: `node functions/sync-compartido.js` · `--check` solo
// comprueba que las copias estén al día (sale con código 1 si no).
// Los .mjs se cargan desde index.js (CommonJS) con `await import()`; por eso se reescriben los imports relativos.
const fs = require('fs'), path = require('path');
const RAIZ = path.resolve(__dirname, '..');
const ARCHIVOS = ['obras-util.js', 'costo-obras.js'];
const DEST = path.join(__dirname, 'compartido');
const check = process.argv.includes('--check');
let cambios = 0;
if (!fs.existsSync(DEST)) fs.mkdirSync(DEST);
for (const a of ARCHIVOS) {
    const src = fs.readFileSync(path.join(RAIZ, 'ops', a), 'utf8');
    const out = '// GENERADO por functions/sync-compartido.js desde ops/' + a + ' — NO EDITAR AQUÍ.\n' + src.replace(/from '\.\/([a-z0-9-]+)\.js'/g, "from './$1.mjs'");
    const dest = path.join(DEST, a.replace(/\.js$/, '.mjs'));
    const actual = fs.existsSync(dest) ? fs.readFileSync(dest, 'utf8') : null;
    if (actual !== out) { cambios++; if (!check) fs.writeFileSync(dest, out); }
}
if (check) { if (cambios) { console.error(`sync-compartido: ${cambios} copia(s) desactualizada(s) en functions/compartido — corre node functions/sync-compartido.js`); process.exit(1); } console.log('sync-compartido: copias al día'); }
else console.log(`sync-compartido: ${cambios} archivo(s) actualizado(s) en functions/compartido`);
