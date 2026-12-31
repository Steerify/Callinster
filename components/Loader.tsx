import React, { useEffect, useState } from "react";
import { ActivityIndicator, Image, StyleProp, StyleSheet, Text, View, ViewStyle } from "react-native";
import { SPACE, TYPE } from "../constants/theme";
import { useTheme } from "../contexts/ThemeContext";

const LOGO = require("../assets/images/splash-icon.png");

const DEFAULT_BOOT_MESSAGES = [
  "Starting Callinster…",
  "Signing you in…",
  "Getting today's contacts…",
];

type LoaderProps = {
  size?: "small" | "large";
  style?: StyleProp<ViewStyle>;
  /** Shows the full-screen opening view with the logo and progress messages. */
  showBranding?: boolean;
  /** Fixed status text. Replaces the rotating messages. */
  message?: string;
  /** Status messages to cycle through while loading. */
  messages?: string[];
};

export default function Loader({
  size = "large",
  style,
  showBranding = false,
  message,
  messages = DEFAULT_BOOT_MESSAGES,
}: LoaderProps) {
  const { colors } = useTheme();
  const [msgIndex, setMsgIndex] = useState(0);
  const [takingLong, setTakingLong] = useState(false);

  useEffect(() => {
    if (!showBranding || message || messages.length <= 1) return;
    const cycle = setInterval(() => {
      setMsgIndex((prev) => (prev + 1) % messages.length);
    }, 2200);
    return () => clearInterval(cycle);
  }, [showBranding, message, messages]);

  useEffect(() => {
    if (!showBranding) return;
    const slowTimer = setTimeout(() => setTakingLong(true), 6000);
    return () => clearTimeout(slowTimer);
  }, [showBranding]);

  const status = message ?? (showBranding ? messages[msgIndex] : undefined);

  return (
    <View
      style={[
        styles.wrap,
        showBranding && [styles.fullScreen, { backgroundColor: colors.background }],
        style,
      ]}
    >
      {showBranding ? (
        <Image source={LOGO} style={styles.logo} resizeMode="contain" accessibilityLabel="Callinster" />
      ) : null}
      <ActivityIndicator size={showBranding ? "small" : size} color={colors.textSecondary} />
      {status ? (
        <Text
          accessibilityLiveRegion="polite"
          style={[TYPE.body, styles.message, { color: colors.textSecondary }]}
        >
          {status}
        </Text>
      ) : null}
      {takingLong ? (
        <Text style={[TYPE.footnote, styles.message, { color: colors.textTertiary }]}>
          This is taking longer than usual. Check your internet connection.
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", justifyContent: "center", gap: SPACE.md },
  fullScreen: { flex: 1, paddingHorizontal: SPACE.xxxl },
  logo: { width: 72, height: 72, marginBottom: SPACE.lg },
  message: { textAlign: "center", maxWidth: 280 },
});
