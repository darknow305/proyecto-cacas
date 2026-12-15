import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState
} from '@whiskeysockets/baileys';
import qrcode from 'qrcode-terminal';
import pino from 'pino';
import { config } from '../config.js';
import { parseCountableMessage } from '../core/message-parser.js';
import { recordCountableMessage } from '../db/messages.js';

const logger = pino({ level: config.logLevel });

function normalizeJid(jid) {
  if (!jid) return null;
  return jid.replace(/:\d+@/, '@');
}

function phoneFromJid(jid) {
  if (!jid?.endsWith('@s.whatsapp.net')) return null;
  return jid.split('@')[0].split(':')[0];
}

export async function startWhatsApp() {
  const { state, saveCreds } = await useMultiFileAuthState(config.authDir);

  const socket = makeWASocket({
    auth: state,
    logger,
    printQRInTerminal: false,
    markOnlineOnConnect: false,
    syncFullHistory: false,
    generateHighQualityLinkPreview: false
  });

  socket.ev.on('creds.update', saveCreds);

  socket.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      logger.info('Escanea este código QR desde WhatsApp > Dispositivos vinculados:');
      qrcode.generate(qr, { small: true });
    }

    if (connection === 'open') {
      logger.info({ account: normalizeJid(socket.user?.id) }, 'WhatsApp conectado.');
      if (!config.groupJid) {
        logger.warn('Falta WHATSAPP_GROUP_JID. La sesión está conectada, pero todavía no se contabilizarán mensajes de ningún grupo.');
      }
    }

    if (connection === 'close') {
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
      logger.warn({ statusCode, shouldReconnect }, 'Conexión de WhatsApp cerrada.');
      if (shouldReconnect) {
        setTimeout(() => startWhatsApp().catch((error) => {
          logger.error({ err: error }, 'Falló el intento de reconexión de WhatsApp.');
        }), 3000);
      } else {
        logger.error('La sesión de WhatsApp fue cerrada desde el dispositivo. Se necesita volver a vincular mediante QR.');
      }
    }
  });

  socket.ev.on('messages.upsert', async ({ messages, type }) => {
    // notify contiene mensajes nuevos. append suele incluir mensajes sincronizados
    // y no se procesa para evitar contar historial antiguo al vincular por primera vez.
    if (type !== 'notify') return;

    for (const rawMessage of messages) {
      try {
        const botJid = normalizeJid(socket.user?.id);
        const parsed = parseCountableMessage(rawMessage, { botJid, ignoredBotJids: config.ignoredBotJids });
        if (!parsed) continue;

        if (!config.groupJid) {
          logger.warn({ observedGroupJid: parsed.groupJid }, 'Se detectó un grupo; configurá WHATSAPP_GROUP_JID para habilitar el conteo.');
          continue;
        }

        if (parsed.groupJid !== config.groupJid) continue;

        const participantJid = normalizeJid(parsed.participantJid);
        const result = await recordCountableMessage(parsed, {
          displayName: rawMessage.pushName?.trim() || participantJid,
          phoneNumber: phoneFromJid(participantJid)
        });

        if (result.counted) {
          logger.info({
            groupJid: parsed.groupJid,
            participant: rawMessage.pushName || participantJid,
            messageId: parsed.messageId,
            kind: parsed.kind,
            sentAt: parsed.sentAt.toISOString()
          }, 'Punto registrado.');
        }
      } catch (error) {
        logger.error({ err: error, messageId: rawMessage?.key?.id }, 'No se pudo procesar un mensaje entrante.');
      }
    }
  });

  return socket;
}
