# Reuniones desde el correo — diseño

**Fecha:** 16-dic-2026 · **Estado:** propuesto, pendiente de aprobación de Pepe

## Por qué

El 16-dic Pepe tenía una videollamada con OVS a las 11:00 y LB Planner no
mostraba nada. El diagnóstico de ese día:

- El puente **funciona**. Su registro de las 09:26 dice `[reuniones] 0 eventos`
  y publicó `REUNIONES-OK - 0 reuniones guardadas`. Nada roto aguas abajo.
- El Calendario de Apple **no tenía ningún evento** ese día. El calendario
  `Calendario_Outlook` es una foto congelada de la importación del 6-dic: su
  último evento es del 10-dic y no entra nada nuevo.
- **Causa:** Outlook agregaba solo a su calendario local las invitaciones que
  llegaban por correo (así entró «OVS 2° Call», 19-nov 11:00). Mail de Apple no
  hace eso. Al borrar Outlook el 6-dic se perdió al único que convertía una
  invitación de correo en un evento de calendario. El módulo quedó ciego diez
  días sin poder avisar.

Dato medido que decide el diseño: **las invitaciones formales casi no existen**.
De 37.121 correos de la cuenta de Ventura, solo 459 traen un `.ics` (1,2 %), y
por mes son 2 a 4 — varias de ellas respuestas propias o reenvíos. La última
entrante fue el 17-nov. **La mayoría de las reuniones se acuerdan escribiendo en
el cuerpo del hilo**, como la de OVS.

Segunda fragilidad: el puente registra `Calendario cerrado: no leo el
calendario`. Solo lee cuando Calendario está abierto.

## Objetivos

1. Que una reunión de trabajo acordada por correo llegue a LB Planner **sin que
   Pepe la escriba a mano**, traiga o no archivo de invitación.
2. Que las que traen invitación entren con datos **exactos** (hora, enlace,
   organizador), sin pasar por un modelo.
3. Sacar a Calendario de la cadena, y con él la dependencia de tenerlo abierto.
4. Que una reunión que **cambia de fecha** en el hilo vuelva a proponerse.

## No objetivos

- No reemplaza el calendario de Google (cumpleaños y personales siguen igual).
- No escribe en el calendario de nadie ni responde invitaciones por correo.
- No toca el módulo de tareas propuestas ni sus decisiones.
- No recupera reuniones de antes del 26-nov: los `.eml` de Outlook ya no existen
  (verificado: las rutas del índice histórico ya no resuelven).

## Anti-objetivos

Si pasa cualquiera de estas, el diseño falló aunque «funcione»:

- Que se cree sola una reunión con una hora que el modelo inventó.
- Que una propuesta siga insistiendo después de que la reunión ya pasó.
- Que una reunión con invitación formal se proponga **además** por texto, y Pepe
  decida dos veces sobre lo mismo.
- **Que el despliegue cancele reuniones reales.** Ver «ausente no es cancelada».

## Caminos considerados

**A. Reponer solo las invitaciones.** Exacto, sin IA, nada que confirmar.
**Descartado como solución completa:** cubre 1 o 2 reuniones al mes; la del
16-dic habría quedado afuera.

**B. Que Mail agregue las invitaciones al calendario.** Lo más barato.
**Descartado:** cubre lo mismo que A, mantiene la dependencia de tener Calendario
abierto y suma una dependencia de la configuración de Mail, que no se puede
verificar desde afuera (su plist vive en un contenedor ilegible).

**C. Leer el correo, por las dos vías.** ELEGIDO por Pepe el 16-dic.

## Lo que decidió Pepe el 16-dic

- **La lectura con modelo corre una vez por día, de mañana**, colgada de la
  pasada de tareas propuestas que ya existe. Eligió esto sabiendo lo que deja
  afuera; está escrito en «Límites aceptados».
- **La alarma es la escalera que ya existe**: avisos a 60, 30, 15 y 5 minutos
  antes, la misma que reciben hoy las reuniones importadas. Consecuencia buena:
  una reunión aceptada la hereda sola por llevar `confirmacion`, así que **no hay
  código de alarmas nuevo**.

## Cómo se construye

### Ausente no es cancelada (la corrección más importante)

Hoy la lista de reuniones del puente es una **foto**: cuando llega una lectura
marcada completa, la app pone en `CANCELLED` toda reunión cuyo identificador no
aparezca, le apaga la alarma y avisa. Verificado en `_mezclarOutlook`
(`completa !== true` corta, y `if (!ev) cancelar(m)`).

El correo **no es una foto**: es un flujo. Una reunión a 25 días se cae de la
ventana de correo mientras sigue siendo real. Leída tal cual, se cancelaría sola.

**La foto la arma el puente, no la ventana de correo.** El puente guarda en disco
las reuniones futuras que ya conoce; cada lectura horaria le suma lo nuevo, le
saca lo que ya pasó y lo que llegó cancelado, y publica ese conjunto acumulado
como lectura completa. Una reunión real nunca falta, porque sigue en el acumulado
aunque su correo haya salido de la ventana.

Así **el contrato de los tres eslabones no cambia**: el worker sigue
reemplazando, `_mezclarOutlook` sigue cancelando por ausencia, y sus pruebas
siguen valiendo. La única fuente de verdad nueva es el archivo de estado del
puente, y con eso viene su propio riesgo: si ese archivo se pierde, la siguiente
publicación cancelaría todo. Por eso, **si el estado falta o no se puede leer, el
puente publica una lectura incompleta** (`completa: False`), que es la convención
que el módulo ya tiene para «no me hagas caso». Perder el estado cuesta no ver
reuniones un rato; nunca cancelarlas.

Las reuniones ya importadas de `Calendario_Outlook` quedan quietas: el acumulado
arranca sembrado con las que la app ya tiene a futuro.

### Vía exacta (`.ics`) — sin modelo, cada hora

`bridge/reuniones.py` deja de hablarle a Calendar por AppleScript y lee los
correos crudos que `correo.py` ya guarda en `~/.claude/data/correo/servidor/`
(verificado: 227 en Inbox desde el 26-nov, MIME completo). Extrae las partes
`text/calendar` y las pasa por **el parseo de ICS que el módulo ya tiene**, con
sus trampas ya pagadas: `RRULE` se busca SOLO dentro del `VEVENT`, el estado sale
del `PARTSTAT` de la línea ATTENDEE propia, y `DECLINED` no entra.

- Corre **cada hora**, con el reloj que el módulo ya tiene (`REUNIONES_CADA`).
  No cuesta créditos: es parseo, no modelo.
- Lee **Inbox y Junk**: una invitación puede caer en no deseado.
- **Saltea los `.parcial.eml`** (correos de más de 3 MB que el índice cortó, hay
  14) y los deja anotados en el registro: un recorte puede llevarse la parte de
  calendario, y es mejor saberlo que suponer que no había invitación.
- Una invitación entrante trae `PARTSTAT: NEEDS-ACTION`, o sea entra como
  **Propuesta**, y con Outlook afuera nadie la pasaría nunca a aceptada. Por eso
  **un tilde en la app la marca aceptada**, igual que las de texto.

### Vía de texto (modelo) — una vez por día

El worker ya lee los hilos, los manda a Claude en tandas, cachea la corrida del
día en KV y recuerda decisiones. Se le agrega a esa **misma llamada** una segunda
lista de salida: `reuniones`.

- `GET /task-proposals` pasa a devolver `{propuestas, tareas, reuniones}`.
  **`propuestas` se mantiene como alias una versión**: la app viva lee ese
  nombre, el shell se sirve stale-while-revalidate y el caché guarda la forma
  vieja hasta 48 h. Sin el alias, la tarjeta de tareas queda vacía en silencio
  al menos una carga.
- La ventana de correo sube de 10 a **15 días** en la llamada de la app.
- **Sin frase citada, no hay propuesta.** La propuesta tiene que mostrar la
  oración del correo que dice día y hora, con quién la escribió y cuándo. Si el
  modelo no puede citarla, no propone. El enlace (Zoom, Meet, Teams) se copia
  textual; nunca se arma.

### La memoria de decisiones

Va por **hilo + fecha + hora**, no por hilo. Es la diferencia deliberada con las
tareas propuestas, donde la cruz silencia el hilo entero. Las reuniones se
mueven: el hilo de OVS se acordó para el 4-dic y terminó siendo el 16-dic. Con
memoria por hilo, esa reunión movida no se habría propuesto nunca.

- Lista nueva `reunionesDecididas` en `_SYNC_LISTS`, con la misma mecánica
  `'ok' | 'no' | 'revocada'` y **sin lápidas**, por la razón ya documentada en
  tareas propuestas (la lápida hacía perder la decisión siguiente 30 días).
- **El id lo arma el worker**, nunca el modelo: `_tpHiloId` más la fecha
  normalizada a `YYYY-MM-DD` y la hora a `HH:MM`. Si lo armara el modelo, una
  relectura con otro parseo mintearía un id nuevo y la cruz dejaría de valer.
- Una propuesta cuya hora **ya pasó no se muestra**.

### Que no decida dos veces por lo mismo

La supresión se hace **en la app**, el único lugar que tiene los dos payloads a
la vez (las dos vías viven en workers distintos y no comparten llave: el `.ics`
va por UID, el texto por asunto normalizado).

- Se comparan asunto normalizado más fecha y hora.
- Si el `.ics` llega **después** de que la propuesta de texto ya se aceptó,
  **actualiza esa reunión** en vez de crear una segunda.

## Límites aceptados

**Una reunión acordada hoy para hoy no aparece hasta mañana.** Es la consecuencia
directa de leer una vez por día, que Pepe eligió el 16-dic conociéndola. El caso
que motivó este trabajo —correo 07:22, reunión 11:00— habría quedado afuera. Lo
que sí queda cubierto es todo lo acordado el día anterior o antes, que es la
mayoría. Si algún día molesta, lo que cambia es el reloj, no el diseño: pasar
esta vía a una pasada propia por hora.

## Lo que queda a criterio de quien lo construya

- Dónde va la tarjeta en el Home y cómo se ve junto a las tareas propuestas.
- La redacción exacta del pedido al modelo.
- El reparto en archivos de prueba, respetando los de las dos cañerías que toca.

## Restricciones que siguen en pie

- `worker.js` es **ASCII puro** (emojis como `\uXXXX`).
- Hora local siempre; **nunca `toISOString()`** para un `YYYY-MM-DD` (Bolivia es
  UTC-4). Un timestamp ISO completo sí es legítimo.
- `node --check` después de cada parche; pruebas con
  `node --test "tests/*.test.mjs"` **con las comillas**; `TZ` fija en las pruebas.
- El cron **nunca** llama a `KV.list()`.
- Nunca imprimir ni escribir la sync key ni ningún secreto; nunca `git add -A`.
- Las pruebas del worker valen en **workerd**, no solo en Node.
- Toda prueba nueva se verifica por mutación: una prueba que no puede fallar no
  prueba nada, y un grep no distingue código vivo de código apagado.
