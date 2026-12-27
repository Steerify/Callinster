import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import {
  Alert,
  ImageBackground,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { COLORS } from "../constants/theme";
import { useSubscription } from "../contexts/SubscriptionContext";
import { useTheme } from "../contexts/ThemeContext";
import { BillingCycle, SubscriptionTier } from "../types/callinster";

const eliteBanner = require("../assets/images/banners/banner-elite.png");
const TIER_ORDER: Record<SubscriptionTier, number> = { basic: 0, premium: 1, elite: 2 };

interface SubscriptionModalProps {
  visible: boolean;
  onClose: () => void;
}

const PLAN_CONFIG: {
  id: SubscriptionTier;
  name: string;
  tagline: string;
  accent: string;
  badge?: string;
  features: string[];
}[] = [
  {
    id: "basic",
    name: "Basic",
    tagline: "Essential daily connection curation",
    accent: "#64748B",
    features: [
      "5 curated contacts daily",
      "Up to 5 VIP contacts",
      "5 deletes per day",
      "Free contact search",
      "No Favorites list",
    ],
  },
  {
    id: "premium",
    name: "Premium",
    tagline: "More freedom & instant contact search",
    accent: "#3B82F6",
    badge: "POPULAR",
    features: [
      "Everything in Basic",
      "10 deletes per day",
      "Priority mood-aware reminders",
    ],
  },
  {
    id: "elite",
    name: "Elite",
    tagline: "The complete networking powerhouse",
    accent: "#D97706",
    badge: "BEST VALUE",
    features: [
      "Unlimited deletes per day",
      "Favorites tab & unlimited favorites",
      "Full notification customization",
      "Ad-free & distraction-free experience",
      "Annual birthday reminders",
    ],
  },
];

export default function SubscriptionModal({
  visible,
  onClose,
}: SubscriptionModalProps) {
  const { colors } = useTheme();
  const {
    tier: activeTier,
    billingCycle: activeCycle,
    isTrial,
    expiresAt,
    isEliteExempt,
    billingError,
    billingMessage,
    isProcessingPurchase,
    paymentProvider,
    paymentsConfigured,
    getPlanPrice,
    purchasePlan,
    manageSubscription,
    restoreSubscription,
  } = useSubscription();
  const isPaystack = paymentProvider === "paystack";
  const storeName = isPaystack ? "Paystack" : "Google Play";

  const [selectedCycle, setSelectedCycle] = useState<BillingCycle>(activeCycle);

  // The saved plan loads asynchronously after mount, so re-sync the toggle
  // with the active billing cycle each time the sheet is opened.
  useEffect(() => {
    if (visible) setSelectedCycle(activeCycle);
  }, [visible, activeCycle]);

  const handleManage = async () => {
    try {
      await manageSubscription();
    } catch (error) {
      console.error(`Could not open ${storeName} subscription management:`, error);
      Alert.alert(
        "Could not open subscriptions",
        error instanceof Error ? error.message : `Open ${storeName} to manage your subscription.`
      );
    }
  };

  const handleRestore = async () => {
    try {
      const restored = await restoreSubscription();
      Alert.alert(
        restored === "basic" ? "No Active Subscription" : "Subscription Restored",
        restored === "basic"
          ? isPaystack
            ? "No active subscription was found for this account. If you just paid, wait a minute and try again."
            : "No active Google Play subscription was found."
          : `Active plan: ${restored.charAt(0).toUpperCase() + restored.slice(1)}`
      );
    } catch (error) {
      Alert.alert(
        "Restore failed",
        error instanceof Error ? error.message : "Please try restoring your purchase again."
      );
    }
  };

  const handlePurchase = async (tier: Exclude<SubscriptionTier, "basic">) => {
    if (isEliteExempt) return;
    try {
      await purchasePlan(tier, selectedCycle);
    } catch (error) {
      console.error(`Could not complete ${storeName} purchase:`, error);
      Alert.alert(
        "Purchase unavailable",
        error instanceof Error ? error.message : "Please try selecting the plan again."
      );
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={[sStyles.overlay, { backgroundColor: colors.overlay }]}>
        <View style={[sStyles.sheet, { backgroundColor: colors.surface }]}>
          <ImageBackground
            source={eliteBanner}
            style={sStyles.banner}
            imageStyle={{ borderTopLeftRadius: 24, borderTopRightRadius: 24 }}
            resizeMode="cover"
          >
            <View style={sStyles.bannerScrim} />
            <View style={sStyles.bannerHeader}>
              <View style={{ flex: 1 }}>
                <Text style={sStyles.bannerEyebrow}>CALLINSTER MEMBERSHIP</Text>
                <Text style={sStyles.bannerTitle}>Choose Your Plan</Text>
                <Text style={sStyles.bannerSub}>
                  Current plan:{" "}
                  {activeTier.charAt(0).toUpperCase() + activeTier.slice(1)}
                  {isTrial ? " (5-Month Giveaway)" : ""}
                  {expiresAt
                    ? ` · Active through ${new Date(expiresAt).toLocaleDateString()}`
                    : ""}
                </Text>
              </View>
              <TouchableOpacity onPress={onClose} style={sStyles.closeBtn}>
                <Ionicons name="close" size={20} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          </ImageBackground>

          {/* Billing Cycle Toggle */}
          <View
            style={[
              sStyles.cycleWrap,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            {(["monthly", "yearly"] as BillingCycle[]).map((cycle) => {
              const selected = selectedCycle === cycle;
              return (
                <TouchableOpacity
                  key={cycle}
                  style={[
                    sStyles.cycleTab,
                    selected && { backgroundColor: colors.primary },
                  ]}
                  onPress={() => setSelectedCycle(cycle)}
                >
                  <Text
                    style={[
                      sStyles.cycleText,
                      { color: selected ? "#FFFFFF" : colors.textSecondary },
                    ]}
                  >
                    {cycle === "monthly" ? "Monthly" : "Yearly (Save 30%)"}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={[sStyles.freeSearchNote, { color: colors.textSecondary }]}>
            {isEliteExempt
              ? "Elite access is included for this verified account. No payment is required."
              : isPaystack
                ? paymentsConfigured
                  ? "Pay securely with card, bank or USSD on Paystack's checkout page. Plans renew automatically and you can cancel anytime. Contact search remains free."
                  : "Paid plans are coming soon. Contact search remains free."
                : Platform.OS === "android"
                  ? "Subscriptions are charged by Google Play. Contact search remains free."
                  : "Google Play subscriptions are available on Android. Contact search remains free."}
          </Text>
          {billingError ? (
            <Text accessibilityRole="alert" style={[sStyles.billingStatus, { color: colors.error }]}>
              {billingError}
            </Text>
          ) : billingMessage ? (
            <Text style={[sStyles.billingStatus, { color: colors.primary }]}>
              {billingMessage}
            </Text>
          ) : null}

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 20 }}
          >
            {PLAN_CONFIG.map((plan) => {
              const isCurrent = activeTier === plan.id;
              const price = getPlanPrice(plan.id, selectedCycle) ??
                (plan.id === "basic"
                  ? "Free"
                  : isPaystack && !paymentsConfigured
                    ? "Coming soon"
                    : `Loading from ${storeName}`);
              const isEliteCard = plan.id === "elite";
              const cardBg = isEliteCard ? colors.tintGold : colors.card;
              const isPaidPlan = plan.id !== "basic";
              // Paystack lets an active Premium or giveaway member buy a higher tier
              // directly; the server stops the old plan's renewals after an upgrade.
              const canUpgrade =
                isPaystack && isPaidPlan && TIER_ORDER[plan.id] > TIER_ORDER[activeTier];
              const paidPlanActive = activeTier !== "basic" && !isEliteExempt && !canUpgrade;

              return (
                <View
                  key={plan.id}
                  style={[
                    sStyles.planCard,
                    {
                      backgroundColor: cardBg,
                      borderColor: isCurrent
                        ? plan.accent
                        : isEliteCard
                          ? COLORS.gold
                          : colors.border,
                      borderWidth: isCurrent || isEliteCard ? 2 : 1,
                    },
                  ]}
                >
                  <View style={sStyles.planTopRow}>
                    <View style={{ flex: 1 }}>
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <Text
                          style={[sStyles.planName, { color: colors.text }]}
                        >
                          {plan.name}
                          {isEliteCard ? " ⭐" : ""}
                        </Text>
                        {isCurrent ? (
                          <View
                            style={[
                              sStyles.pill,
                              { backgroundColor: plan.accent },
                            ]}
                          >
                            <Text style={sStyles.pillText}>
                              {plan.id === "basic" ? "CURRENT" : "ACTIVE"}
                            </Text>
                          </View>
                        ) : plan.badge ? (
                          <View
                            style={[
                              sStyles.pill,
                              { backgroundColor: `${plan.accent}22` },
                            ]}
                          >
                            <Text
                              style={[
                                sStyles.pillText,
                                { color: plan.accent },
                              ]}
                            >
                              {plan.badge}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      <Text
                        style={[sStyles.planTagline, { color: colors.subtext }]}
                      >
                        {plan.tagline}
                      </Text>
                    </View>
                    <Text style={[sStyles.planPrice, { color: plan.accent }]}>
                      {price}
                    </Text>
                  </View>

                  <View style={sStyles.featuresList}>
                    {plan.features.map((f) => (
                      <View key={f} style={sStyles.featureRow}>
                        <Ionicons
                          name="checkmark-circle"
                          size={16}
                          color={plan.accent}
                        />
                        <Text
                          style={[
                            sStyles.featureText,
                            { color: colors.textSecondary },
                          ]}
                        >
                          {f}
                        </Text>
                      </View>
                    ))}
                  </View>

                  {isCurrent ? (
                    <View style={sStyles.activeFooter}>
                      <Ionicons
                        name="shield-checkmark"
                        size={16}
                        color={plan.accent}
                      />
                      <Text
                        style={{
                          color: plan.accent,
                          fontWeight: "700",
                          fontSize: 13,
                        }}
                      >
                        {isEliteExempt
                          ? "Elite access included"
                          : isTrial
                            ? "Giveaway access active"
                            : isPaidPlan
                              ? `Verified by ${storeName}`
                              : "Current plan"}
                      </Text>
                    </View>
                  ) : isEliteExempt ? (
                    <View style={sStyles.activeFooter}>
                      <Ionicons name="shield-checkmark" size={16} color={plan.accent} />
                      <Text style={{ color: plan.accent, fontWeight: "700", fontSize: 13 }}>
                        Elite access included
                      </Text>
                    </View>
                  ) : paidPlanActive ? (
                    <TouchableOpacity
                      style={[
                        sStyles.secondaryBtn,
                        { borderColor: colors.primary, backgroundColor: colors.surface },
                      ]}
                      disabled={isTrial}
                      onPress={() => void handleManage()}
                    >
                      <Text style={{ color: colors.primary, fontWeight: "700", fontSize: 13 }}>
                        {isTrial ? "Included in your giveaway" : `Manage plan on ${storeName}`}
                      </Text>
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity
                      style={[
                        sStyles.secondaryBtn,
                        {
                          borderColor: colors.primary,
                          backgroundColor: colors.surface,
                          opacity: isProcessingPurchase || (isPaidPlan && !getPlanPrice(plan.id, selectedCycle)) ? 0.55 : 1,
                        },
                      ]}
                      disabled={!isPaidPlan || isProcessingPurchase || !getPlanPrice(plan.id, selectedCycle)}
                      onPress={() => {
                        if (plan.id !== "basic") void handlePurchase(plan.id);
                      }}
                    >
                      <Text style={{ color: colors.primary, fontWeight: "700", fontSize: 13 }}>
                        {isProcessingPurchase
                          ? "Processing…"
                          : canUpgrade && activeTier !== "basic"
                            ? `Upgrade to ${plan.name}`
                            : `Subscribe to ${plan.name}`}
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              );
            })}

            <View style={sStyles.footerRow}>
              <TouchableOpacity onPress={handleRestore}>
                <Text style={[sStyles.footerLink, { color: colors.primary }]}>
                  Restore Plan
                </Text>
              </TouchableOpacity>
              {activeTier !== "basic" && !isEliteExempt && !isTrial && (
                <TouchableOpacity onPress={() => void handleManage()}>
                  <Text style={[sStyles.footerLink, { color: colors.error }]}>
                    Manage Subscription
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const sStyles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: "90%",
    overflow: "hidden",
  },
  banner: {
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 18,
  },
  bannerScrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(9,14,38,0.45)",
  },
  bannerHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  bannerEyebrow: {
    color: "#FCD34D",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.4,
    marginBottom: 4,
  },
  bannerTitle: {
    color: "#FFFFFF",
    fontSize: 22,
    fontWeight: "800",
  },
  bannerSub: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 12,
    marginTop: 4,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "rgba(255,255,255,0.18)",
    alignItems: "center",
    justifyContent: "center",
  },
  cycleWrap: {
    flexDirection: "row",
    margin: 16,
    padding: 4,
    borderRadius: 14,
    borderWidth: 1,
  },
  cycleTab: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: "center",
  },
  cycleText: {
    fontSize: 13,
    fontWeight: "700",
  },
  planCard: {
    borderRadius: 18,
    padding: 16,
    marginBottom: 12,
  },
  planTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 10,
  },
  planName: {
    fontSize: 17,
    fontWeight: "800",
  },
  planTagline: {
    fontSize: 12,
    marginTop: 2,
  },
  freeSearchNote: {
    fontSize: 12,
    lineHeight: 17,
    marginHorizontal: 18,
    marginTop: 12,
    marginBottom: 8,
  },
  billingStatus: {
    fontSize: 12,
    lineHeight: 17,
    marginHorizontal: 18,
    marginBottom: 8,
  },
  planPrice: {
    fontSize: 15,
    fontWeight: "800",
  },
  pill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 99,
  },
  pillText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  featuresList: {
    marginTop: 12,
    gap: 6,
  },
  featureRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  featureText: {
    fontSize: 13,
    flex: 1,
  },
  primaryBtn: {
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
  primaryBtnText: {
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 14,
  },
  secondaryBtn: {
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: "center",
    borderWidth: 1.5,
    marginTop: 4,
  },
  activeFooter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(148,163,184,0.3)",
  },
  footerRow: {
    flexDirection: "row",
    justifyContent: "space-around",
    paddingVertical: 12,
  },
  footerLink: {
    fontSize: 13,
    fontWeight: "700",
  },
});
