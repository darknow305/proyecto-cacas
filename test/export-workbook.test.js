import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { buildGroupExport } from '../src/core/export-workbook.js';

test('genera un Excel válido con las seis hojas acordadas y sin teléfonos', async () => {
  const buffer = await buildGroupExport({
    participants: [{ name: 'Ana', points: 12, is_current: true, phone_number: '59899123456' }],
    globalRanking: [{ name: 'Ana', points: 12 }],
    publications: [{
      type: 'daily',
      periodKey: '2026-12-14',
      status: 'sent',
      publishedAt: new Date('2026-12-15T02:59:00.000Z'),
      payload: { messages: [{ text: 'Ranking de prueba', category: 'ranking' }] }
    }],
    messages: [{
      sentAt: new Date('2026-12-15T02:00:00.000Z'),
      name: 'Ana',
      kind: 'text',
      messageId: 'message-1'
    }],
    dailyRecords: [{ name: 'Ana', points: 12, local_date: '2026-12-14' }],
    streak: { days: 2, winners: [{ name: 'Ana', days: 2, start: '2026-12-13', end: '2026-12-14' }] },
    stats: {
      totalMessages: 12,
      registeredParticipants: 1,
      currentParticipants: 1,
      participantsWithPoints: 1,
      activeDays: 2,
      averagePerDay: 6,
      firstDay: '2026-12-13',
      mostActiveDay: { day: '2026-12-14', points: 8 },
      dailyRecord: 12
    }
  });

  assert.ok(Buffer.isBuffer(buffer));
  assert.ok(buffer.length > 1000);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  assert.deepEqual(workbook.worksheets.map((sheet) => sheet.name), [
    'Participantes',
    'Ranking Global',
    'Rankings Históricos',
    'Historial de Mensajes',
    'Récords',
    'Estadísticas'
  ]);
  assert.equal(workbook.getWorksheet('Participantes').getCell('A2').value, 'Ana');
  assert.equal(workbook.getWorksheet('Participantes').getCell('D2').value, null);
});
