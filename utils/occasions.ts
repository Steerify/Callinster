/**
 * Communication-linked occasions (Christmas, New Year resolutions, Mother's Day,
 * Mental Health Day, "happy new month"…) and who each one is about. The nudge
 * planner uses this to choose WHO to suggest (family over colleagues at Christmas,
 * an accountability partner for resolutions) and to steer the AI writer.
 *
 * Everything here runs on the device; contact names never leave the phone.
 */

export type Relationship = "partner" | "family" | "friend" | "mentor" | "professional" | "unknown";
export type Role =
  | "partner" | "wife" | "husband"
  | "mother" | "father" | "grandmother" | "grandfather"
  | "sister" | "brother" | "cousin" | "aunt" | "uncle" | "child" | "in-law" | "relative"
  | "bestie" | "friend"
  | "pastor" | "teacher"
  | "boss" | "colleague" | "service";

export type ContactRelation = { relationship: Relationship; role?: Role };

export type OccasionTemplate = { title: string; body: string };

export type Occasion = {
  id: string;
  name: string;
  emoji: string;
  /** Still sent (one a day) when regular daily nudges are switched off. */
  major: boolean;
  /** "broad" greetings suit anyone not avoided; "targeted" ones only suit preferred people. */
  audience: "broad" | "targeted";
  /** Share of the day's nudges steered toward preferred people. */
  share: number;
  prefer: Relationship[];
  preferRoles?: Role[];
  avoid: Relationship[];
  /** Guidance for the AI writer: what the day means and good angles. */
  angle: string;
  templates: OccasionTemplate[];
  /** 0 = today, 1 = tomorrow (lead-up day). */
  daysAway: number;
  priority: number;
};

type Definition = Omit<Occasion, "daysAway"> & {
  countries?: string[];
  leadDays?: number;
  ranges: (year: number, home: string) => [Date, Date][];
};

// ─── Date helpers ────────────────────────────────────────────────────────────

const day = (y: number, m: number, d: number) => new Date(y, m - 1, d);
const addDays = (date: Date, days: number) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
const one = (date: Date): [Date, Date][] => [[date, date]];
const dayNumber = (date: Date) => Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);

function nthWeekday(year: number, month: number, weekday: number, n: number): Date {
  const first = day(year, month, 1);
  const offset = (weekday - first.getDay() + 7) % 7;
  return day(year, month, 1 + offset + (n - 1) * 7);
}

/** Western (Gregorian) Easter Sunday. */
function easterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const date = ((h + l - 7 * m + 114) % 31) + 1;
  return day(year, month, date);
}

// Eid dates follow the moon and can shift by a day locally, so each window
// spans the day before to the day after.
const EID_AL_FITR: Record<number, [number, number]> = { 2026: [3, 20], 2027: [3, 10], 2028: [2, 27], 2029: [2, 14] };
const EID_AL_ADHA: Record<number, [number, number]> = { 2026: [5, 27], 2027: [5, 17], 2028: [5, 5], 2029: [4, 24] };
const eidRange = (table: Record<number, [number, number]>, year: number): [Date, Date][] => {
  const entry = table[year];
  if (!entry) return [];
  const date = day(year, entry[0], entry[1]);
  return [[addDays(date, -1), addDays(date, 1)]];
};

const MOTHERING_SUNDAY_COUNTRIES = ["NG", "GB", "IE"];
const NEW_MONTH_COUNTRIES = ["NG", "GH", "KE", "UG", "CM"];
const NATIONAL_DAYS: Record<string, { month: number; date: number; name: string }> = {
  NG: { month: 10, date: 1, name: "Nigeria's Independence Day" },
  GH: { month: 3, date: 6, name: "Ghana's Independence Day" },
  KE: { month: 12, date: 12, name: "Jamhuri Day" },
  ZA: { month: 4, date: 27, name: "Freedom Day" },
  UG: { month: 10, date: 9, name: "Uganda's Independence Day" },
  TZ: { month: 12, date: 9, name: "Tanzania's Independence Day" },
  CM: { month: 5, date: 20, name: "Cameroon's National Day" },
  RW: { month: 7, date: 4, name: "Liberation Day" },
  US: { month: 7, date: 4, name: "Independence Day" },
  CA: { month: 7, date: 1, name: "Canada Day" },
  IN: { month: 8, date: 15, name: "Independence Day" },
  IE: { month: 3, date: 17, name: "St Patrick's Day" },
  UA: { month: 8, date: 24, name: "Ukraine's Independence Day" },
};

// ─── Occasions ───────────────────────────────────────────────────────────────

const CLOSE_CIRCLE: Relationship[] = ["family", "partner", "friend"];

const DEFINITIONS: Definition[] = [
  {
    id: "christmas",
    name: "Christmas",
    emoji: "🎄",
    major: true,
    audience: "broad",
    share: 0.8,
    priority: 95,
    prefer: CLOSE_CIRCLE,
    avoid: ["professional"],
    angle:
      "Christmas Eve to Boxing Day. Families gather, people travel home, children open gifts, kitchens are busy. " +
      "Call family first, then close friends. Ask who made it home, what is cooking, the best gift so far. " +
      "Boxing Day is perfect for friends. Work contacts can wait until after the holidays.",
    ranges: (y) => [[day(y, 12, 24), day(y, 12, 26)]],
    templates: [
      { title: "🎄 Ring in Christmas with {name}", body: "Ask {name} what's on the table this Christmas. A call beats a forwarded broadcast every time." },
      { title: "🎁 The gift {name} actually wants", body: "Your voice, for five minutes. Call {name} and swap Christmas stories." },
      { title: "✨ Who made it home, {name}?", body: "Christmas is better shared. Call {name} and hear how the celebration is going." },
    ],
  },
  {
    id: "christmas-season",
    name: "Christmas season",
    emoji: "🎄",
    major: false,
    audience: "broad",
    share: 0.6,
    priority: 70,
    prefer: CLOSE_CIRCLE,
    avoid: ["professional"],
    angle:
      "The countdown to Christmas: trips home are being planned, gifts bought, end-of-year parties everywhere. " +
      "Reconnect with family and old friends before the rush: ask about travel plans, Christmas menus, " +
      "who is coming home. Leave colleagues for after the holidays.",
    ranges: (y) => [[day(y, 12, 15), day(y, 12, 23)]],
    templates: [
      { title: "🎄 Going home this Christmas, {name}?", body: "Christmas is around the corner. Ask {name} about their plans before December gets crazy." },
      { title: "🛍️ Festive countdown with {name}", body: "Before the holiday rush peaks, call {name} and ask what they're most looking forward to." },
      { title: "🎶 'Tis the season to call {name}", body: "Skip the forwarded message. {name} would love to hear you laugh this festive season." },
    ],
  },
  {
    id: "year-end",
    name: "Year-end",
    emoji: "🙏",
    major: false,
    audience: "broad",
    share: 0.5,
    priority: 70,
    prefer: ["friend", "family", "mentor", "partner"],
    avoid: [],
    angle:
      "The quiet days between Christmas and New Year. Reflect on the year, thank the people who showed up for you, " +
      "and reconnect with someone you drifted from. Ask about their highlight of the year.",
    ranges: (y) => [[day(y, 12, 27), day(y, 12, 30)]],
    templates: [
      { title: "🙏 Thank {name} before the year ends", body: "Think of one way {name} showed up for you this year, then tell them." },
      { title: "📖 Close the year with {name}", body: "Ask {name}: what was the best thing that happened to you this year?" },
    ],
  },
  {
    id: "new-year",
    name: "New Year",
    emoji: "🥂",
    major: true,
    audience: "broad",
    share: 0.7,
    priority: 95,
    prefer: CLOSE_CIRCLE,
    avoid: ["professional"],
    angle:
      "Crossover night and the first days of the year. Send warm wishes for the year ahead, share a favourite memory " +
      "from last year. Crossover-night calls and New Year voice notes are a big deal in Nigeria.",
    ranges: (y) => [[day(y, 1, 1), day(y, 1, 2)], [day(y, 12, 31), day(y, 12, 31)]],
    templates: [
      { title: "🥂 First call of the year: {name}?", body: "Start the year with a voice you love. Wish {name} a blessed, beautiful year." },
      { title: "✨ Happy New Year, {name}!", body: "A crossover message is nice. A call is better. Make {name}'s first days of the year warmer." },
    ],
  },
  {
    id: "resolutions",
    name: "New Year resolutions",
    emoji: "🎯",
    major: false,
    audience: "targeted",
    share: 0.34,
    priority: 80,
    prefer: ["partner", "friend", "mentor"],
    preferRoles: ["partner", "wife", "husband", "bestie", "sister", "brother", "teacher"],
    avoid: ["professional"],
    angle:
      "Resolution season. Suggest the user shares their New Year resolution with this person and asks them to " +
      "lovingly hold them accountable, then asks for theirs. Suggest a monthly check-in. Best with a partner, " +
      "best friend, sibling or mentor.",
    ranges: (y) => [[day(y, 1, 1), day(y, 1, 14)]],
    templates: [
      { title: "🎯 Tell {name} your resolution", body: "Goals stick when someone's watching. Share yours with {name} and ask them to check on you." },
      { title: "🤝 Make {name} your accountability buddy", body: "Swap New Year resolutions with {name} and agree to check in on each other next month." },
    ],
  },
  {
    id: "valentines",
    name: "Valentine's Day",
    emoji: "❤️",
    major: true,
    audience: "broad",
    share: 0.6,
    priority: 85,
    prefer: CLOSE_CIRCLE,
    preferRoles: ["partner", "wife", "husband"],
    avoid: ["professional"],
    angle:
      "Valentine's: partners first. Tell them one specific thing you love about them. Friends and family deserve " +
      "love too, so a call to say 'I appreciate you' fits.",
    ranges: (y) => [[day(y, 2, 13), day(y, 2, 14)]],
    templates: [
      { title: "❤️ Tell {name} why they matter", body: "Not just 'happy Valentine's'. Tell {name} one specific thing you love about them." },
      { title: "💌 A love call for {name}", body: "Roses fade; a heartfelt call stays. Make {name} smile today." },
    ],
  },
  {
    id: "womens-day",
    name: "International Women's Day",
    emoji: "💐",
    major: false,
    audience: "targeted",
    share: 0.5,
    priority: 60,
    prefer: [],
    preferRoles: ["mother", "sister", "grandmother", "aunt", "wife"],
    avoid: [],
    angle: "International Women's Day: celebrate a woman who shaped you. Tell her one specific thing she taught you.",
    ranges: (y) => one(day(y, 3, 8)),
    templates: [
      { title: "💐 Celebrate {name} today", body: "It's International Women's Day. Tell {name} one thing she taught you that you still use." },
    ],
  },
  {
    id: "mothers-day",
    name: "Mother's Day",
    emoji: "💐",
    major: true,
    audience: "targeted",
    share: 0.7,
    priority: 90,
    leadDays: 1,
    prefer: [],
    preferRoles: ["mother", "grandmother", "aunt"],
    avoid: ["professional"],
    angle:
      "Mother's Day (Mothering Sunday in Nigeria and the UK): honour mum and the mother figures in your life, like " +
      "grandma, aunties and the mothers in your church or community. Call, don't just text.",
    ranges: (y, home) =>
      one(MOTHERING_SUNDAY_COUNTRIES.includes(home) ? addDays(easterSunday(y), -21) : nthWeekday(y, 5, 0, 2)),
    templates: [
      { title: "💐 Call {name}: it's her day", body: "Mother's Day is better with your voice in it. Tell {name} what she means to you." },
      { title: "🌷 A thank-you call for {name}", body: "From the prayers to the advice you ignored, thank {name} today." },
    ],
  },
  {
    id: "easter",
    name: "Easter",
    emoji: "🐣",
    major: true,
    audience: "broad",
    share: 0.5,
    priority: 85,
    prefer: CLOSE_CIRCLE,
    avoid: ["professional"],
    angle: "Easter weekend: church, family lunches and rest. Wish people a happy Easter and ask how they're spending the long weekend.",
    ranges: (y) => {
      const easter = easterSunday(y);
      return [[addDays(easter, -2), addDays(easter, 1)]];
    },
    templates: [
      { title: "🐣 Happy Easter, {name}!", body: "Ask {name} how they're spending the long weekend: church, rest or rice?" },
      { title: "🌅 Easter check-in with {name}", body: "New beginnings feel better shared. Call {name} and catch up this Easter." },
    ],
  },
  {
    id: "eid-al-fitr",
    name: "Eid al-Fitr",
    emoji: "🌙",
    major: true,
    audience: "broad",
    share: 0.4,
    priority: 85,
    prefer: ["friend", "family"],
    avoid: [],
    angle:
      "Eid al-Fitr celebrations around now. Suggest warm Eid Mubarak wishes to friends and neighbours who celebrate, " +
      "and asking about the celebrations and food. Never assume anyone's religion: phrase it as 'if they're celebrating'.",
    ranges: (y) => eidRange(EID_AL_FITR, y),
    templates: [
      { title: "🌙 Eid greetings for {name}", body: "If {name} is celebrating Eid, a warm 'Eid Mubarak' call will mean a lot today." },
    ],
  },
  {
    id: "eid-al-adha",
    name: "Eid al-Adha",
    emoji: "🌙",
    major: true,
    audience: "broad",
    share: 0.4,
    priority: 85,
    prefer: ["friend", "family"],
    avoid: [],
    angle:
      "Eid al-Adha (Sallah) celebrations around now. Suggest Eid Mubarak wishes to friends and neighbours who celebrate. " +
      "Never assume anyone's religion: phrase it as 'if they're celebrating'.",
    ranges: (y) => eidRange(EID_AL_ADHA, y),
    templates: [
      { title: "🌙 Sallah greetings for {name}", body: "If {name} is celebrating Eid, call and share in the joy. Ask about the ram!" },
    ],
  },
  {
    id: "siblings-day",
    name: "Siblings Day",
    emoji: "👫",
    major: false,
    audience: "targeted",
    share: 0.6,
    priority: 60,
    prefer: [],
    preferRoles: ["sister", "brother", "cousin"],
    avoid: [],
    angle: "Siblings Day: call a brother, sister or cousin, and bring up a childhood memory or an old inside joke.",
    ranges: (y) => one(day(y, 4, 10)),
    templates: [
      { title: "👫 Siblings Day: call {name}", body: "Bring up that childhood story only you and {name} remember." },
    ],
  },
  {
    id: "workers-day",
    name: "Workers' Day",
    emoji: "🛠️",
    major: false,
    audience: "targeted",
    share: 0.5,
    priority: 60,
    prefer: ["professional"],
    preferRoles: ["colleague", "boss"],
    avoid: [],
    angle: "Workers' Day public holiday: appreciate a colleague who made work lighter, or a friend who has been grinding hard.",
    ranges: (y) => one(day(y, 5, 1)),
    templates: [
      { title: "🛠️ Appreciate {name} this Workers' Day", body: "Tell {name} one way they made work easier this year. It'll make their holiday." },
    ],
  },
  {
    id: "families-day",
    name: "International Day of Families",
    emoji: "🏡",
    major: false,
    audience: "targeted",
    share: 0.5,
    priority: 50,
    prefer: ["family"],
    avoid: [],
    angle: "International Day of Families: call home, ask about everyone and plan the next family get-together.",
    ranges: (y) => one(day(y, 5, 15)),
    templates: [
      { title: "🏡 Family day: check on {name}", body: "Ask {name} how everyone at home is doing, and plan your next meet-up." },
    ],
  },
  {
    id: "childrens-day",
    name: "Children's Day",
    emoji: "🎈",
    major: false,
    audience: "targeted",
    share: 0.4,
    priority: 60,
    countries: ["NG"],
    prefer: ["family"],
    preferRoles: ["child"],
    avoid: [],
    angle: "Children's Day in Nigeria: call a niece, nephew or godchild, or the parents of little ones you love.",
    ranges: (y) => one(day(y, 5, 27)),
    templates: [
      { title: "🎈 Children's Day with {name}", body: "Call {name} and send some love to the little ones today." },
    ],
  },
  {
    id: "democracy-day",
    name: "Democracy Day",
    emoji: "🇳🇬",
    major: false,
    audience: "broad",
    share: 0.4,
    priority: 55,
    countries: ["NG"],
    prefer: ["friend", "family"],
    avoid: [],
    angle: "Democracy Day public holiday in Nigeria: a free day to catch up properly with friends.",
    ranges: (y) => one(day(y, 6, 12)),
    templates: [
      { title: "🇳🇬 Holiday catch-up with {name}", body: "A free day is perfect for that long-overdue call with {name}." },
    ],
  },
  {
    id: "fathers-day",
    name: "Father's Day",
    emoji: "👔",
    major: true,
    audience: "targeted",
    share: 0.7,
    priority: 90,
    leadDays: 1,
    prefer: [],
    preferRoles: ["father", "grandfather", "uncle"],
    avoid: ["professional"],
    angle: "Father's Day: celebrate dad and father figures like grandpa, uncles and mentors. Remind him of something he taught you.",
    ranges: (y) => one(nthWeekday(y, 6, 0, 3)),
    templates: [
      { title: "👔 Call {name}: it's his day", body: "Remind {name} of one thing he taught you. It'll make his whole Father's Day." },
      { title: "🧔 A Father's Day thank-you for {name}", body: "Dads rarely ask for anything. Give {name} a call he'll remember." },
    ],
  },
  {
    id: "friendship-day",
    name: "International Day of Friendship",
    emoji: "🤝",
    major: false,
    audience: "targeted",
    share: 0.6,
    priority: 60,
    prefer: ["friend"],
    preferRoles: ["bestie", "friend"],
    avoid: [],
    angle: "International Day of Friendship: call the friend who always shows up and remind them how you met.",
    ranges: (y) => one(day(y, 7, 30)),
    templates: [
      { title: "🤝 Friendship Day: call {name}", body: "Remind {name} how you met, and why you're still friends." },
    ],
  },
  {
    id: "teachers-day",
    name: "World Teachers' Day",
    emoji: "🍎",
    major: false,
    audience: "targeted",
    share: 0.4,
    priority: 50,
    prefer: ["mentor"],
    preferRoles: ["teacher", "pastor"],
    avoid: [],
    angle: "World Teachers' Day: thank a teacher, coach, lecturer or mentor who believed in you.",
    ranges: (y) => one(day(y, 10, 5)),
    templates: [
      { title: "🍎 Thank {name} today", body: "It's World Teachers' Day. Tell {name} how their guidance still shows up in your life." },
    ],
  },
  {
    id: "mental-health-day",
    name: "World Mental Health Day",
    emoji: "💚",
    major: false,
    audience: "broad",
    share: 0.5,
    priority: 60,
    prefer: ["friend", "family"],
    avoid: ["professional"],
    angle:
      "World Mental Health Day: check on the friend who has been quiet lately. 'How are you, really?' goes a long way. " +
      "Gentle and low-pressure.",
    ranges: (y) => one(day(y, 10, 10)),
    templates: [
      { title: "💚 How is {name}, really?", body: "It's World Mental Health Day. A gentle 'How are you, really?' to {name} could mean a lot." },
    ],
  },
  {
    id: "bosses-day",
    name: "Boss's Day",
    emoji: "💼",
    major: false,
    audience: "targeted",
    share: 0.3,
    priority: 40,
    prefer: [],
    preferRoles: ["boss"],
    avoid: [],
    angle: "Boss's Day: a short, sincere thank-you to a manager or mentor who helped you grow.",
    ranges: (y) => one(day(y, 10, 16)),
    templates: [
      { title: "💼 A quick thank-you to {name}", body: "It's Boss's Day. One sincere line of thanks to {name} goes a long way." },
    ],
  },
  {
    id: "mens-day",
    name: "International Men's Day",
    emoji: "💪",
    major: false,
    audience: "targeted",
    share: 0.5,
    priority: 55,
    prefer: [],
    preferRoles: ["father", "brother", "grandfather", "uncle", "husband"],
    avoid: [],
    angle: "International Men's Day: check on the men in your life. Men rarely get asked how they're really doing.",
    ranges: (y) => one(day(y, 11, 19)),
    templates: [
      { title: "💪 Check on {name} today", body: "It's International Men's Day. Men rarely get asked how they're doing, so ask {name}." },
    ],
  },
  {
    id: "hello-day",
    name: "World Hello Day",
    emoji: "👋",
    major: false,
    audience: "broad",
    share: 0.3,
    priority: 45,
    prefer: ["friend", "unknown"],
    avoid: [],
    angle: "World Hello Day: say hello to someone you haven't spoken to in ages, no reason needed.",
    ranges: (y) => one(day(y, 11, 21)),
    templates: [
      { title: "👋 World Hello Day: {name}", body: "No reason needed. Say hello to {name} and see where the conversation goes." },
    ],
  },
  {
    id: "thanksgiving",
    name: "Thanksgiving",
    emoji: "🍂",
    major: true,
    audience: "broad",
    share: 0.6,
    priority: 85,
    countries: ["US", "CA"],
    prefer: CLOSE_CIRCLE,
    avoid: ["professional"],
    angle: "Thanksgiving: tell people one specific thing you are grateful for about them.",
    ranges: (y, home) => one(home === "CA" ? nthWeekday(y, 10, 1, 2) : nthWeekday(y, 11, 4, 4)),
    templates: [
      { title: "🍂 A gratitude call for {name}", body: "Tell {name} one thing you're thankful for about them this Thanksgiving." },
    ],
  },
  {
    id: "new-month",
    name: "New month",
    emoji: "🌟",
    major: false,
    audience: "broad",
    share: 0.4,
    priority: 40,
    countries: NEW_MONTH_COUNTRIES,
    prefer: ["friend", "family", "mentor", "partner"],
    avoid: [],
    angle:
      "First day of a new month. 'Happy new month' wishes are a much-loved West and East African habit: send a warm " +
      "new-month blessing or ask what they're aiming for this month.",
    ranges: (y) => Array.from({ length: 11 }, (_, i) => one(day(y, i + 2, 1))[0]),
    templates: [
      { title: "🌟 Happy new month, {name}!", body: "Send {name} a new-month blessing, or ask what they're chasing this month." },
      { title: "📅 New month, fresh start with {name}", body: "Kick off the month by checking on {name}. A short call sets a warm tone." },
    ],
  },
];

function nationalDayDefinition(home: string): Definition | null {
  const entry = NATIONAL_DAYS[home];
  if (!entry) return null;
  return {
    id: "national-day",
    name: entry.name,
    emoji: "🎉",
    major: true,
    audience: "broad",
    share: 0.4,
    priority: 75,
    prefer: ["friend", "family"],
    avoid: [],
    angle: `${entry.name}: a public holiday. Catch up with friends and family, share the national pride and the holiday plans.`,
    ranges: (y) => one(day(y, entry.month, entry.date)),
    templates: [
      { title: `🎉 ${entry.name}: call {name}`, body: "It's a public holiday, the perfect excuse for a proper catch-up with {name}." },
    ],
  };
}

/** Occasions active on `date` (or starting tomorrow, for lead-up days), most important first. */
export function getOccasions(date: Date, homeCountry = "NG"): Occasion[] {
  const today = dayNumber(date);
  const year = date.getFullYear();
  const definitions = [...DEFINITIONS];
  const national = nationalDayDefinition(homeCountry);
  if (national) definitions.push(national);

  const active: Occasion[] = [];
  for (const def of definitions) {
    if (def.countries && !def.countries.includes(homeCountry)) continue;
    const ranges = [year - 1, year, year + 1].flatMap((y) => def.ranges(y, homeCountry));
    let daysAway: number | null = null;
    for (const [start, end] of ranges) {
      const from = dayNumber(start);
      const to = dayNumber(end);
      if (today >= from && today <= to) {
        daysAway = 0;
        break;
      }
      const lead = def.leadDays ?? 0;
      if (lead > 0 && from - today > 0 && from - today <= lead) daysAway = from - today;
    }
    if (daysAway === null) continue;
    const { countries: _countries, leadDays: _leadDays, ranges: _ranges, ...occasion } = def;
    active.push({ ...occasion, daysAway });
  }
  return active.sort((a, b) => a.daysAway - b.daysAway || b.priority - a.priority);
}

// ─── Relationships ───────────────────────────────────────────────────────────

const ROLE_PATTERNS: [Role, Relationship, RegExp][] = [
  ["in-law", "family", /\b(in[\s-]?laws?|inlaws?)\b/],
  ["service", "professional", /\b(ltd|limited|ventures|enterprises?|services|global|concepts|plc|inc|agency|clinic|hospital|pharmacy|hotel|salon|barbers?|boutique|store|shop|mechanic|tailor|plumber|electrician|carpenter|vulcanizer|driver|rider|dispatch|delivery|logistics|landlord|caretaker|realtor|estate|agent|customer care|support|repairs?|bank|insurance|dstv|gotv|mtn|glo|airtel|9mobile|uber|bolt|taxi|security|vendor|supplier|client|customer)\b/],
  ["boss", "professional", /\b(boss|oga|ceo|md|gm|hod|manager|director|supervisor|chairman)\b/],
  ["colleague", "professional", /\b(colleague|co-?worker|office|work|hr|team|dept|department)\b/],
  ["pastor", "mentor", /\b(pastor|pst|rev|reverend|bishop|imam|sheikh|ustaz|alfa|priest|deacon(?:ess)?|evangelist|prophet(?:ess)?|man of god)\b/],
  ["teacher", "mentor", /\b(teacher|tutor|prof|professor|lecturer|coach|mentor|principal|headmaster|headmistress)\b/],
  ["husband", "partner", /\b(husband|hubby|hubbie)\b/],
  ["wife", "partner", /\b(wife|wifey|wifeyy)\b/],
  ["partner", "partner", /\b(bae|babe|babes|my love|my heart|sweetheart|sweetie|darling|honey|boo|fianc[eé]e?|boyfriend|girlfriend|my king|my queen|soulmate)\b|[❤💕💖💘💞😍🥰💍]/u],
  ["grandmother", "family", /\b(grandma|granny|grandmother|grand ma|nana)\b/],
  ["grandfather", "family", /\b(grandpa|grandfather|grand pa|gramps)\b/],
  ["mother", "family", /\b(mom|mum|mummy|mommy|mama|mamma|mother|mumsy|nne|iya|maami|mami)\b/],
  ["father", "family", /\b(dad|daddy|papa|pops|father|baba|nna|dady|popsy)\b/],
  ["sister", "family", /\b(sis|sister|sista|sissy)\b/],
  ["brother", "family", /\b(bro|brother|broda|bros)\b/],
  ["aunt", "family", /\b(aunt|aunty|auntie)\b/],
  ["uncle", "family", /\b(uncle|unc)\b/],
  ["cousin", "family", /\b(cousin|cuz|coz)\b/],
  ["child", "family", /\b(son|daughter|nephew|niece|godson|goddaughter|godchild)\b/],
  ["relative", "family", /\b(family|home|twin)\b/],
  ["bestie", "friend", /\b(bestie|besty|bff|best friend|bestfriend|bestie)\b/],
  ["friend", "friend", /\b(friend|padi|paddy|pal|buddy|mate|homie|guy|my g|classmate|roomie|roommate|neighbou?r|nysc|uni|school|church|gym)\b/],
];

const relationCache = new Map<string, ContactRelation>();

/** Guesses who a contact is to the user from how they saved the name ("Mummy", "Babe ❤️", "Oga Tunde"). */
export function classifyRelationship(name: string): ContactRelation {
  const cached = relationCache.get(name);
  if (cached) return cached;
  const lower = name.toLowerCase();
  let result: ContactRelation = { relationship: "unknown" };
  for (const [role, relationship, pattern] of ROLE_PATTERNS) {
    if (pattern.test(lower)) {
      result = { relationship, role };
      break;
    }
  }
  if (relationCache.size > 5000) relationCache.clear();
  relationCache.set(name, result);
  return result;
}

/** How well a contact suits an occasion: 3 exact role, 2 relationship, 1 close favorite, 0 neutral, -1 avoid. */
export function occasionAffinity(occasion: Occasion, relation: ContactRelation, isFavorite: boolean): number {
  if (occasion.avoid.includes(relation.relationship)) return -1;
  if (relation.role && occasion.preferRoles?.includes(relation.role)) return 3;
  if (occasion.prefer.includes(relation.relationship)) return 2;
  if (isFavorite && occasion.audience === "broad") return 1;
  return 0;
}

/** Whether occasion-themed copy makes sense for this contact. */
export function fitsOccasion(occasion: Occasion, relation: ContactRelation, isFavorite: boolean): boolean {
  const affinity = occasionAffinity(occasion, relation, isFavorite);
  return occasion.audience === "broad" ? affinity >= 0 : affinity >= 2;
}

export function fillTemplate(template: OccasionTemplate, values: Record<string, string>): OccasionTemplate {
  const fill = (text: string) => text.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match);
  return { title: fill(template.title), body: fill(template.body) };
}

export function pickTemplate(occasion: Occasion, seed: number): OccasionTemplate {
  if (occasion.daysAway > 0) {
    return {
      title: `${occasion.emoji} ${occasion.name} is tomorrow`,
      body: `Plan something small for {name}: a call tomorrow will mean a lot.`,
    };
  }
  return occasion.templates[Math.abs(seed) % occasion.templates.length];
}

// ─── Country pulse fallbacks (used if the AI writer is unavailable) ──────────

export type CountryPulseKind = "hardship" | "celebration" | "holiday" | "news";

export const COUNTRY_TEMPLATES: Record<CountryPulseKind, OccasionTemplate[]> = {
  hardship: [
    { title: "🌍 Thinking of {name}", body: "There's a lot happening in {country} right now. A quick call could mean the world to {name}." },
    { title: "💛 Check on {name} today", body: "With everything going on in {country}, {name} might really appreciate hearing your voice." },
  ],
  celebration: [
    { title: "🎉 {country} is celebrating!", body: "Big moment in {country}. Call {name} and celebrate with them." },
  ],
  holiday: [
    { title: "🎊 Holiday in {country}", body: "It's a special day in {country}. Send {name} your warm wishes with a call." },
  ],
  news: [
    { title: "🌍 Say hi to {name} in {country}", body: "A lot is happening in {country} lately. Ask {name} how life over there is going." },
  ],
};
