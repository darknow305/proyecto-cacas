import { chunkTextLines } from './analytics-format.js';

export function buildRankingMessages(ranking, title, limit = Infinity) {
  if (!ranking.length) {
    return [{ text: '📊 ' + title + '\nTodavía no hay participantes registrados.' }];
  }
  const lines = ranking.slice(0, limit).map((row, index) =>
    (index + 1) + '. ' + row.name + ' — ' + row.points +
    (row.points === 1 ? ' punto' : ' puntos')
  );
  return chunkTextLines(lines, 3000).map((chunk, index) => ({
    text: '📊 *' + title + '*' +
      (index ? ' (continuación ' + (index + 1) + ')' : '') +
      '\n\n' + chunk
  }));
}
