// Las pantallas "hub" (Business Plan, Planners, Brand Hub, Dream Life,
// Health & Wellness) son tableros de accesos directos. Cada acceso lleva una
// ruta; si esa ruta no es una pantalla que renderPage sepa dibujar, el boton
// cae en su `default` y te devuelve al Dashboard: parece que no hiciste nada.
// Asi estaba "Skin Tracker" en el hub de Health & Wellness, con datos en el
// modelo (skinLogs, skinProducts) pero sin ninguna pantalla que los mostrara.
// Auditoria 17-dic-2026.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const HTML = readFileSync(new URL('../LifeBusinessPlanner2026.html', import.meta.url), 'utf8');

function pantallas() {
  const ini = HTML.indexOf('var renderPage = function renderPage()');
  assert.ok(ini > 0, 'no se encontro renderPage');
  const fin = HTML.indexOf('};', HTML.indexOf('default:', ini));
  return new Set([...HTML.slice(ini, fin).matchAll(/case '([^']+)':/g)].map(m => m[1]));
}

// Cada hub: su titulo y los accesos que ofrece.
function hubs() {
  const salida = [];
  let i = 0;
  while ((i = HTML.indexOf('React.createElement(HubScreen, {', i + 1)) > 0) {
    const tramo = HTML.slice(i, i + 4000);
    const t = tramo.match(/title:\s*"([^"]*)"/);
    const m = tramo.match(/modules:\s*\[([\s\S]*?)\]\s*\n/);
    if (!t || !m) continue;
    const accesos = [...m[1].matchAll(/\['([a-zA-Z0-9_-]+)',\s*'([^']*)'/g)]
      .map(e => ({ ruta: e[1], etiqueta: e[2] }));
    salida.push({ hub: t[1], accesos });
  }
  return salida;
}

test('se encontraron los cinco hubs con sus accesos', () => {
  const h = hubs();
  assert.equal(h.length, 5, 'hubs encontrados: ' + h.map(x => x.hub).join(', '));
  for (const x of h) {
    assert.ok(x.accesos.length > 0, 'el hub "' + x.hub + '" quedo sin accesos: el extractor no leyo bien');
  }
});

test('ningun acceso de un hub lleva a una pantalla que no exista', () => {
  const existen = pantallas();
  const rotos = [];
  for (const { hub, accesos } of hubs()) {
    for (const { ruta, etiqueta } of accesos) {
      if (!existen.has(ruta)) rotos.push(hub + ' > "' + etiqueta + '" -> ' + ruta);
    }
  }
  assert.deepEqual(rotos, [], 'estos accesos te devuelven al Dashboard: ' + rotos.join(' | '));
});
