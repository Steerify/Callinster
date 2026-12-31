import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as IntentLauncher from "expo-intent-launcher";
import * as Linking from "expo-linking";
import React, { useEffect, useMemo, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { HAIRLINE, HIT, NUMERIC, RADIUS, SPACE, TYPE } from "../constants/theme";
import { useDialog } from "../contexts/DialogContext";
import { useTheme } from "../contexts/ThemeContext";
import { MyContact } from "../types/callinster";
import {
  markNotificationStatus,
  notifyNotificationSettingsChanged,
  scheduleVipSnooze,
} from "../utils/notificationEngine";
import { getInteractions, Interaction, recordInteraction } from "../utils/userInsights";
import {
  CADENCE_OPTIONS,
  ContactWarmth,
  defaultVipPreference,
  formatVipCadenceLabel,
  getCadenceDays,
  getContactWarmth,
  getVipPreference,
  setVipPreference,
  VIP_TIME_PRESETS,
  VipCadence,
  VipPreference,
  warmthColor,
} from "../utils/vipPreferences";
import { Avatar, Button, Chip, IconButton, ListRow, Section, Sheet, Toggle } from "./ui";

export type ReachOutTarget = {
  contactId?: string;
  name: string;
  phone?: string;
  isVip?: boolean;
  notificationId?: string;
  contact?: MyContact;
};

type ChannelItem = {
  id: string;
  name: string;
  icon: keyof typeof Ionicons.glyphMap;
  requiresUsername?: boolean;
  usernameField?: string;
};

const CHANNELS: ChannelItem[] = [
  { id: "phone", name: "Phone", icon: "call-outline" },
  { id: "whatsapp", name: "WhatsApp", icon: "logo-whatsapp" },
  { id: "whatsappbiz", name: "WhatsApp Business", icon: "logo-whatsapp" },
  { id: "telegram", name: "Telegram", icon: "paper-plane-outline" },
  { id: "sms", name: "SMS", icon: "chatbubble-outline" },
  { id: "instagram", name: "Instagram", icon: "logo-instagram", requiresUsername: true, usernameField: "instagramUsername" },
  { id: "facebook", name: "Facebook", icon: "logo-facebook", requiresUsername: true, usernameField: "facebookUsername" },
  { id: "snapchat", name: "Snapchat", icon: "logo-snapchat", requiresUsername: true, usernameField: "snapchatUsername" },
  { id: "linkedin", name: "LinkedIn", icon: "logo-linkedin", requiresUsername: true, usernameField: "linkedinUsername" },
];

function cleanPhone(raw: string) {
  let phone = raw.replace(/[^\d+]/g, "");
  if (!phone.startsWith("+") && /^0\d{7,10}$/.test(phone)) {
    phone = "+234" + phone.substring(1);
  }
  return phone;
}

function sanitizeUsername(username: string) {
  return username.replace(/[^a-zA-Z0-9._-]/g, "");
}

function storeLinkFor(id: string): string {
  if (id === "whatsapp") {
    return Platform.OS === "ios"
      ? "https://apps.apple.com/app/whatsapp-messenger/id310633997"
      : "https://play.google.com/store/apps/details?id=com.whatsapp";
  }
  if (id === "whatsappbiz") {
    return Platform.OS === "ios"
      ? "https://apps.apple.com/app/whatsapp-business/id1386412985"
      : "https://play.google.com/store/apps/details?id=com.whatsapp.w4b";
  }
  return Platform.OS === "ios"
    ? "https://apps.apple.com/app/telegram-messenger/id686449807"
    : "https://play.google.com/store/apps/details?id=org.telegram.messenger";
}

interface VipReachOutSheetProps {
  target: ReachOutTarget | null;
  onClose: () => void;
  onPreferenceSaved?: () => void;
  onScheduleCall?: (contact: MyContact) => void;
  onInteractionLogged?: () => void;
}

export default function VipReachOutSheet({
  target,
  onClose,
  onPreferenceSaved,
  onScheduleCall,
  onInteractionLogged,
}: VipReachOutSheetProps) {
  const { colors } = useTheme();
  const { showDialog, showToast } = useDialog();

  const [interactions, setInteractions] = useState<Interaction[]>([]);
  const [usernames, setUsernames] = useState<Record<string, string>>({});
  const [vipPref, setVipPref] = useState<VipPreference>(() => defaultVipPreference(0));
  const [showCadence, setShowCadence] = useState(false);
  const [rememberChoice, setRememberChoice] = useState(false);

  const isVip = Boolean(target?.isVip);
  const phone = target?.phone || target?.contact?.phoneNumbers?.[0]?.number || "";
  const contactId = target?.contactId || target?.contact?.id;

  useEffect(() => {
    if (!target) return;
    setShowCadence(false);
    let active = true;
    const load = async () => {
      try {
        const [allInteractions, pref, savedUsernamesRaw] = await Promise.all([
          getInteractions(),
          contactId && isVip ? getVipPreference(contactId) : Promise.resolve(defaultVipPreference(0)),
          contactId ? AsyncStorage.getItem(`usernames_${contactId}`) : Promise.resolve(null),
        ]);
        if (!active) return;
        setInteractions(allInteractions);
        setVipPref(pref);
        setRememberChoice(Boolean(pref.defaultApp));
        setUsernames(savedUsernamesRaw ? JSON.parse(savedUsernamesRaw) : {});
      } catch {
        if (!active) return;
        setUsernames({});
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [target, contactId, isVip]);

  const warmth: ContactWarmth | null = useMemo(() => {
    if (!contactId) return null;
    return getContactWarmth(contactId, interactions, isVip ? getCadenceDays(vipPref.cadence) : 7);
  }, [contactId, interactions, isVip, vipPref.cadence]);

  const visibleChannels = useMemo(() => {
    return CHANNELS.filter((ch) => {
      if (!ch.requiresUsername) return Boolean(phone);
      const handle = ch.usernameField ? usernames[ch.usernameField] : "";
      return Boolean(handle);
    });
  }, [phone, usernames]);

  const topChannel = useMemo(() => {
    const preferredId = vipPref.defaultApp || warmth?.mostUsedAppId || warmth?.lastUsedAppId;
    if (!preferredId) return null;
    return visibleChannels.find((ch) => ch.id === preferredId) ?? null;
  }, [vipPref.defaultApp, warmth?.mostUsedAppId, warmth?.lastUsedAppId, visibleChannels]);

  const gridChannels = useMemo(() => {
    if (!topChannel) return visibleChannels;
    return visibleChannels.filter((ch) => ch.id !== topChannel.id);
  }, [visibleChannels, topChannel]);

  const ensureContactObj = (): MyContact | null => {
    if (!target) return null;
    if (target.contact) return target.contact;
    if (!contactId) return null;
    return {
      id: contactId,
      name: target.name,
      phoneNumbers: phone ? [{ number: phone }] : [],
    };
  };

  const launchChannel = async (channel: ChannelItem) => {
    if (!target) return;

    if (target.notificationId) {
      void markNotificationStatus(target.notificationId, "attended");
    }

    const contactObj = ensureContactObj();
    if (contactObj) {
      void recordInteraction(contactObj, channel.name);
      onInteractionLogged?.();
    }

    if (isVip && contactId && rememberChoice) {
      await setVipPreference(contactId, { defaultApp: channel.id });
      notifyNotificationSettingsChanged();
      onPreferenceSaved?.();
    } else if (isVip && contactId && !rememberChoice && vipPref.defaultApp) {
      await setVipPreference(contactId, { clearDefaultApp: true });
      notifyNotificationSettingsChanged();
      onPreferenceSaved?.();
    }

    onClose();

    if (channel.requiresUsername && channel.usernameField) {
      const handle = sanitizeUsername(usernames[channel.usernameField] || "");
      if (!handle) {
        showDialog({
          title: `No ${channel.name} username`,
          message: `Add ${target.name}'s ${channel.name} handle from their contact card first.`,
          tone: "info",
        });
        return;
      }
      const urls: Record<string, string> = {
        instagram: `https://www.instagram.com/${handle}`,
        facebook: `https://www.facebook.com/${handle}`,
        snapchat: `https://www.snapchat.com/add/${handle}`,
        linkedin: `https://www.linkedin.com/in/${handle}`,
      };
      try {
        await Linking.openURL(urls[channel.id]);
      } catch {
        showDialog({
          title: `Couldn't open ${channel.name}`,
          message: `Please make sure ${channel.name} is installed on this device.`,
          tone: "error",
        });
      }
      return;
    }

    const cleaned = cleanPhone(phone);
    if (!cleaned) {
      const c = ensureContactObj();
      if (c && onScheduleCall) onScheduleCall(c);
      else {
        showDialog({
          title: "No phone number",
          message: `${target.name} doesn't have a saved phone number yet.`,
          tone: "warning",
        });
      }
      return;
    }

    const digits = cleaned.replace(/\+/g, "");
    if (channel.id === "whatsapp" || channel.id === "whatsappbiz") {
      const isBiz = channel.id === "whatsappbiz";
      if (Platform.OS === "android") {
        const packageName = isBiz ? "com.whatsapp.w4b" : "com.whatsapp";
        try {
          await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
            data: `whatsapp://send?phone=${digits}`,
            packageName,
          });
        } catch {
          showDialog({
            title: `${channel.name} not installed`,
            message: `Install ${channel.name} to reach out to ${target.name} there.`,
            tone: "warning",
            actions: [
              { text: "Cancel", style: "cancel" },
              {
                text: "Install",
                onPress: () => {
                  void Linking.openURL(storeLinkFor(channel.id));
                },
              },
            ],
          });
        }
        return;
      }
      const iosUrl = isBiz
        ? `whatsapp-smb://send?phone=${digits}`
        : `https://wa.me/${digits}`;
      await Linking.openURL(iosUrl).catch(() =>
        showDialog({
          title: `${channel.name} unavailable`,
          message: `Could not open ${channel.name} on this device.`,
          tone: "error",
        })
      );
      return;
    }

    const url =
      channel.id === "phone"
        ? `tel:${cleaned}`
        : channel.id === "sms"
          ? `sms:${cleaned}`
          : `https://t.me/${cleaned}`;

    try {
      await Linking.openURL(url);
    } catch {
      showDialog({
        title: `Couldn't open ${channel.name}`,
        message: `Make sure ${channel.name} is available on your phone.`,
        tone: "error",
      });
    }
  };

  const handleSnooze = async (minutes: number) => {
    if (!target) return;
    if (target.notificationId) {
      void markNotificationStatus(target.notificationId, "attended");
    }
    onClose();
    const id = await scheduleVipSnooze({
      contactId,
      contactName: target.name,
      contactPhone: phone,
      minutes,
      defaultApp: vipPref.defaultApp,
    });
    if (id) {
      showToast({
        title: minutes >= 60 ? "Snoozed for 1 hour" : `Snoozed for ${minutes} min`,
        subtitle: `We'll remind you to reach out to ${target.name}.`,
        tone: "vip",
        icon: "time",
      });
    } else {
      showDialog({
        title: "Couldn't snooze",
        message: "Please check that notifications are enabled in Settings.",
        tone: "warning",
      });
    }
  };

  const handleAlreadySpoke = async () => {
    if (!target) return;
    if (target.notificationId) {
      void markNotificationStatus(target.notificationId, "attended");
    }
    const contactObj = ensureContactObj();
    if (contactObj) {
      await recordInteraction(contactObj, "Check-in");
      onInteractionLogged?.();
    }
    onClose();
    showToast({
      title: `Logged a check-in with ${target.name.split(/\s+/)[0]}`,
      tone: "success",
      icon: "checkmark-circle",
    });
  };

  const updateCadence = async (cadence: VipCadence) => {
    if (!contactId) return;
    const next = await setVipPreference(contactId, { cadence });
    setVipPref(next);
    notifyNotificationSettingsChanged();
    onPreferenceSaved?.();
  };

  const updateTime = async (hour: number, minute: number) => {
    if (!contactId) return;
    const next = await setVipPreference(contactId, { hour, minute });
    setVipPref(next);
    notifyNotificationSettingsChanged();
    onPreferenceSaved?.();
  };

  const toggleRemember = async () => {
    const next = !rememberChoice;
    setRememberChoice(next);
    if (!next && contactId && vipPref.defaultApp) {
      const updated = await setVipPreference(contactId, { clearDefaultApp: true });
      setVipPref(updated);
      notifyNotificationSettingsChanged();
      onPreferenceSaved?.();
      showToast({
        title: "Always ask enabled",
        subtitle: `We'll let you pick how to reach ${target?.name ?? "this VIP"} each time.`,
        tone: "info",
      });
    }
  };

  if (!target) return null;

  return (
    <Sheet
      visible
      onClose={onClose}
      header={
        <View style={styles.header}>
          <Avatar name={target.name} size={48} />
          <View style={styles.headerText}>
            <View style={styles.nameRow}>
              <Text
                accessibilityRole="header"
                style={[TYPE.headline, styles.name, { color: colors.text }]}
                numberOfLines={1}
              >
                {target.name}
              </Text>
              {isVip ? (
                <Ionicons name="star" size={14} color={colors.vip} accessibilityLabel="VIP" />
              ) : null}
            </View>
            {phone ? (
              <Text style={[TYPE.footnote, NUMERIC, { color: colors.textSecondary }]} numberOfLines={1}>
                {phone}
              </Text>
            ) : null}
            {warmth ? (
              <Text style={[TYPE.footnote, NUMERIC, { color: warmthColor(warmth.status, colors) }]}>
                {warmth.label}
                {warmth.reachedThisMonth > 0 ? ` · ${warmth.reachedThisMonth} this month` : ""}
              </Text>
            ) : null}
          </View>
          <IconButton icon="close" onPress={onClose} accessibilityLabel="Close" />
        </View>
      }
    >
      {topChannel ? (
        <View style={styles.top}>
          <Button
            label={`${topChannel.id === "phone" ? "Call" : "Open"} ${topChannel.id === "phone" ? target.name.split(/\s+/)[0] : topChannel.name}`}
            icon={topChannel.icon}
            onPress={() => void launchChannel(topChannel)}
          />
          <Text style={[TYPE.caption, styles.topHint, { color: colors.textTertiary }]}>
            {vipPref.defaultApp === topChannel.id ? "Your default for this contact" : "What you use most"}
          </Text>
        </View>
      ) : null}

      {gridChannels.length > 0 ? (
        <Section title={topChannel ? "Other ways to reach them" : "How do you want to reach them?"}>
          {gridChannels.map((ch, idx) => (
            <ListRow
              key={ch.id}
              icon={ch.icon}
              title={ch.name}
              onPress={() => void launchChannel(ch)}
              last={idx === gridChannels.length - 1}
            />
          ))}
        </Section>
      ) : visibleChannels.length === 0 ? (
        <Text style={[TYPE.body, styles.empty, { color: colors.textSecondary }]}>
          No phone number or username saved for this contact.
        </Text>
      ) : null}

      <Section title="Not now?" plain>
        <View style={styles.chipRow}>
          <Chip label="Snooze 15 min" onPress={() => void handleSnooze(15)} />
          <Chip label="Snooze 1 hour" onPress={() => void handleSnooze(60)} />
          <Chip label="Already spoke" onPress={() => void handleAlreadySpoke()} />
        </View>
      </Section>

      {isVip && contactId ? (
        <Section title="VIP reminders">
          <ListRow
            title="Remember my choice"
            subtitle={
              vipPref.defaultApp
                ? `Opens ${CHANNELS.find((c) => c.id === vipPref.defaultApp)?.name ?? vipPref.defaultApp} from reminders`
                : rememberChoice
                  ? "The next app you pick becomes the default"
                  : "Ask every time"
            }
            trailing={
              <Toggle
                accessibilityLabel="Remember my choice"
                value={rememberChoice}
                onValueChange={() => void toggleRemember()}
              />
            }
          />
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: showCadence }}
            onPress={() => setShowCadence((prev) => !prev)}
            style={styles.cadenceHeader}
          >
            <Text style={[TYPE.body, styles.cadenceTitle, { color: colors.text }]}>Remind me</Text>
            <Text style={[TYPE.body, NUMERIC, { color: colors.textSecondary }]}>
              {formatVipCadenceLabel(vipPref)}
            </Text>
            <Ionicons
              name={showCadence ? "chevron-up" : "chevron-down"}
              size={16}
              color={colors.textTertiary}
            />
          </Pressable>
          {showCadence ? (
            <View style={[styles.cadence, { borderTopColor: colors.divider }]}>
              <View style={styles.chipRow}>
                {CADENCE_OPTIONS.map((opt) => (
                  <Chip
                    key={opt.id}
                    label={opt.shortLabel}
                    selected={vipPref.cadence === opt.id}
                    onPress={() => void updateCadence(opt.id)}
                  />
                ))}
              </View>
              <View style={styles.chipRow}>
                {VIP_TIME_PRESETS.map((preset) => (
                  <Chip
                    key={preset.label}
                    label={preset.label}
                    selected={vipPref.hour === preset.hour && vipPref.minute === preset.minute}
                    onPress={() => void updateTime(preset.hour, preset.minute)}
                  />
                ))}
              </View>
            </View>
          ) : null}
        </Section>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE.md,
    paddingLeft: SPACE.lg,
    paddingRight: SPACE.xs,
    paddingTop: SPACE.lg,
    paddingBottom: SPACE.md,
  },
  headerText: { flex: 1, gap: 2 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  name: { flexShrink: 1 },
  top: { marginBottom: SPACE.xl },
  topHint: { textAlign: "center", marginTop: 6 },
  empty: { marginBottom: SPACE.xl },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: SPACE.sm },
  cadenceHeader: {
    minHeight: HIT + 4,
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE.sm,
    paddingHorizontal: SPACE.lg,
  },
  cadenceTitle: { flex: 1 },
  cadence: {
    gap: SPACE.md,
    padding: SPACE.lg,
    borderTopWidth: HAIRLINE,
    borderBottomLeftRadius: RADIUS.md,
    borderBottomRightRadius: RADIUS.md,
  },
});
