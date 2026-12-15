import { config } from '../config.js';
import { getDuePublications } from '../core/publication-schedule.js';
import { buildPublicationPayload } from '../core/publication-messages.js';
import { getRanking, getGroupSettings } from '../db/queries.js';
import { recordBotError } from '../db/diagnostics.js';
import { notifyAdmin } from './admin-notifier.js';
import {
  claimPublication,
  claimRetryablePublications,
  advancePublication,
  markPublicationSent,
  markPublicationFailed
} from '../db/publications.js';

const POLL_INTERVAL_MS = 5_000;
let activeSocket = null;
let timer = null;
let running = false;

async function deliverClaim(socket, groupJid, publication) {
  try {
    const messages = publication.payload?.messages;
    if (!Array.isArray(messages)) throw new Error('La publicación guardada no contiene una lista válida de mensajes.');
    let index = Number(publication.messageIndex ?? 0);
    while (index < messages.length) {
      const storedMessage = messages[index];
      if (activeSocket !== socket) throw new Error('La conexión de WhatsApp cambió durante la publicación.');
      const settings = await getGroupSettings(groupJid);
      if (activeSocket !== socket) throw new Error('La conexión de WhatsApp cambió durante la publicación.');
      index += 1;
      if (storedMessage?.category === 'congratulation' && settings.silenceAutomatic) {
        await advancePublication(publication.id, index);
        continue;
      }
      const { category: _category, ...message } = storedMessage;
      await socket.sendMessage(groupJid, message);
      await advancePublication(publication.id, index);
    }
    await markPublicationSent(publication.id);
  } catch (error) {
    try {
      await markPublicationFailed(publication.id, error);
    } catch (databaseError) {
      console.error('No se pudo marcar como fallida la publicación:', databaseError);
    }
    console.error('Falló la publicación automática:', error);
    await recordBotError(groupJid, 'ranking_publication', error, { publicationId: publication.id });
    await notifyAdmin(socket, groupJid, 'ranking_publication_error', '⚠️ Falló una publicación automática de rankings (ID ' + publication.id + '): ' + String(error?.message ?? error).slice(0, 1200));
  }
}

async function retryFailed(socket, groupJid) {
  const retryable = await claimRetryablePublications(groupJid, 5);
  for (const publication of retryable) {
    if (activeSocket !== socket) break;
    await deliverClaim(socket, groupJid, publication);
  }
}

async function publishDue(socket, groupJid, due) {
  const settings = await getGroupSettings(groupJid);
  if (settings.silenceRankings) return;

  for (const item of due) {
    if (activeSocket !== socket) return;
    const ranking = await getRanking(groupJid, item.type, item.value);
    if (activeSocket !== socket) return;
    const payload = buildPublicationPayload(item.type, item.periodKey, item.value, ranking);
    const publication = await claimPublication(groupJid, item.type, item.periodKey, payload);
    if (publication) await deliverClaim(socket, groupJid, publication);
  }
}

async function tick() {
  if (running || !activeSocket || !activeSocket.user?.id || !config.groupJid) return;
  running = true;
  const socket = activeSocket;
  try {
    const groupJid = config.groupJid;
    const settings = await getGroupSettings(groupJid);
    if (activeSocket !== socket) return;
    if (!settings.silenceRankings) {
      // Primero reanuda publicaciones interrumpidas; luego evalúa los cierres de hoy.
      await retryFailed(socket, groupJid);
      if (activeSocket !== socket) return;
      const due = getDuePublications(new Date());
      if (due.length) await publishDue(socket, groupJid, due);
    }
  } catch (error) {
    console.error('Error en el programador de rankings:', error);
    await recordBotError(config.groupJid, 'publication_scheduler', error);
    await notifyAdmin(activeSocket, config.groupJid, 'publication_scheduler_error', '⚠️ Error en el programador de rankings: ' + String(error?.message ?? error).slice(0, 1200));
  } finally {
    running = false;
  }
}

export function startPublicationScheduler(groupJid = config.groupJid) {
  if (!groupJid) {
    console.warn('Programador de rankings inactivo: falta WHATSAPP_GROUP_JID.');
    return { setSocket() {}, stop() {} };
  }
  if (timer) {
    return {
      setSocket(socket) { activeSocket = socket; },
      stop() { clearInterval(timer); timer = null; activeSocket = null; }
    };
  }
  timer = setInterval(() => {
    void tick();
  }, POLL_INTERVAL_MS);
  timer.unref?.();
  void tick();
  return {
    setSocket(socket) { activeSocket = socket; },
    stop() {
      clearInterval(timer);
      timer = null;
      activeSocket = null;
    }
  };
}
