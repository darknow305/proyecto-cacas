/**
 * Ordena por puntos descendentes. En empate gana quien alcanzó primero
 * su puntuación final: el instante de su último mensaje válido del período.
 */
export function sortRanking(rows) {
  return [...rows].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (a.reachedAt == null && b.reachedAt == null) return String(a.name).localeCompare(String(b.name));
    if (a.reachedAt == null) return 1;
    if (b.reachedAt == null) return -1;
    return new Date(a.reachedAt) - new Date(b.reachedAt);
  });
}

export function buildRanking(participants, messages) {
  const totals = new Map();

  for (const participant of participants) {
    totals.set(participant.jid, {
      jid: participant.jid,
      name: participant.name,
      points: 0,
      reachedAt: null
    });
  }

  for (const message of messages) {
    const row = totals.get(message.participantJid);
    if (!row) continue;
    row.points += 1;

    // Los eventos pueden llegar desordenados tras una reconexión. El instante
    // de haber alcanzado el total final es el timestamp máximo del período.
    const sentAt = new Date(message.sentAt);
    if (row.reachedAt === null || sentAt > new Date(row.reachedAt)) {
      row.reachedAt = message.sentAt;
    }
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
