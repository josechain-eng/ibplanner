// Precalentado de la lectura del dia (21-dic-2026).
//
// Por que existe: las tarjetas Ship y «tareas propuestas de la semana» se arman con el
// modelo la PRIMERA vez que alguien abre la app cada dia, y eso tarda. La manana del
// 21-dic Pepe abrio ~8:00 y vio «Error de red al leer los correos de despachos»: su
// pedido murio esperando y la tarjeta no reintenta. Las cachas de ese dia recien
// quedaron hechas 9:50 y 10:53, cuando alguien aguanto la espera.
//
// Idea: dejarlas listas antes de que abra, y solo para quien de verdad las usa.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { cargarWorker, kvFalso, conReloj } from './_arnes_cron.mjs';

const fetchOriginal = globalThis.fetch;
afterEach(() => { globalThis.fetch = fetchOriginal; });

// 10:41 UTC = 6:41 en Bolivia, antes de que Pepe abra la app.
const TEMPRANO = Date.UTC(2026, 11, 22, 10, 41, 0);
const HOY_BOL = '2026-12-22';

function entorno(usos) {
  const kv = kvFalso(Object.assign({
    'synckeys_registry': JSON.stringify(['lbp_x', 'lbp_nadie']),
    'data:lbp_x': JSON.stringify({ tasks: [] }),
    'data:lbp_nadie': JSON.stringify({ tasks: [] }),
  }, usos || {}));
  // El arnes del cron no trae list(), y _syncKeyValida lo usa para comprobar que
  // data:<clave> existe con ese nombre exacto. Sin esto toda lectura responde
  // "Key no valida" y la prueba mediria otra cosa.
  kv.list = async (op) => ({ keys: [...kv._map.keys()]
    .filter(n => n.indexOf((op && op.prefix) || '') === 0).map(n => ({ name: n })) });
  const modelo = [];
  globalThis.fetch = async (u, init) => {
    const host = new URL(String(u && u.url ? u.url : u)).host;
    assert.equal(host, 'api.anthropic.com', 'solo se permite hablar con Anthropic (falso)');
    const cuerpo = String((init && init.body) || '');
    modelo.push(cuerpo);
    // Ship pide un veredicto POR HILO; devolver la lista vacia cuenta como tanda
    // caida y entonces no se cachea nada (y la prueba no mediria el precalentado).
    let user = '';
    try { user = JSON.parse(cuerpo).messages[0].content; } catch (err) { user = ''; }
    const hilos = [...String(user).matchAll(/### HILO n=(\d+) ref=(\S+)/g)]
      .map(m => ({ n: Number(m[1]), ref: m[2], importId: null, campos: {}, hechos: [] }));
    return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify({ propuestas: [], hilos }) }] }), { status: 200 });
  };
  const env = {
    LBP_KV: kv, ANTHROPIC_API_KEY: 'x', BRIEFING_KEY: 'bk',
    // El puente responde distinto a cada lectura: /ventura-emails para las tareas,
    // /despacho-correos para Ship. Sin contenido los dos endpoints salen por un atajo
    // que no cachea nada, y la prueba mediria el atajo en vez del precalentado.
    BRIEFING_SERVICE: { fetch: async (r) => {
      const ruta = new URL(String(r && r.url ? r.url : r)).pathname;
      const cuerpo = ruta === '/despachos-correo'
        ? { actualizado: '2026-12-22T09:00:00Z', hilos: [{ ref: 'CMI900', asunto: 'Embarque Mango',
            correos: [{ fecha: '2026-12-21T09:00:00', de: 'agente@aduana.bo', texto: 'La carga llego a Arica.' }] }] }
        : { ts: '2026-12-22T09:00:00Z', emails: [{ threadId: 'o-1', subject: 'Pago royalty', from: 'Ana <ana@x.com>',
            date: '2026-12-21T09:00:00', snippet: 'Favor revisar el pago' }] };
      return new Response(JSON.stringify(cuerpo), { status: 200 });
    } },
  };
  return { kv, env, modelo };
}

const correr = async (env, ms) => conReloj(ms, async () => (await cargarWorker()).scheduled({ cron: '* * * * *' }, env));
const claves = (kv) => [...kv._map.keys()];

test('a las 6:41 deja lista la lectura del dia de quien la usa', async () => {
  const { kv, env } = entorno({ 'uso:tprop:lbp_x': '15', 'uso:despupd:lbp_x': '1' });
  await correr(env, TEMPRANO);
  assert.ok(claves(kv).includes('tprop:lbp_x:' + HOY_BOL + ':15'), 'falta la lectura de tareas del dia: ' + claves(kv).join(', '));
  assert.ok(claves(kv).includes('despupd:lbp_x:' + HOY_BOL), 'falta la lectura de despachos del dia: ' + claves(kv).join(', '));
});

test('no gasta modelo en un equipo que nunca abrio esas tarjetas', async () => {
  // lbp_nadie esta en el registro pero jamas pidio estas lecturas: calentarlas
  // seria pagarle al modelo todos los dias por nada.
  const { kv, env } = entorno({ 'uso:tprop:lbp_x': '15' });
  await correr(env, TEMPRANO);
  assert.ok(!claves(kv).some(k => k.indexOf('lbp_nadie') >= 0 && (k.indexOf('tprop:') === 0 || k.indexOf('despupd:') === 0)),
    'calento una clave que no usa las tarjetas: ' + claves(kv).join(', '));
});

test('calienta con los mismos dias que pide la app, no con un numero inventado', async () => {
  // La cache lleva el `days` en su nombre. Si calentamos 15 y la app pide 30,
  // el trabajo no le sirve a nadie y encima se paga dos veces.
  const { kv, env } = entorno({ 'uso:tprop:lbp_x': '30' });
  await correr(env, TEMPRANO);
  assert.ok(claves(kv).includes('tprop:lbp_x:' + HOY_BOL + ':30'), 'no respeto los dias del uso real: ' + claves(kv).join(', '));
});

test('dos disparos del cron en la misma ventana no pagan el modelo dos veces', async () => {
  // Las ventanas son de 5 minutos porque Cloudflare pierde ~20% de los disparos.
  const { env, modelo } = entorno({ 'uso:tprop:lbp_x': '15', 'uso:despupd:lbp_x': '1' });
  await correr(env, TEMPRANO);
  const primera = modelo.length;
  await correr(env, TEMPRANO + 60000);
  assert.ok(primera > 0, 'la primera pasada no llamo al modelo');
  assert.equal(modelo.length, primera, 'la segunda pasada volvio a pagar el modelo');
});

test('fuera de la ventana de la manana no calienta nada', async () => {
  const { kv, env } = entorno({ 'uso:tprop:lbp_x': '15', 'uso:despupd:lbp_x': '1' });
  await correr(env, Date.UTC(2026, 11, 22, 17, 41, 0));   // 13:41 en Bolivia
  assert.ok(!claves(kv).some(k => k.indexOf('tprop:') === 0 || k.indexOf('despupd:') === 0),
    'calento fuera de hora: ' + claves(kv).join(', '));
});
