import { parseCountableMessage } from './message-parser.js';

const CLOCK_SKEW_TOLERANCE_MS = 60_000;
const FUTURE_TIMESTAMP_TOLERANCE_MS = 5 * 60_000;

export function parseRecoverableMessages(messages, {
  groupJid,
  since,
  now = new Date(),
  botJid,
  ignoredBotJids = []
}) {
  if (!groupJid || !since) return [];
  const lowerBound = new Date(since).getTime() - CLOCK_SKEW_TOLERANCE_MS;
  const upperBound = new Date(now).getTime() + FUTURE_TIMESTAMP_TOLERANCE_MS;
  if (!Number.isFinite(lowerBound) || !Number.isFinite(upperBound)) return [];

  const recovered = [];
  for (const rawMessage of messages ?? []) {
    if (rawMessage?.key?.remoteJid !== groupJid) continue;
    const parsed = parseCountableMessage(rawMessage, { botJid, ignoredBotJids });
    if (!parsed) continue;
    const sentAt = parsed.sentAt.getTime();
    if (sentAt < lowerBound || sentAt > upperBound) continue;
    recovered.push({ rawMessage, parsed });
  }
  return recovered;
}
