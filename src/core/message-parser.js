const POOP_EMOJI = /💩/u;
const WELCOME_MESSAGES = new Set([
  '¡Bienvenido al grupo de mierda! 💩'
]);

function unwrapMessage(message) {
  let current = message;
  while (current?.ephemeralMessage?.message || current?.viewOnceMessage?.message ||
         current?.viewOnceMessageV2?.message) {
    current = current.ephemeralMessage?.message
      ?? current.viewOnceMessage?.message
      ?? current.viewOnceMessageV2?.message;
  }
  return current ?? {};
}

function normalizeJid(jid) {
  return jid?.replace(/:\d+@/, '@') ?? null;
}

/**
 * Extrae únicamente texto de tipos permitidos.
 * No cuenta documentos, audios, stickers, reacciones ni mensajes reenviados.
 */
export function parseCountableMessage(rawMessage, { botJid, ignoredBotJids = [] } = {}) {
  if (!rawMessage?.key || rawMessage.key.fromMe) return null;
  if (rawMessage.key.remoteJid?.endsWith('@g.us') !== true) return null;

  const senderJid = normalizeJid(rawMessage.key.participant);
  if (!senderJid || (botJid && senderJid === normalizeJid(botJid))) return null;
  if (ignoredBotJids.map(normalizeJid).includes(senderJid)) return null;
  if (!rawMessage.key.id) return null;

  const message = unwrapMessage(rawMessage.message);
  const contextInfo =
    message.extendedTextMessage?.contextInfo ??
    message.imageMessage?.contextInfo ??
    message.videoMessage?.contextInfo ??
    {};

  if (contextInfo.isForwarded === true || Number(contextInfo.forwardingScore ?? 0) > 0) {
    return null;
  }

  let text = null;
  let kind = null;

  if (typeof message.conversation === 'string') {
    text = message.conversation;
    kind = 'text';
  } else if (typeof message.extendedTextMessage?.text === 'string') {
    text = message.extendedTextMessage.text;
    kind = 'text';
  } else if (typeof message.imageMessage?.caption === 'string') {
    text = message.imageMessage.caption;
    kind = 'image_caption';
  } else if (typeof message.videoMessage?.caption === 'string') {
    text = message.videoMessage.caption;
    kind = 'video_caption';
  }

  if (!text || !POOP_EMOJI.test(text) || WELCOME_MESSAGES.has(text.trim())) {
    return null;
  }

  const timestamp = Number(rawMessage.messageTimestamp);
  if (!Number.isFinite(timestamp) || timestamp <= 0) return null;

  return {
    groupJid: rawMessage.key.remoteJid,
    participantJid: senderJid,
    messageId: rawMessage.key.id,
    sentAt: new Date(timestamp * 1000),
    kind,
    text
  };
}
