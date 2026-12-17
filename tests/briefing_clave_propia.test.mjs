// GET /briefing: desde la auditoria del 16-dic-2026 PIDE una clave, pero despues
// la ignoraba: recorria el registro entero y devolvia el blob mas fresco de
// CUALQUIER equipo. Con una clave valida tiene que devolver los datos de ESA
// clave. Dos preguntas distintas con dos respuestas distintas:
//   - clave de sincronizacion -> los datos de ese espacio, y solo esos.
//   - secreto compartido entre los dos workers (BRIEFING_KEY) -> "los datos
//     actuales de Pepe", que es el blob mas fresco del registro. Es el que usa
//     el worker del briefing diario, que no tiene ninguna clave de equipo.
//
// El Worker corre en UTC; esta prueba tambien, sea cual sea la zona de la maquina.
process.env.TZ = 'UTC';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cargarWorker, kvFalso, envFalso, conReloj } from './_arnes_cron.mjs';

const AHORA = Date.UTC(2026, 11, 17, 13, 0);   // 9:00 Bolivia, jueves 17-dic-2026
const H = 3600000;
const VIVA  = 'lbp_espacio_vivo';        // claves inventadas, nunca una real
const VIEJA = 'lbp_espacio_congelado';
const SECRETO = 'briefing-falsa';        // el que pone envFalso en BRIEFING_KEY

function kvConLista(entradas) {
  const kv = kvFalso(entradas);
  kv.list = async (opts) => {
    const pre = (opts && opts.prefix) || '';
    return { keys: [...kv._map.keys()].filter(n => n.indexOf(pre) === 0).map(n => ({ name: n })), list_complete: true };
  };
  return kv;
}

// Dos espacios: el congelado es el que mas tareas tiene, el vivo es el mas
// fresco. Asi una prueba no puede pasar por casualidad: los dos se distinguen
// por el contenido Y por la fecha.
function mundo(extra) {
  return kvConLista(Object.assign({
    synckeys_registry: JSON.stringify([VIEJA, VIVA]),
    ['data:' + VIVA]: JSON.stringify({
      _cloudSaveTime: AHORA - 2 * H,
      tasks: [{ title: 'tarea del equipo vivo', status: 'INBOX' }],
      projects: [], meetings: [], goals: [], habits: [],
    }),
    ['data:' + VIEJA]: JSON.stringify({
      _cloudSaveTime: AHORA - 60 * 24 * H,
      tasks: [{ title: 'tarea vieja uno', status: 'INBOX' }, { title: 'tarea vieja dos', status: 'INBOX' }],
      projects: [], meetings: [], goals: [], habits: [],
    }),
    // Una alarma de hoy en CADA espacio: el conteo tiene que poder distinguirlos.
    ['alarms:' + VIVA]: JSON.stringify([{ alarmId: 'a1', triggerAt: AHORA + H }]),
    ['alarms:' + VIEJA]: JSON.stringify([{ alarmId: 'b1', triggerAt: AHORA + 2 * H },
                                         { alarmId: 'b2', triggerAt: AHORA + 3 * H }]),
  }, extra || {}));
}

async function pedir(kv, consulta, opts) {
  const o = opts || {};
  const env = envFalso({ LBP_KV: kv });
  if (o.sinSecreto) delete env.BRIEFING_KEY;
  const w = await cargarWorker();
  const r = await conReloj(AHORA, () => w.fetch(new Request('https://x/briefing' + consulta), env));
  const txt = await r.text();
  let cuerpo = null; try { cuerpo = JSON.parse(txt); } catch (e) { /* no era JSON */ }
  return { status: r.status, cuerpo };
}

const titulos = (c) => (c.tasks.items || []).map((t) => t.title);

// ── lo que ya estaba bien: la puerta ────────────────────────────────────────

test('/briefing sin clave no entrega nada', async () => {
  const { status, cuerpo } = await pedir(mundo(), '');
  assert.equal(status, 400);
  assert.equal(cuerpo.error, 'missing key');
});

test('/briefing con una clave que no existe no entrega nada', async () => {
  const { status, cuerpo } = await pedir(mundo(), '?key=lbp_no_existe');
  assert.equal(status, 401);
  assert.equal(cuerpo.error, 'invalid key');
});

// ── mejora 4: la clave elige el espacio ─────────────────────────────────────

test('con una clave de sincronizacion devuelve los datos de ESE espacio', async () => {
  const { status, cuerpo } = await pedir(mundo(), '?key=' + VIEJA);
  assert.equal(status, 200);
  // El espacio vivo es MAS FRESCO: si la ruta siguiera eligiendo por frescura,
  // aca veriamos su tarea en vez de las dos del espacio pedido.
  assert.deepEqual(titulos(cuerpo), ['tarea vieja uno', 'tarea vieja dos']);
  assert.equal(cuerpo.tasks.count, 2);
  assert.equal(cuerpo.lastSync, new Date(AHORA - 60 * 24 * H).toISOString());
});

test('con la clave del espacio vivo devuelve el espacio vivo', async () => {
  const { cuerpo } = await pedir(mundo(), '?key=' + VIVA);
  assert.deepEqual(titulos(cuerpo), ['tarea del equipo vivo']);
});

test('cuenta las alarmas de ESE espacio, no las de todos', async () => {
  const vivo = await pedir(mundo(), '?key=' + VIVA);
  const viejo = await pedir(mundo(), '?key=' + VIEJA);
  assert.equal(vivo.cuerpo.activeAlarms, 1, 'el espacio vivo tiene una alarma hoy');
  assert.equal(viejo.cuerpo.activeAlarms, 2, 'el congelado tiene dos');
});

test('una clave registrada que todavia no sincronizo no recibe los datos de otro equipo', async () => {
  const kv = mundo({ synckeys_registry: JSON.stringify([VIEJA, VIVA, 'lbp_recien_nacida']) });
  const { status, cuerpo } = await pedir(kv, '?key=lbp_recien_nacida');
  assert.equal(status, 404);
  assert.match(String(cuerpo.error), /sync/i);
  assert.equal(cuerpo.tasks, undefined, 'no puede venir con los datos de otro espacio');
});

// ── mejora 4b: el worker hermano pregunta otra cosa ─────────────────────────

test('con el secreto compartido devuelve el blob MAS FRESCO del registro', async () => {
  const { status, cuerpo } = await pedir(mundo(), '?key=' + SECRETO);
  assert.equal(status, 200);
  assert.deepEqual(titulos(cuerpo), ['tarea del equipo vivo'], 'el mas fresco es el vivo');
  assert.equal(cuerpo.lastSync, new Date(AHORA - 2 * H).toISOString());
});

test('con el secreto compartido suma las alarmas de hoy de todos los espacios', async () => {
  const { cuerpo } = await pedir(mundo(), '?key=' + SECRETO);
  assert.equal(cuerpo.activeAlarms, 3, 'una del vivo mas dos del congelado');
});

test('sin el secreto configurado, ese camino no existe', async () => {
  // Sin BRIEFING_KEY en el worker, la cadena vacia no puede volverse una llave
  // maestra: el pedido se rechaza como cualquier clave desconocida.
  const { status } = await pedir(mundo(), '?key=' + SECRETO, { sinSecreto: true });
  assert.equal(status, 401);
});

test('el secreto compartido no se confunde con una clave de sincronizacion', async () => {
  // Si alguien registrara una clave con el mismo texto que el secreto, el
  // camino del secreto manda: no hay ambiguedad silenciosa.
  const kv = mundo({ synckeys_registry: JSON.stringify([VIEJA, VIVA]) });
  const { status, cuerpo } = await pedir(kv, '?key=' + encodeURIComponent(SECRETO));
  assert.equal(status, 200);
  assert.deepEqual(titulos(cuerpo), ['tarea del equipo vivo']);
});
