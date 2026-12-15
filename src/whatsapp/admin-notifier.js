import { config } from '../config.js';
import {
  enqueueAdminNotification,
  getPendingAdminNotifications,
  markAdminNotificationSent,
  markAdminNotificationFailed,
  recordBotError
} from '../db/diagnostics.js';

export async function notifyAdmin(socket, groupJid, eventType, message) {
  if (!config.adminJid) return false;
  let notificationId;
  try {
    notificationId = await enqueueAdminNotification(config.adminJid, groupJid, eventType, message);
  } catch (error) {
    await recordBotError(groupJid, 'admin_notification_queue', error, { eventType });
    return false;
  }
  if (!socket?.user?.id) return false;

  let sendingId = notificationId;
  try {
    let deliveredCurrent = false;
    while (!deliveredCurrent) {
      const notifications = await getPendingAdminNotifications(config.adminJid, 10);
      if (!notifications.length) break;
      for (const notification of notifications) {
        sendingId = notification.id;
        await socket.sendMessage(config.adminJid, { text: notification.message });
        await markAdminNotificationSent(notification.id);
        if (notification.id === notificationId) deliveredCurrent = true;
      }
    }
    return deliveredCurrent;
  } catch (error) {
    try {
      await markAdminNotificationFailed(sendingId, error);
    } catch (storageError) {
      console.error('No se pudo guardar el fallo de notificación privada:', storageError);
    }
    await recordBotError(groupJid, 'admin_notification_delivery', error, { notificationId: sendingId, eventType });
    return false;
  }
}
