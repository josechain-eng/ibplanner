// La tarjeta «Las tareas propuestas de la semana» del Home (v5.71).
// React compilado no se monta en Node: se fijan por texto los invariantes que
// ya se rompieron en este proyecto o que el diseno exige.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(raiz, 'LifeBusinessPlanner2026.html'), 'utf8');

const ini = html.indexOf('var TareasPropuestas = function');
const fin = html.indexOf('\nvar CampaignsScreen = function', ini);
const bloque = ini >= 0 && fin > ini ? html.slice(ini, fin) : '';

test('existe el componente TareasPropuestas', () => {
  assert.ok(bloque.length > 500, 'no se encontro el bloque de TareasPropuestas');
});

test('la tarjeta se llama «las tareas propuestas de la semana»', () => {
  assert.ok(bloque.includes('🗂 Las tareas propuestas de la semana'), 'falta el titulo exacto');
});

test('la tarjeta aparece todos los dias: no depende del dia de la semana', () => {
  assert.ok(!/getDay\(/.test(bloque), 'el componente mira el dia de la semana');
});

test('no hay un boton Guardar ni casillas que decidan por las filas sin tocar', () => {
  assert.ok(!/Guardar/.test(bloque), 'hay un Guardar: destildar significaria «nunca mas»');
  assert.ok(!/checkbox/.test(bloque), 'hay casillas: una fila sin tocar no puede decidir nada');
});

test('cada fila tiene su propio ✓ y su propia ✗', () => {
  assert.ok(/decidir\(p,\s*'ok'\)/.test(bloque), 'falta el onClick del ✓ por fila');
  assert.ok(/decidir\(p,\s*'no'\)/.test(bloque), 'falta el onClick de la ✗ por fila');
  assert.ok(bloque.includes("'✓'") && bloque.includes("'✗'"), 'faltan los simbolos ✓ y ✗');
});

test('una fila aplica sola: una sola decision por llamada y las alarmas ya puestas viajan como extra', () => {
  assert.ok(/_tpAplicar\(\s*\w+,\s*\[\{propuesta:\s*p,\s*decision:\s*dec\}\],\s*\w+(\.current)?\s*\)/.test(bloque),
    '_tpAplicar debe recibir UNA decision y el `extra` de alarmas ya asignadas');
  assert.ok(/tareasDecididas:\s*r\.tareasDecididas/.test(bloque) && /tasks:\s*r\.tasks/.test(bloque),
    'setData debe escribir tasks y tareasDecididas');
});

test('no poda por su cuenta: _tpAplicar ya lo hace', () => {
  assert.ok(!bloque.includes('_tpPodarDecididas'), 'doble poda');
});

test('filtra lo ya decidido con _tpFiltrar sobre data.tareasDecididas', () => {
  assert.ok(/_tpFiltrar\([^)]*tareasDecididas\)/.test(bloque));
});

test('no habla de campanas: ni el aviso equivocado ni el endpoint de campanas', () => {
  assert.ok(!bloque.includes('Campanas en tu correo'), 'texto de campanas');
  assert.ok(!bloque.includes('/campaign-actions'), 'endpoint de campanas');
  assert.ok(bloque.includes('/task-proposals?key='), 'no llama a /task-proposals');
});

test('hay un boton para volver a leer que pasa refresh=1', () => {
  assert.ok(bloque.includes('↻ volver a leer'), 'falta el boton');
  assert.ok(bloque.includes('&refresh=1'), 'el boton no pide refresh=1');
});

test('hay una pantalla de lo descartado con deshacer', () => {
  assert.ok(/decision\s*===\s*'no'/.test(bloque), 'no lista las descartadas');
  assert.ok(/Deshacer/.test(bloque), 'falta el deshacer');
  assert.ok(/x\.id\s*===\s*id/.test(bloque), 'deshacer debe tocar solo la entrada de ese id');
});

test('cuando el correo esta viejo la tarjeta lo dice con la fecha', () => {
  assert.ok(/lote\.ts/.test(bloque), 'no mira el ts del lote');
  assert.ok(/24\s*\*\s*3600\s*\*\s*1000/.test(bloque), 'no hay umbral de 24 h');
  assert.ok(/sin leer desde/.test(bloque), 'el texto no nombra desde cuando');
});

test('fechas locales: nada de toISOString en el componente', () => {
  assert.ok(!bloque.includes('toISOString'), 'toISOString corre el dia en Bolivia (UTC-4)');
});

test('React.createElement, sin JSX', () => {
  assert.ok(bloque.includes('React.createElement('));
  assert.ok(!/<\/?[A-Z][A-Za-z]*[ >]/.test(bloque.replace(/'[^'\n]*'/g, "''")), 'parece JSX');
});

test('se monta en el Home justo despues de la tarjeta del briefing', () => {
  const brf = html.indexOf('Briefing del d\\u00eda');
  const montaje = html.indexOf('React.createElement(TareasPropuestas,', brf);
  assert.ok(brf > 0 && montaje > brf, 'no se monta despues del briefing');
  const siguiente = html.indexOf('todayTasks.slice(0,5)', brf);
  assert.ok(montaje > siguiente, 'se monto antes de que termine la tarjeta del briefing');
  assert.ok(montaje - siguiente < 1200, 'se monto lejos de la tarjeta del briefing');
});

test('version 5.85 o mas nueva', () => {
  // Se pide un piso, no un numero exacto: la version sube en cada arreglo y una
  // prueba clavada en '5.85' se cae sola sin que nada este roto.
  const m = html.match(/window\.LBP_VERSION = '(\d+)\.(\d+)'/);
  assert.ok(m, 'no encuentro window.LBP_VERSION');
  assert.ok(Number(m[1]) * 1000 + Number(m[2]) >= 5085,
    'la version quedo por debajo de 5.85: ' + m[0]);
});

test('deshacer reescribe la entrada como revocada, sin marca de borrado ni tratadas pegada', () => {
  assert.ok(/decision:\s*'revocada'/.test(bloque), 'deshacer debe escribir decision revocada');
  assert.ok(!bloque.includes('_lbpRecordDel'), 'la marca de borrado mata la proxima decision del hilo');
  assert.ok(!bloque.includes('_deletedIds'));
  assert.ok(/delete tratadas\.current\[id\]/.test(bloque), 'deshacer debe soltar la guarda de idempotencia');
});

// ── Una ✗ mal tocada en una REUNION tambien se deshace ──────────────────────
// La mitad de arriba de esta misma tarjeta ensena que la ✗ es reversible
// (Descartadas -> Deshacer). Abajo, _rpFiltrar suprimia el id para siempre y la
// reunion rechazada no aparecia en ninguna lista: la vista de descartadas salia
// solo de tareasDecididas.
test('las reuniones descartadas tambien se listan, no solo las tareas', () => {
  assert.ok(/reunionesDecididas\s*\|\|\s*\[\]\)\.filter\(function\(x\)\s*\{\s*return x && x\.decision\s*===\s*'no';/.test(bloque),
    'la vista de descartadas no mira reunionesDecididas');
});

test('deshacerR reescribe la entrada como revocada y suelta la guarda de la fila', () => {
  assert.ok(/var deshacerR\s*=\s*function/.test(bloque), 'falta deshacerR');
  const i = bloque.indexOf('var deshacerR = function');
  const cuerpoDeshacerR = bloque.slice(i, bloque.indexOf('\n  var ', i + 10));
  assert.ok(/decision:\s*'revocada'/.test(cuerpoDeshacerR), 'deshacerR debe escribir revocada, no borrar la entrada');
  assert.ok(/delete tratadasR\.current\[/.test(cuerpoDeshacerR), 'deshacerR debe soltar tratadasR o la fila queda muda');
  assert.ok(/reunionesDecididas:/.test(cuerpoDeshacerR), 'deshacerR debe escribir reunionesDecididas');
  assert.ok(!/_deletedIds|_lbpRecordDel/.test(cuerpoDeshacerR), 'una lapida mata la proxima decision de ese id');
});

test('el contador de Descartadas suma las dos mitades', () => {
  assert.ok(/Descartadas \('\+\(?descartadas\.length\s*\+\s*descartadasR\.length/.test(bloque),
    'el boton no cuenta las reuniones descartadas');
});

test('volver a leer limpia las filas ya tocadas, en las DOS mitades', () => {
  // tratadas/tratadasR van por id y nunca se limpiaban: tras "↻ volver a leer",
  // una fila tocada y no decidida quedaba muerta sin explicacion hasta recargar.
  const i = bloque.indexOf('var traer = function');
  assert.ok(i > 0, 'no encuentro traer');
  const cuerpoTraer = bloque.slice(i, bloque.indexOf('useEffect(function(){ traer(false); }', i));
  assert.ok(/tratadas\.current\s*=\s*\{\}/.test(cuerpoTraer), 'tratadas no se limpia al volver a leer');
  assert.ok(/tratadasR\.current\s*=\s*\{\}/.test(cuerpoTraer), 'tratadasR no se limpia al volver a leer');
});

test('la tarjeta muestra los descartes del lote, como CampanasCorreo', () => {
  assert.ok(/lote\.descartes\.length/.test(bloque) && /lote\.descartes\.map\(/.test(bloque), 'descartes se guarda pero no se muestra');
  assert.ok(bloque.includes('Descartado por la validación'));
});

test('una tanda de la IA caida se dice en la tarjeta y no se lee como «sin novedades»', () => {
  assert.ok(/fallos:res\.fallos/.test(bloque) && /tandas:res\.tandas/.test(bloque), 'no lee fallos/tandas de la respuesta');
  assert.ok(/lote\.fallos>0/.test(bloque), 'no mira lote.fallos');
  assert.ok(bloque.includes('esta lista puede estar incompleta'), 'falta el aviso');
  assert.ok(/incompleta \?[^:]*'No sé si hay propuestas/.test(bloque.replace(/\n\s*/g, ' ')), 'con fallos, la frase vacia no puede ser «Sin novedades»');
});

test('el recorte de hilos se dice en la tarjeta', () => {
  assert.ok(/recortados:res\.recortados/.test(bloque), 'no lee recortados');
  assert.ok(/lote\.recortados>0/.test(bloque) && bloque.includes('quedaron sin leer'), 'falta el aviso del recorte');
});

test('un puente que nunca publico (ts null) no dice «Sin novedades»', () => {
  assert.ok(/sinPuente\s*=\s*!!\(lote && !lote\.ts\)/.test(bloque), 'no hay rama para !lote.ts');
  assert.ok(bloque.includes('todavía no hay correos publicados'), 'falta la frase de ts null');
  const plano = bloque.replace(/\n\s*/g, ' ');
  assert.ok(plano.indexOf('sinPuente ?') < plano.indexOf("'Sin novedades:"), 'la rama de ts null debe ir antes de «Sin novedades»');
});

// ── Task 8: la seccion de reuniones propuestas y aceptar una invitacion ──────
// Las funciones no se reimplementan: se cortan del HTML y se ejecutan.
function cuerpoDe(i) {
  let nivel = 0;
  for (let j = html.indexOf('{', i); j < html.length; j++) {
    if (html[j] === '{') nivel++;
    else if (html[j] === '}' && --nivel === 0) return html.slice(i, j + 1);
  }
  assert.fail('no cierra');
}
const fuenteFn = (n) => { const i = html.indexOf('function ' + n + '('); assert.ok(i > 0, 'no encuentro function ' + n); return cuerpoDe(i); };
const fuenteWin = (n) => { const i = html.indexOf('window.' + n + ' = function'); assert.ok(i > 0, 'no encuentro window.' + n); return cuerpoDe(i) + ';\n'; };
const cod = new Function('var window = {};\n' +
  ['_rpNormTitulo', '_reunionCancelada', '_chipReunion', '_aceptarReunion', '_fechaLocal', '_esDiaEntero'].map(fuenteFn).join('\n') + '\n' +
  ['_tpPodarDecididas', '_rpFiltrar', '_rpSuprimirDuplicadas', '_rpPendientes', '_rpEstadoReuniones', '_rpFilaReunion'].map(fuenteWin).join('\n') +
  '\nreturn {window:window,_chipReunion:_chipReunion,_aceptarReunion:_aceptarReunion};')();
const { _chipReunion, _aceptarReunion } = cod;
const { _rpFiltrar, _rpPendientes, _rpEstadoReuniones, _rpFilaReunion } = cod.window;

const AHORA = new Date('2026-12-16T10:00:00Z').getTime();
const OK = { ts: new Date(AHORA - 3600e3).toISOString(), correos: 12, fallos: 0, propuestas: [], reuniones: [] };
const REU = { id: 'h1:2099-01-05:16:00', hiloId: 'h1', titulo: 'Revision del pedido', fecha: '2099-01-05', hora: '16:00',
  enlace: '', cita: 'nos vemos el lunes a las 4', de: 'Ana', fechaCorreo: '2026-12-15T09:00:00' };

test('la tarjeta pide quince dias de correo', () => {
  assert.match(bloque, /task-proposals\?key=.{0,40}days=15/);
});

test('la tarjeta no se rompe si el worker todavia no manda reuniones', () => {
  const sinClave = { ts: OK.ts, correos: 3, propuestas: [] };
  assert.deepEqual(_rpFiltrar(sinClave.reuniones || [], [], AHORA), []);
  // ... y tampoco lo toma por "no hay": es un estado aparte
  assert.equal(_rpEstadoReuniones(sinClave, AHORA).estado, 'incierto');
});

test('una reunion que vino por invitacion se puede aceptar', () => {
  assert.equal(_aceptarReunion({ confirmacion: 'PROPUESTA', outlookEventId: 'u1' }).confirmacion, 'ACEPTADA');
});

test('aceptar no muta la reunion original ni toca el resto de sus campos', () => {
  const m = { id: 'x', title: 'T', confirmacion: 'PROPUESTA', outlookEventId: 'u1' };
  const a = _aceptarReunion(m);
  assert.equal(m.confirmacion, 'PROPUESTA');
  assert.equal(a.title, 'T'); assert.equal(a.outlookEventId, 'u1'); assert.equal(a.id, 'x');
});

test('el chip de una reunion aceptada ya no dice propuesta', () => {
  assert.equal(_chipReunion({ confirmacion: 'ACEPTADA' }).texto, 'Aceptada');
  assert.equal(_chipReunion({ confirmacion: 'PROPUESTA' }).texto, 'Propuesta');
});

// ── vacio, incierto y error se ven distintos ──
test('un error NUNCA es "no hay reuniones", aunque traiga reuniones: []', () => {
  const e = _rpEstadoReuniones({ error: 'Falta el secreto', propuestas: [], reuniones: [] }, AHORA);
  assert.equal(e.estado, 'error');
  assert.doesNotMatch(e.texto, /no hay reuniones|sin reuniones/i);
});
test('sin respuesta tambien es error', () => {
  assert.equal(_rpEstadoReuniones(null, AHORA).estado, 'error');
});
test('control: una lectura sana y vacia SI dice que no hay reuniones', () => {
  const e = _rpEstadoReuniones(OK, AHORA);
  assert.equal(e.estado, 'vacio');
  assert.match(e.texto, /no hay reuniones/i);
});
test('sin correos en la ventana (note) no es "no hay reuniones"', () => {
  const e = _rpEstadoReuniones(Object.assign({}, OK, { analizados: 0, note: 'Sin correos en la ventana. Abri Outlook y corre el puente.' }), AHORA);
  assert.equal(e.estado, 'incierto');
  assert.doesNotMatch(e.texto, /^no hay reuniones/i);
});
test('un puente que nunca publico (sin ts) no es "no hay reuniones"', () => {
  assert.equal(_rpEstadoReuniones(Object.assign({}, OK, { ts: null }), AHORA).estado, 'incierto');
});
test('una lectura de hace mas de un dia no es "no hay reuniones"', () => {
  assert.equal(_rpEstadoReuniones(Object.assign({}, OK, { ts: new Date(AHORA - 30 * 3600e3).toISOString() }), AHORA).estado, 'incierto');
});
test('una tanda de la IA caida no es "no hay reuniones"', () => {
  assert.equal(_rpEstadoReuniones(Object.assign({}, OK, { fallos: 1, tandas: 6 }), AHORA).estado, 'incierto');
});
test('con reuniones, es una lista', () => {
  assert.equal(_rpEstadoReuniones(Object.assign({}, OK, { reuniones: [REU] }), AHORA).estado, 'lista');
});

// ── la supresion de duplicados esta cableada ──
test('una propuesta que una invitacion ya cubre no se le ofrece al usuario', () => {
  const invitacion = { id: 'outlook_u1', outlookEventId: 'u1', title: 'Revision del pedido', date: '2099-01-05', startTime: '16:00' };
  assert.deepEqual(_rpPendientes([REU], { meetings: [invitacion], reunionesDecididas: [] }, AHORA), []);
  // control: sin la invitacion, la misma propuesta si se muestra
  assert.equal(_rpPendientes([REU], { meetings: [], reunionesDecididas: [] }, AHORA).length, 1);
});
test('la tarjeta saca sus pendientes por _rpPendientes (que suprime duplicadas)', () => {
  assert.match(bloque, /_rpPendientes\(/);
  assert.match(fuenteWin('_rpPendientes'), /_rpSuprimirDuplicadas\(/);
  assert.match(fuenteWin('_rpPendientes'), /_rpFiltrar\(/);
});
test('una propuesta ya decidida tampoco se muestra', () => {
  assert.deepEqual(_rpPendientes([REU], { meetings: [], reunionesDecididas: [{ id: REU.id, decision: 'no', ts: 1 }] }, AHORA), []);
});

// ── el texto del correo se pinta como texto ──
const HOSTIL = '<img src=x onerror=alert(1)>';
function arbol(r) {
  const nodos = [];
  const h = (tipo, props, ...hijos) => { const n = { tipo, props: props || {}, hijos }; nodos.push(n); return n; };
  _rpFilaReunion(h, r, () => {}, () => {});
  return nodos;
}
test('el texto hostil del correo llega como hijo de texto, nunca como HTML', () => {
  const nodos = arbol(Object.assign({}, REU, { titulo: HOSTIL, cita: HOSTIL, de: HOSTIL }));
  const textos = nodos.flatMap(n => n.hijos).filter(x => typeof x === 'string');
  assert.ok(textos.some(t => t.includes(HOSTIL)), 'el titulo/cita deben aparecer como texto');
  for (const n of nodos) {
    assert.ok(!('dangerouslySetInnerHTML' in n.props), 'dangerouslySetInnerHTML en ' + n.tipo);
    assert.ok(!('innerHTML' in n.props), 'innerHTML en ' + n.tipo);
    for (const v of Object.values(n.props)) {
      if (typeof v === 'string') assert.ok(!v.includes('<img'), 'texto del correo metido en un prop');
    }
  }
});
test('la seccion de reuniones no usa dangerouslySetInnerHTML ni innerHTML', () => {
  const trozo = bloque + fuenteWin('_rpFilaReunion') + fuenteWin('_rpEstadoReuniones') + fuenteWin('_rpPendientes');
  assert.ok(!/dangerouslySetInnerHTML|innerHTML|RichContent/.test(trozo));
});
test('cada fila de reunion tiene su ✓ y su ✗', () => {
  const nodos = arbol(REU);
  const botones = nodos.filter(n => n.tipo === 'button').map(n => n.hijos[0]);
  assert.deepEqual(botones.sort(), ['✓', '✗']);
  assert.ok(nodos.some(n => n.hijos.some(x => typeof x === 'string' && x.includes('nos vemos el lunes a las 4'))), 'falta la cita');
});

// ── la invitacion aceptada en la app no vuelve a Propuesta ──
test('el boton de aceptar una invitacion existe en la lista de reuniones', () => {
  assert.match(html, /_aceptarReunion\(x\)/);
});

test('una invitacion aceptada en la app sigue aceptada cuando Outlook vuelve a leerse', () => {
  const alias = cuerpoDe(html.indexOf('window._LBP_CLIENT_ALIASES = {'));
  const detect = cuerpoDe(html.indexOf('window._detectClientId = function'));
  const nombres = ['defaultAlarm', '_fechaLocal', '_esDiaEntero', '_alarmaReunionGcal', '_clienteDeOrganizador',
    '_reunionDeOutlook', '_rpNormTitulo', '_idReunionOutlook', '_mezclarOutlook'];
  const { _mezclarOutlook, _reunionDeOutlook } = new Function('var window = {};\n' + alias + ';\n' + detect + ';\n' +
    nombres.map(fuenteFn).join('\n') + '\nreturn {' + nombres.join(',') + '};')();
  const hoy = new Date(); hoy.setHours(9, 0, 0, 0);
  const f = new Date(hoy); f.setDate(f.getDate() + 3);
  const fecha = f.getFullYear() + '-' + String(f.getMonth() + 1).padStart(2, '0') + '-' + String(f.getDate()).padStart(2, '0');
  const ev = { uid: 'UID' + 'A'.repeat(40), titulo: 'Reunion Mensual', fecha, inicio: '16:00', fin: '16:30', diaEntero: false,
    organizador: 'org', estado: 'PROPUESTA', otrosUids: [] };
  const pay = (e) => ({ ts: '2026-12-16T12:00:00', completa: true, eventos: [e] });
  const base = _reunionDeOutlook(ev, [], hoy.getTime());
  const mia = _aceptarReunion(base);
  // Outlook sigue diciendo PROPUESTA: la aceptacion de Pepe se queda
  assert.equal(_mezclarOutlook([mia], pay(ev), [], {}, hoy.getTime()).meetings[0].confirmacion, 'ACEPTADA');
  // control: sin haberla aceptado, la misma lectura la deja en PROPUESTA
  assert.equal(_mezclarOutlook([base], pay(ev), [], {}, hoy.getTime()).meetings[0].confirmacion, 'PROPUESTA');
  // si el organizador la mueve, vuelve a pedir respuesta
  const movida = _mezclarOutlook([mia], pay(Object.assign({}, ev, { inicio: '17:00', fin: '17:30' })), [], {}, hoy.getTime()).meetings[0];
  assert.equal(movida.confirmacion, 'PROPUESTA');
  assert.equal(movida.aceptadaLocal, false);
});

test('la tarjeta pinta las filas con _rpFilaReunion, decide con _rpAplicar y dice el estado de la lectura', () => {
  assert.match(bloque, /_rpFilaReunion\(React\.createElement/);
  assert.match(bloque, /_rpAplicar\(/);
  assert.match(bloque, /estadoReuniones\.texto/);
  assert.match(bloque, /meetings:x\.meetings,\s*reunionesDecididas:x\.reunionesDecididas/);
});

// ── Ronda 2: lectura sin terminar no tranquiliza ──
test('hilos recortados sin leer no son "no hay reuniones"', () => {
  const e = _rpEstadoReuniones(Object.assign({}, OK, { recortados: 7, analizados: 60 }), AHORA);
  assert.equal(e.estado, 'incierto');
  assert.match(e.texto, /sin leer/);
  assert.doesNotMatch(e.texto, /^no hay reuniones/i);
  // control: sin recortados la misma lectura SI es vacia
  assert.equal(_rpEstadoReuniones(Object.assign({}, OK, { recortados: 0, analizados: 60 }), AHORA).estado, 'vacio');
});
test('cero correos (sin note) no es "no hay reuniones"', () => {
  assert.equal(_rpEstadoReuniones(Object.assign({}, OK, { correos: 0 }), AHORA).estado, 'incierto');
});
test('cero analizados (sin note) no es "no hay reuniones"', () => {
  const e = _rpEstadoReuniones(Object.assign({}, OK, { analizados: 0 }), AHORA);
  assert.equal(e.estado, 'incierto');
  assert.doesNotMatch(e.texto, /^no hay reuniones/i);
});
test('recortados con reuniones encontradas sigue siendo lista', () => {
  assert.equal(_rpEstadoReuniones(Object.assign({}, OK, { recortados: 3, reuniones: [REU] }), AHORA).estado, 'lista');
});

// ── Ronda 2: aceptadaLocal contra los modos de falla de _mezclarOutlook ──
function mezcladorLocal() {
  const alias = cuerpoDe(html.indexOf('window._LBP_CLIENT_ALIASES = {'));
  const detect = cuerpoDe(html.indexOf('window._detectClientId = function'));
  const nombres = ['defaultAlarm', '_fechaLocal', '_esDiaEntero', '_alarmaReunionGcal', '_clienteDeOrganizador',
    '_reunionDeOutlook', '_rpNormTitulo', '_idReunionOutlook', '_mezclarOutlook'];
  const { _mezclarOutlook, _reunionDeOutlook } = new Function('var window = {};\n' + alias + ';\n' + detect + ';\n' +
    nombres.map(fuenteFn).join('\n') + '\nreturn {' + nombres.join(',') + '};')();
  const hoy = new Date(); hoy.setHours(9, 0, 0, 0);
  const f = new Date(hoy); f.setDate(f.getDate() + 3);
  const f2 = new Date(hoy); f2.setDate(f2.getDate() + 4);
  const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const ev = { uid: 'UID' + 'B'.repeat(40), titulo: 'Reunion Mensual', fecha: iso(f), inicio: '16:00', fin: '16:30', diaEntero: false,
    organizador: 'org', estado: 'PROPUESTA', otrosUids: [] };
  const pay = (eventos) => ({ ts: '2026-12-16T12:00:00', completa: true, eventos });
  const mia = _aceptarReunion(_reunionDeOutlook(ev, [], hoy.getTime()));
  const mezclar = (eventos) => _mezclarOutlook([mia], pay(eventos), [], {}, hoy.getTime());
  return { ev, mia, mezclar, fecha2: iso(f2) };
}
test('una invitacion aceptada en la app sigue siendo cancelable: el uid desaparece de una lectura completa', () => {
  const { mia, mezclar } = mezcladorLocal();
  assert.equal(mia.aceptadaLocal, true);
  const r = mezclar([]);
  assert.equal(r.meetings[0].status, 'CANCELLED');
  assert.equal(r.meetings[0].alarm.enabled, false);
  assert.deepEqual(r.cambios.map(c => c.tipo), ['CANCELADA']);
});
test('una invitacion aceptada en la app tambien se cancela si el organizador la rechaza', () => {
  const { ev, mezclar } = mezcladorLocal();
  const r = mezclar([Object.assign({}, ev, { estado: 'RECHAZADA' })]);
  assert.equal(r.meetings[0].status, 'CANCELLED');
  assert.equal(r.meetings[0].alarm.enabled, false);
  assert.deepEqual(r.cambios.map(c => c.tipo), ['CANCELADA']);
});
test('solo cambia el titulo: la aceptacion se queda y el cambio se avisa como RETITULADA', () => {
  const { ev, mezclar } = mezcladorLocal();
  const r = mezclar([Object.assign({}, ev, { titulo: 'Otro nombre' })]);
  assert.equal(r.meetings[0].confirmacion, 'ACEPTADA');
  assert.equal(r.meetings[0].title, 'Otro nombre');
  assert.deepEqual(r.cambios.map(c => c.tipo), ['RETITULADA']);
});
test('solo cambia la fecha: gana el organizador y la aceptacion se reinicia', () => {
  const { ev, mezclar, fecha2 } = mezcladorLocal();
  const r = mezclar([Object.assign({}, ev, { fecha: fecha2 })]);
  assert.equal(r.meetings[0].date, fecha2);
  assert.equal(r.meetings[0].confirmacion, 'PROPUESTA');
  assert.equal(r.meetings[0].aceptadaLocal, false);
  assert.deepEqual(r.cambios.map(c => c.tipo), ['MOVIDA']);
});
test('solo cambia la hora: gana el organizador y la aceptacion se reinicia', () => {
  const { ev, mezclar } = mezcladorLocal();
  const r = mezclar([Object.assign({}, ev, { inicio: '17:00', fin: '17:30' })]);
  assert.equal(r.meetings[0].confirmacion, 'PROPUESTA');
  assert.equal(r.meetings[0].aceptadaLocal, false);
});
