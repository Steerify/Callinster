import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as IntentLauncher from "expo-intent-launcher";
import * as Linking from "expo-linking";
import React, { useEffect, useMemo, useState } from "react";
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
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
} from "../utils/vipPreferences";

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
  color: string;
  tint: string;
  requiresUsername?: boolean;
  usernameField?: string;
};

const CHANNELS: ChannelItem[] = [
  { id: "phone", name: "Phone", icon: "call", color: "#10B981", tint: "rgba(16,185,129,0.14)" },
  { id: "whatsapp", name: "WhatsApp", icon: "logo-whatsapp", color: "#25D366", tint: "rgba(37,211,102,0.14)" },
  { id: "whatsappbiz", name: "WA Business", icon: "briefcase", color: "#0F766E", tint: "rgba(15,118,110,0.14)" },
  { id: "telegram", name: "Telegram", icon: "paper-plane", color: "#229ED9", tint: "rgba(34,158,217,0.14)" },
  { id: "sms", name: "SMS", icon: "chatbubble-ellipses", color: "#6366F1", tint: "rgba(99,102,241,0.14)" },
  { id: "instagram", name: "Instagram", icon: "logo-instagram", color: "#C13584", tint: "rgba(193,53,132,0.14)", requiresUsername: true, usernameField: "instagramUsername" },
  { id: "facebook", name: "Facebook", icon: "logo-facebook", color: "#1877F3", tint: "rgba(24,119,243,0.14)", requiresUsername: true, usernameField: "facebookUsername" },
  { id: "snapchat", name: "Snapchat", icon: "logo-snapchat", color: "#CA8A04", tint: "rgba(234,179,8,0.15)", requiresUsername: true, usernameField: "snapchatUsername" },
  { id: "linkedin", name: "LinkedIn", icon: "logo-linkedin", color: "#0077B5", tint: "rgba(0,119,181,0.14)", requiresUsername: true, usernameField: "linkedinUsername" },
];

const AVATAR_COLORS = [
  "#7c3aed",
  "#091556",
  "#1940bd",
  "#0ea5e9",
  "#10b981",
  "#d97706",
  "#e11d48",
];

function getAvatarColor(name: string) {
  if (!name) return AVATAR_COLORS[0];
  return AVATAR_COLORS[name.charCodeAt(0) % AVATAR_COLORS.length];
}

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
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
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
      title: `Nice! Marked ${target.name.split(/\s+/)[0]} as reached`,
      subtitle: "Your warmth streak is updated.",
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

  const goldAccent = isDark ? "#FBBF24" : "#D97706";
  const ringColor = isVip ? warmth?.color ?? goldAccent : colors.primary;

  return (
    <Modal
      visible={Boolean(target)}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={[sStyles.backdrop, { backgroundColor: colors.overlay }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View
          style={[
            sStyles.sheet,
            {
              backgroundColor: colors.surface,
              borderTopColor: isVip ? goldAccent : colors.border,
              borderTopWidth: isVip ? 2 : 1,
              paddingBottom: Math.max(insets.bottom, 16) + 8,
            },
          ]}
        >
          <View style={[sStyles.handle, { backgroundColor: colors.border }]} />

          {/* Header */}
          <View style={sStyles.header}>
            <View style={[sStyles.avatarRing, { borderColor: ringColor }]}>
              <View style={[sStyles.avatar, { backgroundColor: getAvatarColor(target.name) }]}>
                <Text style={sStyles.avatarText}>
                  {(target.name || "?").charAt(0).toUpperCase()}
                </Text>
              </View>
            </View>

            <View style={{ flex: 1, paddingRight: 8 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <Text style={[sStyles.name, { color: colors.text }]} numberOfLines={1}>
                  {target.name}
                </Text>
                {isVip ? (
                  <View style={[sStyles.vipBadge, { backgroundColor: colors.tintGold }]}>
                    <Ionicons name="star" size={10} color={goldAccent} />
                    <Text style={[sStyles.vipBadgeText, { color: goldAccent }]}>VIP</Text>
                  </View>
                ) : null}
              </View>

              {phone ? (
                <Text style={[sStyles.phone, { color: colors.subtext }]} numberOfLines={1}>
                  {phone}
                </Text>
              ) : null}

              {warmth ? (
                <View style={sStyles.warmthRow}>
                  <View style={[sStyles.warmthDot, { backgroundColor: warmth.color }]} />
                  <Text style={[sStyles.warmthText, { color: colors.textSecondary }]}>
                    {warmth.label}
                    {warmth.reachedThisMonth > 0
                      ? ` · ${warmth.reachedThisMonth}× this month`
                      : ""}
                  </Text>
                </View>
              ) : null}
            </View>

            <TouchableOpacity
              onPress={onClose}
              style={[sStyles.closeBtn, { backgroundColor: colors.card }]}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="close" size={20} color={colors.subtext} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 430 }}>
            <Text style={[sStyles.sectionLabel, { color: colors.subtext }]}>
              Where would you like to reach out?
            </Text>

            {/* Recommended / Most used hero button */}
            {topChannel ? (
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => void launchChannel(topChannel)}
                style={[
                  sStyles.heroChannel,
                  {
                    backgroundColor: topChannel.tint,
                    borderColor: isVip ? `${goldAccent}66` : `${topChannel.color}55`,
                  },
                ]}
              >
                <View style={[sStyles.heroIcon, { backgroundColor: topChannel.color }]}>
                  <Ionicons name={topChannel.icon} size={20} color="#FFFFFF" />
                </View>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Text style={[sStyles.heroName, { color: colors.text }]}>
                      {topChannel.name}
                    </Text>
                    <View style={[sStyles.recPill, { backgroundColor: colors.tintGold }]}>
                      <Ionicons name="sparkles" size={9} color={goldAccent} />
                      <Text style={{ color: goldAccent, fontSize: 10, fontWeight: "800" }}>
                        {vipPref.defaultApp === topChannel.id ? "DEFAULT" : "MOST USED"}
                      </Text>
                    </View>
                  </View>
                  <Text style={{ color: colors.subtext, fontSize: 12, marginTop: 2 }}>
                    Tap to connect immediately
                  </Text>
                </View>
                <Ionicons name="arrow-forward-circle" size={26} color={topChannel.color} />
              </TouchableOpacity>
            ) : null}

            {/* 2-column visual channel grid */}
            {gridChannels.length > 0 ? (
              <View style={sStyles.grid}>
                {gridChannels.map((ch) => (
                  <TouchableOpacity
                    key={ch.id}
                    activeOpacity={0.82}
                    onPress={() => void launchChannel(ch)}
                    style={[
                      sStyles.gridTile,
                      { backgroundColor: colors.card, borderColor: colors.border },
                    ]}
                  >
                    <View style={[sStyles.tileIcon, { backgroundColor: ch.tint }]}>
                      <Ionicons name={ch.icon} size={18} color={ch.color} />
                    </View>
                    <Text style={[sStyles.tileLabel, { color: colors.text }]} numberOfLines={1}>
                      {ch.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : visibleChannels.length === 0 ? (
              <View style={[sStyles.emptyBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Ionicons name="call-outline" size={22} color={colors.subtext} />
                <Text style={{ color: colors.subtext, fontSize: 13, flex: 1 }}>
                  No phone number or social handles saved for this contact yet.
                </Text>
              </View>
            ) : null}

            {/* Quick habit chips */}
            <View style={sStyles.chipRow}>
              <TouchableOpacity
                onPress={() => void handleSnooze(15)}
                style={[sStyles.habitChip, { backgroundColor: colors.card, borderColor: colors.border }]}
              >
                <Ionicons name="time-outline" size={14} color={colors.textSecondary} />
                <Text style={[sStyles.habitChipText, { color: colors.textSecondary }]}>
                  Snooze 15m
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => void handleSnooze(60)}
                style={[sStyles.habitChip, { backgroundColor: colors.card, borderColor: colors.border }]}
              >
                <Ionicons name="alarm-outline" size={14} color={colors.textSecondary} />
                <Text style={[sStyles.habitChipText, { color: colors.textSecondary }]}>
                  Snooze 1h
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => void handleAlreadySpoke()}
                style={[
                  sStyles.habitChip,
                  {
                    backgroundColor: "rgba(16,185,129,0.12)",
                    borderColor: "rgba(16,185,129,0.32)",
                  },
                ]}
              >
                <Ionicons name="checkmark-done" size={14} color="#10B981" />
                <Text style={[sStyles.habitChipText, { color: "#10B981" }]}>
                  Already spoke
                </Text>
              </TouchableOpacity>
            </View>

            {/* VIP Controls: Always remember + Reminder cadence */}
            {isVip && contactId ? (
              <View style={[sStyles.vipControls, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <TouchableOpacity
                  onPress={() => void toggleRemember()}
                  style={sStyles.controlRow}
                  activeOpacity={0.8}
                >
                  <View style={[sStyles.controlIcon, { backgroundColor: colors.tintPrimary }]}>
                    <Ionicons
                      name={rememberChoice ? "flash" : "help-circle-outline"}
                      size={16}
                      color={colors.primary}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.text, fontSize: 13.5, fontWeight: "700" }}>
                      Remember my choice
                    </Text>
                    <Text style={{ color: colors.subtext, fontSize: 11.5, marginTop: 1 }}>
                      {vipPref.defaultApp
                        ? `Auto-opens ${CHANNELS.find((c) => c.id === vipPref.defaultApp)?.name ?? vipPref.defaultApp} on tap`
                        : rememberChoice
                          ? "Next channel you tap becomes default"
                          : "Always show this sheet when reminding"}
                    </Text>
                  </View>
                  <View
                    style={[
                      sStyles.switchTrack,
                      {
                        backgroundColor: rememberChoice ? colors.primary : isDark ? "#283464" : "#CBD5E1",
                      },
                    ]}
                  >
                    <View
                      style={[
                        sStyles.switchThumb,
                        { transform: [{ translateX: rememberChoice ? 16 : 2 }] },
                      ]}
                    />
                  </View>
                </TouchableOpacity>

                <View style={[sStyles.divider, { backgroundColor: colors.divider }]} />

                <TouchableOpacity
                  onPress={() => setShowCadence((prev) => !prev)}
                  style={sStyles.controlRow}
                  activeOpacity={0.8}
                >
                  <View style={[sStyles.controlIcon, { backgroundColor: colors.tintGold }]}>
                    <Ionicons name="repeat" size={16} color={goldAccent} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.text, fontSize: 13.5, fontWeight: "700" }}>
                      VIP reminder cadence
                    </Text>
                    <Text style={{ color: goldAccent, fontSize: 11.5, fontWeight: "600", marginTop: 1 }}>
                      {formatVipCadenceLabel(vipPref)}
                    </Text>
                  </View>
                  <Ionicons
                    name={showCadence ? "chevron-up" : "chevron-down"}
                    size={18}
                    color={colors.subtext}
                  />
                </TouchableOpacity>

                {showCadence ? (
                  <View style={{ marginTop: 10 }}>
                    <View style={sStyles.cadenceRow}>
                      {CADENCE_OPTIONS.map((opt) => {
                        const active = vipPref.cadence === opt.id;
                        return (
                          <TouchableOpacity
                            key={opt.id}
                            onPress={() => void updateCadence(opt.id)}
                            style={[
                              sStyles.cadencePill,
                              {
                                backgroundColor: active ? goldAccent : colors.surface,
                                borderColor: active ? goldAccent : colors.border,
                              },
                            ]}
                          >
                            <Text
                              style={{
                                color: active ? "#FFFFFF" : colors.textSecondary,
                                fontSize: 12,
                                fontWeight: "700",
                              }}
                            >
                              {opt.shortLabel}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                    <View style={[sStyles.cadenceRow, { marginTop: 8 }]}>
                      {VIP_TIME_PRESETS.map((preset) => {
                        const active = vipPref.hour === preset.hour && vipPref.minute === preset.minute;
                        return (
                          <TouchableOpacity
                            key={preset.label}
                            onPress={() => void updateTime(preset.hour, preset.minute)}
                            style={[
                              sStyles.cadencePill,
                              {
                                backgroundColor: active ? colors.primary : colors.surface,
                                borderColor: active ? colors.primary : colors.border,
                              },
                            ]}
                          >
                            <Text
                              style={{
                                color: active ? "#FFFFFF" : colors.textSecondary,
                                fontSize: 11.5,
                                fontWeight: "700",
                              }}
                            >
                              {preset.label}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                ) : null}
              </View>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const sStyles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "flex-end",
  },
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 18,
    paddingTop: 10,
    maxHeight: "88%",
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: "center",
    marginBottom: 14,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 14,
  },
  avatarRing: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 2.5,
    padding: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  avatar: {
    width: "100%",
    height: "100%",
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    color: "#FFFFFF",
    fontSize: 21,
    fontWeight: "800",
  },
  name: {
    fontSize: 18,
    fontWeight: "800",
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  vipBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 99,
  },
  vipBadgeText: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  phone: {
    fontSize: 12.5,
    marginTop: 1,
  },
  warmthRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 4,
  },
  warmthDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  warmthText: {
    fontSize: 12,
    fontWeight: "600",
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 10,
  },
  heroChannel: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 13,
    borderRadius: 16,
    borderWidth: 1.5,
    marginBottom: 10,
  },
  heroIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  heroName: {
    fontSize: 15.5,
    fontWeight: "800",
  },
  recPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 99,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 12,
  },
  gridTile: {
    width: "48.5%",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 14,
    borderWidth: 1,
  },
  tileIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  tileLabel: {
    fontSize: 13.5,
    fontWeight: "700",
    flex: 1,
  },
  emptyBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 12,
  },
  chipRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 12,
    flexWrap: "wrap",
  },
  habitChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 99,
    borderWidth: 1,
  },
  habitChipText: {
    fontSize: 12,
    fontWeight: "700",
  },
  vipControls: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    marginBottom: 8,
  },
  controlRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  controlIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 10,
  },
  switchTrack: {
    width: 40,
    height: 24,
    borderRadius: 12,
    justifyContent: "center",
  },
  switchThumb: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#FFFFFF",
  },
  cadenceRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  cadencePill: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
});
