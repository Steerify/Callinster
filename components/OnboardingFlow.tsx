import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Contacts from "expo-contacts";
import * as Notifications from "expo-notifications";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from "react-native-gesture-handler";
import Animated, {
  Easing,
  Extrapolation,
  FadeIn,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { ARTWORK, HAIRLINE, NUMERIC, RADIUS, SPACE, SWIPE, TYPE } from "../constants/theme";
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
import { Artwork, Avatar, Button, Chip, IconButton, ListRow, Section, Segmented, Surface, Toggle } from "./ui";

export type OnboardingFlowProps = {
  visible: boolean;
  userFirstName?: string;
  mode?: "first-run" | "replay";
  onComplete: () => void;
  onClose?: () => void;
};

const TOTAL_STEPS = 6;

// Labels and tone ids are saved and used to word reminders, so keep them stable.
const CONNECTION_GOALS = [
  { id: "quick-checkins", label: "Quick phone check-ins", subtitle: "Short, regular calls" },
  { id: "reconnect", label: "People I miss", subtitle: "Old friends and family you've lost touch with" },
  { id: "family-vip", label: "Family & inner circle", subtitle: "The few people closest to you" },
  { id: "network", label: "Stronger network habits", subtitle: "Friends, mentors and colleagues" },
  { id: "short-messages", label: "A short message first", subtitle: "WhatsApp or Telegram before a call" },
];

const REMINDER_TONES = [
  { value: "Gentle and low-pressure", label: "Gentle" },
  { value: "Upbeat and encouraging", label: "Upbeat" },
  { value: "Short and practical", label: "Direct" },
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
  { name: "Amara Okafor", number: "+234 803 555 0142" },
  { name: "David Mensah", number: "+233 24 555 0198" },
  { name: "Sofia Alvarez", number: "+1 (415) 555-0136" },
  { name: "Kwame Boateng", number: "+44 7700 900148" },
];

const WHERE_TO_GO_ITEMS = [
  { tab: "Home", detail: "Today's five people, search and scheduled calls", icon: "home-outline" as const },
  { tab: "Favorites", detail: "Your favorites and VIPs", icon: "heart-outline" as const },
  { tab: "Menu", detail: "Birthdays, weekly schedule, filters and activity", icon: "menu-outline" as const },
  { tab: "Profile", detail: "Mood, reminders, backup and your plan", icon: "person-outline" as const },
];

function formatNudgeTimes(count: number): string {
  return getNudgeTimes(count)
    .map(({ hour, minute }) =>
      new Date(2000, 0, 1, hour, minute).toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
      })
    )
    .join(", ");
}

// ─── Interactive Gesture Playground Card (Step 2) ────────────────────────────

function InteractiveDemoCard() {
  const { colors } = useTheme();
  const [contactIdx, setContactIdx] = useState(0);
  const [isFavorite, setIsFavorite] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [feedback, setFeedback] = useState<string>(
    "Try it: drag the row left or right, or tap it."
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
    setIsFavorite((prev) => {
      const next = !prev;
      setFeedback(
        next
          ? `${demoContact.name.split(" ")[0]} added to Favorites.`
          : `${demoContact.name.split(" ")[0]} removed from Favorites.`
      );
      return next;
    });
  }, [demoContact.name]);

  const handleRightSwipe = useCallback(() => {
    setDidInteract(true);
    setExpanded(false);
    setIsFavorite(false);
    setContactIdx((prev) => (prev + 1) % DEMO_CONTACTS.length);
    setFeedback("Skipped. Here's the next person.");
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
    <View>
      <Surface>
        <View style={styles.demoActions} pointerEvents="none">
          <Animated.View style={[styles.demoAction, { backgroundColor: SWIPE.skip }, leftBgStyle]}>
            <Ionicons name="play-skip-forward-outline" size={20} color={SWIPE.text} />
            <Text style={styles.demoActionText}>Skip</Text>
          </Animated.View>
          <Animated.View style={[styles.demoAction, { backgroundColor: SWIPE.save }, rightBgStyle]}>
            <Ionicons
              name={isFavorite ? "heart-dislike-outline" : "heart-outline"}
              size={20}
              color={SWIPE.text}
            />
            <Text style={styles.demoActionText}>{isFavorite ? "Unfavorite" : "Favorite"}</Text>
          </Animated.View>
        </View>
        <GestureDetector gesture={pan}>
          <Animated.View style={[cardStyle, { backgroundColor: colors.surface }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              onPress={() => {
                setDidInteract(true);
                setExpanded((prev) => !prev);
                setFeedback("Tap a contact to choose how to reach them.");
              }}
              style={styles.demoRow}
            >
              <Avatar name={demoContact.name} size={44} />
              <View style={styles.flex}>
                <View style={styles.demoName}>
                  <Text style={[TYPE.bodyStrong, { color: colors.text }]}>{demoContact.name}</Text>
                  {isFavorite ? (
                    <Ionicons name="heart" size={13} color={colors.textTertiary} />
                  ) : null}
                </View>
                <Text style={[TYPE.footnote, NUMERIC, { color: colors.textSecondary }]}>
                  {demoContact.number}
                </Text>
              </View>
            </Pressable>
            {expanded ? (
              <View style={styles.demoChannels}>
                {["Call", "WhatsApp", "Telegram"].map((channel) => (
                  <Chip
                    key={channel}
                    label={channel}
                    style={styles.flex}
                    onPress={() => {
                      setDidInteract(true);
                      setFeedback(`This would open ${channel === "Call" ? "your phone app" : channel}.`);
                    }}
                  />
                ))}
              </View>
            ) : null}
          </Animated.View>
        </GestureDetector>
      </Surface>
      <Text
        accessibilityLiveRegion="polite"
        style={[TYPE.footnote, styles.demoFeedback, { color: colors.textSecondary }]}
      >
        {feedback}
      </Text>
    </View>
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
      case 0:
        return (
          <>
            <Artwork source={ARTWORK.hero} style={styles.hero} />
            <StepTitle
              title={
                userFirstName
                  ? `Hi ${userFirstName}. Who will you call today?`
                  : "Who will you call today?"
              }
              subtitle="Callinster picks five of your contacts each day and reminds you to get in touch."
            />
            <Section>
              <ListRow
                icon="repeat-outline"
                title="Everyone gets a turn"
                subtitle="No repeats until you've been through your list"
              />
              <ListRow
                icon="notifications-outline"
                title="Reminders you control"
                subtitle="You choose the days, the tone and how many"
              />
              <ListRow
                icon="lock-closed-outline"
                title="Private"
                subtitle="Phone numbers never leave your phone"
                last
              />
            </Section>
          </>
        );

      case 1:
        return (
          <>
            <StepTitle
              title="How it works"
              subtitle="Swipe right to skip someone, left to add them to Favorites."
            />
            <InteractiveDemoCard />
            <Section title="Where to find things">
              {WHERE_TO_GO_ITEMS.map((item, idx) => (
                <ListRow
                  key={item.tab}
                  icon={item.icon}
                  title={item.tab}
                  subtitle={item.detail}
                  last={idx === WHERE_TO_GO_ITEMS.length - 1}
                />
              ))}
            </Section>
          </>
        );

      case 2:
        return (
          <>
            <StepTitle
              title="What brings you here?"
              subtitle="We use this to word your reminders."
            />
            <Section>
              {CONNECTION_GOALS.map((goal, idx) => {
                const active = selectedGoal === goal.label;
                return (
                  <ListRow
                    key={goal.id}
                    title={goal.label}
                    subtitle={goal.subtitle}
                    accessibilityLabel={`${goal.label}${active ? ", selected" : ""}`}
                    onPress={() => setSelectedGoal(goal.label)}
                    last={idx === CONNECTION_GOALS.length - 1}
                    trailing={
                      <Ionicons
                        name={active ? "checkmark-circle" : "ellipse-outline"}
                        size={22}
                        color={active ? colors.primary : colors.textTertiary}
                      />
                    }
                  />
                );
              })}
            </Section>
            <Section title="Reminder tone" plain>
              <Segmented
                options={REMINDER_TONES}
                value={selectedTone}
                onChange={setSelectedTone}
              />
            </Section>
          </>
        );

      case 3:
        return (
          <>
            <StepTitle
              title="Set your reminders"
              subtitle="Your mood changes how they sound. Update it anytime."
            />
            <Section title="How are you feeling?" plain>
              <View style={styles.wrapRow}>
                {MOOD_OPTIONS.map((opt) => (
                  <Chip
                    key={opt.id}
                    label={opt.label}
                    selected={mood === opt.id}
                    onPress={() => setMood(opt.id)}
                    icon={
                      <Ionicons
                        name={opt.icon as keyof typeof Ionicons.glyphMap}
                        size={16}
                        color={mood === opt.id ? colors.primary : colors.textSecondary}
                      />
                    }
                  />
                ))}
              </View>
            </Section>
            <Section
              title="Reminders"
              footer={
                dailyEnabled
                  ? `Sent at ${formatNudgeTimes(nudgesPerDay)}`
                  : "Daily reminders are off."
              }
            >
              <ListRow
                title="Daily reminders"
                trailing={
                  <Toggle
                    accessibilityLabel="Daily reminders"
                    value={dailyEnabled}
                    onValueChange={setDailyEnabled}
                  />
                }
              />
              <ListRow
                title="Reminders per day"
                trailing={
                  <View style={styles.stepper}>
                    <IconButton
                      icon="remove"
                      color={colors.primary}
                      accessibilityLabel="Fewer reminders per day"
                      disabled={nudgesPerDay <= NUDGES_PER_DAY_MIN}
                      onPress={() =>
                        setNudgesPerDayState((v) => Math.max(NUDGES_PER_DAY_MIN, v - 1))
                      }
                    />
                    <Text
                      style={[TYPE.headline, NUMERIC, styles.stepValue, { color: colors.text }]}
                    >
                      {nudgesPerDay}
                    </Text>
                    <IconButton
                      icon="add"
                      color={colors.primary}
                      accessibilityLabel="More reminders per day"
                      disabled={nudgesPerDay >= NUDGES_PER_DAY_MAX}
                      onPress={() =>
                        setNudgesPerDayState((v) => Math.min(NUDGES_PER_DAY_MAX, v + 1))
                      }
                    />
                  </View>
                }
              />
              <ListRow
                title="Holidays and family days"
                subtitle="Christmas, New Year, Mother's Day and others"
                last={!aiAvailable}
                trailing={
                  <Toggle
                    accessibilityLabel="Holidays and family days"
                    value={holidayEnabled}
                    onValueChange={setHolidayEnabled}
                  />
                }
              />
              {aiAvailable ? (
                <ListRow
                  title="AI reminders ✨"
                  subtitle="Sends some contact names, never numbers, to Google's Gemini"
                  last
                  trailing={
                    <Toggle
                      accessibilityLabel="AI reminders"
                      value={aiEnabled}
                      onValueChange={setAiEnabled}
                    />
                  }
                />
              ) : null}
            </Section>
          </>
        );

      case 4:
        return (
          <>
            <StepTitle
              title="Your week"
              subtitle="Choose the days you're open to calls and messages."
            />
            <View style={[styles.wrapRow, styles.presets]}>
              <Chip label="Every day" onPress={() => applyWeeklyPreset("everyday")} />
              <Chip label="Weekdays" onPress={() => applyWeeklyPreset("weekdays")} />
              <Chip label="Weekends" onPress={() => applyWeeklyPreset("weekends")} />
            </View>
            <Section>
              {DAY_KEYS.map((day, idx) => (
                <View
                  key={day}
                  style={[
                    styles.dayRow,
                    idx > 0 && { borderTopWidth: HAIRLINE, borderTopColor: colors.divider },
                  ]}
                >
                  <Text style={[TYPE.body, styles.flex, { color: colors.text }]}>
                    {day.charAt(0).toUpperCase() + day.slice(1)}
                  </Text>
                  <Chip
                    label="Calls"
                    selected={weeklyPrefs[day].calls}
                    onPress={() => toggleDayField(day, "calls")}
                  />
                  <Chip
                    label="Messages"
                    selected={weeklyPrefs[day].messages}
                    onPress={() => toggleDayField(day, "messages")}
                  />
                </View>
              ))}
            </Section>
            <Section title="Appearance" plain>
              <Segmented
                options={[
                  { value: "light", label: "Light" },
                  { value: "dark", label: "Dark" },
                ]}
                value={theme}
                onChange={(next) => {
                  if (theme !== next) toggleTheme();
                }}
              />
            </Section>
          </>
        );

      default:
        return (
          <>
            <StepTitle
              title="Two permissions"
              subtitle="Callinster needs both to suggest people and remind you."
            />
            <Section>
              <ListRow
                icon="people-outline"
                title="Contacts"
                subtitle="To suggest who to call"
                trailing={
                  <PermissionAction
                    granted={contactsGranted}
                    label="Allow contacts"
                    onPress={() => void requestContactsPermission()}
                  />
                }
              />
              <ListRow
                icon="notifications-outline"
                title="Notifications"
                subtitle="For reminders, scheduled calls and birthdays"
                last
                trailing={
                  <PermissionAction
                    granted={notifGranted}
                    label="Allow notifications"
                    onPress={() => void requestNotificationPermission()}
                  />
                }
              />
            </Section>
            <Section title="Your setup" footer="To change this later, open the welcome guide from Profile.">
              <ListRow title="Goal" subtitle={selectedGoal} />
              <ListRow title="Mood" value={selectedMoodObj.shortLabel} />
              <ListRow
                title="Reminders"
                value={dailyEnabled ? `${nudgesPerDay} a day` : "Off"}
              />
              <ListRow title="Days" value={`${activeCallDaysCount} of 7`} last />
            </Section>
          </>
        );
    }
  };

  const isLastStep = step === TOTAL_STEPS - 1;

  return (
    <Modal
      visible={visible}
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => {
        if (mode === "replay" && onClose) onClose();
      }}
    >
      <GestureHandlerRootView style={[styles.flex, { backgroundColor: colors.background }]}>
        <View style={{ paddingTop: insets.top }}>
          <View style={styles.topRow}>
            <View style={styles.topSide}>
              {step > 0 ? (
                <IconButton icon="chevron-back" onPress={goBack} accessibilityLabel="Back" />
              ) : null}
            </View>
            <Text style={[TYPE.footnote, NUMERIC, { color: colors.textSecondary }]}>
              {step + 1} of {TOTAL_STEPS}
            </Text>
            <View style={[styles.topSide, styles.topEnd]}>
              {mode === "replay" && onClose ? (
                <IconButton icon="close" onPress={onClose} accessibilityLabel="Close guide" />
              ) : !isLastStep ? (
                <Button
                  label="Skip"
                  variant="plain"
                  compact
                  disabled={saving}
                  onPress={() => void persistAndFinish(true)}
                  style={styles.skip}
                />
              ) : null}
            </View>
          </View>
          <View style={[styles.progressTrack, { backgroundColor: colors.divider }]}>
            <Animated.View
              style={[styles.progressFill, { backgroundColor: colors.primary }, progressBarStyle]}
            />
          </View>
        </View>

        <ScrollView
          key={step}
          style={styles.flex}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <Animated.View entering={FadeIn.duration(200)}>{renderStepContent()}</Animated.View>
        </ScrollView>

        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, SPACE.lg) }]}>
          <Button
            label={!isLastStep ? "Continue" : mode === "replay" ? "Save" : "Start"}
            loading={saving}
            onPress={() => {
              if (!isLastStep) goNext();
              else void persistAndFinish(false);
            }}
          />
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

function StepTitle({ title, subtitle }: { title: string; subtitle: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.stepTitle}>
      <Text accessibilityRole="header" style={[TYPE.display, { color: colors.text }]}>
        {title}
      </Text>
      <Text style={[TYPE.body, { color: colors.textSecondary }]}>{subtitle}</Text>
    </View>
  );
}

function PermissionAction({
  granted,
  label,
  onPress,
}: {
  granted: boolean;
  label: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  if (granted) {
    return <Text style={[TYPE.label, { color: colors.success }]}>Allowed</Text>;
  }
  return (
    <Button
      label="Allow"
      variant="secondary"
      compact
      accessibilityLabel={label}
      onPress={onPress}
    />
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  topRow: { flexDirection: "row", alignItems: "center", minHeight: 56 },
  topSide: { flex: 1, paddingHorizontal: SPACE.xs },
  topEnd: { alignItems: "flex-end" },
  skip: { alignSelf: "flex-end", paddingHorizontal: SPACE.md },
  progressTrack: {
    height: 3,
    marginHorizontal: SPACE.lg,
    borderRadius: RADIUS.full,
    overflow: "hidden",
  },
  progressFill: { height: 3, borderRadius: RADIUS.full },
  content: { paddingHorizontal: SPACE.lg, paddingTop: SPACE.xxl, paddingBottom: SPACE.sm },
  footer: { paddingHorizontal: SPACE.lg, paddingTop: SPACE.md },
  hero: { height: 200, marginBottom: SPACE.xxl },
  stepTitle: { gap: SPACE.sm, marginBottom: SPACE.xxl },
  wrapRow: { flexDirection: "row", flexWrap: "wrap", gap: SPACE.sm },
  presets: { marginBottom: SPACE.md },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    marginVertical: -SPACE.md,
    marginRight: -SPACE.md,
  },
  stepValue: { minWidth: 24, textAlign: "center" },
  dayRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE.sm,
    paddingLeft: SPACE.lg,
    paddingRight: SPACE.sm,
    paddingVertical: SPACE.sm,
  },
  demoActions: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  demoAction: { width: 108, alignItems: "center", justifyContent: "center", gap: SPACE.xs },
  demoActionText: { ...TYPE.label, color: SWIPE.text },
  demoRow: { flexDirection: "row", alignItems: "center", gap: SPACE.md, padding: SPACE.lg },
  demoName: { flexDirection: "row", alignItems: "center", gap: 6 },
  demoChannels: {
    flexDirection: "row",
    gap: SPACE.sm,
    paddingHorizontal: SPACE.lg,
    paddingBottom: SPACE.lg,
  },
  demoFeedback: { marginTop: SPACE.sm, marginBottom: SPACE.xxl, paddingHorizontal: SPACE.xs },
});
