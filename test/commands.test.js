import test from 'node:test';
import assert from 'node:assert/strict';

function parseDateDMY(input) {
  const match = /^(\\d{2})\\/(\\d{2})\\/(\\d{4})$/.exec(input);
  if (!match) return null;
  const [, dd, mm, yyyy] = match;
  const date = new Date(Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd), 12));
  if (date.getUTCDate() !== Number(dd) || date.getUTCMonth() !== Number(mm) - 1 || date.getUTCFullYear() !== Number(yyyy)) return null;
  return date;
}

test('valida fechas DD/MM/YYYY y rechaza fechas imposibles', () => {
  assert.equal(parseDateDMY('14/12/2026').getUTCDate(), 14);
  assert.equal(parseDateDMY('31/02/2026'), null);
  assert.equal(parseDateDMY('1/2/2026'), null);
});
