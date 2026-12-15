const TYPE_LABELS = {
  daily: 'Diario',
  weekly: 'Semanal',
  monthly: 'Mensual',
  yearly: 'Anual'
};

export function formatUruguayTimestamp(value) {
  return new Intl.DateTimeFormat('es-UY', {
    timeZone: 'America/Montevideo',
    dateStyle: 'short',
    timeStyle: 'medium',
    hour12: false
  }).format(new Date(value));
}

export function chunkTextLines(lines, maxLength = 3200) {
  const chunks = [];
  let current = '';
  for (const original of lines) {
    let line = String(original);
    while (line.length > maxLength) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      chunks.push(line.slice(0, maxLength));
      line = line.slice(maxLength);
    }
    const candidate = current ? current + '\\n' + line : line;
    if (candidate.length > maxLength && current) {
      chunks.push(current);
      current = line;
    } else {
      current = candidate;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

export function buildHistoryMessages(history) {
  const lines = history.map((item, index) =>
    (index + 1) + '. ' + formatUruguayTimestamp(item.sentAt) + ' — ' +
    ({ text: 'Texto', image: 'Foto con texto', video: 'Video con texto' }[item.kind] ?? 'Mensaje')
  );
  return chunkTextLines(lines).map((chunk, index) => ({
    text: '📜 *Tu historial de mensajes contabilizados*' +
      (index ? ' (continuación ' + (index + 1) + ')' : '') + '\\n\\n' + chunk
  }));
}

export function buildWinnerHistoryMessages(history) {
  const lines = history.map((item) => {
    const label = TYPE_LABELS[item.type] ?? item.type;
    const winners = item.winners.map((winner) => winner.name).join(', ');
    return '• ' + label + ' — ' + item.period + ': ' + winners + ' (' +
      item.points + (item.points === 1 ? ' punto)' : ' puntos)');
  });
  if (!lines.length) return [{ text: '🏆 Todavía no hay ganadores históricos registrados.' }];
  return chunkTextLines(lines).map((chunk, index) => ({
    text: '🏆 *Historial completo de ganadores*' +
      (index ? ' (continuación ' + (index + 1) + ')' : '') + '\\n\\n' + chunk
  }));
}
