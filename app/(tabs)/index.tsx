import { useUser } from "@clerk/clerk-expo";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import DateTimePicker, {
  DateTimePickerAndroid,
  DateTimePickerEvent,
} from "@react-native-community/datetimepicker";
import * as Contacts from "expo-contacts";
import * as Device from "expo-device";
import * as IntentLauncher from "expo-intent-launcher";
import * as Linking from "expo-linking";
import * as Notifications from "expo-notifications";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  BackHandler,
  FlatList,
  Image,
  ImageBackground,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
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
import { AppOpenAdOnLaunch, RewardedAdButton, useAds } from "../../components/AdMob";
import Carousel from "../../components/Carousel";
import Contact from "../../components/Contact";
import Loader from "../../components/Loader";
import NotificationHistoryModal from "../../components/NotificationHistoryModal";
import SubscriptionModal from "../../components/SubscriptionModal";
import { ThemeSwitch } from "../../components/ThemeSwitch";
import VipQuickBar from "../../components/VipQuickBar";
import VipReachOutSheet, { ReachOutTarget } from "../../components/VipReachOutSheet";

// Context imports
import { useDialog } from "../../contexts/DialogContext";
import { useSubscription } from "../../contexts/SubscriptionContext";
import { useTheme } from "../../contexts/ThemeContext";

// Utility imports
import { COLORS } from "../../constants/theme";
import type { BirthdayReminder, MyContact, UserMood } from "../../types/callinster";
import {
  aiGenerateHomeBanner,
  aiGenerateMotivationalQuote,
  HomeBannerCopy,
} from "../../utils/ai";
import {
  buildCuratedBatch,
  getImportantContactIds,
  pickReplacementContact,
  setVipContacts,
} from "../../utils/contactRotation";
import {
  restoreCompactVaultFromSecureStoreIfEmpty,
  syncVaultToPhoneIfLinked,
} from "../../utils/localBackup";
import {
  getNotificationHistory,
  getUserMood,
  markNotificationStatus,
  MOOD_OPTIONS,
  onNotificationSettingsChanged,
  reconcileExpiredNotifications,
  recordNotificationEvent,
  registerVipNotificationCategory,
  scheduleVipSnooze,
  syncAISpecialReminders,
  syncBirthdayNotifications,
  syncSmartNotifications,
  syncVipNotifications,
  VIP_ACTION_CALL,
  VIP_ACTION_SNOOZE_1H,
  VIP_ACTION_WHATSAPP,
  VIP_NOTIFICATION_CATEGORY,
} from "../../utils/notificationEngine";
import { getOccasions } from "../../utils/occasions";
import { getInteractions, Interaction, recordInteraction } from "../../utils/userInsights";
import { getVipPreferences, VipPreferenceMap } from "../../utils/vipPreferences";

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
  app?: string;
  contact?: string;
  contactId?: string;
  contactName?: string;
  type?: string;
  vip?: boolean;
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

const getDefaultScheduleTime = (): Date => {
  const next = new Date(Date.now() + 60 * 60 * 1000);
  const roundedMinutes = Math.ceil(next.getMinutes() / 5) * 5;
  next.setMinutes(roundedMinutes, 0, 0);
  return next;
};

const getQuickPresetDate = (preset: "1h" | "3h" | "tonight" | "tomorrow"): Date => {
  const now = new Date();
  if (preset === "1h") {
    return getDefaultScheduleTime();
  }
  if (preset === "3h") {
    const next = new Date(now.getTime() + 3 * 60 * 60 * 1000);
    const roundedMinutes = Math.ceil(next.getMinutes() / 5) * 5;
    next.setMinutes(roundedMinutes, 0, 0);
    return next;
  }
  if (preset === "tonight") {
    const next = new Date(now);
    next.setHours(19, 0, 0, 0);
    if (next.getTime() <= now.getTime() + 5 * 60 * 1000) {
      next.setDate(next.getDate() + 1);
    }
    return next;
  }
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(10, 0, 0, 0);
  return tomorrow;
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
  const { user } = useUser();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { canUseSearch, canUseFavorites, deletesLimit, tier } = useSubscription();
  const { showInterstitialIfReady } = useAds();
  const { showDialog, showConfirm, showToast } = useDialog();
  const deletesSinceInterstitial = useRef(0);
  const refreshCountRef = useRef(0);
  const [contactsPermissionDenied, setContactsPermissionDenied] = useState(false);
  const [contactsCanAskAgain, setContactsCanAskAgain] = useState(true);
  const [currentMood, setCurrentMood] = useState<UserMood>("happy");
  const [showSwipeHint, setShowSwipeHint] = useState(true);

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
  const [connectFromNotification, setConnectFromNotification] = useState<ReachOutTarget | null>(null);
  const [interactions, setInteractions] = useState<Interaction[]>([]);
  const [vipPrefs, setVipPrefs] = useState<VipPreferenceMap>({});
  const [skipStats, setSkipStats] = useState<{ used: number; bonus: number }>({ used: 0, bonus: 0 });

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
  const [selectedApp, setSelectedApp] = useState<string | null>("phone");
  const [date, setDate] = useState<Date>(() => getDefaultScheduleTime());
  const [time, setTime] = useState<Date>(() => getDefaultScheduleTime());
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);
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
    ...(tier !== "basic" ? [] : [{
      key: "plan-promo",
      title: "Go ad-free with Pro",
      subtitle: "Remove all ads and get unlimited daily skips.",
      badge: "CALLINSTER PRO",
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
      showDialog({
        title: "Notifications Disabled",
        message: "Enable notifications in Settings so Callinster can remind you when it's time to call.",
        tone: "notification",
        actions: [
          { text: "Cancel", style: "cancel" },
          { text: "Open Settings", onPress: () => { void Linking.openSettings(); } },
        ],
      });
      return false;
    }
    await registerVipNotificationCategory();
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
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      });
    }
    return true;
  };

  const checkBatteryOptimization = async () => {
    if (Platform.OS === "android" && Device.isDevice) {
      const alreadyShown = await AsyncStorage.getItem("batteryOptShown");
      if (alreadyShown) return;
      await AsyncStorage.setItem("batteryOptShown", "true");
      showDialog({
        title: "Keep Reminders Reliable",
        message: "Turn off battery optimization for Callinster so VIP and scheduled alerts arrive right on time.",
        tone: "notification",
        icon: "battery-charging-outline",
        actions: [
          { text: "Later", style: "cancel" },
          { text: "Open Settings", onPress: () => { void Linking.openSettings(); } },
        ],
      });
    }
  };

  // ─── Call initiator ──────────────────────────────────────────────────────

  const initiateCall = useCallback(async (appId: string, contact: string) => {
    const app = callingApps.find(a => a.id === appId);
    if (!app) {
      showDialog({ title: "App not found", message: "The selected calling app isn't available.", tone: "error" });
      return;
    }
    const cleaned = cleanContact(contact, app.requiresUsername || false);
    if (!cleaned) {
      showDialog({
        title: "Invalid contact",
        message: `Please check the ${app.requiresUsername ? "username" : "phone number"}.`,
        tone: "warning",
      });
      return;
    }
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
            showDialog({
              title: `${app.name} not installed`,
              message: `Install ${app.name} to reach out using this option.`,
              tone: "warning",
              actions: [
                { text: "Cancel", style: "cancel" },
                { text: "Install App", onPress: () => { void Linking.openURL(getFallbackLink(appId, cleaned)); } },
              ],
            });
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
      showDialog({
        title: `${app.name} not installed`,
        message: `Install ${app.name} to continue with this call.`,
        tone: "warning",
        actions: [
          { text: "Cancel", style: "cancel" },
          { text: "Install App", onPress: () => { void Linking.openURL(fallbackUrl); } },
        ],
      });
    }
  }, [showDialog]);

  // ─── Notification Listeners ───────────────────────────────────────────────

  useEffect(() => {
    const openTarget = (data: NotificationData, notificationId: string) => {
      const matched = data.contactId
        ? allContacts.find((c) => c.id === data.contactId)
        : undefined;
      setConnectFromNotification({
        contactId: data.contactId,
        name: data.contactName || matched?.name || data.contact || "Contact",
        phone: data.contact || matched?.phoneNumbers?.[0]?.number,
        isVip: Boolean(data.vip || data.type === "vip-reminder"),
        notificationId,
        contact: matched,
      });
    };

    // Received while app is in foreground
    const notifSub = Notifications.addNotificationReceivedListener(notification => {
      const data = (notification.request.content.data || {}) as NotificationData;
      const notificationId = notification.request.identifier;
      const isVip = Boolean(data.vip || data.type === "vip-reminder");

      if (data.type === "scheduled-call" || isVip) {
        if (isVip && !data.app) {
          // Open the sleek VIP Reach-Out Sheet right away.
          openTarget(data, notificationId);
          return;
        }
        showDialog({
          title: notification.request.content.title || (isVip ? "VIP Call Time" : "Call Time!"),
          message: notification.request.content.body || "Time to make your scheduled call",
          tone: isVip ? "vip" : "notification",
          icon: isVip ? "star" : "call",
          actions: [
            {
              text: "Later",
              style: "cancel",
              onPress: () => void markNotificationStatus(notificationId, "rejected"),
            },
            {
              text: "Choose App",
              onPress: () => {
                void markNotificationStatus(notificationId, "attended");
                openTarget(data, notificationId);
              },
            },
            {
              text: isVip ? "Call VIP" : "Call Now",
              style: isVip ? "vip" : "default",
              onPress: () => {
                void markNotificationStatus(notificationId, "attended");
                if (data.app && data.contact) {
                  void initiateCall(data.app, data.contact);
                } else {
                  openTarget(data, notificationId);
                }
              },
            },
          ],
        });
      }
    });

    // User tapped on a notification or one of its native outside-the-app action buttons
    const handleResponse = async (response: Notifications.NotificationResponse) => {
      const notifId = response.notification.request.identifier;
      const actionId = response.actionIdentifier;
      const dedupeKey = `${notifId}:${actionId}`;
      if (handledResponseIds.current.has(dedupeKey)) return;
      handledResponseIds.current.add(dedupeKey);
      const data = (response.notification.request.content.data || {}) as NotificationData;
      const isVip = Boolean(data.vip || data.type === "vip-reminder");

      // Native action button: Snooze 1h (runs outside the app!)
      if (actionId === VIP_ACTION_SNOOZE_1H) {
        await markNotificationStatus(notifId, "attended");
        await scheduleVipSnooze({
          contactId: data.contactId,
          contactName: data.contactName || data.contact || "VIP Contact",
          contactPhone: data.contact,
          minutes: 60,
          defaultApp: data.app,
        });
        showToast({
          title: "Snoozed for 1 hour",
          subtitle: `We'll remind you to reach out to ${data.contactName || "your VIP"}.`,
          tone: "vip",
          icon: "time",
        });
        return;
      }

      // Native action button: Call directly from outside the app
      if (actionId === VIP_ACTION_CALL && data.contact) {
        await markNotificationStatus(notifId, "attended");
        if (data.contactId) {
          void recordInteraction(
            { id: data.contactId, name: data.contactName || "VIP", phoneNumbers: [{ number: data.contact }] },
            "Phone"
          );
        }
        await initiateCall("phone", data.contact);
        return;
      }

      // Native action button: WhatsApp directly from outside the app
      if (actionId === VIP_ACTION_WHATSAPP && data.contact) {
        await markNotificationStatus(notifId, "attended");
        if (data.contactId) {
          void recordInteraction(
            { id: data.contactId, name: data.contactName || "VIP", phoneNumbers: [{ number: data.contact }] },
            "WhatsApp"
          );
        }
        await initiateCall("whatsapp", data.contact);
        return;
      }

      if (data.type === "scheduled-call") {
        await markNotificationStatus(notifId, "attended");
        if (data.app && data.contact && !isVip) {
          await initiateCall(data.app, data.contact);
        } else if (isVip && data.app && data.contact) {
          await initiateCall(data.app, data.contact);
        } else {
          openTarget(data, notifId);
        }
        setScheduledCalls(prev => {
          const updatedCalls = prev.filter(c => c.notificationId !== notifId);
          AsyncStorage.setItem("scheduledCalls", JSON.stringify(updatedCalls)).catch(() => { });
          return updatedCalls;
        });
      } else if (
        data.type === "smart-reminder" ||
        data.type === "vip-reminder" ||
        data.type === "holiday-reminder" ||
        data.type === "ai-reminder" ||
        data.type === "birthday-reminder"
      ) {
        // Mark as attended in history
        await markNotificationStatus(notifId, "attended");
        if (!data.preview) {
          // For VIP reminders without an explicit "Always open in [App]" default,
          // always open the VIP Reach-Out Sheet so the user picks where to reach out.
          if (data.app && data.contact) {
            await initiateCall(data.app, data.contact);
          } else {
            openTarget(data, notifId);
          }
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
  }, [allContacts, initiateCall, showDialog, showToast]);

  // ─── Load data on mount ───────────────────────────────────────────────────

  useEffect(() => {
    const loadData = async () => {
      await setupNotifications();
      await checkBatteryOptimization();
      await restoreCompactVaultFromSecureStoreIfEmpty();
      try {
        const [
          favoritesRaw,
          callsRaw,
          prefixesRaw,
          namePrefixesRaw,
          savedPrefsRaw,
          savedVipIds,
          savedMood,
          hintDismissed,
        ] = await Promise.all([
          AsyncStorage.getItem("favoriteContacts"),
          AsyncStorage.getItem("scheduledCalls"),
          AsyncStorage.getItem("avoidPrefixes"),
          AsyncStorage.getItem("avoidNamePrefixes"),
          AsyncStorage.getItem("weeklyPreferences"),
          getImportantContactIds(),
          getUserMood(),
          AsyncStorage.getItem("@callinster/swipe_hint_dismissed"),
        ]);
        setCurrentMood(savedMood);
        if (hintDismissed === "true") setShowSwipeHint(false);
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
            AsyncStorage.setItem("scheduledCalls", JSON.stringify(upcoming)).catch(() => { });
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
      reconcileExpiredNotifications().catch(() => { });
      // Favorites may have been edited on the Favorites tab.
      AsyncStorage.getItem("favoriteContacts")
        .then(raw => setFavoriteContacts(raw ? JSON.parse(raw) : []))
        .catch(() => { });
      getImportantContactIds()
        .then(ids => setImportantContactIdsState(ids))
        .catch(() => { });
      getUserMood()
        .then(m => setCurrentMood(m))
        .catch(() => { });
      AsyncStorage.getItem("weeklyPreferences")
        .then(raw => {
          if (raw) {
            const p = JSON.parse(raw) as WeeklyPreferences;
            setWeeklyPreferences(p);
            setTempWeeklyPreferences(p);
          }
        })
        .catch(() => { });
    }, [])
  );

  // ─── Fetch & curate contacts ──────────────────────────────────────────────

  const fetchIdRef = useRef(0);
  const fetchContacts = useCallback(async () => {
    const fetchId = ++fetchIdRef.current;
    const isStale = () => fetchId !== fetchIdRef.current;
    setLoading(true);
    setContactsPermissionDenied(false);
    try {
      const { status, canAskAgain } = await Contacts.requestPermissionsAsync();
      if (status !== "granted") {
        setContactsPermissionDenied(true);
        setContactsCanAskAgain(canAskAgain);
        showDialog({
          title: "Contacts Access Needed",
          message: "Callinster needs access to your contacts to show who to call next.",
          tone: "warning",
          icon: "people-outline",
          actions: canAskAgain
            ? [{ text: "Got it" }]
            : [
                { text: "Cancel", style: "cancel" },
                { text: "Open Settings", onPress: () => { void Linking.openSettings(); } },
              ],
        });
        setLoading(false);
        return;
      }
      const { data } = await Contacts.getContactsAsync({ fields: [Contacts.Fields.PhoneNumbers] });

      if (data.length === 0) {
        showDialog({
          title: "No Contacts Found",
          message: "Add a few contacts on your device to start your daily circle.",
          tone: "info",
        });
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

  // Reschedule nudges as soon as notification settings change (e.g. nudges per day or onboarding completion).
  useEffect(() => onNotificationSettingsChanged(() => {
    void getUserMood().then(setCurrentMood).catch(() => { });
    void AsyncStorage.getItem("weeklyPreferences")
      .then((raw) => {
        if (raw) {
          const p = JSON.parse(raw) as WeeklyPreferences;
          setWeeklyPreferences(p);
          setTempWeeklyPreferences(p);
        }
      })
      .catch(() => { });
    if (allContacts.length === 0) {
      void fetchContacts();
      return;
    }
    const syncParams = {
      allContacts,
      favorites: favoriteContacts,
      importantContactId: importantContactIds[0] ?? null,
      vipContactIds: importantContactIds,
    };
    syncSmartNotifications(syncParams)
      .catch((err) => console.warn("syncSmartNotifications failed:", err))
      .then(() => syncAISpecialReminders(syncParams));
  }), [allContacts, favoriteContacts, importantContactIds, fetchContacts]);
  // Load contacts whenever filters change (but only after saved filters are loaded)
  useEffect(() => {
    if (!prefsLoaded) return;
    fetchContacts();
  }, [fetchContacts, prefsLoaded]);

  // Keep linked on-device phone vault in sync when key user data changes.
  useEffect(() => {
    if (!prefsLoaded) return;
    void syncVaultToPhoneIfLinked();
  }, [
    prefsLoaded,
    favoriteContacts,
    importantContactIds,
    avoidPrefixes,
    avoidNamePrefixes,
    scheduledCalls,
    birthdayReminders,
  ]);

  // ─── Delete handler ───────────────────────────────────────────────────────

  const refreshSkipStats = useCallback(async () => {
    const [used, bonus] = await Promise.all([
      getCounter("deletes"),
      getCounter("deletes_bonus"),
    ]);
    setSkipStats({ used, bonus });
    return { used, bonus };
  }, []);

  const refreshHabitMeta = useCallback(async () => {
    try {
      const [allInteractions, savedVipPrefs] = await Promise.all([
        getInteractions(),
        getVipPreferences(),
      ]);
      setInteractions(allInteractions);
      setVipPrefs(savedVipPrefs);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void refreshSkipStats();
    void refreshHabitMeta();
  }, [refreshSkipStats, refreshHabitMeta]);

  const handleDelete = useCallback(async (id: string): Promise<void> => {
    // Subscription-gated delete limit, plus any bonus deletes earned from rewarded ads today
    const { used: deletesToday, bonus: bonusToday } = await refreshSkipStats();
    if (deletesToday >= deletesLimit + bonusToday) {
      // Offers "watch an ad for more deletes" (free users) or "See Plans"
      setShowSubModal(true);
      return;
    }
    await incrementCounter("deletes");
    setSkipStats({ used: deletesToday + 1, bonus: bonusToday });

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
  }, [allContacts, favoriteContacts, importantContactIds, fiveContacts, deletesLimit, refreshSkipStats, showInterstitialIfReady]);

  const grantBonusDeletes = useCallback(async () => {
    const [deletesToday, bonusToday] = await Promise.all([
      getCounter("deletes"),
      getCounter("deletes_bonus"),
    ]);
    // Guarantee the user always gets a full +REWARDED_BONUS_DELETES usable skips from right now.
    const floorBonus = Math.max(
      bonusToday,
      Number.isFinite(deletesLimit) ? Math.max(0, deletesToday - deletesLimit) : bonusToday
    );
    const nextBonus = floorBonus + REWARDED_BONUS_DELETES;
    await AsyncStorage.setItem(`deletes_bonus_${localDayStamp()}`, String(nextBonus));
    setSkipStats({ used: deletesToday, bonus: nextBonus });
    setShowSubModal(false);
    const remaining = Number.isFinite(deletesLimit)
      ? Math.max(REWARDED_BONUS_DELETES, deletesLimit + nextBonus - deletesToday)
      : REWARDED_BONUS_DELETES;
    showToast({
      title: `+${REWARDED_BONUS_DELETES} bonus skips unlocked!`,
      subtitle: `You now have ${remaining} skips left for today.`,
      tone: "reward",
      icon: "sparkles",
    });
  }, [deletesLimit, showToast]);

  // ─── Toggle important contact ─────────────────────────────────────────────

  const handleToggleImportant = useCallback(async (contact: MyContact) => {
    const alreadyVip = importantContactIds.includes(contact.id);
    const nextIds = alreadyVip
      ? importantContactIds.filter((id) => id !== contact.id)
      : [...importantContactIds, contact.id];
    const nextContacts = nextIds
      .map((id) => allContacts.find((entry) => entry.id === id))
      .filter((entry): entry is MyContact => Boolean(entry));
    await setVipContacts(nextContacts);
    setImportantContactIdsState(nextIds);
  }, [allContacts, importantContactIds]);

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

  const openScheduleModal = useCallback((initialContact?: string) => {
    const defaultTime = getDefaultScheduleTime();
    setDate(defaultTime);
    setTime(defaultTime);
    setShowDatePicker(false);
    setShowTimePicker(false);
    setSelectedApp((prev) => prev || "phone");
    if (typeof initialContact === "string") {
      setContactInput(initialContact);
      setContactPickerMode("manual");
    }
    setCallModalVisible(true);
  }, []);

  const openContactScheduler = useCallback((contact: MyContact) => {
    const number = contact.phoneNumbers?.[0]?.number;
    if (!number) {
      showDialog({
        title: "No phone number",
        message: "This contact does not have a number to schedule.",
        tone: "warning",
      });
      return;
    }
    openScheduleModal(number);
  }, [openScheduleModal, showDialog]);

  const saveBirthday = async () => {
    if (tier === "basic") {
      setBirthdayModalVisible(false);
      setShowSubscriptionModal(true);
      return;
    }
    const phone = selectedBirthdayContact?.phoneNumbers?.[0]?.number;
    if (!selectedBirthdayContact || !phone) {
      showDialog({
        title: "Choose a contact",
        message: "Select a contact with a saved phone number.",
        tone: "warning",
      });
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
      showToast({
        title: "Birthday saved",
        subtitle: `Yearly reminder set for ${reminder.name}.`,
        tone: "success",
        icon: "gift",
      });
    } catch (error) {
      console.error("Could not save birthday reminder:", error);
      showDialog({
        title: "Save failed",
        message: "The birthday reminder could not be saved.",
        tone: "error",
      });
    }
  };

  const removeBirthday = (id: string) => {
    showConfirm({
      title: "Remove birthday?",
      message: "Its yearly reminder will be cancelled.",
      cancelText: "Keep",
      confirmText: "Remove",
      destructive: true,
      onConfirm: () => {
        const updated = birthdayReminders.filter((entry) => entry.id !== id);
        void AsyncStorage.setItem("@callinster/birthday_reminders", JSON.stringify(updated))
          .then(() => {
            setBirthdayReminders(updated);
            showToast({ title: "Birthday removed", tone: "info" });
          })
          .catch((error) => {
            console.error("Could not remove birthday reminder:", error);
            showDialog({
              title: "Remove failed",
              message: "The birthday reminder could not be removed.",
              tone: "error",
            });
          });
      },
    });
  };

  // ─── Scheduler ───────────────────────────────────────────────────────────

  const scheduleCall = async () => {
    if (!contactInput || !selectedApp) {
      showDialog({
        title: "Missing details",
        message: "Please enter a contact and select a calling app.",
        tone: "warning",
      });
      return;
    }
    const app = callingApps.find(a => a.id === selectedApp);
    if (!app) {
      showDialog({ title: "Invalid app", message: "Please select a valid calling app.", tone: "error" });
      return;
    }
    const permissionsGranted = await setupNotifications();
    if (!permissionsGranted) return;
    const callTime = getCombinedDateTime();
    if (callTime <= new Date(Date.now() + 60000)) {
      showDialog({
        title: "Choose a future time",
        message: "Please pick a time at least 1 minute from now.",
        tone: "warning",
      });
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
      const vipDefaultApp = vipContact ? vipPrefs[vipContact.id]?.defaultApp : undefined;
      const callTitle = `${isVipCall ? "⭐ VIP: " : ""}Time to call ${contactInput}`;
      const notificationId = await Notifications.scheduleNotificationAsync({
        content: {
          title: callTitle,
          body: isVipCall
            ? "Tap to choose Call, WhatsApp, or more."
            : `Scheduled call via ${app.name}`,
          ...(isVipCall ? { categoryIdentifier: VIP_NOTIFICATION_CATEGORY } : {}),
          priority: isVipCall
            ? Notifications.AndroidNotificationPriority.MAX
            : Notifications.AndroidNotificationPriority.HIGH,
          data: {
            app: isVipCall ? vipDefaultApp : selectedApp,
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
      setContactInput("");
      setSelectedApp("phone");
      const nextDefault = getDefaultScheduleTime();
      setDate(nextDefault);
      setTime(nextDefault);
      setShowDatePicker(false);
      setShowTimePicker(false);
      showToast({
        title: "Call scheduled",
        subtitle: formatDisplayDateTime(callTime),
        tone: "success",
        icon: "alarm",
      });
    } catch {
      if (scheduledNotificationId) {
        await Notifications.cancelScheduledNotificationAsync(scheduledNotificationId);
        await markNotificationStatus(scheduledNotificationId, "rejected");
      }
      showDialog({
        title: "Couldn't schedule call",
        message: "Please try again in a moment.",
        tone: "error",
      });
    } finally {
      setIsScheduling(false);
    }
  };

  const cancelScheduledCall = async (scheduledCall: ScheduledCall) => {
    try {
      await Notifications.cancelScheduledNotificationAsync(scheduledCall.notificationId);
      await markNotificationStatus(scheduledCall.notificationId, "rejected");
      const updatedCalls = scheduledCalls.filter(c => c.id !== scheduledCall.id);
      setScheduledCalls(updatedCalls);
      await AsyncStorage.setItem("scheduledCalls", JSON.stringify(updatedCalls));
      showToast({ title: "Scheduled call removed", tone: "info" });
    } catch {
      showDialog({
        title: "Couldn't cancel",
        message: "Failed to cancel the scheduled call.",
        tone: "error",
      });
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
      showDialog({
        title: "Couldn't save",
        message: "Please try again in a moment.",
        tone: "error",
      });
    }
  };

  const onChangeScheduleDate = (event: DateTimePickerEvent, selectedDate?: Date) => {
    if (Platform.OS === "android") setShowDatePicker(false);
    if (event.type === "set" && selectedDate) {
      setDate(selectedDate);
    }
  };

  const onChangeScheduleTime = (event: DateTimePickerEvent, selectedTime?: Date) => {
    if (Platform.OS === "android") setShowTimePicker(false);
    if (event.type === "set" && selectedTime) {
      setTime(selectedTime);
    }
  };

  const showDatepicker = () => {
    if (Platform.OS === "android") {
      DateTimePickerAndroid.open({
        value: date,
        mode: "date",
        minimumDate: new Date(),
        onChange: onChangeScheduleDate,
      });
      return;
    }
    setShowTimePicker(false);
    setShowDatePicker((prev) => !prev);
  };

  const showTimepicker = () => {
    if (Platform.OS === "android") {
      DateTimePickerAndroid.open({
        value: time,
        mode: "time",
        is24Hour: false,
        onChange: onChangeScheduleTime,
      });
      return;
    }
    setShowDatePicker(false);
    setShowTimePicker((prev) => !prev);
  };

  const applyQuickPreset = (preset: "1h" | "3h" | "tonight" | "tomorrow") => {
    const target = getQuickPresetDate(preset);
    setDate(target);
    setTime(target);
    setShowDatePicker(false);
    setShowTimePicker(false);
  };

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
      showDialog({
        title: "Couldn't save",
        message: "Failed to save weekly preferences.",
        tone: "error",
      });
    }
  };

  // ─── Rendered list items ──────────────────────────────────────────────────

  const renderScheduledCall = ({ item }: { item: ScheduledCall }) => (
    <View
      style={[
        localStyles.scheduledCallRow,
        { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, marginBottom: 8 },
      ]}
    >
      <View style={{ flex: 1, paddingRight: 8 }}>
        <Text style={[localStyles.scheduledCallName, { color: colors.text }]} numberOfLines={1}>
          {item.contact}
        </Text>
        <Text style={{ color: colors.textSecondary, fontSize: 12.5, marginTop: 1 }}>
          {formatAppName(item.app)} · {formatDisplayDateTime(new Date(item.time))}
        </Text>
      </View>
      <TouchableOpacity
        onPress={() =>
          showConfirm({
            title: "Cancel Scheduled Call",
            message: `Remove the reminder for ${item.contact}?`,
            cancelText: "Keep",
            confirmText: "Cancel Call",
            destructive: true,
            onConfirm: () => {
              void cancelScheduledCall(item);
            },
          })
        }
        style={localStyles.cancelCallBtn}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        accessibilityLabel={`Cancel scheduled call with ${item.contact}`}
      >
        <Ionicons name="close-circle-outline" size={22} color={colors.error} />
      </TouchableOpacity>
    </View>
  );

  // ─── Android hardware/gesture Back closes the sidebar drawer ─────────────
  useEffect(() => {
    if (!drawerOpen) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      setDrawerOpen(false);
      return true;
    });
    return () => sub.remove();
  }, [drawerOpen]);

  // ─── Determine display contacts & UI context ──────────────────────────────

  const displayContacts = searchQuery.trim()
    ? allContacts.filter(c =>
      c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.phoneNumbers?.some(p => p.number.includes(searchQuery))
    )
    : fiveContacts;

  const greetingHour = new Date().getHours();
  const greetingPrefix =
    greetingHour < 12 ? "Good morning" : greetingHour < 17 ? "Good afternoon" : "Good evening";
  const firstName = user?.firstName || user?.fullName?.split(" ")[0] || "";
  const activeMoodMeta = MOOD_OPTIONS.find((m) => m.id === currentMood) || MOOD_OPTIONS[0];
  const nextScheduledCall = [...scheduledCalls].sort(
    (a, b) => new Date(a.time).getTime() - new Date(b.time).getTime()
  )[0];

  const dismissSwipeHint = () => {
    setShowSwipeHint(false);
    void AsyncStorage.setItem("@callinster/swipe_hint_dismissed", "true").catch(() => { });
  };

  // ─── JSX ──────────────────────────────────────────────────────────────────

  return (
    <Drawer
      open={drawerOpen}
      onOpen={() => setDrawerOpen(true)}
      onClose={() => setDrawerOpen(false)}
      drawerType="front"
      drawerStyle={{ width: "80%", maxWidth: 320, backgroundColor: colors.surface }}
      overlayStyle={{ backgroundColor: "rgba(3,7,20,0.58)" }}
      swipeMinDistance={28}
      swipeEdgeWidth={28}
      swipeEnabled
      renderDrawerContent={() => (
        <View style={[localStyles.drawer, { backgroundColor: colors.surface }]}>
          {/* Drawer Header */}
          <ImageBackground
            source={require("../../assets/images/banners/banner-hero.png")}
            style={[localStyles.drawerHeader, { paddingTop: Math.max(insets.top, 20) + 12 }]}
            imageStyle={{ opacity: 0.85 }}
          >
            <View style={localStyles.drawerHeaderScrim} />
            <Image
              source={require("../../assets/images/dashboardLogo.png")}
              style={localStyles.drawerLogo}
              resizeMode="contain"
            />
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <ThemeSwitch />
              <TouchableOpacity
                onPress={() => setDrawerOpen(false)}
                style={localStyles.drawerCloseBtn}
                accessibilityRole="button"
                accessibilityLabel="Close menu"
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="close" size={20} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          </ImageBackground>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 }}>
            <Text style={[localStyles.drawerSectionLabel, { color: colors.subtext }]}>TOOLS</Text>

            <TouchableOpacity
              style={[localStyles.drawerItem, { backgroundColor: colors.card }]}
              onPress={() => { setDrawerOpen(false); openScheduleModal(); }}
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
                if (tier === "basic") setShowSubscriptionModal(true);
                else setBirthdayModalVisible(true);
              }}
            >
              <View style={[localStyles.drawerItemIcon, { backgroundColor: "#fff7e6" }]}>
                <Ionicons name="gift-outline" size={20} color="#b45309" />
              </View>
              <Text style={[localStyles.drawerItemText, { color: colors.text }]}>Birthdays (Pro)</Text>
              <Ionicons name={tier !== "basic" ? "chevron-forward" : "lock-closed"} size={16} color={colors.subtext} />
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
              <View style={{ marginTop: 18 }}>
                <Text style={[localStyles.drawerSectionLabel, { color: colors.subtext }]}>UPCOMING CALLS</Text>
                {scheduledCalls.map((item) => (
                  <View key={item.id} style={{ paddingHorizontal: 12 }}>
                    {renderScheduledCall({ item })}
                  </View>
                ))}
              </View>
            )}
          </ScrollView>
        </View>
      )}
    >
      <View style={{ backgroundColor: colors.background, flex: 1 }}>
        {/* Bulletproof tap-outside catcher while drawer is open (RN 0.81 New Arch safety) */}
        {drawerOpen && (
          <Pressable
            onPress={() => setDrawerOpen(false)}
            accessibilityRole="button"
            accessibilityLabel="Close menu"
            style={localStyles.drawerTapCatcher}
          />
        )}
        {/* Refined Header */}
        <View
          style={[
            localStyles.headerWrap,
            {
              backgroundColor: colors.background,
              borderBottomColor: colors.divider,
              paddingTop: insets.top + 8,
            },
          ]}
        >
          <View style={localStyles.headerTopRow}>
            <TouchableOpacity
              onPress={() => setDrawerOpen(true)}
              style={[
                localStyles.headerIconBtn,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
              accessibilityLabel="Open menu"
            >
              <Ionicons name="menu" size={21} color={colors.text} />
            </TouchableOpacity>

            <View style={localStyles.brandCluster}>
              <Text style={[localStyles.greetingTitle, { color: colors.text }]} numberOfLines={1}>
                {firstName ? `${greetingPrefix}, ${firstName}` : greetingPrefix}
              </Text>
              <Text style={[localStyles.greetingSub, { color: colors.subtext }]} numberOfLines={1}>
                {allContacts.length > 0
                  ? `${allContacts.length} contacts · ${importantContactIds.length} VIP${importantContactIds.length === 1 ? "" : "s"}`
                  : "Your daily connection circle"}
              </Text>
            </View>

            <View style={localStyles.headerActions}>
              <TouchableOpacity
                style={[
                  localStyles.headerIconBtn,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
                onPress={() => {
                  void fetchContacts();
                  // Avoid showing an interstitial on the user's very first refresh.
                  refreshCountRef.current += 1;
                  if (refreshCountRef.current >= 2) {
                    showInterstitialIfReady();
                  }
                }}
                accessibilityLabel="Refresh contacts"
              >
                <Ionicons name="refresh-outline" size={19} color={colors.primary} />
              </TouchableOpacity>
            </View>
          </View>

          {canUseSearch && (
            <View style={[localStyles.searchBar, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Ionicons name="search-outline" size={17} color={colors.placeholder} style={{ marginRight: 8 }} />
              <TextInput
                placeholder="Search contacts or phone numbers..."
                placeholderTextColor={colors.placeholder}
                style={{ flex: 1, color: colors.text, fontSize: 14, paddingVertical: 2 }}
                onChangeText={text => {
                  setSearchQuery(text);
                  setSearching(true);
                  if (searchTimeout.current) clearTimeout(searchTimeout.current);
                  searchTimeout.current = setTimeout(() => setSearching(false), 300);
                }}
                value={searchQuery}
              />
              {searchQuery.length > 0 ? (
                <TouchableOpacity
                  onPress={() => { setSearchQuery(""); setSearching(false); }}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="close-circle" size={18} color={colors.subtext} />
                </TouchableOpacity>
              ) : null}
            </View>
          )}
        </View>

        <GestureScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingBottom: 24 }}
          showsVerticalScrollIndicator={false}
        >
          {!loading && (
            <>
              <AppOpenAdOnLaunch />
              <Carousel data={homeCarouselData} />
              {/* Quick Actions Bar */}
              <View style={localStyles.quickActionsRow}>
                {[
                  {
                    label: "Schedule",
                    icon: "alarm-outline" as const,
                    color: colors.primary,
                    bg: colors.tintPrimary,
                    onPress: () => openScheduleModal(),
                  },
                  {
                    label: "Activity",
                    icon: "pulse-outline" as const,
                    color: "#D97706",
                    bg: colors.tintGold,
                    onPress: () => setNotifHistoryVisible(true),
                  },
                  {
                    label: "Week",
                    icon: "calendar-outline" as const,
                    color: "#10B981",
                    bg: "rgba(16,185,129,0.14)",
                    onPress: () => {
                      setTempWeeklyPreferences(weeklyPreferences);
                      setShowPreferencesModal(true);
                    },
                  },
                  {
                    label: "Filters",
                    icon: "filter-outline" as const,
                    color: COLORS.heart,
                    bg: "rgba(255,94,126,0.14)",
                    onPress: () => setModalVisible(true),
                  },
                ].map((act) => (
                  <TouchableOpacity
                    key={act.label}
                    activeOpacity={0.82}
                    onPress={act.onPress}
                    style={[
                      localStyles.quickActionTile,
                      { backgroundColor: colors.surface, borderColor: colors.border },
                    ]}
                  >
                    <View style={[localStyles.quickActionIcon, { backgroundColor: act.bg }]}>
                      <Ionicons name={act.icon} size={17} color={act.color} />
                    </View>
                    <Text style={[localStyles.quickActionLabel, { color: colors.text }]}>
                      {act.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          )}
          <CallinsterCarousel
            visible={callinsterModalVisible}
            onClose={() => setCallinsterModalVisible(false)}
          />

          {/* ── Avoid Prefixes Modal ── */}
          <Modal
            visible={modalVisible}
            transparent
            animationType="slide"
            onRequestClose={() => setModalVisible(false)}
          >
            <KeyboardAvoidingView
              behavior={Platform.OS === "ios" ? "padding" : "height"}
              style={[localStyles.modalOverlay, { backgroundColor: colors.overlay }]}
            >
              <View style={[localStyles.modalCard, { backgroundColor: colors.surface }]}>
                <View style={localStyles.modalHeader}>
                  <Text style={[localStyles.modalTitle, { color: colors.text }]}>Avoid Prefixes</Text>
                  <TouchableOpacity onPress={() => setModalVisible(false)}>
                    <Ionicons name="close" size={24} color={colors.subtext} />
                  </TouchableOpacity>
                </View>

                <ScrollView
                  showsVerticalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                >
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
                </ScrollView>

                <TouchableOpacity
                  style={[localStyles.doneBtn, { backgroundColor: colors.primary }]}
                  onPress={() => {
                    setModalVisible(false);
                    void fetchContacts();
                  }}
                >
                  <Text style={{ color: "#fff", fontWeight: "700", fontSize: 15 }}>Apply & Done</Text>
                </TouchableOpacity>
              </View>
            </KeyboardAvoidingView>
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
            <KeyboardAvoidingView
              behavior={Platform.OS === "ios" ? "padding" : "height"}
              style={[localStyles.modalOverlay, { backgroundColor: colors.overlay }]}
            >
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
                  onPress={() => {
                    if (Platform.OS === "android") {
                      DateTimePickerAndroid.open({
                        value: birthdayDate,
                        mode: "date",
                        maximumDate: new Date(),
                        onChange: (event, value) => {
                          if (event.type === "set" && value) setBirthdayDate(value);
                        },
                      });
                      return;
                    }
                    setShowBirthdayPicker((visible) => !visible);
                  }}
                  style={[localStyles.timeBtn, { borderColor: colors.border, backgroundColor: colors.card, marginVertical: 10 }]}
                >
                  <Ionicons name="calendar-outline" size={18} color={colors.primary} style={{ marginRight: 8 }} />
                  <Text style={{ color: colors.text }}>
                    {birthdayDate.toLocaleDateString(undefined, { month: "long", day: "numeric" })}
                  </Text>
                </TouchableOpacity>
                {Platform.OS === "ios" && showBirthdayPicker ? (
                  <View style={[localStyles.iosPickerWrap, { borderColor: colors.border, backgroundColor: colors.card }]}>
                    <DateTimePicker
                      value={birthdayDate}
                      mode="date"
                      display="spinner"
                      maximumDate={new Date()}
                      onChange={(event, value) => {
                        if (event.type === "set" && value) setBirthdayDate(value);
                      }}
                    />
                    <TouchableOpacity
                      onPress={() => setShowBirthdayPicker(false)}
                      style={localStyles.iosPickerDone}
                    >
                      <Text style={{ color: colors.primary, fontWeight: "700", fontSize: 14 }}>Done</Text>
                    </TouchableOpacity>
                  </View>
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
            </KeyboardAvoidingView>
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
                <View style={{ alignItems: "center", marginBottom: 10 }}>
                  <View
                    style={{
                      width: 48,
                      height: 48,
                      borderRadius: 24,
                      backgroundColor: `${colors.primary}18`,
                      alignItems: "center",
                      justifyContent: "center",
                      marginBottom: 8,
                    }}
                  >
                    <Ionicons name="sparkles" size={24} color={colors.primary} />
                  </View>
                  <Text style={[localStyles.upgradeTitle, { color: colors.primary, marginBottom: 4 }]}>
                    Daily Limit Reached
                  </Text>
                </View>
                <Text style={{ color: colors.textSecondary, marginBottom: 18, textAlign: "center", lineHeight: 20 }}>
                  You&apos;ve used {skipStats.used}/{Number.isFinite(deletesLimit) ? deletesLimit + skipStats.bonus : "∞"} skips today (never deletes contacts from your phone). Watch a short ad for +{REWARDED_BONUS_DELETES} more skips, or go Pro for unlimited skips and zero ads.
                </Text>
                <RewardedAdButton
                  variant="button"
                  label={`Watch Short Ad (+${REWARDED_BONUS_DELETES} Skips)`}
                  onReward={() => { void grantBonusDeletes(); }}
                  onDismissed={() =>
                    showToast({
                      title: "Ad closed early",
                      subtitle: `Watch the full ad to unlock +${REWARDED_BONUS_DELETES} skips.`,
                      tone: "warning",
                    })
                  }
                  onUnavailable={() =>
                    showDialog({
                      title: "No ad ready yet",
                      message: "Please try again in a moment, or upgrade to Callinster Pro for unlimited skips.",
                      tone: "reward",
                    })
                  }
                />
                <TouchableOpacity
                  style={[localStyles.upgradePrimaryBtn, { backgroundColor: colors.primary, marginTop: 10 }]}
                  onPress={() => { setShowSubModal(false); setShowSubscriptionModal(true); }}
                >
                  <Text style={{ color: "#fff", fontWeight: "700", fontSize: 15 }}>Go Pro · Unlimited & Ad-Free</Text>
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

          {/* ── Sleek VIP & Notification Reach-Out Sheet ── */}
          <VipReachOutSheet
            target={connectFromNotification}
            onClose={() => setConnectFromNotification(null)}
            onScheduleCall={openContactScheduler}
            onPreferenceSaved={() => {
              void refreshHabitMeta();
            }}
            onInteractionLogged={() => {
              setTimeout(() => void refreshHabitMeta(), 180);
            }}
          />

          {/* ── Contact List ── */}
          {loading && !searchQuery.trim() ? (
            <Loader
              size="large"
              message="Curating today’s contacts…"
              style={{ flex: 1, backgroundColor: colors.background, paddingVertical: 60 }}
            />
          ) : searching ? (
            <Loader
              size="large"
              message="Searching your contacts…"
              style={{ flex: 1, backgroundColor: colors.background, paddingVertical: 40 }}
            />
          ) : (
            <View style={{ paddingHorizontal: 16 }}>
              {nextScheduledCall && !searchQuery.trim() ? (
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={() => setDrawerOpen(true)}
                  style={[
                    localStyles.nextCallBanner,
                    { backgroundColor: colors.tintPrimary, borderColor: `${colors.primary}40` },
                  ]}
                >
                  <View style={[localStyles.nextCallIcon, { backgroundColor: colors.primary }]}>
                    <Ionicons name="alarm" size={16} color="#FFFFFF" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[localStyles.nextCallTitle, { color: colors.text }]} numberOfLines={1}>
                      Next: {nextScheduledCall.contact} ({formatAppName(nextScheduledCall.app)})
                    </Text>
                    <Text style={{ color: colors.subtext, fontSize: 11.5, marginTop: 1 }}>
                      {formatDisplayDateTime(new Date(nextScheduledCall.time))}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={colors.primary} />
                </TouchableOpacity>
              ) : null}

              {!searchQuery.trim() && importantContactIds.length > 0 ? (
                <VipQuickBar
                  vips={importantContactIds
                    .map((id) => allContacts.find((c) => c.id === id))
                    .filter((c): c is MyContact => Boolean(c))}
                  interactions={interactions}
                  vipPrefs={vipPrefs}
                  onPressVip={(vip) =>
                    setConnectFromNotification({
                      contactId: vip.id,
                      name: vip.name,
                      phone: vip.phoneNumbers?.[0]?.number,
                      isVip: true,
                      contact: vip,
                    })
                  }
                  onManage={() => router.push("/(tabs)/notifications")}
                />
              ) : null}

              <View style={localStyles.sectionHeaderRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[localStyles.sectionHeaderTitle, { color: colors.text }]}>
                    {searchQuery.trim()
                      ? `Search Results (${displayContacts.length})`
                      : "Today's Circle"}
                  </Text>
                  {!searchQuery.trim() && (
                    <Text style={[localStyles.sectionHeaderSub, { color: colors.subtext }]}>
                      Curated non-repeating rotation
                    </Text>
                  )}
                </View>

                <TouchableOpacity
                  onPress={() => router.push("/(tabs)/profile")}
                  style={[
                    localStyles.moodPill,
                    {
                      backgroundColor: `${activeMoodMeta.color}1C`,
                      borderColor: `${activeMoodMeta.color}44`,
                    },
                  ]}
                >
                  <Ionicons
                    name={activeMoodMeta.icon as keyof typeof Ionicons.glyphMap}
                    size={13}
                    color={activeMoodMeta.color}
                  />
                  <Text style={{ color: activeMoodMeta.color, fontSize: 11.5, fontWeight: "700" }}>
                    {activeMoodMeta.shortLabel}
                  </Text>
                </TouchableOpacity>
              </View>

              {showSwipeHint && !searchQuery.trim() && displayContacts.length > 0 ? (
                <View
                  style={[
                    localStyles.swipeTipBanner,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <Ionicons name="swap-horizontal" size={14} color={colors.primary} />
                  <Text style={[localStyles.swipeTipText, { color: colors.textSecondary }]}>
                    Swipe left to Favorite · Swipe right to skip · Tap to reach out
                  </Text>
                  <TouchableOpacity
                    onPress={dismissSwipeHint}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Ionicons name="close" size={15} color={colors.subtext} />
                  </TouchableOpacity>
                </View>
              ) : null}
              {contactsPermissionDenied && displayContacts.length === 0 ? (
                <View style={{ alignItems: "center", justifyContent: "center", paddingVertical: 40, paddingHorizontal: 20 }}>
                  <Ionicons name="people-outline" size={48} color={colors.primary} style={{ marginBottom: 12 }} />
                  <Text style={{ color: colors.text, fontSize: 16, fontWeight: "700", textAlign: "center" }}>
                    Contacts access is turned off
                  </Text>
                  <Text style={{ color: colors.subtext, fontSize: 13, marginTop: 6, textAlign: "center", lineHeight: 19 }}>
                    We read your contacts only on your phone to suggest who to call and set reminders. We never upload or share your address book.
                  </Text>
                  <TouchableOpacity
                    onPress={() => {
                      if (contactsCanAskAgain) void fetchContacts();
                      else void Linking.openSettings();
                    }}
                    style={{
                      marginTop: 16,
                      backgroundColor: colors.primary,
                      paddingHorizontal: 20,
                      paddingVertical: 11,
                      borderRadius: 12,
                    }}
                  >
                    <Text style={{ color: "#fff", fontWeight: "700", fontSize: 14 }}>
                      {contactsCanAskAgain ? "Grant Contact Access" : "Open Settings"}
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : displayContacts.length === 0 && searchQuery.trim() ? (
                <View style={{ alignItems: "center", justifyContent: "center", paddingVertical: 40, opacity: 0.6 }}>
                  <Ionicons name="search-outline" size={48} color={colors.subtext} style={{ marginBottom: 12 }} />
                  <Text style={{ color: colors.textSecondary, fontSize: 16, fontWeight: "500", textAlign: "center" }}>
                    Contact not found
                  </Text>
                  <Text style={{ color: colors.subtext, fontSize: 13, marginTop: 4, textAlign: "center" }}>
                    Try searching with a different name.
                  </Text>
                </View>
              ) : displayContacts.length === 0 ? (
                <View style={{ alignItems: "center", justifyContent: "center", paddingVertical: 40, paddingHorizontal: 20 }}>
                  <Ionicons name="person-add-outline" size={44} color={colors.subtext} style={{ marginBottom: 12 }} />
                  <Text style={{ color: colors.textSecondary, fontSize: 15, fontWeight: "600", textAlign: "center" }}>
                    No contacts to show yet
                  </Text>
                  <TouchableOpacity
                    onPress={() => void fetchContacts()}
                    style={{
                      marginTop: 14,
                      borderWidth: 1,
                      borderColor: colors.primary,
                      paddingHorizontal: 18,
                      paddingVertical: 9,
                      borderRadius: 10,
                    }}
                  >
                    <Text style={{ color: colors.primary, fontWeight: "700", fontSize: 13 }}>Refresh Contacts</Text>
                  </TouchableOpacity>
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
        </GestureScrollView>

        {/* ── Schedule Call Bottom Sheet ── */}
        <Modal
          animationType="slide"
          transparent
          visible={callModalVisible}
          onRequestClose={() => setCallModalVisible(false)}
        >
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : "height"}
            style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.5)" }}
          >
            <View
              style={[
                localStyles.callModal,
                {
                  backgroundColor: colors.surface,
                  paddingBottom: Math.max(insets.bottom, 16) + 8,
                },
              ]}
            >
              <View style={localStyles.sheetHandle} />
              <View style={localStyles.modalHeader}>
                <Text style={[localStyles.modalTitle, { color: colors.text }]}>Schedule a Call</Text>
                <TouchableOpacity onPress={() => setCallModalVisible(false)} style={localStyles.closeBtn}>
                  <Ionicons name="close" size={24} color={colors.subtext} />
                </TouchableOpacity>
              </View>

              <ScrollView
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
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
              <View style={localStyles.presetRow}>
                {(
                  [
                    { key: "1h", label: "In 1 hr" },
                    { key: "3h", label: "In 3 hrs" },
                    { key: "tonight", label: "Tonight 7 PM" },
                    { key: "tomorrow", label: "Tomorrow 10 AM" },
                  ] as const
                ).map((preset) => (
                  <TouchableOpacity
                    key={preset.key}
                    style={[
                      localStyles.presetChip,
                      { backgroundColor: colors.card, borderColor: colors.border },
                    ]}
                    onPress={() => applyQuickPreset(preset.key)}
                    activeOpacity={0.78}
                  >
                    <Text style={{ color: colors.text, fontSize: 12, fontWeight: "600" }}>
                      {preset.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              <View style={{ flexDirection: "row", marginBottom: 10 }}>
                <TouchableOpacity
                  style={[
                    localStyles.timeBtn,
                    {
                      borderColor: showDatePicker ? colors.primary : colors.border,
                      backgroundColor: colors.card,
                    },
                  ]}
                  onPress={showDatepicker}
                  activeOpacity={0.8}
                >
                  <Ionicons name="calendar-outline" size={17} color={colors.primary} style={{ marginRight: 6 }} />
                  <Text
                    style={{ color: colors.text, fontWeight: "600", fontSize: 13, flexShrink: 1 }}
                    numberOfLines={1}
                  >
                    {date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                  </Text>
                </TouchableOpacity>
                <View style={{ width: 10 }} />
                <TouchableOpacity
                  style={[
                    localStyles.timeBtn,
                    {
                      borderColor: showTimePicker ? colors.primary : colors.border,
                      backgroundColor: colors.card,
                    },
                  ]}
                  onPress={showTimepicker}
                  activeOpacity={0.8}
                >
                  <Ionicons name="time-outline" size={17} color={colors.primary} style={{ marginRight: 6 }} />
                  <Text
                    style={{ color: colors.text, fontWeight: "600", fontSize: 13, flexShrink: 1 }}
                    numberOfLines={1}
                  >
                    {time.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </Text>
                </TouchableOpacity>
              </View>
              {Platform.OS === "ios" && showDatePicker && (
                <View style={[localStyles.iosPickerWrap, { borderColor: colors.border, backgroundColor: colors.card }]}>
                  <DateTimePicker
                    testID="datePicker"
                    value={date}
                    mode="date"
                    display="spinner"
                    onChange={onChangeScheduleDate}
                    minimumDate={new Date()}
                  />
                  <TouchableOpacity
                    onPress={() => setShowDatePicker(false)}
                    style={localStyles.iosPickerDone}
                  >
                    <Text style={{ color: colors.primary, fontWeight: "700", fontSize: 14 }}>Done</Text>
                  </TouchableOpacity>
                </View>
              )}
              {Platform.OS === "ios" && showTimePicker && (
                <View style={[localStyles.iosPickerWrap, { borderColor: colors.border, backgroundColor: colors.card }]}>
                  <DateTimePicker
                    testID="timePicker"
                    value={time}
                    mode="time"
                    is24Hour={false}
                    display="spinner"
                    onChange={onChangeScheduleTime}
                  />
                  <TouchableOpacity
                    onPress={() => setShowTimePicker(false)}
                    style={localStyles.iosPickerDone}
                  >
                    <Text style={{ color: colors.primary, fontWeight: "700", fontSize: 14 }}>Done</Text>
                  </TouchableOpacity>
                </View>
              )}
              {(() => {
                const combined = getCombinedDateTime();
                const isPast = combined.getTime() <= Date.now() + 60000;
                return (
                  <View
                    style={[
                      localStyles.scheduleSummary,
                      {
                        backgroundColor: isPast ? `${colors.error}14` : colors.tintPrimary,
                        borderColor: isPast ? `${colors.error}44` : `${colors.primary}30`,
                      },
                    ]}
                  >
                    <Ionicons
                      name={isPast ? "alert-circle-outline" : "notifications-outline"}
                      size={16}
                      color={isPast ? colors.error : colors.primary}
                      style={{ marginRight: 8 }}
                    />
                    <Text
                      style={{
                        color: isPast ? colors.error : colors.text,
                        fontSize: 12.5,
                        fontWeight: "600",
                        flex: 1,
                      }}
                    >
                      {isPast
                        ? "Selected time is in the past — please pick a future time."
                        : `Reminder set for ${formatDisplayDateTime(combined)}`}
                    </Text>
                  </View>
                );
              })()}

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
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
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
              <View style={localStyles.presetRow}>
                {(
                  [
                    { key: "everyday", label: "Everyday" },
                    { key: "weekdays", label: "Weekdays" },
                    { key: "weekends", label: "Weekends" },
                  ] as const
                ).map((preset) => (
                  <TouchableOpacity
                    key={preset.key}
                    style={[
                      localStyles.presetChip,
                      { backgroundColor: colors.card, borderColor: colors.border },
                    ]}
                    onPress={() => {
                      const next = { ...tempWeeklyPreferences };
                      (Object.keys(next) as (keyof WeeklyPreferences)[]).forEach((day) => {
                        const isWeekend = day === "saturday" || day === "sunday";
                        const enabled =
                          preset.key === "everyday"
                            ? true
                            : preset.key === "weekdays"
                              ? !isWeekend
                              : isWeekend;
                        next[day] = { calls: enabled, messages: enabled };
                      });
                      setTempWeeklyPreferences(next);
                    }}
                  >
                    <Text style={{ color: colors.text, fontSize: 12, fontWeight: "600" }}>
                      {preset.label}
                    </Text>
                  </TouchableOpacity>
                ))}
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
          onCallContact={(phoneOrContact, appId) => {
            setNotifHistoryVisible(false);
            void initiateCall(appId || "phone", phoneOrContact);
          }}
        />
      </View>
    </Drawer>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const localStyles = StyleSheet.create({
  headerWrap: {
    paddingHorizontal: 16,
    paddingBottom: 10,
    borderBottomWidth: 1,
  },
  headerTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  brandCluster: { flex: 1, minWidth: 0 },
  greetingTitle: { fontSize: 17.5, fontWeight: "800", letterSpacing: -0.2 },
  greetingSub: { fontSize: 11.5, fontWeight: "500", marginTop: 1 },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 6 },
  headerIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === "ios" ? 9 : 6,
    borderWidth: 1,
    marginTop: 10,
  },
  quickActionsRow: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  quickActionTile: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 4,
    alignItems: "center",
    gap: 5,
  },
  quickActionIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  quickActionLabel: { fontSize: 11.5, fontWeight: "700" },
  nextCallBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 12,
  },
  nextCallIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  nextCallTitle: { fontSize: 13.5, fontWeight: "700" },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
    marginTop: 2,
    gap: 10,
  },
  sectionHeaderTitle: { fontSize: 17, fontWeight: "800", letterSpacing: -0.2 },
  sectionHeaderSub: { fontSize: 11.5, marginTop: 1 },
  moodPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 99,
    borderWidth: 1,
  },
  swipeTipBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 10,
  },
  swipeTipText: { flex: 1, fontSize: 11.5, fontWeight: "600" },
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
  drawer: { flex: 1 },
  drawerHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 18,
    marginBottom: 14,
    overflow: "hidden",
  },
  drawerHeaderScrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(9,14,38,0.34)",
  },
  drawerCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "rgba(255,255,255,0.22)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
  drawerTapCatcher: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 999,
    elevation: 999,
  },
  drawerLogo: { width: 100, height: 42 },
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
  presetRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 10 },
  presetChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 99,
    borderWidth: 1,
  },
  iosPickerWrap: {
    borderWidth: 1,
    borderRadius: 14,
    marginBottom: 12,
    overflow: "hidden",
  },
  iosPickerDone: {
    alignItems: "flex-end",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(148,163,184,0.35)",
  },
  scheduleSummary: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 14,
  },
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
