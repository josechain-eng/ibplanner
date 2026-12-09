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

test('guarda y sirve las operaciones con la forma del contrato', async () => {
  const env = entorno();
  const r = await post(env, { key: 'lbp_x', operaciones: [op('Mango oct-26'), op('CK FW27', { nivel: 'SUPUESTO' })] });
  assert.equal(r.ok, true);
  assert.ok(env.kv.has('despfondos:lbp_x'));
  const g = await get(env, '/despacho-fondos?key=lbp_x');
  assert.equal(g.operaciones.length, 2);
  assert.equal(g.operaciones[1].nivel, 'SUPUESTO');
  assert.equal(g.operaciones[0].operacion, 'Mango oct-26');
  assert.equal(typeof g.actualizado, 'string');
});

test('rechaza nivel fuera de FIRME|SUPUESTO', async () => {
  const env = entorno();
  for (const n of ['firme', 'ESTIMADO', '', undefined, null]) {
    const r = await post(env, { key: 'lbp_x', operaciones: [op('A', { nivel: n })] });
    assert.ok(r.error, 'nivel ' + n);
  }
  assert.equal(env.kv.has('despfondos:lbp_x'), false);
});

test('rechaza mas de 40 operaciones y acepta exactamente 40', async () => {
  const env = entorno();
  const mk = n => Array.from({ length: n }, (_, i) => op('Op ' + i));
  assert.match((await post(env, { key: 'lbp_x', operaciones: mk(41) })).error, /40/);
  assert.equal(env.kv.has('despfondos:lbp_x'), false);
  assert.equal((await post(env, { key: 'lbp_x', operaciones: mk(40) })).ok, true);
});

test('una operacion sin despacho vinculado se guarda igual y se sirve', async () => {
  const env = entorno(); // data:lbp_x no tiene imports
  assert.equal((await post(env, { key: 'lbp_x', operaciones: [op('Operacion sin embarque')] })).ok, true);
  const g = await get(env, '/despacho-fondos?key=lbp_x');
  assert.equal(g.operaciones[0].operacion, 'Operacion sin embarque');
});

test('key invalida responde 200 con error, en POST y GET', async () => {
  const env = entorno();
  const res = await W.fetch(new Request('https://w.test/despacho-fondos', { method: 'POST',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: 'otra', operaciones: [op('A')] }) }), env);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).error, 'Key no valida');
  assert.equal((await post(env, { operaciones: [op('A')] })).error, 'Falta key');
  const g = await get(env, '/despacho-fondos?key=otra');
  assert.equal(g.error, 'Key no valida');
  assert.deepEqual(g.operaciones, []);
  assert.equal(env.kv.has('despfondos:otra'), false);
});

test('rechaza operaciones mal formadas: nombre vacio, montos no numericos, repetidos', async () => {
  const env = entorno();
  assert.ok((await post(env, { key: 'lbp_x', operaciones: 'x' })).error);
  assert.ok((await post(env, { key: 'lbp_x', operaciones: [op('')] })).error);
  assert.ok((await post(env, { key: 'lbp_x', operaciones: [op('A', { totalBs: 'mucho' })] })).error);
  assert.ok((await post(env, { key: 'lbp_x', operaciones: [op('A', { aduanaBs: null })] })).error);
  assert.ok((await post(env, { key: 'lbp_x', operaciones: [op('A'), op('A')] })).error);
  assert.equal(env.kv.has('despfondos:lbp_x'), false);
});

test('GET sin datos devuelve lista vacia, no error de formato', async () => {
  const g = await get(entorno(), '/despacho-fondos?key=lbp_x');
  assert.deepEqual(g.operaciones, []);
});

test('un POST reemplaza el conjunto anterior (foto completa)', async () => {
  const env = entorno();
  await post(env, { key: 'lbp_x', operaciones: [op('A'), op('B')] });
  await post(env, { key: 'lbp_x', operaciones: [op('C')] });
  const g = await get(env, '/despacho-fondos?key=lbp_x');
  assert.deepEqual(g.operaciones.map(o => o.operacion), ['C']);
});
