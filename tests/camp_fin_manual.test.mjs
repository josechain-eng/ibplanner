// El candado de la fecha de fin, por la otra puerta: el formulario manual de
// la pantalla Campanas (el que se abre con "+ Nueva" o con "Editar"). Hasta
// el 23-dic-2026 solo exigia el nombre, asi que a mano se podia guardar una
// campana sin fin -- el mismo agujero por el que el Black Friday 2025 estuvo
// trece meses repartiendo 30% en Mango LP y 25% en Chillibeans, porque
// _campVigencia devuelve ACTIVA para siempre cuando no hay fin.
// La regla vive en una sola funcion, window._campSinFin, que usan las dos
// puertas: _campAplicar (correo) y saveCampaign (manual).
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
const sinFin = sacar('window._campSinFin = function')._campSinFin;

test('una campana sin fecha de fin no pasa', () => {
  assert.equal(sinFin({ name: 'X', dateStart: '2026-12-01', dateEnd: '' }), true);
});

test('tampoco si el fin viene solo con espacios', () => {
  assert.equal(sinFin({ name: 'X', dateStart: '2026-12-01', dateEnd: '   ' }), true);
});

test('tampoco si el campo no existe', () => {
  assert.equal(sinFin({ name: 'X', dateStart: '2026-12-01' }), true);
});

test('con fecha de fin pasa', () => {
  assert.equal(sinFin({ name: 'X', dateStart: '2026-12-01', dateEnd: '2026-12-31' }), false);
});

test('el fin guardado como endDate (campanas viejas) tambien vale', () => {
  assert.equal(sinFin({ name: 'X', dateStart: '2026-12-01', endDate: '2026-12-31' }), false);
});

test('sin campana no hay fin', () => {
  assert.equal(sinFin(null), true);
  assert.equal(sinFin(undefined), true);
});

// El formulario manual: su guardia se lee del fuente, porque saveCampaign
// vive dentro del componente de React y no se puede extraer como las window.*
const MANUAL = (() => {
  const i = HTML.indexOf('var saveCampaign = function() {');
  assert.ok(i > 0, 'no encuentro el saveCampaign del formulario manual');
  return HTML.slice(i, HTML.indexOf('\n  };\n', i));
})();

test('el formulario manual no guarda sin fecha de fin', () => {
  assert.ok(/_campSinFin\s*\(\s*cForm\s*\)/.test(MANUAL),
    'saveCampaign tiene que preguntarle a _campSinFin por lo que se esta editando');
  assert.ok(/fecha de fin/i.test(MANUAL), 'el aviso tiene que nombrar la fecha de fin');
  assert.ok(/return;/.test(MANUAL), 'tiene que cortar el guardado');
});

test('el formulario manual sigue exigiendo el nombre', () => {
  assert.ok(/cForm\.name\.trim\(\)/.test(MANUAL));
});

test('_campAplicar usa la misma regla, no una copia', () => {
  const i = HTML.indexOf('window._campAplicar = function');
  const cuerpo = HTML.slice(i, HTML.indexOf(FIN, i));
  assert.ok(/_campSinFin\s*\(/.test(cuerpo),
    'la puerta del correo tiene que usar _campSinFin tambien');
});
