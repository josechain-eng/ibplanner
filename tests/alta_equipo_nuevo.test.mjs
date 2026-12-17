// Un equipo recien instalado tiene que poder usar el asistente y el dictado.
//
// 17-dic-2026. La auditoria del dia anterior puso candado a /chat, /transcribe,
// /file y /analyze-doc: la clave tiene que estar en el registro. Pero la app, al
// arrancar, SOLO baja de la nube; sube recien cuando editas algo. Asi que una
// clave nueva no entraba al registro, y hasta la primera edicion esas puertas
// contestaban "clave invalida". El cron tampoco respaldaba ese equipo.
//
// El seguro que estas pruebas vigilan: se sube SOLO si la bajada contesto. Si
// fallo la red, subir los datos locales (vacios en un equipo nuevo) podria pisar
// el blob real de la nube. Ese es el desastre que no puede pasar.
process.env.TZ = 'UTC';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const HTML = fs.readFileSync(path.join(import.meta.dirname, '..', 'LifeBusinessPlanner2026.html'), 'utf8');

// Se extrae la funcion REAL de la app, no una copia.
function fuente(nombre) {
  const marca = 'window.' + nombre + ' = function(';
  const i = HTML.indexOf(marca);
  assert.ok(i > 0, 'no encuentro ' + nombre + ' en el HTML');
  const abre = HTML.indexOf('{', i);
  let n = 0;
  for (let k = abre; k < HTML.length; k++) {
    if (HTML[k] === '{') n++;
    else if (HTML[k] === '}') { n--; if (n === 0) return HTML.slice(i, k + 1); }
  }
  throw new Error('llaves sin cerrar en ' + nombre);
}

// Monta la funcion con dobles: localStorage, _workerFetch y window.
function montar(datosLocales) {
  const subidas = [], guardado = {};
  const almacen = datosLocales === undefined ? {} : { lbp2026_data: datosLocales };
  const localStorage = {
    getItem: k => (k in almacen ? almacen[k] : null),
    setItem: (k, v) => { almacen[k] = v; guardado[k] = v; },
  };
  const _workerFetch = (ruta, opts) => {
    subidas.push({ ruta, cuerpo: JSON.parse((opts && opts.body) || '{}') });
    return Promise.resolve({ ok: true, status: 200 });
  };
  const win = { _lbpEquipo: () => 'equipo-de-prueba' };
  const fn = new Function('window', 'localStorage', '_workerFetch', 'console',
    fuente('_lbpAltaDeEquipo') + '; return window._lbpAltaDeEquipo;'
  )(win, localStorage, _workerFetch, { log() {} });
  return { fn, subidas, guardado, win };
}

const CLAVE = 'lbp_equipo_nuevo';

test('si la bajada NO contesto, no se sube nada (no puede pisar la nube)', async () => {
  const m = montar();
  assert.equal(m.fn(CLAVE, false), false);
  assert.deepEqual(m.subidas, [], 'subir con la red caida podria pisar un blob real');
  assert.equal(m.guardado.lbp_last_save, undefined, 'ni siquiera marca el guardado');
});

test('si la nube contesto y la clave no tiene nada, se da de alta UNA vez', async () => {
  const m = montar();
  assert.equal(m.fn(CLAVE, true), true);
  assert.equal(m.subidas.length, 1, 'una subida');
  assert.equal(m.subidas[0].ruta, '/sync');
  assert.equal(m.subidas[0].cuerpo.syncKey, CLAVE);
  assert.equal(m.subidas[0].cuerpo.equipo, 'equipo-de-prueba');
  assert.ok(m.subidas[0].cuerpo.data._cloudSaveTime > 0, 'con marca de guardado');
  // y no se repite en la misma carga
  assert.equal(m.fn(CLAVE, true), false);
  assert.equal(m.subidas.length, 1, 'no puede subir dos veces por carga');
});

test('sin clave no se sube nada', async () => {
  const m = montar();
  assert.equal(m.fn('', true), false);
  assert.deepEqual(m.subidas, []);
});

test('si el equipo ya tenia datos locales, los sube (no los pierde)', async () => {
  const m = montar(JSON.stringify({ tasks: [{ id: 't1', title: 'algo' }] }));
  assert.equal(m.fn(CLAVE, true), true);
  assert.deepEqual(m.subidas[0].cuerpo.data.tasks, [{ id: 't1', title: 'algo' }]);
});

test('el llamador le pasa si la bajada contesto, no un true fijo', async () => {
  assert.ok(HTML.includes('_bajadaOk = !!(res && res.ok)'),
    'tiene que mirar res.ok, no solo que haya respuesta');
  assert.ok(HTML.includes('window._lbpAltaDeEquipo(syncKey, _bajadaOk);'),
    'la bajada sin datos tiene que intentar el alta');
});
