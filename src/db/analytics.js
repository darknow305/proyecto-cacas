import { query } from './index.js';

function dateKey(date) {
  return date.toISOString().slice(0, 10);
}

function mondayKey(dayKey) {
  const date = new Date(dayKey + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return dateKey(date);
}

function winnerFor(rows) {
  if (!rows.length) return [];
  const maxPoints = Math.max(...rows.map((row) => row.points));
  if (maxPoints === 0) return [];
  const leaders = rows.filter((row) => row.points === maxPoints);
  const earliest = Math.min(...leaders.map((row) => new Date(row.reachedAt).getTime()));
  return leaders
    .filter((row) => new Date(row.reachedAt).getTime() === earliest)
    .map((row) => ({ name: row.name, points: row.points }));
}

export async function getMessageHistory(groupJid, participantJid) {
  const result = await query(
    `SELECT sent_at AS "sentAt", message_kind AS kind
     FROM counted_messages
     WHERE group_jid = $1 AND participant_jid = $2
     ORDER BY sent_at ASC, id ASC`,
    [groupJid, participantJid]
  );
  return result.rows;
}

export async function getDailyRecord(groupJid, beforeDay = null) {
  const result = await query(
    `WITH daily AS (
       SELECT m.participant_jid, p.display_name AS name, m.local_date,
         COUNT(*)::int AS points, MAX(m.sent_at) AS reached_at
       FROM counted_messages m
       JOIN participants p
         ON p.group_jid = m.group_jid AND p.participant_jid = m.participant_jid
       WHERE m.group_jid = $1
         AND ($2::date IS NULL OR m.local_date < $2::date)
       GROUP BY m.participant_jid, p.display_name, m.local_date
     ), best AS (SELECT MAX(points) AS points FROM daily)
     SELECT daily.name, daily.local_date::text AS local_date, daily.points
     FROM daily, best
     WHERE daily.points = best.points
     ORDER BY daily.local_date ASC, daily.name COLLATE "C"`,
    [groupJid, beforeDay]
  );
  return result.rows;
}

export async function getLongestStreak(groupJid) {
  const result = await query(
    `SELECT m.participant_jid AS jid, p.display_name AS name, m.local_date::text AS day
     FROM counted_messages m
     JOIN participants p
       ON p.group_jid = m.group_jid AND p.participant_jid = m.participant_jid
     WHERE m.group_jid = $1
     GROUP BY m.participant_jid, p.display_name, m.local_date
     ORDER BY m.participant_jid, m.local_date`,
    [groupJid]
  );

  const byParticipant = new Map();
  for (const row of result.rows) {
    if (!byParticipant.has(row.jid)) byParticipant.set(row.jid, { name: row.name, days: [] });
    byParticipant.get(row.jid).days.push(String(row.day).slice(0, 10));
  }

  let best = 0;
  const winners = [];
  for (const participant of byParticipant.values()) {
    let current = 0;
    let start = null;
    let previous = null;
    let participantBest = 0;
    let bestStart = null;
    let bestEnd = null;

    for (const day of participant.days) {
      const date = new Date(day + 'T12:00:00Z');
      if (previous) {
        const expected = new Date(previous + 'T12:00:00Z');
        expected.setUTCDate(expected.getUTCDate() + 1);
        if (dateKey(expected) !== day) {
          current = 0;
          start = null;
        }
      }
      if (current === 0) start = day;
      current += 1;
      if (current > participantBest) {
        participantBest = current;
        bestStart = start;
        bestEnd = day;
      }
      previous = day;
    }

    if (participantBest > best) {
      best = participantBest;
      winners.length = 0;
      winners.push({ name: participant.name, days: participantBest, start: bestStart, end: bestEnd });
    } else if (participantBest === best && best > 0) {
      winners.push({ name: participant.name, days: participantBest, start: bestStart, end: bestEnd });
    }
  }
  return { days: best, winners };
}

export async function getGroupStatistics(groupJid, todayKey) {
  const result = await query(
    `SELECT
       COUNT(*)::int AS total_messages,
       COUNT(DISTINCT participant_jid)::int AS participants_with_points,
       (SELECT COUNT(*)::int FROM participants WHERE group_jid = $1) AS registered_participants,
       (SELECT COUNT(*)::int FROM participants WHERE group_jid = $1 AND left_at IS NULL) AS current_participants,
       MIN(local_date)::text AS first_day,
       COUNT(DISTINCT local_date)::int AS active_days
     FROM counted_messages WHERE group_jid = $1`,
    [groupJid]
  );
  const mostActive = await query(
    `SELECT local_date::text AS day, COUNT(*)::int AS points
     FROM counted_messages WHERE group_jid = $1
     GROUP BY local_date ORDER BY points DESC, local_date ASC LIMIT 1`,
    [groupJid]
  );
  const dailyRecord = await getDailyRecord(groupJid, todayKey);
  const stats = result.rows[0];
  const calendarDays = stats.first_day
    ? Math.max(1, Math.floor((Date.parse(todayKey + 'T00:00:00Z') - Date.parse(stats.first_day + 'T00:00:00Z')) / 86400000) + 1)
    : 0;
  return {
    totalMessages: stats.total_messages,
    participantsWithPoints: stats.participants_with_points,
    registeredParticipants: stats.registered_participants,
    currentParticipants: stats.current_participants,
    firstDay: stats.first_day,
    activeDays: stats.active_days,
    averagePerDay: calendarDays ? Number((stats.total_messages / calendarDays).toFixed(2)) : 0,
    mostActiveDay: mostActive.rows[0] ?? null,
    dailyRecord: dailyRecord[0]?.points ?? 0
  };
}

export async function getWinnerHistory(groupJid, todayKey) {
  const result = await query(
    `SELECT m.participant_jid AS jid, p.display_name AS name,
       m.local_date::text AS day, COUNT(*)::int AS points, MAX(m.sent_at) AS "reachedAt"
     FROM counted_messages m
     JOIN participants p
       ON p.group_jid = m.group_jid AND p.participant_jid = m.participant_jid
     WHERE m.group_jid = $1
     GROUP BY m.participant_jid, p.display_name, m.local_date
     ORDER BY m.local_date ASC, m.participant_jid`,
    [groupJid]
  );

  const types = {
    daily: new Map(),
    weekly: new Map(),
    monthly: new Map(),
    yearly: new Map()
  };
  for (const row of result.rows) {
    const day = String(row.day).slice(0, 10);
    const keys = {
      daily: day,
      weekly: mondayKey(day),
      monthly: day.slice(0, 7),
      yearly: day.slice(0, 4)
    };
    for (const [type, key] of Object.entries(keys)) {
      let periodEnd = key;
      if (type === 'weekly') {
        const end = new Date(key + 'T12:00:00Z');
        end.setUTCDate(end.getUTCDate() + 6);
        periodEnd = dateKey(end);
      } else if (type === 'monthly') {
        const [year, month] = key.split('-').map(Number);
        periodEnd = dateKey(new Date(Date.UTC(year, month, 0, 12)));
      } else if (type === 'yearly') {
        periodEnd = key + '-12-31';
      }
      if (periodEnd >= todayKey) continue;
      const period = types[type].get(key) ?? new Map();
      const participant = period.get(row.jid) ?? {
        name: row.name, points: 0, reachedAt: row.reachedAt
      };
      participant.points += row.points;
      if (new Date(row.reachedAt) > new Date(participant.reachedAt)) {
        participant.reachedAt = row.reachedAt;
      }
      period.set(row.jid, participant);
      types[type].set(key, period);
    }
  }

  const output = [];
  for (const [type, periods] of Object.entries(types)) {
    for (const [period, rows] of periods) {
      const winners = winnerFor([...rows.values()]);
      if (winners.length) output.push({ type, period, points: winners[0].points, winners });
    }
  }
  const order = { daily: 0, weekly: 1, monthly: 2, yearly: 3 };
  return output.sort((a, b) => a.period.localeCompare(b.period) || order[a.type] - order[b.type]);
}
