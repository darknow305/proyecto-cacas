import { getPeriodBounds } from './periods.js';

const TIME_ZONE = 'America/Montevideo';

export function getMontevideoParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date);
  return Object.fromEntries(parts.filter((part) => part.type !== 'literal').map((part) => [part.type, part.value]));
}

export function getDuePublications(date = new Date()) {
  const local = getMontevideoParts(date);
  if (local.hour !== '23' || local.minute !== '59') return [];

  const year = Number(local.year);
  const month = Number(local.month);
  const day = Number(local.day);
  const dateKey = local.year + '-' + local.month + '-' + local.day;
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();

  const due = [
    { type: 'daily', periodKey: dateKey, value: dateKey },
    { type: 'global', periodKey: dateKey, value: dateKey }
  ];

  if (weekday === 0) {
    const bounds = getPeriodBounds('weekly', dateKey);
    due.push({ type: 'weekly', periodKey: bounds.start, value: dateKey });
  }
  if (day === lastDay) {
    due.push({ type: 'monthly', periodKey: local.year + '-' + local.month, value: dateKey });
  }
  if (month === 12 && day === 31) {
    due.push({ type: 'yearly', periodKey: local.year, value: dateKey });
  }
  return due;
}
