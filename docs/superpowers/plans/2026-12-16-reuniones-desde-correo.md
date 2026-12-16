# Reuniones desde el correo — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que una reunión de trabajo acordada por correo entre sola a LB Planner, traiga o no archivo de invitación, sin que Calendario esté en la cadena.

**Architecture:** Dos vías que no se cruzan hasta la app. La exacta: el puente lee las partes `text/calendar` de los correos crudos que el índice ya guarda, acumula en disco las reuniones futuras que conoce y publica ese acumulado como lectura completa, así el contrato de los tres eslabones no cambia. La de texto: el worker agrega una lista `reuniones` a la pasada diaria de tareas propuestas que ya existe. La app suprime el duplicado y recuerda las decisiones por hilo + fecha + hora.

**Tech Stack:** Python 3.9 (puente, `email` de la stdlib para MIME), Cloudflare Worker (JS, ASCII puro), app de un solo archivo HTML con React 18 por `React.createElement`.

**Spec:** `docs/superpowers/specs/2026-12-16-reuniones-desde-correo-design.md`

## Global Constraints

- `worker.js` es **ASCII puro**: cualquier carácter no ASCII va como `\uXXXX`.
- Hora local siempre. **Nunca `toISOString()` para un `YYYY-MM-DD`** (Bolivia es UTC-4). Un timestamp ISO completo sí es legítimo.
- `node --check worker.js` y `node --check` del HTML después de cada parche.
- Pruebas de la app y el worker: `node --test "tests/*.test.mjs"` **con las comillas**. Línea base al empezar: **1588 pruebas, 0 fallos**.
- Pruebas del puente: `TZ=UTC /usr/bin/python3 -m unittest test_reuniones`. Línea base: **69 pruebas, 0 fallos**.
- Toda prueba nueva fija `TZ` explícitamente.
- Las pruebas del worker valen en **workerd** (`npx wrangler dev --local`), no solo en Node.
- Cada prueba nueva se verifica por mutación: romper a propósito el código que cubre y comprobar que la prueba falla. Un grep no distingue código vivo de código apagado.
- Nunca imprimir ni escribir la sync key ni ningún secreto, en código, pruebas, comentarios ni registros.
- Nunca `git add -A` ni `git add .`: agregar por nombre.
- El cron **nunca** llama a `KV.list()`.
- Nunca escribir direcciones de correo en código ni en documentos: a las personas se las describe por su rol.
- Los mensajes de commit terminan con la línea de coautoría que indique el entorno de quien los escriba.

## Review Focus

Las cinco que el diseño implica y ninguna prueba de tarea ejercita sola. Cada una tiene su prueba agregada a la tarea dueña del código.

1. **Un correo con dos partes `text/calendar`** (invitación y cancelación en el mismo mensaje): debe ganar la cancelación, no el orden de aparición. → Tarea 3.
2. **`DTSTART` en el huso del organizador**: la hora guardada tiene que ser la de Bolivia, no la del ICS crudo. Es la trampa ya documentada del módulo. → Tarea 2.
3. **Estado del puente corrupto, vacío o de otra versión**: publica `completa: False`, nunca un acumulado vacío con `completa: True`. → Tarea 1.
4. **El modelo devuelve una fecha u hora imposible** (`2027-02-30`, `25:70`): la propuesta se descarta y no llega a la app. → Tarea 5.
5. **El mismo hilo propone dos horas distintas para el mismo día** (la reunión se movió dos veces): son dos propuestas con id distinto, y decidir una no silencia la otra. → Tarea 6.

---

### Task 1: El puente acumula lo futuro en disco

**Files:**
- Modify: `~/Documents/Projects/Briefing Diario/bridge/reuniones.py`
- Test: `~/Documents/Projects/Briefing Diario/bridge/test_reuniones.py`

**Interfaces:**
- Consumes: `parse(raw, descartados) -> list[dict]` y `dedup(evs) -> list[dict]`, que ya existen.
  **La hora de un evento se llama `inicio`** (con su `fin`), no `hora`: es lo que
  arma `parse`, lo que se publica y lo que la app lee (`ev.inicio`). El acumulado
  guarda eventos tal como salen de `parse`, asi que usa ese mismo nombre y no
  necesita traduccion. Las propuestas de texto del worker (tareas 5 a 8) son otra
  estructura, sin hora de fin, y ahi el campo si se llama `hora`; las dos nunca
  conviven en un mismo objeto.
- Produces: `acumular(previos: list[dict], nuevos: list[dict], ahora: datetime, cancelados: list[str] = ()) -> list[dict]` — une por `uid`, el nuevo pisa al previo, saca lo que empieza antes de `ahora` y lo cancelado. Y `cargar_acumulado(ruta: str) -> list[dict] | None`, que devuelve `None` cuando el archivo falta o no se puede leer (señal de «publicá incompleto»).

- [ ] **Step 1: Escribir las pruebas que fallan**

```python
def test_acumular_conserva_una_reunion_que_ya_no_esta_en_la_lectura(self):
    previos = [{"uid": "a", "fecha": "2027-01-20", "inicio": "11:00"}]
    self.assertEqual(acumular(previos, [], AHORA), previos)

def test_acumular_el_nuevo_pisa_al_previo_del_mismo_uid(self):
    previos = [{"uid": "a", "fecha": "2027-01-20", "inicio": "11:00"}]
    nuevos = [{"uid": "a", "fecha": "2027-01-21", "inicio": "16:00"}]
    self.assertEqual(acumular(previos, nuevos, AHORA), nuevos)

def test_acumular_saca_lo_que_ya_paso(self):
    previos = [{"uid": "viejo", "fecha": "2026-12-01", "inicio": "09:00"}]
    self.assertEqual(acumular(previos, [], AHORA), [])

def test_cargar_acumulado_devuelve_none_si_el_archivo_no_existe(self):
    self.assertIsNone(cargar_acumulado("/no/existe.json"))

def test_cargar_acumulado_devuelve_none_si_el_json_esta_roto(self):
    # Review Focus 3: estado corrupto -> None, nunca [].
    self.assertIsNone(cargar_acumulado(self.archivo_con("{roto")))
```

`AHORA` es `datetime(2026, 12, 16, 9, 0)`, fijo en el módulo de prueba.

- [ ] **Step 2: Correr para verificar que fallan**

Run: `cd ~/Documents/Projects/Briefing\ Diario/bridge && TZ=UTC /usr/bin/python3 -m unittest test_reuniones -v`
Expected: FAIL, `NameError: name 'acumular' is not defined`

- [ ] **Step 3: Implementar `acumular` y `cargar_acumulado` en `reuniones.py`**

La diferencia entre `None` y `[]` es el corazón de esta tarea: `None` significa «no sé», y quien publique tiene que mandar `completa: False`. Un acumulado legítimamente vacío es `[]`.

- [ ] **Step 4: Correr y verificar que pasan**

Run: el mismo comando
Expected: PASS, 74 pruebas

- [ ] **Step 5: Verificar por mutación**

Hacer que `cargar_acumulado` devuelva `[]` en vez de `None` ante un JSON roto.
Expected: falla `test_cargar_acumulado_devuelve_none_si_el_json_esta_roto`. Revertir.

- [ ] **Step 6: Commit**

```bash
git add bridge/reuniones.py bridge/test_reuniones.py
git commit -m "El puente acumula en disco las reuniones futuras que conoce"
```

---

### Task 2: Leer las invitaciones del correo crudo

**Files:**
- Modify: `~/Documents/Projects/Briefing Diario/bridge/reuniones.py`
- Test: `~/Documents/Projects/Briefing Diario/bridge/test_reuniones.py`

**Interfaces:**
- Consumes: `parse`, `uid_de`, `estado_de`, `es_serie`, `_hhmm`, `_fecha` (ya existen y no se tocan).
- Produces: `ics_de_correo(crudo: bytes) -> list[str]` — las partes `text/calendar` de un MIME, en orden. Y `leer_correo(carpetas: list[str], ahora: datetime) -> dict` con la misma forma que `leer`: `{'completa', 'ts', 'eventos', 'descartados'}`.

- [ ] **Step 1: Escribir las pruebas que fallan**

```python
def test_ics_de_correo_saca_la_parte_de_calendario(self):
    self.assertEqual(len(ics_de_correo(MIME_CON_INVITACION)), 1)

def test_ics_de_correo_devuelve_vacio_si_no_hay_calendario(self):
    self.assertEqual(ics_de_correo(MIME_SIN_INVITACION), [])

def test_leer_correo_saltea_los_parciales_y_los_cuenta(self):
    r = leer_correo([self.carpeta_con_parcial()], AHORA)
    self.assertEqual(r["descartados"]["parcial"], 1)

def test_leer_correo_lee_tambien_la_carpeta_de_no_deseado(self):
    r = leer_correo([self.carpeta_inbox(), self.carpeta_junk()], AHORA)
    self.assertEqual([e["uid"] for e in r["eventos"]], ["uid-en-junk"])

def test_la_hora_sale_convertida_a_bolivia(self):
    # Review Focus 2: DTSTART en el huso del organizador (Roma, 16:00)
    # tiene que quedar 11:00.
    r = leer_correo([self.carpeta_con_ics_roma()], AHORA)
    self.assertEqual(r["eventos"][0]["inicio"], "11:00")
```

Los MIME de prueba son constantes del archivo de prueba, armadas a mano: encabezados mínimos más una parte `text/calendar` con `BEGIN:VCALENDAR`. No se leen correos reales.

- [ ] **Step 2: Correr para verificar que fallan**

Run: `TZ=UTC /usr/bin/python3 -m unittest test_reuniones -v`
Expected: FAIL, `NameError: name 'ics_de_correo' is not defined`

- [ ] **Step 3: Implementar `ics_de_correo` y `leer_correo` en `reuniones.py`**

`ics_de_correo` usa `email.message_from_bytes` y recorre `walk()`. `leer_correo` recorre los `.eml` de cada carpeta, saltea los que terminan en `.parcial.eml` contándolos en `descartados['parcial']`, y pasa cada ICS por el `parse` que ya existe. El recorte de 3 MB puede llevarse la parte de calendario: por eso se cuentan, en vez de suponer que no traían invitación.

- [ ] **Step 4: Correr y verificar que pasan**

Run: el mismo comando
Expected: PASS, 79 pruebas

- [ ] **Step 5: Verificar por mutación**

Quitar el salteo de `.parcial.eml`.
Expected: falla `test_leer_correo_saltea_los_parciales_y_los_cuenta`. Revertir.

- [ ] **Step 6: Commit**

```bash
git add bridge/reuniones.py bridge/test_reuniones.py
git commit -m "Leer las invitaciones de los correos crudos, no del calendario"
```

---

### Task 3: La cancelación viene declarada

**Files:**
- Modify: `~/Documents/Projects/Briefing Diario/bridge/reuniones.py`
- Test: `~/Documents/Projects/Briefing Diario/bridge/test_reuniones.py`

**Interfaces:**
- Consumes: `acumular` (Tarea 1), `leer_correo` (Tarea 2).
- Produces: `cancelada(ics: str) -> bool` — cierto si el ICS trae `METHOD:CANCEL` o `STATUS:CANCELLED`.

- [ ] **Step 1: Escribir las pruebas que fallan**

```python
def test_cancelada_reconoce_method_cancel(self):
    self.assertTrue(cancelada(ICS_METHOD_CANCEL))

def test_cancelada_reconoce_status_cancelled(self):
    self.assertTrue(cancelada(ICS_STATUS_CANCELLED))

def test_una_invitacion_normal_no_esta_cancelada(self):
    self.assertFalse(cancelada(ICS_INVITACION))

def test_el_acumulado_saca_la_reunion_cancelada(self):
    previos = [{"uid": "a", "fecha": "2027-01-20", "inicio": "11:00"}]
    self.assertEqual(acumular(previos, [], AHORA, cancelados=["a"]), [])

def test_si_el_mismo_correo_trae_invitacion_y_cancelacion_gana_la_cancelacion(self):
    # Review Focus 1: no decide el orden de las partes.
    r = leer_correo([self.carpeta_invita_y_cancela()], AHORA)
    self.assertEqual(r["eventos"], [])
```

- [ ] **Step 2: Correr para verificar que fallan**

Run: `TZ=UTC /usr/bin/python3 -m unittest test_reuniones -v`
Expected: FAIL, `NameError: name 'cancelada' is not defined`

- [ ] **Step 3: Implementar `cancelada` y el paso de `cancelados` desde `leer_correo`**

Un UID cancelado gana siempre, sin importar en qué parte del MIME ni en qué orden apareció.

- [ ] **Step 4: Correr y verificar que pasan**

Run: el mismo comando
Expected: PASS, 84 pruebas

- [ ] **Step 5: Verificar por mutación**

Aplicar la cancelación antes de sumar lo nuevo.
Expected: falla `test_si_el_mismo_correo_trae_invitacion_y_cancelacion_gana_la_cancelacion`. Revertir.

- [ ] **Step 6: Commit**

```bash
git add bridge/reuniones.py bridge/test_reuniones.py
git commit -m "Una reunion se cancela solo si la cancelacion viene declarada"
```

---

### Task 4: El puente publica el acumulado

**Files:**
- Modify: `~/Documents/Projects/Briefing Diario/bridge/ventura_bridge.py` (`correr_reuniones`, desde la línea 569)
- Test: `~/Documents/Projects/Briefing Diario/bridge/test_reuniones.py`

**Interfaces:**
- Consumes: `leer_correo`, `acumular`, `cargar_acumulado`, `cancelada` de las tareas 1 a 3.
- Produces: `payload_de_corrida(estado, lectura) -> dict` — lo que se publica. `correr_reuniones` sigue publicando en `REUNIONES_URL` y exigiendo `REUNIONES_ACK` en el **cuerpo** de la respuesta, porque ese worker contesta 200 a cualquier ruta.

- [ ] **Step 1: Escribir las pruebas que fallan**

```python
def test_publica_completa_false_si_no_hay_estado_legible(self):
    # Perder el estado cuesta no ver reuniones, nunca cancelarlas.
    self.assertIs(payload_de_corrida(None, LECTURA_VACIA)["completa"], False)

def test_publica_completa_true_con_un_acumulado_vacio_legitimo(self):
    self.assertIs(payload_de_corrida([], LECTURA_VACIA)["completa"], True)

def test_el_acumulado_del_payload_trae_lo_previo_mas_lo_nuevo(self):
    p = payload_de_corrida([PREVIA], LECTURA_CON_UNA_NUEVA)
    self.assertEqual(sorted(e["uid"] for e in p["eventos"]), ["nueva", "previa"])
```

El guardia viejo de «dos lecturas vacías seguidas» pierde sentido con el acumulado y se saca en esta tarea; su prueba existente se reemplaza por las de arriba.

- [ ] **Step 2: Correr para verificar que fallan**

Run: `TZ=UTC /usr/bin/python3 -m unittest test_reuniones -v`
Expected: FAIL, `NameError: name 'payload_de_corrida' is not defined`

- [ ] **Step 3: Reescribir `correr_reuniones` sobre `payload_de_corrida`**

Lee con `leer_correo`, carga el acumulado, arma el payload, lo guarda y publica. Si `cargar_acumulado` devuelve `None`, publica `completa: False` y **no guarda nada**. Mantiene el reloj `REUNIONES_CADA` de una hora. **El acumulado NO se siembra**: medido el 16-dic-2026 contra los datos reales de la app, hay 7 reuniones con `outlookEventId` y las 7 son pasadas, 0 futuras. `_mezclarOutlook` solo cancela una reunion si `m.date >= hoy`, asi que un acumulado que arranca vacio no puede cancelar nada. La primera corrida escribe el estado con lo que ella misma leyo.

- [ ] **Step 4: Correr y verificar que pasan**

Run: el mismo comando
Expected: PASS, 0 fallos. **Ojo al total: baja, no sube.** El guardia viejo
tiene 5 pruebas (`test_reuniones.py`, lineas 521-551) y las que solo lo cubren
se van con el, asi que el total esperado es **82**, no 87. Una prueba se borra
unicamente si el comportamiento que fijaba ya no existe; si alguna de esas 5
sigue describiendo algo vivo, se conserva y el total sube.

- [ ] **Step 5: Verificar en seco contra el correo real**

Run: `TZ=UTC /usr/bin/python3 ventura_bridge.py --dry-run --forzar-reuniones`
Expected: imprime el payload sin publicarlo. El acumulado trae lo que diga el propio correo y 0 invitaciones nuevas — medido el 16-dic: no hay ningún `.ics` en la ventana.

- [ ] **Step 6: Commit**

```bash
git add bridge/ventura_bridge.py bridge/test_reuniones.py
git commit -m "El puente publica el acumulado, no la ventana de correo"
```

---

### Task 5: El worker propone reuniones sacadas del texto

**Files:**
- Modify: `/Users/josechain/lbplanner/worker.js` (`GET /task-proposals`, línea 1040; `_tpHiloId`, línea 2054)
- Test: `/Users/josechain/lbplanner/tests/task_proposals.test.mjs`

**Interfaces:**
- Consumes: `_tpHiloId(subject, threadId) -> string` y `_hoyBolivia()`, que ya existen.
- Produces: `_tpReunionId(subject, threadId, fecha, hora) -> string` — `_tpHiloId` más `':' + YYYY-MM-DD + ':' + HH:MM`. `_tpReunionesValidas(lista) -> lista`. Y `GET /task-proposals` pasa a traer `reuniones: [{id, titulo, fecha, hora, enlace, cita, de, fechaCorreo, hiloId}]`, **conservando `propuestas` tal como está**.

- [ ] **Step 1: Escribir las pruebas que fallan**

```js
test('el id de una reunion lo arma el worker, no el modelo', () => {
  assert.equal(_tpReunionId('Re: Call marca', 't1', '2026-12-16', '11:00'),
               _tpHiloId('Re: Call marca', 't1') + ':2026-12-16:11:00');
});

test('dos horas distintas del mismo hilo dan ids distintos', () => {
  // Review Focus 5: decidir una no silencia la otra.
  assert.notEqual(_tpReunionId('a', 't1', '2026-12-16', '11:00'),
                  _tpReunionId('a', 't1', '2026-12-16', '16:00'));
});

test('se descarta una reunion con fecha imposible', () => {
  // Review Focus 4.
  assert.deepEqual(_tpReunionesValidas([{fecha: '2027-02-30', hora: '11:00', cita: 'x'}]), []);
});

test('se descarta una reunion con hora fuera de rango', () => {
  assert.deepEqual(_tpReunionesValidas([{fecha: '2027-01-20', hora: '25:70', cita: 'x'}]), []);
});

test('se descarta una reunion sin cita del correo', () => {
  assert.deepEqual(_tpReunionesValidas([{fecha: '2027-01-20', hora: '11:00', cita: ''}]), []);
});

test('la respuesta conserva propuestas y agrega reuniones', async () => {
  const r = await pedirTaskProposals();
  assert.ok(Array.isArray(r.propuestas));
  assert.ok(Array.isArray(r.reuniones));
});
```

- [ ] **Step 2: Correr para verificar que fallan**

Run: `cd /Users/josechain/lbplanner && node --test "tests/*.test.mjs"`
Expected: FAIL, `_tpReunionId is not defined`

- [ ] **Step 3: Implementar `_tpReunionId` y `_tpReunionesValidas` en `worker.js`**

`_tpReunionesValidas` filtra: fecha real del calendario (no vale `2027-02-30`), hora `HH:MM` en rango, y `cita` no vacía. **Sin cita no hay propuesta**: es lo que impide que una hora inventada llegue a la app.

- [ ] **Step 4: Ampliar el pedido al modelo para que devuelva también reuniones**

En el mismo prompt y la misma llamada que ya arma las tareas. De cada reunión pide: título, fecha, hora, enlace textual si lo hay, y la oración del correo que dice día y hora. La clave de caché `tprop:` no cambia: las dos listas viajan juntas.

- [ ] **Step 5: Correr y verificar que pasan**

Run: `node --test "tests/*.test.mjs"` y `node --check worker.js`
Expected: PASS

- [ ] **Step 6: Probar en workerd**

Run: `npx wrangler dev --local --port 8798`, y pedir `GET /task-proposals?key=&days=15`
Expected: la respuesta trae `propuestas` y `reuniones`. Detener el servidor por su id.

- [ ] **Step 7: Verificar por mutación**

Dejar pasar una reunión sin `cita`.
Expected: falla `se descarta una reunion sin cita del correo`. Revertir.

- [ ] **Step 8: Commit**

```bash
git add worker.js tests/task_proposals.test.mjs
git commit -m "El worker propone tambien las reuniones acordadas en el texto"
```

---

### Task 6: La app recuerda las decisiones de reuniones

**Files:**
- Modify: `/Users/josechain/lbplanner/LifeBusinessPlanner2026.html` (`_SYNC_LISTS`, línea 1225)
- Create: `/Users/josechain/lbplanner/tests/reuniones_propuestas.test.mjs`

**Interfaces:**
- Consumes: `reuniones[]` de la Tarea 5. `_tpFiltrar` y `_tpAplicar` sirven de modelo y **no se tocan**.
- Produces: `window._rpFiltrar(reuniones, decididas, ahoraMs) -> lista` y `window._rpAplicar(data, decisiones) -> {meetings, reunionesDecididas, res}`. La reunión que crea lleva **`rpId`** con el id de la propuesta: la Tarea 7 lo necesita para que una invitación tardía actualice esa reunión en vez de duplicarla. Lista nueva `reunionesDecididas` en `_SYNC_LISTS`, con entradas `{id, decision: 'ok'|'no'|'revocada', ts}` y **sin lápidas**.

- [ ] **Step 1: Escribir las pruebas que fallan**

```js
test('una reunion decidida no vuelve a proponerse', () => {
  assert.deepEqual(_rpFiltrar([{id: 'h1:2026-12-16:11:00'}],
                              [{id: 'h1:2026-12-16:11:00', decision: 'no'}], AHORA), []);
});

test('revocada vuelve a estar pendiente', () => {
  assert.equal(_rpFiltrar([{id: 'h1:2026-12-16:11:00'}],
                          [{id: 'h1:2026-12-16:11:00', decision: 'revocada'}], AHORA).length, 1);
});

test('la misma reunion movida de fecha se propone de nuevo', () => {
  assert.equal(_rpFiltrar([{id: 'h1:2026-12-16:11:00'}],
                          [{id: 'h1:2026-12-04:11:00', decision: 'ok'}], AHORA).length, 1);
});

test('una reunion cuya hora ya paso no se muestra', () => {
  assert.deepEqual(_rpFiltrar([{id: 'h1:2026-12-16:08:00', fecha: '2026-12-16', hora: '08:00'}],
                              [], AHORA), []);
});

test('el tilde crea la reunion con confirmacion, para que herede la escalera', () => {
  const r = _rpAplicar(DATOS, [{reunion: PROPUESTA, decision: 'ok'}]);
  assert.equal(r.meetings.at(-1).confirmacion, 'PROPUESTA');
  assert.equal(r.meetings.at(-1).alarm, undefined);
});

test('la reunion creada guarda el id de la propuesta', () => {
  const r = _rpAplicar(DATOS, [{reunion: PROPUESTA, decision: 'ok'}]);
  assert.equal(r.meetings.at(-1).rpId, PROPUESTA.id);
});
```

`AHORA` es `new Date('2026-12-16T10:00:00-04:00').getTime()`, y el archivo fija `process.env.TZ = 'UTC'` en su primera línea.

- [ ] **Step 2: Correr para verificar que fallan**

Run: `node --test "tests/*.test.mjs"`
Expected: FAIL, `_rpFiltrar is not defined`

- [ ] **Step 3: Implementar `_rpFiltrar` y `_rpAplicar`, y sumar `reunionesDecididas` a `_SYNC_LISTS`**

La reunión creada **no lleva objeto `alarm`**: lleva `confirmacion`, y con eso `_alarmaReunionGcal` le pone sola la escalera de 60/30/15/5 minutos, que es lo que eligió Pepe. Ponerle un `alarm` propio apagaría esa escalera, porque esa función se aparta cuando la reunión ya tiene alarma.

Sin lápidas, por la razón ya documentada en tareas propuestas: con lápida, la decisión siguiente sobre ese id se perdía 30 días y el segundo tilde duplicaba.

- [ ] **Step 4: Correr y verificar que pasan**

Run: `node --test "tests/*.test.mjs"` y `node --check` del HTML
Expected: PASS

- [ ] **Step 5: Verificar por mutación**

Hacer que `_rpAplicar` escriba un `alarm` con fecha además de `confirmacion`.
Expected: falla `el tilde crea la reunion con confirmacion, para que herede la escalera`. Revertir.

- [ ] **Step 6: Commit**

```bash
git add LifeBusinessPlanner2026.html tests/reuniones_propuestas.test.mjs
git commit -m "La app recuerda las decisiones de reuniones por hilo, fecha y hora"
```

---

### Task 7: Que no decida dos veces por lo mismo

**Files:**
- Modify: `/Users/josechain/lbplanner/LifeBusinessPlanner2026.html` (`_mezclarOutlook`, línea 4655)
- Test: `/Users/josechain/lbplanner/tests/reuniones_propuestas.test.mjs`

**Interfaces:**
- Consumes: `_rpFiltrar` (Tarea 6), el payload de `/meeting-proposals` y `data.meetings`.
- Produces: `window._rpSuprimirDuplicadas(reuniones, meetings) -> lista` — saca las propuestas de texto que ya existen como reunión, comparando título normalizado más fecha más hora.

- [ ] **Step 1: Escribir las pruebas que fallan**

```js
test('una reunion que ya entro por invitacion no se propone por texto', () => {
  const m = [{title: 'Call marca', date: '2026-12-16', startTime: '11:00', outlookEventId: 'u1'}];
  assert.deepEqual(
    _rpSuprimirDuplicadas([{titulo: 'Re: Call marca', fecha: '2026-12-16', hora: '11:00'}], m), []);
});

test('la misma reunion a otra hora si se propone', () => {
  const m = [{title: 'Call marca', date: '2026-12-16', startTime: '11:00'}];
  assert.equal(
    _rpSuprimirDuplicadas([{titulo: 'Call marca', fecha: '2026-12-16', hora: '16:00'}], m).length, 1);
});

test('si la invitacion llega despues, actualiza la reunion y no crea otra', () => {
  const previa = [{title: 'Call marca', date: '2026-12-16', startTime: '11:00',
                   rpId: 'h1:2026-12-16:11:00'}];
  const r = _mezclarOutlook(previa, PAYLOAD_CON_ESA_REUNION, [], [], AHORA);
  assert.equal(r.meetings.length, 1);
  assert.equal(r.meetings[0].outlookEventId, 'u1');
});
```

- [ ] **Step 2: Correr para verificar que fallan**

Run: `node --test "tests/*.test.mjs"`
Expected: FAIL, `_rpSuprimirDuplicadas is not defined`

- [ ] **Step 3: Implementar `_rpSuprimirDuplicadas` y el enganche en `_mezclarOutlook`**

La normalización del título es la misma que ya usa `_tpHiloId` del lado del worker: minúsculas y un solo prefijo `re|res|fwd|rv`. Si las dos copias divergen, la supresión falla en silencio; ya hay una tabla de pruebas que vigila esa deriva y hay que mirarla.

Para que la invitación tardía actualice en vez de duplicar, la reunión creada por un tilde guarda su `rpId`, y `_mezclarOutlook` reconoce por título, fecha y hora una reunión que todavía no tiene `outlookEventId`.

- [ ] **Step 4: Correr y verificar que pasan**

Run: `node --test "tests/*.test.mjs"` y `node --check` del HTML
Expected: PASS

- [ ] **Step 5: Verificar por mutación**

Comparar solo por título, sin fecha ni hora.
Expected: falla `la misma reunion a otra hora si se propone`. Revertir.

- [ ] **Step 6: Commit**

```bash
git add LifeBusinessPlanner2026.html tests/reuniones_propuestas.test.mjs
git commit -m "Una reunion se decide una sola vez, venga por donde venga"
```

---

### Task 8: La tarjeta, y aceptar una invitación desde la app

**Files:**
- Modify: `/Users/josechain/lbplanner/LifeBusinessPlanner2026.html` (la tarjeta, línea 22420; `_chipReunion`, línea 4448)
- Test: `/Users/josechain/lbplanner/tests/tarjeta_propuestas.test.mjs`

**Interfaces:**
- Consumes: `_rpFiltrar`, `_rpAplicar` (Tarea 6) y `_rpSuprimirDuplicadas` (Tarea 7).
- Produces: `window._aceptarReunion(m) -> m` con `confirmacion: 'ACEPTADA'`. Nada más aguas abajo.

- [ ] **Step 1: Escribir las pruebas que fallan**

```js
test('la tarjeta pide quince dias de correo', () => {
  assert.match(fuenteDeLaTarjeta(), /task-proposals\?key=.{0,40}days=15/);
});

test('la tarjeta no se rompe si el worker todavia no manda reuniones', () => {
  // El worker se despliega aparte de la app: entre un despliegue y el otro
  // la respuesta llega sin la clave `reuniones`.
  assert.deepEqual(_rpFiltrar(respuestaSinReuniones().reuniones || [], [], AHORA), []);
});

test('una reunion que vino por invitacion se puede aceptar', () => {
  assert.equal(_aceptarReunion({confirmacion: 'PROPUESTA', outlookEventId: 'u1'}).confirmacion,
               'ACEPTADA');
});

test('el chip de una reunion aceptada ya no dice propuesta', () => {
  assert.equal(_chipReunion({confirmacion: 'ACEPTADA'}).texto, 'Aceptada');
});
```

- [ ] **Step 2: Correr para verificar que fallan**

Run: `node --test "tests/*.test.mjs"`
Expected: FAIL

- [ ] **Step 3: Agregar la sección de reuniones a la tarjeta y `_aceptarReunion`**

La sección va debajo de las tareas, con el mismo tilde y cruz. Cada reunión muestra la cita del correo, quién la escribió y cuándo: es lo que deja ver que la hora no se inventó. La llamada sube de `days=10` a `days=15`.

Una invitación entrante llega con `NEEDS-ACTION`, o sea Propuesta, y con Outlook afuera nadie la pasaría nunca a aceptada: el tilde lo hace.

- [ ] **Step 4: Correr y verificar que pasan**

Run: `node --test "tests/*.test.mjs"` y `node --check` del HTML
Expected: PASS, suite completa en verde

- [ ] **Step 5: Verificar por mutación**

Dejar la llamada en `days=10`.
Expected: falla `la tarjeta pide quince dias de correo`. Revertir.

- [ ] **Step 6: Subir la versión y commitear**

Subir `window.LBP_VERSION` al siguiente número.

```bash
git add LifeBusinessPlanner2026.html tests/tarjeta_propuestas.test.mjs
git commit -m "La tarjeta propone reuniones y deja aceptar una invitacion"
```
