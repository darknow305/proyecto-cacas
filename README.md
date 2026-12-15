# proyecto-cacas

Bot de WhatsApp para contar mensajes con 💩 y publicar rankings por grupo.

## Estado

El proyecto está en desarrollo. La primera base del proyecto incluye:
- Configuración por variables de entorno.
- Esquema PostgreSQL para grupos, participantes, mensajes, publicaciones, errores y auditoría.
- Parser inicial de mensajes permitidos.
- Registro idempotente para evitar duplicados de mensajes reentregados.
- Funciones puras de cálculo de rankings y desempates.
- Pruebas automatizadas iniciales.

La conexión de WhatsApp, los comandos, los programadores de rankings y el despliegue todavía no están implementados. No ejecutar en producción hasta completar esos módulos.

## Requisitos

- Node.js 20 o superior.
- PostgreSQL.
- Una instancia de Render para alojar el servicio cuando esté terminado.

## Desarrollo local

1. Instalar dependencias: `npm install`.
2. Copiar `.env.example` a `.env` y completar `DATABASE_URL`.
3. Crear las tablas ejecutando `src/db/schema.sql` en PostgreSQL.
4. Ejecutar las pruebas: `npm test`.
5. Verificar sintaxis: `npm run check`.

## Variables

Ver `.env.example`. La zona horaria del proyecto está fijada a `America/Montevideo`.

## Limitación de recuperación

La aplicación usará deduplicación por identificador de mensaje y conservará la hora original del envío cuando WhatsApp la proporcione. La recuperación tras desconexiones será de mejor esfuerzo: WhatsApp no garantiza que todo el historial de mensajes esté disponible para reconstruir eventos perdidos.
