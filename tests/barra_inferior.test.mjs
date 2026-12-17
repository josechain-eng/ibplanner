// La barra de abajo del celular: que lleve a donde dice y que se vea.
//
// 17-dic-2026. Pepe pidio cambiar Ship por Documentos, que usa mas. Al mirarlo
// aparecio otra cosa: el componente Icon, cuando NO conoce el nombre, dibuja
// `icons.home`. Como 'archive' y 'calendar_month' no estaban en el mapa,
// Meetings y Ship mostraban la MISMA casita que Home: tres iguales de seis.
process.env.TZ = 'UTC';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const HTML = fs.readFileSync(path.join(import.meta.dirname, '..', 'LifeBusinessPlanner2026.html'), 'utf8');

// Las pestañas REALES de la app, no una copia.
function pestanas() {
  const m = HTML.match(/var bottomTabs = (\[[^;]+\]);/);
  assert.ok(m, 'no encuentro bottomTabs');
  return JSON.parse(m[1].replace(/'/g, '"'));
}

// Los nombres de icono que conoce el componente Icon.
function iconosConocidos() {
  const i = HTML.indexOf('var Icon = function Icon');
  const j = HTML.indexOf('var icons = {', i);
  const abre = HTML.indexOf('{', j);
  let n = 0, fin = -1;
  for (let k = abre; k < HTML.length; k++) {
    if (HTML[k] === '{') n++;
    else if (HTML[k] === '}') { n--; if (n === 0) { fin = k; break; } }
  }
  const seg = HTML.slice(abre, fin);
  return new Set([...seg.matchAll(/(?:^|,|\{)\s*([A-Za-z_][A-Za-z0-9_]*)\s*:/gm)].map(m => m[1]));
}

// Las rutas que el switch de renderPage sabe atender.
function rutasValidas() {
  return new Set([...HTML.matchAll(/case '([a-zA-Z]+)':/g)].map(m => m[1]));
}

test('cada boton de abajo lleva a una pantalla que existe', () => {
  const rutas = rutasValidas();
  for (const [ruta, , etiqueta] of pestanas()) {
    assert.ok(ruta === 'home' || rutas.has(ruta),
      'el boton "' + etiqueta + '" apunta a ' + ruta + ', que no esta en renderPage');
  }
});

test('ningun boton de abajo dibuja la casa por tener un icono inventado', () => {
  const conocidos = iconosConocidos();
  const impostores = pestanas()
    .filter(([ruta, icono]) => ruta !== 'home' && !conocidos.has(icono))
    .map(([, icono, etiqueta]) => etiqueta + ' (' + icono + ')');
  assert.deepEqual(impostores, [],
    'estos muestran la casita de Home porque su icono no existe: ' + impostores.join(', '));
});

test('Documentos reemplazo a Ship, que Pepe no usa', () => {
  const t = pestanas();
  const rutas = t.map(x => x[0]);
  assert.ok(rutas.includes('documents'), 'tiene que estar Documentos');
  assert.ok(!rutas.includes('imports'), 'Ship ya no va en la barra de abajo');
  assert.equal(t.length, 6, 'siguen siendo seis botones');
});

test('Ship sigue estando en el menu lateral: se saco de abajo, no de la app', () => {
  assert.ok(/\['imports', *'[^']+', *'Ship'\]/.test(HTML),
    'Ship tiene que seguir accesible desde el menu de la izquierda');
});
