import AsyncStorage from "@react-native-async-storage/async-storage";
import type { ThemeColors } from "../constants/theme";
import { Interaction } from "./userInsights";

const VIP_PREFS_KEY = "@callinster/vip_preferences";

export type VipCadence = "daily" | "every2days" | "every3days" | "weekly";

export type VipPreference = {
  cadence: VipCadence;
  hour: number; // 0-23
  minute: number; // 0-59
  defaultApp?: string; // Optional "always open in [appId]" escape hatch
};

export type VipPreferenceMap = Record<string, VipPreference>;

export const DEFAULT_VIP_HOURS = [9, 11, 14, 17, 19];

export const CADENCE_OPTIONS: { id: VipCadence; label: string; shortLabel: string; days: number }[] = [
  { id: "daily", label: "Daily", shortLabel: "Daily", days: 1 },
  { id: "every2days", label: "Every 2 days", shortLabel: "2 days", days: 2 },
  { id: "every3days", label: "Every 3 days", shortLabel: "3 days", days: 3 },
  { id: "weekly", label: "Weekly", shortLabel: "Weekly", days: 7 },
];

export const VIP_TIME_PRESETS: { hour: number; minute: number; label: string }[] = [
  { hour: 8, minute: 0, label: "8 AM" },
  { hour: 10, minute: 0, label: "10 AM" },
  { hour: 13, minute: 0, label: "1 PM" },
  { hour: 17, minute: 0, label: "5 PM" },
  { hour: 20, minute: 0, label: "8 PM" },
];

export function defaultVipPreference(index = 0): VipPreference {
  return {
    cadence: "daily",
    hour: DEFAULT_VIP_HOURS[index % DEFAULT_VIP_HOURS.length],
    minute: 0,
  };
}

export function getCadenceDays(cadence: VipCadence): number {
  return CADENCE_OPTIONS.find((opt) => opt.id === cadence)?.days ?? 1;
}

export function formatVipTime(hour: number, minute = 0): string {
  const period = hour >= 12 ? "PM" : "AM";
  const displayHour = hour % 12 === 0 ? 12 : hour % 12;
  const displayMin = String(minute).padStart(2, "0");
  return `${displayHour}:${displayMin} ${period}`;
}

export function formatVipCadenceLabel(pref: VipPreference): string {
  const short =
    pref.cadence === "daily"
      ? "Daily"
      : pref.cadence === "every2days"
        ? "Every 2 days"
        : pref.cadence === "every3days"
          ? "Every 3 days"
          : "Weekly";
  return `${short} · ${formatVipTime(pref.hour, pref.minute)}`;
}

export async function getVipPreferences(): Promise<VipPreferenceMap> {
  try {
    const raw = await AsyncStorage.getItem(VIP_PREFS_KEY);
    return raw ? (JSON.parse(raw) as VipPreferenceMap) : {};
  } catch {
    return {};
  }
}

export async function getVipPreference(contactId: string, fallbackIndex = 0): Promise<VipPreference> {
  const map = await getVipPreferences();
  return map[contactId] ?? defaultVipPreference(fallbackIndex);
}

export async function setVipPreference(
  contactId: string,
  patch: Partial<VipPreference> & { clearDefaultApp?: boolean },
  fallbackIndex = 0
): Promise<VipPreference> {
  const map = await getVipPreferences();
  const current = map[contactId] ?? defaultVipPreference(fallbackIndex);
  const next: VipPreference = {
    cadence: patch.cadence ?? current.cadence,
    hour: typeof patch.hour === "number" ? patch.hour : current.hour,
    minute: typeof patch.minute === "number" ? patch.minute : current.minute,
    defaultApp: patch.clearDefaultApp
      ? undefined
      : patch.defaultApp !== undefined
        ? patch.defaultApp
        : current.defaultApp,
  };
  map[contactId] = next;
  await AsyncStorage.setItem(VIP_PREFS_KEY, JSON.stringify(map));
  return next;
}

const APP_NAME_TO_ID: Record<string, string> = {
  call: "phone",
  phone: "phone",
  whatsapp: "whatsapp",
  "whatsapp business": "whatsappbiz",
  whatsappbiz: "whatsappbiz",
  telegram: "telegram",
  messenger: "messenger",
  facebook: "facebook",
  instagram: "instagram",
  snapchat: "snapchat",
  tiktok: "tiktok",
  youtube: "youtube",
  linkedin: "linkedin",
  skype: "skype",
  zoom: "zoom",
  teams: "teams",
  discord: "discord",
};

export function normalizeAppId(appName: string): string {
  return APP_NAME_TO_ID[appName.trim().toLowerCase()] ?? appName.trim().toLowerCase();
}

export type ContactWarmth = {
  lastDaysAgo: number | null;
  reachedThisMonth: number;
  label: string;
  shortLabel: string;
  status: "warm" | "due" | "overdue" | "new";
  mostUsedAppId: string | null;
  lastUsedAppId: string | null;
};

export function warmthColor(status: ContactWarmth["status"], colors: ThemeColors): string {
  if (status === "warm") return colors.success;
  if (status === "due") return colors.warning;
  if (status === "overdue") return colors.danger;
  return colors.textTertiary;
}

export function getContactWarmth(
  contactId: string,
  interactions: Interaction[],
  cadenceDays = 7
): ContactWarmth {
  const now = Date.now();
  const monthAgo = now - 30 * 86_400_000;
  let lastDaysAgo: number | null = null;
  let lastAt = 0;
  let lastUsedAppId: string | null = null;
  let reachedThisMonth = 0;
  const counts = new Map<string, number>();

  for (const it of interactions) {
    if (it.contactId !== contactId) continue;
    const ts = new Date(it.at).getTime();
    if (Number.isNaN(ts)) continue;
    const days = Math.max(0, Math.floor((now - ts) / 86_400_000));
    if (lastDaysAgo === null || days < lastDaysAgo) lastDaysAgo = days;
    if (ts > lastAt) {
      lastAt = ts;
      lastUsedAppId = normalizeAppId(it.app);
    }
    if (ts >= monthAgo) reachedThisMonth++;
    const appId = normalizeAppId(it.app);
    counts.set(appId, (counts.get(appId) ?? 0) + 1);
  }

  const mostUsedAppId =
    [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  if (lastDaysAgo === null) {
    return {
      lastDaysAgo: null,
      reachedThisMonth: 0,
      label: "No calls logged yet",
      shortLabel: "New",
      status: "new",
      mostUsedAppId: null,
      lastUsedAppId: null,
    };
  }

  const label =
    lastDaysAgo === 0
      ? "Reached today"
      : lastDaysAgo === 1
        ? "Last reached yesterday"
        : `Last reached ${lastDaysAgo} days ago`;
  const shortLabel = lastDaysAgo === 0 ? "Today" : `${lastDaysAgo}d`;

  if (lastDaysAgo <= Math.max(1, cadenceDays)) {
    return {
      lastDaysAgo,
      reachedThisMonth,
      label,
      shortLabel,
      status: "warm",
      mostUsedAppId,
      lastUsedAppId,
    };
  }
  if (lastDaysAgo <= Math.max(cadenceDays * 2, 7)) {
    return {
      lastDaysAgo,
      reachedThisMonth,
      label,
      shortLabel,
      status: "due",
      mostUsedAppId,
      lastUsedAppId,
    };
  }
  return {
    lastDaysAgo,
    reachedThisMonth,
    label,
    shortLabel,
    status: "overdue",
    mostUsedAppId,
    lastUsedAppId,
  };
}
