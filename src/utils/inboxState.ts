/**
 * Local read-receipt tracking for 1:1 Inbox conversations.
 * Keyed per user UID and chatId so unread indicators persist across reloads
 * without requiring schema changes to Firestore security rules.
 */

const STORAGE_PREFIX = "bctab_inbox_read_";
const NOTIFY_PREF_KEY = "bctab_desktop_notifications";

export const CLASS_CHANNEL_ID = "class_channel";

export function getNotificationPref(): boolean {
  try {
    return localStorage.getItem(NOTIFY_PREF_KEY) === "on";
  } catch {
    return false;
  }
}

export function setNotificationPref(enabled: boolean) {
  try {
    localStorage.setItem(NOTIFY_PREF_KEY, enabled ? "on" : "off");
  } catch {
    // Ignore storage quota errors
  }
}

export function canUseBrowserNotifications(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export function sendBrowserNotification(title: string, body: string) {
  if (!canUseBrowserNotifications()) return;
  if (Notification.permission !== "granted") return;
  if (!getNotificationPref()) return;
  try {
    new Notification(title, { body });
  } catch {
    // Ignore notification restrictions in embedded frames
  }
}

export function getReadTimestamps(uid: string): Record<string, number> {
  if (!uid) return {};
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${uid}`);
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {};
  }
}

export function markConversationRead(uid: string, chatId: string, timestampMs = Date.now()) {
  if (!uid || !chatId) return;
  try {
    const current = getReadTimestamps(uid);
    const prev = current[chatId] || 0;
    if (timestampMs >= prev) {
      current[chatId] = timestampMs;
      localStorage.setItem(`${STORAGE_PREFIX}${uid}`, JSON.stringify(current));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function toMillis(ts: any): number {
  if (!ts) return 0;
  if (typeof ts.toMillis === "function") return ts.toMillis();
  if (typeof ts.seconds === "number") return ts.seconds * 1000;
  const parsed = new Date(ts).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function formatMessageTime(ts: any): string {
  const ms = toMillis(ts);
  if (!ms) return "";
  const date = new Date(ms);
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function formatInboxRelativeTime(ts: any): string {
  const ms = toMillis(ts);
  if (!ms) return "";
  const date = new Date(ms);
  const now = new Date();
  const isSameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (isSameDay) {
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate();

  if (isYesterday) return "Yesterday";

  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

export function formatDayLabel(ts: any): string {
  const ms = toMillis(ts);
  if (!ms) return "Recent";
  const date = new Date(ms);
  const now = new Date();
  const isSameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (isSameDay) return "Today";

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate();
  if (isYesterday) return "Yesterday";

  return date.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
}
