import { query } from './index.js';

export async function claimPublication(groupJid, type, periodKey, payload) {
  const result = await query(
    `INSERT INTO ranking_publications
       (group_jid, ranking_type, period_key, payload, status, attempts, locked_at, message_index)
     VALUES ($1, $2, $3, $4::jsonb, 'sending', 1, NOW(), 0)
     ON CONFLICT (group_jid, ranking_type, period_key) DO UPDATE
       SET status = 'sending',
           attempts = ranking_publications.attempts + 1,
           locked_at = NOW(),
           last_error = NULL
     WHERE (ranking_publications.status = 'failed'
              AND ranking_publications.attempts < 5
              AND (ranking_publications.locked_at IS NULL
                   OR ranking_publications.locked_at < NOW() - INTERVAL '30 seconds'))
        OR (ranking_publications.status = 'sending'
            AND ranking_publications.attempts < 5
            AND ranking_publications.locked_at < NOW() - INTERVAL '2 minutes')
     RETURNING id, payload, message_index AS "messageIndex"`,
    [groupJid, type, periodKey, JSON.stringify(payload)]
  );
  return result.rows[0] ?? null;
}

export async function claimRetryablePublications(groupJid, limit = 5) {
  const result = await query(
    `WITH candidates AS (
       SELECT id
       FROM ranking_publications
       WHERE group_jid = $1
         AND ((status = 'failed'
               AND attempts < 5
               AND (locked_at IS NULL OR locked_at < NOW() - INTERVAL '30 seconds'))
           OR (status = 'sending'
               AND attempts < 5
               AND locked_at < NOW() - INTERVAL '2 minutes'))
       ORDER BY id
       LIMIT $2
       FOR UPDATE SKIP LOCKED
     )
     UPDATE ranking_publications AS publication
     SET status = 'sending',
         attempts = publication.attempts + 1,
         locked_at = NOW(),
         last_error = NULL
     FROM candidates
     WHERE publication.id = candidates.id
     RETURNING publication.id, publication.ranking_type AS type,
       publication.period_key AS "periodKey",
       publication.payload,
       publication.message_index AS "messageIndex"`,
    [groupJid, limit]
  );
  return result.rows;
}

export async function advancePublication(id, messageIndex) {
  await query(
    `UPDATE ranking_publications
     SET message_index = $2, locked_at = NOW()
     WHERE id = $1 AND status = 'sending'`,
    [id, messageIndex]
  );
}

export async function markPublicationSent(id) {
  await query(
    `UPDATE ranking_publications
     SET status = 'sent', published_at = NOW(), locked_at = NULL, last_error = NULL
     WHERE id = $1 AND status = 'sending'`,
    [id]
  );
}

export async function markPublicationFailed(id, error) {
  await query(
    `UPDATE ranking_publications
     SET status = 'failed', locked_at = NOW(), last_error = $2
     WHERE id = $1 AND status = 'sending'`,
    [id, String(error?.message ?? error).slice(0, 4000)]
  );
}
