import AsyncStorage from "@react-native-async-storage/async-storage";
import { MyContact, NotificationRecord } from "../types/callinster";

/**
 * On-device learning: what the user actually does in the app. Nothing here leaves the
 * phone except the compact summary that the AI reminder planner sends.
 */

const KEY = "@callinster/interactions";
const MAX_INTERACTIONS = 300;

export type Interaction = {
  contactId: string;
  name: string;
  app: string; // "Call", "WhatsApp", "WhatsApp Business", "Telegram", ...
  at: string; // ISO
};

export async function recordInteraction(contact: MyContact, app: string): Promise<void> {
  try {
    const list = await getInteractions();
    list.unshift({ contactId: contact.id, name: contact.name, app, at: new Date().toISOString() });
    await AsyncStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX_INTERACTIONS)));
  } catch (error) {
    console.warn("Failed recording interaction:", error);
  }
}

export async function getInteractions(): Promise<Interaction[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Interaction[]) : [];
  } catch {
    return [];
  }
}

type Slot = "morning" | "afternoon" | "evening" | "night";
const slotOf = (d: Date): Slot => {
  const h = d.getHours();
  return h < 12 ? (h < 5 ? "night" : "morning") : h < 17 ? "afternoon" : h < 22 ? "evening" : "night";
};

export type ContactStats = {
  reached: number; // times the user opened a call/chat with them from the app
  lastReachedDaysAgo: number | null;
  notifAttended: number;
  notifIgnored: number;
};

export type Insights = {
  slotResponse: Record<Slot, { attended: number; ignored: number }>;
  activeHours: Record<Slot, number>; // when the user reaches out on their own
  preferredApp: string | null;
  byContact: Map<string, ContactStats>;
};

export function buildInsights(history: NotificationRecord[], interactions: Interaction[]): Insights {
  const empty = () => ({ attended: 0, ignored: 0 });
  const slotResponse: Insights["slotResponse"] = {
    morning: empty(), afternoon: empty(), evening: empty(), night: empty(),
  };
  const activeHours: Insights["activeHours"] = { morning: 0, afternoon: 0, evening: 0, night: 0 };
  const byContact = new Map<string, ContactStats>();
  const stat = (id: string) => {
    let s = byContact.get(id);
    if (!s) {
      s = { reached: 0, lastReachedDaysAgo: null, notifAttended: 0, notifIgnored: 0 };
      byContact.set(id, s);
    }
    return s;
  };

  for (const r of history) {
    if (r.status === "pending") continue;
    const slot = slotOf(new Date(r.scheduledFor));
    if (r.status === "attended") slotResponse[slot].attended++;
    else slotResponse[slot].ignored++;
    if (r.contactId) {
      const s = stat(r.contactId);
      if (r.status === "attended") s.notifAttended++;
      else s.notifIgnored++;
    }
  }

  const appCounts: Record<string, number> = {};
  const now = Date.now();
  for (const it of interactions) {
    const at = new Date(it.at);
    activeHours[slotOf(at)]++;
    appCounts[it.app] = (appCounts[it.app] || 0) + 1;
    const s = stat(it.contactId);
    s.reached++;
    const days = Math.floor((now - at.getTime()) / 86_400_000);
    if (s.lastReachedDaysAgo === null || days < s.lastReachedDaysAgo) s.lastReachedDaysAgo = days;
  }
  const preferredApp =
    Object.entries(appCounts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  return { slotResponse, activeHours, preferredApp, byContact };
}
