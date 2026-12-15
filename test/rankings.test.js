import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRanking, getWinners, getPodium } from '../src/core/rankings.js';

test('incluye participantes con cero puntos y ordena por puntos', () => {
  const ranking = buildRanking(
    [{ jid: 'a', name: 'Ana' }, { jid: 'b', name: 'Beto' }, { jid: 'c', name: 'Ceci' }],
    [
      { participantJid: 'b', sentAt: '2026-01-01T10:00:00Z' },
      { participantJid: 'a', sentAt: '2026-01-01T09:00:00Z' },
      { participantJid: 'a', sentAt: '2026-01-01T11:00:00Z' }
    ]
  );
  assert.deepEqual(ranking.map((row) => [row.name, row.points]), [['Ana', 2], ['Beto', 1], ['Ceci', 0]]);
});

test('resuelve empate por quién alcanzó primero su puntuación final', () => {
  const ranking = buildRanking(
    [{ jid: 'a', name: 'Ana' }, { jid: 'b', name: 'Beto' }],
    [
      { participantJid: 'a', sentAt: '2026-01-01T08:00:00Z' },
      { participantJid: 'b', sentAt: '2026-01-01T09:00:00Z' },
      { participantJid: 'b', sentAt: '2026-01-01T10:00:00Z' },
      { participantJid: 'a', sentAt: '2026-01-01T11:00:00Z' }
    ]
  );
  assert.equal(ranking[0].name, 'Beto');
  assert.deepEqual(getWinners(ranking).map((row) => row.name), ['Beto']);
  assert.equal(getPodium(ranking).length, 2);
});

test('conserva empates exactos de timestamp y desempata participantes sin puntos', () => {
  const ranking = buildRanking(
    [
      { jid: 'c', name: 'Ceci' },
      { jid: 'a', name: 'Ana' },
      { jid: 'b', name: 'Beto' }
    ],
    [
      { participantJid: 'a', sentAt: '2026-01-01T10:00:00Z' },
      { participantJid: 'b', sentAt: '2026-01-01T10:00:00Z' }
    ]
  );
  assert.deepEqual(getWinners(ranking).map((row) => row.name), ['Ana', 'Beto']);
  assert.deepEqual(ranking.slice(2).map((row) => row.name), ['Ceci']);
  assert.deepEqual(getPodium(ranking).map((row) => row.position), [1, 2, 3]);
});

test('no declara ganadores cuando todos tienen cero puntos', () => {
  const ranking = buildRanking([{ jid: 'a', name: 'Ana' }], []);
  assert.deepEqual(getWinners(ranking), []);
});
