import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from "react-native";
import { HAIRLINE, HIT, NUMERIC, RADIUS, SPACE, TYPE } from "../../constants/theme";
import { useTheme } from "../../contexts/ThemeContext";
import { IconName } from "./Button";

/** One grouped surface. Rows inside are split by hairlines, not by their own cards. */
export function Surface({
  children,
  style,
}: React.PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  const { colors } = useTheme();
  return (
    <View style={[styles.surface, { backgroundColor: colors.surface }, style]}>{children}</View>
  );
}

/** Titled group of rows. Set `plain` when the children bring their own surface. */
export function Section({
  title,
  footer,
  action,
  plain = false,
  children,
  style,
}: React.PropsWithChildren<{
  title?: string;
  footer?: string;
  action?: React.ReactNode;
  plain?: boolean;
  style?: StyleProp<ViewStyle>;
}>) {
  const { colors } = useTheme();
  return (
    <View style={[styles.section, style]}>
      {title || action ? (
        <View style={styles.sectionHeader}>
          <Text
            accessibilityRole="header"
            style={[styles.sectionTitle, { color: colors.textSecondary }]}
          >
            {title}
          </Text>
          {action}
        </View>
      ) : null}
      {plain ? children : <Surface>{children}</Surface>}
      {footer ? (
        <Text style={[styles.sectionFooter, { color: colors.textTertiary }]}>{footer}</Text>
      ) : null}
    </View>
  );
}

interface ListRowProps {
  title: string;
  subtitle?: string;
  icon?: IconName;
  iconColor?: string;
  /** Replaces the icon, e.g. with an avatar. */
  leading?: React.ReactNode;
  /** Short value shown on the right. */
  value?: string;
  /** Replaces the value and chevron, e.g. with a switch. */
  trailing?: React.ReactNode;
  onPress?: () => void;
  chevron?: boolean;
  destructive?: boolean;
  /** Removes the hairline under the final row of a group. */
  last?: boolean;
  subtitleLines?: number;
  accessibilityLabel?: string;
}

export function ListRow({
  title,
  subtitle,
  icon,
  iconColor,
  leading,
  value,
  trailing,
  onPress,
  chevron = Boolean(onPress),
  destructive = false,
  last = false,
  subtitleLines = 2,
  accessibilityLabel,
}: ListRowProps) {
  const { colors } = useTheme();
  const content = (
    <>
      {leading ??
        (icon ? (
          <Ionicons
            name={icon}
            size={22}
            color={iconColor ?? (destructive ? colors.danger : colors.textSecondary)}
            style={styles.rowIcon}
          />
        ) : null)}
      <View
        style={[
          styles.rowBody,
          !last && { borderBottomWidth: HAIRLINE, borderBottomColor: colors.divider },
        ]}
      >
        <View style={styles.rowText}>
          <Text
            style={[TYPE.body, { color: destructive ? colors.danger : colors.text }]}
            numberOfLines={1}
          >
            {title}
          </Text>
          {subtitle ? (
            <Text
              style={[TYPE.footnote, NUMERIC, { color: colors.textSecondary }]}
              numberOfLines={subtitleLines}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>
        {trailing ?? (
          <>
            {value ? (
              <Text style={[TYPE.body, NUMERIC, { color: colors.textSecondary }]}>{value}</Text>
            ) : null}
            {chevron ? (
              <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
            ) : null}
          </>
        )}
      </View>
    </>
  );

  if (!onPress) return <View style={styles.row}>{content}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.fill }]}
    >
      {content}
    </Pressable>
  );
}

export function EmptyState({
  icon,
  title,
  message,
  children,
}: React.PropsWithChildren<{ icon: IconName; title: string; message?: string }>) {
  const { colors } = useTheme();
  return (
    <View style={styles.empty}>
      <Ionicons name={icon} size={32} color={colors.textTertiary} />
      <Text style={[TYPE.headline, styles.emptyTitle, { color: colors.text }]}>{title}</Text>
      {message ? (
        <Text style={[TYPE.body, styles.emptyMessage, { color: colors.textSecondary }]}>
          {message}
        </Text>
      ) : null}
      {children ? <View style={styles.emptyAction}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  surface: { borderRadius: RADIUS.md, overflow: "hidden" },
  section: { marginBottom: SPACE.xxl },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: SPACE.xs,
    marginBottom: SPACE.sm,
  },
  sectionTitle: { ...TYPE.label, flexShrink: 1 },
  sectionFooter: { ...TYPE.footnote, marginTop: SPACE.sm, paddingHorizontal: SPACE.xs },
  row: { flexDirection: "row", alignItems: "center", paddingLeft: SPACE.lg },
  rowIcon: { width: 22, marginRight: SPACE.md },
  rowBody: {
    flex: 1,
    minHeight: HIT + 4,
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE.sm,
    paddingVertical: SPACE.md,
    paddingRight: SPACE.lg,
  },
  rowText: { flex: 1, gap: 2 },
  empty: { alignItems: "center", paddingVertical: SPACE.xxxl, paddingHorizontal: SPACE.xxl },
  emptyTitle: { marginTop: SPACE.md, textAlign: "center" },
  emptyMessage: { marginTop: SPACE.xs, textAlign: "center", maxWidth: 320 },
  emptyAction: { marginTop: SPACE.xl },
});
