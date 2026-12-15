import pino from 'pino';
import { config } from './config.js';
import { checkDatabase, closeDatabase } from './db/index.js';

const logger = pino({ level: config.logLevel });

async function main() {
  await checkDatabase();
  logger.info('Conexión con PostgreSQL verificada.');
  logger.info('Base del proyecto cargada. La conexión de WhatsApp y los comandos se incorporarán en los siguientes módulos.');
}

async function shutdown(signal) {
  logger.info({ signal }, 'Cerrando servicio...');
  try {
    await closeDatabase();
    process.exit(0);
  } catch (error) {
    logger.error({ err: error }, 'Error al cerrar PostgreSQL.');
    process.exit(1);
  }
}

process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));

main().catch((error) => {
  logger.fatal({ err: error }, 'No se pudo iniciar el servicio.');
  process.exit(1);
});
