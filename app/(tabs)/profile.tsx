import { useAuth, useUser } from "@clerk/clerk-expo";
import { Ionicons } from "@expo/vector-icons";
import * as Linking from "expo-linking";
import { useState } from "react";
import {
  Image,
  ImageBackground,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { AdMobBanner } from "../../components/AdMob";
import { SafeAreaView } from "react-native-safe-area-context";
import NotificationSettings from "../../components/NotificationSettings";
import SubscriptionModal from "../../components/SubscriptionModal";
import { ThemeSwitch } from "../../components/ThemeSwitch";
import { COLORS } from "../../constants/theme";
import { useSubscription } from "../../contexts/SubscriptionContext";
import { useTheme } from "../../contexts/ThemeContext";

const heroBanner = require("../../assets/images/banners/banner-hero.png");
const eliteBanner = require("../../assets/images/banners/banner-elite.png");

export default function Profile() {
  const { tier, isTrial, expiresAt, deletesLimit, canUseFavorites } =
    useSubscription();
  const { user } = useUser();
  const { signOut } = useAuth();
  const { colors } = useTheme();
  const [notificationModalVisible, setNotificationModalVisible] =
    useState(false);
  const [showPlanDetails, setShowPlanDetails] = useState(false);
  const [accountModalVisible, setAccountModalVisible] = useState(false);
  const [privacyModalVisible, setPrivacyModalVisible] = useState(false);

  const userData = {
    name: user?.fullName || "Guest User",
    email: user?.primaryEmailAddress?.emailAddress || "—",
    imageUrl: user?.imageUrl,
    tier,
  };
  const isElite = tier === "elite";
  const isPremium = tier === "premium";

  const tierLabel = isElite ? "Elite ⭐" : isPremium ? "Premium" : "Basic";
  const tierColor = isElite
    ? "#D97706"
    : isPremium
      ? colors.primary
      : colors.subtext;

  const settingsRows = [
    {
      label: "Mood & Notification Settings",
      icon: "notifications-outline",
      color: "#7c3aed",
      onPress: () => setNotificationModalVisible(true),
    },
    {
      label: "Subscription & Plans",
      icon: "card-outline",
      color: "#D97706",
      onPress: () => setShowPlanDetails(true),
    },
    {
      label: "Account",
      icon: "person-circle-outline",
      color: "#10b981",
      onPress: () => setAccountModalVisible(true),
    },
    {
      label: "Privacy",
      icon: "lock-closed-outline",
      color: "#0ea5e9",
      onPress: () => setPrivacyModalVisible(true),
    },
    {
      label: "Help & Support",
      icon: "help-circle-outline",
      color: "#6366f1",
      onPress: () => Linking.openURL("mailto:support@callinster.com"),
    },
  ];

  return (
    <SafeAreaView
      edges={["top"]}
      style={[pStyles.screen, { backgroundColor: colors.background }]}
    >
      <ScrollView showsVerticalScrollIndicator={false}>
        {/* Profile Banner Header */}
        <ImageBackground
          source={isElite ? eliteBanner : heroBanner}
          style={pStyles.headerCard}
          resizeMode="cover"
        >
          <View style={pStyles.headerScrim} />
          <View style={pStyles.topActionRow}>
            <ThemeSwitch />
          </View>

          <View style={pStyles.avatarWrap}>
            {userData.imageUrl ? (
              <Image
                source={{ uri: userData.imageUrl }}
                style={[
                  pStyles.avatar,
                  { borderColor: isElite ? COLORS.gold : "#fff" },
                ]}
              />
            ) : (
              <View
                style={[
                  pStyles.avatarPlaceholder,
                  { borderColor: isElite ? COLORS.gold : "#fff" },
                ]}
              >
                <Ionicons name="person" size={40} color={colors.primary} />
              </View>
            )}
            <View
              style={[
                pStyles.tierBadge,
                { backgroundColor: isElite ? COLORS.gold : "#fff" },
              ]}
            >
              <Ionicons
                name={isElite ? "star" : isPremium ? "diamond" : "person"}
                size={12}
                color={isElite ? "#fff" : colors.primary}
              />
            </View>
          </View>

          <Text style={pStyles.profileName}>{userData.name}</Text>
          <Text style={pStyles.profileEmail}>{userData.email}</Text>
          <View style={pStyles.tierPill}>
            <Text style={pStyles.tierPillText}>
              {tierLabel}
              {isTrial ? " · Trial" : ""}
            </Text>
          </View>
        </ImageBackground>

        {/* Subscription Callout Card */}
        <TouchableOpacity
          style={[
            pStyles.subCard,
            {
              backgroundColor: isElite
                ? colors.tintGold
                : isPremium
                  ? colors.tintSecondary
                  : colors.tintPrimary,
              borderColor: isElite
                ? COLORS.gold
                : isPremium
                  ? colors.secondary
                  : colors.primary,
            },
          ]}
          onPress={() => setShowPlanDetails(true)}
        >
          <View style={{ flex: 1 }}>
            <Text
              style={[
                pStyles.subCardTitle,
                {
                  color: isElite
                    ? "#D97706"
                    : isPremium
                      ? colors.secondary
                      : colors.primary,
                },
              ]}
            >
              {isElite
                ? "Elite Membership Active ⭐"
                : isPremium
                  ? "Premium Active — Upgrade to Elite"
                  : "Unlock More Features"}
            </Text>
            <Text
              style={{
                fontSize: 12.5,
                color: colors.textSecondary,
                marginTop: 2,
              }}
            >
              {isElite
                ? expiresAt
                  ? `Active until ${new Date(expiresAt).toLocaleDateString()} · Tap to manage`
                  : "Unlimited contacts, favorites & ad-free"
                : isPremium
                  ? "Get unlimited favorites & deletes with Elite"
                  : "Try Premium or Elite free for 7 days"}
            </Text>
          </View>
          <Ionicons
            name="chevron-forward"
            size={20}
            color={
              isElite
                ? "#D97706"
                : isPremium
                  ? colors.secondary
                  : colors.primary
            }
          />
        </TouchableOpacity>

        {/* Stats Row */}
        <View
          style={[
            pStyles.statsRow,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          {[
            { label: "Plan", value: tierLabel, color: tierColor },
            {
              label: "Deletes/day",
              value: deletesLimit === Infinity ? "∞" : String(deletesLimit),
              color: colors.text,
            },
            {
              label: "Favorites",
              value: canUseFavorites ? "∞" : "Locked",
              color: canUseFavorites ? colors.success : colors.subtext,
            },
          ].map((s, i) => (
            <View
              key={i}
              style={[
                pStyles.statItem,
                i < 2 && {
                  borderRightWidth: 1,
                  borderRightColor: colors.divider,
                },
              ]}
            >
              <Text style={[pStyles.statValue, { color: s.color }]}>
                {s.value}
              </Text>
              <Text style={[pStyles.statLabel, { color: colors.subtext }]}>
                {s.label}
              </Text>
            </View>
          ))}
        </View>

        {/* Settings Section */}
        <View
          style={[
            pStyles.section,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[pStyles.sectionTitle, { color: colors.primary }]}>
            Settings
          </Text>
          {settingsRows.map((row, i) => (
            <TouchableOpacity
              key={row.label}
              style={[
                pStyles.settingRow,
                i < settingsRows.length - 1 && {
                  borderBottomWidth: 1,
                  borderBottomColor: colors.divider,
                },
              ]}
              onPress={row.onPress}
            >
              <View
                style={[
                  pStyles.settingIconWrap,
                  { backgroundColor: `${row.color}1C` },
                ]}
              >
                <Ionicons
                  name={row.icon as any}
                  size={20}
                  color={row.color}
                />
              </View>
              <Text style={[pStyles.settingLabel, { color: colors.text }]}>
                {row.label}
              </Text>
              <Ionicons
                name="chevron-forward"
                size={16}
                color={colors.subtext}
              />
            </TouchableOpacity>
          ))}
        </View>

        {/* Sign Out */}
        <TouchableOpacity
          style={[
            pStyles.signOutBtn,
            {
              backgroundColor: colors.surface,
              borderColor: `${colors.error}44`,
            },
          ]}
          onPress={() => signOut()}
        >
          <Ionicons
            name="log-out-outline"
            size={20}
            color={colors.error}
            style={{ marginRight: 10 }}
          />
          <Text
            style={{ fontSize: 15.5, color: colors.error, fontWeight: "700" }}
          >
            Sign Out
          </Text>
        </TouchableOpacity>

        <AdMobBanner />
        <View style={{ height: 40 }} />
      </ScrollView>

      {/* Notification Settings Modal */}
      <Modal
        animationType="slide"
        transparent
        visible={notificationModalVisible}
        onRequestClose={() => setNotificationModalVisible(false)}
      >
        <View style={[pStyles.modalOverlay, { backgroundColor: colors.overlay }]}>
          <View style={[pStyles.modalCard, { backgroundColor: colors.surface }]}>
            <View style={pStyles.modalHeader}>
              <Text style={[pStyles.modalTitle, { color: colors.text }]}>
                Mood & Notifications
              </Text>
              <TouchableOpacity
                onPress={() => setNotificationModalVisible(false)}
              >
                <Ionicons name="close" size={24} color={colors.subtext} />
              </TouchableOpacity>
            </View>
            <NotificationSettings tier={tier} />
            <TouchableOpacity
              style={[pStyles.doneBtn, { backgroundColor: colors.primary }]}
              onPress={() => setNotificationModalVisible(false)}
            >
              <Text style={{ color: "#fff", fontWeight: "700" }}>Done</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Subscription Modal */}
      <SubscriptionModal
        visible={showPlanDetails}
        onClose={() => setShowPlanDetails(false)}
      />

      {/* Account Info Modal */}
      <Modal
        animationType="slide"
        transparent
        visible={accountModalVisible}
        onRequestClose={() => setAccountModalVisible(false)}
      >
        <View style={[pStyles.modalOverlay, { backgroundColor: colors.overlay }]}>
          <View style={[pStyles.modalCard, { backgroundColor: colors.surface }]}>
            <View style={pStyles.modalHeader}>
              <Text style={[pStyles.modalTitle, { color: colors.text }]}>
                Account Information
              </Text>
              <TouchableOpacity onPress={() => setAccountModalVisible(false)}>
                <Ionicons name="close" size={24} color={colors.subtext} />
              </TouchableOpacity>
            </View>
            <View style={{ marginVertical: 10 }}>
              <Text
                style={{
                  color: colors.textSecondary,
                  fontSize: 13,
                  marginBottom: 4,
                }}
              >
                Full Name
              </Text>
              <Text
                style={{
                  color: colors.text,
                  fontSize: 16,
                  fontWeight: "600",
                  marginBottom: 16,
                }}
              >
                {userData.name}
              </Text>

              <Text
                style={{
                  color: colors.textSecondary,
                  fontSize: 13,
                  marginBottom: 4,
                }}
              >
                Email Address
              </Text>
              <Text
                style={{
                  color: colors.text,
                  fontSize: 16,
                  fontWeight: "600",
                  marginBottom: 16,
                }}
              >
                {userData.email}
              </Text>

              <Text
                style={{
                  color: colors.textSecondary,
                  fontSize: 13,
                  marginBottom: 4,
                }}
              >
                Current Plan
              </Text>
              <Text
                style={{
                  color: colors.primary,
                  fontSize: 16,
                  fontWeight: "700",
                }}
              >
                {tierLabel}
              </Text>
            </View>
            <TouchableOpacity
              style={[
                pStyles.doneBtn,
                { backgroundColor: colors.primary, marginTop: 20 },
              ]}
              onPress={() => setAccountModalVisible(false)}
            >
              <Text style={{ color: "#fff", fontWeight: "700" }}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Privacy Modal */}
      <Modal
        animationType="slide"
        transparent
        visible={privacyModalVisible}
        onRequestClose={() => setPrivacyModalVisible(false)}
      >
        <View style={[pStyles.modalOverlay, { backgroundColor: colors.overlay }]}>
          <View style={[pStyles.modalCard, { backgroundColor: colors.surface }]}>
            <View style={pStyles.modalHeader}>
              <Text style={[pStyles.modalTitle, { color: colors.text }]}>
                Privacy Settings
              </Text>
              <TouchableOpacity onPress={() => setPrivacyModalVisible(false)}>
                <Ionicons name="close" size={24} color={colors.subtext} />
              </TouchableOpacity>
            </View>
            <Text
              style={{
                color: colors.textSecondary,
                marginBottom: 16,
                lineHeight: 22,
              }}
            >
              Your privacy is fundamental to Callinster.
              {"\n\n"}• Contacts access is used strictly on-device for curating
              your daily circle and scheduling calls.
              {"\n"}• Your contacts and usernames are stored locally on your
              device and never uploaded to external servers.
              {"\n"}• Mood preferences and notification attendance history stay
              privately on your phone.
            </Text>
            <TouchableOpacity
              style={[pStyles.doneBtn, { backgroundColor: colors.primary }]}
              onPress={() => setPrivacyModalVisible(false)}
            >
              <Text style={{ color: "#fff", fontWeight: "700" }}>
                Understood
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const pStyles = StyleSheet.create({
  screen: { flex: 1 },
  headerCard: {
    paddingTop: 16,
    paddingBottom: 26,
    alignItems: "center",
    marginBottom: 14,
  },
  headerScrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(9,14,38,0.45)",
  },
  topActionRow: {
    width: "100%",
    paddingHorizontal: 16,
    alignItems: "flex-end",
    marginBottom: 4,
  },
  avatarWrap: { position: "relative", marginBottom: 10 },
  avatar: { width: 84, height: 84, borderRadius: 42, borderWidth: 3 },
  avatarPlaceholder: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: "#e6eaf7",
    borderWidth: 3,
    alignItems: "center",
    justifyContent: "center",
  },
  tierBadge: {
    position: "absolute",
    bottom: 2,
    right: 2,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#fff",
  },
  profileName: {
    color: "#ffffff",
    fontSize: 21,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
  profileEmail: {
    color: "rgba(255,255,255,0.78)",
    fontSize: 13.5,
    marginTop: 3,
  },
  tierPill: {
    marginTop: 10,
    backgroundColor: "rgba(255,255,255,0.2)",
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: 20,
  },
  tierPillText: { color: "#ffffff", fontWeight: "700", fontSize: 12.5 },
  subCard: {
    marginHorizontal: 16,
    marginBottom: 12,
    borderRadius: 16,
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1.5,
  },
  subCardTitle: { fontSize: 14.5, fontWeight: "800" },
  statsRow: {
    marginHorizontal: 16,
    marginBottom: 12,
    borderRadius: 16,
    flexDirection: "row",
    borderWidth: 1,
    overflow: "hidden",
  },
  statItem: { flex: 1, paddingVertical: 14, alignItems: "center" },
  statValue: { fontSize: 17, fontWeight: "800" },
  statLabel: { fontSize: 11, marginTop: 2, fontWeight: "600" },
  section: {
    marginHorizontal: 16,
    marginBottom: 12,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
  },
  sectionTitle: { fontSize: 15.5, fontWeight: "800", marginBottom: 10 },
  settingRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
  },
  settingIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  settingLabel: { flex: 1, fontSize: 14.5, fontWeight: "500" },
  signOutBtn: {
    marginHorizontal: 16,
    marginBottom: 12,
    borderRadius: 16,
    padding: 15,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  modalCard: {
    width: "92%",
    borderRadius: 22,
    padding: 20,
    maxHeight: "88%",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
  },
  modalTitle: { fontSize: 18, fontWeight: "800" },
  doneBtn: {
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 14,
  },
});
