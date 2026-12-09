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
for (const n of ['_despFecha', '_despHoyMs', '_despHash', '_despHechoId', '_despRecortar', '_despRevisar', '_despValidar', '_despAplicar',
  '_despItems', '_despAccion', '_despVista', '_despGuardar', '_despPatch']) {
  new Function('window', '_impAutoriz', corte('window.' + n + ' = function', '\n};\n'))(win, _impAutoriz);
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

// ---- React de mentira: createElement devuelve el arbol; useState sale de una cola ----
function render(data, estados, extra) {
  const cola = estados.slice();
  const stub = { createElement: (type, props, ...kids) => ({ type, props: props || {}, kids: kids.flat(Infinity) }) };
  const useState = (ini) => { const v = cola.length ? cola.shift() : ini; return [v === undefined ? ini : v, () => {}]; };
  const Comp = new Function('React', 'useState', 'useEffect', 'window', 'localStorage', 'fetch', '_impHoy', BLOQUE + '\nreturn DespachosCorreo;')(
    stub, useState, () => {}, win, { getItem: () => '' }, () => {}, _impHoy);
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
  assert.ok(t.includes('despacho del 2026-11-20'));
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
  assert.ok(t.includes(HOSTIL + 'A'), 'el asunto no sale como texto');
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
  const t = textos(render(d, ['', it, '', null])).join('\n');
  assert.ok(t.includes('CMI100') && t.includes('CMI187'), 'el aviso no nombra los dos codigos: ' + t);
  assert.ok(t.includes('no se escribió nada'), 'no dice que no se aplico nada');
  const forzar = nodos(render(d, ['', it, '', null])).filter(n => n.type === 'input' && String(n.props.onChange).includes('forzar'));
  assert.equal(forzar.length, 1, 'falta el control para confirmar el vinculo');
  assert.equal(forzar[0].props.checked, false, 'forzar no puede nacer tildado');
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
  assert.ok(/setData\(function\(prev\)\{\s*return window\._despPatch\(prev,\s*window\._despGuardar\(prev,\s*items,\s*hoy\)\.patch\);\s*\}\)/.test(BLOQUE));
  const parche = corte('window._despPatch = function', '\n};\n');
  for (const k of ['imports', 'despachoHechos', '_deletedIds']) assert.ok(parche.includes(k + ':patch.' + k), k);
});

// ---------- 7. autorizacion: el flujo no depende de ella ----------
test('el flujo no depende de autorizacion ni autorizacionFecha', () => {
  const src = BLOQUE + corte('window._despItems = function', '\n};\n') + corte('window._despAccion = function', '\n};\n') +
    corte('window._despVista = function', '\n};\n') + corte('window._despGuardar = function', '\n};\n');
  assert.ok(!/autorizacion/i.test(src), 'la tarjeta nombra la autorizacion como campo');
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
function montar(data, estados, { url = 'https://w.test', key = 'k 1', respuesta, falla } = {}) {
  const cola = estados.slice(), sets = [], efectos = [], fetches = [], setDatas = [];
  let n = 0;
  const stub = { createElement: (type, props, ...kids) => ({ type, props: props || {}, kids: kids.flat(Infinity) }) };
  const useState = (ini) => { const k = n++; const v = cola.length ? cola.shift() : ini; return [v === undefined ? ini : v, (x) => sets.push([k, x])]; };
  const w = Object.assign(Object.create(win), { LBP_WORKER_URL: url });
  const fetchStub = (u) => { fetches.push(u); return falla ? Promise.reject(new Error('x')) : Promise.resolve({ json: () => Promise.resolve(respuesta) }); };
  const Comp = new Function('React', 'useState', 'useEffect', 'window', 'localStorage', 'fetch', '_impHoy', BLOQUE + '\nreturn DespachosCorreo;')(
    stub, useState, (f) => efectos.push(f), w, { getItem: () => key }, fetchStub, _impHoy);
  const arbol = Comp({ data, setData: (f) => setDatas.push(f), hoy: HOY });
  return { arbol, sets, efectos, fetches, setDatas };
}
const espera = () => new Promise(r => setTimeout(r, 0));

test('al abrir, trae /despacho-updates con la clave codificada y sin refresh', async () => {
  const d = datos();
  const m = montar(d, ['cargando'], { respuesta: res(hilo()) });
  assert.equal(m.efectos.length, 1);
  m.efectos[0]();
  await espera();
  assert.deepEqual(m.fetches, ['https://w.test/despacho-updates?key=k%201']);
  const items = m.sets.filter(x => x[0] === 1).map(x => x[1]);
  assert.deepEqual(items, [win._despItems(res(hilo()), d, HOY)]);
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
  const casos = [[{ error: 'Key no valida', hilos: [] }, 'Key no valida'], [null, 'No pude leer los correos de despachos.'],
    [{ hilos: [], error: '' }, null]];
  for (const [respuesta, msg] of casos.slice(0, 2)) {
    const m = montar(datos(), ['cargando'], { respuesta });
    m.efectos[0](); await espera();
    assert.deepEqual(m.sets.filter(x => x[0] === 1), [[1, null]]);
    assert.equal(m.sets.filter(x => x[0] === 2).pop()[1], msg);
    assert.equal(m.sets.filter(x => x[0] === 0).pop()[1], '');
  }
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

test('Guardar escribe con _despPatch sobre prev, muestra el resultado y vacia las propuestas', () => {
  const d = datos();
  const items = win._despItems(res(hilo()), d, HOY);
  const m = montar(d, ['', items, '', null]);
  const btn = nodos(m.arbol).filter(n => n.type === 'button')[0];
  assert.equal(btn.props.disabled, false);
  assert.deepEqual(btn.kids, ['Guardar 1']);
  btn.props.onClick();
  assert.equal(m.setDatas.length, 1);
  const prev = Object.assign({}, d, { tasks: ['t'] });
  const sig = m.setDatas[0](prev);
  const esperado = win._despPatch(prev, win._despGuardar(prev, items, HOY).patch);
  assert.deepEqual(sig, esperado);
  assert.equal(sig.imports[0].etaArica, '2026-12-20');
  assert.deepEqual(sig.tasks, ['t']);
  assert.deepEqual(m.sets.filter(x => x[0] === 1), [[1, null]]);
  assert.deepEqual(m.sets.filter(x => x[0] === 3), [[3, win._despGuardar(d, items, HOY)]]);
});

test('Guardar queda deshabilitado sin nada tildado, y sin tilde no se escribe nada', () => {
  const d = datos();
  const items = win._despItems(res(hilo()), d, HOY).map(x => Object.assign(x, { incluir: false }));
  const m = montar(d, ['', items, '', null]);
  const btn = nodos(m.arbol).filter(n => n.type === 'button')[0];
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

test('la fila muestra la tienda, el asunto, los campos propuestos, la fecha de la cita y la fecha del despacho', () => {
  const d = datos();
  const t = textos(tarjeta(d, hilo({ asunto: 'ASUNTO-UNICO' }))).join('\n');
  assert.ok(t.includes('Boss · CMI187'), t);
  assert.ok(t.includes('ASUNTO-UNICO'));
  assert.ok(t.includes('etaArica: 2026-12-20'));
  assert.ok(t.includes('2026-12-01'), 'falta la fecha de la cita');
  assert.ok(t.includes('despacho del 2026-11-20'));
  // sin la tienda en la lista de clientes, igual se muestra el codigo
  const sinCli = textos(tarjeta(Object.assign(datos(), { clients: [] }), hilo())).join('\n');
  assert.ok(sinCli.includes('CMI187') && !sinCli.includes('Boss ·') && !sinCli.includes(' · CMI187'));
  assert.ok(textos(tarjeta(Object.assign(datos(), { clients: undefined }), hilo())).join('\n').includes('CMI187'));
  assert.ok(textos(tarjeta(Object.assign(datos(), { clients: [{ id: 'cl_boss', name: 'Pepe' }] }), hilo())).join('\n').includes('Pepe · CMI187'));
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
  assert.ok(sinNombre.includes(' · CMI187'), JSON.stringify(sinNombre));
  assert.ok(!sinNombre.some(x => /^\S.* · CMI187$/.test(x)), 'sin nombre no se inventa uno: ' + JSON.stringify(sinNombre));
  const sinEvid = textos(tarjeta(datos(), hilo({ vinculo: { importId: 'imp_1', porque: '' } }))).join('\n');
  assert.ok(sinEvid.includes(': sin evidencia'));
  const sinFecha = datos({ imports: [impBase({ dateDispatch: '' })] });
  assert.ok(!textos(tarjeta(sinFecha, hilo())).join('\n').includes('despacho del'), 'sin fecha de despacho no hay parentesis');
});

test('una cita sin fecha se muestra sin el guion de fecha', () => {
  const d = datos();
  const it = win._despItems(res(hilo()), d, HOY);
  it[0].hechos = [{ texto: 'sin fecha' }];
  const t = textos(render(d, ['', it, '', null]));
  assert.ok(t.includes('“sin fecha”'), JSON.stringify(t));
});
