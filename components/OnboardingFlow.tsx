import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Contacts from "expo-contacts";
import * as Notifications from "expo-notifications";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from "react-native-gesture-handler";
import Animated, {
  Easing,
  Extrapolation,
  FadeIn,
  FadeInDown,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { COLORS } from "../constants/theme";
import { useTheme } from "../contexts/ThemeContext";
import type { UserMood, WeeklyPreferences } from "../types/callinster";
import { isAIEnabled } from "../utils/ai";
import {
  getAIRemindersEnabled,
  getNudgesPerDay,
  getNudgeTimes,
  getReminderPreferences,
  getUserMood,
  MOOD_OPTIONS,
  notifyNotificationSettingsChanged,
  NUDGES_PER_DAY_MAX,
  NUDGES_PER_DAY_MIN,
  setAIRemindersEnabled,
  setNudgesPerDay,
  setReminderPreferences,
  setUserMood,
} from "../utils/notificationEngine";

export type OnboardingFlowProps = {
  visible: boolean;
  userFirstName?: string;
  mode?: "first-run" | "replay";
  onComplete: () => void;
  onClose?: () => void;
};

const TOTAL_STEPS = 6;

const CONNECTION_GOALS = [
  {
    id: "quick-checkins",
    label: "Quick phone check-ins",
    subtitle: "Short, warm calls that keep bonds strong",
    icon: "call" as const,
    color: "#3B82F6",
  },
  {
    id: "reconnect",
    label: "People I miss",
    subtitle: "Gentle nudges for old friends & loved ones",
    icon: "heart" as const,
    color: "#FF5E7E",
  },
  {
    id: "family-vip",
    label: "Family & inner circle",
    subtitle: "Always keep your closest VIPs top of mind",
    icon: "star" as const,
    color: "#F59E0B",
  },
  {
    id: "network",
    label: "Stronger network habits",
    subtitle: "Balance friends, mentors & opportunities",
    icon: "people" as const,
    color: "#10B981",
  },
  {
    id: "short-messages",
    label: "A short message first",
    subtitle: "Low-pressure WhatsApp or Telegram hellos",
    icon: "chatbubble-ellipses" as const,
    color: "#8B5CF6",
  },
];

const REMINDER_TONES = [
  {
    id: "Gentle and low-pressure",
    label: "Gentle",
    icon: "leaf-outline" as const,
    color: "#10B981",
  },
  {
    id: "Upbeat and encouraging",
    label: "Upbeat",
    icon: "sunny-outline" as const,
    color: "#F59E0B",
  },
  {
    id: "Short and practical",
    label: "Direct",
    icon: "flash-outline" as const,
    color: "#5B76FF",
  },
];

const DAY_KEYS: (keyof WeeklyPreferences)[] = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
];

const DAY_SHORT: Record<keyof WeeklyPreferences, string> = {
  monday: "Mon",
  tuesday: "Tue",
  wednesday: "Wed",
  thursday: "Thu",
  friday: "Fri",
  saturday: "Sat",
  sunday: "Sun",
};

const DEFAULT_WEEKLY_PREFS: WeeklyPreferences = {
  monday: { calls: true, messages: true },
  tuesday: { calls: true, messages: true },
  wednesday: { calls: true, messages: true },
  thursday: { calls: true, messages: true },
  friday: { calls: true, messages: true },
  saturday: { calls: true, messages: true },
  sunday: { calls: true, messages: true },
};

const DEMO_CONTACTS = [
  { name: "Amara Okafor", number: "+234 803 555 0142", color: "#7c3aed" },
  { name: "David Mensah", number: "+233 24 555 0198", color: "#0ea5e9" },
  { name: "Sofia Alvarez", number: "+1 (415) 555-0136", color: "#ec4899" },
  { name: "Kwame Boateng", number: "+44 7700 900148", color: "#10b981" },
];

const WHERE_TO_GO_ITEMS = [
  {
    tab: "Home",
    detail: "Today’s 5 people, search & call reminders",
    icon: "home" as const,
    color: "#5B76FF",
  },
  {
    tab: "Favorites",
    detail: "Keep your closest people one tap away",
    icon: "heart" as const,
    color: "#FF5E7E",
  },
  {
    tab: "Menu",
    detail: "Hide prefixes, set call days, birthdays & history",
    icon: "menu" as const,
    color: "#10B981",
  },
  {
    tab: "Profile",
    detail: "Mood, reminder pace, backup & light/dark mode",
    icon: "person" as const,
    color: "#F59E0B",
  },
];

function formatNudgeTimes(count: number): string {
  return getNudgeTimes(count)
    .map(({ hour, minute }) =>
      new Date(2000, 0, 1, hour, minute).toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
      })
    )
    .join("  ·  ");
}

// ─── Animated Hero Orb (Step 1) ──────────────────────────────────────────────

function WelcomeHeroOrb({
  primary,
  secondary,
  gold,
  surface,
}: {
  primary: string;
  secondary: string;
  gold: string;
  surface: string;
}) {
  const pulse1 = useSharedValue(0);
  const pulse2 = useSharedValue(0);
  const floatY = useSharedValue(0);
  const badgeFloat = useSharedValue(0);

  useEffect(() => {
    pulse1.value = withRepeat(
      withTiming(1, { duration: 2600, easing: Easing.out(Easing.cubic) }),
      -1,
      false
    );
    pulse2.value = withRepeat(
      withSequence(
        withTiming(0, { duration: 1100 }),
        withTiming(1, { duration: 2600, easing: Easing.out(Easing.cubic) })
      ),
      -1,
      false
    );
    floatY.value = withRepeat(
      withSequence(
        withTiming(-7, { duration: 2200, easing: Easing.inOut(Easing.sin) }),
        withTiming(7, { duration: 2200, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );
    badgeFloat.value = withRepeat(
      withSequence(
        withTiming(5, { duration: 2000, easing: Easing.inOut(Easing.sin) }),
        withTiming(-5, { duration: 2000, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );
  }, [badgeFloat, floatY, pulse1, pulse2]);

  const ring1Style = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(pulse1.value, [0, 1], [0.82, 1.55]) }],
    opacity: interpolate(pulse1.value, [0, 0.25, 1], [0, 0.42, 0]),
  }));

  const ring2Style = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(pulse2.value, [0, 1], [0.82, 1.48]) }],
    opacity: interpolate(pulse2.value, [0, 0.25, 1], [0, 0.3, 0]),
  }));

  const coreStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: floatY.value }],
  }));

  const orbitLeftStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: badgeFloat.value }],
  }));

  const orbitRightStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -badgeFloat.value }],
  }));

  return (
    <View style={heroStyles.wrap}>
      <Animated.View
        style={[heroStyles.ring, { borderColor: primary }, ring1Style]}
      />
      <Animated.View
        style={[heroStyles.ring, { borderColor: secondary }, ring2Style]}
      />

      {/* Orbiting feature pills */}
      <Animated.View
        style={[
          heroStyles.orbitChip,
          heroStyles.orbitTopLeft,
          { backgroundColor: surface, borderColor: "#25D36655" },
          orbitLeftStyle,
        ]}
      >
        <Ionicons name="logo-whatsapp" size={14} color="#25D366" />
        <Text style={[heroStyles.orbitLabel, { color: "#25D366" }]}>WhatsApp</Text>
      </Animated.View>

      <Animated.View
        style={[
          heroStyles.orbitChip,
          heroStyles.orbitTopRight,
          { backgroundColor: surface, borderColor: `${gold}66` },
          orbitRightStyle,
        ]}
      >
        <Ionicons name="star" size={13} color={gold} />
        <Text style={[heroStyles.orbitLabel, { color: "#D97706" }]}>VIPs</Text>
      </Animated.View>

      <Animated.View
        style={[
          heroStyles.orbitChip,
          heroStyles.orbitBottomLeft,
          { backgroundColor: surface, borderColor: `${COLORS.heart}55` },
          orbitRightStyle,
        ]}
      >
        <Ionicons name="heart" size={13} color={COLORS.heart} />
        <Text style={[heroStyles.orbitLabel, { color: COLORS.heart }]}>Favorites</Text>
      </Animated.View>

      <Animated.View
        style={[
          heroStyles.orbitChip,
          heroStyles.orbitBottomRight,
          { backgroundColor: surface, borderColor: `${primary}66` },
          orbitLeftStyle,
        ]}
      >
        <Ionicons name="alarm" size={13} color={primary} />
        <Text style={[heroStyles.orbitLabel, { color: primary }]}>Reminders</Text>
      </Animated.View>

      <Animated.View
        style={[
          heroStyles.coreOuter,
          { backgroundColor: `${primary}24`, borderColor: `${primary}55` },
          coreStyle,
        ]}
      >
        <View style={[heroStyles.coreInner, { backgroundColor: primary }]}>
          <Ionicons name="call" size={34} color="#FFFFFF" />
        </View>
      </Animated.View>
    </View>
  );
}

// ─── Interactive Gesture Playground Card (Step 2) ────────────────────────────

function InteractiveDemoCard() {
  const { colors } = useTheme();
  const [contactIdx, setContactIdx] = useState(0);
  const [isVip, setIsVip] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [feedback, setFeedback] = useState<string>(
    "Try dragging left, dragging right, or tapping the card"
  );
  const [didInteract, setDidInteract] = useState(false);

  const translateX = useSharedValue(0);
  const demoContact = DEMO_CONTACTS[contactIdx];

  // Subtle initial nudge animation to teach the swipe gesture automatically
  useEffect(() => {
    if (didInteract) return;
    const timer = setTimeout(() => {
      translateX.value = withSequence(
        withTiming(-54, { duration: 480, easing: Easing.out(Easing.cubic) }),
        withTiming(0, { duration: 520, easing: Easing.out(Easing.cubic) }),
        withTiming(54, { duration: 480, easing: Easing.out(Easing.cubic) }),
        withTiming(0, { duration: 520, easing: Easing.out(Easing.cubic) })
      );
    }, 600);
    return () => clearTimeout(timer);
  }, [didInteract, translateX]);

  const handleLeftSwipe = useCallback(() => {
    setDidInteract(true);
    setIsVip((prev) => {
      const next = !prev;
      setFeedback(
        next
          ? `Pinned ${demoContact.name.split(" ")[0]} as VIP!`
          : `Unpinned ${demoContact.name.split(" ")[0]} from VIP`
      );
      return next;
    });
  }, [demoContact.name]);

  const handleRightSwipe = useCallback(() => {
    setDidInteract(true);
    setExpanded(false);
    setIsVip(false);
    setContactIdx((prev) => (prev + 1) % DEMO_CONTACTS.length);
    setFeedback("Swapped for the next fresh contact in your rotation!");
  }, []);

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-8, 8])
        .failOffsetY([-12, 12])
        .onUpdate((e) => {
          "worklet";
          translateX.value = Math.max(-108, Math.min(108, e.translationX));
        })
        .onEnd((e, success) => {
          "worklet";
          if (!success) return;
          if (e.translationX <= -48) {
            scheduleOnRN(handleLeftSwipe);
          } else if (e.translationX >= 48) {
            scheduleOnRN(handleRightSwipe);
          }
        })
        .onFinalize(() => {
          "worklet";
          translateX.value = withSpring(0, {
            damping: 20,
            stiffness: 280,
            mass: 0.8,
          });
        }),
    [handleLeftSwipe, handleRightSwipe, translateX]
  );

  const cardStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const leftBgStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [0, 12], [0, 1], Extrapolation.CLAMP),
  }));

  const rightBgStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [-12, 0], [1, 0], Extrapolation.CLAMP),
  }));

  return (
    <View style={demoStyles.container}>
      <View style={demoStyles.swipeTrack}>
        <View style={demoStyles.actionsBg} pointerEvents="none">
          <Animated.View style={[demoStyles.actionLeft, leftBgStyle]}>
            <Ionicons name="swap-horizontal" size={18} color="#FFFFFF" />
            <Text style={demoStyles.actionText}>Next</Text>
          </Animated.View>
          <Animated.View style={[demoStyles.actionRight, rightBgStyle]}>
            <Ionicons
              name={isVip ? "star-outline" : "star"}
              size={18}
              color="#FFFFFF"
            />
            <Text style={demoStyles.actionText}>
              {isVip ? "Unpin" : "VIP"}
            </Text>
          </Animated.View>
        </View>

        <GestureDetector gesture={pan}>
          <Animated.View style={cardStyle}>
            <TouchableOpacity
              activeOpacity={0.94}
              onPress={() => {
                setDidInteract(true);
                setExpanded((p) => {
                  const next = !p;
                  setFeedback(
                    next
                      ? "Expanded! Call, WhatsApp, or schedule in 1 tap."
                      : "Card collapsed — try swiping left or right too!"
                  );
                  return next;
                });
              }}
              style={[
                demoStyles.card,
                {
                  backgroundColor: colors.surface,
                  borderColor: isVip ? COLORS.gold : colors.border,
                  borderWidth: isVip ? 1.8 : 1,
                },
              ]}
            >
              <View style={demoStyles.cardTop}>
                <View
                  style={[
                    demoStyles.avatar,
                    { backgroundColor: demoContact.color },
                  ]}
                >
                  <Text style={demoStyles.avatarText}>
                    {demoContact.name.charAt(0)}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <View style={demoStyles.nameRow}>
                    <Text
                      style={[demoStyles.name, { color: colors.text }]}
                      numberOfLines={1}
                    >
                      {demoContact.name}
                    </Text>
                    {isVip ? (
                      <View
                        style={[
                          demoStyles.vipBadge,
                          { backgroundColor: colors.tintGold },
                        ]}
                      >
                        <Ionicons name="star" size={10} color="#D97706" />
                        <Text style={demoStyles.vipBadgeText}>VIP</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={[demoStyles.phone, { color: colors.subtext }]}>
                    {demoContact.number}
                  </Text>
                </View>
                <View style={demoStyles.cardIcons}>
                  <Ionicons
                    name="alarm-outline"
                    size={18}
                    color={colors.primary}
                  />
                  <Ionicons
                    name={isVip ? "star" : "star-outline"}
                    size={18}
                    color={isVip ? COLORS.gold : colors.subtext}
                  />
                  <Ionicons
                    name={expanded ? "chevron-up" : "chevron-down"}
                    size={17}
                    color={colors.subtext}
                  />
                </View>
              </View>

              {expanded ? (
                <Animated.View
                  entering={FadeInDown.duration(220)}
                  style={[
                    demoStyles.expandedRow,
                    { borderTopColor: colors.divider },
                  ]}
                >
                  {[
                    { icon: "call" as const, label: "Call", color: "#10B981" },
                    {
                      icon: "logo-whatsapp" as const,
                      label: "WhatsApp",
                      color: "#25D366",
                    },
                    {
                      icon: "paper-plane" as const,
                      label: "Telegram",
                      color: "#229ED9",
                    },
                    {
                      icon: "alarm" as const,
                      label: "Schedule",
                      color: colors.primary,
                    },
                  ].map((act) => (
                    <View
                      key={act.label}
                      style={[
                        demoStyles.quickChip,
                        { backgroundColor: `${act.color}18` },
                      ]}
                    >
                      <Ionicons name={act.icon} size={14} color={act.color} />
                      <Text
                        style={{
                          fontSize: 11,
                          fontWeight: "700",
                          color: act.color,
                        }}
                      >
                        {act.label}
                      </Text>
                    </View>
                  ))}
                </Animated.View>
              ) : null}
            </TouchableOpacity>
          </Animated.View>
        </GestureDetector>
      </View>

      <View
        style={[
          demoStyles.feedbackPill,
          { backgroundColor: colors.tintPrimary, borderColor: `${colors.primary}30` },
        ]}
      >
        <Ionicons name="hand-left-outline" size={14} color={colors.primary} />
        <Text style={[demoStyles.feedbackText, { color: colors.text }]}>
          {feedback}
        </Text>
      </View>
    </View>
  );
}

// ─── Celebratory Launch Icon (Step 6) ────────────────────────────────────────

function ReadyPulseIcon({ color }: { color: string }) {
  const scale = useSharedValue(1);
  useEffect(() => {
    scale.value = withRepeat(
      withSequence(
        withTiming(1.09, { duration: 1100, easing: Easing.inOut(Easing.sin) }),
        withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );
  }, [scale]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View
      style={[
        readyStyles.outer,
        { backgroundColor: `${color}20`, borderColor: `${color}55` },
        animStyle,
      ]}
    >
      <View style={[readyStyles.inner, { backgroundColor: color }]}>
        <Ionicons name="checkmark" size={40} color="#FFFFFF" />
      </View>
    </Animated.View>
  );
}

// ─── Main OnboardingFlow ─────────────────────────────────────────────────────

export default function OnboardingFlow({
  visible,
  userFirstName,
  mode = "first-run",
  onComplete,
  onClose,
}: OnboardingFlowProps) {
  const { theme, colors, toggleTheme } = useTheme();
  const insets = useSafeAreaInsets();
  const progress = useSharedValue(1 / TOTAL_STEPS);

  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);

  // Tunable preferences
  const [selectedGoal, setSelectedGoal] = useState<string>("Quick phone check-ins");
  const [selectedTone, setSelectedTone] = useState<string>("Gentle and low-pressure");
  const [mood, setMood] = useState<UserMood>("happy");
  const [nudgesPerDay, setNudgesPerDayState] = useState<number>(3);
  const [dailyEnabled, setDailyEnabled] = useState(true);
  const [holidayEnabled, setHolidayEnabled] = useState(true);
  const [aiEnabled, setAiEnabled] = useState(true);
  const [weeklyPrefs, setWeeklyPrefs] =
    useState<WeeklyPreferences>(DEFAULT_WEEKLY_PREFS);

  // Permissions state
  const [contactsGranted, setContactsGranted] = useState(false);
  const [notifGranted, setNotifGranted] = useState(false);

  const aiAvailable = isAIEnabled();

  // Reset & hydrate saved preferences when opened
  useEffect(() => {
    if (!visible) return;
    setStep(0);
    progress.value = withTiming(1 / TOTAL_STEPS, { duration: 300 });

    let active = true;
    void (async () => {
      try {
        const [
          savedMood,
          savedReminderPrefs,
          savedPerDay,
          savedAiOn,
          savedWeeklyRaw,
          contactsPerm,
          notifPerm,
        ] = await Promise.all([
          getUserMood(),
          getReminderPreferences(),
          getNudgesPerDay(),
          getAIRemindersEnabled(),
          AsyncStorage.getItem("weeklyPreferences"),
          Contacts.getPermissionsAsync(),
          Notifications.getPermissionsAsync(),
        ]);
        if (!active) return;
        setMood(savedMood);
        setDailyEnabled(savedReminderPrefs.dailyEnabled);
        setHolidayEnabled(savedReminderPrefs.holidayEnabled);
        setNudgesPerDayState(savedPerDay);
        setAiEnabled(savedAiOn);
        if (savedWeeklyRaw) {
          setWeeklyPrefs(JSON.parse(savedWeeklyRaw) as WeeklyPreferences);
        }
        setContactsGranted(contactsPerm.status === "granted");
        setNotifGranted(notifPerm.status === "granted");
      } catch (err) {
        console.warn("Could not hydrate onboarding defaults:", err);
      }
    })();

    return () => {
      active = false;
    };
  }, [progress, visible]);

  useEffect(() => {
    progress.value = withSpring((step + 1) / TOTAL_STEPS, {
      damping: 20,
      stiffness: 180,
    });
  }, [progress, step]);

  const progressBarStyle = useAnimatedStyle(() => ({
    width: `${Math.round(progress.value * 100)}%`,
  }));

  const goNext = () => {
    if (step < TOTAL_STEPS - 1) setStep((s) => s + 1);
  };

  const goBack = () => {
    if (step > 0) setStep((s) => s - 1);
  };

  const requestContactsPermission = async () => {
    try {
      const { status } = await Contacts.requestPermissionsAsync();
      setContactsGranted(status === "granted");
    } catch (e) {
      console.warn("Contacts permission error:", e);
    }
  };

  const requestNotificationPermission = async () => {
    try {
      const { status } = await Notifications.requestPermissionsAsync();
      const granted = status === "granted";
      setNotifGranted(granted);
      if (granted && Platform.OS === "android") {
        await Notifications.setNotificationChannelAsync("call-notifications", {
          name: "Call Notifications",
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 250, 250, 250],
        });
        await Notifications.setNotificationChannelAsync(
          "vip-call-notifications",
          {
            name: "VIP Call Notifications",
            importance: Notifications.AndroidImportance.MAX,
            vibrationPattern: [0, 250, 250, 250],
          }
        );
      }
    } catch (e) {
      console.warn("Notifications permission error:", e);
    }
  };

  const applyWeeklyPreset = (preset: "everyday" | "weekdays" | "weekends") => {
    const next: WeeklyPreferences = { ...DEFAULT_WEEKLY_PREFS };
    DAY_KEYS.forEach((day) => {
      const isWeekend = day === "saturday" || day === "sunday";
      const enabled =
        preset === "everyday"
          ? true
          : preset === "weekdays"
            ? !isWeekend
            : isWeekend;
      next[day] = { calls: enabled, messages: enabled };
    });
    setWeeklyPrefs(next);
  };

  const toggleDayField = (
    day: keyof WeeklyPreferences,
    field: "calls" | "messages"
  ) => {
    setWeeklyPrefs((prev) => ({
      ...prev,
      [day]: { ...prev[day], [field]: !prev[day][field] },
    }));
  };

  const activeCallDaysCount = DAY_KEYS.filter(
    (d) => weeklyPrefs[d].calls || weeklyPrefs[d].messages
  ).length;

  const persistAndFinish = async (markSkipped = false) => {
    setSaving(true);
    try {
      await Promise.all([
        AsyncStorage.setItem(
          "@callinster/ai_personalization",
          `${selectedGoal} — ${selectedTone}`
        ),
        AsyncStorage.setItem("@callinster/onboarding_complete", "true"),
        AsyncStorage.setItem(
          "@callinster/ai_checkin_last_shown",
          String(Date.now())
        ),
        ...(markSkipped
          ? []
          : [
            setUserMood(mood),
            setNudgesPerDay(nudgesPerDay),
            setReminderPreferences({ dailyEnabled, holidayEnabled }),
            ...(aiAvailable ? [setAIRemindersEnabled(aiEnabled)] : []),
            AsyncStorage.setItem(
              "weeklyPreferences",
              JSON.stringify(weeklyPrefs)
            ),
          ]),
      ]);
      notifyNotificationSettingsChanged();
      onComplete();
    } catch (err) {
      console.error("Failed saving onboarding preferences:", err);
      onComplete();
    } finally {
      setSaving(false);
    }
  };

  const selectedMoodObj =
    MOOD_OPTIONS.find((m) => m.id === mood) || MOOD_OPTIONS[0];

  const renderStepContent = () => {
    switch (step) {
      // ── Step 1: Welcome ──
      case 0:
        return (
          <Animated.View
            key="step-0"
            entering={FadeIn.duration(360)}
            style={styles.stepWrap}
          >
            <WelcomeHeroOrb
              primary={colors.primary}
              secondary={colors.secondary}
              gold={COLORS.gold}
              surface={colors.surface}
            />

            <View
              style={[
                styles.eyebrowPill,
                { backgroundColor: colors.tintPrimary },
              ]}
            >
              <Ionicons name="sparkles" size={12} color={colors.primary} />
              <Text style={[styles.eyebrowText, { color: colors.primary }]}>
                {mode === "replay" ? "QUICK TOUR & SETUP" : "WELCOME TO CALLINSTER"}
              </Text>
            </View>

            <Text style={[styles.title, { color: colors.text }]}>
              {userFirstName
                ? `Hi ${userFirstName}, stay close\nto who matters.`
                : "Stay close to the\npeople who matter."}
            </Text>

            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              Instead of endlessly scrolling through hundreds of contacts,
              Callinster gently brings{" "}
              <Text style={{ fontWeight: "800", color: colors.text }}>
                5 people a day
              </Text>{" "}
              into focus — rotated fairly and tuned to your mood.
            </Text>

            <View style={styles.featureGrid}>
              {[
                {
                  icon: "sync-circle" as const,
                  title: "Zero-repeat rotation",
                  desc: "Everyone in your circle gets a turn",
                  color: "#5B76FF",
                },
                {
                  icon: "notifications" as const,
                  title: "Mood-aware nudges",
                  desc: "Smart call reminders on your terms",
                  color: "#A78BFA",
                },
                {
                  icon: "shield-checkmark" as const,
                  title: "100% on-device",
                  desc: "Contacts never leave your phone",
                  color: "#10B981",
                },
              ].map((feat, idx) => (
                <Animated.View
                  key={feat.title}
                  entering={FadeInDown.delay(140 + idx * 90).duration(340)}
                  style={[
                    styles.featureCard,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.featureIconWrap,
                      { backgroundColor: `${feat.color}1E` },
                    ]}
                  >
                    <Ionicons name={feat.icon} size={20} color={feat.color} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.featureTitle, { color: colors.text }]}>
                      {feat.title}
                    </Text>
                    <Text
                      style={[styles.featureDesc, { color: colors.subtext }]}
                    >
                      {feat.desc}
                    </Text>
                  </View>
                </Animated.View>
              ))}
            </View>
          </Animated.View>
        );

      // ── Step 2: Interactive Tour & Where to Go ──
      case 1:
        return (
          <Animated.View
            key="step-1"
            entering={FadeIn.duration(340)}
            style={styles.stepWrap}
          >
            <View
              style={[
                styles.eyebrowPill,
                { backgroundColor: colors.tintSecondary },
              ]}
            >
              <Ionicons name="compass" size={12} color={colors.secondary} />
              <Text style={[styles.eyebrowText, { color: colors.secondary }]}>
                HOW TO USE CALLINSTER
              </Text>
            </View>

            <Text style={[styles.title, { color: colors.text }]}>
              Master it in 5 seconds
            </Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              Swipe left to pin a VIP, swipe right to swap for someone new, or
              tap to reveal quick actions.
            </Text>

            <InteractiveDemoCard />

            <Text
              style={[
                styles.sectionMiniLabel,
                { color: colors.subtext, marginTop: 18 },
              ]}
            >
              WHERE EVERYTHING LIVES
            </Text>

            <View style={styles.mapGrid}>
              {WHERE_TO_GO_ITEMS.map((item, idx) => (
                <Animated.View
                  key={item.tab}
                  entering={FadeInDown.delay(100 + idx * 70).duration(300)}
                  style={[
                    styles.mapCard,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.mapIcon,
                      { backgroundColor: `${item.color}1C` },
                    ]}
                  >
                    <Ionicons name={item.icon} size={17} color={item.color} />
                  </View>
                  <Text style={[styles.mapTitle, { color: colors.text }]}>
                    {item.tab}
                  </Text>
                  <Text style={[styles.mapDesc, { color: colors.subtext }]}>
                    {item.detail}
                  </Text>
                </Animated.View>
              ))}
            </View>
          </Animated.View>
        );

      // ── Step 3: Tune Connection Goal & Tone ──
      case 2:
        return (
          <Animated.View
            key="step-2"
            entering={FadeIn.duration(340)}
            style={styles.stepWrap}
          >
            <View
              style={[
                styles.eyebrowPill,
                { backgroundColor: colors.tintPrimary },
              ]}
            >
              <Ionicons name="options" size={12} color={colors.primary} />
              <Text style={[styles.eyebrowText, { color: colors.primary }]}>
                PERSONALIZE FOR YOU
              </Text>
            </View>

            <Text style={[styles.title, { color: colors.text }]}>
              What brings you here?
            </Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              Pick your main goal so daily messages and call nudges feel built
              just for you.
            </Text>

            <View style={styles.optionList}>
              {CONNECTION_GOALS.map((goal, idx) => {
                const active = selectedGoal === goal.label;
                return (
                  <Animated.View
                    key={goal.id}
                    entering={FadeInDown.delay(60 + idx * 55).duration(280)}
                  >
                    <TouchableOpacity
                      activeOpacity={0.85}
                      onPress={() => setSelectedGoal(goal.label)}
                      style={[
                        styles.goalCard,
                        {
                          backgroundColor: active
                            ? `${goal.color}16`
                            : colors.surface,
                          borderColor: active ? goal.color : colors.border,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.goalIcon,
                          {
                            backgroundColor: active
                              ? goal.color
                              : `${goal.color}1F`,
                          },
                        ]}
                      >
                        <Ionicons
                          name={goal.icon}
                          size={19}
                          color={active ? "#FFFFFF" : goal.color}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text
                          style={[styles.goalTitle, { color: colors.text }]}
                        >
                          {goal.label}
                        </Text>
                        <Text
                          style={[styles.goalDesc, { color: colors.subtext }]}
                        >
                          {goal.subtitle}
                        </Text>
                      </View>
                      <Ionicons
                        name={active ? "checkmark-circle" : "ellipse-outline"}
                        size={22}
                        color={active ? goal.color : colors.border}
                      />
                    </TouchableOpacity>
                  </Animated.View>
                );
              })}
            </View>

            <Text
              style={[
                styles.sectionMiniLabel,
                { color: colors.subtext, marginTop: 14 },
              ]}
            >
              PREFERRED REMINDER TONE
            </Text>
            <View style={styles.toneRow}>
              {REMINDER_TONES.map((tone) => {
                const active = selectedTone === tone.id;
                return (
                  <TouchableOpacity
                    key={tone.id}
                    onPress={() => setSelectedTone(tone.id)}
                    style={[
                      styles.toneChip,
                      {
                        backgroundColor: active
                          ? `${tone.color}20`
                          : colors.surface,
                        borderColor: active ? tone.color : colors.border,
                      },
                    ]}
                  >
                    <Ionicons
                      name={tone.icon}
                      size={16}
                      color={active ? tone.color : colors.subtext}
                    />
                    <Text
                      style={{
                        color: active ? tone.color : colors.textSecondary,
                        fontWeight: "700",
                        fontSize: 13,
                      }}
                    >
                      {tone.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </Animated.View>
        );

      // ── Step 4: Mood & Daily Nudge Rhythm ──
      case 3:
        return (
          <Animated.View
            key="step-3"
            entering={FadeIn.duration(340)}
            style={styles.stepWrap}
          >
            <View
              style={[
                styles.eyebrowPill,
                { backgroundColor: `${selectedMoodObj.color}20` },
              ]}
            >
              <Ionicons
                name="notifications"
                size={12}
                color={selectedMoodObj.color}
              />
              <Text
                style={[
                  styles.eyebrowText,
                  { color: selectedMoodObj.color },
                ]}
              >
                RHYTHM & MOOD
              </Text>
            </View>

            <Text style={[styles.title, { color: colors.text }]}>
              Tune your daily nudges
            </Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              Choose how you feel today and how often Callinster should gently
              tap you on the shoulder.
            </Text>

            <Text style={[styles.sectionMiniLabel, { color: colors.subtext }]}>
              YOUR CURRENT MOOD
            </Text>
            <View style={styles.moodGrid}>
              {MOOD_OPTIONS.map((opt) => {
                const active = mood === opt.id;
                return (
                  <TouchableOpacity
                    key={opt.id}
                    onPress={() => setMood(opt.id)}
                    style={[
                      styles.moodChip,
                      {
                        backgroundColor: active
                          ? `${opt.color}22`
                          : colors.surface,
                        borderColor: active ? opt.color : colors.border,
                      },
                    ]}
                  >
                    <Ionicons
                      name={opt.icon as keyof typeof Ionicons.glyphMap}
                      size={16}
                      color={active ? opt.color : colors.subtext}
                    />
                    <Text
                      style={{
                        color: active ? opt.color : colors.textSecondary,
                        fontWeight: "700",
                        fontSize: 12.5,
                      }}
                    >
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View
              style={[
                styles.cadenceCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <View style={styles.cadenceHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.cardHeading, { color: colors.text }]}>
                    Nudges per day
                  </Text>
                  <Text
                    style={[styles.cardSub, { color: colors.subtext }]}
                  >
                    {selectedMoodObj.tagline}
                  </Text>
                </View>
                <View style={styles.stepper}>
                  <TouchableOpacity
                    disabled={nudgesPerDay <= NUDGES_PER_DAY_MIN}
                    onPress={() =>
                      setNudgesPerDayState((v) =>
                        Math.max(NUDGES_PER_DAY_MIN, v - 1)
                      )
                    }
                    style={[
                      styles.stepBtn,
                      {
                        borderColor: colors.border,
                        backgroundColor: colors.card,
                        opacity: nudgesPerDay <= NUDGES_PER_DAY_MIN ? 0.35 : 1,
                      },
                    ]}
                  >
                    <Ionicons name="remove" size={18} color={colors.primary} />
                  </TouchableOpacity>
                  <Text style={[styles.stepVal, { color: colors.text }]}>
                    {nudgesPerDay}
                  </Text>
                  <TouchableOpacity
                    disabled={nudgesPerDay >= NUDGES_PER_DAY_MAX}
                    onPress={() =>
                      setNudgesPerDayState((v) =>
                        Math.min(NUDGES_PER_DAY_MAX, v + 1)
                      )
                    }
                    style={[
                      styles.stepBtn,
                      {
                        borderColor: colors.border,
                        backgroundColor: colors.card,
                        opacity: nudgesPerDay >= NUDGES_PER_DAY_MAX ? 0.35 : 1,
                      },
                    ]}
                  >
                    <Ionicons name="add" size={18} color={colors.primary} />
                  </TouchableOpacity>
                </View>
              </View>

              <View
                style={[
                  styles.timePreview,
                  { backgroundColor: colors.tintPrimary },
                ]}
              >
                <Ionicons
                  name="time-outline"
                  size={15}
                  color={colors.primary}
                />
                <Text
                  style={[styles.timePreviewText, { color: colors.text }]}
                >
                  {dailyEnabled
                    ? formatNudgeTimes(nudgesPerDay)
                    : "Daily nudges are paused"}
                </Text>
              </View>
            </View>

            <View
              style={[
                styles.togglesCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <View style={styles.toggleRow}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={[styles.toggleTitle, { color: colors.text }]}>
                    Smart Contact Nudges
                  </Text>
                  <Text style={[styles.cardSub, { color: colors.subtext }]}>
                    Rotate through your contacts fairly
                  </Text>
                </View>
                <Switch
                  value={dailyEnabled}
                  onValueChange={setDailyEnabled}
                  trackColor={{ false: colors.border, true: colors.primary }}
                  thumbColor="#FFFFFF"
                />
              </View>

              <View
                style={[
                  styles.toggleRow,
                  { borderTopWidth: 1, borderTopColor: colors.divider },
                ]}
              >
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={[styles.toggleTitle, { color: colors.text }]}>
                    Holiday & Family Reminders
                  </Text>
                  <Text style={[styles.cardSub, { color: colors.subtext }]}>
                    Christmas, New Year, Mother&apos;s Day & more
                  </Text>
                </View>
                <Switch
                  value={holidayEnabled}
                  onValueChange={setHolidayEnabled}
                  trackColor={{ false: colors.border, true: colors.secondary }}
                  thumbColor="#FFFFFF"
                />
              </View>

              {aiAvailable ? (
                <View
                  style={[
                    styles.toggleRow,
                    { borderTopWidth: 1, borderTopColor: colors.divider },
                  ]}
                >
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text style={[styles.toggleTitle, { color: colors.text }]}>
                      AI Special Reminders
                    </Text>
                    <Text style={[styles.cardSub, { color: colors.subtext }]}>
                      Adapts to who you call & when you respond
                    </Text>
                  </View>
                  <Switch
                    value={aiEnabled}
                    onValueChange={setAiEnabled}
                    trackColor={{ false: colors.border, true: colors.primary }}
                    thumbColor="#FFFFFF"
                  />
                </View>
              ) : null}
            </View>
          </Animated.View>
        );

      // ── Step 5: Weekly Schedule & Theme ──
      case 4:
        return (
          <Animated.View
            key="step-4"
            entering={FadeIn.duration(340)}
            style={styles.stepWrap}
          >
            <View
              style={[
                styles.eyebrowPill,
                { backgroundColor: `${colors.green}20` },
              ]}
            >
              <Ionicons name="calendar" size={12} color={colors.green} />
              <Text style={[styles.eyebrowText, { color: colors.green }]}>
                SCHEDULE & LOOK
              </Text>
            </View>

            <Text style={[styles.title, { color: colors.text }]}>
              Make it fit your week
            </Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              Pick the days you&apos;re open to calls or messages, and choose a
              theme that feels right.
            </Text>

            <View style={styles.presetRow}>
              {[
                { id: "everyday" as const, label: "Every Day" },
                { id: "weekdays" as const, label: "Weekdays" },
                { id: "weekends" as const, label: "Weekends" },
              ].map((preset) => (
                <TouchableOpacity
                  key={preset.id}
                  onPress={() => applyWeeklyPreset(preset.id)}
                  style={[
                    styles.presetBtn,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: colors.primary,
                      fontWeight: "700",
                      fontSize: 12.5,
                    }}
                  >
                    {preset.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <View
              style={[
                styles.daysCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              {DAY_KEYS.map((day, idx) => {
                const pref = weeklyPrefs[day];
                return (
                  <View
                    key={day}
                    style={[
                      styles.dayRow,
                      idx < DAY_KEYS.length - 1 && {
                        borderBottomWidth: 1,
                        borderBottomColor: colors.divider,
                      },
                    ]}
                  >
                    <Text style={[styles.dayLabel, { color: colors.text }]}>
                      {DAY_SHORT[day]}
                    </Text>
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      <TouchableOpacity
                        onPress={() => toggleDayField(day, "calls")}
                        style={[
                          styles.dayChip,
                          {
                            backgroundColor: pref.calls
                              ? colors.primary
                              : colors.card,
                            borderColor: pref.calls
                              ? colors.primary
                              : colors.border,
                          },
                        ]}
                      >
                        <Ionicons
                          name="call"
                          size={12}
                          color={pref.calls ? "#FFFFFF" : colors.subtext}
                        />
                        <Text
                          style={{
                            color: pref.calls ? "#FFFFFF" : colors.subtext,
                            fontSize: 11.5,
                            fontWeight: "700",
                          }}
                        >
                          Calls
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        onPress={() => toggleDayField(day, "messages")}
                        style={[
                          styles.dayChip,
                          {
                            backgroundColor: pref.messages
                              ? colors.secondary
                              : colors.card,
                            borderColor: pref.messages
                              ? colors.secondary
                              : colors.border,
                          },
                        ]}
                      >
                        <Ionicons
                          name="chatbubble"
                          size={12}
                          color={pref.messages ? "#FFFFFF" : colors.subtext}
                        />
                        <Text
                          style={{
                            color: pref.messages ? "#FFFFFF" : colors.subtext,
                            fontSize: 11.5,
                            fontWeight: "700",
                          }}
                        >
                          Msg
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })}
            </View>

            <Text
              style={[
                styles.sectionMiniLabel,
                { color: colors.subtext, marginTop: 14 },
              ]}
            >
              APP APPEARANCE (TAP TO PREVIEW LIVE)
            </Text>
            <View style={styles.themeRow}>
              {(["dark", "light"] as const).map((modeOpt) => {
                const active = theme === modeOpt;
                return (
                  <TouchableOpacity
                    key={modeOpt}
                    activeOpacity={0.85}
                    onPress={() => {
                      if (theme !== modeOpt) toggleTheme();
                    }}
                    style={[
                      styles.themeCard,
                      {
                        backgroundColor:
                          modeOpt === "dark" ? "#121A3B" : "#FFFFFF",
                        borderColor: active ? colors.primary : colors.border,
                        borderWidth: active ? 2.2 : 1,
                      },
                    ]}
                  >
                    <Ionicons
                      name={modeOpt === "dark" ? "moon" : "sunny"}
                      size={20}
                      color={modeOpt === "dark" ? "#FDE047" : "#F59E0B"}
                    />
                    <Text
                      style={{
                        color: modeOpt === "dark" ? "#F8FAFC" : "#142454",
                        fontWeight: "800",
                        fontSize: 14,
                        marginTop: 6,
                      }}
                    >
                      {modeOpt === "dark" ? "Midnight Dark" : "Daylight Light"}
                    </Text>
                    {active ? (
                      <View
                        style={[
                          styles.activeDot,
                          { backgroundColor: colors.primary },
                        ]}
                      >
                        <Ionicons name="checkmark" size={12} color="#FFFFFF" />
                      </View>
                    ) : null}
                  </TouchableOpacity>
                );
              })}
            </View>
          </Animated.View>
        );

      // ── Step 6: Permissions & Launch Summary ──
      default:
        return (
          <Animated.View
            key="step-5"
            entering={FadeIn.duration(360)}
            style={styles.stepWrap}
          >
            <View style={{ alignItems: "center", marginTop: 4, marginBottom: 14 }}>
              <ReadyPulseIcon color={colors.success} />
            </View>

            <Text
              style={[
                styles.title,
                { color: colors.text, textAlign: "center" },
              ]}
            >
              You&apos;re ready to connect!
            </Text>
            <Text
              style={[
                styles.subtitle,
                { color: colors.textSecondary, textAlign: "center" },
              ]}
            >
              Turn on these two on-device permissions so Callinster can show
              your contacts and deliver timely nudges.
            </Text>

            <View style={styles.permList}>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => void requestContactsPermission()}
                disabled={contactsGranted}
                style={[
                  styles.permCard,
                  {
                    backgroundColor: colors.surface,
                    borderColor: contactsGranted
                      ? colors.success
                      : colors.border,
                  },
                ]}
              >
                <View
                  style={[
                    styles.permIcon,
                    {
                      backgroundColor: contactsGranted
                        ? `${colors.success}1E`
                        : colors.tintPrimary,
                    },
                  ]}
                >
                  <Ionicons
                    name={contactsGranted ? "checkmark-circle" : "people"}
                    size={22}
                    color={contactsGranted ? colors.success : colors.primary}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.permTitle, { color: colors.text }]}>
                    Contacts Access
                  </Text>
                  <Text style={[styles.cardSub, { color: colors.subtext }]}>
                    Strictly on-device · never uploaded
                  </Text>
                </View>
                <View
                  style={[
                    styles.permBtn,
                    {
                      backgroundColor: contactsGranted
                        ? `${colors.success}1E`
                        : colors.primary,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: contactsGranted ? colors.success : "#FFFFFF",
                      fontSize: 12,
                      fontWeight: "800",
                    }}
                  >
                    {contactsGranted ? "Enabled" : "Allow"}
                  </Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => void requestNotificationPermission()}
                disabled={notifGranted}
                style={[
                  styles.permCard,
                  {
                    backgroundColor: colors.surface,
                    borderColor: notifGranted ? colors.success : colors.border,
                  },
                ]}
              >
                <View
                  style={[
                    styles.permIcon,
                    {
                      backgroundColor: notifGranted
                        ? `${colors.success}1E`
                        : colors.tintSecondary,
                    },
                  ]}
                >
                  <Ionicons
                    name={
                      notifGranted ? "checkmark-circle" : "notifications"
                    }
                    size={22}
                    color={notifGranted ? colors.success : colors.secondary}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.permTitle, { color: colors.text }]}>
                    Smart Notifications
                  </Text>
                  <Text style={[styles.cardSub, { color: colors.subtext }]}>
                    Reminders, scheduled calls & birthdays
                  </Text>
                </View>
                <View
                  style={[
                    styles.permBtn,
                    {
                      backgroundColor: notifGranted
                        ? `${colors.success}1E`
                        : colors.secondary,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: notifGranted ? colors.success : "#FFFFFF",
                      fontSize: 12,
                      fontWeight: "800",
                    }}
                  >
                    {notifGranted ? "Enabled" : "Allow"}
                  </Text>
                </View>
              </TouchableOpacity>
            </View>

            {/* Personalized Summary */}
            <View
              style={[
                styles.summaryCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.sectionMiniLabel,
                  { color: colors.primary, marginBottom: 10 },
                ]}
              >
                YOUR TUNED SETUP
              </Text>
              {[
                { label: "Focus", value: selectedGoal },
                { label: "Mood & tone", value: `${selectedMoodObj.shortLabel} · ${REMINDER_TONES.find((t) => t.id === selectedTone)?.label || "Gentle"}` },
                {
                  label: "Daily rhythm",
                  value: dailyEnabled
                    ? `${nudgesPerDay} nudge${nudgesPerDay === 1 ? "" : "s"}/day`
                    : "Paused",
                },
                {
                  label: "Active days",
                  value: `${activeCallDaysCount} of 7 days`,
                },
                {
                  label: "Holidays",
                  value: holidayEnabled ? "On" : "Off",
                },
                {
                  label: "Appearance",
                  value: theme === "dark" ? "Midnight Dark" : "Daylight Light",
                },
              ].map((item, idx, arr) => (
                <View
                  key={item.label}
                  style={[
                    styles.summaryRow,
                    idx < arr.length - 1 && {
                      borderBottomWidth: 1,
                      borderBottomColor: colors.divider,
                    },
                  ]}
                >
                  <Text style={{ color: colors.subtext, fontSize: 13 }}>
                    {item.label}
                  </Text>
                  <Text
                    style={{
                      color: colors.text,
                      fontSize: 13,
                      fontWeight: "700",
                    }}
                    numberOfLines={1}
                  >
                    {item.value}
                  </Text>
                </View>
              ))}
            </View>

            <Text style={[styles.replayHint, { color: colors.subtext }]}>
              You can change any of these or replay this guide anytime in{" "}
              <Text style={{ fontWeight: "700", color: colors.text }}>
                Profile
              </Text>
              .
            </Text>
          </Animated.View>
        );
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => {
        if (mode === "replay" && onClose) onClose();
      }}
    >
      <GestureHandlerRootView
        style={[styles.root, { backgroundColor: colors.background }]}
      >
        {/* Top Ambient Accent */}
        <View
          pointerEvents="none"
          style={[
            styles.ambientOrbTop,
            { backgroundColor: `${colors.primary}22` },
          ]}
        />
        <View
          pointerEvents="none"
          style={[
            styles.ambientOrbBottom,
            { backgroundColor: `${colors.secondary}18` },
          ]}
        />

        {/* Top Bar with Progress */}
        <View
          style={[
            styles.topBar,
            { paddingTop: Math.max(insets.top, 16) + 8 },
          ]}
        >
          <View style={styles.topRow}>
            {step > 0 ? (
              <TouchableOpacity
                onPress={goBack}
                style={[
                  styles.navIconBtn,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Ionicons name="chevron-back" size={20} color={colors.text} />
              </TouchableOpacity>
            ) : (
              <View style={styles.navIconSpacer} />
            )}

            <Text style={[styles.stepCounter, { color: colors.subtext }]}>
              {step + 1} / {TOTAL_STEPS}
            </Text>

            {mode === "replay" && onClose ? (
              <TouchableOpacity
                onPress={onClose}
                style={[
                  styles.navIconBtn,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Ionicons name="close" size={20} color={colors.text} />
              </TouchableOpacity>
            ) : step < TOTAL_STEPS - 1 ? (
              <TouchableOpacity
                onPress={() => void persistAndFinish(true)}
                style={styles.skipBtn}
              >
                <Text style={[styles.skipText, { color: colors.subtext }]}>
                  Skip
                </Text>
              </TouchableOpacity>
            ) : (
              <View style={styles.navIconSpacer} />
            )}
          </View>

          <View
            style={[
              styles.progressTrack,
              { backgroundColor: colors.border },
            ]}
          >
            <Animated.View
              style={[
                styles.progressFill,
                { backgroundColor: colors.primary },
                progressBarStyle,
              ]}
            />
          </View>
        </View>

        {/* Scrollable Step Content */}
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {renderStepContent()}
        </ScrollView>

        {/* Sticky Footer CTA */}
        <View
          style={[
            styles.footer,
            {
              backgroundColor: colors.background,
              borderTopColor: colors.divider,
              paddingBottom: Math.max(insets.bottom, 16) + 8,
            },
          ]}
        >
          <View style={styles.dotsRow}>
            {Array.from({ length: TOTAL_STEPS }).map((_, i) => (
              <View
                key={i}
                style={[
                  styles.dot,
                  {
                    width: i === step ? 22 : 6,
                    backgroundColor:
                      i === step ? colors.primary : colors.border,
                  },
                ]}
              />
            ))}
          </View>

          <TouchableOpacity
            activeOpacity={0.88}
            disabled={saving}
            onPress={() => {
              if (step < TOTAL_STEPS - 1) goNext();
              else void persistAndFinish(false);
            }}
            style={[
              styles.ctaBtn,
              {
                backgroundColor:
                  step === TOTAL_STEPS - 1 ? colors.success : colors.primary,
                shadowColor:
                  step === TOTAL_STEPS - 1 ? colors.success : colors.primary,
                opacity: saving ? 0.7 : 1,
              },
            ]}
          >
            {saving ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <>
                <Text style={styles.ctaText}>
                  {step === 0
                    ? "Let's Personalize"
                    : step === TOTAL_STEPS - 1
                      ? mode === "replay"
                        ? "Save Preferences"
                        : "Start Connecting"
                      : "Continue"}
                </Text>
                <Ionicons
                  name={
                    step === TOTAL_STEPS - 1
                      ? "sparkles"
                      : "arrow-forward"
                  }
                  size={18}
                  color="#FFFFFF"
                />
              </>
            )}
          </TouchableOpacity>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const heroStyles = StyleSheet.create({
  wrap: {
    height: 196,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  ring: {
    position: "absolute",
    width: 112,
    height: 112,
    borderRadius: 56,
    borderWidth: 2,
  },
  coreOuter: {
    width: 102,
    height: 102,
    borderRadius: 34,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  coreInner: {
    width: 74,
    height: 74,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#5B76FF",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.4,
    shadowRadius: 18,
    elevation: 10,
  },
  orbitChip: {
    position: "absolute",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 99,
    borderWidth: 1,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 4,
  },
  orbitLabel: { fontSize: 11.5, fontWeight: "700" },
  orbitTopLeft: { top: 18, left: 10 },
  orbitTopRight: { top: 26, right: 20 },
  orbitBottomLeft: { bottom: 20, left: 18 },
  orbitBottomRight: { bottom: 16, right: 12 },
});

const demoStyles = StyleSheet.create({
  container: { marginTop: 14 },
  swipeTrack: { position: "relative", borderRadius: 18, overflow: "hidden" },
  actionsBg: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: "row",
    justifyContent: "space-between",
    borderRadius: 18,
    overflow: "hidden",
  },
  actionLeft: {
    backgroundColor: "#DC2626",
    width: 96,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
  },
  actionRight: {
    backgroundColor: "#D97706",
    width: 96,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
  },
  actionText: { color: "#FFFFFF", fontSize: 11, fontWeight: "800" },
  card: {
    borderRadius: 18,
    padding: 14,
    shadowColor: "#091556",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 10,
    elevation: 4,
  },
  cardTop: { flexDirection: "row", alignItems: "center" },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  avatarText: { color: "#FFFFFF", fontSize: 18, fontWeight: "800" },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  name: { fontSize: 15.5, fontWeight: "700", flexShrink: 1 },
  vipBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  vipBadgeText: { fontSize: 9.5, fontWeight: "800", color: "#D97706" },
  phone: { fontSize: 12.5, marginTop: 2 },
  cardIcons: { flexDirection: "row", alignItems: "center", gap: 8 },
  expandedRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  quickChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 99,
  },
  feedbackPill: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  feedbackText: { fontSize: 12.5, fontWeight: "600", flexShrink: 1 },
});

const readyStyles = StyleSheet.create({
  outer: {
    width: 106,
    height: 106,
    borderRadius: 53,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  inner: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#10B981",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 14,
    elevation: 8,
  },
});

const styles = StyleSheet.create({
  root: { flex: 1 },
  ambientOrbTop: {
    position: "absolute",
    top: -110,
    right: -80,
    width: 280,
    height: 280,
    borderRadius: 140,
  },
  ambientOrbBottom: {
    position: "absolute",
    bottom: -90,
    left: -90,
    width: 260,
    height: 260,
    borderRadius: 130,
  },
  topBar: { paddingHorizontal: 20, paddingBottom: 12 },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  navIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  navIconSpacer: { width: 38, height: 38 },
  stepCounter: { fontSize: 12.5, fontWeight: "700", letterSpacing: 0.6 },
  skipBtn: { paddingHorizontal: 10, paddingVertical: 8 },
  skipText: { fontSize: 14, fontWeight: "700" },
  progressTrack: { height: 5, borderRadius: 99, overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: 99 },
  scrollContent: { paddingHorizontal: 22, paddingBottom: 24, flexGrow: 1 },
  stepWrap: { paddingTop: 6 },
  eyebrowPill: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 99,
    marginBottom: 12,
  },
  eyebrowText: { fontSize: 10.5, fontWeight: "800", letterSpacing: 0.9 },
  title: {
    fontSize: 27,
    fontWeight: "900",
    lineHeight: 33,
    letterSpacing: -0.4,
    marginBottom: 10,
  },
  subtitle: { fontSize: 14.5, lineHeight: 22, marginBottom: 8 },
  sectionMiniLabel: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1,
    marginBottom: 8,
  },
  featureGrid: { gap: 10, marginTop: 14 },
  featureCard: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    gap: 12,
  },
  featureIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  featureTitle: { fontSize: 14.5, fontWeight: "800" },
  featureDesc: { fontSize: 12.5, marginTop: 2 },
  mapGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  mapCard: {
    flexBasis: "47%",
    flexGrow: 1,
    borderRadius: 16,
    borderWidth: 1,
    padding: 13,
  },
  mapIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  mapTitle: { fontSize: 14, fontWeight: "800", marginBottom: 3 },
  mapDesc: { fontSize: 11.5, lineHeight: 16 },
  optionList: { gap: 9, marginTop: 10 },
  goalCard: {
    flexDirection: "row",
    alignItems: "center",
    padding: 13,
    borderRadius: 16,
    borderWidth: 1.5,
    gap: 12,
  },
  goalIcon: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  goalTitle: { fontSize: 14.5, fontWeight: "800" },
  goalDesc: { fontSize: 12, marginTop: 2 },
  toneRow: { flexDirection: "row", gap: 8 },
  toneChip: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1.3,
  },
  moodGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 16,
  },
  moodChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1.3,
  },
  cadenceCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 15,
    marginBottom: 12,
  },
  cadenceHeader: { flexDirection: "row", alignItems: "center" },
  cardHeading: { fontSize: 15, fontWeight: "800" },
  cardSub: { fontSize: 12, marginTop: 2, lineHeight: 16 },
  stepper: { flexDirection: "row", alignItems: "center", gap: 12 },
  stepBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  stepVal: { fontSize: 20, fontWeight: "900", minWidth: 24, textAlign: "center" },
  timePreview: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
  },
  timePreviewText: { fontSize: 12, fontWeight: "700", flex: 1 },
  togglesCard: { borderRadius: 18, borderWidth: 1, paddingHorizontal: 15 },
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 13,
  },
  toggleTitle: { fontSize: 14, fontWeight: "700" },
  presetRow: { flexDirection: "row", gap: 8, marginTop: 6, marginBottom: 12 },
  presetBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: "center",
  },
  daysCard: {
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 14,
  },
  dayRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 8,
  },
  dayLabel: { fontSize: 13.5, fontWeight: "800", width: 42 },
  dayChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 9,
    borderWidth: 1,
  },
  themeRow: { flexDirection: "row", gap: 10 },
  themeCard: {
    flex: 1,
    borderRadius: 16,
    padding: 16,
    alignItems: "center",
    position: "relative",
  },
  activeDot: {
    position: "absolute",
    top: 10,
    right: 10,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  permList: { gap: 10, marginTop: 12, marginBottom: 14 },
  permCard: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 16,
    borderWidth: 1.5,
    padding: 14,
    gap: 12,
  },
  permIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  permTitle: { fontSize: 15, fontWeight: "800" },
  permBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  summaryCard: {
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  summaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 8,
    gap: 12,
  },
  replayHint: {
    textAlign: "center",
    fontSize: 12,
    lineHeight: 18,
    marginTop: 14,
  },
  footer: {
    paddingHorizontal: 22,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  dotsRow: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
    marginBottom: 12,
  },
  dot: { height: 6, borderRadius: 3 },
  ctaBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 16,
    paddingVertical: 16,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.28,
    shadowRadius: 12,
    elevation: 6,
  },
  ctaText: { color: "#FFFFFF", fontSize: 16, fontWeight: "800", letterSpacing: 0.2 },
});
