process.env.TZ = 'UTC';
// La app recuerda las decisiones sobre reuniones propuestas desde el correo.
// Las funciones no se leen como texto: se extraen del HTML y se ejecutan.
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
function fuente(nombre) {
  const i = html.indexOf('function ' + nombre + '(');
  assert.ok(i > 0, 'no encuentro function ' + nombre);
  return cuerpo(i);
}
function fuenteWindow(nombre) {
  const i = html.indexOf('window.' + nombre + ' = function');
  assert.ok(i > 0, 'no encuentro window.' + nombre);
  return cuerpo(i) + ';\n';
}
function corte(ini, fin) {
  const i = html.indexOf(ini);
  assert.ok(i > 0, 'no encuentro ' + ini);
  return html.slice(i, html.indexOf(fin, i) + fin.length);
}

const detect = cuerpo(html.indexOf('window._detectClientId = function'));
const alias = cuerpo(html.indexOf('window._LBP_CLIENT_ALIASES = {'));
const prologo = 'var window = {};\n' + alias + ';\n' + detect + ';\n';
const f = new Function(prologo + ['uid', '_fechaLocal', '_clienteDeOrganizador', 'defaultAlarm', '_esDiaEntero',
  '_alarmaReunionGcal', '_reunionDeOutlook', '_rpNormTitulo', '_idReunionOutlook', '_tombstonesDeReunion', '_mezclarOutlook'].map(fuente).join('\n') + '\n' +
  ['_tpPodarDecididas', '_rpFiltrar', '_rpAplicar', '_rpSuprimirDuplicadas', '_rpPendientes'].map(fuenteWindow).join('\n') +
  '\nwindow._mezclarOutlook = _mezclarOutlook; window._rpNormTitulo = _rpNormTitulo; window._tombstonesDeReunion = _tombstonesDeReunion; return window;')();
const { _rpFiltrar, _rpAplicar, _rpSuprimirDuplicadas, _rpPendientes, _mezclarOutlook, _rpNormTitulo, _tombstonesDeReunion } = f;

const AHORA = new Date('2026-12-16T10:00:00-04:00').getTime();
const PROPUESTA = { id: 'h1:2026-12-16:11:00', hiloId: 'h1', titulo: 'Revision del pedido',
  fecha: '2026-12-16', hora: '11:00', enlace: 'https://meet.example/abc',
  cita: 'nos vemos hoy a las 11', de: 'Ana <ana@example.com>', fechaCorreo: '2026-12-15' };
const DATOS = { meetings: [{ id: 'm0', title: 'previa' }], clients: [], reunionesDecididas: [] };

test('una reunion decidida no vuelve a proponerse', () => {
  assert.deepEqual(_rpFiltrar([{ id: 'h1:2026-12-16:11:00' }],
    [{ id: 'h1:2026-12-16:11:00', decision: 'no' }], AHORA), []);
});
test('revocada vuelve a estar pendiente', () => {
  assert.equal(_rpFiltrar([{ id: 'h1:2026-12-16:11:00' }],
    [{ id: 'h1:2026-12-16:11:00', decision: 'revocada' }], AHORA).length, 1);
});
test('la misma reunion movida de fecha se propone de nuevo', () => {
  assert.equal(_rpFiltrar([{ id: 'h1:2026-12-16:11:00' }],
    [{ id: 'h1:2026-12-04:11:00', decision: 'ok' }], AHORA).length, 1);
});
test('una reunion cuya hora ya paso no se muestra', () => {
  assert.deepEqual(_rpFiltrar([{ id: 'h1:2026-12-16:08:00', fecha: '2026-12-16', hora: '08:00' }], [], AHORA), []);
});
test('una reunion futura sin decision se muestra', () => {
  // con TZ=UTC, AHORA son las 14:00 locales: las 16:00 siguen por venir
  assert.equal(_rpFiltrar([{ id: 'h1:2026-12-16:16:00', fecha: '2026-12-16', hora: '16:00' }], [], AHORA).length, 1);
});
test('el tilde crea la reunion con confirmacion, para que herede la escalera', () => {
  const r = _rpAplicar(DATOS, [{ reunion: PROPUESTA, decision: 'ok' }]);
  assert.equal(r.meetings.at(-1).confirmacion, 'PROPUESTA');
  assert.equal(r.meetings.at(-1).alarm, undefined);
});
test('la reunion creada guarda el id de la propuesta', () => {
  const r = _rpAplicar(DATOS, [{ reunion: PROPUESTA, decision: 'ok' }]);
  assert.equal(r.meetings.at(-1).rpId, PROPUESTA.id);
});
test('la reunion creada no se confunde con una de invitacion: sin outlookEventId, con su fecha y hora', () => {
  const m = _rpAplicar(DATOS, [{ reunion: PROPUESTA, decision: 'ok' }]).meetings.at(-1);
  assert.equal(m.outlookEventId, undefined);
  assert.equal(m.date, '2026-12-16');
  assert.equal(m.startTime, '11:00');
  assert.equal(m.status, 'SCHEDULED');
});
test('el tilde registra la decision, y repetirlo no duplica la reunion', () => {
  const r = _rpAplicar(DATOS, [{ reunion: PROPUESTA, decision: 'ok' }]);
  assert.deepEqual(r.reunionesDecididas.map(x => [x.id, x.decision]), [[PROPUESTA.id, 'ok']]);
  const otra = _rpAplicar({ meetings: r.meetings, clients: [], reunionesDecididas: r.reunionesDecididas },
    [{ reunion: PROPUESTA, decision: 'ok' }]);
  assert.equal(otra.meetings.length, r.meetings.length);
  assert.equal(otra.res.creadas, 0);
});
test('la cruz descarta sin crear nada', () => {
  const r = _rpAplicar(DATOS, [{ reunion: PROPUESTA, decision: 'no' }]);
  assert.equal(r.meetings.length, DATOS.meetings.length);
  assert.equal(r.res.descartadas, 1);
  assert.equal(r.reunionesDecididas[0].decision, 'no');
});
test('sobre una decision revocada el tilde crea y reemplaza la entrada', () => {
  const d = Object.assign({}, DATOS, { reunionesDecididas: [{ id: PROPUESTA.id, decision: 'revocada', ts: Date.now() - 1000 }] });
  const r = _rpAplicar(d, [{ reunion: PROPUESTA, decision: 'ok' }]);
  assert.equal(r.res.creadas, 1);
  assert.equal(r.reunionesDecididas.filter(x => x.id === PROPUESTA.id).length, 1);
  assert.equal(r.reunionesDecididas[0].decision, 'ok');
});
test('la nota deja la cita entre comillas y en su propia linea', () => {
  // Pegados y sin comillas, las palabras del correo se leen como una nota que
  // escribio Pepe. La nota se pinta como hijo de TEXTO con white-space:pre-wrap,
  // asi que el salto de linea se ve y nada de esto llega al DOM como HTML.
  const m = _rpAplicar(DATOS, [{ reunion: PROPUESTA, decision: 'ok' }]).meetings.at(-1);
  assert.equal(m.notes, '“nos vemos hoy a las 11”\nDe: Ana <ana@example.com>');
});
test('sin cita la nota es solo el remitente; sin ninguno de los dos, queda vacia', () => {
  const soloDe = _rpAplicar(DATOS, [{ reunion: Object.assign({}, PROPUESTA, { cita: '' }), decision: 'ok' }]).meetings.at(-1);
  assert.equal(soloDe.notes, 'De: Ana <ana@example.com>');
  const soloCita = _rpAplicar(DATOS, [{ reunion: Object.assign({}, PROPUESTA, { de: '' }), decision: 'ok' }]).meetings.at(-1);
  assert.equal(soloCita.notes, '“nos vemos hoy a las 11”');   // sin salto colgando
  const pelada = _rpAplicar(DATOS, [{ reunion: Object.assign({}, PROPUESTA, { cita: '', de: '' }), decision: 'ok' }]).meetings.at(-1);
  assert.equal(pelada.notes, '');
});

// Dos horas propuestas en el MISMO hilo: decidir una no puede silenciar la otra.
// Ejecutado a mano antes de escribirlo; aca queda fijado.
const ANTES = new Date('2026-12-16T06:00:00-04:00').getTime();   // las dos horas por venir
test('decidir una hora del hilo deja la otra pendiente, tambien con la reunion ya creada', () => {
  const once = Object.assign({}, PROPUESTA, { id: 'h1:2026-12-16:11:00', hora: '11:00' });
  const cuatro = Object.assign({}, PROPUESTA, { id: 'h1:2026-12-16:16:00', hora: '16:00' });
  assert.equal(_rpFiltrar([once, cuatro], [], ANTES).length, 2, 'las dos arrancan pendientes');
  const r = _rpAplicar(DATOS, [{ reunion: once, decision: 'ok' }]);
  assert.equal(r.res.creadas, 1);
  const datos2 = { meetings: r.meetings, clients: [], reunionesDecididas: r.reunionesDecididas };
  assert.deepEqual(_rpFiltrar([once, cuatro], datos2.reunionesDecididas, ANTES).map(x => x.id), [cuatro.id]);
  // y sigue pendiente pasando por el camino REAL de la tarjeta, con la reunion
  // de la primera ya en data.meetings (que es lo que suprime duplicadas)
  assert.deepEqual(_rpPendientes([once, cuatro], datos2, ANTES).map(x => x.id), [cuatro.id]);
});

test('una reunion rechazada se restaura y despues se puede aceptar', () => {
  // ✗ -> Deshacer -> ✓. La reescritura es la MISMA que hace deshacerR en la
  // tarjeta: la entrada pasa a 'revocada' (nada de lapidas ni de borrar).
  const r1 = _rpAplicar(DATOS, [{ reunion: PROPUESTA, decision: 'no' }]);
  assert.deepEqual(_rpFiltrar([PROPUESTA], r1.reunionesDecididas, ANTES), [], 'la ✗ la saca de la lista');
  const revocadas = r1.reunionesDecididas.map(x =>
    x.id === PROPUESTA.id ? { id: x.id, decision: 'revocada', ts: Date.now() } : x);
  assert.equal(_rpFiltrar([PROPUESTA], revocadas, ANTES).length, 1, 'deshacer no la devolvio a la lista');
  const r2 = _rpAplicar({ meetings: DATOS.meetings, clients: [], reunionesDecididas: revocadas },
    [{ reunion: PROPUESTA, decision: 'ok' }]);
  assert.equal(r2.res.creadas, 1, 'tras deshacer, el ✓ tiene que crear la reunion');
  assert.deepEqual(r2.reunionesDecididas.filter(x => x.id === PROPUESTA.id).map(x => x.decision), ['ok']);
});

test('aplicar no toca los arrays de entrada', () => {
  _rpAplicar(DATOS, [{ reunion: PROPUESTA, decision: 'ok' }]);
  assert.equal(DATOS.meetings.length, 1);
  assert.equal(DATOS.reunionesDecididas.length, 0);
});

// ---- La trampa de la sincronizacion ----
// Una clave fuera de _SYNC_LISTS no se combina por item: gana ENTERA la lista del
// lado con la marca mas nueva. Aca se ejecuta la mezcla REAL de la app.
function montarMezcla(listas) {
  const store = {};
  const pro = 'var localStorage = { getItem: function(k){ return k in store ? store[k] : null; } };\nvar window = win;\n';
  const src = listas + '\n' + corte('window._pruneTombstones = function', '\n  };\n') + corte('window._mergeTombstones = function', '\n  };\n') +
    corte('window._tombstonesCambiaron = function', '\n  };\n') + '\n' + fuente('_itemsContentDiffer') + '\n' + corte('function _mergeCloudData(local, cloud) {', '\n  }\n');
  const { _mergeCloudData } = new Function('store', 'win', pro + src + '\nreturn {_mergeCloudData: _mergeCloudData};')(store, {});
  let t = 5000;
  // la nube es la mas nueva (el caso que borra al otro lado)
  return (local, cloud) => { t++; store.lbp_last_save = String(t - 1); return _mergeCloudData(local, Object.assign({}, cloud, { _cloudSaveTime: t })); };
}
const LISTAS = corte('var _SYNC_LISTS = [', '];');
const dec = (id, decision) => ({ id, decision, ts: Date.now() });

test('reunionesDecididas esta en _SYNC_LISTS', () => {
  assert.ok(/'reunionesDecididas'/.test(LISTAS));
});
test('una decision tomada en el celular sobrevive a la mezcla con la Mac', () => {
  const mezclar = montarMezcla(LISTAS);
  const celular = { reunionesDecididas: [dec('h1:2026-12-16:11:00', 'no')] };
  const mac = { reunionesDecididas: [dec('h2:2026-12-17:09:00', 'ok')] };
  // la nube (Mac, mas nueva) llega a mezclarse con lo local del celular
  const r = mezclar(celular, mac);
  const ids = r.reunionesDecididas.map(x => x.id).sort();
  assert.deepEqual(ids, ['h1:2026-12-16:11:00', 'h2:2026-12-17:09:00']);
  // y la que decidio el celular sigue filtrando la propuesta
  assert.deepEqual(_rpFiltrar([{ id: 'h1:2026-12-16:11:00' }], r.reunionesDecididas, AHORA), []);
});
test('control: sin la clave en _SYNC_LISTS la decision del celular SI se pierde', () => {
  const sin = LISTAS.replace("'reunionesDecididas'", "'__otra'");
  assert.notEqual(sin, LISTAS, 'el control no cambio nada');
  const mezclar = montarMezcla(sin);
  const r = mezclar({ reunionesDecididas: [dec('h1:2026-12-16:11:00', 'no')] },
                    { reunionesDecididas: [dec('h2:2026-12-17:09:00', 'ok')] });
  assert.ok(!r.reunionesDecididas.some(x => x.id === 'h1:2026-12-16:11:00'));
});

// ---- Una reunion se decide una sola vez, venga por donde venga ----
test('una reunion que ya entro por invitacion no se propone por texto', () => {
  const m = [{ title: 'Call marca', date: '2026-12-16', startTime: '11:00', outlookEventId: 'u1' }];
  assert.deepEqual(
    _rpSuprimirDuplicadas([{ titulo: 'Re: Call marca', fecha: '2026-12-16', hora: '11:00' }], m), []);
});
test('la misma reunion a otra hora si se propone', () => {
  const m = [{ title: 'Call marca', date: '2026-12-16', startTime: '11:00' }];
  assert.equal(
    _rpSuprimirDuplicadas([{ titulo: 'Call marca', fecha: '2026-12-16', hora: '16:00' }], m).length, 1);
});
test('el mismo titulo en otra fecha si se propone', () => {
  const m = [{ title: 'Call marca', date: '2026-12-15', startTime: '11:00' }];
  assert.equal(
    _rpSuprimirDuplicadas([{ titulo: 'Call marca', fecha: '2026-12-16', hora: '11:00' }], m).length, 1);
});
test('otro titulo a la misma fecha y hora si se propone', () => {
  const m = [{ title: 'Pedido Mango', date: '2026-12-16', startTime: '11:00' }];
  assert.equal(
    _rpSuprimirDuplicadas([{ titulo: 'Call marca', fecha: '2026-12-16', hora: '11:00' }], m).length, 1);
});
test('una reunion que ya nacio de esa propuesta no se propone aunque la hayan renombrado', () => {
  const m = [{ title: 'Otro nombre', date: '2026-12-20', startTime: '09:00', rpId: 'h1:2026-12-16:11:00' }];
  assert.deepEqual(_rpSuprimirDuplicadas([{ id: 'h1:2026-12-16:11:00', titulo: 'Call marca',
    fecha: '2026-12-16', hora: '11:00' }], m), []);
});
test('suprimir no toca la lista de entrada', () => {
  const lista = [{ titulo: 'Call marca', fecha: '2026-12-16', hora: '11:00' }];
  const m = [{ title: 'Call marca', date: '2026-12-16', startTime: '11:00' }];
  assert.equal(_rpSuprimirDuplicadas(lista, m).length, 0);
  assert.equal(lista.length, 1);
});
// Fija el lado de la APP contra la tabla de task_proposals.test.mjs (copiada a mano:
// no ejecuta _tpHiloId del worker). Solo prueba que la app no cambie.
test('la normalizacion del titulo coincide con la del worker', () => {
  for (const [asunto, esperado] of [['Pago Royalty Fogo', 'pago royalty fogo'],
    ['RE: Pago Royalty Fogo', 'pago royalty fogo'], ['Fwd: Pago Royalty Fogo', 'pago royalty fogo'],
    ['RES:Pago Royalty Fogo', 'pago royalty fogo'], ['RV : Pago Royalty Fogo', 'pago royalty fogo'],
    ['  RV : Pago Royalty Fogo  ', 'rv : pago royalty fogo'],
    ['Re: Re: Pago Royalty Fogo', 're: pago royalty fogo']]) {
    assert.equal(_rpNormTitulo(asunto), esperado, asunto);
  }
});

const PAYLOAD_CON_ESA_REUNION = { completa: true, eventos: [{ uid: 'u1', titulo: 'Call marca',
  fecha: '2026-12-16', inicio: '11:00', fin: '11:30', diaEntero: false, estado: 'ACEPTADA',
  organizador: 'org', otrosUids: [] }] };
const previaDe = (o = {}) => Object.assign({ id: 'm1', title: 'Call marca', date: '2026-12-16', startTime: '11:00',
  endTime: '11:00', status: 'SCHEDULED', confirmacion: 'PROPUESTA', rpId: 'h1:2026-12-16:11:00' }, o);
test('si la invitacion llega despues, actualiza la reunion y no crea otra', () => {
  const r = _mezclarOutlook([previaDe()], PAYLOAD_CON_ESA_REUNION, [], {}, AHORA);
  assert.equal(r.meetings.length, 1);
  assert.equal(r.meetings[0].outlookEventId, 'u1');
  assert.equal(r.meetings[0].id, 'm1');   // el id no cambia: es la clave de sync, de avisos y de alarmas
  assert.equal(r.meetings[0].rpId, 'h1:2026-12-16:11:00');
  assert.equal(r.meetings[0].endTime, '11:30');
});
test('la invitacion tardia con otra hora no adopta la reunion de la propuesta', () => {
  const r = _mezclarOutlook([previaDe({ startTime: '16:00', endTime: '16:00' })], PAYLOAD_CON_ESA_REUNION, [], {}, AHORA);
  assert.equal(r.meetings.length, 2);
});
test('una reunion escrita a mano (sin rpId) nunca se adopta', () => {
  const m = previaDe(); delete m.rpId;
  const r = _mezclarOutlook([m], PAYLOAD_CON_ESA_REUNION, [], {}, AHORA);
  assert.equal(r.meetings.length, 2);
  assert.equal(r.meetings.find(x => x.id === 'm1').outlookEventId, undefined);
});
test('dos invitaciones iguales adoptan cada una su propia reunion de propuesta', () => {
  const dos = { completa: true, eventos: [PAYLOAD_CON_ESA_REUNION.eventos[0],
    Object.assign({}, PAYLOAD_CON_ESA_REUNION.eventos[0], { uid: 'u2' })] };
  const r = _mezclarOutlook([previaDe(), previaDe({ id: 'm2' })], dos, [], {}, AHORA);
  assert.equal(r.meetings.length, 2);
  assert.deepEqual(r.meetings.map(x => x.outlookEventId).sort(), ['u1', 'u2']);
});
test('una invitacion adopta una sola reunion de propuesta', () => {
  const r = _mezclarOutlook([previaDe(), previaDe({ id: 'm2' })], PAYLOAD_CON_ESA_REUNION, [], {}, AHORA);
  assert.equal(r.meetings.filter(x => x.outlookEventId === 'u1').length, 1);
  assert.equal(r.meetings.length, 2);
});
test('adoptar no se anuncia como cambio de hora', () => {
  const r = _mezclarOutlook([previaDe()], PAYLOAD_CON_ESA_REUNION, [], {}, AHORA);
  assert.ok(!r.cambios.some(c => c.tipo === 'MOVIDA' || c.tipo === 'NUEVA'));
});

// ---- La decision perdida no duplica ----
test('si la decision se perdio, el tilde no crea una segunda reunion', () => {
  const primera = _rpAplicar(DATOS, [{ reunion: PROPUESTA, decision: 'ok' }]);
  const sinDecisiones = { meetings: primera.meetings, clients: [], reunionesDecididas: [] };
  const otra = _rpAplicar(sinDecisiones, [{ reunion: PROPUESTA, decision: 'ok' }]);
  assert.equal(otra.meetings.length, primera.meetings.length);
  assert.equal(otra.res.creadas, 0);
  // y la decision perdida queda restaurada: no vuelve a ofrecerse
  assert.deepEqual(otra.reunionesDecididas.map(x => [x.id, x.decision]), [[PROPUESTA.id, 'ok']]);
});

// ---- Ronda 2: lo borrado sigue borrado, y el empate se resuelve a la primera ----
// Lo que graba el handler de borrado de reuniones: un tombstone por cada clave de _tombstonesDeReunion.
const tombstonesDe = (m) => Object.fromEntries(_tombstonesDeReunion(m).map(k => [k, AHORA - 1000]));
test('borrar una reunion adoptada no la recrea en la lectura siguiente', () => {
  const adoptada = _mezclarOutlook([previaDe()], PAYLOAD_CON_ESA_REUNION, [], {}, AHORA).meetings[0];
  assert.equal(adoptada.outlookEventId, 'u1');
  const r = _mezclarOutlook([], PAYLOAD_CON_ESA_REUNION, [], tombstonesDe(adoptada), AHORA);
  assert.equal(r.meetings.length, 0, 'la reunion borrada volvio');
  assert.ok(!r.cambios.some(c => c.tipo === 'NUEVA'));
});
test('control: con solo el tombstone de su propio id la reunion adoptada SI vuelve', () => {
  const adoptada = _mezclarOutlook([previaDe()], PAYLOAD_CON_ESA_REUNION, [], {}, AHORA).meetings[0];
  const r = _mezclarOutlook([], PAYLOAD_CON_ESA_REUNION, [], { [adoptada.id]: AHORA - 1000 }, AHORA);
  assert.equal(r.meetings.length, 1);
});
test('borrar una reunion adoptada sella su id y outlook_<uid>; una comun solo el suyo', () => {
  assert.deepEqual(_tombstonesDeReunion({ id: 'm1', rpId: 'r', outlookEventId: 'u1' }), ['m1', 'outlook_u1']);
  assert.deepEqual(_tombstonesDeReunion({ id: 'm2', rpId: 'r' }), ['m2']);
  assert.deepEqual(_tombstonesDeReunion({ id: 'm3', outlookEventId: 'u3' }), ['m3']);
});
test('el handler de borrado de reuniones usa _tombstonesDeReunion', () => {
  const i = html.indexOf('var del = function del(id) {\n    var _m = (data.meetings');
  assert.ok(i > 0, 'no encuentro el borrado de reuniones');
  assert.ok(/_tombstonesDeReunion\(_m\)/.test(cuerpo(i)));
});
test('control: la misma lectura SIN el tombstone si la recrea', () => {
  const r = _mezclarOutlook([], PAYLOAD_CON_ESA_REUNION, [], {}, AHORA);
  assert.equal(r.meetings.length, 1);
});
test('un uid que Pepe borro a proposito no se ata a una propuesta recien aceptada', () => {
  const r = _mezclarOutlook([previaDe()], PAYLOAD_CON_ESA_REUNION, [], { outlook_u1: AHORA - 1000 }, AHORA);
  assert.equal(r.meetings.length, 1);
  assert.equal(r.meetings[0].outlookEventId, undefined);
  assert.equal(r.meetings[0].id, 'm1');
});
test('empate: con dos propuestas iguales se adopta la primera de la lista y la otra queda sin atar', () => {
  const r = _mezclarOutlook([previaDe({ id: 'primera' }), previaDe({ id: 'segunda' })], PAYLOAD_CON_ESA_REUNION, [], {}, AHORA);
  assert.equal(r.meetings.length, 2);
  const atadas = r.meetings.filter(x => x.outlookEventId);
  assert.equal(atadas.length, 1);
  assert.equal(atadas[0].rpId, 'h1:2026-12-16:11:00');
  assert.equal(r.meetings[0].outlookEventId, 'u1');          // la primera
  assert.equal(r.meetings[1].outlookEventId, undefined);     // la segunda, intacta
  assert.equal(r.meetings[1].id, 'segunda');
});

// ---- Entre dispositivos: el id no cambia, asi que no hay duplicado ni aviso nuevo ----
const LISTAS_SYNC = corte('var _SYNC_LISTS = [', '];');
test('el celular con la propuesta y la Mac con la adoptada se mezclan en UNA reunion', () => {
  const adoptada = _mezclarOutlook([previaDe()], PAYLOAD_CON_ESA_REUNION, [], {}, AHORA).meetings[0];
  const mezclar = montarMezcla(LISTAS_SYNC);
  const r = mezclar({ meetings: [previaDe()] }, { meetings: [adoptada] });
  assert.equal(r.meetings.length, 1);
  assert.equal(r.meetings[0].id, 'm1');
});
test('control: si la adoptada cambiara de id, la mezcla dejaria DOS', () => {
  const adoptada = _mezclarOutlook([previaDe()], PAYLOAD_CON_ESA_REUNION, [], {}, AHORA).meetings[0];
  const mezclar = montarMezcla(LISTAS_SYNC);
  const r = mezclar({ meetings: [previaDe()] }, { meetings: [Object.assign({}, adoptada, { id: 'outlook_u1' })] });
  assert.equal(r.meetings.length, 2);
});
const avisar = new Function(`
  var __avisos = [], __g = {};
  var localStorage = { getItem: function(k){ return k in __g ? __g[k] : null; }, setItem: function(k, v){ __g[k] = String(v); } };
  function _fireNotification(t, b) { __avisos.push(t + '|' + b); }
  ` + ['_fechaLocal', '_esDiaEntero', '_reunionesParaAvisarYa', '_avisarReunionesNuevas'].map(fuente).join('\n') +
  '\nreturn { avisar: _avisarReunionesNuevas, avisos: __avisos };')();
test('adoptar una reunion que Pepe ya acepto no dispara un aviso de reunion nueva', () => {
  const tarde = { completa: true, eventos: [Object.assign({}, PAYLOAD_CON_ESA_REUNION.eventos[0], { inicio: '16:00', fin: '16:30' })] };
  const prop = previaDe({ startTime: '16:00', endTime: '16:00' });
  // el celular ya aviso esa reunion cuando la acepto
  assert.equal(avisar.avisar([prop], AHORA), 1);
  const adoptada = _mezclarOutlook([prop], tarde, [], {}, AHORA).meetings;
  assert.equal(adoptada[0].outlookEventId, 'u1');
  assert.equal(avisar.avisar(adoptada, AHORA), 0, 'aviso de nueva para una reunion que Pepe acepto');
  // control: con otro id el aviso SI se dispararia
  assert.equal(avisar.avisar([Object.assign({}, adoptada[0], { id: 'outlook_u1' })], AHORA), 1);
});

// ── Una reunion de duracion cero no se pinta como un rango ───────────────────
// Un correo da la hora de inicio, no la de fin: _rpAplicar escribe
// endTime = startTime y la tarjeta mostraba "11:00 - 11:00", que se lee como un
// dato tomado del correo cuando no lo es.
test('la reunion creada sigue teniendo endTime igual al startTime (el correo no da fin)', () => {
  const m = _rpAplicar(DATOS, [{ reunion: PROPUESTA, decision: 'ok' }]).meetings.at(-1);
  assert.equal(m.endTime, m.startTime, 'si esto cambia, revisar el rango de la tarjeta');
});
test('la tarjeta y el detalle callan el rango cuando inicio y fin son la misma hora', () => {
  const marca = 'm.endTime && m.endTime !== m.startTime ?';
  assert.ok(html.includes(marca), 'MeetCard pinta "11:00 - 11:00"');
  const v = 'viewMeeting.endTime && viewMeeting.endTime !== viewMeeting.startTime ?';
  assert.ok(html.includes(v), 'el detalle de la reunion pinta "11:00 - 11:00"');
});
