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

## Sincronización entre dispositivos · Transporte y cola

- Implementado transporte Drive para crear revisiones en una carpeta designada, verificar integridad SHA-256 y leer todas las páginas. El transporte añade archivos mediante POST.
- La cola persistente reserva y guarda el ID de Drive antes de enviar. Si se pierde el acuse, reutiliza el ID y, ante HTTP 409, verifica el archivo existente byte a byte antes de confirmar. La cola solo retira los elementos confirmados.
- Pasaron las pruebas con Drive simulado de desconexión, reinicio, acuse perdido, respuesta 409 con contenido coincidente y distinto, paginación y datos dañados, además de las suites anteriores.
- Pendiente integrar en la beta: carpeta y cuenta vinculadas, bloqueo entre pestañas, captura durable del cambio junto con el historial, reintento desde la interfaz, pantalla de conflictos y prueba OAuth real. La interfaz actual todavía usa la sincronización de la primera beta. No se desplegó.
- Referencia de IDs preasignados: https://developers.google.com/workspace/drive/api/guides/manage-uploads

## v2.13.0-beta.2 · Interfaz de sincronización

- La restauración aislada de beta.1 fue validada por el usuario en su Mac.
- La beta.2 añade «Prueba de sincronización entre dispositivos». Usa un historial local propio y la carpeta de Drive «CryptoTracker Sync Test». Conectar carga el historial de prueba; «Sincronizar ahora» envía los cambios locales. Para evitar carpetas duplicadas, conectar primero un dispositivo y luego el segundo.
- Si hay un conflicto, se muestran las versiones completas con sus recuentos y saldos. La selección requiere confirmación, comprueba que las revisiones siguen vigentes y crea una nueva revisión. Se conserva una copia local previa. Evitar mezclar dos cambios spot automáticamente hasta contar con el libro contable.
- Pasaron las suites de historial, conciliación, transporte y dos dispositivos simulados. Queda la prueba real de OAuth con el origen exacto autorizado y un historial ficticio. No se despliega en producción.

## v2.13.0 · Protección del historial en producción

- Se conserva el archivo y la clave local habituales. Si la copia en Drive difiere y la app no puede acreditar que el historial local está al día, suspende la escritura y conserva el original.
- Copias verificables, restauración aislada, guardado inmediato y renderizado seguro de notas.
- El usuario comprobó Drive en ambos sentidos en dos sesiones de la beta y restauró en local la copia más reciente del navegador. Drive de producción iba por detrás. No se migran datos en esta publicación. El modo de sincronización por revisiones permanece disponible en la rama beta con su cliente OAuth de pruebas.

## v2.13.1 · Comparación de copias de Drive

- La comparación conserva el orden de las operaciones y demás listas, e ignora el orden de las propiedades de los objetos y la hora del último guardado.
- Las referencias de sincronización guardadas por v2.13.0 siguen siendo legibles. Las diferencias reales de saldo u operaciones mantienen la protección contra sobrescrituras.

## v2.14.0-beta.1 · Lectura visual de señales

- Señales automáticas arriba y análisis manual en un bloque separado. BTC en 4 h es la selección inicial cuando está disponible.
- Resumen con dirección, estado, cierre de la temporalidad, escenarios principales y antigüedad de los datos. Las temporalidades se pueden seleccionar desde la misma tarjeta.
- Datos técnicos, guía, checklist y glosario plegables. Se conserva el cálculo y la fuente de señales. El gráfico anotado queda pendiente.
- Comprobado con pruebas automatizadas de selección, tendencia, escenarios y datos ausentes, además de las pruebas anteriores. Pendiente revisión visual en la beta. Producción no se modifica.

## v2.14.0-beta.2 · Indicadores visuales

- RSI con escala 0–100 y referencias 30, 50 y 70. ADX con referencias 20 y 25 para leer fuerza sin atribuir dirección al indicador. El cierre frente a la EMA 55 se expresa como distancia porcentual en una escala centrada en cero.
- Las tarjetas usan valores de la temporalidad seleccionada. Si falta un indicador, el panel lo indica y omite el marcador. No se cambió el motor.
- Pasaron las cinco suites automatizadas. La revisión visual se hará en la beta. Producción no se modifica.

## v2.14.0-beta.3 · Resúmenes de señales y análisis manual

- Los desplegables muestran los factores que más pesan en la nota, las reglas de entrada, las zonas de cautela y los avances del checklist. El glosario se presenta en tarjetas.
- El análisis manual muestra el avance por activo e incorpora las tarjetas RSI, ADX y EMA 55 en el detalle de su temporalidad.
- Pasaron las cinco suites automatizadas, incluidas las pruebas de resúmenes y progreso. Producción no se modifica.

## v2.14.0-beta.4 · Explicaciones condicionales

- Panel con «Si ocurre esto» y «Entonces la lectura sería». Se muestran todos los escenarios publicados, incluidas ambas salidas de un lateral. Los niveles y las condiciones del motor se conservan y los matices técnicos pueden desplegarse.
- RSI, ADX y EMA 55 explican cómo cambiaría su lectura al cruzar una referencia. Los mismos escenarios aparecen en el análisis manual.
- Pasaron las cinco suites, incluida la prueba de que dos escenarios del mismo tipo aparecen a la vez. Producción sigue en v2.13.1.

## v2.14.0 · Señales en producción

- Publicación autorizada tras la revisión visual de beta.4. Consolida la vista de señales, las escalas de indicadores y los escenarios condicionales. Conserva el motor de señales y la sincronización de v2.13.1.

## v2.14.1-beta.1 · Gráfico y condiciones de ruptura

- El gráfico usa velas de Binance y termina en la vela de la lectura automática. Si el bot usó varias fuentes o el cierre no coincide, se omite el gráfico. Se muestra la EMA 55 del último cierre y, si hay lateral o ruptura, los niveles de su rango.
- La franja morada marca la vela de ruptura. Se desglosan cierre, recorrido, volumen y cruce de medias. Cerca del umbral se conserva la incertidumbre por redondeo.
- Pasaron las seis suites automatizadas. Queda revisar la visualización de la beta. Producción sigue en v2.14.0.
