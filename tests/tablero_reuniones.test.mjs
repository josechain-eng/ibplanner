// El tablero de arriba y el calendario de la semana, como quedaron el 30-dic-2026:
//  - la cuarta tarjeta del tablero ya no es «Overdue», son las reuniones de hoy
//    y manana, y lleva al modulo de Reuniones;
//  - la seccion de reuniones subio: va DEBAJO de «Proximos eventos - 3 meses»,
//    arriba del briefing (antes quedaba al fondo de la pantalla);
//  - tocar un dia abre la ventana del dia, mantenerlo presionado lleva al
//    modulo, y el atajo de agendar con la fecha puesta quedo en la ventana.
process.env.TZ = 'UTC';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const HTML = fs.readFileSync(path.join(import.meta.dirname, '..', 'LifeBusinessPlanner2026.html'), 'utf8');

// La fila de 4 tarjetas de la hero-card: el trozo entre 'Active Projects' y el
// .map que las dibuja.
function tarjetasDelTablero() {
  const i = HTML.indexOf("label: 'Active Projects'");
  assert.ok(i > 0, 'no encuentro la fila de tarjetas del tablero');
  const j = HTML.indexOf('}].map(function (s) {', i);
  assert.ok(j > i, 'no encuentro el cierre de la fila de tarjetas');
  return HTML.slice(i, j);
}

test('la cuarta tarjeta del tablero es de reuniones, no de vencidas', () => {
  const fila = tarjetasDelTablero();
  assert.ok(!/label: 'Overdue'/.test(fila), 'la tarjeta Overdue sigue en el tablero');
  assert.ok(/Reuniones hoy/.test(fila), 'falta la tarjeta de reuniones');
  assert.ok(/route: 'meetings'/.test(fila), 'la tarjeta de reuniones no lleva a Reuniones');
});

test('la tarjeta muestra las dos cifras: hoy y manana', () => {
  const fila = tarjetasDelTablero();
  assert.ok(/_rhm\.hoy/.test(fila) && /_rhm\.manana/.test(fila),
    'la tarjeta no usa las dos cifras de _lbpReunionesHoyManana');
});

test('las cifras salen del helper, no se vuelven a contar a mano', () => {
  assert.ok(/var _rhm = window\._lbpReunionesHoyManana/.test(HTML),
    'HomeScreen no pide las cifras a _lbpReunionesHoyManana');
});

test('la seccion de reuniones va entre los proximos eventos y el briefing', () => {
  const eventos = HTML.indexOf('Próximos eventos · 3 meses');
  const reuniones = HTML.indexOf("This Week's Meetings");
  const briefing = HTML.indexOf('Briefing del d\\u00eda');
  assert.ok(eventos > 0 && reuniones > 0 && briefing > 0, 'falta alguna de las tres secciones');
  assert.ok(eventos < reuniones, 'las reuniones quedaron ARRIBA de los proximos eventos');
  assert.ok(reuniones < briefing, 'las reuniones quedaron DEBAJO del briefing');
});

// La celda de un dia del calendario de la semana.
function celdaDelDia() {
  const i = HTML.indexOf('onClick:function(){ if(window._lbpLpLargo)');
  assert.ok(i > 0, 'la celda del dia no tiene click');
  const j = HTML.lastIndexOf('onTouchStart:function(e){', i);
  return HTML.slice(j, i + 200);
}

test('tocar un dia abre la ventana de ese dia', () => {
  assert.ok(/setDiaAgenda\(ds\)/.test(celdaDelDia()), 'el click del dia no abre la ventana del dia');
});

test('mantener presionado un dia lleva al modulo, sin abrir reunion nueva', () => {
  const celda = celdaDelDia();
  const largo = celda.slice(celda.indexOf('setTimeout'), celda.indexOf('onTouchEnd'));
  assert.ok(/navigate\('meetings'\)/.test(largo), 'el long press no lleva a Reuniones');
  assert.ok(!/_lbpNewMeeting/.test(largo),
    'el long press del dia sigue abriendo una reunion nueva');
});

test('tocar una reunion del calendario abre ESA reunion, no la ventana del dia', () => {
  const i = HTML.indexOf('onClick: function(ev){ ev.stopPropagation(); setViewMeeting(m); }');
  assert.ok(i > 0, 'el chip de la reunion no corta la propagacion del click');
});

test('la ventana del dia conserva el atajo de agendar con la fecha puesta', () => {
  const i = HTML.indexOf('/*VENTANA_DIA*/');
  assert.ok(i > 0, 'no encuentro la ventana del dia');
  const v = HTML.slice(i, HTML.indexOf('/*VENTANA_ALERTAS*/'));
  assert.ok(/Nueva reunión/.test(v), 'falta el boton de agendar en la ventana del dia');
  assert.ok(/window\._lbpNewMeeting=_dsDia/.test(v), 'el boton no pasa la fecha del dia');
  assert.ok(/Ver reuniones/.test(v), 'falta el paso al modulo de Reuniones');
});

test('la ventana del dia muestra reuniones, cumpleanos y calendario', () => {
  const i = HTML.indexOf('/*VENTANA_DIA*/');
  const v = HTML.slice(i, HTML.indexOf('/*VENTANA_ALERTAS*/'));
  assert.ok(/ag\.reuniones\.length>0/.test(v), 'la ventana no muestra las reuniones');
  assert.ok(/ag\.efemerides\.length>0/.test(v), 'la ventana no muestra los cumpleanos');
  assert.ok(/ag\.eventos\.length>0/.test(v), 'la ventana no muestra el calendario del dia');
  assert.ok(/Nada agendado/.test(v), 'un dia vacio deja la ventana muda');
});

// Una sola cifra de «reuniones de hoy» en toda la pantalla. La alerta
// «N meetings today» contaba los cumpleanos: con el cumpleanos de Chelo decia
// 3 justo al lado de la tarjeta nueva, que decia 2.
test('la alerta de reuniones de hoy cuenta lo mismo que la tarjeta', () => {
  const i = HTML.indexOf('var todayMeetingsVivas =');
  assert.ok(i > 0, 'no encuentro todayMeetingsVivas');
  const def = HTML.slice(i, HTML.indexOf('var _rhm', i));
  assert.ok(/_lbpPartirReuniones/.test(def), 'la cifra de hoy sigue contando los cumpleanos');
  assert.ok(/_reunionCancelada/.test(def), 'la cifra de hoy dejo de descontar las canceladas');
});
