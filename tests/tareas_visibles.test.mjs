// La pantalla de Tareas filtra por estado EXACTO (t.status === pestana) y solo
// tiene cinco pestanas: INBOX, HIGH_PRIORITY, SOMEDAY, IN_PROGRESS, DONE. Una
// tarea guardada con cualquier otro estado queda contada en el encabezado
// ("N tasks pending") pero NO sale en ninguna pestana: invisible.
// Asi estaban las que creaba el boton "+ Tarea" de las fechas clave del
// analisis de un documento, que las guardaba con 'TODO'. Decia "Tarea creada"
// y la tarea no se veia en ningun lado. Auditoria 17-dic-2026.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const HTML = readFileSync(new URL('../LifeBusinessPlanner2026.html', import.meta.url), 'utf8');

// Los estados que la pantalla de Tareas sabe mostrar.
function estadosConPestana() {
  const m = HTML.match(/\[\['INBOX',\s*'[^']*'\][\s\S]{0,400}?\]\.map/);
  assert.ok(m, 'no se encontraron las pestanas de la pantalla de Tareas');
  const estados = [...m[0].matchAll(/\['([A-Z_]+)',/g)].map(x => x[1]);
  assert.ok(estados.length >= 5, 'se esperaban al menos 5 pestanas, hay ' + estados.length);
  return new Set(estados);
}

// Todo objeto literal con la firma de una tarea (titulo + estado + prioridad).
function tareasQueElCodigoCrea() {
  const encontradas = [];
  for (const m of HTML.matchAll(/\{[^{}]*\btitle\s*:[^{}]*\}/g)) {
    const obj = m[0];
    if (!/\bpriority\s*:/.test(obj)) continue;      // sin prioridad no es una tarea
    // Comillas simples o dobles: el archivo usa las dos segun el tramo.
    const st = obj.match(/\bstatus\s*:\s*(['"])([A-Za-z_]+)\1/);
    if (!st) continue;                               // sin estado literal, no se puede juzgar aca
    encontradas.push({ estado: st[2], titulo: (obj.match(/title\s*:\s*([^,]{0,40})/) || [])[1] || '?' });
  }
  return encontradas;
}

test('el codigo crea tareas en algun lado y la prueba las encuentra', () => {
  const t = tareasQueElCodigoCrea();
  assert.ok(t.length >= 2, 'solo se encontraron ' + t.length + ' tareas literales: el extractor dejo de ver el codigo');
});

test('ninguna tarea se crea con un estado que no tenga pestana', () => {
  const conPestana = estadosConPestana();
  const invisibles = tareasQueElCodigoCrea()
    .filter(t => !conPestana.has(t.estado))
    .map(t => t.estado + ' (title: ' + t.titulo.trim() + ')');
  assert.deepEqual(invisibles, [],
    'estas tareas se guardarian sin aparecer en ninguna pestana: ' + invisibles.join(' | '));
});

// ── El cinturon de seguridad ────────────────────────────────────────────────
// Arreglar los dos botones no alcanza: en los datos de hoy ya hay tareas
// guardadas con un estado sin pestana, y manana puede aparecer otra via sync
// desde un dispositivo viejo. La pantalla de Tareas muestra cualquier estado
// desconocido en la bandeja de entrada. No cambia el dato guardado, solo
// donde se lo ve: una tarea nunca queda invisible.

// La funcion que decide en que pestana cae una tarea, extraida del archivo.
function pestanaDeTarea() {
  const ini = HTML.indexOf('var _LBP_ESTADOS_CON_PESTANA');
  assert.ok(ini > 0, 'no se encontro la lista de estados con pestana');
  const fin = HTML.indexOf('};', HTML.indexOf('_lbpPestanaDeTarea = function', ini)) + 2;
  return new Function(HTML.slice(ini, fin) + '; return _lbpPestanaDeTarea;')();
}

test('la lista de estados con pestana es exactamente la que la pantalla dibuja', () => {
  const ini = HTML.indexOf('var _LBP_ESTADOS_CON_PESTANA');
  const linea = HTML.slice(ini, HTML.indexOf(';', ini));
  const declarados = [...linea.matchAll(/'([A-Z_]+)'/g)].map(m => m[1]);
  assert.deepEqual(new Set(declarados), estadosConPestana(),
    'la lista y las pestanas se separaron: ' + declarados.join(', '));
});

test('una tarea con un estado desconocido se muestra en la bandeja de entrada', () => {
  const dondeCae = pestanaDeTarea();
  for (const raro of ['TODO', 'PENDIENTE', 'ARCHIVADA', '', undefined]) {
    assert.equal(dondeCae(raro), 'INBOX', 'el estado ' + JSON.stringify(raro) + ' quedaria invisible');
  }
});

test('una tarea con un estado conocido se queda en su pestana', () => {
  const dondeCae = pestanaDeTarea();
  for (const bueno of [...estadosConPestana()]) {
    assert.equal(dondeCae(bueno), bueno, bueno + ' se movio de pestana');
  }
});

test('la pantalla de Tareas usa esa funcion para filtrar, no el estado pelado', () => {
  const ini = HTML.indexOf('var displayed = tHighlight');
  assert.ok(ini > 0, 'no se encontro el filtro de la pantalla de Tareas');
  const tramo = HTML.slice(ini, HTML.indexOf('var save = function save()', ini));
  assert.ok(/_lbpPestanaDeTarea\(t\.status\)\s*===\s*tab/.test(tramo),
    'el filtro de pestana no pasa por _lbpPestanaDeTarea: una tarea rara volveria a ser invisible');
});

test('el numero de cada pestana cuenta lo mismo que la pestana muestra', () => {
  const ini = HTML.indexOf('var statusCounts =');
  assert.ok(ini > 0, 'no se encontro el contador de las pestanas');
  const tramo = HTML.slice(ini, ini + 400);
  assert.ok(/_lbpPestanaDeTarea\(t\.status\)\s*===\s*s/.test(tramo),
    'el contador usa el estado pelado: diria 1 donde la pestana muestra 2');
});
