const TYPE_LABELS = {
  daily: 'Diario',
  weekly: 'Semanal',
  monthly: 'Mensual',
  yearly: 'Anual'
};

export function formatUruguayTimestamp(value) {
  const parts = new Intl.DateTimeFormat('es-UY', {
    timeZone: 'America/Montevideo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(new Date(value));
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return values.day + '/' + values.month + '/' + values.year + ', ' +
    values.hour + ':' + values.minute + ':' + values.second;
}

export function chunkTextLines(lines, maxLength = 3200) {
  const safeMaxLength = Number.isFinite(Number(maxLength)) && Number(maxLength) > 0
    ? Math.floor(Number(maxLength))
    : 3200;
  maxLength = Math.max(1, safeMaxLength);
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
    const candidate = current ? current + '\n' + line : line;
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
    ({ text: 'Texto', image_caption: 'Foto con texto', video_caption: 'Video con texto' }[item.kind] ?? 'Mensaje')
  );
  return chunkTextLines(lines).map((chunk, index) => ({
    text: '📜 *Tu historial de mensajes contabilizados*' +
      (index ? ' (continuación ' + (index + 1) + ')' : '') + '\n\n' + chunk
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
      (index ? ' (continuación ' + (index + 1) + ')' : '') + '\n\n' + chunk
  }));
}
