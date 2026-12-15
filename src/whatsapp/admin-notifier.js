import { config } from '../config.js';
import {
  enqueueAdminNotification,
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

  try {
    const pending = await import('../db/diagnostics.js');
    const notifications = await pending.getPendingAdminNotifications(config.adminJid, 10);
    const current = notifications.find((item) => item.id === notificationId);
    if (!current) return false;
    await socket.sendMessage(config.adminJid, { text: current.message });
    await markAdminNotificationSent(notificationId);
    return true;
  } catch (error) {
    await markAdminNotificationFailed(notificationId, error);
    await recordBotError(groupJid, 'admin_notification_delivery', error, { notificationId, eventType });
    return false;
  }
}
