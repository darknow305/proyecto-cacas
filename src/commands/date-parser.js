export function parseDateDMY(input) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(input);
  if (!match) return null;
  const [, dd, mm, yyyy] = match;
  const date = new Date(Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd), 12));
  if (date.getUTCDate() !== Number(dd) || date.getUTCMonth() !== Number(mm) - 1 || date.getUTCFullYear() !== Number(yyyy)) return null;
  return date;
}

export function parseMonthMY(input) {
  const match = /^(\d{2})\/(\d{4})$/.exec(input);
  if (!match) return null;
  const month = Number(match[1]);
  const year = Number(match[2]);
  if (month < 1 || month > 12 || year < 2000 || year > 9999) return null;
  return new Date(Date.UTC(year, month - 1, 1, 12));
}
