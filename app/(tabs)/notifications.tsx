import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useMemo, useState } from "react";
import { RefreshControl, StyleSheet, View } from "react-native";
import {
  FlatList as GestureFlatList,
  ScrollView as GestureScrollView,
} from "react-native-gesture-handler";
import { SafeAreaView } from "react-native-safe-area-context";
import Contact from "../../components/Contact";
import { Avatar, Button, EmptyState, Header, ListRow, Section } from "../../components/ui";
import VipReachOutSheet, { ReachOutTarget } from "../../components/VipReachOutSheet";
import { RADIUS, SPACE, SWIPE } from "../../constants/theme";
import { useTheme } from "../../contexts/ThemeContext";
import { MyContact, WeeklyPreferences } from "../../types/callinster";
import {
  getImportantContactIds,
  getVipContacts,
  setVipContacts,
} from "../../utils/contactRotation";
import { notifyNotificationSettingsChanged } from "../../utils/notificationEngine";
import { getInteractions, Interaction } from "../../utils/userInsights";
import {
  defaultVipPreference,
  formatVipCadenceLabel,
  getCadenceDays,
  getContactWarmth,
  getVipPreferences,
  VipPreferenceMap,
  warmthColor,
} from "../../utils/vipPreferences";

const WEEKLY_PREFERENCES_DEFAULT: WeeklyPreferences = {
  monday: { calls: true, messages: true },
  tuesday: { calls: true, messages: true },
  wednesday: { calls: true, messages: true },
  thursday: { calls: true, messages: true },
  friday: { calls: true, messages: true },
  saturday: { calls: true, messages: true },
  sunday: { calls: true, messages: true },
};

/** Short enough to share a line with the VIP's reminder schedule. */
function warmthText(daysAgo: number | null): string {
  if (daysAgo === null) return "New";
  if (daysAgo === 0) return "Today";
  return daysAgo === 1 ? "Yesterday" : `${daysAgo} days ago`;
}

export default function Notifications() {
  const [favorites, setFavorites] = useState<MyContact[]>([]);
  const [importantIds, setImportantIds] = useState<string[]>([]);
  const [vipContacts, setVipContactsState] = useState<MyContact[]>([]);
  const [interactions, setInteractions] = useState<Interaction[]>([]);
  const [vipPrefs, setVipPrefs] = useState<VipPreferenceMap>({});
  const [weeklyPrefs, setWeeklyPrefs] = useState<WeeklyPreferences>(
    WEEKLY_PREFERENCES_DEFAULT
  );
  const [refreshing, setRefreshing] = useState(false);
  const [reachOutTarget, setReachOutTarget] = useState<ReachOutTarget | null>(null);
  const { colors } = useTheme();

  const loadFavorites = useCallback(async () => {
    try {
      const [favRaw, vipIds, vips, prefsRaw, allInteractions, savedVipPrefs] = await Promise.all([
        AsyncStorage.getItem("favoriteContacts"),
        getImportantContactIds(),
        getVipContacts(),
        AsyncStorage.getItem("weeklyPreferences"),
        getInteractions(),
        getVipPreferences(),
      ]);
      const favList: MyContact[] = favRaw ? JSON.parse(favRaw) : [];
      setFavorites(favList);
      setImportantIds(vipIds);
      setInteractions(allInteractions);
      setVipPrefs(savedVipPrefs);
      const resolvedVips =
        vips.length > 0
          ? vips
          : vipIds
              .map((id) => favList.find((contact) => contact.id === id))
              .filter((contact): contact is MyContact => Boolean(contact));
      setVipContactsState(resolvedVips);
      if (vips.length === 0 && resolvedVips.length > 0) {
        await setVipContacts(resolvedVips);
      }
      if (prefsRaw) setWeeklyPrefs(JSON.parse(prefsRaw));
    } catch (error) {
      console.error("Failed loading favorites:", error);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadFavorites();
    }, [loadFavorites])
  );

  const handleRemoveFavorite = async (contactId: string) => {
    const updated = favorites.filter((c) => c.id !== contactId);
    setFavorites(updated);
    await AsyncStorage.setItem("favoriteContacts", JSON.stringify(updated));
  };

  const handleToggleImportant = async (contact: MyContact) => {
    const alreadyVip = importantIds.includes(contact.id);
    const nextIds = alreadyVip
      ? importantIds.filter((id) => id !== contact.id)
      : [...importantIds, contact.id];
    const knownContacts = [...vipContacts, ...favorites];
    const nextContacts = nextIds
      .map((id) => knownContacts.find((entry) => entry.id === id))
      .filter((entry): entry is MyContact => Boolean(entry));
    await setVipContacts(nextContacts);
    setImportantIds(nextIds);
    setVipContactsState(nextContacts);
    notifyNotificationSettingsChanged();
  };

  const openReachOut = useCallback((contact: MyContact, isVip: boolean) => {
    setReachOutTarget({
      contactId: contact.id,
      name: contact.name,
      phone: contact.phoneNumbers?.[0]?.number,
      isVip,
      contact,
    });
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadFavorites();
    setRefreshing(false);
  };

  // Spotlight the VIP or Favorite who needs a check-in the most.
  const spotlight = useMemo(() => {
    const candidates: { contact: MyContact; isVip: boolean; days: number; label: string }[] = [];
    for (let i = 0; i < vipContacts.length; i++) {
      const c = vipContacts[i];
      const pref = vipPrefs[c.id] ?? defaultVipPreference(i);
      const w = getContactWarmth(c.id, interactions, getCadenceDays(pref.cadence));
      if (w.status === "overdue" || w.status === "due" || w.status === "new") {
        candidates.push({
          contact: c,
          isVip: true,
          days: w.lastDaysAgo ?? 999,
          label: w.lastDaysAgo === null ? "No calls logged yet" : `Last spoke ${w.lastDaysAgo} days ago`,
        });
      }
    }
    for (const c of favorites.filter((f) => !importantIds.includes(f.id))) {
      const w = getContactWarmth(c.id, interactions, 7);
      if (w.status === "overdue") {
        candidates.push({
          contact: c,
          isVip: false,
          days: w.lastDaysAgo ?? 999,
          label: `Last spoke ${w.lastDaysAgo} days ago`,
        });
      }
    }
    return candidates.sort((a, b) => {
      if (a.isVip !== b.isVip) return a.isVip ? -1 : 1;
      return b.days - a.days;
    })[0] ?? null;
  }, [vipContacts, favorites, importantIds, vipPrefs, interactions]);

  const nonVipFavorites = favorites.filter((c) => !importantIds.includes(c.id));
  const isEmpty = favorites.length === 0 && vipContacts.length === 0;
  const refreshControl = (
    <RefreshControl
      refreshing={refreshing}
      onRefresh={onRefresh}
      colors={[colors.primary]}
      progressBackgroundColor={colors.surface}
      tintColor={colors.textSecondary}
    />
  );

  return (
    <SafeAreaView edges={["top"]} style={[styles.screen, { backgroundColor: colors.background }]}>
      <Header
        title="Favorites"
        subtitle={
          isEmpty
            ? undefined
            : `${vipContacts.length} ${vipContacts.length === 1 ? "VIP" : "VIPs"}, ${nonVipFavorites.length} ${nonVipFavorites.length === 1 ? "favorite" : "favorites"}`
        }
      />

      {isEmpty ? (
        <GestureScrollView contentContainerStyle={styles.empty} refreshControl={refreshControl}>
          <EmptyState
            icon="heart-outline"
            title="No favorites yet"
            message="On Home, swipe a contact left to add a favorite, or tap the star to make them a VIP."
          />
        </GestureScrollView>
      ) : (
        <GestureFlatList
          data={nonVipFavorites}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          refreshControl={refreshControl}
          ListHeaderComponent={
            <>
              {spotlight ? (
                <Section title="Call next">
                  <ListRow
                    last
                    leading={
                      <View style={styles.spotlightAvatar}>
                        <Avatar name={spotlight.contact.name} size={44} />
                      </View>
                    }
                    title={spotlight.contact.name}
                    subtitle={spotlight.label}
                    trailing={
                      <Button
                        compact
                        label="Reach out"
                        accessibilityLabel={`Reach out to ${spotlight.contact.name}`}
                        onPress={() => openReachOut(spotlight.contact, spotlight.isVip)}
                      />
                    }
                  />
                </Section>
              ) : null}

              {vipContacts.length > 0 ? (
                <Section title="VIPs">
                  {vipContacts.map((contact, idx) => {
                    const pref = vipPrefs[contact.id] ?? defaultVipPreference(idx);
                    const warmth = getContactWarmth(
                      contact.id,
                      interactions,
                      getCadenceDays(pref.cadence)
                    );
                    return (
                      <Contact
                        key={contact.id}
                        contact={contact}
                        showHeart={false}
                        isImportant
                        swipeRightLabel="Remove"
                        swipeRightIcon="close-circle-outline"
                        swipeRightColor={SWIPE.remove}
                        warmthLabel={warmthText(warmth.lastDaysAgo)}
                        warmthColor={
                          warmth.status === "overdue"
                            ? warmthColor(warmth.status, colors)
                            : undefined
                        }
                        cadenceLabel={formatVipCadenceLabel(pref)}
                        onReachOut={(c) => openReachOut(c, true)}
                        onToggleImportant={handleToggleImportant}
                        onDelete={() => handleToggleImportant(contact)}
                        weeklyPreferences={weeklyPrefs}
                        last={idx === vipContacts.length - 1}
                      />
                    );
                  })}
                </Section>
              ) : null}

              {nonVipFavorites.length > 0 ? (
                <Section title="Favorites" plain style={styles.favoritesTitle} />
              ) : null}
            </>
          }
          renderItem={({ item, index }) => {
            const warmth = getContactWarmth(item.id, interactions, 7);
            const last = index === nonVipFavorites.length - 1;
            return (
              <View style={[styles.cell, index === 0 && styles.firstCell, last && styles.lastCell]}>
                <Contact
                  contact={item}
                  showHeart={false}
                  isImportant={importantIds.includes(item.id)}
                  swipeRightLabel="Remove"
                  swipeRightIcon="close-circle-outline"
                  swipeRightColor={SWIPE.remove}
                  warmthLabel={warmthText(warmth.lastDaysAgo)}
                  warmthColor={
                    warmth.status === "overdue" ? warmthColor(warmth.status, colors) : undefined
                  }
                  onReachOut={(c) => openReachOut(c, false)}
                  onToggleImportant={handleToggleImportant}
                  onDelete={() => handleRemoveFavorite(item.id)}
                  weeklyPreferences={weeklyPrefs}
                  last={last}
                />
              </View>
            );
          }}
        />
      )}

      <VipReachOutSheet
        target={reachOutTarget}
        onClose={() => setReachOutTarget(null)}
        onPreferenceSaved={() => {
          void loadFavorites();
        }}
        onInteractionLogged={() => {
          setTimeout(() => void loadFavorites(), 180);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  empty: { flexGrow: 1, justifyContent: "center", paddingHorizontal: SPACE.lg },
  list: { paddingHorizontal: SPACE.lg, paddingTop: SPACE.sm, paddingBottom: SPACE.xxxl },
  spotlightAvatar: { marginRight: SPACE.md },
  favoritesTitle: { marginBottom: 0 },
  // Rows are virtualized, so the group's corners are drawn by its first and last cells.
  cell: { overflow: "hidden" },
  firstCell: { borderTopLeftRadius: RADIUS.md, borderTopRightRadius: RADIUS.md },
  lastCell: { borderBottomLeftRadius: RADIUS.md, borderBottomRightRadius: RADIUS.md },
});
