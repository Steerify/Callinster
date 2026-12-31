import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { ActivityIndicator, Pressable, StyleProp, StyleSheet, Text, ViewStyle } from "react-native";
import { HIT, RADIUS, SPACE, TYPE } from "../../constants/theme";
import { useTheme } from "../../contexts/ThemeContext";

export type IconName = keyof typeof Ionicons.glyphMap;

interface ButtonProps {
  label: string;
  onPress?: () => void;
  /** Use one primary button per screen. */
  variant?: "primary" | "secondary" | "plain" | "danger";
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  /** Sizes to its label instead of filling the row. */
  compact?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

export function Button({
  label,
  onPress,
  variant = "primary",
  icon,
  loading = false,
  disabled = false,
  compact = false,
  accessibilityLabel,
  style,
}: ButtonProps) {
  const { colors } = useTheme();
  const inactive = disabled || loading;
  const color =
    variant === "primary"
      ? colors.onPrimary
      : variant === "danger"
        ? colors.danger
        : variant === "plain"
          ? colors.primary
          : colors.text;
  const backgroundColor =
    variant === "primary" ? colors.primary : variant === "plain" ? "transparent" : colors.fill;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        compact && styles.compact,
        { backgroundColor, opacity: inactive ? 0.5 : pressed ? 0.75 : 1 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={color} />
      ) : icon ? (
        <Ionicons name={icon} size={18} color={color} />
      ) : null}
      <Text style={[styles.label, { color }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

interface IconButtonProps {
  icon: IconName;
  onPress: () => void;
  accessibilityLabel: string;
  color?: string;
  size?: number;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function IconButton({
  icon,
  onPress,
  accessibilityLabel,
  color,
  size = 22,
  disabled = false,
  style,
}: IconButtonProps) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.iconButton,
        { opacity: disabled ? 0.35 : pressed ? 0.5 : 1 },
        style,
      ]}
    >
      <Ionicons name={icon} size={size} color={color ?? colors.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: HIT,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: SPACE.sm,
    paddingHorizontal: SPACE.lg,
    borderRadius: RADIUS.md,
  },
  compact: { alignSelf: "center", paddingHorizontal: SPACE.xl },
  label: { ...TYPE.bodyStrong, flexShrink: 1 },
  iconButton: {
    width: HIT,
    height: HIT,
    alignItems: "center",
    justifyContent: "center",
  },
});
