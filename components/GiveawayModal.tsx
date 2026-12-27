import { Ionicons } from "@expo/vector-icons";
import React from "react";
import {
  ActivityIndicator,
  ImageBackground,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useTheme } from "../contexts/ThemeContext";
import { SubscriptionTier } from "../types/callinster";

const giveawayPoster = require("../assets/images/banners/banner-elite.png");
type GiveawayPlan = Exclude<SubscriptionTier, "basic">;

interface GiveawayModalProps {
  visible: boolean;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onClaim: (tier: GiveawayPlan) => void;
  onDecline: () => void;
}

const PLANS: {
  id: GiveawayPlan;
  title: string;
  subtitle: string;
  features: string[];
  color: string;
}[] = [
  {
    id: "premium",
    title: "Premium",
    subtitle: "More freedom to keep in touch",
    features: ["10 daily contact removals", "Priority, mood-aware reminders"],
    color: "#3B82F6",
  },
  {
    id: "elite",
    title: "Elite",
    subtitle: "The complete Callinster experience",
    features: ["Unlimited daily removals", "Favorites, birthdays and no ads"],
    color: "#D97706",
  },
];

export default function GiveawayModal({
  visible,
  busy,
  error,
  onClose,
  onClaim,
  onDecline,
}: GiveawayModalProps) {
  const { colors } = useTheme();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={[styles.backdrop, { backgroundColor: colors.overlay }]}>
        <View style={[styles.sheet, { backgroundColor: colors.surface }]}>
          <ImageBackground
            source={giveawayPoster}
            style={styles.hero}
            imageStyle={styles.heroImage}
            resizeMode="cover"
          >
            <View style={styles.scrim} />
            <View style={styles.heroRow}>
              <View style={styles.eyebrowWrap}>
                <Ionicons name="gift" size={14} color="#FDE68A" />
                <Text style={styles.eyebrow}>NEW MEMBER GIFT</Text>
              </View>
              <TouchableOpacity
                onPress={onClose}
                disabled={busy}
                style={styles.closeButton}
                accessibilityRole="button"
                accessibilityLabel="Not now"
              >
                <Ionicons name="close" size={20} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
            <Text style={styles.heroTitle}>5 months, on us.</Text>
            <Text style={styles.heroSubtitle}>
              Choose Premium or Elite free for five months.
            </Text>
          </ImageBackground>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.content}
          >
            <Text style={[styles.explainer, { color: colors.textSecondary }]}>
              One plan per new account. No payment method, no charge, and no
              automatic renewal. Your free access ends after five months.
            </Text>

            {PLANS.map((plan) => (
              <View
                key={plan.id}
                style={[
                  styles.planCard,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                <View style={styles.planHeading}>
                  <View style={[styles.planIcon, { backgroundColor: `${plan.color}20` }]}>
                    <Ionicons
                      name={plan.id === "elite" ? "sparkles" : "star"}
                      size={18}
                      color={plan.color}
                    />
                  </View>
                  <View style={styles.planCopy}>
                    <Text style={[styles.planTitle, { color: colors.text }]}>
                      {plan.title}
                    </Text>
                    <Text style={[styles.planSubtitle, { color: colors.subtext }]}>
                      {plan.subtitle}
                    </Text>
                  </View>
                  <Text style={[styles.freeLabel, { color: plan.color }]}>
                    FREE
                  </Text>
                </View>
                {plan.features.map((feature) => (
                  <View key={feature} style={styles.featureRow}>
                    <Ionicons name="checkmark-circle" size={15} color={plan.color} />
                    <Text style={[styles.featureText, { color: colors.textSecondary }]}>
                      {feature}
                    </Text>
                  </View>
                ))}
                <TouchableOpacity
                  disabled={busy}
                  onPress={() => onClaim(plan.id)}
                  style={[styles.claimButton, { backgroundColor: plan.color, opacity: busy ? 0.65 : 1 }]}
                  accessibilityRole="button"
                  accessibilityLabel={`Claim five free months of ${plan.title}`}
                >
                  {busy ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.claimText}>Claim 5 months of {plan.title}</Text>
                  )}
                </TouchableOpacity>
              </View>
            ))}

            {error ? (
              <Text accessibilityRole="alert" style={[styles.error, { color: colors.error }]}>
                {error}
              </Text>
            ) : null}
            <TouchableOpacity
              onPress={onDecline}
              disabled={busy}
              style={styles.declineButton}
              accessibilityRole="button"
            >
              <Text style={[styles.declineText, { color: colors.subtext }]}>
                No thanks
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "center",
    padding: 18,
  },
  sheet: {
    maxHeight: "92%",
    borderRadius: 24,
    overflow: "hidden",
  },
  hero: {
    height: 170,
    justifyContent: "flex-end",
    paddingHorizontal: 20,
    paddingBottom: 18,
  },
  heroImage: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  scrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(9,14,38,0.52)",
  },
  heroRow: {
    position: "absolute",
    top: 16,
    left: 18,
    right: 16,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  eyebrowWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  eyebrow: {
    color: "#FDE68A",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.1,
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.2)",
    alignItems: "center",
    justifyContent: "center",
  },
  heroTitle: {
    color: "#FFFFFF",
    fontSize: 27,
    fontWeight: "900",
  },
  heroSubtitle: {
    color: "rgba(255,255,255,0.9)",
    fontSize: 13,
    marginTop: 4,
  },
  content: {
    padding: 16,
    paddingBottom: 10,
  },
  explainer: {
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 12,
  },
  planCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
  },
  planHeading: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 9,
  },
  planIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },
  planCopy: {
    flex: 1,
  },
  planTitle: {
    fontSize: 16,
    fontWeight: "800",
  },
  planSubtitle: {
    fontSize: 11,
    marginTop: 2,
  },
  freeLabel: {
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 0.7,
  },
  featureRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginBottom: 5,
  },
  featureText: {
    fontSize: 12,
    flex: 1,
  },
  claimButton: {
    borderRadius: 11,
    paddingVertical: 11,
    alignItems: "center",
    marginTop: 8,
  },
  claimText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "800",
  },
  error: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
    marginBottom: 6,
  },
  declineButton: {
    alignItems: "center",
    paddingVertical: 10,
  },
  declineText: {
    fontSize: 12,
    fontWeight: "700",
  },
});
