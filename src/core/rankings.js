/**
 * Ordena por puntos descendentes. En empate gana quien alcanzó la puntuación
 * primero: firstAt debe representar el instante del mensaje que completó
 * el total actual de puntos de cada participante.
 */
export function sortRanking(rows) {
  return [...rows].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (a.firstAt == null && b.firstAt == null) return String(a.name).localeCompare(String(b.name));
    if (a.firstAt == null) return 1;
    if (b.firstAt == null) return -1;
    return new Date(a.firstAt) - new Date(b.firstAt);
  });
}

export function buildRanking(participants, messages) {
  const totals = new Map();

  for (const participant of participants) {
    totals.set(participant.jid, {
      jid: participant.jid,
      name: participant.name,
      points: 0,
      firstAt: null
    });
  }

  for (const message of messages) {
    const row = totals.get(message.participantJid);
    if (!row) continue;
    row.points += 1;
    if (row.firstAt === null) row.firstAt = message.sentAt;
  }

  return sortRanking([...totals.values()]);
}

export function getPodium(ranking) {
  return ranking.slice(0, 3).map((row, index) => ({ ...row, position: index + 1 }));
}

export function getWinners(ranking) {
  if (!ranking.length || ranking[0].points === 0) return [];
  const highest = ranking[0].points;
  return ranking.filter((row) => row.points === highest);
}
