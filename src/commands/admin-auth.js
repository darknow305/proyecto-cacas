export function normalizeJid(jid) {
  return jid?.replace(/:\\d+@/, '@') ?? null;
}

export function isMainAdmin(senderJid, adminJid) {
  const sender = normalizeJid(senderJid);
  const admin = normalizeJid(adminJid);
  return Boolean(sender && admin && sender === admin);
}
