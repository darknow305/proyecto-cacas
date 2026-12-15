import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chunkTextLines,
  buildHistoryMessages,
  buildWinnerHistoryMessages,
  formatUruguayTimestamp
} from '../src/core/analytics-format.js';

test('divide historiales en mensajes que respetan el límite configurado', () => {
  const chunks = chunkTextLines(Array.from({ length: 100 }, (_, i) => 'Línea ' + i + ' ' + 'x'.repeat(60)), 500);
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((chunk) => chunk.length <= 500));
  assert.equal(chunks.join('\n').split('\n').length, 100);
});

test('formatea fecha y hora en la zona de Uruguay', () => {
  const formatted = formatUruguayTimestamp('2026-12-15T15:00:00.000Z');
  assert.match(formatted, /15/);
  assert.match(formatted, /12/);
  assert.match(formatted, /2026/);
  assert.match(formatted, /12:00:00/);
});

test('construye historial cronológico con tipos de mensaje', () => {
  const messages = buildHistoryMessages([
    { sentAt: '2026-12-15T15:00:00.000Z', kind: 'text' },
    { sentAt: '2026-12-15T16:00:00.000Z', kind: 'image_caption' }
  ]);
  assert.equal(messages.length, 1);
  assert.match(messages[0].text, /Texto/);
  assert.match(messages[0].text, /Foto con texto/);
});

test('muestra ganadores históricos y conserva los empates', () => {
  const messages = buildWinnerHistoryMessages([{
    type: 'weekly',
    period: '2026-12-07',
    points: 4,
    winners: [{ name: 'Ana' }, { name: 'Luis' }]
  }]);
  assert.match(messages[0].text, /Ana, Luis/);
  assert.match(messages[0].text, /4 puntos/);
});

test('fragmenta líneas individuales largas y normaliza límites inválidos', () => {
  const longLine = 'x'.repeat(25);
  const chunks = chunkTextLines([longLine], 10);
  assert.deepEqual(chunks.map((chunk) => chunk.length), [10, 10, 5]);
  assert.equal(chunks.join(''), longLine);
  assert.deepEqual(chunkTextLines(['seguro'], 0), ['seguro']);
});
