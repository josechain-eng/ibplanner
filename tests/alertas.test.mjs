// Las seis reglas de alerta del Home, como funcion pura (window._lbpAlertas).
// La funcion y sus ayudantes de aduana se extraen del HTML y se ejecutan de verdad.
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
function declarada(nombre) {
  const i = html.indexOf('function ' + nombre + '(');
  assert.ok(i > 0, 'no encuentro function ' + nombre);
  return cuerpo(i);
}
const i = html.indexOf('window._lbpAlertas = function');
assert.ok(i > 0, 'no encuentro window._lbpAlertas');
function enWindow(nombre) {
  const j = html.indexOf('window.' + nombre + ' = function');
  assert.ok(j > 0, 'no encuentro window.' + nombre);
  return cuerpo(j) + ';';
}
// _lbpAlertas usa los fondos calculados por el mismo camino que la ficha (_despTributos):
// si hay fondo para la operacion manda ese, si no el escrito a mano.
const win = new Function(
  'var window = {};\n' +
  ['_impNum', '_impDiasLimite', '_impLimiteTexto', '_impAutoriz', '_impHoy'].map(declarada).join('\n') + '\n' +
  ['_despBs', '_despFecha', '_despClaveOp', '_despFondoDe', '_despFondoVista', '_despTributos'].map(enWindow).join('\n') + '\n' +
  cuerpo(i) + ';\nreturn window;')();

// ── Ayudantes: hora local siempre (nunca toISOString) ──
const ahora = new Date(2026, 10, 23, 15, 0, 0).getTime();
const DIA = 86400000;
const p2 = (n) => String(n).padStart(2, '0');
function localIso(ms) {
  const d = new Date(ms);
  return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) +
    'T' + p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':00';
}
function localFecha(ms) { return localIso(ms).slice(0, 10); }

// Tarea abierta con alarma; alarmHace (ms) o diasHace (dias enteros) antes de "ahora".
function tarea(o) {
  o = o || {};
  const hace = o.alarmHace != null ? o.alarmHace : (o.diasHace || 0) * DIA;
  return {
    id: o.id || 't1', title: 'Pagar royalty', status: o.status || 'INBOX',
    createdAt: ahora - 30 * DIA,
    alarm: { enabled: true, datetime: localIso(ahora - hace), recurrence: 'once' }
  };
}
// Despacho en aduana a "dias" dias de HOY (el reloj real: _impDiasLimite lo usa).
function imp(o) {
  o = o || {};
  const hoy = Date.now();
  return { id: o.id || 'i1', status: 'EN_ADUANA', season: 'PF27',
           limiteAduana: localFecha(hoy + (o.dias || 0) * DIA) };
}
const fixtureSeisReglas = {
  tasks: [tarea({ alarmHace: 3 * 3600000, id: 'a' }), tarea({ diasHace: 5, id: 'b' })],
  meetings: [{ id: 'm1', title: 'Reunion con Mango', date: localFecha(ahora - DIA), startTime: '10:00' }],
  projects: [{ id: 'p1', name: 'Proyecto parado', status: 'ACTIVE', updatedAt: ahora - 11 * DIA }],
  clients: [{ id: 'c1', name: 'Cliente olvidado', status: 'ACTIVE', createdAt: ahora - 40 * DIA }],
  imports: [imp({ dias: 3 })]
};

test('data incompleto no rompe', () => {
  assert.deepEqual(win._lbpAlertas({}, Date.now()), []);
  assert.deepEqual(win._lbpAlertas({ tasks: undefined, imports: undefined }, Date.now()), []);
});

test('alarma de hoy sin completar', () => {
  const a = win._lbpAlertas({ tasks: [tarea({ alarmHace: 3 * 3600000 })] }, ahora);
  assert.equal(a.length, 1);
  assert.equal(a[0].route, 'tasks');
  assert.equal(a[0].taskId, 't1');
  assert.match(a[0].msg, /alarma de hoy/);
  assert.ok(Object.values(a[0]).every((v) => typeof v !== 'function'), 'sin closures');
});

test('la tarea hecha no alerta', () => {
  assert.deepEqual(win._lbpAlertas({ tasks: [tarea({ alarmHace: 3 * 3600000, status: 'DONE' })] }, ahora), []);
});

test('el limite de dias sube a 60', () => {
  assert.equal(win._lbpAlertas({ tasks: [tarea({ diasHace: 20 })] }, ahora).length, 1,
    'a los 20 dias hoy desaparece; tiene que seguir');
  assert.equal(win._lbpAlertas({ tasks: [tarea({ diasHace: 59 })] }, ahora).length, 1);
  assert.equal(win._lbpAlertas({ tasks: [tarea({ diasHace: 61 })] }, ahora).length, 0);
});

test('las SEIS reglas siguen alcanzables', () => {
  // El traslado del JSX a la funcion no puede perder una regla en el camino.
  const ids = win._lbpAlertas(fixtureSeisReglas, ahora).map((a) => a.id);
  for (const pre of ['today_', 'stale_', 'followup_', 'proj_', 'client_', 'aduana_'])
    assert.ok(ids.some((id) => id.indexOf(pre) === 0), 'falta la regla ' + pre);
});

test('aduana va adelante de las tareas, y la mas urgente primero', () => {
  const a = win._lbpAlertas({ tasks: [tarea({ diasHace: 2 }), tarea({ diasHace: 3, id: 't2' })],
                              imports: [imp({ dias: 5 }), imp({ dias: 1, id: 'i2' })],
                              clients: [] }, ahora);
  assert.match(a[0].id, /^aduana_i2$/);
  assert.match(a[1].id, /^aduana_/);
  assert.equal(a[2].route, 'tasks');
});

test('la linea de aduana muestra los tributos con el formateador unico: centavos, sin depender del idioma', () => {
  const orig = Number.prototype.toLocaleString;
  Number.prototype.toLocaleString = function () { throw new Error('no debe usar toLocaleString'); };
  try {
    const msg = (t) => win._lbpAlertas({ imports: [{ id: 'i1', clientId: 'x', limiteAduana: localFecha(ahora + DIA), tributos: t }] }, ahora)
      .filter(a => /^aduana_/.test(a.id))[0].msg;
    assert.ok(msg('1234,56').endsWith(' · Bs 1.234,56'), msg('1234,56'));
    assert.ok(msg('14.341').endsWith(' · Bs 14.341'), msg('14.341'));
    assert.ok(msg('0,44').endsWith(' · Bs 0,44'), msg('0,44'));
  } finally { Number.prototype.toLocaleString = orig; }
});

// ── A1: la linea de aduana muestra el fondo CALCULADO cuando existe ──
// Medido: 13 de los 21 despachos de Pepe tienen `tributos` vacio, asi que el aviso
// no decia ningun monto mientras la ficha ya sabia que eran Bs 412.000.
const fondos = (ops) => ({ estado: 'ok', operaciones: ops, actualizado: null, error: '' });
const impOp = (o) => ({ id: 'i1', clientId: 'x', season: 'PF27', limiteAduana: localFecha(ahora + DIA),
  operacion: (o || {}).operacion, tributos: (o || {}).tributos });
const lineaAduana = (imp, f) => win._lbpAlertas({ imports: [imp] }, ahora, f)
  .filter((a) => /^aduana_/.test(a.id))[0].msg;

test('la linea de aduana usa el fondo CALCULADO de la operacion, no lo escrito a mano', () => {
  const f = fondos([{ operacion: 'CMI187', totalBs: 412000, aduanaBs: 380000, otrosBs: 32000, nivel: 'FIRME', calculadoEl: '2026-11-20' }]);
  // el caso real: tributos VACIO y fondo publicado -> el aviso tiene que decir la cifra
  assert.ok(lineaAduana(impOp({ operacion: 'CMI187', tributos: '' }), f).endsWith(' \u00b7 Bs 412.000'),
    lineaAduana(impOp({ operacion: 'CMI187', tributos: '' }), f));
  // y si hay las dos, manda el calculo
  assert.ok(lineaAduana(impOp({ operacion: 'CMI187', tributos: '999' }), f).endsWith(' \u00b7 Bs 412.000'),
    lineaAduana(impOp({ operacion: 'CMI187', tributos: '999' }), f));
  // el cruce es por el NOMBRE de la operacion: otra operacion no presta su fondo
  assert.ok(lineaAduana(impOp({ operacion: 'CMI999', tributos: '999' }), f).endsWith(' \u00b7 Bs 999'));
});

test('sin fondo calculado manda lo escrito a mano, y sin ninguno de los dos no se inventa un monto', () => {
  const f = fondos([]);
  assert.ok(lineaAduana(impOp({ operacion: 'CMI187', tributos: '14.341' }), f).endsWith(' \u00b7 Bs 14.341'));
  [undefined, '', 0, 'nada'].forEach((t) => {
    assert.ok(!/Bs/.test(lineaAduana(impOp({ operacion: 'CMI187', tributos: t }), f)),
      'con tributos ' + JSON.stringify(t) + ' y sin fondo no va ningun Bs');
    assert.ok(!/Bs/.test(lineaAduana(impOp({ operacion: 'CMI187', tributos: t }), null)),
      'sin fondos leidos tampoco');
  });
  // un fondo con total 0 tampoco escribe un "Bs 0"
  assert.ok(!/Bs/.test(lineaAduana(impOp({ operacion: 'CMI187', tributos: '' }),
    fondos([{ operacion: 'CMI187', totalBs: 0, nivel: 'FIRME' }]))));
});

test('el Home le pasa los fondos a _lbpAlertas en sus DOS llamadores (lista corta y modal)', () => {
  // Las tres superficies tienen que enterarse del calculo; si el Home no lee los fondos,
  // la funcion pura los recibe como undefined y el arreglo no sirve de nada.
  const llamadas = [...html.matchAll(/window\._lbpAlertas\(([^)]*)\)/g)].map((m) => m[1]);
  assert.ok(llamadas.length >= 2, 'esperaba los dos llamadores del Home: ' + llamadas.length);
  for (const a of llamadas)
    assert.equal(a.split(',').length, 3, 'un llamador sin fondos: _lbpAlertas(' + a + ')');
  // y el Home los lee por el mismo camino que la pantalla de Despachos
  const home = html.slice(html.indexOf('var HomeScreen = function HomeScreen('));
  assert.match(home.slice(0, home.indexOf('window._lbpAlertas(')), /_despFondosTraer/,
    'el Home no pide los fondos antes de usarlos');
});
