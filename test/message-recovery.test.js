import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRecoverableMessages } from '../src/core/message-recovery.js';

const groupJid = '123@g.us';
const since = new Date('2026-12-15T10:00:00Z');
const now = new Date('2026-12-15T10:10:00Z');

function message(id, timestamp, text = '💩', remoteJid = groupJid) {
  return {
    key: { remoteJid, participant: 'ana@s.whatsapp.net', id },
    messageTimestamp: Math.floor(new Date(timestamp).getTime() / 1000),
    message: { conversation: text }
  };
}

test('recupera solo mensajes del grupo dentro de la ventana de desconexión', () => {
  const result = parseRecoverableMessages([
    message('before', '2026-12-15T09:58:00Z'),
    message('boundary', '2026-12-15T09:59:30Z'),
    message('during', '2026-12-15T10:05:00Z'),
    message('other-group', '2026-12-15T10:05:00Z', '💩', '999@g.us'),
    message('after', '2026-12-15T10:20:00Z')
  ], { groupJid, since, now });
  assert.deepEqual(result.map((item) => item.parsed.messageId), ['boundary', 'during']);
});

test('no recupera historial si no hay conexión previa registrada', () => {
  assert.deepEqual(parseRecoverableMessages([message('old', '2026-12-15T10:05:00Z')], {
    groupJid, since: null, now
  }), []);
});

test('mantiene las reglas de conteo y descarta mensajes no válidos', () => {
  const result = parseRecoverableMessages([
    message('valid', '2026-12-15T10:05:00Z', '💩💩'),
    message('no-poop', '2026-12-15T10:05:00Z', 'hola'),
    message('forwarded', '2026-12-15T10:05:00Z', '💩')
  ].map((item, index) => index === 2
    ? { ...item, message: { extendedTextMessage: { text: '💩', contextInfo: { isForwarded: true } } } }
    : item), { groupJid, since, now });
  assert.equal(result.length, 1);
  assert.equal(result[0].parsed.messageId, 'valid');
});
