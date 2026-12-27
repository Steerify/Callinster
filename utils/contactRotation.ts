import AsyncStorage from "@react-native-async-storage/async-storage";
import { MyContact } from "../types/callinster";
import { classifyRelationship } from "./occasions";

export const STORAGE_KEYS = {
  IMPORTANT_CONTACT_ID: "importantContactId",
  VIP_CONTACT: "vipContact",
  VIP_CONTACT_IDS: "@callinster/vip_contact_ids",
  VIP_CONTACTS: "@callinster/vip_contacts",
  FAVORITE_CONTACTS: "favoriteContacts",
  HOME_SEEN_FAVS: "@callinster/home_seen_favs",
  HOME_SEEN_NONFAVS: "@callinster/home_seen_nonfavs",
  NOTIF_SEEN_FAVS: "@callinster/notif_seen_favs",
  NOTIF_SEEN_NONFAVS: "@callinster/notif_seen_nonfavs",
  NOTIF_CYCLE_SLOT: "@callinster/notif_cycle_slot",
};
export const MAX_BASIC_VIP_CONTACTS = 5;

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

async function readIdList(key: string): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

async function writeIdList(key: string, ids: string[]): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(ids));
  } catch (error) {
    console.error(`Failed saving ${key}:`, error);
  }
}

export async function getImportantContactId(): Promise<string | null> {
  return (await getImportantContactIds())[0] ?? null;
}

export async function getImportantContactIds(): Promise<string[]> {
  try {
    const rawIds = await AsyncStorage.getItem(STORAGE_KEYS.VIP_CONTACT_IDS);
    if (rawIds) {
      const ids: unknown = JSON.parse(rawIds);
      if (Array.isArray(ids)) {
        return ids.filter((id): id is string => typeof id === "string");
      }
    }
    const legacyId = await AsyncStorage.getItem(STORAGE_KEYS.IMPORTANT_CONTACT_ID);
    return legacyId ? [legacyId] : [];
  } catch (error) {
    console.error("Failed loading VIP contact IDs:", error);
    return [];
  }
}

export async function setImportantContactId(
  contactId: string | null
): Promise<void> {
  try {
    if (contactId) {
      await AsyncStorage.multiSet([
        [STORAGE_KEYS.IMPORTANT_CONTACT_ID, contactId],
        [STORAGE_KEYS.VIP_CONTACT_IDS, JSON.stringify([contactId])],
      ]);
    } else {
      await AsyncStorage.multiRemove([
        STORAGE_KEYS.IMPORTANT_CONTACT_ID,
        STORAGE_KEYS.VIP_CONTACT,
        STORAGE_KEYS.VIP_CONTACT_IDS,
        STORAGE_KEYS.VIP_CONTACTS,
      ]);
    }
  } catch (error) {
    console.error("Failed updating important contact:", error);
  }
}

/** The full VIP contact, saved like favorites so it can be listed without reloading contacts. */
export async function getVipContact(): Promise<MyContact | null> {
  return (await getVipContacts())[0] ?? null;
}

export async function getVipContacts(): Promise<MyContact[]> {
  try {
    const [rawContacts, rawLegacyContact, ids] = await Promise.all([
      AsyncStorage.getItem(STORAGE_KEYS.VIP_CONTACTS),
      AsyncStorage.getItem(STORAGE_KEYS.VIP_CONTACT),
      getImportantContactIds(),
    ]);
    const contacts: MyContact[] = rawContacts
      ? JSON.parse(rawContacts)
      : rawLegacyContact
        ? [JSON.parse(rawLegacyContact) as MyContact]
        : [];
    return contacts.filter((contact) => ids.includes(contact.id));
  } catch (error) {
    console.error("Failed loading VIP contacts:", error);
    return [];
  }
}

/** Sets or clears VIP contacts, keeping legacy storage in sync. */
export async function setVipContacts(contacts: MyContact[]): Promise<void> {
  const selected = contacts;
  const ids = selected.map((contact) => contact.id);
  try {
    await AsyncStorage.multiSet([
      [STORAGE_KEYS.VIP_CONTACT_IDS, JSON.stringify(ids)],
      [STORAGE_KEYS.VIP_CONTACTS, JSON.stringify(selected)],
    ]);
    if (selected[0]) {
      await AsyncStorage.multiSet([
        [STORAGE_KEYS.IMPORTANT_CONTACT_ID, selected[0].id],
        [STORAGE_KEYS.VIP_CONTACT, JSON.stringify(selected[0])],
      ]);
    } else {
      await AsyncStorage.multiRemove([
        STORAGE_KEYS.IMPORTANT_CONTACT_ID,
        STORAGE_KEYS.VIP_CONTACT,
      ]);
    }
  } catch (error) {
    console.error("Failed updating VIP contacts:", error);
  }
}

export async function setVipContact(contact: MyContact | null): Promise<void> {
  await setVipContacts(contact ? [contact] : []);
}

/**
 * Picks `count` items from `pool` without repeating any item in `seenIds`
 * until every eligible item in `pool` has been visited once.
 */
function pickWithoutRepeat(
  pool: MyContact[],
  seenIds: string[],
  count: number,
  excludeIds: Set<string> = new Set()
): { picked: MyContact[]; nextSeenIds: string[] } {
  if (pool.length === 0 || count <= 0) {
    return { picked: [], nextSeenIds: seenIds };
  }

  const eligible = pool.filter((c) => !excludeIds.has(c.id));
  if (eligible.length === 0) {
    return { picked: [], nextSeenIds: seenIds };
  }

  const poolIdSet = new Set(pool.map((c) => c.id));
  // Prune stale IDs that are no longer in the pool
  let activeSeen = seenIds.filter((id) => poolIdSet.has(id));
  const seenSet = new Set(activeSeen);

  const unseen = shuffleArray(eligible.filter((c) => !seenSet.has(c.id)));
  const picked: MyContact[] = [];

  for (const contact of unseen) {
    if (picked.length >= count) break;
    picked.push(contact);
    activeSeen.push(contact.id);
  }

  // If the current cycle completed before filling `count`, reset cycle and continue
  if (picked.length < count) {
    const pickedIds = new Set(picked.map((c) => c.id));
    const remainingPool = shuffleArray(
      eligible.filter((c) => !pickedIds.has(c.id))
    );
    activeSeen = picked.map((c) => c.id);

    for (const contact of remainingPool) {
      if (picked.length >= count) break;
      picked.push(contact);
      activeSeen.push(contact.id);
    }
  }

  return { picked, nextSeenIds: activeSeen };
}

/**
 * Builds the curated 5-contact Home feed:
 * - Excludes the designated Important Contact from random-favorite rotation
 * - Includes at most 1 random favorite (non-repeating until all favorites complete)
 * - Fills the remaining 4 (or 5) slots with non-favorite contacts (also non-repeating)
 */
export async function buildCuratedBatch(
  allContacts: MyContact[],
  favorites: MyContact[],
  importantContactId: string | string[] | null,
  batchSize = 5
): Promise<MyContact[]> {
  const favIdSet = new Set(favorites.map((f) => f.id));
  const vipIds = new Set(
    Array.isArray(importantContactId)
      ? importantContactId
      : importantContactId
        ? [importantContactId]
        : []
  );

  const nonImportantFavs = allContacts.filter(
    (c) => favIdSet.has(c.id) && !vipIds.has(c.id)
  );
  const nonFavs = allContacts.filter(
    (c) => !favIdSet.has(c.id) && !vipIds.has(c.id)
  );

  const [seenFavs, seenNonFavs] = await Promise.all([
    readIdList(STORAGE_KEYS.HOME_SEEN_FAVS),
    readIdList(STORAGE_KEYS.HOME_SEEN_NONFAVS),
  ]);

  const favTarget = nonImportantFavs.length > 0 ? 1 : 0;
  const favPick = pickWithoutRepeat(nonImportantFavs, seenFavs, favTarget);

  const nonFavTarget = batchSize - favPick.picked.length;
  const nonFavPick = pickWithoutRepeat(nonFavs, seenNonFavs, nonFavTarget);

  let combined = [...favPick.picked, ...nonFavPick.picked];

  // Fallback only if total non-important non-fav contacts < nonFavTarget
  if (combined.length < batchSize && nonImportantFavs.length > favPick.picked.length) {
    const usedIds = new Set(combined.map((c) => c.id));
    const extraFavPick = pickWithoutRepeat(
      nonImportantFavs,
      favPick.nextSeenIds,
      batchSize - combined.length,
      usedIds
    );
    combined = [...combined, ...extraFavPick.picked];
    favPick.nextSeenIds = extraFavPick.nextSeenIds;
  }

  await Promise.all([
    writeIdList(STORAGE_KEYS.HOME_SEEN_FAVS, favPick.nextSeenIds),
    writeIdList(STORAGE_KEYS.HOME_SEEN_NONFAVS, nonFavPick.nextSeenIds),
  ]);

  return shuffleArray(combined);
}

/**
 * Picks a single replacement contact when the user deletes/dismisses a contact from the 5-card list.
 * Keeps the invariant: 1 non-important favorite + 4 non-favorites, without repeating until cycle completes.
 */
export async function pickReplacementContact(
  allContacts: MyContact[],
  favorites: MyContact[],
  importantContactId: string | string[] | null,
  currentBatch: MyContact[],
  removedId: string
): Promise<MyContact | null> {
  const remaining = currentBatch.filter((c) => c.id !== removedId);
  const excludeIds = new Set<string>([...remaining.map((c) => c.id), removedId]);
  const vipIds = new Set(
    Array.isArray(importantContactId)
      ? importantContactId
      : importantContactId
        ? [importantContactId]
        : []
  );
  vipIds.forEach((id) => excludeIds.add(id));

  const favIdSet = new Set(favorites.map((f) => f.id));
  const remainingNonImportantFavCount = remaining.filter(
    (c) => favIdSet.has(c.id) && !vipIds.has(c.id)
  ).length;

  const nonImportantFavs = allContacts.filter(
    (c) => favIdSet.has(c.id) && !vipIds.has(c.id)
  );
  const nonFavs = allContacts.filter(
    (c) => !favIdSet.has(c.id) && !vipIds.has(c.id)
  );

  const [seenFavs, seenNonFavs] = await Promise.all([
    readIdList(STORAGE_KEYS.HOME_SEEN_FAVS),
    readIdList(STORAGE_KEYS.HOME_SEEN_NONFAVS),
  ]);

  if (remainingNonImportantFavCount < 1 && nonImportantFavs.length > 0) {
    const favPick = pickWithoutRepeat(nonImportantFavs, seenFavs, 1, excludeIds);
    if (favPick.picked.length > 0) {
      await writeIdList(STORAGE_KEYS.HOME_SEEN_FAVS, favPick.nextSeenIds);
      return favPick.picked[0];
    }
  }

  const nonFavPick = pickWithoutRepeat(nonFavs, seenNonFavs, 1, excludeIds);
  if (nonFavPick.picked.length > 0) {
    await writeIdList(STORAGE_KEYS.HOME_SEEN_NONFAVS, nonFavPick.nextSeenIds);
    return nonFavPick.picked[0];
  }

  const fallbackFavPick = pickWithoutRepeat(
    nonImportantFavs,
    seenFavs,
    1,
    excludeIds
  );
  if (fallbackFavPick.picked.length > 0) {
    await writeIdList(STORAGE_KEYS.HOME_SEEN_FAVS, fallbackFavPick.nextSeenIds);
    return fallbackFavPick.picked[0];
  }

  return null;
}

export function isFamilyLikeContact(contact: MyContact): boolean {
  const { relationship } = classifyRelationship(contact.name);
  return relationship === "family" || relationship === "partner";
}

export type NotificationPickOptions = {
  /** >0 preferred for today's occasion, <0 avoided, 0 neutral. */
  score: (contact: MyContact) => number;
  /** How many picks should go to preferred contacts. */
  preferredSlots: number;
};

/**
 * Picks `count` contacts for upcoming smart notifications:
 * - Ratio: 4 non-favorites for every 1 random favorite (excluding VIPs)
 * - Persistent non-repeating cycle for both favorites and non-favorites
 * - On occasions (Christmas, Mother's Day…) the first picks go to the people the
 *   occasion is about, and avoided people (e.g. colleagues at Christmas) are skipped
 */
export async function pickContactsForNotifications(
  allContacts: MyContact[],
  favorites: MyContact[],
  importantContactId: string | string[] | null,
  count: number,
  occasion: boolean | NotificationPickOptions = false
): Promise<MyContact[]> {
  if (allContacts.length === 0 || count <= 0) return [];

  const favIdSet = new Set(favorites.map((f) => f.id));
  const options: NotificationPickOptions | null =
    occasion === true
      ? {
        score: (c) => (isFamilyLikeContact(c) || favIdSet.has(c.id) ? 1 : 0),
        preferredSlots: Math.min(2, count),
      }
      : occasion || null;
  const vipIds = new Set(
    Array.isArray(importantContactId)
      ? importantContactId
      : importantContactId
        ? [importantContactId]
        : []
  );
  const notAvoided = (pool: MyContact[]) => {
    if (!options) return pool;
    const kept = pool.filter((c) => options.score(c) >= 0);
    return kept.length > 0 ? kept : pool;
  };
  const allFavs = allContacts.filter((c) => favIdSet.has(c.id) && !vipIds.has(c.id));
  const allNonFavs = allContacts.filter((c) => !favIdSet.has(c.id) && !vipIds.has(c.id));
  const nonImportantFavs = notAvoided(allFavs);
  const nonFavs = notAvoided(allNonFavs);

  let [seenFavs, seenNonFavs, rawSlot] = await Promise.all([
    readIdList(STORAGE_KEYS.NOTIF_SEEN_FAVS),
    readIdList(STORAGE_KEYS.NOTIF_SEEN_NONFAVS),
    AsyncStorage.getItem(STORAGE_KEYS.NOTIF_CYCLE_SLOT),
  ]);

  // Picking from a subset must not erase the rest of the rotation history.
  const pickOne = (pool: MyContact[], full: MyContact[], seen: string[], exclude: Set<string>) => {
    const res = pickWithoutRepeat(pool, seen, 1, exclude);
    if (pool.length === full.length) return res;
    const poolIds = new Set(pool.map((c) => c.id));
    return { picked: res.picked, nextSeenIds: [...seen.filter((id) => !poolIds.has(id)), ...res.nextSeenIds] };
  };

  let slot = parseInt(rawSlot || "0", 10) % 5;
  const pickedList: MyContact[] = [];
  const usedInBatch = new Set<string>();

  for (let i = 0; i < count; i++) {
    const wantsFavSlot = slot === 4 && nonImportantFavs.length > 0;
    slot = (slot + 1) % 5;

    let chosen: MyContact | undefined;

    if (options && i < options.preferredSlots) {
      const preferred = [...allFavs, ...allNonFavs].filter(
        (c) => !usedInBatch.has(c.id) && options.score(c) > 0
      );
      if (preferred.length > 0) {
        const seen = new Set([...seenFavs, ...seenNonFavs]);
        const unseen = preferred.filter((c) => !seen.has(c.id));
        const source = unseen.length > 0 ? unseen : preferred;
        const best = Math.max(...source.map(options.score));
        const top = source.filter((c) => options.score(c) === best);
        chosen = top[Math.floor(Math.random() * top.length)];
        if (favIdSet.has(chosen.id)) seenFavs = [...seenFavs.filter((id) => id !== chosen!.id), chosen.id];
        else seenNonFavs = [...seenNonFavs.filter((id) => id !== chosen!.id), chosen.id];
      }
    }

    if (!chosen && wantsFavSlot) {
      const favRes = pickOne(nonImportantFavs, allFavs, seenFavs, usedInBatch);
      if (favRes.picked.length > 0) {
        chosen = favRes.picked[0];
        seenFavs = favRes.nextSeenIds;
      }
    }

    if (!chosen && nonFavs.length > 0) {
      const nonFavRes = pickOne(nonFavs, allNonFavs, seenNonFavs, usedInBatch);
      if (nonFavRes.picked.length > 0) {
        chosen = nonFavRes.picked[0];
        seenNonFavs = nonFavRes.nextSeenIds;
      }
    }

    if (!chosen) {
      const fallbackPool = allContacts.filter((c) => !usedInBatch.has(c.id));
      if (fallbackPool.length > 0) {
        chosen = fallbackPool[Math.floor(Math.random() * fallbackPool.length)];
      } else if (allContacts.length > 0) {
        chosen = allContacts[Math.floor(Math.random() * allContacts.length)];
      }
    }

    if (chosen) {
      pickedList.push(chosen);
      usedInBatch.add(chosen.id);
    }
  }

  await Promise.all([
    writeIdList(STORAGE_KEYS.NOTIF_SEEN_FAVS, seenFavs),
    writeIdList(STORAGE_KEYS.NOTIF_SEEN_NONFAVS, seenNonFavs),
    AsyncStorage.setItem(STORAGE_KEYS.NOTIF_CYCLE_SLOT, slot.toString()),
  ]);

  return pickedList;
}