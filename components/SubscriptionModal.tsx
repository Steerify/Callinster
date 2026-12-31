import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { ARTWORK, NUMERIC, ON_ART, SPACE, TYPE } from "../constants/theme";
import { useDialog } from "../contexts/DialogContext";
import { useSubscription } from "../contexts/SubscriptionContext";
import { useTheme } from "../contexts/ThemeContext";
import { BillingCycle, SubscriptionTier } from "../types/callinster";
import { Artwork, Button, IconButton, Segmented, Sheet, Surface } from "./ui";

interface SubscriptionModalProps {
  visible: boolean;
  onClose: () => void;
}

const FALLBACK_PRICES: Record<Exclude<SubscriptionTier, "basic">, Record<BillingCycle, string>> = {
  premium: { monthly: "$1.99 / month", yearly: "$14.99 / year" },
  elite: { monthly: "$1.99 / month", yearly: "$14.99 / year" },
};

const FREE_FEATURES = [
  "5 people to call each day",
  "Contact search, Favorites and VIPs",
  "Birthday, holiday and mood reminders",
  "10 skips a day, more by watching an ad",
];

const PRO_FEATURES = ["Everything in Free", "No ads", "Unlimited skips every day"];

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
        title: restored === "basic" ? "No active subscription" : "Subscription restored",
        message:
          restored === "basic"
            ? isPaystack
              ? "No active subscription was found for this account. If you just paid, wait a minute and try again."
              : "No active Google Play subscription was found."
            : "Callinster Pro is active on this account.",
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

  const isPro = activeTier !== "basic";
  const price =
    getPlanPrice("elite", selectedCycle) ??
    (isPaystack && !paymentsConfigured ? "Coming soon" : FALLBACK_PRICES.elite[selectedCycle]);

  const statusText = isEliteExempt
    ? "Pro is included with your account."
    : isPro
      ? `${isTrial ? "Free gift, active" : "Active"}${
        expiresAt ? ` until ${new Date(expiresAt).toLocaleDateString()}` : ""
      }`
      : "You're on the Free plan";

  const note = isPro
    ? null
    : isPaystack
      ? paymentsConfigured
        ? "Renews automatically. Cancel anytime."
        : "Pro is coming soon."
      : Platform.OS !== "android"
        ? "Google Play subscriptions are only available on Android."
        : paymentsConfigured
          ? "Paid through Google Play. Renews automatically, cancel anytime."
          : "Payments aren't set up in this build yet.";

  const footer = isEliteExempt || isTrial ? (
    <Button label="Done" onPress={onClose} />
  ) : isPro ? (
    <Button
      label={`Manage on ${storeName}`}
      variant="secondary"
      onPress={() => void handleManage()}
    />
  ) : (
    <>
      <Button
        label={isProcessingPurchase ? "Processing…" : "Get Pro"}
        loading={isProcessingPurchase}
        onPress={() => void handlePurchase("elite")}
      />
      <Button label="Restore purchase" variant="plain" onPress={() => void handleRestore()} />
    </>
  );

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      footer={footer}
      header={
        <Artwork source={ARTWORK.pro} style={styles.hero}>
          <IconButton
            icon="close"
            color={ON_ART.text}
            onPress={onClose}
            accessibilityLabel="Close"
            style={styles.close}
          />
          <Text accessibilityRole="header" style={[TYPE.display, { color: ON_ART.text }]}>
            Callinster Pro ⭐
          </Text>
          <Text style={[TYPE.body, NUMERIC, { color: ON_ART.textSecondary }]}>{statusText}</Text>
        </Artwork>
      }
    >
      {isPro ? null : (
        <Segmented
          value={selectedCycle}
          onChange={setSelectedCycle}
          options={[
            { value: "monthly", label: "Monthly" },
            { value: "yearly", label: "Yearly, save 37%" },
          ]}
          style={styles.cycle}
        />
      )}

      <Surface style={styles.plan}>
        <View style={styles.planHeader}>
          <Text style={[TYPE.headline, { color: colors.text }]}>Pro</Text>
          {isPro ? null : (
            <Text style={[TYPE.headline, NUMERIC, { color: colors.text }]}>{price}</Text>
          )}
        </View>
        {PRO_FEATURES.map((feature) => (
          <Feature key={feature} label={feature} color={colors.primary} textColor={colors.text} />
        ))}
      </Surface>

      <View style={styles.free}>
        <Text style={[TYPE.label, { color: colors.textSecondary }]}>Included in Free</Text>
        {FREE_FEATURES.map((feature) => (
          <Feature
            key={feature}
            label={feature}
            color={colors.textTertiary}
            textColor={colors.textSecondary}
          />
        ))}
      </View>

      {billingError ? (
        <Text accessibilityRole="alert" style={[TYPE.footnote, { color: colors.danger }]}>
          {billingError}
        </Text>
      ) : billingMessage ? (
        <Text accessibilityLiveRegion="polite" style={[TYPE.footnote, { color: colors.textSecondary }]}>
          {billingMessage}
        </Text>
      ) : note ? (
        <Text style={[TYPE.footnote, { color: colors.textTertiary }]}>{note}</Text>
      ) : null}
    </Sheet>
  );
}

function Feature({ label, color, textColor }: { label: string; color: string; textColor: string }) {
  return (
    <View style={styles.feature}>
      <Ionicons name="checkmark" size={18} color={color} />
      <Text style={[TYPE.body, NUMERIC, styles.featureText, { color: textColor }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    height: 148,
    justifyContent: "flex-end",
    padding: SPACE.lg,
    gap: SPACE.xs,
    borderRadius: 0,
  },
  close: { position: "absolute", top: SPACE.xs, right: SPACE.xs },
  cycle: { marginTop: SPACE.sm, marginBottom: SPACE.lg },
  plan: { padding: SPACE.lg, gap: SPACE.sm, marginTop: SPACE.sm },
  planHeader: { flexDirection: "row", justifyContent: "space-between", marginBottom: SPACE.xs },
  feature: { flexDirection: "row", alignItems: "center", gap: SPACE.md },
  featureText: { flex: 1 },
  free: { padding: SPACE.lg, gap: SPACE.sm },
});
