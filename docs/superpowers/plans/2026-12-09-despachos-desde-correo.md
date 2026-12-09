# Despachos desde el correo — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que el módulo Ship de LB Planner muestre el estado real de cada
embarque —novedades, ETAs, autorización previa y fondos para desaduanizar—
sin que Pepe escriba nada.

**Architecture:** Un módulo nuevo del puente lee los correos de logística
del índice SQLite local y los publica al worker del briefing; life-planner
los lee por service binding y le pide a Claude que separe **hechos** (citas
del correo, entran solas a una bitácora) de **campos** (ETAs, estado y
autorización, que pasan por una tarjeta de confirmación). Los fondos no
salen del correo: el script de desaduanización de la Mac los publica por su
propio endpoint.

**Tech Stack:** Python 3 (puente, índice SQLite de `correo.py`), Cloudflare
Workers + KV (dos workers, service binding), HTML/React 18 sin JSX
(`React.createElement`), `node:test` para las pruebas del front y del worker.

**Spec:** `docs/superpowers/specs/2026-12-09-despachos-desde-correo-design.md`

## Global Constraints

- `worker.js` de life-planner es **ASCII puro**. `EN_TRÁNSITO` y
  `EN_ALMACÉN` van con `\uXXXX`.
- `wrangler.toml` conserva `crons = ["* * * * *"]` y **no** declara `[vars]`.
- **Ninguna dirección de correo** se escribe en el código, en las pruebas,
  en los fixtures ni en el repo. La lista de remitentes es un archivo de
  configuración local, fuera del repo, y los fixtures van anonimizados.
- `install.sh` tiene que copiar el módulo nuevo, o el LaunchAgent corre una
  versión vieja y nada de esto se ejecuta solo.
- Toda falla de un endpoint responde **200** con `{error, hilos: []}`.
- Nunca `toISOString()` para una fecha `AAAA-MM-DD`: hora local (Bolivia
  UTC-4). Usar `_impHoy()`, que ya existe.
- El blob ya pesa ~4,6 MB y `/sync` rechaza >20 MB: la bitácora lleva tope.
- `node --check` después de cada parche al HTML y al worker.
- Suite: `TZ=UTC node --test "tests/*.test.mjs"` (con las comillas).
- Nunca `git add -A` ni `git add .` en lbplanner: agregar por nombre.
- La sync key no se imprime, no se loguea y no entra a ningún archivo.

## Review Focus

- **Reenvío con el hilo entero adentro.** Pepe reenvía un correo y el cuerpo
  trae diez respuestas viejas citadas. El extractor tiene que fechar cada
  hecho por el correo que lo trae, no inventar novedades de hace tres meses.
  (Tarea 1)
- **Dos despachos de la misma marca con fechas parecidas.** El vínculo
  propuesto se va al equivocado y los fondos quedan en el despacho que no
  es. Tiene que proponer uno solo y mostrar en qué se basó; ante empate, no
  propone. (Tarea 4)
- **Fondos huérfanos.** El script publica una operación cuyo despacho Pepe
  borró o renombró. No puede romper la pantalla ni mostrarse pegada al
  despacho equivocado. (Tarea 5)
- **La Mac estuvo apagada una semana.** Sin correos nuevos, Ship tiene que
  decir desde cuándo no sabe nada, no quedarse igual como si estuviera al
  día. (Tarea 9)
- **`APROBADA` sin fecha, o con una fecha disparatada.** Los 90 días salen
  mal y Pepe cuenta con una autorización muerta. (Tarea 6)

---

## Estructura de archivos

| Archivo | Responsabilidad |
|---|---|
| `bridge/despachos.py` (nuevo) | Leer del índice de correo, agrupar por código de embarque, devolver hilos |
| `bridge/ventura_bridge.py` (modificar) | Llamar al módulo nuevo, publicar, retirar el extractor viejo de `shipments` |
| `bridge/install.sh` (modificar) | Copiar `despachos.py` |
| Worker del briefing `worker.js` (modificar) | `POST /ingest-despachos`, `GET /despachos-correo` |
| `lbplanner/worker.js` (modificar) | `GET /despacho-updates`, `POST /despacho-fondos`, `GET /despacho-fondos` |
| `lbplanner/LifeBusinessPlanner2026.html` (modificar) | `_despValidar`, `_despAplicar`, bitácora, tarjeta, ficha |
| `gen_desaduanizacion_sensibilidad_nov2026.py` (modificar) | Fecha y TC como parámetros; `--publicar` |

---

### Task 1: Leer los correos de logística y agruparlos por embarque

**Files:**
- Create: `~/Documents/Projects/Briefing Diario/bridge/despachos.py`
- Create: `~/Documents/Projects/Briefing Diario/bridge/test_despachos.py`
- Create: `~/Documents/Projects/Briefing Diario/bridge/fixtures/despachos/` (correos anonimizados)

**Interfaces:**
- Consumes: el índice SQLite de `correo.py` (`~/.claude/data/correo/indice.sqlite`), por `sys.path`.
- Produces:
  - `codigo_embarque(asunto: str) -> str | None`
  - `leer(dias: int, buscar_fn) -> list[dict]`, cada hilo
    `{"ref": str, "asunto": str, "correos": [{"id": str, "fecha": "AAAA-MM-DD", "de": str, "texto": str}]}`

- [ ] **Step 1: Escribir las pruebas que fallan de `codigo_embarque`**

```python
def test_codigo_conserva_el_ano():
    assert codigo_embarque("Re: IMP-052-26 // despacho") == "IMP-052-26"
    assert codigo_embarque("IMP-052-25 anterior") == "IMP-052-25"

def test_sufijo_de_parte_se_agrupa_con_el_hilo():
    # CMI187-1 es la nota de cobranza del mismo embarque CMI187
    assert codigo_embarque("Re: CMI187-1 // Tracking and Billing") == "CMI187"

def test_sin_codigo_devuelve_none():
    assert codigo_embarque("Re: COTIZACION AEREA 8 PALLETS") is None
```

- [ ] **Step 2: Correr y ver fallar**

Run: `/usr/bin/python3 -I -m pytest test_despachos.py -k codigo -v` (o `unittest` si el repo no usa pytest)
Expected: FAIL, `codigo_embarque` no existe

- [ ] **Step 3: Implementar `codigo_embarque(asunto: str) -> str | None`**

Regex `(CMI|CTI|IMP|VBR-IMP)[- ]?\d+(-\d{2})?`, normalizado a mayúsculas.
El sufijo de dos dígitos es el año y se conserva; un `-1` de una sola cifra
es número de parte y se descarta.

- [ ] **Step 4: Correr y ver pasar**

- [ ] **Step 5: Escribir la prueba que falla del fechado por correo**

```python
def test_cada_hecho_lleva_la_fecha_de_su_correo():
    # un reenvio trae el hilo entero citado; los hechos no se fechan
    # por lo que dice el texto citado sino por el correo que los trae
    hilos = leer(90, buscar_fake_con_reenvio)
    fechas = [c["fecha"] for h in hilos for c in h["correos"]]
    assert fechas == sorted(set(fechas), reverse=True)
    assert "2026-09-14" not in fechas   # solo aparecia dentro de una cita
```

- [ ] **Step 6: Correr y ver fallar**

- [ ] **Step 7: Implementar `leer(dias, buscar_fn) -> list[dict]`**

Consulta el índice por ventana de días. Dos caminos de selección: el código
del asunto (principal) y una lista de remitentes leída de
`~/.briefing_despachos_remitentes.json` (secundario). El match de remitente
es por **dirección**, nunca por nombre visible. Un hilo sin código se
agrupa por asunto normalizado, igual que `_tpHiloId`: minúsculas, un solo
prefijo `re|res|fwd|rv`, trim después.

El cuerpo se recorta a la parte nueva (lo anterior al primer bloque citado)
y a 6.000 caracteres, como hace `campanas.py`.

- [ ] **Step 8: Correr toda la suite del puente y ver pasar**

- [ ] **Step 9: Commit**

```bash
git add bridge/despachos.py bridge/test_despachos.py bridge/fixtures/despachos
git commit -m "feat(puente): leer correos de logistica agrupados por embarque"
```

---

### Task 2: Engancharlo al puente y retirar el extractor viejo

**Files:**
- Modify: `bridge/ventura_bridge.py` (`SHIPMENT_KEYWORDS` ~104, `leer_indice` ~290, `publish` ~434, `main` ~757)
- Modify: `bridge/install.sh` (lista de módulos a copiar)
- Modify: `bridge/test_hilos.py` o nuevo `test_puente_despachos.py`

**Interfaces:**
- Consumes: `despachos.leer(dias, buscar_fn)` de la Tarea 1.
- Produces: `POST /ingest-despachos` con `{"hilos": [...]}`; estado
  `despachos_ultimo` en `~/.briefing_bridge_state.json`.

- [ ] **Step 1: Escribir la prueba que falla**

```python
def test_install_copia_el_modulo_nuevo():
    texto = (CARPETA / "install.sh").read_text()
    assert "despachos" in texto.split("for modulo in")[1].split(";")[0]

def test_el_extractor_viejo_ya_no_publica_shipments():
    payload = construir_payload_fake()
    assert "shipments" not in payload
```

- [ ] **Step 2: Correr y ver fallar**

- [ ] **Step 3: Enganchar y retirar**

`main` gana un camino `--despachos`, con reloj horario (`toca_despachos`,
igual que `toca_reuniones`). `SHIPMENT_KEYWORDS` y la rama de `shipments`
de `leer_indice`/`publish` se borran. `install.sh` suma `despachos` a su
`for modulo in`.

**Ojo:** `--dry-run` no se respeta en el camino `--campanas` (publica igual).
El camino nuevo **sí** tiene que respetarlo; hay una prueba para eso.

- [ ] **Step 4: Correr y ver pasar**

- [ ] **Step 5: Correr el instalador y verificar que la copia quedó al día**

Run: `bash "$HOME/Documents/Projects/Briefing Diario/bridge/install.sh" && ls -la "$HOME/Library/Application Support/BriefingBridge/despachos.py"`
Expected: el archivo existe y su fecha es de hoy

- [ ] **Step 6: Commit**

---

### Task 3: El worker del briefing recibe y sirve los hilos

**Files:**
- Modify: `~/Documents/Projects/Briefing Diario/worker.js`
- Create: `~/Documents/Projects/Briefing Diario/test_worker_despachos.mjs`

**Interfaces:**
- Produces: `POST /ingest-despachos` (acumula en KV `ingest_despachos`,
  dedup por id de correo, tope 120, responde un ack que **empieza con `OK`**);
  `GET /despachos-correo?key=<INGEST_SECRET>` devuelve `{hilos, actualizado}`.

- [ ] **Step 1: Escribir las pruebas que fallan**

```js
test('acumula sin pisar lo anterior', ...)        // dos POST → la union
test('el mismo correo dos veces no duplica', ...) // dedup por id
test('corta en 120 y conserva los mas nuevos', ...)
test('el ack empieza con OK', ...)                // el worker responde 200 a todo
```

- [ ] **Step 2: Correr y ver fallar**
- [ ] **Step 3: Implementar los dos endpoints**, espejando `/ingest-campanas`
- [ ] **Step 4: Correr y ver pasar**
- [ ] **Step 5: Desplegar y verificar el CUERPO del ack, no el código**

Run: `npx wrangler deploy` en la carpeta del briefing, después un POST de prueba.
Expected: el cuerpo de la respuesta empieza con `OK`. Un 200 no prueba nada:
ese worker responde 200 a cualquier ruta.

- [ ] **Step 6: Commit**

---

### Task 4: `GET /despacho-updates` — separar hechos de campos

**Files:**
- Modify: `lbplanner/worker.js`
- Create: `lbplanner/tests/despacho_updates.test.mjs`

**Interfaces:**
- Consumes: `GET /despachos-correo` del worker del briefing, por service binding.
- Produces: `{hilos: [{ref, hechos[], campos{}, vinculo{importId, porque}, operacion}], error?}`
  - `hechos[]`: `{fecha, texto, msgId}`, `texto` ≤ 200 caracteres, cita literal.
  - `campos{}`: solo las claves que el correo dice explícitamente, entre
    `estado`, `etaArica`, `etaAduana`, `etaStorage`, `limiteAduana`,
    `bultos`, `bl`, `via`, `autorizacion`, `autorizacionFecha`.
    `bl` es el conocimiento de embarque (`BL HLCUBC1260848321` en el asunto
    de `CTI260`); la ficha lo muestra al lado del código de embarque.
  - Caché del día en KV `despupd:<key>:<hoy>`, con `refresh=1`.

- [ ] **Step 1: Escribir las pruebas que fallan**

```js
test('una cotizacion no propone despacho nuevo', ...)
test('"zarpe estimado 20/10" no entra como ETA de llegada', ...)
test('dos despachos de la misma marca con fechas parecidas: no propone vinculo', ...)
test('el vinculo trae el porque', ...)       // string no vacio
test('toda falla responde 200 con {error, hilos: []}', ...)
test('manda en tandas de 10', ...)            // 23 hilos → 3 llamadas
```

- [ ] **Step 2: Correr y ver fallar**

- [ ] **Step 3: Implementar el endpoint**

Patrón de `/task-proposals`: valida la key con `_syncKeyValida`, cachea el
día, acepta `refresh=1`. Tandas de 10 hilos por llamada —una sola llamada
grande ya dio un 524 en `/campaign-actions`. El prompt recibe los hilos,
`data.imports` y la lista de nombres de operación conocidos.

- [ ] **Step 4: Correr y ver pasar**
- [ ] **Step 5: `node --check worker.js`**
- [ ] **Step 6: Verificar que no entró ningún byte no-ASCII**

Run: `LC_ALL=C grep -n '[^ -~\t]' worker.js | head`
Expected: sin salida

- [ ] **Step 7: Commit**

---

### Task 5: `/despacho-fondos` — guardar y servir los fondos

**Files:**
- Modify: `lbplanner/worker.js`
- Create: `lbplanner/tests/despacho_fondos.test.mjs`

**Interfaces:**
- Produces:
  - `POST /despacho-fondos` body `{key, operaciones: [{operacion, aduanaBs,
    otrosBs, totalBs, tc, nivel, calculadoEl}]}`. `nivel` ∈ `FIRME|SUPUESTO`.
    Auth como `/mkt-proposals`: valida que la syncKey exista.
  - `GET /despacho-fondos?key=` devuelve `{operaciones, actualizado}`.
- La clave es el **nombre de operación del cálculo**, no el código de
  embarque: el script no conoce los `CMI`.

- [ ] **Step 1: Escribir las pruebas que fallan**

```js
test('rechaza nivel fuera de FIRME|SUPUESTO', ...)
test('rechaza mas de 40 operaciones', ...)
test('una operacion sin despacho vinculado se guarda igual y se sirve', ...)
test('key invalida responde 200 con error', ...)
```

- [ ] **Step 2–4: Fallar, implementar, pasar**
- [ ] **Step 5: `node --check` + chequeo ASCII**
- [ ] **Step 6: Commit**

---

### Task 6: `_despValidar` y `_despAplicar` — el escritor estricto

**Files:**
- Modify: `lbplanner/LifeBusinessPlanner2026.html` (junto a `_campAplicar`, ~2709)
- Create: `lbplanner/tests/desp_aplicar.test.mjs`

**Interfaces:**
- Consumes: `_impAutoriz(imp, hoy)` (~21743), ya existente.
- Produces:
  - `window._despValidar(hilo)` → `{campos, avisos[]}`, permisivo: deja
    pasar lo dudoso pero lo marca.
  - `window._despAplicar(data, acciones)` → `{imports, despachoHechos, aplicadas}`,
    estricto.

**La forma de `acciones`**, que la tarjeta arma a partir de los hilos:

```js
{ ref: 'CMI187', importId: 'imp_...', operacion: '16/03/2026 (00165148-51)',
  campos: { etaArica: '2026-12-15', via: 'MARITIMO', ... },
  hechos: [ { id, fecha, texto } ] }
```

El `msgId` que devuelve `/despacho-updates` pasa a ser el `id` del hecho, y
el `ref` del hilo pasa a ser el `embarque` de cada entrada de la bitácora.
`_despAplicar` hace ese mapeo; nadie más lo hace.

El test se arma como `tests/camp_aplicar.test.mjs`: extrae la función del
HTML por su marca de inicio y `new Function`, sin navegador.

- [ ] **Step 1: Escribir las pruebas que fallan**

```js
test('no escribe una fecha que no parsea', ...)
test('nunca escribe RECIBIDO', ...)             // aunque el hilo lo pida
test('rechaza una autorizacion que no sea SOLICITADA o APROBADA', ...)
test('rechaza una via que no sea AEREO o MARITIMO', ...)
test('APROBADA sin autorizacionFecha no se aplica en silencio: deja aviso', ...)
test('una autorizacionFecha a mas de 1 ano vista no se aplica', ...)
test('el mismo hecho dos veces no duplica la bitacora', ...)
test('aplicar ETA Arica a un maritimo cambia el texto de _impAutoriz', ...)
```

La última compara contra `_impAutoriz(importDespues, hoy).texto`: el texto
sale de la función real, nunca escrito aparte.

- [ ] **Step 2: Correr y ver fallar**
- [ ] **Step 3: Implementar las dos funciones**
- [ ] **Step 4: Correr y ver pasar** — `TZ=UTC node --test "tests/*.test.mjs"`
- [ ] **Step 5: `node --check` del HTML**
- [ ] **Step 6: Mutación** — romper cada guarda a propósito, confirmar que
      cae una prueba por cada una
- [ ] **Step 7: Commit**

---

### Task 7: La bitácora

**Files:**
- Modify: `lbplanner/LifeBusinessPlanner2026.html` (`_SYNC_LISTS` ~1221)
- Create: `lbplanner/tests/desp_bitacora.test.mjs`

**Interfaces:**
- Produces: lista `despachoHechos` en `_SYNC_LISTS`, entradas
  `{id, embarque, fecha, texto}`. `id` = Message-ID si existe, si no un
  hash de fecha+asunto+cuerpo.

- [ ] **Step 1: Escribir las pruebas que fallan**

```js
test('despachoHechos esta en _SYNC_LISTS', ...)
test('un reindexado del correo no duplica la bitacora', ...)  // mismo contenido, id nuevo
test('tope por embarque: lo mas viejo no se guarda', ...)
test('tope global de la lista', ...)
```

- [ ] **Step 2–4: Fallar, implementar, pasar**
- [ ] **Step 5: Medir el peso del blob después de cargar 90 días reales**

Run: comparar el tamaño de `JSON.stringify(data)` antes y después
Expected: el crecimiento cabe holgado en el margen de 20 MB

- [ ] **Step 6: Commit**

---

### Task 8: La tarjeta de confirmación

**Files:**
- Modify: `lbplanner/LifeBusinessPlanner2026.html` (Home, junto a la de campañas ~20912)
- Create: `lbplanner/tests/desp_tarjeta.test.mjs`

**Interfaces:**
- Consumes: `GET /despacho-updates`, `_despValidar`, `_despAplicar`, `_impAutoriz`.

- [ ] **Step 1: Escribir las pruebas que fallan**

```js
test('la tarjeta muestra la consecuencia calculada por _impAutoriz', ...)
test('lo ya aplicado entra destildado y marcado', ...)
test('el porque del vinculo se muestra', ...)
test('sin hilos nuevos, la tarjeta no aparece', ...)
```

La primera verifica el texto exacto contra `_impAutoriz` aplicado al import
resultante, no contra una constante.

- [ ] **Step 2–4: Fallar, implementar, pasar**
- [ ] **Step 5: `node --check`**
- [ ] **Step 6: Commit**

---

### Task 9: La ficha de Ship

**Files:**
- Modify: `lbplanner/LifeBusinessPlanner2026.html` (`ImportsScreen` ~21815: `emptyForm`, ficha, CSV)
- Create: `lbplanner/tests/desp_ficha.test.mjs`

**Interfaces:**
- Produces: campos `embarque` y `operacion` en el registro de import, ambos editables.

- [ ] **Step 1: Escribir las pruebas que fallan**

```js
test('el campo tributos a mano solo se muestra si no hay fondos publicados', ...)
test('el KPI por marca toma el calculado cuando existe', ...)
test('un calculo de mas de 30 dias se marca viejo', ...)
test('SUPUESTO se muestra marcado', ...)
test('un embarque de dos marcas muestra la misma bitacora en las dos fichas', ...)
test('sin correos nuevos, dice desde cuando no hay novedades', ...)
test('los hilos sin vincular salen en su propia lista', ...)
```

- [ ] **Step 2–4: Fallar, implementar, pasar**
- [ ] **Step 5: Revisar en celular Y en computadora** (regla de Pepe)
- [ ] **Step 6: Commit**

---

### Task 10: El script de desaduanización publica

**Files:**
- Modify: `~/Documents/Claude/Projects/Analisis Ventas Tiendas/gen_desaduanizacion_sensibilidad_nov2026.py` (`HOY` ~25, `P` ~26, `OPS` ~40)
- Create: `test_publicar_fondos.py` en la misma carpeta

**Interfaces:**
- Produces: `--publicar` manda `POST /despacho-fondos` con una entrada por
  operación, clave = el nombre de operación (3.ª posición de la tupla de `OPS`).
- `nivel` se **deriva**, no se mantiene a mano: `SUPUESTO` si algún campo de
  la operación es `SUP` o `TC_PEND`; si no, `FIRME`.

- [ ] **Step 1: Escribir las pruebas que fallan**

```python
def test_nivel_se_deriva_de_los_pendientes():
    assert nivel(op_con_TC_PEND) == "SUPUESTO"
    assert nivel(op_tommy_liquidada) == "FIRME"

def test_hoy_y_tc_son_parametros():
    r1 = calcular(hoy=date(2026,11,18), tca=11.67)
    r2 = calcular(hoy=date(2026,12,9),  tca=11.70)
    assert r1 != r2

def test_los_36_controles_siguen_dando():
    assert controles() == (36, 0)

def test_publicar_no_manda_la_regla():
    cuerpo = armar_cuerpo(OPS)
    for op in cuerpo["operaciones"]:
        assert set(op) == {"operacion","aduanaBs","otrosBs","totalBs","tc","nivel","calculadoEl"}
```

- [ ] **Step 2: Correr y ver fallar**

- [ ] **Step 3: Volver el script repetible**

`HOY` y los TC de `P` pasan a parámetros con los valores de hoy como
default. Los 36 controles tienen que seguir dando 36/0 con los valores
originales: eso prueba que la parametrización no cambió ningún número.

- [ ] **Step 4: Implementar `--publicar`**

Lee la URL y la key de `~/.ventura-mkt/lbp.json`. **No imprime la key.**

- [ ] **Step 5: Correr y ver pasar**

- [ ] **Step 6: Publicar de verdad y verificar en la app**

Run: el script con `--publicar`, después `GET /despacho-fondos?key=`
Expected: las 8 operaciones, con sus niveles; Tommy fuera (ya liquidada)

- [ ] **Step 7: Commit**

---

## Verificación de punta a punta

Después de la Tarea 10, con el puente corriendo de verdad:

- [ ] El puente corre solo (no a mano) y `despachos_ultimo` avanza
- [ ] Los 6 hilos reales de los últimos 90 días llegan a la app
- [ ] `CMI187` propone vínculo con el despacho de Boss del 17-sep, con su porqué
- [ ] Aplicar la ETA Arica de un marítimo cambia el aviso de autorización previa
- [ ] Los fondos salen en la ficha, con nivel y fecha de cálculo
- [ ] El briefing diario sigue armando su tabla de logística con la fuente nueva
- [ ] Campañas, reuniones y tareas propuestas siguen funcionando
