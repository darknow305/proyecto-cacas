import { config } from '../config.js';
import { getRanking, getParticipantSummary, getGroupOverview, getParticipants, getGroupSettings, toggleGroupSetting } from '../db/queries.js';
import { isMainAdmin } from './admin-auth.js';
import { getPodium } from '../core/rankings.js';
import { getMessageHistory, getDailyRecord, getLongestStreak, getGroupStatistics, getWinnerHistory } from '../db/analytics.js';
import { buildHistoryMessages, buildWinnerHistoryMessages, chunkTextLines, formatUruguayTimestamp } from '../core/analytics-format.js';
import { getRecentBotErrors, clearBotErrors, getLastPublication, recordBotError, recordAdminEvent, enqueueAdminNotification } from '../db/diagnostics.js';
import { createFeedback, markFeedbackNotified, markFeedbackNotificationFailed } from '../db/feedback.js';
import { getExportMessages, getExportPublications } from '../db/export.js';
import { buildGroupExport } from '../core/export-workbook.js';
import { notifyAdmin } from '../whatsapp/admin-notifier.js';

let restartScheduled = false;

function normalizeJid(jid) {
  return jid?.replace(/:\d+@/, '@') ?? null;
}

function extractText(message) {
  const content = message?.message ?? {};
  return content.conversation
    ?? content.extendedTextMessage?.text
    ?? content.imageMessage?.caption
    ?? content.videoMessage?.caption
    ?? null;
}

function parseDateDMY(input) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(input);
  if (!match) return null;
  const [, dd, mm, yyyy] = match;
  const date = new Date(Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd), 12));
  if (date.getUTCDate() !== Number(dd) || date.getUTCMonth() !== Number(mm) - 1 || date.getUTCFullYear() !== Number(yyyy)) return null;
  return date;
}

function parseMonthMY(input) {
  const match = /^(\d{2})\/(\d{4})$/.exec(input);
  if (!match) return null;
  const month = Number(match[1]);
  const year = Number(match[2]);
  if (month < 1 || month > 12 || year < 2000 || year > 9999) return null;
  return new Date(Date.UTC(year, month - 1, 1, 12));
}

function todayMontevideo() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Montevideo', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return new Date(Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day), 12));
}

function formatDate(date) {
  return new Intl.DateTimeFormat('es-UY', { timeZone: 'America/Montevideo', dateStyle: 'short' }).format(date);
}

function formatRanking(ranking, title, limit = Infinity) {
  if (!ranking.length) return `📊 ${title}\nTodavía no hay participantes registrados.`;
  const rows = ranking.slice(0, limit).map((row, index) =>
    `${index + 1}. ${row.name} — ${row.points} ${row.points === 1 ? 'punto' : 'puntos'}`
  );
  return `📊 *${title}*\n\n${rows.join('\n')}`;
}

function getCommand(text) {
  const trimmed = text?.trim();
  if (!trimmed?.startsWith('!')) return null;
  const [name, ...args] = trimmed.split(/\s+/);
  return { name: name.toLowerCase(), args, raw: trimmed };
}

const HELP = `🤖 *Comandos disponibles*

*Rankings*
!diario — ranking de hoy
!diario DD/MM/YYYY — ranking diario histórico
!global — ranking global
!global DD/MM/YYYY — global acumulado hasta esa fecha
!top10 — diez primeros del ranking global
!semanal — semana actual
!semanal DD/MM/YYYY — semana que comenzó ese lunes
!mes — mes actual
!mes MM/YYYY — mes histórico
!año — año actual
!podio diario|semanal|mensual|anual|global — podio actual

*Información*
!mis puntos — tus puntos de hoy y acumulados
!historial — todos tus mensajes contabilizados
!record — récord histórico de puntos en un día
!racha — récord de días consecutivos con puntos
!ganadores — historial de ganadores diarios, semanales, mensuales y anuales
!estadisticas grupo — estadísticas generales del grupo
!errores — últimos errores técnicos (administrador)
!limpiarerrores confirmar — limpiar errores (administrador)
!sugerencias [propuesta] — enviar una sugerencia al administrador
!denunciar [motivo] — enviar una denuncia privada al administrador
!exportar — generar Excel con los datos del grupo (administrador)
!reiniciar — reinicio controlado del bot (administrador)
!participantes — participantes, puntos y estado
!estado — estado de la información registrada
!configuracion — configuración general
!silencio — activar/desactivar bienvenidas y felicitaciones (administrador)
!silencioranking — activar/desactivar rankings automáticos (administrador)
!info — información del bot
!reglas — reglas de conteo y rankings
!ayuda — muestra esta ayuda

Las fechas se interpretan en horario de Uruguay.`;

const RULES = `📜 *Reglas del contador*

• Cada mensaje válido que contenga 💩 suma un punto, aunque tenga varios emojis.
• Cuentan textos, respuestas y captions de fotos o videos.
• No cuentan reacciones, documentos, audios ni mensajes reenviados.
• Los mensajes propios del bot y las bienvenidas no suman.
• Los puntos se registran al enviar y no se descuentan si el mensaje se elimina.
• El ranking diario cierra a las 23:59, hora de Uruguay.
• El semanal va de lunes a domingo; el mensual y anual siguen el calendario.
• En empates de puntos, prevalece quien alcanzó antes su puntuación final.`;

export async function handleGroupCommand(socket, rawMessage) {
  const groupJid = rawMessage?.key?.remoteJid;
  if (!groupJid?.endsWith('@g.us') || (config.groupJid && groupJid !== config.groupJid)) return false;
  if (rawMessage.key.fromMe) return false;
  const senderJid = normalizeJid(rawMessage.key.participant);
  if (!senderJid) return false;
  const parsed = getCommand(extractText(rawMessage));
  if (!parsed) return false;

  const { name, args } = parsed;
  const today = todayMontevideo();
  let response;
  let responseMessages;

  try {
    if (name === '!silencio' || name === '!silencioranking') {
      if (args.length !== 0) {
        response = `Uso: ${name}`;
      } else if (!config.adminJid) {
        response = 'El administrador principal todavía no está configurado. Este comando permanece bloqueado por seguridad.';
      } else if (!isMainAdmin(senderJid, config.adminJid)) {
        response = '⛔ Este comando está reservado al administrador principal.';
      } else {
        const enabled = await toggleGroupSetting(groupJid, name === '!silencio' ? 'automatic' : 'rankings', senderJid);
        response = name === '!silencio'
          ? `🔕 Silencio de mensajes automáticos ${enabled ? 'ACTIVADO' : 'DESACTIVADO'}. ${enabled ? 'Se omitirán bienvenidas, avisos de regreso y felicitaciones.' : 'Se volverán a enviar bienvenidas, avisos de regreso y felicitaciones.'} El conteo y los rankings no se modifican.`
          : `📊 Silencio de rankings automáticos ${enabled ? 'ACTIVADO' : 'DESACTIVADO'}. ${enabled ? 'Se pausarán las publicaciones diarias, globales, semanales, mensuales y anuales.' : 'Se reanudarán las publicaciones automáticas.'} El conteo y las consultas manuales siguen funcionando.`;
      }
    }
    else if (name === '!ayuda') response = HELP;
    else if (name === '!reglas') response = RULES;
    else if (['!diario', '!global', '!semanal', '!mes', '!año'].includes(name)) {
      const type = ({ '!diario': 'daily', '!global': 'global', '!semanal': 'weekly', '!mes': 'monthly', '!año': 'yearly' })[name];
      let date = today;
      if (args.length) {
        date = type === 'monthly' ? parseMonthMY(args[0]) : parseDateDMY(args[0]);
        if (!date || args.length !== 1) {
          response = type === 'monthly'
            ? 'Formato incorrecto. Usá !mes MM/YYYY (por ejemplo: !mes 03/2026).'
            : `Formato incorrecto. Usá ${name} DD/MM/YYYY (por ejemplo: ${name} 14/12/2026).`;
        }
      }
      if (!response) {
        if (type === 'weekly' && args.length && date.getUTCDay() !== 1) {
          response = 'La fecha indicada debe ser un lunes, porque identifica el inicio de la semana.';
        } else {
          const ranking = await getRanking(groupJid, type, date);
          const label = type === 'daily' ? `Diario — ${formatDate(date)}`
            : type === 'global' ? `Global al ${formatDate(date)}`
            : type === 'weekly' ? `Semanal — semana del ${formatDate(date)}`
            : type === 'monthly' ? `Mensual — ${new Intl.DateTimeFormat('es-UY', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date)}`
            : `Anual — ${date.getUTCFullYear()}`;
          response = formatRanking(ranking, label);
        }
      }
    } else if (name === '!top10') {
      response = formatRanking(await getRanking(groupJid, 'global', today), 'Top 10 global', 10);
    } else if (name === '!podio') {
      const period = args[0]?.toLowerCase();
      const types = { diario: 'daily', semanal: 'weekly', mensual: 'monthly', anual: 'yearly', global: 'global' };
      if (!types[period] || args.length !== 1) response = 'Uso: !podio diario|semanal|mensual|anual|global';
      else response = formatRanking(getPodium(await getRanking(groupJid, types[period], today)), `Podio ${period}`);
    } else if (name === '!mis' && args[0]?.toLowerCase() === 'puntos' && args.length === 1) {
      const summary = await getParticipantSummary(groupJid, senderJid, today);
      if (!summary.daily || !summary.global) response = 'Todavía no figurás en el registro de participantes.';
      else {
        const dailyPosition = (await getRanking(groupJid, 'daily', today)).findIndex((row) => row.jid === senderJid) + 1;
        const globalPosition = (await getRanking(groupJid, 'global', today)).findIndex((row) => row.jid === senderJid) + 1;
        response = `📌 *Tus puntos*\nHoy: ${summary.daily.points} (puesto ${dailyPosition})\nHistóricos: ${summary.global.points} (puesto ${globalPosition})\nMensajes contabilizados: ${summary.totalMessages}`;
      }
    } else if (name === '!participantes' && args.length === 0) {
      const participants = await getParticipants(groupJid);
      response = participants.length
        ? `👥 *Participantes*\n\n${participants.map((p, i) => `${i + 1}. ${p.name} — ${p.points} puntos — ${p.is_current ? 'actual' : 'antiguo'}`).join('\n')}`
        : 'Todavía no hay participantes registrados.';
    } else if (name === '!historial' && args.length === 0) {
      const history = await getMessageHistory(groupJid, senderJid);
      responseMessages = history.length
        ? buildHistoryMessages(history)
        : [{ text: '📜 Todavía no tenés mensajes contabilizados en el historial.' }];
    } else if (name === '!record' && args.length === 0) {
      const records = await getDailyRecord(groupJid, today.toISOString().slice(0, 10));
      if (!records.length) response = '🏅 Todavía no hay puntos registrados para establecer un récord diario.';
      else {
        const best = records[0].points;
        const lines = records.map((item) =>
          '• ' + item.name + ' — ' + item.points + ' puntos — ' + formatDate(new Date(String(item.local_date).slice(0, 10) + 'T12:00:00Z'))
        );
        responseMessages = chunkTextLines(lines).map((chunk, index) => ({
          text: '🏅 *Récord histórico diario: ' + best + (best === 1 ? ' punto*' : ' puntos*') +
            (index ? ' (continuación ' + (index + 1) + ')' : '') + '\n\n' + chunk
        }));
      }
    } else if (name === '!racha' && args.length === 0) {
      const streak = await getLongestStreak(groupJid);
      if (!streak.days) response = '🔥 Todavía no hay rachas registradas.';
      else {
        const lines = streak.winners.map((winner) =>
          '• ' + winner.name + ' — ' + winner.days + (winner.days === 1 ? ' día' : ' días') +
          ' (' + formatDate(new Date(winner.start + 'T12:00:00Z')) + ' al ' +
          formatDate(new Date(winner.end + 'T12:00:00Z')) + ')'
        );
        responseMessages = chunkTextLines(lines, 3000).map((chunk, index) => ({
          text: '🔥 *Récord de racha: ' + streak.days + (streak.days === 1 ? ' día*' : ' días*') +
            (index ? ' (continuación ' + (index + 1) + ')' : '') + '\n' + chunk
        }));
      }
    } else if (name === '!ganadores' && args.length === 0) {
      responseMessages = buildWinnerHistoryMessages(await getWinnerHistory(groupJid, today.toISOString().slice(0, 10)));
    } else if (name === '!estadisticas' && args.length === 1 && args[0].toLowerCase() === 'grupo') {
      const todayKey = today.toISOString().slice(0, 10);
      const stats = await getGroupStatistics(groupJid, todayKey);
      const activeDate = stats.mostActiveDay
        ? formatDate(new Date(stats.mostActiveDay.day + 'T12:00:00Z')) + ' (' + stats.mostActiveDay.points + ' puntos)'
        : 'sin actividad';
      response = '📈 *Estadísticas del grupo*' +
        '\nPuntos contabilizados: ' + stats.totalMessages +
        '\nParticipantes registrados: ' + stats.registeredParticipants +
        '\nIntegrantes actuales: ' + stats.currentParticipants +
        '\nParticipantes con puntos: ' + stats.participantsWithPoints +
        '\nDía más activo: ' + activeDate +
        '\nPromedio diario desde el primer punto: ' + stats.averagePerDay +
        '\nPrimer día de actividad: ' + (stats.firstDay ? formatDate(new Date(stats.firstDay + 'T12:00:00Z')) : 'sin actividad') +
        '\nRécord diario: ' + stats.dailyRecord + ' puntos';
    } else if (name === '!sugerencias' || name === '!denunciar') {
      const message = parsed.raw.replace(/^\S+\s*/, '').trim();
      if (!message) {
        response = name === '!sugerencias'
          ? 'Uso: !sugerencias [escribí tu propuesta]'
          : 'Uso: !denunciar [describí el motivo]';
      } else if (message.length > 3000) {
        response = 'El texto es demasiado largo. El máximo permitido es de 3000 caracteres.';
      } else {
        const feedbackType = name === '!sugerencias' ? 'suggestion' : 'report';
        const saved = await createFeedback(groupJid, senderJid, feedbackType, message);
        if (!config.adminJid) {
          response = 'Tu mensaje quedó guardado, pero el administrador todavía no está configurado para recibir avisos privados.';
        } else {
          const heading = feedbackType === 'suggestion' ? '💡 Nueva sugerencia' : '🚩 Nueva denuncia';
          try {
            await socket.sendMessage(config.adminJid, {
              text: heading + '\nGrupo: ' + ((await getGroupOverview(groupJid)).group_subject ?? groupJid) +
                '\nDe: ' + saved.displayName +
                '\nFecha: ' + formatUruguayTimestamp(saved.createdAt) +
                '\n\n' + message
            });
            await markFeedbackNotified(saved.id);
            response = feedbackType === 'suggestion'
              ? '✅ Tu sugerencia quedó registrada y fue enviada en privado al administrador.'
              : '✅ Tu denuncia quedó registrada y fue enviada en privado al administrador.';
          } catch (notificationError) {
            await markFeedbackNotificationFailed(saved.id, notificationError);
            await recordBotError(groupJid, 'feedback_notification', notificationError, { feedbackId: saved.id });
            response = 'Tu mensaje quedó guardado, pero no se pudo entregar la notificación privada al administrador. El fallo quedó registrado.';
          }
        }
      }
    } else if (name === '!reiniciar') {
      if (args.length !== 0) response = 'Uso: !reiniciar';
      else if (!config.adminJid || !isMainAdmin(senderJid, config.adminJid)) {
        response = '⛔ Este comando está reservado al administrador principal.';
      } else if (restartScheduled) {
        response = '♻️ Ya hay un reinicio controlado programado.';
      } else {
        await recordAdminEvent(groupJid, senderJid, 'controlled_restart', { requestedAt: new Date().toISOString() });
        await enqueueAdminNotification(config.adminJid, groupJid, 'restart_completed', '♻️ El administrador solicitó un reinicio controlado. El bot volverá a conectarse y conservará los datos de PostgreSQL.');
        restartScheduled = true;
        response = '♻️ Reinicio controlado solicitado. Los datos guardados en PostgreSQL se conservarán.';
      }
    } else if (name === '!exportar') {
      if (args.length !== 0) response = 'Uso: !exportar';
      else if (!config.adminJid || !isMainAdmin(senderJid, config.adminJid)) {
        response = '⛔ Este comando está reservado al administrador principal.';
      } else {
        const todayKey = today.toISOString().slice(0, 10);
        const [participants, globalRanking, publications, messages, dailyRecords, streak, stats] = await Promise.all([
          getParticipants(groupJid),
          getRanking(groupJid, 'global', today),
          getExportPublications(groupJid),
          getExportMessages(groupJid),
          getDailyRecord(groupJid, todayKey),
          getLongestStreak(groupJid),
          getGroupStatistics(groupJid, todayKey)
        ]);
        const workbook = await buildGroupExport({
          participants, globalRanking, publications, messages, dailyRecords, streak, stats
        });
        await socket.sendMessage(groupJid, {
          document: workbook,
          mimetype: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          fileName: 'contador-cacas-' + todayKey + '.xlsx'
        });
        response = '📊 Exportación Excel generada con las seis hojas solicitadas.';
      }
    } else if (name === '!errores') {
      if (args.length !== 0) response = 'Uso: !errores';
      else if (!config.adminJid || !isMainAdmin(senderJid, config.adminJid)) {
        response = '⛔ Este comando está reservado al administrador principal.';
      } else {
        const errors = await getRecentBotErrors(groupJid, 20);
        if (!errors.length) response = '✅ No hay errores técnicos registrados para este grupo.';
        else {
          const lines = errors.map((item) =>
            '• ' + formatUruguayTimestamp(item.createdAt) + ' — ' + item.operation +
            ': ' + item.message.replace(/\s+/g, ' ').slice(0, 500)
          );
          responseMessages = chunkTextLines(lines, 3000).map((chunk, index) => ({
            text: '🛠️ *Últimos errores técnicos*' +
              (index ? ' (continuación ' + (index + 1) + ')' : '') + '\n\n' + chunk
          }));
        }
      }
    } else if (name === '!limpiarerrores') {
      if (!config.adminJid || !isMainAdmin(senderJid, config.adminJid)) {
        response = '⛔ Este comando está reservado al administrador principal.';
      } else if (args.length === 0) {
        response = '⚠️ Para confirmar la limpieza, enviá exactamente: !limpiarerrores confirmar';
      } else if (args.length !== 1 || args[0].toLowerCase() !== 'confirmar') {
        response = 'Uso: !limpiarerrores confirmar';
      } else {
        await clearBotErrors(groupJid, senderJid);
        response = '🧹 Historial de errores técnicos limpiado. Los puntos, participantes, rankings y publicaciones no fueron modificados.';
      }
    } else if (name === '!estado' && args.length === 0) {
      const [overview, lastPublication] = await Promise.all([
        getGroupOverview(groupJid),
        getLastPublication(groupJid)
      ]);
      const publicationText = lastPublication
        ? lastPublication.type + ' (' + lastPublication.periodKey + ') — ' + lastPublication.status +
          (lastPublication.publishedAt ? ', ' + formatUruguayTimestamp(lastPublication.publishedAt) : '')
        : 'ninguna registrada';
      response = `ℹ️ *Estado del contador*\nConexión: ${socket.user?.id ? 'conectado' : 'desconectado'}\nGrupo: ${overview.group_subject ?? groupJid}\nMensajes contabilizados: ${overview.counted_messages}\nParticipantes registrados: ${overview.registered_participants}\nÚltimo mensaje contado: ${overview.last_message_at ? formatUruguayTimestamp(overview.last_message_at) : 'ninguno'}\nÚltima publicación: ${publicationText}`;
    } else if (name === '!configuracion' && args.length === 0) {
      const [overview, settings] = await Promise.all([getGroupOverview(groupJid), getGroupSettings(groupJid)]);
      response = `⚙️ *Configuración*\nZona horaria: America/Montevideo\nPublicación diaria: 23:59\nGrupo: ${overview.group_subject ?? groupJid}\nSilencio automático: ${settings.silenceAutomatic ? 'activado' : 'desactivado'}\nSilencio de rankings: ${settings.silenceRankings ? 'activado' : 'desactivado'}`;
    } else if (name === '!info' && args.length === 0) {
      const overview = await getGroupOverview(groupJid);
      response = `🤖 *Bot contador de 💩*\nVersión: 0.1.0 (en desarrollo)\nGrupo: ${overview.group_subject ?? 'configurado'}\nInicio del conteo: ${overview.first_message_at ? formatUruguayTimestamp(overview.first_message_at) : 'sin actividad'}\nMensajes contabilizados: ${overview.counted_messages}\nFunciones: conteo, historial, récords, rachas, sugerencias y denuncias\nRankings: diario, global, semanal, mensual y anual\nHorario: Uruguay (America/Montevideo), 23:59 para publicaciones automáticas`;
    } else {
      return false;
    }

    const outgoing = responseMessages ?? [{ text: response }];
    for (let index = 0; index < outgoing.length; index += 1) {
      await socket.sendMessage(groupJid, { text: outgoing[index].text }, index === 0 ? { quoted: rawMessage } : {});
    }
    const shouldRestart = restartScheduled;
    restartScheduled = false;
    return shouldRestart ? 'restart' : true;
  } catch (error) {
    console.error('Error ejecutando comando', name, error);
    await recordBotError(groupJid, 'command:' + name, error, { senderJid });
    await notifyAdmin(socket, groupJid, 'command_error', '⚠️ Falló el comando ' + name + ': ' + String(error?.message ?? error).slice(0, 1200));
    await socket.sendMessage(groupJid, { text: 'No pude completar ese comando por un error interno. El problema quedó registrado en los logs.' }, { quoted: rawMessage });
    return true;
  }
}
