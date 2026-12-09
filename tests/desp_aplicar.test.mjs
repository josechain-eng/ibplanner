// Prueba la compuerta de escritura del modulo de Despachos:
//   window._despRevisar  (reglas por campo, compartidas)
//   window._despValidar  (permisiva: deja pasar lo dudoso pero lo marca)
//   window._despAplicar  (estricta: no escribe nada que no cumpla)
// Se extraen del HTML por su marca de inicio y new Function, sin navegador
// (mismo molde que camp_aplicar.test.mjs).
//
// Las pruebas sobre `autorizacion` y `autorizacionFecha` son pruebas
// unitarias de la COMPUERTA ("si alguien me pasa este campo, lo rechazo o
// aviso"). El servidor hoy no los produce (decision de la tarea 4); ninguna
// prueba de aca da por hecho que lleguen desde el flujo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const HTML = fs.readFileSync(path.join(import.meta.dirname, '..', 'LifeBusinessPlanner2026.html'), 'utf8');
const FIN = '\n};\n';
const win = {};
const FALTAN = [];
for (const nombre of ['window._despFecha = function', 'window._despHoyMs = function', 'window._despCanon = function', 'window._despHash = function', 'window._despHechoId = function', 'window._despRecortar = function', 'window._despRevisar = function', 'window._despValidar = function', 'window._despAplicar = function']) {
  const k = HTML.indexOf(nombre);
  const e = k > 0 ? HTML.indexOf(FIN, k) : -1;
  if (k < 0 || e < k) { FALTAN.push(nombre); continue; }
  new Function('window', HTML.slice(k, e + FIN.length))(win);
}
test('las funciones de la compuerta estan en el HTML, cada una con su cierre', () => {
  assert.deepEqual(FALTAN, []);
});
// _impAutoriz REAL, no una copia escrita aca.
const iA = HTML.indexOf('function _impAutoriz(imp, hoy) {');
assert.ok(iA > 0, 'no encuentro _impAutoriz');
const jA = HTML.indexOf('\n}\n', iA);
const _impAutoriz = new Function(HTML.slice(iA, jA + 3) + '\nreturn _impAutoriz;')();

const validar = (...a) => win._despValidar(...a);
const aplicar = (...a) => win._despAplicar(...a);
const HOY = '2026-12-09';
const dia = (base, n) => new Date(Date.UTC(+base.slice(0, 4), +base.slice(5, 7) - 1, +base.slice(8, 10) + n)).toISOString().slice(0, 10);

const imp = (over) => Object.assign({
  id: 'imp_1', clientId: 'cl_boss', status: 'EN_TRÁNSITO', dateDispatch: '2026-11-20',
  etaArica: '', etaAduana: '', etaStorage: '', limiteAduana: '', bultos: '',
  via: '', autorizacion: '', autorizacionFecha: '', notes: ''
}, over || {});
const BASE = (over) => ({ imports: [imp(over)], despachoHechos: [] });
const acc = (campos, extra) => Object.assign({ ref: 'CMI187', importId: 'imp_1', campos: campos || {}, hechos: [] }, extra || {});
const hecho = (over) => Object.assign({ id: 'msg-1', fecha: '2026-12-01', texto: 'ETA Arica 15/12' }, over || {});
const run = (campos, over, hoy) => aplicar(BASE(over), [acc(campos)], hoy || HOY);
const imp0 = (r) => r.imports[0];
// cambios a CAMPOS del despacho (el vinculo embarque/operacion y los hechos se miran aparte)
const camb = (r) => r.aplicadas.filter(x => x.campo && x.campo !== 'embarque' && x.campo !== 'operacion');

// ---------- fechas ----------
const FECHAS = ['etaArica', 'etaAduana', 'etaStorage', 'limiteAduana'];

test('una fecha valida se escribe, en cada uno de los cuatro campos', () => {
  for (const f of FECHAS) {
    const r = run({ [f]: '2026-12-15' });
    assert.equal(imp0(r)[f], '2026-12-15', f);
    assert.equal(r.avisos.length, 0, f);
  }
});

test('no escribe una fecha que no parsea', () => {
  const malas = ['2026-13-45', '2026-02-30', '2026-00-10', '15/12/2026', 'manana', '', '2026-12-15T10:00',
    ' 2026-12-15', '2026-12-15 ', '2026-1-5', '26-12-15', 'NaN-NaN-NaN', '2026-12-1x'];
  for (const f of FECHAS) for (const m of malas) {
    const r = run({ [f]: m }, { [f]: '2026-10-01' });
    assert.equal(imp0(r)[f], '2026-10-01', f + ' <- ' + JSON.stringify(m));
    assert.ok(r.avisos.some(a => a.campo === f), 'sin aviso para ' + f + ' <- ' + JSON.stringify(m));
    assert.equal(camb(r).length, 0);
  }
});

test('una fecha que no es texto no se escribe', () => {
  for (const m of [20261215, null, undefined, {}, [], ['2026-12-15'], true, new Date(Date.UTC(2026, 11, 15))]) {
    const r = run({ etaArica: m });
    assert.equal(imp0(r).etaArica, '', JSON.stringify(m));
    assert.equal(camb(r).length, 0);
  }
});

test('el 30 de febrero y el 29 de febrero de un anio no bisiesto no existen', () => {
  assert.equal(imp0(run({ etaArica: '2027-02-29' })).etaArica, '');
  assert.equal(imp0(run({ etaArica: '2028-02-29' })).etaArica, '2028-02-29');
});

test('el rango de fechas tiene bordes: 2020-01-01 y hoy+730', () => {
  assert.equal(imp0(run({ etaArica: '2020-01-01' })).etaArica, '2020-01-01');
  assert.equal(imp0(run({ etaArica: '2019-12-31' })).etaArica, '');
  assert.equal(imp0(run({ etaArica: dia(HOY, 730) })).etaArica, dia(HOY, 730));
  assert.equal(imp0(run({ etaArica: dia(HOY, 731) })).etaArica, '');
  assert.equal(imp0(run({ etaArica: '0001-01-01' })).etaArica, '');
  assert.equal(imp0(run({ etaArica: '9999-12-31' })).etaArica, '');
});

test('el rango se mide contra el `hoy` que se pasa, no contra el reloj', () => {
  const lejos = dia(HOY, 800);
  assert.equal(imp0(run({ etaArica: lejos }, null, HOY)).etaArica, '');
  assert.equal(imp0(run({ etaArica: lejos }, null, dia(HOY, 100))).etaArica, lejos);
});

test('un `hoy` ilegible no apaga el control de rango (cae al reloj)', () => {
  const r = aplicar(BASE(), [acc({ etaArica: '9999-12-31' })], 'basura');
  assert.equal(imp0(r).etaArica, '');
});

// ---------- estado ----------
test('el estado propuesto entra si es EN_TRANSITO, EN_ADUANA o EN_ALMACEN', () => {
  assert.equal(imp0(run({ estado: 'EN_ADUANA' })).status, 'EN_ADUANA');
  assert.equal(imp0(run({ estado: 'EN_ALMACÉN' })).status, 'EN_ALMACÉN');
  assert.equal(imp0(run({ estado: 'EN_TRÁNSITO' }, { status: 'PENDIENTE' })).status, 'EN_TRÁNSITO');
});

test('nunca escribe RECIBIDO', () => {
  for (const base of ['PENDIENTE', 'EN_TRÁNSITO', 'EN_ADUANA', 'EN_ALMACÉN']) {
    const r = run({ estado: 'RECIBIDO' }, { status: base });
    assert.equal(imp0(r).status, base);
    assert.ok(r.avisos.some(a => a.campo === 'estado'));
    assert.equal(camb(r).length, 0);
  }
});

test('un estado fuera de la lista no se escribe (CANCELADO, PENDIENTE, sin acento, minusculas, basura)', () => {
  for (const m of ['CANCELADO', 'PENDIENTE', 'EN_TRANSITO', 'en_aduana', 'En_Aduana', ' EN_ADUANA', 'EN_ADUANA ', '', 'ENTREGADO', 5, null, ['EN_ADUANA']]) {
    const r = run({ estado: m }, { status: 'EN_TRÁNSITO' });
    assert.equal(imp0(r).status, 'EN_TRÁNSITO', JSON.stringify(m));
    assert.equal(camb(r).length, 0, JSON.stringify(m));
  }
});

test('un correo no reabre un despacho RECIBIDO ni uno CANCELADO', () => {
  for (const base of ['RECIBIDO', 'CANCELADO']) {
    const r = run({ estado: 'EN_ADUANA' }, { status: base });
    assert.equal(imp0(r).status, base);
    assert.ok(r.avisos.some(a => new RegExp(base).test(a.motivo)));
  }
});

test('un correo viejo no hace retroceder el estado', () => {
  const r = run({ estado: 'EN_TRÁNSITO' }, { status: 'EN_ADUANA' });
  assert.equal(imp0(r).status, 'EN_ADUANA');
  assert.ok(r.avisos.some(a => a.campo === 'estado'));
  const r2 = run({ estado: 'EN_ADUANA' }, { status: 'EN_ALMACÉN' });
  assert.equal(imp0(r2).status, 'EN_ALMACÉN');
});

test('repetir el estado que ya tiene no es un cambio ni un aviso', () => {
  const r = run({ estado: 'EN_ADUANA' }, { status: 'EN_ADUANA' });
  assert.equal(camb(r).length, 0);
  assert.equal(r.avisos.length, 0);
});

// ---------- via ----------
test('via: solo AEREO o MARITIMO', () => {
  assert.equal(imp0(run({ via: 'AEREO' })).via, 'AEREO');
  assert.equal(imp0(run({ via: 'MARITIMO' })).via, 'MARITIMO');
});

test('rechaza una via que no sea AEREO o MARITIMO', () => {
  for (const m of ['aereo', 'AÉREO', 'MARÍTIMO', 'TERRESTRE', 'AEREO ', '', 'MARITIMO,AEREO', 1, null]) {
    const r = run({ via: m }, { via: 'AEREO' });
    assert.equal(imp0(r).via, 'AEREO', JSON.stringify(m));
    assert.ok(r.avisos.some(a => a.campo === 'via'), JSON.stringify(m));
  }
});

// ---------- autorizacion (pruebas de la compuerta, no del flujo) ----------
test('rechaza una autorizacion que no sea SOLICITADA o APROBADA', () => {
  for (const m of ['sin pedir', '', 'aprobada', 'Aprobada', 'RECHAZADA', 'PENDIENTE', 'APROBADA ', 'NO APROBADA', true, null]) {
    const r = run({ autorizacion: m, autorizacionFecha: '2026-12-01' });
    assert.equal(imp0(r).autorizacion, '', JSON.stringify(m));
    assert.ok(r.avisos.some(a => a.campo === 'autorizacion'), JSON.stringify(m));
  }
});

test('SOLICITADA se escribe sin fecha', () => {
  const r = run({ autorizacion: 'SOLICITADA' });
  assert.equal(imp0(r).autorizacion, 'SOLICITADA');
  assert.equal(r.avisos.length, 0);
});

test('APROBADA sin autorizacionFecha no se aplica en silencio: deja aviso', () => {
  const r = run({ autorizacion: 'APROBADA' });
  assert.equal(imp0(r).autorizacion, '');
  assert.ok(r.avisos.some(a => a.campo === 'autorizacion' && /fecha/i.test(a.motivo)), JSON.stringify(r.avisos));
  assert.equal(camb(r).length, 0);
});

test('APROBADA sin fecha en el mismo pedido no se rescata con una fecha vieja del registro', () => {
  const r = run({ autorizacion: 'APROBADA' }, { autorizacion: 'SOLICITADA', autorizacionFecha: '2026-03-01' });
  assert.equal(imp0(r).autorizacion, 'SOLICITADA');
  assert.ok(r.avisos.some(a => a.campo === 'autorizacion'));
});

test('APROBADA con una fecha valida se aplica las dos', () => {
  const r = run({ autorizacion: 'APROBADA', autorizacionFecha: '2026-12-01' });
  assert.equal(imp0(r).autorizacion, 'APROBADA');
  assert.equal(imp0(r).autorizacionFecha, '2026-12-01');
  assert.equal(r.avisos.length, 0);
});

test('APROBADA con una fecha ilegible no se aplica ni ella ni la fecha', () => {
  const r = run({ autorizacion: 'APROBADA', autorizacionFecha: '01/12/2026' });
  assert.equal(imp0(r).autorizacion, '');
  assert.equal(imp0(r).autorizacionFecha, '');
  assert.ok(r.avisos.some(a => a.campo === 'autorizacion'));
  assert.ok(r.avisos.some(a => a.campo === 'autorizacionFecha'));
});

test('una autorizacionFecha a mas de 1 ano vista no se aplica (ni la aprobacion que depende de ella)', () => {
  const r = run({ autorizacion: 'APROBADA', autorizacionFecha: dia(HOY, 366) });
  assert.equal(imp0(r).autorizacionFecha, '');
  assert.equal(imp0(r).autorizacion, '');
  assert.ok(r.avisos.some(a => a.campo === 'autorizacionFecha'));
});

test('la autorizacionFecha a justo 1 ano vista (hoy+365) si se aplica', () => {
  const r = run({ autorizacion: 'APROBADA', autorizacionFecha: dia(HOY, 365) });
  assert.equal(imp0(r).autorizacionFecha, dia(HOY, 365));
  assert.equal(imp0(r).autorizacion, 'APROBADA');
});

test('el limite de 1 ano de la autorizacionFecha se mide contra el `hoy` pasado', () => {
  const f = dia(HOY, 400);
  assert.equal(imp0(run({ autorizacion: 'APROBADA', autorizacionFecha: f }, null, HOY)).autorizacionFecha, '');
  assert.equal(imp0(run({ autorizacion: 'APROBADA', autorizacionFecha: f }, null, dia(HOY, 100))).autorizacionFecha, f);
});

test('una autorizacionFecha en el pasado lejano (antes de 2020) no se aplica', () => {
  const r = run({ autorizacion: 'APROBADA', autorizacionFecha: '2019-06-01' });
  assert.equal(imp0(r).autorizacion, '');
});

test('una autorizacionFecha suelta no se escribe si el despacho no esta APROBADO', () => {
  for (const base of ['', 'SOLICITADA']) {
    const r = run({ autorizacionFecha: '2026-12-01' }, { autorizacion: base });
    assert.equal(imp0(r).autorizacionFecha, '', base);
    assert.ok(r.avisos.some(a => a.campo === 'autorizacionFecha'), base);
  }
});

test('una autorizacionFecha suelta si corrige a un despacho que ya esta APROBADO', () => {
  const r = run({ autorizacionFecha: '2026-12-02' }, { autorizacion: 'APROBADA', autorizacionFecha: '2026-12-01' });
  assert.equal(imp0(r).autorizacionFecha, '2026-12-02');
});

test('SOLICITADA no baja a un despacho que ya esta APROBADO', () => {
  const r = run({ autorizacion: 'SOLICITADA' }, { autorizacion: 'APROBADA', autorizacionFecha: '2026-12-01' });
  assert.equal(imp0(r).autorizacion, 'APROBADA');
  assert.ok(r.avisos.some(a => a.campo === 'autorizacion'));
});

test('APROBADA sobre un despacho ya APROBADO, sin fecha, no es cambio ni aviso', () => {
  const r = run({ autorizacion: 'APROBADA' }, { autorizacion: 'APROBADA', autorizacionFecha: '2026-12-01' });
  assert.equal(r.avisos.length, 0);
  assert.equal(camb(r).length, 0);
});

// ---------- bultos y bl ----------
test('bultos: entero positivo, se guarda como texto (el formulario lo guarda asi)', () => {
  assert.equal(imp0(run({ bultos: '120' })).bultos, '120');
  assert.equal(imp0(run({ bultos: 120 })).bultos, '120');
});

test('bultos: rechaza lo que no es un entero positivo razonable', () => {
  for (const m of ['0', 0, '-5', -5, '1.5', 1.5, 'abc', '', '1e3', ' 12', '12 ', 1e9, '1000000', NaN, Infinity, null, {}, '０１２']) {
    const r = run({ bultos: m }, { bultos: '7' });
    assert.equal(imp0(r).bultos, '7', JSON.stringify(m));
    assert.ok(r.avisos.some(a => a.campo === 'bultos'), JSON.stringify(m));
  }
});

test('bultos: el borde alto 99999 entra y 100000 no', () => {
  assert.equal(imp0(run({ bultos: '99999' })).bultos, '99999');
  assert.equal(imp0(run({ bultos: '100000' })).bultos, '');
});

test('bl: un conocimiento de embarque normal se escribe', () => {
  const r = run({ bl: 'HLCUBC1260848321' });
  assert.equal(imp0(r).bl, 'HLCUBC1260848321');
});

test('bl: rechaza HTML, saltos de linea, muy corto, muy largo y no-texto', () => {
  for (const m of ['<img src=x onerror=alert(1)>', 'ABC123\nDEF', 'AB12', 'A'.repeat(41), '', 12345678, null, '   ', 'ABC<123>']) {
    const r = run({ bl: m });
    assert.equal(imp0(r).bl, undefined, JSON.stringify(m));
    assert.ok(r.avisos.some(a => a.campo === 'bl'), JSON.stringify(m));
  }
});

test('bl: el borde 5 y 40 caracteres entra', () => {
  assert.equal(imp0(run({ bl: 'AB123' })).bl, 'AB123');
  assert.equal(imp0(run({ bl: 'A'.repeat(40) })).bl, 'A'.repeat(40));
});

// ---------- claves que no son del contrato ----------
test('una clave fuera de la lista no se escribe en el registro', () => {
  const campos = JSON.parse('{"status":"RECIBIDO","id":"imp_hack","clientId":"cl_otro","amount":"999999","embarque":"X","received":"2026-12-01","notes":"hola","__proto__":{"polluted":1},"constructor":"x"}');
  const antes = JSON.stringify(BASE());
  const r = aplicar(BASE(), [acc(campos, { ref: 'hilo sin codigo' })], HOY); // sin codigo: el vinculo no escribe embarque
  assert.equal(JSON.stringify({ imports: r.imports, despachoHechos: r.despachoHechos }), antes);
  assert.equal(camb(r).length, 0);
  assert.ok(r.avisos.length >= 1);
  assert.equal({}.polluted, undefined);
  assert.equal(Object.prototype.polluted, undefined);
});

// ---------- importId, embarque, operacion ----------
test('un importId que no existe no escribe campos y deja aviso', () => {
  const r = aplicar(BASE(), [acc({ etaArica: '2026-12-15' }, { importId: 'imp_nope' })], HOY);
  assert.equal(imp0(r).etaArica, '');
  assert.ok(r.avisos.some(a => /importId|despacho/i.test(a.motivo)));
  assert.equal(camb(r).length, 0);
});

test('un importId inexistente no frena los hechos del hilo', () => {
  const r = aplicar(BASE(), [acc({}, { importId: 'imp_nope', hechos: [hecho()] })], HOY);
  assert.equal(r.despachoHechos.length, 1);
});

test('sin importId (hilo todavia sin vincular), los hechos entran y los campos no', () => {
  const a = acc({ etaArica: '2026-12-15' }, { hechos: [hecho()] });
  delete a.importId;
  const r = aplicar(BASE(), [a], HOY);
  assert.equal(imp0(r).etaArica, '');
  assert.equal(r.despachoHechos.length, 1);
});

test('un importId que es "__proto__" o "constructor" no encuentra nada', () => {
  for (const id of ['__proto__', 'constructor', 'toString', 'length']) {
    const r = aplicar(BASE(), [acc({ etaArica: '2026-12-15' }, { importId: id })], HOY);
    assert.equal(imp0(r).etaArica, '', id);
  }
});

test('el vinculo escribe el embarque y la operacion en el registro la primera vez', () => {
  const r = aplicar(BASE(), [acc({}, { operacion: '16/03/2026 (00165148-51)' })], HOY);
  assert.equal(imp0(r).embarque, 'CMI187');
  assert.equal(imp0(r).operacion, '16/03/2026 (00165148-51)');
});

test('la operacion que ya tiene el registro no se pisa (mismo embarque, sin forzar)', () => {
  const r = aplicar(BASE({ embarque: 'CMI187', operacion: 'la de Pepe' }), [acc({}, { operacion: 'otra' })], HOY);
  assert.equal(imp0(r).embarque, 'CMI187');
  assert.equal(imp0(r).operacion, 'la de Pepe');
  assert.equal(r.avisos.length, 0);
});

test('un ref que no es codigo no pisa el embarque ni la operacion que ya tiene el registro', () => {
  const r = aplicar(BASE({ embarque: 'CMI999', operacion: 'la de Pepe' }), [acc({}, { ref: 'asunto libre', operacion: 'otra' })], HOY);
  assert.equal(imp0(r).embarque, 'CMI999');
  assert.equal(imp0(r).operacion, 'la de Pepe');
});

test('un ref que no parece codigo de embarque no se escribe como embarque (los hechos si entran)', () => {
  const r = aplicar(BASE(), [acc({}, { ref: 'cotizacion aerea 8 pallets', hechos: [hecho()] })], HOY);
  assert.equal(imp0(r).embarque, undefined);
  assert.equal(r.despachoHechos.length, 1);
  assert.equal(r.despachoHechos[0].embarque, 'cotizacion aerea 8 pallets');
});

test('una operacion que no es texto, vacia o enorme no se escribe', () => {
  for (const m of [5, '', '   ', {}, 'x'.repeat(201), null]) {
    const r = aplicar(BASE(), [acc({}, { operacion: m })], HOY);
    assert.equal(imp0(r).operacion, undefined, JSON.stringify(m));
  }
});

// ---------- hechos ----------
test('el msgId queda en `msgId`, el id es de contenido y el ref pasa a ser el embarque', () => {
  const r = aplicar(BASE(), [acc({}, { hechos: [{ msgId: 'abc@x', fecha: '2026-12-01', texto: 'cita' }] })], HOY);
  // el id de la entrada es de CONTENIDO (embarque+msgId+texto), no el Message-ID: ese va en `msgId`
  assert.deepEqual(r.despachoHechos, [{ id: win._despHechoId('CMI187', 'abc@x', 'cita'), embarque: 'CMI187', msgId: 'abc@x', fecha: '2026-12-01', texto: 'cita' }]);
});

test('tambien acepta el hecho ya con `id` (la forma de la tarjeta)', () => {
  const r = aplicar(BASE(), [acc({}, { hechos: [hecho({ id: 'k1' })] })], HOY);
  assert.deepEqual(r.despachoHechos, [{ id: win._despHechoId('CMI187', 'k1', 'ETA Arica 15/12'), embarque: 'CMI187', msgId: 'k1', fecha: '2026-12-01', texto: 'ETA Arica 15/12' }]);
});

test('el texto del hecho se guarda TAL CUAL: sin recortar, sin escapar, sin sanear', () => {
  const textos = ['  con espacios al borde  ', '<img src=x onerror=alert(1)>', '<script>alert(1)</script> & "comillas" \'x\'',
    'linea 1\nlinea 2\t\ttab', 'ETA ​con invisible', 'a'.repeat(900), 'emoji \u{1F6A2} y acentos áéíóú', '&lt;ya escapado&gt;'];
  for (const t of textos) {
    const r = aplicar(BASE(), [acc({}, { hechos: [hecho({ texto: t })] })], HOY);
    assert.equal(r.despachoHechos.length, 1, JSON.stringify(t).slice(0, 40));
    assert.equal(r.despachoHechos[0].texto, t);
  }
});

test('un hecho sin texto, con texto vacio o que no es texto no entra', () => {
  for (const t of ['', '   \n ', null, undefined, 5, {}, ['x']]) {
    const r = aplicar(BASE(), [acc({}, { hechos: [hecho({ texto: t })] })], HOY);
    assert.equal(r.despachoHechos.length, 0, JSON.stringify(t));
    assert.ok(r.avisos.length >= 1);
  }
});

test('un texto de mas de 1000 caracteres no entra (se rechaza, no se recorta)', () => {
  assert.equal(aplicar(BASE(), [acc({}, { hechos: [hecho({ texto: 'a'.repeat(1000) })] })], HOY).despachoHechos[0].texto.length, 1000);
  assert.equal(aplicar(BASE(), [acc({}, { hechos: [hecho({ texto: 'a'.repeat(1001) })] })], HOY).despachoHechos.length, 0);
});

test('un hecho sin id, con id vacio o que no es texto no entra', () => {
  for (const i of [undefined, '', '   ', 5, null, {}]) {
    const h = hecho(); h.id = i;
    const r = aplicar(BASE(), [acc({}, { hechos: [h] })], HOY);
    assert.equal(r.despachoHechos.length, 0, JSON.stringify(i));
  }
});

test('un id de mas de 300 caracteres no entra', () => {
  assert.equal(aplicar(BASE(), [acc({}, { hechos: [hecho({ id: 'a'.repeat(300) })] })], HOY).despachoHechos.length, 1);
  assert.equal(aplicar(BASE(), [acc({}, { hechos: [hecho({ id: 'a'.repeat(301) })] })], HOY).despachoHechos.length, 0);
});

test('un hecho con fecha que no parsea o fuera de rango no entra', () => {
  for (const f of ['2026-13-01', '01/12/2026', '', undefined, 20261201, '2026-12-01T10:00', '1999-01-01', dia(HOY, 31)]) {
    const r = aplicar(BASE(), [acc({}, { hechos: [hecho({ fecha: f })] })], HOY);
    assert.equal(r.despachoHechos.length, 0, JSON.stringify(f));
  }
});

test('la fecha de un hecho puede ser hoy y manana (un correo de un huso adelantado), no mas; ni antes de 2020', () => {
  assert.equal(aplicar(BASE(), [acc({}, { hechos: [hecho({ fecha: HOY })] })], HOY).despachoHechos.length, 1);
  assert.equal(aplicar(BASE(), [acc({}, { hechos: [hecho({ fecha: dia(HOY, 1) })] })], HOY).despachoHechos.length, 1);
  assert.equal(aplicar(BASE(), [acc({}, { hechos: [hecho({ fecha: dia(HOY, 2) })] })], HOY).despachoHechos.length, 0);
  assert.equal(aplicar(BASE(), [acc({}, { hechos: [hecho({ fecha: '2020-01-01' })] })], HOY).despachoHechos.length, 1);
  assert.equal(aplicar(BASE(), [acc({}, { hechos: [hecho({ fecha: '2019-12-31' })] })], HOY).despachoHechos.length, 0);
});

test('un ref vacio o enorme no deja entrar hechos', () => {
  for (const ref of ['', '   ', undefined, 5, 'x'.repeat(81)]) {
    const r = aplicar(BASE(), [acc({}, { ref, hechos: [hecho()] })], HOY);
    assert.equal(r.despachoHechos.length, 0, JSON.stringify(ref));
  }
});

test('el mismo hecho dos veces en la misma tanda no duplica la bitacora', () => {
  const r = aplicar(BASE(), [acc({}, { hechos: [hecho(), hecho()] })], HOY);
  assert.equal(r.despachoHechos.length, 1);
});

test('el mismo hecho aplicado dos veces (doble click, reabrir la tarjeta) no duplica la bitacora', () => {
  const a = acc({}, { hechos: [hecho()] });
  const r1 = aplicar(BASE(), [a], HOY);
  const r2 = aplicar({ imports: r1.imports, despachoHechos: r1.despachoHechos }, [a], HOY);
  assert.equal(r2.despachoHechos.length, 1);
});

test('dos citas distintas del mismo correo (mismo id) se guardan las dos', () => {
  const r = aplicar(BASE(), [acc({}, { hechos: [hecho({ texto: 'cita uno' }), hecho({ texto: 'cita dos' })] })], HOY);
  assert.equal(r.despachoHechos.length, 2);
});

test('el mismo correo citado en dos embarques distintos se guarda en los dos', () => {
  const r = aplicar(BASE(), [acc({}, { ref: 'CMI187', hechos: [hecho()] }), acc({}, { ref: 'CMI188', hechos: [hecho()] })], HOY);
  assert.equal(r.despachoHechos.length, 2);
  assert.deepEqual(r.despachoHechos.map(h => h.embarque).sort(), ['CMI187', 'CMI188']);
});

test('el dedup compara el texto exacto: una diferencia de un espacio es otra cita', () => {
  const r = aplicar(BASE(), [acc({}, { hechos: [hecho({ texto: 'ETA 15/12' }), hecho({ texto: 'ETA 15/12 ' })] })], HOY);
  assert.equal(r.despachoHechos.length, 2);
});

test('los hechos nuevos van arriba (lo mas nuevo primero) y lo que ya estaba se conserva', () => {
  const previo = { id: 'viejo', embarque: 'CMI100', fecha: '2026-10-01', texto: 'antiguo' };
  const data = { imports: [imp()], despachoHechos: [previo] };
  const r = aplicar(data, [acc({}, { hechos: [hecho({ id: 'a', fecha: '2026-11-01', texto: 'a' }), hecho({ id: 'b', fecha: '2026-12-05', texto: 'b' })] })], HOY);
  assert.deepEqual(r.despachoHechos.map(h => h.texto), ['b', 'a', 'antiguo']);
  assert.deepEqual(r.despachoHechos[2], previo);   // lo anterior sale intacto
});

test('un hecho invalido no tumba a los validos de la misma accion', () => {
  const r = aplicar(BASE(), [acc({}, { hechos: [hecho({ id: 'ok1' }), hecho({ id: 'mal', texto: '' }), hecho({ id: 'ok2', texto: 'otra' })] })], HOY);
  assert.deepEqual(r.despachoHechos.map(h => h.msgId).sort(), ['ok1', 'ok2']);
});

test('una lista de hechos que no es lista se ignora sin romper', () => {
  for (const hs of [null, undefined, 'x', 5, {}]) {
    const r = aplicar(BASE(), [acc({ etaArica: '2026-12-15' }, { hechos: hs })], HOY);
    assert.equal(r.despachoHechos.length, 0);
    assert.equal(imp0(r).etaArica, '2026-12-15');
  }
});

// ---------- forma del resultado y robustez ----------
test('no muta lo que recibe', () => {
  const data = BASE();
  data.despachoHechos.push({ id: 'p', embarque: 'X1', fecha: '2026-10-01', texto: 't' });
  const acciones = [acc({ etaArica: '2026-12-15', estado: 'EN_ADUANA' }, { operacion: 'op', hechos: [hecho()] })];
  const d0 = JSON.stringify(data), a0 = JSON.stringify(acciones);
  aplicar(data, acciones, HOY);
  assert.equal(JSON.stringify(data), d0);
  assert.equal(JSON.stringify(acciones), a0);
});

test('los despachos que no se tocan salen intactos y en el mismo orden', () => {
  const data = { imports: [imp({ id: 'a' }), imp({ id: 'imp_1' }), imp({ id: 'c' })], despachoHechos: [] };
  const r = aplicar(data, [acc({ etaArica: '2026-12-15' })], HOY);
  assert.deepEqual(r.imports.map(x => x.id), ['a', 'imp_1', 'c']);
  assert.deepEqual(r.imports[0], data.imports[0]);
  assert.deepEqual(r.imports[2], data.imports[2]);
  assert.equal(r.imports[1].etaArica, '2026-12-15');
});

test('aplicadas lista cada cambio real con de/a, y no lista lo que ya estaba igual', () => {
  const r = aplicar(BASE({ etaArica: '2026-12-10' }), [acc({ etaArica: '2026-12-15', etaAduana: '2026-12-20', via: '' }, { hechos: [hecho()] })], HOY);
  const campos = camb(r).map(x => x.campo).sort();
  assert.deepEqual(campos, ['etaAduana', 'etaArica']);
  const e = r.aplicadas.find(x => x.campo === 'etaArica');
  assert.equal(e.de, '2026-12-10'); assert.equal(e.a, '2026-12-15');
  assert.equal(e.importId, 'imp_1'); assert.equal(e.ref, 'CMI187');
  assert.ok(r.aplicadas.some(x => x.hecho === 'msg-1'));
  const r2 = aplicar({ imports: r.imports, despachoHechos: r.despachoHechos }, [acc({ etaArica: '2026-12-15', etaAduana: '2026-12-20' }, { hechos: [hecho()] })], HOY);
  assert.equal(r2.aplicadas.length, 0);
});

test('entradas basura no rompen: data nulo, acciones nulo, items nulos, sin imports', () => {
  assert.deepEqual(aplicar(null, null, HOY), { imports: [], despachoHechos: [], aplicadas: [], avisos: [], _deletedIds: {} });
  assert.deepEqual(aplicar(undefined, 'x', HOY), { imports: [], despachoHechos: [], aplicadas: [], avisos: [], _deletedIds: {} });
  const r = aplicar({}, [null, undefined, 5, 'x', [], acc({ etaArica: '2026-12-15' })], HOY);
  assert.deepEqual(r.imports, []);
  assert.ok(r.avisos.length >= 1);
  const r2 = aplicar({ imports: [null, imp()], despachoHechos: null }, [acc({ etaArica: '2026-12-15' })], HOY);
  assert.equal(r2.imports[1].etaArica, '2026-12-15');
  assert.deepEqual(r2.despachoHechos, []);
});

test('`campos` que no es un objeto se ignora sin romper', () => {
  for (const c of [null, 'x', 5, [], undefined]) {
    const r = aplicar(BASE(), [acc(c, { hechos: [hecho()] })], HOY);
    assert.equal(r.despachoHechos.length, 1);
    assert.equal(camb(r).length, 0);
  }
});

test('dos acciones sobre el mismo despacho se acumulan sin pisarse', () => {
  const r = aplicar(BASE(), [acc({ etaArica: '2026-12-15' }), acc({ etaAduana: '2026-12-20' })], HOY);
  assert.equal(imp0(r).etaArica, '2026-12-15');
  assert.equal(imp0(r).etaAduana, '2026-12-20');
});

test('el APROBADA de una accion se evalua con el estado que dejo la accion anterior', () => {
  const r = aplicar(BASE(), [acc({ autorizacion: 'APROBADA', autorizacionFecha: '2026-12-01' }), acc({ autorizacion: 'SOLICITADA' })], HOY);
  assert.equal(imp0(r).autorizacion, 'APROBADA');
});

// ---------- _despValidar: permisiva ----------
test('validar: un hilo limpio no tiene avisos y conserva sus campos', () => {
  const v = validar({ ref: 'CMI187', campos: { etaArica: '2026-12-15', estado: 'EN_ADUANA', via: 'MARITIMO' } }, HOY);
  assert.deepEqual(v.campos, { etaArica: '2026-12-15', estado: 'EN_ADUANA', via: 'MARITIMO' });
  assert.deepEqual(v.avisos, []);
});

test('validar es permisiva: deja pasar lo dudoso y lo marca, no lo borra', () => {
  const v = validar({ campos: { estado: 'RECIBIDO', etaArica: '15/12/2026', via: 'TERRESTRE' } }, HOY);
  assert.equal(v.campos.estado, 'RECIBIDO');
  assert.equal(v.campos.etaArica, '15/12/2026');
  assert.equal(v.campos.via, 'TERRESTRE');
  assert.deepEqual(v.avisos.map(a => a.campo).sort(), ['estado', 'etaArica', 'via']);
  for (const a of v.avisos) assert.ok(typeof a.motivo === 'string' && a.motivo.length > 0);
});

test('validar avisa APROBADA sin fecha y la fecha suelta', () => {
  assert.ok(validar({ campos: { autorizacion: 'APROBADA' } }, HOY).avisos.some(a => a.campo === 'autorizacion'));
  assert.ok(validar({ campos: { autorizacionFecha: '2026-12-01' } }, HOY).avisos.some(a => a.campo === 'autorizacionFecha'));
  assert.deepEqual(validar({ campos: { autorizacion: 'APROBADA', autorizacionFecha: '2026-12-01' } }, HOY).avisos, []);
});

test('validar quita las claves desconocidas y avisa', () => {
  const v = validar({ campos: JSON.parse('{"etaArica":"2026-12-15","status":"RECIBIDO","__proto__":{"x":1}}') }, HOY);
  assert.deepEqual(Object.keys(v.campos), ['etaArica']);
  assert.ok(v.avisos.some(a => a.campo === 'status'));
});

test('validar no rompe con basura y no muta', () => {
  for (const h of [null, undefined, 5, 'x', [], {}, { campos: null }, { campos: 'x' }]) {
    const v = validar(h, HOY);
    assert.deepEqual(v.campos, {});
    assert.ok(Array.isArray(v.avisos));
  }
  const hilo = { ref: 'A1', campos: { estado: 'RECIBIDO' } };
  const s = JSON.stringify(hilo);
  validar(hilo, HOY);
  assert.equal(JSON.stringify(hilo), s);
});

test('validar y aplicar no se contradicen: lo que validar no marca, aplicar lo escribe; lo que marca, no', () => {
  const casos = [
    { etaArica: '2026-12-15' }, { etaArica: '2026-15-15' }, { estado: 'EN_ADUANA' }, { estado: 'RECIBIDO' },
    { estado: 'CANCELADO' }, { via: 'AEREO' }, { via: 'aereo' }, { autorizacion: 'SOLICITADA' },
    { autorizacion: 'APROBADA' }, { autorizacion: 'APROBADA', autorizacionFecha: '2026-12-01' },
    { autorizacion: 'APROBADA', autorizacionFecha: dia(HOY, 400) }, { autorizacion: 'rechazada' },
    { bultos: '12' }, { bultos: '-1' }, { bl: 'HLCUBC1260848321' }, { bl: '<b>' }, { limiteAduana: 'x' },
    { autorizacionFecha: '2026-12-01' }
  ];
  for (const c of casos) {
    const v = validar({ campos: c }, HOY);
    const r = aplicar(BASE(), [acc(c)], HOY);
    // el despacho de prueba no esta APROBADO ni en estado terminal, asi que
    // el contexto extra de aplicar no agrega ni quita rechazos a estos casos
    assert.equal(r.avisos.length === 0, v.avisos.length === 0, JSON.stringify(c));
    const escritos = camb(r).length;
    if (v.avisos.length === 0) assert.equal(escritos, Object.keys(c).length, JSON.stringify(c));
    else assert.ok(escritos < Object.keys(c).length, JSON.stringify(c));
  }
});

// ---------- la consecuencia real ----------
test('aplicar ETA Arica a un maritimo cambia el texto de _impAutoriz', () => {
  const antes = imp({ status: 'EN_TRÁNSITO', via: 'MARITIMO', dateDispatch: '2026-11-20', etaArica: '' });
  const r = aplicar({ imports: [antes], despachoHechos: [] }, [acc({ etaArica: '2026-12-22' })], HOY);
  const despues = r.imports[0];
  assert.equal(despues.etaArica, '2026-12-22');
  const tAntes = _impAutoriz(antes, HOY).texto;
  const tDespues = _impAutoriz(despues, HOY).texto;
  assert.notEqual(tDespues, tAntes);
  assert.match(tAntes, /faltan la salida y la ETA Arica/);
  assert.match(tDespues, /PEDIRLA/);
  // y lo que la tarjeta muestre tiene que ser exactamente lo que da la funcion real
  assert.equal(_impAutoriz(r.imports[0], HOY).texto, tDespues);
});

test('un despacho con otro embarque no recibe los campos de este hilo (vinculo equivocado)', () => {
  const r = aplicar(BASE({ embarque: 'CMI999' }), [acc({ etaArica: '2026-12-15' })], HOY);
  assert.equal(imp0(r).etaArica, '');
  assert.ok(r.avisos.some(a => /embarque/i.test(a.motivo)));
});

test('el mismo embarque escrito distinto (minusculas, guion) si es el mismo', () => {
  const r = aplicar(BASE({ embarque: 'cmi-187' }), [acc({ etaArica: '2026-12-15' })], HOY);
  assert.equal(imp0(r).etaArica, '2026-12-15');
});

test('IMP-052-26 no se confunde con IMP-052-25', () => {
  const r = aplicar(BASE({ embarque: 'IMP-052-25' }), [acc({ etaArica: '2026-12-15' }, { ref: 'IMP-052-26' })], HOY);
  assert.equal(imp0(r).etaArica, '');
});

test('un despacho sin vincular que llega con ref no-codigo no queda bloqueado por el chequeo de embarque', () => {
  const r = aplicar(BASE({ embarque: 'CMI999' }), [acc({ etaArica: '2026-12-15' }, { ref: 'asunto sin codigo' })], HOY);
  assert.equal(imp0(r).etaArica, '2026-12-15');
});

// ---------- _despRevisar directa (sin despacho) ----------
const revisar = (...a) => win._despRevisar(...a);

test('revisar sin despacho: RECIBIDO, CANCELADO y PENDIENTE nunca llegan a `validos`', () => {
  for (const e of ['RECIBIDO', 'CANCELADO', 'PENDIENTE', 'EN_TRANSITO', 'x']) {
    const r = revisar({ estado: e }, null, HOY);
    assert.deepEqual(r.validos, {}, e);
    assert.equal(r.avisos.length, 1, e);
  }
});

test('revisar: campos que no son un objeto no dan ni validos ni avisos', () => {
  for (const c of ['x', 5, [], null, undefined, true]) {
    const r = revisar(c, null, HOY);
    assert.deepEqual(r.validos, {});
    assert.deepEqual(r.avisos, []);
    assert.deepEqual(r.conocidos, []);
  }
});

test('revisar: cada rechazo trae un solo aviso con su motivo', () => {
  for (const f of FECHAS) {
    const r = revisar({ [f]: '15/12/2026' }, null, HOY);
    assert.equal(r.avisos.length, 1, f);
    assert.match(r.avisos[0].motivo, /ilegible/);
    const r2 = revisar({ [f]: '1999-01-01' }, null, HOY);
    assert.equal(r2.avisos.length, 1, f);
    assert.match(r2.avisos[0].motivo, /rango/);
  }
  const r3 = revisar({ autorizacion: 'APROBADA', autorizacionFecha: '01/12/2026' }, null, HOY);
  assert.equal(r3.avisos.filter(a => a.campo === 'autorizacionFecha').length, 1);
  assert.match(r3.avisos.find(a => a.campo === 'autorizacionFecha').motivo, /ilegible/);
});

test('los avisos dicen por que: estado terminal y retroceso nombran el estado actual', () => {
  const a = run({ estado: 'EN_ADUANA' }, { status: 'RECIBIDO' }).avisos[0];
  assert.match(a.motivo, /RECIBIDO/);
  const b = run({ estado: 'EN_TRÁNSITO' }, { status: 'EN_ADUANA' }).avisos[0];
  assert.match(b.motivo, /EN_ADUANA/);
  assert.match(b.motivo, /EN_TRÁNSITO/);
});

// ---------- bordes y estado entre llamadas ----------
test('autorizacionFecha: el borde 2020-01-01 entra y 2019-12-31 no', () => {
  assert.equal(imp0(run({ autorizacion: 'APROBADA', autorizacionFecha: '2020-01-01' })).autorizacionFecha, '2020-01-01');
  assert.equal(imp0(run({ autorizacion: 'APROBADA', autorizacionFecha: '2019-12-31' })).autorizacionFecha, '');
});

test('bultos: 1 entra (numero y texto)', () => {
  assert.equal(imp0(run({ bultos: '1' })).bultos, '1');
  assert.equal(imp0(run({ bultos: 1 })).bultos, '1');
});

test('un valor valido de una llamada no se cuela en la siguiente (nada de estado compartido)', () => {
  const todoBien = { estado: 'EN_ADUANA', etaArica: '2026-12-15', etaAduana: '2026-12-16', etaStorage: '2026-12-17',
    limiteAduana: '2026-12-18', bultos: '120', bl: 'HLCUBC1260848321', via: 'MARITIMO', autorizacion: 'APROBADA', autorizacionFecha: '2026-12-01' };
  const ok = run(todoBien);
  assert.equal(camb(ok).length, Object.keys(todoBien).length);
  const todoMal = { estado: 'RECIBIDO', etaArica: 'x', etaAduana: 'x', etaStorage: 'x', limiteAduana: 'x',
    bultos: 'x', bl: '<>', via: 'x', autorizacion: 'x', autorizacionFecha: 'x' };
  const pristino = BASE();
  const mal = aplicar(pristino, [acc(todoMal, { ref: 'sin codigo' })], HOY);
  assert.equal(JSON.stringify(mal.imports), JSON.stringify(pristino.imports));
  assert.equal(mal.avisos.length, Object.keys(todoMal).length);
  // y con tipos que no son ni texto ni numero
  const raros = { bultos: {}, bl: {}, via: {}, autorizacion: {}, autorizacionFecha: {}, etaArica: {}, estado: {} };
  const mal2 = aplicar(pristino, [acc(raros, { ref: 'sin codigo' })], HOY);
  assert.equal(JSON.stringify(mal2.imports), JSON.stringify(pristino.imports));
});

test('bl "undefined" sobre un despacho sin bl se escribe (no se confunde con "no hay valor")', () => {
  assert.equal(imp0(run({ bl: 'undefined' })).bl, 'undefined');
});

test('aplicadas: lo que no tenia sale con de vacio, no "undefined"', () => {
  const r = run({ etaAduana: '2026-12-20', bl: 'ABCDE12345' });
  assert.equal(r.aplicadas.find(x => x.campo === 'etaAduana').de, '');
  assert.equal(r.aplicadas.find(x => x.campo === 'bl').de, '');
  const e = r.aplicadas.find(x => x.campo === 'embarque');
  assert.equal(e.de, ''); assert.equal(e.a, 'CMI187');
});

test('los avisos llevan ref, importId y campo; sin despacho, importId y campo son null', () => {
  const r = run({ via: 'TERRESTRE' });
  assert.deepEqual(r.avisos.map(a => [a.ref, a.importId, a.campo]), [['CMI187', 'imp_1', 'via']]);
  const sin = aplicar(BASE(), [acc({ via: 'AEREO' }, { importId: 'imp_nope' })], HOY).avisos[0];
  assert.equal(sin.importId, null);
  assert.equal(sin.campo, null);
  const otro = aplicar(BASE({ embarque: 'CMI999' }), [acc({ via: 'AEREO' })], HOY).avisos[0];
  assert.equal(otro.importId, 'imp_1');
  assert.equal(otro.campo, null);
});

test('un hilo con solo hechos y sin despacho vinculado no genera aviso', () => {
  const a = acc({}, { hechos: [hecho()] }); delete a.importId;
  assert.deepEqual(aplicar(BASE(), [a], HOY).avisos, []);
  const b = acc(null, { hechos: [hecho()] }); delete b.importId;
  assert.deepEqual(aplicar(BASE(), [b], HOY).avisos, []);
});

test('una operacion que llega sin despacho vinculado deja aviso (no se pierde en silencio)', () => {
  const a = acc({}, { operacion: 'op' }); delete a.importId;
  assert.equal(aplicar(BASE(), [a], HOY).avisos.length, 1);
});

test('campos que no son un objeto no dan avisos ni cambios', () => {
  for (const c of [null, 'x', 5, [], undefined]) {
    const r = aplicar(BASE(), [acc(c)], HOY);
    assert.equal(camb(r).length, 0);
    assert.deepEqual(r.avisos, []);
  }
});

test('una operacion invalida sobre un despacho vinculado deja aviso en `operacion`', () => {
  const r = aplicar(BASE(), [acc({}, { operacion: 5 })], HOY);
  assert.ok(r.avisos.some(a => a.campo === 'operacion'));
});

test('operacion: 200 caracteres entra, 201 no', () => {
  assert.equal(imp0(aplicar(BASE(), [acc({}, { operacion: 'x'.repeat(200) })], HOY)).operacion.length, 200);
  assert.equal(imp0(aplicar(BASE(), [acc({}, { operacion: 'x'.repeat(201) })], HOY)).operacion, undefined);
});

test('ref: 80 caracteres entra, 81 no', () => {
  assert.equal(aplicar(BASE(), [acc({}, { ref: 'r'.repeat(80), hechos: [hecho()] })], HOY).despachoHechos.length, 1);
  assert.equal(aplicar(BASE(), [acc({}, { ref: 'r'.repeat(81), hechos: [hecho()] })], HOY).despachoHechos.length, 0);
});

test('hechos que no son objetos no tumban a los validos', () => {
  const r = aplicar(BASE(), [acc({}, { hechos: [null, 5, 'x', [], undefined, hecho()] })], HOY);
  assert.equal(r.despachoHechos.length, 1);
  assert.equal(r.avisos.length, 5);
});

test('una bitacora previa con basura no rompe ni se pierde', () => {
  const previo = [null, 5, 'x', { id: 'viejo', embarque: 'CMI100', fecha: '2026-10-01', texto: 't' }];
  const r = aplicar({ imports: [imp()], despachoHechos: previo }, [acc({}, { hechos: [hecho()] })], HOY);
  assert.equal(r.despachoHechos.length, 5);
  // la basura no se pierde; el orden entre lo previo ya no es el de llegada (el recorte ordena las que tienen id)
  for (const p of previo) assert.ok(r.despachoHechos.some(x => x === p || (p && typeof p === 'object' && x && x.id === p.id)), JSON.stringify(p));
});

test('el orden de la bitacora: fecha descendente, y a igual fecha por id (determinista, no por llegada)', () => {
  const hs = [
    hecho({ id: 'h1', fecha: '2026-11-01', texto: 'a' }), hecho({ id: 'h2', fecha: '2026-12-05', texto: 'b' }),
    hecho({ id: 'h3', fecha: '2026-11-01', texto: 'c' }), hecho({ id: 'h4', fecha: '2026-12-08', texto: 'd' }),
    hecho({ id: 'h5', fecha: '2026-12-05', texto: 'e' })
  ];
  const r = aplicar(BASE(), [acc({}, { hechos: hs })], HOY);
  const id = (m, tx) => win._despHechoId('CMI187', m, tx);
  const esperado = [['h4', 'd', '2026-12-08'], ['h2', 'b', '2026-12-05'], ['h5', 'e', '2026-12-05'], ['h1', 'a', '2026-11-01'], ['h3', 'c', '2026-11-01']]
    .map(([m, tx, f]) => ({ m, f, i: id(m, tx) })).sort((p, q) => p.f === q.f ? (p.i < q.i ? -1 : 1) : (p.f < q.f ? 1 : -1)).map(x => x.m);
  assert.deepEqual(r.despachoHechos.map(h => h.msgId), esperado);
});

test('un `hoy` ilegible (o ausente) cae al reloj de verdad: una fecha de dentro de 10 dias entra', () => {
  const n = new Date();
  const en10 = new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate() + 10)).toISOString().slice(0, 10);
  for (const hoy of ['basura', undefined, null, '', '2026-02-30', 5]) {
    const r = aplicar(BASE(), [acc({ etaArica: en10 })], hoy);
    assert.equal(imp0(r).etaArica, en10, JSON.stringify(hoy));
    assert.equal(imp0(aplicar(BASE(), [acc({ etaArica: '9999-12-31' })], hoy)).etaArica, '');
  }
});

test('un campo que estaba en null (registro viejo) se escribe y `de` sale vacio', () => {
  const r = run({ etaArica: '2026-12-15' }, { etaArica: null });
  assert.equal(imp0(r).etaArica, '2026-12-15');
  assert.equal(r.aplicadas.find(x => x.campo === 'etaArica').de, '');
});

test('campos basura sin despacho vinculado no dejan aviso', () => {
  for (const c of [null, 'x', 5, [], undefined, 'abc']) {
    const a = acc(c); delete a.importId;
    assert.deepEqual(aplicar(BASE(), [a], HOY).avisos, [], JSON.stringify(c));
  }
});

test('el orden de la bitacora aguanta 300 tandas al azar (semilla fija); con tope de 50 por embarque', () => {
  let seed = 12345;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const fechas = ['2026-10-01', '2026-10-15', '2026-11-01', '2026-11-20', '2026-12-05', '2026-12-09'];
  for (let t = 0; t < 300; t++) {
    const n = t < 280 ? 2 + Math.floor(rnd() * 8) : 60 + Math.floor(rnd() * 100);
    const hs = [];
    for (let i = 0; i < n; i++) hs.push(hecho({ id: 'h' + i, fecha: fechas[Math.floor(rnd() * fechas.length)], texto: 't' + i }));
    const esperado = hs.map(h => ({ h, i: win._despHechoId('CMI187', h.id, h.texto) })).sort((p, q) => p.h.fecha === q.h.fecha ? (p.i < q.i ? -1 : 1) : (p.h.fecha < q.h.fecha ? 1 : -1)).map(x => x.h.id).slice(0, 50);
    const r = aplicar(BASE(), [acc({}, { hechos: hs })], HOY);
    assert.deepEqual(r.despachoHechos.map(h => h.msgId), esperado, JSON.stringify(hs.map(h => h.fecha)));
  }
});

// ================= Ronda 1 =================
const emb = (r) => imp0(r).embarque;

test('la compuerta marca el vinculo que infiere con embarqueAuto', () => {
  const r = aplicar(BASE(), [acc({})], HOY);
  assert.equal(emb(r), 'CMI187');
  assert.equal(imp0(r).embarqueAuto, true);
});

test('el embarque se guarda normalizado: cmi-187 -> CMI187, imp 052 26 -> IMP-52-26', () => {
  // 9-dic-2026 (A10): el canonico ya no guarda los ceros de adelante -- IMP-052-26 e
  // IMP-52-26 son el mismo embarque y tratarlos como dos PARTIA la bitacora en dos.
  assert.equal(emb(aplicar(BASE(), [acc({}, { ref: ' cmi-187 ' })], HOY)), 'CMI187');
  assert.equal(emb(aplicar(BASE(), [acc({}, { ref: 'imp 052 26' })], HOY)), 'IMP-52-26');
  assert.equal(emb(aplicar(BASE(), [acc({}, { ref: 'imp 52 26' })], HOY)), 'IMP-52-26', 'las dos escrituras tienen que dar el MISMO embarque');
  assert.equal(emb(aplicar(BASE(), [acc({}, { ref: 'vbr imp-052-26' })], HOY)), 'VBR-IMP-52-26');
  assert.equal(emb(aplicar(BASE(), [acc({}, { ref: 'CTI260' })], HOY)), 'CTI260');
  // y una cita que llega con la otra escritura cae en el despacho que ya existe, sin aviso
  const r = aplicar(BASE({ embarque: 'IMP-52-26' }), [acc({ etaArica: '2026-12-15' }, { ref: 'IMP-052-26' })], HOY);
  assert.equal(imp0(r).etaArica, '2026-12-15');
  assert.deepEqual(r.avisos, []);
});

test('un ref que no es un codigo completo no se graba como embarque', () => {
  for (const ref of ['CMI187 pagos', 'xCMI187', 'CMI187x', 'IMP-009', 'IMP-052-2', 'IMP-052-260', 'CMI', 'ABC123', 'pagos CMI187']) {
    const r = aplicar(BASE(), [acc({ etaArica: '2026-12-15' }, { ref })], HOY);
    assert.equal(emb(r), undefined, ref);
    assert.equal(imp0(r).etaArica, '2026-12-15', ref);
  }
});

test('IMP sin anio no bloquea despues a IMP-009-26', () => {
  const r1 = aplicar(BASE(), [acc({}, { ref: 'IMP-009' })], HOY);
  const r2 = aplicar({ imports: r1.imports, despachoHechos: [] }, [acc({ etaArica: '2026-12-15' }, { ref: 'IMP-009-26' })], HOY);
  assert.equal(imp0(r2).etaArica, '2026-12-15');
  // 9-dic-2026 (A10): el canonico ya no guarda los ceros de adelante -- IMP-052-26 e
  // IMP-52-26 son el mismo embarque y tratarlos como dos PARTIA la bitacora en dos.
  assert.equal(emb(r2), 'IMP-9-26');
});

test('el mismo embarque con varios separadores es el mismo (con y sin banderas)', () => {
  for (const [guardado, ref] of [['VBR-IMP-52-26', 'VBR IMP 052 26'], ['VBR-IMP-052-26', 'vbr  imp -052- 26'], ['IMP-052-26', 'imp 52 26'], ['CMI187', 'CMI 187'], ['CMI187', 'cmi-187']]) {
    const r = aplicar(BASE({ embarque: guardado }), [acc({ etaArica: '2026-12-15' }, { ref })], HOY);
    assert.equal(imp0(r).etaArica, '2026-12-15', guardado + ' vs ' + ref);
    assert.deepEqual(r.avisos, []);
  }
});

test('CMI187-01 NO es CMI187 (sufijo = posible parcial): bloquea, no se adivina', () => {
  const r = aplicar(BASE({ embarque: 'CMI187' }), [acc({ etaArica: '2026-12-15' }, { ref: 'CMI187-01' })], HOY);
  assert.equal(imp0(r).etaArica, '');
  assert.equal(emb(r), 'CMI187');
});

test('vinculo en conflicto: el aviso nombra los dos codigos y dice como salir', () => {
  const r = aplicar(BASE({ embarque: 'CMI999', embarqueAuto: true }), [acc({ etaArica: '2026-12-15' }, { ref: 'cmi-187' })], HOY);
  const m = r.avisos[0].motivo;
  assert.match(m, /CMI999/); assert.match(m, /CMI187/); assert.match(m, /confirm/i);
  assert.match(m, /inferido/);
  const r2 = aplicar(BASE({ embarque: 'CMI999', embarqueAuto: false }), [acc({}, { ref: 'CMI187' })], HOY);
  assert.match(r2.avisos[0].motivo, /persona/);
});

test('forzarEmbarque: true reescribe el vinculo (embarque y operacion) y aplica los campos', () => {
  const r = aplicar(BASE({ embarque: 'CMI999', embarqueAuto: true, operacion: 'vieja' }),
    [acc({ etaArica: '2026-12-15' }, { forzarEmbarque: true, operacion: 'nueva' })], HOY);
  assert.equal(emb(r), 'CMI187');
  assert.equal(imp0(r).embarqueAuto, false);
  assert.equal(imp0(r).operacion, 'nueva');
  assert.equal(imp0(r).etaArica, '2026-12-15');
  const e = r.aplicadas.find(x => x.campo === 'embarque');
  assert.equal(e.de, 'CMI999'); assert.equal(e.a, 'CMI187');
  assert.equal(r.aplicadas.find(x => x.campo === 'operacion').de, 'vieja');
  assert.deepEqual(r.avisos, []);
});

test('solo forzarEmbarque === true fuerza (no "true", no 1, no objeto)', () => {
  for (const f of ['true', 1, {}, [], 'si', false, null, undefined]) {
    const r = aplicar(BASE({ embarque: 'CMI999' }), [acc({ etaArica: '2026-12-15' }, { forzarEmbarque: f })], HOY);
    assert.equal(emb(r), 'CMI999', JSON.stringify(f));
    assert.equal(imp0(r).etaArica, '', JSON.stringify(f));
  }
});

test('forzar con un ref que no es codigo completo no reescribe el vinculo y avisa', () => {
  const r = aplicar(BASE({ embarque: 'CMI999' }), [acc({}, { ref: 'IMP-009', forzarEmbarque: true })], HOY);
  assert.equal(emb(r), 'CMI999');
  assert.ok(r.avisos.some(a => /c[oó]digo/i.test(a.motivo)));
});

test('forzar sobre un despacho sin conflicto no cambia nada raro (mismo embarque, sin avisos)', () => {
  const r = aplicar(BASE({ embarque: 'CMI187', embarqueAuto: true }), [acc({ etaArica: '2026-12-15' }, { forzarEmbarque: true })], HOY);
  assert.equal(imp0(r).etaArica, '2026-12-15');
  assert.deepEqual(r.avisos, []);
  assert.equal(r.aplicadas.some(x => x.campo === 'embarque'), false);
});

test('la compuerta nunca se pone forzarEmbarque a si misma: dos hilos del mismo despacho, el segundo avisa', () => {
  const r = aplicar(BASE(), [acc({ etaArica: '2026-12-15' }, { ref: 'CMI187' }), acc({ etaAduana: '2026-12-20' }, { ref: 'CMI188' })], HOY);
  assert.equal(emb(r), 'CMI187');
  assert.equal(imp0(r).etaAduana, '');
  assert.match(r.avisos[0].motivo, /CMI187/); assert.match(r.avisos[0].motivo, /CMI188/);
});

test('un despacho RECIBIDO o CANCELADO no recibe ningun campo (ni fechas ni bultos) y deja aviso', () => {
  for (const st of ['RECIBIDO', 'CANCELADO']) {
    const base = BASE({ status: st, etaArica: '2026-11-01', bultos: '5' });
    const r = aplicar(base, [acc({ etaArica: '2026-12-15', bultos: '9', via: 'AEREO', bl: 'ABCDE12345', estado: 'EN_ADUANA' }, { operacion: 'op' })], HOY);
    assert.equal(JSON.stringify(r.imports), JSON.stringify(base.imports), st);
    assert.equal(r.avisos.length, 1, st);
    assert.match(r.avisos[0].motivo, new RegExp(st));
    assert.equal(r.aplicadas.length, 0);
  }
});

test('un despacho cerrado igual deja entrar los hechos del hilo', () => {
  const r = aplicar(BASE({ status: 'RECIBIDO' }), [acc({ etaArica: '2026-12-15' }, { hechos: [hecho()] })], HOY);
  assert.equal(r.despachoHechos.length, 1);
});

test('la bitacora guarda el embarque normalizado y deduplica por esa forma', () => {
  const r = aplicar(BASE(), [acc({}, { ref: 'CMI187', hechos: [hecho()] }), acc({}, { ref: 'cmi-187', hechos: [hecho()] })], HOY);
  assert.equal(r.despachoHechos.length, 1);
  assert.equal(r.despachoHechos[0].embarque, 'CMI187');
  const r2 = aplicar({ imports: [], despachoHechos: r.despachoHechos }, [acc({}, { ref: 'CMI 187', hechos: [hecho()] })], HOY);
  assert.equal(r2.despachoHechos.length, 1);
});

test('la bitacora: un ref que no es codigo se guarda recortado, sin normalizar', () => {
  const r = aplicar(BASE(), [acc({}, { ref: '  cotizacion aerea  ', hechos: [hecho()] })], HOY);
  assert.equal(r.despachoHechos[0].embarque, 'cotizacion aerea');
});

test('la bitacora: mismo texto con distinto msgId son dos citas (el id forma parte de la clave)', () => {
  const r = aplicar(BASE(), [acc({}, { hechos: [hecho({ id: 'm1' }), hecho({ id: 'm2' })] })], HOY);
  assert.equal(r.despachoHechos.length, 2);
});

test('id manda sobre msgId cuando vienen los dos y distintos; msgId solo tambien sirve', () => {
  const h1 = Object.assign(hecho({ id: 'el-id' }), { msgId: 'el-msgid' });
  assert.equal(aplicar(BASE(), [acc({}, { hechos: [h1] })], HOY).despachoHechos[0].msgId, 'el-id');
  const h2 = { msgId: 'solo-msgid', fecha: '2026-12-01', texto: 't' };
  assert.equal(aplicar(BASE(), [acc({}, { hechos: [h2] })], HOY).despachoHechos[0].msgId, 'solo-msgid');
});

test('aplicadas lleva el ref en cada entrada (campos y hechos)', () => {
  const r = aplicar(BASE(), [acc({ etaArica: '2026-12-15' }, { ref: 'cmi-187', hechos: [hecho()] })], HOY);
  assert.ok(r.aplicadas.length >= 3);
  for (const x of r.aplicadas) assert.equal(x.ref, 'cmi-187');
});

test('claves heredadas de Object.prototype no son del contrato (aplicar, validar y revisar)', () => {
  const c = { toString: 'x', constructor: 'y', hasOwnProperty: 1, valueOf: 2, isPrototypeOf: 3, __defineGetter__: 4 };
  const r = aplicar(BASE(), [acc(c, { ref: 'sin codigo' })], HOY);
  assert.equal(r.avisos.length, 6);
  assert.equal(camb(r).length, 0);
  const v = validar({ campos: c }, HOY);
  assert.deepEqual(v.campos, {});
  assert.equal(v.avisos.length, 6);
  assert.deepEqual(revisar(c, null, HOY).conocidos, []);
  // y lo inverso: una clave del contrato hereda nada de ningun lado
  assert.deepEqual(Object.keys(validar({ campos: { via: 'AEREO' } }, HOY).campos), ['via']);
});

test('BL: acepta digitos (incluido 9), letras en ambas mayusculas, / y -; rechaza _ . espacio', () => {
  for (const b of ['HLCU9BC126/0848321', 'AZaz09-/9Z', 'Z9999-9999', 'a/b-c9z0A', '9ABCD', '0ABCD']) {
    assert.equal(imp0(run({ bl: b })).bl, b, b);
  }
  for (const b of ['AB_CDE', 'AB.CDE', 'AB CDE', '-ABCDE', '/ABCDE', 'ABCD\\E', 'ABÑCDE']) {
    assert.equal(imp0(run({ bl: b })).bl, undefined, b);
  }
});

test('los nombres de campo de los avisos son los del contrato, uno por uno', () => {
  const malos = { estado: 'RECIBIDO', etaArica: 'x', etaAduana: 'x', etaStorage: 'x', limiteAduana: 'x', bultos: 'x',
    bl: '<>', via: 'x', autorizacion: 'x', autorizacionFecha: 'x' };
  const r = aplicar(BASE(), [acc(malos, { ref: 'sin codigo' })], HOY);
  assert.deepEqual(r.avisos.map(a => a.campo).sort(), Object.keys(malos).sort());
  const v = validar({ campos: malos }, HOY);
  assert.deepEqual(v.avisos.map(a => a.campo).sort(), Object.keys(malos).sort());
});

test('los nombres de campo de aplicadas son los del contrato (estado, no status)', () => {
  const buenos = { estado: 'EN_ADUANA', etaArica: '2026-12-15', etaAduana: '2026-12-16', etaStorage: '2026-12-17', limiteAduana: '2026-12-18',
    bultos: '12', bl: 'ABCDE12345', via: 'AEREO', autorizacion: 'APROBADA', autorizacionFecha: '2026-12-01' };
  const r = aplicar(BASE(), [acc(buenos, { ref: 'sin codigo' })], HOY);
  assert.deepEqual(camb(r).map(x => x.campo).sort(), Object.keys(buenos).sort());
  for (const x of camb(r)) assert.equal(x.a, x.campo === 'bultos' ? '12' : buenos[x.campo]);
});

test('forma canonica: CMI187-01 se guarda como CMI187-01 (no como CMI187 ni con basura)', () => {
  assert.equal(emb(aplicar(BASE(), [acc({}, { ref: 'cmi 187 01' })], HOY)), 'CMI187-01');
  assert.equal(emb(aplicar(BASE(), [acc({}, { ref: 'CMI187-01' })], HOY)), 'CMI187-01');
});

test('separadores: tabulador, sin separador, guion entre VBR e IMP, espacios alrededor', () => {
  // 9-dic-2026 (A10): el canonico ya no guarda los ceros de adelante -- IMP-052-26 e
  // IMP-52-26 son el mismo embarque y tratarlos como dos PARTIA la bitacora en dos.
  assert.equal(emb(aplicar(BASE(), [acc({}, { ref: 'imp\t052\t26' })], HOY)), 'IMP-52-26');
  assert.equal(emb(aplicar(BASE(), [acc({}, { ref: 'VBRIMP-052-26' })], HOY)), 'VBR-IMP-52-26');
  assert.equal(emb(aplicar(BASE(), [acc({}, { ref: 'VBR-IMP-052-26' })], HOY)), 'VBR-IMP-52-26');
  assert.equal(emb(aplicar(BASE(), [acc({}, { ref: 'VBR - IMP - 052 - 26' })], HOY)), 'VBR-IMP-52-26');
  assert.equal(emb(aplicar(BASE(), [acc({}, { ref: 'VBR\tIMP\t052\t26' })], HOY)), 'VBR-IMP-52-26');
  assert.equal(emb(aplicar(BASE(), [acc({}, { ref: 'IMP052-26' })], HOY)), 'IMP-52-26');
  assert.equal(emb(aplicar(BASE(), [acc({}, { ref: 'cti 260' })], HOY)), 'CTI260');
});

test('revisar con un despacho cerrado: ni RECIBIDO ni CANCELADO aceptan un estado nuevo, y el aviso los nombra', () => {
  for (const st of ['RECIBIDO', 'CANCELADO']) {
    const r = revisar({ estado: 'EN_ADUANA' }, { status: st }, HOY);
    assert.deepEqual(r.validos, {}, st);
    assert.match(r.avisos[0].motivo, new RegExp(st));
  }
  assert.deepEqual(revisar({ estado: 'EN_ADUANA' }, { status: 'EN_TRÁNSITO' }, HOY).validos, { estado: 'EN_ADUANA' });
});

test('fechas con 9 en el mes y el dia entran en los cuatro campos', () => {
  for (const f of FECHAS) assert.equal(imp0(run({ [f]: '2026-09-29' }))[f], '2026-09-29', f);
});

test('bl: la primera letra puede ser z minuscula o Z mayuscula', () => {
  assert.equal(imp0(run({ bl: 'zABCD' })).bl, 'zABCD');
  assert.equal(imp0(run({ bl: 'ZABCD' })).bl, 'ZABCD');
});

test('los avisos de hechos llevan campo "hecho"; el de forzar sin codigo lleva campo "embarque"', () => {
  const r = aplicar(BASE(), [acc({}, { hechos: [null, hecho({ id: '' }), hecho({ fecha: 'x' }), hecho({ texto: '' })] }), acc({}, { ref: '', hechos: [hecho()] })], HOY);
  assert.equal(r.avisos.length, 5);
  for (const a of r.avisos) assert.equal(a.campo, 'hecho');
  const f = aplicar(BASE({ embarque: 'CMI999' }), [acc({}, { ref: 'IMP-009', forzarEmbarque: true })], HOY);
  assert.equal(f.avisos[0].campo, 'embarque');
});

test('codigos con 9 en el numero y en el anio', () => {
  assert.equal(emb(aplicar(BASE(), [acc({}, { ref: 'CMI199' })], HOY)), 'CMI199');
  assert.equal(emb(aplicar(BASE(), [acc({}, { ref: 'imp 059 29' })], HOY)), 'IMP-59-29');   // A10: sin el cero de adelante
  assert.equal(emb(aplicar(BASE(), [acc({}, { ref: 'CMI187-99' })], HOY)), 'CMI187-99');
});

// ================= Ronda 2 =================
test('forzar con el MISMO codigo que ya tiene el despacho lo deja fijado por una persona', () => {
  const r = aplicar(BASE({ embarque: 'CMI187', embarqueAuto: true }), [acc({}, { forzarEmbarque: true })], HOY);
  assert.equal(imp0(r).embarqueAuto, false);
  assert.equal(emb(r), 'CMI187');
  // sin forzar, la marca de inferido no se toca
  const r2 = aplicar(BASE({ embarque: 'CMI187', embarqueAuto: true }), [acc({})], HOY);
  assert.equal(imp0(r2).embarqueAuto, true);
});

test('canon: numero cero y anio imposible no son codigos', () => {
  for (const ref of ['CMI0', 'CMI00', 'CTI000', 'IMP-0-00', 'IMP-052-00', 'IMP-052-19', 'IMP-000-26', 'VBR-IMP-052-00', 'VBR-IMP-0-26']) {
    assert.equal(emb(aplicar(BASE(), [acc({}, { ref })], HOY)), undefined, ref);
  }
  assert.equal(emb(aplicar(BASE(), [acc({}, { ref: 'IMP-052-20' })], HOY)), 'IMP-52-20');   // A10: sin el cero de adelante
  assert.equal(emb(aplicar(BASE(), [acc({}, { ref: 'CMI10' })], HOY)), 'CMI10');
  assert.equal(emb(aplicar(BASE(), [acc({}, { ref: 'CMI187 26' })], HOY)), 'CMI187-26');
});

test('un embarque guardado con espacios alrededor es el mismo que el ref limpio', () => {
  const r = aplicar(BASE({ embarque: ' CMI187 ' }), [acc({ etaArica: '2026-12-15' })], HOY);
  assert.equal(imp0(r).etaArica, '2026-12-15');
  assert.deepEqual(r.avisos, []);
});

test('un embarque guardado que no es texto (numero, objeto) bloquea con aviso, no lanza', () => {
  for (const e of [187, { codigo: 'CMI187' }, true]) {
    let r;
    assert.doesNotThrow(() => { r = aplicar(BASE({ embarque: e }), [acc({ etaArica: '2026-12-15' })], HOY); }, JSON.stringify(e));
    assert.equal(imp0(r).etaArica, '', JSON.stringify(e));
    assert.equal(r.avisos.length, 1, JSON.stringify(e));
  }
});

test('un embarque heredado que no es codigo ("cmi 187 pagos") bloquea a un hilo con codigo', () => {
  const r = aplicar(BASE({ embarque: 'cmi 187 pagos' }), [acc({ etaArica: '2026-12-15' })], HOY);
  assert.equal(imp0(r).etaArica, '');
  assert.equal(emb(r), 'cmi 187 pagos');
  assert.match(r.avisos[0].motivo, /cmi 187 pagos/);
  // y forzando si se reescribe
  const f = aplicar(BASE({ embarque: 'cmi 187 pagos' }), [acc({ etaArica: '2026-12-15' }, { forzarEmbarque: true })], HOY);
  assert.equal(emb(f), 'CMI187');
  assert.equal(imp0(f).etaArica, '2026-12-15');
});

test('forzar con un ref sin codigo tampoco reescribe la operacion', () => {
  const r = aplicar(BASE({ embarque: 'CMI999', operacion: 'vieja' }), [acc({}, { ref: 'CMI187 pagos', forzarEmbarque: true, operacion: 'nueva' })], HOY);
  assert.equal(imp0(r).operacion, 'vieja');
  assert.equal(emb(r), 'CMI999');
  // el vinculo nunca se confirmo: la marca de inferido no baja
  const r2 = aplicar(BASE({ embarque: 'CMI187', embarqueAuto: true }), [acc({}, { ref: 'CMI187 pagos', forzarEmbarque: true })], HOY);
  assert.equal(imp0(r2).embarqueAuto, true);
  assert.equal(r2.aplicadas.some(x => x.campo === 'embarqueAuto'), false);
});

test('bl: primer caracter 1 a 8 tambien entra', () => {
  for (const d of '12345678') assert.equal(imp0(run({ bl: d + 'ABCD' })).bl, d + 'ABCD', d);
});

test('la clave de dedup no mezcla id y texto: (a, bc) y (ab, c) son dos citas', () => {
  const r = aplicar(BASE(), [acc({}, { hechos: [hecho({ id: 'a', texto: 'bc' }), hecho({ id: 'ab', texto: 'c' })] })], HOY);
  assert.equal(r.despachoHechos.length, 2);
  const r2 = aplicar(BASE(), [acc({}, { ref: 'x', hechos: [hecho({ id: 'a', texto: 'bc' })] }), acc({}, { ref: 'xa', hechos: [hecho({ id: 'bc', texto: 'bc' })] })], HOY);
  assert.equal(r2.despachoHechos.length, 2);
});

test('confirmar el mismo vinculo queda en `aplicadas` (la tarjeta no puede perder la confirmacion)', () => {
  const r = aplicar(BASE({ embarque: 'CMI187', embarqueAuto: true }), [acc({}, { forzarEmbarque: true })], HOY);
  assert.deepEqual(r.aplicadas, [{ ref: 'CMI187', importId: 'imp_1', campo: 'embarqueAuto', de: true, a: false }]);
  // ya confirmado: confirmar otra vez no es un cambio
  const r2 = aplicar({ imports: r.imports, despachoHechos: [] }, [acc({}, { forzarEmbarque: true })], HOY);
  assert.deepEqual(r2.aplicadas, []);
  // una marca ausente (registro viejo) tambien pasa a confirmada y se registra
  const r3 = aplicar(BASE({ embarque: 'CMI187' }), [acc({}, { forzarEmbarque: true })], HOY);
  assert.equal(imp0(r3).embarqueAuto, false);
  assert.equal(r3.aplicadas.length, 1);
});
