import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";

const SEEN_KEY = "ff_seen_admin_notifs";
const REMINDER_ID_KEY = "ff_daily_reminder_notif_id";

let configured = false;

export async function initNotifications(): Promise<boolean> {
  try {
    if (!configured) {
      Notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: true,
          shouldSetBadge: false,
        }),
      });
      configured = true;
    }

    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("focus_timer", {
        name: "Focus Timer Alerts",
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 220, 120, 220],
        sound: "default",
      });
      await Notifications.setNotificationChannelAsync("study_reminder", {
        name: "Daily Study Reminders",
        importance: Notifications.AndroidImportance.DEFAULT,
        sound: "default",
      });
      await Notifications.setNotificationChannelAsync("admin_alerts", {
        name: "FocusFlow Announcements",
        importance: Notifications.AndroidImportance.HIGH,
        sound: "default",
      });
    }

    const perm = await Notifications.getPermissionsAsync();
    if (perm.status !== "granted") {
      const req = await Notifications.requestPermissionsAsync();
      return req.status === "granted";
    }
    return true;
  } catch {
    return false;
  }
}

export async function scheduleTimerNotification(seconds: number, title: string, body: string): Promise<string | null> {
  if (seconds < 3) return null;
  try {
    const ok = await initNotifications();
    if (!ok) return null;
    return await Notifications.scheduleNotificationAsync({
      content: { title, body, sound: true },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: Math.round(seconds),
        channelId: "focus_timer",
      },
    });
  } catch {
    return null;
  }
}

export async function cancelScheduledNotification(id?: string | null) {
  if (!id) return;
  try {
    await Notifications.cancelScheduledNotificationAsync(id);
  } catch {}
}

export async function syncDailyReminderNotification(enabled: boolean, hhmm = "20:00") {
  try {
    const prevId = await AsyncStorage.getItem(REMINDER_ID_KEY);
    if (prevId) {
      await Notifications.cancelScheduledNotificationAsync(prevId).catch(() => {});
      await AsyncStorage.removeItem(REMINDER_ID_KEY);
    }
    if (!enabled) return;
    const ok = await initNotifications();
    if (!ok) return;
    const [hStr, mStr] = hhmm.split(":");
    const hour = Math.min(23, Math.max(0, Number(hStr) || 20));
    const minute = Math.min(59, Math.max(0, Number(mStr) || 0));
    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: "Time for a FocusFlow session",
        body: "Keep your study streak alive — even one 25-minute block counts.",
        sound: true,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour,
        minute,
        channelId: "study_reminder",
      },
    });
    await AsyncStorage.setItem(REMINDER_ID_KEY, id);
  } catch {}
}

export async function presentAdminNotifications(
  rows: Array<{ id: number; title: string; body: string; is_read?: number; category?: string }>
) {
  if (!rows.length) return;
  try {
    const raw = await AsyncStorage.getItem(SEEN_KEY);
    const seen = new Set<number>(raw ? JSON.parse(raw) : []);
    const unseen = rows.filter((r) => !r.is_read && !seen.has(r.id));
    if (!unseen.length) return;

    const ok = await initNotifications();
    if (ok) {
      for (const n of unseen.slice(0, 3)) {
        await Notifications.scheduleNotificationAsync({
          content: {
            title: n.title,
            body: n.body,
            data: { category: n.category || "announcement", notificationId: n.id },
            sound: true,
          },
          trigger: null,
        }).catch(() => {});
      }
    }
    for (const r of unseen) seen.add(r.id);
    const trimmed = Array.from(seen).slice(-80);
    await AsyncStorage.setItem(SEEN_KEY, JSON.stringify(trimmed));
  } catch {}
}
