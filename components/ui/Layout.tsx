import React from "react";
import {
  ImageBackground,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { NUMERIC, ON_ART, RADIUS, SPACE, TYPE } from "../../constants/theme";
import { useTheme } from "../../contexts/ThemeContext";
import { IconButton } from "./Button";

/** Screen title row. Place it inside a container that handles the top inset. */
export function Header({
  title,
  subtitle,
  leading,
  trailing,
}: {
  title: string;
  subtitle?: string;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.header, leading ? { paddingLeft: SPACE.xs } : null]}>
      {leading}
      <View style={styles.headerText}>
        <Text
          accessibilityRole="header"
          style={[TYPE.title, { color: colors.text }]}
          numberOfLines={1}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text
            style={[TYPE.footnote, NUMERIC, { color: colors.textSecondary }]}
            numberOfLines={1}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
      {trailing}
    </View>
  );
}

/** Initial on a neutral circle, so names carry the list instead of random colors. */
export function Avatar({ name, size = 40 }: { name?: string; size?: number }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: colors.fill,
      }}
    >
      <Text style={{ color: colors.textSecondary, fontSize: size * 0.4, fontWeight: "500" }}>
        {(name?.trim() || "?").charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}

/** Callinster artwork with a scrim. Text on top should use the ON_ART colors. */
export function Artwork({
  source,
  style,
  children,
}: React.PropsWithChildren<{ source: number; style?: StyleProp<ViewStyle> }>) {
  return (
    <ImageBackground source={source} resizeMode="cover" style={[styles.artwork, style]}>
      <View pointerEvents="none" style={styles.scrim} />
      {children}
    </ImageBackground>
  );
}

interface SheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  /** Replaces the title row. */
  header?: React.ReactNode;
  /** Stays visible under the scrolling content; holds the primary action. */
  footer?: React.ReactNode;
}

/** Bottom sheet used for every modal task: safe-area aware, scrolls, avoids the keyboard. */
export function Sheet({
  visible,
  onClose,
  title,
  subtitle,
  header,
  footer,
  children,
}: React.PropsWithChildren<SheetProps>) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={[styles.backdrop, { backgroundColor: colors.overlay }]}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close"
        />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.background,
              paddingBottom: Math.max(insets.bottom, SPACE.lg),
            },
          ]}
        >
          {header ?? (
            <View style={styles.sheetHeader}>
              <View style={styles.headerText}>
                <Text accessibilityRole="header" style={[TYPE.headline, { color: colors.text }]}>
                  {title}
                </Text>
                {subtitle ? (
                  <Text style={[TYPE.footnote, NUMERIC, { color: colors.textSecondary }]}>
                    {subtitle}
                  </Text>
                ) : null}
              </View>
              <IconButton icon="close" onPress={onClose} accessibilityLabel="Close" />
            </View>
          )}
          <ScrollView
            style={styles.sheetScroll}
            contentContainerStyle={styles.sheetContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>
          {footer ? <View style={styles.sheetFooter}>{footer}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 56,
    paddingLeft: SPACE.lg,
    paddingRight: SPACE.xs,
  },
  headerText: { flex: 1, gap: 2 },
  artwork: { overflow: "hidden", borderRadius: RADIUS.lg },
  scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: ON_ART.scrim },
  backdrop: { flex: 1, justifyContent: "flex-end" },
  sheet: {
    maxHeight: "90%",
    borderTopLeftRadius: RADIUS.lg,
    borderTopRightRadius: RADIUS.lg,
    overflow: "hidden",
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: SPACE.lg,
    paddingRight: SPACE.xs,
    paddingTop: SPACE.sm,
    paddingBottom: SPACE.xs,
  },
  sheetScroll: { flexGrow: 0, flexShrink: 1 },
  sheetContent: { paddingHorizontal: SPACE.lg, paddingTop: SPACE.sm, paddingBottom: SPACE.sm },
  sheetFooter: { paddingHorizontal: SPACE.lg, paddingTop: SPACE.md, gap: SPACE.sm },
});
