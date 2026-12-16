// Auditoria del 16-dic-2026: rutas del worker que entregaban datos o gastaban
// plata sin pedir la clave de sincronizacion. Cada una tiene que: (1) rechazar
// sin clave, (2) rechazar una clave inventada, y (3) NO gastar nada al rechazar
// -- ni una llamada al modelo, ni una operacion de lista de mas.
process.env.TZ = 'UTC';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cargarWorker, kvFalso, envFalso } from './_arnes_cron.mjs';

const CLAVE = 'lbp_clave_de_prueba';   // inventada, nunca una real

// El validador usa KV.list(); el kv del arnes no lo trae. Se cuentan las listas
// para poder exigir que una ruta rechazada no gaste del presupuesto diario.
function kvConLista(entradas) {
  const kv = kvFalso(entradas);
  kv._listas = 0;
  kv.list = async (opts) => {
    kv._listas++;
    const pre = (opts && opts.prefix) || '';
    return { keys: [...kv._map.keys()].filter(n => n.indexOf(pre) === 0).map(n => ({ name: n })), list_complete: true };
  };
  return kv;
}

const DATOS = JSON.stringify({
  _cloudSaveTime: Date.now(),
  tasks: [{ id: 't1', title: 'Revisar precios CK', status: 'TODO' }],
  projects: [], meetings: [], goals: [], habits: [],
});

function mundo() {
  return kvConLista({
    synckeys_registry: JSON.stringify([CLAVE]),
    ['data:' + CLAVE]: DATOS,
  });
}

async function pedir(kv, ruta, env) {
  const w = await cargarWorker();
  const r = await w.fetch(new Request('https://x' + ruta), env || envFalso({ LBP_KV: kv }));
  const txt = await r.text();
  let cuerpo = null; try { cuerpo = JSON.parse(txt); } catch (e) { /* no era JSON */ }
  return { status: r.status, txt, cuerpo };
}

// ── GET /briefing ──────────────────────────────────────────────────────────
// Devuelve tareas, proyectos, reuniones y habitos reales. Antes no pedia nada.

test('GET /briefing sin clave no entrega datos', async () => {
  const kv = mundo();
  const r = await pedir(kv, '/briefing');
  assert.equal(r.status, 400);
  assert.ok(!r.txt.includes('Revisar precios CK'), 'no puede asomar ni un titulo de tarea');
});

test('GET /briefing con una clave inventada no entrega datos', async () => {
  const kv = mundo();
  const r = await pedir(kv, '/briefing?key=lbp_inventada');
  assert.equal(r.status, 401);
  assert.ok(!r.txt.includes('Revisar precios CK'), 'no puede asomar ni un titulo de tarea');
});

test('GET /briefing con la clave real sigue funcionando igual que antes', async () => {
  const kv = mundo();
  const r = await pedir(kv, '/briefing?key=' + CLAVE);
  assert.equal(r.status, 200, 'la ruta tiene que seguir sirviendo a su duenio');
  assert.ok(r.cuerpo && typeof r.cuerpo === 'object', 'y devolver el resumen');
});
