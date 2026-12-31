import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { ARTWORK, ON_ART, SPACE, TYPE } from "../constants/theme";
import { useTheme } from "../contexts/ThemeContext";
import { SubscriptionTier } from "../types/callinster";
import { Artwork, Button, IconButton, Sheet } from "./ui";

type GiveawayPlan = Exclude<SubscriptionTier, "basic">;

interface GiveawayModalProps {
  visible: boolean;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onClaim: (tier: GiveawayPlan) => void;
  onDecline: () => void;
}

// Both paid tiers grant the same Pro access, so the gift is offered as one plan.
const GIFT_TIER: GiveawayPlan = "elite";

const BENEFITS = ["No ads", "Unlimited skips every day", "No card needed, and it won't renew"];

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
    <Sheet
      visible={visible}
      onClose={() => {
        if (!busy) onClose();
      }}
      header={
        <Artwork source={ARTWORK.pro} style={styles.hero}>
          <IconButton
            icon="close"
            color={ON_ART.text}
            onPress={onClose}
            disabled={busy}
            accessibilityLabel="Decide later"
            style={styles.close}
          />
          <Text style={[TYPE.display, { color: ON_ART.text }]}>5 months of Pro, free</Text>
          <Text style={[TYPE.body, { color: ON_ART.textSecondary }]}>
            A welcome gift for new accounts.
          </Text>
        </Artwork>
      }
      footer={
        <>
          <Button
            label="Claim 5 free months"
            loading={busy}
            onPress={() => onClaim(GIFT_TIER)}
          />
          <Button label="No thanks" variant="plain" disabled={busy} onPress={onDecline} />
        </>
      }
    >
      <View style={styles.benefits}>
        {BENEFITS.map((benefit) => (
          <View key={benefit} style={styles.benefit}>
            <Ionicons name="checkmark" size={20} color={colors.textSecondary} />
            <Text style={[TYPE.body, styles.benefitText, { color: colors.text }]}>{benefit}</Text>
          </View>
        ))}
      </View>
      {error ? (
        <Text accessibilityRole="alert" style={[TYPE.footnote, { color: colors.danger }]}>
          {error}
        </Text>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  hero: {
    height: 176,
    justifyContent: "flex-end",
    padding: SPACE.lg,
    gap: SPACE.xs,
    borderRadius: 0,
  },
  close: { position: "absolute", top: SPACE.xs, right: SPACE.xs },
  benefits: { gap: SPACE.md, paddingVertical: SPACE.md },
  benefit: { flexDirection: "row", alignItems: "center", gap: SPACE.md },
  benefitText: { flex: 1 },
});
