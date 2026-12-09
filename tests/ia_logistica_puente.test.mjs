// GET /despacho-correos: el pasamanos de LECTURA a los hilos de logistica del puente que
// alimenta el informe de IA Logistica. Antes ese informe buscaba en el Gmail personal, donde
// el correo de logistica de Ventura no esta. Worker real; briefing, KV y red FALSOS.
// Lo que se prueba y por que: (1) devuelve el TEXTO de los correos, que es lo que el informe
// necesita para detectar un retraso o un almacenaje; (2) no gasta ni una llamada al modelo
// (es un pasamanos, no un analisis); (3) una key inventada no habla con el otro Worker;
// (4) el error NUNCA lleva la clave del briefing; (5) la app pide a este endpoint y ya no a Gmail.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const RAIZ = path.join(import.meta.dirname, '..');
const SRC = fs.readFileSync(path.join(RAIZ, 'worker.js'), 'utf8');
const HTML = fs.readFileSync(path.join(RAIZ, 'LifeBusinessPlanner2026.html'), 'utf8');

async function cargar() {
  const tmp = path.join(import.meta.dirname, '.worker_dcorreos_test.mjs');
  fs.writeFileSync(tmp, SRC);
  try { return (await import('file://' + tmp + '?t=' + Date.now())).default; }
  finally { fs.unlinkSync(tmp); }
}

const CLAVE_BRIEFING = 'secreto-del-briefing-no-debe-salir';
const fetchOriginal = globalThis.fetch;
afterEach(() => { globalThis.fetch = fetchOriginal; });

function hilo(ref, fecha, texto) {
  return { ref, asunto: 'RE: embarque ' + ref, con_codigo: true,
    correos: [{ id: 'm-' + ref, fecha, de: 'agente@aduana.test', texto }] };
}

let salidas, rutasBriefing;
function entorno(o) {
  o = o || {};
  salidas = []; rutasBriefing = [];
  // Cualquier salida a la red se anota: el modelo vive detras de globalThis.fetch.
  globalThis.fetch = async (u) => { salidas.push(String(u)); return new Response('{}', { status: 200 }); };
  const kv = new Map([['data:lbp_x', JSON.stringify({ imports: [], clients: [] })]]);
  const env = {
    BRIEFING_KEY: o.sinBriefKey ? undefined : CLAVE_BRIEFING,
    ANTHROPIC_API_KEY: 'x',
    LBP_KV: {
      get: async k => (kv.has(k) ? kv.get(k) : null),
      list: async op => ({ keys: [...kv.keys()].filter(n => n.indexOf((op && op.prefix) || '') === 0).map(n => ({ name: n })), list_complete: true }),
      put: async (k, v) => { kv.set(k, v); }
    },
    BRIEFING_SERVICE: { fetch: async (req) => {
      rutasBriefing.push(req.url);
      if (o.briefStatus) return new Response('no', { status: o.briefStatus });
      if (o.briefLanza) throw new Error('red caida hablando con ' + CLAVE_BRIEFING);
      return new Response(JSON.stringify({ hilos: o.hilos || [hilo('CMI187', '2026-12-05', 'El contenedor esta generando almacenaje desde el 02/12.')], actualizado: '2026-12-09T23:35:25.976Z' }), { status: 200 });
    } }
  };
  if (o.sinBinding) delete env.BRIEFING_SERVICE;
  return env;
}

const llamar = async (env, key) => {
  const r = await (await cargar()).fetch(new Request('https://x/despacho-correos?key=' + (key === undefined ? 'lbp_x' : key)), env);
  assert.equal(r.status, 200, 'toda respuesta es 200');
  return r.json();
};

test('devuelve el texto de los correos y no gasta una llamada al modelo', async () => {
  const b = await llamar(entorno());
  assert.equal(b.hilos.length, 1);
  assert.equal(b.hilos[0].ref, 'CMI187');
  assert.match(b.hilos[0].correos[0].texto, /almacenaje desde el 02\/12/);
  assert.equal(b.hilos[0].correos[0].fecha, '2026-12-05');
  assert.equal(b.ts, '2026-12-09T23:35:25.976Z');
  assert.equal(b.error, undefined);
  assert.deepEqual(salidas, [], 'un pasamanos no llama al modelo');
  assert.equal(rutasBriefing.length, 1);
});

test('los hilos vienen del mas nuevo al mas viejo', async () => {
  const b = await llamar(entorno({ hilos: [
    hilo('VIEJO', '2026-09-01', 'zarpe'), hilo('NUEVO', '2026-12-08', 'llegada'), hilo('MEDIO', '2026-11-01', 'transito')] }));
  assert.deepEqual(b.hilos.map(h => h.ref), ['NUEVO', 'MEDIO', 'VIEJO']);
});

test('una key inventada no habla con el otro Worker ni con el modelo', async () => {
  const b = await llamar(entorno(), 'lbp_inventada');
  assert.deepEqual(b.hilos, []);
  assert.match(b.error, /Key no valida/);
  assert.deepEqual(rutasBriefing, [], 'no se gasta una llamada entre Workers');
  assert.deepEqual(salidas, []);
});

test('sin key no hace nada', async () => {
  const b = await llamar(entorno(), '');
  assert.deepEqual(b.hilos, []);
  assert.match(b.error, /Falta key/);
  assert.deepEqual(rutasBriefing, []);
});

test('el briefing caido devuelve la forma vacia, no una excepcion', async () => {
  const b = await llamar(entorno({ briefStatus: 503 }));
  assert.deepEqual(b.hilos, []);
  assert.match(b.error, /Briefing respondio 503/);
});

test('el error NUNCA lleva la clave del briefing', async () => {
  for (const o of [{ briefLanza: true }, { briefStatus: 500 }]) {
    const b = await llamar(entorno(o));
    assert.ok(!JSON.stringify(b).includes(CLAVE_BRIEFING), 'la clave del briefing se filtro en: ' + JSON.stringify(b));
  }
});

test('sin el secreto del briefing avisa y no sale a la red', async () => {
  const b = await llamar(entorno({ sinBriefKey: true }));
  assert.match(b.error, /BRIEFING_KEY/);
  assert.deepEqual(rutasBriefing, []);
});

// ---- la app ----
// El informe de IA Logistica tiene que pedirle a ESTE endpoint. Si alguien vuelve a
// enchufarle Gmail, esta prueba cae.
test('el informe de IA Logistica lee el puente y ya no Gmail', () => {
  const a = HTML.indexOf('var runAiLogistics = function()');
  assert.ok(a > -1, 'no encuentro runAiLogistics en la app');
  const b = HTML.indexOf('return React.createElement', a);
  const cuerpo = HTML.slice(a, b);
  assert.ok(cuerpo.includes("/despacho-correos?key="), 'runAiLogistics no pide los correos al puente');
  assert.ok(!cuerpo.includes('googleapis.com/gmail'), 'runAiLogistics sigue buscando en Gmail');
  assert.ok(!cuerpo.includes('_gcalEnsureToken'), 'runAiLogistics sigue pidiendo el token de Google');
  assert.ok(cuerpo.includes('c.texto'), 'el contexto no incluye el texto de los correos');
});
