import { query, withTransaction } from './index.js';

export async function syncGroupMembers(groupJid, subject, members) {
  return withTransaction(async (client) => {
    await client.query(
      `INSERT INTO groups (jid, subject, last_seen_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (jid) DO UPDATE
       SET subject = EXCLUDED.subject, last_seen_at = NOW()`,
      [groupJid, subject ?? null]
    );

    const normalizedMembers = members
      .map((member) => ({ ...member, id: member.id?.replace(/:[0-9]+@/, '@') }))
      .filter((member) => member.id);

    if (normalizedMembers.length) {
      const currentJids = normalizedMembers.map((member) => member.id);
      await client.query(
        `UPDATE participants
         SET left_at = NOW(), last_seen_at = NOW()
         WHERE group_jid = $1 AND left_at IS NULL
           AND NOT (participant_jid = ANY($2::text[]))`,
        [groupJid, currentJids]
      );
    }

    for (const member of normalizedMembers) {
      const jid = member.id;
      const displayName = member.name || member.notify || jid;
      const phoneNumber = jid.endsWith('@s.whatsapp.net')
        ? jid.split('@')[0].split(':')[0]
        : null;

      await client.query(
        `INSERT INTO participants
           (group_jid, participant_jid, phone_number, display_name, last_seen_at)
         VALUES ($1, $2, $3, $4, NOW())
         ON CONFLICT (group_jid, participant_jid) DO UPDATE
         SET phone_number = COALESCE(EXCLUDED.phone_number, participants.phone_number),
             display_name = EXCLUDED.display_name,
             last_seen_at = NOW(),
             left_at = NULL`,
        [groupJid, jid, phoneNumber, displayName]
      );
    }
  });
}

export async function markParticipantLeft(groupJid, participantJid) {
  await query(
    `UPDATE participants SET left_at = NOW(), last_seen_at = NOW()
     WHERE group_jid = $1 AND participant_jid = $2`,
    [groupJid, participantJid]
  );
}

export async function registerJoinedParticipant(groupJid, participantJid, displayName) {
  return withTransaction(async (client) => {
    const existing = await client.query(
      `SELECT left_at FROM participants
       WHERE group_jid = $1 AND participant_jid = $2
       FOR UPDATE`,
      [groupJid, participantJid]
    );
    const known = existing.rowCount > 0;
    const wasAway = known && existing.rows[0].left_at !== null;

    const phoneNumber = participantJid.endsWith('@s.whatsapp.net')
      ? participantJid.split('@')[0].split(':')[0]
      : null;

    await client.query(
      `INSERT INTO participants
         (group_jid, participant_jid, phone_number, display_name, last_seen_at, left_at)
       VALUES ($1, $2, $3, $4, NOW(), NULL)
       ON CONFLICT (group_jid, participant_jid) DO UPDATE
       SET phone_number = COALESCE(EXCLUDED.phone_number, participants.phone_number),
           display_name = EXCLUDED.display_name,
           last_seen_at = NOW(),
           left_at = NULL`,
      [groupJid, participantJid, phoneNumber, displayName || participantJid]
    );

    return { known, wasAway };
  });
}
