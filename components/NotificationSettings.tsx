import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useRef, useState } from "react";
import {
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { ALL_FEATURES_FREE_OVERRIDE } from "../contexts/SubscriptionContext";
import { useTheme } from "../contexts/ThemeContext";
import { UserMood } from "../types/callinster";
import { isAIEnabled } from "../utils/ai";
import {
  clearPreviousSmartReminders,
  getAIRemindersEnabled,
  getNudgesPerDay,
  getNudgeTimes,
  notifyNotificationSettingsChanged,
  NUDGES_PER_DAY_MAX,
  NUDGES_PER_DAY_MIN,
  setNudgesPerDay,
  getReminderPreferences,
  getUserMood,
  MOOD_OPTIONS,
  setAIRemindersEnabled,
  setReminderPreferences,
  setUserMood,
} from "../utils/notificationEngine";

interface NotificationSettingsProps {
  tier: string;
  onPreferencesUpdated?: () => void;
}

export default function NotificationSettings({
  tier,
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
    changed(1200);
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
    Alert.alert(
      value ? "Daily Reminders Enabled" : "Daily Reminders Paused",
      value
        ? `Callinster will send ${perDay} contact nudge${perDay === 1 ? "" : "s"} a day, tuned to your mood and the season.`
        : "Daily contact nudges are paused. Manually scheduled calls remain active."
    );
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
    Alert.alert(
      value ? "Holiday Reminders Enabled" : "Holiday Reminders Paused",
      value
        ? "Christmas, New Year, Mother's Day and other special days will steer nudges to the right people."
        : "Holiday call reminders are paused."
    );
  };

  const handleMoodSelect = async (nextMood: UserMood) => {
    setMood(nextMood);
    await setUserMood(nextMood);
    changed();
  };

  return (
    <ScrollView showsVerticalScrollIndicator={false}>
      {/* Mood Selector */}
      <View style={nsStyles.block}>
        <Text style={[nsStyles.heading, { color: colors.text }]}>
          Current Mood
        </Text>
        <Text style={[nsStyles.desc, { color: colors.subtext }]}>
          Tailors notification tone & suggestions to how you feel today
        </Text>
        <View style={nsStyles.moodGrid}>
          {MOOD_OPTIONS.map((opt) => {
            const active = mood === opt.id;
            return (
              <TouchableOpacity
                key={opt.id}
                onPress={() => handleMoodSelect(opt.id)}
                style={[
                  nsStyles.moodChip,
                  {
                    backgroundColor: active ? `${opt.color}20` : colors.card,
                    borderColor: active ? opt.color : colors.border,
                  },
                ]}
              >
                <Ionicons
                  name={opt.icon as any}
                  size={15}
                  color={active ? opt.color : colors.subtext}
                />
                <Text
                  style={{
                    color: active ? opt.color : colors.textSecondary,
                    fontSize: 12.5,
                    fontWeight: "700",
                  }}
                >
                  {opt.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Daily Reminders */}
      <View style={[nsStyles.switchRow, { borderColor: colors.divider }]}>
        <View style={{ flex: 1, paddingRight: 12 }}>
          <Text style={[nsStyles.heading, { color: colors.text }]}>
            Smart Contact Nudges
          </Text>
          <Text style={[nsStyles.desc, { color: colors.subtext }]}>
            Rotates non-favorites & 1 favorite without repeating until complete
          </Text>
        </View>
        <Switch
          value={dailyRemindersEnabled}
          onValueChange={handleDailySwitch}
          trackColor={{ false: colors.border, true: colors.primary }}
          thumbColor="#FFFFFF"
        />
      </View>

      {/* Holiday Reminders */}
      <View style={[nsStyles.switchRow, { borderColor: colors.divider }]}>
        <View style={{ flex: 1, paddingRight: 12 }}>
          <Text style={[nsStyles.heading, { color: colors.text }]}>
            Holiday & Family Calls
          </Text>
          <Text style={[nsStyles.desc, { color: colors.subtext }]}>
            Prioritizes family & friends on Christmas, New Year & special days
          </Text>
        </View>
        <Switch
          value={holidayRemindersEnabled}
          onValueChange={handleHolidaySwitch}
          trackColor={{ false: colors.border, true: colors.secondary }}
          thumbColor="#FFFFFF"
        />
      </View>

      {isAIEnabled() && (
        <View style={[nsStyles.switchRow, { borderColor: colors.divider }]}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Text style={[nsStyles.heading, { color: colors.text }]}>
              AI Special Reminders ✨
            </Text>
            <Text style={[nsStyles.desc, { color: colors.subtext }]}>
              Learns who matters to you and when you respond, then adds personal reminders for celebrations, seasons & the right moments
            </Text>
          </View>
          <Switch
            value={aiRemindersOn}
            onValueChange={handleAISwitch}
            trackColor={{ false: colors.border, true: colors.primary }}
            thumbColor="#FFFFFF"
          />
        </View>
      )}

      {/* Schedule card */}
      <View
        style={[
          nsStyles.scheduleBox,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
      >
        <Text style={[nsStyles.heading, { color: colors.text }]}>Nudges per day</Text>
        <Text style={[nsStyles.desc, { color: colors.subtext }]}>
          How many contact nudges you get each day ({NUDGES_PER_DAY_MIN}–{NUDGES_PER_DAY_MAX})
        </Text>
        <View style={nsStyles.stepperRow}>
          <TouchableOpacity
            accessibilityLabel="Fewer nudges per day"
            disabled={perDay <= NUDGES_PER_DAY_MIN}
            onPress={() => void changePerDay(perDay - 1)}
            style={[nsStyles.stepBtn, { borderColor: colors.border, opacity: perDay <= NUDGES_PER_DAY_MIN ? 0.4 : 1 }]}
          >
            <Ionicons name="remove" size={20} color={colors.primary} />
          </TouchableOpacity>
          <Text style={[nsStyles.stepValue, { color: colors.text }]}>{perDay}</Text>
          <TouchableOpacity
            accessibilityLabel="More nudges per day"
            disabled={perDay >= NUDGES_PER_DAY_MAX}
            onPress={() => void changePerDay(perDay + 1)}
            style={[nsStyles.stepBtn, { borderColor: colors.border, opacity: perDay >= NUDGES_PER_DAY_MAX ? 0.4 : 1 }]}
          >
            <Ionicons name="add" size={20} color={colors.primary} />
          </TouchableOpacity>
        </View>
        <Text style={{ color: colors.textSecondary, fontSize: 12.5, marginTop: 8 }}>
          {dailyRemindersEnabled
            ? `At ${getNudgeTimes(perDay)
              .map(({ hour, minute }) =>
                new Date(2000, 0, 1, hour, minute).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
              )
              .join(" · ")}`
            : "Turn on Smart Contact Nudges to receive these."}
        </Text>
        {!ALL_FEATURES_FREE_OVERRIDE && tier !== "elite" && (
          <Text style={{ color: colors.primary, fontSize: 11.5, marginTop: 8, fontWeight: "600" }}>
            Elite members also get distraction-free banners & unlimited favorites.
          </Text>
        )}
      </View>
    </ScrollView>
  );
}

const nsStyles = StyleSheet.create({
  block: { marginBottom: 18 },
  heading: { fontSize: 15, fontWeight: "700" },
  desc: { fontSize: 12.5, lineHeight: 17, marginTop: 3 },
  moodGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 10,
  },
  moodChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 14,
    borderTopWidth: 1,
  },
  stepperRow: { flexDirection: "row", alignItems: "center", gap: 18, marginTop: 10 },
  stepBtn: { width: 40, height: 40, borderRadius: 20, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  stepValue: { fontSize: 22, fontWeight: "800", minWidth: 28, textAlign: "center" },
  scheduleBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    marginTop: 10,
    marginBottom: 16,
  },
});
