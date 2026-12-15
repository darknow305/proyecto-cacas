import { query, withTransaction } from './index.js';

/**
 * Registra un mensaje válido de forma idempotente.
 * La restricción UNIQUE(group_jid, whatsapp_message_id) evita duplicados
 * cuando WhatsApp reentrega eventos después de una reconexión.
 */
export async function recordCountableMessage(message, participant) {
  return withTransaction(async (client) => {
    await client.query(
      `INSERT INTO groups (jid, subject, last_seen_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (jid) DO UPDATE
       SET subject = COALESCE(EXCLUDED.subject, groups.subject),
           last_seen_at = NOW()`,
      [message.groupJid, participant.groupName ?? null]
    );

    await client.query(
      `INSERT INTO participants
         (group_jid, participant_jid, phone_number, display_name, last_seen_at)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (group_jid, participant_jid) DO UPDATE
       SET phone_number = COALESCE(EXCLUDED.phone_number, participants.phone_number),
           display_name = EXCLUDED.display_name,
           last_seen_at = NOW(),
           left_at = NULL`,
      [message.groupJid, message.participantJid, participant.phoneNumber ?? null, participant.displayName]
    );

    const inserted = await client.query(
      `INSERT INTO counted_messages
         (group_jid, participant_jid, whatsapp_message_id, sent_at, local_date, message_kind)
       VALUES ($1, $2, $3, $4, ($4::timestamptz AT TIME ZONE 'America/Montevideo')::date, $5)
       ON CONFLICT (group_jid, whatsapp_message_id) DO NOTHING
       RETURNING id`,
      [message.groupJid, message.participantJid, message.messageId, message.sentAt, message.kind]
    );

    return { counted: inserted.rowCount === 1, id: inserted.rows[0]?.id ?? null };
  });
}

export async function getGroupMessageCount(groupJid) {
  const result = await query(
    'SELECT COUNT(*)::int AS total FROM counted_messages WHERE group_jid = $1',
    [groupJid]
  );
  return result.rows[0].total;
}
