import { query, withTransaction } from './index.js';

export async function recordBotError(groupJid, operation, error, details = {}) {
  try {
    await query(
      `INSERT INTO bot_errors (group_jid, operation, message, details)
       VALUES ($1, $2, $3, $4::jsonb)`,
      [groupJid ?? null, operation, String(error?.message ?? error).slice(0, 4000), JSON.stringify(details)]
    );
  } catch (storageError) {
    console.error('No se pudo guardar el error en PostgreSQL:', storageError);
  }
}

export async function getRecentBotErrors(groupJid, limit = 20) {
  const result = await query(
    `SELECT operation, message, created_at AS "createdAt", resolved_at AS "resolvedAt"
     FROM bot_errors
     WHERE group_jid = $1
     ORDER BY created_at DESC, id DESC
     LIMIT $2`,
    [groupJid, Math.min(Math.max(Number(limit) || 20, 1), 50)]
  );
  return result.rows;
}

export async function clearBotErrors(groupJid, actorJid) {
  return withTransaction(async (client) => {
    const deleted = await client.query(
      'DELETE FROM bot_errors WHERE group_jid = $1 RETURNING id',
      [groupJid]
    );
    await client.query(
      `INSERT INTO admin_events (group_jid, actor_jid, event_type, details)
       VALUES ($1, $2, 'clear_errors', $3::jsonb)`,
      [groupJid, actorJid, JSON.stringify({ deletedCount: deleted.rowCount })]
    );
    return deleted.rowCount;
  });
}

export async function getLastPublication(groupJid) {
  const result = await query(
    `SELECT ranking_type AS type, period_key AS "periodKey", status,
       published_at AS "publishedAt", last_error AS "lastError"
     FROM ranking_publications
     WHERE group_jid = $1
     ORDER BY id DESC
     LIMIT 1`,
    [groupJid]
  );
  return result.rows[0] ?? null;
}

export async function recordAdminEvent(groupJid, actorJid, eventType, details = {}) {
  await query(
    `INSERT INTO admin_events (group_jid, actor_jid, event_type, details)
     VALUES ($1, $2, $3, $4::jsonb)`,
    [groupJid, actorJid, eventType, JSON.stringify(details)]
  );
}

export async function enqueueAdminNotification(adminJid, groupJid, eventType, message) {
  if (!adminJid) return null;
  const result = await query(
    `INSERT INTO admin_notifications (admin_jid, group_jid, event_type, message)
     VALUES ($1, $2, $3, $4)
     RETURNING id`,
    [adminJid, groupJid ?? null, eventType, String(message).slice(0, 4000)]
  );
  return result.rows[0].id;
}

export async function getPendingAdminNotifications(adminJid, limit = 10) {
  const result = await query(
    `SELECT id, message FROM admin_notifications
     WHERE admin_jid = $1 AND status = 'pending'
       AND attempts < 5
       AND (last_attempt_at IS NULL OR last_attempt_at < NOW() - INTERVAL '30 seconds')
     ORDER BY id ASC LIMIT $2`,
    [adminJid, Math.min(Math.max(Number(limit) || 10, 1), 50)]
  );
  return result.rows;
}

export async function markAdminNotificationSent(id) {
  await query(
    `UPDATE admin_notifications
     SET status = 'sent', sent_at = NOW(), last_attempt_at = NOW(), last_error = NULL
     WHERE id = $1 AND status = 'pending'`,
    [id]
  );
}

export async function markAdminNotificationFailed(id, error) {
  await query(
    `UPDATE admin_notifications
     SET attempts = attempts + 1, last_attempt_at = NOW(), last_error = $2
     WHERE id = $1 AND status = 'pending'`,
    [id, String(error?.message ?? error).slice(0, 2000)]
  );
}
