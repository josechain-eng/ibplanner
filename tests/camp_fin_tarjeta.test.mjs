// La tarjeta tiene que MARCAR la campana a la que le falta la fecha de fin.
// El candado vive en _campAplicar (camp_aplicar.test.mjs): sin fin no se
// guarda. Pero un candado que no avisa se lee como "se guardo y no aparece":
// por eso el aviso se calcula del valor que Pepe esta editando -- no de una
// bandera del servidor, que no cambia al tipear -- y desaparece solo cuando
// completa la fecha.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const HTML = fs.readFileSync(path.join(import.meta.dirname, '..', 'LifeBusinessPlanner2026.html'), 'utf8');
const i = HTML.indexOf('var CampanasCorreo = function');
assert.ok(i > 0, 'no encuentro el componente');
const COMP = HTML.slice(i, HTML.indexOf('var CampaignsScreen = function', i));

test('avisa cuando falta la fecha de fin', () => {
  assert.match(COMP, /Falta la fecha de fin/);
});

test('el aviso sale del valor editado, no de una bandera del servidor', () => {
  const j = COMP.indexOf('Falta la fecha de fin');
  const antes = COMP.slice(Math.max(0, j - 300), j);
  assert.match(antes, /a\.campana&&\(a\.campana\.dateEnd\|\|a\.campana\.endDate\)/,
    'la condicion tiene que leer el dateEnd (o el endDate viejo) de la propuesta');
  assert.match(antes, /a\.tipo===.nueva./, 'solo aplica a las campanas nuevas');
});

test('el aviso dice que esa campana no se guarda', () => {
  const j = COMP.indexOf('Falta la fecha de fin');
  assert.match(COMP.slice(j, j + 260), /no se guarda/);
});

test('sigue avisando por la fecha de inicio', () => {
  assert.match(COMP, /Falta la fecha de inicio/);
});
