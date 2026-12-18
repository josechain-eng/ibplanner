// Hallazgos 8 y 9 de la auditoria del 16-dic-2026: dos lecturas que, al fallar,
// se ven como «no hay nada».
//
//  - /despacho-updates lee tus despachos para darselos al modelo como contexto.
//    Si esa lectura falla, la lista sale vacia: el modelo no puede proponer
//    NINGUN vinculo (y el validador tampoco se lo aceptaria, porque la lista de
//    ids validos tambien quedo vacia). La tarjeta muestra los hilos sin un solo
//    vinculo, y eso se lee igual que «ninguno de estos correos es de un
//    despacho tuyo».
//  - /task-proposals lee tus tareas de los ultimos 60 dias por la misma razon.
//    Si falla, el modelo pierde la lista de lo ya cubierto y te propone cosas
//    que ya tenes.
//
// Las dos fallan en la direccion segura, pero calladas. Lo que se pide aca:
// que lo DIGAN (ctxFallo) y que una respuesta degradada NO se cachee dos dias.
//
// El Worker corre en UTC; esta prueba tambien, sea cual sea la zona de la maquina.
process.env.TZ = 'UTC';

import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const SRC = fs.readFileSync(path.join(import.meta.dirname, '..', 'worker.js'), 'utf8');
const KEY = 'lbp_clave_de_prueba';     // inventada, nunca una real

let n = 0;
async function cargar() {
  const tmp = path.join(import.meta.dirname, '.worker_ctx_' + process.pid + '_' + (n++) + '.mjs');
  fs.writeFileSync(tmp, SRC);
  try { return (await import('file://' + tmp + '?t=' + Date.now())).default; }
  finally { fs.unlinkSync(tmp); }
}

const IMPORTS = [{ id: 'imp_boss', clientId: 'cl_b', season: 'FW26', items: 900,
                   amount: 50000, dateDispatch: '2026-09-17', status: 'EN_TRANSITO' }];
const DATOS = JSON.stringify({
  clients: [{ id: 'cl_b', businessName: 'Hugo Boss' }],
  imports: IMPORTS,
  tasks: [{ title: 'Pedir el packing list a Boss', createdAt: Date.now() - 86400000 }],
});

const HILO = {
  ref: 'CMI187', asunto: 'Embarque CMI187', con_codigo: true,
  correos: [{ id: 'm1', fecha: '2026-12-01', de: 'agente@carga.test',
              texto: 'El barco llega a Arica el 15/12/2026. BL HLCUBC1260848321.' }],
};
const CORREO = {
  threadId: 'h1', date: new Date().toISOString(), from: 'agente@carga.test',
  subject: 'Embarque CMI187', snippet: 'Necesito que confirmes el packing list antes del viernes.',
};

const fetchOriginal = globalThis.fetch;
afterEach(() => { globalThis.fetch = fetchOriginal; });

// `romper` dice QUE lectura del KV falla: 'datos' (data:<key>), 'ilegible'
// (data:<key> existe pero no es JSON) u 'operaciones' (despfondos:<key>).
function entorno(o) {
  o = o || {};
  const kv = new Map();
  const puestas = [];
  kv.set('synckeys_registry', JSON.stringify([KEY]));
  if (o.romper !== 'datos') kv.set('data:' + KEY, o.romper === 'ilegible' ? '{esto no es json' : DATOS);
  kv.set('despfondos:' + KEY, JSON.stringify({ operaciones: [{ operacion: '17/09/2026 (00170001-22)' }] }));

  globalThis.fetch = async (u, init) => {
    assert.match(String(u), /api\.anthropic\.com/, 'solo se permite hablar con Anthropic (falso)');
    const cuerpo = JSON.parse(String(init.body));
    const user = cuerpo.messages[0].content;
    const texto = JSON.stringify(o.respuesta ? o.respuesta(user) : { hilos: [], propuestas: [], reuniones: [] });
    return new Response(JSON.stringify({ content: [{ type: 'text', text: texto }] }), { status: 200 });
  };

  const env = {
    BRIEFING_KEY: 'bk', ANTHROPIC_API_KEY: 'x',
    LBP_KV: {
      _puestas: puestas,
      list: async (op) => ({ keys: [...kv.keys()].filter(k => k.indexOf((op && op.prefix) || '') === 0).map(k => ({ name: k })) }),
      get: async (k) => {
        if (o.romper === 'datos' && k === 'data:' + KEY) throw new Error('kv caido');
        if (o.romper === 'operaciones' && k === 'despfondos:' + KEY) throw new Error('kv caido');
        return kv.has(k) ? kv.get(k) : null;
      },
      put: async (k, v) => { puestas.push(k); kv.set(k, v); },
    },
    BRIEFING_SERVICE: { fetch: async () => new Response(JSON.stringify(
      { hilos: [HILO], actualizado: 'x', emails: [CORREO], ts: 'x' }), { status: 200 }) },
  };
  return env;
}

async function llamar(env, ruta) {
  const r = await (await cargar()).fetch(new Request('https://x' + ruta + '?key=' + KEY + '&refresh=1'), env);
  assert.equal(r.status, 200, 'toda respuesta es 200');
  return r.json();
}
const cacheadas = (env, pre) => env.LBP_KV._puestas.filter(k => k.indexOf(pre) === 0);

// ── hallazgo 8: los despachos ──────────────────────────────────────────────

test('despachos: si no pudo leer tus despachos, lo dice', async () => {
  const b = await llamar(entorno({ romper: 'datos' }), '/despacho-updates');
  assert.ok(b.ctxFallo, 'tiene que venir el aviso');
  assert.match(b.ctxFallo, /despachos/i);
  assert.equal(b.error, undefined, 'falla en la direccion segura: la lectura se entrega igual');
});

test('despachos: un blob ilegible tambien lo dice', async () => {
  const b = await llamar(entorno({ romper: 'ilegible' }), '/despacho-updates');
  assert.match(String(b.ctxFallo), /despachos/i);
});

test('despachos: si no pudo leer las operaciones, lo dice', async () => {
  const b = await llamar(entorno({ romper: 'operaciones' }), '/despacho-updates');
  assert.match(String(b.ctxFallo), /operacion/i);
});

test('despachos: una respuesta degradada NO se cachea', async () => {
  // Se cacheaba dos dias. Sin esto, un corte de un segundo deja la tarjeta sin
  // vinculos hasta pasado manana, y «refrescar» devuelve la copia degradada.
  const env = entorno({ romper: 'datos' });
  await llamar(env, '/despacho-updates');
  assert.deepEqual(cacheadas(env, 'despupd:'), [], 'no puede quedar cacheada');
});

test('despachos: con el contexto entero no hay aviso, y si se cachea', async () => {
  const env = entorno();
  const b = await llamar(env, '/despacho-updates');
  assert.ok(!b.ctxFallo, 'sin fallo no hay aviso: ' + b.ctxFallo);
  assert.deepEqual(cacheadas(env, 'despupd:').length, 1, 'la buena si se guarda');
});

test('despachos: con contexto el modelo recibe la marca de cada despacho', async () => {
  // La otra mitad del contexto son los clientes. Si se perdieran, cada despacho
  // llegaria como "marca=?" y el modelo se quedaria sin lo que mas usa para
  // atar un correo a un despacho: la marca. Seria la misma degradacion callada.
  let visto = '';
  await llamar(entorno({ respuesta: (u) => { visto = u; return { hilos: [] }; } }), '/despacho-updates');
  assert.match(visto, /id=imp_boss \| marca=Hugo Boss/, 'la marca tiene que llegar al prompt');
});

test('despachos: sin contexto el modelo no recibe ningun despacho', async () => {
  // La consecuencia que el aviso explica. Se mide sobre el prompt REAL.
  let visto = '';
  await llamar(entorno({ romper: 'datos', respuesta: (u) => { visto = u; return { hilos: [] }; } }), '/despacho-updates');
  assert.match(visto, /DESPACHOS QUE YA EXISTEN EN LA APP:\s*\(ninguno\)/,
    'por eso no puede proponer un vinculo');
});

// ── hallazgo 9: las propuestas de tareas ───────────────────────────────────

test('tareas: si no pudo leer tus tareas recientes, lo dice', async () => {
  const b = await llamar(entorno({ romper: 'datos' }), '/task-proposals');
  assert.ok(b.ctxFallo, 'tiene que venir el aviso');
  assert.match(b.ctxFallo, /tareas/i);
  assert.equal(b.error, undefined, 'la lectura se entrega igual');
});

test('tareas: una respuesta degradada NO se cachea', async () => {
  const env = entorno({ romper: 'datos' });
  await llamar(env, '/task-proposals');
  assert.deepEqual(cacheadas(env, 'tprop:'), [], 'no puede quedar cacheada');
});

test('tareas: con el contexto entero no hay aviso, y si se cachea', async () => {
  const env = entorno();
  const b = await llamar(env, '/task-proposals');
  assert.ok(!b.ctxFallo, 'sin fallo no hay aviso: ' + b.ctxFallo);
  assert.equal(cacheadas(env, 'tprop:').length, 1, 'la buena si se guarda');
});

test('tareas: sin contexto el modelo no recibe ninguna tarea', async () => {
  let visto = '';
  await llamar(entorno({ romper: 'datos', respuesta: (u) => { visto = u; return { propuestas: [], reuniones: [] }; } }),
    '/task-proposals');
  assert.match(visto, /ULTIMOS 60 DIAS[^\n]*:\n\(ninguna\)/,
    'por eso te propone lo que ya tenes');
});

// ── el aviso tiene que llegar a la pantalla ────────────────────────────────

test('la app pinta el aviso en las dos tarjetas', async () => {
  // El aviso puede estar perfecto en el worker y no llegar nunca a la pantalla.
  // Se comprueba cada cable por separado, no por cantidad de apariciones.
  const html = fs.readFileSync(path.join(import.meta.dirname, '..', 'LifeBusinessPlanner2026.html'), 'utf8');
  // Despachos: la respuesta del servidor vive en `puente`, asi que el aviso se
  // lee de ahi; y se dibuja en los DOS caminos de la tarjeta (con hilos y sin).
  assert.match(html, /puente\.ctxFallo/, 'la tarjeta de despachos tiene que leerlo');
  assert.match(html, /\bctxAviso\b[\s\S]{0,400}?caja\(\[filaPuente, ctxAviso/,
    'y pintarlo tambien cuando no hay ni un hilo');
  assert.match(html, /caja\(\[\s*\n\s*filaPuente,\s*\n\s*ctxAviso,/,
    'y cuando si los hay');
  // Tareas: el lote se arma a mano campo por campo, asi que hay que guardarlo.
  assert.match(html, /ctxFallo:res\.ctxFallo\|\|''/, 'la tarjeta de tareas tiene que guardarlo');
  assert.match(html, /lote\.ctxFallo\s*\?\s*React\.createElement/, 'y pintarlo');
});

// ── el titulo de la tarjeta de despachos ───────────────────────────────────

test('la tarjeta de despachos se llama como pidio Pepe', () => {
  // Pepe, 18-dic-2026: la confundia con las propuestas de tarea. El titulo
  // tiene que decir que son DESPACHOS DE MERCADERIA y que se APRUEBAN, porque
  // es lo unico que se ve antes de tocar nada. Se fija aca para que no vuelva
  // a quedar en "Despachos en tu correo", que no decia ninguna de las dos cosas.
  // Se busca DENTRO de la caja de la tarjeta: el emoji solo aparece en varios
  // sitios del archivo y el primero es el boton de descargar.
  const html = fs.readFileSync(path.join(import.meta.dirname, '..', 'LifeBusinessPlanner2026.html'), 'utf8');
  const caja = html.match(/var caja = function\(hijos\)[\s\S]{0,400}?fontWeight:800[^}]*\}\},'([^']+)'/);
  assert.ok(caja, 'la caja de despachos tiene que tener titulo');
  assert.match(caja[1], /Ship/, 'tiene que nombrar al modulo, como el menu');
  assert.match(caja[1], /mercader/i, 'tiene que decir de que son');
  assert.match(caja[1], /aprobar/i, 'y que hay que aprobarlos');
  assert.ok(!/Despachos en tu correo/.test(html), 'y no queda el titulo viejo en ningun lado');
});
