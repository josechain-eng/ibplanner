// La bitacora de Despachos (despachoHechos): las citas literales de los correos.
// Va en _SYNC_LISTS, o sea que se sincroniza entre la Mac y el celular, asi que
// lo que se prueba aca es la CONVERGENCIA con la mezcla REAL de la app
// (_mergeCloudData extraida del HTML, no una copia): que no se pierda una cita,
// que dos dispositivos que recortan por separado elijan las mismas victimas, y
// que lo recortado no vuelva con la mezcla siguiente.
// Las citas hostiles (<img onerror>) se guardan tal cual: la seguridad esta en
// el renderizado (textContent), no aca.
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

// ---- la compuerta (real) ----
const win = {};
for (const nombre of ['window._despFecha = function', 'window._despHoyMs = function', 'window._despCanon = function', 'window._despRevisar = function',
  'window._despHash = function', 'window._despHechoId = function', 'window._despRecortar = function', 'window._despAplicar = function']) {
  new Function('window', corte(nombre, '\n};\n'))(win);
}

// ---- la mezcla (real): _SYNC_LISTS, las lapidas y _mergeCloudData ----
const store = {};
const prologo = 'var localStorage = { getItem: function(k){ return k in store ? store[k] : null; } };\nvar window = win;\n';
const SYNC_SRC = corte('var _SYNC_LISTS = [', '];');
const LAPIDAS_SRC = corte('window._pruneTombstones = function', '\n  };\n') + corte('window._mergeTombstones = function', '\n  };\n') +
  corte('window._tombstonesCambiaron = function', '\n  };\n') + corte('window._lbpRecordDel = function', '\n  };\n');
const MERGE_SRC = corte('function _mergeCloudData(local, cloud) {', '\n  }\n');
const { _mergeCloudData, _SYNC_LISTS } = new Function('store', 'win', prologo + SYNC_SRC + '\n' + LAPIDAS_SRC + '\n' + MERGE_SRC +
  '\nreturn {_mergeCloudData: _mergeCloudData, _SYNC_LISTS: _SYNC_LISTS};')(store, win);

// mezcla `local` con `cloud`; `cloudNuevo` decide cual de los dos es la base (el reloj global)
let reloj = 1000;
function mezclar(local, cloud, cloudNuevo) {
  const t = ++reloj;
  store.lbp_last_save = String(cloudNuevo ? t - 1 : t + 1);
  return _mergeCloudData(local, Object.assign({}, cloud, { _cloudSaveTime: t }));
}

const HOY = '2026-12-09';
const imp = () => ({ id: 'imp_1', clientId: 'cl', status: 'EN_TRÁNSITO', dateDispatch: '2026-11-20' });
const dispositivo = () => ({ imports: [imp()], despachoHechos: [], _deletedIds: {} });
const hecho = (m, tx, f) => ({ id: m, fecha: f || '2026-12-01', texto: tx });
// aplica hechos como lo hace la tarjeta y guarda TODO lo que el resultado manda guardar
function indexar(d, ref, hs) {
  const r = win._despAplicar(d, [{ ref, importId: 'imp_1', campos: {}, hechos: hs }], HOY);
  return Object.assign({}, d, { imports: r.imports, despachoHechos: r.despachoHechos, _deletedIds: r._deletedIds });
}
const ids = (d) => (d.despachoHechos || []).map(h => h.id).sort();
const dia = (n) => new Date(Date.UTC(2026, 5, 1 + n)).toISOString().slice(0, 10);   // 2026-06-01 + n (todo anterior a HOY)

// ---------------------------------------------------------------------------
test('despachoHechos esta en _SYNC_LISTS (la lista real, extraida del HTML)', () => {
  assert.ok(_SYNC_LISTS.includes('despachoHechos'));
  assert.equal(_SYNC_LISTS.filter(k => k === 'despachoHechos').length, 1);
});

test('la entrada es {id, embarque, msgId, fecha, texto} y el id NO es el Message-ID', () => {
  const d = indexar(dispositivo(), 'CMI187', [hecho('<abc@x>', 'ETA Arica 15/12')]);
  const e = d.despachoHechos[0];
  assert.deepEqual(Object.keys(e).sort(), ['embarque', 'fecha', 'id', 'msgId', 'texto']);
  assert.equal(e.msgId, '<abc@x>');
  assert.notEqual(e.id, '<abc@x>');
  assert.equal(e.id, win._despHechoId('CMI187', '<abc@x>', 'ETA Arica 15/12'));
});

test('el id es estable: valores fijos (si cambia el hash, la Mac y el celular dejan de coincidir)', () => {
  assert.equal(win._despHechoId('CMI187', '<abc@x>', 'ETA Arica 15/12'), win._despHechoId('CMI187', '<abc@x>', 'ETA Arica 15/12'));
  assert.equal(win._despHechoId('CMI187', '<abc@x>', 'ETA Arica 15/12'), 'dh_1yrmvrjm9h9-wqervixizw');
  assert.equal(win._despHechoId('IMP-052-26', 'm2', 'cita ñ \u0001 </script>'), 'dh_1ssec5o2yna-2c7sts8fw0q');
});

test('el id distingue embarque, correo y texto (el separador no se puede falsear)', () => {
  const base = win._despHechoId('CMI1', 'a', 'b');
  assert.notEqual(base, win._despHechoId('CMI2', 'a', 'b'));
  assert.notEqual(base, win._despHechoId('CMI1', 'x', 'b'));
  assert.notEqual(base, win._despHechoId('CMI1', 'a', 'c'));
  assert.notEqual(win._despHechoId('A', 'B\u0001C', 'D'), win._despHechoId('A\u0001B', 'C', 'D'));
});

test('un reindexado del correo (mismo contenido) no duplica la bitacora', () => {
  const hs = [hecho('m1', 'cita uno'), hecho('m1', 'cita dos'), hecho('m2', 'otra')];
  const d1 = indexar(dispositivo(), 'CMI187', hs);
  const d2 = indexar(d1, 'CMI187', hs);
  const d3 = indexar(d2, 'CMI187', hs.slice().reverse());
  assert.equal(d1.despachoHechos.length, 3);
  assert.deepEqual(ids(d3), ids(d1));
  assert.equal(d3.despachoHechos.length, 3);
});

test('un reindexado en OTRO dispositivo da los mismos ids y la mezcla no duplica', () => {
  const hs = [hecho('m1', 'cita uno'), hecho('m1', 'cita dos')];
  const A = indexar(dispositivo(), 'CMI187', hs);
  const B = indexar(dispositivo(), 'CMI187', hs);
  assert.deepEqual(ids(A), ids(B));
  for (const nuevo of [true, false]) {
    const m = mezclar(A, B, nuevo);
    assert.equal(m.despachoHechos.length, 2, 'cloudNuevo=' + nuevo);
  }
});

test('varias citas de un mismo correo se conservan todas en la mezcla (el id es unico)', () => {
  const A = indexar(dispositivo(), 'CMI187', [hecho('m1', 'uno'), hecho('m1', 'dos'), hecho('m1', 'tres')]);
  for (const nuevo of [true, false]) {
    const m = mezclar(A, dispositivo(), nuevo);
    assert.equal(m.despachoHechos.length, 3, 'cloudNuevo=' + nuevo);
    const m2 = mezclar(dispositivo(), A, nuevo);
    assert.equal(m2.despachoHechos.length, 3, 'inverso cloudNuevo=' + nuevo);
  }
});

test('dos correos distintos que citan la misma frase se conservan los dos', () => {
  const d = indexar(dispositivo(), 'CMI187', [hecho('m1', 'ETA 15/12'), hecho('m2', 'ETA 15/12')]);
  assert.equal(d.despachoHechos.length, 2);
  assert.equal(new Set(d.despachoHechos.map(h => h.id)).size, 2);
  assert.equal(mezclar(d, dispositivo(), true).despachoHechos.length, 2);
});

test('la misma cita de un correo en dos embarques son dos entradas', () => {
  let d = indexar(dispositivo(), 'CMI187', [hecho('m1', 'x')]);
  d = indexar(d, 'CMI188', [hecho('m1', 'x')]);
  assert.equal(d.despachoHechos.length, 2);
});

test('una cita hostil se guarda TAL CUAL y sobrevive la mezcla (la seguridad esta en el renderizado)', () => {
  const t = '<img src=x onerror=alert(1)> &amp; "q" \'s\' ' + '\u0000 ';
  const A = indexar(dispositivo(), 'CMI187', [hecho('m1', t)]);
  assert.equal(A.despachoHechos[0].texto, t);
  assert.equal(mezclar(dispositivo(), A, true).despachoHechos[0].texto, t);
  assert.equal(JSON.parse(JSON.stringify(A)).despachoHechos[0].texto, t);
});

// ---------- topes ----------
test('tope por embarque: 50, y lo mas viejo es lo que no se guarda', () => {
  const hs = []; for (let i = 0; i < 60; i++) hs.push(hecho('m' + i, 'c' + i, dia(i)));
  const d = indexar(dispositivo(), 'CMI187', hs);
  assert.equal(d.despachoHechos.length, 50);
  const fechas = d.despachoHechos.map(h => h.fecha);
  assert.equal(fechas[0], dia(59));
  assert.equal(fechas[49], dia(10));
  assert.ok(!d.despachoHechos.some(h => h.fecha < dia(10)));
});

test('tope por embarque: otro embarque no cuenta para el tope de este', () => {
  const a = [], b = [];
  for (let i = 0; i < 50; i++) { a.push(hecho('a' + i, 'c' + i, dia(i))); b.push(hecho('b' + i, 'c' + i, dia(i))); }
  let d = indexar(dispositivo(), 'CMI187', a);
  d = indexar(d, 'CMI188', b);
  assert.equal(d.despachoHechos.length, 100);
});

test('tope global: 800 en total, aunque cada embarque este por debajo de 50', () => {
  let d = dispositivo();
  for (let e = 0; e < 20; e++) {
    const hs = []; for (let i = 0; i < 50; i++) hs.push(hecho('e' + e + 'm' + i, 'c' + i, dia(e * 3 + i % 3)));
    d = indexar(d, 'CMI' + (100 + e), hs);
  }
  assert.equal(d.despachoHechos.length, 800);
  // se fueron las mas VIEJAS: los embarques CMI100-CMI103 (fechas disjuntas, los 4 mas viejos) y solo ellos
  const presentes = new Set(d.despachoHechos.map(h => h.embarque));
  assert.deepEqual([...presentes].sort(), Array.from({ length: 16 }, (_, k) => 'CMI' + (104 + k)));
  const lapidados = Object.keys(d._deletedIds);
  assert.equal(lapidados.length, 200);
  const esperados = new Set();
  for (let e = 0; e < 4; e++) for (let i = 0; i < 50; i++) esperados.add(win._despHechoId('CMI' + (100 + e), 'e' + e + 'm' + i, 'c' + i));
  assert.deepEqual(lapidados.sort(), [...esperados].sort());
});

test('lo recortado deja lapida; lo que se guarda no', () => {
  const hs = []; for (let i = 0; i < 55; i++) hs.push(hecho('m' + i, 'c' + i, dia(i)));
  const d = indexar(dispositivo(), 'CMI187', hs);
  assert.equal(Object.keys(d._deletedIds).length, 5);
  for (const h of d.despachoHechos) assert.equal(d._deletedIds[h.id], undefined);
  for (const v of Object.values(d._deletedIds)) assert.equal(typeof v, 'number');
});

test('un hecho nuevo que entra y se recorta en el mismo paso no figura como aplicado', () => {
  const hs = []; for (let i = 0; i < 50; i++) hs.push(hecho('m' + i, 'c' + i, dia(100 + i)));
  const d = indexar(dispositivo(), 'CMI187', hs);
  const r = win._despAplicar(d, [{ ref: 'CMI187', importId: 'imp_1', campos: {}, hechos: [hecho('viejo', 'muy viejo', '2026-01-01')] }], HOY);
  assert.equal(r.aplicadas.length, 0);
  assert.equal(r.despachoHechos.length, 50);
  assert.ok(r._deletedIds[win._despHechoId('CMI187', 'viejo', 'muy viejo')]);
});

test('_despRecortar es determinista, idempotente y no muta', () => {
  const lista = []; for (let i = 0; i < 70; i++) lista.push({ id: 'x' + i, embarque: 'CMI1', msgId: 'm', fecha: dia(i % 7), texto: 't' + i });
  const copia = JSON.stringify(lista);
  const r1 = win._despRecortar(lista, {}, 5);
  assert.equal(JSON.stringify(lista), copia);
  const barajada = lista.slice().reverse();
  const r2 = win._despRecortar(barajada, {}, 9);
  assert.deepEqual(r1.lista.map(x => x.id), r2.lista.map(x => x.id));
  assert.deepEqual(Object.keys(r1.deletedIds).sort(), Object.keys(r2.deletedIds).sort());
  const r3 = win._despRecortar(r1.lista, r1.deletedIds, 99);
  assert.deepEqual(r3.lista, r1.lista);
  assert.deepEqual(r3.deletedIds, r1.deletedIds);
  assert.equal(r3.recortados.length, 0);
});

test('_despRecortar no re-sella una lapida que ya existe', () => {
  const lista = []; for (let i = 0; i < 51; i++) lista.push({ id: 'x' + i, embarque: 'CMI1', fecha: dia(i), texto: 't' });
  const r = win._despRecortar(lista, { x0: 123 }, 999);
  assert.equal(r.deletedIds.x0, 123);
});

test('_despRecortar: entradas sin id o basura no se pierden ni rompen', () => {
  const r = win._despRecortar([null, 5, { embarque: 'X', fecha: '2026-01-01' }, { id: 'a', embarque: 'X', fecha: '2026-01-02', texto: 't' }], null, 1);
  assert.equal(r.lista.length, 4);
  assert.deepEqual(win._despRecortar(null, null, 1).lista, []);
  assert.deepEqual(win._despRecortar(undefined, undefined, 1).deletedIds, {});
});

// ---------- convergencia con la mezcla real ----------
test('una entrada creada en un dispositivo sobrevive la mezcla con el otro, en los dos sentidos', () => {
  const A = indexar(dispositivo(), 'CMI187', [hecho('mA', 'de la Mac')]);
  const B = indexar(dispositivo(), 'CMI188', [hecho('mB', 'del celular')]);
  for (const nuevo of [true, false]) {
    const ab = mezclar(A, B, nuevo), ba = mezclar(B, A, nuevo);
    for (const m of [ab, ba]) assert.deepEqual(m.despachoHechos.map(h => h.texto).sort(), ['de la Mac', 'del celular'], 'cloudNuevo=' + nuevo);
  }
});

test('dos dispositivos que recortan por separado llegan al MISMO resultado', () => {
  // 60 citas del mismo embarque, repartidas con solape entre la Mac y el celular
  const todas = []; for (let i = 0; i < 60; i++) todas.push(hecho('m' + i, 'c' + i, dia(i)));
  const A = indexar(dispositivo(), 'CMI187', todas.slice(0, 40).concat(todas.slice(50)));   // 0-39 y 50-59
  const B = indexar(dispositivo(), 'CMI187', todas.slice(20));                              // 20-59 (recorta)
  assert.ok(Object.keys(B._deletedIds).length === 0);   // 40 citas: nadie recorta aun
  const A2 = indexar(A, 'CMI187', todas.slice(40, 50));  // la Mac se pone al dia: 60 -> recorta 10
  assert.equal(A2.despachoHechos.length, 50);
  for (const nuevo of [true, false]) {
    const a = win._despRecortar(mezclar(A2, B, nuevo).despachoHechos, mezclar(A2, B, nuevo)._deletedIds, 1);
    const b = win._despRecortar(mezclar(B, A2, nuevo).despachoHechos, mezclar(B, A2, nuevo)._deletedIds, 2);
    assert.deepEqual(a.lista.map(h => h.id), b.lista.map(h => h.id), 'cloudNuevo=' + nuevo);
    assert.equal(a.lista.length, 50);
  }
});

test('una entrada recortada NO vuelve con la mezcla siguiente (en los dos sentidos)', () => {
  const todas = []; for (let i = 0; i < 60; i++) todas.push(hecho('m' + i, 'c' + i, dia(i)));
  const A = indexar(dispositivo(), 'CMI187', todas);                  // recorta 10
  const sinRecortar = dispositivo(); sinRecortar.despachoHechos = todas.map(h => ({
    id: win._despHechoId('CMI187', h.id, h.texto), embarque: 'CMI187', msgId: h.id, fecha: h.fecha, texto: h.texto }));   // el otro dispositivo, viejo
  assert.equal(A.despachoHechos.length, 50);
  for (const nuevo of [true, false]) {
    const m = mezclar(A, sinRecortar, nuevo), m2 = mezclar(sinRecortar, A, nuevo);
    for (const x of [m, m2]) {
      assert.equal(x.despachoHechos.length, 50, 'cloudNuevo=' + nuevo);
      assert.deepEqual(ids(x), ids(A));
    }
  }
});

test('el recorte no es un ciclo: tras mezclar, el recorte siguiente no cambia nada', () => {
  const todas = []; for (let i = 0; i < 60; i++) todas.push(hecho('m' + i, 'c' + i, dia(i)));
  const A = indexar(dispositivo(), 'CMI187', todas);
  const viejo = dispositivo(); viejo.despachoHechos = todas.map(h => ({ id: win._despHechoId('CMI187', h.id, h.texto), embarque: 'CMI187', msgId: h.id, fecha: h.fecha, texto: h.texto }));
  const m = mezclar(A, viejo, true);
  const r = win._despRecortar(m.despachoHechos, m._deletedIds, 1);
  assert.equal(r.recortados.length, 0);
  assert.deepEqual(r.deletedIds, m._deletedIds);
});

test('borrar UNA cita no borra las otras del mismo correo', () => {
  const A = indexar(dispositivo(), 'CMI187', [hecho('m1', 'uno'), hecho('m1', 'dos'), hecho('m1', 'tres')]);
  const B = JSON.parse(JSON.stringify(A));   // el celular las tiene todas
  const borrada = A.despachoHechos.find(h => h.texto === 'dos');
  const A2 = Object.assign({}, A, {
    despachoHechos: A.despachoHechos.filter(h => h.id !== borrada.id),
    _deletedIds: win._lbpRecordDel ? win._lbpRecordDel(A, borrada.id) : Object.assign({}, A._deletedIds, { [borrada.id]: Date.now() })
  });
  for (const nuevo of [true, false]) {
    for (const m of [mezclar(A2, B, nuevo), mezclar(B, A2, nuevo)]) {
      assert.deepEqual(m.despachoHechos.map(h => h.texto).sort(), ['tres', 'uno'], 'cloudNuevo=' + nuevo);
    }
  }
});

test('lo borrado a mano no vuelve ni con un reindexado completo del correo', () => {
  const hs = [hecho('m1', 'uno'), hecho('m1', 'dos')];
  const A = indexar(dispositivo(), 'CMI187', hs);
  const borrada = A.despachoHechos.find(h => h.texto === 'dos');
  const A2 = Object.assign({}, A, { despachoHechos: A.despachoHechos.filter(h => h.id !== borrada.id), _deletedIds: { [borrada.id]: Date.now() } });
  const A3 = indexar(A2, 'CMI187', hs);
  assert.deepEqual(A3.despachoHechos.map(h => h.texto), ['uno']);
});

test('un reindexado completo despues de recortar no duplica ni resucita lo recortado', () => {
  const todas = []; for (let i = 0; i < 60; i++) todas.push(hecho('m' + i, 'c' + i, dia(i)));
  const A = indexar(dispositivo(), 'CMI187', todas);
  const A2 = indexar(A, 'CMI187', todas);
  assert.deepEqual(ids(A2), ids(A));
  assert.deepEqual(A2._deletedIds, A._deletedIds);
  const B = indexar(dispositivo(), 'CMI187', todas);          // otro dispositivo, mismo reindexado
  assert.deepEqual(ids(B), ids(A));
  for (const nuevo of [true, false]) assert.equal(mezclar(A2, B, nuevo).despachoHechos.length, 50);
});

test('fuzz: dos dispositivos con altas, bajas y recortes al azar convergen y no pierden lo que corresponde', () => {
  let seed = 20261209;
  const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const EMBS = ['CMI187', 'CMI188', 'CMI189', 'IMP-052-26'];
  for (let ronda = 0; ronda < 60; ronda++) {
    const dev = [dispositivo(), dispositivo()];
    let nube = dispositivo();
    const agregadas = new Map();   // id -> {fecha, embarque}
    const borradasAMano = new Set();
    const sync = (i) => {
      const nuevo = rnd() < 0.5;
      let m = mezclar(dev[i], nube, nuevo);
      const r = win._despRecortar(m.despachoHechos, m._deletedIds, Date.now());
      m = Object.assign({}, m, { despachoHechos: r.lista, _deletedIds: r.deletedIds });
      dev[i] = m; nube = m;
    };
    const pasos = 8 + Math.floor(rnd() * 12);
    for (let p = 0; p < pasos; p++) {
      const i = Math.floor(rnd() * 2);
      const q = rnd();
      if (q < 0.6) {
        const emb = pick(EMBS), n = 1 + Math.floor(rnd() * (rnd() < 0.2 ? 90 : 12)), hs = [];
        for (let k = 0; k < n; k++) hs.push(hecho('r' + ronda + 'm' + Math.floor(rnd() * 40), 'c' + Math.floor(rnd() * 200), dia(Math.floor(rnd() * 150))));
        dev[i] = indexar(dev[i], emb, hs);
        for (const h of dev[i].despachoHechos) if (!agregadas.has(h.id)) agregadas.set(h.id, h);
        // lo que entro y se recorto en el mismo paso tambien cuenta como agregado
        // El id y el embarque se anotan con el ref CANONICO, que es con el que los arma el
        // codigo. Desde A10 (9-dic-2026) el canonico de IMP-052-26 es IMP-52-26, asi que anotar
        // el ref crudo daba otro id y otra cuenta para el tope de 50 por embarque.
        const can = win._despCanon(emb) || emb;
        for (const h of hs) { const id = win._despHechoId(can, h.id, h.texto); if (!agregadas.has(id)) agregadas.set(id, { id, embarque: can, fecha: h.fecha }); }
      } else if (q < 0.75 && dev[i].despachoHechos.length) {
        const x = pick(dev[i].despachoHechos);
        borradasAMano.add(x.id);
        dev[i] = Object.assign({}, dev[i], { despachoHechos: dev[i].despachoHechos.filter(h => h.id !== x.id), _deletedIds: Object.assign({}, dev[i]._deletedIds, { [x.id]: Date.now() }) });
      } else sync(i);
    }
    for (let k = 0; k < 4; k++) { sync(0); sync(1); }
    assert.deepEqual(ids(dev[0]), ids(dev[1]), 'ronda ' + ronda + ': no convergen');
    assert.deepEqual(ids(dev[0]), ids(nube));
    const L = dev[0].despachoHechos;
    assert.ok(L.length <= 800);
    const porEmb = {}; for (const h of L) porEmb[h.embarque] = (porEmb[h.embarque] || 0) + 1;
    for (const e of Object.keys(porEmb)) assert.ok(porEmb[e] <= 50, 'ronda ' + ronda + ' tope ' + e);
    assert.equal(new Set(L.map(h => h.id)).size, L.length, 'ids repetidos');
    for (const h of L) assert.equal(dev[0]._deletedIds[h.id], undefined, 'hay una entrada con lapida');
    // nada que nadie agrego
    for (const h of L) assert.ok(agregadas.has(h.id), 'una entrada que nadie agrego');
    // sin perdida: lo que esta entre las 50 mas nuevas de su embarque (entre TODAS las agregadas) y no se borro a mano, esta
    const comp = (p, q) => p.fecha !== q.fecha ? (p.fecha < q.fecha ? 1 : -1) : (p.id < q.id ? -1 : 1);
    const todas = [...agregadas.values()].map(h => Object.assign({ id: h.id }, h)).sort(comp);
    const cuenta = {};
    const seguras = todas.filter(h => { cuenta[h.embarque] = (cuenta[h.embarque] || 0) + 1; return cuenta[h.embarque] <= 50; }).slice(0, 800);
    const presentes = new Set(ids(dev[0]));
    for (const h of seguras) if (!borradasAMano.has(h.id)) assert.ok(presentes.has(h.id), 'ronda ' + ronda + ': se perdio una cita que no debia');
  }
});

// ---------- peso ----------
test('el peso de la bitacora llena (800 entradas con citas de 200 caracteres) cabe holgado', () => {
  let d = dispositivo();
  for (let e = 0; e < 16; e++) {
    const hs = []; for (let i = 0; i < 50; i++) hs.push(hecho('<mensaje-' + e + '-' + i + '@mail.ejemplo.com>', ('cita ' + i + ' ').padEnd(200, 'x'), dia(e * 5 + i % 5)));
    d = indexar(d, 'CMI' + (100 + e), hs);
  }
  assert.equal(d.despachoHechos.length, 800);
  const bytes = Buffer.byteLength(JSON.stringify(d.despachoHechos));
  assert.ok(bytes < 400 * 1024, 'pesa ' + bytes);
});

test('el peso de las lapidas de lo recortado (1000 recortadas) es chico', () => {
  let d = dispositivo();
  for (let e = 0; e < 36; e++) {
    const hs = []; for (let i = 0; i < 50; i++) hs.push(hecho('<mensaje-' + e + '-' + i + '@mail.ejemplo.com>', 'c' + i, dia(e * 3 + i % 3)));
    d = indexar(d, 'CMI' + (100 + e), hs);
  }
  assert.equal(d.despachoHechos.length, 800);
  assert.equal(Object.keys(d._deletedIds).length, 1000);   // 1800 aplicadas - 800
  const bytes = Buffer.byteLength(JSON.stringify(d._deletedIds));
  assert.ok(bytes > 30 * 1024 && bytes < 100 * 1024, 'pesan ' + bytes);
});

// ---------- huecos que encontro la mutacion ----------
test('_despRecortar: la lapida lleva la hora que se le pasa; sin hora (o ilegible) usa el reloj', () => {
  const lista = []; for (let i = 0; i < 51; i++) lista.push({ id: 'x' + i, embarque: 'CMI1', fecha: dia(i), texto: 't' });
  assert.equal(win._despRecortar(lista, {}, 4242).deletedIds.x0, 4242);
  for (const mala of [undefined, null, NaN, Infinity, 'x', {}]) {
    const antes = Date.now();
    const v = win._despRecortar(lista, {}, mala).deletedIds.x0;
    assert.ok(typeof v === 'number' && v >= antes && v <= Date.now(), String(mala));
  }
});

test('_despRecortar no muta las lapidas que recibe', () => {
  const lista = []; for (let i = 0; i < 51; i++) lista.push({ id: 'x' + i, embarque: 'CMI1', fecha: dia(i), texto: 't' });
  const dels = { otra: 1 };
  const r = win._despRecortar(lista, dels, 5);
  assert.deepEqual(dels, { otra: 1 });
  assert.equal(r.deletedIds.otra, 1);
  assert.notEqual(r.deletedIds, dels);
});

test('_despRecortar: una entrada cuyo id no es texto no cuenta para los topes ni se recorta', () => {
  const lista = [{ id: 7, embarque: 'CMI1', fecha: '2020-01-01', texto: 'raro' }];
  for (let i = 0; i < 50; i++) lista.push({ id: 'x' + i, embarque: 'CMI1', fecha: dia(i), texto: 't' });
  const r = win._despRecortar(lista, {}, 5);
  assert.equal(r.lista.length, 51);
  assert.deepEqual(r.deletedIds, {});
});

test('un hecho nuevo recortado en el mismo paso no se lleva por delante lo aplicado a los campos', () => {
  const hs = []; for (let i = 0; i < 50; i++) hs.push(hecho('m' + i, 'c' + i, dia(100 + i)));
  const d = indexar(dispositivo(), 'CMI187', hs);
  const r = win._despAplicar(d, [{ ref: 'CMI187', importId: 'imp_1', campos: { etaArica: '2026-12-15' }, hechos: [hecho('viejo', 'muy viejo', '2026-01-01'), hecho('nuevo', 'mas nuevo que todos', '2026-12-08')] }], HOY);
  const cam = r.aplicadas.filter(x => x.campo === 'etaArica');
  assert.equal(cam.length, 1);
  assert.deepEqual(r.aplicadas.filter(x => x.hecho).map(x => x.hecho), ['nuevo']);
});

// ---------- ronda 1 de revision ----------
test('el orden de los topes: primero por embarque, despues el global (900 + 50 = 100, no 86)', () => {
  // X: 900 citas NUEVAS; Y: 50 citas mas VIEJAS. Con el global primero, las 800 mas nuevas
  // son todas de X y Y se pierde entera; el orden correcto guarda 50 de X y las 50 de Y.
  const X = [], Y = [];
  for (let i = 0; i < 900; i++) X.push({ id: 'x' + i, embarque: 'X', fecha: dia(300 + i % 100), texto: 't' });
  for (let i = 0; i < 50; i++) Y.push({ id: 'y' + i, embarque: 'Y', fecha: dia(i % 10), texto: 't' });
  const r = win._despRecortar(X.concat(Y), {}, 1);
  assert.equal(r.lista.length, 100);
  assert.equal(r.lista.filter(h => h.embarque === 'Y').length, 50);
  assert.equal(r.lista.filter(h => h.embarque === 'X').length, 50);
  assert.equal(Object.keys(r.deletedIds).length, 850);
});

test('el recorte es MONOTONO: lo que sale de un subconjunto sale de cualquier conjunto mayor', () => {
  // es el argumento de seguridad del diseno: una lapida nunca cae sobre algo que
  // pertenece al top de la union de todos los dispositivos
  let seed = 777;
  const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let ronda = 0; ronda < 150; ronda++) {
    const mayor = [], nEmb = 1 + Math.floor(rnd() * 25), n = 100 + Math.floor(rnd() * 1500);
    for (let i = 0; i < n; i++) mayor.push({ id: 'i' + i, embarque: 'E' + Math.floor(rnd() * nEmb), fecha: dia(Math.floor(rnd() * 25)), texto: 't' });
    const p = rnd() * 0.9;
    const sub = mayor.filter(() => rnd() > p);
    const rSub = win._despRecortar(sub, {}, 1), rMay = win._despRecortar(mayor, {}, 1);
    const sobreviveMayor = new Set(rMay.lista.map(h => h.id));
    for (const h of rSub.recortados) assert.ok(!sobreviveMayor.has(h.id), 'ronda ' + ronda + ': ' + h.id + ' salio del subconjunto y sobrevive en el mayor');
    // y entonces la lapida del subconjunto nunca cae sobre una entrada del top del mayor
    for (const id of Object.keys(rSub.deletedIds)) assert.ok(!sobreviveMayor.has(id), 'ronda ' + ronda);
  }
});

test('un embarque llamado __proto__ (sale del asunto de un correo) no se recorta ni se lapida', () => {
  const lista = []; for (let i = 0; i < 5; i++) lista.push({ id: 'p' + i, embarque: '__proto__', fecha: dia(i), texto: 't' });
  for (const nombre of ['constructor', 'toString', 'hasOwnProperty']) lista.push({ id: 'q' + nombre, embarque: nombre, fecha: dia(1), texto: 't' });
  const r = win._despRecortar(lista, {}, 1);
  assert.equal(r.lista.length, 8);
  assert.deepEqual(r.deletedIds, {});
  // por la compuerta completa
  const d = indexar(dispositivo(), '__proto__', [hecho('m1', 'a'), hecho('m2', 'b')]);
  assert.equal(d.despachoHechos.length, 2);
  assert.deepEqual(d._deletedIds, {});
});

test('un ref que no es un codigo canonico: el reindexado no duplica y el tope de 50 tambien rige', () => {
  const hs = []; for (let i = 0; i < 60; i++) hs.push(hecho('m' + i, 'c' + i, dia(i)));
  for (const ref of ['cotizacion aerea 8 pallets', 'IMP-009', 'CMI 187 parcial']) {
    const d1 = indexar(dispositivo(), ref, hs);
    const d2 = indexar(d1, ref, hs);
    const d3 = indexar(d2, ref, hs.slice().reverse());
    assert.equal(d1.despachoHechos.length, 50, ref);
    assert.deepEqual(ids(d3), ids(d1), ref);
    assert.deepEqual(d3._deletedIds, d1._deletedIds, ref);
  }
});

test('el mismo codigo escrito de otra forma (cmi 187, CMI-187) es el mismo embarque: una sola entrada', () => {
  let d = indexar(dispositivo(), 'CMI187', [hecho('m1', 'x')]);
  d = indexar(d, 'cmi 187', [hecho('m1', 'x')]);
  d = indexar(d, 'CMI-187', [hecho('m1', 'x')]);
  assert.equal(d.despachoHechos.length, 1);
  assert.equal(d.despachoHechos[0].embarque, 'CMI187');
});

test('_despRecortar con una lista que no es lista (blob corrupto) no tira excepcion', () => {
  for (const mala of ['abc', 5, {}, { length: 3 }, true, () => 1]) {
    const r = win._despRecortar(mala, {}, 1);
    assert.deepEqual(r.lista, [], String(mala));
    assert.deepEqual(r.deletedIds, {});
  }
});

test('_despAplicar con una bitacora que no es lista (blob corrupto) no tira excepcion', () => {
  for (const mala of ['abc', 5, {}, true]) {
    const r = win._despAplicar({ imports: [imp()], despachoHechos: mala }, [{ ref: 'CMI187', importId: 'imp_1', campos: {}, hechos: [hecho('m', 't')] }], HOY);
    assert.equal(r.despachoHechos.length, 1);
  }
});

test('el recorte es MONOTONO tambien en el tope GLOBAL (pares dirigidos: subconjunto de 800 a 1000, mayor de 850 a 1300)', () => {
  // el tope por embarque casi no muerde aqui (round-robin en 40 embarques: <= 33 por embarque);
  // el que muerde es el global, en el subconjunto Y en el mayor
  let seed = 4242;
  const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;
  let globalMuerdeEnSub = 0;
  for (let ronda = 0; ronda < 150; ronda++) {
    const nMay = 850 + Math.floor(rnd() * 450);                       // 850 a 1299
    const nSub = Math.min(nMay, 800 + Math.floor(rnd() * 201));      // 800 a 1000
    const mayor = [];
    for (let i = 0; i < nMay; i++) mayor.push({ id: 'i' + i, embarque: 'E' + (i % 40), fecha: dia(Math.floor(rnd() * 200)), texto: 't' });
    const idx = mayor.map((_, i) => i).sort(() => rnd() - 0.5).slice(0, nSub);
    const sub = idx.sort((a, b) => a - b).map(i => mayor[i]);
    const rSub = win._despRecortar(sub, {}, 1), rMay = win._despRecortar(mayor, {}, 1);
    if (rSub.lista.length === 800 && nSub > 800) globalMuerdeEnSub++;
    const sobreviveMayor = new Set(rMay.lista.map(h => h.id));
    for (const h of rSub.recortados) assert.ok(!sobreviveMayor.has(h.id), 'ronda ' + ronda + ' (' + nSub + '/' + nMay + '): ' + h.id);
    assert.ok(rMay.lista.length <= 800 && rSub.lista.length <= 800);
  }
  assert.ok(globalMuerdeEnSub >= 100, 'el global debe morder en el subconjunto: ' + globalMuerdeEnSub);
});
