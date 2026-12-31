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
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "../components/ui/Button";
import { RADIUS, SPACE, ThemeColors, TYPE } from "../constants/theme";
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

const TOAST_ICONS: Record<DialogTone, keyof typeof Ionicons.glyphMap> = {
  info: "information-circle-outline",
  success: "checkmark-circle-outline",
  warning: "alert-circle-outline",
  error: "close-circle-outline",
  vip: "star",
  reward: "gift-outline",
  notification: "notifications-outline",
};

function getToneColor(tone: DialogTone, colors: ThemeColors) {
  switch (tone) {
    case "success":
      return colors.success;
    case "warning":
      return colors.warning;
    case "error":
      return colors.danger;
    case "vip":
      return colors.vip;
    default:
      return colors.textSecondary;
  }
}

export function DialogProvider({ children }: React.PropsWithChildren) {
  const { colors } = useTheme();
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
  const resolvedActions: DialogAction[] =
    dialog?.actions && dialog.actions.length > 0
      ? dialog.actions
      : [{ text: "OK", style: "default" }];
  const stackButtons =
    resolvedActions.length > 2 ||
    resolvedActions.some((action) => action.text.length > 14);
  const toastTone: DialogTone = toast?.tone ?? "success";

  return (
    <DialogContext.Provider value={value}>
      {children}

      {/* Dialog */}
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
            styles.backdrop,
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
              accessibilityViewIsModal
              style={[
                styles.card,
                { backgroundColor: colors.surface, transform: [{ scale: scaleAnim }] },
              ]}
            >
              {dialog.icon || tone === "vip" ? (
                <Ionicons
                  name={dialog.icon ?? TOAST_ICONS[tone]}
                  size={24}
                  color={getToneColor(tone, colors)}
                  style={styles.icon}
                />
              ) : null}
              <Text accessibilityRole="header" style={[TYPE.headline, { color: colors.text }]}>
                {dialog.title}
              </Text>
              {dialog.message ? (
                <Text style={[TYPE.body, styles.message, { color: colors.textSecondary }]}>
                  {dialog.message}
                </Text>
              ) : null}

              <View style={[styles.actions, stackButtons ? styles.actionsCol : styles.actionsRow]}>
                {resolvedActions.map((action, idx) => (
                  <Button
                    key={`${action.text}-${idx}`}
                    label={action.text}
                    variant={
                      action.style === "cancel"
                        ? "secondary"
                        : action.style === "destructive"
                          ? "danger"
                          : "primary"
                    }
                    onPress={() => {
                      dismissDialog();
                      if (action.onPress) {
                        setTimeout(() => {
                          void action.onPress?.();
                        }, 80);
                      }
                    }}
                    style={stackButtons ? undefined : styles.actionFill}
                  />
                ))}
              </View>
            </Animated.View>
          ) : null}
        </Animated.View>
      </Modal>

      {/* Non-blocking toast */}
      {toast ? (
        <Animated.View
          pointerEvents="box-none"
          style={[
            styles.toastHost,
            {
              top: Math.max(insets.top, Platform.OS === "android" ? 20 : 12) + 8,
              opacity: toastFade,
              transform: [{ translateY: toastAnim }],
            },
          ]}
        >
          <Pressable
            onPress={hideToast}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={[styles.toast, { backgroundColor: colors.surface }]}
          >
            <Ionicons
              name={toast.icon ?? TOAST_ICONS[toastTone]}
              size={22}
              color={getToneColor(toastTone, colors)}
            />
            <View style={styles.toastText}>
              <Text style={[TYPE.bodyStrong, { color: colors.text }]} numberOfLines={1}>
                {toast.title}
              </Text>
              {toast.subtitle ? (
                <Text style={[TYPE.footnote, { color: colors.textSecondary }]} numberOfLines={2}>
                  {toast.subtitle}
                </Text>
              ) : null}
            </View>
          </Pressable>
        </Animated.View>
      ) : null}
    </DialogContext.Provider>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: SPACE.xxl,
  },
  card: { width: "100%", maxWidth: 360, borderRadius: RADIUS.lg, padding: SPACE.xl },
  icon: { marginBottom: SPACE.sm },
  message: { marginTop: SPACE.sm },
  actions: { gap: SPACE.sm, marginTop: SPACE.xl },
  actionsRow: { flexDirection: "row" },
  actionsCol: { flexDirection: "column-reverse" },
  actionFill: { flex: 1 },
  toastHost: {
    position: "absolute",
    left: SPACE.lg,
    right: SPACE.lg,
    alignItems: "center",
    zIndex: 9999,
  },
  toast: {
    width: "100%",
    maxWidth: 400,
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE.md,
    padding: SPACE.lg,
    borderRadius: RADIUS.md,
    // A toast floats over content, so it keeps one soft shadow.
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 4,
  },
  toastText: { flex: 1, gap: 2 },
});
