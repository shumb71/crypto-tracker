# Crypto Tracker 2.0 · Registro de desarrollo

## v2.13.0-beta.1 · Protección del historial

- Copia descargable con formato versionado y SHA-256. La revisión acepta exportaciones antiguas, valida su estructura y muestra recuentos y saldos antes de abrirlas en una copia local aislada.
- Guardado en el navegador al registrar cada cambio. Si la lectura del original falla, se bloquean las escrituras y se conserva el dato original.
- Drive comprueba las respuestas HTTP, conserva el estado local ante divergencias y verifica la copia remota antes de escribir. Se serializan guardados dentro de una pestaña.
- Las notas y motivos se representan como texto. Se validan los campos del historial que se interpolan en la interfaz y se pasan valores de señales mediante atributos de datos.
- Los dos HTML son idénticos y muestran la versión de desarrollo en la cabecera y en el título.

### Comprobaciones

`node tests/history-protection.cjs` con datos sintéticos y HTTP simulado. Incluye almacenamiento inmediato, dato corrupto, restauración aislada, huella alterada, dos versiones divergentes, HTTP 401, acuse correcto y error de cuota.

La prueba visual con Chromium local quedó bloqueada porque el lanzador está instalado pero falta el ejecutable. Pendientes un navegador funcional y OAuth en un entorno de pruebas. La lectura previa al PATCH reduce sobrescrituras, pero hay una ventana entre ambas peticiones. El siguiente bloque debe implementar sincronización por lotes inmutables o verificar una escritura condicional real. También queda pendiente sustituir los demás eventos inline y aislar scripts externos antes de cerrar la fase de seguridad. No se ha migrado ni consultado ningún historial de producción.

## Sincronización entre dispositivos · Conciliador

- Implementado y probado el núcleo de conciliación de revisiones inmutables. Busca una base común, combina cambios en grupos independientes y conserva ambas variantes cuando chocan.
- Spot, lotes, movimientos y saldos de caja forman un grupo indivisible mientras no exista un libro que permita recalcular las proyecciones. Dos operaciones spot concurrentes requieren revisión explícita en esta etapa. Futuros y símbolos son grupos independientes.
- Las revisiones repetidas de contenido idéntico se deduplican. Un padre ausente, un ciclo o dos versiones diferentes con el mismo ID detienen la conciliación. Con más de dos ramas activas o una base ambigua se requiere revisión.
- Pasaron `node tests/history-merge.cjs` y `node tests/history-protection.cjs`. El motor aún no está conectado a la interfaz ni a Google Drive. Quedan el transporte Drive, la cola offline, la interfaz de conflicto, el aislamiento de la migración y la prueba OAuth con dos dispositivos.
