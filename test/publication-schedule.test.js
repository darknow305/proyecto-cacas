import test from 'node:test';
import assert from 'node:assert/strict';
import { getDuePublications, getMontevideoParts } from '../src/core/publication-schedule.js';

test('no programa publicaciones fuera de las 23:59 de Uruguay', () => {
  assert.deepEqual(getDuePublications(new Date('2026-12-15T02:58:59Z')), []);
  assert.deepEqual(getDuePublications(new Date('2026-12-15T03:00:00Z')), []);
});

test('programa diario y global todos los días a las 23:59 de Uruguay', () => {
  const due = getDuePublications(new Date('2026-12-16T02:59:00Z'));
  assert.deepEqual(due.map((item) => [item.type, item.periodKey]), [
    ['daily', '2026-12-15'],
    ['global', '2026-12-15']
  ]);
});

test('agrega semanal el domingo, mensual el último día y anual el 31 de diciembre', () => {
  const sunday = getDuePublications(new Date('2024-01-01T02:59:00Z'));
  assert.equal(sunday.some((item) => item.type === 'weekly' && item.periodKey === '2023-12-25'), true);

  const monthEnd = getDuePublications(new Date('2026-04-01T02:59:00Z'));
  assert.equal(monthEnd.some((item) => item.type === 'monthly' && item.periodKey === '2026-03'), true);

  const yearEnd = getDuePublications(new Date('2024-01-01T02:59:00Z'));
  assert.deepEqual(yearEnd.map((item) => item.type), ['daily', 'global', 'weekly', 'monthly', 'yearly']);
});

test('expone la fecha y hora local con zona de Montevideo', () => {
  assert.deepEqual(getMontevideoParts(new Date('2026-12-16T02:59:00Z')), {
    year: '2026', month: '12', day: '15', hour: '23', minute: '59'
  });
});

test('mantiene la publicación debida durante todo el minuto 23:59', () => {
  const due = getDuePublications(new Date('2026-12-16T02:59:59Z'));
  assert.deepEqual(due.map((item) => item.type), ['daily', 'global']);
});
