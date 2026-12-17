// El menu lateral de la COMPUTADORA y el cajon del CELULAR son dos bloques
// distintos del mismo archivo. El del celular intercepta los comandos del menu
// de Herramientas (los que empiezan con "__"); el de la computadora tiene su
// propio bloque escrito a mano para esos comandos. Si el recorrido de grupos
// del lado de la computadora no saltea el grupo de comandos, los ofrece DOS
// veces y la primera copia no hace nada: navigate('__informe1') no es una
// pantalla, asi que renderPage cae en su `default` y te deja en el Dashboard.
// Eso es lo que pasaba hasta la v6.12. Auditoria 17-dic-2026.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const HTML = readFileSync(new URL('../LifeBusinessPlanner2026.html', import.meta.url), 'utf8');

// Las pantallas que renderPage sabe dibujar.
function pantallas() {
  const ini = HTML.indexOf('var renderPage = function renderPage()');
  assert.ok(ini > 0, 'no se encontro renderPage');
  const fin = HTML.indexOf('};', HTML.indexOf('default:', ini));
  return new Set([...HTML.slice(ini, fin).matchAll(/case '([^']+)':/g)].map(m => m[1]));
}

// navGroups es un literal: se puede evaluar tal cual.
function grupos() {
  const ini = HTML.indexOf('  var navGroups = [{');
  assert.ok(ini > 0, 'no se encontro navGroups');
  const fin = HTML.indexOf('  var bottomTabs', ini);
  const src = HTML.slice(ini, fin).replace(/^\s*var navGroups =/, 'return');
  return new Function(src.replace(/;\s*$/, ';'))();
}

// La expresion que alimenta el recorrido del menu de la computadora.
// Hoy puede ser "navGroups" o "navGroups.filter(...)": la prueba la evalua,
// no exige una forma, asi mide lo que el menu OFRECE y no como se escribio.
function gruposQueMuestraLaComputadora() {
  const marca = 'className: "sidebar"';
  const anclaje = HTML.indexOf(marca);
  assert.ok(anclaje > 0, 'no se encontro el menu lateral');
  const hasta = HTML.indexOf('.map(function (g)', anclaje);
  assert.ok(hasta > anclaje, 'no se encontro el recorrido de grupos del menu lateral');
  let expr = HTML.slice(anclaje + marca.length, hasta)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
    .trim();
  // Lo primero que queda cierra el objeto de propiedades del <nav>; lo que
  // sigue, hasta el .map, es la expresion que alimenta el recorrido.
  assert.ok(expr.startsWith('},'), 'no se reconocio la expresion del recorrido: ' + expr.slice(0, 60));
  expr = expr.slice(2).trim();
  return new Function('navGroups', 'return (' + expr + ');')(grupos());
}

// Los items que el menu de la computadora trae escritos a mano, despues del recorrido.
function itemsEscritosAMano() {
  const anclaje = HTML.indexOf('className: "sidebar"');
  const desde = HTML.indexOf('.map(function (g)', anclaje);
  const hasta = HTML.indexOf('className: "main-content"', desde);
  const tramo = HTML.slice(desde, hasta > desde ? hasta : desde + 20000);
  return [...tramo.matchAll(/React\.createElement\("span",\s*null,\s*"\s*([^"]+)"\)/g)]
    .map(m => desescapar(m[1].trim()));
}

// El archivo guarda los acentos como \uXXXX: sin esto, "Diagnostico" y
// "Diagn\u00F3stico" parecerian etiquetas distintas y un duplicado se colaria.
function desescapar(s) {
  return String(s).replace(/\\u([0-9a-fA-F]{4})/g, (_m, h) => String.fromCharCode(parseInt(h, 16)));
}

test('el menu de la computadora no manda a ninguna pantalla que no exista', () => {
  const existen = pantallas();
  const malos = [];
  for (const g of gruposQueMuestraLaComputadora()) {
    for (const [ruta, , etiqueta] of g.items || []) {
      if (!existen.has(ruta)) malos.push(desescapar(etiqueta) + ' -> ' + ruta);
    }
  }
  assert.deepEqual(malos, [], 'estos botones del menu de la computadora te dejan en el Dashboard: ' + malos.join(', '));
});

test('el menu de la computadora no ofrece dos veces la misma herramienta', () => {
  const delRecorrido = gruposQueMuestraLaComputadora()
    .flatMap(g => (g.items || []).map(it => desescapar(it[2])));
  const aMano = itemsEscritosAMano();
  const repetidos = delRecorrido.filter(e => aMano.includes(e));
  assert.deepEqual(repetidos, [], 'estos aparecen dos veces en el menu: ' + repetidos.join(', '));
});

test('el cajon del celular sigue atendiendo todos los comandos del menu', () => {
  const comandos = grupos()
    .flatMap(g => (g.items || []).map(it => it[0]))
    .filter(r => r.startsWith('__'));
  assert.ok(comandos.length >= 6, 'se esperaban al menos 6 comandos, hay ' + comandos.length);
  const anclaje = HTML.lastIndexOf('navGroups.map(function (g)');
  const cajon = HTML.slice(anclaje, anclaje + 12000);
  const sinAtender = comandos.filter(c => !cajon.includes("'" + c + "'"));
  assert.deepEqual(sinAtender, [], 'el cajon del celular no atiende: ' + sinAtender.join(', '));
});
