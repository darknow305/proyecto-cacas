import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState
} from '@whiskeysockets/baileys';
import qrcode from 'qrcode-terminal';
import pino from 'pino';
import { config } from '../config.js';
import { parseCountableMessage } from '../core/message-parser.js';
import { handleGroupCommand } from '../commands/handler.js';
import { startPublicationScheduler } from './publication-scheduler.js';
import { recordCountableMessage } from '../db/messages.js';
import { getGroupSettings } from '../db/queries.js';
import { recordBotError } from '../db/diagnostics.js';
import { markParticipantLeft, registerJoinedParticipant, syncGroupMembers } from '../db/participants.js';

const logger = pino({ level: config.logLevel });
let publicationScheduler = null;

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

  if (config.groupJid && !publicationScheduler) {
    publicationScheduler = startPublicationScheduler(config.groupJid);
  }

  socket.ev.on('creds.update', saveCreds);

  socket.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      logger.info('Escanea este código QR desde WhatsApp > Dispositivos vinculados:');
      qrcode.generate(qr, { small: true });
    }

    if (connection === 'open') {
      publicationScheduler?.setSocket(socket);
      logger.info({ account: normalizeJid(socket.user?.id) }, 'WhatsApp conectado.');
      if (config.groupJid) {
        socket.groupMetadata(config.groupJid).then(async (metadata) => {
          await syncGroupMembers(config.groupJid, metadata.subject, metadata.participants ?? []);
          logger.info({ group: metadata.subject, members: metadata.participants?.length ?? 0 }, 'Participantes del grupo sincronizados.');
        }).catch((error) => { logger.error({ err: error }, 'No se pudo sincronizar la lista de participantes.'); void recordBotError(config.groupJid, 'group_sync', error); });
      }
      if (!config.groupJid) {
        logger.warn('Falta WHATSAPP_GROUP_JID. La sesión está conectada, pero todavía no se contabilizarán mensajes de ningún grupo.');
      }
    }

    if (connection === 'close') {
      publicationScheduler?.setSocket(null);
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

  socket.ev.on('group-participants.update', async (event) => {
    if (!config.groupJid || event.id !== config.groupJid) return;
    for (const participant of event.participants ?? []) {
      const jid = normalizeJid(participant);
      try {
        if (event.action === 'remove') {
          await markParticipantLeft(event.id, jid);
        } else if (event.action === 'add') {
          const metadata = await socket.groupMetadata(event.id);
          const member = metadata.participants?.find((item) => normalizeJid(item.id) === jid);
          const displayName = member?.name || member?.notify || jid;
          const status = await registerJoinedParticipant(event.id, jid, displayName);
          const welcome = status.wasAway
            ? `¡${displayName} volvió a la mierda cual ave fénix!`
            : '¡Bienvenido al grupo de mierda! 💩';
          const settings = await getGroupSettings(event.id);
          if (!settings.silenceAutomatic) {
            await socket.sendMessage(event.id, { text: welcome });
          }
        }
      } catch (error) {
        logger.error({ err: error, participant: jid, action: event.action }, 'No se pudo actualizar un participante del grupo.');
        await recordBotError(event.id, 'participant_update', error, { participant: jid, action: event.action });
      }
    }
  });

  socket.ev.on('messages.upsert', async ({ messages, type }) => {
    // notify contiene mensajes nuevos. append suele incluir mensajes sincronizados
    // y no se procesa para evitar contar historial antiguo al vincular por primera vez.
    if (type !== 'notify') return;

    for (const rawMessage of messages) {
      try {
        if (await handleGroupCommand(socket, rawMessage)) continue;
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
        await recordBotError(rawMessage?.key?.remoteJid, 'incoming_message', error, { messageId: rawMessage?.key?.id });
      }
    }
  });

  return socket;
}
