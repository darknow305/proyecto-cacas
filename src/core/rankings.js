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
      phoneNumber: participant.phoneNumber ?? null,
      points: 0,
      reachedAt: null
    });
  }

  for (const message of messages) {
    const row = totals.get(message.participantJid);
    if (!row) continue;
    row.points += 1;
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

/**
 * El desempate temporal forma parte de la definición de ganador.
 * Solo se consideran empatados quienes tengan el mismo puntaje y timestamp
 * de alcance del puntaje final.
 */
export function getWinners(ranking) {
  if (!ranking.length || ranking[0].points === 0) return [];
  const first = ranking[0];
  return ranking.filter((row) =>
    row.points === first.points &&
    row.reachedAt != null &&
    new Date(row.reachedAt).getTime() === new Date(first.reachedAt).getTime()
  );
}
