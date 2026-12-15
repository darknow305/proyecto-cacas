import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPublicationPayload } from '../src/core/publication-messages.js';

test('genera ranking y felicitación diferente por tipo', () => {
  const ranking = [
    { jid: '123@s.whatsapp.net', name: 'Ana', phoneNumber: '123', points: 4, reachedAt: '2026-12-15T20:00:00Z' },
    { jid: '456@lid', name: 'Beto', phoneNumber: null, points: 2, reachedAt: '2026-12-15T21:00:00Z' }
  ];
  const payload = buildPublicationPayload('daily', '2026-12-15', '2026-12-15', ranking);
  assert.match(payload.messages[0].text, /Diario/);
  assert.equal(payload.messages[0].category, 'ranking');
  assert.equal(payload.messages[1].category, 'congratulation');
  assert.match(payload.messages[1].text, /@123/);
  assert.deepEqual(payload.messages[1].mentions, ['123@s.whatsapp.net']);
  assert.doesNotMatch(payload.messages[1].text, /456/);
});

test('no felicita si nadie obtuvo puntos', () => {
  const payload = buildPublicationPayload('daily', '2026-12-15', '2026-12-15', [
    { jid: 'a', name: 'Ana', points: 0, reachedAt: null }
  ]);
  assert.equal(payload.messages.length, 1);
  assert.match(payload.messages[0].text, /0/);
});

test('incluye felicitación habitual y mensaje especial de año nuevo', () => {
  const payload = buildPublicationPayload('yearly', '2026', '2026-12-31', [
    { jid: '123@s.whatsapp.net', name: 'Ana', phoneNumber: '123', points: 50, reachedAt: '2026-12-30T20:00:00Z' }
  ]);
  assert.equal(payload.messages.length, 3);
  assert.equal(payload.messages[1].category, 'congratulation');
  assert.equal(payload.messages[2].category, 'congratulation');
  assert.match(payload.messages[2].text, /FELIZ AÑO NUEVO/);
  assert.deepEqual(payload.messages[2].mentions, ['123@s.whatsapp.net']);
});

test('divide rankings extensos en mensajes separados', () => {
  const ranking = Array.from({ length: 150 }, (_, i) => ({
    jid: String(i), name: 'Participante ' + i + ' x'.repeat(30), points: 150 - i, reachedAt: null
  }));
  const payload = buildPublicationPayload('global', '2026-12-15', '2026-12-15', ranking);
  assert.ok(payload.messages.length > 1);
  assert.ok(payload.messages.every((message) => message.text.length < 3500));
});
