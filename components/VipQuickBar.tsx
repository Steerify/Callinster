import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { NUMERIC, SPACE, TYPE } from "../constants/theme";
import { useTheme } from "../contexts/ThemeContext";
import { MyContact } from "../types/callinster";
import { Interaction } from "../utils/userInsights";
import {
  getCadenceDays,
  getContactWarmth,
  VipPreferenceMap,
  warmthColor,
} from "../utils/vipPreferences";
import { Avatar } from "./ui";

interface VipQuickBarProps {
  vips: MyContact[];
  interactions: Interaction[];
  vipPrefs: VipPreferenceMap;
  onPressVip: (contact: MyContact) => void;
  onManage: () => void;
}

export default function VipQuickBar({
  vips,
  interactions,
  vipPrefs,
  onPressVip,
  onManage,
}: VipQuickBarProps) {
  const { colors } = useTheme();
  if (vips.length === 0) return null;

  return (
    <View style={styles.wrap}>
      <View style={styles.headerRow}>
        <Text accessibilityRole="header" style={[TYPE.headline, { color: colors.text }]}>
          VIPs
        </Text>
        <Pressable
          onPress={onManage}
          accessibilityRole="button"
          accessibilityLabel="Manage VIPs"
          hitSlop={12}
        >
          <Text style={[TYPE.label, { color: colors.textSecondary }]}>Manage</Text>
        </Pressable>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {vips.map((vip) => {
          const pref = vipPrefs[vip.id];
          const warmth = getContactWarmth(
            vip.id,
            interactions,
            pref ? getCadenceDays(pref.cadence) : 1
          );
          const first = (vip.name || "VIP").trim().split(/\s+/)[0];
          const needsCall = warmth.status === "due" || warmth.status === "overdue";
          return (
            <Pressable
              key={vip.id}
              onPress={() => onPressVip(vip)}
              accessibilityRole="button"
              accessibilityLabel={`Reach out to ${vip.name}. ${warmth.label}`}
              style={({ pressed }) => [styles.item, pressed && { opacity: 0.6 }]}
            >
              <Avatar name={vip.name} size={52} />
              <Text style={[TYPE.label, styles.name, { color: colors.text }]} numberOfLines={1}>
                {first}
              </Text>
              <Text
                style={[
                  TYPE.caption,
                  NUMERIC,
                  { color: needsCall ? warmthColor(warmth.status, colors) : colors.textTertiary },
                ]}
              >
                {warmth.shortLabel}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: SPACE.xxl, marginHorizontal: -SPACE.lg },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: SPACE.lg,
    marginBottom: SPACE.md,
  },
  scrollContent: { paddingHorizontal: SPACE.lg, gap: SPACE.md },
  item: { alignItems: "center", width: 64 },
  name: { marginTop: 6 },
});
