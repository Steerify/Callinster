/**
 * Works out which country a contact's phone number belongs to, from its
 * international calling code. Numbers saved in local format (e.g. 0803…) are
 * assumed to be in the user's home country. Everything runs on the device.
 */
import type { MyContact } from "../types/callinster";

export type Country = { code: string; name: string };

// Calling code → [ISO code, name]. Longest prefix wins.
const CALLING_CODES: Record<string, [string, string]> = {
  "1": ["US", "the United States"],
  "7": ["RU", "Russia"],
  "76": ["KZ", "Kazakhstan"],
  "77": ["KZ", "Kazakhstan"],
  "20": ["EG", "Egypt"],
  "27": ["ZA", "South Africa"],
  "30": ["GR", "Greece"],
  "31": ["NL", "the Netherlands"],
  "32": ["BE", "Belgium"],
  "33": ["FR", "France"],
  "34": ["ES", "Spain"],
  "36": ["HU", "Hungary"],
  "39": ["IT", "Italy"],
  "40": ["RO", "Romania"],
  "41": ["CH", "Switzerland"],
  "43": ["AT", "Austria"],
  "44": ["GB", "the United Kingdom"],
  "45": ["DK", "Denmark"],
  "46": ["SE", "Sweden"],
  "47": ["NO", "Norway"],
  "48": ["PL", "Poland"],
  "49": ["DE", "Germany"],
  "51": ["PE", "Peru"],
  "52": ["MX", "Mexico"],
  "53": ["CU", "Cuba"],
  "54": ["AR", "Argentina"],
  "55": ["BR", "Brazil"],
  "56": ["CL", "Chile"],
  "57": ["CO", "Colombia"],
  "58": ["VE", "Venezuela"],
  "60": ["MY", "Malaysia"],
  "61": ["AU", "Australia"],
  "62": ["ID", "Indonesia"],
  "63": ["PH", "the Philippines"],
  "64": ["NZ", "New Zealand"],
  "65": ["SG", "Singapore"],
  "66": ["TH", "Thailand"],
  "81": ["JP", "Japan"],
  "82": ["KR", "South Korea"],
  "84": ["VN", "Vietnam"],
  "86": ["CN", "China"],
  "90": ["TR", "Türkiye"],
  "91": ["IN", "India"],
  "92": ["PK", "Pakistan"],
  "93": ["AF", "Afghanistan"],
  "94": ["LK", "Sri Lanka"],
  "95": ["MM", "Myanmar"],
  "98": ["IR", "Iran"],
  "211": ["SS", "South Sudan"],
  "212": ["MA", "Morocco"],
  "213": ["DZ", "Algeria"],
  "216": ["TN", "Tunisia"],
  "218": ["LY", "Libya"],
  "220": ["GM", "The Gambia"],
  "221": ["SN", "Senegal"],
  "222": ["MR", "Mauritania"],
  "223": ["ML", "Mali"],
  "224": ["GN", "Guinea"],
  "225": ["CI", "Côte d'Ivoire"],
  "226": ["BF", "Burkina Faso"],
  "227": ["NE", "Niger"],
  "228": ["TG", "Togo"],
  "229": ["BJ", "Benin"],
  "230": ["MU", "Mauritius"],
  "231": ["LR", "Liberia"],
  "232": ["SL", "Sierra Leone"],
  "233": ["GH", "Ghana"],
  "234": ["NG", "Nigeria"],
  "235": ["TD", "Chad"],
  "236": ["CF", "the Central African Republic"],
  "237": ["CM", "Cameroon"],
  "238": ["CV", "Cape Verde"],
  "240": ["GQ", "Equatorial Guinea"],
  "241": ["GA", "Gabon"],
  "242": ["CG", "the Republic of the Congo"],
  "243": ["CD", "the DR Congo"],
  "244": ["AO", "Angola"],
  "249": ["SD", "Sudan"],
  "250": ["RW", "Rwanda"],
  "251": ["ET", "Ethiopia"],
  "252": ["SO", "Somalia"],
  "253": ["DJ", "Djibouti"],
  "254": ["KE", "Kenya"],
  "255": ["TZ", "Tanzania"],
  "256": ["UG", "Uganda"],
  "257": ["BI", "Burundi"],
  "258": ["MZ", "Mozambique"],
  "260": ["ZM", "Zambia"],
  "261": ["MG", "Madagascar"],
  "263": ["ZW", "Zimbabwe"],
  "264": ["NA", "Namibia"],
  "265": ["MW", "Malawi"],
  "266": ["LS", "Lesotho"],
  "267": ["BW", "Botswana"],
  "268": ["SZ", "Eswatini"],
  "291": ["ER", "Eritrea"],
  "351": ["PT", "Portugal"],
  "352": ["LU", "Luxembourg"],
  "353": ["IE", "Ireland"],
  "354": ["IS", "Iceland"],
  "355": ["AL", "Albania"],
  "356": ["MT", "Malta"],
  "357": ["CY", "Cyprus"],
  "358": ["FI", "Finland"],
  "359": ["BG", "Bulgaria"],
  "370": ["LT", "Lithuania"],
  "371": ["LV", "Latvia"],
  "372": ["EE", "Estonia"],
  "373": ["MD", "Moldova"],
  "374": ["AM", "Armenia"],
  "375": ["BY", "Belarus"],
  "380": ["UA", "Ukraine"],
  "381": ["RS", "Serbia"],
  "385": ["HR", "Croatia"],
  "386": ["SI", "Slovenia"],
  "387": ["BA", "Bosnia and Herzegovina"],
  "420": ["CZ", "Czechia"],
  "421": ["SK", "Slovakia"],
  "502": ["GT", "Guatemala"],
  "503": ["SV", "El Salvador"],
  "504": ["HN", "Honduras"],
  "505": ["NI", "Nicaragua"],
  "506": ["CR", "Costa Rica"],
  "507": ["PA", "Panama"],
  "509": ["HT", "Haiti"],
  "591": ["BO", "Bolivia"],
  "593": ["EC", "Ecuador"],
  "595": ["PY", "Paraguay"],
  "598": ["UY", "Uruguay"],
  "852": ["HK", "Hong Kong"],
  "880": ["BD", "Bangladesh"],
  "886": ["TW", "Taiwan"],
  "961": ["LB", "Lebanon"],
  "962": ["JO", "Jordan"],
  "963": ["SY", "Syria"],
  "964": ["IQ", "Iraq"],
  "965": ["KW", "Kuwait"],
  "966": ["SA", "Saudi Arabia"],
  "967": ["YE", "Yemen"],
  "968": ["OM", "Oman"],
  "970": ["PS", "Palestine"],
  "971": ["AE", "the United Arab Emirates"],
  "972": ["IL", "Israel"],
  "973": ["BH", "Bahrain"],
  "974": ["QA", "Qatar"],
  "977": ["NP", "Nepal"],
  "994": ["AZ", "Azerbaijan"],
  "995": ["GE", "Georgia"],
  "998": ["UZ", "Uzbekistan"],
};

// +1 numbers outside the US, by area code.
const NANP_AREA_CODES: Record<string, [string, string]> = {
  "242": ["BS", "the Bahamas"],
  "246": ["BB", "Barbados"],
  "787": ["PR", "Puerto Rico"],
  "939": ["PR", "Puerto Rico"],
  "809": ["DO", "the Dominican Republic"],
  "829": ["DO", "the Dominican Republic"],
  "849": ["DO", "the Dominican Republic"],
  "868": ["TT", "Trinidad and Tobago"],
  "876": ["JM", "Jamaica"],
};
const CANADA_AREA_CODES = new Set(
  (
    "204 226 236 249 250 263 289 306 343 354 365 367 368 382 403 416 418 428 431 437 438 " +
    "450 460 468 474 506 514 519 548 579 581 584 587 604 613 639 647 672 683 705 709 742 " +
    "753 778 780 782 807 819 825 867 873 879 902 905"
  ).split(" ")
);

const TIMEZONE_COUNTRY: Record<string, string> = {
  "Africa/Lagos": "NG",
  "Africa/Accra": "GH",
  "Africa/Nairobi": "KE",
  "Africa/Johannesburg": "ZA",
  "Africa/Kampala": "UG",
  "Africa/Dar_es_Salaam": "TZ",
  "Africa/Douala": "CM",
  "Africa/Cairo": "EG",
  "Africa/Kigali": "RW",
  "Africa/Addis_Ababa": "ET",
  "Europe/London": "GB",
  "Europe/Dublin": "IE",
  "Europe/Kiev": "UA",
  "Europe/Kyiv": "UA",
  "Asia/Kolkata": "IN",
  "Asia/Calcutta": "IN",
  "Asia/Dubai": "AE",
  "America/Toronto": "CA",
  "America/Vancouver": "CA",
  "America/Edmonton": "CA",
  "America/Winnipeg": "CA",
  "America/Halifax": "CA",
  "America/New_York": "US",
  "America/Chicago": "US",
  "America/Denver": "US",
  "America/Los_Angeles": "US",
  "America/Phoenix": "US",
};

const BY_ISO = new Map<string, Country>();
for (const [, [code, name]] of Object.entries({ ...CALLING_CODES, ...NANP_AREA_CODES })) {
  if (!BY_ISO.has(code)) BY_ISO.set(code, { code, name });
}
BY_ISO.set("CA", { code: "CA", name: "Canada" });

export function countryByIso(code: string): Country {
  return BY_ISO.get(code) ?? { code, name: code };
}

/** Country of an internationally-formatted number, or null for local-format numbers. */
export function countryFromNumber(raw: string): Country | null {
  const trimmed = raw.trim();
  let digits = trimmed.replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  else if (digits.startsWith("00")) digits = digits.slice(2);
  else return null;
  digits = digits.replace(/\D/g, "");
  if (digits.length < 7) return null;

  if (digits.startsWith("1")) {
    const area = digits.slice(1, 4);
    if (NANP_AREA_CODES[area]) {
      const [code, name] = NANP_AREA_CODES[area];
      return { code, name };
    }
    if (CANADA_AREA_CODES.has(area)) return { code: "CA", name: "Canada" };
    return { code: "US", name: "the United States" };
  }
  for (let length = 3; length >= 1; length--) {
    const match = CALLING_CODES[digits.slice(0, length)];
    if (match) return { code: match[0], name: match[1] };
  }
  return null;
}

/**
 * The user's home country: the dominant country among internationally-saved
 * contacts, then the phone's time zone, then its locale region, then Nigeria.
 */
export function detectHomeCountry(contacts: MyContact[]): Country {
  const counts = new Map<string, number>();
  let international = 0;
  for (const contact of contacts.slice(0, 1500)) {
    const number = contact.phoneNumbers?.[0]?.number;
    const country = number ? countryFromNumber(number) : null;
    if (!country) continue;
    international += 1;
    counts.set(country.code, (counts.get(country.code) ?? 0) + 1);
  }
  const [topCode, topCount] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] ?? ["", 0];
  if (topCode && topCount >= 3 && topCount / Math.max(international, 1) >= 0.5) {
    return countryByIso(topCode);
  }
  try {
    const { timeZone, locale } = Intl.DateTimeFormat().resolvedOptions();
    const fromZone = timeZone ? TIMEZONE_COUNTRY[timeZone] : undefined;
    if (fromZone) return countryByIso(fromZone);
    const region = locale?.split(/[-_]/)[1];
    if (region && /^[A-Z]{2}$/.test(region) && BY_ISO.has(region)) return countryByIso(region);
  } catch {
    // Fall through to the default.
  }
  return countryByIso("NG");
}

/** The contact's country, treating local-format numbers as the home country. */
export function contactCountry(contact: MyContact, home: Country): Country {
  const number = contact.phoneNumbers?.[0]?.number;
  return (number && countryFromNumber(number)) || home;
}

/** Foreign countries the user has contacts in, most contacts first. */
export function foreignCountries(contacts: MyContact[], home: Country, limit = 6): Country[] {
  const counts = new Map<string, number>();
  for (const contact of contacts) {
    const country = contactCountry(contact, home);
    if (country.code !== home.code) counts.set(country.code, (counts.get(country.code) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([code]) => countryByIso(code));
}
