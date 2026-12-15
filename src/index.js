import pino from 'pino';
import { config } from './config.js';
import { checkDatabase, closeDatabase } from './db/index.js';
import { startWhatsApp } from './whatsapp/client.js';

const logger = pino({ level: config.logLevel });
let shuttingDown = false;

async function main() {
  await checkDatabase();
  logger.info('Conexión con PostgreSQL verificada.');
  await startWhatsApp();
  logger.info('Servicio iniciado. Esperando eventos de WhatsApp.');
}

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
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
