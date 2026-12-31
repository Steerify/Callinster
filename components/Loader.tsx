import React, { useEffect, useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useTheme } from "../contexts/ThemeContext";

const SPLASH_ICON = require("../assets/images/splash-icon.png");

const DEFAULT_BOOT_MESSAGES = [
  "Starting Callinster…",
  "Restoring your session…",
  "Preparing your daily circle…",
];

type LoaderProps = {
  size?: "small" | "large" | number;
  colors?: string[];
  intervalSpeed?: number;
  style?: object;
  /** Shows the branded full-screen opening experience with progress feedback. */
  showBranding?: boolean;
  /** Optional custom status text (overrides rotating boot messages). */
  message?: string;
  /** Optional list of status messages to cycle through while loading. */
  messages?: string[];
};

export default function Loader({
  size = 52,
  colors,
  style = {},
  showBranding = false,
  message,
  messages = DEFAULT_BOOT_MESSAGES,
}: LoaderProps) {
  const { colors: theme } = useTheme();
  const numericSize = size === "small" ? 28 : size === "large" ? 52 : size;
  const primary = colors?.[0] || theme.primary || "#5B76FF";
  const secondary = colors?.[1] || theme.secondary || "#7C3AED";
  const progress = useSharedValue(0);
  const [msgIndex, setMsgIndex] = useState(0);
  const [takingLong, setTakingLong] = useState(false);

  useEffect(() => {
    progress.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1100, easing: Easing.out(Easing.cubic) }),
        withTiming(0, { duration: 1100, easing: Easing.in(Easing.cubic) })
      ),
      -1,
      false
    );
  }, [progress]);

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

  const outerStyle = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(progress.value, [0, 1], [0.82, 1.24]) }],
    opacity: interpolate(progress.value, [0, 0.5, 1], [0.42, 0.8, 0.22]),
  }));

  const coreStyle = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(progress.value, [0, 1], [0.94, 1.05]) }],
  }));

  const dot1Style = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.35, 0.7, 1], [0.35, 1, 0.5, 0.35]),
  }));
  const dot2Style = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.35, 0.7, 1], [0.65, 0.35, 1, 0.65]),
  }));
  const dot3Style = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.35, 0.7, 1], [1, 0.6, 0.35, 1]),
  }));

  if (showBranding) {
    const ringSize = Math.max(numericSize, 108);
    const activeStatus = message ?? messages[msgIndex];
    return (
      <View
        style={[
          styles.fullScreen,
          { backgroundColor: theme.background },
          style,
        ]}
      >
        <View
          style={{
            width: ringSize,
            height: ringSize,
            alignItems: "center",
            justifyContent: "center",
            marginBottom: 24,
          }}
        >
          <Animated.View
            style={[
              styles.ring,
              {
                width: ringSize,
                height: ringSize,
                borderRadius: ringSize / 2,
                borderColor: secondary,
              },
              outerStyle,
            ]}
          />
          <Animated.View
            style={[
              styles.logoBadge,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
              coreStyle,
            ]}
          >
            <Image
              source={SPLASH_ICON}
              style={styles.logoImage}
              resizeMode="contain"
            />
          </Animated.View>
        </View>

        <Text style={[styles.brandTitle, { color: theme.text }]}>
          Callinster
        </Text>
        <Text style={[styles.statusText, { color: theme.textSecondary }]}>
          {activeStatus}
        </Text>

        <View style={styles.dotsRow}>
          <Animated.View
            style={[styles.dot, { backgroundColor: primary }, dot1Style]}
          />
          <Animated.View
            style={[styles.dot, { backgroundColor: secondary }, dot2Style]}
          />
          <Animated.View
            style={[styles.dot, { backgroundColor: primary }, dot3Style]}
          />
        </View>

        {takingLong ? (
          <Text style={[styles.slowHint, { color: theme.subtext }]}>
            Still working — thanks for your patience while we verify your connection.
          </Text>
        ) : null}
      </View>
    );
  }

  return (
    <View style={[styles.wrap, style]}>
      <View
        style={{
          width: numericSize,
          height: numericSize,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Animated.View
          style={[
            styles.ring,
            {
              width: numericSize,
              height: numericSize,
              borderRadius: numericSize / 2,
              borderColor: secondary,
            },
            outerStyle,
          ]}
        />
        <Animated.View
          style={[
            styles.core,
            {
              width: numericSize * 0.42,
              height: numericSize * 0.42,
              borderRadius: (numericSize * 0.42) / 2,
              backgroundColor: primary,
            },
            coreStyle,
          ]}
        />
      </View>
      {message ? (
        <Text style={[styles.inlineMessage, { color: theme.textSecondary }]}>
          {message}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { justifyContent: "center", alignItems: "center" },
  fullScreen: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 32,
  },
  ring: { position: "absolute", borderWidth: 3 },
  core: {
    shadowColor: "#5B76FF",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.45,
    shadowRadius: 8,
    elevation: 4,
  },
  logoBadge: {
    width: 76,
    height: 76,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#5B76FF",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 16,
    elevation: 6,
  },
  logoImage: {
    width: 48,
    height: 48,
  },
  brandTitle: {
    fontSize: 24,
    fontWeight: "800",
    letterSpacing: 0.3,
    marginBottom: 8,
  },
  statusText: {
    fontSize: 14.5,
    fontWeight: "600",
    textAlign: "center",
    marginBottom: 16,
  },
  dotsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  slowHint: {
    marginTop: 22,
    fontSize: 12.5,
    lineHeight: 18,
    textAlign: "center",
    maxWidth: 260,
  },
  inlineMessage: {
    marginTop: 14,
    fontSize: 13.5,
    fontWeight: "600",
    textAlign: "center",
  },
});
