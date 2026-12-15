import test from 'node:test';
import assert from 'node:assert/strict';
import { getReconnectDelay } from '../src/core/reconnect-schedule.js';

test('aumenta progresivamente la espera entre reconexiones', () => {
  assert.deepEqual([0, 1, 2, 3, 4].map(getReconnectDelay), [3000, 6000, 12000, 24000, 48000]);
});

test('limita la espera máxima a un minuto', () => {
  assert.equal(getReconnectDelay(5), 60000);
  assert.equal(getReconnectDelay(20), 60000);
});

test('normaliza intentos inválidos o negativos', () => {
  assert.equal(getReconnectDelay(-2), 3000);
  assert.equal(getReconnectDelay('no-number'), 3000);
});
