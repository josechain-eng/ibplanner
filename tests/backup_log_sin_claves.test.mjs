// El registro de respaldos (GET /backup-log) responde "se esta respaldando de
// verdad?" sin pedir clave. Por eso NUNCA puede devolver el nombre de una clave
// de sincronizacion: esa clave es lo unico que protege los datos (con ella,
// GET /sync?key= entrega el blob entero). Fecha y tamano alcanzan para el
// diagnostico; el nombre de la clave, no.
process.env.TZ = 'UTC';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cargarWorker, kvFalso, envFalso, conReloj } from './_arnes_cron.mjs';

const CLAVE = 'lbp_clave_de_prueba';   // inventada, nunca una real

async function leerRegistro(kv) {
  const w = await cargarWorker();
  const r = await w.fetch(new Request('https://x/backup-log'), envFalso({ LBP_KV: kv }));
  return { status: r.status, txt: await r.text() };
}

test('GET /backup-log no filtra la clave, aunque el registro guardado la tenga', async () => {
  // Una entrada vieja, del formato que guardaba la clave.
  const kv = kvFalso({
    backup_log: JSON.stringify([
      { t: Date.UTC(2026, 11, 15, 9, 0), fecha: '2026-12-15',
        copias: [{ key: CLAVE, bytes: 4729966 }] },
    ]),
  });
  const { status, txt } = await leerRegistro(kv);
  assert.equal(status, 200);
  assert.ok(!txt.includes(CLAVE), 'el cuerpo no debe contener la clave de sincronizacion');
  assert.ok(!txt.includes('"key"'), 'el cuerpo no debe traer un campo key');
  // y sigue sirviendo para lo que existe: fecha y tamano
  assert.ok(txt.includes('2026-12-15'), 'debe conservar la fecha');
  assert.ok(txt.includes('4729966'), 'debe conservar el tamano');
});

test('el cron de las 5am guarda el respaldo pero no escribe la clave en el registro', async () => {
  const kv = kvFalso({
    synckeys_registry: JSON.stringify([CLAVE]),
    ['data:' + CLAVE]: JSON.stringify({ tareas: [] }),
  });
  const w = await cargarWorker();
  // 09:00 UTC = 5am Bolivia, la ventana del respaldo
  await conReloj(Date.UTC(2026, 11, 16, 9, 0), () => w.scheduled({}, envFalso({ LBP_KV: kv })));

  // el respaldo se hizo de verdad
  assert.ok(kv._map.has('backup:' + CLAVE + ':2026-12-16'), 'debe existir la copia del dia');
  // pero el registro no nombra la clave
  const log = kv._map.get('backup_log');
  assert.ok(log, 'debe haber registro');
  assert.ok(!log.includes(CLAVE), 'el registro guardado no debe contener la clave');
});
