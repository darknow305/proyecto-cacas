import { query, withTransaction } from './index.js';

/**
 * Registra un mensaje válido de forma idempotente.
 * La restricción UNIQUE(group_jid, whatsapp_message_id) evita duplicados
 * cuando WhatsApp reentrega eventos después de una reconexión.
 *
 * El alta mínima del participante precede al mensaje por la clave foránea.
 * Los datos visibles del participante solo se actualizan si el mensaje fue
 * insertado, evitando que una reentrega antigua sobrescriba un nombre reciente.
 * Todo ocurre en una única transacción.
 */
export async function recordCountableMessage(message, participant) {
  return withTransaction(async (client) => {
    await client.query(
      `INSERT INTO groups (jid, subject, last_seen_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (jid) DO UPDATE
       SET subject = COALESCE(EXCLUDED.subject, groups.subject),
           last_seen_at = NOW()`,
      [message.groupJid, message.groupSubject ?? null]
    );

    await client.query(
      `INSERT INTO participants
         (group_jid, participant_jid, phone_number, display_name, last_seen_at, left_at)
       VALUES ($1, $2, $3, $4, NOW(), CASE WHEN $5::boolean THEN NOW() ELSE NULL END)
       ON CONFLICT (group_jid, participant_jid) DO NOTHING`,
      [message.groupJid, message.participantJid, participant.phoneNumber ?? null, participant.displayName, participant.isHistorical === true]
    );

    const inserted = await client.query(
      `INSERT INTO counted_messages
         (group_jid, participant_jid, whatsapp_message_id, sent_at, local_date, message_kind)
       VALUES ($1, $2, $3, $4, ($4::timestamptz AT TIME ZONE 'America/Montevideo')::date, $5)
       ON CONFLICT (group_jid, whatsapp_message_id) DO NOTHING
       RETURNING id`,
      [message.groupJid, message.participantJid, message.messageId, message.sentAt, message.kind]
    );

    if (inserted.rowCount === 1) {
      await client.query(
        `UPDATE participants
         SET phone_number = COALESCE($3, phone_number),
             display_name = CASE WHEN $5::boolean THEN display_name ELSE $4 END,
             last_seen_at = NOW()
         WHERE group_jid = $1 AND participant_jid = $2`,
        [message.groupJid, message.participantJid, participant.phoneNumber ?? null, participant.displayName, participant.isHistorical === true]
      );
    }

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
