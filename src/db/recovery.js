import { query } from './index.js';

export async function getLastWhatsAppConnection(groupJid) {
  if (!groupJid) return null;
  const result = await query(
    'SELECT last_connected_at FROM whatsapp_recovery_state WHERE group_jid = $1',
    [groupJid]
  );
  return result.rows[0]?.last_connected_at ?? null;
}

export async function markWhatsAppConnected(groupJid, connectedAt = new Date()) {
  if (!groupJid) return;
  await query(
    `INSERT INTO groups (jid) VALUES ($1) ON CONFLICT (jid) DO NOTHING`,
    [groupJid]
  );
  await query(
    `INSERT INTO whatsapp_recovery_state (group_jid, last_connected_at)
     VALUES ($1, $2)
     ON CONFLICT (group_jid) DO UPDATE
       SET last_connected_at = EXCLUDED.last_connected_at`,
    [groupJid, connectedAt]
  );
}
