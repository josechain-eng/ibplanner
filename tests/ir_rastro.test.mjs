// El rastro del destino: ver donde se pierde una notificacion tocada.
//
// POR QUE EXISTE. 14-dic-2026. El deep-link no abre el item en el CELULAR, y ahi
// no hay consola que leer. Tres rondas de probar a ciegas --Pepe tocando la
// notificacion y yo adivinando desde la Mac-- no alcanzaron: en mi navegador la
// ventana abre y se queda, en su celular no. La cadena tiene cuatro saltos
// (push -> notificacion -> click -> app) y sin instrumentar no se sabe en cual
// muere.
//
// Cada salto deja una migaja en el Worker, que se lee con GET /ir-log?key=.
// No es para esta vez sola: la proxima vez que una notificacion no abra lo que
// tiene que abrir, se lee el rastro en vez de preguntarle a Pepe.
process.env.TZ = 'UTC';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cargarWorker, kvFalso, envFalso } from './_arnes_cron.mjs';

const RAIZ = path.join(import.meta.dirname, '..');
const SW = fs.readFileSync(path.join(RAIZ, 'sw.js'), 'utf8');
const HTML = fs.readFileSync(path.join(RAIZ, 'LifeBusinessPlanner2026.html'), 'utf8');
const CLAVE = 'lbp_prueba';

// ── 1. El Worker guarda y devuelve el rastro ───────────────────────────────
async function pedir(kv, metodo, ruta, body) {
  const env = envFalso({ LBP_KV: kv });
  const w = await cargarWorker();
  const init = { method: metodo };
  if (body !== undefined) init.body = JSON.stringify(body);
  const r = await w.fetch(new Request('https://x' + ruta, init), env);
  const txt = await r.text();
  let cuerpo = null; try { cuerpo = JSON.parse(txt); } catch (e) { /* no era JSON */ }
  return { status: r.status, cuerpo };
}

test('una migaja se guarda y se lee', async () => {
  const kv = kvFalso({});
  const p = await pedir(kv, 'POST', '/ir-log',
    { syncKey: CLAVE, paso: 'click', ruta: 'home', refId: 'asistente', clientes: 0 });
  assert.equal(p.status, 200, 'el worker no acepto la migaja');

  const g = await pedir(kv, 'GET', '/ir-log?key=' + CLAVE);
  assert.equal(g.status, 200);
  assert.equal(g.cuerpo.log.length, 1, 'el rastro salio vacio');
  assert.equal(g.cuerpo.log[0].paso, 'click');
  assert.equal(g.cuerpo.log[0].ruta, 'home');
  assert.ok(g.cuerpo.log[0].t, 'la migaja no tiene hora: sin orden no sirve de nada');
});

test('el rastro no devuelve la clave', async () => {
  const kv = kvFalso({});
  await pedir(kv, 'POST', '/ir-log', { syncKey: CLAVE, paso: 'app', ruta: 'tasks' });
  const g = await pedir(kv, 'GET', '/ir-log?key=' + CLAVE);
  assert.ok(!JSON.stringify(g.cuerpo).includes(CLAVE),
    'el rastro repite la sync key: un secreto no se imprime nunca');
});

test('el rastro se queda con las ultimas 20', async () => {
  const kv = kvFalso({});
  for (let i = 0; i < 25; i++) {
    await pedir(kv, 'POST', '/ir-log', { syncKey: CLAVE, paso: 'app', ruta: 'tasks', refId: 'n' + i });
  }
  const g = await pedir(kv, 'GET', '/ir-log?key=' + CLAVE);
  assert.equal(g.cuerpo.log.length, 20, 'el rastro crece sin limite');
  assert.equal(g.cuerpo.log[0].refId, 'n24', 'la mas nueva tiene que ir primero');
});

test('sin clave no hay rastro', async () => {
  const kv = kvFalso({});
  const g = await pedir(kv, 'GET', '/ir-log');
  assert.equal(g.status, 400);
  const p = await pedir(kv, 'POST', '/ir-log', { paso: 'click' });
  assert.equal(p.status, 400, 'una migaja sin clave no se puede guardar en ningun lado');
});

// ── 2. El service worker deja su migaja al tocar la notificacion ───────────
function cargarSW(opts) {
  const o = opts || {};
  const abiertas = [], mensajes = [], llamadas = [];
  const clientes = (o.clientes || []).map((c, i) => ({
    id: 'c' + i, focus: async () => c, postMessage: (m) => mensajes.push(m),
  }));
  const listeners = {};
  const self = {
    addEventListener: (t, f) => { (listeners[t] = listeners[t] || []).push(f); },
    registration: { scope: 'https://app.test/', showNotification: async () => {}, getNotifications: async () => [] },
    clients: { matchAll: async () => clientes, openWindow: async (u) => { abiertas.push(String(u)); return null; }, claim: async () => {} },
    skipWaiting: () => {},
    location: { href: 'https://app.test/sw.js' },
  };
  // El SW vuelve a nacer a cada rato: la config vive en la Cache API.
  const cfg = { workerUrl: 'https://w.test', syncKey: CLAVE };
  const caches = {
    open: async () => ({
      put: async () => {}, keys: async () => [], add: async () => {}, addAll: async () => {}, delete: async () => true,
      match: async (r) => (String(r && r.url || r).includes('/config') ? new Response(JSON.stringify(cfg)) : null),
    }),
    keys: async () => [], match: async () => null, delete: async () => true,
  };
  const fetchFalso = async (u, init) => {
    llamadas.push({ url: String(u && u.url ? u.url : u), body: init && init.body ? JSON.parse(init.body) : null });
    return new Response('{}');
  };
  new Function('self', 'caches', 'fetch', 'Request', 'Response', 'clients', SW)(
    self, caches, fetchFalso, Request, Response, self.clients);
  const clic = async (data) => {
    const esperas = [];
    const e = { waitUntil: (p) => esperas.push(p), notification: { data: data, close: () => {} } };
    for (const f of (listeners.notificationclick || [])) await f(e);
    await Promise.all(esperas);
    await new Promise(r => setTimeout(r, 0));
  };
  return { clic, abiertas, mensajes, llamadas };
}

const migajas = (sw) => sw.llamadas.filter(l => l.url.includes('/ir-log')).map(l => l.body);

test('tocar la notificacion deja migaja, con la app cerrada', async () => {
  const sw = cargarSW({ clientes: [] });
  await sw.clic({ ir: { ruta: 'home', refId: 'asistente' } });
  const m = migajas(sw);
  assert.equal(m.length, 1, 'el click no dejo rastro: no se sabe si llego a pasar');
  assert.equal(m[0].paso, 'click');
  assert.equal(m[0].ruta, 'home');
  assert.equal(m[0].clientes, 0, 'hay que anotar si habia una ventana viva: decide el camino');
  assert.ok(String(m[0].abre || '').includes('ir=home'),
    'hay que anotar la URL que se abre, que es justo donde se perdia el destino');
});

test('con la app abierta, la migaja dice que fue por mensaje', async () => {
  const sw = cargarSW({ clientes: [{}] });
  await sw.clic({ ir: { ruta: 'tasks', refId: 'abc' } });
  const m = migajas(sw);
  assert.equal(m.length, 1);
  assert.equal(m[0].clientes, 1);
  assert.equal(m[0].abre, '', 'con la app abierta no se abre ninguna URL');
  assert.equal(sw.mensajes.length, 1, 'y el mensaje tiene que salir igual');
});

test('una notificacion sin destino no ensucia el rastro', async () => {
  const sw = cargarSW({ clientes: [] });
  await sw.clic({});
  assert.equal(migajas(sw).length, 0,
    'anotar los clicks sin destino llenaria el rastro de ruido');
});

test('la migaja del click no frena la apertura de la app', async () => {
  const sw = cargarSW({ clientes: [] });
  await sw.clic({ ir: { ruta: 'home', refId: 'asistente' } });
  assert.equal(sw.abiertas.length, 1, 'la app tiene que abrirse igual aunque el rastro falle');
});

// ── 3. La app deja su migaja al recibir el destino ─────────────────────────
test('la app anota que el destino le llego', () => {
  const m = HTML.match(/window\._lbpIr\s*=\s*function[\s\S]*?\n\};/);
  assert.ok(m, 'no encontre _lbpIr');
  assert.ok(/ir-log/.test(m[0]),
    'la app no deja rastro al recibir un destino: no se puede saber si llego al celular');
  assert.ok(/paso\s*:\s*'app'/.test(m[0]), 'la migaja de la app tiene que decir de que salto es');
  assert.ok(/LBP_VERSION/.test(m[0]),
    'sin la version no se distingue "el arreglo no sirve" de "el celular tiene la version vieja"');
});

// ── 4. La marca de "ya mostrado" es un guardia de carrera, no un candado ───
// 14-dic-2026, la causa de fondo de "no me llego nada".
//
// El service worker guarda en cache cada alarmId que mostro, para que un aviso
// no suene dos veces: check() lo muestra desde la pagina y el push de la nube
// llega ~30 s despues. Pero la marca NO caducaba. El asistente usa el MISMO
// alarmId todo el dia (`asis_<fecha>_<pasada>`), asi que el primer aviso de la
// maniana se mostraba y TODOS los siguientes de esa pasada se tiraban en
// silencio. El worker registraba "enviadas 4, fallos 0" y en el celular no
// aparecia nada: el fallo silencioso con cara de sano, otra vez.
//
// Medido: 4 envios del asistente el 14-dic (12:20, 14:22, 14:39 y 15:04 UTC),
// los 4 aceptados por el push service; en el panel del celular, ninguno.
function cargarSWPush(marcas) {
  const mostradas = [];
  const cache = new Map(Object.entries(marcas || {}));
  const listeners = {};
  const self = {
    addEventListener: (t, f) => { (listeners[t] = listeners[t] || []).push(f); },
    registration: { scope: 'https://app.test/', getNotifications: async () => [],
      showNotification: async (titulo, op) => { mostradas.push({ titulo, op }); } },
    clients: { matchAll: async () => [], openWindow: async () => null, claim: async () => {} },
    skipWaiting: () => {}, location: { href: 'https://app.test/sw.js' },
  };
  const caches = {
    open: async (n) => ({
      keys: async () => [], add: async () => {}, addAll: async () => {}, delete: async () => true,
      put: async (r, resp) => { cache.set(String(r.url || r), await resp.text()); },
      match: async (r) => {
        const k = String(r && r.url || r);
        return cache.has(k) ? new Response(cache.get(k)) : null;
      },
    }),
    keys: async () => [], match: async () => null, delete: async () => true,
  };
  new Function('self', 'caches', 'fetch', 'Request', 'Response', 'clients', SW)(
    self, caches, async () => new Response('{}'), Request, Response, self.clients);
  const push = async (payload) => {
    const esperas = [];
    const e = { waitUntil: (p) => esperas.push(p), data: { json: () => payload } };
    for (const f of (listeners.push || [])) await f(e);
    await Promise.all(esperas);
  };
  return { push, mostradas };
}
const MARCA = (id) => 'https://lbp.local/fired/' + encodeURIComponent(id);
const AVISO = { title: 'Asistente', body: 'dos urgentes', alarmId: 'asis_2026-12-14_manana',
                tag: 'asistente', ir: { ruta: 'home', refId: 'asistente' } };

test('el aviso no suena dos veces si la pagina acaba de mostrarlo', async () => {
  const sw = cargarSWPush({ [MARCA(AVISO.alarmId)]: String(Date.now() - 20000) });
  await sw.push(AVISO);
  assert.equal(sw.mostradas.length, 0, 'sono dos veces el mismo aviso');
});

test('un aviso nuevo con el mismo id SI se muestra', async () => {
  // El asistente reusa el alarmId toda la pasada. Si la marca no caduca, el
  // segundo aviso del dia es invisible aunque el worker diga "enviado".
  const sw = cargarSWPush({ [MARCA(AVISO.alarmId)]: String(Date.now() - 40 * 60000) });
  await sw.push(AVISO);
  assert.equal(sw.mostradas.length, 1,
    'el aviso se tiro en silencio: el worker dice "enviado" y en el celular no aparece nada');
});

test('sin marca previa se muestra, y queda marcado', async () => {
  const sw = cargarSWPush({});
  await sw.push(AVISO);
  assert.equal(sw.mostradas.length, 1);
  await sw.push(AVISO);
  assert.equal(sw.mostradas.length, 1, 'el guardia de carrera dejo de guardar');
});

test('una marca ilegible no silencia el aviso', async () => {
  const sw = cargarSWPush({ [MARCA(AVISO.alarmId)]: 'vaya uno a saber' });
  await sw.push(AVISO);
  assert.equal(sw.mostradas.length, 1, 'ante la duda el aviso SALE; callarlo es el peor error');
});
