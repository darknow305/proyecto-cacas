import test from 'node:test';
import assert from 'node:assert/strict';
import { getPeriodBounds } from '../src/core/periods.js';

test('calcula límites diarios y globales', () => {
  assert.deepEqual(getPeriodBounds('daily', '2026-12-15'), { start: '2026-12-15', end: '2026-12-15' });
  assert.deepEqual(getPeriodBounds('global', '2026-12-15'), { start: null, end: '2026-12-15' });
});

test('calcula semana lunes-domingo para cualquier día', () => {
  assert.deepEqual(getPeriodBounds('weekly', '2026-12-13'), { start: '2026-12-07', end: '2026-12-13' });
  assert.deepEqual(getPeriodBounds('weekly', '2026-12-14'), { start: '2026-12-14', end: '2026-12-20' });
});

test('calcula meses y años, incluyendo febrero bisiesto', () => {
  assert.deepEqual(getPeriodBounds('monthly', '2024-02-19'), { start: '2024-02-01', end: '2024-02-29' });
  assert.deepEqual(getPeriodBounds('yearly', '2026-07-20'), { start: '2026-01-01', end: '2026-12-31' });
});

test('rechaza tipos de ranking desconocidos', () => {
  assert.throws(() => getPeriodBounds('quarterly', '2026-01-01'), /desconocido/);
});
