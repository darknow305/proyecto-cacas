import test from 'node:test';
import assert from 'node:assert/strict';

const enabled = Boolean(process.env.DATABASE_URL);

test('integra consultas, analítica, silencios, feedback y publicaciones en PostgreSQL', { skip: !enabled }, async () => {
  const { query, closeDatabase } = await import('../src/db/index.js');
  const { getRanking, getParticipantSummary, toggleGroupSetting, getGroupSettings, getGroupOverview } = await import('../src/db/queries.js');
  const { getMessageHistory, getDailyRecord, getLongestStreak, getGroupStatistics, getWinnerHistory } = await import('../src/db/analytics.js');
  const { createFeedback, markFeedbackNotified } = await import('../src/db/feedback.js');
  const { recordBotError, getRecentBotErrors, clearBotErrors, getLastPublication, enqueueAdminNotification, getPendingAdminNotifications, markAdminNotificationSent, markAdminNotificationFailed } = await import('../src/db/diagnostics.js');
  const { claimPublication, claimRetryablePublications, advancePublication, markPublicationSent, markPublicationFailed } = await import('../src/db/publications.js');
  const { getExportMessages, getExportPublications } = await import('../src/db/export.js');
  const { getLastWhatsAppConnection, markWhatsAppConnected } = await import('../src/db/recovery.js');
  const { syncGroupMembers, registerJoinedParticipant, markParticipantLeft } = await import('../src/db/participants.js');
  const { getParticipants } = await import('../src/db/queries.js');
  const { notifyAdmin } = await import('../src/whatsapp/admin-notifier.js');
  const groupJid = 'ci-integration@g.us';
  const ana = 'ana@s.whatsapp.net';
  const bob = 'bob@s.whatsapp.net';
  const cora = 'cora@s.whatsapp.net';

  try {
    await query('DELETE FROM groups WHERE jid = $1', ['rollback-integration@g.us']);
    await query('DELETE FROM bot_errors WHERE group_jid = $1', [groupJid]);
    await query('DELETE FROM groups WHERE jid = $1', [groupJid]);
    await query('INSERT INTO groups (jid, subject) VALUES ($1, $2)', [groupJid, 'Grupo de integración']);

    for (const [jid, name] of [[ana, 'Ana'], [bob, 'Bob'], [cora, 'Cora']]) {
      await query(
        'INSERT INTO participants (group_jid, participant_jid, display_name) VALUES ($1, $2, $3)',
        [groupJid, jid, name]
      );
    }

    await syncGroupMembers(groupJid, 'Grupo sincronizado', [
      { id: 'ana:4@s.whatsapp.net', name: 'Ana actualizada' },
      { id: cora, name: 'Cora' }
    ]);
    let syncedParticipants = await getParticipants(groupJid);
    assert.equal(syncedParticipants.find((item) => item.jid === bob).is_current, false);
    assert.equal(syncedParticipants.find((item) => item.jid === ana).name, 'Ana actualizada');
    const returnStatus = await registerJoinedParticipant(groupJid, bob, 'Bob regresó');
    assert.deepEqual(returnStatus, { known: true, wasAway: true });
    syncedParticipants = await getParticipants(groupJid);
    assert.equal(syncedParticipants.find((item) => item.jid === bob).is_current, true);
    assert.equal(syncedParticipants.find((item) => item.jid === bob).name, 'Bob regresó');
    await markParticipantLeft(groupJid, bob);
    assert.equal((await getParticipants(groupJid)).find((item) => item.jid === bob).is_current, false);
    await registerJoinedParticipant(groupJid, bob, 'Bob');
    await registerJoinedParticipant(groupJid, ana, 'Ana');

    const messages = [
      [ana, 'a1', '2026-11-23T14:00:00Z', '2026-11-23'],
      [ana, 'a2', '2026-11-23T14:01:00Z', '2026-11-23'],
      [ana, 'a3', '2026-11-24T14:00:00Z', '2026-11-24'],
      [ana, 'a4', '2026-11-24T14:01:00Z', '2026-11-24'],
      [ana, 'a5', '2026-11-25T14:00:00Z', '2026-11-25'],
      [bob, 'b1', '2026-11-23T14:00:00Z', '2026-11-23'],
      [bob, 'b2', '2026-11-23T14:01:00Z', '2026-11-23'],
      [bob, 'b3', '2026-11-23T14:02:00Z', '2026-11-23'],
      [bob, 'b4', '2026-11-24T14:03:00Z', '2026-11-24'],
      [cora, 'c1', '2026-11-23T14:00:00Z', '2026-11-23'],
      [cora, 'c2', '2026-11-23T14:01:00Z', '2026-11-23'],
      [cora, 'c3', '2026-11-23T14:02:00Z', '2026-11-23']
    ];
    for (const [jid, id, sentAt, localDate] of messages) {
      await query(
        `INSERT INTO counted_messages
           (group_jid, participant_jid, whatsapp_message_id, sent_at, local_date, message_kind)
         VALUES ($1, $2, $3, $4, $5::date, 'text')`,
        [groupJid, jid, id, sentAt, localDate]
      );
    }

    const daily = await getRanking(groupJid, 'daily', new Date('2026-11-23T12:00:00Z'));
    assert.equal(daily[0].name, 'Bob');
    assert.equal(daily[0].points, 3);
    const summary = await getParticipantSummary(groupJid, ana, new Date('2026-11-24T12:00:00Z'));
    assert.equal(summary.daily.points, 2);
    assert.equal(summary.global.points, 4);
    assert.equal(summary.totalMessages, 5);
    const history = await getMessageHistory(groupJid, ana);
    assert.equal(history.length, 5);
    assert.ok(new Date(history[0].sentAt) < new Date(history[4].sentAt));

    const records = await getDailyRecord(groupJid, '2026-12-01');
    assert.equal(records[0].points, 3);
    assert.deepEqual(new Set(records.map((row) => row.name)), new Set(['Bob', 'Cora']));

    const streak = await getLongestStreak(groupJid);
    assert.equal(streak.days, 3);
    assert.equal(streak.winners[0].name, 'Ana');

    const openPeriods = await getWinnerHistory(groupJid, '2026-11-26');
    assert.ok(openPeriods.every((item) => item.type === 'daily'));
    const winners = await getWinnerHistory(groupJid, '2027-01-01');
    const dailyTie = winners.find((item) => item.type === 'daily' && item.period === '2026-11-23');
    assert.deepEqual(new Set(dailyTie.winners.map((winner) => winner.name)), new Set(['Bob', 'Cora']));
    assert.equal(winners.find((item) => item.type === 'weekly' && item.period === '2026-11-23').winners[0].name, 'Ana');
    assert.equal(winners.find((item) => item.type === 'monthly' && item.period === '2026-11').winners[0].name, 'Ana');
    assert.equal(winners.find((item) => item.type === 'yearly' && item.period === '2026').winners[0].name, 'Ana');

    const stats = await getGroupStatistics(groupJid, '2026-11-26');
    assert.equal(stats.totalMessages, 12);
    assert.equal(stats.registeredParticipants, 3);
    assert.equal(stats.dailyRecord, 3);

    assert.equal(await toggleGroupSetting(groupJid, 'rankings', 'admin@s.whatsapp.net'), true);
    assert.equal((await getGroupSettings(groupJid)).silenceRankings, true);
    assert.equal(await toggleGroupSetting(groupJid, 'rankings', 'admin@s.whatsapp.net'), false);

    assert.equal(await getLastWhatsAppConnection(groupJid), null);
    const checkpoint = new Date('2026-11-26T12:00:00Z');
    await markWhatsAppConnected(groupJid, checkpoint);
    assert.equal(new Date(await getLastWhatsAppConnection(groupJid)).toISOString(), checkpoint.toISOString());

    const overview = await getGroupOverview(groupJid);
    assert.equal(overview.group_subject, 'Grupo de integración');

    const feedback = await createFeedback(groupJid, ana, 'suggestion', 'Agregar un comando de prueba');
    assert.ok(feedback.id);
    await markFeedbackNotified(feedback.id);

    await recordBotError(groupJid, 'integration_test', new Error('Error de prueba'));
    assert.equal((await getRecentBotErrors(groupJid)).length, 1);
    await clearBotErrors(groupJid, 'admin@s.whatsapp.net');
    assert.equal((await getRecentBotErrors(groupJid)).length, 0);

    const failedDelivery = await notifyAdmin({
      user: { id: 'bot@s.whatsapp.net' },
      sendMessage: async () => { throw new Error('WhatsApp no disponible'); }
    }, groupJid, 'integration_failure', 'Aviso que debe reintentarse');
    assert.equal(failedDelivery, false);
    assert.equal((await getPendingAdminNotifications('admin@s.whatsapp.net')).some(
      (item) => item.message === 'Aviso que debe reintentarse'
    ), false);
    assert.equal((await getRecentBotErrors(groupJid)).some(
      (item) => item.operation === 'admin_notification_delivery'
    ), true);

    const notificationId = await enqueueAdminNotification('admin@s.whatsapp.net', groupJid, 'test', 'Aviso de prueba');
    assert.equal((await getPendingAdminNotifications('admin@s.whatsapp.net')).some((item) => item.id === notificationId), true);
    await markAdminNotificationSent(notificationId);
    const privateMessages = [];
    const notified = await notifyAdmin({
      user: { id: 'bot@s.whatsapp.net' },
      sendMessage: async (jid, payload) => privateMessages.push({ jid, text: payload.text })
    }, groupJid, 'integration_test', 'Aviso privado de prueba');
    assert.equal(notified, true);
    assert.equal(privateMessages.at(-1).jid, 'admin@s.whatsapp.net');
    assert.equal(privateMessages.at(-1).text, 'Aviso privado de prueba');

    const failedNotificationId = await enqueueAdminNotification(
      'admin@s.whatsapp.net', groupJid, 'test_failure', 'Aviso con fallo simulado'
    );
    await markAdminNotificationFailed(failedNotificationId, new Error('fallo simulado'));
    assert.equal(
      (await getPendingAdminNotifications('admin@s.whatsapp.net')).some((item) => item.id === failedNotificationId),
      false
    );
    await query(
      'UPDATE admin_notifications SET last_attempt_at = NOW() - INTERVAL \'31 seconds\' WHERE id = $1',
      [failedNotificationId]
    );
    assert.equal(
      (await getPendingAdminNotifications('admin@s.whatsapp.net')).some((item) => item.id === failedNotificationId),
      true
    );
    await query('UPDATE admin_notifications SET attempts = 5 WHERE id = $1', [failedNotificationId]);
    assert.equal(
      (await getPendingAdminNotifications('admin@s.whatsapp.net')).some((item) => item.id === failedNotificationId),
      false
    );

    const publication = await claimPublication(groupJid, 'daily', '2026-11-23', { messages: [{ text: 'ranking' }] });
    assert.ok(publication.id);
    await advancePublication(publication.id, 1);
    await markPublicationSent(publication.id);
    assert.equal((await getLastPublication(groupJid)).status, 'sent');

    // Las publicaciones fallidas esperan antes de reintentarse y se detienen tras cinco intentos.
    const retryPublication = await claimPublication(groupJid, 'daily', '2026-11-24', {
      messages: [{ text: 'ranking de reintento' }]
    });
    assert.ok(retryPublication.id);
    await markPublicationFailed(retryPublication.id, new Error('fallo simulado'));
    for (let attempt = 2; attempt <= 5; attempt += 1) {
      assert.deepEqual(await claimRetryablePublications(groupJid, 5), []);
      await query(
        'UPDATE ranking_publications SET locked_at = NOW() - INTERVAL \'31 seconds\' WHERE id = $1',
        [retryPublication.id]
      );
      const retryable = await claimRetryablePublications(groupJid, 5);
      assert.equal(retryable.length, 1);
      assert.equal(retryable[0].id, retryPublication.id);
      await markPublicationFailed(retryPublication.id, new Error('fallo simulado'));
    }
    const attempts = await query(
      'SELECT attempts FROM ranking_publications WHERE id = $1',
      [retryPublication.id]
    );
    assert.equal(attempts.rows[0].attempts, 5);
    assert.deepEqual(await claimRetryablePublications(groupJid, 5), []);
    assert.equal(await claimPublication(groupJid, 'daily', '2026-11-24', {
      messages: [{ text: 'ranking de reintento' }]
    }), null);

    assert.equal((await getExportMessages(groupJid)).length, 12);
    assert.equal((await getExportPublications(groupJid)).length, 2);

    // La misma entrega simultánea (notify + recuperación) debe sumar un único punto.
    const { recordCountableMessage, getGroupMessageCount } = await import('../src/db/messages.js');
    const concurrentMessage = {
      groupJid,
      participantJid: ana,
      messageId: 'concurrent-duplicate',
      sentAt: new Date('2026-11-26T13:00:00Z'),
      kind: 'text'
    };
    const participant = { displayName: 'Ana', phoneNumber: null };
    const duplicateResults = await Promise.all(
      Array.from({ length: 20 }, () => recordCountableMessage(concurrentMessage, participant))
    );
    assert.equal(duplicateResults.filter((result) => result.counted).length, 1);
    assert.equal(await getGroupMessageCount(groupJid), 13);

    // Mensajes distintos del mismo participante, procesados en paralelo, no se pierden.
    const distinctResults = await Promise.all(
      ['concurrent-a', 'concurrent-b'].map((messageId) => recordCountableMessage({
        ...concurrentMessage,
        messageId,
        sentAt: new Date('2026-11-26T13:01:00Z')
      }, participant))
    );
    assert.equal(distinctResults.filter((result) => result.counted).length, 2);
    assert.equal(await getGroupMessageCount(groupJid), 15);

    // La fecha del ranking debe usar Uruguay, no la zona horaria del servidor.
    const uruguayBoundary = await recordCountableMessage({
      ...concurrentMessage,
      messageId: 'uruguay-midnight-boundary',
      sentAt: new Date('2026-11-27T02:30:00Z')
    }, participant);
    assert.equal(uruguayBoundary.counted, true);
    const boundaryDate = await query(
      'SELECT local_date::text AS local_date FROM counted_messages WHERE group_jid = $1 AND whatsapp_message_id = $2',
      [groupJid, 'uruguay-midnight-boundary']
    );
    assert.equal(boundaryDate.rows[0].local_date, '2026-11-26');

    // Si falla el INSERT del mensaje, el grupo y el participante creados
    // dentro de la misma operación deben revertirse también.
    await assert.rejects(recordCountableMessage({
      groupJid: 'rollback-integration@g.us',
      participantJid: 'rollback-user@s.whatsapp.net',
      messageId: 'rollback-message',
      sentAt: new Date('2026-11-26T13:02:00Z'),
      kind: null
    }, { displayName: 'Rollback', phoneNumber: null }));
    const rollbackState = await query(
      `SELECT
         (SELECT COUNT(*)::int FROM groups WHERE jid = $1) AS groups,
         (SELECT COUNT(*)::int FROM participants WHERE group_jid = $1) AS participants,
         (SELECT COUNT(*)::int FROM counted_messages WHERE group_jid = $1) AS messages`,
      ['rollback-integration@g.us']
    );
    assert.deepEqual(rollbackState.rows[0], { groups: 0, participants: 0, messages: 0 });

    // Un mensaje histórico recuperado no debe marcar como actual a quien ya salió.
    await markParticipantLeft(groupJid, bob);
    const recoveredAfterDeparture = await recordCountableMessage({
      ...concurrentMessage,
      participantJid: bob,
      messageId: 'recovered-after-departure',
      sentAt: new Date('2026-11-26T13:03:00Z')
    }, { displayName: 'Bob', phoneNumber: null });
    assert.equal(recoveredAfterDeparture.counted, true);
    assert.equal((await getParticipants(groupJid)).find((item) => item.jid === bob).is_current, false);
    const rejoined = await registerJoinedParticipant(groupJid, bob, 'Bob');
    assert.deepEqual(rejoined, { known: true, wasAway: true });
    assert.equal((await getParticipants(groupJid)).find((item) => item.jid === bob).is_current, true);

    const unknownFormer = 'former-member@s.whatsapp.net';
    await recordCountableMessage({
      ...concurrentMessage,
      participantJid: unknownFormer,
      messageId: 'recovered-unknown-former',
      sentAt: new Date('2026-11-26T13:04:00Z')
    }, { displayName: 'Exintegrante', phoneNumber: null, isHistorical: true });
    assert.equal(
      (await getParticipants(groupJid)).find((item) => item.jid === unknownFormer).is_current,
      false
    );

    await recordCountableMessage({
      ...concurrentMessage,
      messageId: 'recovered-old-name',
      sentAt: new Date('2026-11-26T13:05:00Z')
    }, { displayName: 'Ana antigua', phoneNumber: null, isHistorical: true });
    assert.equal((await getParticipants(groupJid)).find((item) => item.jid === ana).name, 'Ana');
  } finally {
    await query('DELETE FROM groups WHERE jid = $1', ['rollback-integration@g.us']);
    await query('DELETE FROM bot_errors WHERE group_jid = $1', [groupJid]);
    await query('DELETE FROM admin_notifications WHERE group_jid = $1', [groupJid]);
    await query('DELETE FROM admin_events WHERE group_jid = $1', [groupJid]);
    await query('DELETE FROM groups WHERE jid = $1', [groupJid]);
    await closeDatabase();
  }
});
