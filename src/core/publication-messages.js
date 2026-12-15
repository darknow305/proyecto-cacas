import { getWinners } from './rankings.js';

const TYPE_LABELS = {
  daily: 'Diario',
  global: 'Global histórico',
  weekly: 'Semanal',
  monthly: 'Mensual',
  yearly: 'Anual'
};

function formatLocalDate(dateKey) {
  const date = new Date(dateKey + 'T12:00:00Z');
  return new Intl.DateTimeFormat('es-UY', {
    timeZone: 'America/Montevideo',
    dateStyle: 'long'
  }).format(date);
}

function formatPeriod(type, periodKey, value) {
  if (type === 'daily') return formatLocalDate(value);
  if (type === 'global') return 'acumulado hasta ' + formatLocalDate(value);
  if (type === 'weekly') return 'semana iniciada el ' + formatLocalDate(periodKey);
  if (type === 'monthly') {
    const [year, month] = periodKey.split('-').map(Number);
    return new Intl.DateTimeFormat('es-UY', { month: 'long', year: 'numeric', timeZone: 'UTC' })
      .format(new Date(Date.UTC(year, month - 1, 1, 12)));
  }
  return 'año ' + periodKey;
}

function splitLines(lines, maxLength = 3200) {
  const chunks = [];
  let current = '';
  for (const line of lines) {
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

function rankingMessages(type, period, ranking) {
  const title = TYPE_LABELS[type] + ' — ' + period;
  const lines = ranking.length
    ? ranking.map((row, index) => (index + 1) + '. ' + row.name + ' — ' + row.points + (row.points === 1 ? ' punto' : ' puntos'))
    : ['Todavía no hay participantes registrados.'];
  const chunks = splitLines(lines);
  return chunks.map((chunk, index) => ({
    text: (index === 0 ? '📊 *' + title + '*' : '📊 *' + title + ' (continuación)*') + '\n\n' + chunk,
    category: 'ranking'
  }));
}

function winnerIdentity(winner) {
  if (winner.phoneNumber) {
    return { text: '@' + winner.phoneNumber, jid: winner.jid };
  }
  return { text: winner.name, jid: null };
}

function winnerMessage(type, winners) {
  if (!winners.length) return [];
  const identities = winners.map(winnerIdentity);
  const names = identities.map((item) => item.text).join(', ');
  const mentions = identities.map((item) => item.jid).filter(Boolean);
  const textByType = {
    daily: '🏆 ¡Felicitaciones, ' + names + '! Ganaste el ranking diario. ¡Hoy te llevaste la corona de la mierda! 💩',
    global: '👑 ¡Felicitaciones, ' + names + '! Liderás el Ranking Global histórico. ¡La gloria sigue siendo tuya! 💩',
    weekly: '🥇 ¡Felicitaciones, ' + names + '! Te consagraste en el ranking semanal. ¡Una semana de alto rendimiento! 💩',
    monthly: '🔥 ¡Felicitaciones, ' + names + '! Sos el ganador del ranking mensual. ¡Qué mes de cagadas! 💩',
    yearly: '🎖️ ¡Felicitaciones, ' + names + '! Te consagraste como ganador del ranking anual. ¡Un año inolvidable! 💩'
  };
  const messages = [{ text: textByType[type], category: 'congratulation', ...(mentions.length ? { mentions } : {}) }];
  if (type === 'yearly') {
    messages.push({
      text: '🎆 ¡FELIZ AÑO NUEVO, ' + names + '! 🎆 ¡Te consagraste como el más cagón del año! 💩 ¡Que este nuevo año venga cargado de muchas más cagadas!',
      category: 'congratulation',
      ...(mentions.length ? { mentions } : {})
    });
  }
  return messages;
}

export function buildPublicationPayload(type, periodKey, value, ranking) {
  const period = formatPeriod(type, periodKey, value);
  const messages = rankingMessages(type, period, ranking);
  messages.push(...winnerMessage(type, getWinners(ranking)));
  return { messages };
}
