import { query } from './index.js';

export async function getExportMessages(groupJid) {
  const result = await query(
    `SELECT m.sent_at AS "sentAt", p.display_name AS name,
       m.message_kind AS kind, m.whatsapp_message_id AS "messageId"
     FROM counted_messages m
     JOIN participants p
       ON p.group_jid = m.group_jid AND p.participant_jid = m.participant_jid
     WHERE m.group_jid = $1
     ORDER BY m.sent_at ASC, m.id ASC`,
    [groupJid]
  );
  return result.rows;
}

export async function getExportPublications(groupJid) {
  const result = await query(
    `SELECT ranking_type AS type, period_key AS "periodKey", status,
       published_at AS "publishedAt", payload
     FROM ranking_publications
     WHERE group_jid = $1
     ORDER BY id ASC`,
    [groupJid]
  );
  return result.rows;
}
