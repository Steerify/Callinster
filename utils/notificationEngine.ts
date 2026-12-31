import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import {
  BirthdayReminder,
  MyContact,
  NotificationRecord,
  UserMood,
} from "../types/callinster";
import {
  aiGetCountryPulse,
  aiPlanSpecialReminders,
  aiWriteNudges,
  CountryPulse,
  isAIEnabled,
  NudgeCopy,
  ReminderCandidate,
} from "./ai";
import {
  classifyRelationship,
  COUNTRY_TEMPLATES,
  fillTemplate,
  fitsOccasion,
  getOccasions,
  Occasion,
  occasionAffinity,
  pickTemplate,
} from "./occasions";
import { contactCountry, Country, detectHomeCountry, foreignCountries } from "./phoneCountry";
import { pickContactsForNotifications } from "./contactRotation";
import { buildInsights, getInteractions } from "./userInsights";
import { defaultVipPreference, getCadenceDays, getVipPreferences } from "./vipPreferences";

export const SMART_REMINDER_CHANNEL_ID = "call-notifications";
export const VIP_REMINDER_CHANNEL_ID = "vip-call-notifications";
export const VIP_NOTIFICATION_CATEGORY = "vip-call-actions";
export const VIP_ACTION_CALL = "vip-action-call";
export const VIP_ACTION_WHATSAPP = "vip-action-whatsapp";
export const VIP_ACTION_SNOOZE_1H = "vip-action-snooze-1h";

/**
 * Registers native action buttons directly on VIP heads-up & lock-screen notifications
 * so users can Call, WhatsApp, or Snooze 1h straight from outside the app.
 */
export async function registerVipNotificationCategory(): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    await Notifications.setNotificationCategoryAsync(VIP_NOTIFICATION_CATEGORY, [
      {
        identifier: VIP_ACTION_CALL,
        buttonTitle: "Call",
        options: { opensAppToForeground: true },
      },
      {
        identifier: VIP_ACTION_WHATSAPP,
        buttonTitle: "WhatsApp",
        options: { opensAppToForeground: true },
      },
      {
        identifier: VIP_ACTION_SNOOZE_1H,
        buttonTitle: "Snooze 1h",
        options: { opensAppToForeground: false },
      },
    ]);
  } catch (error) {
    console.warn("Could not register VIP notification category:", error);
  }
}

/**
 * Schedules a one-shot VIP snooze notification (works from inside or outside the app).
 */
export async function scheduleVipSnooze(params: {
  contactId?: string;
  contactName: string;
  contactPhone?: string;
  minutes: number;
  defaultApp?: string;
}): Promise<string | null> {
  try {
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync(VIP_REMINDER_CHANNEL_ID, {
        name: "VIP Call Notifications",
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      });
    }
    await registerVipNotificationCategory();
    const when = new Date(Date.now() + params.minutes * 60_000);
    const title = `⭐ VIP Reminder: ${params.contactName}`;
    const body =
      params.minutes >= 60
        ? "Snoozed reminder — tap to pick how to reach out."
        : `Snoozed for ${params.minutes}m — ready to reach out?`;
    const notificationId = await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: true,
        priority: Notifications.AndroidNotificationPriority.MAX,
        categoryIdentifier: VIP_NOTIFICATION_CATEGORY,
        data: {
          type: "vip-reminder",
          contactId: params.contactId,
          contactName: params.contactName,
          contact: params.contactPhone || "",
          app: params.defaultApp,
          vip: true,
          snoozed: true,
        },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: when,
        channelId: Platform.OS === "android" ? VIP_REMINDER_CHANNEL_ID : undefined,
      },
    });
    await recordNotificationEvent({
      id: `vip-snooze-${when.getTime()}-${params.contactId ?? params.contactName}`,
      notificationId,
      type: "vip-reminder",
      contactId: params.contactId,
      contactName: params.contactName,
      contactPhone: params.contactPhone,
      app: params.defaultApp,
      vip: true,
      title,
      body,
      scheduledFor: when.toISOString(),
      status: "pending",
      createdAt: new Date().toISOString(),
    });
    return notificationId;
  } catch (error) {
    console.warn("Could not schedule VIP snooze:", error);
    return null;
  }
}

const KEYS = {
  MOOD: "@callinster/user_mood",
  DAILY_ENABLED: "@callinster/daily_reminders_enabled",
  HOLIDAY_ENABLED: "@callinster/holiday_reminders_enabled",
  REMINDER_IDS: "@callinster/reminder_notification_ids",
  HISTORY: "@callinster/notification_history",
  AI_ENABLED: "@callinster/ai_reminders_enabled",
  AI_REMINDER_IDS: "@callinster/ai_reminder_notification_ids",
  AI_LAST_RUN: "@callinster/ai_reminders_last_run",
  AI_PERSONALIZATION: "@callinster/ai_personalization",
  VIP_REMINDER_IDS: "@callinster/vip_reminder_notification_ids",
  BIRTHDAY_REMINDER_IDS: "@callinster/birthday_reminder_notification_ids",
  NUDGES_PER_DAY: "@callinster/nudges_per_day",
  NUDGE_PLANS: "@callinster/nudge_plans",
  SMART_SYNC_SIG: "@callinster/smart_sync_signature",
  COUNTRY_PULSE: "@callinster/country_pulse",
};

export type MoodOption = {
  id: UserMood;
  label: string;
  shortLabel: string;
  icon: string;
  color: string;
  tagline: string;
};

export const MOOD_OPTIONS: MoodOption[] = [
  {
    id: "happy",
    label: "Upbeat & Social",
    shortLabel: "Upbeat",
    icon: "sunny",
    color: "#F59E0B",
    tagline: "Share good energy with your circle",
  },
  {
    id: "focused",
    label: "Busy & Focused",
    shortLabel: "Focused",
    icon: "flash",
    color: "#3B82F6",
    tagline: "Quick 60-second check-ins only",
  },
  {
    id: "stressed",
    label: "Need Support",
    shortLabel: "Low / Calm",
    icon: "leaf",
    color: "#10B981",
    tagline: "Gentle calls with comforting voices",
  },
  {
    id: "nostalgic",
    label: "Reflective",
    shortLabel: "Reflective",
    icon: "moon",
    color: "#8B5CF6",
    tagline: "Reconnect with people you miss",
  },
  {
    id: "celebratory",
    label: "Celebratory",
    shortLabel: "Celebrate",
    icon: "sparkles",
    color: "#EC4899",
    tagline: "Pass along warmth & milestones",
  },
];

export type HolidayContext = {
  id: string;
  title: string;
  emoji: string;
  prioritizeFamily: boolean;
  bannerSubtitle: string;
};

/**
 * Returns active holiday/seasonal context for a given date.
 * Includes multi-day festive windows (e.g., Christmas Dec 24-26, New Year Dec 31-Jan 2).
 */
export function getActiveHolidayContext(date: Date = new Date()): HolidayContext | null {
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const mmdd = `${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

  if (month === 12 && day >= 24 && day <= 26) {
    return {
      id: "christmas",
      title: day === 24 ? "Christmas Eve" : "Merry Christmas",
      emoji: "🎄",
      prioritizeFamily: true,
      bannerSubtitle: "Call family & friends to share warm holiday cheer",
    };
  }
  if ((month === 12 && day === 31) || (month === 1 && day <= 2)) {
    return {
      id: "new-year",
      title: month === 12 ? "New Year's Eve" : "Happy New Year",
      emoji: "✨",
      prioritizeFamily: true,
      bannerSubtitle: "Ring in the new year with people who matter most",
    };
  }
  if (mmdd === "02-14") {
    return {
      id: "valentines",
      title: "Valentine's Day",
      emoji: "❤️",
      prioritizeFamily: true,
      bannerSubtitle: "Send love & call someone special today",
    };
  }
  // Mother's Day (2nd Sunday of May)
  if (month === 5 && date.getDay() === 0 && day >= 8 && day <= 14) {
    return {
      id: "mothers-day",
      title: "Mother's Day",
      emoji: "💐",
      prioritizeFamily: true,
      bannerSubtitle: "Call Mom or a mother figure and make her day",
    };
  }
  // Father's Day (3rd Sunday of June)
  if (month === 6 && date.getDay() === 0 && day >= 15 && day <= 21) {
    return {
      id: "fathers-day",
      title: "Father's Day",
      emoji: "👔",
      prioritizeFamily: true,
      bannerSubtitle: "Take a moment to call Dad and catch up",
    };
  }
  // Thanksgiving (4th Thursday of November)
  if (month === 11 && date.getDay() === 4 && day >= 22 && day <= 28) {
    return {
      id: "thanksgiving",
      title: "Thanksgiving",
      emoji: "🍂",
      prioritizeFamily: true,
      bannerSubtitle: "Tell family and friends how grateful you are",
    };
  }
  if (mmdd === "10-01") {
    return {
      id: "independence",
      title: "Celebration Day",
      emoji: "🎉",
      prioritizeFamily: false,
      bannerSubtitle: "Check in with friends and celebrate together",
    };
  }
  return null;
}

function getFirstName(fullName: string): string {
  const trimmed = fullName.trim();
  return trimmed.split(/\s+/)[0] || trimmed;
}

function preferredCallApp(
  contactId: string,
  interactions: Awaited<ReturnType<typeof getInteractions>>
): string | undefined {
  const appIds: Record<string, string> = {
    call: "phone",
    phone: "phone",
    whatsapp: "whatsapp",
    "whatsapp business": "whatsappbiz",
    telegram: "telegram",
    messenger: "messenger",
    facebook: "messenger",
    snapchat: "snapchat",
  };
  const counts = new Map<string, number>();
  for (const interaction of interactions) {
    if (interaction.contactId !== contactId) continue;
    const appId = appIds[interaction.app.trim().toLowerCase()];
    if (appId) counts.set(appId, (counts.get(appId) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}

export function buildRealisticNotificationContent(
  contact: MyContact,
  mood: UserMood,
  slot: "morning" | "afternoon" | "evening",
  holiday: HolidayContext | null
): { title: string; body: string } {
  const firstName = getFirstName(contact.name);

  if (holiday) {
    const holidayTemplates: Record<string, { title: string; body: string }[]> = {
      christmas: [
        {
          title: `🎄 ${holiday.title}: Call ${firstName}`,
          body: `It's Christmas! Take a warm moment to call ${contact.name} and wish them & their family a joyful season.`,
        },
        {
          title: `🎁 Holiday Check-In with ${firstName}`,
          body: `Christmas feels brighter when shared — give ${firstName} a quick festive call or voice note today.`,
        },
      ],
      "new-year": [
        {
          title: `✨ ${holiday.title}: Reach out to ${firstName}`,
          body: `Start strong by checking in with ${contact.name}. A warm hello sets the tone for the year!`,
        },
      ],
      valentines: [
        {
          title: `❤️ Share love with ${firstName}`,
          body: `Call or text ${contact.name} today — a small check-in reminds people they're appreciated.`,
        },
      ],
      "mothers-day": [
        {
          title: `💐 Mother's Day Call: ${firstName}`,
          body: `Celebrate today by giving ${contact.name} a thoughtful call.`,
        },
      ],
      "fathers-day": [
        {
          title: `👔 Father's Day Call: ${firstName}`,
          body: `Take a few minutes to call ${contact.name} and share a laugh today.`,
        },
      ],
      thanksgiving: [
        {
          title: `🍂 Gratitude Call: ${firstName}`,
          body: `Let ${contact.name} know you appreciate them with a quick Thanksgiving check-in.`,
        },
      ],
    };

    const list = holidayTemplates[holiday.id];
    if (list && list.length > 0) {
      return list[Math.floor(Math.random() * list.length)];
    }
    return {
      title: `${holiday.emoji} ${holiday.title}: Call ${firstName}`,
      body: `${holiday.bannerSubtitle} — reach out to ${contact.name} today.`,
    };
  }

  const timeGreeting =
    slot === "morning"
      ? "Good morning"
      : slot === "afternoon"
        ? "Afternoon check-in"
        : "Evening wind-down";

  const moodTemplates: Record<UserMood, { title: string; body: string }[]> = {
    happy: [
      {
        title: `☀️ Pass the good vibes to ${firstName}`,
        body: `${timeGreeting}! You're in a great headspace — call ${contact.name} for a quick catch-up.`,
      },
      {
        title: `💬 Say hello to ${firstName}`,
        body: `Good energy multiplies when shared. Drop ${contact.name} a call or message today!`,
      },
    ],
    focused: [
      {
        title: `⚡ Quick 2-min ping: ${firstName}`,
        body: `Short on time? A brief call or voice note to ${contact.name} keeps the connection alive.`,
      },
      {
        title: `📞 Smart Check-In: ${firstName}`,
        body: `Between tasks right now? Say a quick hi to ${contact.name} — takes under a minute.`,
      },
    ],
    stressed: [
      {
        title: `🌿 Take a breather with ${firstName}`,
        body: `Hearing a familiar voice can ease a heavy day. Maybe give ${contact.name} a gentle call?`,
      },
      {
        title: `💚 Low-pressure hello to ${firstName}`,
        body: `No rush — even a short message to ${contact.name} can brighten your afternoon.`,
      },
    ],
    nostalgic: [
      {
        title: `🌙 Catch up with ${firstName}`,
        body: `Been a minute since you spoke with ${contact.name}? Tonight's a great time to reconnect.`,
      },
      {
        title: `🕰️ Reconnect: ${firstName}`,
        body: `Old conversations are worth revisiting. Give ${contact.name} a ring when you're free.`,
      },
    ],
    celebratory: [
      {
        title: `🎉 Celebrate & connect with ${firstName}`,
        body: `Life's better with your people! Call ${contact.name} and share something good today.`,
      },
      {
        title: `✨ Reach out to ${firstName}`,
        body: `Keep the momentum going — check in with ${contact.name} and spread the warmth.`,
      },
    ],
  };

  const candidates = moodTemplates[mood] || moodTemplates.happy;
  return candidates[Math.floor(Math.random() * candidates.length)];
}

export async function getUserMood(): Promise<UserMood> {
  try {
    const saved = await AsyncStorage.getItem(KEYS.MOOD);
    if (
      saved === "happy" ||
      saved === "focused" ||
      saved === "stressed" ||
      saved === "nostalgic" ||
      saved === "celebratory"
    ) {
      return saved;
    }
  } catch {
    // ignore
  }
  return "happy";
}

export async function setUserMood(mood: UserMood): Promise<void> {
  await AsyncStorage.setItem(KEYS.MOOD, mood);
}

export async function getReminderPreferences(): Promise<{
  dailyEnabled: boolean;
  holidayEnabled: boolean;
}> {
  const [daily, holiday] = await Promise.all([
    AsyncStorage.getItem(KEYS.DAILY_ENABLED),
    AsyncStorage.getItem(KEYS.HOLIDAY_ENABLED),
  ]);
  return {
    dailyEnabled: daily !== "false",
    holidayEnabled: holiday !== "false",
  };
}

export async function setReminderPreferences(prefs: {
  dailyEnabled?: boolean;
  holidayEnabled?: boolean;
}): Promise<void> {
  if (typeof prefs.dailyEnabled === "boolean") {
    await AsyncStorage.setItem(KEYS.DAILY_ENABLED, String(prefs.dailyEnabled));
  }
  if (typeof prefs.holidayEnabled === "boolean") {
    await AsyncStorage.setItem(
      KEYS.HOLIDAY_ENABLED,
      String(prefs.holidayEnabled)
    );
  }
}

export async function getNotificationHistory(): Promise<NotificationRecord[]> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.HISTORY);
    const records = raw ? (JSON.parse(raw) as NotificationRecord[]) : [];
    // Drop entries created by the old fake "preview" notification (contact "+1234567890").
    return records.filter(
      (r) => !r.id?.startsWith("test-") && r.contactPhone !== "+1234567890"
    );
  } catch {
    return [];
  }
}

async function saveNotificationHistory(
  records: NotificationRecord[]
): Promise<void> {
  const capped = records.slice(0, 100);
  await AsyncStorage.setItem(KEYS.HISTORY, JSON.stringify(capped));
}

export async function recordNotificationEvent(
  record: NotificationRecord
): Promise<void> {
  const history = await getNotificationHistory();
  const filtered = history.filter(
    (item) => item.notificationId !== record.notificationId
  );
  await saveNotificationHistory([record, ...filtered]);
}

export async function markNotificationStatus(
  notificationId: string,
  status: "attended" | "rejected"
): Promise<void> {
  if (!notificationId) return;
  const history = await getNotificationHistory();
  let changed = false;
  const updated = history.map((item) => {
    if (item.notificationId === notificationId && item.status !== status) {
      changed = true;
      return {
        ...item,
        status,
        resolvedAt: new Date().toISOString(),
      };
    }
    return item;
  });
  if (changed) {
    await saveNotificationHistory(updated);
  }
}

/**
 * Marks any pending notification whose scheduled time has passed and was not clicked/attended
 * (either dismissed from tray or past the 20-minute attention window) as "rejected".
 */
export async function reconcileExpiredNotifications(): Promise<NotificationRecord[]> {
  const history = await getNotificationHistory();
  let presentedIds = new Set<string>();
  try {
    const presented = await Notifications.getPresentedNotificationsAsync();
    presentedIds = new Set(
      presented.map((n) => n.request.identifier)
    );
  } catch {
    // Web / unsupported environment fallback relies on elapsed window
  }

  const now = Date.now();
  const GRACE_MS = 20 * 60 * 1000;
  let changed = false;

  const updated = history.map((item) => {
    if (item.status !== "pending") return item;
    const scheduledTime = new Date(item.scheduledFor).getTime();
    if (Number.isNaN(scheduledTime) || scheduledTime > now) return item;

    const elapsed = now - scheduledTime;
    const stillInTray = presentedIds.has(item.notificationId);

    // Rejected if dismissed without clicking (after 15s delivery buffer) OR unattended past grace window
    if ((!stillInTray && elapsed > 15_000) || elapsed > GRACE_MS) {
      changed = true;
      return {
        ...item,
        status: "rejected" as const,
        resolvedAt: new Date().toISOString(),
      };
    }
    return item;
  });

  if (changed) {
    await saveNotificationHistory(updated);
  }
  return updated;
}

export async function clearPreviousSmartReminders(): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.REMINDER_IDS);
    const ids: string[] = raw ? JSON.parse(raw) : [];
    await Promise.all(
      ids.map((id) =>
        Notifications.cancelScheduledNotificationAsync(id).catch(() => {})
      )
    );
    await AsyncStorage.setItem(KEYS.REMINDER_IDS, JSON.stringify([]));
  } catch (error) {
    console.error("Failed clearing smart reminders:", error);
  }
}

// ─── Nudges per day ──────────────────────────────────────────────────────────

export const NUDGES_PER_DAY_MIN = 1;
export const NUDGES_PER_DAY_MAX = 10;
export const NUDGES_PER_DAY_DEFAULT = 3;

export async function getNudgesPerDay(): Promise<number> {
  const raw = Number(await AsyncStorage.getItem(KEYS.NUDGES_PER_DAY));
  return Number.isInteger(raw) && raw >= NUDGES_PER_DAY_MIN && raw <= NUDGES_PER_DAY_MAX
    ? raw
    : NUDGES_PER_DAY_DEFAULT;
}

export async function setNudgesPerDay(count: number): Promise<void> {
  const clamped = Math.min(NUDGES_PER_DAY_MAX, Math.max(NUDGES_PER_DAY_MIN, Math.round(count)));
  await AsyncStorage.setItem(KEYS.NUDGES_PER_DAY, String(clamped));
}

/** Nudge times for a day, spread between 08:30 and 20:30. */
export function getNudgeTimes(count: number): { hour: number; minute: number }[] {
  const presets: Record<number, string[]> = {
    1: ["18:30"],
    2: ["09:00", "18:30"],
    3: ["08:30", "13:15", "19:45"],
  };
  if (presets[count]) {
    return presets[count].map((t) => ({ hour: Number(t.slice(0, 2)), minute: Number(t.slice(3)) }));
  }
  const start = 8 * 60 + 30;
  const end = 20 * 60 + 30;
  return Array.from({ length: count }, (_, i) => {
    const minutes = Math.round((start + ((end - start) * i) / (count - 1)) / 5) * 5;
    return { hour: Math.floor(minutes / 60), minute: minutes % 60 };
  });
}

const slotOf = (hour: number): "morning" | "afternoon" | "evening" =>
  hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening";

// Lets the Home screen reschedule as soon as a setting changes elsewhere.
const settingsListeners = new Set<() => void>();
export function onNotificationSettingsChanged(listener: () => void): () => void {
  settingsListeners.add(listener);
  return () => {
    settingsListeners.delete(listener);
  };
}
export function notifyNotificationSettingsChanged(): void {
  settingsListeners.forEach((listener) => listener());
}

// ─── Country pulse (what's happening where contacts live) ────────────────────

const PULSE_RETRY_MS = 3 * 60 * 60 * 1000;
const WORLD_CONTEXT_ENABLED = process.env.EXPO_PUBLIC_AI_WORLD_CONTEXT !== "false";

async function getCountryPulse(
  countries: Country[],
  today: string
): Promise<CountryPulse[]> {
  if (!WORLD_CONTEXT_ENABLED || countries.length === 0) return [];
  const key = countries.map((c) => c.code).sort().join(",");
  try {
    const raw = await AsyncStorage.getItem(KEYS.COUNTRY_PULSE);
    const cached = raw
      ? (JSON.parse(raw) as { day: string; key: string; at: number; items: CountryPulse[] | null })
      : null;
    if (cached?.day === today && cached.key === key && (cached.items || Date.now() - cached.at < PULSE_RETRY_MS)) {
      return cached.items ?? [];
    }
    const items = await aiGetCountryPulse({
      date: today,
      countries: countries.map(({ code, name }) => ({ code, name })),
    });
    await AsyncStorage.setItem(KEYS.COUNTRY_PULSE, JSON.stringify({ day: today, key, at: Date.now(), items }));
    return items ?? [];
  } catch {
    return [];
  }
}

// ─── Smart nudges ────────────────────────────────────────────────────────────

type PlannedNudge = {
  at: string;
  contactId: string;
  title: string;
  body: string;
  kind: "smart-reminder" | "holiday-reminder";
  label?: string;
};
type DayPlan = { day: string; sig: string; items: PlannedNudge[] };

const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const PULSE_PRIORITY: Record<CountryPulse["kind"], number> = { hardship: 0, holiday: 1, celebration: 2, news: 3 };

/**
 * Schedules the day's smart nudges (the user picks 1–10 a day) for today and
 * tomorrow. Each day's plan is saved and reused, so opening the app does not
 * reshuffle contacts or burn through the rotation; plans are rebuilt when a
 * setting changes. Occasions steer who is suggested and the AI writes the copy.
 */
export async function syncSmartNotifications(params: {
  allContacts: MyContact[];
  favorites: MyContact[];
  importantContactId: string | null;
  vipContactIds?: string[];
  mood?: UserMood;
  force?: boolean;
}): Promise<number> {
  const { allContacts, favorites, importantContactId } = params;
  const vipIds = params.vipContactIds ?? (importantContactId ? [importantContactId] : []);
  if (allContacts.length === 0) return 0;

  const { status } = await Notifications.getPermissionsAsync();
  if (status !== "granted") return 0;

  const [prefs, perDay, aiRemindersOn] = await Promise.all([
    getReminderPreferences(),
    getNudgesPerDay(),
    getAIRemindersEnabled(),
  ]);
  const activeMood = params.mood ?? (await getUserMood());
  const aiOn = isAIEnabled() && aiRemindersOn;
  const now = new Date();
  const today = dayKey(now);
  const settingsSig = JSON.stringify([
    perDay, activeMood, prefs.dailyEnabled, prefs.holidayEnabled, aiOn, [...vipIds].sort(),
  ]);
  const syncSig = `${settingsSig}|${today}|${allContacts.length}|${favorites.length}`;

  const [lastSig, rawIds] = await Promise.all([
    AsyncStorage.getItem(KEYS.SMART_SYNC_SIG),
    AsyncStorage.getItem(KEYS.REMINDER_IDS),
  ]);
  const existingIds: string[] = rawIds ? JSON.parse(rawIds) : [];
  if (!params.force && lastSig === syncSig && existingIds.length > 0) return existingIds.length;

  await clearPreviousSmartReminders();
  const finish = async (count: number) => {
    await AsyncStorage.setItem(KEYS.SMART_SYNC_SIG, syncSig);
    return count;
  };
  if (!prefs.dailyEnabled && !prefs.holidayEnabled) return finish(0);

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(SMART_REMINDER_CHANNEL_ID, {
      name: "Call Notifications",
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
    });
    await Notifications.setNotificationChannelAsync(VIP_REMINDER_CHANNEL_ID, {
      name: "VIP Call Notifications",
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
    });
  }

  const home = detectHomeCountry(allContacts);
  const favIds = new Set(favorites.map((f) => f.id));
  const byId = new Map(allContacts.map((c) => [c.id, c]));
  const rawPlans = await AsyncStorage.getItem(KEYS.NUDGE_PLANS);
  const savedPlans: DayPlan[] = rawPlans ? JSON.parse(rawPlans) : [];
  const plans: DayPlan[] = [];
  const interactions = await getInteractions();
  const history = await getNotificationHistory();

  // Briefs for nudges whose copy still needs writing, across both days.
  type Draft = {
    plan: DayPlan;
    index: number;
    contact: MyContact;
    occasion?: Occasion;
    pulse?: CountryPulse & { country: string };
    slot: "morning" | "afternoon" | "evening";
    holiday: HolidayContext | null;
  };
  const drafts: Draft[] = [];
  const dayOccasions: Occasion[][] = [];
  let pulses: (CountryPulse & { country: string })[] | null = null;

  for (let offset = 0; offset < 2; offset++) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    const key = dayKey(date);
    const occasions = prefs.holidayEnabled ? getOccasions(date, home.code) : [];
    dayOccasions.push(occasions);
    const saved = savedPlans.find((p) => p.day === key);
    if (saved && saved.sig === settingsSig) {
      plans.push(saved);
      continue;
    }

    const majorToday = occasions.find((o) => o.major && o.daysAway === 0);
    const count = prefs.dailyEnabled ? perDay : majorToday ? 1 : 0;
    const times = getNudgeTimes(Math.max(count, 1))
      .slice(0, count)
      .map((t) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), t.hour, t.minute))
      .filter((t) => t.getTime() > Date.now() + 60_000);
    const plan: DayPlan = { day: key, sig: settingsSig, items: [] };
    plans.push(plan);
    if (times.length === 0) continue;

    const primary = occasions.find((o) => o.daysAway === 0) ?? occasions[0];
    const relationOf = (c: MyContact) => classifyRelationship(c.name);
    const picked = await pickContactsForNotifications(
      allContacts,
      favorites,
      vipIds,
      times.length,
      primary
        ? {
          score: (c) => occasionAffinity(primary, relationOf(c), favIds.has(c.id)),
          preferredSlots: Math.max(1, Math.round(times.length * primary.share)),
        }
        : false
    );

    // One nudge a day can go to someone abroad where something notable is happening.
    let pulseFor: { index: number; contact: MyContact; pulse: CountryPulse & { country: string } } | null = null;
    if (aiOn && prefs.holidayEnabled && times.length > 0) {
      if (pulses === null) {
        const abroad = foreignCountries(allContacts, home);
        pulses = (await getCountryPulse(abroad, today))
          .sort((x, y) => PULSE_PRIORITY[x.kind] - PULSE_PRIORITY[y.kind])
          .map((p) => ({ ...p, country: abroad.find((c) => c.code === p.code)?.name ?? p.code }));
      }
      const pulse = pulses[offset % Math.max(pulses.length, 1)];
      const canReplace = times.length >= 2 || !primary?.major;
      if (pulse && canReplace) {
        const usedIds = new Set([...picked.map((c) => c.id), ...plans.flatMap((p) => p.items.map((i) => i.contactId))]);
        const there = allContacts.filter(
          (c) => contactCountry(c, home).code === pulse.code && !usedIds.has(c.id) &&
            classifyRelationship(c.name).relationship !== "professional"
        );
        const contact = there.find((c) => favIds.has(c.id)) ?? there[Math.floor(Math.random() * there.length)];
        if (contact) pulseFor = { index: times.length - 1, contact, pulse };
      }
    }

    times.forEach((time, index) => {
      const contact = pulseFor?.index === index ? pulseFor.contact : picked[index];
      if (!contact) return;
      const relation = classifyRelationship(contact.name);
      const fitting = occasions.filter((o) => fitsOccasion(o, relation, favIds.has(contact.id)));
      const occasion = pulseFor?.index === index ? undefined : fitting[index % Math.max(fitting.length, 1)];
      plan.items.push({
        at: time.toISOString(),
        contactId: contact.id,
        title: "",
        body: "",
        kind: occasion || pulseFor?.index === index ? "holiday-reminder" : "smart-reminder",
        label: occasion?.name ?? (pulseFor?.index === index ? pulseFor.pulse.headline : undefined),
      });
      drafts.push({
        plan,
        index: plan.items.length - 1,
        contact,
        occasion,
        pulse: pulseFor?.index === index ? pulseFor.pulse : undefined,
        slot: slotOf(time.getHours()),
        holiday: prefs.holidayEnabled ? getActiveHolidayContext(time) : null,
      });
    });
  }

  // Write the copy: AI first (one call for all new nudges), then templates.
  let aiCopy: Map<number, NudgeCopy> | null = null;
  if (aiOn && drafts.length > 0) {
    const moodOption = MOOD_OPTIONS.find((m) => m.id === activeMood);
    const occasionList = [...dayOccasions[0], ...dayOccasions[1]].filter(
      (o, i, all) => all.findIndex((x) => x.id === o.id) === i
    );
    aiCopy = await aiWriteNudges({
      today,
      weekday: now.toLocaleDateString("en-US", { weekday: "long" }),
      homeCountry: home.name,
      mood: activeMood,
      moodHint: moodOption?.tagline ?? "",
      preference: (await AsyncStorage.getItem(KEYS.AI_PERSONALIZATION)) || undefined,
      occasions: occasionList.map((o) => ({ name: o.name, angle: o.angle, daysAway: o.daysAway })),
      recentTitles: history.slice(0, 12).map((r) => r.title),
      nudges: drafts.map((d, k) => {
        const relation = classifyRelationship(d.contact.name);
        const country = contactCountry(d.contact, home);
        return {
          k,
          when: new Date(d.plan.items[d.index].at).toLocaleString("en-US", {
            weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false,
          }),
          relationship: relation.relationship,
          role: relation.role,
          vip: vipIds.includes(d.contact.id),
          favorite: favIds.has(d.contact.id),
          occasion: d.occasion?.name,
          country: country.code !== home.code ? country.name : undefined,
          countryNews: d.pulse ? { kind: d.pulse.kind, headline: d.pulse.headline, angle: d.pulse.angle } : undefined,
        };
      }),
    });
  }

  drafts.forEach((d, k) => {
    const firstName = getFirstName(d.contact.name);
    let copy: { title: string; body: string };
    const written = aiCopy?.get(k);
    if (written) {
      copy = fillTemplate(written, { name: firstName });
    } else if (d.pulse) {
      const list = COUNTRY_TEMPLATES[d.pulse.kind];
      copy = fillTemplate(list[k % list.length], { name: firstName, country: d.pulse.country });
    } else if (d.occasion) {
      copy = fillTemplate(pickTemplate(d.occasion, k + now.getDate()), { name: firstName });
    } else {
      copy = buildRealisticNotificationContent(d.contact, activeMood, d.slot, d.holiday);
    }
    d.plan.items[d.index].title = copy.title;
    d.plan.items[d.index].body = copy.body;
  });

  await AsyncStorage.setItem(KEYS.NUDGE_PLANS, JSON.stringify(plans));

  const scheduledIds: string[] = [];
  const newHistoryEntries: NotificationRecord[] = [];
  const vipPrefsMap = await getVipPreferences();
  for (const item of plans.flatMap((p) => p.items)) {
    const when = new Date(item.at);
    const contact = byId.get(item.contactId);
    if (!contact || when.getTime() <= Date.now() + 60_000 || !item.title) continue;
    const isVip = vipIds.includes(contact.id);
    const title = isVip ? `⭐ VIP: ${item.title}` : item.title;
    const phone = contact.phoneNumbers?.[0]?.number || "";
    const app = isVip
      ? vipPrefsMap[contact.id]?.defaultApp
      : preferredCallApp(contact.id, interactions);
    const notificationId = await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body: item.body,
        sound: true,
        priority: isVip
          ? Notifications.AndroidNotificationPriority.MAX
          : Notifications.AndroidNotificationPriority.HIGH,
        ...(isVip ? { categoryIdentifier: VIP_NOTIFICATION_CATEGORY } : {}),
        data: {
          type: item.kind,
          contactId: contact.id,
          contactName: contact.name,
          contact: phone,
          app,
          vip: isVip,
          mood: activeMood,
          holidayTitle: item.label,
        },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: when,
        channelId: Platform.OS === "android"
          ? isVip ? VIP_REMINDER_CHANNEL_ID : SMART_REMINDER_CHANNEL_ID
          : undefined,
      },
    });
    scheduledIds.push(notificationId);
    newHistoryEntries.push({
      id: `${when.getTime()}-${contact.id}`,
      notificationId,
      type: item.kind,
      contactId: contact.id,
      contactName: contact.name,
      contactPhone: phone,
      app,
      vip: isVip,
      title,
      body: item.body,
      mood: activeMood,
      holidayTitle: item.label,
      scheduledFor: when.toISOString(),
      status: "pending",
      createdAt: new Date().toISOString(),
    });
  }

  await AsyncStorage.setItem(KEYS.REMINDER_IDS, JSON.stringify(scheduledIds));

  // Replace unresolved future smart nudges in history; keep everything else.
  const preservedHistory = (await getNotificationHistory()).filter(
    (item) =>
      item.status !== "pending" ||
      (item.type !== "smart-reminder" && item.type !== "holiday-reminder") ||
      new Date(item.scheduledFor).getTime() <= Date.now()
  );
  await saveNotificationHistory([...newHistoryEntries, ...preservedHistory]);

  return finish(scheduledIds.length);
}
export async function syncVipNotifications(params: {
  allContacts: MyContact[];
  vipContactIds?: string[];
  importantContactId?: string | null;
}): Promise<number> {
  const rawIds = await AsyncStorage.getItem(KEYS.VIP_REMINDER_IDS);
  const previousIds: string[] = rawIds ? JSON.parse(rawIds) : [];
  await Promise.all(
    previousIds.map((id) =>
      Notifications.cancelScheduledNotificationAsync(id).catch((error) => {
        console.warn("Could not cancel replaced VIP reminder:", error);
      })
    )
  );
  await AsyncStorage.setItem(KEYS.VIP_REMINDER_IDS, JSON.stringify([]));

  const vipIds = params.vipContactIds ??
    (params.importantContactId ? [params.importantContactId] : []);
  const vipContacts = vipIds
    .map((id) => params.allContacts.find((contact) => contact.id === id))
    .filter((contact): contact is MyContact => Boolean(contact?.phoneNumbers?.[0]?.number));
  if (vipContacts.length === 0) return 0;

  const { status } = await Notifications.getPermissionsAsync();
  if (status !== "granted") return 0;

  await registerVipNotificationCategory();
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(VIP_REMINDER_CHANNEL_ID, {
      name: "VIP Call Notifications",
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });
  }

  const [mood, history, vipPrefsMap] = await Promise.all([
    getUserMood(),
    getNotificationHistory(),
    getVipPreferences(),
  ]);
  const retainedHistory = history.filter(
    (record) =>
      record.type !== "vip-reminder" ||
      record.status !== "pending" ||
      !previousIds.includes(record.notificationId)
  );
  const scheduledIds: string[] = [];
  const newRecords: NotificationRecord[] = [];
  const now = new Date();
  const HORIZON_DAYS = 14;

  for (let index = 0; index < vipContacts.length; index++) {
    const contact = vipContacts[index];
    const pref = vipPrefsMap[contact.id] ?? defaultVipPreference(index);
    const stepDays = getCadenceDays(pref.cadence);
    let scheduledForThisVip = 0;

    for (let dayOffset = 0; dayOffset < HORIZON_DAYS && scheduledForThisVip < 4; dayOffset++) {
      // Respect per-VIP cadence (daily, every 2d, every 3d, weekly)
      if (stepDays > 1 && dayOffset % stepDays !== 0) continue;

      const scheduledFor = new Date(now);
      scheduledFor.setDate(now.getDate() + dayOffset);
      scheduledFor.setHours(pref.hour, pref.minute, 0, 0);
      if (scheduledFor.getTime() <= Date.now() + 60_000) continue;

      const slot = pref.hour < 12 ? "morning" : pref.hour < 17 ? "afternoon" : "evening";
      const content = buildRealisticNotificationContent(contact, mood, slot, null);
      const phone = contact.phoneNumbers?.[0]?.number ?? "";
      // Only attach data.app if user explicitly saved "Always open in [App]";
      // otherwise tapping the notification opens the VIP Reach-Out Sheet.
      const defaultApp = pref.defaultApp;
      const title = `⭐ VIP: ${content.title}`;
      const body = defaultApp
        ? content.body
        : `${content.body} Tap to choose Call, WhatsApp, or more.`;
      const notificationId = await Notifications.scheduleNotificationAsync({
        content: {
          title,
          body,
          sound: true,
          priority: Notifications.AndroidNotificationPriority.MAX,
          categoryIdentifier: VIP_NOTIFICATION_CATEGORY,
          data: {
            type: "vip-reminder",
            contactId: contact.id,
            contactName: contact.name,
            contact: phone,
            app: defaultApp,
            vip: true,
          },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: scheduledFor,
          channelId: Platform.OS === "android" ? VIP_REMINDER_CHANNEL_ID : undefined,
        },
      });
      scheduledIds.push(notificationId);
      scheduledForThisVip++;
      newRecords.push({
        id: `vip-${scheduledFor.getTime()}-${contact.id}`,
        notificationId,
        type: "vip-reminder",
        contactId: contact.id,
        contactName: contact.name,
        contactPhone: phone,
        app: defaultApp,
        vip: true,
        title,
        body,
        scheduledFor: scheduledFor.toISOString(),
        status: "pending",
        createdAt: new Date().toISOString(),
      });
    }
  }

  await AsyncStorage.setItem(KEYS.VIP_REMINDER_IDS, JSON.stringify(scheduledIds));
  await saveNotificationHistory([...newRecords, ...retainedHistory]);
  return scheduledIds.length;
}

// ─── AI special reminders ────────────────────────────────────────────────────
// Extra, personal notifications planned by Gemini on top of the default nudges.

const AI_RUN_INTERVAL_MS = 6 * 60 * 60 * 1000; // re-plan at most every 6 hours
const FAMILY_RE =
  /\b(mom|mum|mummy|mother|mama|dad|daddy|father|papa|bro|brother|sis|sister|aunt|aunty|auntie|uncle|cousin|grandma|grandpa|granny|wife|husband|babe|baby|love|hubby|wifey|family|nne|nna|iya|baba)\b/i;

export async function getAIRemindersEnabled(): Promise<boolean> {
  return (await AsyncStorage.getItem(KEYS.AI_ENABLED)) !== "false";
}

export async function clearAIReminders(): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.AI_REMINDER_IDS);
    const ids: string[] = raw ? JSON.parse(raw) : [];
    await Promise.all(
      ids.map((id) => Notifications.cancelScheduledNotificationAsync(id).catch(() => {}))
    );
    await AsyncStorage.multiRemove([KEYS.AI_REMINDER_IDS, KEYS.AI_LAST_RUN]);
    const history = await getNotificationHistory();
    await saveNotificationHistory(
      history.filter((r) => !(r.type === "ai-reminder" && r.status === "pending"))
    );
  } catch (error) {
    console.error("Failed clearing AI reminders:", error);
  }
}

export async function setAIRemindersEnabled(enabled: boolean): Promise<void> {
  await AsyncStorage.setItem(KEYS.AI_ENABLED, String(enabled));
  if (!enabled) await clearAIReminders();
}

/** Plans and schedules AI reminders. Safe to call often: it throttles itself. */
export async function syncAISpecialReminders(params: {
  allContacts: MyContact[];
  favorites: MyContact[];
  importantContactId: string | null;
  vipContactIds?: string[];
}): Promise<number> {
  try {
    if (!isAIEnabled() || !(await getAIRemindersEnabled())) return 0;
    const { allContacts, favorites, importantContactId } = params;
    const vipIds = params.vipContactIds ?? (importantContactId ? [importantContactId] : []);
    if (allContacts.length === 0) return 0;
    const { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted") return 0;

    const now = Date.now();
    const lastRun = Number((await AsyncStorage.getItem(KEYS.AI_LAST_RUN)) || 0);
    const history = await getNotificationHistory();
    const hasUpcoming = history.some(
      (r) =>
        r.type === "ai-reminder" &&
        r.status === "pending" &&
        new Date(r.scheduledFor).getTime() > now
    );
    if (now - lastRun < AI_RUN_INTERVAL_MS && hasUpcoming) return 0;

    const interactions = await getInteractions();
    const insights = buildInsights(history, interactions);

    // Candidates: VIP, favorites, family-named, most-reached, plus a sample of others.
    const favIds = new Set(favorites.map((f) => f.id));
    const picked = new Map<string, MyContact>();
    const add = (c?: MyContact) => {
      if (c && c.phoneNumbers?.[0]?.number && picked.size < 30) picked.set(c.id, c);
    };
    vipIds.forEach((id) => add(allContacts.find((c) => c.id === id)));
    favorites.slice(0, 10).forEach((f) => add(allContacts.find((c) => c.id === f.id) ?? f));
    allContacts.filter((c) => FAMILY_RE.test(c.name)).slice(0, 8).forEach(add);
    [...insights.byContact.entries()]
      .sort((a, b) => b[1].reached - a[1].reached)
      .slice(0, 6)
      .forEach(([id]) => add(allContacts.find((c) => c.id === id)));
    const rest = allContacts.filter((c) => !picked.has(c.id));
    for (let k = 0; k < 8 && rest.length; k++) {
      add(rest.splice(Math.floor(Math.random() * rest.length), 1)[0]);
    }
    const contacts = [...picked.values()];
    if (contacts.length === 0) return 0;

    const candidates: ReminderCandidate[] = contacts.map((c, i) => {
      const s = insights.byContact.get(c.id);
      const tags: string[] = [];
      if (vipIds.includes(c.id)) tags.push("VIP");
      if (favIds.has(c.id)) tags.push("favorite");
      if (FAMILY_RE.test(c.name)) tags.push("family");
      return {
        i,
        name: c.name.trim().split(/\s+/).slice(0, 3).join(" ").slice(0, 30),
        tags,
        reached: s?.reached ?? 0,
        lastReachedDaysAgo: s?.lastReachedDaysAgo ?? null,
        notifAttended: s?.notifAttended ?? 0,
        notifIgnored: s?.notifIgnored ?? 0,
      };
    });

    const d = new Date(now);
    const pad = (n: number) => String(n).padStart(2, "0");
    const resolved = Intl.DateTimeFormat().resolvedOptions();
    const plan = await aiPlanSpecialReminders({
      nowLocal: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`,
      weekday: d.toLocaleDateString("en-US", { weekday: "long" }),
      timeZone: resolved.timeZone || "Africa/Lagos",
      locale: resolved.locale || "en-NG",
      mood: await getUserMood(),
      connectionPreference:
        (await AsyncStorage.getItem(KEYS.AI_PERSONALIZATION)) || undefined,
      slotResponse: insights.slotResponse,
      activeHours: insights.activeHours,
      preferredApp: insights.preferredApp,
      recentAIReminders: history
        .filter((r) => r.type === "ai-reminder")
        .slice(0, 5)
        .map((r) => r.contactName),
      candidates,
    });
    if (!plan) return 0; // AI unavailable: keep whatever is already scheduled

    // Replace previously planned (future) AI reminders with the new plan.
    const oldRaw = await AsyncStorage.getItem(KEYS.AI_REMINDER_IDS);
    const oldIds: string[] = oldRaw ? JSON.parse(oldRaw) : [];
    await Promise.all(
      oldIds.map((id) => Notifications.cancelScheduledNotificationAsync(id).catch(() => {}))
    );

    const scheduledIds: string[] = [];
    const records: NotificationRecord[] = [];
    const vipPrefsMap = await getVipPreferences();
    for (const r of plan) {
      const contact = contacts[r.i];
      const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(r.sendAtLocal);
      if (!contact || !m || !r.title || !r.body) continue;
      const when = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
      const hour = when.getHours() + when.getMinutes() / 60;
      // Guardrails: future, within 36h, daytime only.
      if (when.getTime() < now + 5 * 60_000 || when.getTime() > now + 36 * 3_600_000) continue;
      if (hour < 8 || hour > 21.5) continue;

      const phone = contact.phoneNumbers?.[0]?.number || "";
      const isVip = vipIds.includes(contact.id);
      const app = isVip
        ? vipPrefsMap[contact.id]?.defaultApp
        : preferredCallApp(contact.id, interactions);
      const notificationId = await Notifications.scheduleNotificationAsync({
        content: {
          title: isVip ? `⭐ VIP: ${r.title}` : r.title,
          body: r.body,
          sound: true,
          priority: isVip
            ? Notifications.AndroidNotificationPriority.MAX
            : Notifications.AndroidNotificationPriority.HIGH,
          ...(isVip ? { categoryIdentifier: VIP_NOTIFICATION_CATEGORY } : {}),
          data: {
            type: "ai-reminder",
            contactId: contact.id,
            contactName: contact.name,
            contact: phone,
            app,
            vip: isVip,
          },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: when,
          channelId: Platform.OS === "android"
            ? isVip
              ? VIP_REMINDER_CHANNEL_ID
              : SMART_REMINDER_CHANNEL_ID
            : undefined,
        },
      });
      scheduledIds.push(notificationId);
      records.push({
        id: `ai-${now}-${r.i}`,
        notificationId,
        type: "ai-reminder",
        contactId: contact.id,
        contactName: contact.name,
        contactPhone: phone,
        app,
        vip: isVip,
        title: isVip ? `⭐ VIP: ${r.title}` : r.title,
        body: r.body,
        scheduledFor: when.toISOString(),
        status: "pending",
        createdAt: new Date().toISOString(),
      });
    }

    await AsyncStorage.multiSet([
      [KEYS.AI_REMINDER_IDS, JSON.stringify(scheduledIds)],
      [KEYS.AI_LAST_RUN, String(now)],
    ]);
    const latest = await getNotificationHistory();
    const kept = latest.filter(
      (x) =>
        !(x.type === "ai-reminder" && x.status === "pending" && oldIds.includes(x.notificationId))
    );
    await saveNotificationHistory([...records, ...kept]);
    return scheduledIds.length;
  } catch (error) {
    console.warn("AI reminders skipped:", error);
    return 0;
  }
}

export async function syncBirthdayNotifications(
  birthdays: BirthdayReminder[]
): Promise<number> {
  const rawIds = await AsyncStorage.getItem(KEYS.BIRTHDAY_REMINDER_IDS);
  const previousIds: string[] = rawIds ? JSON.parse(rawIds) : [];
  for (const id of previousIds) {
    await markNotificationStatus(id, "rejected");
    try {
      await Notifications.cancelScheduledNotificationAsync(id);
    } catch (error) {
      console.warn("Could not cancel replaced birthday reminder:", error);
    }
  }
  await AsyncStorage.setItem(KEYS.BIRTHDAY_REMINDER_IDS, JSON.stringify([]));

  const { status } = await Notifications.getPermissionsAsync();
  if (status !== "granted" || birthdays.length === 0) return 0;

  const ids: string[] = [];
  for (const birthday of birthdays) {
    const now = new Date();
    let next = new Date(now.getFullYear(), birthday.month - 1, birthday.day, 9, 0, 0, 0);
    if (next.getTime() <= now.getTime()) {
      next = new Date(now.getFullYear() + 1, birthday.month - 1, birthday.day, 9, 0, 0, 0);
    }
    const notificationId = await Notifications.scheduleNotificationAsync({
      content: {
        title: `${birthday.name}'s birthday`,
        body: "Send a birthday greeting today.",
        sound: true,
        data: {
          type: "birthday-reminder",
          contactId: birthday.contactId,
          contactName: birthday.name,
          contact: birthday.phone,
          app: birthday.app,
        },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.YEARLY,
        month: birthday.month - 1,
        day: birthday.day,
        hour: 9,
        minute: 0,
        ...(Platform.OS === "android" ? { channelId: SMART_REMINDER_CHANNEL_ID } : {}),
      },
    });
    ids.push(notificationId);
    await recordNotificationEvent({
      id: `birthday-${birthday.id}-${next.getFullYear()}`,
      notificationId,
      type: "birthday-reminder",
      contactId: birthday.contactId,
      contactName: birthday.name,
      contactPhone: birthday.phone,
      app: birthday.app,
      title: `${birthday.name}'s birthday`,
      body: "Send a birthday greeting today.",
      scheduledFor: next.toISOString(),
      status: "pending",
      createdAt: new Date().toISOString(),
    });
  }
  await AsyncStorage.setItem(KEYS.BIRTHDAY_REMINDER_IDS, JSON.stringify(ids));
  return ids.length;
}
