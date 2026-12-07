// Cumpleanos y aniversarios no son reuniones.
// 7-dic-2026: la lista de Reuniones de Pepe tenia 14 "proximas" y 10 eran
// cumpleanos de Google Calendar, varios repetidos (Daza aparecia 4 veces).
// Los duplicados son dos eventos DISTINTOS del mismo cumpleanos en su Google
// ("Chelo - Cumpleanos" de 2024 y "Cumpleanos de Chelo" de 2023), asi que
// juntarlos por el id de Google no alcanza: hay que mirar dia + nombre.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(raiz, 'LifeBusinessPlanner2026.html'), 'utf8');

function fuente(nombre) {
  const ini = html.indexOf('window.' + nombre + ' = function');
  assert.ok(ini > 0, 'no encuentro ' + nombre + ' en el HTML');
  let prof = 0, fin = -1;
  for (let j = html.indexOf('{', ini); j < html.length; j++) {
    const c = html[j];
    if (c === '"' || c === "'") { const q = c; j++; while (j < html.length && html[j] !== q) j += html[j] === '\\' ? 2 : 1; }
    else if (c === '{') prof++;
    else if (c === '}') { prof--; if (prof === 0) { fin = j + 1; break; } }
  }
  assert.ok(fin > 0, nombre + ' quedo sin cerrar');
  return html.slice(html.indexOf('function', ini), fin);
}

// Las tres funciones se llaman entre si por window., asi que se cargan juntas
// en un mismo window de mentira: probar una sola, aislada, no las ejercita.
function cargar() {
  const window = {};
  for (const n of ['_lbpEsEfemeride', '_lbpClaveEfemeride', '_lbpPartirReuniones', '_lbpFechaCorta', '_lbpEfemerideRepetida']) {
    eval('window[n] = ' + fuente(n) + ';');
  }
  return window;
}
const sacar = (nombre) => cargar()[nombre];

const dia = (title, date, startTime = '00:00', endTime = '00:00') => ({ id: title + date, title, date, startTime, endTime });

test('un cumpleanos de dia entero es efemeride; una reunion no', () => {
  const es = sacar('_lbpEsEfemeride');
  assert.equal(es(dia('Chelo - Cumpleanos', '2027-01-30')), true);
  assert.equal(es(dia('Cumpleaños de Chelo', '2027-01-30')), true);
  assert.equal(es(dia('Daza Cumpleaños', '2027-02-03', '05:00', '23:55')), true, 'ocupa el dia entero igual');
  assert.equal(es(dia('Aniversario', '2027-01-15')), true);
  assert.equal(es(dia('Reunion con Lilibeth Quiroga', '2026-12-08', '16:00', '17:00')), false);
});

test('una reunion DE VERDAD sobre un aniversario no se va de la lista', () => {
  // La trampa: filtrar solo por el titulo se llevaria una reunion real.
  const es = sacar('_lbpEsEfemeride');
  assert.equal(es(dia('Aniversario Ventura Mall - reunion', '2027-01-30', '15:00', '16:00')), false);
});

test('junta el mismo cumpleanos escrito de dos formas', () => {
  const partir = sacar('_lbpPartirReuniones');
  const r = partir([dia('Chelo - Cumpleanos', '2027-01-30'), dia('Cumpleaños de Chelo', '2027-01-30')]);
  assert.equal(r.efemerides.length, 1, 'tendria que quedar una sola');
  assert.equal(r.reuniones.length, 0);
});

test('junta las cuatro copias de Daza', () => {
  const partir = sacar('_lbpPartirReuniones');
  const r = partir([
    dia('Daza - Cumpleaños', '2027-02-03'),
    dia('Daza Cumpleaños', '2027-02-03', '05:00', '23:55'),
    dia('Daza Cumpleaños', '2027-02-03', '05:00', '23:55'),
    dia('Daza Cumpleaños', '2027-02-03', '05:00', '23:55')
  ]);
  assert.equal(r.efemerides.length, 1);
});

test('dos personas distintas el mismo dia son dos', () => {
  // La trampa: juntar solo por fecha borraria un cumpleanos de verdad.
  const partir = sacar('_lbpPartirReuniones');
  const r = partir([dia('Chelo - Cumpleaños', '2027-01-30'), dia('Cumpleaños de Daza', '2027-01-30')]);
  assert.equal(r.efemerides.length, 2);
});

test('la misma persona en dos fechas son dos', () => {
  // La trampa: juntar solo por nombre dejaria el Aniversario mensual en uno solo.
  const partir = sacar('_lbpPartirReuniones');
  const r = partir([dia('Aniversario', '2026-12-15'), dia('Aniversario', '2027-01-15')]);
  assert.equal(r.efemerides.length, 2);
});

test('las reuniones de verdad quedan intactas y en orden', () => {
  const partir = sacar('_lbpPartirReuniones');
  const reales = [
    dia('Reunion con Jorge Mendez', '2026-12-07', '16:00', '17:00'),
    dia('Reunion con Lilibeth Quiroga', '2026-12-08', '16:00', '17:00')
  ];
  const r = partir([reales[0], dia('Chelo - Cumpleaños', '2027-01-30'), reales[1]]);
  assert.deepEqual(r.reuniones.map(m => m.title), reales.map(m => m.title));
  assert.equal(r.efemerides.length, 1);
});

test('las efemerides salen ordenadas por fecha', () => {
  const partir = sacar('_lbpPartirReuniones');
  const r = partir([dia('Daza - Cumpleaños', '2027-02-03'), dia('Chelo - Cumpleaños', '2027-01-30'), dia('Aniversario', '2026-12-15')]);
  assert.deepEqual(r.efemerides.map(m => m.date), ['2026-12-15', '2027-01-30', '2027-02-03']);
});

test('sin lista no revienta', () => {
  const r = sacar('_lbpPartirReuniones')(undefined);
  assert.deepEqual(r.reuniones, []);
  assert.deepEqual(r.efemerides, []);
});

test('la pantalla reparte ANTES de las pestanas', () => {
  // Si repartiera despues, los cumpleanos pasados llenarian Archivadas.
  const i = html.indexOf('var MeetingsScreen = function MeetingsScreen');
  const bloque = html.slice(i, i + 40000);
  const rep = bloque.indexOf('window._lbpPartirReuniones(');
  const pes = bloque.indexOf('window._lbpReunionesPorPestana(');
  assert.ok(rep > 0, 'MeetingsScreen no reparte las efemerides');
  assert.ok(rep < pes, 'las efemerides tienen que salir antes de repartir por pestana');
  assert.ok(/_lbpReunionesPorPestana\(\s*_m[A-Za-z]*\.reuniones/.test(bloque),
            'las pestanas deberian recibir SOLO las reuniones');
});

test('la tira de cumpleanos muestra solo los que vienen', () => {
  const i = html.indexOf('var MeetingsScreen = function MeetingsScreen');
  const bloque = html.slice(i, i + 40000);
  assert.ok(/efemerides\.filter\(function\s*\(?m\)?\s*\{\s*return m\.date >= /.test(bloque),
            'la tira deberia dejar fuera los cumpleanos ya pasados');
});

test('la guardia del import corta un cumpleanos que ya esta', () => {
  const rep = sacar('_lbpEfemerideRepetida');
  const yaEsta = [dia('Chelo - Cumpleanos', '2027-01-30')];
  assert.equal(rep(yaEsta, dia('Cumplea\u00f1os de Chelo', '2027-01-30')), true, 'es el mismo cumpleanos');
  assert.equal(rep(yaEsta, dia('Cumplea\u00f1os de Chelo', '2027-01-31')), false, 'otro dia es otro evento');
  assert.equal(rep(yaEsta, dia('Cumplea\u00f1os de Daza', '2027-01-30')), false, 'otra persona, el mismo dia');
  assert.equal(rep([], dia('Chelo - Cumpleanos', '2027-01-30')), false, 'lista vacia');
});

test('la guardia NO toca dos reuniones de verdad iguales el mismo dia', () => {
  // La trampa: juntar por dia + titulo sin mirar si es efemeride borraria la
  // segunda mitad de una reunion partida en dos bloques.
  const rep = sacar('_lbpEfemerideRepetida');
  const r = dia('Reunion Mensual Bolivia', '2026-12-02', '09:00', '10:00');
  assert.equal(rep([r], r), false);
});

test('el import de Google llama a la guardia antes de meterla en la lista', () => {
  const i = html.indexOf('window._gcalPull = function');
  const bloque = html.slice(i, i + 4000);
  const guarda = bloque.indexOf('window._lbpEfemerideRepetida(existing, _cand)) return;');
  const push = bloque.indexOf('existing.push');
  assert.ok(guarda > 0, 'el import no usa la guardia');
  assert.ok(guarda < push, 'la guardia tiene que estar antes del push');
});

test('la fecha corta no se corre un dia', () => {
  // Pasar "2027-01-30" por Date() lo lee como UTC y en Bolivia da el 29.
  const corta = sacar('_lbpFechaCorta');
  assert.equal(corta('2027-01-30'), '30 ene');
  assert.equal(corta('2027-02-03'), '3 feb');
  assert.equal(corta('2026-12-15'), '15 dic');
  assert.equal(corta('cualquier cosa'), 'cualquier cosa');
});

test('la fecha corta da lo mismo en Bolivia que en UTC', () => {
  // Sin esto, una version hecha con Date() pasaria la prueba de arriba (la
  // suite corre en TZ=UTC) y en el celular de Pepe mostraria el dia anterior.
  const corta = sacar('_lbpFechaCorta');
  const antes = process.env.TZ;
  try {
    process.env.TZ = 'America/La_Paz';
    assert.equal(corta('2027-01-30'), '30 ene');
    assert.equal(corta('2027-02-03'), '3 feb');
  } finally {
    process.env.TZ = antes;
  }
});

test('un almuerzo DE cumpleanos si entra, aunque el cumpleanos ya este', () => {
  // La trampa: si la guardia no mira primero que el candidato sea efemeride,
  // una reunion real de 12 a 14 el dia del cumpleanos se descarta por repetida.
  const rep = sacar('_lbpEfemerideRepetida');
  const yaEsta = [dia('Chelo - Cumpleanos', '2027-01-30')];
  const almuerzo = dia('Cumpleaños de Chelo', '2027-01-30', '12:00', '14:00');
  assert.equal(rep(yaEsta, almuerzo), false);
});
