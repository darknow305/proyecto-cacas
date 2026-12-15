function toDateKey(value) {
  if (typeof value === 'string') return value;
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) throw new TypeError('Fecha inválida.');
  return value.toISOString().slice(0, 10);
}

export function getPeriodBounds(type, value = new Date()) {
  if (type === 'global') return { start: null, end: toDateKey(value) };
  if (type === 'daily') {
    const day = toDateKey(value);
    return { start: day, end: day };
  }
  if (type === 'weekly') {
    const day = new Date(toDateKey(value) + 'T12:00:00Z');
    if (Number.isNaN(day.getTime())) throw new TypeError('Fecha inválida.');
    const weekday = day.getUTCDay();
    day.setUTCDate(day.getUTCDate() - ((weekday + 6) % 7));
    const start = day.toISOString().slice(0, 10);
    day.setUTCDate(day.getUTCDate() + 6);
    return { start, end: day.toISOString().slice(0, 10) };
  }
  if (type === 'monthly') {
    const day = new Date(toDateKey(value) + 'T12:00:00Z');
    if (Number.isNaN(day.getTime())) throw new TypeError('Fecha inválida.');
    const start = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), 1));
    const end = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 1, 0));
    return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
  }
  if (type === 'yearly') {
    const day = new Date(toDateKey(value) + 'T12:00:00Z');
    if (Number.isNaN(day.getTime())) throw new TypeError('Fecha inválida.');
    const year = day.getUTCFullYear();
    return { start: String(year) + '-01-01', end: String(year) + '-12-31' };
  }
  throw new Error('Tipo de ranking desconocido: ' + type);
}
