import { query } from './index.js';
import { buildRanking } from '../core/rankings.js';

const TZ = 'America/Montevideo';

function dateKey(value) {
  if (typeof value === 'string') return value;
  return new Date(value).toISOString().slice(0, 10);
}

function periodBounds(type, value = new Date()) {
  if (type === 'global') return { start: null, end: value ? dateKey(value) : null };
  if (type === 'daily') {
    const day = dateKey(value);
    return { start: day, end: day };
  }
  if (type === 'weekly') {
    const day = new Date(`${dateKey(value)}T12:00:00Z`);
    const weekday = day.getUTCDay();
    day.setUTCDate(day.getUTCDate() - ((weekday + 6) % 7));
    const start = day.toISOString().slice(0, 10);
    day.setUTCDate(day.getUTCDate() + 6);
    return { start, end: day.toISOString().slice(0, 10) };
  }
  if (type === 'monthly') {
    const day = new Date(`${dateKey(value)}T12:00:00Z`);
    const start = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), 1));
    const end = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 1, 0));
    return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
  }
  if (type === 'yearly') {
    const year = new Date(`${dateKey(value)}T12:00:00Z`).getUTCFullYear();
    return { start: `${year}-01-01`, end: `${year}-12-31` };
  }
  throw new Error(`Tipo de ranking desconocido: ${type}`);
}

export async function getRanking(groupJid, type, value = new Date()) {
  const participantsResult = await query(
    `SELECT participant_jid AS jid, display_name AS name
     FROM participants WHERE group_jid = $1
     ORDER BY display_name COLLATE "C", participant_jid`,
    [groupJid]
  );
  const bounds = periodBounds(type, value);
  let messagesResult;
  if (type === 'global') {
    const end = bounds.end ?? '9999-12-31';
    messagesResult = await query(
      `SELECT participant_jid AS "participantJid", sent_at AS "sentAt"
       FROM counted_messages
       WHERE group_jid = $1
         AND sent_at < (($2::date + INTERVAL '1 day')::timestamp AT TIME ZONE $3)
       ORDER BY sent_at ASC, id ASC`,
      [groupJid, end, TZ]
    );
  } else {
    messagesResult = await query(
      `SELECT participant_jid AS "participantJid", sent_at AS "sentAt"
       FROM counted_messages
       WHERE group_jid = $1 AND local_date BETWEEN $2::date AND $3::date
       ORDER BY sent_at ASC, id ASC`,
      [groupJid, bounds.start, bounds.end]
    );
  }
  return buildRanking(participantsResult.rows, messagesResult.rows);
}

export async function getParticipantSummary(groupJid, participantJid, now = new Date()) {
  const [today, global, total] = await Promise.all([
    getRanking(groupJid, 'daily', now),
    getRanking(groupJid, 'global', now),
    query(
      'SELECT COUNT(*)::int AS total FROM counted_messages WHERE group_jid = $1 AND participant_jid = $2',
      [groupJid, participantJid]
    )
  ]);
  return {
    daily: today.find((row) => row.jid === participantJid) ?? null,
    global: global.find((row) => row.jid === participantJid) ?? null,
    totalMessages: total.rows[0].total
  };
}

export async function getGroupOverview(groupJid) {
  const result = await query(
    `SELECT
       (SELECT COUNT(*)::int FROM counted_messages WHERE group_jid = $1) AS counted_messages,
       (SELECT COUNT(*)::int FROM participants WHERE group_jid = $1) AS registered_participants,
       (SELECT COUNT(*)::int FROM participants WHERE group_jid = $1 AND left_at IS NULL) AS current_participants,
       (SELECT MIN(sent_at) FROM counted_messages WHERE group_jid = $1) AS first_message_at,
       (SELECT MAX(sent_at) FROM counted_messages WHERE group_jid = $1) AS last_message_at,
       (SELECT subject FROM groups WHERE jid = $1) AS group_subject`,
    [groupJid]
  );
  return result.rows[0];
}

export async function getParticipants(groupJid) {
  const result = await query(
    `SELECT p.participant_jid AS jid, p.display_name AS name,
       p.left_at IS NULL AS is_current,
       COUNT(m.id)::int AS points
     FROM participants p
     LEFT JOIN counted_messages m
       ON m.group_jid = p.group_jid AND m.participant_jid = p.participant_jid
     WHERE p.group_jid = $1
     GROUP BY p.id
     ORDER BY points DESC, p.display_name COLLATE "C"`,
    [groupJid]
  );
  return result.rows;
}

export async function getGroupSettings(groupJid) {
  const result = await query(
    `SELECT silence_automatic AS "silenceAutomatic",
       silence_rankings AS "silenceRankings"
     FROM group_settings WHERE group_jid = $1`,
    [groupJid]
  );
  return result.rows[0] ?? { silenceAutomatic: false, silenceRankings: false };
}
