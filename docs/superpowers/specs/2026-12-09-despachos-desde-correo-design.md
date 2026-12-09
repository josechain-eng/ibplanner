# Despachos desde el correo — diseño

Fecha: 9-dic-2026 · Pepe + Claude · **Revisado por un constructor · pendiente de aprobación**

## Para qué

Hoy Pepe no anota nada de logística: lo recuerda. Los correos del agente de
carga llegan dirigidos a la encargada de importaciones con él en copia, así
que se entera de paso y el dato muere en la bandeja. El módulo Ship de LB
Planner tiene 21 despachos con la fecha de despacho, la marca, las prendas y
el monto, y **ETA Arica, ETA Aduana, ETA Almacén, límite de aduana, tributos
y bultos vacíos en los 21**.

El objetivo es que Ship contenga, sin que Pepe escriba, el estado real de
cada embarque: dónde está, qué pasó, cuándo llega y **cuánta plata hay que
tener lista para desaduanizarlo**.

## Lo que se mide al terminar

Pepe abre Ship y, sin haber tipeado nada, ve por cada embarque activo: el
estado de hoy, las últimas novedades con su fecha, las ETAs y los fondos
necesarios para sacarlo de aduana, separados en lo que va a la Aduana y lo
que son otros gastos.

Y el aviso de **autorización previa** dice algo, en vez de «faltan la
salida y la ETA Arica»: con las ETAs llegando solas del correo, la regla
del martes 18:00 por fin tiene con qué calcular.

## Objetivos

- El relato de cada embarque (qué dijo el agente y cuándo) entra solo.
- Las ETAs y el estado se proponen y Pepe los acepta con un click.
- Los fondos para desaduanizar aparecen en la ficha, calculados por el
  proceso que ya existe.
- **Ningún código, vínculo ni fecha se escribe a mano.** Todo se propone
  desde el correo; Pepe confirma, y corrige después si algo salió mal.
- Reusar los caminos que ya funcionan: puente → worker → tarjeta.

## No objetivos

- No se toca el trámite: la encargada lo sigue haciendo, esto solo informa.
- No se recalculan tributos en el worker ni en la app.
- No se leen adjuntos (MIC, CRT, packing lists) en esta fase.
- No se responde ni se reenvía ningún correo.

## Anti-objetivos (harían fracasar esto aunque funcione)

- **Que una fecha mal leída se escriba sola en los registros de Pepe.**
  Un modelo leyendo «zarpe estimado 20/10» como fecha de llegada desordena
  el tablero y Pepe no se entera. Ninguna fecha entra sin click.
- **Dos cifras de tributos conviviendo en la app.** Choca con la regla de
  una sola cifra ([[project_coherencia_operativo_app]]).
- **Duplicar la regla de tributos.** La regla (DS 5646, TC por operación,
  fletes reales) vive en `gen_desaduanizacion_sensibilidad_nov2026.py` con
  36 controles. Reescribirla en el worker garantiza que las dos se separen.
- **Dos lecturas IA del mismo correo** diciendo cosas distintas.
- **Romper campañas, reuniones o tareas propuestas** al tocar el puente.
- **Que Pepe tenga que tildar cosas que no son decisiones.** «Llegaron los
  documentos de transporte» se lee, no se confirma.

## Restricciones

- `worker.js` de life-planner es **ASCII puro**. La lista de estados lleva
  acentos (`EN_TRÁNSITO`, `EN_ALMACÉN`): va con `\uXXXX`.
- `wrangler.toml` conserva `crons = ["* * * * *"]` y no declara `[vars]`.
- El puente corre bajo launchd desde una **copia** en
  `~/Library/Application Support/BriefingBridge/`. Editar el fuente no
  despliega nada: hay que correr `install.sh`, y agregar el módulo nuevo a
  su lista de copia. Esta trampa ya costó un mes de campañas que nunca
  corrieron solas.
- El blob ya pesa ~4,6 MB y `/sync` rechaza >20 MB.
- Ninguna dirección de correo se escribe en el código ni en este documento.
  La lista de remitentes es un archivo de configuración local.
- El módulo solo se actualiza con la Mac prendida y el puente corriendo.
  Con la Mac apagada, Ship se queda quieto. Límite aceptado por Pepe.

## Caminos considerados

**1 · Todo por tarjeta de confirmación.** El molde exacto de Campañas: cada
novedad se propone y Pepe tilda. Descartado: son ~2 correos por semana y la
mayoría son hechos que no se discuten; obliga a ~8 clicks al mes para
información que solo hay que leer.

**2 · Mixto — el relato entra solo, los campos se confirman. ELEGIDO.**
Separa lo que es una copia textual de lo que modifica registros. La
bitácora no puede estar «mal» porque es lo que dice el correo con su fecha
al lado; las ETAs y el estado sí alimentan avisos y decisiones, y esos van
por tarjeta.

**3 · Todo automático.** Cero fricción, pero viola el anti-objetivo
principal. Descartado por Pepe.

## Cómo se construye

```
Mail / índice de correo.py          gen_desaduanizacion_sensibilidad (adaptado)
      |                                          |
  despachos.py  (puente, nuevo)             publicar_fondos
      |                                          |
  POST /ingest-despachos                   POST /despacho-fondos
  (worker del briefing, KV)                (life-planner, KV)
      |                                          |
      +---- service binding ---> GET /despacho-updates?key= <---+
                                        |
                        +---------------+---------------+
                        |                               |
                 bitácora (entra sola)        tarjeta (Pepe tilda)
                 lista `despachoHechos`       escribe en `imports`
```

### 1. `bridge/despachos.py` (nuevo)

- **Lee del índice SQLite de `correo.py`**, no por AppleScript. `campanas.py`
  lee Enviados; estos correos son recibidos y el índice ya los tiene con el
  cuerpo completo en FTS. (`correo.py` vive fuera de `~/Documents`, así que
  TCC no lo bloquea; entra por `sys.path`, no por `install.sh`.)
- **Camino principal: el código del embarque en el asunto.**
  `(CMI|CTI|IMP|VBR-IMP)[- ]?\d+(-\d+)?` — capturando el sufijo de año, o
  `IMP-052-26` se confunde con `IMP-052-25`. De `CMI187-1` se queda con
  `CMI187`, que agrupa la nota de cobranza con su hilo.
- **Camino secundario: lista de remitentes**, en un archivo de
  configuración local que Pepe puede editar. Se matchea por **dirección**,
  nunca por nombre visible: hay un correo firmado «MAERSK LINE» cuya
  dirección no tiene nada que ver con esa naviera. La lista arranca con el
  agente de carga, las dos personas de importaciones de Ventura, los
  reenvíos del propio Pepe y las navieras.
- **Reemplaza el extractor `shipments` que ya existe** en
  `ventura_bridge.py` (120 días, 40 hilos, `SHIPMENT_KEYWORDS`). El briefing
  diario pasa a leer esta salida estructurada. Un solo lector, una sola
  verdad.
- **Reloj:** recolección cada hora (barata, sin IA). La extracción con IA
  corre una vez al día, más un refresh manual al abrir Ship.

`install.sh` suma `despachos` a su lista de módulos a copiar.

### 2. `POST /ingest-despachos` (worker del briefing)

Igual que `/ingest-campanas`: KV `ingest_despachos`, **acumula**, dedup por
Message-ID, tope 120 correos.

### 3. `GET /despacho-updates?key=` (life-planner)

Lee por service binding, pasa a Claude los hilos, la lista de `imports` y
los nombres de operación del cálculo, en **tandas de 10** (una sola llamada
grande ya dio un 524 en `/campaign-actions`). Cachea el día en KV con
`refresh=1`, como `/task-proposals` — el patrón del Home. Toda falla
responde 200 con `{error, hilos: []}`.

Devuelve por hilo:

| Campo | Qué es | Dónde va |
|---|---|---|
| `ref` | código del embarque | clave |
| `hechos[]` | `{fecha, texto, msgId}` — **cita** del correo, máx. 200 caracteres, sin interpretar | bitácora, entra sola |
| `campos{}` | `estado`, `etaArica`, `etaAduana`, `etaStorage`, `limiteAduana`, `bultos`, y los tres de la autorización previa: `via`, `autorizacion`, `autorizacionFecha` — **solo si el correo los dice explícitamente** | tarjeta |
| `vinculo` | `importId` propuesto **+ la evidencia** de por qué | tarjeta, la primera vez |
| `operacion` | el nombre de la operación del cálculo que le corresponde | tarjeta, la primera vez |

**El vínculo se arma solo.** Los correos de importaciones traen tanto los
códigos `IMP-xxx-26` como los `CMI`, y los nombres de operación del cálculo
son «fecha (factura)» — las mismas facturas que aparecen en los correos. El
modelo propone las tres cosas y muestra en qué se basó
(«CMI187 = Hugo Boss, September 26 → tu despacho de Boss del 17-sep»).
Pepe confirma con un click. Si más adelante está mal, edita el campo en la
ficha: **nunca tiene que escribirlo desde cero.**

**Un vínculo equivocado pone la plata en el despacho equivocado.** Por eso
la evidencia se muestra siempre y el campo queda editable.

### 4. La app

- **Campo nuevo `embarque`** en el registro de import, editable.
- **Bitácora.** Lista `despachoHechos` en `_SYNC_LISTS`, entradas
  `{id, embarque, fecha, texto}`. Se escribe sola, read-only, lo más nuevo
  arriba. El `id` es el Message-ID cuando existe y un hash de
  fecha+asunto+cuerpo cuando no (el índice lo deja NULL más allá de 60
  días, y un reindexado duplicaría la bitácora entera). Tope por embarque y
  por lista; lo más viejo no se guarda.
- **Un embarque son a veces dos despachos.** `CMI187` llega como dos hilos
  el mismo día: Boss bajo Ventura Mall y Hugo bajo Ventura Brands, mismo
  contenedor. La bitácora es **una sola, compartida**, y aparece en las dos
  fichas con una nota de que el embarque trae las dos marcas. Los fondos
  van **separados por despacho**, porque el cálculo ya los reparte.
- **Tarjeta de confirmación** en el Home: validador permisivo, escritor
  estricto (`_despAplicar` no escribe fecha que no parsee ni estado fuera
  de la lista). Lo ya aplicado entra destildado y marcado.
- **Un correo nunca marca RECIBIDO.** Recibir es un hecho físico que
  confirma Pepe o la tienda. El estado propuesto se limita a
  `EN_TRÁNSITO`, `EN_ADUANA`, `EN_ALMACÉN`.
- **No se agrega ningún campo descriptivo.** Lo que el enum de estados no
  distingue («en Arica esperando autorización previa») ya lo cubren los
  campos de autorización que existen, más el texto que calcula
  `_impAutoriz`. Un campo nuevo sería una segunda versión de lo mismo.
- **La ficha de Ship** muestra: estado · autorización previa · embarque y
  BL · las ETAs · fondos · bitácora.

### 4 bis. La autorización previa es el corazón de esto

El módulo ya tiene `via` (`AEREO`/`MARITIMO`), `autorizacion`
(`sin pedir`/`SOLICITADA`/`APROBADA`) y `autorizacionFecha`, y una función
pura `_impAutoriz` que de ahí saca cuándo hay que pedirla: solicitud hasta
el **martes 18:00**, comité el viernes, entrega el lunes o martes
siguiente; vale **90 días**. Aéreo: antes de la salida. Marítimo: recién a
mitad del viaje, porque si el barco se atrasa la autorización vence y hay
que sacar otra. La función **vive duplicada en la app y en el worker** (que
manda el push) y `tests/autorizacion_previa.test.mjs` compara las dos
copias.

Esto cambia dónde está el valor de leer los correos:

- **`etaArica` es el campo que más manda.** Sin él, la regla marítima no
  puede decir nada: devuelve «faltan la salida y la ETA Arica». Es
  justamente el dato que el agente de carga manda por correo.
- **`via` sale casi siempre del asunto**: «1x40» y «5X40» son marítimo,
  «COTIZACION AEREA FRANCIA CDG» es aéreo. Sin `via`, el aviso se queda en
  «marcar si es aéreo o marítimo».
- **El estado de la autorización se discute en estos correos.** El hilo de
  los muebles dice, textual, que la carga está en Arica esperando
  autorización previa. Eso hoy no llega a la app.

**Riesgo propio, más grave que el de una ETA:** una `autorizacionFecha`
mal leída corre los 90 días y Pepe puede contar con una autorización que
ya venció. Por eso los tres campos de autorización **siempre** van por
tarjeta —nunca entran solos— y la tarjeta muestra la consecuencia ya
calculada antes de que Pepe tilde:

```
  Mango · muebles Ventura Sur            CMI166
  El correo del 2-dic dice que está en Arica
  esperando autorización previa.

  Vía              →  🚢 Marítimo
  ETA Arica        →  15-12-2026
  Autorización     →  Solicitada

  🛂 Con esto el aviso pasa a decir:
     «PEDIRLA: el barco va por la mitad · último martes
      08-12 hasta las 18:00 (llega a Arica el 15-12)»

  [ Aplicar ]   [ Descartar ]
```

### 5. Los fondos para desaduanizar

**Manda el cálculo.** El campo `tributos` que Pepe cargó a mano se conserva
como respaldo y solo se muestra si no hay cálculo publicado para esa
operación. El KPI de tributos por marca toma el calculado. Una sola cifra.

Se publican **tres líneas, no una** — la separación que Pepe pidió el
17-nov: lo que se paga a la Aduana (lo que le importa a finanzas), los
otros gastos, y el total. La nota de cobranza del agente
(`*ENVIO NOTA DE COBRANZA*`) es un «otros» real y entra ahí.

`POST /despacho-fondos` manda por operación: `{embarque, aduanaBs, otrosBs,
totalBs, tc, nivel, calculadoEl}`. Ninguna regla viaja: solo el resultado.
Auth como `/mkt-proposals`, el otro que publica desde la Mac: valida que la
syncKey exista.

**Las cifras provisionales se muestran, marcadas.** De las 8 operaciones
del cálculo, varias llevan flete supuesto («falta la cotización de junio») y
TC pendiente («falta la fecha de salida»); solo Tommy está liquidado con
DIM pagada. Decisión de Pepe: un número aproximado sirve para prever caja, y
lo contrario deja la ficha vacía justo en los embarques que más importan.
Por eso cada operación publica su `nivel` — `FIRME` o `SUPUESTO` — y la
ficha lo muestra, junto con la fecha de cálculo. Si pasa de 30 días, se
marca viejo: un número de tributos de hace seis semanas con otro TC es peor
que ninguno.

**Trabajo extra que esto implica:** el script de hoy es de un solo tiro
(`HOY` fijo en código, TC fijos, 8 operaciones escritas a mano). Para poder
publicar hay que volverlo repetible: fecha y TC como parámetros,
operaciones leídas de una fuente y no del código. No es un flag añadido a
lo que hay; es una tarea con su propio peso.

### Qué NO crea despachos nuevos

**Nada.** Ningún correo crea un despacho solo. Un hilo que no calza con
ninguno queda en una lista «sin vincular» y Pepe lo convierte en despacho
con un click, o lo descarta.

Eso disuelve dos casos que de otro modo chocaban: `CTI260` es una
cotización **con BL**, y `CMI166` es a la vez «COTIZACIONES PARA MANGO
BARCELONA» y «5º CONTENEDOR 40'» de obra de tienda —ni ropa ni temporada,
pero sí una operación real que ya existe en Ship como «Muebles VS».

## Pruebas

- Fixtures con correos reales de los 6 hilos encontrados (quedan locales).
- El extractor: que una cotización no cree despacho; que «zarpe estimado
  20/10» no entre como ETA de llegada; que un hilo sin código caiga al
  asunto normalizado; que el mismo correo dos veces no duplique la
  bitácora; que `IMP-052-26` no se confunda con `IMP-052-25`.
- `_despAplicar`: que no escriba fecha ilegible, ni estado fuera de la
  lista, ni `RECIBIDO`, ni una `autorizacion` que no sea `SOLICITADA` o
  `APROBADA`, ni una `via` que no sea `AEREO` o `MARITIMO`.
- Que la bitácora sobreviva a un reindexado del correo sin duplicarse.
- Que `_impAutoriz` siga dando igual en sus dos copias (el test ya existe).
- Que la tarjeta muestre la consecuencia real: aplicar una ETA Arica a un
  despacho marítimo tiene que mover el texto del aviso al que de verdad
  devuelve `_impAutoriz` después de guardar, no a uno escrito aparte.
- Que `APROBADA` sin `autorizacionFecha` no se aplique en silencio: sin esa
  fecha no se pueden controlar los 90 días.
- Mutación obligatoria: romper cada regla a propósito y ver fallar una
  prueba.
- `node --check` después de cada parche; `TZ=UTC node --test "tests/*.test.mjs"`.

## Lo que queda al constructor

- Cómo se ve exactamente la ficha y la tarjeta, dentro del diseño del módulo.
- El prompt del extractor.
- Los topes concretos de la bitácora.
