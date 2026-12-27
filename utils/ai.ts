/**
 * Gemini-powered helpers. Every function returns null on any failure (no key, offline,
 * quota, bad output) so callers always fall back to the built-in templates.
 *
 * Privacy: phone numbers are never sent. Daily nudge copy sends no names, only each contact's guessed
 * relationship type (family, friend…) and country name. AI Special Reminders send display names (max 3 words).
 * Country news lookups send country names only. Mood, a user-chosen general preference and the
 * date/time/timezone may also be sent.
 */

const API_KEY = process.env.EXPO_PUBLIC_GEMINI_API_KEY;
// gemini-2.5-flash: fast and reliable in testing (flash-latest often timed out).
const MODEL = process.env.EXPO_PUBLIC_GEMINI_MODEL || "gemini-2.5-flash";
// Runs in the background only (reminder planning), so a generous timeout is fine.
const TIMEOUT_MS = 30_000;

export const isAIEnabled = (): boolean => Boolean(API_KEY);

// Used when the main model is overloaded (503) or rate-limited (429).
const FALLBACK_MODEL = "gemini-2.0-flash";

type GenerateOptions = { temperature?: number; webSearch?: boolean };

async function generateJSON<T>(
  prompt: string,
  model: string = MODEL,
  options: GenerateOptions = {}
): Promise<T | null> {
  if (!API_KEY) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": API_KEY },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          // Google Search grounding cannot be combined with JSON mode, so the
          // JSON is pulled out of the text reply below.
          ...(options.webSearch ? { tools: [{ google_search: {} }] } : {}),
          generationConfig: {
            temperature: options.temperature ?? 0.9,
            ...(options.webSearch ? {} : { responseMimeType: "application/json" }),
            // A little reasoning for dates/celebrations, capped to stay fast.
            ...(model.startsWith("gemini-2.5") ? { thinkingConfig: { thinkingBudget: 512 } } : {}),
          },
        }),
        signal: controller.signal,
      }
    );
    if (!res.ok) {
      console.warn("Gemini request failed:", model, res.status);
      if ((res.status === 503 || res.status === 429) && model !== FALLBACK_MODEL) {
        clearTimeout(timer);
        return generateJSON<T>(prompt, FALLBACK_MODEL, options);
      }
      return null;
    }
    const data = await res.json();
    const parts: { text?: string }[] = data?.candidates?.[0]?.content?.parts ?? [];
    const text = parts.map((part) => part.text ?? "").join("");
    if (!text) return null;
    if (!options.webSearch) return JSON.parse(text) as T;
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    return start >= 0 && end > start ? (JSON.parse(text.slice(start, end + 1)) as T) : null;
  } catch (error) {
    console.warn("Gemini unavailable:", error);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export type ReminderCandidate = {
  i: number;
  name: string;
  tags: string[]; // "VIP", "favorite", "family"
  reached: number;
  lastReachedDaysAgo: number | null;
  notifAttended: number;
  notifIgnored: number;
};

export type PlannedReminder = {
  i: number;
  sendAtLocal: string; // "YYYY-MM-DDTHH:mm" in the phone's local time
  title: string;
  body: string;
  why?: string;
};

export type HomeBannerCopy = {
  category: string;
  title: string;
  subtitle: string;
};

export async function aiGenerateHomeBanner(ctx: {
  date: string;
  weekday: string;
  timeZone: string;
  locale: string;
  preference: string;
  event: string;
  occasions?: { name: string; angle: string; daysAway: number }[];
}): Promise<HomeBannerCopy | null> {
  const prompt =
    `Create one original, warm, genuinely creative Callinster home banner that makes someone want ` +
    `to call a person they love today. If an occasion is listed, build the banner around its angle ` +
    `(e.g. Christmas season: call family and old friends before the rush; New Year: share your ` +
    `resolution with someone who will hold you accountable). Otherwise use the weekday, season or ` +
    `the user's broad preference. Be playful or poetic, specific rather than generic; no clichés ` +
    `like "stay connected" or "reach out today". Do not quote or attribute existing people. Title ` +
    `under 30 characters, subtitle under 70. No pressure or guilt, never mention AI.\n` +
    `Context (JSON): ${JSON.stringify(ctx)}\n` +
    `Return JSON: {"category":string,"title":string,"subtitle":string}`;

  const result = await generateJSON<HomeBannerCopy>(prompt, MODEL, { temperature: 1.1 });
  if (!result) return null;
  const title = String(result.title || "").trim().slice(0, 30);
  const subtitle = String(result.subtitle || "").trim().slice(0, 70);
  if (!title || !subtitle) return null;
  return {
    category: String(result.category || "Connection").trim().slice(0, 24),
    title,
    subtitle,
  };
}

export async function aiGenerateMotivationalQuote(ctx: {
  date: string;
  preference: string;
  event: string;
}): Promise<string | null> {
  const prompt =
    `Write one original, short motivational quote for a daily call-and-connection app. ` +
    `Make it uplifting, practical, and relevant to reaching out to people. Do not copy or ` +
    `attribute a real person's quote. No emoji. Maximum 70 characters. Avoid guilt or pressure.\n` +
    `Context (JSON): ${JSON.stringify(ctx)}\n` +
    `Return JSON: {"quote":string}`;
  const result = await generateJSON<{ quote?: string }>(prompt);
  const quote = String(result?.quote || "").trim().replace(/^["']|["']$/g, "");
  return quote ? quote.slice(0, 70) : null;
}

/**
 * Asks Gemini to plan 0–2 SPECIAL reminders (on top of the default nudges) using what the
 * app has learned about the user, who their contacts are to them, and the calendar.
 */
export async function aiPlanSpecialReminders(ctx: {
  nowLocal: string;
  weekday: string;
  timeZone: string;
  locale: string;
  mood: string;
  connectionPreference?: string;
  slotResponse: unknown;
  activeHours: unknown;
  preferredApp: string | null;
  recentAIReminders: string[];
  candidates: ReminderCandidate[];
}): Promise<PlannedReminder[] | null> {
  const prompt =
    `You plan special reminder notifications for Callinster, an app that helps people stay ` +
    `in touch by calling friends and family. These are EXTRA, personal notifications on top of ` +
    `the app's regular daily nudges, so only send one when there is a real reason.\n\n` +
    `Context (JSON):\n${JSON.stringify(ctx)}\n\n` +
    `If connectionPreference is present, use it to shape the tone or suggested contact method. ` +
    `Do not infer personal details beyond the user's selected preference.\n` +
    `How to decide:\n` +
    `1. Calendar: using the date, weekday and timezone/locale, consider seasons, public holidays, ` +
    `religious and cultural celebrations (e.g. Christmas, New Year, Easter, Eid, Mother's/Father's ` +
    `Day, Valentine's, Independence Day, harvest/festive seasons), weekends, month-end. If one is ` +
    `today or tomorrow, tie a reminder to it and pick the right people (e.g. family on Mother's Day).\n` +
    `2. Relationships: infer who each contact is to the user from tags and name words such as Mum, ` +
    `Dad, Bro, Sis, Aunty, Uncle, Pastor, Boss, Babe, Bestie, Coach, Grandma.\n` +
    `3. Behaviour: prefer people the user values (VIP, favorites, often reached) who have not been ` +
    `reached recently; avoid people whose reminders are usually ignored; schedule at times of day ` +
    `where slotResponse shows the user attends and activeHours shows they reach out.\n` +
    `4. Do not repeat anyone in recentAIReminders.\n` +
    `5. If nothing meaningful applies, return an empty list.\n\n` +
    `Rules: at most 2 reminders, within the next 36 hours, between 08:00 and 21:30 local time, ` +
    `at least 3 hours apart. Title max 45 chars and includes the contact's name. Body max 120 ` +
    `chars, warm and specific to the reason, sounds human, at most one emoji. ` +
    `Nigerian/African-friendly English is welcome.\n\n` +
    `Return JSON: {"reminders":[{"i":number,"sendAtLocal":"YYYY-MM-DDTHH:mm","title":string,` +
    `"body":string,"why":string}]}`;

  const out = await generateJSON<{ reminders?: PlannedReminder[] }>(prompt);
  if (!out || !Array.isArray(out.reminders)) return null;
  return out.reminders.slice(0, 2).map((r) => ({
    i: Number(r?.i),
    sendAtLocal: String(r?.sendAtLocal || ""),
    title: String(r?.title || "").slice(0, 60).trim(),
    body: String(r?.body || "").slice(0, 160).trim(),
    why: r?.why ? String(r.why).slice(0, 200) : undefined,
  }));
}

// ─── Creative nudge writer ───────────────────────────────────────────────────

export type NudgeBrief = {
  k: number;
  when: string; // e.g. "Fri 19:45"
  relationship: string; // partner | family | friend | mentor | professional | unknown
  role?: string; // mother, bestie, boss…
  vip: boolean;
  favorite: boolean;
  occasion?: string; // occasion name this nudge should lean into
  country?: string; // only when the contact lives abroad
  countryNews?: { kind: string; headline: string; angle: string };
};

export type NudgeCopy = { title: string; body: string };

/**
 * Writes the day's nudges in one call. Contact names are NOT sent: copy uses a
 * {name} placeholder that the app fills in on the device.
 */
export async function aiWriteNudges(ctx: {
  today: string;
  weekday: string;
  homeCountry: string;
  mood: string;
  moodHint: string;
  preference?: string;
  occasions: { name: string; angle: string; daysAway: number }[];
  recentTitles: string[];
  nudges: NudgeBrief[];
}): Promise<Map<number, NudgeCopy> | null> {
  if (ctx.nudges.length === 0) return new Map();
  const prompt =
    `You are the voice of Callinster, a warm, witty friend who nudges people to call the people who ` +
    `matter. Write one push notification per item in "nudges".\n\nContext (JSON):\n${JSON.stringify(ctx)}\n\n` +
    `Make each one feel hand-written and different from the others and from recentTitles. Mix forms: a ` +
    `question, a tiny scene, a playful dare, a conversation starter ("Ask {name} what…"), a memory prompt. ` +
    `Give a concrete reason or thing to talk about, never a generic "check in".\n` +
    `Tone by relationship: partner affectionate; family homely; friend playful; mentor grateful; ` +
    `professional brief and respectful (no festive intimacy). Unknown: friendly and neutral.\n` +
    `Occasion: if an item has "occasion", weave it in naturally using its angle from "occasions". ` +
    `Christmas season: family and friends first. New Year resolutions: suggest sharing the user's ` +
    `resolution with {name} and asking them to hold the user accountable. daysAway 1 means tomorrow.\n` +
    `countryNews: if present, it is about the country {name} lives in. Hardship (conflict, disaster, ` +
    `crisis): be gentle and compassionate, e.g. "There's a lot going on in Ukraine; {name} might love to ` +
    `hear from you." Never political, never graphic, no numbers, never claim {name} is affected. ` +
    `Celebration or holiday: joyful.\n` +
    `Mood "${ctx.mood}" (${ctx.moodHint}) sets the energy.\n` +
    `Rules: every title or body contains {name}; never invent facts about {name}; title max 45 chars; ` +
    `body max 130 chars; at most one emoji per nudge; no hashtags; no guilt; never mention AI or data; ` +
    `avoid "Don't forget", "Just a reminder", "touch base", "stay connected". Natural Nigerian/African ` +
    `English is welcome when homeCountry is Nigeria, but no heavy pidgin.\n` +
    `Return JSON: {"nudges":[{"k":number,"title":string,"body":string}]}`;

  const out = await generateJSON<{ nudges?: { k?: unknown; title?: unknown; body?: unknown }[] }>(
    prompt,
    MODEL,
    { temperature: 1.1 }
  );
  if (!out || !Array.isArray(out.nudges)) return null;
  const result = new Map<number, NudgeCopy>();
  for (const item of out.nudges) {
    const title = String(item?.title ?? "").trim().slice(0, 60);
    const body = String(item?.body ?? "").trim().slice(0, 160);
    const k = Number(item?.k);
    if (!Number.isInteger(k) || !title || !body) continue;
    if (!`${title} ${body}`.includes("{name}")) continue;
    result.set(k, { title, body });
  }
  return result;
}

export type CountryPulse = {
  code: string;
  kind: "hardship" | "celebration" | "holiday" | "news";
  headline: string;
  angle: string;
};

/**
 * Uses Google Search grounding to find notable things happening now in the
 * countries the user's contacts live in. Only country names are sent.
 */
export async function aiGetCountryPulse(ctx: {
  date: string;
  countries: { code: string; name: string }[];
}): Promise<CountryPulse[] | null> {
  if (ctx.countries.length === 0) return [];
  const prompt =
    `Today is ${ctx.date}. For each country below, search the web for anything significant happening ` +
    `now (last 7 days or next 3 days) that would make it natural to check on a friend or relative ` +
    `living there: a national holiday or festival, a big national celebration, severe weather or a ` +
    `natural disaster, conflict or a security crisis, major outages or hardship. Only include verified ` +
    `events from reputable sources; skip countries with nothing notable. Describe hardship neutrally ` +
    `and compassionately: no politics, no sides, no graphic details, no casualty numbers.\n` +
    `Countries: ${JSON.stringify(ctx.countries)}\n` +
    `Reply with ONLY this JSON: {"countries":[{"code":"UA","kind":"hardship|celebration|holiday|news",` +
    `"headline":"max 60 chars","angle":"max 110 chars: why a call from a friend would mean a lot now"}]}`;
  const out = await generateJSON<{ countries?: Partial<CountryPulse>[] }>(prompt, MODEL, {
    temperature: 0.3,
    webSearch: true,
  });
  if (!out || !Array.isArray(out.countries)) return null;
  const allowed = new Set(ctx.countries.map((c) => c.code));
  const kinds = ["hardship", "celebration", "holiday", "news"];
  return out.countries
    .filter((c) => c && allowed.has(String(c.code)) && kinds.includes(String(c.kind)) && c.headline)
    .map((c) => ({
      code: String(c.code),
      kind: c.kind as CountryPulse["kind"],
      headline: String(c.headline).slice(0, 80),
      angle: String(c.angle ?? "").slice(0, 140),
    }));
}
