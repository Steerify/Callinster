import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useState } from "react";
import {
  Alert,
  Image,
  ImageBackground,
  Linking,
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
import { AdMobBanner } from "../../components/AdMob";
import { SafeAreaView } from "react-native-safe-area-context";
import Carousel, { CarouselItem } from "../../components/Carousel";
import Contact from "../../components/Contact";
import SubscriptionModal from "../../components/SubscriptionModal";
import { COLORS } from "../../constants/theme";
import { useSubscription } from "../../contexts/SubscriptionContext";
import { useTheme } from "../../contexts/ThemeContext";
import { MyContact, WeeklyPreferences } from "../../types/callinster";
import {
  getImportantContactIds,
  MAX_BASIC_VIP_CONTACTS,
  getVipContacts,
  setVipContacts,
} from "../../utils/contactRotation";

const bannerHero = require("../../assets/images/banners/banner-hero.png");
const bannerMotivation = require("../../assets/images/banners/banner-motivation.png");
const bannerElite = require("../../assets/images/banners/banner-elite.png");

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
  const [weeklyPrefs, setWeeklyPrefs] = useState<WeeklyPreferences>(
    WEEKLY_PREFERENCES_DEFAULT
  );
  const [refreshing, setRefreshing] = useState(false);
  const { tier, canUseFavorites } = useSubscription();
  const [showPlanDetails, setShowPlanDetails] = useState(false);
  const { colors } = useTheme();

  const isElite = canUseFavorites || tier === "elite";
  const isPremium = tier === "premium";

  const loadFavorites = useCallback(async () => {
    try {
      const [favRaw, vipIds, vips, prefsRaw] = await Promise.all([
        AsyncStorage.getItem("favoriteContacts"),
        getImportantContactIds(),
        getVipContacts(),
        AsyncStorage.getItem("weeklyPreferences"),
      ]);
      const favList: MyContact[] = favRaw ? JSON.parse(favRaw) : [];
      setFavorites(favList);
      setImportantIds(vipIds);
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
      loadFavorites();
    }, [loadFavorites])
  );

  const handleRemoveFavorite = async (contactId: string) => {
    const updated = favorites.filter((c) => c.id !== contactId);
    setFavorites(updated);
    await AsyncStorage.setItem("favoriteContacts", JSON.stringify(updated));
  };

  const handleToggleImportant = async (contact: MyContact) => {
    const alreadyVip = importantIds.includes(contact.id);
    const vipLimit = tier === "basic" ? MAX_BASIC_VIP_CONTACTS : Infinity;
    if (!alreadyVip && importantIds.length >= vipLimit) {
      Alert.alert(
        "VIP limit reached",
        `Basic includes up to ${MAX_BASIC_VIP_CONTACTS} VIP contacts.`
      );
      return;
    }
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
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await loadFavorites();
    setRefreshing(false);
  };

  const carouselData: CarouselItem[] = [
    {
      key: "feedback",
      badge: "Community",
      title: "Enjoying Callinster?",
      subtitle: "Share a quick rating and help others discover meaningful calls.",
      action: () =>
        Linking.openURL(
          "https://play.google.com/store/apps/details?id=com.callinster"
        ),
      icon: "thumbs-up",
      bgImage: bannerHero,
    },
    {
      key: "quote1",
      badge: "Daily Mindset",
      title: "Keep Your Circle Warm",
      subtitle:
        "A two-minute call today often means more than a long message next month.",
      icon: "sparkles",
      bgImage: bannerMotivation,
    },
    ...(!isElite
      ? [
          {
            key: "ad",
            badge: "Elite Access",
            title: "Unlock Favorites",
            subtitle: "Save favorites with Elite. VIPs appear here on every plan.",
            action: () => setShowPlanDetails(true),
            icon: "trophy" as const,
            bgImage: bannerElite,
          },
        ]
      : []),
  ];

  return (
    <SafeAreaView
      edges={["top"]}
      style={[nStyles.screen, { backgroundColor: colors.background }]}
    >
      <View style={nStyles.header}>
        <Image
          source={require("../../assets/images/splash-icon.png")}
          style={nStyles.headerIcon}
          resizeMode="contain"
        />
        <Text style={[nStyles.headerTitle, { color: colors.text }]}>
          Favorites
        </Text>
        {isElite && favorites.length > 0 && (
          <View
            style={[
              nStyles.countPill,
              { backgroundColor: `${COLORS.heart}1E` },
            ]}
          >
            <Text style={{ color: COLORS.heart, fontWeight: "700", fontSize: 12 }}>
              {favorites.length}
            </Text>
          </View>
        )}
      </View>

      {!isElite ? (
        <GestureScrollView contentContainerStyle={{ paddingBottom: 96 }}>
          <Carousel data={carouselData} />

          <View style={{ paddingHorizontal: 14, marginBottom: 14 }}>
            <View style={nStyles.sectionRow}>
              <Ionicons name="star" size={15} color={COLORS.gold} />
              <Text style={[nStyles.sectionLabel, { color: colors.text }]}>VIP Contacts</Text>
            </View>
            <Text style={[nStyles.vipPlanNote, { color: colors.subtext }]}>
              {tier === "basic"
                ? `Basic includes up to ${MAX_BASIC_VIP_CONTACTS} VIPs. Saved Favorites are an Elite feature.`
                : "VIPs and Favorites are separate lists. Favorites are an Elite feature."}
            </Text>
            {vipContacts.length > 0 ? (
              vipContacts.map((contact) => (
                <Contact
                  key={contact.id}
                  contact={contact}
                  showHeart={false}
                  isImportant
                  onToggleImportant={handleToggleImportant}
                  onDelete={() => handleToggleImportant(contact)}
                  weeklyPreferences={weeklyPrefs}
                />
              ))
            ) : (
              <Text style={{ color: colors.subtext, fontSize: 13, marginBottom: 8 }}>
                No VIP contacts yet. Mark one from Home to see it here.
              </Text>
            )}
          </View>

          <View
            style={[
              nStyles.upgradeCard,
              {
                backgroundColor: colors.surface,
                borderColor: isPremium ? colors.secondary : colors.primary,
              },
            ]}
          >
            <ImageBackground
              source={bannerElite}
              style={nStyles.upgradeBanner}
              resizeMode="cover"
            >
              <View style={nStyles.bannerScrim} />
              <Image
                source={
                  isPremium
                    ? require("../../assets/images/elite-trophy.png")
                    : require("../../assets/images/splash-icon.png")
                }
                style={{ width: 64, height: 64 }}
                resizeMode="contain"
              />
              <View style={{ flex: 1 }}>
                <Text style={nStyles.upgradeBannerEyebrow}>
                  {isPremium ? "ALMOST THERE" : "VIPs ARE INCLUDED"}
                </Text>
                <Text style={nStyles.upgradeBannerTitle}>
                  {isPremium ? "Elite Awaits You ⭐" : "Unlock Favorites ✨"}
                </Text>
              </View>
            </ImageBackground>

            <View style={nStyles.upgradeContent}>
              <Text
                style={{
                  color: colors.textSecondary,
                  fontSize: 13.5,
                  marginBottom: 12,
                  lineHeight: 20,
                }}
              >
                {isPremium
                  ? "Choose Elite for a separate Favorites list, unlimited deletes, and an ad-free experience."
                  : "VIP contacts stay available above. Choose Elite to keep a separate Favorites list."}
              </Text>
              {[
                "Separate Favorites list",
                "Unlimited daily deletes",
                "Ad-free with Elite",
                "Contact search is free",
              ].map((f) => (
                <View
                  key={f}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    marginBottom: 6,
                  }}
                >
                  <Ionicons
                    name="checkmark-circle"
                    size={16}
                    color={isPremium ? colors.secondary : colors.primary}
                  />
                  <Text
                    style={{
                      color: colors.text,
                      fontSize: 13,
                      marginLeft: 8,
                      fontWeight: "500",
                    }}
                  >
                    {f}
                  </Text>
                </View>
              ))}
              <TouchableOpacity
                style={[
                  nStyles.upgradeBtn,
                  {
                    backgroundColor: isPremium
                      ? colors.secondary
                      : colors.primary,
                  },
                ]}
                onPress={() => setShowPlanDetails(true)}
              >
                <Text style={{ color: "#fff", fontWeight: "700", fontSize: 14 }}>
                  {isPremium ? "Choose Elite" : "See Plans"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
          <AdMobBanner />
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
          <Carousel data={carouselData} />
          <View style={nStyles.emptyState}>
            <View
              style={[
                nStyles.emptyIconWrap,
                { backgroundColor: `${COLORS.heart}18` },
              ]}
            >
              <Ionicons name="heart" size={48} color={COLORS.heart} />
            </View>
            <Text style={[nStyles.emptyTitle, { color: colors.text }]}>
              No favorites yet
            </Text>
            <Text style={[nStyles.emptySubtitle, { color: colors.subtext }]}>
              Tap the ♥ icon on any contact in Home to save them here. Use the ★
              icon to mark one separate VIP Important Contact.
            </Text>
            <Text style={{ color: colors.placeholder, fontSize: 12.5, marginTop: 10 }}>
              Pull to refresh
            </Text>
          </View>
        </GestureScrollView>
      ) : (
        <View style={{ flex: 1 }}>
          <Carousel data={carouselData} />
          <GestureFlatList
            data={favorites.filter((c) => !importantIds.includes(c.id))}
            keyExtractor={(item) => item.id}
            style={{ paddingHorizontal: 14 }}
            contentContainerStyle={{ paddingTop: 4, paddingBottom: 96 }}
            ListHeaderComponent={
              vipContacts.length > 0 ? (
                <View style={{ marginBottom: 6 }}>
                  <View style={nStyles.sectionRow}>
                    <Ionicons name="star" size={15} color={COLORS.gold} />
                    <Text style={[nStyles.sectionLabel, { color: colors.text }]}>VIP</Text>
                  </View>
                  {vipContacts.map((contact) => (
                    <Contact
                      key={contact.id}
                      contact={contact}
                      showHeart={false}
                      isImportant
                      onToggleImportant={handleToggleImportant}
                      onDelete={() => handleToggleImportant(contact)}
                      weeklyPreferences={weeklyPrefs}
                    />
                  ))}
                  {favorites.length > 0 && (
                    <View style={nStyles.sectionRow}>
                      <Ionicons name="heart" size={15} color={COLORS.heart} />
                      <Text style={[nStyles.sectionLabel, { color: colors.text }]}>
                        Favorites
                      </Text>
                    </View>
                  )}
                </View>
              ) : null
            }
            renderItem={({ item }) => (
              <Contact
                contact={item}
                showHeart={false}
                isImportant={importantIds.includes(item.id)}
                onToggleImportant={handleToggleImportant}
                onDelete={() => handleRemoveFavorite(item.id)}
                weeklyPreferences={weeklyPrefs}
              />
            )}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                colors={[colors.primary]}
              />
            }
          />
        </View>
      )}

      <SubscriptionModal
        visible={showPlanDetails}
        onClose={() => setShowPlanDetails(false)}
      />
    </SafeAreaView>
  );
}

const nStyles = StyleSheet.create({
  screen: { flex: 1 },
  sectionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 8,
    marginBottom: 6,
    marginLeft: 4,
  },
  vipPlanNote: { fontSize: 12, marginBottom: 10, lineHeight: 17 },
  sectionLabel: { fontSize: 13.5, fontWeight: "800", letterSpacing: 0.3 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
  },
  headerIcon: { width: 26, height: 26, marginRight: 8 },
  headerTitle: { fontSize: 21, fontWeight: "800", flex: 1 },
  countPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  upgradeCard: {
    marginHorizontal: 16,
    marginTop: 4,
    borderRadius: 20,
    borderWidth: 1.5,
    overflow: "hidden",
  },
  upgradeBanner: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 18,
    paddingVertical: 18,
    gap: 14,
  },
  bannerScrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(9,14,38,0.42)",
  },
  upgradeBannerEyebrow: {
    color: "#FCD34D",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.2,
    marginBottom: 2,
  },
  upgradeBannerTitle: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "800",
  },
  upgradeContent: { padding: 18 },
  upgradeBtn: {
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: "center",
    marginTop: 14,
  },
  emptyState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 36,
    paddingTop: 32,
  },
  emptyIconWrap: {
    width: 90,
    height: 90,
    borderRadius: 45,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 18,
  },
  emptyTitle: { fontSize: 20, fontWeight: "800", marginBottom: 8 },
  emptySubtitle: { fontSize: 14, textAlign: "center", lineHeight: 21 },
});
