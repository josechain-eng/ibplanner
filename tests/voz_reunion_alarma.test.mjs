// Una reunion DICTADA se quedaba sin aviso.
// 8-dic-2026: Pepe dicto "Reunion con Lilibeth Quiroga" para el 8-dic 16:00 y la
// app no le aviso. El resto de la app ya pone el aviso solo —el formulario usa
// `meetingAlarmDefault` (1 hora antes, y otro 30 min antes) y lo que entra de
// Google Calendar usa `_alarmaReunionGcal`—, pero el dictado usaba `mkAlarm`,
// que sin `alarmDateTime` devuelve la alarma APAGADA. Una sola puerta de las
// tres dejaba la reunion muda.
process.env.TZ = 'UTC';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(raiz, 'LifeBusinessPlanner2026.html'), 'utf8');

// Se saca la funcion REAL del archivo, con llaves balanceadas.
function fuente(marca) {
  const i = html.indexOf(marca);
  assert.ok(i > 0, 'no encuentro: ' + marca);
  let prof = 0, fin = -1;
  for (let k = html.indexOf('{', i); k < html.length; k++) {
    if (html[k] === '{') prof++;
    else if (html[k] === '}') { prof--; if (prof === 0) { fin = k; break; } }
  }
  assert.ok(fin > 0, 'no cierra: ' + marca);
  return html.slice(html.indexOf('function', i), fin + 1);
}

const defaultAlarm = () => ({ enabled: false, datetime: '', recurrence: 'once',
  customInterval: 1, customUnit: 'days', label: '', repeatCount: 2, repeatInterval: 5,
  repeatIntervals: [5, 10], sound: 'bell', vibration: 'long' });

function cargar() {
  const window = {};
  const meetingAlarmDefault = new Function('defaultAlarm',
    'return ' + fuente('var meetingAlarmDefault = function meetingAlarmDefault') + ';')(defaultAlarm);
  new Function('window', 'meetingAlarmDefault',
    'window._lbpAlarmaReunionDictada = ' + fuente('window._lbpAlarmaReunionDictada = function') + ';'
  )(window, meetingAlarmDefault);
  return { decidir: window._lbpAlarmaReunionDictada, meetingAlarmDefault };
}

// mkAlarm de verdad, en version corta: solo enciende si le dan fecha y hora.
const mkAlarm = (dt, rec) => {
  const al = defaultAlarm();
  if (dt) { al.enabled = true; al.datetime = dt; if (rec) al.recurrence = rec; }
  return al;
};

test('una reunion dictada sin alarma igual avisa una hora antes', () => {
  const { decidir } = cargar();
  const a = decidir({ title: 'Reunión con Lilibeth Quiroga', date: '2026-12-08', startTime: '16:00' }, mkAlarm);
  assert.equal(a.enabled, true, 'la reunion dictada se quedaba muda');
  assert.equal(a.datetime, '2026-12-08T15:00', 'el aviso va una hora antes');
  assert.deepEqual(a.repeatIntervals, [30], 'y otro aviso 30 min antes, como el resto de la app');
});

test('da exactamente la misma alarma que el formulario a mano', () => {
  // Si los dos caminos no coinciden, el dictado es una regla aparte que hay que
  // recordar; la idea es que no exista tal regla.
  const { decidir, meetingAlarmDefault } = cargar();
  assert.deepEqual(decidir({ date: '2027-01-20', startTime: '09:30' }, mkAlarm),
                   meetingAlarmDefault('2027-01-20', '09:30'));
});

test('si el dictado trae su propia alarma, manda esa', () => {
  const { decidir } = cargar();
  const a = decidir({ date: '2026-12-08', startTime: '16:00',
                      alarmDateTime: '2026-12-08T09:00', alarmRecurrence: 'daily' }, mkAlarm);
  assert.equal(a.datetime, '2026-12-08T09:00', 'lo que pidio Pepe gana sobre el automatico');
  assert.equal(a.recurrence, 'daily');
});

test('sin hora no se inventa un aviso', () => {
  const { decidir } = cargar();
  assert.equal(decidir({ date: '2026-12-08', startTime: '' }, mkAlarm).enabled, false);
});

test('sin fecha no se inventa un aviso', () => {
  const { decidir } = cargar();
  assert.equal(decidir({ date: '', startTime: '16:00' }, mkAlarm).enabled, false);
});

test('una reunion de medianoche pone el aviso el dia anterior, no a las -1', () => {
  const { decidir } = cargar();
  const a = decidir({ date: '2026-12-09', startTime: '00:30' }, mkAlarm);
  assert.equal(a.datetime, '2026-12-08T23:30');
});

test('el dictado usa el helper para la reunion', () => {
  // Se exige el sitio exacto: buscar solo el nombre deja pasar que la llamada
  // quede apagada mas abajo.
  assert.ok(html.indexOf('alarm:window._lbpAlarmaReunionDictada(v, mkAlarm)') > 0
         || html.indexOf('alarm: window._lbpAlarmaReunionDictada(v, mkAlarm)') > 0,
            'el dictado no pide la alarma de reunion por el helper');
});

test('una TAREA dictada sin alarma sigue sin alarma', () => {
  // La tarea no es una reunion: ponerle un aviso solo seria la alarma al pedo.
  const i = html.indexOf("if (a.tipo === 'task')");
  assert.ok(i > 0, 'no encuentro la rama de task del dictado');
  const rama = html.slice(i, html.indexOf("a.tipo === 'meeting'", i));
  assert.ok(rama.indexOf('alarm:mkAlarm(v.alarmDateTime, v.alarmRecurrence)') > 0,
            'la tarea dictada tiene que seguir usando mkAlarm pelado');
  assert.ok(rama.indexOf('_lbpAlarmaReunionDictada') < 0, 'la tarea no lleva la alarma de reunion');
});
