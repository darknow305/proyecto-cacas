import ExcelJS from 'exceljs';
import { formatUruguayTimestamp } from './analytics-format.js';

function addSheet(workbook, name, columns, rows) {
  const sheet = workbook.addWorksheet(name);
  sheet.columns = columns;
  sheet.addRows(rows);
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: columns.length }
  };
  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF202020' } };
  header.alignment = { vertical: 'middle', wrapText: true };
  sheet.getRow(1).height = 24;
  return sheet;
}

export async function buildGroupExport(data) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Bot contador de 💩';
  workbook.created = new Date();
  workbook.subject = 'Exportación de estadísticas y rankings del grupo';

  addSheet(workbook, 'Participantes', [
    { header: 'Participante', key: 'name', width: 32 },
    { header: 'Puntos globales', key: 'points', width: 18 },
    { header: 'Estado', key: 'status', width: 16 }
  ], data.participants.map((item) => ({
    name: item.name,
    points: item.points,
    status: item.is_current ? 'Actual' : 'Antiguo'
  })));

  addSheet(workbook, 'Ranking Global', [
    { header: 'Posición', key: 'position', width: 12 },
    { header: 'Participante', key: 'name', width: 32 },
    { header: 'Puntos', key: 'points', width: 14 }
  ], data.globalRanking.map((item, index) => ({
    position: index + 1,
    name: item.name,
    points: item.points
  })));

  addSheet(workbook, 'Rankings Históricos', [
    { header: 'Tipo', key: 'type', width: 18 },
    { header: 'Período', key: 'period', width: 18 },
    { header: 'Estado', key: 'status', width: 14 },
    { header: 'Fecha de publicación', key: 'publishedAt', width: 24 },
    { header: 'Contenido del ranking', key: 'content', width: 90 }
  ], data.publications.map((item) => ({
    type: item.type,
    period: item.periodKey,
    status: item.status,
    publishedAt: formatUruguayTimestamp(item.publishedAt),
    content: (item.payload?.messages ?? []).map((message) => message.text).join('\n')
  })));

  addSheet(workbook, 'Historial de Mensajes', [
    { header: 'Fecha y hora (Uruguay)', key: 'sentAt', width: 26 },
    { header: 'Participante', key: 'name', width: 32 },
    { header: 'Tipo', key: 'kind', width: 20 },
    { header: 'ID de WhatsApp', key: 'messageId', width: 32 }
  ], data.messages.map((item) => ({
    sentAt: formatUruguayTimestamp(item.sentAt),
    name: item.name,
    kind: item.kind,
    messageId: item.messageId
  })));

  const recordRows = data.dailyRecords.map((item) => ({
    type: 'Récord diario',
    name: item.name,
    value: item.points,
    period: String(item.local_date).slice(0, 10)
  }));
  for (const winner of data.streak.winners) {
    recordRows.push({
      type: 'Racha consecutiva',
      name: winner.name,
      value: winner.days,
      period: winner.start + ' al ' + winner.end
    });
  }
  addSheet(workbook, 'Récords', [
    { header: 'Tipo de récord', key: 'type', width: 22 },
    { header: 'Participante', key: 'name', width: 32 },
    { header: 'Valor', key: 'value', width: 14 },
    { header: 'Fecha / período', key: 'period', width: 28 }
  ], recordRows);

  addSheet(workbook, 'Estadísticas', [
    { header: 'Indicador', key: 'metric', width: 34 },
    { header: 'Valor', key: 'value', width: 28 }
  ], [
    { metric: 'Mensajes contabilizados', value: data.stats.totalMessages },
    { metric: 'Participantes registrados', value: data.stats.registeredParticipants },
    { metric: 'Integrantes actuales', value: data.stats.currentParticipants },
    { metric: 'Participantes con puntos', value: data.stats.participantsWithPoints },
    { metric: 'Días con actividad', value: data.stats.activeDays },
    { metric: 'Promedio diario desde el inicio', value: data.stats.averagePerDay },
    { metric: 'Primer día de actividad', value: data.stats.firstDay ?? 'Sin actividad' },
    { metric: 'Día más activo', value: data.stats.mostActiveDay?.day ?? 'Sin actividad' },
    { metric: 'Puntos del día más activo', value: data.stats.mostActiveDay?.points ?? 0 },
    { metric: 'Récord diario', value: data.stats.dailyRecord },
    { metric: 'Racha máxima (días)', value: data.streak.days }
  ]);

  return Buffer.from(await workbook.xlsx.writeBuffer());
}
