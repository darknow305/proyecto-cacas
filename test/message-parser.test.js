import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCountableMessage } from '../src/core/message-parser.js';

const base = {
  key: { remoteJid: '123@g.us', participant: '549111111@s.whatsapp.net', id: 'm1' },
  messageTimestamp: 1730000000
};

test('cuenta un mensaje de texto con 💩 una sola vez', () => {
  const result = parseCountableMessage({ ...base, message: { conversation: 'hola 💩💩' } });
  assert.equal(result.kind, 'text');
  assert.equal(result.messageId, 'm1');
});

test('cuenta captions de imagen y video', () => {
  assert.equal(parseCountableMessage({ ...base, message: { imageMessage: { caption: '💩' } } }).kind, 'image_caption');
  assert.equal(parseCountableMessage({ ...base, message: { videoMessage: { caption: '💩' } } }).kind, 'video_caption');
});

test('ignora documentos, audios, reacciones y mensajes reenviados', () => {
  assert.equal(parseCountableMessage({ ...base, message: { documentMessage: { caption: '💩' } } }), null);
  assert.equal(parseCountableMessage({ ...base, message: { audioMessage: { mimetype: 'audio/ogg' } } }), null);
  assert.equal(parseCountableMessage({ ...base, message: { reactionMessage: { text: '💩' } } }), null);
  assert.equal(parseCountableMessage({ ...base, message: { extendedTextMessage: { text: '💩', contextInfo: { isForwarded: true } } } }), null);
});

test('ignora mensajes propios, del bot, sin emoji y la bienvenida', () => {
  assert.equal(parseCountableMessage({ ...base, key: { ...base.key, fromMe: true }, message: { conversation: '💩' } }), null);
  assert.equal(parseCountableMessage({ ...base, message: { conversation: '💩' } }, { botJid: base.key.participant }), null);
  assert.equal(parseCountableMessage({ ...base, message: { conversation: '💩' } }, { ignoredBotJids: [base.key.participant] }), null);
  assert.equal(parseCountableMessage({ ...base, message: { conversation: 'hola' } }), null);
  assert.equal(parseCountableMessage({ ...base, message: { conversation: '¡Bienvenido al grupo de mierda! 💩' } }), null);
});

test('ignora mensajes sin identificador o timestamp', () => {
  assert.equal(parseCountableMessage({ ...base, key: { ...base.key, id: null }, message: { conversation: '💩' } }), null);
  assert.equal(parseCountableMessage({ ...base, messageTimestamp: 0, message: { conversation: '💩' } }), null);
});

test('cuenta respuestas y mensajes de texto extendido', () => {
  const result = parseCountableMessage({
    ...base,
    message: {
      extendedTextMessage: {
        text: 'respuesta 💩',
        contextInfo: { stanzaId: 'quoted-message', participant: 'otro@s.whatsapp.net' }
      }
    }
  });
  assert.equal(result.kind, 'text');
  assert.equal(result.text, 'respuesta 💩');
});

test('desenvuelve mensajes efímeros y de visualización única', () => {
  const ephemeral = parseCountableMessage({
    ...base,
    message: { ephemeralMessage: { message: { conversation: 'efímero 💩' } } }
  });
  const viewOnce = parseCountableMessage({
    ...base,
    message: { viewOnceMessageV2: { message: { imageMessage: { caption: 'foto 💩' } } } }
  });
  assert.equal(ephemeral.kind, 'text');
  assert.equal(viewOnce.kind, 'image_caption');
});

test('rechaza mensajes de otros tipos de chat y mensajes reenviados por puntuación', () => {
  assert.equal(parseCountableMessage({
    ...base,
    key: { ...base.key, remoteJid: 'ana@s.whatsapp.net' },
    message: { conversation: '💩' }
  }), null);
  assert.equal(parseCountableMessage({
    ...base,
    message: {
      extendedTextMessage: {
        text: '💩',
        contextInfo: { forwardingScore: 1 }
      }
    }
  }), null);
});
