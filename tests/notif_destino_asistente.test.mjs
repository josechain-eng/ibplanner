// El destino de las notificaciones que NO son una alarma puesta a mano.
//
// Pepe, 14-dic-2026: "cuando le doy click a una notificacion solo me abre la
// app". La v5.79 ya hacia viajar un destino `ir = {ruta, refId}` desde la
// alarma hasta la app, y el registro de envios confirmo las 437 alarmas de la
// nube con su destino. Pero el registro mostro otra cosa: en dos semanas, lo
// UNICO que salio fue el asistente proactivo, y ese camino nunca puso `ir`.
// Asi que la funcion existia y no se tocaba nunca.
//
// Lo que se cubre aca:
//   - asistente con UN aviso  -> al item de ese aviso
//   - asistente con VARIOS    -> a la Home, abriendo la ventana del asistente
//   - "Vence manana"          -> al item que vence
//   - habitos                 -> a la pantalla de habitos
//
// Corre el cron REAL del worker (w.scheduled) y DESCIFRA el push, que es la
// unica forma de probar que el destino llega al telefono y no solo al KV.
//
// El Worker de Cloudflare corre en UTC; esta prueba tambien, sea cual sea la
// zona de la maquina. Va ANTES de cualquier constante de fecha.
process.env.TZ = 'UTC';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cargarWorker, kvFalso, envFalso, conReloj, anthropicFalso } from './_arnes_cron.mjs';

const RAIZ = path.join(import.meta.dirname, '..');
const HTML = fs.readFileSync(path.join(RAIZ, 'LifeBusinessPlanner2026.html'), 'utf8');

// ── Relojes ────────────────────────────────────────────────────────────────
// Martes 24-nov-2026. Cada notificacion tiene su ventana en el cron.
const ASIS = Date.UTC(2026, 10, 24, 12, 20);   // asistente, pasada de la manana
const VENCE = Date.UTC(2026, 10, 24, 21, 0);   // "Vence manana", 17:00 Bolivia
const HABITOS = Date.UTC(2026, 10, 24, 1, 0);  // habitos, 21:00 Bolivia del dia antes
const HOY = '2026-11-24';
const H = 3600000;

// ── Red: anthropicFalso + el endpoint del servicio push ────────────────────
// Copiado de tests/asistente_pasada.test.mjs, que es donde vive el original.
// anthropicFalso prohibe todo host que no sea api.anthropic.com y sendPush sale
// al endpoint de la suscripcion: se envuelve su fetch para contar el push sin
// que cuente como salida prohibida.
const HOST_PUSH = 'push.example.test';
function red(respuestas) {
  const a = anthropicFalso(respuestas);
  const interno = globalThis.fetch;
  const push = [];
  globalThis.fetch = async (u, init) => {
    const s = String(u && u.url ? u.url : u);
    if (new URL(s).host === HOST_PUSH) {
      push.push({ url: s, body: init && init.body ? Buffer.from(init.body) : null });
      return new Response(null, { status: 201 });
    }
    return interno(u, init);
  };
  return { push, llamadas: a.llamadas, prohibidas: a.prohibidas, restaurar: () => a.restaurar() };
}

const dice = (txt) => ({ content: [{ type: 'text', text: txt }], stop_reason: 'end_turn' });
const JSON_OK = (items) => dice(JSON.stringify({ items }));

// ── Suscripcion de push real, para poder descifrar el cuerpo ───────────────
const b64u = (u) => Buffer.from(u).toString('base64url');
async function suscripcion() {
  const par = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  return { par, pub, auth, sub: { endpoint: 'https://' + HOST_PUSH + '/uno', keys: { p256dh: b64u(pub), auth: b64u(auth) } } };
}
const SUB = await suscripcion();

async function descifrar(body, s) {
  const salt = body.slice(0, 16), serverPub = body.slice(21, 86), ct = body.slice(86);
  const cat = (...x) => Buffer.concat(x.map(Buffer.from));
  const srvKey = await crypto.subtle.importKey('raw', serverPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: srvKey }, s.par.privateKey, 256);
  const ikmKey = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveBits']);
  const ikm = await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: s.auth,
    info: cat('WebPush: info\0', s.pub, serverPub) }, ikmKey, 256);
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  const cek = await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info: Buffer.from('Content-Encoding: aes128gcm\0') }, k, 128);
  const nonce = await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info: Buffer.from('Content-Encoding: nonce\0') }, k, 96);
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
  const plano = Buffer.from(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, aes, ct));
  return JSON.parse(plano.slice(0, plano.length - 1).toString('utf8'));
}

// El puente del correo: sin binding el worker sale por fetch publico y el arnes
// lo prohibe.
const puente = () => ({ fetch: async () => new Response(JSON.stringify({ ts: new Date(ASIS - 2 * H).toISOString(), emails: [] }),
  { status: 200, headers: { 'content-type': 'application/json' } }) });

function mundo(data) {
  return kvFalso({
    synckeys_registry: JSON.stringify(['k_uno']),
    dailyinfo_v2: JSON.stringify({ updatedAt: Date.UTC(2100, 0, 1), bcb: { venta: 11.8 }, bcbFecha: HOY }),
    'data:k_uno': JSON.stringify(Object.assign({ _cloudSaveTime: ASIS - 2 * H }, data || {})),
    'subs:k_uno': JSON.stringify([SUB.sub]),
  });
}

async function correr(kv, ms, respuestas) {
  const w = await cargarWorker();
  const r = red(respuestas || []);
  try {
    await conReloj(ms, () => w.scheduled({}, envFalso({ LBP_KV: kv, BRIEFING_SERVICE: puente() })));
  } finally { r.restaurar(); }
  return r;
}

// Un aviso del asistente tal como lo devuelve el modelo.
const aviso = (id, ruta, refId) => ({ id: id, urgencia: 'ya', titulo: 'Cosa ' + id,
  porque: 'vence el 2026-11-25', accion: '', ruta: ruta, refId: refId || '' });

// ── 1. El asistente ────────────────────────────────────────────────────────

test('un aviso solo manda el destino de ESE item', async () => {
  const kv = mundo({ tasks: [] });
  const r = await correr(kv, ASIS, [JSON_OK([aviso('a1', 'tasks', 't7')])]);
  assert.equal(r.push.length, 1, 'no salio el push: la prueba no mide nada');
  const p = await descifrar(r.push[0].body, SUB);
  assert.deepEqual(p.ir, { ruta: 'tasks', refId: 't7' },
    'el aviso del asistente sigue abriendo la app y nada mas');
});

test('con varios avisos lleva a la Home, a la ventana del asistente', async () => {
  // No hay UN item al que ir. La ventana del asistente es donde esta la lista
  // entera con el porque de cada uno: llevar al primero esconderia los otros.
  const kv = mundo({ tasks: [] });
  const r = await correr(kv, ASIS, [JSON_OK([aviso('a1', 'tasks', 't7'), aviso('a2', 'imports', 'i3')])]);
  assert.equal(r.push.length, 1);
  const p = await descifrar(r.push[0].body, SUB);
  assert.deepEqual(p.ir, { ruta: 'home', refId: 'asistente' });
});

test('un aviso sin ruta no inventa un destino', async () => {
  // La ruta la escribe el modelo: puede venir vacia o con cualquier cosa. Sin
  // destino la notificacion se porta como siempre, que es lo correcto.
  for (const mala of ['', 'no-existe', 'Tasks', 'tasks; drop']) {
    const kv = mundo({ tasks: [] });
    const r = await correr(kv, ASIS, [JSON_OK([aviso('a1', mala, 't7')])]);
    assert.equal(r.push.length, 1, 'ruta ' + JSON.stringify(mala) + ': no salio el push');
    const p = await descifrar(r.push[0].body, SUB);
    assert.equal(p.ir, null, 'acepto la ruta ' + JSON.stringify(mala));
  }
});

test('un aviso con ruta y sin refId lleva a la pantalla', async () => {
  // Pasa de verdad: dos de los cuatro avisos del 24-nov tenian refId vacio.
  // Llevar a la pantalla correcta sigue siendo mejor que abrir la app y ya.
  const kv = mundo({ tasks: [] });
  const r = await correr(kv, ASIS, [JSON_OK([aviso('a1', 'clients', '')])]);
  const p = await descifrar(r.push[0].body, SUB);
  assert.deepEqual(p.ir, { ruta: 'clients', refId: '' });
});

// ── 2. "Vence manana" ──────────────────────────────────────────────────────

test('"Vence manana" lleva al item que vence, no a la pantalla', async () => {
  const kv = mundo({
    tasks: [{ id: 't1', title: 'Pagar Mango', status: 'INBOX', dueDate: '2026-11-25' }],
    meetings: [{ id: 'm1', title: 'Comite', date: '2026-11-25' }],
  });
  const r = await correr(kv, VENCE, []);
  assert.equal(r.push.length, 2, 'salieron ' + r.push.length + ' push, esperaba 2');
  const dest = [];
  for (const x of r.push) dest.push((await descifrar(x.body, SUB)).ir);
  assert.deepEqual(dest.sort((a, b) => String(a.ruta).localeCompare(String(b.ruta))),
    [{ ruta: 'meetings', refId: 'm1' }, { ruta: 'tasks', refId: 't1' }]);
});

test('un proyecto y una meta que vencen tambien llevan a su item', async () => {
  const kv = mundo({
    projects: [{ id: 'p1', name: 'Ventura Sur', status: 'ACTIVE', dueDate: '2026-11-25' }],
    goals: [{ id: 'g1', title: 'Cerrar OVS', status: 'ACTIVE', dueDate: '2026-11-25' }],
  });
  const r = await correr(kv, VENCE, []);
  const dest = [];
  for (const x of r.push) dest.push((await descifrar(x.body, SUB)).ir);
  assert.deepEqual(dest.sort((a, b) => String(a.ruta).localeCompare(String(b.ruta))),
    [{ ruta: 'goals', refId: 'g1' }, { ruta: 'projects', refId: 'p1' }]);
});

// ── 3. Habitos ─────────────────────────────────────────────────────────────

test('el aviso de habitos lleva a la pantalla de habitos', async () => {
  // Es un resumen de varios: no hay item, pero si pantalla.
  const kv = mundo({ habits: [{ id: 'h1', name: 'Caminar' }], habitEntries: [] });
  const r = await correr(kv, HABITOS, []);
  assert.equal(r.push.length, 1, 'no salio el push de habitos');
  const p = await descifrar(r.push[0].body, SUB);
  assert.deepEqual(p.ir, { ruta: 'habits', refId: '' });
});

// ── 4. La app ──────────────────────────────────────────────────────────────

test('la Home es una ruta valida, pero no abre ningun item', () => {
  const rutas = HTML.match(/window\._LBP_IR_RUTAS = \{([^}]*)\}/)[1];
  const abre = HTML.match(/window\._LBP_IR_ABRE = \{([^}]*)\}/)[1];
  assert.match(rutas, /\bhome\s*:/, 'la ruta home no esta en el mapa: el destino se descarta');
  assert.doesNotMatch(abre, /\bhome\s*:/, 'home no abre ningun item; estar en ABRE deja basura en window');
});

test('_lbpIr levanta la bandera solo para el asistente', () => {
  const tablas = HTML.match(/window\._LBP_IR_RUTAS = \{[^}]*\};/)[0]
    + HTML.match(/window\._LBP_IR_ABRE = \{[^}]*\};/)[0];
  const i = HTML.indexOf('window._lbpIr = function');
  assert.ok(i > 0);
  let nivel = 0, fuente = '';
  for (let j = HTML.indexOf('{', i); j < HTML.length; j++) {
    if (HTML[j] === '{') nivel++;
    else if (HTML[j] === '}' && --nivel === 0) { fuente = HTML.slice(i, j + 1) + ';\n'; break; }
  }
  const montar = () => {
    const win = { dispatchEvent: () => true, Event: class { constructor(t) { this.type = t; } } };
    return { win, ir: new Function('window', tablas + fuente + 'return window._lbpIr;')(win) };
  };
  const a = montar();
  a.ir({ ruta: 'home', refId: 'asistente' });
  assert.equal(a.win._lbpAbrirAsistente, true, 'el aviso agrupado no abre la ventana del asistente');
  const b = montar();
  b.ir({ ruta: 'tasks', refId: 't1' });
  assert.equal(b.win._lbpAbrirAsistente, false,
    'ir a una tarea deja la bandera prendida: la ventana se abriria sola despues');
});

test('la Home consume la bandera y la apaga', () => {
  // Sin apagarla, la ventana del asistente volveria a abrirse en cada navegacion
  // a la Home hasta recargar la app.
  const i = HTML.indexOf('_lbpAbrirAsistente');
  assert.ok(i > 0, 'nadie levanta la bandera');
  const home = HTML.slice(HTML.indexOf('var HomeScreen = function HomeScreen'), HTML.indexOf('var HomeScreen = function HomeScreen') + 200000);
  assert.ok(home.includes('_lbpAbrirAsistente'), 'la Home no lee la bandera: el destino no hace nada');
  assert.ok(/_lbpAbrirAsistente\s*=\s*false/.test(home), 'la Home no apaga la bandera que consume');
  assert.ok(home.includes("addEventListener('lbp_ir'"), 'la Home no escucha el aviso con la app ya abierta');
});

// ── 5. Ids largos: las reuniones que entran del calendario ─────────────────
// Medido en los datos reales el 14-dic-2026: 11 de 57 reuniones tienen un id de
// mas de 64 caracteres (el mas largo, 120), porque las de Google Calendar usan
// 'gcal_' + el id del evento + la fecha. Cortarlo deja un id que no resuelve
// ninguna reunion: la app navega a la pantalla y no abre nada.

const ID_GCAL = 'gcal_6kqj4or668ojebb5ccojcb9k6pi38bb1c5im8b9i6lh30p9oc4rm6d9kco20261215';

test('"Vence manana" de una reunion del calendario manda el id entero', async () => {
  assert.ok(ID_GCAL.length > 64, 'el id de la prueba no es largo: no mide nada');
  const kv = mundo({ meetings: [{ id: ID_GCAL, title: 'Aniversario', date: '2026-11-25' }] });
  const r = await correr(kv, VENCE, []);
  assert.equal(r.push.length, 1, 'no salio el push');
  const p = await descifrar(r.push[0].body, SUB);
  assert.deepEqual(p.ir, { ruta: 'meetings', refId: ID_GCAL },
    'el id llego cortado: la notificacion no va a poder abrir la reunion');
});

test('el aviso del asistente tampoco corta un id largo', async () => {
  // Dos topes en el camino: el del eco del modelo y el del destino. Un id de
  // 120 los cruza los dos.
  const largo = 'gcal_' + 'b'.repeat(107) + '20261125';
  assert.equal(largo.length, 120);
  const kv = mundo({ meetings: [] });
  const r = await correr(kv, ASIS, [JSON_OK([aviso('a1', 'meetings', largo)])]);
  const p = await descifrar(r.push[0].body, SUB);
  assert.deepEqual(p.ir, { ruta: 'meetings', refId: largo },
    'el asistente corta el id de una reunion del calendario');
});
