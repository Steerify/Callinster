import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { NUMERIC, SPACE, TYPE } from "../constants/theme";
import { useTheme } from "../contexts/ThemeContext";
import { UserMood } from "../types/callinster";
import { isAIEnabled } from "../utils/ai";
import {
  clearPreviousSmartReminders,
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
import { Chip, IconButton, ListRow, Section, Toggle } from "./ui";

interface NotificationSettingsProps {
  onPreferencesUpdated?: () => void;
}

export default function NotificationSettings({
  onPreferencesUpdated,
}: NotificationSettingsProps) {
  const { colors } = useTheme();
  const [dailyRemindersEnabled, setDailyRemindersEnabled] = useState(true);
  const [holidayRemindersEnabled, setHolidayRemindersEnabled] = useState(true);
  const [mood, setMood] = useState<UserMood>("happy");
  const [aiRemindersOn, setAiRemindersOn] = useState(true);
  const [perDay, setPerDay] = useState(3);
  const resyncTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Settings changes reschedule nudges right away (debounced for the stepper).
  const changed = (delay = 0) => {
    onPreferencesUpdated?.();
    if (resyncTimer.current) clearTimeout(resyncTimer.current);
    resyncTimer.current = setTimeout(notifyNotificationSettingsChanged, delay);
  };
  useEffect(() => () => {
    if (resyncTimer.current) clearTimeout(resyncTimer.current);
  }, []);

  const changePerDay = async (next: number) => {
    const value = Math.min(NUDGES_PER_DAY_MAX, Math.max(NUDGES_PER_DAY_MIN, next));
    if (value === perDay) return;
    setPerDay(value);
    await setNudgesPerDay(value);
    changed(500);
  };

  useEffect(() => {
    const load = async () => {
      const [prefs, savedMood, aiOn, savedPerDay] = await Promise.all([
        getReminderPreferences(),
        getUserMood(),
        getAIRemindersEnabled(),
        getNudgesPerDay(),
      ]);
      setPerDay(savedPerDay);
      setAiRemindersOn(aiOn);
      setDailyRemindersEnabled(prefs.dailyEnabled);
      setHolidayRemindersEnabled(prefs.holidayEnabled);
      setMood(savedMood);
    };
    load();
  }, []);

  const handleDailySwitch = async (value: boolean) => {
    setDailyRemindersEnabled(value);
    await setReminderPreferences({ dailyEnabled: value });
    if (!value) {
      // Cancel reminders that were already queued; otherwise they keep firing
      // until the next time the Home screen reloads contacts.
      await clearPreviousSmartReminders();
    }
    changed();
  };

  const handleAISwitch = async (value: boolean) => {
    setAiRemindersOn(value);
    await setAIRemindersEnabled(value);
    changed();
  };

  const handleHolidaySwitch = async (value: boolean) => {
    setHolidayRemindersEnabled(value);
    await setReminderPreferences({ holidayEnabled: value });
    changed();
  };

  const handleMoodSelect = async (nextMood: UserMood) => {
    setMood(nextMood);
    await setUserMood(nextMood);
    changed();
  };

  const nudgeTimes = getNudgeTimes(perDay)
    .map(({ hour, minute }) =>
      new Date(2000, 0, 1, hour, minute).toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
      })
    )
    .join(", ");

  return (
    <View>
      <Section title="How are you feeling?" plain>
        <View style={styles.moods}>
          {MOOD_OPTIONS.map((opt) => (
            <Chip
              key={opt.id}
              label={opt.label}
              selected={mood === opt.id}
              onPress={() => void handleMoodSelect(opt.id)}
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
        <Text style={[TYPE.footnote, styles.hint, { color: colors.textTertiary }]}>
          Sets the tone of your reminders.
        </Text>
      </Section>

      <Section
        title="Reminders"
        footer={dailyRemindersEnabled ? `Sent at ${nudgeTimes}` : "Daily reminders are off."}
      >
        <ListRow
          title="Daily reminders"
          subtitle="Rotates through your contacts, plus one favorite"
          trailing={
            <Toggle
              accessibilityLabel="Daily reminders"
              value={dailyRemindersEnabled}
              onValueChange={(value) => void handleDailySwitch(value)}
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
                disabled={perDay <= NUDGES_PER_DAY_MIN}
                onPress={() => void changePerDay(perDay - 1)}
              />
              <Text style={[TYPE.headline, NUMERIC, styles.stepValue, { color: colors.text }]}>
                {perDay}
              </Text>
              <IconButton
                icon="add"
                color={colors.primary}
                accessibilityLabel="More reminders per day"
                disabled={perDay >= NUDGES_PER_DAY_MAX}
                onPress={() => void changePerDay(perDay + 1)}
              />
            </View>
          }
        />
        <ListRow
          title="Holidays and family days"
          subtitle="Christmas, New Year, Mother's Day and others"
          last={!isAIEnabled()}
          trailing={
            <Toggle
              accessibilityLabel="Holidays and family days"
              value={holidayRemindersEnabled}
              onValueChange={(value) => void handleHolidaySwitch(value)}
            />
          }
        />
        {isAIEnabled() ? (
          <ListRow
            title="AI reminders ✨"
            subtitle="Written for who you call and when you usually respond"
            last
            trailing={
              <Toggle
                accessibilityLabel="AI reminders"
                value={aiRemindersOn}
                onValueChange={(value) => void handleAISwitch(value)}
              />
            }
          />
        ) : null}
      </Section>
    </View>
  );
}

const styles = StyleSheet.create({
  moods: { flexDirection: "row", flexWrap: "wrap", gap: SPACE.sm },
  hint: { marginTop: SPACE.sm, paddingHorizontal: SPACE.xs },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    marginVertical: -SPACE.md,
    marginRight: -SPACE.md,
  },
  stepValue: { minWidth: 24, textAlign: "center" },
});
