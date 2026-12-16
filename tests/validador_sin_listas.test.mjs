// Hallazgo 7 de la auditoria del 16-dic-2026. _syncKeyValida es la puerta de
// 23 rutas y resolvia con una operacion de LISTA: tope 1.000 por dia, el
// recurso que ya dejo el servicio caido. El registro responde lo mismo con una
// LECTURA: tope 100.000. Estas pruebas cuentan las listas, que es el punto.
process.env.TZ = 'UTC';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cargarWorker, kvFalso, envFalso } from './_arnes_cron.mjs';

const CLAVE = 'lbp_clave_de_prueba';

function kvContado(entradas) {
  const kv = kvFalso(entradas);
  kv._listas = 0; kv._lecturas = 0;
  const get0 = kv.get;
  kv.get = async (k) => { kv._lecturas++; return get0(k); };
  kv.list = async (o) => {
    kv._listas++;
    const pre = (o && o.prefix) || '';
    return { keys: [...kv._map.keys()].filter(n => n.indexOf(pre) === 0).map(n => ({ name: n })), list_complete: true };
  };
  return kv;
}

async function briefing(kv, clave) {
  const w = await cargarWorker();
  const r = await w.fetch(new Request('https://x/briefing?key=' + clave), envFalso({ LBP_KV: kv }));
  return { status: r.status, txt: await r.text() };
}

const DATOS = JSON.stringify({ _cloudSaveTime: Date.now(), tasks: [], projects: [], meetings: [] });

test('una clave del registro se valida SIN gastar una sola operacion de lista', async () => {
  const kv = kvContado({
    synckeys_registry: JSON.stringify([CLAVE]),
    ['data:' + CLAVE]: DATOS,
  });
  const r = await briefing(kv, CLAVE);
  assert.equal(r.status, 200);
  assert.equal(kv._listas, 0, 'el camino normal no puede listar ni una vez');
  assert.ok(kv._lecturas > 0, 'resuelve leyendo');
});

test('una clave inventada se rechaza (y el registro no la agrega)', async () => {
  const kv = kvContado({
    synckeys_registry: JSON.stringify([CLAVE]),
    ['data:' + CLAVE]: DATOS,
  });
  const r = await briefing(kv, 'lbp_inventada');
  assert.equal(r.status, 401);
  assert.deepEqual(JSON.parse(kv._map.get('synckeys_registry')), [CLAVE], 'no se registra sola');
});

test('una clave vieja, con datos pero fuera del registro, sigue entrando y se registra', async () => {
  const VIEJA = 'lbp_anterior_al_registro';
  const kv = kvContado({
    synckeys_registry: JSON.stringify([CLAVE]),
    ['data:' + VIEJA]: DATOS,
  });
  const r1 = await briefing(kv, VIEJA);
  assert.equal(r1.status, 200, 'una clave legitima no puede quedar afuera por este cambio');
  assert.equal(kv._listas, 1, 'gasta UNA lista, la primera vez');
  assert.ok(JSON.parse(kv._map.get('synckeys_registry')).includes(VIEJA), 'y queda registrada');

  // la segunda vez ya no lista nunca mas
  const antes = kv._listas;
  const r2 = await briefing(kv, VIEJA);
  assert.equal(r2.status, 200);
  assert.equal(kv._listas, antes, 'la segunda vez no gasta ninguna lista');
});

test('POST /sync registra la clave, para que el cron la respalde', async () => {
  const kv = kvContado({});
  const w = await cargarWorker();
  const r = await w.fetch(new Request('https://x/sync', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ syncKey: CLAVE, data: { tasks: [] } }),
  }), envFalso({ LBP_KV: kv }));
  assert.equal(r.status, 200);
  const reg = JSON.parse(kv._map.get('synckeys_registry') || '[]');
  assert.ok(reg.includes(CLAVE), 'sincronizar tiene que registrar: si no, no hay respaldo diario');
});
