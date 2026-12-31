import {
  Entypo,
  Feather,
  FontAwesome,
  FontAwesome5,
  Ionicons,
} from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as IntentLauncher from "expo-intent-launcher";
import * as Linking from "expo-linking";
import * as React from "react";
import { useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  KeyboardAvoidingView,
  LayoutAnimation,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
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
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { COLORS } from "../constants/theme";
import { useDialog } from "../contexts/DialogContext";
import { useTheme } from "../contexts/ThemeContext";
import { MyContact, WeeklyPreferences } from "../types/callinster";
import { recordInteraction } from "../utils/userInsights";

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

const AVATAR_PALETTE = [
  "#7c3aed",
  "#091556",
  "#1940bd",
  "#0ea5e9",
  "#10b981",
  "#f59e0b",
  "#ef4444",
  "#8b5cf6",
  "#06b6d4",
  "#ec4899",
];

function getAvatarColor(name: string): string {
  if (!name) return AVATAR_PALETTE[0];
  return AVATAR_PALETTE[name.charCodeAt(0) % AVATAR_PALETTE.length];
}

const PLATFORM_ICONS: Record<string, React.ReactNode> = {
  Call: <Ionicons name="call" size={20} color="#48BB78" style={{ marginRight: 10 }} />,
  WhatsApp: <FontAwesome name="whatsapp" size={20} color="#25D366" style={{ marginRight: 10 }} />,
  "WhatsApp Business": <FontAwesome5 name="whatsapp" size={20} color="#128C7E" style={{ marginRight: 10 }} />,
  Telegram: <FontAwesome name="telegram" size={20} color="#229ED9" style={{ marginRight: 10 }} />,
  Facebook: <FontAwesome name="facebook" size={20} color="#1877F3" style={{ marginRight: 10 }} />,
  Instagram: <Entypo name="instagram" size={20} color="#C13584" style={{ marginRight: 10 }} />,
  Snapchat: <FontAwesome5 name="snapchat-ghost" size={20} color="#EAB308" style={{ marginRight: 10 }} />,
  TikTok: <FontAwesome5 name="tiktok" size={20} color="#64748B" style={{ marginRight: 10 }} />,
  YouTube: <Feather name="youtube" size={20} color="#FF0000" style={{ marginRight: 10 }} />,
  LinkedIn: <Feather name="linkedin" size={20} color="#0077B5" style={{ marginRight: 10 }} />,
};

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
  swipeRightColor = "#475569",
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
}: ContactProps) {
  const { colors } = useTheme();
  const { showDialog, showConfirm, showToast } = useDialog();
  const insets = useSafeAreaInsets();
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

  const avatarColor = getAvatarColor(contact.name);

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

  return (
    <View style={cStyles.swipeContainer}>
      <View style={cStyles.swipeActions} pointerEvents="none">
        {onDelete ? (
          <Animated.View
            style={[
              cStyles.swipeAction,
              { backgroundColor: swipeRightColor, alignSelf: "stretch" },
              deleteBgStyle,
            ]}
          >
            <Animated.View style={[cStyles.swipeActionInner, deleteContentStyle]}>
              <Ionicons name={swipeRightIcon} size={18} color="#FFFFFF" />
              <Text style={cStyles.swipeActionText}>{swipeRightLabel}</Text>
            </Animated.View>
          </Animated.View>
        ) : (
          <View />
        )}
        {showHeart || onToggleImportant ? (
          <Animated.View style={[cStyles.swipeAction, cStyles.saveSwipeAction, saveBgStyle]}>
            <Animated.View style={[cStyles.swipeActionInner, saveContentStyle]}>
              <Ionicons
                name={showHeart ? (isFavorite ? "heart-dislike" : "heart") : isImportant ? "star-outline" : "star"}
                size={18}
                color="#FFFFFF"
              />
              <Text style={cStyles.swipeActionText}>
                {showHeart ? (isFavorite ? "Unfavorite" : "Favorite") : isImportant ? "Unpin VIP" : "VIP"}
              </Text>
            </Animated.View>
          </Animated.View>
        ) : (
          <View />
        )}
      </View>
      <GestureDetector gesture={panGesture}>
        <Animated.View style={cardAnimatedStyle}>
          <TouchableOpacity
            activeOpacity={1}
            onPress={toggleExpand}
            style={[
              cStyles.card,
              {
                backgroundColor: colors.surface,
                borderColor: isImportant ? COLORS.gold : colors.border,
                borderWidth: isImportant ? 1.5 : 1,
                shadowColor: colors.primary,
              },
            ]}
          >
            <View style={cStyles.row}>
              <View style={[cStyles.avatar, { backgroundColor: avatarColor }]}>
                <Text style={cStyles.avatarText}>
                  {(contact.name || "?").charAt(0).toUpperCase()}
                </Text>
              </View>

              <View style={{ flex: 1, paddingRight: 8 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Text style={[cStyles.name, { color: colors.text }]} numberOfLines={1}>
                    {contact.name}
                  </Text>
                  {isImportant ? (
                    <View style={[cStyles.miniBadge, { backgroundColor: colors.tintGold }]}>
                      <Ionicons name="star" size={9} color="#D97706" />
                      <Text style={[cStyles.miniBadgeText, { color: "#D97706" }]}>VIP</Text>
                    </View>
                  ) : showFavoriteBadge && isFavorite ? (
                    <View style={[cStyles.miniBadge, { backgroundColor: `${COLORS.heart}1A` }]}>
                      <Ionicons name="heart" size={9} color={COLORS.heart} />
                      <Text style={[cStyles.miniBadgeText, { color: COLORS.heart }]}>FAV</Text>
                    </View>
                  ) : null}
                </View>
                {!expanded && (warmthLabel || cadenceLabel) ? (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 3, flexWrap: "wrap" }}>
                    {warmthLabel ? (
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                        <View
                          style={{
                            width: 6,
                            height: 6,
                            borderRadius: 3,
                            backgroundColor: warmthColor || colors.subtext,
                          }}
                        />
                        <Text style={{ color: warmthColor || colors.subtext, fontSize: 11, fontWeight: "600" }}>
                          {warmthLabel}
                        </Text>
                      </View>
                    ) : null}
                    {cadenceLabel ? (
                      <Text style={{ color: colors.subtext, fontSize: 11, fontWeight: "600" }}>
                        · {cadenceLabel}
                      </Text>
                    ) : null}
                  </View>
                ) : !expanded && contact.phoneNumbers && contact.phoneNumbers.length > 0 ? (
                  <Text style={[cStyles.phonePreview, { color: colors.subtext }]} numberOfLines={1}>
                    {contact.phoneNumbers[0].number}
                  </Text>
                ) : null}
              </View>

              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                {onReachOut ? (
                  <TouchableOpacity
                    onPress={() => onReachOut(contact)}
                    style={[
                      cStyles.iconBtn,
                      {
                        backgroundColor: isImportant ? colors.tintGold : colors.tintPrimary,
                        paddingHorizontal: 7,
                        paddingVertical: 5,
                        borderRadius: 9,
                      },
                    ]}
                    hitSlop={{ top: 8, right: 6, bottom: 8, left: 6 }}
                    accessibilityRole="button"
                    accessibilityLabel={`Reach out to ${contact.name}`}
                  >
                    <Ionicons
                      name="paper-plane"
                      size={14}
                      color={isImportant ? "#D97706" : colors.primary}
                    />
                  </TouchableOpacity>
                ) : null}
                {onSchedule && contact.phoneNumbers?.[0] ? (
                  <TouchableOpacity
                    onPress={() => onSchedule(contact)}
                    style={cStyles.iconBtn}
                    hitSlop={{ top: 8, right: 8, bottom: 8, left: 8 }}
                    accessibilityRole="button"
                    accessibilityLabel={`Schedule a call with ${contact.name}`}
                  >
                    <Ionicons name="alarm-outline" size={20} color={colors.primary} />
                  </TouchableOpacity>
                ) : null}
                {onToggleImportant && (
                  <TouchableOpacity
                    onPress={() => onToggleImportant(contact)}
                    style={cStyles.iconBtn}
                    hitSlop={{ top: 8, right: 8, bottom: 8, left: 8 }}
                    accessibilityRole="button"
                    accessibilityLabel={isImportant ? `Remove ${contact.name} from VIPs` : `Mark ${contact.name} as VIP`}
                  >
                    <Ionicons
                      name={isImportant ? "star" : "star-outline"}
                      size={19}
                      color={isImportant ? COLORS.gold : colors.subtext}
                    />
                  </TouchableOpacity>
                )}
                <Ionicons
                  name={expanded ? "chevron-up" : "chevron-down"}
                  size={18}
                  color={colors.subtext}
                />
              </View>
            </View>

            {expanded && (
              <View style={{ overflow: "hidden" }}>
                <View style={[cStyles.divider, { backgroundColor: colors.divider }]} />
                {contact.phoneNumbers && contact.phoneNumbers.length > 0 ? (
                  contact.phoneNumbers.map((phone, idx) => (
                    <View
                      key={`${phone.number}-${idx}`}
                      style={[
                        cStyles.phoneBlock,
                        idx < (contact.phoneNumbers?.length ?? 0) - 1 && {
                          borderBottomWidth: 1,
                          borderBottomColor: colors.divider,
                        },
                      ]}
                    >
                      <View style={cStyles.phoneRow}>
                        <Ionicons
                          name="call-outline"
                          size={14}
                          color={colors.subtext}
                          style={{ marginRight: 6 }}
                        />
                        <Text style={[cStyles.phoneNumber, { color: colors.textSecondary }]}>
                          {phone.number}
                        </Text>
                      </View>
                      <View style={cStyles.quickConnectRow}>
                        <TouchableOpacity
                          style={[cStyles.quickPill, { backgroundColor: "rgba(16,185,129,0.14)" }]}
                          onPress={() => void openSocialMedia("Call", phone.number)}
                        >
                          <Ionicons name="call" size={14} color="#10B981" />
                          <Text style={[cStyles.quickPillText, { color: "#10B981" }]}>Call</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[cStyles.quickPill, { backgroundColor: "rgba(37,211,102,0.14)" }]}
                          onPress={() => void openSocialMedia("WhatsApp", phone.number)}
                        >
                          <FontAwesome name="whatsapp" size={14} color="#25D366" />
                          <Text style={[cStyles.quickPillText, { color: "#25D366" }]}>WhatsApp</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[cStyles.quickPill, { backgroundColor: "rgba(34,158,217,0.14)" }]}
                          onPress={() => void openSocialMedia("Telegram", phone.number)}
                        >
                          <FontAwesome name="telegram" size={13} color="#229ED9" />
                          <Text style={[cStyles.quickPillText, { color: "#229ED9" }]}>TG</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[cStyles.quickPill, { backgroundColor: colors.tintPrimary }]}
                          onPress={() => {
                            setSelectedNumber(phone.number);
                            setConnectModalVisible(true);
                          }}
                        >
                          <Ionicons name="grid-outline" size={13} color={colors.primary} />
                          <Text style={[cStyles.quickPillText, { color: colors.primary }]}>More</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))
                ) : (
                  <Text style={[cStyles.noPhone, { color: colors.subtext }]}>
                    No phone number
                  </Text>
                )}
              </View>
            )}

            {/* Connect Modal */}
            <Modal
              visible={connectModalVisible}
              transparent
              animationType="slide"
              onRequestClose={() => setConnectModalVisible(false)}
            >
              <TouchableOpacity
                style={[cStyles.modalBackdrop, { backgroundColor: colors.overlay }]}
                activeOpacity={1}
                onPress={() => setConnectModalVisible(false)}
              >
                <TouchableOpacity
                  activeOpacity={1}
                  onPress={(e) => e.stopPropagation()}
                  style={[
                    cStyles.connectSheet,
                    {
                      backgroundColor: colors.surface,
                      paddingBottom: Math.max(insets.bottom, 16) + 8,
                    },
                  ]}
                >
                  <View style={[cStyles.sheetHandle, { backgroundColor: colors.border }]} />
                  <Text style={[cStyles.connectSheetTitle, { color: colors.text }]}>
                    Connect with {contact.name}
                  </Text>
                  <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
                    {[
                      "Call",
                      "WhatsApp",
                      "WhatsApp Business",
                      "Telegram",
                      "Facebook",
                      "Instagram",
                      "Snapchat",
                      "TikTok",
                      "YouTube",
                      "LinkedIn",
                    ].map((platform) => {
                      const field = `${platform.toLowerCase()}Username`;
                      const savedU = getSavedUsername(field);
                      return (
                        <TouchableOpacity
                          key={platform}
                          style={[cStyles.platformRow, { borderBottomColor: colors.divider }]}
                          onPress={() => {
                            if (selectedNumber) openSocialMedia(platform, selectedNumber);
                          }}
                        >
                          <View style={{ flexDirection: "row", alignItems: "center", flex: 1 }}>
                            {PLATFORM_ICONS[platform]}
                            <Text style={[cStyles.platformName, { color: colors.text }]}>
                              {platform}
                              {savedU ? ` (@${savedU.slice(0, 14)}${savedU.length > 14 ? "…" : ""})` : ""}
                            </Text>
                          </View>
                          {USERNAME_PLATFORMS.has(platform) && (
                            <TouchableOpacity
                              style={[cStyles.editUsernameBtn, { backgroundColor: colors.primary }]}
                              onPress={() => {
                                setUsernameInput(savedU);
                                setEditUsernameModal({ platform, field });
                              }}
                            >
                              <Ionicons name="pencil" size={14} color="#fff" />
                            </TouchableOpacity>
                          )}
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </TouchableOpacity>
              </TouchableOpacity>
            </Modal>

            {/* Username Edit Modal */}
            <Modal
              visible={!!editUsernameModal}
              transparent
              animationType="fade"
              onRequestClose={() => {
                setEditUsernameModal(null);
                setUsernameInput("");
              }}
            >
              <KeyboardAvoidingView
                behavior={Platform.OS === "ios" ? "padding" : "height"}
                style={[cStyles.modalOverlay, { backgroundColor: colors.overlay }]}
              >
                <View style={[cStyles.usernameCard, { backgroundColor: colors.surface }]}>
                  <Text style={[cStyles.usernameTitle, { color: colors.text }]}>
                    {editUsernameModal && getSavedUsername(editUsernameModal.field)
                      ? `Edit ${editUsernameModal.platform} Username`
                      : `Enter ${editUsernameModal?.platform ?? ""} Username`}
                  </Text>
                  <TextInput
                    value={usernameInput}
                    onChangeText={(t) => {
                      setUsernameInput(t);
                      setUsernameError("");
                    }}
                    placeholder="Username"
                    placeholderTextColor={colors.placeholder}
                    style={[
                      cStyles.usernameInput,
                      {
                        borderColor: usernameError ? colors.error : colors.border,
                        color: colors.text,
                        backgroundColor: colors.input,
                      },
                    ]}
                    autoCapitalize="none"
                  />
                  {!!usernameError && (
                    <Text style={[cStyles.usernameError, { color: colors.error }]}>
                      {usernameError}
                    </Text>
                  )}
                  <View style={{ flexDirection: "row", gap: 10 }}>
                    <TouchableOpacity
                      style={[cStyles.usernameSaveBtn, { backgroundColor: colors.primary }]}
                      onPress={handleEditUsername}
                    >
                      <Text style={{ color: "#fff", fontWeight: "700" }}>
                        {editUsernameModal && getSavedUsername(editUsernameModal.field)
                          ? usernameInput.trim()
                            ? "Update"
                            : "Delete"
                          : "Save"}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[cStyles.usernameCancelBtn, { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1 }]}
                      onPress={() => {
                        setEditUsernameModal(null);
                        setUsernameInput("");
                      }}
                    >
                      <Text style={{ color: colors.textSecondary, fontWeight: "600" }}>
                        Cancel
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </KeyboardAvoidingView>
            </Modal>
          </TouchableOpacity>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const cStyles = StyleSheet.create({
  swipeContainer: { position: "relative" },
  swipeActions: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderRadius: 16,
    overflow: "hidden",
    marginBottom: 10,
  },
  swipeAction: {
    height: "100%",
    minWidth: 84,
    alignItems: "center",
    justifyContent: "center",
  },
  swipeActionInner: {
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  deleteSwipeAction: { backgroundColor: "#DC2626", alignSelf: "stretch" },
  saveSwipeAction: { backgroundColor: "#16A34A", alignSelf: "stretch" },
  swipeActionText: { color: "#FFFFFF", fontSize: 11, fontWeight: "700" },
  card: {
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 1,
  },
  row: { flexDirection: "row", alignItems: "center" },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  avatarText: { fontSize: 18, fontWeight: "700", color: "#fff" },
  name: { fontSize: 15.5, fontWeight: "700", flexShrink: 1 },
  miniBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  miniBadgeText: {
    fontSize: 9.5,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  phonePreview: { fontSize: 12.5, marginTop: 2 },
  iconBtn: { padding: 2 },
  divider: { height: 1, marginVertical: 10 },
  phoneBlock: { paddingVertical: 6 },
  phoneRow: { flexDirection: "row", alignItems: "center", marginBottom: 8 },
  phoneNumber: { flex: 1, fontSize: 13.5, fontWeight: "600" },
  quickConnectRow: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  quickPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingVertical: 7,
    paddingHorizontal: 11,
    borderRadius: 10,
  },
  quickPillText: { fontSize: 12, fontWeight: "700" },
  connectBtn: { paddingVertical: 7, paddingHorizontal: 14, borderRadius: 10 },
  connectBtnText: { color: "#fff", fontWeight: "700", fontSize: 13 },
  noPhone: { fontSize: 14, fontStyle: "italic", paddingVertical: 6 },
  modalBackdrop: { flex: 1, justifyContent: "flex-end" },
  connectSheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    minHeight: 300,
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: "center",
    marginBottom: 16,
  },
  connectSheetTitle: { fontSize: 17, fontWeight: "700", marginBottom: 12 },
  platformRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    borderBottomWidth: 1,
    justifyContent: "space-between",
  },
  platformName: { fontSize: 15 },
  editUsernameBtn: { padding: 8, borderRadius: 8, marginLeft: 8 },
  modalOverlay: { flex: 1, justifyContent: "center", alignItems: "center" },
  usernameCard: { width: "84%", borderRadius: 18, padding: 22 },
  usernameTitle: { fontSize: 16, fontWeight: "700", marginBottom: 14 },
  usernameInput: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    marginBottom: 8,
    fontSize: 15,
  },
  usernameError: { fontSize: 12, marginBottom: 12 },
  usernameSaveBtn: {
    flex: 1,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
  },
  usernameCancelBtn: {
    flex: 1,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
  },
});
