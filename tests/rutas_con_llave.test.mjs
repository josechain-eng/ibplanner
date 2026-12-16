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

// ── POST /file y POST /analyze-doc ─────────────────────────────────────────
// Las dos reciben la syncKey en el cuerpo. La usaban sin comprobarla: /file
// escribia en el R2 bajo cualquier ruta, /analyze-doc gastaba Anthropic.

function r2Falso() {
  const puestos = [];
  return { _puestos: puestos,
    async put(k, v, o) { puestos.push(k); },
    async get(k) { return null; } };
}

async function postear(kv, ruta, cuerpo, extra) {
  const w = await cargarWorker();
  const env = envFalso(Object.assign({ LBP_KV: kv }, extra || {}));
  const r = await w.fetch(new Request('https://x' + ruta, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify(cuerpo),
  }), env);
  const txt = await r.text();
  return { status: r.status, txt, env };
}

test('POST /file con una clave inventada no escribe nada', async () => {
  const kv = mundo(); const r2 = r2Falso();
  const r = await postear(kv, '/file',
    { syncKey: 'lbp_inventada', fileId: 'f1', data: 'xxxx' }, { LBP_R2: r2 });
  assert.equal(r.status, 401);
  assert.equal(r2._puestos.length, 0, 'no puede haber escrito en el R2');
  assert.ok(![...kv._map.keys()].some(k => k.indexOf('file:') === 0), 'ni en KV');
});

test('POST /file con la clave real sigue guardando', async () => {
  const kv = mundo(); const r2 = r2Falso();
  const r = await postear(kv, '/file',
    { syncKey: CLAVE, fileId: 'f1', data: 'xxxx' }, { LBP_R2: r2 });
  assert.equal(r.status, 200);
  assert.equal(r2._puestos.length, 1, 'el dueno sigue pudiendo subir');
});

test('POST /analyze-doc con clave inventada no llama al modelo', async () => {
  const kv = mundo();
  const original = globalThis.fetch;
  let salidas = 0;
  globalThis.fetch = async () => { salidas++; return new Response('{}', { status: 200 }); };
  try {
    const r = await postear(kv, '/analyze-doc', { syncKey: 'lbp_inventada', fileId: 'f1' });
    assert.equal(r.status, 401);
    assert.equal(salidas, 0, 'rechazar no puede costar una llamada a Anthropic');
  } finally { globalThis.fetch = original; }
});

// ── GET /rebuild-registry ──────────────────────────────────────────────────
// Repara el registro de claves. Estaba abierta Y devolvia la lista de claves.

test('GET /rebuild-registry sin clave no corre ni devuelve nada', async () => {
  const kv = mundo();
  const r = await pedir(kv, '/rebuild-registry');
  assert.equal(r.status, 400);
  assert.ok(!r.txt.includes(CLAVE), 'no puede nombrar ninguna clave');
});

test('GET /rebuild-registry con clave inventada no toca el registro', async () => {
  const kv = mundo();
  const antes = kv._map.get('synckeys_registry');
  const r = await pedir(kv, '/rebuild-registry?key=lbp_inventada');
  assert.equal(r.status, 401);
  assert.equal(kv._map.get('synckeys_registry'), antes, 'el registro no se toca');
  assert.ok(!r.txt.includes(CLAVE), 'no puede nombrar ninguna clave');
});

test('GET /rebuild-registry con la clave real repara pero NO lista las claves', async () => {
  const kv = mundo();
  kv._map.set('alarms:' + CLAVE, '[]');
  const r = await pedir(kv, '/rebuild-registry?key=' + CLAVE);
  assert.equal(r.status, 200);
  const c = JSON.parse(r.txt);
  assert.equal(c.ok, true);
  assert.equal(typeof c.total, 'number', 'devuelve un total');
  assert.ok(!('syncKeys' in c), 'y NUNCA la lista de claves');
  assert.ok(!r.txt.includes(CLAVE), 'ninguna clave en el cuerpo');
});

// La app es el unico llamador: tiene que mandar la clave y leer el total.
test('en el fuente de la app, la llamada a /rebuild-registry lleva la clave', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const html = fs.readFileSync(path.join(import.meta.dirname, '..', 'LifeBusinessPlanner2026.html'), 'utf8');
  assert.ok(html.includes("'/rebuild-registry?key='"), 'la llamada debe llevar key');
  assert.ok(!/\/rebuild-registry'\s*\)/.test(html), 'no puede quedar una llamada sin clave');
  assert.ok(!html.includes('(d.syncKeys||[]).length'), 'la app ya no lee la lista de claves');
});

// ── POST /transcribe ───────────────────────────────────────────────────────
// Gasta creditos de OpenAI. Aceptaba hasta 25 MB de audio de cualquiera.

async function transcribir(kv, ruta, cuerpo) {
  const w = await cargarWorker();
  const original = globalThis.fetch;
  let salidas = 0;
  globalThis.fetch = async () => { salidas++; return new Response('{"text":"hola"}', { status: 200 }); };
  try {
    const r = await w.fetch(new Request('https://x' + ruta, {
      method: 'POST', headers: { 'content-type': 'audio/webm' }, body: cuerpo || 'AAAA',
    }), Object.assign(envFalso({ LBP_KV: kv }), { OPENAI_API_KEY: 'openai-falsa' }));
    return { status: r.status, txt: await r.text(), salidas };
  } finally { globalThis.fetch = original; }
}

test('POST /transcribe sin clave no gasta OpenAI', async () => {
  const r = await transcribir(mundo(), '/transcribe?lang=es');
  assert.equal(r.status, 400);
  assert.equal(r.salidas, 0, 'rechazar no puede costar una llamada a OpenAI');
});

test('POST /transcribe con clave inventada no gasta OpenAI', async () => {
  const r = await transcribir(mundo(), '/transcribe?lang=es&key=lbp_inventada');
  assert.equal(r.status, 401);
  assert.equal(r.salidas, 0, 'rechazar no puede costar una llamada a OpenAI');
});

test('POST /transcribe con la clave real sigue transcribiendo', async () => {
  const r = await transcribir(mundo(), '/transcribe?lang=es&key=' + CLAVE);
  assert.equal(r.status, 200);
  assert.equal(r.salidas, 1, 'el dueno sigue pudiendo transcribir');
});

test('en el fuente de la app, NINGUNA llamada a /transcribe va sin clave', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const html = fs.readFileSync(path.join(import.meta.dirname, '..', 'LifeBusinessPlanner2026.html'), 'utf8');
  const llamadas = html.match(/'\/transcribe\?[^,]*/g) || [];
  assert.ok(llamadas.length >= 5, 'deben seguir estando las llamadas (hay ' + llamadas.length + ')');
  for (const l of llamadas) assert.ok(l.includes('key='), 'esta llamada va sin clave: ' + l.slice(0, 60));
});

// ── POST /chat ─────────────────────────────────────────────────────────────
// Quien llamaba ponia messages Y systemPrompt enteros, y pagaba Pepe.

async function chatear(kv, ruta, cuerpo) {
  const w = await cargarWorker();
  const original = globalThis.fetch;
  let salidas = 0;
  globalThis.fetch = async () => {
    salidas++;
    return new Response(JSON.stringify({ content: [{ type: 'text', text: 'ok' }] }), { status: 200 });
  };
  try {
    const r = await w.fetch(new Request('https://x' + ruta, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(cuerpo || { messages: [{ role: 'user', content: 'hola' }] }),
    }), envFalso({ LBP_KV: kv }));
    return { status: r.status, txt: await r.text(), salidas };
  } finally { globalThis.fetch = original; }
}

test('POST /chat sin clave no gasta un token', async () => {
  const r = await chatear(mundo(), '/chat');
  assert.equal(r.status, 400);
  assert.equal(r.salidas, 0, 'rechazar no puede costar una llamada a Anthropic');
});

test('POST /chat con clave inventada no gasta un token', async () => {
  const r = await chatear(mundo(), '/chat?key=lbp_inventada');
  assert.equal(r.status, 401);
  assert.equal(r.salidas, 0, 'rechazar no puede costar una llamada a Anthropic');
});

test('POST /chat con la clave real sigue respondiendo', async () => {
  const r = await chatear(mundo(), '/chat?key=' + CLAVE);
  assert.equal(r.status, 200);
  assert.equal(r.salidas, 1, 'el dueno sigue teniendo su asistente');
});

// 29 llamadas editadas a mano serian 29 oportunidades de olvidarse una.
// Esta prueba las cuenta en el fuente: la que quede sin clave, falla aca.
test('en el fuente de la app, NINGUNA de las llamadas a /chat va sin clave', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const html = fs.readFileSync(path.join(import.meta.dirname, '..', 'LifeBusinessPlanner2026.html'), 'utf8');
  const sinClave = (html.match(/LBP_WORKER_URL\s*\+\s*'\/chat'/g) || []).length;
  const conClave = (html.match(/LBP_WORKER_URL\s*\+\s*'\/chat\?key='/g) || []).length;
  assert.equal(sinClave, 0, 'quedaron ' + sinClave + ' llamadas a /chat sin clave');
  assert.ok(conClave >= 29, 'deben seguir estando las 29 llamadas (hay ' + conClave + ')');
});

test('el accesor de la clave existe y no explota si no hay localStorage', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const html = fs.readFileSync(path.join(import.meta.dirname, '..', 'LifeBusinessPlanner2026.html'), 'utf8');
  assert.ok(html.includes('window._lbpSK = function'), 'debe existir el accesor');
  const cuerpo = html.slice(html.indexOf('window._lbpSK = function'), html.indexOf('window._lbpSK = function') + 220);
  assert.ok(/catch\s*\(e\)\s*\{\s*return\s*'';/.test(cuerpo), 'si localStorage falla debe devolver vacio, no romper');
});
