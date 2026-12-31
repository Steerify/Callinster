import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useTheme } from "../contexts/ThemeContext";
import { MyContact } from "../types/callinster";
import { Interaction } from "../utils/userInsights";
import { getCadenceDays, getContactWarmth, VipPreferenceMap } from "../utils/vipPreferences";

const AVATAR_COLORS = [
  "#7c3aed",
  "#091556",
  "#1940bd",
  "#0ea5e9",
  "#10b981",
  "#d97706",
  "#e11d48",
];

function getAvatarColor(name: string) {
  if (!name) return AVATAR_COLORS[0];
  return AVATAR_COLORS[name.charCodeAt(0) % AVATAR_COLORS.length];
}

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
  const { colors, isDark } = useTheme();
  if (vips.length === 0) return null;
  const goldAccent = isDark ? "#FBBF24" : "#D97706";

  return (
    <View style={vStyles.wrap}>
      <View style={vStyles.headerRow}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
          <Ionicons name="star" size={13} color={goldAccent} />
          <Text style={[vStyles.title, { color: colors.text }]}>VIP Circle</Text>
        </View>
        <TouchableOpacity
          onPress={onManage}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          style={{ flexDirection: "row", alignItems: "center", gap: 2 }}
        >
          <Text style={{ color: colors.subtext, fontSize: 12, fontWeight: "600" }}>Manage</Text>
          <Ionicons name="chevron-forward" size={13} color={colors.subtext} />
        </TouchableOpacity>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={vStyles.scrollContent}
      >
        {vips.map((vip) => {
          const pref = vipPrefs[vip.id];
          const warmth = getContactWarmth(
            vip.id,
            interactions,
            pref ? getCadenceDays(pref.cadence) : 1
          );
          const first = (vip.name || "VIP").trim().split(/\s+/)[0];
          return (
            <TouchableOpacity
              key={vip.id}
              activeOpacity={0.82}
              onPress={() => onPressVip(vip)}
              style={vStyles.item}
            >
              <View style={[vStyles.ring, { borderColor: warmth.color }]}>
                <View style={[vStyles.avatar, { backgroundColor: getAvatarColor(vip.name) }]}>
                  <Text style={vStyles.avatarText}>
                    {(vip.name || "?").charAt(0).toUpperCase()}
                  </Text>
                </View>
                <View
                  style={[
                    vStyles.statusPill,
                    { backgroundColor: warmth.color, borderColor: colors.background },
                  ]}
                >
                  <Text style={vStyles.statusText}>{warmth.shortLabel}</Text>
                </View>
              </View>
              <Text style={[vStyles.name, { color: colors.text }]} numberOfLines={1}>
                {first}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

const vStyles = StyleSheet.create({
  wrap: {
    marginTop: 14,
    marginBottom: 4,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    marginBottom: 8,
  },
  title: {
    fontSize: 12.5,
    fontWeight: "800",
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
  scrollContent: {
    paddingHorizontal: 16,
    gap: 12,
  },
  item: {
    alignItems: "center",
    width: 62,
  },
  ring: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 2.5,
    padding: 2.5,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  avatar: {
    width: "100%",
    height: "100%",
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "800",
  },
  statusPill: {
    position: "absolute",
    bottom: -4,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 99,
    borderWidth: 1.5,
  },
  statusText: {
    color: "#FFFFFF",
    fontSize: 8.5,
    fontWeight: "800",
  },
  name: {
    fontSize: 11.5,
    fontWeight: "600",
    marginTop: 7,
    textAlign: "center",
  },
});
