// La ficha del despacho (Importaciones): el despacho completo, con lo que el correo aporto
// (la bitacora de citas) y lo que el dinero dice (los fondos calculados).
// Se prueban las funciones puras REALES y los componentes REALES, extraidos del HTML y
// renderizados con un React de mentira que devuelve el arbol: asi se ve que sale como texto
// (nunca como HTML) y que props lleva cada nodo. Nada se copia: lo que no se extrae no se prueba.
//
// Lo que esta pantalla NO puede asumir (decisiones de las tareas 4 y 6):
//  - `autorizacion` y `autorizacionFecha` NO llegan del correo; los pone la persona. La ficha
//    tiene que verse bien cuando faltan los dos.
//  - los fondos se cruzan con el despacho por la cadena `operacion`, no por el id.
//  - una cita viene de un correo y puede traer HTML: se pinta como texto, siempre. Sin
//    ErrorBoundary en el archivo, una excepcion al pintar deja la app entera en blanco.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const HTML = fs.readFileSync(path.join(import.meta.dirname, '..', 'LifeBusinessPlanner2026.html'), 'utf8');
const corte = (ini, fin) => {
  const i = HTML.indexOf(ini);
  assert.ok(i > 0, 'no encuentro: ' + ini);
  const j = HTML.indexOf(fin, i);
  assert.ok(j > i, 'no encuentro el cierre de: ' + ini);
  return HTML.slice(i, j + fin.length);
};
const _impAutoriz = new Function(corte('function _impAutoriz(imp, hoy) {', '\n}\n') + '\nreturn _impAutoriz;')();
const _impHoy = new Function(corte('function _impHoy(ms) {', '\n}\n') + '\nreturn _impHoy;')();
const _impNum = new Function(corte('function _impNum(v) {', '\n}\n') + '\nreturn _impNum;')();

const win = {};
const FUNCIONES = ['_despFecha', '_despHoyMs', '_despCanon', '_despHash', '_despHechoId', '_despRecortar', '_despRevisar', '_despValidar',
  '_despAplicar', '_despEscribe', '_despItemId', '_despItems', '_despAccion', '_despVista', '_despGuardar', '_despPatch', '_tpFiltrar',
  '_despClaveEmb', '_despClaveOp', '_despBs', '_despMarcaDe', '_despFondosNorm', '_despFondosTraer', '_despFondoDe', '_despFondoVista', '_despTributos', '_despTributosMarcas',
  '_despBitacora', '_despComparten', '_despNovedades', '_despFichaVista', '_despFichaForm', '_despCsv', '_despSinVincular'];
for (const n of FUNCIONES) {
  new Function('window', '_impAutoriz', '_impHoy', '_impNum', corte('window.' + n + ' = function', '\n};\n'))(win, _impAutoriz, _impHoy, _impNum);
}
const comp = (nombre) => corte('var ' + nombre + ' = function ' + nombre + '(', '\n};\n');
const COMPONENTES = comp('DespachoFicha') + '\n' + comp('CampoTributos') + '\n' + comp('DespachosSinVincular');

// ---- React de mentira: createElement devuelve el arbol; useState sale de una cola ----
function montar(nombre, props, estados, extras) {
  const cola = (estados || []).slice();
  const stub = { createElement: (type, p, ...kids) => ({ type, props: p || {}, kids: kids.flat(Infinity) }) };
  const useState = (ini) => { const v = cola.length ? cola.shift() : ini; return [v === undefined ? ini : v, () => {}]; };
  const Comp = new Function('React', 'useState', 'useEffect', 'window', 'localStorage', 'fetch', '_impNum', '_impAutoriz', '_impHoy',
    COMPONENTES + '\nreturn ' + nombre + ';')(
    stub, useState, () => {}, win, { getItem: () => 'k_prueba' }, (extras && extras.fetch) || (() => Promise.reject(new Error('sin red'))),
    _impNum, _impAutoriz, _impHoy);
  return Comp(props);
}
const nodos = (n, out = []) => { if (n && typeof n === 'object') { out.push(n); (n.kids || []).forEach(k => nodos(k, out)); } return out; };
const textos = (n) => nodos(n).flatMap(x => (x.kids || []).filter(k => typeof k === 'string'));
const todo = (n) => textos(n).join('\n');

const DIA = 86400000;
const AHORA = Date.UTC(2026, 11, 9, 16, 0, 0);     // 9-dic-2026 12:00 en La Paz: es el 9 en UTC y en Bolivia
const HOY = _impHoy(AHORA);
const fondo = (o) => Object.assign({ operacion: 'MARITIMO', aduanaBs: 10000, otrosBs: 2500, totalBs: 12500, tc: 6.96,
  nivel: 'FIRME', calculadoEl: new Date(AHORA - 5 * DIA).toISOString() }, o || {});
const fondos = (...fs_) => win._despFondosNorm({ operaciones: fs_.length ? fs_ : [fondo()], actualizado: '2026-12-08T10:00:00.000Z' });
const sinFondos = () => win._despFondosNorm({ operaciones: [], actualizado: null });
const clients = [{ id: 'cl_boss', businessName: 'Boss' }, { id: 'cl_hugo', businessName: 'Hugo' }];
const imp = (o) => Object.assign({ id: 'imp_1', clientId: 'cl_boss', status: 'EN_TRÁNSITO', season: 'FA26', via: 'MARITIMO',
  embarque: 'CMI187', operacion: 'MARITIMO', dateDispatch: '2026-11-20', etaArica: '2026-12-20' }, o || {});
const hecho = (id, tx, f, emb) => ({ id: 'dh_' + id, embarque: emb || 'CMI187', msgId: 'm' + id, fecha: f || '2026-12-01', texto: tx });
const ficha = (i, data, f) => win._despFichaVista(i, data || { imports: [i], clients, despachoHechos: [] }, f || sinFondos(), AHORA);
const pintar = (vm) => montar('DespachoFicha', { vm });

test('las piezas de la ficha estan en el HTML, cada una con su cierre', () => {
  for (const n of FUNCIONES) assert.equal(typeof win[n], 'function', n);
  assert.ok(COMPONENTES.includes('DespachoFicha') && COMPONENTES.includes('CampoTributos') && COMPONENTES.includes('DespachosSinVincular'));
});

// ---------------------------------------------------------------------------
// el codigo del embarque: UNA sola definicion
// ---------------------------------------------------------------------------
test('la bitacora y el despacho se cruzan por el mismo codigo que usa la compuerta', () => {
  const k = win._despClaveEmb;
  assert.equal(k('CMI187'), k(' cmi 187 '));
  assert.equal(k('vbr imp 052 26'), k('VBR-IMP-052-26'));
  assert.notEqual(k('CMI187'), k('CMI187-01'), 'un parcial es otro embarque');
  assert.equal(k(''), '');
  assert.equal(k(null), '');
  assert.equal(k({}), '');
  assert.equal(k('IMP-009'), 'IMP-009', 'lo que no es un codigo completo se compara tal cual (en mayusculas)');
  // la clave de lo que guarda la compuerta es la misma que la de lo que se escribe a mano
  const r = win._despAplicar({ imports: [], despachoHechos: [] }, [{ ref: 'cmi 187', hechos: [{ msgId: 'a', fecha: '2026-12-01', texto: 'x' }] }], HOY);
  assert.equal(k(r.despachoHechos[0].embarque), k('cmi 187'));
});

// ---------------------------------------------------------------------------
// los fondos: lo que viene del servidor y como se degrada
// ---------------------------------------------------------------------------
test('los fondos: una respuesta con error NO vale como fondos, aunque venga con 200 y con operaciones', () => {
  const e1 = win._despFondosNorm({ error: 'Key no valida', operaciones: [] });
  assert.equal(e1.estado, 'error');
  assert.equal(e1.error, 'Key no valida');
  const e2 = win._despFondosNorm({ error: 'fondos ilegibles', operaciones: [fondo()] });
  assert.equal(e2.estado, 'error');
  assert.deepEqual(e2.operaciones, [], 'con error no se usa ningun monto');
  assert.equal(win._despFondosNorm({ operaciones: [], actualizado: null }).estado, 'vacio', 'lista vacia = no hay fondos publicados, no "fallo"');
  assert.equal(win._despFondosNorm(fondo()).estado, 'error', 'una respuesta sin la lista de operaciones no es de nuestro servidor');
  for (const raro of [null, undefined, 5, 'x', [], { operaciones: 'x' }, { operaciones: {} }]) {
    const r = win._despFondosNorm(raro);
    assert.ok(['vacio', 'error'].includes(r.estado), String(raro));
    assert.deepEqual(r.operaciones, []);
  }
  assert.equal(fondos().estado, 'ok');
});

test('los fondos: lo ilegible de una operacion se descarta, lo dudoso queda marcado SUPUESTO', () => {
  const r = win._despFondosNorm({ operaciones: [
    fondo({ operacion: 'BUENA' }),
    fondo({ operacion: '' }), fondo({ operacion: 7 }), fondo({ operacion: 'SIN_TOTAL', totalBs: 'mucho' }), fondo({ operacion: 'NAN', totalBs: NaN }),
    null, 'x', fondo({ operacion: 'NIVEL_RARO', nivel: 'quizas' }), fondo({ operacion: 'buena' })] });
  assert.deepEqual(r.operaciones.map(o => o.operacion), ['BUENA', 'NIVEL_RARO'], 'sin duplicados (el servidor los compara sin mayusculas)');
  assert.equal(r.operaciones[1].nivel, 'SUPUESTO', 'un nivel que no es FIRME no se presenta como firme');
});

test('los fondos: si fetch se cae, si la respuesta no es JSON o si hay error con 200, se degrada sin tirar la pantalla', async () => {
  const url = [];
  const f = (r) => (u) => { url.push(u); return typeof r === 'function' ? r() : Promise.resolve(r); };
  const json = (cuerpo, ok = true) => ({ ok, json: () => Promise.resolve(cuerpo) });
  const casos = [
    ['fetch rechaza', f(() => Promise.reject(new Error('red'))), 'error'],
    ['fetch lanza sincronico', () => { throw new Error('boom'); }, 'error'],
    ['no es JSON', f({ ok: true, json: () => Promise.reject(new SyntaxError('x')) }), 'error'],
    ['500', f(json({ nada: 1 }, false)), 'error'],
    ['500 aunque el cuerpo parezca fondos', f(json({ operaciones: [fondo()] }, false)), 'error'],
    ['200 con error', f(json({ error: 'Key no valida', operaciones: [] })), 'error'],
    ['200 con error Y operaciones', f(json({ error: 'raro', operaciones: [fondo()] })), 'error'],
    ['200 vacio', f(json({ operaciones: [], actualizado: null })), 'vacio'],
    ['200 bueno', f(json({ operaciones: [fondo()], actualizado: 'x' })), 'ok'],
    ['null', f(null), 'error'],
  ];
  for (const [nombre, fe, esperado] of casos) {
    const r = await win._despFondosTraer(fe, 'https://w.example', 'k 1');
    assert.equal(r.estado, esperado, nombre);
    assert.ok(Array.isArray(r.operaciones), nombre);
    if (esperado !== 'ok') assert.deepEqual(r.operaciones, [], nombre);
  }
  assert.ok(url.every(u => u === 'https://w.example/despacho-fondos?key=k%201'), 'la clave viaja codificada: ' + url[0]);
  let llamo = false;
  const sin = await win._despFondosTraer(() => { llamo = true; return Promise.resolve(json({})); }, '', 'k');
  assert.equal(sin.estado, 'error');
  assert.equal(llamo, false, 'sin direccion del servidor no se llama a nadie');
  const sinKey = await win._despFondosTraer(() => { llamo = true; return Promise.resolve(json({})); }, 'https://w.example', '');
  assert.equal(sinKey.estado, 'error');
  assert.equal(llamo, false);
});

// ---------------------------------------------------------------------------
// tributos: a mano o calculado
// ---------------------------------------------------------------------------
test('el campo tributos a mano solo se muestra si no hay fondos publicados', () => {
  const i = imp({ tributos: '1.000' });
  const T = (f) => win._despTributos(i, f, AHORA);
  assert.equal(T(sinFondos()).mostrarManual, true, 'lista vacia');
  assert.equal(T(win._despFondosNorm({ error: 'Key no valida', operaciones: [] })).mostrarManual, true, 'error: no se sabe, la persona puede escribir');
  assert.equal(T(fondos(fondo({ operacion: 'AEREO' }))).mostrarManual, true, 'hay fondos, pero de OTRA operacion');
  assert.equal(T(fondos()).mostrarManual, false, 'hay fondos de su operacion');
  assert.equal(T(fondos(fondo({ operacion: ' maritimo ' }))).mostrarManual, false, 'la operacion se compara sin mayusculas ni espacios de mas');
  assert.equal(win._despTributos(imp({ operacion: '' }), fondos(), AHORA).mostrarManual, true, 'sin operacion no se puede cruzar');
  // el campo REAL del formulario
  const campo = (f, form) => montar('CampoTributos', { form: form || i, setForm: () => {}, fondos: f, ahora: AHORA });
  const entrada = (arbol) => nodos(arbol).filter(n => n.type === 'input' && n.props.placeholder === 'Tributos en Bs');
  assert.equal(entrada(campo(sinFondos())).length, 1);
  assert.equal(entrada(campo(fondos(fondo({ operacion: 'AEREO' })))).length, 1);
  assert.equal(entrada(campo(fondos())).length, 0, 'con fondos publicados no hay campo para escribir');
  const t = todo(campo(fondos()));
  assert.ok(t.includes('12.500') && /calculad/i.test(t), t);
});

test('un fondo sin total legible no cuenta como fondo: manda lo escrito a mano', () => {
  const roto = { estado: 'ok', operaciones: [{ operacion: 'MARITIMO' }, { operacion: 'AEREO', totalBs: 'x' }, { operacion: 'TERRESTRE', totalBs: NaN }] };
  for (const op of ['MARITIMO', 'AEREO', 'TERRESTRE']) {
    assert.equal(win._despFondoDe(op, roto), null, op);
    const t = win._despTributos(imp({ operacion: op, tributos: '700' }), roto, AHORA);
    assert.deepEqual([t.origen, t.bs, t.mostrarManual], ['manual', 700, true], op);
  }
});

test('la ficha distingue "no pude leer los fondos" de "no hay fondos publicados"', () => {
  const sin = todo(pintar(ficha(imp(), null, sinFondos())));
  assert.ok(/No hay fondos publicados para la operación «MARITIMO»/.test(sin) && !/No pude leer los fondos/.test(sin), sin);
  const mal = todo(pintar(ficha(imp(), null, win._despFondosNorm({ error: 'Key no valida', operaciones: [] }))));
  assert.ok(/No pude leer los fondos publicados/.test(mal) && !/No hay fondos publicados/.test(mal), mal);
  const cargando = todo(pintar(ficha(imp(), null, { estado: 'cargando', operaciones: [] })));
  assert.ok(/Leyendo los fondos/.test(cargando), cargando);
  const sinOp = todo(pintar(ficha(imp({ operacion: '' }), null, fondos())));
  assert.ok(/Sin operación/.test(sinOp), sinOp);
});

test('el campo de tributos a mano escribe lo tipeado en el formulario (sin pisar el resto)', () => {
  let u = null;
  const arbol = montar('CampoTributos', { form: imp({ tributos: '1' }), setForm: (f) => { u = f; }, fondos: sinFondos(), ahora: AHORA });
  const entrada = nodos(arbol).find(n => n.type === 'input');
  assert.equal(entrada.props.value, '1');
  entrada.props.onChange({ target: { value: '777' } });
  assert.deepEqual(u({ a: 1, tributos: '1' }), { a: 1, tributos: '777' });
  // un valor ausente no deja la entrada sin valor controlado
  const vacio = nodos(montar('CampoTributos', { form: {}, setForm: () => {}, fondos: sinFondos(), ahora: AHORA })).find(n => n.type === 'input');
  assert.equal(vacio.props.value, '');
});

test('el KPI por marca toma el calculado cuando existe', () => {
  const imports = [
    imp({ id: 'a', clientId: 'cl_boss', tributos: '1.000' }),
    imp({ id: 'b', clientId: 'cl_boss', tributos: '500' }),          // misma marca y misma operacion: el fondo cuenta UNA vez
    imp({ id: 'c', clientId: 'cl_hugo', tributos: '' }),
    imp({ id: 'd', clientId: 'cl_boss', operacion: '', tributos: '2.000' }),
    imp({ id: 'e', clientId: '', operacion: '', tributos: '300' }),
  ];
  const con = win._despTributosMarcas(imports, clients, fondos(), AHORA);
  assert.equal(con.Boss.bs, 12500 + 2000, 'lo calculado una vez + lo escrito a mano de lo que no tiene fondo');
  assert.equal(con.Hugo.bs, 12500, 'la otra marca del mismo embarque ve el mismo fondo');
  assert.equal(con.Boss.compartida, true);
  assert.equal(con.Hugo.compartida, true);
  assert.equal(con['Sin asignar'].bs, 300);
  assert.equal(con['Sin asignar'].compartida, false);
  assert.equal(con.Boss.calculado, true);
  assert.equal(con['Sin asignar'].calculado, false);
  const sin = win._despTributosMarcas(imports, clients, sinFondos(), AHORA);
  assert.equal(sin.Boss.bs, 1000 + 500 + 2000, 'sin fondos manda lo escrito a mano (con el mismo parser que el resto del modulo)');
  assert.equal(sin.Hugo.bs, 0);
  assert.equal(sin.Boss.calculado, false);
  // el calculado dudoso o viejo se avisa en el KPI
  const dudoso = win._despTributosMarcas(imports, clients, fondos(fondo({ nivel: 'SUPUESTO', calculadoEl: new Date(AHORA - 40 * DIA).toISOString() })), AHORA);
  assert.equal(dudoso.Boss.supuesto, true);
  assert.equal(dudoso.Boss.viejo, true);
  assert.equal(con.Boss.supuesto, false);
  assert.equal(con.Boss.viejo, false);
});

// ---------------------------------------------------------------------------
// el calculo: antiguedad, nivel y dia local
// ---------------------------------------------------------------------------
test('un calculo de mas de 30 dias se marca viejo', () => {
  const vista = (calculadoEl) => win._despFondoVista(fondos(fondo({ calculadoEl })).operaciones[0], AHORA);
  assert.equal(vista(new Date(AHORA - 31 * DIA).toISOString()).viejo, true);
  assert.equal(vista(new Date(AHORA - 30 * DIA).toISOString()).viejo, false, '30 dias justos no es "mas de 30"');
  assert.equal(vista(new Date(AHORA - 29 * DIA).toISOString()).viejo, false);
  assert.equal(vista(new Date(AHORA + 2 * DIA).toISOString()).viejo, false, 'una fecha futura no es vieja');
  // el servidor tambien acepta solo la fecha: ahi se cuenta por dias de calendario
  const dia = (n) => _impHoy(AHORA - n * DIA);
  assert.equal(vista(dia(31)).viejo, true);
  assert.equal(vista(dia(30)).viejo, false);
  assert.equal(vista('no es una fecha').viejo, false);
  assert.equal(vista('no es una fecha').sinFecha, true, 'sin fecha legible no se inventa una antiguedad: se dice que falta');
  // y en la pantalla
  const viejoTxt = todo(pintar(ficha(imp(), null, fondos(fondo({ calculadoEl: new Date(AHORA - 45 * DIA).toISOString() })))));
  assert.ok(/VIEJO/.test(viejoTxt) && /45 d/.test(viejoTxt), viejoTxt);
  const fresco = todo(pintar(ficha(imp(), null, fondos())));
  assert.ok(!/VIEJO/.test(fresco), fresco);
  const sinF = todo(pintar(ficha(imp(), null, fondos(fondo({ calculadoEl: 'basura' })))));
  assert.ok(/sin fecha/i.test(sinF), sinF);
});

test('el dia del calculo se muestra en fecha LOCAL, no la de toISOString()', () => {
  // 01:00 UTC del 10 es la noche del 9 en Bolivia: tomar el AAAA-MM-DD de toISOString() lo corre un dia
  const iso = '2026-11-10T01:00:00Z';
  const d = new Date(iso);
  const local = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const v = win._despFondoVista(fondos(fondo({ calculadoEl: iso })).operaciones[0], AHORA);
  assert.equal(v.dia, local);
  if (d.getTimezoneOffset() > 0) assert.notEqual(v.dia, iso.slice(0, 10), 'al oeste de UTC la fecha local NO es la de UTC');
  assert.ok(todo(pintar(ficha(imp(), null, fondos(fondo({ calculadoEl: iso }))))).includes(local));
  // solo la fecha: ya es un dia, no una hora; no se corre con ninguna zona
  const solo = win._despFondoVista(fondos(fondo({ calculadoEl: '2026-11-10' })).operaciones[0], AHORA);
  assert.equal(solo.dia, '2026-11-10');
});

test('SUPUESTO se muestra marcado', () => {
  const sup = todo(pintar(ficha(imp(), null, fondos(fondo({ nivel: 'SUPUESTO' })))));
  assert.ok(sup.includes('SUPUESTO'), sup);
  assert.ok(!sup.includes('FIRME'), sup);
  const fir = todo(pintar(ficha(imp(), null, fondos(fondo({ nivel: 'FIRME' })))));
  assert.ok(fir.includes('FIRME') && !fir.includes('SUPUESTO'), fir);
  const raro = todo(pintar(ficha(imp(), null, fondos(fondo({ nivel: 'quizas' })))));
  assert.ok(raro.includes('SUPUESTO'), 'lo que no es FIRME no se presenta como firme');
  assert.equal(ficha(imp(), null, fondos(fondo({ nivel: 'SUPUESTO' }))).fondo.supuesto, true);
});

test('la ficha muestra el desglose del calculo con el mismo formato en todas partes', () => {
  const t = todo(pintar(ficha(imp(), null, fondos())));
  for (const s of ['12.500', '10.000', '2.500', '6,96', 'MARITIMO']) assert.ok(t.includes(s), s + ' en: ' + t);
});

// ---------------------------------------------------------------------------
// la bitacora: una por embarque, la ven todas las marcas del embarque
// ---------------------------------------------------------------------------
test('un embarque de dos marcas muestra la misma bitacora en las dos fichas', () => {
  const a = imp({ id: 'a', clientId: 'cl_boss' });
  const b = imp({ id: 'b', clientId: 'cl_hugo', embarque: 'cmi 187' });   // escrito a mano distinto: es el mismo embarque
  const c = imp({ id: 'c', clientId: 'cl_hugo', embarque: 'CMI200', operacion: 'AEREO' });
  const sinEmb = imp({ id: 'd', embarque: '', operacion: '' });
  const data = { imports: [a, b, c, sinEmb], clients,
    despachoHechos: [hecho('1', 'ETA Arica 20/12', '2026-12-01'), hecho('2', 'Llego el BL', '2026-12-05'), hecho('3', 'otro embarque', '2026-12-03', 'CMI200'),
      { id: 'x', embarque: '', msgId: 'mx', fecha: '2026-12-06', texto: 'huerfana sin embarque' }] };
  const va = ficha(a, data, fondos()), vb = ficha(b, data, fondos()), vc = ficha(c, data, fondos()), vd = ficha(sinEmb, data, fondos());
  assert.deepEqual(va.bitacora.map(h => h.texto), ['Llego el BL', 'ETA Arica 20/12'], 'lo mas nuevo arriba');
  assert.deepEqual(vb.bitacora, va.bitacora, 'la misma bitacora en las dos fichas');
  assert.deepEqual(vc.bitacora.map(h => h.texto), ['otro embarque']);
  assert.deepEqual(vd.bitacora, [], 'sin embarque no hay con que cruzar: nada de citas sin embarque');
  assert.deepEqual(va.comparten, ['Hugo']);
  assert.deepEqual(vb.comparten, ['Boss']);
  // otro despacho de la MISMA marca en el mismo embarque no hace que la marca "comparta" con ella misma
  const mismaMarca = Object.assign({}, data, { imports: data.imports.concat([imp({ id: 'a2', clientId: 'cl_boss' })]) });
  assert.deepEqual(ficha(a, mismaMarca, fondos()).comparten, ['Hugo']);
  assert.deepEqual(ficha(a, mismaMarca, fondos()).compartenFondo, ['Hugo']);
  assert.deepEqual(vc.comparten, []);
  // lo que se ve es lo mismo, y los fondos tambien (se cruzan por la operacion, no por el id)
  const citas = (vm) => textos(pintar(vm)).filter(s => s.includes('“'));
  assert.deepEqual(citas(va), citas(vb));
  assert.equal(citas(va).length, 2);
  assert.deepEqual(va.fondo, vb.fondo);
  assert.equal(va.fondo.totalBs, 12500);
  assert.equal(vc.fondo, null, 'otra operacion: sin fondo');
  assert.deepEqual(va.compartenFondo, ['Hugo']);
  assert.ok(todo(pintar(va)).includes('Hugo'), 'la ficha dice con quien comparte el embarque');
});

test('sin correos nuevos, dice desde cuando no hay novedades', () => {
  const N = (fechas) => win._despNovedades(fechas.map((f, k) => hecho(k, 't' + k, f)), HOY);
  assert.equal(N(['2026-12-01']).texto, 'Sin correos nuevos desde el 2026-12-01 (hace 8 días)');
  assert.equal(N(['2026-12-08']).texto, 'Sin correos nuevos desde el 2026-12-08 (hace 1 día)');
  assert.equal(N(['2026-12-09']).texto, 'Último correo: hoy');
  assert.equal(N(['2026-11-01', '2026-12-03', '2026-11-20']).texto, 'Sin correos nuevos desde el 2026-12-03 (hace 6 días)', 'cuenta la cita mas reciente');
  assert.equal(win._despNovedades([], HOY).texto, 'Todavía no hay correos de este embarque.');
  assert.ok(!/desde/.test(win._despNovedades([], HOY).texto), 'sin correos no se inventa un desde cuando');
  assert.equal(win._despNovedades([{ texto: 'x', fecha: 'ayer' }], HOY).ultima, null);
  // ese texto sale en la ficha, y la ficha sin embarque lo dice en vez de callar
  const data = { imports: [imp()], clients, despachoHechos: [hecho('1', 'ETA Arica', '2026-12-01')] };
  assert.ok(todo(pintar(ficha(imp(), data))).includes('Sin correos nuevos desde el 2026-12-01 (hace 8 días)'));
  assert.ok(/sin embarque/i.test(todo(pintar(ficha(imp({ embarque: '' }), data)))));
});

// ---------------------------------------------------------------------------
// las citas vienen de correos: texto, nunca HTML; y nada puede tirar la app
// ---------------------------------------------------------------------------
const HOSTIL = '<img src=x onerror=alert(1)> "&amp;" </script>';
test('una cita hostil se pinta como texto y la ficha no usa HTML en ningun nodo', () => {
  const data = { imports: [imp({ notes: HOSTIL, season: HOSTIL })], clients, despachoHechos: [hecho('1', HOSTIL, '2026-12-01')] };
  const arbol = pintar(ficha(data.imports[0], data, fondos(fondo({ operacion: 'MARITIMO' }))));
  assert.ok(textos(arbol).some(s => s.includes(HOSTIL)), 'la cita aparece tal cual, como texto');
  for (const n of nodos(arbol)) {
    assert.ok(!('dangerouslySetInnerHTML' in n.props), 'ningun nodo usa dangerouslySetInnerHTML');
    assert.ok(!('innerHTML' in n.props));
    assert.equal(typeof n.type, 'string', 'solo etiquetas: ninguna se arma desde datos');
  }
  // el nombre de una operacion o de un embarque escritos a mano tambien son texto
  const h2 = pintar(ficha(imp({ embarque: HOSTIL, operacion: HOSTIL }), null, fondos(fondo({ operacion: HOSTIL }))));
  for (const n of nodos(h2)) assert.ok(!('dangerouslySetInnerHTML' in n.props));
  // y el codigo de la pantalla no tiene como inyectarlo (los tres componentes)
  assert.ok(!/dangerouslySetInnerHTML|innerHTML|insertAdjacentHTML|document\.write/.test(COMPONENTES));
});

test('la ficha no tira la pantalla con datos ausentes, nulos o de otro tipo', () => {
  const imps = [null, undefined, 5, 'x', [], {},
    { id: 5, embarque: {}, operacion: ['x'], tributos: {}, status: 7, items: null, clientId: 9, etaArica: 5, autorizacion: {}, autorizacionFecha: 3,
      season: [], via: 8, notes: { a: 1 }, bultos: [] },
    { embarque: 'CMI187', tributos: 12500, operacion: 'MARITIMO', limiteAduana: 20261201 }];
  const datas = [undefined, null, {}, { despachoHechos: 'x', imports: null, clients: 7 },
    { clients: [null, 3, { id: 'cl_boss' }, { id: 'cl_hugo', businessName: {} }], imports: [null, 5, imp({ id: 'z', clientId: 'cl_hugo' })],
      despachoHechos: [null, 5, 'a', [], { embarque: 'CMI187', texto: null }, { embarque: 'CMI187', texto: {}, fecha: 3 },
        { embarque: {}, texto: 'x' }, { embarque: 'CMI187', texto: 7, fecha: ['x'] }, hecho('ok', 'una buena', '2026-12-01')] }];
  const fs2 = [undefined, null, 'x', { estado: 'ok', operaciones: 'x' }, { estado: 'ok', operaciones: [null, 3, { operacion: 'MARITIMO' }] }, sinFondos(), fondos()];
  let n = 0;
  for (const i of imps) for (const d of datas) for (const f of fs2) {
    const vm = win._despFichaVista(i, d, f, AHORA);
    const t = todo(pintar(vm));
    for (const mal of ['undefined', 'null', '[object Object]', 'NaN']) assert.ok(!t.includes(mal), mal + ' en: ' + t);
    n++;
  }
  assert.equal(n, imps.length * datas.length * fs2.length);
  for (const f of fs2) for (const i of imps) { win._despTributos(i, f, AHORA); }
  win._despTributosMarcas(null, null, null, AHORA);
  win._despTributosMarcas([null, 5, {}, imp()], 'x', undefined, AHORA);
  // si el armado fallara de verdad, la ficha lo dice en vez de romper
  const roto = win._despFichaVista(new Proxy({}, { get() { throw new Error('boom'); } }), {}, sinFondos(), AHORA);
  assert.equal(roto.ok, false);
  assert.ok(/no pude armar/i.test(todo(pintar(roto))));
  assert.ok(/no pude armar/i.test(todo(montar('DespachoFicha', { vm: null }))));
});

test('la ficha se ve bien cuando faltan autorizacion y autorizacionFecha (no llegan del correo)', () => {
  const sin = todo(pintar(ficha(imp({ autorizacion: undefined, autorizacionFecha: undefined }))));
  assert.ok(/Sin registro de autorización previa/.test(sin), sin);
  const con = todo(pintar(ficha(imp({ autorizacion: 'APROBADA', autorizacionFecha: '2026-12-02' }))));
  assert.ok(con.includes('Aprobada el 2026-12-02'), con);
  const pedida = todo(pintar(ficha(imp({ autorizacion: 'SOLICITADA', autorizacionFecha: '' }))));
  assert.ok(pedida.includes('Solicitada') && !pedida.includes('Sin registro de autorización previa'), pedida);
  // la consecuencia viene de la _impAutoriz REAL aplicada al despacho, no de un texto escrito aca
  const au = _impAutoriz(imp(), HOY);
  assert.ok(au && au.texto, 'el fixture tiene que tener una consecuencia que comprobar');
  assert.ok(todo(pintar(ficha(imp()))).includes(au.texto));
});

// ---------------------------------------------------------------------------
// la lista de hilos sin vincular: solo citas
// ---------------------------------------------------------------------------
const hilo = (o) => Object.assign({ ref: 'CMI187', asunto: 'CMI187 llegada', hechos: [{ msgId: 'm1', fecha: '2026-12-01', texto: 'ETA Arica 20/12' }],
  campos: { etaArica: '2026-12-20' }, vinculo: { importId: 'imp_1', porque: 'CMI187 = Boss' }, operacion: '' }, o || {});
const sinVinc = (o) => hilo(Object.assign({ ref: 'CMI900', asunto: 'CMI900 sin despacho', vinculo: null, campos: { etaArica: '2026-12-22' },
  hechos: [{ msgId: 'm9', fecha: '2026-12-02', texto: HOSTIL }] }, o || {}));
const datosSV = () => ({ imports: [imp()], clients, despachoHechos: [], _deletedIds: {}, despDecididos: [] });

test('los hilos sin vincular salen en su propia lista', () => {
  const data = datosSV();
  const items = win._despItems({ hilos: [hilo(), sinVinc()] }, data, HOY);
  assert.equal(items.length, 2);
  const filas = win._despSinVincular(items, data.despDecididos, data, HOY);
  assert.deepEqual(filas.map(f => f.it.ref), ['CMI900'], 'solo el que no tiene despacho');
  // el componente: la lista abierta
  const arbol = montar('DespachosSinVincular', { data, setData: () => {}, hoy: HOY }, [true, items, '', false, null]);
  const t = todo(arbol);
  assert.ok(t.includes('CMI900') && !t.includes('CMI187'), t);
  assert.ok(textos(arbol).some(s => s.includes(HOSTIL)), 'la cita, como texto');
  // y le dice a la persona que es: una cita que se guarda en la bitacora, ningun dato del despacho
  assert.ok(/solo se escribe la cita en la bitácora/.test(t), t);
  assert.ok(/no se llena ningún campo del despacho/.test(t), t);
  assert.ok(!/etaArica|ETA Arica: 2026-12-22|2026-12-22/.test(t), 'el campo que propuso el hilo no se ofrece como si se fuera a guardar');
  assert.equal(nodos(arbol).filter(n => n.type === 'button' && /Guardar solo la cita/.test(n.kids.join(''))).length, 1);
  // cerrada: solo el boton para abrirla (no se lee nada hasta que la persona lo pide)
  const cerrada = montar('DespachosSinVincular', { data, setData: () => {}, hoy: HOY }, [false]);
  assert.ok(!todo(cerrada).includes('CMI900'));
  assert.ok(nodos(cerrada).some(n => n.type === 'button' && /Hilos de correo sin despacho/.test(n.kids.join(''))));
});

test('guardar un hilo sin vincular escribe SOLO la cita: ni un campo, ni un despacho', () => {
  const data = datosSV();
  const items = win._despItems({ hilos: [sinVinc()] }, data, HOY);
  let updater = null;
  const arbol = montar('DespachosSinVincular', { data, setData: (u) => { updater = u; }, hoy: HOY }, [true, items, '', false, null]);
  const boton = nodos(arbol).find(n => n.type === 'button' && /Guardar solo la cita/.test(n.kids.join('')));
  boton.props.onClick();
  assert.equal(typeof updater, 'function');
  const prev = datosSV();
  const nuevo = updater(prev);
  assert.deepEqual(nuevo.imports, prev.imports, 'los despachos quedan intactos');
  assert.equal(nuevo.despachoHechos.length, 1);
  assert.equal(nuevo.despachoHechos[0].texto, HOSTIL, 'la cita se guarda literal');
  assert.equal(nuevo.despachoHechos[0].embarque, 'CMI900');
  // lo ya guardado no ofrece el boton otra vez
  const yaGuardado = Object.assign(datosSV(), { despachoHechos: nuevo.despachoHechos, _deletedIds: nuevo._deletedIds });
  const otra = montar('DespachosSinVincular', { data: yaGuardado, setData: () => {}, hoy: HOY }, [true, items, '', false, null]);
  assert.equal(nodos(otra).filter(n => n.type === 'button' && /Guardar solo la cita/.test(n.kids.join(''))).length, 0);
  assert.ok(/ya guardada/i.test(todo(otra)));
  // lo descartado en la tarjeta del inicio tampoco vuelve a salir aca
  const desc = Object.assign(datosSV(), { despDecididos: [{ id: items[0].id, decision: 'no' }] });
  assert.equal(win._despSinVincular(items, desc.despDecididos, desc, HOY).length, 0);
});

test('la lista de hilos sin vincular: errores de lectura se dicen, no rompen', () => {
  const data = datosSV();
  const e = montar('DespachosSinVincular', { data, setData: () => {}, hoy: HOY }, [true, null, 'No pude leer los correos de despachos.', false, null]);
  assert.ok(todo(e).includes('No pude leer los correos de despachos.'));
  const vacia = montar('DespachosSinVincular', { data, setData: () => {}, hoy: HOY }, [true, [], '', false, null]);
  assert.ok(/No hay hilos sin despacho/.test(todo(vacia)));
  // un item raro en la lista no la tira
  const rara = montar('DespachosSinVincular', { data, setData: () => {}, hoy: HOY }, [true, [null, 5, { id: 'x' }, { id: 'y', ref: {}, hechos: 'x', campos: 3 }], '', false, null]);
  assert.ok(Array.isArray(rara.kids));
});

// ---------------------------------------------------------------------------
// el formulario y el CSV
// ---------------------------------------------------------------------------
test('embarque y operacion son campos del formulario, vacios al empezar', () => {
  const m = /var emptyForm = (\{[^\n]*\});/.exec(HTML);
  assert.ok(m, 'no encuentro emptyForm');
  const f = new Function('return ' + m[1])();
  assert.equal(f.embarque, '');
  assert.equal(f.operacion, '');
});

test('guardar a mano el embarque: lo escrito por una persona deja de ser "inferido"', () => {
  const G = win._despFichaForm;
  assert.deepEqual(G({ embarque: ' cmi 187 ', operacion: '  MARITIMO ', embarqueAuto: true }, { embarque: 'CMI187', embarqueAuto: true }),
    { embarque: 'CMI187', embarqueAuto: true, operacion: 'MARITIMO' }, 'el mismo embarque, escrito distinto: no cambia quien lo fijo');
  assert.deepEqual(G({ embarque: 'CMI188' }, { embarque: 'CMI187', embarqueAuto: true }),
    { embarque: 'CMI188', embarqueAuto: false, operacion: '' }, 'otro embarque: lo fijo una persona');
  assert.deepEqual(G({ embarque: 'CMI190' }, null), { embarque: 'CMI190', embarqueAuto: false, operacion: '' }, 'despacho nuevo');
  assert.deepEqual(G({ embarque: '  ', embarqueAuto: false, operacion: 7 }, { embarque: 'CMI187', embarqueAuto: false }),
    { embarque: '', operacion: '' }, 'vacio: no queda un "fijado por una persona" sin embarque');
  assert.deepEqual(G({ embarque: 'IMP-009' }, null), { embarque: 'IMP-009', embarqueAuto: false, operacion: '' }, 'lo que no es un codigo completo se guarda tal cual');
  // legado: tenia embarque sin marca de quien lo puso y no se toca
  assert.deepEqual(G({ embarque: 'CMI187' }, { embarque: 'CMI187' }), { embarque: 'CMI187', operacion: '' });
  assert.deepEqual(G(null, null), { embarque: '', operacion: '' });
  assert.deepEqual(G({ embarque: {}, operacion: [] }, null), { embarque: '', operacion: '' });
});

test('el CSV lleva embarque, operacion y el calculo, y una coma escrita a mano no corre las columnas', () => {
  const i = imp({ operacion: 'A, B', embarque: 'CMI187', notes: 'uno, dos\ntres', tributos: '1.000' });
  const csv = win._despCsv([i], clients, fondos(fondo({ operacion: 'A, B' })), AHORA);
  const filas = csv.split('\n');
  assert.equal(filas.length, 2, 'un salto de linea escrito a mano no parte la fila');
  const cab = filas[0].split(',');
  for (const c of ['Embarque', 'Operación', 'Fondos calculados Bs', 'Nivel del cálculo']) assert.ok(cab.includes(c), c);
  const fila = filas[1].split(',');
  assert.equal(fila.length, cab.length, 'mismas columnas que el encabezado');
  assert.equal(fila[cab.indexOf('Embarque')], 'CMI187');
  assert.equal(fila[cab.indexOf('Operación')], 'A; B');
  assert.equal(fila[cab.indexOf('Fondos calculados Bs')], '12500');
  assert.equal(fila[cab.indexOf('Nivel del cálculo')], 'FIRME');
  assert.equal(fila[cab.indexOf('Tributos Bs')], '1.000', 'lo escrito a mano sigue en su columna');
  const sin = win._despCsv([imp({ operacion: 'otra' })], clients, fondos(), AHORA).split('\n')[1].split(',');
  assert.equal(sin[cab.indexOf('Fondos calculados Bs')], '');
  assert.equal(sin[cab.indexOf('Nivel del cálculo')], '');
  assert.equal(win._despCsv([null, 5], clients, null, AHORA).split('\n').length, 3, 'una fila rara no tira el CSV');
});

// ---------------------------------------------------------------------------
// el cableado de ImportsScreen (lectura del fuente: solo prueba que esta conectado, no que funcione)
// ---------------------------------------------------------------------------
const IMPORTS = corte('var ImportsScreen = function ImportsScreen(', '\n};\n');
test('ImportsScreen esta conectada a las funciones de la ficha (lectura del fuente)', () => {
  for (const s of ['window._despTributosMarcas(', 'window._despFichaForm(', 'window._despCsv(', 'window._despFondosTraer(', 'window._despFichaVista(',
    'React.createElement(DespachoFicha', 'React.createElement(CampoTributos', 'React.createElement(DespachosSinVincular']) {
    assert.ok(IMPORTS.includes(s), 'falta: ' + s);
  }
  assert.ok(!/byBrand\[brand\]\.tributos\s*\+=\s*_impNum\(imp\.tributos\)/.test(IMPORTS), 'el KPI ya no suma a mano a ciegas');
  assert.ok(!/dangerouslySetInnerHTML/.test(IMPORTS));
});
