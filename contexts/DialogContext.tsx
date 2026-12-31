import { Ionicons } from "@expo/vector-icons";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Animated,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "./ThemeContext";

export type DialogTone =
  | "info"
  | "success"
  | "warning"
  | "error"
  | "vip"
  | "reward"
  | "notification";

export type DialogAction = {
  text: string;
  style?: "default" | "cancel" | "destructive" | "vip";
  onPress?: () => void | Promise<void>;
};

export type DialogOptions = {
  title: string;
  message?: string;
  tone?: DialogTone;
  icon?: keyof typeof Ionicons.glyphMap;
  actions?: DialogAction[];
  dismissible?: boolean;
};

export type ToastOptions = {
  title: string;
  subtitle?: string;
  tone?: DialogTone;
  icon?: keyof typeof Ionicons.glyphMap;
  durationMs?: number;
};

type DialogContextValue = {
  showDialog: (options: DialogOptions) => void;
  showConfirm: (options: {
    title: string;
    message?: string;
    tone?: DialogTone;
    icon?: keyof typeof Ionicons.glyphMap;
    confirmText?: string;
    cancelText?: string;
    destructive?: boolean;
    onConfirm: () => void | Promise<void>;
    onCancel?: () => void;
  }) => void;
  showToast: (options: ToastOptions) => void;
  dismissDialog: () => void;
};

const DialogContext = createContext<DialogContextValue>({
  showDialog: () => {},
  showConfirm: () => {},
  showToast: () => {},
  dismissDialog: () => {},
});

export function useDialog() {
  return useContext(DialogContext);
}

const DEFAULT_ICONS: Record<DialogTone, keyof typeof Ionicons.glyphMap> = {
  info: "information-circle",
  success: "checkmark-circle",
  warning: "alert-circle",
  error: "close-circle",
  vip: "star",
  reward: "sparkles",
  notification: "notifications",
};

function getTonePalette(tone: DialogTone, isDark: boolean) {
  switch (tone) {
    case "success":
      return {
        accent: isDark ? "#34D399" : "#059669",
        halo: isDark ? "rgba(52,211,153,0.16)" : "rgba(16,185,129,0.12)",
        ring: isDark ? "rgba(52,211,153,0.32)" : "rgba(16,185,129,0.24)",
      };
    case "warning":
      return {
        accent: isDark ? "#FBBF24" : "#D97706",
        halo: isDark ? "rgba(251,191,36,0.16)" : "rgba(245,158,11,0.12)",
        ring: isDark ? "rgba(251,191,36,0.32)" : "rgba(245,158,11,0.24)",
      };
    case "error":
      return {
        accent: isDark ? "#F87171" : "#DC2626",
        halo: isDark ? "rgba(248,113,113,0.16)" : "rgba(239,68,68,0.12)",
        ring: isDark ? "rgba(248,113,113,0.32)" : "rgba(239,68,68,0.24)",
      };
    case "vip":
      return {
        accent: isDark ? "#FBBF24" : "#B45309",
        halo: isDark ? "rgba(251,191,36,0.18)" : "rgba(245,158,11,0.14)",
        ring: isDark ? "rgba(251,191,36,0.45)" : "rgba(217,119,6,0.32)",
      };
    case "reward":
      return {
        accent: isDark ? "#A78BFA" : "#7C3AED",
        halo: isDark ? "rgba(167,139,250,0.18)" : "rgba(124,58,237,0.12)",
        ring: isDark ? "rgba(167,139,250,0.36)" : "rgba(124,58,237,0.28)",
      };
    case "notification":
      return {
        accent: isDark ? "#60A5FA" : "#1940BD",
        halo: isDark ? "rgba(96,165,250,0.18)" : "rgba(25,64,189,0.11)",
        ring: isDark ? "rgba(96,165,250,0.35)" : "rgba(25,64,189,0.24)",
      };
    default:
      return {
        accent: isDark ? "#5B76FF" : "#091556",
        halo: isDark ? "rgba(91,118,255,0.18)" : "rgba(9,21,86,0.10)",
        ring: isDark ? "rgba(91,118,255,0.34)" : "rgba(9,21,86,0.20)",
      };
  }
}

export function DialogProvider({ children }: React.PropsWithChildren) {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const [dialog, setDialog] = useState<DialogOptions | null>(null);
  const [toast, setToast] = useState<ToastOptions | null>(null);

  const scaleAnim = useRef(new Animated.Value(0.9)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const toastAnim = useRef(new Animated.Value(-90)).current;
  const toastFade = useRef(new Animated.Value(0)).current;
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const dismissDialog = useCallback(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, { toValue: 0, duration: 140, useNativeDriver: true }),
      Animated.timing(scaleAnim, { toValue: 0.92, duration: 140, useNativeDriver: true }),
    ]).start(() => setDialog(null));
  }, [fadeAnim, scaleAnim]);

  const showDialog = useCallback(
    (options: DialogOptions) => {
      setDialog(options);
      scaleAnim.setValue(0.9);
      fadeAnim.setValue(0);
      requestAnimationFrame(() => {
        Animated.parallel([
          Animated.timing(fadeAnim, { toValue: 1, duration: 180, useNativeDriver: true }),
          Animated.spring(scaleAnim, {
            toValue: 1,
            damping: 20,
            stiffness: 290,
            mass: 0.85,
            useNativeDriver: true,
          }),
        ]).start();
      });
    },
    [fadeAnim, scaleAnim]
  );

  const showConfirm = useCallback<DialogContextValue["showConfirm"]>(
    ({
      title,
      message,
      tone,
      icon,
      confirmText = "Confirm",
      cancelText = "Cancel",
      destructive = false,
      onConfirm,
      onCancel,
    }) => {
      showDialog({
        title,
        message,
        tone: tone ?? (destructive ? "error" : "info"),
        icon,
        actions: [
          { text: cancelText, style: "cancel", onPress: onCancel },
          {
            text: confirmText,
            style: destructive ? "destructive" : "default",
            onPress: onConfirm,
          },
        ],
      });
    },
    [showDialog]
  );

  const hideToast = useCallback(() => {
    if (toastTimer.current) {
      clearTimeout(toastTimer.current);
      toastTimer.current = null;
    }
    Animated.parallel([
      Animated.timing(toastFade, { toValue: 0, duration: 180, useNativeDriver: true }),
      Animated.timing(toastAnim, { toValue: -90, duration: 180, useNativeDriver: true }),
    ]).start(() => setToast(null));
  }, [toastAnim, toastFade]);

  const showToast = useCallback(
    (options: ToastOptions) => {
      if (toastTimer.current) {
        clearTimeout(toastTimer.current);
        toastTimer.current = null;
      }
      setToast(options);
      toastAnim.setValue(-90);
      toastFade.setValue(0);
      requestAnimationFrame(() => {
        Animated.parallel([
          Animated.spring(toastAnim, {
            toValue: 0,
            damping: 20,
            stiffness: 260,
            useNativeDriver: true,
          }),
          Animated.timing(toastFade, { toValue: 1, duration: 180, useNativeDriver: true }),
        ]).start();
      });
      toastTimer.current = setTimeout(() => {
        hideToast();
      }, options.durationMs ?? 2900);
    },
    [hideToast, toastAnim, toastFade]
  );

  useEffect(() => {
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  const value = useMemo(
    () => ({ showDialog, showConfirm, showToast, dismissDialog }),
    [dismissDialog, showConfirm, showDialog, showToast]
  );

  const tone: DialogTone = dialog?.tone ?? "info";
  const palette = getTonePalette(tone, isDark);
  const resolvedActions: DialogAction[] =
    dialog?.actions && dialog.actions.length > 0
      ? dialog.actions
      : [{ text: "Got it", style: "default" }];
  const stackButtons =
    resolvedActions.length > 2 ||
    resolvedActions.some((action) => action.text.length > 14);
  const toastTone: DialogTone = toast?.tone ?? "success";
  const toastPalette = getTonePalette(toastTone, isDark);

  return (
    <DialogContext.Provider value={value}>
      {children}

      {/* Sleek Themed Modal Dialog */}
      <Modal
        visible={Boolean(dialog)}
        transparent
        animationType="none"
        statusBarTranslucent
        onRequestClose={() => {
          if (dialog?.dismissible !== false) dismissDialog();
        }}
      >
        <Animated.View
          style={[
            dStyles.backdrop,
            { backgroundColor: colors.overlay, opacity: fadeAnim },
          ]}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => {
              if (dialog?.dismissible !== false) dismissDialog();
            }}
          />
          {dialog ? (
            <Animated.View
              style={[
                dStyles.card,
                {
                  backgroundColor: colors.surface,
                  borderColor: tone === "vip" ? palette.ring : colors.border,
                  borderWidth: tone === "vip" ? 1.5 : 1,
                  shadowColor: isDark ? "#000" : "#091556",
                  transform: [{ scale: scaleAnim }],
                },
              ]}
            >
              <View style={[dStyles.accentBar, { backgroundColor: palette.accent }]} />

              <View
                style={[
                  dStyles.iconHalo,
                  { backgroundColor: palette.halo, borderColor: palette.ring },
                ]}
              >
                <Ionicons
                  name={dialog.icon ?? DEFAULT_ICONS[tone]}
                  size={26}
                  color={palette.accent}
                />
              </View>

              <Text style={[dStyles.title, { color: colors.text }]}>{dialog.title}</Text>
              {dialog.message ? (
                <Text style={[dStyles.message, { color: colors.textSecondary }]}>
                  {dialog.message}
                </Text>
              ) : null}

              <View
                style={[
                  dStyles.actionsWrap,
                  stackButtons ? dStyles.actionsCol : dStyles.actionsRow,
                ]}
              >
                {resolvedActions.map((action, idx) => {
                  const isCancel = action.style === "cancel";
                  const isDestructive = action.style === "destructive";
                  const isVipBtn = action.style === "vip";
                  const bg = isCancel
                    ? isDark
                      ? "rgba(255,255,255,0.06)"
                      : "#F1F5F9"
                    : isDestructive
                      ? "#DC2626"
                      : isVipBtn
                        ? "#D97706"
                        : tone === "reward"
                          ? "#7C3AED"
                          : tone === "success"
                            ? "#059669"
                            : colors.primary;
                  const textColor = isCancel ? colors.textSecondary : "#FFFFFF";
                  return (
                    <TouchableOpacity
                      key={`${action.text}-${idx}`}
                      activeOpacity={0.85}
                      style={[
                        dStyles.actionBtn,
                        !stackButtons && { flex: 1 },
                        {
                          backgroundColor: bg,
                          borderColor: isCancel ? colors.border : "transparent",
                          borderWidth: isCancel ? 1 : 0,
                        },
                      ]}
                      onPress={() => {
                        dismissDialog();
                        if (action.onPress) {
                          setTimeout(() => {
                            void action.onPress?.();
                          }, 80);
                        }
                      }}
                    >
                      <Text style={[dStyles.actionText, { color: textColor }]}>
                        {action.text}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </Animated.View>
          ) : null}
        </Animated.View>
      </Modal>

      {/* Non-blocking Floating Toast */}
      {toast ? (
        <Animated.View
          pointerEvents="box-none"
          style={[
            dStyles.toastHost,
            {
              top: Math.max(insets.top, Platform.OS === "android" ? 20 : 12) + 8,
              opacity: toastFade,
              transform: [{ translateY: toastAnim }],
            },
          ]}
        >
          <TouchableOpacity
            activeOpacity={0.9}
            onPress={hideToast}
            style={[
              dStyles.toastCard,
              {
                backgroundColor: colors.surface,
                borderColor: toastPalette.ring,
                shadowColor: isDark ? "#000" : "#091556",
              },
            ]}
          >
            <View style={[dStyles.toastIcon, { backgroundColor: toastPalette.halo }]}>
              <Ionicons
                name={toast.icon ?? DEFAULT_ICONS[toastTone]}
                size={18}
                color={toastPalette.accent}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[dStyles.toastTitle, { color: colors.text }]} numberOfLines={1}>
                {toast.title}
              </Text>
              {toast.subtitle ? (
                <Text
                  style={[dStyles.toastSubtitle, { color: colors.subtext }]}
                  numberOfLines={2}
                >
                  {toast.subtitle}
                </Text>
              ) : null}
            </View>
          </TouchableOpacity>
        </Animated.View>
      ) : null}
    </DialogContext.Provider>
  );
}

const dStyles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
  },
  card: {
    width: "100%",
    maxWidth: 360,
    borderRadius: 24,
    paddingHorizontal: 22,
    paddingTop: 26,
    paddingBottom: 20,
    alignItems: "center",
    overflow: "hidden",
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.24,
    shadowRadius: 28,
    elevation: 16,
  },
  accentBar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 4,
  },
  iconHalo: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  title: {
    fontSize: 18.5,
    fontWeight: "800",
    textAlign: "center",
    letterSpacing: -0.3,
    marginBottom: 6,
  },
  message: {
    fontSize: 14,
    lineHeight: 20.5,
    textAlign: "center",
    marginBottom: 20,
    paddingHorizontal: 4,
  },
  actionsWrap: {
    width: "100%",
    gap: 10,
  },
  actionsRow: {
    flexDirection: "row",
  },
  actionsCol: {
    flexDirection: "column",
  },
  actionBtn: {
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  actionText: {
    fontSize: 14.5,
    fontWeight: "700",
  },
  toastHost: {
    position: "absolute",
    left: 16,
    right: 16,
    alignItems: "center",
    zIndex: 9999,
  },
  toastCard: {
    width: "100%",
    maxWidth: 400,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
    borderWidth: 1.2,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 18,
    elevation: 10,
  },
  toastIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  toastTitle: {
    fontSize: 13.5,
    fontWeight: "800",
  },
  toastSubtitle: {
    fontSize: 12,
    marginTop: 1,
    lineHeight: 16,
  },
});
