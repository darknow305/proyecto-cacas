import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeJid, isMainAdmin } from '../src/commands/admin-auth.js';

test('normaliza sufijo de dispositivo sin alterar el identificador', () => {
  assert.equal(normalizeJid('59899123456:4@s.whatsapp.net'), '59899123456@s.whatsapp.net');
  assert.equal(normalizeJid('abc123@lid'), 'abc123@lid');
});

test('solo autoriza al JID configurado como administrador principal', () => {
  assert.equal(isMainAdmin('59899123456:2@s.whatsapp.net', '59899123456@s.whatsapp.net'), true);
  assert.equal(isMainAdmin('otro@s.whatsapp.net', '59899123456@s.whatsapp.net'), false);
  assert.equal(isMainAdmin('59899123456@s.whatsapp.net', null), false);
  assert.equal(isMainAdmin(null, '59899123456@s.whatsapp.net'), false);
});
