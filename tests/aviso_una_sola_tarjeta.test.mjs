// Un aviso del asistente REEMPLAZA al anterior en vez de apilarse.
//
// 5-dic-2026: Pepe vio a medianoche una notificacion con el tipo de cambio y le
// parecio rara. Era el aviso de la pasada de la tarde del 4-dic (18:11:44), que
// seguia en la bandeja: el service worker los manda con `requireInteraction`,
// asi que NO se borran solos, y como cada uno llevaba su propia etiqueta, se
// iban sumando. Android le mostro la fecha «4/12/2026» en vez de una hora,
// que es justo lo que hace cuando la notificacion no es de hoy.
//
// La etiqueta sale del alarmId, que ya trae el prefijo de cada familia, asi que
// ningun llamador tuvo que cambiar.
process.env.TZ = 'UTC';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const RAIZ = path.join(import.meta.dirname, '..');
const worker = fs.readFileSync(path.join(RAIZ, 'worker.js'), 'utf8');
const sw = fs.readFileSync(path.join(RAIZ, 'sw.js'), 'utf8');

// Se extrae la funcion REAL del worker, no una copia: si cambia alla, esto la
// prueba a ella.
function fuenteFuncion(nombre) {
  const i = worker.indexOf('function ' + nombre + '(');
  assert.ok(i > 0, 'no encuentro la funcion ' + nombre);
  const abre = worker.indexOf('{', i);
  let n = 0;
  for (let k = abre; k < worker.length; k++) {
    if (worker[k] === '{') n++;
    else if (worker[k] === '}') { n--; if (n === 0) return worker.slice(i, k + 1); }
  }
  throw new Error('llaves sin cerrar en ' + nombre);
}
const _asisEtiqueta = new Function(fuenteFuncion('_asisEtiqueta') + '; return _asisEtiqueta;')();

// ── la etiqueta por familia ────────────────────────────────────────────────

test('la pasada y el chequeo horario comparten etiqueta', () => {
  // Son el MISMO aviso visto a distinta hora: uno tiene que pisar al otro.
  assert.equal(_asisEtiqueta('asis_2026-12-04_tarde'), 'asis');
  assert.equal(_asisEtiqueta('asis_2026-12-04_manana'), 'asis');
  assert.equal(_asisEtiqueta('asis_2026-12-04_duras_15'), 'asis');
});

test('las prioritarias llevan OTRA etiqueta', () => {
  // Si compartieran etiqueta, el recordatorio de las 15:25 borraria el aviso de
  // la manana, que es informacion distinta y todavia util.
  assert.equal(_asisEtiqueta('prio_2026-12-04_prio1525'), 'prio');
  assert.equal(_asisEtiqueta('prio_2026-12-04_prio1845'), 'prio');
});

test('un aviso de otra familia no recibe etiqueta', () => {
  // Las alarmas de tareas y reuniones son cada una su propia cosa: apilarlas es
  // lo correcto, y una etiqueta comun haria que la segunda borrara la primera.
  for (const id of ['dl_2026-12-04_pago', 'fu_2026-12-04_abc', 'smart_habits_2026-12-04', '', null]) {
    assert.equal(_asisEtiqueta(id), '', 'no deberia etiquetar ' + id);
  }
});

// ── lo que el worker manda ─────────────────────────────────────────────────

test('el push del asistente lleva la etiqueta', () => {
  const i = worker.indexOf('async function _asisEnviarPush');
  assert.ok(i > 0);
  const cuerpo = worker.slice(i, i + 2500);
  assert.match(cuerpo, /tag:\s*_asisEtiqueta\(alarmId\)/,
    'el unico embudo de los push del asistente tiene que poner la etiqueta');
});

test('el alarmId sigue siendo DISTINTO en cada aviso', () => {
  // Trampa que casi me come: el service worker usa el alarmId para no repetir un
  // aviso ya mostrado (cache lbp-fired-v1). Si se hubiera usado un alarmId fijo
  // como etiqueta, el segundo aviso del dia habria encontrado el primero en esa
  // cache y NO SE HABRIA MOSTRADO NUNCA. Por eso la etiqueta va en un campo
  // aparte y el alarmId conserva la hora o la pasada.
  assert.match(worker, /'asis_' \+ fecha \+ '_duras_' \+ horaBo/,
    'el chequeo horario tiene que llevar la hora en el alarmId');
  assert.match(worker, /'asis_' \+ fecha \+ '_' \+ pasada/,
    'la pasada tiene que llevar su nombre en el alarmId');
  assert.match(worker, /'prio_' \+ fecha \+ '_' \+ slot/,
    'las prioritarias tienen que llevar su franja en el alarmId');
});

// ── lo que el service worker hace con ella ─────────────────────────────────

test('el service worker usa la etiqueta que manda el worker', () => {
  assert.match(sw, /data\.tag/, 'el push handler no mira la etiqueta');
  const i = sw.indexOf("var tag = ");
  assert.ok(i > 0, 'no encuentro donde se arma la etiqueta');
  assert.match(sw.slice(i, i + 200), /data\.tag/,
    'la etiqueta del payload tiene que ganarle al alarmId');
});

test('con etiqueta se pide renotify, si no el reemplazo entra mudo', () => {
  // Android reemplaza en silencio una notificacion con la misma etiqueta: sin
  // renotify, el aviso de la tarde pisaria al de la manana sin sonar y Pepe no
  // se enteraria. Eso seria peor que el problema que vinimos a arreglar.
  assert.match(sw, /renotify/, 'falta renotify');
  const i = sw.indexOf('function showAlarm');
  assert.ok(i > 0);
  assert.match(sw.slice(i, i + 900), /renotify:/,
    'renotify tiene que ir en las opciones de showNotification');
});

test('las notificaciones siguen esperando al usuario', () => {
  // requireInteraction es lo que hace que un aviso no se pierda si no lo mira en
  // el momento. El arreglo era que no se APILEN, no que se borren solas.
  const i = sw.indexOf('function showAlarm');
  assert.match(sw.slice(i, i + 900), /requireInteraction:\s*true/);
});
