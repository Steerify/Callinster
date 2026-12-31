import React from "react";
import {
  Pressable,
  StyleProp,
  StyleSheet,
  Switch,
  SwitchProps,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from "react-native";
import { HIT, NUMERIC, RADIUS, SPACE, TYPE } from "../../constants/theme";
import { useTheme } from "../../contexts/ThemeContext";

interface InputProps extends TextInputProps {
  label?: string;
  error?: string;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
}

export function Input({
  label,
  error,
  leading,
  trailing,
  containerStyle,
  style,
  ...props
}: InputProps) {
  const { colors } = useTheme();
  return (
    <View style={containerStyle}>
      {label ? (
        <Text style={[TYPE.label, styles.label, { color: colors.textSecondary }]}>{label}</Text>
      ) : null}
      <View
        style={[
          styles.field,
          { backgroundColor: colors.fill, borderColor: error ? colors.danger : "transparent" },
        ]}
      >
        {leading}
        <TextInput
          accessibilityLabel={label ?? props.placeholder}
          placeholderTextColor={colors.textTertiary}
          {...props}
          style={[styles.input, { color: colors.text }, style]}
        />
        {trailing}
      </View>
      {error ? (
        <Text
          accessibilityRole="alert"
          style={[TYPE.footnote, styles.error, { color: colors.danger }]}
        >
          {error}
        </Text>
      ) : null}
    </View>
  );
}

interface ChipProps {
  label: string;
  selected?: boolean;
  onPress: () => void;
  icon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

/** Selectable option. Selection uses the accent tint so buttons keep the solid fill. */
export function Chip({ label, selected = false, onPress, icon, style }: ChipProps) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      hitSlop={{ top: 4, bottom: 4 }}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? colors.primaryTint : colors.fill,
          opacity: pressed ? 0.7 : 1,
        },
        style,
      ]}
    >
      {icon}
      <Text
        style={[TYPE.label, NUMERIC, { color: selected ? colors.primary : colors.textSecondary }]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityRole="tablist"
      style={[styles.segmented, { backgroundColor: colors.fill }, style]}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(option.value)}
            style={[styles.segment, selected && { backgroundColor: colors.surface }]}
          >
            <Text
              style={[TYPE.label, { color: selected ? colors.text : colors.textSecondary }]}
              numberOfLines={1}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Toggle(props: SwitchProps) {
  const { colors } = useTheme();
  return (
    <Switch
      trackColor={{ false: colors.divider, true: colors.primary }}
      thumbColor="#FFFFFF"
      ios_backgroundColor={colors.divider}
      {...props}
    />
  );
}

const styles = StyleSheet.create({
  label: { marginBottom: SPACE.sm },
  field: {
    minHeight: HIT,
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE.sm,
    paddingLeft: SPACE.md,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
  input: {
    flex: 1,
    fontSize: TYPE.body.fontSize,
    paddingVertical: SPACE.sm,
    paddingRight: SPACE.md,
  },
  error: { marginTop: SPACE.xs },
  chip: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: SPACE.md,
    borderRadius: RADIUS.sm,
  },
  segmented: { flexDirection: "row", padding: 3, borderRadius: RADIUS.md },
  segment: {
    flex: 1,
    minHeight: HIT - 6,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: SPACE.xs,
    borderRadius: RADIUS.md - 3,
  },
});
