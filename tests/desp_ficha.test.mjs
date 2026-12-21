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
const _impDiasLimite = new Function(corte('function _impDiasLimite(imp) {', '\n}\n') + '\nreturn _impDiasLimite;')();

const win = {};
const FUNCIONES = ['_despFecha', '_despHoyMs', '_despCanon', '_despHash', '_despHechoId', '_despRecortar', '_despRevisar', '_despValidar',
  '_lbpFetchReintento', '_despAplicar', '_despEscribe', '_despItemId', '_despItems', '_despAccion', '_despVista', '_despGuardar', '_despPatch', '_tpFiltrar',
  '_despClaveEmb', '_despClaveOp', '_despBs', '_despMarcaDe', '_despFondosNorm', '_despFondosTraer', '_despFondoDe', '_despFondoVista', '_despTributos', '_despTributosMarcas',
  '_despBitacora', '_despComparten', '_despNovedades', '_despFichaVista', '_despFichaForm', '_despCsv', '_despSinVincular', '_despPantalla', '_despLineaIA', '_despFormGuardar', '_despFondosHuerfanos'];
for (const n of FUNCIONES) {
  new Function('window', '_impAutoriz', '_impHoy', '_impNum', '_impDiasLimite', corte('window.' + n + ' = function', '\n};\n'))(win, _impAutoriz, _impHoy, _impNum, _impDiasLimite);
}
const comp = (nombre) => corte('var ' + nombre + ' = function ' + nombre + '(', '\n};\n');
const IMPORTS_SRC = corte('var ImportsScreen = function ImportsScreen(', '\n};\n');
const IMPORTS_SRC_COMPLETO = IMPORTS_SRC;
const COMPONENTES = comp('DespachoFicha') + '\n' + comp('CampoTributos') + '\n' + comp('DespachosSinVincular') + '\n' + comp('AccionesDespacho');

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
// El `emptyForm` REAL de ImportsScreen (no una copia): si gana un campo, la prueba lo ve.
const emptyFormDesp = () => new Function('return ' + corte('var emptyForm = {', '};').replace('var emptyForm = ', '').replace(/;$/, ''))();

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
  assert.equal(r.despachoHechos[0].embarque, 'CMI187', 'lo que guarda la compuerta, en su forma canonica (valor literal)');
  assert.equal(win._despCanon('cmi 187'), 'CMI187');
  assert.equal(k('cmi 187'), 'CMI187', 'y la ficha compara contra esa misma forma canonica, no contra una propia');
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
  // 9-dic-2026 (A6): sin citas NO se puede afirmar que no haya llegado ningun correo; con el
  // puente caido esa frase era falsa. Ahora se nombran las dos explicaciones posibles.
  assert.equal(win._despNovedades([], HOY).texto,
    'Sin citas de este embarque: o no llegó ningún correo, o el puente todavía no lo leyó.');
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
  for (const c of ['Embarque', 'Operación', 'Nivel del cálculo']) assert.ok(cab.includes(c), c);
  const COL = cab.findIndex(c => /^Fondos calculados Bs/.test(c));
  assert.ok(COL > 0 && /por operación/.test(cab[COL]), 'el rótulo dice que el monto es por operación: ' + cab[COL]);
  const fila = filas[1].split(',');
  assert.equal(fila.length, cab.length, 'mismas columnas que el encabezado');
  assert.equal(fila[cab.indexOf('Embarque')], 'CMI187');
  assert.equal(fila[cab.indexOf('Operación')], 'A; B');
  assert.equal(fila[COL], '12500');
  assert.equal(fila[cab.indexOf('Nivel del cálculo')], 'FIRME');
  assert.equal(fila[cab.indexOf('Tributos Bs')], '1.000', 'lo escrito a mano sigue en su columna');
  const sin = win._despCsv([imp({ operacion: 'otra' })], clients, fondos(), AHORA).split('\n')[1].split(',');
  assert.equal(sin[COL], '');
  assert.equal(sin[cab.indexOf('Nivel del cálculo')], '');
  assert.equal(win._despCsv([null, 5], clients, null, AHORA).split('\n').length, 3, 'una fila rara no tira el CSV');
});

// ---------------------------------------------------------------------------
// ronda 1 de arreglo
// ---------------------------------------------------------------------------
test('el CSV no repite el monto de una operacion: la columna suma lo que dice el calculo', () => {
  const lista = [imp({ id: 'a', clientId: 'cl_boss' }), imp({ id: 'b', clientId: 'cl_boss' }), imp({ id: 'c', clientId: 'cl_hugo' }),
    imp({ id: 'd', operacion: 'AEREO' }), imp({ id: 'e', operacion: 'sin fondo' })];
  const f = fondos(fondo(), fondo({ operacion: 'AEREO', totalBs: 4000, aduanaBs: 3000, otrosBs: 1000 }));
  const filas = win._despCsv(lista, clients, f, AHORA).split('\n').map(l => l.split(','));
  const COL = filas[0].findIndex(c => /^Fondos calculados Bs/.test(c));
  const monto = filas.slice(1).map(r => r[COL]);
  assert.deepEqual(monto, ['12500', '', '', '4000', ''], 'solo en la primera fila de cada operacion');
  assert.equal(monto.reduce((s_, x) => s_ + (+x || 0), 0), 12500 + 4000, 'sumar la columna da el total real, sin que nadie tenga que acordarse');
  // el nivel acompana a cada fila de la operacion (no es un monto)
  const NIV = filas[0].indexOf('Nivel del cálculo');
  assert.deepEqual(filas.slice(1).map(r => r[NIV]), ['FIRME', 'FIRME', 'FIRME', 'FIRME', '']);
});

test('lo escrito a mano que se ignora por haber fondos se dice donde se muestra el numero', () => {
  const i = imp({ tributos: '1.000' });
  assert.equal(win._despTributos(i, fondos(), AHORA).manualIgnorado, 1000);
  assert.equal(win._despTributos(i, sinFondos(), AHORA).manualIgnorado, 0);
  assert.equal(win._despTributos(imp({ tributos: '' }), fondos(), AHORA).manualIgnorado, 0);
  // la tarjeta del despacho
  const datos = { imports: [i], clients };
  const fila = win._despPantalla(datos, fondos(), AHORA, {}).lista[0];
  assert.ok(/calculado/.test(fila.tributosTexto) && /1\.000/.test(fila.tributosTexto) && /no se usa/.test(fila.tributosTexto), fila.tributosTexto);
  const sinCalc = win._despPantalla(datos, sinFondos(), AHORA, {}).lista[0];
  assert.ok(!/no se usa/.test(sinCalc.tributosTexto) && /1\.000/.test(sinCalc.tributosTexto), sinCalc.tributosTexto);
  // el KPI de la marca
  const r = win._despPantalla(datos, fondos(), AHORA, {}).resumen.Boss;
  assert.equal(r.trib.ignorado, 1000);
  assert.ok(/no cuenta Bs 1\.000 escritos a mano/.test(r.nota), r.nota);
  // la ficha
  assert.ok(/Tributos escritos a mano: Bs 1\.000.*no se usan/.test(todo(pintar(ficha(i, null, fondos())))));
  // el campo del formulario
  const campo = todo(montar('CampoTributos', { form: i, setForm: () => {}, fondos: fondos(), ahora: AHORA }));
  assert.ok(/1\.000/.test(campo) && /no se usa/.test(campo), campo);
});

test('el total se muestra tal como se publico; aduana y otros son detalle solo cuando vienen', () => {
  const ver = (o) => todo(pintar(ficha(imp(), null, fondos(fondo(o)))));
  const ambosNulos = ver({ aduanaBs: null, otrosBs: null, totalBs: 12500 });
  assert.ok(ambosNulos.includes('12.500'), ambosNulos);
  assert.ok(/Desglose no disponible/.test(ambosNulos), ambosNulos);
  assert.ok(!/Aduana Bs|Otros Bs|Bs 0\b/.test(ambosNulos), 'nada de ceros ni partes inventadas: ' + ambosNulos);
  const unoNulo = ver({ aduanaBs: 9000, otrosBs: null, totalBs: 12500 });
  assert.ok(unoNulo.includes('Aduana Bs 9.000') && !/Otros Bs/.test(unoNulo) && /Falta una de las dos partes/.test(unoNulo), unoNulo);
  assert.ok(unoNulo.includes('Bs 12.500'), 'el total NO sale de sumar las partes');
  const noSuman = ver({ aduanaBs: 1000, otrosBs: 500, totalBs: 12500 });
  assert.ok(noSuman.includes('Bs 12.500') && !noSuman.includes('Bs 1.500') && /no suman el total publicado/.test(noSuman), noSuman);
  const suman = ver({});
  assert.ok(!/no suman|Desglose no disponible|Falta una/.test(suman), suman);
  // el KPI y el CSV tampoco suman las partes
  const k = win._despTributosMarcas([imp()], clients, fondos(fondo({ aduanaBs: 1000, otrosBs: 500, totalBs: 12500 })), AHORA);
  assert.equal(k.Boss.bs, 12500);
});

test('guardar un hilo sin vincular escribe SOLO la cita, sin que un choque de codigos lo oculte', () => {
  // el despacho NO tiene embarque ni operacion: si el guardado le pasara el importId, la compuerta
  // le escribiria el embarque y los campos. Aca nada choca: lo unico que lo impide es no pasarlo.
  const data = Object.assign(datosSV(), { imports: [imp({ embarque: '', operacion: '', etaArica: '' })] });
  const h = sinVinc({ ref: 'CMI900', operacion: 'MARITIMO', campos: { etaArica: '2026-12-22', bultos: '12' },
    vinculo: null, hechos: [{ msgId: 'm9', fecha: '2026-12-02', texto: 'llego el BL' }] });
  const items = win._despItems({ hilos: [h] }, data, HOY);
  assert.equal(items[0].importId, null);
  let updater = null;
  const arbol = montar('DespachosSinVincular', { data, setData: (u) => { updater = u; }, hoy: HOY }, [true, items, '', false, null]);
  nodos(arbol).find(n => n.type === 'button' && /Guardar solo la cita/.test(n.kids.join(''))).props.onClick();
  const nuevo = updater(data);
  assert.deepEqual(nuevo.imports, data.imports, 'ni un campo, ni el embarque, ni la operacion del despacho');
  assert.equal(nuevo.imports[0].embarque, '');
  assert.deepEqual(nuevo.despachoHechos.map(x => [x.embarque, x.texto]), [['CMI900', 'llego el BL']]);
});

test('el resumen por marca suma los tributos a mano con el parser del modulo y toma el calculado si existe', () => {
  const imports = [imp({ id: 'a', operacion: 'x', tributos: '14.341' }), imp({ id: 'b', operacion: 'x', tributos: '0,5' })];
  const r = win._despPantalla({ imports, clients }, sinFondos(), AHORA, {}).resumen;
  assert.equal(r.Boss.tributos, 14341.5, '"14.341" son catorce mil, no catorce (Number() lo leeria mal)');
  const c = win._despPantalla({ imports: [imp({ id: 'a', tributos: '14.341' })], clients }, fondos(), AHORA, {}).resumen;
  assert.equal(c.Boss.tributos, 12500);
  // los otros numeros del resumen tambien salen del parser del modulo
  const q = win._despPantalla({ imports: [imp({ items: '4.640', amount: '14.341', status: 'RECIBIDO' }), imp({ id: 'z', items: '10', amount: '1', status: 'PENDIENTE' })], clients }, sinFondos(), AHORA, {}).resumen.Boss;
  assert.deepEqual([q.items, q.total, q.received, q.pending], [4650, 14342, 1, 1]);
});

test('_despPantalla arma lo que ImportsScreen le pasa a cada parte, con los fondos puestos en cada una', () => {
  const f = fondos();
  const imports = [imp({ id: 'a', clientId: 'cl_boss', dateDispatch: '2026-11-01', tributos: '7' }), imp({ id: 'b', clientId: 'cl_hugo', dateDispatch: '2026-11-20', status: 'RECIBIDO' })];
  const data = { imports, clients, despachoHechos: [hecho('1', 'una cita', '2026-12-01')] };
  const P = win._despPantalla(data, f, AHORA, {});
  // la tarjeta: lo mas nuevo arriba, con el calculado
  assert.deepEqual(P.lista.map(r => r.imp.id), ['b', 'a']);
  assert.ok(P.lista.every(r => r.tributos.origen === 'calculado' && r.tributos.bs === 12500));
  assert.ok(P.lista.every(r => r.tributosTexto.includes('12.500') && /calculado/.test(r.tributosTexto)));
  // el resumen
  assert.equal(P.resumen.Boss.tributos, 12500);
  assert.equal(P.resumen.Hugo.tributos, 12500);
  // el CSV
  const filasCsv = P.csv.split('\n');
  assert.equal(filasCsv.length, 3);
  assert.ok(P.csv.includes('12500'));
  // la ficha
  const vm = P.ficha('a');
  assert.equal(vm.ok, true);
  assert.equal(vm.fondo.totalBs, 12500);
  assert.equal(vm.bitacora.length, 1);
  assert.equal(P.ficha('nada'), null);
  // el campo del formulario
  const c = P.campo({ operacion: 'MARITIMO' });
  assert.equal(c.fondos, f);
  assert.equal(c.ahora, AHORA);
  assert.equal(win._despTributos(c.form, c.fondos, c.ahora).origen, 'calculado');
  // y sin fondos, nada de eso toma un calculado
  const S = win._despPantalla(data, sinFondos(), AHORA, {});
  assert.ok(S.lista.every(r => r.tributos.origen !== 'calculado'));
  assert.equal(S.ficha('a').fondo, null);
  assert.ok(!S.csv.includes('12500'));
  // filtros: por marca (sin mayusculas) y por estado
  assert.deepEqual(win._despPantalla(data, f, AHORA, { marca: 'hug' }).lista.map(r => r.imp.id), ['b']);
  assert.deepEqual(win._despPantalla(data, f, AHORA, { estado: 'RECIBIDO' }).lista.map(r => r.imp.id), ['b']);
  assert.deepEqual(win._despPantalla(data, f, AHORA, { marca: 'zzz' }).lista, []);
  // el CSV sale de lo filtrado y el resumen de todo
  const F = win._despPantalla(data, f, AHORA, { marca: 'hug' });
  assert.equal(F.csv.split('\n').length, 2);
  assert.ok(F.resumen.Boss);
});

test('los botones de la tarjeta del despacho hacen lo que dicen (la ficha incluida)', () => {
  const llamadas = [];
  const i = imp({ id: 'imp_77' });
  const arbol = montar('AccionesDespacho', { imp: i, onFicha: (id) => llamadas.push(['ficha', id]), onEditar: (x) => llamadas.push(['editar', x.id]), onBorrar: (x) => llamadas.push(['borrar', x.id]) });
  const botones = nodos(arbol).filter(n => n.type === 'button');
  assert.deepEqual(botones.map(b => b.kids.join('')), ['📄', '✏️', '🗑']);
  botones.forEach(b => b.props.onClick());
  assert.deepEqual(llamadas, [['ficha', 'imp_77'], ['editar', 'imp_77'], ['borrar', 'imp_77']]);
});

test('el codigo del embarque tiene UNA sola definicion', () => {
  const marca = '(CMI|CTI|IMP|(VBR)';
  assert.equal(HTML.split(marca).length - 1, 1, 'la expresion del codigo de embarque aparece una sola vez en el HTML');
  const a = corte('window._despAplicar = function', '\n};\n');
  assert.ok(!/var canon\s*=\s*function|function canon\s*\(/.test(a), '_despAplicar no define su propia canon');
  assert.ok(/var canon = window\._despCanon;/.test(a), '_despAplicar usa la compartida');
  assert.equal(HTML.split('window._despCanon = function').length - 1, 1);
});

// ---------------------------------------------------------------------------
// ronda 2 de arreglo
// ---------------------------------------------------------------------------
test('el formateador de Bs: centavos solo si los hay, miles con punto, sin depender del idioma del equipo', () => {
  const orig = Number.prototype.toLocaleString;
  Number.prototype.toLocaleString = function () { throw new Error('no debe usar toLocaleString'); };
  try {
    const f = win._despBs;
    assert.equal(f(1234.56), '1.234,56', 'con centavos');
    assert.equal(f(1234), '1.234', 'sin centavos, entero');
    assert.equal(f(0.44), '0,44', 'menor a uno: no se vuelve cero');
    assert.equal(f(123456789.12), '123.456.789,12', 'monto grande con centavos');
    assert.equal(f(12500), '12.500', 'redondo y grande se lee limpio');
    assert.equal(f(1234.5), '1.234,50');
    assert.equal(f(-1234.56), '-1.234,56');
    assert.equal(f(0), '0');
    assert.equal(f(6.96, 2), '6,96', 'con decimales pedidos explicitamente');
    assert.equal(f(7, 2), '7,00');
    assert.equal(f(NaN), '—');
  } finally { Number.prototype.toLocaleString = orig; }
});

test('la tarjeta, el resumen y la ficha muestran la misma cifra con centavos', () => {
  const datos = { imports: [imp({ tributos: '1234,56' }), imp({ id: 'z', clientId: 'cl_hugo', tributos: '0,44' })], clients };
  const P = win._despPantalla(datos, sinFondos(), AHORA, {});
  assert.ok(P.lista[0].tributosTexto.includes('Bs 1.234,56'), P.lista[0].tributosTexto);
  assert.ok(P.lista[1].tributosTexto.includes('Bs 0,44'), P.lista[1].tributosTexto);
  assert.equal(P.resumen.Boss.tributosTexto, '1.234,56', 'el resumen usa el mismo formateador que la tarjeta');
  assert.equal(P.resumen.Hugo.tributosTexto, '0,44');
  const v = todo(pintar(ficha(imp({ tributos: '1234,56' }))));
  assert.ok(v.includes('1.234,56'), v);
  // el resumen de la pantalla muestra ese texto, no uno propio
  assert.ok(!/stats\.tributos\.toLocaleString/.test(IMPORTS_SRC), 'el resumen no formatea por su cuenta');
  assert.ok(/stats\.tributosTexto/.test(IMPORTS_SRC));
  // aduana y otros con centavos
  const d = todo(pintar(ficha(imp(), null, fondos(fondo({ aduanaBs: 10000.5, otrosBs: 2499.5, totalBs: 12500 })))));
  assert.ok(d.includes('Aduana Bs 10.000,50') && d.includes('Otros Bs 2.499,50'), d);
});

test('el aviso de "las partes no suman" tiene tolerancia fija: ruido de coma flotante no avisa, una diferencia real si', () => {
  assert.notEqual(123456789.12 + 9876543.21, 133333332.33, 'precondicion: JS da 133333332.33000001');
  const ver = (a, o, t) => todo(pintar(ficha(imp(), null, fondos(fondo({ aduanaBs: a, otrosBs: o, totalBs: t })))));
  assert.ok(!/no suman/.test(ver(123456789.12, 9876543.21, 133333332.33)), 'el ruido de coma flotante no es un aviso');
  assert.ok(!/no suman/.test(ver(1000, 500.4, 1500)), 'por debajo de la tolerancia (0,4) no avisa');
  assert.ok(/no suman/.test(ver(1000, 500.6, 1500)), 'por encima de la tolerancia (0,6) si avisa');
  assert.ok(/no suman/.test(ver(1000, 499, 1500)), 'una diferencia de 1 si avisa');
  assert.ok(/no suman/.test(ver(10000, 2400, 12500)));
});

test('con ahoraMs dado, ninguna funcion de la ficha mira el reloj', () => {
  const datos = { imports: [imp({ tributos: '5' })], clients, despachoHechos: [hecho('1', 'cita', '2026-12-01')] };
  const fs_ = fondos(); const sf = sinFondos(); const I = imp();
  const RealDate = Date;
  let lecturas = 0;
  class Falso extends RealDate {
    constructor(...a) { if (!a.length) lecturas++; super(...a); }
    static now() { lecturas++; return RealDate.now(); }
  }
  globalThis.Date = Falso;
  try {
    for (const f of [fs_, sf]) {
      win._despTributos(I, f, AHORA);
      win._despTributosMarcas(datos.imports, clients, f, AHORA);
      win._despCsv(datos.imports, clients, f, AHORA);
      win._despFichaVista(I, datos, f, AHORA);
      const P = win._despPantalla(datos, f, AHORA, { marca: 'bo', estado: '' });
      P.ficha('imp_1'); P.campo({});
      win._despFondoVista(f.operaciones[0] || { operacion: 'x', totalBs: 1, nivel: 'FIRME', calculadoEl: '2026-12-01' }, AHORA);
    }
  } finally { globalThis.Date = RealDate; }
  assert.equal(lecturas, 0, 'se leyo el reloj ' + lecturas + ' veces');
});

test('los filtros llegan a _despPantalla cada uno en su lugar: marca con marca, estado con estado', () => {
  const { w, reg } = espiar('_despPantalla');
  renderImports({ data: datosPant(), filtro: 'boss', estado: 'RECIBIDO', fondosEstado: fondos(), win: w });   // sin try/catch: si la pantalla tira, la prueba cae
  assert.equal(reg.length, 1);
  assert.deepEqual(reg[0][3], { marca: 'boss', estado: 'RECIBIDO' });
});

test('dos exportaciones del mismo dia son iguales byte a byte aunque cambie el orden de la lista', () => {
  const mk = (id) => imp({ id, dateDispatch: '2026-11-20' });
  const a = [mk('imp_a'), mk('imp_b'), mk('imp_c')];
  const b = [mk('imp_c'), mk('imp_a'), mk('imp_b')];
  const x = win._despPantalla({ imports: a, clients }, fondos(), AHORA, {}).csv;
  const y = win._despPantalla({ imports: b, clients }, fondos(), AHORA, {}).csv;
  assert.equal(x, y);
  const filas = x.split('\n').slice(1).map(l => l.split(','));
  const COL = x.split('\n')[0].split(',').findIndex(c => /^Fondos calculados Bs/.test(c));
  assert.deepEqual(filas.map(r => r[COL]), ['12500', '', ''], 'el monto va en la primera fila, que es siempre la misma');
  const L = win._despPantalla({ imports: b, clients }, fondos(), AHORA, {}).lista.map(r => r.imp.id);
  assert.deepEqual(L, ['imp_a', 'imp_b', 'imp_c'], 'desempate por id');
});

test('el orden de la lista no depende del idioma del equipo ni del orden de entrada, ni con ids repetidos', () => {
  const mk = (id, extra) => imp(Object.assign({ id, dateDispatch: '2026-11-20' }, extra || {}));
  const ids = (l) => win._despPantalla({ imports: l, clients }, fondos(), AHORA, {}).lista.map(r => r.imp.id);
  assert.deepEqual(ids([mk('imp_a'), mk('imp_B')]), ['imp_B', 'imp_a'], 'unidades de codigo: B antes que a, igual en toda maquina');
  assert.deepEqual(ids([mk('imp_B'), mk('imp_a')]), ['imp_B', 'imp_a']);
  assert.deepEqual(ids([mk('imp_a'), mk('imp_10'), mk('imp_9')]), ['imp_10', 'imp_9', 'imp_a'], 'no es orden natural: 10 antes que 9');
  // el id decide aunque el resto del contenido ordenaria al reves (no se cuela el orden del texto completo)
  assert.deepEqual(ids([{ amount: '1', id: 'imp_b', clientId: 'cl_boss', dateDispatch: '2026-11-20' }, { amount: '2', id: 'imp_a', clientId: 'cl_boss', dateDispatch: '2026-11-20' }]), ['imp_a', 'imp_b']);
  // ids repetidos con contenido distinto: el orden es total, asi que no depende de la entrada
  const x = mk('imp_z', { amount: '100' }), y = mk('imp_z', { amount: '200' });
  const csv = (l) => win._despPantalla({ imports: l, clients }, fondos(), AHORA, {}).csv;
  assert.equal(csv([x, y]), csv([y, x]));
  // la fecha manda sobre el id (descendente)
  assert.deepEqual(ids([mk('imp_a', { dateDispatch: '2026-10-01' }), mk('imp_b', { dateDispatch: '2026-12-01' })]), ['imp_b', 'imp_a']);
});

test('el ruido de coma flotante no cambia el formato: se redondea a centavos antes de decidir si hay centavos', () => {
  const f = win._despBs;
  assert.equal(f(1235.0000000000002), '1.235');
  assert.equal(f(1234.5600000000002), '1.234,56');
  assert.equal(f(0.1 + 0.2), '0,30');
  assert.equal(f(100.1 + 200.2 - 300.3 + 5), '5', 'una suma que da 5,000000000000057');
  const suma = [0.1, 0.2, 0.3, 1000.4].reduce((s_, x) => s_ + x, 0);
  assert.equal(f(suma), '1.001', 'la sumatoria por marca produce justo este ruido');
});

test('de tarde-noche en Bolivia el dia es el local, no el de UTC (el error que solo se ve de 20:00 a medianoche)', () => {
  const NOCHE = Date.UTC(2026, 11, 10, 1, 0, 0);   // 9-dic 21:00 en La Paz; en UTC ya es el 10
  const v = win._despFondoVista(fondo({ calculadoEl: '2026-12-09' }), NOCHE);
  if (new Date(NOCHE).getDate() === 9) {   // el equipo esta en hora de Bolivia
    assert.equal(win._despFichaVista(imp(), { imports: [imp()], clients, despachoHechos: [] }, fondos(fondo({ calculadoEl: '2026-12-09' })), NOCHE).fondo.dias, 0);
    assert.equal(v.dias, 0, 'el calculo del 9 es de hoy a las 21:00 del 9 en La Paz');
  } else {
    assert.equal(v.dias, 1, 'con el reloj en UTC ya es el dia siguiente');
  }
  const m = win._despFondoVista(fondo({ calculadoEl: '2026-12-09' }), Date.UTC(2026, 11, 9, 16, 0, 0));
  assert.equal(m.dias, 0, 'a mediodia el dia es el 9 en ambas zonas');
});

test('un codigo con año (CMI187-26) se reconoce igual con guion, espacio o sin separador, y no es CMI187', () => {
  for (const v of ['CMI187-26', 'cmi187 26', 'CMI-187-26', 'cmi 187-26', ' CMI187-26 ']) assert.equal(win._despCanon(v), 'CMI187-26', v);
  assert.notEqual(win._despCanon('CMI187-26'), win._despCanon('CMI187'));
  assert.equal(win._despClaveEmb('cmi 187 26'), win._despClaveEmb('CMI187-26'));
  // la ficha cruza la bitacora y el despacho por ese codigo
  const i = imp({ embarque: 'CMI187-26' });
  const datos = { imports: [i], clients, despachoHechos: [hecho('1', 'con año', '2026-12-01', 'CMI187-26'), hecho('2', 'otro', '2026-12-02', 'CMI187')] };
  const vm = win._despFichaVista(i, datos, sinFondos(), AHORA);
  assert.deepEqual(vm.bitacora.map(b => b.texto), ['con año'], 'la bitacora del año no se mezcla con la del CMI187 a secas');
});

// ---------------------------------------------------------------------------
// ronda 3: ImportsScreen renderizada de verdad, para probar el cableado por conducta
// ---------------------------------------------------------------------------
function renderImports({ data, filtro = '', estado = '', fondosEstado, ficha: fichaId = null, win: w = win, tab = 'despachos' }) {
  const stub = { createElement: (type, p, ...kids) => ({ type, props: p || {}, kids: kids.flat(Infinity) }) };
  const cola = [tab, false, null, filtro, estado, false, null, '', {}, fondosEstado, fichaId];   // el orden de los useState
  const useState = (ini) => [cola.length ? cola.shift() : ini, () => {}];
  const nada = () => null;
  const portapapeles = [];
  const marcas = { DespachoFicha() {}, CampoTributos() {}, AccionesDespacho() {}, DespachosSinVincular() {} };
  const globales = Object.assign({ React: stub, useState, useEffect: () => {}, window: w, localStorage: { getItem: () => '' },
    fetch: () => Promise.reject(new Error('x')), navigator: { clipboard: { writeText: (t) => portapapeles.push(t) } }, alert: () => {}, IMPORT_STATUS_COLORS: {}, Modal: nada, _borrarConDeshacer: nada, _nombreDe: nada, _impLimiteColor: () => '#000', _impLimiteTexto: () => '',
    _IMP_AUT_COLOR: {}, _objectSpread: Object.assign, IMPORT_STATUSES: ['PENDIENTE', 'RECIBIDO'], 
    _impNum, _impAutoriz, _impHoy, _impDiasLimite, _slicedToArray: (a) => a }, marcas);
  // El ambito NO inventa nada: solo los nombres de la lista explicita; el resto (undefined, NaN, Date, Math...) cae
  // a los globales reales de Node. Un nombre que falte da ReferenceError, que es lo que debe pasar.
  const ambito = new Proxy(globales, { has: (t, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(t, k), get: (t, k) => (typeof k === 'symbol' ? undefined : t[k]) });
  const Comp = new Function('__a', 'with (__a) { ' + IMPORTS_SRC + '; return ImportsScreen; }')(ambito);
  const arbol = Comp({ data, setData: () => {} });
  return { arbol, portapapeles, marcas };
}
const espiar = (nombre) => { const reg = []; const w = Object.create(win); w[nombre] = (...a) => { reg.push(a); return win[nombre](...a); }; return { w, reg }; };
const datosPant = () => ({ imports: [imp({ id: 'imp_b', clientId: 'cl_boss', status: 'RECIBIDO' }), imp({ id: 'imp_h', clientId: 'cl_hugo', status: 'PENDIENTE', operacion: 'AEREO' })], clients, despachoHechos: [] });

test('ImportsScreen le pasa a la pantalla los fondos que cargo, no nulos', () => {
  const F = fondos();
  const { w, reg } = espiar('_despPantalla');
  const antes = Date.now();
  renderImports({ data: datosPant(), fondosEstado: F, win: w });
  assert.equal(reg.length, 1);
  assert.equal(reg[0][1], F, 'los fondos del estado llegan tal cual');
  assert.equal(reg[0][0].imports.length, 2);
  const a = reg[0][2];
  assert.equal(typeof a, 'number');
  assert.ok(a >= antes && a <= Date.now(), 'la hora es la del reloj de verdad, no un valor fijo: ' + a);
});

test('el boton Exportar CSV copia lo filtrado: con el filtro de marca puesto, solo esa marca', () => {
  const F = fondos();
  const { arbol, portapapeles } = renderImports({ data: datosPant(), filtro: 'hugo', fondosEstado: F });
  const boton = nodos(arbol).find(n => n.type === 'button' && /Exportar CSV/.test(n.kids.join('')));
  assert.ok(boton, 'hay boton de exportar');
  boton.props.onClick();
  assert.equal(portapapeles.length, 1);
  const filas = portapapeles[0].split('\n');
  assert.equal(filas.length, 2, 'cabecera + 1 fila: solo Hugo');
  assert.ok(filas[1].startsWith('Hugo,'), filas[1]);
  const todas = renderImports({ data: datosPant(), fondosEstado: F });
  nodos(todas.arbol).find(n => n.type === 'button' && /Exportar CSV/.test(n.kids.join(''))).props.onClick();
  assert.equal(todas.portapapeles[0].split('\n').length, 3, 'sin filtro: las dos');
  // y con los fondos puestos: el monto del calculo sale en el CSV copiado
  assert.ok(todas.portapapeles[0].includes('12500'));
});

test('la ficha abierta recibe el despacho elegido, con sus fondos, y no un vacio', () => {
  const F = fondos();
  const { arbol, marcas } = renderImports({ data: datosPant(), fondosEstado: F, ficha: 'imp_b' });
  const f = nodos(arbol).find(n => n.type === marcas.DespachoFicha);
  assert.ok(f, 'se dibuja la ficha');
  assert.ok(f.props.vm && f.props.vm.ok === true, 'la ficha recibe una vista valida');
  assert.equal(f.props.vm.fondo.totalBs, 12500, 'con los fondos calculados');
  assert.equal(f.props.vm.marca, 'Boss');
  assert.equal(f.props.vm.operacion, 'MARITIMO', 'del despacho que se pidio');
  const otra = renderImports({ data: datosPant(), fondosEstado: F, ficha: 'imp_h' });
  const vh = nodos(otra.arbol).find(n => n.type === otra.marcas.DespachoFicha).props.vm;
  assert.deepEqual([vh.marca, vh.operacion, vh.fondo], ['Hugo', 'AEREO', null], 'otro despacho, otra ficha');
  const ninguna = renderImports({ data: datosPant(), fondosEstado: F, ficha: null });
  assert.ok(!nodos(ninguna.arbol).some(n => n.type === ninguna.marcas.DespachoFicha), 'sin ficha elegida no hay ficha');
});

// ---------------------------------------------------------------------------
// el cableado de ImportsScreen (lectura del fuente: solo prueba que esta conectado, no que funcione)
// ---------------------------------------------------------------------------
const IMPORTS = corte('var ImportsScreen = function ImportsScreen(', '\n};\n');
test('ImportsScreen esta conectada a las funciones de la ficha (lectura del fuente)', () => {
  // Desde A4 (9-dic-2026) el guardado del formulario pasa por window._despFormGuardar, que es
  // quien normaliza embarque/operacion con _despFichaForm: el cableado subio un nivel.
  assert.ok(corte('window._despFormGuardar = function', '\n};\n').includes('window._despFichaForm('),
    '_despFormGuardar dejo de normalizar el embarque');
  for (const s of ['window._despPantalla(data, iFondos,', 'window._despFormGuardar(', 'window._despFondosTraer(', 'setIFondos(r)',
    'P.ficha(iFicha)', 'P.campo(iForm)', 'P.csv', 'P.resumen', 'P.lista', 'onFicha:setIFicha',
    'React.createElement(DespachoFicha', 'React.createElement(CampoTributos', 'React.createElement(AccionesDespacho', 'React.createElement(DespachosSinVincular']) {
    assert.ok(IMPORTS.includes(s), 'falta: ' + s);
  }
  assert.ok(!/byBrand\[brand\]\.tributos\s*\+=\s*_impNum\(imp\.tributos\)/.test(IMPORTS), 'el KPI ya no suma a mano a ciegas');
  assert.ok(!/dangerouslySetInnerHTML/.test(IMPORTS));
});

// ---------------------------------------------------------------------------
// A1: el contexto del informe ejecutivo de la IA tambien usa el calculo
// ---------------------------------------------------------------------------
test('el contexto que se le manda a la IA cita el tributo CALCULADO, no la cifra muerta de a mano', () => {
  const i = imp({ tributos: '999', limiteAduana: '2026-12-28' });
  const conF = win._despLineaIA(i, clients, fondos(), AHORA);
  assert.ok(conF.includes('Tributos Bs:12500'), 'falta el calculo: ' + conF);
  assert.ok(!conF.includes('999'), 'sigue citando lo escrito a mano: ' + conF);
  assert.ok(conF.includes('calculado'), 'no dice que el numero es calculado: ' + conF);
  // sin fondo publicado manda lo escrito a mano, tal cual
  const sinF = win._despLineaIA(i, clients, sinFondos(), AHORA);
  assert.ok(sinF.includes('Tributos Bs:999'), sinF);
  assert.ok(!sinF.includes('calculado'), sinF);
  // sin ninguno de los dos no se inventa una linea de monto
  assert.ok(!/Tributos/.test(win._despLineaIA(imp({ tributos: '' }), clients, sinFondos(), AHORA)));
  // el resto del contexto sigue estando (es lo que la IA ya usaba)
  for (const t of ['Boss', 'FA26', 'EN_TRÁNSITO', '2026-11-20', 'ETA Arica:2026-12-20', 'LIMITE EN ADUANA:2026-12-28'])
    assert.ok(conF.includes(t), 'falta ' + t + ' en: ' + conF);
  // y no se cae con basura
  assert.equal(typeof win._despLineaIA(null, null, null, AHORA), 'string');
});

test('ImportsScreen arma el contexto de la IA con _despLineaIA y no con imp.tributos', () => {
  const src = corte('var ImportsScreen = function ImportsScreen(', '\n};\n');
  const ctx = src.slice(src.indexOf('DESPACHOS REGISTRADOS EN SISTEMA'), src.indexOf('var systemPrompt'));
  assert.ok(ctx.includes('_despLineaIA'), 'el contexto no pasa por la funcion pura');
  assert.ok(!ctx.includes('imp.tributos'), 'el contexto sigue leyendo imp.tributos a mano');
});

// ---------------------------------------------------------------------------
// A4: guardar el formulario no se come lo que llego mientras el modal estaba abierto
// ---------------------------------------------------------------------------
// Escenario medido: Pepe abre el modal en la Mac; el celular aplica «ETA Arica 15-12 ·
// MARITIMO»; el pull de 60 s la trae; Pepe guarda. Antes: `imports` del closure (la foto de
// cuando se abrio el modal) + `setData` que ignoraba `d` -> se pisaba la ETA y se caia el
// despacho creado en el celular en ese rato. Y era PERMANENTE: `_stampUpdatedAt` le pone
// updatedAt fresco, asi que el borrado local gana el merge.
const foto = () => imp({ etaArica: '', via: '', notes: 'nota vieja' });
// `d` es el estado de AHORA (el pull ya trajo lo del celular); `previo` es la foto del modal.
const guardar = (d, form, previo, idEdit) => win._despFormGuardar(d, form, previo, idEdit, 'imp_nuevo');

test('A4: guardar no pisa el campo que el celular aplico y la persona no toco', () => {
  const previo = foto();
  const delCel = Object.assign({}, previo, { etaArica: '2026-12-15', via: 'MARITIMO' });
  const d = { imports: [delCel], clients };
  // Pepe solo cambio las observaciones
  const form = Object.assign({}, previo, { notes: 'nota nueva' });
  const out = guardar(d, form, previo, 'imp_1');
  assert.equal(out.length, 1);
  assert.equal(out[0].notes, 'nota nueva', 'lo que la persona escribio SI se guarda');
  assert.equal(out[0].etaArica, '2026-12-15', 'se pisa la ETA que aplico el celular');
  assert.equal(out[0].via, 'MARITIMO', 'se pisa la via que aplico el celular');
});

test('A4: la lista sale de los datos de AHORA, no de la foto del modal', () => {
  const previo = foto();
  // el celular creo otro despacho mientras el modal estaba abierto
  const otro = imp({ id: 'imp_cel', operacion: 'AEREO', embarque: 'CMI900' });
  const d = { imports: [previo, otro], clients };
  const out = guardar(d, Object.assign({}, previo, { notes: 'x' }), previo, 'imp_1');
  assert.deepEqual(out.map((x) => x.id).sort(), ['imp_1', 'imp_cel'], 'se cayo el despacho del celular');
});

test('A4: lo que la persona SI cambio se escribe, incluido vaciar un campo', () => {
  const previo = imp({ etaArica: '2026-12-20', notes: 'algo' });
  const d = { imports: [Object.assign({}, previo)], clients };
  const out = guardar(d, Object.assign({}, previo, { etaArica: '2026-12-28', notes: '' }), previo, 'imp_1');
  assert.equal(out[0].etaArica, '2026-12-28');
  assert.equal(out[0].notes, '', 'vaciar un campo a proposito tiene que guardarse');
});

test('A4: un despacho nuevo se crea con su id y adelante de la lista', () => {
  const d = { imports: [imp({ id: 'imp_viejo' })], clients };
  const form = Object.assign({}, emptyFormDesp(), { clientId: 'cl_boss', season: 'PF27', embarque: 'imp-052-26', operacion: 'OP1' });
  const out = guardar(d, form, null, null);
  assert.equal(out.length, 2);
  assert.equal(out[0].id, 'imp_nuevo');
  assert.equal(out[0].season, 'PF27');
  assert.equal(out[0].embarque, 'IMP-52-26', 'el codigo se guarda en su forma canonica, sin los ceros de adelante');
  assert.equal(out[0].embarqueAuto, false, 'escrito por una persona');
  assert.equal(out[1].id, 'imp_viejo');
});

test('A4: embarque y operacion siguen la misma regla, y no se pisa el embarque inferido', () => {
  const previo = imp({ embarque: '', operacion: '', embarqueAuto: undefined });
  delete previo.embarqueAuto;
  const inferido = Object.assign({}, previo, { embarque: 'CMI187', embarqueAuto: true });
  const d = { imports: [inferido], clients };
  // la persona no toco el embarque: queda el inferido, con su marca
  const a = guardar(d, Object.assign({}, previo, { notes: 'x' }), previo, 'imp_1');
  assert.equal(a[0].embarque, 'CMI187');
  assert.equal(a[0].embarqueAuto, true, 'el embarque inferido no puede pasar a "fijado por una persona"');
  // la persona SI lo escribio: pasa a fijado por una persona
  const b = guardar(d, Object.assign({}, previo, { embarque: 'cmi 300' }), previo, 'imp_1');
  assert.equal(b[0].embarque, 'CMI300');
  assert.equal(b[0].embarqueAuto, false);
});

test('A4: no se cae con datos ausentes o de otro tipo', () => {
  assert.deepEqual(win._despFormGuardar(null, null, null, null, 'imp_n').map((x) => x.id), ['imp_n']);
  assert.deepEqual(win._despFormGuardar({ imports: 'x' }, {}, null, null, 'imp_n').map((x) => x.id), ['imp_n']);
  assert.deepEqual(win._despFormGuardar({ imports: [null, imp()] }, {}, null, null, 'imp_n').map((x) => x.id), ['imp_n', 'imp_1']);
});

test('A4: ImportsScreen guarda con _despFormGuardar dentro de setData, leyendo d.imports', () => {
  const src = corte('var ImportsScreen = function ImportsScreen(', '\n};\n');
  const sv = src.slice(src.indexOf('var saveImport = function'), src.indexOf('var deleteImport = function'));
  assert.ok(sv.includes('_despFormGuardar'), 'saveImport no usa la funcion pura');
  assert.ok(/setData\(function\(d\)/.test(sv), 'setData sigue ignorando `d`');
  assert.ok(sv.includes('d.imports'), 'saveImport no lee d.imports');
  assert.ok(!/\bimports\.map\(|\[imp\]\.concat\(imports\)/.test(sv), 'saveImport sigue usando la foto del closure');
});

// ---------------------------------------------------------------------------
// A5: el KPI por marca decia «Tributos» sobre un total con otros gastos, y lo repetia por marca
// ---------------------------------------------------------------------------
// Medido: CMI187 = Boss + Hugo, misma operacion, UN fondo de Bs 412.000 -> KPI Boss 412.000,
// KPI Hugo 412.000, y la suma de los dos CSV da 824.000 (real 412.000). Ademas el numero es
// `totalBs`, que incluye Bs 32.000 de otros gastos, bajo el rotulo «Tributos».
// NO se prorratea (inventaria un numero): es un arreglo de presentacion.
const F412 = () => fondos(fondo({ operacion: 'MARITIMO', aduanaBs: 380000, otrosBs: 32000, totalBs: 412000 }));
const compartido = () => [imp({ id: 'imp_b', clientId: 'cl_boss' }), imp({ id: 'imp_h', clientId: 'cl_hugo' })];

test('A5: el rotulo del KPI no dice «Tributos» sobre un total que trae otros gastos', () => {
  const P = win._despPantalla({ imports: compartido(), clients }, F412(), AHORA, {});
  const b = P.resumen.Boss;
  assert.equal(b.tributos, 412000, 'el numero sigue siendo el publicado: no se prorratea');
  assert.ok(b.tributosRotulo, 'no hay rotulo');
  assert.ok(!/^Tributos$/.test(b.tributosRotulo), 'el rotulo sigue diciendo solo «Tributos»: ' + b.tributosRotulo);
  // y el desglose se separa como ya hace la ficha
  assert.ok(/380\.000/.test(b.tributosDetalle) && /32\.000/.test(b.tributosDetalle),
    'falta el desglose aduana/otros: ' + b.tributosDetalle);
  // un fondo sin desglose no inventa ceros
  const sinDesg = win._despPantalla({ imports: compartido(), clients },
    fondos(fondo({ aduanaBs: null, otrosBs: null, totalBs: 412000 })), AHORA, {});
  assert.equal(sinDesg.resumen.Boss.tributosDetalle, '', 'sin partes publicadas no se inventa un desglose');
  // lo escrito a mano (sin fondo) sigue siendo tributos a secas
  const aMano = win._despPantalla({ imports: [imp({ id: 'a', clientId: 'cl_boss', operacion: '', tributos: '1.000' })], clients }, sinFondos(), AHORA, {});
  assert.match(aMano.resumen.Boss.tributosRotulo, /[Tt]ributos/);
});

test('A5: la operacion compartida se rotula para que nadie sume los dos KPI', () => {
  const P = win._despPantalla({ imports: compartido(), clients }, F412(), AHORA, {});
  for (const [marca, otra] of [['Boss', 'Hugo'], ['Hugo', 'Boss']]) {
    const n = P.resumen[marca].nota;
    assert.ok(n.includes('412.000'), marca + ': la nota no dice el monto: ' + n);
    assert.ok(n.includes('MARITIMO'), marca + ': la nota no nombra la operacion: ' + n);
    assert.ok(n.includes(otra), marca + ': la nota no nombra la otra marca: ' + n);
    assert.ok(/no sumar entre marcas/.test(n), marca + ': no dice que no se sume: ' + n);
  }
  // sin compartir, nada de eso aparece
  const sola = win._despPantalla({ imports: [imp({ id: 'imp_b', clientId: 'cl_boss' })], clients }, F412(), AHORA, {});
  assert.ok(!/no sumar entre marcas/.test(sola.resumen.Boss.nota), sola.resumen.Boss.nota);
});

test('A5: la pestana Resumen pinta el rotulo, el desglose y el aviso de no sumar', () => {
  const t = textos(renderImports({ data: { imports: compartido(), clients, despachoHechos: [] }, fondosEstado: F412(), tab: 'resumen' }).arbol);
  const junto = t.join('\n');
  assert.ok(junto.includes('Bs 412.000'), junto);
  assert.ok(/no sumar entre marcas/.test(junto), 'la pantalla no avisa que no se suma: ' + junto);
  assert.ok(/380\.000/.test(junto) && /32\.000/.test(junto), 'la pantalla no muestra aduana y otros por separado: ' + junto);
  assert.ok(!t.includes('Tributos'), 'sigue el rotulo «Tributos» sobre el total con otros gastos');
});

// ---------------------------------------------------------------------------
// A9: un null en la lista tiraba la pantalla entera (la app queda en blanco)
// ---------------------------------------------------------------------------
// `_despPantalla` es la puerta de entrada y hacia `imp.clientId` / `x.id` sin guarda, en el
// cuerpo del render y sin try/catch, y en la app NO hay ningun ErrorBoundary. No se encontro
// un camino alcanzable (el merge filtra `i && i.id`), pero el resto del modulo SI filtra nulos:
// esta era la unica puerta sin guarda. Medido el 9-dic-2026.
test('A9: la pantalla no se cae con nulos ni con listas que no son listas', () => {
  const bueno = imp({ id: 'imp_b', clientId: 'cl_boss' });
  const casos = [
    ['null en imports', { imports: [null, bueno], clients }],
    ['undefined en imports', { imports: [bueno, undefined], clients }],
    ['un string en imports', { imports: ['x', bueno], clients }],
    ['null en clients', { imports: [bueno], clients: [null].concat(clients) }],
    ['imports no es lista', { imports: 'x', clients }],
    ['clients no es lista', { imports: [bueno], clients: {} }],
    ['sin nada', {}],
    ['data null', null],
  ];
  for (const [que, d] of casos) {
    const P = win._despPantalla(d, fondos(), AHORA, {});   // sin try/catch: si tira, la prueba cae
    assert.ok(P && Array.isArray(P.lista), que + ': no devolvio una pantalla usable');
  }
  // y con los nulos filtrados el despacho bueno sigue estando
  const P = win._despPantalla({ imports: [null, bueno, 'x'], clients: [null].concat(clients) }, fondos(), AHORA, {});
  assert.deepEqual(P.lista.map((x) => x.imp.id), ['imp_b']);
  assert.deepEqual(Object.keys(P.resumen), ['Boss'], 'el nulo se colo como una marca fantasma en el resumen');
});

// ---------------------------------------------------------------------------
// A10: IMP-52-26 y IMP-052-26 eran dos embarques distintos
// ---------------------------------------------------------------------------
// Efecto medido: la bitacora se PARTE en dos y la ficha muestra la mitad de las citas sin
// decir que falta la otra mitad.
test('A10: _despCanon normaliza los ceros de adelante', () => {
  const c = win._despCanon;
  assert.equal(c('IMP-052-26'), c('IMP-52-26'));
  assert.equal(c('imp 0052 26'), c('IMP-52-26'));
  assert.equal(c('IMP-052-26'), 'IMP-52-26', 'el canonico se guarda sin los ceros de adelante');
  assert.equal(c('IMP-000052-26'), 'IMP-52-26');
  // lo que no es un cero de adelante no se toca
  assert.equal(c('IMP-520-26'), 'IMP-520-26');
  assert.equal(c('IMP-105-26'), 'IMP-105-26');
  // un numero larguisimo no pierde digitos (nada de pasarlo por Number)
  assert.equal(c('IMP-0' + '9'.repeat(25) + '-26'), 'IMP-' + '9'.repeat(25) + '-26');
  // los otros formatos siguen igual
  assert.equal(c('cmi 187'), 'CMI187');
  assert.equal(c('basura'), null);
});

test('A10: dos escrituras del mismo embarque cruzan al mismo despacho', () => {
  const data = {
    imports: [imp({ id: 'imp_1', embarque: 'IMP-052-26' })],
    clients,
    despachoHechos: [hecho('h1', 'ETA Arica 15-12', '2026-12-01', 'IMP-52-26'), hecho('h2', 'Zarpe', '2026-11-20', 'IMP-052-26')],
  };
  const P = win._despPantalla(data, sinFondos(), AHORA, {});
  assert.equal(win._despClaveEmb(P.lista[0].imp.embarque), win._despClaveEmb('IMP-52-26'), 'la clave de cruce sigue partida en dos');
  const t = todo(pintar(ficha(data.imports[0], data)));
  assert.ok(t.includes('ETA Arica 15-12'), 'falta la cita escrita con IMP-52-26: ' + t);
  assert.ok(t.includes('Zarpe'), 'falta la cita escrita con IMP-052-26: ' + t);
});

// ---------------------------------------------------------------------------
// A11: un fondo publicado que no cruza con ningun despacho no aparecia EN NINGUNA PANTALLA
// ---------------------------------------------------------------------------
// El cruce despacho<->fondo es una cadena de texto libre (`operacion`). Si el nombre publicado
// no calza con ningun despacho, la ficha dice «No hay fondos publicados para la operación X» y
// el fondo no se ve en ningun lado: un error de tipeo hace desaparecer Bs 412.000 de la
// planificacion de caja, sin ningun aviso.
const impOp = (op, o) => imp(Object.assign({ operacion: op }, o || {}));

test('A11: _despFondosHuerfanos lista los fondos que no cruzan con ningun despacho', () => {
  const F = fondos(fondo({ operacion: 'MARITIMO', totalBs: 412000 }), fondo({ operacion: 'CMI999', totalBs: 95000 }));
  const h = win._despFondosHuerfanos([impOp('MARITIMO')], F, AHORA);
  assert.deepEqual(h.map((x) => x.operacion), ['CMI999'], 'no encuentra el fondo huerfano');
  assert.equal(h[0].bs, 95000);
  assert.ok(h[0].texto.includes('95.000'), h[0].texto);
  assert.ok(h[0].vista && typeof h[0].vista.supuesto === 'boolean', 'falta la vista del fondo (nivel, antiguedad)');
  // el cruce es el MISMO que usa el resto del modulo: espacios y mayusculas no importan
  assert.deepEqual(win._despFondosHuerfanos([impOp('  maritimo  ')], F, AHORA).map((x) => x.operacion), ['CMI999']);
  // todos cruzados -> nada que avisar
  assert.deepEqual(win._despFondosHuerfanos([impOp('MARITIMO'), impOp('CMI999')], F, AHORA), []);
  // ningun despacho -> los dos son huerfanos
  assert.deepEqual(win._despFondosHuerfanos([], F, AHORA).map((x) => x.operacion), ['MARITIMO', 'CMI999']);
  // un fondo sin nombre de operacion no se puede cruzar con nada y no se inventa
  assert.deepEqual(win._despFondosHuerfanos([], fondos(fondo({ operacion: '' })), AHORA), []);
  // basura
  for (const [i2, f2] of [[null, null], ['x', 'x'], [[null], { operaciones: [null, 'x'] }], [[null], { estado: 'error' }]])
    assert.deepEqual(win._despFondosHuerfanos(i2, f2, AHORA), []);
  // nulos en la lista de despachos no tiran nada ni cuentan como cruce
  assert.deepEqual(win._despFondosHuerfanos([null, impOp('MARITIMO')], F, AHORA).map((x) => x.operacion), ['CMI999']);
});

test('A11: la pantalla de Despachos muestra la seccion «Fondos sin despacho»', () => {
  const F = fondos(fondo({ operacion: 'CMI999', totalBs: 95000 }));
  const d = { imports: [impOp('MARITIMO', { id: 'imp_b', clientId: 'cl_boss' })], clients, despachoHechos: [] };
  const t = textos(renderImports({ data: d, fondosEstado: F }).arbol).join('\n');
  assert.match(t, /[Ff]ondos sin despacho/, 'la seccion no aparece: ' + t);
  assert.ok(t.includes('CMI999'), 'no dice de que operacion es: ' + t);
  assert.ok(t.includes('95.000'), 'no dice cuanto es: ' + t);
  // con todo cruzado la seccion no se dibuja (no se ocupa la pantalla sin motivo)
  const cruzado = { imports: [impOp('CMI999', { id: 'imp_b', clientId: 'cl_boss' })], clients, despachoHechos: [] };
  assert.ok(!/[Ff]ondos sin despacho/.test(textos(renderImports({ data: cruzado, fondosEstado: F }).arbol).join('\n')));
});

test('A11: el nombre del fondo se pinta como texto, nunca como HTML', () => {
  const F = fondos(fondo({ operacion: '<img src=x onerror=alert(1)>', totalBs: 1000 }));
  const d = { imports: [], clients, despachoHechos: [] };
  const arbol = renderImports({ data: d, fondosEstado: F }).arbol;
  assert.ok(textos(arbol).join('\n').includes('<img src=x onerror=alert(1)>'), 'el nombre no se ve');
  for (const n of nodos(arbol)) {
    assert.equal(n.props.dangerouslySetInnerHTML, undefined, 'un nodo usa HTML crudo');
    assert.equal(n.props.innerHTML, undefined, 'un nodo usa innerHTML');
  }
});
