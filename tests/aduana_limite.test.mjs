// Campos de aduana en el modulo Ship (5-nov-2026). El cuadro de
// desaduanizaciones de Pepe trae fecha limite, tributos Bs y bultos; el modulo
// no tenia donde guardarlos. El limite es el que cuesta plata, asi que ademas
// avisa en Home, por delante del resto (la lista se corta en 5).
// Las funciones no se leen como texto: se extraen y se ejecutan de verdad.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(raiz, 'LifeBusinessPlanner2026.html'), 'utf8');

// Saca una funcion declarada del HTML y la devuelve ejecutable.
function traer(nombre) {
  const i = html.indexOf('function ' + nombre + '(');
  assert.ok(i > 0, 'no encuentro function ' + nombre);
  let p = html.indexOf('{', i), nivel = 0, fin = -1;
  for (let j = p; j < html.length; j++) {
    if (html[j] === '{') nivel++;
    else if (html[j] === '}' && --nivel === 0) { fin = j + 1; break; }
  }
  assert.ok(fin > 0, 'no cierra ' + nombre);
  return new Function(html.slice(i, fin) + '; return ' + nombre + ';')();
}

const _impNum = traer('_impNum');
const _impDiasLimite = traer('_impDiasLimite');
const _impLimiteTexto = traer('_impLimiteTexto');
const _impLimiteColor = traer('_impLimiteColor');

test('_impNum entiende el punto de miles y la coma decimal', () => {
  assert.equal(_impNum('4640'), 4640);
  assert.equal(_impNum('14.341'), 14341, '"14.341" son catorce mil, no 14,341');
  assert.equal(_impNum('530.914'), 530914);
  assert.equal(_impNum('1.750.997'), 1750997);
  assert.equal(_impNum('1,600,000'), 1600000);
  assert.equal(_impNum('226121.7'), 226121.7, 'un punto con 1 digito sigue siendo decimal');
  assert.equal(_impNum(''), 0);
  assert.equal(_impNum(null), 0);
  assert.equal(_impNum(undefined), 0);
  assert.equal(_impNum('cualquier cosa'), 0);
  assert.equal(_impNum(3267), 3267);
});

test('los dias al limite se cuentan por dia calendario', () => {
  const hoyD = new Date();
  const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const dia = (n) => iso(new Date(hoyD.getFullYear(), hoyD.getMonth(), hoyD.getDate() + n));
  assert.equal(_impDiasLimite({ limiteAduana: dia(0) }), 0, 'hoy es 0, no 1 ni -1');
  assert.equal(_impDiasLimite({ limiteAduana: dia(1) }), 1);
  assert.equal(_impDiasLimite({ limiteAduana: dia(-3) }), -3);
  assert.equal(_impDiasLimite({ limiteAduana: dia(30) }), 30);
});

test('un despacho cerrado o sin limite no cuenta', () => {
  assert.equal(_impDiasLimite({}), null);
  assert.equal(_impDiasLimite({ limiteAduana: '' }), null);
  assert.equal(_impDiasLimite(null), null);
  assert.equal(_impDiasLimite({ limiteAduana: '2026-11-06', status: 'RECIBIDO' }), null);
  assert.equal(_impDiasLimite({ limiteAduana: '2026-11-06', status: 'CANCELADO' }), null);
  assert.equal(_impDiasLimite({ limiteAduana: 'no-es-fecha' }), null);
});

test('el texto y el color dicen lo que pasa', () => {
  assert.equal(_impLimiteTexto(0), 'vence HOY');
  assert.equal(_impLimiteTexto(1), 'vence en 1 día');
  assert.equal(_impLimiteTexto(4), 'vence en 4 días');
  assert.equal(_impLimiteTexto(-1), 'VENCIDO hace 1 día');
  assert.equal(_impLimiteTexto(-3), 'VENCIDO hace 3 días');
  assert.equal(_impLimiteColor(-3), '#ef4444');
  assert.equal(_impLimiteColor(0), '#ef4444');
  assert.equal(_impLimiteColor(5), '#FF9800');
  assert.equal(_impLimiteColor(30), 'var(--text-dim)');
  assert.equal(_impLimiteColor(null), 'var(--text-dim)');
});

test('el formulario guarda los tres campos nuevos', () => {
  const f = html.match(/var emptyForm = \{clientId.*?\};/);
  assert.ok(f, 'no encuentro emptyForm');
  for (const campo of ['limiteAduana', 'tributos', 'bultos']) {
    assert.ok(f[0].includes(campo + ":''"), 'emptyForm no trae ' + campo);
  }
  assert.match(html, /'⏳ Límite en aduana'/, 'falta el campo de fecha limite en el modal');
  assert.match(html, /'🧳 Bultos'/, 'falta bultos en el modal');
  assert.match(html, /'🧾 Tributos Bs'/, 'falta tributos en el modal');
  for (const campo of ['limiteAduana', 'bultos']) {
    assert.ok(html.includes('{' + campo + ':e.target.value}'), 'el input de ' + campo + ' no escribe el estado');
  }
  // 9-dic-2026 (ficha): el input de tributos vive en CampoTributos (solo aparece si no hay fondos
  // calculados); que escribe el estado se prueba renderizandolo en tests/desp_ficha.test.mjs.
  assert.ok(html.includes('{tributos:v}'), 'el input de tributos no escribe el estado');
});

test('el CSV se lleva las tres columnas, en el mismo orden que las filas', () => {
  // 9-dic-2026 (ficha): el CSV se arma en window._despCsv; se ejecuta la funcion REAL.
  const k = html.indexOf('window._despCsv = function');
  assert.ok(k > 0, 'no encuentro _despCsv');
  const win = {};
  new Function('window', '_impNum', html.slice(k, html.indexOf('\n};\n', k) + 4))(win, _impNum);
  win._despMarcaDe = (cl, i) => 'Marca';
  win._despTributos = () => ({ fondo: null });
  const imp = { limiteAduana: 'LIM', tributos: 'TRI', bultos: 'BUL' };
  const [cab, fila] = win._despCsv([imp], [], null, 0).split('\n').map(l => l.split(','));
  assert.equal(cab.length, fila.length, 'cabeceras y filas no coinciden');
  assert.equal(cab.length, 21, 'tienen que ser 21 columnas');
  for (const col of ['Límite Aduana', 'Tributos Bs', 'Bultos']) assert.ok(cab.includes(col), 'falta columna ' + col);
  const en = (col) => fila[cab.indexOf(col)];
  assert.equal(en('Límite Aduana'), 'LIM');
  assert.equal(en('Tributos Bs'), 'TRI');
  assert.equal(en('Bultos'), 'BUL');
  assert.ok(cab.indexOf('Límite Aduana') < cab.indexOf('Tributos Bs'), 'limite va antes de tributos');
  assert.ok(cab.indexOf('Tributos Bs') < cab.indexOf('Bultos'), 'tributos va antes de bultos');
});

test('el aviso de aduana va por delante en Home', () => {
  const i = html.indexOf("var _adu=[];");
  assert.ok(i > 0, 'no encuentro el bloque de avisos de aduana');
  assert.ok(html.includes('alerts=_adu.concat(alerts);'),
    'los avisos de aduana tienen que ir ADELANTE: la lista se corta en 5');
  // v5.75: el bloque del Home normaliza a `filas` las dos ramas (asistente y
  // Alertas) antes de cortar, asi que el corte se llama filas.slice(0,5). Lo que
  // se mide sigue siendo lo mismo: el corte es a 5 y esta despues del bloque.
  const corte = html.indexOf('filas.slice(0,5)');
  assert.ok(corte > i, 'el bloque tiene que estar antes del corte');
  assert.ok(html.includes("if(d===null||d>7)return;"), 'el aviso tiene que mirar solo los proximos 7 dias');
});

test('el resumen Por Marca ya no suma con Number()', () => {
  // 9-dic-2026 (ficha): el resumen sale de window._despPantalla; los tributos por conducta se prueban en
  // tests/desp_ficha.test.mjs ("14.341" son catorce mil). Aca: montos y prendas siguen con el parser del modulo.
  const i = html.indexOf('window._despPantalla = function');
  const cuerpo = html.slice(i, html.indexOf('\n};\n', i));
  assert.ok(cuerpo.includes('_impNum(imp.amount)'), 'el monto sigue con Number()');
  assert.ok(cuerpo.includes('_impNum(imp.items)'), 'las prendas siguen con Number()');
  assert.ok(!/Number\(imp\.(amount|items|tributos)\|\|0\)/.test(cuerpo), 'quedo un Number(imp...) sin cambiar');
  const t = html.indexOf('window._despTributos = function');
  assert.ok(html.slice(t, html.indexOf('\n};\n', t)).includes('_impNum('), 'los tributos a mano no pasan por _impNum');
});

test('la tarjeta muestra el limite, los bultos y los tributos', () => {
  const i = html.indexOf("' prendas')");
  const cuerpo = html.slice(i - 900, i + 900);
  assert.ok(cuerpo.includes('Límite en aduana'), 'la tarjeta no muestra el limite');
  assert.ok(cuerpo.includes('bultos'), 'la tarjeta no muestra los bultos');
  assert.ok(cuerpo.includes('row.tributosTexto'), 'la tarjeta no muestra los tributos');
  const k = html.indexOf('window._despPantalla = function');
  assert.ok(html.slice(k, html.indexOf('\n};\n', k)).includes('Tributos Bs'), 'el texto de tributos no dice Tributos Bs');
  assert.ok(cuerpo.includes('_impNum(imp.items)'), 'la tarjeta sigue con Number() en prendas');
});

test('la IA de logistica y el informe ven el limite', () => {
  assert.match(html, /LIMITE EN ADUANA:/, 'la IA no recibe la fecha limite');
  assert.match(html, /ADUANA ' \+ _impLimiteTexto\(dLim\)\.toUpperCase\(\)/, 'el informe no marca lo que vence');
});

// No se fija a una version exacta: cada version nueva rompia esta prueba sin que
// nada de los campos de aduana se hubiera tocado (paso al subir a 5.66 y a 5.67).
test('la version es 5.66 o mas nueva', () => {
  const m = html.match(/window\.LBP_VERSION = '(\d+)\.(\d+)'/);
  assert.ok(m, 'no encuentro LBP_VERSION');
  assert.ok(Number(m[1]) * 1000 + Number(m[2]) >= 5066, 'version ' + m[1] + '.' + m[2] + ' es anterior a 5.66');
});

// Los despachos no se sincronizaban por item: 'imports' no estaba en
// _SYNC_LISTS, asi que el merge tomaba la lista entera del lado con la marca de
// tiempo mas nueva y el otro lado perdia lo suyo. Si esto se rompe, cargar un
// despacho en la Mac puede borrar el que se cargo en el telefono.
// El bloque lleva comentarios que nombran listas entre comillas, asi que hay
// que sacarlos antes de leer los nombres de verdad.
function listasSync() {
  const m = html.match(/var _SYNC_LISTS = \[([\s\S]*?)\];/);
  assert.ok(m, 'no encuentro _SYNC_LISTS');
  const sinComentarios = m[1].replace(/\/\/[^\n]*/g, '');
  return [...sinComentarios.matchAll(/'([a-zA-Z]+)'/g)].map(x => x[1]);
}

test('imports entra en el merge por item', () => {
  assert.ok(listasSync().includes('imports'), "'imports' tiene que estar en _SYNC_LISTS");
});

// El merge filtra por `id`: una lista de texto suelto se borraria entera.
test('las listas de texto suelto quedan fuera del merge', () => {
  const listas = listasSync();
  for (const k of ['finCategories', 'docCategories']) {
    assert.ok(!listas.includes(k), k + ' es una lista de strings: el merge la borraria');
  }
});
