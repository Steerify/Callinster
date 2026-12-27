import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import DateTimePicker, { DateTimePickerEvent } from "@react-native-community/datetimepicker";
import * as Contacts from "expo-contacts";
import * as Device from "expo-device";
import * as IntentLauncher from "expo-intent-launcher";
import * as Linking from "expo-linking";
import * as Notifications from "expo-notifications";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  ImageBackground,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Drawer } from "react-native-drawer-layout";
import { ScrollView as GestureScrollView } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// Canonical component imports
import CallinsterCarousel from "../../components/aboutCallinster";
import { AdMobBanner, AppOpenAdOnLaunch, RewardedAdButton, useAds } from "../../components/AdMob";
import Carousel from "../../components/Carousel";
import Contact from "../../components/Contact";
import Loader from "../../components/Loader";
import NotificationHistoryModal from "../../components/NotificationHistoryModal";
import SubscriptionModal from "../../components/SubscriptionModal";
import { ThemeSwitch } from "../../components/ThemeSwitch";

// Context imports
import { useSubscription } from "../../contexts/SubscriptionContext";
import { useTheme } from "../../contexts/ThemeContext";

// Utility imports
import { COLORS } from "../../constants/theme";
import { styles } from "../../styles/feed.styles";
import {
  buildCuratedBatch,
  getImportantContactIds,
  MAX_BASIC_VIP_CONTACTS,
  pickReplacementContact,
  setVipContacts,
} from "../../utils/contactRotation";
import {
  getNotificationHistory,
  markNotificationStatus,
  recordNotificationEvent,
  reconcileExpiredNotifications,
  syncAISpecialReminders,
  syncBirthdayNotifications,
  onNotificationSettingsChanged,
  syncSmartNotifications,
  syncVipNotifications,
} from "../../utils/notificationEngine";
import {
  aiGenerateHomeBanner,
  aiGenerateMotivationalQuote,
  HomeBannerCopy,
} from "../../utils/ai";
import { getOccasions } from "../../utils/occasions";
import type { BirthdayReminder, MyContact } from "../../types/callinster";

// ─── Types ───────────────────────────────────────────────────────────────────

type CallingApp = {
  id: string;
  name: string;
  icon: keyof typeof Ionicons.glyphMap;
  requiresUsername?: boolean;
};

type ScheduledCall = {
  id: string;
  contact: string;
  app: string;
  time: string;
  notificationId: string;
};

type NotificationData = {
  app: string;
  contact: string;
  contactId?: string;
  contactName?: string;
  type: string;
  preview?: boolean;
};

type DayPreference = { calls: boolean; messages: boolean };
type WeeklyPreferences = {
  [key in "monday" | "tuesday" | "wednesday" | "thursday" | "friday" | "saturday" | "sunday"]: DayPreference;
};

type ContactPickerMode = "manual" | "contacts";

// ─── Static Data ─────────────────────────────────────────────────────────────

const callingApps: CallingApp[] = [
  { id: "phone", name: "Phone", icon: "call-outline" },
  { id: "whatsapp", name: "WhatsApp", icon: "logo-whatsapp" },
  { id: "whatsappbiz", name: "WhatsApp Business", icon: "logo-whatsapp" },
  { id: "messenger", name: "Messenger", icon: "logo-facebook", requiresUsername: true },
  { id: "telegram", name: "Telegram", icon: "paper-plane-outline" },
  { id: "skype", name: "Skype", icon: "logo-skype", requiresUsername: true },
  { id: "meet", name: "Google Meet", icon: "videocam-outline" },
  { id: "zoom", name: "Zoom", icon: "videocam-outline", requiresUsername: true },
  { id: "teams", name: "Microsoft Teams", icon: "people-outline", requiresUsername: true },
  { id: "discord", name: "Discord", icon: "game-controller-outline", requiresUsername: true },
  { id: "snapchat", name: "Snapchat", icon: "camera-outline", requiresUsername: true },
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

const PERSONALIZATION_QUESTIONS = [
  {
    question: "What kind of connection should Callinster help you prioritize this week?",
    answers: ["Quick phone check-ins", "Video calls", "A short message"],
  },
  {
    question: "Who would you most like to make time for?",
    answers: ["Family", "Close friends", "Someone I miss"],
  },
  {
    question: "What should a helpful reminder feel like?",
    answers: ["Gentle and low-pressure", "Upbeat and encouraging", "Short and practical"],
  },
];

// ─── Helpers ─────────────────────────────────────────────────────────────────

const cleanContact = (contact: string, isUsername: boolean): string => {
  if (isUsername) return contact.trim();
  let phone = contact.replace(/[^\d+]/g, "");
  if (!phone.startsWith("+")) {
    if (/^0\d{7,10}$/.test(phone)) phone = "+234" + phone.substring(1);
  }
  return phone;
};

const getFallbackLink = (appId: string, contact: string): string => {
  const cleaned = cleanContact(contact, callingApps.some(a => a.id === appId && a.requiresUsername));
  switch (appId) {
    case "whatsapp":
    case "whatsappbiz": return `https://wa.me/${cleaned.replace(/\+/g, "")}`;
    case "telegram": return `https://t.me/${cleaned.replace(/^@/, "")}`;
    case "skype": return `https://join.skype.com/invite/${cleaned}`;
    case "zoom": return `https://zoom.us/j/${encodeURIComponent(cleaned)}`;
    case "discord": return `https://discord.com/users/${cleaned}`;
    case "messenger": return `https://m.me/${cleaned}`;
    case "snapchat": return `https://snapchat.com/add/${cleaned}`;
    default: return getAppStoreLink(appId);
  }
};

const getAppStoreLink = (appId: string): string => {
  const links: Record<string, string> = {
    whatsapp: Platform.OS === "ios"
      ? "https://apps.apple.com/app/whatsapp-messenger/id310633997"
      : "https://play.google.com/store/apps/details?id=com.whatsapp",
    whatsappbiz: Platform.OS === "ios"
      ? "https://apps.apple.com/app/whatsapp-business/id1386412985"
      : "https://play.google.com/store/apps/details?id=com.whatsapp.w4b",
    messenger: Platform.OS === "ios"
      ? "https://apps.apple.com/app/facebook-messenger/id454638411"
      : "https://play.google.com/store/apps/details?id=com.facebook.orca",
    telegram: Platform.OS === "ios"
      ? "https://apps.apple.com/app/telegram-messenger/id686449807"
      : "https://play.google.com/store/apps/details?id=org.telegram.messenger",
    skype: Platform.OS === "ios"
      ? "https://apps.apple.com/app/skype/id304878510"
      : "https://play.google.com/store/apps/details?id=com.skype.raider",
    zoom: Platform.OS === "ios"
      ? "https://apps.apple.com/app/zoom-cloud-meetings/id546505307"
      : "https://play.google.com/store/apps/details?id=us.zoom.videomeetings",
  };
  return links[appId] || "https://www.google.com";
};

const formatDisplayDateTime = (date: Date): string =>
  date.toLocaleString("en-US", {
    month: "short", day: "numeric", year: "numeric",
    hour: "2-digit", minute: "2-digit", hour12: true,
  });

const formatAppName = (appId: string) => callingApps.find(a => a.id === appId)?.name || "Unknown App";

const AVATAR_COLORS = [
  "#7c3aed", "#091556", "#1940bd", "#0ea5e9", "#10b981",
  "#f59e0b", "#ef4444", "#8b5cf6", "#06b6d4", "#ec4899",
];
function getAvatarColor(name: string) {
  return AVATAR_COLORS[name.charCodeAt(0) % AVATAR_COLORS.length];
}

function getSeasonalEvent(date: Date): string {
  const month = date.getMonth();
  const day = date.getDate();
  if (month === 0 && day === 1) return "New Year";
  if (month === 1 && day === 14) return "Valentine's Day";
  if (month === 4 && day === 1) return "Workers' Day";
  if (month === 5 && day === 1) return "A new month";
  if (month === 9 && day === 1) return "A new month";
  if (month === 11 && day >= 20 && day <= 26) return "Christmas season";
  if (month === 11 && day >= 27) return "Year end";
  return "";
}

function getFallbackHomeBanner(date: Date): HomeBannerCopy {
  const options = [
    { category: "Connection", title: "Make time to connect", subtitle: "A quick hello can brighten someone's day." },
    { category: "Encouragement", title: "Reach out today", subtitle: "A call or kind message is a good start." },
    { category: "Reflection", title: "Think of someone", subtitle: "Make time for a person you miss." },
    { category: "Wellbeing", title: "Keep it simple", subtitle: "A sincere hello is enough." },
  ];
  const selected = options[(date.getDate() + date.getMonth()) % options.length];
  const event = getSeasonalEvent(date);
  return event
    ? { category: event, title: "Share the season's joy", subtitle: "Make a moment for someone you care about." }
    : selected;
}

function getFallbackMotivationalQuote(date: Date): string {
  const quotes = [
    "One kind call can change someone's day.",
    "Small check-ins build strong connections.",
    "Make the call. The moment matters.",
    "Show up today; the connection grows.",
  ];
  return quotes[(date.getDate() + date.getMonth()) % quotes.length];
}

// ─── Counters ─────────────────────────────────────────────────────────────────

// Daily counters reset at the user's local midnight (toISOString() is UTC,
// which reset the delete limit at 1 AM in Lagos, for example).
function localDayStamp(d: Date = new Date()) {
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}
async function incrementCounter(key: string, by = 1) {
  const storageKey = `${key}_${localDayStamp()}`;
  const count = parseInt((await AsyncStorage.getItem(storageKey)) || "0", 10);
  await AsyncStorage.setItem(storageKey, (count + by).toString());
}

/** Extra deletes granted for one day by watching a rewarded ad. */
const REWARDED_BONUS_DELETES = 3;
/** Show an interstitial after this many contact deletes (still subject to the 3-minute cap). */
const DELETES_PER_INTERSTITIAL = 5;
async function getCounter(key: string) {
  const storageKey = `${key}_${localDayStamp()}`;
  return parseInt((await AsyncStorage.getItem(storageKey)) || "0", 10);
}

// ─── Notification Handler ─────────────────────────────────────────────────────

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

// ─── Component ────────────────────────────────────────────────────────────────

export default function Index() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { canUseSearch, canUseFavorites, deletesLimit, tier } = useSubscription();
  const { showInterstitialIfReady } = useAds();
  const deletesSinceInterstitial = useRef(0);

  // Core data
  const [allContacts, setAllContacts] = useState<MyContact[]>([]);
  const [fiveContacts, setFiveContacts] = useState<MyContact[]>([]);
  const [favoriteContacts, setFavoriteContacts] = useState<MyContact[]>([]);
  const [importantContactIds, setImportantContactIdsState] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  // UI state
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const searchTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handledResponseIds = useRef<Set<string>>(new Set());
  // Contacts must not load until saved avoid-prefix filters are read from storage.
  const [prefsLoaded, setPrefsLoaded] = useState(false);

  // Modals
  const [modalVisible, setModalVisible] = useState(false);
  const [showSubModal, setShowSubModal] = useState(false);
  const [showSubscriptionModal, setShowSubscriptionModal] = useState(false);
  const [callModalVisible, setCallModalVisible] = useState(false);
  const [callinsterModalVisible, setCallinsterModalVisible] = useState(false);
  const [showPreferencesModal, setShowPreferencesModal] = useState(false);
  const [notifHistoryVisible, setNotifHistoryVisible] = useState(false);
  const [checkInVisible, setCheckInVisible] = useState(false);
  const [birthdayModalVisible, setBirthdayModalVisible] = useState(false);
  const [birthdaySearchQuery, setBirthdaySearchQuery] = useState("");
  const [selectedBirthdayContact, setSelectedBirthdayContact] = useState<MyContact | null>(null);
  const [birthdayDate, setBirthdayDate] = useState(new Date());
  const [showBirthdayPicker, setShowBirthdayPicker] = useState(false);

  // Avoid prefix filters
  const [avoidPrefixes, setAvoidPrefixes] = useState<string[]>([]);
  const [inputPrefix, setInputPrefix] = useState("");
  const [avoidNamePrefixes, setAvoidNamePrefixes] = useState<string[]>([]);
  const [inputNamePrefix, setInputNamePrefix] = useState("");

  // Scheduled calls
  const [scheduledCalls, setScheduledCalls] = useState<ScheduledCall[]>([]);
  const [birthdayReminders, setBirthdayReminders] = useState<BirthdayReminder[]>([]);

  // Call scheduler state
  const [contactInput, setContactInput] = useState("");
  const [selectedApp, setSelectedApp] = useState<string | null>(null);
  const [date, setDate] = useState(new Date());
  const [time, setTime] = useState(new Date());
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [mode, setMode] = useState<"date" | "time">("date");
  const [isScheduling, setIsScheduling] = useState(false);
  const [contactPickerMode, setContactPickerMode] = useState<ContactPickerMode>("manual");
  const [contactSearchQuery, setContactSearchQuery] = useState("");
  const [filteredContacts, setFilteredContacts] = useState<MyContact[]>([]);

  const [checkInQuestionIndex, setCheckInQuestionIndex] = useState(0);
  const [dailyBanner, setDailyBanner] = useState<HomeBannerCopy>(() => getFallbackHomeBanner(new Date()));
  const [motivationalQuote, setMotivationalQuote] = useState(() => getFallbackMotivationalQuote(new Date()));

  useEffect(() => {
    let active = true;
    const loadBanner = async () => {
      const now = new Date();
      const dateKey = localDayStamp(now);
      const storageKey = "@callinster/home_banner_daily";
      let resolvedBanner = getFallbackHomeBanner(now);
      let resolvedQuote = getFallbackMotivationalQuote(now);
      setDailyBanner(resolvedBanner);
      setMotivationalQuote(resolvedQuote);
      let bannerCached = false;
      let quoteCached = false;
      const cachedRaw = await AsyncStorage.getItem(storageKey);
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw) as {
          date: string;
          copy?: HomeBannerCopy;
          quote?: string;
        };
        if (cached.date === dateKey && cached.copy?.title && cached.copy?.subtitle) {
          resolvedBanner = cached.copy;
          bannerCached = true;
        }
        if (cached.date === dateKey && cached.quote) {
          resolvedQuote = cached.quote.slice(0, 90);
          quoteCached = true;
        }
        if (bannerCached && quoteCached) {
          if (active) {
            setDailyBanner(resolvedBanner);
            setMotivationalQuote(resolvedQuote);
          }
          return;
        }
      }

      const preference = (await AsyncStorage.getItem("@callinster/ai_personalization")) || "";
      const context = {
        date: dateKey,
        weekday: now.toLocaleDateString(undefined, { weekday: "long" }),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "local",
        locale: Intl.DateTimeFormat().resolvedOptions().locale || "en",
        preference,
        event: getSeasonalEvent(now),
        occasions: getOccasions(now).map(({ name, angle, daysAway }) => ({ name, angle, daysAway })),
      };
      const [generatedBanner, generatedQuote] = await Promise.all([
        bannerCached ? Promise.resolve(null) : aiGenerateHomeBanner(context),
        quoteCached
          ? Promise.resolve(null)
          : aiGenerateMotivationalQuote({
            date: dateKey,
            preference,
            event: context.event,
          }),
      ]);
      if (generatedBanner) resolvedBanner = generatedBanner;
      if (generatedQuote) resolvedQuote = generatedQuote;
      await AsyncStorage.setItem(
        storageKey,
        JSON.stringify({ date: dateKey, copy: resolvedBanner, quote: resolvedQuote })
      );
      if (active) {
        setDailyBanner(resolvedBanner);
        setMotivationalQuote(resolvedQuote);
      }
    };
    void loadBanner().catch((error) => {
      console.error("Could not load today's home banner:", error);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem("@callinster/birthday_reminders")
      .then((raw) => {
        if (active && raw) setBirthdayReminders(JSON.parse(raw) as BirthdayReminder[]);
      })
      .catch((error) => console.error("Could not load birthday reminders:", error));
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (loading) return;
    void syncBirthdayNotifications(tier === "elite" ? birthdayReminders : []).catch((error) => {
      console.error("Could not sync birthday notifications:", error);
    });
  }, [birthdayReminders, loading, tier]);

  // Weekly preferences
  const [weeklyPreferences, setWeeklyPreferences] = useState<WeeklyPreferences>(DEFAULT_WEEKLY_PREFS);
  const [tempWeeklyPreferences, setTempWeeklyPreferences] = useState<WeeklyPreferences>(DEFAULT_WEEKLY_PREFS);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const maybeShowCheckIn = async () => {
        const key = "@callinster/ai_checkin_last_shown";
        const lastShown = Number((await AsyncStorage.getItem(key)) || 0);
        const weekMs = 7 * 24 * 60 * 60 * 1000;
        if (Date.now() - lastShown < weekMs) return;
        const weekNumber = Math.floor(Date.now() / weekMs);
        setCheckInQuestionIndex(weekNumber % PERSONALIZATION_QUESTIONS.length);
        await AsyncStorage.setItem(key, String(Date.now()));
        if (active) setCheckInVisible(true);
      };
      void maybeShowCheckIn().catch((error) => {
        console.error("Failed checking AI personalization prompt:", error);
      });
      return () => {
        active = false;
      };
    }, [])
  );

  // ─── Carousel Data ───────────────────────────────────────────────────────

  const homeCarouselData = [
    {
      key: "about",
      title: "Callinster",
      subtitle: "Small moments. Stronger connections.",
      action: () => setCallinsterModalVisible(true),
      textColor: "#c090f1",
      icon: "information-circle" as keyof typeof Ionicons.glyphMap,
      bgImage: require("../../assets/images/banners/banner-hero.png") as number,
    },
    {
      key: `daily-${localDayStamp()}`,
      title: dailyBanner.title,
      subtitle: dailyBanner.subtitle,
      badge: dailyBanner.category,
      textColor: "#fff",
      icon: "chatbubbles-outline" as keyof typeof Ionicons.glyphMap,
      bgImage: require("../../assets/images/banners/banner-seasonal.png") as number,
    },
    {
      key: `motivation-${localDayStamp()}`,
      title: "Today's Motivation",
      subtitle: motivationalQuote,
      badge: "DAILY QUOTE",
      textColor: "#fff",
      icon: "sparkles" as keyof typeof Ionicons.glyphMap,
      bgImage: require("../../assets/images/banners/banner-motivation.png") as number,
    },
    ...(tier === "elite" ? [] : [{
      key: "plan-promo",
      title: tier === "premium" ? "Remember every birthday" : "More room to connect",
      subtitle: tier === "premium"
        ? "Explore Elite birthday reminders and ad-free use."
        : "See higher delete limits and ad-free plans.",
      badge: "CALLINSTER PLANS",
      action: () => setShowSubscriptionModal(true),
      textColor: "#fff",
      icon: "sparkles" as keyof typeof Ionicons.glyphMap,
      bgImage: require("../../assets/images/banners/banner-elite.png") as number,
    }]),
  ];

  // ─── Computed DateTime ───────────────────────────────────────────────────

  const getCombinedDateTime = () => {
    const combined = new Date(date);
    combined.setHours(time.getHours());
    combined.setMinutes(time.getMinutes());
    combined.setSeconds(0);
    combined.setMilliseconds(0);
    return combined;
  };

  // ─── Notifications Setup ─────────────────────────────────────────────────

  const setupNotifications = async (): Promise<boolean> => {
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== "granted") {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== "granted") {
      Alert.alert("Permission Required", "Please enable notifications to schedule calls");
      return false;
    }
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("call-notifications", {
        name: "Call Notifications",
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
      });
      await Notifications.setNotificationChannelAsync("vip-call-notifications", {
        name: "VIP Call Notifications",
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
      });
    }
    return true;
  };

  const checkBatteryOptimization = async () => {
    if (Platform.OS === "android" && Device.isDevice) {
      const alreadyShown = await AsyncStorage.getItem("batteryOptShown");
      if (alreadyShown) return;
      await AsyncStorage.setItem("batteryOptShown", "true");
      Alert.alert(
        "Battery Optimization",
        "To ensure notifications work reliably, please disable battery optimization for this app.",
        [
          { text: "Later", style: "cancel" },
          { text: "Open Settings", onPress: () => Linking.openSettings() },
        ]
      );
    }
  };

  // ─── Call initiator ──────────────────────────────────────────────────────

  const initiateCall = useCallback(async (appId: string, contact: string) => {
    const app = callingApps.find(a => a.id === appId);
    if (!app) { Alert.alert("Error", "Selected calling app not found"); return; }
    const cleaned = cleanContact(contact, app.requiresUsername || false);
    if (!cleaned) { Alert.alert("Error", `Invalid ${app.requiresUsername ? "username" : "phone number"}`); return; }
    let url = "";
    switch (appId) {
      case "phone": url = `tel:${cleaned}`; break;
      case "whatsapp":
      case "whatsappbiz": {
        const phoneDigits = cleaned.replace(/\+/g, "");
        if (Platform.OS === "android") {
          // Both WhatsApp apps register the same whatsapp:// scheme, so Android may open the
          // wrong one. Target the exact package instead.
          const packageName = appId === "whatsapp" ? "com.whatsapp" : "com.whatsapp.w4b";
          try {
            await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
              data: `whatsapp://send?phone=${phoneDigits}`,
              packageName,
            });
          } catch {
            Alert.alert("Error", `${app.name} is not installed. Would you like to install it?`, [
              { text: "Cancel", style: "cancel" },
              { text: "Install App", onPress: () => Linking.openURL(getFallbackLink(appId, cleaned)) },
            ]);
          }
          return;
        }
        url = appId === "whatsapp"
          ? `whatsapp://send?phone=${phoneDigits}`
          : `whatsapp-smb://send?phone=${phoneDigits}`;
        break;
      }
      case "messenger": url = `fb-messenger://user/${cleaned}`; break;
      case "telegram": url = `tg://resolve?domain=${cleaned.replace(/^@/, "")}`; break;
      case "skype": url = `skype:${cleaned}?call`; break;
      case "zoom":
        url = cleaned.match(/^\d+$/)
          ? `zoomus://zoom.us/join?confno=${cleaned}`
          : `zoomus://zoom.us/join?confname=${encodeURIComponent(cleaned)}`;
        break;
      case "teams": url = `msteams://teams.microsoft.com/l/call/0/0?users=${cleaned}`; break;
      case "discord": url = `discord://discord.com/users/${cleaned}`; break;
      case "snapchat": url = `snapchat://add/${cleaned}`; break;
      default: url = `tel:${cleaned}`;
    }
    try {
      const supported = await Linking.canOpenURL(url);
      if (supported) { await Linking.openURL(url); }
      else { throw new Error("App not installed"); }
    } catch {
      const fallbackUrl = getFallbackLink(appId, cleaned);
      Alert.alert("Error", `${app.name} is not installed. Would you like to install it?`, [
        { text: "Cancel", style: "cancel" },
        { text: "Install App", onPress: () => Linking.openURL(fallbackUrl) },
      ]);
    }
  }, []);

  // ─── Notification Listeners ───────────────────────────────────────────────

  useEffect(() => {
    // Received while app is in foreground
    const notifSub = Notifications.addNotificationReceivedListener(notification => {
      const data = notification.request.content.data as NotificationData;
      if (data.type === "scheduled-call") {
        const notificationId = notification.request.identifier;
        Alert.alert(
          notification.request.content.title || "Call Time!",
          notification.request.content.body || "Time to make your scheduled call",
          [
            {
              text: "Later",
              style: "cancel",
              onPress: () => void markNotificationStatus(notificationId, "rejected"),
            },
            {
              text: "Call Now",
              onPress: () => {
                void markNotificationStatus(notificationId, "attended");
                void initiateCall(data.app, data.contact);
              },
            },
          ]
        );
      }
    });

    // User tapped on a notification
    const handleResponse = async (response: Notifications.NotificationResponse) => {
      const notifId = response.notification.request.identifier;
      if (handledResponseIds.current.has(notifId)) return;
      handledResponseIds.current.add(notifId);
      const data = (response.notification.request.content.data || {}) as NotificationData;

      if (data.type === "scheduled-call") {
        await markNotificationStatus(notifId, "attended");
        await initiateCall(data.app, data.contact);
        setScheduledCalls(prev => {
          const updatedCalls = prev.filter(c => c.notificationId !== notifId);
          AsyncStorage.setItem("scheduledCalls", JSON.stringify(updatedCalls)).catch(() => {});
          return updatedCalls;
        });
      } else if (
        data.type === "smart-reminder" ||
        data.type === "holiday-reminder" ||
        data.type === "ai-reminder" ||
        data.type === "birthday-reminder"
      ) {
        // Mark as attended in history
        await markNotificationStatus(notifId, "attended");
        // If a contact phone/app is embedded, initiate the call (never for the settings preview)
        if (data.contact && data.app && !data.preview) {
          await initiateCall(data.app, data.contact);
        }
      }
    };

    const responseSub = Notifications.addNotificationResponseReceivedListener(r => {
      void handleResponse(r);
    });

    // If the app was cold-started by tapping a notification, the listener above
    // was not registered yet, so handle that launch response explicitly.
    try {
      const launchResponse = Notifications.getLastNotificationResponse();
      if (launchResponse) {
        // Clear it so the same tap isn't replayed (and the number re-dialed) later.
        Notifications.clearLastNotificationResponse();
        void handleResponse(launchResponse);
      }
    } catch {
      // Not available on this platform
    }

    return () => {
      notifSub.remove();
      responseSub.remove();
    };
  }, [initiateCall]);

  // ─── Load data on mount ───────────────────────────────────────────────────

  useEffect(() => {
    const loadData = async () => {
      await setupNotifications();
      await checkBatteryOptimization();
      try {
        const [
          favoritesRaw,
          callsRaw,
          prefixesRaw,
          namePrefixesRaw,
          savedPrefsRaw,
          savedVipIds,
        ] = await Promise.all([
          AsyncStorage.getItem("favoriteContacts"),
          AsyncStorage.getItem("scheduledCalls"),
          AsyncStorage.getItem("avoidPrefixes"),
          AsyncStorage.getItem("avoidNamePrefixes"),
          AsyncStorage.getItem("weeklyPreferences"),
          getImportantContactIds(),
        ]);
        if (favoritesRaw) setFavoriteContacts(JSON.parse(favoritesRaw));
        if (callsRaw) {
          // Drop calls whose time has passed so "Upcoming Calls" doesn't fill with stale entries.
          const calls = JSON.parse(callsRaw) as ScheduledCall[];
          const history = await getNotificationHistory();
          const recordedIds = new Set(history.map((record) => record.notificationId));
          for (const call of calls) {
            if (!call.notificationId || recordedIds.has(call.notificationId)) continue;
            const scheduledAt = new Date(call.time);
            const isUpcoming = scheduledAt.getTime() > Date.now();
            await recordNotificationEvent({
              id: `scheduled-${call.notificationId}`,
              notificationId: call.notificationId,
              type: "scheduled-call",
              contactName: call.contact,
              contactPhone: call.contact,
              app: call.app,
              title: `Time to call ${call.contact}`,
              body: `Scheduled call via ${formatAppName(call.app)}`,
              scheduledFor: call.time,
              status: isUpcoming ? "pending" : "rejected",
              createdAt: new Date().toISOString(),
              resolvedAt: isUpcoming ? undefined : new Date().toISOString(),
            });
            recordedIds.add(call.notificationId);
          }
          const upcoming = calls.filter(c => new Date(c.time).getTime() > Date.now());
          setScheduledCalls(upcoming);
          if (upcoming.length !== calls.length) {
            AsyncStorage.setItem("scheduledCalls", JSON.stringify(upcoming)).catch(() => {});
          }
        }
        if (prefixesRaw) setAvoidPrefixes(JSON.parse(prefixesRaw));
        if (namePrefixesRaw) setAvoidNamePrefixes(JSON.parse(namePrefixesRaw));
        if (savedPrefsRaw) {
          const p = JSON.parse(savedPrefsRaw) as WeeklyPreferences;
          setWeeklyPreferences(p);
          setTempWeeklyPreferences(p);
        }
        setImportantContactIdsState(savedVipIds);
      } catch (error) {
        console.error("Error loading data:", error);
      } finally {
        setPrefsLoaded(true);
      }
    };
    loadData();
  }, []);

  // ─── Auto-reconcile expired notifications on focus ─────────────────────────

  useFocusEffect(
    useCallback(() => {
      reconcileExpiredNotifications().catch(() => {});
      // Favorites may have been edited on the Favorites tab.
      AsyncStorage.getItem("favoriteContacts")
        .then(raw => setFavoriteContacts(raw ? JSON.parse(raw) : []))
        .catch(() => {});
      getImportantContactIds()
        .then(ids => setImportantContactIdsState(ids))
        .catch(() => {});
    }, [])
  );

  // ─── Fetch & curate contacts ──────────────────────────────────────────────

  const fetchIdRef = useRef(0);
  const fetchContacts = useCallback(async () => {
    const fetchId = ++fetchIdRef.current;
    const isStale = () => fetchId !== fetchIdRef.current;
    setLoading(true);
    try {
      const { status } = await Contacts.requestPermissionsAsync();
      if (status !== "granted") {
        Alert.alert("Permission Denied", "Please grant contact access to view contacts.");
        setLoading(false);
        return;
      }
      const { data } = await Contacts.getContactsAsync({ fields: [Contacts.Fields.PhoneNumbers] });

      if (data.length === 0) {
        Alert.alert("No Contacts Found", "Please add contacts to your device.");
        setLoading(false);
        return;
      }

      // Filter by avoid-prefixes
      const validContacts = data.filter(
        contact =>
          contact.phoneNumbers &&
          contact.phoneNumbers.length > 0 &&
          contact.name &&
          !avoidPrefixes.some(prefix =>
            contact.phoneNumbers?.some(p => p.number?.replace(/\s+/g, "").startsWith(prefix))
          ) &&
          !avoidNamePrefixes.some(prefix =>
            contact.name.trim().toLowerCase().startsWith(prefix.toLowerCase())
          )
      );

      const mappedContacts: MyContact[] = validContacts.map(contact => ({
        id: contact.id ?? "",
        name: contact.name ?? "",
        phoneNumbers: contact.phoneNumbers
          ? [...new Set(contact.phoneNumbers.map(p => p.number ?? ""))]
              .filter(Boolean)
              .map(num => ({ number: num }))
          : [],
      }));

      // Load favorites and important contact
      const [favoritesRaw, savedVipIds] = await Promise.all([
        AsyncStorage.getItem("favoriteContacts"),
        getImportantContactIds(),
      ]);
      const favList: MyContact[] = favoritesRaw ? JSON.parse(favoritesRaw) : [];
      if (isStale()) return;

      setFavoriteContacts(favList);
      setAllContacts(mappedContacts);
      setImportantContactIdsState(savedVipIds);

      // Build curated 5-contact display using the rotation engine (4 non-favs : 1 fav)
      const batch = await buildCuratedBatch(mappedContacts, favList, savedVipIds, 5);
      if (isStale()) return;
      setFiveContacts(batch);

      // Sync smart notifications now that we have contacts
      const permGranted = await Notifications.getPermissionsAsync();
      if (permGranted.status === "granted") {
        const syncParams = {
          allContacts: mappedContacts,
          favorites: favList,
          importantContactId: savedVipIds[0] ?? null,
          vipContactIds: savedVipIds,
        };
        // AI special reminders run after the default nudges (both write the history log).
        syncSmartNotifications(syncParams)
          .catch(err => console.warn("syncSmartNotifications failed:", err))
          .then(() => syncAISpecialReminders(syncParams));
        syncVipNotifications(syncParams).catch((err) =>
          console.warn("syncVipNotifications failed:", err)
        );
      }
    } catch (error) {
      console.error("Error fetching contacts:", error);
    }
    if (!isStale()) setLoading(false);
  }, [avoidPrefixes, avoidNamePrefixes]);

  // Reschedule nudges as soon as notification settings change (e.g. nudges per day).
  useEffect(() => onNotificationSettingsChanged(() => {
    if (allContacts.length === 0) return;
    const syncParams = {
      allContacts,
      favorites: favoriteContacts,
      importantContactId: importantContactIds[0] ?? null,
      vipContactIds: importantContactIds,
    };
    syncSmartNotifications(syncParams)
      .catch((err) => console.warn("syncSmartNotifications failed:", err))
      .then(() => syncAISpecialReminders(syncParams));
  }), [allContacts, favoriteContacts, importantContactIds]);
  // Load contacts whenever filters change (but only after saved filters are loaded)
  useEffect(() => {
    if (!prefsLoaded) return;
    fetchContacts();
  }, [fetchContacts, prefsLoaded]);

  // ─── Delete handler ───────────────────────────────────────────────────────

  const handleDelete = useCallback(async (id: string): Promise<void> => {
    // Subscription-gated delete limit, plus any bonus deletes earned from rewarded ads today
    const [deletesToday, bonusToday] = await Promise.all([
      getCounter("deletes"),
      getCounter("deletes_bonus"),
    ]);
    if (deletesToday >= deletesLimit + bonusToday) {
      // Offers "watch an ad for more deletes" (free users) or "See Plans"
      setShowSubModal(true);
      return;
    }
    await incrementCounter("deletes");

    // Natural break between batches of contacts: occasionally show an interstitial.
    deletesSinceInterstitial.current += 1;
    if (deletesSinceInterstitial.current >= DELETES_PER_INTERSTITIAL && showInterstitialIfReady()) {
      deletesSinceInterstitial.current = 0;
    }

    const replacement = await pickReplacementContact(
      allContacts,
      favoriteContacts,
      importantContactIds,
      fiveContacts,
      id
    );

    const updated = fiveContacts.filter(c => c.id !== id);
    if (replacement) {
      setFiveContacts([...updated, replacement]);
    } else {
      setFiveContacts(updated);
    }
    // Remove from allContacts pool so it won't reappear immediately
    setAllContacts(prev => prev.filter(c => c.id !== id));
  }, [allContacts, favoriteContacts, importantContactIds, fiveContacts, deletesLimit, showInterstitialIfReady]);

  const grantBonusDeletes = useCallback(async () => {
    await incrementCounter("deletes_bonus", REWARDED_BONUS_DELETES);
    setShowSubModal(false);
    Alert.alert("Reward unlocked", `You got ${REWARDED_BONUS_DELETES} extra deletes for today.`);
  }, []);

  // ─── Toggle important contact ─────────────────────────────────────────────

  const handleToggleImportant = useCallback(async (contact: MyContact) => {
    const alreadyVip = importantContactIds.includes(contact.id);
    const vipLimit = tier === "basic" ? MAX_BASIC_VIP_CONTACTS : Infinity;
    if (!alreadyVip && importantContactIds.length >= vipLimit) {
      Alert.alert(
        "VIP limit reached",
        `Basic includes up to ${MAX_BASIC_VIP_CONTACTS} VIP contacts.`
      );
      return;
    }
    const nextIds = alreadyVip
      ? importantContactIds.filter((id) => id !== contact.id)
      : [...importantContactIds, contact.id];
    const nextContacts = nextIds
      .map((id) => allContacts.find((entry) => entry.id === id))
      .filter((entry): entry is MyContact => Boolean(entry));
    await setVipContacts(nextContacts);
    setImportantContactIdsState(nextIds);
  }, [allContacts, importantContactIds, tier]);

  // ─── Toggle favorite ──────────────────────────────────────────────────────

  // <Contact> already persists the change to storage; re-read it here instead of
  // writing this screen's in-memory copy, which may be stale (e.g. a favorite removed
  // on the Favorites tab would otherwise be resurrected).
  const handleToggleFavorite = useCallback(async (_contact: MyContact, _isFav: boolean) => {
    try {
      const raw = await AsyncStorage.getItem("favoriteContacts");
      setFavoriteContacts(raw ? JSON.parse(raw) : []);
    } catch (error) {
      console.error("Failed to refresh favorites:", error);
    }
  }, []);

  const openContactScheduler = useCallback((contact: MyContact) => {
    const number = contact.phoneNumbers?.[0]?.number;
    if (!number) {
      Alert.alert("No phone number", "This contact does not have a number to schedule.");
      return;
    }
    setContactInput(number);
    setContactPickerMode("manual");
    setCallModalVisible(true);
  }, []);

  const saveBirthday = async () => {
    if (tier !== "elite") {
      setBirthdayModalVisible(false);
      setShowSubscriptionModal(true);
      return;
    }
    const phone = selectedBirthdayContact?.phoneNumbers?.[0]?.number;
    if (!selectedBirthdayContact || !phone) {
      Alert.alert("Choose a contact", "Select a contact with a saved phone number.");
      return;
    }
    const reminder: BirthdayReminder = {
      id: selectedBirthdayContact.id,
      contactId: selectedBirthdayContact.id,
      name: selectedBirthdayContact.name,
      phone,
      app: "phone",
      month: birthdayDate.getMonth() + 1,
      day: birthdayDate.getDate(),
      notificationId: "",
    };
    const updated = [
      ...birthdayReminders.filter((entry) => entry.id !== reminder.id),
      reminder,
    ];
    try {
      await AsyncStorage.setItem("@callinster/birthday_reminders", JSON.stringify(updated));
      setBirthdayReminders(updated);
      setBirthdayModalVisible(false);
      setSelectedBirthdayContact(null);
      setBirthdaySearchQuery("");
      setBirthdayDate(new Date());
      Alert.alert("Birthday saved", `A yearly reminder is set for ${reminder.name}.`);
    } catch (error) {
      console.error("Could not save birthday reminder:", error);
      Alert.alert("Save failed", "The birthday reminder could not be saved.");
    }
  };

  const removeBirthday = (id: string) => {
    Alert.alert("Remove birthday?", "Its yearly reminder will be cancelled.", [
      { text: "Keep", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: () => {
          const updated = birthdayReminders.filter((entry) => entry.id !== id);
          void AsyncStorage.setItem("@callinster/birthday_reminders", JSON.stringify(updated))
            .then(() => setBirthdayReminders(updated))
            .catch((error) => {
              console.error("Could not remove birthday reminder:", error);
              Alert.alert("Remove failed", "The birthday reminder could not be removed.");
            });
        },
      },
    ]);
  };

  // ─── Scheduler ───────────────────────────────────────────────────────────

  const scheduleCall = async () => {
    if (!contactInput || !selectedApp) {
      Alert.alert("Error", "Please enter a contact and select a calling app");
      return;
    }
    const app = callingApps.find(a => a.id === selectedApp);
    if (!app) { Alert.alert("Error", "Invalid calling app selected"); return; }
    const permissionsGranted = await setupNotifications();
    if (!permissionsGranted) return;
    const callTime = getCombinedDateTime();
    if (callTime <= new Date(Date.now() + 60000)) {
      Alert.alert("Error", "Please select a future time (at least 1 minute from now)");
      return;
    }
    setIsScheduling(true);
    let scheduledNotificationId: string | null = null;
    try {
      const cleanedContact = cleanContact(contactInput, app.requiresUsername || false);
      const normalizePhone = (value: string) => value.replace(/\D/g, "");
      const vipContact = allContacts.find((contact) =>
        importantContactIds.includes(contact.id) &&
        contact.phoneNumbers?.some(
          (phone) => normalizePhone(phone.number) === normalizePhone(cleanedContact)
        )
      );
      const isVipCall = Boolean(vipContact);
      const callTitle = `${isVipCall ? "⭐ VIP: " : ""}Time to call ${contactInput}`;
      const notificationId = await Notifications.scheduleNotificationAsync({
        content: {
          title: callTitle,
          body: `Scheduled call via ${app.name}`,
          data: {
            app: selectedApp,
            contact: cleanedContact,
            type: "scheduled-call",
            contactId: isVipCall ? vipContact?.id : undefined,
            contactName: isVipCall ? vipContact?.name : contactInput.trim(),
            vip: isVipCall,
          },
          sound: true,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: callTime,
          ...(Platform.OS === "android" && {
            channelId: isVipCall ? "vip-call-notifications" : "call-notifications",
          }),
        },
      });
      scheduledNotificationId = notificationId;
      const callData: ScheduledCall = {
        id: Date.now().toString(),
        contact: contactInput,
        app: selectedApp,
        time: callTime.toISOString(),
        notificationId,
      };
      const updatedCalls = [...scheduledCalls, callData];
      await AsyncStorage.setItem("scheduledCalls", JSON.stringify(updatedCalls));
      await recordNotificationEvent({
        id: `scheduled-${notificationId}`,
        notificationId,
        type: "scheduled-call",
        contactId: isVipCall ? vipContact?.id : undefined,
        contactName: contactInput.trim(),
        contactPhone: cleanedContact,
        app: selectedApp,
        vip: isVipCall,
        title: callTitle,
        body: `Scheduled call via ${app.name}`,
        scheduledFor: callTime.toISOString(),
        status: "pending",
        createdAt: new Date().toISOString(),
      });
      setScheduledCalls(updatedCalls);
      setCallModalVisible(false);
      Alert.alert("Success ✓", `Call scheduled for ${formatDisplayDateTime(callTime)}`);
    } catch {
      if (scheduledNotificationId) {
        await Notifications.cancelScheduledNotificationAsync(scheduledNotificationId);
        await markNotificationStatus(scheduledNotificationId, "rejected");
      }
      Alert.alert("Error", "Failed to schedule call. Please try again.");
    } finally {
      setIsScheduling(false);
      setContactInput("");
      setSelectedApp(null);
      setDate(new Date());
      setTime(new Date());
    }
  };

  const cancelScheduledCall = async (scheduledCall: ScheduledCall) => {
    try {
      await Notifications.cancelScheduledNotificationAsync(scheduledCall.notificationId);
      await markNotificationStatus(scheduledCall.notificationId, "rejected");
      const updatedCalls = scheduledCalls.filter(c => c.id !== scheduledCall.id);
      setScheduledCalls(updatedCalls);
      await AsyncStorage.setItem("scheduledCalls", JSON.stringify(updatedCalls));
      Alert.alert("Cancelled", "Scheduled call removed");
    } catch {
      Alert.alert("Error", "Failed to cancel scheduled call");
    }
  };

  const handleCheckInAnswer = async (answer?: string) => {
    try {
      if (answer) {
        await AsyncStorage.setItem("@callinster/ai_personalization", answer);
      }
      await AsyncStorage.setItem(
        "@callinster/ai_checkin_last_shown",
        String(Date.now())
      );
      setCheckInVisible(false);
    } catch (error) {
      console.error("Failed saving AI personalization preference:", error);
      Alert.alert("Couldn't save", "Please try again in a moment.");
    }
  };

  const onChangeDate = (event: DateTimePickerEvent, selectedDate?: Date) => {
    const currentDate = selectedDate || (mode === "date" ? date : time);
    if (Platform.OS === "android") { setShowDatePicker(false); setShowTimePicker(false); }
    if (event.type === "set") {
      if (mode === "date") setDate(currentDate);
      else setTime(currentDate);
    }
  };

  const showDatepicker = () => { setMode("date"); setShowDatePicker(true); };
  const showTimepicker = () => { setMode("time"); setShowTimePicker(true); };

  // ─── Contact search (for schedule modal) ─────────────────────────────────

  const handleContactSearch = (query: string) => {
    setContactSearchQuery(query);
    if (query.trim()) {
      setFilteredContacts(
        allContacts.filter(
          c =>
            c.name.toLowerCase().includes(query.toLowerCase()) ||
            c.phoneNumbers?.some(p => p.number.includes(query))
        )
      );
    } else {
      setFilteredContacts([]);
    }
  };

  // ─── Save weekly preferences ──────────────────────────────────────────────

  const savePreferences = async (newPreferences: WeeklyPreferences) => {
    try {
      await AsyncStorage.setItem("weeklyPreferences", JSON.stringify(newPreferences));
      setWeeklyPreferences(newPreferences);
    } catch {
      Alert.alert("Error", "Failed to save preferences");
    }
  };

  // ─── Rendered list items ──────────────────────────────────────────────────

  const renderScheduledCall = ({ item }: { item: ScheduledCall }) => (
    <View style={localStyles.scheduledCallRow}>
      <View style={{ flex: 1 }}>
        <Text style={[localStyles.scheduledCallName, { color: colors.text }]}>{item.contact}</Text>
        <Text style={{ color: colors.textSecondary, fontSize: 13 }}>{formatAppName(item.app)}</Text>
        <Text style={{ color: colors.subtext, fontSize: 12 }}>{formatDisplayDateTime(new Date(item.time))}</Text>
      </View>
      <TouchableOpacity onPress={() => cancelScheduledCall(item)} style={localStyles.cancelCallBtn}>
        <Ionicons name="close-circle" size={24} color="#F44336" />
      </TouchableOpacity>
    </View>
  );

  // ─── Determine display contacts ───────────────────────────────────────────

  const displayContacts = searchQuery.trim()
    ? allContacts.filter(c =>
        c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        c.phoneNumbers?.some(p => p.number.includes(searchQuery))
      )
    : fiveContacts;

  // ─── JSX ──────────────────────────────────────────────────────────────────

  return (
    <Drawer
      open={drawerOpen}
      onOpen={() => setDrawerOpen(true)}
      onClose={() => setDrawerOpen(false)}
      renderDrawerContent={() => (
        <View style={[localStyles.drawer, { backgroundColor: colors.surface }]}>
          {/* Drawer Header */}
          <ImageBackground
            source={require("../../assets/images/banners/banner-hero.png")}
            style={localStyles.drawerHeader}
            imageStyle={{ opacity: 0.85 }}
          >
            <Image
              source={require("../../assets/images/dashboardLogo.png")}
              style={localStyles.drawerLogo}
              resizeMode="contain"
            />
            <ThemeSwitch />
          </ImageBackground>

          <Text style={[localStyles.drawerSectionLabel, { color: colors.subtext }]}>TOOLS</Text>

          <TouchableOpacity
            style={[localStyles.drawerItem, { backgroundColor: colors.card }]}
            onPress={() => { setDrawerOpen(false); setCallModalVisible(true); }}
          >
            <View style={[localStyles.drawerItemIcon, { backgroundColor: "#e8eaff" }]}>
              <Ionicons name="alarm-outline" size={20} color={colors.primary} />
            </View>
            <Text style={[localStyles.drawerItemText, { color: colors.text }]}>Schedule a Call</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.subtext} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[localStyles.drawerItem, { backgroundColor: colors.card }]}
            onPress={() => { setDrawerOpen(false); setModalVisible(true); }}
          >
            <View style={[localStyles.drawerItemIcon, { backgroundColor: "#ffe8ed" }]}>
              <Ionicons name="filter-outline" size={20} color={COLORS.heart} />
            </View>
            <Text style={[localStyles.drawerItemText, { color: colors.text }]}>Avoid Prefixes</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.subtext} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[localStyles.drawerItem, { backgroundColor: colors.card }]}
            onPress={() => { setTempWeeklyPreferences(weeklyPreferences); setDrawerOpen(false); setShowPreferencesModal(true); }}
          >
            <View style={[localStyles.drawerItemIcon, { backgroundColor: "#e8f5e9" }]}>
              <Ionicons name="calendar-outline" size={20} color="#2e7d32" />
            </View>
            <Text style={[localStyles.drawerItemText, { color: colors.text }]}>Weekly Preferences</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.subtext} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[localStyles.drawerItem, { backgroundColor: colors.card }]}
            onPress={() => {
              setDrawerOpen(false);
              if (tier !== "elite") setShowSubscriptionModal(true);
              else setBirthdayModalVisible(true);
            }}
          >
            <View style={[localStyles.drawerItemIcon, { backgroundColor: "#fff7e6" }]}>
              <Ionicons name="gift-outline" size={20} color="#b45309" />
            </View>
            <Text style={[localStyles.drawerItemText, { color: colors.text }]}>Birthdays (Elite)</Text>
            <Ionicons name={tier === "elite" ? "chevron-forward" : "lock-closed"} size={16} color={colors.subtext} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[localStyles.drawerItem, { backgroundColor: colors.card }]}
            onPress={() => { setDrawerOpen(false); setNotifHistoryVisible(true); }}
          >
            <View style={[localStyles.drawerItemIcon, { backgroundColor: "#fff0e8" }]}>
              <Ionicons name="notifications-outline" size={20} color="#b45309" />
            </View>
            <Text style={[localStyles.drawerItemText, { color: colors.text }]}>Notification History</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.subtext} />
          </TouchableOpacity>

          {scheduledCalls.length > 0 && (
            <View style={{ marginTop: 24 }}>
              <Text style={[localStyles.drawerSectionLabel, { color: colors.subtext }]}>UPCOMING CALLS</Text>
              <FlatList
                data={scheduledCalls}
                keyExtractor={item => item.id}
                renderItem={renderScheduledCall}
                style={{ maxHeight: 260 }}
              />
            </View>
          )}
        </View>
      )}
    >
      <View style={[styles.container, { backgroundColor: colors.background, flex: 1 }]}>
        {/* Header */}
        <View
          style={[
            localStyles.header,
            {
              backgroundColor: colors.background,
              borderBottomColor: colors.border,
              paddingTop: insets.top + 8,
            },
          ]}
        >
          <View style={{ flexDirection: "row", alignItems: "center", flexShrink: 0 }}>
            <TouchableOpacity onPress={() => setDrawerOpen(true)} style={localStyles.menuBtn}>
              <Ionicons name="menu" size={26} color={colors.primary} />
            </TouchableOpacity>
            <Image
              source={require("../../assets/images/icon.png")}
              style={{ width: 24, height: 24, resizeMode: "contain", marginRight: 8 }}
            />
          </View>

          {canUseSearch && (
            <View style={[localStyles.searchBar, { backgroundColor: colors.input, borderColor: colors.border }]}>
              <Ionicons name="search-outline" size={16} color={colors.placeholder} style={{ marginRight: 6 }} />
              <TextInput
                placeholder="Search contacts..."
                placeholderTextColor={colors.placeholder}
                style={{ flex: 1, color: colors.text2, fontSize: 14 }}
                onChangeText={text => {
                  setSearchQuery(text);
                  setSearching(true);
                  if (searchTimeout.current) clearTimeout(searchTimeout.current);
                  searchTimeout.current = setTimeout(() => setSearching(false), 300);
                }}
                value={searchQuery}
              />
            </View>
          )}

          <TouchableOpacity style={localStyles.scheduleBell} onPress={() => setNotifHistoryVisible(true)}>
            <Ionicons name="notifications-outline" size={22} color={colors.primary} />
          </TouchableOpacity>
          <TouchableOpacity
            style={localStyles.scheduleBell}
            onPress={() => {
              void fetchContacts();
              // A fresh batch of contacts is a natural transition point (frequency-capped).
              showInterstitialIfReady();
            }}
          >
            <Ionicons name="refresh-outline" size={22} color={colors.primary} />
          </TouchableOpacity>
          <TouchableOpacity style={localStyles.scheduleBell} onPress={() => setCallModalVisible(true)}>
            <Ionicons name="alarm-outline" size={22} color={colors.primary} />
          </TouchableOpacity>
        </View>

        <GestureScrollView
          style={{ flex: 1, marginBottom: Platform.OS === "android" ? 62 : 80 }}
          showsVerticalScrollIndicator={false}
        >
          {!loading && (
            <>
              <AppOpenAdOnLaunch />
              <Carousel data={homeCarouselData} />
            </>
          )}
          <CallinsterCarousel
            visible={callinsterModalVisible}
            onClose={() => setCallinsterModalVisible(false)}
          />

          {/* ── Avoid Prefixes Modal ── */}
          <Modal visible={modalVisible} transparent animationType="slide">
            <View style={[localStyles.modalOverlay, { backgroundColor: colors.overlay }]}>
              <View style={[localStyles.modalCard, { backgroundColor: colors.surface }]}>
                <View style={localStyles.modalHeader}>
                  <Text style={[localStyles.modalTitle, { color: colors.text }]}>Avoid Prefixes</Text>
                  <TouchableOpacity onPress={() => setModalVisible(false)}>
                    <Ionicons name="close" size={24} color={colors.subtext} />
                  </TouchableOpacity>
                </View>

                <Text style={[localStyles.sectionLabel, { color: colors.textSecondary }]}>
                  Number prefixes (e.g. 080, +234)
                </Text>
                <View style={localStyles.inputRow}>
                  <TextInput
                    placeholder="Enter prefix..."
                    placeholderTextColor={colors.placeholder}
                    style={[localStyles.prefixInput, { borderColor: colors.border, backgroundColor: colors.input, color: colors.text2 }]}
                    value={inputPrefix}
                    onChangeText={setInputPrefix}
                  />
                  <TouchableOpacity
                    style={[localStyles.addBtn, { backgroundColor: colors.primary }]}
                    onPress={() => {
                      if (inputPrefix.trim() && !avoidPrefixes.includes(inputPrefix.trim())) {
                        const newPrefixes = [...avoidPrefixes, inputPrefix.trim()];
                        setAvoidPrefixes(newPrefixes);
                        AsyncStorage.setItem("avoidPrefixes", JSON.stringify(newPrefixes));
                        setInputPrefix("");
                      }
                    }}
                  >
                    <Ionicons name="add" size={20} color="#fff" />
                  </TouchableOpacity>
                </View>
                <View style={{ marginBottom: 12 }}>
                  {avoidPrefixes.map((prefix, idx) => (
                    <View key={idx} style={localStyles.tagRow}>
                      <Text style={[localStyles.tagText, { color: colors.text }]}>{prefix}</Text>
                      <TouchableOpacity
                        onPress={() => {
                          const updated = avoidPrefixes.filter(p => p !== prefix);
                          setAvoidPrefixes(updated);
                          AsyncStorage.setItem("avoidPrefixes", JSON.stringify(updated));
                        }}
                      >
                        <Ionicons name="close-circle" size={18} color={COLORS.heart} />
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>

                <Text style={[localStyles.sectionLabel, { color: colors.textSecondary }]}>
                  Name prefixes (e.g. KC, Cashflow)
                </Text>
                <View style={localStyles.inputRow}>
                  <TextInput
                    placeholder="Enter name prefix..."
                    placeholderTextColor={colors.placeholder}
                    style={[localStyles.prefixInput, { borderColor: colors.border, backgroundColor: colors.input, color: colors.text2 }]}
                    value={inputNamePrefix}
                    onChangeText={setInputNamePrefix}
                  />
                  <TouchableOpacity
                    style={[localStyles.addBtn, { backgroundColor: colors.primary }]}
                    onPress={() => {
                      if (inputNamePrefix.trim() && !avoidNamePrefixes.includes(inputNamePrefix.trim())) {
                        const newPrefixes = [...avoidNamePrefixes, inputNamePrefix.trim()];
                        setAvoidNamePrefixes(newPrefixes);
                        AsyncStorage.setItem("avoidNamePrefixes", JSON.stringify(newPrefixes));
                        setInputNamePrefix("");
                      }
                    }}
                  >
                    <Ionicons name="add" size={20} color="#fff" />
                  </TouchableOpacity>
                </View>
                <View style={{ marginBottom: 16 }}>
                  {avoidNamePrefixes.map((prefix, idx) => (
                    <View key={idx} style={localStyles.tagRow}>
                      <Text style={[localStyles.tagText, { color: colors.text }]}>{prefix}</Text>
                      <TouchableOpacity
                        onPress={() => {
                          const updated = avoidNamePrefixes.filter(p => p !== prefix);
                          setAvoidNamePrefixes(updated);
                          AsyncStorage.setItem("avoidNamePrefixes", JSON.stringify(updated));
                        }}
                      >
                        <Ionicons name="close-circle" size={18} color={COLORS.heart} />
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>

                <TouchableOpacity
                  style={[localStyles.doneBtn, { backgroundColor: colors.primary }]}
                  onPress={() => setModalVisible(false)}
                >
                  <Text style={{ color: "#fff", fontWeight: "700", fontSize: 15 }}>Done</Text>
                </TouchableOpacity>
              </View>
            </View>
          </Modal>

          {/* ── Delete Limit → Subscription Modal ── */}
          <SubscriptionModal
            visible={showSubscriptionModal}
            onClose={() => setShowSubscriptionModal(false)}
          />

          <Modal
            visible={birthdayModalVisible}
            transparent
            animationType="slide"
            onRequestClose={() => setBirthdayModalVisible(false)}
          >
            <View style={[localStyles.modalOverlay, { backgroundColor: colors.overlay }]}>
              <View style={[localStyles.modalCard, { backgroundColor: colors.surface, maxHeight: "85%" }]}>
                <View style={localStyles.modalHeader}>
                  <Text style={[localStyles.modalTitle, { color: colors.text }]}>Birthday reminders</Text>
                  <TouchableOpacity onPress={() => setBirthdayModalVisible(false)}>
                    <Ionicons name="close" size={24} color={colors.subtext} />
                  </TouchableOpacity>
                </View>
                <Text style={{ color: colors.subtext, marginBottom: 12 }}>
                  Choose a contact and birthday. Callinster will remind you each year.
                </Text>
                <TextInput
                  style={[localStyles.contactInput, { borderColor: colors.border, backgroundColor: colors.input, color: colors.text2 }]}
                  value={birthdaySearchQuery}
                  onChangeText={(query) => {
                    setBirthdaySearchQuery(query);
                    setSelectedBirthdayContact(null);
                  }}
                  placeholder="Search contacts or phone numbers"
                  placeholderTextColor={colors.placeholder}
                />
                {birthdaySearchQuery.trim() && !selectedBirthdayContact ? (
                  <ScrollView style={{ maxHeight: 160, marginVertical: 8 }}>
                    {allContacts
                      .filter((contact) =>
                        contact.name.toLowerCase().includes(birthdaySearchQuery.toLowerCase()) ||
                        contact.phoneNumbers?.some((phone) => phone.number.includes(birthdaySearchQuery))
                      )
                      .slice(0, 8)
                      .map((contact) => (
                        <TouchableOpacity
                          key={contact.id}
                          onPress={() => {
                            setSelectedBirthdayContact(contact);
                            setBirthdaySearchQuery(contact.name);
                          }}
                          style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.divider }}
                        >
                          <Text style={{ color: colors.text, fontWeight: "600" }}>{contact.name}</Text>
                          <Text style={{ color: colors.subtext, fontSize: 12 }}>
                            {contact.phoneNumbers?.[0]?.number || "No phone number"}
                          </Text>
                        </TouchableOpacity>
                      ))}
                  </ScrollView>
                ) : null}
                {selectedBirthdayContact ? (
                  <Text style={{ color: colors.primary, fontWeight: "700", marginVertical: 8 }}>
                    {selectedBirthdayContact.name} - {selectedBirthdayContact.phoneNumbers?.[0]?.number}
                  </Text>
                ) : null}
                <TouchableOpacity
                  onPress={() => setShowBirthdayPicker((visible) => !visible)}
                  style={[localStyles.timeBtn, { borderColor: colors.border, backgroundColor: colors.card, marginVertical: 10 }]}
                >
                  <Ionicons name="calendar-outline" size={18} color={colors.primary} style={{ marginRight: 8 }} />
                  <Text style={{ color: colors.text }}>
                    {birthdayDate.toLocaleDateString(undefined, { month: "long", day: "numeric" })}
                  </Text>
                </TouchableOpacity>
                {showBirthdayPicker ? (
                  <DateTimePicker
                    value={birthdayDate}
                    mode="date"
                    display="default"
                    maximumDate={new Date()}
                    onChange={(event, value) => {
                      if (event.type === "set" && value) setBirthdayDate(value);
                      if (Platform.OS === "android") setShowBirthdayPicker(false);
                    }}
                  />
                ) : null}
                {birthdayReminders.map((birthday) => (
                  <View key={birthday.id} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 8 }}>
                    <Text style={{ color: colors.text, flex: 1 }}>
                      {birthday.name} - {new Date(2000, birthday.month - 1, birthday.day).toLocaleDateString(undefined, { month: "long", day: "numeric" })}
                    </Text>
                    <TouchableOpacity onPress={() => removeBirthday(birthday.id)}>
                      <Ionicons name="trash-outline" size={18} color={colors.error} />
                    </TouchableOpacity>
                  </View>
                ))}
                <TouchableOpacity
                  style={[localStyles.doneBtn, { backgroundColor: colors.primary, marginTop: 16 }]}
                  onPress={() => void saveBirthday()}
                >
                  <Text style={{ color: "#fff", fontWeight: "700", fontSize: 15 }}>Save birthday</Text>
                </TouchableOpacity>
              </View>
            </View>
          </Modal>

          {/* ── Daily delete limit: rewarded ad or upgrade ── */}
          <Modal
            visible={showSubModal}
            transparent
            animationType="slide"
            onRequestClose={() => setShowSubModal(false)}
          >
            <View style={[localStyles.modalOverlay, { backgroundColor: colors.overlay }]}>
              <View style={[localStyles.upgradeCard, { backgroundColor: colors.surface }]}>
                <Text style={[localStyles.upgradeTitle, { color: colors.primary }]}>Daily Limit Reached</Text>
                <Text style={{ color: colors.textSecondary, marginBottom: 20, textAlign: "center" }}>
                  You&apos;ve reached your daily delete limit. Watch a short ad for more, or upgrade.
                </Text>
                <RewardedAdButton
                  label={`Watch an ad for +${REWARDED_BONUS_DELETES} deletes`}
                  onReward={() => { void grantBonusDeletes(); }}
                  onUnavailable={() =>
                    Alert.alert("No ad available", "Please try again in a moment.")
                  }
                />
                <TouchableOpacity
                  style={[localStyles.upgradePrimaryBtn, { backgroundColor: colors.primary }]}
                  onPress={() => { setShowSubModal(false); setShowSubscriptionModal(true); }}
                >
                  <Text style={{ color: "#fff", fontWeight: "700", fontSize: 15 }}>See Plans</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={localStyles.upgradeSecondaryBtn}
                  onPress={() => setShowSubModal(false)}
                >
                  <Text style={{ color: colors.subtext, fontWeight: "600" }}>Maybe Later</Text>
                </TouchableOpacity>
              </View>
            </View>
          </Modal>

          {/* ── Contact List ── */}
          {loading && !searchQuery.trim() ? (
            <Loader size="large" style={{ flex: 1, backgroundColor: colors.background }} />
          ) : searching ? (
            <Loader size="large" style={{ flex: 1, backgroundColor: colors.background }} />
          ) : (
            <View style={{ paddingHorizontal: 4 }}>
              <RewardedAdButton
                label={`Watch an ad for +${REWARDED_BONUS_DELETES} deletes today`}
                onReward={() => { void grantBonusDeletes(); }}
                onUnavailable={() =>
                  Alert.alert("No ad available", "Please try again in a moment.")
                }
              />
              {displayContacts.length === 0 && searchQuery.trim() ? (
                <View style={{ alignItems: "center", justifyContent: "center", paddingVertical: 40, opacity: 0.6 }}>
                  <Ionicons name="search-outline" size={48} color={colors.subtext} style={{ marginBottom: 12 }} />
                  <Text style={{ color: colors.textSecondary, fontSize: 16, fontWeight: "500", textAlign: "center" }}>
                    Contact not found
                  </Text>
                  <Text style={{ color: colors.subtext, fontSize: 13, marginTop: 4, textAlign: "center" }}>
                    Try searching with a different name.
                  </Text>
                </View>
              ) : (
                displayContacts.map(contact => (
                  <Contact
                    key={contact.id}
                    contact={contact}
                    onDelete={() => { void handleDelete(contact.id); }}
                    onFavorite={handleToggleFavorite}
                    onToggleImportant={() => handleToggleImportant(contact)}
                    onSchedule={openContactScheduler}
                    showHeart={canUseFavorites}
                    isImportant={importantContactIds.includes(contact.id)}
                    weeklyPreferences={weeklyPreferences}
                  />
                ))
              )}
            </View>
          )}
          {!loading && <AdMobBanner />}
        </GestureScrollView>

        {/* ── Schedule Call Bottom Sheet ── */}
        <Modal
          animationType="slide"
          transparent
          visible={callModalVisible}
          onRequestClose={() => setCallModalVisible(false)}
        >
          <View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.5)" }}>
            <View style={[localStyles.callModal, { backgroundColor: colors.surface }]}>
              <View style={localStyles.sheetHandle} />
              <View style={localStyles.modalHeader}>
                <Text style={[localStyles.modalTitle, { color: colors.text }]}>Schedule a Call</Text>
                <TouchableOpacity onPress={() => setCallModalVisible(false)} style={localStyles.closeBtn}>
                  <Ionicons name="close" size={24} color={colors.subtext} />
                </TouchableOpacity>
              </View>

              <Text style={[localStyles.sectionLabel, { color: colors.textSecondary, marginTop: 8 }]}>Choose App</Text>
              <FlatList
                data={callingApps}
                keyExtractor={item => item.id}
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ marginBottom: 16, flexGrow: 0 }}
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={[
                      localStyles.appChip,
                      {
                        backgroundColor: selectedApp === item.id ? colors.primary : colors.card,
                        borderColor: selectedApp === item.id ? colors.primary : colors.border,
                      },
                    ]}
                    onPress={() => { setSelectedApp(item.id); setContactInput(""); }}
                  >
                    <Ionicons
                      name={item.icon}
                      size={20}
                      color={selectedApp === item.id ? "#fff" : colors.textSecondary}
                    />
                    <Text
                      style={[
                        localStyles.appChipText,
                        { color: selectedApp === item.id ? "#fff" : colors.textSecondary },
                      ]}
                    >
                      {item.name}
                    </Text>
                  </TouchableOpacity>
                )}
              />

              <Text style={[localStyles.sectionLabel, { color: colors.textSecondary }]}>Contact Details</Text>
              <View style={{ flexDirection: "row", marginBottom: 12 }}>
                {(["manual", "contacts"] as ContactPickerMode[]).map(m => (
                  <TouchableOpacity
                    key={m}
                    style={[
                      localStyles.modeTab,
                      {
                        backgroundColor: contactPickerMode === m ? colors.primary : colors.card,
                        borderColor: colors.border,
                      },
                    ]}
                    onPress={() => setContactPickerMode(m)}
                  >
                    <Text style={{ color: contactPickerMode === m ? "#fff" : colors.textSecondary, fontWeight: "600", fontSize: 13 }}>
                      {m === "manual" ? "Manual Input" : "Pick Contact"}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {contactPickerMode === "manual" ? (
                <TextInput
                  style={[localStyles.contactInput, { borderColor: colors.border, backgroundColor: colors.input, color: colors.text2 }]}
                  onChangeText={setContactInput}
                  value={contactInput}
                  placeholder={
                    selectedApp && callingApps.find(a => a.id === selectedApp)?.requiresUsername
                      ? "Enter username or ID"
                      : "Enter phone number"
                  }
                  placeholderTextColor={colors.placeholder}
                  keyboardType={
                    selectedApp && callingApps.find(a => a.id === selectedApp)?.requiresUsername
                      ? "default"
                      : "phone-pad"
                  }
                />
              ) : (
                <View>
                  <TextInput
                    style={[localStyles.contactInput, { borderColor: colors.border, backgroundColor: colors.input, color: colors.text2 }]}
                    onChangeText={handleContactSearch}
                    value={contactSearchQuery}
                    placeholder="Search contacts..."
                    placeholderTextColor={colors.placeholder}
                  />
                  {contactSearchQuery.trim().length > 0 && (
                    <ScrollView
                      style={[localStyles.contactDropdown, { borderColor: colors.border }]}
                      showsVerticalScrollIndicator={false}
                    >
                      {filteredContacts.map(contact => (
                        <TouchableOpacity
                          key={contact.id}
                          style={[localStyles.contactDropdownItem, { borderBottomColor: colors.divider }]}
                          onPress={() => {
                            setContactInput(contact.phoneNumbers?.[0]?.number || "");
                            setContactSearchQuery("");
                            setContactPickerMode("manual");
                          }}
                        >
                          <View style={[localStyles.miniAvatar, { backgroundColor: getAvatarColor(contact.name) }]}>
                            <Text style={{ color: "#fff", fontWeight: "700", fontSize: 14 }}>
                              {contact.name.charAt(0).toUpperCase()}
                            </Text>
                          </View>
                          <View>
                            <Text style={{ color: colors.text, fontWeight: "500" }}>{contact.name}</Text>
                            <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                              {contact.phoneNumbers?.[0]?.number}
                            </Text>
                          </View>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  )}
                </View>
              )}

              <Text style={[localStyles.sectionLabel, { color: colors.textSecondary, marginTop: 12 }]}>
                Schedule Time
              </Text>
              {showDatePicker && (
                <DateTimePicker
                  testID="datePicker"
                  value={date}
                  mode="date"
                  is24Hour
                  display="default"
                  onChange={onChangeDate}
                  minimumDate={new Date()}
                />
              )}
              {showTimePicker && (
                <DateTimePicker
                  testID="timePicker"
                  value={time}
                  mode="time"
                  is24Hour={false}
                  display="default"
                  onChange={onChangeDate}
                />
              )}
              <View style={{ flexDirection: "row", marginBottom: 16 }}>
                <TouchableOpacity
                  style={[localStyles.timeBtn, { borderColor: colors.border, backgroundColor: colors.card }]}
                  onPress={showDatepicker}
                >
                  <Ionicons name="calendar-outline" size={18} color={colors.primary} style={{ marginRight: 6 }} />
                  <Text style={{ color: colors.text }}>{date.toLocaleDateString()}</Text>
                </TouchableOpacity>
                <View style={{ width: 10 }} />
                <TouchableOpacity
                  style={[localStyles.timeBtn, { borderColor: colors.border, backgroundColor: colors.card }]}
                  onPress={showTimepicker}
                >
                  <Ionicons name="time-outline" size={18} color={colors.primary} style={{ marginRight: 6 }} />
                  <Text style={{ color: colors.text }}>
                    {time.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={[
                  localStyles.scheduleBtn,
                  {
                    backgroundColor: colors.primary,
                    opacity: isScheduling || !selectedApp || !contactInput.trim() ? 0.6 : 1,
                  },
                ]}
                onPress={scheduleCall}
                disabled={isScheduling || !selectedApp || !contactInput.trim()}
              >
                {isScheduling ? (
                  <ActivityIndicator color="white" />
                ) : (
                  <Text style={{ color: "white", fontWeight: "700", fontSize: 16 }}>Schedule Call</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* ── Weekly Preferences Modal ── */}
        <Modal
          visible={showPreferencesModal}
          transparent
          animationType="slide"
          onRequestClose={() => setShowPreferencesModal(false)}
        >
          <View style={[localStyles.modalOverlay, { backgroundColor: colors.overlay }]}>
            <View style={[localStyles.modalCard, { backgroundColor: colors.surface }]}>
              <View style={localStyles.modalHeader}>
                <Text style={[localStyles.modalTitle, { color: colors.text }]}>Weekly Preferences</Text>
                <TouchableOpacity onPress={() => setShowPreferencesModal(false)}>
                  <Ionicons name="close" size={24} color={colors.subtext} />
                </TouchableOpacity>
              </View>
              <ScrollView>
                {Object.entries(tempWeeklyPreferences).map(([day, prefs]) => (
                  <View
                    key={day}
                    style={[localStyles.prefRow, { borderBottomColor: colors.divider }]}
                  >
                    <Text style={[localStyles.dayText, { color: colors.text }]}>
                      {day.charAt(0).toUpperCase() + day.slice(1)}
                    </Text>
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      <TouchableOpacity
                        style={[
                          localStyles.prefChip,
                          {
                            backgroundColor: prefs.calls ? colors.primary : colors.card,
                            borderColor: colors.border,
                          },
                        ]}
                        onPress={() => {
                          const updated = {
                            ...tempWeeklyPreferences,
                            [day]: { ...tempWeeklyPreferences[day as keyof WeeklyPreferences], calls: !prefs.calls },
                          };
                          setTempWeeklyPreferences(updated);
                        }}
                      >
                        <Ionicons
                          name="call-outline"
                          size={14}
                          color={prefs.calls ? "#fff" : colors.textSecondary}
                        />
                        <Text style={{ color: prefs.calls ? "#fff" : colors.textSecondary, fontSize: 12, marginLeft: 4 }}>
                          Calls
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[
                          localStyles.prefChip,
                          {
                            backgroundColor: prefs.messages ? colors.secondary : colors.card,
                            borderColor: colors.border,
                          },
                        ]}
                        onPress={() => {
                          const updated = {
                            ...tempWeeklyPreferences,
                            [day]: { ...tempWeeklyPreferences[day as keyof WeeklyPreferences], messages: !prefs.messages },
                          };
                          setTempWeeklyPreferences(updated);
                        }}
                      >
                        <Ionicons
                          name="chatbubble-outline"
                          size={14}
                          color={prefs.messages ? "#fff" : colors.textSecondary}
                        />
                        <Text style={{ color: prefs.messages ? "#fff" : colors.textSecondary, fontSize: 12, marginLeft: 4 }}>
                          Msg
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}
              </ScrollView>
              <View style={{ flexDirection: "row", marginTop: 16, gap: 10 }}>
                <TouchableOpacity
                  style={[localStyles.cancelPrefsBtn, { borderColor: colors.border }]}
                  onPress={() => setShowPreferencesModal(false)}
                >
                  <Text style={{ color: colors.textSecondary, fontWeight: "600" }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[localStyles.savePrefsBtn, { backgroundColor: colors.primary }]}
                  onPress={async () => { await savePreferences(tempWeeklyPreferences); setShowPreferencesModal(false); }}
                >
                  <Text style={{ color: "#fff", fontWeight: "700" }}>Save</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>

        {/* ── Notification History Modal ── */}
        <Modal
          visible={checkInVisible}
          transparent
          animationType="fade"
          onRequestClose={() => void handleCheckInAnswer()}
        >
          <View style={[localStyles.checkInOverlay, { backgroundColor: colors.overlay }]}>
            <View style={[localStyles.checkInCard, { backgroundColor: colors.surface }]}>
              <View style={localStyles.checkInHeading}>
                <Ionicons name="sparkles" size={20} color={colors.primary} />
                <Text style={[localStyles.checkInTitle, { color: colors.text }]}>
                  Make Callinster yours
                </Text>
              </View>
              <Text style={[localStyles.checkInQuestion, { color: colors.textSecondary }]}>
                {PERSONALIZATION_QUESTIONS[checkInQuestionIndex].question}
              </Text>
              <Text style={[localStyles.checkInPrivacy, { color: colors.subtext }]}>
                Your choice is saved on this device. If Gemini AI is configured, it may be
                used to write your reminders. Contact names and numbers are not shared for daily nudges.
              </Text>
              {PERSONALIZATION_QUESTIONS[checkInQuestionIndex].answers.map((answer) => (
                <TouchableOpacity
                  key={answer}
                  style={[localStyles.checkInAnswer, { borderColor: colors.border }]}
                  onPress={() => void handleCheckInAnswer(answer)}
                >
                  <Text style={{ color: colors.text, fontWeight: "600" }}>{answer}</Text>
                </TouchableOpacity>
              ))}
              <TouchableOpacity
                style={localStyles.checkInSkip}
                onPress={() => void handleCheckInAnswer()}
              >
                <Text style={{ color: colors.subtext, fontWeight: "600" }}>
                  Not now
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
        <NotificationHistoryModal
          visible={notifHistoryVisible}
          onClose={() => setNotifHistoryVisible(false)}
          onCallContact={(phoneOrContact, appId) => initiateCall(appId || "phone", phoneOrContact)}
        />
      </View>
    </Drawer>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const localStyles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingBottom: 8,
    borderBottomWidth: 1,
  },
  menuBtn: { marginRight: 8, padding: 4 },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    minWidth: 0,
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    marginRight: 4,
  },
  scheduleBell: {
    width: 34,
    height: 36,
    marginLeft: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  checkInOverlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  checkInCard: {
    width: "100%",
    maxWidth: 420,
    borderRadius: 20,
    padding: 20,
  },
  checkInHeading: { flexDirection: "row", alignItems: "center", gap: 8 },
  checkInTitle: { fontSize: 18, fontWeight: "800" },
  checkInQuestion: { fontSize: 14, lineHeight: 20, marginVertical: 14 },
  checkInPrivacy: { fontSize: 11.5, lineHeight: 16, marginBottom: 12 },
  checkInAnswer: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 13,
    marginBottom: 8,
  },
  checkInSkip: { alignItems: "center", paddingVertical: 10 },
  drawer: { flex: 1, paddingBottom: 20 },
  drawerHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 20,
    paddingTop: 50,
    marginBottom: 16,
  },
  drawerLogo: { width: 110, height: 48 },
  drawerSectionLabel: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1.2,
    paddingHorizontal: 16,
    marginBottom: 8,
    marginTop: 4,
  },
  drawerItem: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 12,
    marginBottom: 8,
    borderRadius: 12,
    padding: 14,
  },
  drawerItemIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  drawerItemText: { flex: 1, fontSize: 15, fontWeight: "600" },
  scheduledCallRow: { flexDirection: "row", alignItems: "center", padding: 12, borderRadius: 10 },
  scheduledCallName: { fontSize: 14, fontWeight: "600" },
  cancelCallBtn: { padding: 4 },
  modalOverlay: { flex: 1, justifyContent: "center", alignItems: "center" },
  modalCard: { width: "92%", borderRadius: 20, padding: 20, maxHeight: "85%" },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  modalTitle: { fontSize: 18, fontWeight: "700" },
  sectionLabel: {
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.5,
    marginBottom: 8,
    textTransform: "uppercase",
  },
  inputRow: { flexDirection: "row", marginBottom: 10 },
  prefixInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 15,
    marginRight: 8,
  },
  addBtn: { width: 40, height: 40, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  tagRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    marginBottom: 4,
    backgroundColor: "rgba(124,58,237,0.07)",
  },
  tagText: { fontSize: 14, fontWeight: "500" },
  doneBtn: { borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  upgradeCard: { width: "88%", borderRadius: 20, padding: 24, alignItems: "center", alignSelf: "center" },
  upgradeTitle: { fontSize: 20, fontWeight: "700", marginBottom: 8 },
  upgradePrimaryBtn: { width: "100%", borderRadius: 12, paddingVertical: 14, alignItems: "center", marginBottom: 10 },
  upgradeSecondaryBtn: { paddingVertical: 10, alignItems: "center" },
  callModal: { borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, maxHeight: "90%" },
  sheetHandle: { width: 40, height: 4, backgroundColor: "#E2E8F0", borderRadius: 2, alignSelf: "center", marginBottom: 16 },
  closeBtn: { padding: 4 },
  appChip: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    marginRight: 8,
  },
  appChipText: { fontSize: 12, fontWeight: "500", marginLeft: 6 },
  modeTab: { flex: 1, paddingVertical: 10, borderRadius: 10, borderWidth: 1, alignItems: "center", marginRight: 8 },
  contactInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
    marginBottom: 8,
  },
  contactDropdown: { maxHeight: 180, borderWidth: 1, borderRadius: 12, marginBottom: 8 },
  contactDropdownItem: { flexDirection: "row", alignItems: "center", padding: 10, borderBottomWidth: 1 },
  miniAvatar: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", marginRight: 10 },
  timeBtn: { flex: 1, flexDirection: "row", alignItems: "center", padding: 12, borderWidth: 1, borderRadius: 12 },
  scheduleBtn: { borderRadius: 14, paddingVertical: 16, alignItems: "center" },
  prefRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  dayText: { fontSize: 15, fontWeight: "600", textTransform: "capitalize" },
  prefChip: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  cancelPrefsBtn: { flex: 1, borderWidth: 1, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  savePrefsBtn: { flex: 1, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
});
