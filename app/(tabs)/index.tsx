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
  BackHandler,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Drawer } from "react-native-drawer-layout";
import { ScrollView as GestureScrollView } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// Canonical component imports
import CallinsterCarousel from "../../components/aboutCallinster";
import { AppOpenAdOnLaunch, RewardedAdButton, useAds } from "../../components/AdMob";
import Carousel, { CarouselItem } from "../../components/Carousel";
import Contact from "../../components/Contact";
import Loader from "../../components/Loader";
import NotificationHistoryModal from "../../components/NotificationHistoryModal";
import SubscriptionModal from "../../components/SubscriptionModal";
import { ThemeSwitch } from "../../components/ThemeSwitch";
import {
  Artwork,
  Avatar,
  Button,
  Chip,
  EmptyState,
  Header,
  IconButton,
  Input,
  ListRow,
  Section,
  Segmented,
  Sheet,
  Surface,
} from "../../components/ui";
import VipQuickBar from "../../components/VipQuickBar";
import VipReachOutSheet, { ReachOutTarget } from "../../components/VipReachOutSheet";

// Context imports
import { useDialog } from "../../contexts/DialogContext";
import { useSubscription } from "../../contexts/SubscriptionContext";
import { useTheme } from "../../contexts/ThemeContext";

// Utility imports
import { ARTWORK, HAIRLINE, HIT, NUMERIC, ON_ART, SPACE, TYPE } from "../../constants/theme";
import type { BirthdayReminder, MyContact, UserMood } from "../../types/callinster";
import {
  aiGenerateHomeBanner,
  aiGenerateMotivationalQuote,
  HomeBannerCopy,
  isAIEnabled,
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
    question: "How would you like to keep in touch this week?",
    answers: ["Quick phone check-ins", "Video calls", "A short message"],
  },
  {
    question: "Who would you most like to make time for?",
    answers: ["Family", "Close friends", "Someone I miss"],
  },
  {
    question: "What should reminders sound like?",
    answers: ["Gentle", "Upbeat", "Short and practical"],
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
    { category: "Connection", title: "Say hello to someone", subtitle: "A two-minute call is plenty." },
    { category: "Encouragement", title: "Reach out today", subtitle: "A call or a short message both count." },
    { category: "Reflection", title: "Think of someone", subtitle: "Make time for a person you miss." },
    { category: "Wellbeing", title: "Keep it simple", subtitle: "A sincere hello is enough." },
  ];
  const selected = options[(date.getDate() + date.getMonth()) % options.length];
  const event = getSeasonalEvent(date);
  return event
    ? { category: event, title: "A good day to call", subtitle: "Wish someone well today." }
    : selected;
}

function getFallbackMotivationalQuote(date: Date): string {
  const quotes = [
    "Someone would like to hear from you today.",
    "Short calls count too.",
    "Call the person you keep meaning to call.",
    "You don't need a reason to call.",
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
    void syncBirthdayNotifications(birthdayReminders).catch((error) => {
      console.error("Could not sync birthday notifications:", error);
    });
  }, [birthdayReminders, loading]);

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

  const homeCarouselData: CarouselItem[] = [
    {
      key: "about",
      title: "Callinster",
      subtitle: "See how it picks who to call each day.",
      action: () => setCallinsterModalVisible(true),
      bgImage: ARTWORK.hero,
    },
    {
      key: `daily-${localDayStamp()}`,
      title: dailyBanner.title,
      subtitle: dailyBanner.subtitle,
      badge: dailyBanner.category,
      bgImage: ARTWORK.seasonal,
    },
    {
      key: `motivation-${localDayStamp()}`,
      title: motivationalQuote,
      subtitle: "Thought for today",
      bgImage: ARTWORK.motivation,
    },
    ...(tier !== "basic" ? [] : [{
      key: "plan-promo",
      title: "Callinster Pro ⭐",
      subtitle: "No ads and unlimited skips.",
      action: () => setShowSubscriptionModal(true),
      bgImage: ARTWORK.pro,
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

  const setupNotifications = useCallback(async (): Promise<boolean> => {
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== "granted") {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== "granted") {
      showDialog({
        title: "Notifications are off",
        message: "Enable notifications in Settings so Callinster can remind you when it's time to call.",
        tone: "notification",
        actions: [
          { text: "Cancel", style: "cancel" },
          { text: "Open settings", onPress: () => { void Linking.openSettings(); } },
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
  }, [showDialog]);

  const checkBatteryOptimization = useCallback(async () => {
    if (Platform.OS === "android" && Device.isDevice) {
      const alreadyShown = await AsyncStorage.getItem("batteryOptShown");
      if (alreadyShown) return;
      await AsyncStorage.setItem("batteryOptShown", "true");
      showDialog({
        title: "Keep reminders on time",
        message: "Turn off battery optimization for Callinster so your phone doesn't delay its reminders.",
        tone: "notification",
        icon: "battery-charging-outline",
        actions: [
          { text: "Later", style: "cancel" },
          { text: "Open settings", onPress: () => { void Linking.openSettings(); } },
        ],
      });
    }
  }, [showDialog]);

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
                { text: "Install", onPress: () => { void Linking.openURL(getFallbackLink(appId, cleaned)); } },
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
          { text: "Install", onPress: () => { void Linking.openURL(fallbackUrl); } },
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
          // Open the VIP reach-out sheet right away.
          openTarget(data, notificationId);
          return;
        }
        showDialog({
          title: notification.request.content.title || "Time to call",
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
              text: "Choose app",
              onPress: () => {
                void markNotificationStatus(notificationId, "attended");
                openTarget(data, notificationId);
              },
            },
            {
              text: "Call",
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
  }, [checkBatteryOptimization, setupNotifications]);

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
          title: "Contacts access needed",
          message: "Callinster needs access to your contacts to show who to call next.",
          tone: "warning",
          icon: "people-outline",
          actions: canAskAgain
            ? [{ text: "OK" }]
            : [
                { text: "Cancel", style: "cancel" },
                { text: "Open settings", onPress: () => { void Linking.openSettings(); } },
              ],
        });
        setLoading(false);
        return;
      }
      const { data } = await Contacts.getContactsAsync({ fields: [Contacts.Fields.PhoneNumbers] });

      if (data.length === 0) {
        showDialog({
          title: "No contacts found",
          message: "Add some contacts to your phone and they'll show up here.",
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
  }, [avoidPrefixes, avoidNamePrefixes, showDialog]);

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
      title: `${REWARDED_BONUS_DELETES} more skips added`,
      subtitle: `You have ${remaining} left today.`,
      tone: "reward",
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
        subtitle: `You'll be reminded about ${reminder.name} every year.`,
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

  const confirmCancelCall = (item: ScheduledCall) =>
    showConfirm({
      title: "Cancel this call?",
      message: `You won't be reminded to call ${item.contact}.`,
      cancelText: "Keep",
      confirmText: "Cancel call",
      destructive: true,
      onConfirm: () => {
        void cancelScheduledCall(item);
      },
    });

  const openWeeklyPreferences = () => {
    setTempWeeklyPreferences(weeklyPreferences);
    setShowPreferencesModal(true);
  };

  const applyWeekPreset = (preset: "everyday" | "weekdays" | "weekends") => {
    const next = { ...tempWeeklyPreferences };
    (Object.keys(next) as (keyof WeeklyPreferences)[]).forEach((day) => {
      const isWeekend = day === "saturday" || day === "sunday";
      const enabled = preset === "everyday" || (preset === "weekends") === isWeekend;
      next[day] = { calls: enabled, messages: enabled };
    });
    setTempWeeklyPreferences(next);
  };

  const toggleDayPreference = (day: keyof WeeklyPreferences, kind: keyof DayPreference) =>
    setTempWeeklyPreferences({
      ...tempWeeklyPreferences,
      [day]: { ...tempWeeklyPreferences[day], [kind]: !tempWeeklyPreferences[day][kind] },
    });

  const openBirthdayDatePicker = () => {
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
  };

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

  const isSearching = Boolean(searchQuery.trim());
  const selectedAppNeedsUsername = Boolean(
    callingApps.find((app) => app.id === selectedApp)?.requiresUsername
  );
  const scheduledFor = getCombinedDateTime();
  const isPastTime = scheduledFor.getTime() <= Date.now() + 60000;
  const birthdayQuery = birthdaySearchQuery.trim().toLowerCase();
  const birthdayMatches =
    birthdayQuery && !selectedBirthdayContact
      ? allContacts
          .filter(
            (contact) =>
              contact.name.toLowerCase().includes(birthdayQuery) ||
              contact.phoneNumbers?.some((phone) => phone.number.includes(birthdayQuery))
          )
          .slice(0, 8)
      : [];

  return (
    <Drawer
      open={drawerOpen}
      onOpen={() => setDrawerOpen(true)}
      onClose={() => setDrawerOpen(false)}
      drawerType="front"
      drawerStyle={{ width: "80%", maxWidth: 320, backgroundColor: colors.background }}
      overlayStyle={{ backgroundColor: colors.overlay }}
      swipeMinDistance={28}
      swipeEdgeWidth={28}
      swipeEnabled
      renderDrawerContent={() => (
        <View style={{ flex: 1, backgroundColor: colors.background }}>
          <Artwork
            source={ARTWORK.hero}
            style={[styles.drawerHeader, { paddingTop: Math.max(insets.top, SPACE.lg) + SPACE.sm }]}
          >
            <Image
              source={require("../../assets/images/dashboardLogo.png")}
              style={styles.drawerLogo}
              resizeMode="contain"
              accessibilityLabel="Callinster"
            />
            <View style={styles.inline}>
              <ThemeSwitch color={ON_ART.text} />
              <IconButton
                icon="close"
                color={ON_ART.text}
                onPress={() => setDrawerOpen(false)}
                accessibilityLabel="Close menu"
              />
            </View>
          </Artwork>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ padding: SPACE.lg, paddingBottom: insets.bottom + SPACE.lg }}
          >
            <Section>
              <ListRow
                icon="alarm-outline"
                title="Schedule a call"
                onPress={() => { setDrawerOpen(false); openScheduleModal(); }}
              />
              <ListRow
                icon="gift-outline"
                title="Birthdays"
                onPress={() => { setDrawerOpen(false); setBirthdayModalVisible(true); }}
              />
              <ListRow
                icon="calendar-outline"
                title="Weekly schedule"
                onPress={() => { setDrawerOpen(false); openWeeklyPreferences(); }}
              />
              <ListRow
                icon="filter-outline"
                title="Filters"
                onPress={() => { setDrawerOpen(false); setModalVisible(true); }}
              />
              <ListRow
                icon="time-outline"
                title="Activity"
                onPress={() => { setDrawerOpen(false); setNotifHistoryVisible(true); }}
                last
              />
            </Section>

            {scheduledCalls.length > 0 ? (
              <Section title="Upcoming calls">
                {scheduledCalls.map((item, idx) => (
                  <ListRow
                    key={item.id}
                    title={item.contact}
                    subtitle={`${formatAppName(item.app)}, ${formatDisplayDateTime(new Date(item.time))}`}
                    last={idx === scheduledCalls.length - 1}
                    trailing={
                      <IconButton
                        icon="close"
                        onPress={() => confirmCancelCall(item)}
                        accessibilityLabel={`Cancel scheduled call with ${item.contact}`}
                        style={styles.rowButton}
                      />
                    }
                  />
                ))}
              </Section>
            ) : null}
          </ScrollView>
        </View>
      )}
    >
      <View style={{ backgroundColor: colors.background, flex: 1 }}>
        {/* Tap-outside catcher while the drawer is open (RN 0.81 New Arch safety) */}
        {drawerOpen && (
          <Pressable
            onPress={() => setDrawerOpen(false)}
            accessibilityRole="button"
            accessibilityLabel="Close menu"
            style={styles.drawerTapCatcher}
          />
        )}

        <View style={{ paddingTop: insets.top }}>
          <Header
            title={firstName ? `${greetingPrefix}, ${firstName}` : greetingPrefix}
            subtitle={
              allContacts.length > 0
                ? `${allContacts.length} contacts, ${importantContactIds.length} VIP${importantContactIds.length === 1 ? "" : "s"}`
                : undefined
            }
            leading={
              <IconButton
                icon="menu"
                color={colors.text}
                onPress={() => setDrawerOpen(true)}
                accessibilityLabel="Open menu"
              />
            }
            trailing={
              <IconButton
                icon="refresh-outline"
                onPress={() => {
                  void fetchContacts();
                  // Avoid showing an interstitial on the user's very first refresh.
                  refreshCountRef.current += 1;
                  if (refreshCountRef.current >= 2) {
                    showInterstitialIfReady();
                  }
                }}
                accessibilityLabel="Refresh contacts"
              />
            }
          />
          {canUseSearch ? (
            <Input
              containerStyle={styles.search}
              placeholder="Search name or number"
              value={searchQuery}
              autoCorrect={false}
              onChangeText={(text) => {
                setSearchQuery(text);
                setSearching(true);
                if (searchTimeout.current) clearTimeout(searchTimeout.current);
                searchTimeout.current = setTimeout(() => setSearching(false), 300);
              }}
              leading={<Ionicons name="search" size={18} color={colors.textTertiary} />}
              trailing={
                searchQuery.length > 0 ? (
                  <IconButton
                    icon="close-circle"
                    size={18}
                    onPress={() => { setSearchQuery(""); setSearching(false); }}
                    accessibilityLabel="Clear search"
                  />
                ) : null
              }
            />
          ) : null}
        </View>

        <GestureScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {!loading ? <AppOpenAdOnLaunch /> : null}
          {!loading && !isSearching ? (
            <>
              <Carousel data={homeCarouselData} />
              <Surface style={styles.quickActions}>
                {[
                  { label: "Schedule", icon: "alarm-outline" as const, onPress: () => openScheduleModal() },
                  { label: "Activity", icon: "time-outline" as const, onPress: () => setNotifHistoryVisible(true) },
                  { label: "Week", icon: "calendar-outline" as const, onPress: openWeeklyPreferences },
                  { label: "Filters", icon: "filter-outline" as const, onPress: () => setModalVisible(true) },
                ].map((action) => (
                  <Pressable
                    key={action.label}
                    accessibilityRole="button"
                    onPress={action.onPress}
                    style={({ pressed }) => [
                      styles.quickAction,
                      pressed && { backgroundColor: colors.fill },
                    ]}
                  >
                    <Ionicons name={action.icon} size={22} color={colors.textSecondary} />
                    <Text style={[TYPE.label, { color: colors.text }]}>{action.label}</Text>
                  </Pressable>
                ))}
              </Surface>
            </>
          ) : null}

          {loading && !isSearching ? (
            <Loader message="Getting today's contacts…" style={styles.loader} />
          ) : searching ? (
            <Loader message="Searching…" style={styles.loader} />
          ) : (
            <>
              {nextScheduledCall && !isSearching ? (
                <Section title="Next call">
                  <ListRow
                    icon="alarm-outline"
                    title={nextScheduledCall.contact}
                    subtitle={`${formatAppName(nextScheduledCall.app)}, ${formatDisplayDateTime(new Date(nextScheduledCall.time))}`}
                    onPress={() => setDrawerOpen(true)}
                    last
                  />
                </Section>
              ) : null}

              {!isSearching && importantContactIds.length > 0 ? (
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

              <View style={styles.listHeader}>
                <Text
                  accessibilityRole="header"
                  style={[TYPE.headline, NUMERIC, styles.flex, { color: colors.text }]}
                >
                  {isSearching
                    ? `${displayContacts.length} ${displayContacts.length === 1 ? "result" : "results"}`
                    : "Call today"}
                </Text>
                {!isSearching ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Mood: ${activeMoodMeta.label}. Change mood`}
                    onPress={() => router.push("/(tabs)/profile")}
                    style={styles.mood}
                  >
                    <Ionicons
                      name={activeMoodMeta.icon as keyof typeof Ionicons.glyphMap}
                      size={16}
                      color={colors.textSecondary}
                    />
                    <Text style={[TYPE.label, { color: colors.textSecondary }]}>
                      {activeMoodMeta.shortLabel}
                    </Text>
                  </Pressable>
                ) : null}
              </View>

              {showSwipeHint && !isSearching && displayContacts.length > 0 ? (
                <View style={styles.swipeHint}>
                  <Text style={[TYPE.footnote, styles.flex, { color: colors.textSecondary }]}>
                    Swipe right to skip, left to favorite. Tap a name to call or message.
                  </Text>
                  <IconButton
                    icon="close"
                    size={18}
                    onPress={dismissSwipeHint}
                    accessibilityLabel="Dismiss tip"
                  />
                </View>
              ) : null}

              {contactsPermissionDenied && displayContacts.length === 0 ? (
                <EmptyState
                  icon="people-outline"
                  title="Contacts access is off"
                  message="Callinster needs your contacts to suggest who to call. Phone numbers never leave your phone."
                >
                  <Button
                    label={contactsCanAskAgain ? "Allow contacts" : "Open settings"}
                    compact
                    onPress={() => {
                      if (contactsCanAskAgain) void fetchContacts();
                      else void Linking.openSettings();
                    }}
                  />
                </EmptyState>
              ) : displayContacts.length === 0 && isSearching ? (
                <EmptyState
                  icon="search-outline"
                  title="No matches"
                  message="Try another name or number."
                />
              ) : displayContacts.length === 0 ? (
                <EmptyState
                  icon="person-add-outline"
                  title="No contacts to show"
                  message="Add contacts to your phone, or check your filters."
                >
                  <Button
                    label="Refresh"
                    variant="secondary"
                    compact
                    onPress={() => void fetchContacts()}
                  />
                </EmptyState>
              ) : (
                <Surface>
                  {displayContacts.map((contact, idx) => (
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
                      last={idx === displayContacts.length - 1}
                    />
                  ))}
                </Surface>
              )}
            </>
          )}
        </GestureScrollView>

        <CallinsterCarousel
          visible={callinsterModalVisible}
          onClose={() => setCallinsterModalVisible(false)}
        />

        <SubscriptionModal
          visible={showSubscriptionModal}
          onClose={() => setShowSubscriptionModal(false)}
        />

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

        {/* ── Filters ── */}
        <Sheet
          visible={modalVisible}
          onClose={() => setModalVisible(false)}
          title="Filters"
          subtitle="Contacts that match are left out of your daily list."
          footer={
            <Button
              label="Apply"
              onPress={() => {
                setModalVisible(false);
                void fetchContacts();
              }}
            />
          }
        >
          <PrefixEditor
            label="Numbers starting with"
            placeholder="080 or +234"
            keyboardType="phone-pad"
            input={inputPrefix}
            onChangeInput={setInputPrefix}
            values={avoidPrefixes}
            onChangeValues={(next) => {
              setAvoidPrefixes(next);
              void AsyncStorage.setItem("avoidPrefixes", JSON.stringify(next));
            }}
          />
          <PrefixEditor
            label="Names starting with"
            placeholder="Plumber"
            input={inputNamePrefix}
            onChangeInput={setInputNamePrefix}
            values={avoidNamePrefixes}
            onChangeValues={(next) => {
              setAvoidNamePrefixes(next);
              void AsyncStorage.setItem("avoidNamePrefixes", JSON.stringify(next));
            }}
          />
        </Sheet>

        {/* ── Birthdays ── */}
        <Sheet
          visible={birthdayModalVisible}
          onClose={() => setBirthdayModalVisible(false)}
          title="Birthdays"
          subtitle="Get a reminder every year."
          footer={<Button label="Save birthday" onPress={() => void saveBirthday()} />}
        >
          <Input
            label="Contact"
            value={birthdaySearchQuery}
            onChangeText={(query) => {
              setBirthdaySearchQuery(query);
              setSelectedBirthdayContact(null);
            }}
            placeholder="Search name or number"
            autoCorrect={false}
            containerStyle={styles.field}
          />
          {birthdayMatches.length > 0 ? (
            <Section>
              {birthdayMatches.map((contact, idx) => (
                <ListRow
                  key={contact.id}
                  title={contact.name}
                  subtitle={contact.phoneNumbers?.[0]?.number || "No phone number"}
                  chevron={false}
                  last={idx === birthdayMatches.length - 1}
                  onPress={() => {
                    setSelectedBirthdayContact(contact);
                    setBirthdaySearchQuery(contact.name);
                  }}
                />
              ))}
            </Section>
          ) : null}
          <Section>
            <ListRow
              icon="calendar-outline"
              title="Birthday"
              value={birthdayDate.toLocaleDateString(undefined, { month: "long", day: "numeric" })}
              onPress={openBirthdayDatePicker}
              last
            />
            {Platform.OS === "ios" && showBirthdayPicker ? (
              <InlinePicker onDone={() => setShowBirthdayPicker(false)}>
                <DateTimePicker
                  value={birthdayDate}
                  mode="date"
                  display="spinner"
                  maximumDate={new Date()}
                  onChange={(event, value) => {
                    if (event.type === "set" && value) setBirthdayDate(value);
                  }}
                />
              </InlinePicker>
            ) : null}
          </Section>
          {birthdayReminders.length > 0 ? (
            <Section title="Saved">
              {birthdayReminders.map((birthday, idx) => (
                <ListRow
                  key={birthday.id}
                  title={birthday.name}
                  subtitle={new Date(2000, birthday.month - 1, birthday.day).toLocaleDateString(
                    undefined,
                    { month: "long", day: "numeric" }
                  )}
                  last={idx === birthdayReminders.length - 1}
                  trailing={
                    <IconButton
                      icon="trash-outline"
                      onPress={() => removeBirthday(birthday.id)}
                      accessibilityLabel={`Remove ${birthday.name}'s birthday`}
                      style={styles.rowButton}
                    />
                  }
                />
              ))}
            </Section>
          ) : null}
        </Sheet>

        {/* ── Daily skip limit: rewarded ad or upgrade ── */}
        <Sheet
          visible={showSubModal}
          onClose={() => setShowSubModal(false)}
          title="No skips left today"
          footer={
            <>
              <Button
                label="Get unlimited skips"
                onPress={() => { setShowSubModal(false); setShowSubscriptionModal(true); }}
              />
              <RewardedAdButton
                label={`Watch an ad for ${REWARDED_BONUS_DELETES} more`}
                onReward={() => { void grantBonusDeletes(); }}
                onDismissed={() =>
                  showToast({
                    title: "Ad closed early",
                    subtitle: `Watch to the end to get ${REWARDED_BONUS_DELETES} more skips.`,
                    tone: "warning",
                  })
                }
                onUnavailable={() =>
                  showDialog({
                    title: "No ad available",
                    message: "Try again in a moment.",
                    tone: "reward",
                  })
                }
              />
            </>
          }
        >
          <Text style={[TYPE.body, NUMERIC, { color: colors.textSecondary }]}>
            You&apos;ve used {skipStats.used}
            {Number.isFinite(deletesLimit) ? ` of ${deletesLimit + skipStats.bonus}` : ""} skips.
            They reset at midnight. Skipping never deletes a contact from your phone.
          </Text>
        </Sheet>

        {/* ── Schedule a call ── */}
        <Sheet
          visible={callModalVisible}
          onClose={() => setCallModalVisible(false)}
          title="Schedule a call"
          footer={
            <Button
              label="Schedule call"
              loading={isScheduling}
              disabled={!selectedApp || !contactInput.trim()}
              onPress={() => void scheduleCall()}
            />
          }
        >
          <Section title="App" plain>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              style={styles.bleed}
              contentContainerStyle={styles.bleedContent}
            >
              {callingApps.map((app) => (
                <Chip
                  key={app.id}
                  label={app.name}
                  selected={selectedApp === app.id}
                  onPress={() => { setSelectedApp(app.id); setContactInput(""); }}
                  icon={
                    <Ionicons
                      name={app.icon}
                      size={16}
                      color={selectedApp === app.id ? colors.primary : colors.textSecondary}
                    />
                  }
                />
              ))}
            </ScrollView>
          </Section>

          <Section title="Who" plain>
            <Segmented
              value={contactPickerMode}
              onChange={setContactPickerMode}
              options={[
                { value: "manual", label: selectedAppNeedsUsername ? "Enter username" : "Enter number" },
                { value: "contacts", label: "Choose contact" },
              ]}
              style={styles.field}
            />
            {contactPickerMode === "manual" ? (
              <Input
                onChangeText={setContactInput}
                value={contactInput}
                placeholder={selectedAppNeedsUsername ? "Username or ID" : "Phone number"}
                autoCapitalize="none"
                keyboardType={selectedAppNeedsUsername ? "default" : "phone-pad"}
              />
            ) : (
              <>
                <Input
                  onChangeText={handleContactSearch}
                  value={contactSearchQuery}
                  placeholder="Search name or number"
                  autoCorrect={false}
                />
                {filteredContacts.length > 0 && contactSearchQuery.trim() ? (
                  <Surface style={styles.results}>
                    {filteredContacts.slice(0, 20).map((contact, idx, shown) => (
                      <ListRow
                        key={contact.id}
                        leading={
                          <View style={styles.resultAvatar}>
                            <Avatar name={contact.name} size={32} />
                          </View>
                        }
                        title={contact.name}
                        subtitle={contact.phoneNumbers?.[0]?.number}
                        chevron={false}
                        last={idx === shown.length - 1}
                        onPress={() => {
                          setContactInput(contact.phoneNumbers?.[0]?.number || "");
                          setContactSearchQuery("");
                          setContactPickerMode("manual");
                        }}
                      />
                    ))}
                  </Surface>
                ) : null}
              </>
            )}
          </Section>

          <Section title="When" plain>
            <View style={[styles.wrapRow, styles.field]}>
              {(
                [
                  { key: "1h", label: "In 1 hour" },
                  { key: "3h", label: "In 3 hours" },
                  { key: "tonight", label: "7 PM" },
                  { key: "tomorrow", label: "Tomorrow, 10 AM" },
                ] as const
              ).map((preset) => (
                <Chip
                  key={preset.key}
                  label={preset.label}
                  onPress={() => applyQuickPreset(preset.key)}
                />
              ))}
            </View>
            <Surface>
              <ListRow
                icon="calendar-outline"
                title="Date"
                value={date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                onPress={showDatepicker}
              />
              {Platform.OS === "ios" && showDatePicker ? (
                <InlinePicker onDone={() => setShowDatePicker(false)}>
                  <DateTimePicker
                    testID="datePicker"
                    value={date}
                    mode="date"
                    display="spinner"
                    onChange={onChangeScheduleDate}
                    minimumDate={new Date()}
                  />
                </InlinePicker>
              ) : null}
              <ListRow
                icon="time-outline"
                title="Time"
                value={time.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                onPress={showTimepicker}
                last
              />
              {Platform.OS === "ios" && showTimePicker ? (
                <InlinePicker onDone={() => setShowTimePicker(false)}>
                  <DateTimePicker
                    testID="timePicker"
                    value={time}
                    mode="time"
                    is24Hour={false}
                    display="spinner"
                    onChange={onChangeScheduleTime}
                  />
                </InlinePicker>
              ) : null}
            </Surface>
            <Text
              style={[
                TYPE.footnote,
                NUMERIC,
                styles.whenNote,
                { color: isPastTime ? colors.danger : colors.textSecondary },
              ]}
            >
              {isPastTime
                ? "That time has passed. Pick a later one."
                : `You'll be reminded ${formatDisplayDateTime(scheduledFor)}.`}
            </Text>
          </Section>
        </Sheet>

        {/* ── Weekly schedule ── */}
        <Sheet
          visible={showPreferencesModal}
          onClose={() => setShowPreferencesModal(false)}
          title="Weekly schedule"
          subtitle="Choose the days you're open to calls and messages."
          footer={
            <Button
              label="Save"
              onPress={async () => {
                await savePreferences(tempWeeklyPreferences);
                setShowPreferencesModal(false);
              }}
            />
          }
        >
          <View style={[styles.wrapRow, styles.field]}>
            <Chip label="Every day" onPress={() => applyWeekPreset("everyday")} />
            <Chip label="Weekdays" onPress={() => applyWeekPreset("weekdays")} />
            <Chip label="Weekends" onPress={() => applyWeekPreset("weekends")} />
          </View>
          <Surface>
            {(Object.keys(tempWeeklyPreferences) as (keyof WeeklyPreferences)[]).map((day, idx) => (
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
                  selected={tempWeeklyPreferences[day].calls}
                  onPress={() => toggleDayPreference(day, "calls")}
                />
                <Chip
                  label="Messages"
                  selected={tempWeeklyPreferences[day].messages}
                  onPress={() => toggleDayPreference(day, "messages")}
                />
              </View>
            ))}
          </Surface>
        </Sheet>

        {/* ── Weekly question ── */}
        <Sheet
          visible={checkInVisible}
          onClose={() => void handleCheckInAnswer()}
          title="A quick question"
          footer={
            <Button label="Not now" variant="plain" onPress={() => void handleCheckInAnswer()} />
          }
        >
          <Text style={[TYPE.title, styles.question, { color: colors.text }]}>
            {PERSONALIZATION_QUESTIONS[checkInQuestionIndex].question}
          </Text>
          <Section
            footer={
              isAIEnabled()
                ? "Your answer is sent to Google's Gemini to help word your reminders."
                : "Saved on this phone."
            }
          >
            {PERSONALIZATION_QUESTIONS[checkInQuestionIndex].answers.map((answer, idx, all) => (
              <ListRow
                key={answer}
                title={answer}
                last={idx === all.length - 1}
                onPress={() => void handleCheckInAnswer(answer)}
              />
            ))}
          </Section>
        </Sheet>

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

// ─── Sheet parts ──────────────────────────────────────────────────────────────

function PrefixEditor({
  label,
  placeholder,
  keyboardType,
  input,
  onChangeInput,
  values,
  onChangeValues,
}: {
  label: string;
  placeholder: string;
  keyboardType?: "phone-pad";
  input: string;
  onChangeInput: (value: string) => void;
  values: string[];
  onChangeValues: (values: string[]) => void;
}) {
  const { colors } = useTheme();
  const add = () => {
    const prefix = input.trim();
    if (!prefix || values.includes(prefix)) return;
    onChangeValues([...values, prefix]);
    onChangeInput("");
  };
  return (
    <View style={styles.prefixEditor}>
      <Input
        label={label}
        placeholder={placeholder}
        keyboardType={keyboardType}
        value={input}
        onChangeText={onChangeInput}
        onSubmitEditing={add}
        autoCorrect={false}
        trailing={
          <IconButton
            icon="add"
            color={colors.primary}
            disabled={!input.trim()}
            onPress={add}
            accessibilityLabel={`Add to ${label.toLowerCase()}`}
          />
        }
      />
      {values.length > 0 ? (
        <Surface>
          {values.map((prefix, idx) => (
            <ListRow
              key={prefix}
              title={prefix}
              last={idx === values.length - 1}
              trailing={
                <IconButton
                  icon="close"
                  onPress={() => onChangeValues(values.filter((value) => value !== prefix))}
                  accessibilityLabel={`Remove ${prefix}`}
                  style={styles.rowButton}
                />
              }
            />
          ))}
        </Surface>
      ) : null}
    </View>
  );
}

/** iOS shows its spinner inside the sheet; Android opens the system dialog instead. */
function InlinePicker({ children, onDone }: React.PropsWithChildren<{ onDone: () => void }>) {
  return (
    <View>
      {children}
      <Button label="Done" variant="plain" onPress={onDone} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  inline: { flexDirection: "row", alignItems: "center" },
  drawerHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingLeft: SPACE.lg,
    paddingRight: SPACE.xs,
    paddingBottom: SPACE.lg,
    borderRadius: 0,
  },
  drawerLogo: { width: 132, height: 40 },
  drawerTapCatcher: { ...StyleSheet.absoluteFillObject, zIndex: 999, elevation: 999 },
  search: { paddingHorizontal: SPACE.lg, paddingBottom: SPACE.md },
  content: { paddingHorizontal: SPACE.lg, paddingBottom: SPACE.xxl },
  quickActions: { flexDirection: "row", marginBottom: SPACE.xxl },
  quickAction: { flex: 1, alignItems: "center", gap: 6, paddingVertical: SPACE.md },
  loader: { paddingVertical: SPACE.xxxl * 2 },
  listHeader: { flexDirection: "row", alignItems: "center", minHeight: HIT },
  mood: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: HIT },
  swipeHint: { flexDirection: "row", alignItems: "center", marginBottom: SPACE.sm },
  rowButton: { marginVertical: -SPACE.md, marginRight: -SPACE.md },
  field: { marginBottom: SPACE.md },
  bleed: { marginHorizontal: -SPACE.lg, flexGrow: 0 },
  bleedContent: { paddingHorizontal: SPACE.lg, gap: SPACE.sm },
  results: { marginTop: SPACE.sm },
  resultAvatar: { marginRight: SPACE.md },
  wrapRow: { flexDirection: "row", flexWrap: "wrap", gap: SPACE.sm },
  whenNote: { marginTop: SPACE.sm, paddingHorizontal: SPACE.xs },
  dayRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE.sm,
    paddingLeft: SPACE.lg,
    paddingRight: SPACE.sm,
    paddingVertical: SPACE.sm,
  },
  question: { marginBottom: SPACE.lg },
  prefixEditor: { gap: SPACE.sm, marginBottom: SPACE.xxl },
});
