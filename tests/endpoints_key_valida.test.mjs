// /email-actions, /campaign-actions y /task-proposals solo contestan a una sync key real
// (esta en el registro de claves, o en su defecto existe data:<key>). Una key
// inventada o el prefijo "lbp_" devuelven la forma
// vacia de CADA endpoint y no gastan ni una llamada entre Workers ni al modelo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const SRC = fs.readFileSync(path.join(import.meta.dirname, '..', 'worker.js'), 'utf8');

async function cargar() {
  const tmp = path.join(import.meta.dirname, '.worker_lbp_keyvalida_test.mjs');
  fs.writeFileSync(tmp, SRC);
  try { return (await import('file://' + tmp + '?t=' + Date.now())).default; }
  finally { fs.unlinkSync(tmp); }
}

const DATOS = JSON.stringify({ clients: [{ id: 'cl_ax', businessName: 'AX' }], campaigns: [] });

function entorno(o) {
  o = o || {};
  const llamadas = [], gets = [];
  return {
    BRIEFING_KEY: 'bk',
    LBP_KV: {
      get: async k => { gets.push(k); return k === 'data:lbp_x' ? DATOS : null; },
      list: async opciones => {
        if (o.kvFalla) throw new Error('kv caido');
        const pre = (opciones && opciones.prefix) || '';
        const todas = ['data:lbp_x', 'subs:lbp_x'];
        return { keys: todas.filter(n => n.indexOf(pre) === 0).map(n => ({ name: n })), list_complete: true };
      },
      put: async () => {}
    },
    BRIEFING_SERVICE: {
      fetch: async req => {
        llamadas.push(req.url);
        return new Response(JSON.stringify({ ts: 't', correos: [], emails: [] }), { status: 200 });
      }
    },
    llamadas, gets
  };
}

// Cualquier salida a la red (incluido el modelo) se anota.
async function con(fn) {
  const salidas = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async (u) => { salidas.push(String(u)); return new Response('{}', { status: 200 }); };
  try { return await fn(salidas); } finally { globalThis.fetch = orig; }
}

const CASOS = [
  ['/email-actions', (b) => { assert.equal(b.emails, 0); assert.deepEqual(b.byClient, []); }],
  ['/campaign-actions', (b) => { assert.equal(b.correos, 0); assert.deepEqual(b.acciones, []); }],
  ['/task-proposals', (b) => { assert.deepEqual(b.propuestas, []); }],
  ['/asistente', (b) => { assert.equal(b.ready, false); assert.equal(b.entrada, undefined); }],
  ['/force-asistente', (b) => { assert.equal(b.ok, false); }]
];

for (const [ruta, forma] of CASOS) {
  const pedir = k => new Request('https://x' + ruta + '?key=' + k);

  for (const mala of ['cualquier-cosa-inventada', 'lbp_', 'lbp_x_no']) {
    test(ruta + ' con key "' + mala + '" devuelve su forma vacia y no llama a nadie', async () => {
      const env = entorno();
      await con(async salidas => {
        const r = await (await cargar()).fetch(pedir(mala), env);
        const b = await r.json();
        assert.equal(r.status, 200);
        assert.ok(b.error);
        forma(b);
        assert.deepEqual(env.llamadas, []);
        assert.deepEqual(salidas, []);
        // Rechazar no puede tocar NADA guardado. La unica lectura permitida es el
        // registro de claves, que es como se valida desde el hallazgo 7.
        assert.deepEqual(env.gets.filter(k => k !== 'synckeys_registry'), [],
          'un rechazo leyo algo que no era el registro: ' + env.gets.join(', '));
      });
    });
  }

  test(ruta + ' falla cerrado si el KV lanza', async () => {
    const env = entorno({ kvFalla: true });
    await con(async salidas => {
      const b = await (await (await cargar()).fetch(pedir('lbp_x'), env)).json();
      assert.ok(b.error);
      forma(b);
      assert.deepEqual(env.llamadas, []);
      assert.deepEqual(salidas, []);
    });
  });

  // Las dos rutas del asistente no llaman al briefing con la key real: su camino
  // feliz lo prueba tests/asistente_endpoints.test.mjs.
  if (ruta.indexOf('asistente') < 0) test(ruta + ' con la key real sigue al camino normal (llama al briefing)', async () => {
    const env = entorno();
    await con(async () => {
      await (await cargar()).fetch(pedir('lbp_x'), env);
      assert.equal(env.llamadas.length, 1);
    });
  });
}

// ---------------------------------------------------------------------------
// A7 (regla dura de seguridad): ningun err.message de un fetch al briefing sale al cliente
// ---------------------------------------------------------------------------
// Los cuatro `'No pude leer el briefing: ' + err.message` envolvian un fetch cuya URL lleva
// `?key=<BRIEFING_KEY>`. Un TypeError de fetch en Workers suele incluir la URL, y el cuerpo
// sale al cliente con 200. El endpoint nuevo (/despacho-updates) ya lo evitaba a proposito.
// MARCA no es ningun secreto: es un marcador de prueba que imita lo que arrastraria la URL.
const MARCA = 'ESTO-NO-DEBE-SALIR-NUNCA';

function entornoQueLanza() {
  const env = entorno();
  env.BRIEFING_SERVICE = { fetch: async (req) => { throw new TypeError('fetch failed: ' + req.url + '?key=' + MARCA); } };
  return env;
}

for (const ruta of ['/email-actions', '/meeting-proposals', '/campaign-actions', '/task-proposals']) {
  test('A7: ' + ruta + ' no devuelve el err.message del fetch al briefing', async () => {
    const env = entornoQueLanza();
    await con(async () => {
      const r = await (await cargar()).fetch(new Request('https://x' + ruta + '?key=lbp_x'), env);
      assert.equal(r.status, 200, 'toda respuesta sigue siendo 200');
      const cuerpo = await r.text();
      assert.ok(!cuerpo.includes(MARCA), ruta + ' filtra el mensaje del error: ' + cuerpo);
      assert.ok(!/fetch failed/.test(cuerpo), ruta + ' filtra el mensaje del error: ' + cuerpo);
      const b = JSON.parse(cuerpo);
      assert.ok(b.error, ruta + ' se queda sin decir que fallo: ' + cuerpo);
      assert.match(b.error, /briefing/i, 'el mensaje fijo tiene que seguir diciendo QUE fallo');
    });
  });
}

test('A7: en el fuente, ningun mensaje del briefing concatena err.message', () => {
  const malos = [...SRC.matchAll(/No pude leer el briefing[^\n]*/g)].map((m) => m[0]).filter((l) => /err\.message|e\.message/.test(l));
  assert.deepEqual(malos, [], 'siguen concatenando el mensaje del error');
});
