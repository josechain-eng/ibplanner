// Reuniones: Todas / Vigentes / Archivadas en pestanas.
// 7-dic-2026: todas las reuniones pasadas se veian en la misma lista que las
// proximas. La pestana por defecto es Vigentes: lo pasado se archiva.
// La fecha de hoy entra por parametro a proposito: una prueba que la calcule
// sola depende de la zona horaria y puede dejar de poder fallar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(raiz, 'LifeBusinessPlanner2026.html'), 'utf8');

// Saca la funcion del HTML balanceando llaves, y la evalua.
function sacar(nombre) {
  const ini = html.indexOf('window.' + nombre + ' = function');
  assert.ok(ini > 0, 'no encuentro ' + nombre + ' en el HTML');
  let i = html.indexOf('{', ini), prof = 0, fin = -1;
  for (let j = i; j < html.length; j++) {
    const c = html[j];
    if (c === '"' || c === "'") { const q = c; j++; while (j < html.length && html[j] !== q) j += html[j] === '\\' ? 2 : 1; }
    else if (c === '{') prof++;
    else if (c === '}') { prof--; if (prof === 0) { fin = j + 1; break; } }
  }
  assert.ok(fin > 0, nombre + ' quedo sin cerrar');
  const cuerpo = html.slice(html.indexOf('function', ini), fin);
  return eval('(' + cuerpo + ')');
}

const HOY = '2026-12-07';
const REUNIONES = [
  { id: 'a', date: '2026-11-30', title: 'pasada' },
  { id: 'b', date: '2026-12-06', title: 'ayer' },
  { id: 'c', date: HOY, title: 'hoy' },
  { id: 'd', date: '2026-12-20', title: 'proxima' }
];

test('Vigentes muestra las de hoy y adelante, y nada archivado', () => {
  const r = sacar('_lbpReunionesPorPestana')(REUNIONES, 'vigentes', HOY);
  assert.deepEqual(r.vigentes.map(m => m.id), ['c', 'd']);
  assert.deepEqual(r.archivadas, []);
});

test('la reunion de HOY es vigente, no archivada', () => {
  // La trampa: con `>` en vez de `>=` la reunion de hoy desaparece de la
  // pestana que Pepe mira todos los dias.
  const porPestana = sacar('_lbpReunionesPorPestana');
  assert.ok(porPestana(REUNIONES, 'vigentes', HOY).vigentes.some(m => m.id === 'c'),
            'la de hoy tendria que estar en Vigentes');
  assert.ok(!porPestana(REUNIONES, 'archivadas', HOY).archivadas.some(m => m.id === 'c'),
            'la de hoy no va en Archivadas');
});

test('Archivadas muestra solo las pasadas', () => {
  const r = sacar('_lbpReunionesPorPestana')(REUNIONES, 'archivadas', HOY);
  assert.deepEqual(r.archivadas.map(m => m.id), ['a', 'b']);
  assert.deepEqual(r.vigentes, []);
});

test('Todas muestra las dos listas', () => {
  const r = sacar('_lbpReunionesPorPestana')(REUNIONES, 'todas', HOY);
  assert.deepEqual(r.vigentes.map(m => m.id), ['c', 'd']);
  assert.deepEqual(r.archivadas.map(m => m.id), ['a', 'b']);
});

test('los contadores de las pestanas no dependen de la pestana abierta', () => {
  // Si contaran la lista ya filtrada, en Vigentes diria "Archivadas (0)".
  const porPestana = sacar('_lbpReunionesPorPestana');
  for (const p of ['todas', 'vigentes', 'archivadas']) {
    const t = porPestana(REUNIONES, p, HOY).totales;
    assert.deepEqual(t, { vigentes: 2, archivadas: 2, todas: 4 }, 'pestana ' + p);
  }
});

test('sin reuniones no revienta', () => {
  const r = sacar('_lbpReunionesPorPestana')(undefined, 'vigentes', HOY);
  assert.deepEqual(r.vigentes, []);
  assert.deepEqual(r.totales, { vigentes: 0, archivadas: 0, todas: 0 });
});

test('la pantalla de Reuniones usa el ayudante, no su propio filtro', () => {
  const i = html.indexOf('var MeetingsScreen = function MeetingsScreen');
  const bloque = html.slice(i, i + 40000);
  assert.ok(bloque.includes('window._lbpReunionesPorPestana('),
            'MeetingsScreen deberia repartir con el ayudante');
});

test('estan las tres pestanas y arranca en Vigentes', () => {
  const i = html.indexOf('var MeetingsScreen = function MeetingsScreen');
  const bloque = html.slice(i, i + 40000);
  for (const etq of ['Todas', 'Vigentes', 'Archivadas']) {
    assert.ok(bloque.includes("'" + etq + "'") || bloque.includes('"' + etq + '"'),
              'falta la pestana ' + etq);
  }
  assert.ok(/lbp_meet_tab'\)\s*\|\|\s*'vigentes'/.test(bloque),
            'la pestana por defecto deberia ser vigentes y recordarse');
  assert.ok(bloque.includes("setItem('lbp_meet_tab'"), 'la pestana elegida no se guarda');
});

test('el filtro "solo hoy" del tablero sigue mandando sobre la pestana', () => {
  const i = html.indexOf('var MeetingsScreen = function MeetingsScreen');
  const bloque = html.slice(i, i + 40000);
  assert.ok(/mHighlight === 'today' \?/.test(bloque),
            'mHighlight deberia seguir decidiendo primero');
});
