# proyecto-cacas

Bot de WhatsApp para contar mensajes con 💩 y publicar rankings por grupo.

## Estado actual

En desarrollo. La base del proyecto incluye:
- Configuración mediante variables de entorno.
- Esquema PostgreSQL para grupos, participantes, mensajes, publicaciones, errores y auditoría.
- Parser para mensajes de texto, respuestas, captions de imágenes y captions de videos.
- Exclusión de reacciones, documentos, audios, mensajes reenviados y bienvenida.
- Registro idempotente por identificador de mensaje.
- Recuperación acotada desde `messaging-history.set`: procesa únicamente mensajes del grupo configurado con timestamp desde la última conexión confirmada, conserva las reglas normales de conteo y deduplica en PostgreSQL.
- Punto de control persistente de conexión y filtro temporal para no importar mensajes anteriores al inicio del bot.
- Cliente de WhatsApp mediante Baileys, QR en consola y reconexión automática progresiva (de 3 a 60 segundos), sin reintentos simultáneos ni reutilización de sockets obsoletos.
- Apagado controlado: detiene el temporizador de reconexión, el programador de rankings y espera el cierre del socket Baileys antes de cerrar PostgreSQL. También aplica si falla el arranque.
- Filtro para contabilizar únicamente el grupo configurado.
- Cálculo de rankings diarios, globales, semanales, mensuales y anuales, con desempate temporal.
- Consultas de rankings y comandos iniciales: `!diario`, `!global`, `!top10`, `!semanal`, `!mes`, `!año`, `!podio`, `!mis puntos`, `!participantes`, `!estado`, `!configuracion`, `!info`, `!reglas` y `!ayuda`.
- Analítica histórica: `!historial`, `!record`, `!racha`, `!ganadores` y `!estadisticas grupo`; las respuestas extensas se dividen en varios mensajes.
- Controles administrativos `!silencio`, `!silencioranking`, `!errores` y `!limpiarerrores confirmar`, protegidos por `WHATSAPP_ADMIN_JID` y con auditoría de cambios.
- Registro persistente de errores de comandos, sincronización de participantes, procesamiento de mensajes y publicaciones automáticas.
- `!sugerencias [propuesta]` y `!denunciar [motivo]`: guardan el remitente y la fecha, y envían el contenido en privado al administrador cuando está configurado.
- `!exportar` genera bajo demanda un archivo `.xlsx` con seis hojas: Participantes, Ranking Global, Rankings Históricos, Historial de Mensajes, Récords y Estadísticas.
- `!estado` informa conexión, actividad reciente y última publicación guardada.
- `!reiniciar` permite al administrador solicitar un reinicio controlado, con auditoría y aviso privado al reconectar.
- Notificaciones privadas persistentes al administrador por desconexión, reconexión y errores críticos; los avisos pendientes se entregan cuando WhatsApp vuelve a estar disponible.
- Cálculo aislado y probado de límites de períodos calendario.
- CI ejecuta migraciones y pruebas de integración contra PostgreSQL 16, además de las pruebas unitarias.
- Publicador automático diario y global, semanal los domingos, mensual al cierre de mes y anual el 31 de diciembre, siempre a las 23:59 de Uruguay.
- Publicaciones persistentes e idempotentes, con control de reintentos y progreso por mensaje para reducir duplicados tras fallos.
- Mensajes de ranking separados, felicitaciones por tipo y mensaje especial de Año Nuevo.
- `!silencio` pausa bienvenidas, avisos de regreso y felicitaciones (incluido Año Nuevo), sin pausar conteo ni rankings.
- `!silencioranking` pausa las publicaciones automáticas diarias, globales, semanales, mensuales y anuales; las consultas manuales siguen disponibles.

Todavía falta completar y probar el despliegue en Render y una sesión real de WhatsApp. La entrega de WhatsApp no puede ser exactamente una vez ante una caída entre el envío y la confirmación en PostgreSQL; el progreso guardado minimiza duplicados, pero no elimina esa ventana. No usar en producción hasta completar esas partes y probar la sesión real.

## Requisitos

- Node.js 20 o superior.
- PostgreSQL.
- Una instancia de Render para alojar el servicio cuando esté terminado.

## Configuración local

1. Instalar dependencias: `npm install`.
2. Copiar `.env.example` a `.env`.
3. Completar `DATABASE_URL` y, cuando se conozca, `WHATSAPP_GROUP_JID`.
4. Crear las tablas: `npm run migrate`.
5. Ejecutar las pruebas: `npm test`.
6. El publicador automático se activa cuando WhatsApp conecta y `WHATSAPP_GROUP_JID` está configurado. Se debe aplicar la migración con `npm run migrate` para habilitar el estado y los reintentos de publicaciones.
7. Revisar sintaxis: `npm run check`.
8. Iniciar: `npm start`. El comando ejecuta primero `npm run migrate` automáticamente; la migración es idempotente y no borra datos.

El QR aparecerá en la consola. Escanearlo desde WhatsApp > Dispositivos vinculados.

## Variables importantes

- `DATABASE_URL`: conexión PostgreSQL.
- `DATABASE_SSL`: usar `true` cuando el proveedor requiera SSL.
- `WHATSAPP_AUTH_DIR`: directorio donde se guarda la sesión de WhatsApp.
- `WHATSAPP_GROUP_JID`: identificador del grupo que se contabilizará.
- `WHATSAPP_ADMIN_JID`: JID del administrador principal; obligatorio para habilitar `!silencio` y `!silencioranking`. Si no está configurado, ambos comandos quedan bloqueados.
- `WHATSAPP_IGNORED_BOT_JIDS`: JIDs conocidos de otros bots, separados por comas.
- `TZ`: debe ser `America/Montevideo`.

## Consideraciones de WhatsApp

El proceso escucha eventos nuevos (`notify`) y, cuando existe una conexión anterior registrada, revisa los lotes `messaging-history.set` para recuperar mensajes recientes del grupo configurado. El primer emparejamiento no importa historial anterior. Los lotes se filtran por timestamp desde la última conexión confirmada (con un margen de 60 segundos), se aplican las reglas normales del parser y se deduplican por ID en PostgreSQL. No se ejecutan comandos a partir del historial recuperado.

Baileys no ofrece una forma universal y fiable de identificar automáticamente todas las cuentas que sean bots. Por eso se ignora al propio bot y se puede configurar una lista de JIDs de otros bots conocidos.

La sesión de WhatsApp se guarda en disco mediante el estado multiarchivo de Baileys. En Render habrá que usar un disco persistente montado en el directorio de autenticación; el disco efímero puede perder la sesión al reiniciar o desplegar.

## Limitación de recuperación

La aplicación conserva el timestamp original y deduplica por identificador. La recuperación depende de que WhatsApp entregue el lote de sincronización incremental: no se puede garantizar que el servidor proporcione todos los mensajes perdidos durante una desconexión. El sistema registra cuántos mensajes recibió, cuáles eran elegibles, cuántos guardó y cuántos ya existían. Si la sincronización no llega, la recuperación queda incompleta y no se inventan puntos.
