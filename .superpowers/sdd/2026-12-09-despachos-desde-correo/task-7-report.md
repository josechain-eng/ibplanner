# Tarea 7: la bitacora (despachoHechos)

## Decisiones
1. **id de contenido.** El brief pedia `id` = Message-ID; con la mezcla indexada por `id` unico eso pierde citas
   (varias citas por correo comparten msgId). Entrada final: `{id, embarque, msgId, fecha, texto}` con
   `id = 'dh_' + hash(len:embarque | len:msgId | len:texto)` (`_despHechoId`, hash cyrb53 doble = 106 bits,
   largo por delante para que nada pase de un campo al vecino). Reindexado = mismo id; dos correos con la misma
   frase = dos ids. La fecha no entra en el id.
2. **Topes con lapida.** `_despRecortar(lista, deletedIds, ahora)`: 50 por embarque y 800 en total, orden
   fecha descendente + desempate por id, y cada recortado deja lapida (no se re-sella una existente). Se aplica
   dentro de `_despAplicar`, que ahora devuelve tambien `_deletedIds`.
   `_despAplicar` no vuelve a escribir un hecho que ya tiene lapida.

## Contrato para quien llame a `_despAplicar` (tarea 8)
Hay que guardar `despachoHechos` Y `_deletedIds` del resultado. Si solo se guarda la lista, el recorte vuelve con
la siguiente mezcla desde el otro dispositivo (y se vuelve a recortar: ciclo).

## Tests existentes tocados (desp_aplicar.test.mjs)
Cargador: suma `_despHash`, `_despHechoId`, `_despRecortar`. Nueve pruebas afirmaban la forma vieja:
- 'el msgId pasa a ser el id...' y 'tambien acepta el hecho ya con id': forma `{id de contenido, embarque, msgId, fecha, texto}`.
- 'los hechos nuevos van arriba' y 'un hecho invalido no tumba...': comparan por texto / msgId en vez de id.
- 'entradas basura no rompen': el resultado trae `_deletedIds: {}`.
- 'una bitacora previa con basura': la basura no se pierde, pero ya no queda en el orden de llegada.
- 'el orden de la bitacora' (2): a igual fecha desempata por id (determinista), no por llegada; la de 300 tandas
  ahora espera tambien el tope de 50 (generaba hasta 160 hechos en un embarque).
- 'id manda sobre msgId': afirma sobre `msgId`.

## Pruebas nuevas (desp_bitacora.test.mjs, 31)
Usan `_mergeCloudData`, `_SYNC_LISTS` y las lapidas REALES extraidas del HTML. Cubren: lista en _SYNC_LISTS, forma e id
(valores fijos), reindexado (mismo y otro dispositivo), varias citas por correo, misma frase en dos correos, cita hostil
tal cual, topes (50/800), lapidas, supervivencia en los dos sentidos, recorte separado = mismo resultado, el recorte no
vuelve (dos sentidos), no hay ciclo, borrar una cita no borra las otras, borrado a mano no resucita con reindexado,
fuzz de 60 rondas con 2 dispositivos (convergencia, topes, sin ids repetidos, sin lapidas vivas, sin perder lo que
esta entre las mas nuevas), peso.

## Mutaciones
65 corridas (50 + 15 de ampliacion); 62 caen. Una primera tanda dejo 5 no equivalentes vivas (hora de la lapida,
no mutar las lapidas recibidas, id no-texto, quitar un aplicado recortado equivocado): se agregaron 4 pruebas y cayeron.
Sobreviven 3, todas equivalentes: `>` por `>=` en el tope global (con 800 el slice es vacio), y dos `String(...)`
redundantes (el valor ya es texto en todos los llamadores).

## Peso (sintetico, peor caso)
No se pudo medir con 90 dias de correo reales (no hay indice real en este entorno y no se despliega).
Medido con 800 entradas de cita de 200 caracteres y Message-ID tipo Gmail: 271.946 bytes (340 B/entrada);
lapidas: 42 B cada una, 1.000 = 42 KB. Total del peor caso ~ 315 KB frente a ~4 MB del blob y 20 MB del endpoint.
