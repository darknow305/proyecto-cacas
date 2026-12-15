import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState
} from '@whiskeysockets/baileys';
import qrcode from 'qrcode-terminal';
import pino from 'pino';
import { config } from '../config.js';
import { parseCountableMessage } from '../core/message-parser.js';
import { parseRecoverableMessages } from '../core/message-recovery.js';
import { getLastWhatsAppConnection, markWhatsAppConnected } from '../db/recovery.js';
import { handleGroupCommand } from '../commands/handler.js';
import { startPublicationScheduler } from './publication-scheduler.js';
import { recordCountableMessage } from '../db/messages.js';
import { getGroupSettings } from '../db/queries.js';
import { recordBotError, enqueueAdminNotification, getPendingAdminNotifications, markAdminNotificationSent, markAdminNotificationFailed } from '../db/diagnostics.js';
import { formatUruguayTimestamp } from '../core/analytics-format.js';
import { notifyAdmin } from './admin-notifier.js';
import { markParticipantLeft, registerJoinedParticipant, syncGroupMembers } from '../db/participants.js';
import { getReconnectDelay } from '../core/reconnect-schedule.js';

const logger = pino({ level: config.logLevel });
let publicationScheduler = null;
let wasDisconnected = false;
let pendingDisconnectSave = Promise.resolve();
let reconnectAttempts = 0;
let reconnectTimer = null;
let activeSocket = null;
let startPromise = null;
let stopping = false;

function scheduleReconnect() {
  if (stopping || reconnectTimer) return;
  const delay = getReconnectDelay(reconnectAttempts);
  reconnectAttempts += 1;
  logger.warn({ delayMs: delay, attempt: reconnectAttempts }, 'Se programó un nuevo intento de conexión.');
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    startWhatsApp().catch((error) => {
      logger.error({ err: error }, 'Falló la inicialización durante la reconexión.');
      scheduleReconnect();
    });
  }, delay);
}

function normalizeJid(jid) {
  if (!jid) return null;
  return jid.replace(/:\d+@/, '@');
}

function phoneFromJid(jid) {
  if (!jid?.endsWith('@s.whatsapp.net')) return null;
  return jid.split('@')[0].split(':')[0];
}


async function flushAdminNotifications(socket) {
  if (!config.adminJid) return;
  while (true) {
    const pending = await getPendingAdminNotifications(config.adminJid, 10);
    if (!pending.length) break;
    let failed = false;
    for (const notification of pending) {
      try {
        await socket.sendMessage(config.adminJid, { text: notification.message });
        await markAdminNotificationSent(notification.id);
      } catch (error) {
        await markAdminNotificationFailed(notification.id, error);
        await recordBotError(config.groupJid, 'admin_notification', error, { notificationId: notification.id });
        failed = true;
        break;
      }
    }
    if (failed) break;
  }
}

async function createWhatsAppSocket() {
  const recoverySince = config.groupJid ? await getLastWhatsAppConnection(config.groupJid) : null;
  const { state, saveCreds } = await useMultiFileAuthState(config.authDir);
  if (stopping) return null;

  const socket = makeWASocket({
    auth: state,
    logger,
    printQRInTerminal: false,
    markOnlineOnConnect: false,
    syncFullHistory: false,
    generateHighQualityLinkPreview: false
  });
  activeSocket = socket;

  if (config.groupJid && !publicationScheduler) {
    publicationScheduler = startPublicationScheduler(config.groupJid);
  }

  socket.ev.on('creds.update', (...args) => {
    if (activeSocket === socket) return saveCreds(...args);
  });

  socket.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (activeSocket !== socket) return;
    if (qr) {
      logger.info('Escanea este código QR desde WhatsApp > Dispositivos vinculados:');
      qrcode.generate(qr, { small: true });
    }

    if (connection === 'open') {
      if (reconnectTimer) clearTimeout(reconnectTimer);
      reconnectTimer = null;
      reconnectAttempts = 0;
      publicationScheduler?.setSocket(socket);
      if (config.groupJid) {
        void markWhatsAppConnected(config.groupJid, new Date()).catch((error) => {
          logger.error({ err: error }, 'No se pudo guardar la hora de conexión para recuperación.');
          void recordBotError(config.groupJid, 'recovery_checkpoint', error);
          void notifyAdmin(socket, config.groupJid, 'recovery_checkpoint_error', '⚠️ No se pudo guardar el punto de control de conexión. La recuperación futura podría ser menos precisa.');
        });
      }
      const isReconnect = wasDisconnected;
      wasDisconnected = false;
      void (async () => {
        await pendingDisconnectSave;
        if (isReconnect && config.adminJid) {
          await enqueueAdminNotification(
            config.adminJid,
            config.groupJid,
            'connection_restored',
            '🟢 El bot volvió a conectarse a WhatsApp correctamente. ' + formatUruguayTimestamp(new Date())
          );
        }
        await flushAdminNotifications(socket);
      })().catch((error) => {
        logger.error({ err: error }, 'No se pudieron entregar las notificaciones privadas al administrador.');
        void recordBotError(config.groupJid, 'admin_notification_flush', error);
      });
      logger.info({ account: normalizeJid(socket.user?.id) }, 'WhatsApp conectado.');
      if (config.groupJid) {
        socket.groupMetadata(config.groupJid).then(async (metadata) => {
          await syncGroupMembers(config.groupJid, metadata.subject, metadata.participants ?? []);
          logger.info({ group: metadata.subject, members: metadata.participants?.length ?? 0 }, 'Participantes del grupo sincronizados.');
        }).catch((error) => { logger.error({ err: error }, 'No se pudo sincronizar la lista de participantes.'); void recordBotError(config.groupJid, 'group_sync', error);
          void notifyAdmin(socket, config.groupJid, 'group_sync_error', '⚠️ No se pudo sincronizar la lista de integrantes: ' + String(error?.message ?? error).slice(0, 1200)); });
      }
      if (!config.groupJid) {
        logger.warn('Falta WHATSAPP_GROUP_JID. La sesión está conectada, pero todavía no se contabilizarán mensajes de ningún grupo.');
      }
    }

    if (connection === 'close') {
      publicationScheduler?.setSocket(null);
      if (!wasDisconnected) {
        wasDisconnected = true;
        if (config.adminJid) {
          const disconnectMessage = '🔴 El bot perdió la conexión con WhatsApp. ' +
            formatUruguayTimestamp(new Date()) + '. Se intentará reconectar automáticamente.';
          pendingDisconnectSave = enqueueAdminNotification(
            config.adminJid, config.groupJid, 'connection_lost', disconnectMessage
          ).catch((error) => {
            logger.error({ err: error }, 'No se pudo guardar el aviso de desconexión.');
            return recordBotError(config.groupJid, 'connection_notification_queue', error);
          });
        }
      }
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      const shouldReconnect = !stopping && statusCode !== DisconnectReason.loggedOut;
      logger.warn({ statusCode, shouldReconnect }, 'Conexión de WhatsApp cerrada.');
      if (shouldReconnect) {
        scheduleReconnect();
      } else {
        if (reconnectTimer) clearTimeout(reconnectTimer);
        reconnectTimer = null;
        logger.error('La sesión de WhatsApp fue cerrada desde el dispositivo. Se necesita volver a vincular mediante QR.');
      }
    }
  });

  socket.ev.on('group-participants.update', async (event) => {
    if (activeSocket !== socket) return;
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
        await notifyAdmin(socket, event.id, 'participant_update_error', '⚠️ Falló la actualización de un integrante (' + event.action + '): ' + String(error?.message ?? error).slice(0, 1200));
      }
    }
  });

  socket.ev.on('messaging-history.set', async ({ messages = [] } = {}) => {
    if (activeSocket !== socket) return;
    if (!config.groupJid || !recoverySince) return;

    try {
      const recovered = parseRecoverableMessages(messages, {
        groupJid: config.groupJid,
        since: recoverySince,
        now: new Date(),
        botJid: normalizeJid(socket.user?.id),
        ignoredBotJids: config.ignoredBotJids
      });
      let counted = 0;
      let duplicates = 0;

      for (const { rawMessage, parsed } of recovered) {
        try {
          const participantJid = normalizeJid(parsed.participantJid);
          const result = await recordCountableMessage(parsed, {
            displayName: rawMessage.pushName?.trim() || participantJid,
            phoneNumber: phoneFromJid(participantJid),
            isHistorical: true
          });
          if (result.counted) counted += 1;
          else duplicates += 1;
        } catch (error) {
          logger.error({ err: error, messageId: parsed.messageId }, 'No se pudo guardar un mensaje recuperado.');
          try {
            await recordBotError(config.groupJid, 'message_recovery', error, { messageId: parsed.messageId });
            await notifyAdmin(socket, config.groupJid, 'message_recovery_error', '⚠️ No se pudo guardar un mensaje recuperado: ' + String(error?.message ?? error).slice(0, 1000));
          } catch (notificationError) {
            logger.error({ err: notificationError }, 'Tampoco se pudo registrar o notificar el error de recuperación.');
          }
        }
      }

      logger.info({
        groupJid: config.groupJid,
        recoverySince: new Date(recoverySince).toISOString(),
        historyMessages: messages.length,
        eligibleMessages: recovered.length,
        counted,
        duplicates
      }, 'Lote de historial procesado para recuperación acotada.');
    } catch (error) {
      logger.error({ err: error }, 'Falló el procesamiento de un lote de historial recuperado.');
      try {
        await recordBotError(config.groupJid, 'message_recovery_batch', error);
      } catch (loggingError) {
        logger.error({ err: loggingError }, 'No se pudo guardar el error del lote de recuperación.');
      }
    }
  });

  socket.ev.on('messages.upsert', async ({ messages, type }) => {
    if (activeSocket !== socket) return;
    // notify contiene mensajes nuevos. append suele incluir mensajes sincronizados
    // y no se procesa para evitar contar historial antiguo al vincular por primera vez.
    if (type !== 'notify') return;

    for (const rawMessage of messages) {
      try {
        const commandResult = await handleGroupCommand(socket, rawMessage);
        if (commandResult) {
          if (commandResult === 'restart') await restartWhatsApp();
          continue;
        }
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
        const reporting = await Promise.allSettled([
          recordBotError(rawMessage?.key?.remoteJid, 'incoming_message', error, { messageId: rawMessage?.key?.id }),
          notifyAdmin(socket, rawMessage?.key?.remoteJid, 'incoming_message_error', '⚠️ No se pudo procesar un mensaje entrante: ' + String(error?.message ?? error).slice(0, 1200))
        ]);
        for (const result of reporting) {
          if (result.status === 'rejected') {
            logger.error({ err: result.reason, messageId: rawMessage?.key?.id }, 'No se pudo registrar o notificar el fallo del mensaje entrante.');
          }
        }
      }
    }
  });

  return socket;
}

export function startWhatsApp() {
  if (stopping) return Promise.resolve(null);
  if (startPromise) return startPromise;
  startPromise = createWhatsAppSocket().finally(() => {
    startPromise = null;
  });
  return startPromise;
}

export async function restartWhatsApp() {
  if (stopping) return null;

  const previousSocket = activeSocket;
  activeSocket = null;
  publicationScheduler?.setSocket(null);

  if (previousSocket) {
    try {
      await previousSocket.end(undefined);
    } catch (error) {
      logger.warn({ err: error }, 'No se pudo cerrar el socket anterior durante el reinicio controlado.');
    }
  }

  try {
    return await startWhatsApp();
  } catch (error) {
    logger.error({ err: error }, 'Falló el reinicio controlado; se programará una reconexión.');
    scheduleReconnect();
    throw error;
  }
}

export async function stopWhatsApp() {
  stopping = true;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }

  publicationScheduler?.stop();
  publicationScheduler = null;

  const socket = activeSocket;
  activeSocket = null;
  if (socket) {
    try {
      await socket.end(undefined);
    } catch (error) {
      logger.warn({ err: error }, 'No se pudo cerrar limpiamente el socket de WhatsApp.');
    }
  }

  if (startPromise) {
    try {
      await startPromise;
    } catch (error) {
      logger.warn({ err: error }, 'La inicialización de WhatsApp terminó con un error durante el apagado.');
    }
  }
}
