import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Contacts from "expo-contacts";
import * as Crypto from "expo-crypto";
import * as FileSystem from "expo-file-system/legacy";
import * as SecureStore from "expo-secure-store";
import { Platform, Share } from "react-native";

const VAULT_FILENAME = "callinster-vault.json";
const VAULT_DIR_URI_KEY = "@callinster/vault_dir_uri";
const VAULT_LAST_BACKUP_KEY = "@callinster/vault_last_backup_at";
const SECURE_COMPACT_VAULT_KEY = "callinster.compact_vault_v1";

const BACKUP_KEYS = [
  "favoriteContacts",
  "@callinster/vip_contact_ids",
  "@callinster/birthday_reminders",
  "scheduledCalls",
  "avoidPrefixes",
  "avoidNamePrefixes",
  "weeklyPreferences",
  "@callinster/daily_reminders_enabled",
  "@callinster/holiday_reminders_enabled",
  "@callinster/ai_reminders_enabled",
  "@callinster/nudges_per_day",
  "@callinster/vip_preferences",
  "@callinster/interactions",
  "@callinster/user_mood",
  "@callinster/notification_history",
] as const;

export interface LocalVaultPayload {
  version: 1;
  createdAt: string;
  checksum: string;
  data: Record<string, string>;
}

export interface BackupStatus {
  linked: boolean;
  lastBackupAt: string | null;
}

async function computeChecksum(data: Record<string, string>): Promise<string> {
  const canonical = JSON.stringify(
    Object.keys(data)
      .sort()
      .map((k) => [k, data[k]])
  );
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, canonical);
}

export async function buildLocalVaultPayload(): Promise<LocalVaultPayload> {
  const pairs = await AsyncStorage.multiGet([...BACKUP_KEYS]);
  const data: Record<string, string> = {};
  for (const [key, value] of pairs) {
    if (value !== null) data[key] = value;
  }
  const checksum = await computeChecksum(data);
  return {
    version: 1,
    createdAt: new Date().toISOString(),
    checksum,
    data,
  };
}

/**
 * Mirrors compact settings & IDs to SecureStore.
 * On iOS, Keychain survives app uninstall/reinstall automatically.
 * On Android, SecureStore participates in Android Auto Backup when enabled.
 */
export async function syncCompactVaultToSecureStore(): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    const compactKeys = [
      "@callinster/vip_contact_ids",
      "avoidPrefixes",
      "avoidNamePrefixes",
      "weeklyPreferences",
      "@callinster/daily_reminders_enabled",
      "@callinster/holiday_reminders_enabled",
      "@callinster/ai_reminders_enabled",
      "@callinster/nudges_per_day",
      "@callinster/user_mood",
    ];
    const pairs = await AsyncStorage.multiGet(compactKeys);
    const compact: Record<string, string> = {};
    for (const [k, v] of pairs) {
      if (v !== null) compact[k] = v;
    }
    const serialized = JSON.stringify(compact);
    if (serialized.length < 1900) {
      await SecureStore.setItemAsync(SECURE_COMPACT_VAULT_KEY, serialized);
    }
  } catch {
    // Non-fatal: SecureStore is a best-effort persistence layer.
  }
}

/**
 * Restores compact settings from SecureStore if AsyncStorage is empty (e.g., fresh reinstall).
 * Returns true if any keys were restored.
 */
export async function restoreCompactVaultFromSecureStoreIfEmpty(): Promise<boolean> {
  if (Platform.OS === "web") return false;
  try {
    const existing = await AsyncStorage.multiGet([
      "@callinster/vip_contact_ids",
      "favoriteContacts",
      "avoidPrefixes",
    ]);
    const hasLocalData = existing.some(([, v]) => v !== null && v !== "[]");
    if (hasLocalData) return false;

    const raw = await SecureStore.getItemAsync(SECURE_COMPACT_VAULT_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Record<string, string>;
    const entries = Object.entries(parsed).filter(([, v]) => typeof v === "string");
    if (entries.length === 0) return false;
    await AsyncStorage.multiSet(entries);
    return true;
  } catch {
    return false;
  }
}

export async function getBackupStatus(): Promise<BackupStatus> {
  const [dirUri, lastBackupAt] = await Promise.all([
    AsyncStorage.getItem(VAULT_DIR_URI_KEY),
    AsyncStorage.getItem(VAULT_LAST_BACKUP_KEY),
  ]);
  return {
    linked: Boolean(dirUri),
    lastBackupAt,
  };
}

async function writeVaultToDirectory(dirUri: string, content: string): Promise<void> {
  const saf = FileSystem.StorageAccessFramework;
  const files = await saf.readDirectoryAsync(dirUri);
  const existingUri = files.find((uri) =>
    decodeURIComponent(uri).toLowerCase().endsWith(`/${VAULT_FILENAME}`) ||
    decodeURIComponent(uri).toLowerCase().endsWith(VAULT_FILENAME)
  );
  const targetUri =
    existingUri ??
    (await saf.createFileAsync(dirUri, VAULT_FILENAME, "application/json"));
  await FileSystem.writeAsStringAsync(targetUri, content, {
    encoding: FileSystem.EncodingType.UTF8,
  });
}

/**
 * Lets the user pick a folder on their phone (e.g. Documents or Downloads)
 * and writes `callinster-vault.json` locally. Zero cloud servers involved.
 */
export async function backupToPhoneVault(): Promise<{ savedAt: string }> {
  const payload = await buildLocalVaultPayload();
  const serialized = JSON.stringify(payload);
  await syncCompactVaultToSecureStore();

  if (Platform.OS === "android") {
    const saf = FileSystem.StorageAccessFramework;
    let dirUri = await AsyncStorage.getItem(VAULT_DIR_URI_KEY);
    if (!dirUri) {
      const perm = await saf.requestDirectoryPermissionsAsync();
      if (!perm.granted) {
        throw new Error("Folder permission was cancelled. Choose a folder like Documents or Downloads to save your backup.");
      }
      dirUri = perm.directoryUri;
      await AsyncStorage.setItem(VAULT_DIR_URI_KEY, dirUri);
    }
    try {
      await writeVaultToDirectory(dirUri, serialized);
    } catch {
      // Permission to the previous folder may have been revoked; re-prompt once.
      const perm = await saf.requestDirectoryPermissionsAsync();
      if (!perm.granted) {
        throw new Error("Could not access the backup folder. Please choose a folder again.");
      }
      dirUri = perm.directoryUri;
      await AsyncStorage.setItem(VAULT_DIR_URI_KEY, dirUri);
      await writeVaultToDirectory(dirUri, serialized);
    }
  } else {
    const fileUri = `${FileSystem.documentDirectory}${VAULT_FILENAME}`;
    await FileSystem.writeAsStringAsync(fileUri, serialized, {
      encoding: FileSystem.EncodingType.UTF8,
    });
    await Share.share({
      url: fileUri,
      title: "Callinster On-Device Backup",
    });
  }

  await AsyncStorage.setItem(VAULT_LAST_BACKUP_KEY, payload.createdAt);
  return { savedAt: payload.createdAt };
}

/**
 * Silently updates the linked phone vault file in the background when data changes.
 */
export async function syncVaultToPhoneIfLinked(): Promise<void> {
  await syncCompactVaultToSecureStore();
  if (Platform.OS !== "android") return;
  try {
    const dirUri = await AsyncStorage.getItem(VAULT_DIR_URI_KEY);
    if (!dirUri) return;
    const payload = await buildLocalVaultPayload();
    await writeVaultToDirectory(dirUri, JSON.stringify(payload));
    await AsyncStorage.setItem(VAULT_LAST_BACKUP_KEY, payload.createdAt);
  } catch {
    // Non-fatal background sync
  }
}

function normalizePhone(phone?: string): string {
  if (!phone) return "";
  return phone.replace(/[^\d]/g, "").slice(-9);
}

/**
 * Re-matches restored contact IDs against the device's current address book
 * by phone number or name in case Android/iOS reassigned contact IDs after reinstall.
 */
async function rematchRestoredContacts(): Promise<void> {
  try {
    const { status } = await Contacts.getPermissionsAsync();
    if (status !== "granted") return;
    const { data: deviceContacts } = await Contacts.getContactsAsync({
      fields: [Contacts.Fields.Name, Contacts.Fields.PhoneNumbers],
    });
    if (!deviceContacts?.length) return;

    const byPhone = new Map<string, string>();
    const byName = new Map<string, string>();
    for (const c of deviceContacts) {
      if (c.name) byName.set(c.name.trim().toLowerCase(), c.id);
      for (const p of c.phoneNumbers ?? []) {
        const norm = normalizePhone(p.number);
        if (norm) byPhone.set(norm, c.id);
      }
    }

    const favRaw = await AsyncStorage.getItem("favoriteContacts");
    const idMap = new Map<string, string>();
    if (favRaw) {
      const favs = JSON.parse(favRaw) as {
        id: string;
        name?: string;
        phoneNumbers?: { number?: string }[];
      }[];
      const rematchedFavs = favs.map((fav) => {
        const matchedId =
          fav.phoneNumbers?.map((p) => byPhone.get(normalizePhone(p.number))).find(Boolean) ||
          (fav.name ? byName.get(fav.name.trim().toLowerCase()) : undefined);
        if (matchedId && matchedId !== fav.id) {
          idMap.set(fav.id, matchedId);
          return { ...fav, id: matchedId };
        }
        return fav;
      });
      await AsyncStorage.setItem("favoriteContacts", JSON.stringify(rematchedFavs));
    }

    const vipRaw = await AsyncStorage.getItem("@callinster/vip_contact_ids");
    if (vipRaw && idMap.size > 0) {
      const vips = JSON.parse(vipRaw) as string[];
      const rematchedVips = Array.from(new Set(vips.map((id) => idMap.get(id) || id)));
      await AsyncStorage.setItem("@callinster/vip_contact_ids", JSON.stringify(rematchedVips));
    }
  } catch {
    // Non-fatal: keep original IDs if address book rematch fails.
  }
}

/**
 * Restores Callinster data from a local `callinster-vault.json` on the user's phone.
 */
export async function restoreFromPhoneVault(): Promise<{
  restoredKeys: number;
  createdAt: string;
}> {
  if (Platform.OS !== "android") {
    throw new Error("Folder-based restore is available on Android. On iOS, Keychain settings restore automatically.");
  }

  const saf = FileSystem.StorageAccessFramework;
  const perm = await saf.requestDirectoryPermissionsAsync();
  if (!perm.granted) {
    throw new Error("Folder selection was cancelled.");
  }

  const files = await saf.readDirectoryAsync(perm.directoryUri);
  const vaultUri = files.find((uri) =>
    decodeURIComponent(uri).toLowerCase().includes("callinster-vault")
  );
  if (!vaultUri) {
    throw new Error(`No ${VAULT_FILENAME} backup file was found in that folder.`);
  }

  const raw = await FileSystem.readAsStringAsync(vaultUri, {
    encoding: FileSystem.EncodingType.UTF8,
  });
  const parsed = JSON.parse(raw) as Partial<LocalVaultPayload>;
  if (!parsed || parsed.version !== 1 || !parsed.data || typeof parsed.data !== "object") {
    throw new Error("The selected backup file is not a valid Callinster vault.");
  }

  const expectedChecksum = await computeChecksum(parsed.data);
  if (parsed.checksum && parsed.checksum !== expectedChecksum) {
    throw new Error("The backup file appears to be corrupted or modified.");
  }

  const allowedKeys = new Set<string>(BACKUP_KEYS);
  const entries = Object.entries(parsed.data).filter(
    ([key, val]) => allowedKeys.has(key) && typeof val === "string"
  );
  if (entries.length === 0) {
    throw new Error("The backup file did not contain any Callinster data.");
  }

  await AsyncStorage.multiSet(entries);
  await AsyncStorage.setItem(VAULT_DIR_URI_KEY, perm.directoryUri);
  await rematchRestoredContacts();
  await syncCompactVaultToSecureStore();

  return {
    restoredKeys: entries.length,
    createdAt: parsed.createdAt || new Date().toISOString(),
  };
}
