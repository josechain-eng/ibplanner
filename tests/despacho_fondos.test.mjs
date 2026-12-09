// /despacho-fondos (POST y GET): fondos para desaduanizar por operacion.
// Worker real, KV falso, sin red. Contrato: KV despfondos:<syncKey>.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const SRC = fs.readFileSync(path.join(import.meta.dirname, '..', 'worker.js'), 'utf8');

async function cargar() {
  const tmp = path.join(import.meta.dirname, '.worker_despfondos_test.mjs');
  fs.writeFileSync(tmp, SRC);
  try { return (await import('file://' + tmp + '?t=' + Date.now())).default; }
  finally { fs.unlinkSync(tmp); }
}

function entorno() {
  const kv = new Map();
  kv.set('data:lbp_x', JSON.stringify({}));
  return {
    kv,
    LBP_KV: {
      list: async op => ({ keys: [...kv.keys()].filter(n => n.indexOf((op && op.prefix) || '') === 0).map(n => ({ name: n })) }),
      get: async k => (kv.has(k) ? kv.get(k) : null),
      put: async (k, v) => { kv.set(k, v); },
    },
  };
}

const W = await cargar();
const get = async (env, q) => (await W.fetch(new Request('https://w.test' + q), env)).json();
const post = async (env, body) => (await W.fetch(new Request('https://w.test/despacho-fondos', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), env)).json();

const op = (n, extra) => Object.assign({ operacion: n, aduanaBs: 1000, otrosBs: 200, totalBs: 1200, tc: 6.96,
  nivel: 'FIRME', calculadoEl: '2026-12-09' }, extra || {});


const K = 'despfondos:lbp_x';
const rechaza = async (ops, patron) => {
  const env = entorno();
  const r = await post(env, { key: 'lbp_x', operaciones: ops });
  assert.ok(r.error, 'debia rechazar: ' + JSON.stringify(ops).slice(0, 80));
  if (patron) assert.match(r.error, patron);
  assert.equal(env.kv.has(K), false, 'no debe guardar nada');
};
const guarda = async (ops) => {
  const env = entorno();
  const r = await post(env, { key: 'lbp_x', operaciones: ops });
  assert.equal(r.ok, true, JSON.stringify(r));
  return { env, r, op: JSON.parse(env.kv.get(K)).operaciones };
};

test('guarda y sirve las operaciones con la forma del contrato', async () => {
  const env = entorno();
  await post(env, { key: 'lbp_x', operaciones: [op('Mango oct-26'), op('CK FW27', { nivel: 'SUPUESTO' })] });
  const g = await get(env, '/despacho-fondos?key=lbp_x');
  assert.deepEqual(g.operaciones.map(o => o.operacion), ['Mango oct-26', 'CK FW27']);
  assert.equal(typeof g.actualizado, 'string');
});
test('nivel SUPUESTO se conserva como SUPUESTO', async () => {
  assert.equal((await guarda([op('A', { nivel: 'SUPUESTO' })])).op[0].nivel, 'SUPUESTO');
});
for (const n of ['firme', 'ESTIMADO', '', undefined, null, 1]) {
  test('rechaza nivel ' + String(n), () => rechaza([op('A', { nivel: n })], /nivel/));
}
test('rechaza 41 operaciones', () => rechaza(Array.from({ length: 41 }, (_, i) => op('Op ' + i)), /40/));
test('acepta exactamente 40 operaciones', async () => {
  assert.equal((await guarda(Array.from({ length: 40 }, (_, i) => op('Op ' + i)))).op.length, 40);
});
test('una operacion sin despacho vinculado se guarda igual y se sirve', async () => {
  const env = entorno();
  await post(env, { key: 'lbp_x', operaciones: [op('Operacion sin embarque')] });
  assert.equal((await get(env, '/despacho-fondos?key=lbp_x')).operaciones[0].operacion, 'Operacion sin embarque');
});
test('key inexistente en POST: 200 con error y no guarda', async () => {
  const env = entorno();
  const res = await W.fetch(new Request('https://w.test/despacho-fondos', { method: 'POST',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: 'otra', operaciones: [op('A')] }) }), env);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).error, 'Key no valida');
  assert.equal(env.kv.has('despfondos:otra'), false);
});
test('POST sin key: Falta key', async () => {
  assert.equal((await post(entorno(), { operaciones: [op('A')] })).error, 'Falta key');
});
test('GET con key invalida: error y lista vacia', async () => {
  const g = await get(entorno(), '/despacho-fondos?key=otra');
  assert.equal(g.error, 'Key no valida');
  assert.deepEqual(g.operaciones, []);
});
test('GET sin datos devuelve lista vacia', async () => {
  assert.deepEqual((await get(entorno(), '/despacho-fondos?key=lbp_x')).operaciones, []);
});
test('operaciones que no es lista se rechaza', () => rechaza('x', /lista/));

// nombre
test('rechaza nombre vacio', () => rechaza([op('')], /nombre/));
test('rechaza nombre solo espacios', () => rechaza([op('   ')], /nombre/));
test('rechaza nombre que no es texto', () => rechaza([op(42)], /nombre/));
test('rechaza nombre de mas de 120 caracteres', () => rechaza([op('x'.repeat(121))], /largo/));
test('acepta nombre de 120 caracteres', async () => { assert.equal((await guarda([op('x'.repeat(120))])).op.length, 1); });
test('el nombre se guarda sin espacios en los bordes', async () => {
  assert.equal((await guarda([op('  Mango  ')])).op[0].operacion, 'Mango');
});
test('el nombre colapsa espacios internos', async () => {
  assert.equal((await guarda([op('Mango    oct\t26')])).op[0].operacion, 'Mango oct 26');
});
test('el nombre pierde los caracteres de control', async () => {
  assert.equal((await guarda([op('Man\u0000go\u0007 \u001b[31moct')])).op[0].operacion, 'Mango [31moct');
});
test('un nombre solo de caracteres de control se rechaza', () => rechaza([op('\u0000\u0001')], /nombre/));
test('repetido exacto se rechaza', () => rechaza([op('A'), op('A')], /repetida/));
test('repetido por mayusculas se rechaza', () => rechaza([op('Mango'), op('mango')], /repetida/));
test('repetido por espacios internos se rechaza', () => rechaza([op('Mango oct'), op('Mango   oct')], /repetida/));
for (const n of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
  test('el nombre ' + n + ' no cuenta como repetido', async () => {
    assert.equal((await guarda([op(n), op('Otra')])).op.length, 2);
  });
}

// montos
test('rechaza monto no numerico', () => rechaza([op('A', { totalBs: 'mucho' })], /totalBs/));
test('rechaza monto null', () => rechaza([op('A', { aduanaBs: null })], /aduanaBs/));
test('rechaza monto infinito (1e999)', async () => {
  const env = entorno();
  const res = await W.fetch(new Request('https://w.test/despacho-fondos', { method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"key":"lbp_x","operaciones":[{"operacion":"A","aduanaBs":1e999,"otrosBs":0,"totalBs":1e999,"tc":6.96,"nivel":"FIRME","calculadoEl":"2026-12-09"}]}' }), env);
  assert.ok((await res.json()).error);
  assert.equal(env.kv.has(K), false);
});
test('rechaza aduanaBs negativo', () => rechaza([op('A', { aduanaBs: -1, otrosBs: 201, totalBs: 200 })], /aduanaBs/));
test('rechaza otrosBs negativo', () => rechaza([op('A', { otrosBs: -200, totalBs: 800 })], /otrosBs/));
test('rechaza tc cero', () => rechaza([op('A', { tc: 0 })], /tc/));
test('rechaza tc negativo', () => rechaza([op('A', { tc: -5 })], /tc/));
test('acepta montos en cero (operacion sin gastos)', async () => {
  assert.equal((await guarda([op('A', { aduanaBs: 0, otrosBs: 0, totalBs: 0 })])).op.length, 1);
});
test('rechaza totalBs que contradice sus componentes (no recalcula)', () =>
  rechaza([op('A', { aduanaBs: 1, otrosBs: 2, totalBs: 99, tc: 6.96 })], /totalBs/));
test('acepta totalBs dentro de la tolerancia de centavos', async () => {
  assert.equal((await guarda([op('A', { aduanaBs: 0.1, otrosBs: 0.2, totalBs: 0.3 })])).op.length, 1);
});
test('rechaza totalBs fuera de la tolerancia (5 centavos)', () =>
  rechaza([op('A', { aduanaBs: 100, otrosBs: 50, totalBs: 150.05 })], /totalBs/));
test('lo guardado conserva el total que mando el productor', async () => {
  assert.equal((await guarda([op('A', { aduanaBs: 100.004, otrosBs: 50, totalBs: 150 })])).op[0].totalBs, 150);
});

// calculadoEl
test('rechaza calculadoEl ausente (no estampa la hora del servidor)', () => rechaza([op('A', { calculadoEl: undefined })], /calculadoEl/));
test('rechaza calculadoEl vacio', () => rechaza([op('A', { calculadoEl: '' })], /calculadoEl/));
test('rechaza calculadoEl que no es fecha', () => rechaza([op('A', { calculadoEl: 'ayer' })], /calculadoEl/));
test('rechaza calculadoEl con fecha imposible', () => rechaza([op('A', { calculadoEl: '2026-02-31' })], /calculadoEl/));
test('rechaza calculadoEl con basura despues de la fecha', () => rechaza([op('A', { calculadoEl: '2026-12-09 <script>alert(1)</script>' })], /calculadoEl/));
test('rechaza calculadoEl con hora seguida de HTML', () => rechaza([op('A', { calculadoEl: '2026-12-09T10:00<b>x</b>' })], /calculadoEl/));
test('rechaza calculadoEl con hora de mas de 20 caracteres', () => rechaza([op('A', { calculadoEl: '2026-12-09T' + '1'.repeat(21) })], /calculadoEl/));
test('acepta calculadoEl AAAA-MM-DD y lo guarda tal cual', async () => {
  assert.equal((await guarda([op('A', { calculadoEl: '2026-12-09' })])).op[0].calculadoEl, '2026-12-09');
});
test('acepta calculadoEl con hora ISO', async () => {
  assert.equal((await guarda([op('A', { calculadoEl: '2026-12-09T10:30:00.000Z' })])).op[0].calculadoEl, '2026-12-09T10:30:00.000Z');
});

// forma guardada
test('descarta campos de mas (solo guarda los del contrato)', async () => {
  const o = (await guarda([op('A', { secreto: 'x', __proto__x: 1, extra: { a: 1 } })])).op[0];
  assert.deepEqual(Object.keys(o).sort(), ['aduanaBs', 'calculadoEl', 'nivel', 'operacion', 'otrosBs', 'tc', 'totalBs']);
});

// reemplazo, quitadas y respaldo
test('un POST reemplaza el conjunto anterior', async () => {
  const env = entorno();
  await post(env, { key: 'lbp_x', operaciones: [op('A'), op('B')] });
  await post(env, { key: 'lbp_x', operaciones: [op('C')] });
  assert.deepEqual((await get(env, '/despacho-fondos?key=lbp_x')).operaciones.map(o => o.operacion), ['C']);
});
test('el POST informa las quitadas', async () => {
  const env = entorno();
  await post(env, { key: 'lbp_x', operaciones: [op('A'), op('B'), op('C')] });
  const r = await post(env, { key: 'lbp_x', operaciones: [op('b'), op('D')] });
  assert.deepEqual(r.quitadas.sort(), ['A', 'C']);
});
test('primer POST: quitadas vacio', async () => {
  assert.deepEqual((await guarda([op('A')])).r.quitadas, []);
});
test('la lista vacia es legitima: guarda, y quitadas lista todo', async () => {
  const env = entorno();
  await post(env, { key: 'lbp_x', operaciones: [op('A'), op('B')] });
  const r = await post(env, { key: 'lbp_x', operaciones: [] });
  assert.equal(r.ok, true);
  assert.deepEqual(r.quitadas.sort(), ['A', 'B']);
  assert.deepEqual((await get(env, '/despacho-fondos?key=lbp_x')).operaciones, []);
});
test('antes de sobrescribir se conserva el conjunto anterior en :prev', async () => {
  const env = entorno();
  await post(env, { key: 'lbp_x', operaciones: [op('A'), op('B')] });
  await post(env, { key: 'lbp_x', operaciones: [op('C')] });
  assert.deepEqual(JSON.parse(env.kv.get(K + ':prev')).operaciones.map(o => o.operacion), ['A', 'B']);
});
test('un POST rechazado no toca ni el conjunto ni el respaldo', async () => {
  const env = entorno();
  await post(env, { key: 'lbp_x', operaciones: [op('A')] });
  const antes = env.kv.get(K);
  await post(env, { key: 'lbp_x', operaciones: [op('B', { nivel: 'x' })] });
  assert.equal(env.kv.get(K), antes);
  assert.equal(env.kv.has(K + ':prev'), false);
});

// frontera con el lector (analisis de despachos)
test('lo guardado coincide con lo que lee el analisis de despachos', async () => {
  // el lector, copiado de worker.js: se verifica que siga igual y se ejecuta sobre lo guardado
  const lector = "const lista = f ? (JSON.parse(f).operaciones || []) : [];\n" +
    "    operaciones = lista.map(function (o) { return o && o.operacion; }).filter(function (o) { return typeof o === 'string' && o; }).slice(0, 60);";
  assert.ok(SRC.includes(lector), 'el lector cambio: revisar el contrato despfondos');
  const { env } = await guarda([op('Mango oct-26'), op('CK FW27', { nivel: 'SUPUESTO' })]);
  const f = env.kv.get(K);
  const lista = f ? (JSON.parse(f).operaciones || []) : [];
  const operaciones = lista.map(function (o) { return o && o.operacion; }).filter(function (o) { return typeof o === 'string' && o; }).slice(0, 60);
  assert.deepEqual(operaciones, ['Mango oct-26', 'CK FW27']);
});
