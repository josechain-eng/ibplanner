// Tocar un dia del calendario de la semana tiene que mostrar QUE PASA ese dia, y
// la tarjeta de arriba del tablero tiene que decir cuantas reuniones hay hoy y
// manana. Las dos cosas se apoyan en estas dos funciones puras.
//
// La fecha entra por parametro a proposito: una prueba que la calcule sola
// depende de la zona horaria y puede dejar de poder fallar.
//
// La zona es la de BOLIVIA, no UTC: el corrimiento de un dia que se quiere
// atrapar (pasar "2027-01-01" por `new Date`) en UTC no se nota, y la prueba
// dejaria de poder fallar justo en lo que vino a cuidar.
process.env.TZ = 'America/La_Paz';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(raiz, 'LifeBusinessPlanner2026.html'), 'utf8');

function cuerpo(i) {
  let nivel = 0;
  for (let j = html.indexOf('{', i); j < html.length; j++) {
    if (html[j] === '{') nivel++;
    else if (html[j] === '}' && --nivel === 0) return html.slice(i, j + 1);
  }
  assert.fail('no cierra');
}
function fuenteWindow(nombre) {
  const i = html.indexOf('window.' + nombre + ' = function');
  assert.ok(i > 0, 'no encuentro window.' + nombre);
  return cuerpo(i) + ';\n';
}
const iEv = html.indexOf('window._LBP_EVENTS = [');
assert.ok(iEv > 0, 'no encuentro window._LBP_EVENTS');
const eventos = html.slice(iEv, html.indexOf('\n  ];', iEv) + 4) + ';\n';

const nombres = ['_LBP_FERIADOS_MOVILES', '_lbpEsEfemeride', '_lbpClaveEfemeride',
                 '_lbpPartirReuniones', '_lbpAgendaDelDia', '_lbpReunionesHoyManana'];
const win = new Function(
  'var window = {};\n' + eventos + nombres.map(fuenteWindow).join('') + 'return window;'
)();

const HOY = '2026-12-30';
const MANANA = '2026-12-31';
const REUNIONES = [
  { id: 'a', date: HOY, startTime: '15:00', endTime: '16:00', title: 'Mango despacho' },
  { id: 'b', date: HOY, startTime: '09:30', endTime: '10:00', title: 'Contabilidad' },
  { id: 'c', date: HOY, startTime: '00:00', endTime: '00:00', title: 'Cumpleanos de Chelo' },
  { id: 'd', date: MANANA, startTime: '11:00', endTime: '12:00', title: 'Cierre de mes' },
  { id: 'e', date: '2027-01-05', startTime: '08:00', endTime: '09:00', title: 'Otra semana' }
];

test('el dia trae sus reuniones ordenadas por hora, y solo las de ese dia', () => {
  const ag = win._lbpAgendaDelDia(HOY, REUNIONES);
  assert.deepEqual(ag.reuniones.map((m) => m.id), ['b', 'a']);
});

test('un cumpleanos del dia no se cuela entre las reuniones', () => {
  const ag = win._lbpAgendaDelDia(HOY, REUNIONES);
  assert.deepEqual(ag.efemerides.map((m) => m.id), ['c']);
  assert.ok(!ag.reuniones.some((m) => m.id === 'c'));
});

test('el calendario de feriados y retail del dia tambien sale', () => {
  // 1-ene = Ano Nuevo (feriado fijo), 30-ene = Aniversario Ventura Mall.
  assert.deepEqual(win._lbpAgendaDelDia('2027-01-01', []).eventos.map((e) => e.label), ['Año Nuevo']);
  assert.deepEqual(win._lbpAgendaDelDia('2027-01-30', []).eventos.map((e) => e.label), ['Aniversario Ventura Mall']);
});

test('un feriado movible sale en el anio que corresponde, no en el de otro', () => {
  // Pascua 2027 = 28-mar -> Viernes Santo 26-mar-2027. En 2026 ese dia no es feriado.
  assert.ok(win._lbpAgendaDelDia('2027-03-26', []).eventos.some((e) => e.label === 'Viernes Santo'));
  assert.ok(!win._lbpAgendaDelDia('2026-03-26', []).eventos.some((e) => e.label === 'Viernes Santo'));
});

test('un dia sin nada devuelve las tres listas vacias, no se rompe', () => {
  const ag = win._lbpAgendaDelDia('2026-12-29', REUNIONES);
  assert.deepEqual([ag.reuniones.length, ag.efemerides.length, ag.eventos.length], [0, 0, 0]);
});

test('una fecha que no es fecha no revienta', () => {
  const ag = win._lbpAgendaDelDia('', REUNIONES);
  assert.deepEqual([ag.reuniones.length, ag.efemerides.length, ag.eventos.length], [0, 0, 0]);
});

test('la tarjeta cuenta hoy y manana por separado', () => {
  const r = win._lbpReunionesHoyManana(REUNIONES, HOY);
  assert.equal(r.hoy, 2);
  assert.equal(r.manana, 1);
  assert.equal(r.total, 3);
});

test('un cumpleanos no suma a la cifra de la tarjeta', () => {
  // Las de HOY son 3 en la lista; una es cumpleanos, asi que la cifra es 2.
  assert.equal(win._lbpReunionesHoyManana(REUNIONES, HOY).hoy, 2);
});

test('una reunion cancelada no es una reunion de hoy', () => {
  const con = REUNIONES.concat([{ id: 'x', date: HOY, startTime: '17:00', title: 'Caida', status: 'CANCELLED' }]);
  assert.equal(win._lbpReunionesHoyManana(con, HOY).hoy, 2);
});

test('manana cruza el fin de anio sin perderse', () => {
  const r = win._lbpReunionesHoyManana(
    [{ id: 'z', date: '2027-01-01', startTime: '10:00', title: 'Ano nuevo' }], '2026-12-31');
  assert.equal(r.mananaIso, '2027-01-01');
  assert.equal(r.manana, 1);
});

test('manana cruza el fin de mes sin perderse', () => {
  assert.equal(win._lbpReunionesHoyManana([], '2027-02-28').mananaIso, '2027-03-01');
});
