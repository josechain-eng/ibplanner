// Prueba GET /task-proposals contra el worker.js real, con briefing, KV y
// Anthropic falsos. Nada sale a la red: globalThis.fetch se reemplaza y se
// restaura al terminar cada prueba.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const SRC = fs.readFileSync(path.join(import.meta.dirname, '..', 'worker.js'), 'utf8');

async function cargar() {
  const tmp = path.join(import.meta.dirname, '.worker_tp_test.mjs');
  fs.writeFileSync(tmp, SRC);
  try { return (await import('file://' + tmp + '?t=' + Date.now())).default; }
  finally { fs.unlinkSync(tmp); }
}

const HOY = new Date(Date.now() - 4 * 3600 * 1000).toISOString().slice(0, 10);
const HILOS = [
  { threadId: 'outlook-1', subject: 'RE: Pago Royalty Fogo', from: 'Ana <ana@fogodechao.com>',
    date: HOY + 'T09:00:00', snippet: 'gracias',
    mensajes: [{ from: 'Ana <ana@fogodechao.com>', date: HOY + 'T09:00:00', snippet: 'gracias' },
               { from: 'Ana <ana@fogodechao.com>', date: HOY + 'T08:00:00', snippet: 'Favor revisar el pago del royalty de octubre' }] },
  { threadId: 'outlook-2', subject: '(sin asunto)', from: 'Luis <luis@mango.com>',
    date: HOY + 'T09:00:00', snippet: 'mandame el pedido' },
];
const RESPUESTA = { propuestas: [
  { correo: 1, titulo: 'Ver Pago Royalty Fogo', cita: 'Favor revisar el pago del royalty de octubre', cliente: 'Fogo' },
  { correo: 2, titulo: 'Mandar el pedido a Mango', cita: 'mandame el pedido', cliente: 'Mango' },
  { correo: 9, titulo: 'Inventada', cita: 'no existe', cliente: '' } ] };
const TS = '2026-11-16T10:00:00Z';

const fetchOriginal = globalThis.fetch;
let llamadasModelo, cuerposModelo, llamadasBriefing, kv;
afterEach(() => { globalThis.fetch = fetchOriginal; });

function entorno(opts) {
  const o = opts || {};
  llamadasModelo = 0; cuerposModelo = []; llamadasBriefing = 0; kv = new Map();
  kv.set('data:lbp_x', JSON.stringify({ clients: [{ id: 'cl_f', businessName: 'Fogo' }],
    tasks: [{ title: 'Revisar contrato PF Changs', createdAt: HOY + 'T01:00:00Z' }] }));
  globalThis.fetch = async (u, init) => {
    assert.match(String(u), /api\.anthropic\.com/, 'solo se permite hablar con Anthropic (falso)');
    llamadasModelo++; cuerposModelo.push(String(init.body));
    return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(RESPUESTA) }] }), { status: 200 });
  };
  return {
    BRIEFING_KEY: 'bk', ANTHROPIC_API_KEY: 'x',
    LBP_KV: {
      list: async op => ({ keys: [...kv.keys()].filter(n => n.indexOf((op && op.prefix) || '') === 0).map(n => ({ name: n })) }),
      get: async k => (kv.has(k) ? kv.get(k) : null),
      put: async (k, v) => { kv.set(k, v); }
    },
    BRIEFING_SERVICE: { fetch: async () => { llamadasBriefing++; return new Response(JSON.stringify({ ts: TS, emails: HILOS }), { status: 200 }); } }
  };
}

const pedir = (q) => new Request('https://x/task-proposals?key=lbp_x&days=10' + (q || ''));
const llamar = async (env, q) => (await (await cargar()).fetch(pedir(q), env)).json();

test('el hiloId sale del asunto normalizado, no del modelo', async () => {
  const b = await llamar(entorno());
  assert.equal(b.propuestas[0].hiloId, 'hilo:pago royalty fogo');
  for (const [asunto, esperado] of [['Pago Royalty Fogo', 'hilo:pago royalty fogo'],
                                    ['RE: Pago Royalty Fogo', 'hilo:pago royalty fogo'],
                                    ['Fwd: Pago Royalty Fogo', 'hilo:pago royalty fogo'],
                                    ['RES:Pago Royalty Fogo', 'hilo:pago royalty fogo'],
                                    ['RV : Pago Royalty Fogo', 'hilo:pago royalty fogo'],
                                    // un solo prefijo, igual que normalize_subject del puente
                                    // sin recorte previo: el espacio inicial impide quitar el prefijo, igual que en Python
                                    ['  RV : Pago Royalty Fogo  ', 'hilo:rv : pago royalty fogo'],
                                    ['Re: Re: Pago Royalty Fogo', 'hilo:re: pago royalty fogo']]) {
    const env = entorno();
    env.BRIEFING_SERVICE.fetch = async () => new Response(JSON.stringify({ ts: TS, emails: [{ ...HILOS[0], subject: asunto }] }), { status: 200 });
    const r = await llamar(env);
    assert.equal(r.propuestas[0].hiloId, esperado, asunto);
  }
});

test('un asunto vacio cae al threadId', async () => {
  const b = await llamar(entorno());
  assert.equal(b.propuestas[1].hiloId, 'msg:outlook-2');
});

test('una propuesta con un correo que no existe se descarta', async () => {
  const b = await llamar(entorno());
  assert.equal(b.propuestas.length, 2);
  assert.equal(b.descartes.length, 1);
});

test('el cuerpo del modelo incluye el mensaje mas viejo del hilo', async () => {
  const env = entorno();
  await llamar(env);
  assert.equal(llamadasModelo, 1);
  assert.match(cuerposModelo[0], /royalty de octubre/);
  assert.match(cuerposModelo[0], /Revisar contrato PF Changs/);
  // orden: el mensaje viejo va antes que el nuevo (se busca la linea del mensaje, no la palabra,
  // porque el prompt del sistema tambien la menciona)
  const viejo = cuerposModelo[0].indexOf('Favor revisar el pago del royalty de octubre');
  const nuevo = cuerposModelo[0].indexOf(': gracias');
  assert.ok(viejo > -1 && nuevo > -1 && viejo < nuevo);
});

test('la segunda llamada del dia sale del cache y no llama al modelo', async () => {
  const env = entorno();
  const a = await llamar(env);
  const b = await llamar(env);
  assert.equal(a.cacheada, false);
  assert.equal(b.cacheada, true);
  assert.equal(llamadasModelo, 1);
  assert.deepEqual(b.propuestas, a.propuestas);
  assert.ok(kv.has('tprop:lbp_x:' + HOY + ':10'));
});

test('refresh=1 vuelve a llamar al modelo', async () => {
  const env = entorno();
  await llamar(env);
  const b = await llamar(env, '&refresh=1');
  assert.equal(llamadasModelo, 2);
  assert.equal(b.cacheada, false);
});

test('sin key valida no llama ni al briefing ni al modelo', async () => {
  for (const k of ['', 'lbp_']) {
    const env = entorno();
    const r = await (await cargar()).fetch(new Request('https://x/task-proposals?key=' + k), env);
    const b = await r.json();
    assert.equal(r.status, 200);
    assert.match(b.error, /key/i);
    assert.deepEqual(b.propuestas, []);
    assert.equal(llamadasModelo, 0);
    assert.equal(llamadasBriefing, 0);
  }
});

test('el ts del briefing viaja al cliente', async () => {
  const b = await llamar(entorno());
  assert.equal(b.ts, TS);
});

test('otro days el mismo dia no sale del cache de otro days', async () => {
  const env = entorno();
  await llamar(env);
  const r = await (await cargar()).fetch(new Request('https://x/task-proposals?key=lbp_x&days=30'), env);
  const b = await r.json();
  assert.equal(b.cacheada, false);
  assert.equal(llamadasModelo, 2);
  assert.ok(kv.has('tprop:lbp_x:' + HOY + ':30'));
});

test('un briefing que responde null no rompe: 200 con la forma vacia', async () => {
  const env = entorno();
  env.BRIEFING_SERVICE.fetch = async () => new Response('null', { status: 200 });
  const r = await (await cargar()).fetch(pedir(), env);
  const b = await r.json();
  assert.equal(r.status, 200);
  assert.deepEqual(b.propuestas, []);
  assert.equal(llamadasModelo, 0);
});

test('una tarea con createdAt NUMERICO (las que nacen de correo o de _tpAplicar) entra al contexto', async () => {
  const env = entorno();
  kv.set('data:lbp_x', JSON.stringify({ tasks: [
    { title: 'Tarea con createdAt numerico', createdAt: Date.now() - 86400000 },
    { title: 'Tarea numerica vieja', createdAt: Date.now() - 90 * 86400000 },
    { title: 'Tarea sin createdAt usable', createdAt: 'basura', dueDate: HOY } ] }));
  await llamar(env);
  assert.match(cuerposModelo[0], /Tarea con createdAt numerico/);
  assert.match(cuerposModelo[0], /Tarea sin createdAt usable/, 'createdAt ilegible debe caer a dueDate');
  assert.doesNotMatch(cuerposModelo[0], /Tarea numerica vieja/, 'fuera de los 60 dias no entra');
});

test('el tope de 60 hilos informa cuantos quedaron fuera (los mas viejos) en vez de callarlo', async () => {
  const env = entorno();
  const muchos = [];
  for (let i = 0; i < 75; i++) muchos.push({ threadId: 'o-' + i, subject: 'Asunto ' + i, from: 'a@b.c', date: HOY + 'T09:00:00', snippet: 's' + i });
  env.BRIEFING_SERVICE.fetch = async () => new Response(JSON.stringify({ ts: TS, emails: muchos }), { status: 200 });
  const b = await llamar(env);
  assert.equal(b.analizados, 60);
  assert.equal(b.recortados, 15);
  assert.equal(llamadasModelo, 6);
  assert.doesNotMatch(cuerposModelo.join(''), /Asunto 74/, 'el hilo 75 (el mas viejo) queda fuera');
  assert.equal((await llamar(entorno())).recortados, 0);
});

test('una tanda caida se informa: fallos y tandas viajan al cliente y la respuesta no se cachea', async () => {
  const env = entorno();
  const muchos = [];
  for (let i = 0; i < 20; i++) muchos.push({ threadId: 'o-' + i, subject: 'Asunto ' + i, from: 'a@b.c', date: HOY + 'T09:00:00', snippet: 's' });
  env.BRIEFING_SERVICE.fetch = async () => new Response(JSON.stringify({ ts: TS, emails: muchos }), { status: 200 });
  let n = 0;
  globalThis.fetch = async () => {
    n++;
    if (n === 1) return new Response('boom', { status: 500 });
    return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify({ propuestas: [] }) }] }), { status: 200 });
  };
  const b = await llamar(env);
  assert.equal(b.tandas, 2);
  assert.equal(b.fallos, 1);
  assert.equal(b.cacheada, false);
  assert.ok(b.descartes.length >= 1);
  assert.ok(![...kv.keys()].some(k => k.startsWith('tprop:')), 'con una tanda caida no se cachea');
});

// ---- Reuniones acordadas en el texto (propuestas, no hechos) ----
// Las funciones internas no se exportan en produccion: la prueba carga una
// copia del worker con un export extra, solo para poder llamarlas.
async function internas() {
  const tmp = path.join(import.meta.dirname, '.worker_tp_int_test.mjs');
  fs.writeFileSync(tmp, SRC + '\nexport { _tpReunionId, _tpReunionesValidas, _tpHiloId, _tpCitaEnTexto };\n');
  try { return await import('file://' + tmp + '?t=' + Date.now()); }
  finally { fs.unlinkSync(tmp); }
}
const { _tpReunionId, _tpReunionesValidas, _tpHiloId, _tpCitaEnTexto } = await internas();

test('el id de una reunion lo arma el worker, no el modelo', () => {
  assert.equal(_tpReunionId('Re: Call marca', 't1', '2026-12-16', '11:00'),
               _tpHiloId('Re: Call marca', 't1') + ':2026-12-16:11:00');
});

test('dos horas distintas del mismo hilo dan ids distintos', () => {
  assert.notEqual(_tpReunionId('a', 't1', '2026-12-16', '11:00'),
                  _tpReunionId('a', 't1', '2026-12-16', '16:00'));
});

test('se descarta una reunion con fecha imposible', () => {
  for (const fecha of ['2027-02-30', '2027-02-29', '2026-13-01', '2026-00-10', '2026-04-31', '']) {
    assert.deepEqual(_tpReunionesValidas([{ fecha, hora: '11:00', cita: 'x' }]), [], fecha);
  }
});

test('se descarta una reunion con hora fuera de rango', () => {
  for (const hora of ['25:70', '10:75', '24:00', '9:00', '']) {
    assert.deepEqual(_tpReunionesValidas([{ fecha: '2027-01-20', hora, cita: 'x' }]), [], hora);
  }
});

test('se descarta una reunion sin cita del correo', () => {
  assert.deepEqual(_tpReunionesValidas([{ fecha: '2027-01-20', hora: '11:00', cita: '' }]), []);
  assert.deepEqual(_tpReunionesValidas([{ fecha: '2027-01-20', hora: '11:00', cita: '   ' }]), []);
});

test('una reunion valida pasa, y basura que no es objeto no rompe', () => {
  const ok = { fecha: '2028-02-29', hora: '09:05', cita: 'nos vemos el jueves a las 9' };
  assert.deepEqual(_tpReunionesValidas([ok, null, 'x', 5, {}]), [ok]);
  assert.deepEqual(_tpReunionesValidas(undefined), []);
});

const RESP_REU = { propuestas: [], reuniones: [
  { correo: 1, titulo: 'Call con la marca', fecha: '2026-12-17', hora: '16:00', enlace: 'https://meet.example.com/abc',
    cita: 'Favor revisar el pago del royalty de octubre' },
  { correo: 1, titulo: 'Otra hora mismo hilo', fecha: '2026-12-17', hora: '11:00', enlace: 'no es un enlace',
    cita: 'revisar el pago del royalty' },
  { correo: 2, titulo: 'Sin cita', fecha: '2026-12-17', hora: '10:00', cita: '' },
  { correo: 1, titulo: 'Fecha imposible', fecha: '2027-02-30', hora: '10:00', cita: 'x' },
  { correo: 9, titulo: 'Correo inventado', fecha: '2026-12-17', hora: '10:00', cita: 'x' } ] };

test('la respuesta conserva propuestas y agrega reuniones', async () => {
  const b = await llamar(entorno());
  assert.ok(Array.isArray(b.propuestas));
  assert.ok(Array.isArray(b.reuniones));
});

test('las reuniones salen con id del worker, hilo, remitente y sin las invalidas', async () => {
  const env = entorno();
  globalThis.fetch = async () => new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(RESP_REU) }] }), { status: 200 });
  const b = await llamar(env);
  assert.equal(b.reuniones.length, 2);
  const r = b.reuniones[0];
  assert.equal(r.id, _tpReunionId(HILOS[0].subject, 'outlook-1', '2026-12-17', '16:00'));
  assert.equal(r.hiloId, 'hilo:pago royalty fogo');
  assert.equal(r.hora, '16:00');
  assert.equal(r.inicio, undefined, 'una propuesta lleva hora, no inicio: no se mezcla con los eventos de invitacion');
  assert.equal(r.fin, undefined);
  assert.equal(r.enlace, 'https://meet.example.com/abc');
  assert.equal(r.de, HILOS[0].from);
  assert.equal(r.fechaCorreo, HILOS[0].date);
  assert.equal(b.reuniones[1].enlace, '', 'un enlace que no es http(s) se descarta');
  assert.notEqual(b.reuniones[0].id, b.reuniones[1].id);
});

test('la misma reunion repetida por el modelo sale una sola vez', async () => {
  const env = entorno();
  const una = RESP_REU.reuniones[0];
  globalThis.fetch = async () => new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify({ propuestas: [], reuniones: [una, { ...una, titulo: 'repetida' }] }) }] }), { status: 200 });
  assert.equal((await llamar(env)).reuniones.length, 1);
});

test('las reuniones viajan por el cache junto con propuestas', async () => {
  const env = entorno();
  globalThis.fetch = async () => new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(RESP_REU) }] }), { status: 200 });
  const a = await llamar(env);
  const b = await llamar(env);
  assert.equal(b.cacheada, true);
  assert.deepEqual(b.reuniones, a.reuniones);
});

test('un cache escrito antes de las reuniones se recalcula, no se sirve como lista vacia', async () => {
  const env = entorno();
  kv.set('tprop:lbp_x:' + HOY + ':10', JSON.stringify({ propuestas: [], days: 10 }));
  const b = await llamar(env);
  assert.equal(b.cacheada, false);
  assert.equal(llamadasModelo, 1);
  assert.ok(JSON.parse(kv.get('tprop:lbp_x:' + HOY + ':10')).reuniones, 'queda reescrito con la clave');
});

test('una cita que difiere del correo solo en espacios y mayusculas se acepta', () => {
  assert.equal(_tpCitaEnTexto('NOS  VEMOS el jueves\n a las 4', 'Hola. Nos vemos el   jueves a las 4, saludos'), true);
});

test('una parafrasis de la cita se rechaza', () => {
  assert.equal(_tpCitaEnTexto('quedamos el jueves a las cuatro', 'Hola. Nos vemos el jueves a las 4, saludos'), false);
  assert.equal(_tpCitaEnTexto('', 'cualquier texto'), false);
});

test('una cita de una palabra se rechaza aunque aparezca textual en el hilo', () => {
  // "4", "jueves" o "gracias" estan textualmente en casi cualquier correo: pasan
  // el control de textualidad sin probar nada. Es la cita inventada disfrazada.
  assert.equal(_tpCitaEnTexto('gracias', 'Hola, gracias por todo'), false);
  assert.equal(_tpCitaEnTexto('jueves', 'nos vemos el jueves'), false);
  assert.equal(_tpCitaEnTexto('4', 'nos vemos a las 4'), false);
  // el largo se mide YA NORMALIZADO: rellenar con espacios no alcanza
  assert.equal(_tpCitaEnTexto('   gracias     ', 'Hola, gracias por todo'), false);
  // control: la misma frase, con una palabra mas, si pasa
  assert.equal(_tpCitaEnTexto('gracias por todo', 'Hola, gracias por todo'), true);
});

test('en el endpoint, una propuesta de TAREA con cita parafraseada se descarta', async () => {
  // La mitad de TAREAS de la MISMA tarjeta pinta '"'+p.cita+'"' con las mismas
  // comillas tipograficas que la de reuniones: sin este control, el usuario lee
  // palabras inventadas como si fueran del correo.
  const env = entorno();
  const buena = { correo: 1, titulo: 'Buena', cita: 'Favor revisar el pago del royalty de octubre', cliente: '' };
  const parafrasis = { correo: 2, titulo: 'Parafrasis', cita: 'pedime el pedido por favor', cliente: '' };
  globalThis.fetch = async () => new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify({ propuestas: [buena, parafrasis], reuniones: [] }) }] }), { status: 200 });
  const b = await llamar(env);
  assert.deepEqual(b.propuestas.map(p => p.titulo), ['Buena']);
  assert.ok(b.descartes.some(d => /cita no textual/.test(d)), b.descartes);
});

test('en el endpoint, una cita corta pero textual se descarta en las DOS mitades', async () => {
  const env = entorno();
  const corta = { correo: 1, titulo: 'Tarea corta', cita: 'gracias', cliente: '' };
  const reunionCorta = { correo: 1, titulo: 'Reunion corta', fecha: '2026-12-17', hora: '16:00', cita: 'gracias' };
  globalThis.fetch = async () => new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify({ propuestas: [corta], reuniones: [reunionCorta] }) }] }), { status: 200 });
  const b = await llamar(env);
  assert.deepEqual(b.propuestas, [], 'una cita de una palabra no justifica una tarea');
  assert.deepEqual(b.reuniones, [], 'ni una reunion');
});

test('control: la misma cita con una frase entera si pasa en las dos mitades', async () => {
  const env = entorno();
  const larga = 'Favor revisar el pago del royalty de octubre';
  globalThis.fetch = async () => new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify({
    propuestas: [{ correo: 1, titulo: 'Tarea larga', cita: larga, cliente: '' }],
    reuniones: [{ correo: 1, titulo: 'Reunion larga', fecha: '2026-12-17', hora: '16:00', cita: larga }] }) }] }), { status: 200 });
  const b = await llamar(env);
  assert.deepEqual(b.propuestas.map(p => p.titulo), ['Tarea larga']);
  assert.deepEqual(b.reuniones.map(r => r.titulo), ['Reunion larga']);
});

test('una propuesta de tarea SIN cita se descarta: el contrato del prompt la exige textual', async () => {
  const env = entorno();
  globalThis.fetch = async () => new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify({ propuestas: [{ correo: 1, titulo: 'Sin cita', cliente: '' }], reuniones: [] }) }] }), { status: 200 });
  assert.deepEqual((await llamar(env)).propuestas, []);
});

test('en el endpoint, una reunion con cita parafraseada se descarta y la textual pasa', async () => {
  const env = entorno();
  const buena = { correo: 1, titulo: 'Buena', fecha: '2026-12-17', hora: '16:00', cita: 'FAVOR  revisar el pago del royalty de octubre' };
  const parafrasis = { correo: 1, titulo: 'Parafrasis', fecha: '2026-12-18', hora: '10:00', cita: 'pagar el royalty de octubre' };
  globalThis.fetch = async () => new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify({ propuestas: [], reuniones: [buena, parafrasis] }) }] }), { status: 200 });
  const b = await llamar(env);
  assert.deepEqual(b.reuniones.map(r => r.titulo), ['Buena']);
});

test('las fallas y el caso sin correos tambien traen reuniones: []', async () => {
  const r = await (await cargar()).fetch(new Request('https://x/task-proposals?key='), entorno());
  assert.deepEqual((await r.json()).reuniones, []);
  const env = entorno();
  env.BRIEFING_SERVICE.fetch = async () => new Response(JSON.stringify({ ts: TS, emails: [] }), { status: 200 });
  assert.deepEqual((await llamar(env)).reuniones, []);
});

test('el pedido al modelo pide reuniones y la fecha del correo para resolver "el jueves"', async () => {
  const env = entorno();
  await llamar(env);
  assert.match(cuerposModelo[0], /reuniones/);
  assert.match(cuerposModelo[0], /hora/);
});
