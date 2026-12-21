// La tarjeta de confirmacion de Despachos (Home). Es el unico lugar donde una persona
// ve lo que propusieron los correos y decide. Se prueba la logica pura REAL
// (_despItems/_despVista/_despGuardar/_despPatch, extraidas del HTML) y el componente
// REAL renderizado con un React de mentira que devuelve el arbol: asi se ve que sale
// como texto y que props lleva cada nodo. Nada de constantes copiadas: la consecuencia
// de autorizacion se compara contra la _impAutoriz REAL aplicada al import resultante.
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
const win = {};
for (const n of ['_despFecha', '_despHoyMs', '_despCanon', '_despHash', '_despHechoId', '_despRecortar', '_despRevisar', '_despValidar', '_despAplicar',
  '_lbpFetchReintento', '_despVieja', '_tpFiltrar', '_mktAplicar', '_tpPodarDecididas', '_despEscribe', '_despItemId', '_despMezclar', '_despItems', '_despAccion', '_despVista', '_despEtiqueta', '_despNombre', '_despGuardar', '_despPatch', '_despPuente', '_despNovedades']) {
  new Function('window', '_impAutoriz', '_impHoy', corte('window.' + n + ' = function', '\n};\n'))(win, _impAutoriz, _impHoy);
}
const BLOQUE = corte('var DespachosCorreo = function DespachosCorreo(props) {', '\n};\n');

const HOY = '2026-12-16';   // a proposito distinto del dia real: si la tarjeta usara el reloj, la consecuencia saldria distinta
const impBase = (o) => Object.assign({ id: 'imp_1', clientId: 'cl_boss', status: 'EN_TRÁNSITO', dateDispatch: '2026-11-20', via: 'MARITIMO',
  etaArica: '', etaAduana: '', etaStorage: '', limiteAduana: '', bultos: '', notes: '' }, o || {});
const datos = (o) => Object.assign({ imports: [impBase()], despachoHechos: [], _deletedIds: {}, clients: [{ id: 'cl_boss', businessName: 'Boss' }] }, o || {});
const hilo = (o) => Object.assign({ ref: 'CMI187', asunto: 'CMI187 llegada', con_codigo: true,
  hechos: [{ msgId: 'm1', fecha: '2026-12-01', texto: 'ETA Arica 20/12' }], campos: { etaArica: '2026-12-20' },
  vinculo: { importId: 'imp_1', porque: 'CMI187 = Hugo Boss, September 26' }, operacion: '' }, o || {});
const res = (...hs) => ({ hilos: hs });
const idDe = (h) => win._despItemId(h, HOY);

// ---- React de mentira: createElement devuelve el arbol; useState sale de una cola ----
function render(data, estados, extra) {
  const cola = estados.slice();
  const stub = { createElement: (type, props, ...kids) => ({ type, props: props || {}, kids: kids.flat(Infinity) }) };
  const useState = (ini) => { const v = cola.length ? cola.shift() : ini; return [v === undefined ? ini : v, () => {}]; };
  const Comp = new Function('React', 'useState', 'useEffect', 'useMemo', 'window', 'localStorage', 'fetch', '_impHoy', BLOQUE + '\nreturn DespachosCorreo;')(
    stub, useState, () => {}, (f) => f(), win, { getItem: () => '' }, () => {}, _impHoy);
  return Comp(Object.assign({ data, setData: () => {}, hoy: HOY }, extra || {}));
}
const nodos = (n, out = []) => { if (n && typeof n === 'object') { out.push(n); (n.kids || []).forEach(k => nodos(k, out)); } return out; };
const textos = (n) => nodos(n).flatMap(x => (x.kids || []).filter(k => typeof k === 'string'));
const tarjeta = (data, h, extra) => render(data, ['', win._despItems(res(...[].concat(h)), data, HOY), '', null], extra);

// ---------- 1. la consecuencia de autorizacion ----------
test('la tarjeta muestra la consecuencia calculada por _impAutoriz sobre el import RESULTANTE', () => {
  const d = datos();
  const resultante = impBase({ etaArica: '2026-12-20' });          // el import tal como queda si se aplica
  const antes = _impAutoriz(impBase(), HOY).texto;
  const esperado = _impAutoriz(resultante, HOY).texto;
  assert.notEqual(esperado, antes, 'el caso no discrimina: la ETA no cambia el texto');
  const t = textos(tarjeta(d, hilo()));
  assert.ok(t.includes('🛂 ' + esperado), 'falta la consecuencia: ' + JSON.stringify(t.filter(x => x.includes('🛂'))));
  assert.ok(!t.includes('🛂 ' + antes), 'muestra la consecuencia del import SIN aplicar');
  // y la logica pura dice lo mismo
  const v = win._despVista(win._despItems(res(hilo()), d, HOY)[0], d, HOY);
  assert.equal(v.consecuencia, esperado);
});

test('la consecuencia sigue al import resultante cuando cambia la via o la fecha de despacho', () => {
  const d = datos({ imports: [impBase({ via: 'AEREO', dateDispatch: '2026-12-20' })] });
  const h = hilo({ campos: { etaArica: '2026-12-25' } });
  const esperado = _impAutoriz(impBase({ via: 'AEREO', dateDispatch: '2026-12-20', etaArica: '2026-12-25' }), HOY).texto;
  assert.equal(win._despVista(win._despItems(res(h), d, HOY)[0], d, HOY).consecuencia, esperado);
});

// ---------- 2. lo ya aplicado ----------
test('lo ya aplicado entra destildado y marcado; lo nuevo, tildado', () => {
  const d = datos({ imports: [impBase({ etaArica: '2026-12-20', embarque: 'CMI187', embarqueAuto: true }), impBase({ id: 'imp_2' })] });
  const hYa = hilo({ hechos: [], campos: { etaArica: '2026-12-20' } });
  const hNuevo = hilo({ ref: 'CMI200', campos: { etaArica: '2026-12-22' }, vinculo: { importId: 'imp_2', porque: 'p' }, hechos: [] });
  const it = win._despItems(res(hYa, hNuevo), d, HOY);
  assert.equal(it[0].incluir, false, 'lo ya aplicado debe entrar destildado');
  assert.equal(it[1].incluir, true);
  const arbol = render(d, ['', it, '', null]);
  assert.ok(textos(arbol).includes('ya aplicado'), 'falta la marca de ya aplicado');
  assert.equal(textos(arbol).filter(x => x === 'ya aplicado').length, 1, 'solo el ya aplicado lleva la marca');
  const cajas = nodos(arbol).filter(n => n.type === 'input' && n.props.type === 'checkbox' && 'checked' in n.props && !n.props.onChange.toString().includes('forzar'));
  assert.deepEqual(cajas.map(c => c.props.checked), [false, true]);
});

test('sin hilos nuevos, la tarjeta no aparece', () => {
  const d = datos({ imports: [impBase({ etaArica: '2026-12-20', embarque: 'CMI187', embarqueAuto: true })] });
  assert.equal(render(d, ['', win._despItems(res(), d, HOY), '', null]), null, 'lista vacia');
  assert.equal(render(d, ['', null, '', null]), null, 'sin lote');
  assert.equal(tarjeta(d, hilo({ hechos: [] })), null, 'todo ya aplicado');
  assert.equal(render(d, ['cargando', null, '', null]), null, 'mientras carga');
  assert.equal(render(datos(), ['cargando', win._despItems(res(hilo()), datos(), HOY), '', null]), null, 'cargando no muestra propuestas viejas');
  assert.equal(render(datos(), []), null, 'recien montada, antes de leer');
  assert.notEqual(tarjeta(datos(), hilo()), null, 'control: con algo nuevo SI aparece');
  assert.deepEqual(win._despItems({ hilos: 'x' }, d, HOY), []);
  assert.deepEqual(win._despItems(null, d, HOY), []);
});

// ---------- 3. el porque ----------
test('el porque del vinculo se muestra', () => {
  const t = textos(tarjeta(datos(), hilo())).join('\n');
  assert.ok(t.includes('CMI187 = Hugo Boss, September 26'));
  assert.ok(t.includes('Despacho del 20/11/2026'), 'el despacho se nombra como lo nombra Pepe: fecha');
});

test('un hilo sin vinculo lo dice y no escribe campos, pero guarda sus citas', () => {
  const d = datos();
  const h = hilo({ vinculo: null });
  const it = win._despItems(res(h), d, HOY);
  assert.ok(textos(render(d, ['', it, '', null])).some(x => x.includes('Sin despacho vinculado')));
  assert.ok(!textos(render(d, ['', it, '', null])).some(x => x.includes('🛂')), 'sin despacho no hay consecuencia de autorizacion');
  const g = win._despGuardar(d, it, HOY);
  assert.equal(g.patch.imports[0].etaArica, '');
  assert.equal(g.patch.despachoHechos.length, 1);
});

// ---------- 4. citas como TEXTO ----------
const HOSTIL = '<img src=x onerror=alert(1)>';
test('las citas, el asunto y el porque hostiles salen como TEXTO: ningun nodo inyecta HTML', () => {
  const h = hilo({ asunto: HOSTIL + 'A', hechos: [{ msgId: 'm1', fecha: '2026-12-01', texto: HOSTIL }], vinculo: { importId: 'imp_1', porque: HOSTIL + 'P' } });
  const arbol = tarjeta(datos(), h);
  const todos = nodos(arbol);
  assert.ok(todos.length > 10);
  for (const n of todos) {
    assert.ok(!('dangerouslySetInnerHTML' in n.props), 'un nodo inyecta HTML');
    assert.ok(!('innerHTML' in n.props), 'un nodo fija innerHTML');
    assert.equal(typeof n.type, 'string', 'se usa un componente (RichContent?) donde va texto');
  }
  const t = textos(arbol);
  assert.ok(t.some(x => x.includes(HOSTIL) && x.includes('“')), 'la cita no sale como texto');
  assert.ok(t.some(x => x.includes(HOSTIL + 'A')), 'el asunto no sale como texto');
  assert.ok(t.some(x => x.includes(HOSTIL + 'P')), 'el porque no sale como texto');
  assert.ok(t.some(x => x.includes('onerror')));
});

test('el codigo de la tarjeta no usa ningun camino que inyecte HTML', () => {
  for (const mala of ['dangerouslySetInnerHTML', 'RichContent', 'innerHTML', 'insertAdjacentHTML', 'outerHTML', 'document.write', 'toISOString'])
    assert.ok(!BLOQUE.includes(mala), 'la tarjeta usa ' + mala);
  const helpers = corte('window._despItems = function', '\n};\n') + corte('window._despVista = function', '\n};\n') + corte('window._despGuardar = function', '\n};\n');
  for (const mala of ['innerHTML', 'toISOString', 'dangerouslySetInnerHTML']) assert.ok(!helpers.includes(mala), mala);
  assert.ok(BLOQUE.includes('React.createElement('));
});

// ---------- 5. el conflicto y el forzar ----------
const datosConflicto = () => datos({ imports: [impBase({ embarque: 'CMI100', embarqueAuto: true })] });

test('el conflicto muestra el aviso que nombra los DOS codigos y ofrece confirmar el vinculo', () => {
  const d = datosConflicto();
  // sin citas, lo unico que traia el hilo es lo bloqueado: no entra tildado
  assert.equal(win._despItems(res(hilo({ hechos: [] })), d, HOY)[0].incluir, false, 'un conflicto no entra tildado');
  const it = win._despItems(res(hilo()), d, HOY);
  const v = win._despVista(it[0], d, HOY);
  assert.equal(v.conflicto, true);
  assert.equal(v.puedeForzar, true);
  const avisos = textos(render(d, ['', it, '', null])).filter(x => x.startsWith('⚠ '));
  assert.equal(avisos.length, 1, JSON.stringify(avisos));
  assert.ok(avisos[0].includes('CMI100') && avisos[0].includes('CMI187'), 'el AVISO no nombra los dos codigos: ' + avisos[0]);
  assert.ok(avisos[0].includes('no se escribió nada'), 'no dice que no se aplico nada');
  const forzar = nodos(render(d, ['', it, '', null])).filter(n => n.type === 'input' && String(n.props.onChange).includes('forzar'));
  assert.equal(forzar.length, 1, 'falta el control para confirmar el vinculo');
  assert.equal(forzar[0].props.checked, false, 'forzar no puede nacer tildado');
  const etiqueta = nodos(render(d, ['', it, '', null])).filter(n => n.type === 'label')[0];
  assert.deepEqual(etiqueta.kids.filter(k => typeof k === 'string'), ['Confirmo que este despacho es el embarque CMI187 (fija el vínculo)']);
});

test('forzarEmbarque nace SOLO del acto explicito: nunca de un valor por defecto ni del servidor', () => {
  const d = datosConflicto();
  // un servidor (o un correo) que trae su propio forzarEmbarque, en el hilo o en el vinculo
  const h = hilo({ forzarEmbarque: true, forzar: true, vinculo: { importId: 'imp_1', porque: 'p', forzarEmbarque: true, forzar: true } });
  const it = win._despItems(res(h), d, HOY);
  assert.equal(it[0].forzar, false);
  assert.equal(win._despAccion(it[0]).forzarEmbarque, false);
  // tildar el item NO fuerza: el despacho queda con su vinculo y no se escribe nada en el
  it[0].incluir = true;
  const g = win._despGuardar(d, it, HOY);
  assert.equal(g.patch.imports[0].embarque, 'CMI100');
  assert.equal(g.patch.imports[0].etaArica, '');
  assert.ok(g.avisos.some(a => a.motivo.includes('CMI100') && a.motivo.includes('CMI187')));
  assert.ok(!g.aplicadas.some(a => a.campo));
  // el acto explicito: forzar = true
  it[0].forzar = true;
  const g2 = win._despGuardar(d, it, HOY);
  assert.equal(g2.patch.imports[0].embarque, 'CMI187');
  assert.equal(g2.patch.imports[0].embarqueAuto, false, 'queda como confirmado por una persona');
  assert.equal(g2.patch.imports[0].etaArica, '2026-12-20');
  // solo `=== true` cuenta: un truthy cualquiera no fuerza
  for (const raro of ['true', 1, {}, 'si']) {
    assert.equal(win._despAccion(Object.assign({}, it[0], { forzar: raro })).forzarEmbarque, false, JSON.stringify(raro));
  }
  // forzar sin incluir no escribe nada
  const sinIncluir = win._despGuardar(d, [Object.assign({}, it[0], { incluir: false })], HOY);
  assert.equal(sinIncluir.patch.imports[0].embarque, 'CMI100');
  assert.equal(sinIncluir.hayCambios, false);
});

test('el clic en el control de la tarjeta alterna forzar, y la vista previa lo refleja', () => {
  const d = datosConflicto();
  let items = win._despItems(res(hilo()), d, HOY);
  const arbol = render(d, ['', items, '', null]);
  const ctl = nodos(arbol).filter(n => n.type === 'input' && String(n.props.onChange).includes('forzar'))[0];
  assert.ok(/forzar\s*!==\s*true/.test(BLOQUE), 'el control debe alternar forzar con !== true');
  const vista = win._despVista(Object.assign({}, items[0], { forzar: true, incluir: true }), d, HOY);
  assert.ok(vista.aplicadas.some(a => a.campo === 'etaArica'), 'con forzar la vista previa debe mostrar lo que se escribe');
  assert.ok(ctl);
});

test('en el codigo, forzarEmbarque solo se arma desde item.forzar === true', () => {
  const src = corte('window._despAccion = function', '\n};\n');
  assert.ok(/forzarEmbarque:\s*it\.forzar\s*===\s*true/.test(src));
  assert.ok(!/forzarEmbarque:\s*true/.test(BLOQUE + src + corte('window._despItems = function', '\n};\n')));
});

test('confirmar un vinculo que ya coincidia (inferido) tambien es un cambio que se guarda', () => {
  const d = datos({ imports: [impBase({ embarque: 'CMI187', embarqueAuto: true, etaArica: '2026-12-20' })] });
  const it = win._despItems(res(hilo({ hechos: [], campos: {} })), d, HOY);
  assert.equal(it[0].incluir, false);
  it[0].incluir = true; it[0].forzar = true;
  const g = win._despGuardar(d, it, HOY);
  assert.ok(g.aplicadas.some(a => a.campo === 'embarqueAuto'));
  assert.equal(g.hayCambios, true);
  assert.equal(g.patch.imports[0].embarqueAuto, false);
});

// ---------- 6. guardar: lista Y lapidas, juntas ----------
const hechoN = (i, f) => ({ msgId: 'old' + i, fecha: f, texto: 'cita ' + i });
const dia = (n) => new Date(Date.UTC(2026, 9, 1 + n)).toISOString().slice(0, 10);
// 50 citas del mismo embarque (el tope): la nueva, mas vieja que todas, entra y se recorta en el mismo paso
const llena = () => {
  const d = datos();
  const r = win._despAplicar(d, [{ ref: 'CMI187', importId: 'imp_1', campos: {}, hechos: Array.from({ length: 50 }, (_, i) => hechoN(i, dia(i))) }], HOY);
  return Object.assign({}, d, { imports: r.imports, despachoHechos: r.despachoHechos, _deletedIds: r._deletedIds });
};

test('guardar escribe imports, despachoHechos Y _deletedIds juntos', () => {
  const d = datos();
  const it = win._despItems(res(hilo()), d, HOY);
  const g = win._despGuardar(d, it, HOY);
  assert.equal(g.hayCambios, true);
  assert.deepEqual(Object.keys(g.patch).sort(), ['_deletedIds', 'despachoHechos', 'imports']);
  const prev = Object.assign({}, d, { tasks: [{ id: 't' }], otro: 1 });
  const sig = win._despPatch(prev, g.patch);
  assert.equal(sig.imports[0].etaArica, '2026-12-20');
  assert.equal(sig.despachoHechos.length, 1);
  assert.deepEqual(sig._deletedIds, g.patch._deletedIds);
  assert.deepEqual(sig.tasks, [{ id: 't' }]);
  assert.equal(sig.otro, 1);
  assert.equal(prev.imports[0].etaArica, '', 'no muta lo que recibe');
});

test('un recorte de bitacora sin aplicadas SI es algo que guardar, y viaja con las lapidas', () => {
  const d = llena();
  assert.equal(d.despachoHechos.length, 50);
  const viejo = hilo({ campos: {}, hechos: [{ msgId: 'viejisimo', fecha: '2026-01-05', texto: 'cita muy vieja' }] });
  const it = win._despItems(res(viejo), d, HOY).map(x => Object.assign(x, { incluir: true }));
  const g = win._despGuardar(d, it, HOY);
  assert.equal(g.aplicadas.length, 0, 'la cita nueva entro y salio en el mismo paso');
  assert.ok(Object.keys(g.patch._deletedIds).length > Object.keys(d._deletedIds).length, 'el recorte deja una lapida nueva');
  assert.equal(g.hayCambios, true, 'hay lapidas nuevas que escribir');
  const sig = win._despPatch(d, g.patch);
  assert.deepEqual(sig._deletedIds, g.patch._deletedIds);
  // y sin recorte ni aplicadas no hay nada que guardar
  const nada = win._despGuardar(d, win._despItems(res(hilo({ campos: {}, hechos: [] })), d, HOY).map(x => Object.assign(x, { incluir: true })), HOY);
  assert.equal(nada.hayCambios, false);
  // con lapidas ya existentes y nada nuevo, tampoco
  const d3 = datos({ _deletedIds: { a: 111, b: 222 }, imports: [impBase({ embarque: 'CMI187', embarqueAuto: false })] });
  const n3 = win._despGuardar(d3, win._despItems(res(hilo({ campos: {}, hechos: [] })), d3, HOY).map(x => Object.assign(x, { incluir: true })), HOY);
  assert.equal(n3.hayCambios, false);
  assert.deepEqual(n3.patch._deletedIds, { a: 111, b: 222 });
});

test('guardar solo la lista dejaria volver el recorte: con las lapidas, no vuelve', () => {
  // la mezcla REAL de la app (_mergeCloudData), como en desp_bitacora.test.mjs
  const store = {};
  const pro = 'var localStorage = { getItem: function(k){ return k in store ? store[k] : null; } };\nvar window = win;\n';
  const src = corte('var _SYNC_LISTS = [', '];') + '\n' + corte('window._pruneTombstones = function', '\n  };\n') + corte('window._mergeTombstones = function', '\n  };\n') +
    corte('window._tombstonesCambiaron = function', '\n  };\n') + corte('window._lbpRecordDel = function', '\n  };\n') + '\n' + corte('function _mergeCloudData(local, cloud) {', '\n  }\n');
  const { _mergeCloudData } = new Function('store', 'win', pro + src + '\nreturn {_mergeCloudData: _mergeCloudData};')(store, Object.assign({}, win));
  let t = 5000;
  const mezclar = (local, cloud) => { t++; store.lbp_last_save = String(t + 1); return _mergeCloudData(local, Object.assign({}, cloud, { _cloudSaveTime: t })); };
  const celular = llena();                                   // el otro dispositivo aun tiene las 50
  const mac = llena();
  const viejo = hilo({ campos: {}, hechos: [{ msgId: 'viejisimo', fecha: '2026-01-05', texto: 'cita muy vieja' }] });
  // el celular SI tiene la cita vieja (llego antes de recortar alla)
  const celularConVieja = Object.assign({}, celular, { despachoHechos: celular.despachoHechos.concat([{ id: 'x', embarque: 'CMI187', msgId: 'viejisimo', fecha: '2026-01-05', texto: 'cita muy vieja' }]) });
  celularConVieja.despachoHechos[50].id = win._despHechoId('CMI187', 'viejisimo', 'cita muy vieja');
  const g = win._despGuardar(mac, win._despItems(res(viejo), mac, HOY).map(x => Object.assign(x, { incluir: true })), HOY);
  const completo = win._despPatch(mac, g.patch);
  const soloLista = Object.assign({}, mac, { imports: g.patch.imports, despachoHechos: g.patch.despachoHechos });   // el error que se previene
  const conLapidas = mezclar(completo, celularConVieja);
  const sinLapidas = mezclar(soloLista, celularConVieja);
  const idViejo = win._despHechoId('CMI187', 'viejisimo', 'cita muy vieja');
  assert.ok(!conLapidas.despachoHechos.some(h => h.id === idViejo), 'con lapidas el recorte NO vuelve');
  assert.ok(sinLapidas.despachoHechos.some(h => h.id === idViejo), 'control: sin lapidas el recorte vuelve (si no, la prueba no discrimina)');
});

test('el componente guarda con _despPatch sobre prev, y no solo la lista', () => {
  assert.ok(/setData\(function\(prev\)\{\s*return window\._despPatch\(prev,\s*window\._despGuardar\(prev,\s*calc\.pend,\s*hoy\)\.patch\);\s*\}\)/.test(BLOQUE));
  const parche = corte('window._despPatch = function', '\n};\n');
  for (const k of ['imports', 'despachoHechos', '_deletedIds']) assert.ok(parche.includes(k + ':patch.' + k), k);
});

// ---------- 7. autorizacion: el flujo no depende de ella ----------
test('el flujo no depende de autorizacion ni autorizacionFecha', () => {
  const src = BLOQUE + corte('window._despItems = function', '\n};\n') + corte('window._despAccion = function', '\n};\n') +
    corte('window._despVista = function', '\n};\n') + corte('window._despGuardar = function', '\n};\n');
  // Desde A2 (9-dic-2026) la tarjeta SI nombra la autorizacion previa en su texto: avisa
  // cuando aplicar un `estado` apaga ese aviso. Lo que el flujo no puede hacer es LEER ni
  // ESCRIBIR los campos `autorizacion` / `autorizacionFecha`, que es lo que esta prueba cuida.
  for (const re of [/\.autorizacion\b/, /\.autorizacionFecha\b/, /['"]autorizacion(Fecha)?['"]/])
    assert.ok(!re.test(src), 'la tarjeta toca el campo: ' + re);
  // sin esos campos en la respuesta, todo funciona y la consecuencia sale igual
  const d = datos();
  const it = win._despItems(res(hilo()), d, HOY);
  assert.ok(!('autorizacion' in it[0].campos) && !('autorizacionFecha' in it[0].campos));
  assert.ok(win._despVista(it[0], d, HOY).consecuencia.length > 0);
  // si un hilo trae esos campos, la compuerta los frena (aviso) y la tarjeta no se rompe
  const raro = win._despItems(res(hilo({ campos: { etaArica: '2026-12-20', autorizacion: 'APROBADA' } })), d, HOY);
  assert.ok(win._despGuardar(d, raro, HOY).patch.imports[0].etaArica === '2026-12-20');
});

// ---------- 8. el estado de la tarjeta ----------
test('resultado de guardar y error de lectura se muestran; el error no rompe el Home', () => {
  const d = datos();
  const g = win._despGuardar(datosConflicto(), win._despItems(res(hilo({ hechos: [] })), datosConflicto(), HOY).map(x => Object.assign(x, { incluir: true })), HOY);
  const t = textos(render(d, ['', null, '', g])).join('\n');
  assert.ok(t.includes('No se guardó nada') && t.includes('CMI100') && t.includes('CMI187'), t);
  const ok = win._despGuardar(d, win._despItems(res(hilo()), d, HOY), HOY);
  assert.ok(textos(render(d, ['', null, '', ok])).some(x => x.includes('Guardado: ' + ok.aplicadas.length + ' cambio')));
  assert.ok(textos(render(d, ['', null, 'Key no valida', null])).includes('Key no valida'));
});

test('se monta en el Home despues de la tarjeta de campanas/propuestas y sin JSX', () => {
  assert.ok(HTML.includes('React.createElement(DespachosCorreo, {data:data, setData:setData})'));
  assert.ok(HTML.indexOf('React.createElement(DespachosCorreo,') > HTML.indexOf('React.createElement(PropuestasMarketing,'));
  assert.ok(!/<\/?[A-Z][A-Za-z]*[ >]/.test(BLOQUE.replace(/'[^'\n]*'/g, "''")), 'parece JSX');
});

// ---------- 9. el componente por dentro: efectos, clics y lo que escribe ----------
// Monta con hooks de mentira que REGISTRAN: cada setter anota (indice del estado, valor) y los
// efectos se guardan para correrlos a mano.
function montar(data, estados, { url = 'https://w.test', key = 'k 1', respuesta, falla, hoy = HOY, ahora, almacen } = {}) {
  const cola = estados.slice(), sets = [], efectos = [], fetches = [], setDatas = [], vals = [], memo = [];
  let n = 0, mm = 0, vistas = 0;
  const stub = { createElement: (type, props, ...kids) => ({ type, props: props || {}, kids: kids.flat(Infinity) }) };
  const useState = (ini) => { const k = n++; if (!(k in vals)) { const v = cola.length ? cola.shift() : ini; vals[k] = v === undefined ? ini : v; } return [vals[k], (x) => sets.push([k, x])]; };
  const useMemo = (f, deps) => { const k = mm++; const m = memo[k]; if (m && m.deps.length === deps.length && m.deps.every((x, i) => x === deps[i])) return m.val; const val = f(); memo[k] = { deps, val }; return val; };
  // Sin espera entre reintentos: la tarjeta reintenta una vez cuando el pedido se corta
  // (ver _lbpFetchReintento) y en produccion aguarda 4 s. Aqui el camino es el mismo, sin dormir.
  const w = Object.assign(Object.create(win), { LBP_WORKER_URL: url, _despVista: (...a) => { vistas++; return win._despVista(...a); } });
  const fetchStub = (u) => { fetches.push(u); const r = typeof respuesta === 'function' ? respuesta(u) : respuesta; return (falla && (falla === true || falla(u))) ? Promise.reject(new Error('x')) : Promise.resolve({ json: () => Promise.resolve(r) }); };
  const alm = almacen || {};
  const ls = { getItem: (k) => (k === 'lbp_sync_key' ? key : (k in alm ? alm[k] : null)), setItem: (k, v) => { alm[k] = String(v); } };
  const Comp = new Function('React', 'useState', 'useEffect', 'useMemo', 'window', 'localStorage', 'fetch', '_impHoy', BLOQUE + '\nreturn DespachosCorreo;')(
    stub, useState, (f) => efectos.push(f), useMemo, w, ls, fetchStub, _impHoy);
  const m = { sets, efectos, fetches, setDatas, almacen: alm, vistas: () => vistas };
  m.rerender = (d2) => { n = 0; mm = 0; m.arbol = Comp({ data: d2, setData: (f) => setDatas.push(f), hoy, ahora }); return m.arbol; };
  m.rerender(data);
  return m;
}
const espera = async () => { for (let i = 0; i < 8; i++) await new Promise(r => setTimeout(r, 0)); };
// La tarjeta reintenta una vez cuando el pedido se corta (_lbpFetchReintento) y en
// produccion espera 4 s. El helper leyo `win` al cargarse, asi que la espera se fija aqui:
// mismo camino, sin dormir.
win._lbpEsperaReintento = 0;

test('al abrir, trae /despacho-updates con la clave codificada y sin refresh', async () => {
  const d = datos();
  const m = montar(d, ['cargando'], { respuesta: res(hilo()) });
  assert.equal(m.efectos.length, 1);
  m.efectos[0]();
  await espera();
  assert.deepEqual(m.fetches, ['https://w.test/despacho-updates?key=k%201']);
  const sets1 = m.sets.filter(x => x[0] === 1);
  assert.equal(sets1.length, 1);
  const items = sets1[0][1](null);          // el valor que queda en el estado al llegar la respuesta
  assert.equal(items.length, 1);
  assert.equal(items[0].ref, 'CMI187');
  assert.equal(items[0].importId, 'imp_1');
  assert.deepEqual(items[0].campos, { etaArica: '2026-12-20' });
  assert.equal(items[0].incluir, true);
  assert.equal(items[0].forzar, false);
  assert.deepEqual(m.sets.filter(x => x[0] === 0).map(x => x[1]), ['cargando', '']);
  assert.deepEqual(m.sets.filter(x => x[0] === 2).map(x => x[1]), [''], 'borra el error al empezar');
});

test('sin Worker URL o sin clave no pregunta a nadie y no deja la tarjeta cargando', async () => {
  for (const o of [{ url: '' }, { key: '' }]) {
    const m = montar(datos(), ['cargando'], Object.assign({ respuesta: res(hilo()) }, o));
    m.efectos[0]();
    await espera();
    assert.deepEqual(m.fetches, []);
    assert.deepEqual(m.sets, [[0, ''], [2, '']]);
  }
});

test('un error del servidor o de red se muestra y borra las propuestas', async () => {
  const casos = [[{ error: 'Key no valida', hilos: [] }, 'Key no valida'], [null, 'No pude leer los correos de despachos.']];
  for (const [respuesta, msg] of casos) {
    const m = montar(datos(), ['cargando'], { respuesta });
    m.efectos[0](); await espera();
    assert.deepEqual(m.sets.filter(x => x[0] === 1), [[1, null]]);
    assert.equal(m.sets.filter(x => x[0] === 2).pop()[1], msg);
    assert.equal(m.sets.filter(x => x[0] === 0).pop()[1], '');
  }
  // un `error` vacio es una respuesta sin error: sin hilos, no hay nada que mostrar ni que avisar
  const mv = montar(datos(), ['cargando'], { respuesta: { hilos: [], error: '' } });
  mv.efectos[0](); await espera();
  assert.deepEqual(mv.sets.filter(x => x[0] === 2), [[2, '']], 'solo el borrado inicial, ningun mensaje de error');
  assert.equal(typeof mv.sets.filter(x => x[0] === 1)[0][1], 'function', 'se actualiza la lista, no se borra');
  const m = montar(datos(), ['cargando'], { falla: true });
  m.efectos[0](); await espera();
  assert.deepEqual(m.sets.filter(x => x[0] === 1), [[1, null]]);
  assert.equal(m.sets.filter(x => x[0] === 2).pop()[1], 'Error de red al leer los correos de despachos.');
  assert.equal(m.sets.filter(x => x[0] === 0).pop()[1], '');
});

test('el tilde alterna SOLO su fila; forzar alterna SOLO su fila', () => {
  const d = datos({ imports: [impBase(), impBase({ id: 'imp_2', embarque: 'CMI100', embarqueAuto: true })] });
  const items = win._despItems(res(hilo(), hilo({ ref: 'CMI300', vinculo: { importId: 'imp_2', porque: 'p' } })), d, HOY);
  const m = montar(d, ['', items, '', null]);
  const cajas = nodos(m.arbol).filter(n => n.type === 'input' && n.props.type === 'checkbox');
  const tilde = cajas.filter(c => !String(c.props.onChange).includes('forzar'));
  const forz = cajas.filter(c => String(c.props.onChange).includes('forzar'));
  assert.equal(tilde.length, 2);
  assert.equal(forz.length, 1, 'solo la fila en conflicto ofrece confirmar el vinculo');
  m.sets.length = 0;
  tilde[1].props.onChange();
  const f = m.sets[0][1];
  const sig = f(items);
  assert.equal(sig[0].incluir, items[0].incluir);
  assert.equal(sig[1].incluir, !items[1].incluir);
  m.sets.length = 0;
  forz[0].props.onChange();
  const sig2 = m.sets[0][1](items);
  assert.equal(sig2[0].forzar, false);
  assert.equal(sig2[1].forzar, true);
  assert.equal(m.sets[0][1](sig2)[1].forzar, false, 'un segundo clic lo apaga');
});

test('Guardar escribe con _despPatch sobre prev y muestra el resultado', () => {
  const d = datos();
  const items = win._despItems(res(hilo()), d, HOY);
  const m = montar(d, ['', items, '', null]);
  const btn = nodos(m.arbol).filter(n => n.type === 'button' && /^(Guardar|Nada)/.test(n.kids[0]))[0];
  assert.equal(btn.props.disabled, false);
  assert.deepEqual(btn.kids, ['Guardar 1']);
  btn.props.onClick();
  assert.equal(m.setDatas.length, 1);
  const prev = Object.assign({}, d, { tasks: ['t'] });
  const sig = m.setDatas[0](prev);
  assert.equal(sig.imports[0].etaArica, '2026-12-20');
  assert.equal(sig.imports[0].embarque, 'CMI187');
  assert.equal(sig.despachoHechos.length, 1);
  assert.equal(sig.despachoHechos[0].texto, 'ETA Arica 20/12');
  assert.deepEqual(sig._deletedIds, {});
  assert.deepEqual(sig.tasks, ['t']);
  const res3 = m.sets.filter(x => x[0] === 3);
  assert.equal(res3.length, 1);
  assert.equal(res3[0][1].hayCambios, true);
  assert.ok(res3[0][1].aplicadas.some(a => a.campo === 'etaArica' && a.a === '2026-12-20'));
  assert.ok(res3[0][1].aplicadas.some(a => a.hecho === 'm1'));
});

test('Guardar queda deshabilitado sin nada tildado, y sin tilde no se escribe nada', () => {
  const d = datos();
  const items = win._despItems(res(hilo()), d, HOY).map(x => Object.assign(x, { incluir: false }));
  const m = montar(d, ['', items, '', null]);
  const btn = nodos(m.arbol).filter(n => n.type === 'button' && /^(Guardar|Nada)/.test(n.kids[0]))[0];
  assert.equal(btn.props.disabled, true);
  assert.deepEqual(btn.kids, ['Nada marcado']);
  assert.equal(win._despGuardar(d, items, HOY).hayCambios, false);
  assert.deepEqual(win._despGuardar(d, items, HOY).patch.imports, d.imports);
});

test('Cerrar vuelve a la tarjeta sin resultado', () => {
  const g = win._despGuardar(datos(), [], HOY);
  const m = montar(datos(), ['', null, '', g]);
  const btn = nodos(m.arbol).filter(n => n.type === 'button')[0];
  btn.props.onClick();
  assert.deepEqual(m.sets, [[3, null]]);
});

test('la fila manda con el despacho de Pepe; el codigo del agente y el asunto quedan de referencia', () => {
  const d = datos();
  const t = textos(tarjeta(d, hilo({ asunto: 'ASUNTO-UNICO' }))).join('\n');
  assert.ok(t.includes('Boss'), t);
  assert.ok(t.includes('Correo CMI187 \u00b7 ASUNTO-UNICO'), 'el codigo y el asunto van juntos, de referencia: ' + t);
  assert.ok(t.includes('etaArica: 2026-12-20'));
  assert.ok(t.includes('2026-12-01'), 'falta la fecha de la cita');
  assert.ok(t.includes('Despacho del 20/11/2026'), 'el despacho se nombra como lo nombra Pepe: fecha');
  // sin la tienda en la lista de clientes no se inventa un nombre: el titulo cae a la fecha del despacho
  const sinCli = textos(tarjeta(Object.assign(datos(), { clients: [] }), hilo()));
  assert.ok(sinCli.join('\n').includes('Correo CMI187'));
  // el porque cita "Hugo Boss", asi que se mira el TITULO, no todo el texto
  assert.ok(!sinCli.some(x => x === 'Boss' || x.indexOf('Boss \u00b7') === 0), 'sin tienda no se inventa el nombre: ' + JSON.stringify(sinCli));
  assert.ok(sinCli.includes('Despacho 20/11/2026'), 'sin tienda, el titulo es la fecha: ' + JSON.stringify(sinCli));
  assert.ok(textos(tarjeta(datos({ imports: [impBase({ dateDispatch: '' })] }), hilo()))
    .includes('Por qu\u00e9 es este despacho: CMI187 = Hugo Boss, September 26'));
  assert.ok(textos(tarjeta(Object.assign(datos(), { clients: undefined }), hilo())).join('\n').includes('CMI187'));
  assert.ok(textos(tarjeta(Object.assign(datos(), { clients: [{ id: 'cl_boss', name: 'Pepe' }] }), hilo())).join('\n').includes('Pepe'));
});

test('_despItems descarta lo que no es un hilo y no se cae con vinculos raros', () => {
  const d = datos();
  const basura = [null, 5, 'x', [], {}, { ref: '' }, { ref: 7 }, hilo({ vinculo: 'x' }), hilo({ vinculo: [1] }), hilo({ vinculo: { importId: 5, porque: 5 } }), hilo({ hechos: 'x', operacion: 5 })];
  const it = win._despItems(res(...basura), d, HOY);
  assert.equal(it.length, 4);
  assert.equal(it[0].importId, null);
  assert.equal(it[0].porque, '');
  assert.equal(it[2].importId, null);
  assert.equal(it[2].porque, '');
  assert.deepEqual(it[3].hechos, []);
  assert.equal(it[3].operacion, '');
});

test('la operacion propuesta se escribe con el vinculo la primera vez', () => {
  const d = datos();
  const it = win._despItems(res(hilo({ operacion: '17-sep (F-123)' })), d, HOY);
  assert.equal(it[0].operacion, '17-sep (F-123)');
  assert.equal(win._despGuardar(d, it, HOY).patch.imports[0].operacion, '17-sep (F-123)');
  assert.equal(win._despGuardar(d, win._despItems(res(hilo()), d, HOY), HOY).patch.imports[0].operacion || '', '');
});

test('sin despacho vinculado la vista no inventa un import ni una consecuencia', () => {
  const d = datos();
  const it = win._despItems(res(hilo({ vinculo: null })), d, HOY)[0];
  const v = win._despVista(it, d, HOY);
  assert.equal(v.imp, null);
  assert.equal(v.consecuencia, '');
  assert.equal(v.nivel, '');
  const con = win._despVista(win._despItems(res(hilo()), d, HOY)[0], d, HOY);
  assert.equal(con.imp.id, 'imp_1');
  assert.equal(con.nivel, _impAutoriz(impBase({ etaArica: '2026-12-20' }), HOY).nivel);
  // otro despacho con el mismo ref no se confunde con el vinculado
  const d2 = datos({ imports: [impBase({ id: 'otro', etaArica: '2026-01-01' }), impBase()] });
  assert.equal(win._despVista(win._despItems(res(hilo()), d2, HOY)[0], d2, HOY).imp.id, 'imp_1');
});

test('la conflicto solo se declara cuando forzar cambiaria algo y hay un aviso que bloquea', () => {
  // despacho cerrado: forzar no ayuda y no se ofrece
  const cerrado = datos({ imports: [impBase({ status: 'RECIBIDO' })] });
  const v = win._despVista(win._despItems(res(hilo()), cerrado, HOY)[0], cerrado, HOY);
  assert.equal(v.puedeForzar, false);
  assert.equal(v.conflicto, false);
  assert.ok(v.avisos.length > 0);
  // sin conflicto y vinculo ya fijado por una persona: nada que confirmar
  const fijo = datos({ imports: [impBase({ embarque: 'CMI187', embarqueAuto: false })] });
  assert.equal(win._despVista(win._despItems(res(hilo()), fijo, HOY)[0], fijo, HOY).puedeForzar, false);
  // vinculo inferido que coincide: se ofrece confirmar, pero no es un conflicto
  const auto = datos({ imports: [impBase({ embarque: 'CMI187', embarqueAuto: true })] });
  const va = win._despVista(win._despItems(res(hilo()), auto, HOY)[0], auto, HOY);
  assert.equal(va.puedeForzar, true);
  assert.equal(va.conflicto, false);
});

test('el resultado cuenta en singular y plural, y el nombre de la tienda cae al segundo campo o a nada', () => {
  const d = datos();
  const dv = datos({ imports: [impBase({ embarque: 'CMI187', embarqueAuto: false })] });
  const uno = win._despGuardar(dv, win._despItems(res(hilo({ campos: {} })), dv, HOY), HOY);
  assert.equal(uno.aplicadas.length, 1);
  assert.ok(textos(render(d, ['', null, '', uno])).includes('✅ Guardado: 1 cambio'));
  const dos = win._despGuardar(d, win._despItems(res(hilo()), d, HOY), HOY);
  assert.ok(dos.aplicadas.length > 1);
  assert.ok(textos(render(d, ['', null, '', dos])).includes('✅ Guardado: ' + dos.aplicadas.length + ' cambios'));
  const sinNombre = textos(tarjeta(Object.assign(datos(), { clients: [{ id: 'cl_boss' }] }), hilo()));
  assert.ok(sinNombre.some(x => x.includes('Correo CMI187')), JSON.stringify(sinNombre));
  // sin nombre de tienda tampoco se inventa uno: el titulo cae a la fecha del despacho
  assert.ok(sinNombre.includes('Despacho 20/11/2026'), 'sin nombre de tienda, el titulo es la fecha: ' + JSON.stringify(sinNombre));
  const sinEvid = textos(tarjeta(datos(), hilo({ vinculo: { importId: 'imp_1', porque: '' } }))).join('\n');
  assert.ok(sinEvid.includes(': sin evidencia'));
  const sinFecha = datos({ imports: [impBase({ dateDispatch: '' })] });
  assert.ok(!textos(tarjeta(sinFecha, hilo())).join('\n').includes('Despacho del'), 'sin fecha no se escribe una fecha vacia');
});

test('una cita sin fecha se muestra sin el guion de fecha', () => {
  const d = datos();
  const it = win._despItems(res(hilo()), d, HOY);
  it[0].hechos = [{ texto: 'sin fecha' }];
  const t = textos(render(d, ['', it, '', null]));
  assert.ok(t.includes('“sin fecha”'), JSON.stringify(t));
});

// =========================== RONDA 1 DE ARREGLOS ===========================
const botones = (arbol, txt) => nodos(arbol).filter(n => n.type === 'button' && n.kids.includes(txt));
const dec = (id, decision, ts) => ({ id, decision, ts: ts || Date.now() });

// ---------- A. el descarte ----------
test('despDecididos viaja en _SYNC_LISTS, y la mezcla real une las decisiones de los dos lados', () => {
  const m = HTML.match(/var _SYNC_LISTS = \[([\s\S]*?)\];/);
  assert.ok(m && /'despDecididos'/.test(m[1]), "falta 'despDecididos' en _SYNC_LISTS");
  const store = {};
  const pro = 'var localStorage = { getItem: function(k){ return k in store ? store[k] : null; } };\nvar window = win;\n';
  const src = corte('var _SYNC_LISTS = [', '];') + '\n' + corte('window._pruneTombstones = function', '\n  };\n') + corte('window._mergeTombstones = function', '\n  };\n') +
    corte('window._tombstonesCambiaron = function', '\n  };\n') + corte('window._lbpRecordDel = function', '\n  };\n') + '\n' + corte('function _mergeCloudData(local, cloud) {', '\n  }\n');
  const { _mergeCloudData } = new Function('store', 'win', pro + src + '\nreturn {_mergeCloudData: _mergeCloudData};')(store, Object.assign({}, win));
  store.lbp_last_save = '9000';
  const a = { despDecididos: [dec('A|x', 'no')] }, b = { despDecididos: [dec('B|y', 'no')], _cloudSaveTime: 8000 };
  const mez = _mergeCloudData(a, b);
  assert.deepEqual(mez.despDecididos.map(x => x.id).sort(), ['A|x', 'B|y']);
});

test('el id de un item es de CONTENIDO: lo que se escribe (ref, campos, importId, operacion); con campos las citas NO cuentan', () => {
  const base = idDe(hilo());
  assert.ok(base.startsWith('CMI187|'), base);
  assert.equal(idDe(hilo()), base, 'determinista');
  assert.equal(idDe(hilo({ asunto: 'otro asunto' })), base, 'el asunto no se escribe en ningun lado');
  assert.notEqual(idDe(hilo({ operacion: 'otra' })), base, 'la operacion SI se graba en el despacho');
  assert.notEqual(idDe(hilo({ campos: { etaArica: '2026-12-21' } })), base, 'otra fecha');
  assert.notEqual(idDe(hilo({ campos: { etaArica: '2026-12-20', bultos: '4' } })), base, 'otro campo');
  assert.equal(idDe(hilo({ hechos: [{ msgId: 'm1', fecha: '2026-12-01', texto: 'otra frase' }] })), base, 'otra redaccion de la cita: mismo id');
  assert.equal(idDe(hilo({ hechos: [{ msgId: 'm2', fecha: '2026-12-01', texto: 'ETA Arica 20/12' }] })), base, 'otro tramo de otro correo: mismo id');
  assert.equal(idDe(hilo({ hechos: [] })), base, 'sin citas: mismo id');
  assert.equal(idDe(hilo({ hechos: [{ msgId: 'a', texto: 'uno' }, { msgId: 'b', texto: 'dos' }, null] })), base, 'mas citas: mismo id');
  assert.notEqual(idDe(hilo({ ref: 'CMI188' })), base);
  assert.equal(idDe(hilo({ campos: { bultos: '4', etaArica: '2026-12-20' } })), idDe(hilo({ campos: { etaArica: '2026-12-20', bultos: '4' } })), 'ni el de los campos');
  for (const raro of [{ hechos: [null, 5, 'x', [], {}] }, { campos: null }, { campos: 'x' }, { hechos: 'x' }, { ref: undefined }])
    assert.equal(typeof idDe(Object.assign(hilo(), raro)), 'string');
});

test('las dos direcciones del id: solo-citas NO lo cambia; un campo o el importId SI', () => {
  const base = idDe(hilo());
  const citas = [{ msgId: 'z9', fecha: '2026-12-03', texto: 'Llegamos a Arica pasado manana' }];
  assert.equal(idDe(hilo({ hechos: citas })), base);
  assert.notEqual(idDe(hilo({ campos: { etaArica: '2026-12-21' } })), base);
  assert.notEqual(idDe(hilo({ campos: { etaArica: '2026-12-20', bultos: '4' } })), base);
  assert.notEqual(idDe(hilo({ vinculo: { importId: 'imp_2', porque: 'p' } })), base);
  // y por _despItems (la unica ruta que arma el id): otra redaccion de las citas no resucita lo descartado
  const d0 = datos();
  const d = datos({ despDecididos: [dec(win._despItems(res(hilo()), d0, HOY)[0].id, 'no')] });
  const conOtrasCitas = win._despItems(res(hilo({ hechos: citas })), d, HOY);
  assert.equal(win._tpFiltrar(conOtrasCitas, d.despDecididos).length, 0, 'sigue descartada');
});

test('id: sin campos, las citas SON lo que se escribe y entran al id; el cruce con/sin campos nunca comparte id', () => {
  const sin = (hechos, o) => hilo(Object.assign({ campos: {}, hechos }, o || {}));
  const c1 = [{ msgId: 'm1', fecha: '2026-12-01', texto: 'ETA Arica 20/12' }];
  const c2 = [{ msgId: 'm2', fecha: '2026-12-02', texto: 'Se enviaron 12 bultos' }];
  const base = idDe(sin(c1));
  assert.equal(idDe(sin(c1)), base, 'determinista');
  assert.notEqual(idDe(sin(c2)), base, 'otra cita');
  assert.notEqual(idDe(sin(c1.concat(c2))), base, 'una cita de mas');
  assert.notEqual(idDe(sin([])), base, 'sin citas');
  assert.equal(idDe(sin(c1.concat(c2))), idDe(sin(c2.concat(c1))), 'el orden no cuenta');
  assert.equal(idDe(sin(c1, { asunto: 'otro' })), base, 'el asunto sigue sin contar');
  assert.notEqual(idDe(sin(c1, { operacion: 'x' })), base, 'la operacion si');
  assert.notEqual(idDe(sin(c1, { vinculo: { importId: 'imp_2' } })), base, 'el importId si');
  // cruce: con campos y sin campos para el mismo ref, mismas citas, nunca el mismo id
  assert.notEqual(idDe(hilo({ hechos: c1 })), base);
  assert.notEqual(idDe(hilo({ campos: { etaArica: '2026-12-20' }, hechos: c1 })), idDe(sin(c1)));
  // por _despItems: descartar una cita sin campos NO silencia una cita nueva y distinta
  const d0 = datos();
  const d = datos({ despDecididos: [dec(win._despItems(res(sin(c1)), d0, HOY)[0].id, 'no')] });
  assert.equal(win._tpFiltrar(win._despItems(res(sin(c2)), d, HOY), d.despDecididos).length, 1, 'la cita nueva vuelve a preguntar');
  assert.equal(win._tpFiltrar(win._despItems(res(sin(c1)), d, HOY), d.despDecididos).length, 0, 'la misma sigue descartada');
});

test('el item lleva su id, y un item decidido no se pinta', () => {
  const d = datos();
  const it = win._despItems(res(hilo()), d, HOY);
  assert.equal(it[0].id, idDe(hilo()));
  const dd = datos({ despDecididos: [dec(it[0].id, 'no')] });
  const arbol = render(dd, ['', it, '', null]);
  assert.ok(botones(arbol, '✗').length === 0, 'una fila descartada no se pinta');
  assert.ok(!textos(arbol).some(x => x.includes('Correo CMI187')), 'la fila descartada sigue en el listado');
});

test('cada fila tiene su ✗: descarta SOLO esa propuesta, sin tocar despachos ni bitacora', () => {
  const d = datos({ despDecididos: [dec('viejo|1', 'no', Date.now() - 400 * 86400000), dec('otro|2', 'no')], imports: [impBase(), impBase({ id: 'imp_2' })] });
  const it = win._despItems(res(hilo(), hilo({ ref: 'CMI300', campos: { etaArica: '2026-12-22' }, vinculo: { importId: 'imp_2', porque: 'p' } })), d, HOY);
  const m = montar(d, ['', it, '', null]);
  const xs = botones(m.arbol, '✗');
  assert.equal(xs.length, 2);
  xs[1].props.onClick();
  assert.equal(m.setDatas.length, 1);
  const prev = Object.assign({}, d, { tasks: ['t'] });
  const sig = m.setDatas[0](prev);
  const mias = sig.despDecididos.filter(x => x.id === it[1].id);
  assert.equal(mias.length, 1);
  assert.equal(mias[0].decision, 'no');
  assert.equal(mias[0].nota, 'CMI300');
  assert.ok(sig.despDecididos.some(x => x.id === 'otro|2'), 'no pisa las decisiones de otras filas');
  assert.ok(!sig.despDecididos.some(x => x.id === 'viejo|1'), 'poda lo de mas de 180 dias');
  assert.ok(!sig.despDecididos.some(x => x.id === it[0].id), 'la otra fila no se descarta');
  assert.deepEqual(sig.imports, prev.imports);
  assert.deepEqual(sig.despachoHechos, prev.despachoHechos);
  assert.deepEqual(sig.tasks, ['t']);
});

test('una propuesta descartada se queda quieta; si el correo trae algo distinto, vuelve a preguntar', () => {
  const d0 = datos();
  const id0 = win._despItems(res(hilo()), d0, HOY)[0].id;
  const d = datos({ despDecididos: [dec(id0, 'no')] });
  // la MISMA propuesta de hoy: filtrada
  const igual = render(d, ['', win._despItems(res(hilo()), d, HOY), '', null]);
  assert.ok(!textos(igual).some(x => x.includes('Correo CMI187')));
  // el correo trae otra fecha: otro id, vuelve
  const otra = render(d, ['', win._despItems(res(hilo({ campos: { etaArica: '2026-12-22' } })), d, HOY), '', null]);
  assert.ok(textos(otra).some(x => x.includes('Correo CMI187')), 'un dato nuevo debe volver a preguntar');
  // deshecha ('revocada'): vuelve la misma
  const dr = datos({ despDecididos: [dec(id0, 'revocada')] });
  const trasRevocar = textos(render(dr, ['', win._despItems(res(hilo()), dr, HOY), '', null]));
  assert.ok(trasRevocar.some(x => x.includes('Correo CMI187')));
  assert.ok(!trasRevocar.some(x => x.startsWith('Descartadas')), 'una revocada no es una descartada');
});

test('Descartadas (n): se listan y se pueden deshacer (la entrada pasa a revocada)', () => {
  const d0 = datos();
  const it = win._despItems(res(hilo()), d0, HOY);
  const d = datos({ despDecididos: [dec(it[0].id, 'no')] });
  const m = montar(d, ['', it, '', null]);
  assert.notEqual(m.arbol, null, 'con una descartada hoy, la tarjeta ofrece deshacer');
  const t = textos(m.arbol);
  assert.ok(t.includes('Descartadas (1)'), JSON.stringify(t));
  assert.ok(t.some(x => x.includes('CMI187')));
  const b = botones(m.arbol, 'Deshacer');
  assert.equal(b.length, 1);
  b[0].props.onClick();
  const sig = m.setDatas[0](d);
  const e = sig.despDecididos.filter(x => x.id === it[0].id);
  assert.equal(e.length, 1);
  assert.equal(e[0].decision, 'revocada');
  assert.equal(e[0].nota, '');
  assert.ok(t.includes('CMI187 · CMI187 llegada'), JSON.stringify(t));
  const sinAsunto = textos(render(d, ['', win._despItems(res(hilo({ asunto: '' })), d, HOY), '', null]));
  assert.ok(sinAsunto.includes('CMI187'), JSON.stringify(sinAsunto));
  // sin ninguna descartada no hay seccion
  assert.ok(!textos(render(datos(), ['', win._despItems(res(hilo()), datos(), HOY), '', null])).some(x => x.startsWith('Descartadas')));
});

test('el conflicto sin citas se puede descartar: la unica salida que no escribe nada', () => {
  const d = datosConflicto();
  const it = win._despItems(res(hilo({ hechos: [] })), d, HOY);
  const m = montar(d, ['', it, '', null]);
  botones(m.arbol, '✗')[0].props.onClick();
  const sig = m.setDatas[0](d);
  assert.equal(sig.despDecididos[0].decision, 'no');
  assert.deepEqual(sig.imports, d.imports);
  assert.equal(sig.imports[0].embarque, 'CMI100');
});

// ---------- B. una respuesta mal formada no apaga la app ----------
const arbolSano = (arbol) => {
  for (const n of nodos(arbol)) {
    assert.equal(typeof n.type, 'string');
    for (const k of n.kids) assert.ok(k == null || typeof k === 'boolean' || typeof k === 'string' || typeof k === 'number' || (k && typeof k === 'object' && typeof k.type === 'string'), 'hijo que React no sabe pintar: ' + JSON.stringify(k));
  }
};
test('una respuesta mal formada (asunto objeto, citas null o sin texto) no rompe el render ni la tarjeta', () => {
  const d = datos();
  const feo = hilo({ asunto: { a: 1 }, hechos: [null, 5, 'x', [], {}, { texto: { z: 1 }, fecha: { y: 2 } }, { texto: 'buena', fecha: '2026-12-01', msgId: 'm9' }] });
  const it = win._despItems(res(feo), d, HOY);
  assert.equal(it.length, 1);
  assert.equal(it[0].asunto, '');
  for (const h of it[0].hechos) assert.ok(h && typeof h === 'object' && !Array.isArray(h));
  const arbol = render(d, ['', it, '', null]);
  assert.notEqual(arbol, null);
  arbolSano(arbol);
  assert.ok(textos(arbol).some(x => x.includes('buena')));
  assert.ok(!textos(arbol).some(x => x.includes('[object')), 'un valor que no es texto se pinta como [object ...]');
  // un blob viejo que llega SIN pasar por _despItems tampoco tumba el Home
  for (const crudo of [{ ref: 'CMI1', asunto: { a: 1 }, campos: null, hechos: [null], importId: null }, { ref: 'CMI1', asunto: {}, campos: {}, hechos: 'x', importId: 'imp_1' }]) {
    let a;
    assert.doesNotThrow(() => { a = render(d, ['', [Object.assign({ id: 'z', porque: '', operacion: '', forzar: false, incluir: true }, crudo)], '', null]); });
    arbolSano(a);
    assert.notEqual(a, null, 'un item con el id ya dado se pinta (incluir:true y sin nada ya aplicado)');
  }
});

// ---------- C. volver a leer ----------
test('hay un boton ↻ volver a leer que pide refresh=1 y conserva lo que la persona destildo', async () => {
  const d = datos({ imports: [impBase(), impBase({ id: 'imp_2' })] });
  const h2 = hilo({ ref: 'CMI300', campos: { etaArica: '2026-12-22' }, vinculo: { importId: 'imp_2', porque: 'p' } });
  const items = win._despItems(res(hilo(), h2), d, HOY);
  items[1].incluir = false;   // la persona destildo la segunda
  const m = montar(d, ['', items, '', null], { respuesta: res(hilo(), h2) });
  const b = botones(m.arbol, '↻ volver a leer');
  assert.equal(b.length, 1);
  b[0].props.onClick();
  await espera();
  assert.deepEqual(m.fetches, ['https://w.test/despacho-updates?key=k%201&refresh=1']);
  const upd = m.sets.filter(x => x[0] === 1).pop()[1];
  assert.equal(typeof upd, 'function');
  const sig = upd(items);
  assert.equal(sig.length, 2);
  assert.equal(sig[0].incluir, true);
  assert.equal(sig[1].incluir, false, 'lo destildado no se retilda al volver a leer');
  assert.equal(sig[1].forzar, false);
  // y un item que ya estaba con forzar NO lo hereda: forzar es un acto de cada vez
  const conF = items.map(x => Object.assign({}, x, { forzar: true }));
  assert.ok(upd(conF).every(x => x.forzar === false));
});

// ---------- D. no recalcular en cada render ----------
test('las vistas no se recalculan si cambia algo que no es de despachos; cada pieza de despachos SI las recalcula', () => {
  const imports = [impBase()], despachoHechos = [], _deletedIds = {}, despDecididos = [];
  const d = datos({ imports, despachoHechos, _deletedIds, despDecididos });
  const items = win._despItems(res(hilo(), hilo({ ref: 'CMI300', vinculo: { importId: 'imp_1', porque: 'p' } })), d, HOY);
  const m = montar(d, ['', items, '', null]);
  let n = m.vistas();
  assert.ok(n >= 2);
  m.rerender(Object.assign({}, d, { tasks: ['otra tarjeta'], meetings: [1] }));   // data NUEVO, pero lo de despachos es lo mismo
  assert.equal(m.vistas(), n, 'un setData ajeno no debe volver a correr la compuerta');
  const cambios = { imports: [impBase({ etaArica: '2026-12-20' })], despachoHechos: [{ id: 'x', embarque: 'CMI187', msgId: 'q', fecha: '2026-12-01', texto: 'y' }],
    _deletedIds: { z: 1 }, despDecididos: [dec('otro|9', 'no')] };
  for (const [k, v] of Object.entries(cambios)) {
    n = m.vistas();
    m.rerender(Object.assign({}, d, { [k]: v }));
    assert.ok(m.vistas() > n, 'si cambia ' + k + ' hay que recalcular');
    m.rerender(d);                                                                 // vuelta atras (recalcula; no se cuenta)
  }
});

test('una lista con basura adentro no tumba el Home: la tarjeta lo dice', () => {
  const d = datos();
  let a;
  assert.doesNotThrow(() => { a = render(d, ['', [null, 5], '', null]); });
  assert.ok(textos(a).some(x => x.includes('No pude interpretar')), JSON.stringify(a && textos(a)));
});

test('un error de lectura ofrece volver a leer', () => {
  const arbol = render(datos(), ['', null, 'Key no valida', null]);
  assert.equal(botones(arbol, '↻ volver a leer').length, 1);
});

// ---------- E. un conflicto sin citas SI avisa ----------
test('un hilo en conflicto sin ninguna cita no se marca ya aplicado: la tarjeta aparece y el aviso se ve', () => {
  const d = datosConflicto();
  const it = win._despItems(res(hilo({ hechos: [] })), d, HOY);
  const v = win._despVista(it[0], d, HOY);
  assert.equal(v.ya, false);
  assert.ok(v.avisos.length > 0);
  const arbol = render(d, ['', it, '', null]);
  assert.notEqual(arbol, null, 'la tarjeta tiene que aparecer');
  assert.ok(!textos(arbol).includes('ya aplicado'));
  assert.ok(textos(arbol).some(x => x.startsWith('⚠ ') && x.includes('CMI100') && x.includes('CMI187')));
});

// ---------- M1. la operacion se ve ----------
test('la operacion propuesta se muestra en la fila, antes de que la persona apruebe escribirla', () => {
  const t = textos(tarjeta(datos(), hilo({ operacion: '17-sep (F-123)' })));
  assert.ok(t.some(x => x.includes('17-sep (F-123)')), JSON.stringify(t));
  assert.ok(!textos(tarjeta(datos(), hilo())).some(x => x.includes('Operación')), 'sin operacion no hay linea');
});

// ---------- M8. el color de la urgencia ----------
test('el color de la consecuencia sigue su nivel: tarde rojo, pedir naranja, ok verde', () => {
  const color = (arbol) => nodos(arbol).filter(n => n.type === 'div' && n.kids.some(k => typeof k === 'string' && k.startsWith('🛂 ')))[0].props.style.color;
  const d = datos();
  assert.equal(win._despVista(win._despItems(res(hilo()), d, HOY)[0], d, HOY).nivel, 'tarde');
  assert.equal(color(tarjeta(d, hilo())), '#ef4444');
  const H2 = '2026-12-08';
  const it2 = win._despItems(res(hilo()), d, H2);
  assert.equal(win._despVista(it2[0], d, H2).nivel, 'pedir');
  assert.equal(color(tarjetaHoy(d, hilo(), H2)), '#FF9800');
  const aprobada = datos({ imports: [impBase({ autorizacion: 'APROBADA', autorizacionFecha: '2026-12-10' })] });
  assert.equal(win._despVista(win._despItems(res(hilo()), aprobada, HOY)[0], aprobada, HOY).nivel, 'ok');
  assert.equal(color(tarjeta(aprobada, hilo())), '#4CAF50');
});
function tarjetaHoy(d, h, hoy) { return montar(d, ['', win._despItems(res(h), d, hoy), '', null], { hoy }).arbol; }

// ---------- M9. guardar no borra lo que quedaba ----------
test('Guardar conserva las propuestas que quedaban: destilda lo guardado y deja el resto', () => {
  const d = datos({ imports: [impBase(), impBase({ id: 'imp_2' })] });
  const items = win._despItems(res(hilo(), hilo({ ref: 'CMI300', campos: { etaArica: '2026-12-22' }, vinculo: { importId: 'imp_2', porque: 'p' } })), d, HOY);
  items[1].incluir = false;
  const m = montar(d, ['', items, '', null]);
  botones(m.arbol, 'Guardar 1')[0].props.onClick();
  const upd = m.sets.filter(x => x[0] === 1);
  assert.equal(upd.length, 1);
  assert.equal(typeof upd[0][1], 'function', 'no puede vaciar la lista');
  const sig = upd[0][1](items);
  assert.equal(sig.length, 2);
  assert.equal(sig[0].incluir, false, 'lo guardado ya no esta tildado');
  assert.equal(sig[1].incluir, false);
  assert.equal(sig[0].forzar, false);
  assert.equal(sig[1].ref, 'CMI300');
});

// =========================== RONDA 2: RELECTURA POR ANTIGUEDAD ===========================
const H3 = 3 * 3600 * 1000;
const AHORA = Date.UTC(2026, 11, 16, 15, 0, 0);
const iso = (ms) => new Date(ms).toISOString();
const urlRefresh = (u) => String(u).includes('&refresh=1');

test('_despVieja: mas de 3 horas desde el analisis del SERVIDOR; sin marca valida usa la local; sin ninguna, no se sabe', () => {
  const v = win._despVieja;
  assert.equal(v({ calculadoEl: iso(AHORA - H3) }, AHORA, null), false, 'justo 3 horas no es vieja');
  assert.equal(v({ calculadoEl: iso(AHORA - H3 - 1) }, AHORA, null), true);
  assert.equal(v({ calculadoEl: iso(AHORA - H3 + 1000) }, AHORA, null), false);
  assert.equal(v({ calculadoEl: iso(AHORA - 3600000) }, AHORA, null), false);
  assert.equal(v({ calculadoEl: iso(AHORA + 3600000) }, AHORA, null), false, 'una marca del futuro no es vieja');
  assert.equal(v({ calculadoEl: iso(AHORA - 3600000) }, AHORA, AHORA - 10 * H3), false, 'manda la del servidor, no la local');
  assert.equal(v({ calculadoEl: iso(AHORA - 5 * H3) }, AHORA, AHORA - 1000), false, 'gana la mas reciente: una lectura local fresca (p. ej. tras una tanda caida) cuenta');
  assert.equal(v({ calculadoEl: iso(AHORA - 5 * H3) }, AHORA, AHORA - 6 * H3), true, 'las dos viejas: vieja');
  for (const mala of [undefined, null, '', 'ayer', 12345, {}]) {
    assert.equal(v({ calculadoEl: mala }, AHORA, AHORA - H3 - 1), true, 'marca ilegible: cae a la local (' + JSON.stringify(mala) + ')');
    assert.equal(v({ calculadoEl: mala }, AHORA, AHORA - 1000), false);
    assert.equal(v({ calculadoEl: mala }, AHORA, null), false, 'sin ninguna marca no se sabe: no se relee');
  }
  assert.equal(v(null, AHORA, null), false);
});

const respuestaCon = (calculadoEl) => Object.assign({}, res(hilo()), calculadoEl === undefined ? {} : { calculadoEl });

test('una lectura de mas de 3 horas se vuelve a pedir SOLA con refresh=1, una vez, y reemplaza a la vieja', async () => {
  const nueva = hilo({ campos: { etaArica: '2026-12-22' } });
  const m = montar(datos(), ['cargando'], { ahora: AHORA, respuesta: (u) => urlRefresh(u) ? Object.assign(res(nueva), { calculadoEl: iso(AHORA) }) : respuestaCon(iso(AHORA - H3 - 60000)) });
  m.efectos[0](); await espera();
  assert.deepEqual(m.fetches, ['https://w.test/despacho-updates?key=k%201', 'https://w.test/despacho-updates?key=k%201&refresh=1']);
  const ult = m.sets.filter(x => x[0] === 1).pop()[1];
  assert.equal(ult([])[0].campos.etaArica, '2026-12-22', 'queda la lectura nueva');
  assert.ok(!m.sets.some(x => x[0] === 0 && x[1] === 'cargando' && m.sets.indexOf(x) > 1), 'la relectura automatica no parpadea la tarjeta');
});

test('una lectura de menos de 3 horas no se vuelve a pedir', async () => {
  const m = montar(datos(), ['cargando'], { ahora: AHORA, respuesta: respuestaCon(iso(AHORA - H3 + 60000)) });
  m.efectos[0](); await espera();
  assert.equal(m.fetches.length, 1);
});

test('la relectura automatica no se encadena: si la lectura nueva TAMBIEN vino vieja, no vuelve a pedir', async () => {
  const m = montar(datos(), ['cargando'], { ahora: AHORA, respuesta: respuestaCon(iso(AHORA - 9 * H3)) });
  m.efectos[0](); await espera();
  assert.equal(m.fetches.length, 2);
  assert.ok(urlRefresh(m.fetches[1]));
});

test('el boton manual (refresh=1) no dispara una segunda relectura aunque la marca sea vieja', async () => {
  const m = montar(datos(), ['', win._despItems(res(hilo()), datos(), HOY), '', null], { ahora: AHORA, respuesta: respuestaCon(iso(AHORA - 9 * H3)) });
  botones(m.arbol, '↻ volver a leer')[0].props.onClick(); await espera();
  assert.equal(m.fetches.length, 1);
  assert.ok(urlRefresh(m.fetches[0]));
});

test('si el primer pedido se corta, reintenta y la manana no se pierde', async () => {
  // La manana del 21-dic-2026: Pepe abrio ~8:00, la lectura del dia todavia se estaba
  // armando con el modelo, su pedido murio esperando y la tarjeta se quedo en
  // "Error de red al leer los correos de despachos" hasta que el tocara el boton.
  let n = 0;
  const m = montar(datos(), ['cargando'], { ahora: AHORA, falla: () => (++n === 1), respuesta: respuestaCon(iso(AHORA)) });
  m.efectos[0](); await espera();
  assert.equal(m.fetches.length, 2, 'no reintento el pedido cortado');
  assert.ok(!m.sets.some(x => x[0] === 2 && x[1]), 'mostro un error habiendo respuesta en el reintento');
  assert.ok(m.sets.some(x => x[0] === 1 && typeof x[1] === 'function'), 'no llego a mostrar las propuestas');
});

test('si la relectura automatica falla, se queda con la lectura que ya habia y no muestra error', async () => {
  for (const fallo of [(u) => urlRefresh(u), true]) {
    const m = montar(datos(), ['cargando'], { ahora: AHORA, falla: fallo === true ? (u) => urlRefresh(u) : fallo, respuesta: respuestaCon(iso(AHORA - 9 * H3)) });
    m.efectos[0](); await espera();
    assert.equal(m.fetches.length, 2);
    assert.ok(!m.sets.some(x => x[0] === 1 && x[1] === null), 'no borra las propuestas');
    assert.ok(!m.sets.some(x => x[0] === 2 && x[1] !== ''), 'no pone un error');
  }
  const m2 = montar(datos(), ['cargando'], { ahora: AHORA, respuesta: (u) => urlRefresh(u) ? { error: 'Briefing respondio 500', hilos: [] } : respuestaCon(iso(AHORA - 9 * H3)) });
  m2.efectos[0](); await espera();
  assert.ok(!m2.sets.some(x => x[0] === 1 && x[1] === null));
  assert.ok(!m2.sets.some(x => x[0] === 2 && x[1] !== ''));
});

test('DOS DISPOSITIVOS: si el primero relee, el segundo (30 min despues) ve la lectura fresca del servidor y NO pide otra', async () => {
  // un servidor de mentira con su cache: refresh=1 re-analiza y renueva calculadoEl
  const servidor = { calculadoEl: iso(AHORA - 4 * 3600000) };
  let ahoraServidor = AHORA, analisis = 0;
  const responde = (u) => { if (urlRefresh(u)) { analisis++; servidor.calculadoEl = iso(ahoraServidor); } return respuestaCon(servidor.calculadoEl); };
  const mac = montar(datos(), ['cargando'], { ahora: AHORA, respuesta: responde });
  mac.efectos[0](); await espera();
  assert.equal(analisis, 1, 'la Mac encontro la lectura vieja y la renovo');
  ahoraServidor = AHORA + 30 * 60000;
  const cel = montar(datos(), ['cargando'], { ahora: AHORA + 30 * 60000, respuesta: responde });
  cel.efectos[0](); await espera();
  assert.equal(cel.fetches.length, 1, 'el celular lee y listo');
  assert.equal(analisis, 1, 'un solo analisis para los dos dispositivos');
  // control: pasadas otras 3 horas, quien abra vuelve a renovar
  ahoraServidor = AHORA + 4 * 3600000;
  const luego = montar(datos(), ['cargando'], { ahora: ahoraServidor, respuesta: responde });
  luego.efectos[0](); await espera();
  assert.equal(analisis, 2);
});

test('sin marca del servidor (worker sin actualizar) la antiguedad la mide la hora local de la ultima lectura de ESTE dispositivo', async () => {
  const almacen = {};
  const m1 = montar(datos(), ['cargando'], { ahora: AHORA, almacen, respuesta: respuestaCon(undefined) });
  m1.efectos[0](); await espera();
  assert.equal(m1.fetches.length, 1, 'primera vez: no se sabe la edad, no se relee');
  assert.equal(almacen.lbp_desp_leido, String(AHORA), 'queda anotada la lectura');
  const m2 = montar(datos(), ['cargando'], { ahora: AHORA + H3 - 1000, almacen, respuesta: respuestaCon(undefined) });
  m2.efectos[0](); await espera();
  assert.equal(m2.fetches.length, 1, 'dentro de las 3 horas');
  const m3 = montar(datos(), ['cargando'], { ahora: AHORA + H3 + 1000, almacen, respuesta: respuestaCon(undefined) });
  m3.efectos[0](); await espera();
  assert.equal(m3.fetches.length, 2, 'pasadas las 3 horas relee');
  assert.ok(urlRefresh(m3.fetches[1]));
  assert.equal(almacen.lbp_desp_leido, String(AHORA + H3 + 1000), 'y vuelve a anotar');
});

test('con marca del servidor no se toca la hora local', async () => {
  const almacen = {};
  const m = montar(datos(), ['cargando'], { ahora: AHORA, almacen, respuesta: respuestaCon(iso(AHORA - 1000)) });
  m.efectos[0](); await espera();
  assert.deepEqual(almacen, {});
});


// =========================== RONDA 3 ===========================
test('el id incluye el importId: otro despacho, o con/sin vinculo, es OTRA propuesta; el porque no cuenta', () => {
  const base = idDe(hilo());
  const con = (importId) => hilo({ vinculo: { importId, porque: 'x' } });
  assert.notEqual(idDe(con('imp_2')), base, 'otro importId');
  assert.notEqual(idDe(hilo({ vinculo: null })), base, 'sin vinculo');
  assert.notEqual(idDe(hilo({ vinculo: { porque: 'solo texto' } })), base, 'vinculo sin importId');
  assert.notEqual(idDe(hilo({ vinculo: null })), idDe(con('imp_2')));
  assert.equal(idDe(hilo({ vinculo: { importId: 'imp_1', porque: 'otro motivo' } })), base, 'el porque es texto del modelo, no contenido');
  assert.equal(idDe(hilo({ vinculo: { importId: '' } })), idDe(hilo({ vinculo: null })), 'importId vacio = sin vinculo, igual que para el escritor');
  assert.notEqual(idDe(hilo({ vinculo: { importId: ['imp_1'] } })), base, 'un importId que no es texto no se confunde con el valido');
});

test('escenario: se descarta un vinculo mal adivinado a imp_1; el correcto (imp_2) vuelve a preguntar', () => {
  const malo = win._despItems(res(hilo()), datos(), HOY)[0];
  const decididas = win._mktAplicar([], malo.id, 'descartada', '', 1);
  const d = datos({ imports: [impBase(), impBase({ id: 'imp_2' })] });
  const bueno = win._despItems(res(hilo({ vinculo: { importId: 'imp_2', porque: 'el bueno' } })), d, HOY);
  assert.equal(win._tpFiltrar(bueno, decididas).length, 1, 'la propuesta a otro despacho no queda silenciada');
  assert.equal(win._tpFiltrar(win._despItems(res(hilo()), d, HOY), decididas).length, 0, 'la misma sigue descartada');
});

test('la huella usa los campos VALIDOS: valores distintos dan ids distintos, el orden y el tipo del numero no', () => {
  const id = (campos) => idDe(hilo({ campos }));
  assert.notEqual(id({ bl: 'ABCDE-1' }), id({ bl: 'ABCDE-2' }));
  assert.notEqual(id({ via: 'AEREO' }), id({ via: 'MARITIMO' }));
  assert.notEqual(id({ bultos: '4' }), id({ bultos: '5' }));
  assert.notEqual(id({ bl: 'ABCDE-1', bultos: '4' }), id({ bl: 'ABCDE-1' }));
  assert.equal(id({ bultos: 4 }), id({ bultos: '4' }), 'el 4 numero y el "4" texto son el mismo dato');
  assert.equal(id({ bultos: '4', bl: 'ABCDE-1' }), id({ bl: 'ABCDE-1', bultos: '4' }), 'el orden de las claves no cuenta');
});

test('campos que el gate RECHAZA no cuentan como campos: la propuesta es de citas y las citas entran al id', () => {
  const c1 = [{ msgId: 'm1', fecha: '2026-12-01', texto: 'ETA Arica 20/12' }];
  const c2 = [{ msgId: 'm2', fecha: '2026-12-02', texto: 'Se enviaron 12 bultos' }];
  for (const malo of [{ etaArica: '2031-01-01' }, { etaArica: '2019-05-01' }, { etaArica: 'pronto' }, { bultos: '0' }, { bl: 'x' }, { via: 'TERRESTRE' }, { estado: 'RECIBIDO' }, { desconocido: 'x' }]) {
    const con = (hechos) => hilo({ campos: malo, hechos });
    assert.notEqual(idDe(con(c1)), idDe(con(c2)), 'otra cita debe cambiar el id con campos rechazados: ' + JSON.stringify(malo));
    assert.equal(idDe(con(c1)), idDe(hilo({ campos: {}, hechos: c1 })), 'campos rechazados = sin campos');
    assert.equal(idDe(con(c1)), idDe(hilo({ campos: { otro: 1 }, hechos: c1 })), 'ni importa cual rechazado');
  }
  // un campo rechazado junto a uno bueno: cuenta el bueno; las citas no
  assert.equal(idDe(hilo({ campos: { bultos: '4', etaArica: '2031-01-01' }, hechos: c1 })), idDe(hilo({ campos: { bultos: '4' }, hechos: c2 })));
  // la vara es el HOY que se le pasa, no el reloj: 2041 es valido con hoy=2040 y no lo seria con el reloj real
  const f = (hechos) => hilo({ campos: { etaArica: '2041-06-01' }, hechos });
  assert.equal(win._despItemId(f(c1), '2040-01-01'), win._despItemId(f(c2), '2040-01-01'), 'con hoy=2040 el campo vale y las citas no entran');
  assert.notEqual(win._despItemId(f(c1), HOY), win._despItemId(f(c2), HOY), 'con hoy=2026 el mismo campo es rechazado');
  const fi = (hechos) => win._despItems(res(f(hechos)), datos(), '2040-01-01')[0].id;
  assert.equal(fi(c1), fi(c2), '_despItems le pasa SU hoy al id');
  // el id no depende del despacho: un estado que retrocederia en un despacho avanzado sigue siendo un campo
  const e = (hechos) => hilo({ campos: { estado: 'EN_TRÁNSITO' }, hechos });
  assert.equal(idDe(e(c1)), idDe(e(c2)), 'el estado valido cuenta como campo, sin mirar el despacho');
  // escenario: descartada la propuesta con fecha futura (solo se escribe la cita); una cita nueva vuelve
  const d0 = datos();
  const d = datos({ despDecididos: [dec(win._despItems(res(hilo({ campos: { etaArica: '2031-01-01' }, hechos: c1 })), d0, HOY)[0].id, 'no')] });
  const nueva = win._despItems(res(hilo({ campos: { etaArica: '2031-01-01' }, hechos: c2 })), d, HOY);
  assert.equal(win._tpFiltrar(nueva, d.despDecididos).length, 1, 'la cita nueva vuelve a preguntar');
});

test('sin importId no se escribe ningun campo: solo las citas; entonces las citas entran al id', () => {
  const c1 = [{ msgId: 'm1', fecha: '2026-12-01', texto: 'ETA Arica 20/12' }];
  const c2 = [{ msgId: 'm2', fecha: '2026-12-02', texto: 'Se enviaron 12 bultos' }];
  const sinVinculo = (hechos, campos) => hilo({ vinculo: null, campos: campos || { bultos: '4' }, hechos });
  assert.notEqual(idDe(sinVinculo(c1)), idDe(sinVinculo(c2)), 'sin vinculo, otra cita es otra propuesta aunque el campo sea valido');
  assert.equal(idDe(sinVinculo(c1)), idDe(sinVinculo(c1)));
  assert.equal(idDe(sinVinculo(c1)), idDe(sinVinculo(c1, { bultos: '9' })), 'sin vinculo el campo no se escribe: no cuenta');
  assert.equal(idDe(hilo({ hechos: c1 })), idDe(hilo({ hechos: c2 })), 'con vinculo, el control sigue igual');
  assert.equal(idDe(hilo({ vinculo: { porque: 'x' }, hechos: c1 })), idDe(sinVinculo(c1, { bultos: '4' })), 'vinculo sin importId = sin vinculo');
  // por _despItems y el descarte, de punta a punta
  const d0 = datos();
  const d = datos({ despDecididos: [dec(win._despItems(res(sinVinculo(c1)), d0, HOY)[0].id, 'no')] });
  assert.equal(win._tpFiltrar(win._despItems(res(sinVinculo(c2)), d, HOY), d.despDecididos).length, 1, 'la cita nueva sin vinculo vuelve a preguntar');
  // y lo que el escritor escribe coincide con lo que el id cubre
  const it = win._despItems(res(sinVinculo(c1)), d0, HOY)[0];
  assert.deepEqual(win._despAccion(it).campos, {}, 'el escritor no escribe campos sin importId');
});

test('el id no deja pasar contenido de un campo al vecino (importId, operacion, citas pueden llevar separadores)', () => {
  const x = (importId, operacion) => idDe(hilo({ vinculo: { importId }, operacion }));
  assert.notEqual(x('a\u0001', 'b'), x('a', '\u0001b'));
  assert.notEqual(x('a', 'b'), x('ab', ''));
  assert.notEqual(x('a"', 'b'), x('a', '"b'));
  assert.notEqual(x('a\n', 'b'), x('a', '\nb'));
  const s = (hechos, operacion) => idDe(hilo({ campos: {}, vinculo: null, hechos, operacion }));
  assert.notEqual(s([{ msgId: 'a', texto: 'x' }], 'y'), s([{ msgId: 'a', texto: 'x\u0001y' }], ''));
  assert.notEqual(s([{ msgId: 'a', texto: 'x' }, { msgId: 'b', texto: 'y' }], ''), s([{ msgId: 'a', texto: 'x\ndh_' }], ''));
});

const respFallo = (viejo) => (u) => urlRefresh(u)
  ? Object.assign(res(hilo()), { calculadoEl: iso(AHORA), fallos: 1, tandas: 2 })
  : respuestaCon(iso(viejo));
test('tanda fallida: la lectura queda anotada en el dispositivo y la proxima apertura NO vuelve a analizar', async () => {
  const almacen = {};
  const viejo = AHORA - 9 * H3;
  const m1 = montar(datos(), ['cargando'], { ahora: AHORA, almacen, respuesta: respFallo(viejo) });
  m1.efectos[0](); await espera();
  assert.equal(m1.fetches.length, 2);
  assert.equal(almacen.lbp_desp_leido, String(AHORA), 'se anota aunque el servidor trajo marca');
  const m2 = montar(datos(), ['cargando'], { ahora: AHORA + 3600000, almacen, respuesta: respFallo(viejo) });
  m2.efectos[0](); await espera();
  assert.equal(m2.fetches.length, 1, 'dentro de las 3 h del ultimo intento: sin re-analisis');
  const m3 = montar(datos(), ['cargando'], { ahora: AHORA + H3 + 1000, almacen, respuesta: respFallo(viejo) });
  m3.efectos[0](); await espera();
  assert.equal(m3.fetches.length, 2, 'pasadas las 3 h reintenta');
});

test('una lectura limpia con marca del servidor sigue sin tocar la hora local', async () => {
  const almacen = {};
  const m = montar(datos(), ['cargando'], { ahora: AHORA, almacen, respuesta: (u) => Object.assign(respuestaCon(iso(AHORA - 9 * H3)), urlRefresh(u) ? { calculadoEl: iso(AHORA), fallos: 0 } : {}) });
  m.efectos[0](); await espera();
  assert.equal(m.fetches.length, 2);
  assert.deepEqual(almacen, {});
});

test('_despAccion y _despItemId salen de la MISMA _despEscribe', () => {
  const it = win._despItems(res(hilo()), datos(), HOY)[0];
  const a = win._despAccion(Object.assign({}, it, { forzar: true }));
  assert.deepEqual(a, Object.assign(win._despEscribe(it), { forzarEmbarque: true }));
  assert.equal(win._despAccion(it).forzarEmbarque, false);
  // el lado del ID: el mismo _despItemId, con una _despEscribe sustituida, tiene que SEGUIRLA
  const llamadas = [];
  const w2 = { _despRevisar: win._despRevisar, _despHechoId: win._despHechoId, _despHash: win._despHash,
    _despEscribe: (p) => { llamadas.push(p); return Object.assign(win._despEscribe(p), { operacion: 'FIJA', campos: { bultos: '1' }, hechos: [] }); } };
  new Function('window', corte('window._despItemId = function', '\n};\n'))(w2);
  const a1 = w2._despItemId(hilo({ operacion: 'x', campos: { bultos: '7' } }), HOY);
  const a2 = w2._despItemId(hilo({ operacion: 'y', campos: { etaArica: '2026-12-20' }, hechos: [] }), HOY);
  assert.ok(llamadas.length >= 2, 'el id no pregunta a _despEscribe');
  assert.equal(a1, a2, 'el id tiene que depender solo de lo que _despEscribe devuelve');
  assert.notEqual(a1, win._despItemId(hilo(), HOY), 'y la sustituta si cambia el id real');
  assert.deepEqual(win._despEscribe({ ref: 'R', importId: null, operacion: '', campos: { bultos: '4' }, hechos: [] }),
    { ref: 'R', importId: undefined, operacion: undefined, campos: {}, hechos: [] });
  assert.deepEqual(win._despEscribe({ ref: 'R', importId: 'i', operacion: 'o', campos: { bultos: '4' }, hechos: [1] }),
    { ref: 'R', importId: 'i', operacion: 'o', campos: { bultos: '4' }, hechos: [1] });
});

// ---------- A2: aplicar un `estado` del correo no puede APAGAR el aviso en silencio ----------
// `_impAutoriz` devuelve null si el estado no es PENDIENTE ni EN_TRÁNSITO. La guarda es vieja,
// pero antes nada movia `status` solo; ahora un correo lo propone y se aplica con un click.
test('si aplicar el estado apaga el aviso de autorizacion previa, la tarjeta lo DICE', () => {
  const i0 = impBase({ etaArica: '2026-12-18' });     // maritimo, sin autorizacion pedida
  const antes = _impAutoriz(i0, HOY);
  assert.ok(antes && antes.urgencia === 'ya', 'el caso no discrimina: antes no hay aviso rojo');
  assert.match(antes.texto, /SIN PEDIR/);
  assert.equal(_impAutoriz(Object.assign({}, i0, { status: 'EN_ADUANA' }), HOY), null,
    'el caso no discrimina: con EN_ADUANA el aviso tendria que desaparecer');

  const d = datos({ imports: [i0] });
  const h = hilo({ campos: { estado: 'EN_ADUANA' }, hechos: [] });
  const v = win._despVista(win._despItems(res(h), d, HOY)[0], d, HOY);
  assert.equal(v.imp.status, 'EN_ADUANA', 'el estado se aplica');
  assert.ok(v.consecuencia, 'la consecuencia quedo vacia: el aviso se apaga en silencio');
  assert.match(v.consecuencia, /autorizaci[oó]n previa deja de mostrarse/);
  assert.ok(v.consecuencia.includes('EN_ADUANA'), 'no dice a que estado pasa: ' + v.consecuencia);
  assert.equal(v.nivel, antes.nivel, 'el aviso que se pierde era rojo: la consecuencia conserva su nivel');

  // y la tarjeta lo pinta
  const t = textos(tarjeta(d, h));
  assert.ok(t.some((x) => /autorizaci[oó]n previa deja de mostrarse/.test(x)), JSON.stringify(t));
});

test('A2 no inventa la consecuencia cuando el aviso no se apaga', () => {
  // (a) el aviso sigue habiendo despues de aplicar -> gana el texto del aviso nuevo
  const d = datos();
  const v = win._despVista(win._despItems(res(hilo()), d, HOY)[0], d, HOY);
  assert.equal(v.consecuencia, _impAutoriz(impBase({ etaArica: '2026-12-20' }), HOY).texto);
  assert.ok(!/deja de mostrarse/.test(v.consecuencia));
  // (b) ya estaba apagado antes (RECIBIDO): no hay nada que avisar
  const dr = datos({ imports: [impBase({ status: 'RECIBIDO', etaArica: '2026-12-18' })] });
  assert.equal(_impAutoriz(dr.imports[0], HOY), null);
  const vr = win._despVista(win._despItems(res(hilo({ campos: { estado: 'EN_ADUANA' }, hechos: [] })), dr, HOY)[0], dr, HOY);
  assert.ok(!/deja de mostrarse/.test(vr.consecuencia), vr.consecuencia);
  // (c) sin despacho vinculado no hay consecuencia de ningun tipo
  const vs = win._despVista(win._despItems(res(hilo({ vinculo: null, campos: {}, hechos: [{ msgId: 'm1', fecha: '2026-12-01', texto: 'ETA Arica 20/12' }] })), d, HOY)[0], d, HOY);
  assert.equal(vs.consecuencia, '');
});

// ---------- A6: con el puente muerto la tarjeta DESAPARECIA en silencio ----------
// /despacho-updates ya devolvia `ts` (cuando leyo el puente por ultima vez) y `note`, y la app
// no usaba ninguno de los dos; `DespachosCorreo` terminaba en `if (!items || !items.length)
// return null`. O sea: «el puente lleva un mes sin correr» se veia IDENTICO a «esta semana no
// hubo novedades».
const AHORA6 = new Date(2026, 11, 9, 12, 0, 0).getTime();   // 9-dic-2026, hora local
const DIA6 = 86400000;

test('A6: _despPuente dice cuando leyo el puente, y lo pone en rojo si pasa de 2 dias', () => {
  const p = (ts, note) => win._despPuente({ ts, note, hilos: [] }, AHORA6);
  const hace7 = p(new Date(AHORA6 - 7 * DIA6).toISOString());
  assert.match(hace7.texto, /puente/i);
  assert.ok(hace7.texto.includes('2-dic'), 'falta el dia en formato corto: ' + hace7.texto);
  assert.ok(hace7.texto.includes('hace 7 d'), 'falta cuantos dias hace: ' + hace7.texto);
  assert.equal(hace7.dias, 7);
  assert.equal(hace7.rojo, true);
  // el umbral: 2 dias todavia no es rojo, 3 si
  assert.equal(p(new Date(AHORA6 - 2 * DIA6).toISOString()).rojo, false);
  assert.equal(p(new Date(AHORA6 - 3 * DIA6).toISOString()).rojo, true);
  assert.equal(p(new Date(AHORA6).toISOString()).dias, 0);
  assert.match(p(new Date(AHORA6).toISOString()).texto, /hoy/i);
  // acepta tambien solo la fecha
  assert.equal(p('2026-12-02').dias, 7);
  // sin ts legible no se calla: lo dice, y en rojo
  for (const malo of [undefined, '', 'x', null, 123]) {
    const m = p(malo);
    assert.equal(m.rojo, true, JSON.stringify(malo));
    assert.match(m.texto, /puente/i);
  }
  // la nota del servidor viaja
  assert.equal(p('2026-12-02', 'Sin hilos de despachos publicados.').note, 'Sin hilos de despachos publicados.');
  // sin respuesta no hay nada que decir
  assert.equal(win._despPuente(null, AHORA6), null);
  assert.equal(win._despPuente('x', AHORA6), null);
});

test('A6: la fecha del puente sale de la hora LOCAL, no de toISOString()', () => {
  // 01:00 UTC del 10 es la noche del 9 en Bolivia (UTC-4): tomar el AAAA-MM-DD de
  // toISOString() corre el dia. El dia esperado se calcula con el reloj local, asi que la
  // prueba vale en cualquier zona.
  const ms = Date.parse('2026-12-10T01:00:00Z');
  const p = win._despPuente({ ts: '2026-12-10T01:00:00Z' }, ms + 5 * DIA6);
  const d = new Date(ms);
  assert.ok(p.texto.includes(d.getDate() + '-dic'), p.texto + ' (dia local: ' + d.getDate() + ')');
  assert.equal(p.dias, 5);
});

test('A6: sin hilos y con el puente viejo la tarjeta SE DIBUJA y lo dice', () => {
  const d = datos();
  const viejo = { ts: new Date(AHORA6 - 30 * DIA6).toISOString(), hilos: [] };
  const arbol = render(d, ['', [], '', null, viejo], { ahora: AHORA6 });
  assert.notEqual(arbol, null, 'sin hilos la tarjeta sigue devolviendo null: el puente muerto no se ve');
  const t = textos(arbol).join('\n');
  assert.match(t, /puente/i);
  assert.ok(t.includes('hace 30 d'), t);
  // y la fila del puente sale en rojo
  assert.ok(nodos(arbol).some((n) => /puente/i.test(String((n.kids || []).filter((k) => typeof k === 'string').join(''))) && n.props.style && n.props.style.color === '#ef4444'),
    'la fila del puente no esta en rojo');
  // tambien cuando todo lo que llego ya esta aplicado
  const dYa = datos({ imports: [impBase({ etaArica: '2026-12-20', embarque: 'CMI187', embarqueAuto: true })] });
  assert.notEqual(render(dYa, ['', win._despItems(res(hilo({ hechos: [] })), dYa, HOY), '', null, viejo], { ahora: AHORA6 }), null);
});

test('A6: con el puente fresco y sin novedades la tarjeta sigue callada, y con hilos lo dice igual', () => {
  const d = datos();
  const fresco = { ts: new Date(AHORA6 - 3600000).toISOString(), hilos: [] };
  assert.equal(render(d, ['', [], '', null, fresco], { ahora: AHORA6 }), null, 'sin nada que avisar no se ocupa el Home');
  // con propuestas, la fila del puente acompana
  const t = textos(render(d, ['', win._despItems(res(hilo()), d, HOY), '', null, fresco], { ahora: AHORA6 })).join('\n');
  assert.match(t, /puente/i);
  assert.ok(!/hace 30/.test(t));
});

test('A6: la lectura guarda ts y note del servidor en el estado', async () => {
  const d = datos();
  const m = montar(d, ['cargando'], { respuesta: { hilos: [], ts: '2026-12-02T10:00:00Z', note: 'Sin hilos de despachos publicados.' } });
  m.efectos[0]();
  await espera();
  const puesto = m.sets.filter((x) => x[0] === 4);
  assert.equal(puesto.length, 1, 'no se guarda la respuesta del puente: ' + JSON.stringify(m.sets));
  assert.equal(puesto[0][1].ts, '2026-12-02T10:00:00Z');
  assert.equal(puesto[0][1].note, 'Sin hilos de despachos publicados.');
});

test('A6: "todavia no hay correos de este embarque" no afirma lo que no sabe', () => {
  // con el puente caido la frase era falsa: no es que no haya correos, es que nadie los leyo.
  const nov = win._despNovedades([], HOY);
  assert.ok(!/^Todav[ií]a no hay correos de este embarque\.$/.test(nov.texto), nov.texto);
  assert.match(nov.texto, /puente|le[yí]/i, 'la frase no nombra la otra explicacion: ' + nov.texto);
});

// ---------- A8: la version sube una vez por rama ----------
test('A8: la version es 6.00 o mas nueva', () => {
  // El shell va por stale-while-revalidate: tras un deploy, la primera carga sirve el HTML
  // anterior. Mirar la version en el modal Cloud & Sync es la UNICA forma de saber si el HTML
  // nuevo ya cargo, y esta rama cambio el shell. Piso, no numero exacto.
  const m = HTML.match(/window\.LBP_VERSION = '(\d+)\.(\d+)'/);
  assert.ok(m, 'no encuentro window.LBP_VERSION');
  assert.ok(Number(m[1]) * 1000 + Number(m[2]) >= 6000, 'la version quedo por debajo de 6.00: ' + m[0]);
});

// ---------- 9. de que se trata cada propuesta (Pepe, 18-dic-2026) ----------
// Pepe miro la tarjeta y no supo que estaba por aprobar: lo mas grande era el
// codigo del agente de aduana (CMI187) y debajo el asunto del ultimo correo
// ("ENVIO NOTA DE COBRANZA", "CONCLUSION CONTEO FISICO"). Eso describe el
// CORREO, no su mercaderia. El despacho destino estaba en gris de 10px, dentro
// de la linea del vinculo, y solo como fecha. Son dos idiomas: el, cuando habla
// de un despacho, dice "fecha (numero de factura)".
//
// Ahora manda el despacho, y una nota entre parentesis dice de que se trata.

const sinAutoriz = (o) => datos({ imports: [impBase(Object.assign({ status: 'EN_ADUANA' }, o || {}))] });

test('la nota dice que la propuesta actualiza la ficha del despacho', () => {
  const d = sinAutoriz();
  const v = win._despVista(win._despItems(res(hilo({ campos: { bultos: 12 } })), d, HOY)[0], d, HOY);
  assert.equal(v.nivel, '', 'el caso no discrimina: tambien pide autorizacion');
  assert.ok(v.aplicadas.some(a => a.campo), 'el caso no discrimina: no escribe ningun campo');
  assert.match(win._despEtiqueta(v), /actualizar la (tarjeta|ficha) Ship/i);
});

test('una propuesta que no escribe ningun campo se anuncia como informativa', () => {
  // Sin campos: deja las citas del correo en la bitacora y escribe el ENLACE
  // (embarque/operacion), que no es un dato de la mercaderia.
  const d = sinAutoriz();
  const v = win._despVista(win._despItems(res(hilo({ campos: {} })), d, HOY)[0], d, HOY);
  const deLaFicha = v.aplicadas.filter(a => a.campo && a.campo !== 'embarque' && a.campo !== 'operacion');
  assert.equal(deLaFicha.length, 0, 'el caso no discrimina: escribe ' + JSON.stringify(deLaFicha));
  assert.ok(v.aplicadas.some(a => a.hecho), 'el caso no discrimina: tampoco guarda citas');
  assert.match(win._despEtiqueta(v), /informativ/i);
});

test('si hay que pedir la autorizacion previa, la nota lo dice antes que nada', () => {
  // Maritimo con ETA a Arica cerca: _impAutoriz pide la AP. Eso es algo que
  // Pepe tiene que HACER, y manda sobre "va a actualizar la ficha".
  const d = datos({ imports: [impBase({ etaArica: '2026-12-18' })] });
  const v = win._despVista(win._despItems(res(hilo({ campos: { bultos: 12 } })), d, HOY)[0], d, HOY);
  assert.ok(['pedir', 'tarde'].includes(v.nivel), 'el caso no discrimina: nivel=' + v.nivel);
  const e = win._despEtiqueta(v);
  assert.match(e, /autorizaci/i, 'tiene que nombrar la autorizacion previa: ' + e);
  assert.ok(!/actualizar la/i.test(e), 'y no mezclarla con lo otro: ' + e);
});

test('manda el despacho de Pepe, y el codigo del agente queda de referencia', () => {
  const d = datos({ imports: [impBase({ season: 'Septiembre 2026', operacion: '20/11/2026 (00172367)' })] });
  const t = textos(tarjeta(d, hilo()));
  const titulo = t.find(x => /Boss/.test(x) && /Septiembre 2026/.test(x));
  assert.ok(titulo, 'el titulo tiene que nombrar la marca y la temporada: ' + JSON.stringify(t.slice(0, 8)));
  assert.ok(!/CMI187/.test(titulo), 'el codigo del agente no va en el titulo: ' + titulo);
  const j = t.join('\n');
  assert.match(j, /20\/11\/2026 \(00172367\)/, 'el despacho se nombra como lo nombra Pepe: fecha (factura)');
  assert.match(j, /CMI187/, 'el codigo del agente sigue estando, de referencia');
  assert.match(j, /CMI187 llegada/, 'y el asunto del correo tambien');
});
