// Un pedido cortado no es una respuesta (21-dic-2026).
//
// La manana del 21-dic la tarjeta Ship mostro "Error de red al leer los correos de
// despachos" y se quedo ahi. La lectura del dia se arma con el modelo y tarda; el primer
// pedido de la manana murio esperando. La tarjeta no reintentaba: hasta que Pepe tocara
// "volver a leer", la mañana entera se veia como una falla.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const HTML = fs.readFileSync(path.join(import.meta.dirname, '..', 'LifeBusinessPlanner2026.html'), 'utf8');
const win = {};
{
  const i = HTML.indexOf('window._lbpFetchReintento = function');
  assert.ok(i > 0, 'falta window._lbpFetchReintento en la app');
  const j = HTML.indexOf('\n};', i);
  new Function('window', HTML.slice(i, j + 3))(win);
}

// `dormir` se inyecta para que las pruebas no esperen de verdad; devuelve lo que durmio.
const arnes = (respuestas) => {
  const cola = respuestas.slice(), siestas = [], pedidos = [];
  const traer = async (u) => {
    pedidos.push(String(u));
    const r = cola.shift();
    if (r instanceof Error) throw r;
    return { json: async () => r };
  };
  return { siestas, pedidos, opciones: { fetch: traer, dormir: async (ms) => { siestas.push(ms); } } };
};

test('si responde a la primera, no duerme ni repite el pedido', async () => {
  const a = arnes([{ propuestas: [1] }]);
  assert.deepEqual(await win._lbpFetchReintento('/x', a.opciones), { propuestas: [1] });
  assert.equal(a.pedidos.length, 1);
  assert.deepEqual(a.siestas, [], 'no tiene por que hacer esperar a nadie');
});

test('un pedido cortado se reintenta y la tarjeta recibe la respuesta', async () => {
  const a = arnes([new Error('Failed to fetch'), { propuestas: [2] }]);
  assert.deepEqual(await win._lbpFetchReintento('/x', a.opciones), { propuestas: [2] });
  assert.equal(a.pedidos.length, 2, 'no reintento');
  assert.equal(a.siestas.length, 1, 'reintento sin esperar: con el modelo armando la lectura, al toque vuelve a morir');
});

test('si la red esta caida de verdad, el error llega y la tarjeta lo dice', async () => {
  const a = arnes([new Error('uno'), new Error('dos')]);
  await assert.rejects(() => win._lbpFetchReintento('/x', a.opciones), /dos/);
  assert.equal(a.pedidos.length, 2, 'tiene que parar: un reintento infinito deja la tarjeta colgada');
});

test('se puede pedir mas de un reintento, y no da vueltas de mas', async () => {
  const a = arnes([new Error('1'), new Error('2'), { ok: true }]);
  assert.deepEqual(await win._lbpFetchReintento('/x', Object.assign({ veces: 3 }, a.opciones)), { ok: true });
  assert.equal(a.pedidos.length, 3);
});
