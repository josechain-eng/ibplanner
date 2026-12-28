// Borrar varios adjuntos de una vez (28-dic-2026). Antes habia que borrarlos
// uno por uno: Pepe cambia versiones de archivos en Documentos y cada reemplazo
// eran N confirmaciones.
//
// La trampa que motiva esta prueba: removeItem arma la lista nueva a partir de
// `attachments`, la de ESTE render. Llamarla en un bucle para varios archivos
// usa la misma lista vieja cada vuelta, asi que el ultimo onChange pisa a los
// anteriores y solo se borra UNO. Por eso el borrado multiple tiene que armar
// una sola lista nueva, y por eso la regla vive en su propia funcion.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const HTML = fs.readFileSync(path.join(import.meta.dirname, '..', 'LifeBusinessPlanner2026.html'), 'utf8');
const FIN = '\n};\n';
const sacar = (firma) => {
  const i = HTML.indexOf(firma);
  assert.ok(i > 0, 'no encuentro ' + firma + ' en el HTML');
  const win = {};
  new Function('window', HTML.slice(i, HTML.indexOf(FIN, i) + FIN.length))(win);
  return win;
};
const quitar = sacar('window._adjQuitarVarios = function')._adjQuitarVarios;

const lista = () => ([
  { id: 'a1', name: 'contrato-v1.pdf' },
  { id: 'a2', name: 'contrato-v2.pdf' },
  { id: 'a3', name: 'anexo.pdf' },
  { id: 'a4', name: 'foto.jpg' }
]);

test('borra los tres seleccionados de una sola pasada', () => {
  const r = quitar(lista(), ['a1', 'a2', 'a3']);
  assert.deepEqual(r.map(a => a.id), ['a4']);
});

test('los NO seleccionados sobreviven todos (el bug del bucle)', () => {
  // Con el bucle viejo quedaban 3 de 4: cada vuelta partia de la lista vieja.
  const r = quitar(lista(), ['a2']);
  assert.deepEqual(r.map(a => a.id), ['a1', 'a3', 'a4']);
});

test('conserva el orden original', () => {
  const r = quitar(lista(), ['a3']);
  assert.deepEqual(r.map(a => a.id), ['a1', 'a2', 'a4']);
});

test('sin nada seleccionado no borra nada', () => {
  assert.equal(quitar(lista(), []).length, 4);
  assert.equal(quitar(lista(), null).length, 4);
});

test('un id que ya no esta no rompe ni borra de mas', () => {
  const r = quitar(lista(), ['a2', 'fantasma']);
  assert.deepEqual(r.map(a => a.id), ['a1', 'a3', 'a4']);
});

test('sin adjuntos devuelve lista vacia', () => {
  assert.deepEqual(quitar(null, ['a1']), []);
  assert.deepEqual(quitar([], ['a1']), []);
});

test('no muta el arreglo que recibe', () => {
  const orig = lista();
  quitar(orig, ['a1', 'a2']);
  assert.equal(orig.length, 4, 'la lista original no se toca: React compara por referencia');
});

test('una fila sin id no tumba el filtro', () => {
  const r = quitar([{ name: 'rara' }, { id: 'a1' }], ['a1']);
  assert.equal(r.length, 1);
});

// El modo "Elegir" vive dentro del componente de React, asi que se lee del
// fuente igual que saveCampaign en camp_fin_manual.
const MEDIA = (() => {
  const i = HTML.indexOf('var MediaAttachments = function MediaAttachments(');
  assert.ok(i > 0, 'no encuentro MediaAttachments');
  const j = HTML.indexOf('var DocumentsScreen', i);
  return HTML.slice(i, j > 0 ? j : i + 120000);
})();

test('el borrado multiple usa la regla compartida, no un bucle de removeItem', () => {
  assert.ok(/_adjQuitarVarios\s*\(/.test(MEDIA),
    'MediaAttachments tiene que llamar a window._adjQuitarVarios');
  assert.ok(!/elegidos[\s\S]{0,200}forEach[\s\S]{0,120}removeItem\s*\(/.test(MEDIA),
    'borrar en un bucle de removeItem pierde todos menos el ultimo');
});

test('borrar varios tambien los saca de IndexedDB y de la nube', () => {
  const i = MEDIA.indexOf('var borrarElegidos');
  assert.ok(i > 0, 'no encuentro borrarElegidos');
  const fn = MEDIA.slice(i, i + 1200);
  assert.ok(/_lbpIDB\.del/.test(fn), 'el archivo queda ocupando IndexedDB');
  assert.ok(/_lbpCloudFile\.del/.test(fn), 'el archivo queda en la nube y vuelve en el otro aparato');
});

test('pregunta UNA sola vez, con cuantos son', () => {
  const i = MEDIA.indexOf('var borrarElegidos');
  const fn = MEDIA.slice(i, i + 1200);
  const confirmaciones = (fn.match(/_pedirConfirmacionBorrar/g) || []).length;
  assert.equal(confirmaciones, 1, 'una confirmacion para todo el lote, no una por archivo');
  assert.ok(/adjunto/.test(fn), 'la pregunta tiene que decir cuantos adjuntos se borran');
});

test('la X de cada fila sigue estando', () => {
  // No se toca lo que ya funciona: quien borra de a uno sigue teniendo su X.
  const equis = (MEDIA.match(/className:\s*"ar-del"/g) || []).length;
  assert.ok(equis >= 2, 'las dos filas (archivo y enlace) conservan su X, habia ' + equis);
});

test('el boton Elegir aparece solo con 2 o mas adjuntos', () => {
  assert.ok(/attachments\.length\s*>\s*1/.test(MEDIA),
    'con un solo adjunto el boton Elegir no tiene para que estar');
});
