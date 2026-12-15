import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRankingMessages } from '../src/core/ranking-format.js';

test('divide rankings grandes en mensajes separados sin perder posiciones', () => {
  const ranking = Array.from({ length: 180 }, (_, index) => ({
    name: 'Participante ' + index + ' ' + 'x'.repeat(35),
    points: 180 - index
  }));
  const messages = buildRankingMessages(ranking, 'Ranking global');
  assert.ok(messages.length > 1);
  assert.ok(messages.every((item) => item.text.length < 3200));
  assert.match(messages[0].text, /1\. Participante 0/);
  assert.match(messages.at(-1).text, /180\. Participante 179/);
});

test('aplica el límite solicitado y responde cuando no hay participantes', () => {
  const ranking = [
    { name: 'Ana', points: 5 },
    { name: 'Beto', points: 3 }
  ];
  const top = buildRankingMessages(ranking, 'Top 10', 1);
  assert.equal(top.length, 1);
  assert.match(top[0].text, /Ana/);
  assert.doesNotMatch(top[0].text, /Beto/);
  assert.match(buildRankingMessages([], 'Diario')[0].text, /Todavía no hay participantes/);
});
