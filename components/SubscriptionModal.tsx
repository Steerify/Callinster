import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import {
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
import { useDialog } from "../contexts/DialogContext";
import { useSubscription } from "../contexts/SubscriptionContext";
import { useTheme } from "../contexts/ThemeContext";
import { BillingCycle, SubscriptionTier } from "../types/callinster";

const eliteBanner = require("../assets/images/banners/banner-elite.png");

interface SubscriptionModalProps {
  visible: boolean;
  onClose: () => void;
}

const FALLBACK_PRICES: Record<Exclude<SubscriptionTier, "basic">, Record<BillingCycle, string>> = {
  premium: { monthly: "$1.99 / month", yearly: "$14.99 / year" },
  elite: { monthly: "$1.99 / month", yearly: "$14.99 / year" },
};

const PLAN_CONFIG: {
  id: "basic" | "elite";
  name: string;
  tagline: string;
  accent: string;
  badge?: string;
  features: string[];
}[] = [
  {
    id: "basic",
    name: "Free",
    tagline: "All core features included at no cost",
    accent: "#64748B",
    features: [
      "5 curated contacts daily",
      "Free contact search",
      "Favorites & VIP lists unlocked",
      "Smart rotation & mood reminders",
      "10 skips per day (+ watch short ad for more)",
      "Supported by ads",
    ],
  },
  {
    id: "elite",
    name: "Callinster Pro",
    tagline: "Ad-free, distraction-free & unlimited",
    accent: "#D97706",
    badge: "BEST VALUE",
    features: [
      "Everything in Free",
      "100% ad-free & distraction-free experience",
      "Unlimited skips per day (swap today's list freely)",
      "Priority mood-aware & birthday reminders",
      "Full notification customization",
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
    refreshProducts,
    manageSubscription,
    restoreSubscription,
  } = useSubscription();
  const isPaystack = paymentProvider === "paystack";
  const storeName = isPaystack ? "Paystack" : "Google Play";
  const { showDialog } = useDialog();

  const [selectedCycle, setSelectedCycle] = useState<BillingCycle>(activeCycle);

  // The saved plan loads asynchronously after mount, so re-sync the toggle
  // with the active billing cycle each time the sheet is opened.
  useEffect(() => {
    if (visible) {
      setSelectedCycle(activeCycle);
      if (!isPaystack) void refreshProducts();
    }
  }, [visible, activeCycle, isPaystack, refreshProducts]);

  const handleManage = async () => {
    try {
      await manageSubscription();
    } catch (error) {
      console.error(`Could not open ${storeName} subscription management:`, error);
      showDialog({
        title: "Could not open subscriptions",
        message: error instanceof Error ? error.message : `Open ${storeName} to manage your subscription.`,
        tone: "error",
      });
    }
  };

  const handleRestore = async () => {
    try {
      const restored = await restoreSubscription();
      showDialog({
        title: restored === "basic" ? "No Active Subscription" : "Subscription Restored",
        message:
          restored === "basic"
            ? isPaystack
              ? "No active subscription was found for this account. If you just paid, wait a minute and try again."
              : "No active Google Play subscription was found."
            : `Active plan: ${restored.charAt(0).toUpperCase() + restored.slice(1)}`,
        tone: restored === "basic" ? "info" : "success",
      });
    } catch (error) {
      showDialog({
        title: "Restore failed",
        message: error instanceof Error ? error.message : "Please try restoring your purchase again.",
        tone: "error",
      });
    }
  };

  const handlePurchase = async (tier: Exclude<SubscriptionTier, "basic">) => {
    if (isEliteExempt) return;
    try {
      await purchasePlan(tier, selectedCycle);
    } catch (error) {
      console.error(`Could not complete ${storeName} purchase:`, error);
      showDialog({
        title: "Purchase unavailable",
        message: error instanceof Error ? error.message : "Please try selecting the plan again.",
        tone: "warning",
      });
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
                  {activeTier === "basic" ? "Free" : "Callinster Pro"}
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
                    {cycle === "monthly" ? "Monthly" : "Yearly (Save 37%)"}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={[sStyles.freeSearchNote, { color: colors.textSecondary }]}>
            {isEliteExempt
              ? "Callinster Pro access is included for this verified account. No payment is required."
              : isPaystack
                ? paymentsConfigured
                  ? "Every core feature is free. Upgrade to Pro to remove ads and unlock unlimited skips. Plans renew automatically and you can cancel anytime."
                  : "Callinster Pro is coming soon. All core features remain free."
                : Platform.OS === "android"
                  ? paymentsConfigured
                    ? "Every core feature is free. Pay securely with Google Pay, card, or Play balance via Google Play to go ad-free and unlock unlimited skips."
                    : "Google Play billing verification URL is not configured for this build yet. All core features remain free."
                  : "Google Play subscriptions are available on Android. All core features remain free."}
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
              const isPro = activeTier !== "basic";
              const isCurrent = plan.id === "basic" ? !isPro : isPro;
              const price = getPlanPrice(plan.id, selectedCycle) ??
                (plan.id === "basic"
                  ? "Free"
                  : isPaystack && !paymentsConfigured
                    ? "Coming soon"
                    : FALLBACK_PRICES[plan.id][selectedCycle]);
              const isEliteCard = plan.id === "elite";
              const cardBg = isEliteCard ? colors.tintGold : colors.card;
              const isPaidPlan = plan.id !== "basic";
              const paidPlanActive = isPro && !isEliteExempt;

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
                          ? "Pro access included"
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
                        Pro access included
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
                          opacity: isProcessingPurchase ? 0.55 : 1,
                        },
                      ]}
                      disabled={!isPaidPlan || isProcessingPurchase}
                      onPress={() => {
                        if (plan.id !== "basic") void handlePurchase(plan.id);
                      }}
                    >
                      <Text style={{ color: colors.primary, fontWeight: "700", fontSize: 13 }}>
                        {isProcessingPurchase
                          ? "Processing…"
                          : `Upgrade to ${plan.name}`}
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
