import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDateDMY, parseMonthMY } from '../src/commands/date-parser.js';

test('valida fechas DD/MM/YYYY y rechaza fechas imposibles', () => {
  assert.equal(parseDateDMY('14/12/2026').getUTCDate(), 14);
  assert.equal(parseDateDMY('29/02/2024').getUTCDate(), 29);
  assert.equal(parseDateDMY('29/02/2026'), null);
  assert.equal(parseDateDMY('31/02/2026'), null);
  assert.equal(parseDateDMY('1/2/2026'), null);
  assert.equal(parseDateDMY('14-12-2026'), null);
});

test('valida mes MM/YYYY y rechaza meses o años fuera de rango', () => {
  const month = parseMonthMY('03/2026');
  assert.equal(month.getUTCMonth(), 2);
  assert.equal(month.getUTCFullYear(), 2026);
  assert.equal(parseMonthMY('00/2026'), null);
  assert.equal(parseMonthMY('13/2026'), null);
  assert.equal(parseMonthMY('03/1999'), null);
  assert.equal(parseMonthMY('3/2026'), null);
  assert.equal(parseMonthMY('03-2026'), null);
});
