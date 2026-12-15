import { query } from './index.js';

export async function createFeedback(groupJid, participantJid, feedbackType, message) {
  if (!['suggestion', 'report'].includes(feedbackType)) {
    throw new TypeError('Tipo de comentario no válido.');
  }
  const result = await query(
    `INSERT INTO user_feedback
       (group_jid, participant_jid, display_name, feedback_type, message)
     VALUES (
       $1, $2,
       COALESCE((SELECT display_name FROM participants
                 WHERE group_jid = $1 AND participant_jid = $2), $2),
       $3, $4
     )
     RETURNING id, display_name AS "displayName", created_at AS "createdAt"`,
    [groupJid, participantJid, feedbackType, message.trim().slice(0, 3000)]
  );
  return result.rows[0];
}

export async function markFeedbackNotified(id) {
  await query(
    'UPDATE user_feedback SET admin_notified_at = NOW(), notification_error = NULL WHERE id = $1',
    [id]
  );
}

export async function markFeedbackNotificationFailed(id, error) {
  await query(
    'UPDATE user_feedback SET notification_error = $2 WHERE id = $1',
    [id, String(error?.message ?? error).slice(0, 2000)]
  );
}
