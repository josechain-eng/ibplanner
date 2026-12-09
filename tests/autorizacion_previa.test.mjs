// Autorizacion previa de importacion (Pepe, 9-dic-2026): la casilla del despacho,
// el aviso del Home y la senal del asistente. La regla vive dos veces (HTML y
// worker.js, que es ASCII puro): aca se ejecutan las dos y tienen que decir lo mismo.
//   Martes 18:00 se mete la solicitud -> comite el viernes -> se entrega lunes o
//   martes: pedida un martes, esta en mano a los 7 dias. Vale 90 dias.
//   Aereo: antes de la salida; se avisa desde 4 semanas antes.
//   Maritimo: a mitad del viaje (salida -> ETA Arica), NO antes: si el barco se
//   atrasa la autorizacion vence y hay que sacar otra.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(raiz, 'LifeBusinessPlanner2026.html'), 'utf8');
const worker = fs.readFileSync(path.join(raiz, 'worker.js'), 'utf8');

function cuerpo(src, i) {
  let nivel = 0;
  for (let j = src.indexOf('{', i); j < src.length; j++) {
    if (src[j] === '{') nivel++;
    else if (src[j] === '}' && --nivel === 0) return src.slice(i, j + 1);
  }
  assert.fail('no cierra');
}
function declarada(src, nombre) {
  const i = src.indexOf('function ' + nombre + '(');
  assert.ok(i >= 0, 'no encuentro function ' + nombre);
  return cuerpo(src, i);
}
const autHtml = new Function(declarada(html, '_impAutoriz') + '; return _impAutoriz;')();
const autWorker = new Function(declarada(worker, '_impAutoriz') + '; return _impAutoriz;')();

const P = (o) => Object.assign({ status: 'PENDIENTE' }, o);

test('aereo: espera, pide, ultimo martes y tarde', () => {
  const imp = P({ via: 'AEREO', dateDispatch: '2026-12-22' });          // sale martes 22-dic
  // ultimo martes util: el 15-dic (entregada el 22, antes o el dia de salir)
  assert.equal(autHtml(imp, '2026-11-20').nivel, 'espera', 'a mas de 4 semanas no apura');
  assert.match(autHtml(imp, '2026-11-20').texto, /martes 15-12/);
  const r1 = autHtml(imp, '2026-11-25');                                // dentro de las 4 semanas
  assert.equal(r1.nivel, 'pedir'); assert.equal(r1.urgencia, 'hoy');
  const r2 = autHtml(imp, '2026-12-09');                                // el martes que viene es el ultimo
  assert.equal(r2.nivel, 'pedir'); assert.equal(r2.urgencia, 'ya');
  assert.equal(autHtml(imp, '2026-12-15').urgencia, 'ya', 'el mismo martes sigue siendo ya');
  const r3 = autHtml(imp, '2026-12-16');
  assert.equal(r3.nivel, 'tarde'); assert.equal(r3.urgencia, 'ya');
});

test('maritimo: no antes de la mitad del viaje', () => {
  const imp = P({ via: 'MARITIMO', dateDispatch: '2026-12-01', etaArica: '2027-01-20' });  // 50 dias: mitad 26-dic
  const a = autHtml(imp, '2026-12-09');
  assert.equal(a.nivel, 'espera'); assert.equal(a.urgencia, null);
  assert.match(a.texto, /martes 29-12/, 'el primer martes desde la mitad');
  assert.equal(autHtml(imp, '2026-12-25').nivel, 'espera', 'el dia antes de la mitad todavia espera');
  const b = autHtml(imp, '2026-12-26');
  assert.equal(b.nivel, 'pedir'); assert.equal(b.urgencia, 'hoy');
  assert.match(b.texto, /martes 12-01/, 'ultimo martes: 7 dias antes de Arica');
  assert.equal(autHtml(imp, '2027-01-07').urgencia, 'ya');
  assert.equal(autHtml(imp, '2027-01-14').nivel, 'tarde');
});

test('aprobada: 90 dias y aviso si vence antes de llegar', () => {
  const base = { via: 'MARITIMO', dateDispatch: '2026-10-01', etaArica: '2026-12-20', autorizacion: 'APROBADA' };
  assert.equal(autHtml(P(Object.assign({ autorizacionFecha: '2026-11-25' }, base)), '2026-12-09').nivel, 'ok');
  const r = autHtml(P(Object.assign({ autorizacionFecha: '2026-10-20', etaAduana: '2027-02-01' }, base)), '2026-12-09');
  assert.equal(r.nivel, 'tarde'); assert.equal(r.urgencia, 'hoy'); assert.match(r.texto, /vence el 18-01/);
  const v = autHtml(P(Object.assign({ autorizacionFecha: '2026-08-01' }, base)), '2026-12-09');
  assert.equal(v.urgencia, 'ya'); assert.match(v.texto, /VENCIDA/);
  assert.equal(autHtml(P({ via: 'AEREO', dateDispatch: '2026-12-22', autorizacion: 'SOLICITADA' }), '2026-12-15').urgencia, null);
});

test('no aplica o no apura: cerrado, en aduana, fechas viejas, sin via', () => {
  assert.equal(autHtml({ status: 'EN_ADUANA', via: 'AEREO', dateDispatch: '2026-12-22' }, '2026-12-09'), null);
  assert.equal(autHtml({ status: 'RECIBIDO', via: 'AEREO', dateDispatch: '2026-12-22' }, '2026-12-09'), null);
  const viejo = autHtml(P({ via: 'AEREO', dateDispatch: '2026-07-23' }), '2026-12-09');
  assert.equal(viejo.nivel, 'dato'); assert.equal(viejo.urgencia, null, 'un despacho sin actualizar no hace sonar el telefono');
  assert.equal(autHtml(P({ dateDispatch: '2026-12-22' }), '2026-12-09').urgencia, null);
  assert.equal(autHtml(P({ via: 'MARITIMO', dateDispatch: '2026-12-01' }), '2026-12-09').nivel, 'dato');
});

test('la via sale de las observaciones si no esta marcada', () => {
  assert.equal(autHtml(P({ notes: 'Despacho Aereo', dateDispatch: '2026-12-22' }), '2026-12-09').urgencia, 'ya');
  assert.equal(autHtml(P({ notes: 'va en barco', dateDispatch: '2026-12-01', etaArica: '2027-01-20' }), '2026-12-09').nivel, 'espera');
});

test('la regla del HTML y la del worker dicen lo mismo', () => {
  const casos = [
    P({ via: 'AEREO', dateDispatch: '2026-12-22' }), P({ via: 'AEREO' }), P({ notes: 'aéreo', dateDispatch: '2027-01-05' }),
    P({ via: 'MARITIMO', dateDispatch: '2026-12-01', etaArica: '2027-01-20' }), P({ notes: 'marítimo', dateDispatch: '2026-11-01', etaArica: '2026-12-30' }),
    P({ via: 'MARITIMO', dateDispatch: '2026-10-01', etaArica: '2026-12-20', autorizacion: 'APROBADA', autorizacionFecha: '2026-10-20', etaAduana: '2027-02-01' }),
    P({ via: 'AEREO', dateDispatch: '2026-12-22', autorizacion: 'SOLICITADA' }), { status: 'EN_TRÁNSITO', via: 'AEREO', dateDispatch: '2026-12-29' },
    P({}), { status: 'CANCELADO' }
  ];
  let n = 0;
  for (let d = Date.UTC(2026, 9, 1); d <= Date.UTC(2027, 1, 28); d += 86400000) {
    const hoy = new Date(d).toISOString().slice(0, 10);
    for (const c of casos) { assert.deepEqual(autWorker(c, hoy), autHtml(c, hoy), hoy + ' ' + JSON.stringify(c)); n++; }
  }
  assert.ok(n > 1000);
});

test('el asistente la manda como senal y el Home como alerta', () => {
  const nombres = ['_msBolivia', '_impAutoriz', '_asisDetectar'];
  const src = worker;
  const iP = src.indexOf('var PRIO_PESO = {');
  const prio = src.slice(iP, src.indexOf('};', iP) + 2);
  const det = new Function(prio + '\n' + nombres.map(n => declarada(src, n)).join('\n') + '\nreturn _asisDetectar;')();
  const data = { clients: [{ id: 'c1', businessName: 'Kids Delux' }],
    imports: [Object.assign(P({ via: 'AEREO', dateDispatch: '2026-12-22', season: 'SS27' }), { id: 'i1', clientId: 'c1' }),
              Object.assign(P({ via: 'AEREO', dateDispatch: '2027-03-01' }), { id: 'i2', clientId: 'c1' })] };
  const nowMs = Date.UTC(2026, 11, 9, 13, 0);   // miercoles 9-dic 9:00 Bolivia
  const s = det(data, nowMs).filter(x => x.tipo === 'autorizacion');
  assert.equal(s.length, 1, 'solo el que esta en ventana');
  assert.equal(s[0].id, 'autoriz_i1'); assert.equal(s[0].urgencia, 'ya'); assert.match(s[0].texto, /Kids Delux SS27/);
  // Borde de medianoche: martes 15-dic 23:00 de Bolivia es el 16 en UTC; tiene
  // que seguir siendo el ultimo martes (pedir), no "tarde".
  const noche = det(data, Date.UTC(2026, 11, 16, 3, 0)).find(x => x.id === 'autoriz_i1');
  assert.match(noche.texto, /PEDIRLA/, 'el dia del asistente es el de Bolivia, no el UTC');
  // Home
  const win = new Function('var window = {};\n' +
    ['_impNum', '_impDiasLimite', '_impLimiteTexto', '_impAutoriz', '_impHoy'].map(n => declarada(html, n)).join('\n') + '\n' +
    cuerpo(html, html.indexOf('window._lbpAlertas = function')) + ';\nreturn window;')();
  const al = win._lbpAlertas(data, new Date(2026, 11, 9, 9, 0).getTime()).filter(a => a.id.indexOf('autoriz_') === 0);
  assert.equal(al.length, 1); assert.equal(al[0].icon, '🛂'); assert.equal(al[0].route, 'imports');
});

test('la tarjeta y el formulario del despacho la muestran', () => {
  assert.ok(html.includes("'🛂 Autorización previa'"), 'casilla en el formulario');
  assert.ok(html.includes("value:'MARITIMO'"), 'via maritimo en el formulario');
  assert.ok(html.includes("via:'',autorizacion:'',autorizacionFecha:''"), 'campos nuevos en el formulario vacio');
  assert.ok(/_impAutoriz\(imp,_impHoy\(\)\)/.test(html), 'la tarjeta del despacho llama a la regla');
});
