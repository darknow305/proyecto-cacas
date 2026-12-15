# Estado del proyecto

## Situación inicial

- Repositorio: `darknow305/proyecto-cacas`
- Rama principal: `main`
- Estado: desarrollo todavía no implementado.
- Especificación funcional: aprobada por el usuario en la conversación.

## Arquitectura prevista

- Node.js para la aplicación.
- Baileys para la conexión con WhatsApp.
- PostgreSQL para persistencia de participantes, mensajes, puntos y rankings.
- Render para ejecutar el servicio.
- GitHub para versionado del código.

## Próximos pasos

1. Implementar el núcleo de recepción, filtrado y deduplicación de mensajes.
2. Implementar persistencia y cálculos de rankings.
3. Implementar comandos, publicaciones programadas y controles administrativos.
4. Añadir pruebas automatizadas y documentación de despliegue.
5. Configurar Render y vincular WhatsApp cuando el código esté listo.

## Consideraciones

La recuperación de mensajes durante una desconexión será de mejor esfuerzo: WhatsApp no garantiza que el historial completo esté disponible para reconstruir todos los eventos perdidos. Los datos se almacenarán en PostgreSQL; no se dependerá del disco efímero del servicio para conservarlos.
