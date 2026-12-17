// GET /podar-registro?key=&dias=&aplicar=1
//
// El registro de claves manda en todo el sistema: el cron SOLO respalda y
// dispara alarmas de las claves que estan ahi, el asistente elige entre ellas y
// /briefing con el secreto compartido tambien. Hoy tiene cuatro entradas y un
// solo espacio vivo, asi que cada pasada del asistente y cada briefing parsean
// tres blobs (del orden de 9 MB de JSON) para quedarse con uno. Este repo ya se
// quedo dos veces sin aviso por un tick del cron que hacia demasiado.
//
// Podar es sacar entradas del REGISTRO. Nunca borra un blob: el dato se queda
// donde esta, con su propio vencimiento, y si ese equipo vuelve a sincronizar
// registerSyncKey lo mete de nuevo. Por eso se puede equivocar sin costo.
//
// El Worker corre en UTC; esta prueba tambien, sea cual sea la zona de la maquina.
process.env.TZ = 'UTC';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cargarWorker, kvFalso, envFalso, conReloj } from './_arnes_cron.mjs';

const AHORA = Date.UTC(2026, 11, 17, 13, 0);   // 9:00 Bolivia, jueves 17-dic-2026
const DIA = 86400000;
const VIVA     = 'lbp_espacio_vivo';          // claves inventadas, nunca una real
const CONGELADA = 'lbp_espacio_congelado';
const VACIA    = 'lbp_espacio_vacio';
const FANTASMA = 'lbp_espacio_fantasma';

function kvConLista(entradas) {
  const kv = kvFalso(entradas);
  const borrados = [];
  const del0 = kv.delete;
  kv.delete = async (k) => { borrados.push(k); return del0(k); };
  kv.list = async (opts) => {
    const pre = (opts && opts.prefix) || '';
    return { keys: [...kv._map.keys()].filter(n => n.indexOf(pre) === 0).map(n => ({ name: n })), list_complete: true };
  };
  kv._borrados = borrados;
  return kv;
}

const blob = (ms, extra) => JSON.stringify(Object.assign({ _cloudSaveTime: ms, tasks: [] }, extra || {}));

// El mundo de hoy: uno vivo, uno congelado hace dos meses, uno vacio sin marca
// de guardado y uno fantasma que ni blob tiene.
function mundo(o) {
  o = o || {};
  const e = {
    synckeys_registry: JSON.stringify(o.registro || [VIVA, CONGELADA, VACIA, FANTASMA]),
    ['data:' + VIVA]: blob(AHORA - 20 * 3600 * 1000),
    ['data:' + CONGELADA]: blob(AHORA - 62 * DIA),
    ['data:' + VACIA]: JSON.stringify({ tasks: [] }),   // sin _cloudSaveTime
  };
  if (o.ilegible) e['data:' + CONGELADA] = '{no soy json';
  return kvConLista(Object.assign(e, o.extra || {}));
}

async function podar(kv, consulta) {
  const env = envFalso({ LBP_KV: kv });
  const w = await cargarWorker();
  const r = await conReloj(AHORA, () => w.fetch(new Request('https://x/podar-registro' + consulta), env));
  const txt = await r.text();
  let cuerpo = null; try { cuerpo = JSON.parse(txt); } catch (e) { /* no era JSON */ }
  return { status: r.status, cuerpo };
}
const registro = (kv) => JSON.parse(kv._map.get('synckeys_registry'));

// ── la puerta ──────────────────────────────────────────────────────────────

test('sin clave no poda nada', async () => {
  const kv = mundo();
  const { status, cuerpo } = await podar(kv, '');
  assert.equal(status, 400);
  assert.equal(cuerpo.error, 'missing key');
  assert.equal(registro(kv).length, 4);
});

test('con una clave que no existe no poda nada', async () => {
  const kv = mundo();
  const { status } = await podar(kv, '?key=lbp_no_existe&aplicar=1');
  assert.equal(status, 401);
  assert.equal(registro(kv).length, 4);
});

test('no devuelve las claves', async () => {
  // Mismo criterio que /rebuild-registry y /backup-log: una clave robada no
  // puede entregar las otras.
  // Las dos respuestas, la del ensayo y la de la poda: la clave que se queda es
  // tan secreta como la que se va.
  for (const q of ['', '&aplicar=1']) {
    const { cuerpo } = await podar(mundo(), '?key=' + VIVA + q);
    const texto = JSON.stringify(cuerpo);
    for (const k of [VIVA, CONGELADA, VACIA, FANTASMA]) {
      assert.ok(texto.indexOf(k) === -1, 'no puede aparecer ' + k.slice(0, 8) + '... en "' + q + '"');
    }
  }
});

// ── el ensayo ──────────────────────────────────────────────────────────────

test('sin aplicar=1 no toca nada, solo cuenta', async () => {
  const kv = mundo();
  const { status, cuerpo } = await podar(kv, '?key=' + VIVA);
  assert.equal(status, 200);
  assert.equal(cuerpo.ensayo, true, 'el ensayo es el modo por defecto');
  assert.equal(cuerpo.enRegistro, 4);
  assert.equal(cuerpo.podarian, 3, 'congelado, vacio y fantasma');
  assert.equal(cuerpo.quedarian, 1);
  assert.deepEqual(registro(kv), [VIVA, CONGELADA, VACIA, FANTASMA], 'el registro no se movio');
});

test('el ensayo dice por que se iria cada uno, sin nombrarlo', async () => {
  const { cuerpo } = await podar(mundo(), '?key=' + VIVA);
  assert.deepEqual(cuerpo.motivos, { sinBlob: 1, sinGuardado: 1, viejos: 1 });
});

// ── la poda ────────────────────────────────────────────────────────────────

test('con aplicar=1 deja solo los espacios vivos', async () => {
  const kv = mundo();
  const { cuerpo } = await podar(kv, '?key=' + VIVA + '&aplicar=1');
  assert.equal(cuerpo.ensayo, false);
  assert.equal(cuerpo.podados, 3);
  assert.deepEqual(registro(kv), [VIVA]);
});

test('jamas borra un blob', async () => {
  // Es la razon por la que podar se puede deshacer: el dato se queda.
  const kv = mundo();
  await podar(kv, '?key=' + VIVA + '&aplicar=1');
  assert.deepEqual(kv._borrados, [], 'ninguna clave del KV se borra');
  assert.ok(kv._map.has('data:' + CONGELADA), 'el blob congelado sigue entero');
});

test('un blob ilegible no se poda: no se sabe de cuando es', async () => {
  // Podar por no poder leer seria el mismo error que los hallazgos 8 y 9.
  const kv = mundo({ ilegible: true });
  const { cuerpo } = await podar(kv, '?key=' + VIVA + '&aplicar=1');
  assert.ok(registro(kv).indexOf(CONGELADA) !== -1, 'se queda hasta saber que es');
  assert.equal(cuerpo.ilegibles, 1);
});

test('el corte se puede mover, y tiene tope', async () => {
  const kv = mundo();
  const { cuerpo } = await podar(kv, '?key=' + VIVA + '&dias=90');
  assert.equal(cuerpo.dias, 90);
  assert.equal(cuerpo.podarian, 2, 'con 90 dias el congelado de 62 se salva');
  const tope = await podar(mundo(), '?key=' + VIVA + '&dias=99999');
  assert.ok(tope.cuerpo.dias <= 365, 'un corte absurdo no desactiva la poda: ' + tope.cuerpo.dias);
  // Un dia es el corte mas peligroso: podaria todo lo que no sincronizo ayer.
  const piso = await podar(mundo(), '?key=' + VIVA + '&dias=1');
  assert.ok(piso.cuerpo.dias >= 7, 'un corte de un dia no puede podar lo de anteayer: ' + piso.cuerpo.dias);
  const cero = await podar(mundo(), '?key=' + VIVA + '&dias=0');
  assert.ok(cero.cuerpo.dias >= 7, 'ni un cero: ' + cero.cuerpo.dias);
});

// ── las redes ──────────────────────────────────────────────────────────────

test('nunca poda el espacio mas fresco, aunque parezca muerto', async () => {
  // Si TODO parece muerto (un reloj corrido, blobs raros), vaciar el registro
  // apagaria los respaldos y las alarmas de golpe. El mas fresco se queda
  // siempre, sea cual sea su edad.
  const kv = mundo({ registro: [CONGELADA, VACIA, FANTASMA],
    extra: { ['data:' + VIVA]: undefined } });
  kv._map.delete('data:' + VIVA);
  const { cuerpo } = await podar(kv, '?key=' + CONGELADA + '&aplicar=1');
  assert.deepEqual(registro(kv), [CONGELADA], 'queda el mas fresco de los que hay');
  assert.equal(cuerpo.quedan, 1);
});

test('un registro de un solo espacio no se toca', async () => {
  const kv = mundo({ registro: [CONGELADA] });
  const { cuerpo } = await podar(kv, '?key=' + CONGELADA + '&aplicar=1');
  assert.deepEqual(registro(kv), [CONGELADA]);
  assert.equal(cuerpo.podados, 0);
});

test('con el registro vacio no hay nada que podar', async () => {
  // Con el registro vacio, comprobar la clave la vuelve a inscribir (es el
  // respaldo de _syncKeyValida para una clave anterior al registro), asi que
  // para cuando se poda ya hay exactamente un espacio: el que pregunto. No
  // puede podarse a si mismo.
  const kv = mundo({ registro: [] });
  const { status, cuerpo } = await podar(kv, '?key=' + VIVA + '&aplicar=1');
  assert.equal(status, 200);
  assert.equal(cuerpo.enRegistro, 1);
  assert.equal(cuerpo.podados, 0);
  assert.deepEqual(registro(kv), [VIVA]);
});

test('un registro corrupto no deja a todos afuera', async () => {
  // Un registro que no es una lista hacia lanzar a registry.includes dentro de
  // registerSyncKey, y _syncKeyValida leia ese error como "clave invalida": un
  // registro corrupto dejaba a TODOS los equipos afuera de TODAS las rutas con
  // clave, y encima impedia que el primer /sync lo arreglara. Ahora el equipo
  // que pregunta lo rehace.
  const kv = mundo({ extra: { synckeys_registry: '{"no":"soy una lista"}' } });
  const { status, cuerpo } = await podar(kv, '?key=' + VIVA);
  assert.equal(status, 200, 'la clave sigue siendo valida');
  assert.equal(cuerpo.podarian, 0);
  assert.deepEqual(registro(kv), [VIVA], 'y el registro quedo rehecho');
});

test('un registro corrupto tampoco bloquea el resto de las rutas', async () => {
  // La poda es solo donde se noto. Lo que se arreglo esta en registerSyncKey,
  // asi que vale para cualquier ruta que pida clave.
  const kv = mundo({ extra: { synckeys_registry: 'no soy ni json' } });
  const env = envFalso({ LBP_KV: kv });
  const w = await cargarWorker();
  const r = await conReloj(AHORA, () => w.fetch(new Request('https://x/list-alarms?key=' + VIVA), env));
  assert.equal(r.status, 200, 'una clave buena no puede quedar afuera por el registro');
});

test('no gasta operaciones de lista', async () => {
  // Son 1.000 al dia en el plan gratuito y este repo ya se quedo sin ellas una
  // vez. Podar se resuelve leyendo el registro y los blobs: puras lecturas.
  const kv = mundo();
  const listas = [];
  const list0 = kv.list;
  kv.list = async (op) => { listas.push(op); return list0(op); };
  await podar(kv, '?key=' + VIVA + '&aplicar=1');
  assert.deepEqual(listas, [], 'ni una sola lista');
});
