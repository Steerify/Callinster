import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useMemo, useState } from "react";
import {
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import {
  FlatList as GestureFlatList,
  ScrollView as GestureScrollView,
} from "react-native-gesture-handler";
import { SafeAreaView } from "react-native-safe-area-context";
import Contact from "../../components/Contact";
import SubscriptionModal from "../../components/SubscriptionModal";
import VipReachOutSheet, { ReachOutTarget } from "../../components/VipReachOutSheet";
import { COLORS } from "../../constants/theme";
import { useSubscription } from "../../contexts/SubscriptionContext";
import { useTheme } from "../../contexts/ThemeContext";
import { MyContact, WeeklyPreferences } from "../../types/callinster";
import {
  getImportantContactIds,
  getVipContacts,
  MAX_BASIC_VIP_CONTACTS,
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
  const { tier, canUseFavorites } = useSubscription();
  const [showPlanDetails, setShowPlanDetails] = useState(false);
  const [reachOutTarget, setReachOutTarget] = useState<ReachOutTarget | null>(null);
  const { colors, isDark } = useTheme();

  const isElite = canUseFavorites || tier === "elite";
  const isPremium = tier === "premium";
  const goldAccent = isDark ? "#FBBF24" : "#D97706";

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
          label: w.lastDaysAgo === null ? "Waiting for your first check-in" : `${w.lastDaysAgo} days since last check-in`,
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
          label: `${w.lastDaysAgo} days since you last connected`,
        });
      }
    }
    return candidates.sort((a, b) => {
      if (a.isVip !== b.isVip) return a.isVip ? -1 : 1;
      return b.days - a.days;
    })[0] ?? null;
  }, [vipContacts, favorites, importantIds, vipPrefs, interactions]);

  const nonVipFavorites = favorites.filter((c) => !importantIds.includes(c.id));
  const totalSavedCount = isElite
    ? vipContacts.length + nonVipFavorites.length
    : vipContacts.length;

  const renderSpotlight = () => {
    if (!spotlight) return null;
    const first = (spotlight.contact.name || "").trim().split(/\s+/)[0];
    return (
      <TouchableOpacity
        activeOpacity={0.86}
        onPress={() => openReachOut(spotlight.contact, spotlight.isVip)}
        style={[
          nStyles.spotlightCard,
          {
            backgroundColor: spotlight.isVip ? colors.tintGold : `${COLORS.heart}12`,
            borderColor: spotlight.isVip ? `${goldAccent}55` : `${COLORS.heart}40`,
          },
        ]}
      >
        <View
          style={[
            nStyles.spotlightIcon,
            { backgroundColor: spotlight.isVip ? goldAccent : COLORS.heart },
          ]}
        >
          <Ionicons
            name={spotlight.isVip ? "star" : "heart"}
            size={16}
            color="#FFFFFF"
          />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontWeight: "800", fontSize: 13.5 }} numberOfLines={1}>
            Reconnect with {first}
          </Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 1 }} numberOfLines={1}>
            {spotlight.label}
          </Text>
        </View>
        <View
          style={[
            nStyles.spotlightCta,
            { backgroundColor: spotlight.isVip ? goldAccent : COLORS.heart },
          ]}
        >
          <Text style={{ color: "#FFFFFF", fontSize: 11.5, fontWeight: "800" }}>Reach out</Text>
        </View>
      </TouchableOpacity>
    );
  };

  const renderVipCard = (contact: MyContact, idx: number) => {
    const pref = vipPrefs[contact.id] ?? defaultVipPreference(idx);
    const warmth = getContactWarmth(contact.id, interactions, getCadenceDays(pref.cadence));
    return (
      <Contact
        key={contact.id}
        contact={contact}
        showHeart={false}
        isImportant
        swipeRightLabel="Remove"
        swipeRightIcon="close-circle-outline"
        swipeRightColor="#DC2626"
        warmthLabel={warmth.lastDaysAgo === null ? "New" : warmth.label}
        warmthColor={warmth.color}
        cadenceLabel={formatVipCadenceLabel(pref)}
        onReachOut={(c) => openReachOut(c, true)}
        onToggleImportant={handleToggleImportant}
        onDelete={() => handleToggleImportant(contact)}
        weeklyPreferences={weeklyPrefs}
      />
    );
  };

  return (
    <SafeAreaView
      edges={["top"]}
      style={[nStyles.screen, { backgroundColor: colors.background }]}
    >
      <View style={[nStyles.header, { borderBottomColor: colors.divider }]}>
        <View style={{ flex: 1 }}>
          <Text style={[nStyles.headerTitle, { color: colors.text }]}>
            Favorites
          </Text>
          <Text style={[nStyles.headerSub, { color: colors.subtext }]}>
            Your VIPs & closest circle
          </Text>
        </View>
        {totalSavedCount > 0 && (
          <View
            style={[
              nStyles.countPill,
              { backgroundColor: `${COLORS.heart}18` },
            ]}
          >
            <Text style={{ color: COLORS.heart, fontWeight: "700", fontSize: 12 }}>
              {totalSavedCount}
            </Text>
          </View>
        )}
      </View>

      {!isElite ? (
        <GestureScrollView
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: 96 }}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[colors.primary, colors.secondary]}
            />
          }
        >
          {renderSpotlight()}
          <View style={nStyles.sectionRow}>
            <Ionicons name="star" size={14} color={COLORS.gold} />
            <Text style={[nStyles.sectionLabel, { color: colors.text }]}>
              VIP Contacts
            </Text>
          </View>
          <Text style={[nStyles.vipPlanNote, { color: colors.subtext }]}>
            {tier === "basic"
              ? `Pin up to ${MAX_BASIC_VIP_CONTACTS} VIPs on your current plan. Tap the plane icon to reach out or change cadence.`
              : "Your pinned VIP contacts stay one tap away."}
          </Text>

          {vipContacts.length > 0 ? (
            vipContacts.map((contact, idx) => renderVipCard(contact, idx))
          ) : (
            <View
              style={[
                nStyles.emptyVipBox,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={[nStyles.emptyVipIcon, { backgroundColor: colors.tintGold }]}>
                <Ionicons name="star-outline" size={20} color="#D97706" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontWeight: "700", fontSize: 13.5 }}>
                  No VIP contacts yet
                </Text>
                <Text style={{ color: colors.subtext, fontSize: 12.5, marginTop: 2, lineHeight: 17 }}>
                  Tap the star on any contact in Home to pin them here.
                </Text>
              </View>
            </View>
          )}

          {/* Calm, minimalist Favorites plan card */}
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => setShowPlanDetails(true)}
            style={[
              nStyles.minimalUpsell,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            <View
              style={[
                nStyles.upsellIconWrap,
                { backgroundColor: isPremium ? colors.tintSecondary : `${COLORS.heart}16` },
              ]}
            >
              <Ionicons
                name={isPremium ? "trophy-outline" : "heart-outline"}
                size={20}
                color={isPremium ? colors.secondary : COLORS.heart}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontWeight: "700", fontSize: 14.5 }}>
                {isPremium ? "Unlock Favorites with Elite" : "Want a separate Favorites list?"}
              </Text>
              <Text style={{ color: colors.subtext, fontSize: 12.5, marginTop: 2, lineHeight: 17 }}>
                Save close friends separately from VIPs and enjoy an ad-free app.
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.subtext} />
          </TouchableOpacity>
        </GestureScrollView>
      ) : favorites.length === 0 && vipContacts.length === 0 ? (
        <GestureScrollView
          contentContainerStyle={{ flexGrow: 1, paddingBottom: 96 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[colors.primary, colors.secondary]}
            />
          }
        >
          <View style={nStyles.emptyState}>
            <View
              style={[
                nStyles.emptyIconWrap,
                { backgroundColor: `${COLORS.heart}14` },
              ]}
            >
              <Ionicons name="heart-outline" size={38} color={COLORS.heart} />
            </View>
            <Text style={[nStyles.emptyTitle, { color: colors.text }]}>
              Your circle starts here
            </Text>
            <Text style={[nStyles.emptySubtitle, { color: colors.subtext }]}>
              Star contacts for VIPs or swipe left in Home to save Favorites — always one tap away.
            </Text>
            <Text style={{ color: colors.placeholder, fontSize: 12, marginTop: 14 }}>
              Pull down to refresh
            </Text>
          </View>
        </GestureScrollView>
      ) : (
        <GestureFlatList
          data={nonVipFavorites}
          keyExtractor={(item) => item.id}
          style={{ paddingHorizontal: 16 }}
          contentContainerStyle={{ paddingTop: 12, paddingBottom: 96 }}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={
            <View style={{ marginBottom: 4 }}>
              {renderSpotlight()}
              {vipContacts.length > 0 ? (
                <>
                  <View style={nStyles.sectionRow}>
                    <Ionicons name="star" size={14} color={COLORS.gold} />
                    <Text style={[nStyles.sectionLabel, { color: colors.text }]}>VIP</Text>
                  </View>
                  {vipContacts.map((contact, idx) => renderVipCard(contact, idx))}
                  {nonVipFavorites.length > 0 && (
                    <View style={[nStyles.sectionRow, { marginTop: 12 }]}>
                      <Ionicons name="heart" size={14} color={COLORS.heart} />
                      <Text style={[nStyles.sectionLabel, { color: colors.text }]}>
                        Favorites
                      </Text>
                    </View>
                  )}
                </>
              ) : nonVipFavorites.length > 0 ? (
                <View style={nStyles.sectionRow}>
                  <Ionicons name="heart" size={14} color={COLORS.heart} />
                  <Text style={[nStyles.sectionLabel, { color: colors.text }]}>
                    Favorites
                  </Text>
                </View>
              ) : null}
            </View>
          }
          renderItem={({ item }) => {
            const warmth = getContactWarmth(item.id, interactions, 7);
            return (
              <Contact
                contact={item}
                showHeart={false}
                isImportant={importantIds.includes(item.id)}
                swipeRightLabel="Remove"
                swipeRightIcon="close-circle-outline"
                swipeRightColor="#DC2626"
                warmthLabel={warmth.lastDaysAgo === null ? "New" : warmth.label}
                warmthColor={warmth.color}
                onReachOut={(c) => openReachOut(c, false)}
                onToggleImportant={handleToggleImportant}
                onDelete={() => handleRemoveFavorite(item.id)}
                weeklyPreferences={weeklyPrefs}
              />
            );
          }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[colors.primary]}
            />
          }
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

      <SubscriptionModal
        visible={showPlanDetails}
        onClose={() => setShowPlanDetails(false)}
      />
    </SafeAreaView>
  );
}

const nStyles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerTitle: { fontSize: 22, fontWeight: "800", letterSpacing: -0.3 },
  headerSub: { fontSize: 12.5, marginTop: 1 },
  countPill: { paddingHorizontal: 11, paddingVertical: 4, borderRadius: 99 },
  spotlightCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 12,
  },
  spotlightIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  spotlightCta: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 10,
  },
  sectionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 6,
    marginLeft: 2,
  },
  sectionLabel: { fontSize: 12.5, fontWeight: "700", letterSpacing: 0.4, textTransform: "uppercase" },
  vipPlanNote: { fontSize: 12.5, marginBottom: 10, lineHeight: 17, marginLeft: 2 },
  emptyVipBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 12,
  },
  emptyVipIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  minimalUpsell: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    marginTop: 8,
  },
  upsellIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 40,
  },
  emptyIconWrap: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  emptyTitle: { fontSize: 18, fontWeight: "800", marginBottom: 6, letterSpacing: -0.2 },
  emptySubtitle: { fontSize: 13.5, textAlign: "center", lineHeight: 20 },
});
