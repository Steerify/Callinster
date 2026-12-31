// Design tokens. Screens and components read colors from useTheme() and layout
// values from here; avoid hardcoding colors or spacing in individual screens.
import { Platform, StyleSheet, TextStyle } from "react-native";

export const LIGHT_COLORS = {
  // Surfaces
  background: "#F7F7F8",
  surface: "#FFFFFF",
  /** Inputs, pressed rows, icon and avatar backgrounds. */
  fill: "#EFEFF1",
  overlay: "rgba(13,13,15,0.45)",

  // Text
  text: "#17171A",
  textSecondary: "#5C5C66",
  textTertiary: "#73737D",

  // Lines
  divider: "#E4E4E8",

  // The one accent: primary action and active states only
  primary: "#2F5BB7",
  onPrimary: "#FFFFFF",
  primaryTint: "rgba(47,91,183,0.10)",

  // Status, used for small text, icons and dots
  danger: "#C0362C",
  success: "#2E7D4F",
  warning: "#96650A",
  /** Marks VIP contacts and the Pro plan. */
  vip: "#96650A",
};

export type ThemeColors = typeof LIGHT_COLORS;

export const DARK_COLORS: ThemeColors = {
  background: "#0D0D0F",
  surface: "#161618",
  fill: "#1F1F23",
  overlay: "rgba(0,0,0,0.65)",

  text: "#F2F2F4",
  textSecondary: "#A3A3AD",
  textTertiary: "#85858F",

  divider: "#2A2A2F",

  primary: "#8AA9EE",
  onPrimary: "#0D0D0F",
  primaryTint: "rgba(138,169,238,0.14)",

  danger: "#F0857C",
  success: "#6FBF8E",
  warning: "#DDAE55",
  vip: "#DDAE55",
};

/** Colors for content placed on the Callinster artwork, which is dark in both themes. */
export const ON_ART = {
  text: "#FFFFFF",
  textSecondary: "rgba(255,255,255,0.82)",
  scrim: "rgba(10,12,32,0.38)",
  fill: "rgba(255,255,255,0.16)",
  button: "#FFFFFF",
  buttonText: "#17171A",
};

/** Swipe action backgrounds. White labels sit on these in both themes. */
export const SWIPE = {
  skip: "#5C5C66",
  save: "#2F5BB7",
  remove: "#B3322A",
  text: "#FFFFFF",
};

export const ARTWORK = {
  hero: require("../assets/images/banners/banner-hero.png") as number,
  seasonal: require("../assets/images/banners/banner-seasonal.png") as number,
  motivation: require("../assets/images/banners/banner-motivation.png") as number,
  pro: require("../assets/images/banners/banner-elite.png") as number,
};

export const SPACE = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32 };

export const RADIUS = { sm: 8, md: 12, lg: 16, full: 999 };

/** Minimum touch target: 48dp on Android, 44pt on iOS. */
export const HIT = Platform.OS === "android" ? 48 : 44;

export const HAIRLINE = StyleSheet.hairlineWidth;

type TypeToken = Pick<TextStyle, "fontSize" | "lineHeight" | "fontWeight" | "letterSpacing">;

/** Uses the platform font (SF Pro / Roboto). */
export const TYPE = {
  display: { fontSize: 28, lineHeight: 34, fontWeight: "600", letterSpacing: -0.4 },
  title: { fontSize: 20, lineHeight: 26, fontWeight: "600", letterSpacing: -0.2 },
  headline: { fontSize: 17, lineHeight: 22, fontWeight: "600" },
  body: { fontSize: 15, lineHeight: 21, fontWeight: "400" },
  bodyStrong: { fontSize: 15, lineHeight: 21, fontWeight: "500" },
  label: { fontSize: 13, lineHeight: 18, fontWeight: "500" },
  footnote: { fontSize: 13, lineHeight: 18, fontWeight: "400" },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: "400" },
} satisfies Record<string, TypeToken>;

/** Keeps digits aligned in counts, prices, times and phone numbers. */
export const NUMERIC: TextStyle = { fontVariant: ["tabular-nums"] };
