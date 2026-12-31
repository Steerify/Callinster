import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as IntentLauncher from "expo-intent-launcher";
import * as Linking from "expo-linking";
import * as React from "react";
import { useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  LayoutAnimation,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  UIManager,
  View,
} from "react-native";
import { DrawerGestureContext } from "react-native-drawer-layout";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { HAIRLINE, NUMERIC, SPACE, SWIPE, TYPE } from "../constants/theme";
import { useDialog } from "../contexts/DialogContext";
import { useTheme } from "../contexts/ThemeContext";
import { MyContact, WeeklyPreferences } from "../types/callinster";
import { recordInteraction } from "../utils/userInsights";
import { Avatar, Button, Chip, IconButton, Input, ListRow, Section, Sheet } from "./ui";

if (
  Platform.OS === "android" &&
  UIManager.setLayoutAnimationEnabledExperimental
) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

interface ContactProps {
  contact: MyContact;
  onDelete?: () => void;
  swipeRightLabel?: string;
  swipeRightIcon?: keyof typeof Ionicons.glyphMap;
  swipeRightColor?: string;
  showHeart?: boolean;
  onFavorite?: (contact: MyContact, nowFavorite: boolean) => void;
  isImportant?: boolean;
  onToggleImportant?: (contact: MyContact) => void;
  onSchedule?: (contact: MyContact) => void;
  showFavoriteBadge?: boolean;
  weeklyPreferences: WeeklyPreferences;
  warmthLabel?: string;
  warmthColor?: string;
  cadenceLabel?: string;
  onReachOut?: (contact: MyContact) => void;
  /** Hides the hairline on the final row of a group. */
  last?: boolean;
}

const MAX_SWIPE_DISTANCE = 112;
const SWIPE_TRIGGER_DISTANCE = 52;
const SWIPE_FLICK_DISTANCE = 24;
const SWIPE_FLICK_VELOCITY = 350;
const SWIPE_SPRING_CONFIG = {
  damping: 22,
  stiffness: 280,
  mass: 0.8,
  overshootClamping: true,
};

const PLATFORMS: { name: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { name: "Call", icon: "call-outline" },
  { name: "WhatsApp", icon: "logo-whatsapp" },
  { name: "WhatsApp Business", icon: "logo-whatsapp" },
  { name: "Telegram", icon: "paper-plane-outline" },
  { name: "Facebook", icon: "logo-facebook" },
  { name: "Instagram", icon: "logo-instagram" },
  { name: "Snapchat", icon: "logo-snapchat" },
  { name: "TikTok", icon: "logo-tiktok" },
  { name: "YouTube", icon: "logo-youtube" },
  { name: "LinkedIn", icon: "logo-linkedin" },
];

const USERNAME_PLATFORMS = new Set([
  "Facebook",
  "Instagram",
  "Snapchat",
  "TikTok",
  "YouTube",
  "LinkedIn",
]);

function sanitizeUsername(username: string) {
  return username.replace(/[^a-zA-Z0-9._-]/g, "");
}

function formatPhoneNumber(number: string) {
  let num = number.replace(/[^\d+]/g, "");
  if (num.startsWith("0") && num.length >= 8) {
    num = "+234" + num.slice(1);
  } else if (!num.startsWith("+")) {
    num = "+" + num;
  }
  return num;
}

export default function Contact({
  contact,
  onDelete,
  swipeRightLabel = "Skip",
  swipeRightIcon = "swap-horizontal",
  swipeRightColor = SWIPE.skip,
  showHeart = false,
  onFavorite,
  isImportant = false,
  onToggleImportant,
  onSchedule,
  showFavoriteBadge = false,
  weeklyPreferences,
  warmthLabel,
  warmthColor,
  cadenceLabel,
  onReachOut,
  last = false,
}: ContactProps) {
  const { colors } = useTheme();
  const { showDialog, showConfirm, showToast } = useDialog();
  const [isFavorite, setIsFavorite] = useState(false);
  const [usernames, setUsernames] = useState<Record<string, string>>({});
  const [connectModalVisible, setConnectModalVisible] = useState(false);
  const [selectedNumber, setSelectedNumber] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [editUsernameModal, setEditUsernameModal] = useState<null | {
    platform: string;
    field: string;
  }>(null);
  const [usernameInput, setUsernameInput] = useState("");
  const [usernameError, setUsernameError] = useState("");
  const translateX = useSharedValue(0);
  const drawerGesture = useContext(DrawerGestureContext);

  const getCurrentDayPreferences = () => {
    const day = new Date()
      .toLocaleDateString("en-US", { weekday: "long" })
      .toLowerCase() as keyof WeeklyPreferences;
    return weeklyPreferences?.[day] || { calls: true, messages: true };
  };

  useEffect(() => {
    let mounted = true;
    const loadMeta = async () => {
      try {
        const [favRaw, usernamesRaw] = await Promise.all([
          AsyncStorage.getItem("favoriteContacts"),
          AsyncStorage.getItem(`usernames_${contact.id}`),
        ]);
        if (!mounted) return;
        if (favRaw) {
          const favs = JSON.parse(favRaw) as { id: string }[];
          setIsFavorite(favs.some((fav) => fav.id === contact.id));
        } else {
          setIsFavorite(false);
        }
        if (usernamesRaw) {
          setUsernames(JSON.parse(usernamesRaw));
        } else {
          setUsernames({});
        }
      } catch (error) {
        console.error("Failed loading contact metadata:", error);
      }
    };
    loadMeta();
    return () => {
      mounted = false;
    };
  }, [contact.id, showHeart]);

  const toggleExpand = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpanded((prev) => !prev);
  };

  const handleFavorite = useCallback(async () => {
    const data = await AsyncStorage.getItem("favoriteContacts");
    let favs: MyContact[] = data ? JSON.parse(data) : [];
    const nextFavorite = !isFavorite;
    if (isFavorite) {
      favs = favs.filter((fav) => fav.id !== contact.id);
    } else if (!favs.some((fav) => fav.id === contact.id)) {
      favs.push(contact);
    }
    await AsyncStorage.setItem("favoriteContacts", JSON.stringify(favs));
    setIsFavorite(nextFavorite);
    onFavorite?.(contact, nextFavorite);
  }, [contact, isFavorite, onFavorite]);

  const triggerLeftSwipeAction = useCallback(() => {
    if (showHeart && onFavorite) {
      void handleFavorite();
    } else if (onToggleImportant) {
      onToggleImportant(contact);
    } else if (onFavorite) {
      void handleFavorite();
    }
  }, [contact, handleFavorite, onFavorite, onToggleImportant, showHeart]);

  const triggerRightSwipeAction = useCallback(() => {
    onDelete?.();
  }, [onDelete]);

  const canSwipeLeft = Boolean((showHeart && onFavorite) || onToggleImportant || onFavorite);
  const canSwipeRight = Boolean(onDelete);

  const panGesture = useMemo(() => {
    let gesture = Gesture.Pan()
      .enabled(canSwipeLeft || canSwipeRight)
      .activeOffsetX([-8, 8])
      .failOffsetY([-12, 12])
      .onUpdate((event) => {
        "worklet";
        const minX = canSwipeLeft ? -MAX_SWIPE_DISTANCE : 0;
        const maxX = canSwipeRight ? MAX_SWIPE_DISTANCE : 0;
        translateX.value = Math.max(minX, Math.min(maxX, event.translationX));
      })
      .onEnd((event, success) => {
        "worklet";
        if (!success) return;
        const swipedRight =
          canSwipeRight &&
          (event.translationX >= SWIPE_TRIGGER_DISTANCE ||
            (event.translationX >= SWIPE_FLICK_DISTANCE &&
              event.velocityX >= SWIPE_FLICK_VELOCITY));
        const swipedLeft =
          canSwipeLeft &&
          (event.translationX <= -SWIPE_TRIGGER_DISTANCE ||
            (event.translationX <= -SWIPE_FLICK_DISTANCE &&
              event.velocityX <= -SWIPE_FLICK_VELOCITY));

        if (swipedRight) {
          scheduleOnRN(triggerRightSwipeAction);
        } else if (swipedLeft) {
          scheduleOnRN(triggerLeftSwipeAction);
        }
      })
      .onFinalize(() => {
        "worklet";
        translateX.value = withSpring(0, SWIPE_SPRING_CONFIG);
      });

    if (drawerGesture) {
      gesture = gesture.blocksExternalGesture(drawerGesture);
    }
    return gesture;
  }, [
    canSwipeLeft,
    canSwipeRight,
    drawerGesture,
    translateX,
    triggerLeftSwipeAction,
    triggerRightSwipeAction,
  ]);

  const cardAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const deleteBgStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [0, 6], [0, 1], Extrapolation.CLAMP),
  }));

  const deleteContentStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [6, SWIPE_TRIGGER_DISTANCE], [0.65, 1], Extrapolation.CLAMP),
    transform: [
      {
        scale: interpolate(
          translateX.value,
          [0, SWIPE_TRIGGER_DISTANCE, MAX_SWIPE_DISTANCE],
          [0.85, 1.05, 1.12],
          Extrapolation.CLAMP
        ),
      },
    ],
  }));

  const saveBgStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [-6, 0], [1, 0], Extrapolation.CLAMP),
  }));

  const saveContentStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [-SWIPE_TRIGGER_DISTANCE, -6], [1, 0.65], Extrapolation.CLAMP),
    transform: [
      {
        scale: interpolate(
          translateX.value,
          [-MAX_SWIPE_DISTANCE, -SWIPE_TRIGGER_DISTANCE, 0],
          [1.12, 1.05, 0.85],
          Extrapolation.CLAMP
        ),
      },
    ],
  }));

  const getSavedUsername = (field: string): string => {
    return usernames[field] || (contact as Record<string, any>)[field] || "";
  };

  const openSocialMedia = async (platform: string, phoneNumber: string) => {
    const dayPrefs = getCurrentDayPreferences();
    const isCallPlatform = platform === "Call" || platform === "phone";
    if (isCallPlatform && !dayPrefs.calls) {
      showDialog({
        title: "Calls paused today",
        message: "Calls are turned off for today in Weekly Preferences.",
        tone: "warning",
      });
      return;
    }
    if (!isCallPlatform && !dayPrefs.messages) {
      showDialog({
        title: "Messages paused today",
        message: "Messages are turned off for today in Weekly Preferences.",
        tone: "warning",
      });
      return;
    }

    // Learn who the user actually reaches out to, and how (used by AI reminders).
    void recordInteraction(contact, platform);

    const rawDigits = phoneNumber.replace(/[^\d+]/g, "");
    const e164 = formatPhoneNumber(phoneNumber);
    const e164Digits = e164.replace(/\+/g, "");
    let url = "";

    switch (platform) {
      case "Call":
        url = `tel:${rawDigits}`;
        break;
      case "WhatsApp":
      case "WhatsApp Business": {
        const isBiz = platform === "WhatsApp Business";
        if (Platform.OS === "android") {
          // wa.me and whatsapp:// are claimed by BOTH apps, so Android opens whichever is
          // default. Target the exact package so each button opens its own app.
          const packageName = isBiz ? "com.whatsapp.w4b" : "com.whatsapp";
          try {
            await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
              data: `whatsapp://send?phone=${e164Digits}`,
              packageName,
            });
            setConnectModalVisible(false);
          } catch {
            showDialog({
              title: `${platform} not installed`,
              message: `Install ${platform} to use this option.`,
              tone: "warning",
              actions: [
                { text: "Cancel", style: "cancel" },
                {
                  text: "Install",
                  onPress: () => {
                    void Linking.openURL(
                      `https://play.google.com/store/apps/details?id=${packageName}`
                    );
                  },
                },
              ],
            });
          }
          return;
        }
        url = isBiz
          ? `whatsapp-smb://send?phone=${e164Digits}`
          : `https://wa.me/${e164Digits}`;
        break;
      }
      case "Telegram":
        url = `https://t.me/${e164}`;
        break;
      case "Facebook": {
        const u = getSavedUsername("facebookUsername");
        if (!u) {
          setUsernameInput("");
          setEditUsernameModal({ platform: "Facebook", field: "facebookUsername" });
          return;
        }
        url = `https://www.facebook.com/${sanitizeUsername(u)}`;
        break;
      }
      case "Instagram": {
        const u = getSavedUsername("instagramUsername");
        if (!u) {
          setUsernameInput("");
          setEditUsernameModal({ platform: "Instagram", field: "instagramUsername" });
          return;
        }
        url = `https://www.instagram.com/${sanitizeUsername(u)}`;
        break;
      }
      case "Snapchat": {
        const u = getSavedUsername("snapchatUsername");
        if (!u) {
          setUsernameInput("");
          setEditUsernameModal({ platform: "Snapchat", field: "snapchatUsername" });
          return;
        }
        url = `https://www.snapchat.com/add/${sanitizeUsername(u)}`;
        break;
      }
      case "TikTok": {
        const u = getSavedUsername("tiktokUsername");
        if (!u) {
          setUsernameInput("");
          setEditUsernameModal({ platform: "TikTok", field: "tiktokUsername" });
          return;
        }
        url = `https://www.tiktok.com/@${sanitizeUsername(u)}`;
        break;
      }
      case "YouTube": {
        const u = getSavedUsername("youtubeUsername");
        if (!u) {
          setUsernameInput("");
          setEditUsernameModal({ platform: "YouTube", field: "youtubeUsername" });
          return;
        }
        url = `https://www.youtube.com/@${sanitizeUsername(u)}`;
        break;
      }
      case "LinkedIn": {
        const u = getSavedUsername("linkedinUsername");
        if (!u) {
          setUsernameInput("");
          setEditUsernameModal({ platform: "LinkedIn", field: "linkedinUsername" });
          return;
        }
        url = `https://www.linkedin.com/in/${sanitizeUsername(u)}`;
        break;
      }
      default:
        return;
    }

    try {
      await Linking.openURL(url);
      setConnectModalVisible(false);
    } catch {
      showDialog({
        title: "Unable to open",
        message: `Could not open ${platform} on this device.`,
        tone: "error",
      });
    }
  };

  const handleSaveUsername = async () => {
    if (!editUsernameModal) return;
    setUsernameError("");
    if (!usernameInput.trim()) {
      setUsernameError("Username cannot be empty");
      return;
    }
    if (
      editUsernameModal.platform === "Instagram" &&
      !/^[\w.](?!.*?\.{2})[\w.]{1,28}[\w]$/.test(usernameInput.trim())
    ) {
      setUsernameError("Invalid Instagram username format");
      return;
    }

    const sanitized = sanitizeUsername(usernameInput.trim());
    const key = `usernames_${contact.id}`;
    const updatedUsernames = { ...usernames, [editUsernameModal.field]: sanitized };
    setUsernames(updatedUsernames);
    await AsyncStorage.setItem(key, JSON.stringify(updatedUsernames));

    const targetPlatform = editUsernameModal.platform;
    setEditUsernameModal(null);
    setUsernameInput("");
    showToast({
      title: `${targetPlatform} username saved`,
      tone: "success",
    });
    if (selectedNumber) {
      setTimeout(() => openSocialMedia(targetPlatform, selectedNumber), 250);
    }
  };

  const handleEditUsername = async () => {
    if (!editUsernameModal) return;
    const existingUsername = getSavedUsername(editUsernameModal.field);
    if (existingUsername && !usernameInput.trim()) {
      showConfirm({
        title: "Remove username?",
        message: `Delete the saved ${editUsernameModal.platform} username for ${contact.name}?`,
        confirmText: "Delete",
        destructive: true,
        onConfirm: async () => {
          const updated = { ...usernames };
          delete updated[editUsernameModal.field];
          setUsernames(updated);
          await AsyncStorage.setItem(
            `usernames_${contact.id}`,
            JSON.stringify(updated)
          );
          setEditUsernameModal(null);
          setUsernameInput("");
        },
      });
      return;
    }
    await handleSaveUsername();
  };

  const closeUsernameEditor = () => {
    setEditUsernameModal(null);
    setUsernameInput("");
    setUsernameError("");
  };

  const savedEditorUsername = editUsernameModal ? getSavedUsername(editUsernameModal.field) : "";
  const phoneNumbers = contact.phoneNumbers ?? [];
  const status = [warmthLabel, cadenceLabel].filter(Boolean).join(" · ");

  return (
    <View>
      <View style={styles.swipeActions} pointerEvents="none">
        {onDelete ? (
          <Animated.View
            style={[styles.swipeAction, { backgroundColor: swipeRightColor }, deleteBgStyle]}
          >
            <Animated.View style={[styles.swipeActionInner, deleteContentStyle]}>
              <Ionicons name={swipeRightIcon} size={20} color={SWIPE.text} />
              <Text style={styles.swipeActionText}>{swipeRightLabel}</Text>
            </Animated.View>
          </Animated.View>
        ) : (
          <View />
        )}
        {showHeart || onToggleImportant ? (
          <Animated.View
            style={[styles.swipeAction, { backgroundColor: SWIPE.save }, saveBgStyle]}
          >
            <Animated.View style={[styles.swipeActionInner, saveContentStyle]}>
              <Ionicons
                name={
                  showHeart
                    ? isFavorite
                      ? "heart-dislike-outline"
                      : "heart-outline"
                    : isImportant
                      ? "star"
                      : "star-outline"
                }
                size={20}
                color={SWIPE.text}
              />
              <Text style={styles.swipeActionText}>
                {showHeart
                  ? isFavorite
                    ? "Unfavorite"
                    : "Favorite"
                  : isImportant
                    ? "Remove VIP"
                    : "Add VIP"}
              </Text>
            </Animated.View>
          </Animated.View>
        ) : (
          <View />
        )}
      </View>

      <GestureDetector gesture={panGesture}>
        <Animated.View style={[cardAnimatedStyle, { backgroundColor: colors.surface }]}>
          <View style={styles.row}>
            <Pressable
              onPress={toggleExpand}
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              accessibilityLabel={`${contact.name}${isImportant ? ", VIP" : ""}`}
              accessibilityHint="Shows ways to get in touch"
              style={styles.rowMain}
            >
              <Avatar name={contact.name} size={44} />
              <View style={styles.rowText}>
                <View style={styles.nameRow}>
                  <Text
                    style={[TYPE.bodyStrong, styles.name, { color: colors.text }]}
                    numberOfLines={1}
                  >
                    {contact.name}
                  </Text>
                  {showFavoriteBadge && isFavorite && !isImportant ? (
                    <Ionicons
                      name="heart"
                      size={13}
                      color={colors.textTertiary}
                      accessibilityLabel="Favorite"
                    />
                  ) : null}
                </View>
                {status ? (
                  <Text
                    style={[TYPE.footnote, NUMERIC, { color: warmthColor ?? colors.textSecondary }]}
                    numberOfLines={1}
                  >
                    {status}
                  </Text>
                ) : phoneNumbers.length > 0 ? (
                  <Text
                    style={[TYPE.footnote, NUMERIC, { color: colors.textSecondary }]}
                    numberOfLines={1}
                  >
                    {phoneNumbers[0].number}
                  </Text>
                ) : null}
              </View>
            </Pressable>

            {onReachOut ? (
              <IconButton
                icon="call-outline"
                color={colors.primary}
                onPress={() => onReachOut(contact)}
                accessibilityLabel={`Reach out to ${contact.name}`}
              />
            ) : null}
            {onSchedule && phoneNumbers[0] ? (
              <IconButton
                icon="alarm-outline"
                onPress={() => onSchedule(contact)}
                accessibilityLabel={`Schedule a call with ${contact.name}`}
              />
            ) : null}
            {onToggleImportant ? (
              <IconButton
                icon={isImportant ? "star" : "star-outline"}
                color={isImportant ? colors.vip : undefined}
                onPress={() => onToggleImportant(contact)}
                accessibilityLabel={
                  isImportant ? `Remove ${contact.name} from VIPs` : `Mark ${contact.name} as VIP`
                }
              />
            ) : null}
          </View>

          {expanded ? (
            <View style={styles.expanded}>
              {phoneNumbers.length > 0 ? (
                phoneNumbers.map((phone, idx) => (
                  <View key={`${phone.number}-${idx}`} style={styles.phoneBlock}>
                    {phoneNumbers.length > 1 || status ? (
                      <Text style={[TYPE.footnote, NUMERIC, { color: colors.textSecondary }]}>
                        {phone.number}
                      </Text>
                    ) : null}
                    <View style={styles.actions}>
                      {(["Call", "WhatsApp", "Telegram"] as const).map((platform) => (
                        <Chip
                          key={platform}
                          label={platform}
                          onPress={() => void openSocialMedia(platform, phone.number)}
                          style={styles.action}
                        />
                      ))}
                      <Chip
                        label="More"
                        onPress={() => {
                          setSelectedNumber(phone.number);
                          setConnectModalVisible(true);
                        }}
                        style={styles.action}
                      />
                    </View>
                  </View>
                ))
              ) : (
                <Text style={[TYPE.footnote, { color: colors.textSecondary }]}>
                  No phone number saved
                </Text>
              )}
            </View>
          ) : null}
          {last ? null : <View style={[styles.hairline, { backgroundColor: colors.divider }]} />}
        </Animated.View>
      </GestureDetector>

      <Sheet
        visible={connectModalVisible && !editUsernameModal}
        onClose={() => setConnectModalVisible(false)}
        title={contact.name}
        subtitle={selectedNumber ?? undefined}
      >
        <Section>
          {PLATFORMS.map(({ name: platform, icon }, idx) => {
            const field = `${platform.toLowerCase()}Username`;
            const needsUsername = USERNAME_PLATFORMS.has(platform);
            const savedUsername = needsUsername ? getSavedUsername(field) : "";
            return (
              <ListRow
                key={platform}
                icon={icon}
                title={platform}
                subtitle={savedUsername ? `@${savedUsername}` : undefined}
                subtitleLines={1}
                last={idx === PLATFORMS.length - 1}
                onPress={() => {
                  if (selectedNumber) void openSocialMedia(platform, selectedNumber);
                }}
                trailing={
                  needsUsername ? (
                    <Button
                      compact
                      variant="plain"
                      label={savedUsername ? "Edit" : "Add"}
                      accessibilityLabel={`${savedUsername ? "Edit" : "Add"} ${platform} username`}
                      onPress={() => {
                        setUsernameInput(savedUsername);
                        setEditUsernameModal({ platform, field });
                      }}
                      style={styles.usernameButton}
                    />
                  ) : undefined
                }
              />
            );
          })}
        </Section>
      </Sheet>

      <Sheet
        visible={Boolean(editUsernameModal)}
        onClose={closeUsernameEditor}
        title={`${editUsernameModal?.platform ?? ""} username`}
        subtitle={contact.name}
        footer={
          <Button
            label={savedEditorUsername && !usernameInput.trim() ? "Remove username" : "Save"}
            variant={savedEditorUsername && !usernameInput.trim() ? "danger" : "primary"}
            onPress={() => void handleEditUsername()}
          />
        }
      >
        <Input
          label="Username"
          value={usernameInput}
          onChangeText={(value) => {
            setUsernameInput(value);
            setUsernameError("");
          }}
          error={usernameError || undefined}
          autoCapitalize="none"
          autoCorrect={false}
        />
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  swipeActions: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  swipeAction: { width: MAX_SWIPE_DISTANCE, alignItems: "center", justifyContent: "center" },
  swipeActionInner: { alignItems: "center", justifyContent: "center", gap: SPACE.xs },
  swipeActionText: { ...TYPE.label, color: SWIPE.text },
  row: { flexDirection: "row", alignItems: "center", paddingRight: SPACE.xs },
  rowMain: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE.md,
    minHeight: 68,
    paddingLeft: SPACE.lg,
    paddingVertical: SPACE.md,
  },
  rowText: { flex: 1, gap: 2 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  name: { flexShrink: 1 },
  expanded: { paddingHorizontal: SPACE.lg, paddingBottom: SPACE.lg, gap: SPACE.md },
  phoneBlock: { gap: SPACE.sm },
  actions: { flexDirection: "row", gap: SPACE.sm },
  action: { flexGrow: 1, minHeight: 44, paddingHorizontal: SPACE.sm },
  usernameButton: { marginVertical: -SPACE.md, marginRight: -SPACE.lg },
  // Lines up with the name, past the avatar.
  hairline: { height: HAIRLINE, marginLeft: SPACE.lg + 44 + SPACE.md },
});
