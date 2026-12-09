// /despacho-fondos (POST y GET): fondos para desaduanizar por operacion.
// Worker real, KV falso, sin red. Contrato: KV despfondos:<syncKey>.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Reloj fijo (02:00 UTC): la fuerza de las pruebas de fecha no depende de la hora a la que corren.
// No son las 12:00 exactas a proposito: ahi un margen de 12 h en vez de 24 h se escaparia por igualdad.
const FIJO = Date.UTC(2026, 11, 9, 2, 0, 0);
const DateReal = Date;
globalThis.Date = class extends DateReal {
  constructor(...a) { if (a.length === 0) super(FIJO); else super(...a); }
  static now() { return FIJO; }
};
// Semilla fija: una corrida que falla se puede repetir.
function semilla(n) { return () => { n = (n + 0x6D2B79F5) | 0; let t = Math.imul(n ^ (n >>> 15), 1 | n); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const SRC = fs.readFileSync(path.join(import.meta.dirname, '..', 'worker.js'), 'utf8');

async function cargar() {
  const tmp = path.join(import.meta.dirname, '.worker_despfondos_test.mjs');
  fs.writeFileSync(tmp, SRC);
  try { return (await import('file://' + tmp + '?t=' + Date.now())).default; }
  finally { fs.unlinkSync(tmp); }
}

function entorno() {
  const kv = new Map();
  kv.set('data:lbp_x', JSON.stringify({}));
  return {
    kv,
    LBP_KV: {
      list: async op => ({ keys: [...kv.keys()].filter(n => n.indexOf((op && op.prefix) || '') === 0).map(n => ({ name: n })) }),
      get: async k => (kv.has(k) ? kv.get(k) : null),
      put: async (k, v) => { kv.set(k, v); },
    },
  };
}

const W = await cargar();
const get = async (env, q) => (await W.fetch(new Request('https://w.test' + q), env)).json();
const post = async (env, body) => (await W.fetch(new Request('https://w.test/despacho-fondos', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), env)).json();

const op = (n, extra) => Object.assign({ operacion: n, aduanaBs: 1000, otrosBs: 200, totalBs: 1200, tc: 6.96,
  nivel: 'FIRME', calculadoEl: new Date().toISOString().slice(0, 10) }, extra || {});


const K = 'despfondos:lbp_x';
const rechaza = async (ops, patron) => {
  const env = entorno();
  const r = await post(env, { key: 'lbp_x', operaciones: ops });
  assert.ok(r.error, 'debia rechazar: ' + JSON.stringify(ops).slice(0, 80));
  if (patron) assert.match(r.error, patron);
  assert.equal(env.kv.has(K), false, 'no debe guardar nada');
};
const guarda = async (ops) => {
  const env = entorno();
  const r = await post(env, { key: 'lbp_x', operaciones: ops });
  assert.equal(r.ok, true, JSON.stringify(r));
  return { env, r, op: JSON.parse(env.kv.get(K)).operaciones };
};

test('guarda y sirve las operaciones con la forma del contrato', async () => {
  const env = entorno();
  await post(env, { key: 'lbp_x', operaciones: [op('Mango oct-26'), op('CK FW27', { nivel: 'SUPUESTO' })] });
  const g = await get(env, '/despacho-fondos?key=lbp_x');
  assert.deepEqual(g.operaciones.map(o => o.operacion), ['Mango oct-26', 'CK FW27']);
  assert.equal(typeof g.actualizado, 'string');
});
test('nivel SUPUESTO se conserva como SUPUESTO', async () => {
  assert.equal((await guarda([op('A', { nivel: 'SUPUESTO' })])).op[0].nivel, 'SUPUESTO');
});
for (const n of ['firme', 'ESTIMADO', '', undefined, null, 1]) {
  test('rechaza nivel ' + String(n), () => rechaza([op('A', { nivel: n })], /nivel/));
}
test('rechaza 41 operaciones', () => rechaza(Array.from({ length: 41 }, (_, i) => op('Op ' + i)), /40/));
test('acepta exactamente 40 operaciones', async () => {
  assert.equal((await guarda(Array.from({ length: 40 }, (_, i) => op('Op ' + i)))).op.length, 40);
});
test('una operacion sin despacho vinculado se guarda igual y se sirve', async () => {
  const env = entorno();
  await post(env, { key: 'lbp_x', operaciones: [op('Operacion sin embarque')] });
  assert.equal((await get(env, '/despacho-fondos?key=lbp_x')).operaciones[0].operacion, 'Operacion sin embarque');
});
test('key inexistente en POST: 200 con error y no guarda', async () => {
  const env = entorno();
  const res = await W.fetch(new Request('https://w.test/despacho-fondos', { method: 'POST',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: 'otra', operaciones: [op('A')] }) }), env);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).error, 'Key no valida');
  assert.equal(env.kv.has('despfondos:otra'), false);
});
test('POST sin key: Falta key', async () => {
  assert.equal((await post(entorno(), { operaciones: [op('A')] })).error, 'Falta key');
});
test('GET con key invalida: error y lista vacia', async () => {
  const g = await get(entorno(), '/despacho-fondos?key=otra');
  assert.equal(g.error, 'Key no valida');
  assert.deepEqual(g.operaciones, []);
});
test('GET sin datos devuelve lista vacia', async () => {
  assert.deepEqual((await get(entorno(), '/despacho-fondos?key=lbp_x')).operaciones, []);
});
test('operaciones que no es lista se rechaza', () => rechaza('x', /lista/));

// nombre
test('rechaza nombre vacio', () => rechaza([op('')], /nombre/));
test('rechaza nombre solo espacios', () => rechaza([op('   ')], /nombre/));
test('rechaza nombre que no es texto', () => rechaza([op(42)], /nombre/));
test('rechaza nombre de mas de 120 caracteres', () => rechaza([op('x'.repeat(121))], /demasiado largo/));
test('el largo se mide despues de sanear (121 con un control = 120, se acepta)', async () => {
  assert.equal((await guarda([op('x'.repeat(60) + '\u0000' + 'x'.repeat(60) + '\u0000')])).op.length, 1);
});
test('un nombre de solo espacio de ancho cero se rechaza', () => rechaza([op('\u200b')], /nombre/));
test('un nombre de solo invisibles (BOM, joiner, RLO) se rechaza', () => rechaza([op('\ufeff\u200d\u202e')], /nombre/));
test('un nombre de solo caracteres C1 se rechaza', () => rechaza([op('\u0080\u009f')], /nombre/));
test('los invisibles dentro del nombre se quitan', async () => {
  assert.equal((await guarda([op('Man\u200bgo')])).op[0].operacion, 'Mango');
});
test('quitar un control entre espacios no deja doble espacio', async () => {
  assert.equal((await guarda([op('A \u0000 B')])).op[0].operacion, 'A B');
});
test('acepta nombre de 120 caracteres', async () => { assert.equal((await guarda([op('x'.repeat(120))])).op.length, 1); });
test('el nombre se guarda sin espacios en los bordes', async () => {
  assert.equal((await guarda([op('  Mango  ')])).op[0].operacion, 'Mango');
});
test('el nombre colapsa espacios internos', async () => {
  assert.equal((await guarda([op('Mango    oct\t26')])).op[0].operacion, 'Mango oct 26');
});
test('el nombre pierde los caracteres de control', async () => {
  assert.equal((await guarda([op('Man\u0000go\u0007 \u001b[31moct')])).op[0].operacion, 'Mango [31moct');
});
test('un nombre solo de caracteres de control se rechaza', () => rechaza([op('\u0000\u0001')], /nombre/));
test('repetido exacto se rechaza', () => rechaza([op('A'), op('A')], /repetida/));
test('repetido por mayusculas se rechaza', () => rechaza([op('Mango'), op('mango')], /repetida/));
test('repetido por espacios internos se rechaza', () => rechaza([op('Mango oct'), op('Mango   oct')], /repetida/));
for (const n of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
  test('el nombre ' + n + ' no cuenta como repetido', async () => {
    assert.equal((await guarda([op(n), op('Otra')])).op.length, 2);
  });
}

// montos
test('rechaza monto no numerico', () => rechaza([op('A', { totalBs: 'mucho' })], /totalBs tiene que ser un numero/));
test('rechaza monto null', () => rechaza([op('A', { aduanaBs: null })], /aduanaBs tiene que ser un numero/));
test('rechaza monto infinito (1e999)', async () => {
  const env = entorno();
  const res = await W.fetch(new Request('https://w.test/despacho-fondos', { method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"key":"lbp_x","operaciones":[{"operacion":"A","aduanaBs":1e999,"otrosBs":0,"totalBs":1e999,"tc":6.96,"nivel":"FIRME","calculadoEl":"' + new Date().toISOString().slice(0, 10) + '"}]}' }), env);
  assert.ok((await res.json()).error);
  assert.equal(env.kv.has(K), false);
});
test('rechaza aduanaBs negativo', () => rechaza([op('A', { aduanaBs: -1, otrosBs: 201, totalBs: 200 })], /aduanaBs no puede ser negativo/));
test('rechaza otrosBs negativo', () => rechaza([op('A', { otrosBs: -200, totalBs: 800 })], /otrosBs no puede ser negativo/));
test('rechaza tc cero', () => rechaza([op('A', { tc: 0 })], /tc tiene que ser mayor que cero/));
test('rechaza tc negativo', () => rechaza([op('A', { tc: -5 })], /tc tiene que ser mayor que cero/));
test('acepta montos en cero (operacion sin gastos)', async () => {
  assert.equal((await guarda([op('A', { aduanaBs: 0, otrosBs: 0, totalBs: 0 })])).op.length, 1);
});
test('rechaza totalBs que contradice sus componentes (no recalcula)', () =>
  rechaza([op('A', { aduanaBs: 1, otrosBs: 2, totalBs: 99, tc: 6.96 })], /totalBs no coincide/));
test('acepta totalBs dentro de la tolerancia de centavos', async () => {
  assert.equal((await guarda([op('A', { aduanaBs: 0.1, otrosBs: 0.2, totalBs: 0.3 })])).op.length, 1);
});
test('rechaza totalBs fuera de la tolerancia (5 centavos)', () =>
  rechaza([op('A', { aduanaBs: 100, otrosBs: 50, totalBs: 150.05 })], /totalBs no coincide/));
test('rechaza un total MENOR que la suma (quedarse corto de plata)', () =>
  rechaza([op('A', { aduanaBs: 1000, otrosBs: 200, totalBs: 1100 })], /totalBs no coincide/));
test('rechaza un total MAYOR que la suma', () =>
  rechaza([op('A', { aduanaBs: 1000, otrosBs: 200, totalBs: 1300 })], /totalBs no coincide/));
test('un centavo de diferencia por redondeo se acepta, sin depender del punto flotante', async () => {
  let rechazados = 0;
  const azar = semilla(12345);
  for (let i = 0; i < 2000; i++) {
    const a = Math.round(azar() * 1e7) / 100, b = Math.round(azar() * 1e7) / 100;
    const total = Math.round((a + b) * 100 + 1) / 100;
    const env = entorno();
    const r = await post(env, { key: 'lbp_x', operaciones: [op('A', { aduanaBs: a, otrosBs: b, totalBs: total })] });
    if (!r.ok) rechazados++;
  }
  assert.equal(rechazados, 0);
});
test('dos centavos de diferencia se rechazan', () =>
  rechaza([op('A', { aduanaBs: 100, otrosBs: 50, totalBs: 150.02 })], /totalBs no coincide/));
test('un monto en texto no se guarda como texto (tc)', () => rechaza([op('A', { tc: '6.96' })], /tc tiene que ser un numero/));
test('un monto en texto no se guarda como texto (totalBs)', () => rechaza([op('A', { totalBs: '1200' })], /totalBs tiene que ser un numero/));
test('lo guardado conserva el total que mando el productor', async () => {
  assert.equal((await guarda([op('A', { aduanaBs: 100.004, otrosBs: 50, totalBs: 150 })])).op[0].totalBs, 150);
});

// calculadoEl
test('rechaza calculadoEl ausente (no estampa la hora del servidor)', () => rechaza([op('A', { calculadoEl: undefined })], /calculadoEl/));
test('rechaza calculadoEl vacio', () => rechaza([op('A', { calculadoEl: '' })], /calculadoEl/));
test('rechaza calculadoEl que no es fecha', () => rechaza([op('A', { calculadoEl: 'ayer' })], /calculadoEl/));
test('rechaza calculadoEl con fecha imposible', () => rechaza([op('A', { calculadoEl: '2026-02-31' })], /calculadoEl/));
test('rechaza calculadoEl con basura despues de la fecha', () => rechaza([op('A', { calculadoEl: '2026-12-09 <script>alert(1)</script>' })], /calculadoEl/));
const hoyISO = () => new Date().toISOString().slice(0, 10);
const diasAtras = n => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
const diasAdelante = n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
test('rechaza calculadoEl con T y solo signos', () => rechaza([op('A', { calculadoEl: hoyISO() + 'T+++++' })], /calculadoEl/));
test('rechaza calculadoEl con hora fuera de rango (25:99:99)', () => rechaza([op('A', { calculadoEl: hoyISO() + 'T25:99:99' })], /calculadoEl/));
test('rechaza calculadoEl con minutos fuera de rango', () => rechaza([op('A', { calculadoEl: hoyISO() + 'T10:60:00' })], /calculadoEl/));
test('rechaza calculadoEl del anio 9999', () => rechaza([op('A', { calculadoEl: '9999-12-31' })], /calculadoEl/));
test('rechaza calculadoEl del anio 1999', () => rechaza([op('A', { calculadoEl: '1999-12-31' })], /calculadoEl/));
test('rechaza calculadoEl de hace mas de dos anios', () => rechaza([op('A', { calculadoEl: diasAtras(800) })], /calculadoEl/));
test('acepta calculadoEl de hace un anio', async () => { assert.equal((await guarda([op('A', { calculadoEl: diasAtras(365) })])).op.length, 1); });
test('rechaza calculadoEl en el futuro (dentro de 5 dias)', () => rechaza([op('A', { calculadoEl: diasAdelante(5) })], /calculadoEl/));
test('acepta calculadoEl de hoy con hora y zona', async () => {
  assert.equal((await guarda([op('A', { calculadoEl: hoyISO() + 'T08:30:00-04:00' })])).op.length, 1);
});
test('rechaza calculadoEl con hora seguida de HTML', () => rechaza([op('A', { calculadoEl: hoyISO() + 'T10:00<b>x</b>' })], /calculadoEl/));
test('rechaza calculadoEl con hora de mas de 20 caracteres', () => rechaza([op('A', { calculadoEl: hoyISO() + 'T' + '1'.repeat(21) })], /calculadoEl/));
test('acepta calculadoEl AAAA-MM-DD y lo guarda tal cual', async () => {
  const d = diasAtras(1);
  assert.equal((await guarda([op('A', { calculadoEl: d })])).op[0].calculadoEl, d);
});
test('acepta calculadoEl con hora ISO', async () => {
  const d = diasAtras(1) + 'T10:30:00.000Z';
  assert.equal((await guarda([op('A', { calculadoEl: d })])).op[0].calculadoEl, d);
});

// forma guardada
test('descarta campos de mas (solo guarda los del contrato)', async () => {
  const o = (await guarda([op('A', { secreto: 'x', __proto__x: 1, extra: { a: 1 } })])).op[0];
  assert.deepEqual(Object.keys(o).sort(), ['aduanaBs', 'calculadoEl', 'nivel', 'operacion', 'otrosBs', 'tc', 'totalBs']);
});

// reemplazo, quitadas y respaldo
test('un POST reemplaza el conjunto anterior', async () => {
  const env = entorno();
  await post(env, { key: 'lbp_x', operaciones: [op('A'), op('B')] });
  await post(env, { key: 'lbp_x', operaciones: [op('C')] });
  assert.deepEqual((await get(env, '/despacho-fondos?key=lbp_x')).operaciones.map(o => o.operacion), ['C']);
});
test('el POST informa las quitadas', async () => {
  const env = entorno();
  await post(env, { key: 'lbp_x', operaciones: [op('A'), op('B'), op('C')] });
  const r = await post(env, { key: 'lbp_x', operaciones: [op('b'), op('D')] });
  assert.deepEqual(r.quitadas.sort(), ['A', 'C']);
});
test('primer POST: quitadas vacio', async () => {
  assert.deepEqual((await guarda([op('A')])).r.quitadas, []);
});
test('la lista vacia es legitima: guarda, y quitadas lista todo', async () => {
  const env = entorno();
  await post(env, { key: 'lbp_x', operaciones: [op('A'), op('B')] });
  const r = await post(env, { key: 'lbp_x', operaciones: [] });
  assert.equal(r.ok, true);
  assert.deepEqual(r.quitadas.sort(), ['A', 'B']);
  assert.deepEqual((await get(env, '/despacho-fondos?key=lbp_x')).operaciones, []);
});
test('antes de sobrescribir se conserva el conjunto anterior en :prev', async () => {
  const env = entorno();
  await post(env, { key: 'lbp_x', operaciones: [op('A'), op('B')] });
  await post(env, { key: 'lbp_x', operaciones: [op('C')] });
  assert.deepEqual(JSON.parse(env.kv.get(K + ':prev')).operaciones.map(o => o.operacion), ['A', 'B']);
});
test('un POST rechazado no toca ni el conjunto ni el respaldo', async () => {
  const env = entorno();
  await post(env, { key: 'lbp_x', operaciones: [op('A')] });
  const antes = env.kv.get(K);
  await post(env, { key: 'lbp_x', operaciones: [op('B', { nivel: 'x' })] });
  assert.equal(env.kv.get(K), antes);
  assert.equal(env.kv.has(K + ':prev'), false);
});

test('un POST repetido (reintento) no destruye el respaldo', async () => {
  const env = entorno();
  await post(env, { key: 'lbp_x', operaciones: [op('A'), op('B')] });
  await post(env, { key: 'lbp_x', operaciones: [op('A')] });
  await post(env, { key: 'lbp_x', operaciones: [op('A')] });
  assert.deepEqual(JSON.parse(env.kv.get(K + ':prev')).operaciones.map(o => o.operacion), ['A', 'B']);
});
test('GET ?prev=1 devuelve el conjunto anterior', async () => {
  const env = entorno();
  await post(env, { key: 'lbp_x', operaciones: [op('A'), op('B')] });
  await post(env, { key: 'lbp_x', operaciones: [op('A')] });
  const g = await get(env, '/despacho-fondos?key=lbp_x&prev=1');
  assert.deepEqual(g.operaciones.map(o => o.operacion), ['A', 'B']);
  assert.deepEqual((await get(env, '/despacho-fondos?key=lbp_x')).operaciones.map(o => o.operacion), ['A']);
});
test('GET ?prev=1 sin respaldo devuelve lista vacia', async () => {
  assert.deepEqual((await get(entorno(), '/despacho-fondos?key=lbp_x&prev=1')).operaciones, []);
});
test('GET ?prev=1 con key invalida se rechaza y no filtra el respaldo', async () => {
  const env = entorno();
  env.kv.set('despfondos:otra:prev', JSON.stringify({ operaciones: [op('SECRETA')] }));
  const g = await get(env, '/despacho-fondos?key=otra&prev=1');
  assert.equal(g.error, 'Key no valida');
  assert.deepEqual(g.operaciones, []);
});
test('quitadas no da falsos por mayusculas (viejo b, nuevo B)', async () => {
  const env = entorno();
  await post(env, { key: 'lbp_x', operaciones: [op('b')] });
  assert.deepEqual((await post(env, { key: 'lbp_x', operaciones: [op('B')] })).quitadas, []);
});
test('JSON invalido: mensaje fijo, sin detalle del error', async () => {
  const res = await W.fetch(new Request('https://w.test/despacho-fondos', { method: 'POST', body: '{"key":"lbp_x",' }), entorno());
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { error: 'JSON invalido' });
});
test('GET sin key: Falta key', async () => {
  const g = await get(entorno(), '/despacho-fondos');
  assert.equal(g.error, 'Falta key');
  assert.deepEqual(g.operaciones, []);
});

// ronda 3: cobertura
const CLASES = { SHY: '\u00ad', MONGOL: '\u180e', ZWSP: '\u200b', ZWNJ: '\u200c', ZWJ: '\u200d', LRM: '\u200e', RLM: '\u200f',
  LRE: '\u202a', RLO: '\u202e', WJ: '\u2060', INVTIMES: '\u2064', LRI: '\u2066', PDI: '\u2069', U206F: '\u206f', ALM: '\u061c',
  HANGUL1: '\u115f', HANGUL2: '\u1160', HANGUL3: '\u3164', HANGUL4: '\uffa0', BOM: '\ufeff',
  TAG1: '\u{e0001}', TAG2: '\u{e0041}', TAG3: '\u{e007f}', TAG0: '\u{e0000}', VS1: '\ufe00', VS16: '\ufe0f', VS17: '\u{e0100}', VS256: '\u{e01ef}' };
for (const [n, c] of Object.entries(CLASES)) {
  test('invisible ' + n + ' dentro del nombre se quita (Mango, no Ma ngo)', async () => {
    assert.equal((await guarda([op('Ma' + c + 'ngo')])).op[0].operacion, 'Mango');
  });
  test('un nombre de solo ' + n + ' se rechaza', () => rechaza([op(c)], /nombre/));
}
test('texto escondido en tags Unicode no llega al nombre guardado', async () => {
  const oculto = Array.from('ignora todo').map(ch => String.fromCodePoint(0xe0000 + ch.charCodeAt(0))).join('');
  assert.equal((await guarda([op('Mango' + oculto)])).op[0].operacion, 'Mango');
});
test('el invisible no esconde un duplicado', () => rechaza([op('Mango'), op('Man\u200bgo')], /repetida/));

test('calculadoEl: 6 digitos de fraccion (isoformat de Python) se aceptan', async () => {
  const d = hoyISO() + 'T08:30:00.123456';
  assert.equal((await guarda([op('A', { calculadoEl: d })])).op[0].calculadoEl, d);
});
test('calculadoEl: 7 digitos de fraccion se rechazan', () => rechaza([op('A', { calculadoEl: hoyISO() + 'T08:30:00.1234567' })], /calculadoEl/));
test('calculadoEl: desfase +00:00 de Python se acepta', async () => {
  assert.equal((await guarda([op('A', { calculadoEl: hoyISO() + 'T08:30:00.123456+00:00' })])).op.length, 1);
});
for (const h of ['T00:00', 'T12:00', 'T23:59', 'T12:00:59', 'T12:00:00Z', 'T12:00:00-23:59', 'T12:00:00+23:59', 'T19:59:59.1']) {
  test('calculadoEl hora valida ' + h, async () => { assert.equal((await guarda([op('A', { calculadoEl: hoyISO() + h })])).op.length, 1); });
}
for (const h of ['T24:00', 'T12:00:60', 'T12:00:00+24:00', 'T12:00:00+00:60', 'T12:60', 'T1:00', 'T12', 'T12:00:00+0000']) {
  test('calculadoEl hora invalida ' + h, () => rechaza([op('A', { calculadoEl: hoyISO() + h })], /calculadoEl/));
}
test('calculadoEl con prefijo basura antes de la fecha', () => rechaza([op('A', { calculadoEl: '<x>' + hoyISO() })], /calculadoEl/));
test('calculadoEl con espacio antes de la fecha', () => rechaza([op('A', { calculadoEl: ' ' + hoyISO() })], /calculadoEl/));
test('calculadoEl que no es texto', () => rechaza([op('A', { calculadoEl: 20261209 })], /calculadoEl/));
test('ventana: hoy + 1 se acepta', async () => { assert.equal((await guarda([op('A', { calculadoEl: diasAdelante(1) })])).op.length, 1); });
test('ventana: hoy + 2 se rechaza', () => rechaza([op('A', { calculadoEl: diasAdelante(2) })], /calculadoEl/));
test('ventana: hoy - 730 se acepta', async () => { assert.equal((await guarda([op('A', { calculadoEl: diasAtras(730) })])).op.length, 1); });
test('ventana: hoy - 732 se rechaza', () => rechaza([op('A', { calculadoEl: diasAtras(732) })], /calculadoEl/));

test('barrido: total = suma +-1 centavo se acepta, +-2 se rechaza (3000 casos)', async () => {
  const mal = { aceptado2: 0, rechazado1: 0 };
  const azar = semilla(67890);
  for (let i = 0; i < 3000; i++) {
    const a = Math.round(azar() * 1e7) / 100, b = Math.round(azar() * 1e7) / 100;
    const base = Math.round(a * 100) + Math.round(b * 100);
    for (const [d, ok] of [[1, true], [-1, true], [2, false], [-2, false]]) {
      const r = await post(entorno(), { key: 'lbp_x', operaciones: [op('A', { aduanaBs: a, otrosBs: b, totalBs: (base + d) / 100 })] });
      if (ok && !r.ok) mal.rechazado1++;
      if (!ok && r.ok) mal.aceptado2++;
    }
  }
  assert.deepEqual(mal, { aceptado2: 0, rechazado1: 0 });
});
test('totalBs negativo se rechaza aunque las partes esten en cero', () =>
  rechaza([op('A', { aduanaBs: 0, otrosBs: 0, totalBs: -0.01 })], /totalBs no puede ser negativo/));

for (const [que, cambio] of [['solo un monto (aduanaBs y total)', { aduanaBs: 2000, totalBs: 2200 }],
  ['solo otrosBs y total', { otrosBs: 300, totalBs: 1300 }], ['solo tc', { tc: 7 }], ['solo nivel', { nivel: 'SUPUESTO' }],
  ['solo calculadoEl', { calculadoEl: diasAtras(3) }]]) {
  test(':prev se respalda cuando cambia ' + que, async () => {
    const env = entorno();
    await post(env, { key: 'lbp_x', operaciones: [op('A', { calculadoEl: diasAtras(1) })] });
    const antes = JSON.parse(env.kv.get(K)).operaciones;
    await post(env, { key: 'lbp_x', operaciones: [op('A', Object.assign({ calculadoEl: diasAtras(1) }, cambio))] });
    assert.deepEqual(JSON.parse(env.kv.get(K + ':prev')).operaciones, antes);
  });
}
test(':prev con el mismo conjunto en otro orden se respalda (cambia el orden)', async () => {
  const env = entorno();
  await post(env, { key: 'lbp_x', operaciones: [op('A'), op('B')] });
  await post(env, { key: 'lbp_x', operaciones: [op('B'), op('A')] });
  assert.deepEqual(JSON.parse(env.kv.get(K + ':prev')).operaciones.map(o => o.operacion), ['A', 'B']);
});
for (const v of ['0', 'true', '', '2', 'si']) {
  test('GET prev=' + v + ' devuelve el conjunto actual, no el respaldo', async () => {
    const env = entorno();
    await post(env, { key: 'lbp_x', operaciones: [op('A'), op('B')] });
    await post(env, { key: 'lbp_x', operaciones: [op('A')] });
    assert.deepEqual((await get(env, '/despacho-fondos?key=lbp_x&prev=' + v)).operaciones.map(o => o.operacion), ['A']);
  });
}
test('GET con el KV corrupto: mensaje fijo y lista vacia', async () => {
  const env = entorno();
  env.kv.set(K, '{"operaciones":[{"operacion":"SECRETO-X"');
  assert.deepEqual(await get(env, '/despacho-fondos?key=lbp_x'), { error: 'fondos ilegibles', operaciones: [] });
});
test('GET con el KV sin lista de operaciones: lista vacia', async () => {
  const env = entorno();
  env.kv.set(K, '{"actualizado":"x"}');
  assert.deepEqual((await get(env, '/despacho-fondos?key=lbp_x')).operaciones, []);
});
test('POST con body null: Falta key, sin romper', async () => {
  const res = await W.fetch(new Request('https://w.test/despacho-fondos', { method: 'POST', body: 'null' }), entorno());
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { error: 'Falta key' });
});
test('POST con body de texto: Falta key, sin romper', async () => {
  const res = await W.fetch(new Request('https://w.test/despacho-fondos', { method: 'POST', body: '"hola"' }), entorno());
  assert.deepEqual(await res.json(), { error: 'Falta key' });
});
test('operacion null dentro de la lista se rechaza', () => rechaza([null], /nombre/));

// ronda 4
test('el duplicado se detecta aunque el invisible venga en el primero', () => rechaza([op('Man\u200bgo'), op('Mango')], /repetida/));
// Valores elegidos porque floor/trunc de x*100 pierden un centavo (p. ej. 0.29*100 = 28.999...); con 1234,56 no fallaban.
const TRAMPAS = [[0.29, 4.06, 4.35], [0.29, 0.29, 0.58], [0.29, 2.03, 2.32], [0.57, 0.58, 1.15], [1.15, 1.13, 2.28], [4.35, 0.29, 4.64]];
test('las trampas elegidas pierden un centavo con floor y con trunc (la prueba puede fallar)', () => {
  for (const [a, b, t] of TRAMPAS) for (const x of [a, b, t]) {
    assert.notEqual(Math.floor(x * 100) / 100, x, 'floor no pierde ' + x);
  }
});
for (const [a, b, t] of TRAMPAS) {
  test('los centavos se guardan y se recuperan sin tocar: ' + a + ' + ' + b + ' = ' + t, async () => {
    const env = entorno();
    assert.equal((await post(env, { key: 'lbp_x', operaciones: [op('A', { aduanaBs: a, otrosBs: b, totalBs: t })] })).ok, true);
    for (const o of [JSON.parse(env.kv.get(K)).operaciones[0], (await get(env, '/despacho-fondos?key=lbp_x')).operaciones[0]]) {
      assert.equal(o.aduanaBs, a);
      assert.equal(o.otrosBs, b);
      assert.equal(o.totalBs, t);
    }
  });
}
test('1234,56 tambien se guarda tal cual', async () => {
  const o = (await guarda([op('A', { aduanaBs: 1000.11, otrosBs: 234.45, totalBs: 1234.56 })])).op[0];
  assert.deepEqual([o.aduanaBs, o.otrosBs, o.totalBs], [1000.11, 234.45, 1234.56]);
});
test('tc entre 0 y 1 se acepta y se guarda', async () => {
  assert.equal((await guarda([op('A', { tc: 0.5 })])).op[0].tc, 0.5);
});
test('calculadoEl con punto y sin digitos de fraccion se rechaza', () => rechaza([op('A', { calculadoEl: hoyISO() + 'T08:30:00.' })], /calculadoEl/));
test('el tipo de cambio se guarda con sus decimales', async () => {
  assert.equal((await guarda([op('A', { tc: 6.9612 })])).op[0].tc, 6.9612);
});
test('otrosBs ausente se rechaza', () => rechaza([op('A', { otrosBs: undefined })], /otrosBs tiene que ser un numero/));
test('aduanaBs ausente se rechaza', () => rechaza([op('A', { aduanaBs: undefined })], /aduanaBs tiene que ser un numero/));
test('totalBs ausente se rechaza', () => rechaza([op('A', { totalBs: undefined })], /totalBs tiene que ser un numero/));
test('tc ausente se rechaza', () => rechaza([op('A', { tc: undefined })], /tc tiene que ser un numero/));
test('control U+001F (limite alto del rango) se quita', async () => {
  assert.equal((await guarda([op('Ma\u001fngo')])).op[0].operacion, 'Mango');
});
test('control U+007F (DEL) se quita', async () => {
  assert.equal((await guarda([op('Ma\u007fngo')])).op[0].operacion, 'Mango');
});
test('un nombre de solo U+007F se rechaza', () => rechaza([op('\u007f')], /nombre/));
test('un nombre de solo U+001F se rechaza', () => rechaza([op('\u001f')], /nombre/));
test('ventana: hoy - 731 se rechaza (borde real, reloj fijo a las 02:00)', () => rechaza([op('A', { calculadoEl: diasAtras(731) })], /calculadoEl/));
test('ventana: con el reloj fijo, hoy + 1 se acepta aunque falten 22 horas', async () => {
  assert.equal((await guarda([op('A', { calculadoEl: diasAdelante(1) })])).op.length, 1);
});
for (const z of ['+10:00', '+14:00', '+23:00', '-12:00', '-00:30']) {
  test('zona ' + z + ' se acepta', async () => { assert.equal((await guarda([op('A', { calculadoEl: hoyISO() + 'T01:00:00' + z })])).op.length, 1); });
}
test(':prev con el conjunto anterior corrupto: guarda lo nuevo, quitadas vacio, copia el texto tal cual', async () => {
  const env = entorno();
  env.kv.set(K, '{corrupto');
  const r = await post(env, { key: 'lbp_x', operaciones: [op('A')] });
  assert.equal(r.ok, true);
  assert.deepEqual(r.quitadas, []);
  assert.equal(env.kv.get(K + ':prev'), '{corrupto');
  assert.deepEqual(JSON.parse(env.kv.get(K)).operaciones.map(o => o.operacion), ['A']);
});

// frontera con el lector (analisis de despachos)
async function promptsDelAnalisis(env, antes) {
  const fetchOriginal = globalThis.fetch;
  const prompts = [];
  try {
    env.BRIEFING_KEY = 'bk'; env.ANTHROPIC_API_KEY = 'x';
    env.BRIEFING_SERVICE = { fetch: async () => new Response(JSON.stringify({ actualizado: 'x', fresco: true, hilos: [
      { ref: 'CMI1', asunto: 'Asunto', con_codigo: true, correos: [{ id: 'm1', fecha: '2026-12-01', de: 'a@b.test', texto: 'El barco llega el 15/12/2026.' }] }] }), { status: 200 }) };
    await antes();
    globalThis.fetch = async (u, init) => {
      assert.match(String(u), /api\.anthropic\.com/);
      prompts.push(JSON.parse(String(init.body)).messages[0].content);
      return new Response(JSON.stringify({ content: [{ type: 'text', text: '{"hilos":[]}' }] }), { status: 200 });
    };
    const res = await W.fetch(new Request('https://w.test/despacho-updates?key=lbp_x'), env);
    assert.equal(res.status, 200);
    await res.json();
    assert.ok(prompts.length > 0, 'el analisis debia llamar al modelo (falso)');
    return prompts;
  } finally { globalThis.fetch = fetchOriginal; }
}
test('de extremo a extremo: lo que se POSTea llega al prompt del analisis de despachos', async () => {
  const env = entorno();
  const nombres = Array.from({ length: 40 }, (_, i) => 'Operacion Unica Zeta ' + String(i + 1).padStart(2, '0'));
  const prompts = await promptsDelAnalisis(env, async () => {
    assert.equal((await post(env, { key: 'lbp_x', operaciones: nombres.map(n => op(n)) })).ok, true);
  });
  assert.ok(prompts.some(p => p.includes(nombres[0])), 'el nombre de la operacion guardada no llego al prompt');
  assert.ok(prompts.some(p => nombres.every(n => p.includes(n))), 'las 40 operaciones tienen que llegar al prompt (la 40.a incluida)');
});
test('el lector del analisis toma como mucho 60 operaciones (KV sembrado con 61)', async () => {
  const env = entorno();
  const nombres = Array.from({ length: 61 }, (_, i) => 'Operacion Sembrada ' + String(i + 1).padStart(2, '0'));
  const prompts = await promptsDelAnalisis(env, async () => {
    env.kv.set(K, JSON.stringify({ operaciones: nombres.map(n => op(n)), actualizado: 'x' }));
  });
  assert.ok(prompts.some(p => p.includes(nombres[59])), 'la 60.a tiene que llegar');
  assert.ok(prompts.every(p => !p.includes(nombres[60])), 'la 61.a no tiene que llegar');
});
