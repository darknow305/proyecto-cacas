import 'dotenv/config';

const required = ['DATABASE_URL'];
const missing = required.filter((key) => !process.env[key]);

if (missing.length) {
  throw new Error(`Faltan variables de entorno obligatorias: ${missing.join(', ')}`);
}

export const config = Object.freeze({
  nodeEnv: process.env.NODE_ENV ?? 'development',
  logLevel: process.env.LOG_LEVEL ?? 'info',
  databaseUrl: process.env.DATABASE_URL,
  databaseSsl: process.env.DATABASE_SSL === 'true',
  authDir: process.env.WHATSAPP_AUTH_DIR ?? '.auth',
  groupJid: process.env.WHATSAPP_GROUP_JID || null,
  adminJid: process.env.WHATSAPP_ADMIN_JID || null,
  ignoredBotJids: (process.env.WHATSAPP_IGNORED_BOT_JIDS ?? '')
    .split(',')
    .map((jid) => jid.trim())
    .filter(Boolean),
  timezone: process.env.TZ ?? 'America/Montevideo'
});

if (config.timezone !== 'America/Montevideo') {
  throw new Error('La zona horaria del proyecto debe ser America/Montevideo.');
}
