import AsyncStorage from "@react-native-async-storage/async-storage";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AdEventType,
  AdsConsent,
  AdsConsentPrivacyOptionsRequirementStatus,
  AppOpenAd,
  BannerAd,
  BannerAdSize,
  InterstitialAd,
  MobileAds,
  RewardedAd,
  RewardedAdEventType,
  TestIds,
} from "react-native-google-mobile-ads";
import * as Notifications from "expo-notifications";
import {
  ActivityIndicator,
  Platform,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSubscription } from "../contexts/SubscriptionContext";
import { useTheme } from "../contexts/ThemeContext";

// ─── Ad unit IDs ─────────────────────────────────────────────────────────────
//
// Production ad unit IDs are used by default so live ads show in all builds.
// Set EXPO_PUBLIC_ADMOB_TEST_ADS=true only if you explicitly want Google test ads.
const USE_TEST_ADS = process.env.EXPO_PUBLIC_ADMOB_TEST_ADS === "true";

/** Returns null when a live build has no unit for this format, so that format is skipped. */
function pickUnit(
  testId: string,
  androidId: string | undefined,
  iosId: string | undefined
): string | null {
  if (USE_TEST_ADS) return testId;
  return (Platform.OS === "android" ? androidId : iosId) || null;
}

// AdMob ad units for the Callinster app (ca-app-pub-5592901106185844~2435209535).
// There is no interstitial unit yet: interstitials stay off in live builds until
// EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL_ID is set (test builds still show test ones).
export const adUnits = {
  appOpen: pickUnit(
    TestIds.APP_OPEN,
    "ca-app-pub-5592901106185844/3585442006",
    process.env.EXPO_PUBLIC_ADMOB_IOS_APP_OPEN_ID
  ),
  banner: pickUnit(
    TestIds.ADAPTIVE_BANNER,
    "ca-app-pub-5592901106185844/6290694066",
    process.env.EXPO_PUBLIC_ADMOB_IOS_BANNER_ID
  ),
  interstitial: pickUnit(
    TestIds.INTERSTITIAL,
    process.env.EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL_ID,
    process.env.EXPO_PUBLIC_ADMOB_IOS_INTERSTITIAL_ID
  ),
  rewarded: pickUnit(
    TestIds.REWARDED,
    "ca-app-pub-5592901106185844/4319939175",
    process.env.EXPO_PUBLIC_ADMOB_IOS_REWARDED_ID
  ),
};

// ─── Frequency capping ───────────────────────────────────────────────────────

/** Minimum time between any two full-screen ads (app-open, interstitial, rewarded). */
const INTERSTITIAL_MIN_GAP_MS = 3 * 60 * 1000;
/** Cooldown between app-open ads so quick launches are never annoying. */
const APP_OPEN_COOLDOWN_MS = 4 * 60 * 60 * 1000;
const LAST_APP_OPEN_AD_KEY = "@callinster/last_app_open_ad_at";
/** How long to wait for a rewarded ad to load after the user taps the button. */
const REWARDED_LOAD_TIMEOUT_MS = 15_000;

let lastFullScreenAdAt = 0;
const markFullScreenAd = () => {
  lastFullScreenAdAt = Date.now();
};

const retryDelay = (attempt: number) => Math.min(30_000 * 2 ** attempt, 10 * 60_000);

// ─── Context ─────────────────────────────────────────────────────────────────

type AdsContextValue = {
  /** SDK initialised, consent allows ads, and the user is not on an ad-free plan. */
  adsEnabled: boolean;
  privacyOptionsRequired: boolean;
  /** Shows a preloaded interstitial if one is ready and the frequency cap allows. */
  showInterstitialIfReady: () => boolean;
  /** Shows a rewarded ad. Calls `onEarned` immediately on EARNED_REWARD (survives unmount/races). */
  showRewarded: (onEarned?: () => void) => Promise<RewardedResult>;
};

export type RewardedResult = "earned" | "dismissed" | "unavailable";

const AdsContext = createContext<AdsContextValue>({
  adsEnabled: false,
  privacyOptionsRequired: false,
  showInterstitialIfReady: () => false,
  showRewarded: async () => "unavailable",
});

export const useAds = () => useContext(AdsContext);

export function AdMobProvider({ children }: React.PropsWithChildren) {
  const { isAdFree } = useSubscription();
  const [ready, setReady] = useState(false);
  const [privacyOptionsRequired, setPrivacyOptionsRequired] = useState(false);

  // Consent + SDK initialisation (once; it is not undone if the user upgrades).
  useEffect(() => {
    if (isAdFree || Platform.OS === "web" || ready) return;
    let active = true;

    const initialize = async () => {
      let canRequestAds = false;
      try {
        const consent = await AdsConsent.gatherConsent();
        canRequestAds = consent.canRequestAds;
        if (active) {
          setPrivacyOptionsRequired(
            consent.privacyOptionsRequirementStatus ===
              AdsConsentPrivacyOptionsRequirementStatus.REQUIRED
          );
        }
      } catch (error) {
        // e.g. offline: fall back to the consent obtained in a previous session.
        console.warn("AdMob consent update failed, using saved consent:", error);
        try {
          canRequestAds = (await AdsConsent.getConsentInfo()).canRequestAds;
        } catch {
          canRequestAds = false;
        }
      }
      if (!active || !canRequestAds) return;
      try {
        await MobileAds().initialize();
        if (active) setReady(true);
      } catch (error) {
        console.error("AdMob initialization failed:", error);
      }
    };

    void initialize();
    return () => {
      active = false;
    };
  }, [isAdFree, ready]);

  const adsEnabled = ready && !isAdFree && Platform.OS !== "web";

  // ── Interstitial: keep one preloaded ──
  const interstitialRef = useRef<InterstitialAd | null>(null);

  useEffect(() => {
    if (!adsEnabled || !adUnits.interstitial) return;
    const ad = InterstitialAd.createForAdRequest(adUnits.interstitial);
    let attempt = 0;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    const unsubs = [
      ad.addAdEventListener(AdEventType.LOADED, () => {
        attempt = 0;
      }),
      ad.addAdEventListener(AdEventType.ERROR, (error) => {
        console.warn("Interstitial ad failed:", error);
        retryTimer = setTimeout(() => ad.load(), retryDelay(attempt++));
      }),
      ad.addAdEventListener(AdEventType.CLOSED, () => {
        markFullScreenAd();
        ad.load();
      }),
    ];
    interstitialRef.current = ad;
    ad.load();

    return () => {
      unsubs.forEach((unsub) => unsub());
      if (retryTimer) clearTimeout(retryTimer);
      interstitialRef.current = null;
    };
  }, [adsEnabled]);

  const showInterstitialIfReady = useCallback(() => {
    const ad = interstitialRef.current;
    if (!adsEnabled || !ad || !ad.loaded) return false;
    if (Date.now() - lastFullScreenAdAt < INTERSTITIAL_MIN_GAP_MS) return false;
    markFullScreenAd();
    ad.show().catch((error) => {
      console.warn("Interstitial could not be shown:", error);
      ad.load();
    });
    return true;
  }, [adsEnabled]);

  // ── Rewarded: keep one preloaded ──
  const rewardedRef = useRef<RewardedAd | null>(null);
  const loadWaitersRef = useRef<((loaded: boolean) => void)[]>([]);
  const closeGraceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sessionRef = useRef<{
    earned: boolean;
    granted: boolean;
    opened: boolean;
    onEarned?: () => void;
    resolve: (result: RewardedResult) => void;
  } | null>(null);

  useEffect(() => {
    if (!adsEnabled || !adUnits.rewarded) return;
    const ad = RewardedAd.createForAdRequest(adUnits.rewarded);
    let attempt = 0;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    const clearCloseGrace = () => {
      if (closeGraceTimerRef.current) {
        clearTimeout(closeGraceTimerRef.current);
        closeGraceTimerRef.current = null;
      }
    };
    const notifyWaiters = (loaded: boolean) => {
      const waiters = loadWaitersRef.current;
      loadWaitersRef.current = [];
      waiters.forEach((resolve) => resolve(loaded));
    };
    const grantOnce = () => {
      const session = sessionRef.current;
      if (!session) return;
      session.earned = true;
      if (!session.granted) {
        session.granted = true;
        try {
          session.onEarned?.();
        } catch (err) {
          console.error("Reward callback failed:", err);
        }
      }
    };
    const finishSession = (result: RewardedResult) => {
      clearCloseGrace();
      const session = sessionRef.current;
      sessionRef.current = null;
      session?.resolve(result);
    };

    const unsubs = [
      ad.addAdEventListener(RewardedAdEventType.LOADED, () => {
        attempt = 0;
        notifyWaiters(true);
      }),
      ad.addAdEventListener(AdEventType.OPENED, () => {
        if (sessionRef.current) sessionRef.current.opened = true;
      }),
      ad.addAdEventListener(RewardedAdEventType.EARNED_REWARD, () => {
        grantOnce();
        // If CLOSED already fired and we're waiting in the grace window, finish now.
        if (closeGraceTimerRef.current) {
          finishSession("earned");
        }
      }),
      ad.addAdEventListener(AdEventType.CLOSED, () => {
        markFullScreenAd();
        const session = sessionRef.current;
        if (session?.earned) {
          finishSession("earned");
        } else if (session) {
          // Android can emit CLOSED slightly before EARNED_REWARD; wait briefly before
          // treating the view as dismissed so earned skips are never lost.
          clearCloseGrace();
          closeGraceTimerRef.current = setTimeout(() => {
            const latest = sessionRef.current;
            finishSession(latest?.earned ? "earned" : "dismissed");
          }, 1000);
        }
        ad.load();
      }),
      ad.addAdEventListener(AdEventType.ERROR, (error) => {
        console.warn("Rewarded ad failed:", error);
        notifyWaiters(false);
        const session = sessionRef.current;
        // Only abort the active session if the ad never opened or earned a reward.
        if (session && !session.earned && !session.opened) {
          finishSession("unavailable");
        }
        retryTimer = setTimeout(() => ad.load(), retryDelay(attempt++));
      }),
    ];
    rewardedRef.current = ad;
    ad.load();

    return () => {
      unsubs.forEach((unsub) => unsub());
      if (retryTimer) clearTimeout(retryTimer);
      clearCloseGrace();
      notifyWaiters(false);
      if (sessionRef.current) {
        finishSession(sessionRef.current.earned ? "earned" : "unavailable");
      }
      rewardedRef.current = null;
    };
  }, [adsEnabled]);

  const showRewarded = useCallback(async (onEarned?: () => void): Promise<RewardedResult> => {
    const ad = rewardedRef.current;
    if (!adsEnabled || !ad || sessionRef.current) return "unavailable";

    if (!ad.loaded) {
      const loaded = await new Promise<boolean>((resolve) => {
        const waiter = (ok: boolean) => {
          clearTimeout(timer);
          resolve(ok);
        };
        const timer = setTimeout(() => {
          loadWaitersRef.current = loadWaitersRef.current.filter((w) => w !== waiter);
          resolve(false);
        }, REWARDED_LOAD_TIMEOUT_MS);
        loadWaitersRef.current.push(waiter);
        ad.load(); // no-op if a load is already in flight
      });
      if (!loaded || rewardedRef.current !== ad) return "unavailable";
    }

    return new Promise<RewardedResult>((resolve) => {
      sessionRef.current = {
        earned: false,
        granted: false,
        opened: false,
        onEarned,
        resolve,
      };
      ad.show().catch((error) => {
        console.warn("Rewarded ad could not be shown:", error);
        sessionRef.current = null;
        resolve("unavailable");
        ad.load();
      });
    });
  }, [adsEnabled]);

  const value = useMemo(
    () => ({
      adsEnabled,
      privacyOptionsRequired: !isAdFree && privacyOptionsRequired,
      showInterstitialIfReady,
      showRewarded,
    }),
    [adsEnabled, isAdFree, privacyOptionsRequired, showInterstitialIfReady, showRewarded]
  );

  return <AdsContext.Provider value={value}>{children}</AdsContext.Provider>;
}

// ─── Banner ──────────────────────────────────────────────────────────────────

export function AdMobBanner() {
  const { adsEnabled, privacyOptionsRequired } = useAds();
  const { colors } = useTheme();
  // A failed banner never retries by itself, so remount it after a pause.
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!failed) return;
    const timer = setTimeout(() => {
      setFailed(false);
      setAttempt((n) => n + 1);
    }, retryDelay(Math.min(attempt, 4)));
    return () => clearTimeout(timer);
  }, [failed, attempt]);

  if (!adsEnabled && !privacyOptionsRequired) return null;

  return (
    <View
      style={{
        alignItems: "center",
        justifyContent: "center",
        width: "100%",
        backgroundColor: colors.background,
        borderTopWidth: failed ? 0 : 1,
        borderTopColor: colors.border,
        minHeight: failed ? 0 : 52,
        paddingVertical: failed ? 0 : 4,
      }}
    >
      {adsEnabled && adUnits.banner && !failed ? (
        <BannerAd
          key={attempt}
          unitId={adUnits.banner}
          size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
          onAdFailedToLoad={(error) => {
            console.warn("Banner ad failed:", error);
            setFailed(true);
          }}
        />
      ) : null}
      {privacyOptionsRequired ? (
        <TouchableOpacity
          onPress={() => {
            void AdsConsent.showPrivacyOptionsForm().catch((error) => {
              console.error("Could not open ad privacy options:", error);
            });
          }}
          style={{ padding: 4 }}
        >
          <Text style={{ color: "#64748B", fontSize: 11 }}>Privacy options</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

// ─── App-open ad (at most once every 4h, after onboarding, never on notification tap) ───

export function AppOpenAdOnLaunch() {
  const { adsEnabled } = useAds();
  const attempted = useRef(false);

  useEffect(() => {
    const appOpenUnit = adUnits.appOpen;
    if (!adsEnabled || !appOpenUnit || attempted.current) return;
    attempted.current = true;
    let unsubscribeLoaded = () => {};
    let unsubscribeError = () => {};
    let unsubscribeClosed = () => {};
    const loadAd = async () => {
      if (!(await AsyncStorage.getItem("@callinster/onboarding_complete"))) return;
      // Never interrupt a user launching the app directly from a call/reminder notification.
      try {
        if (Notifications.getLastNotificationResponse()) return;
      } catch {
        // Ignore on unsupported platforms
      }
      const lastShownRaw = await AsyncStorage.getItem(LAST_APP_OPEN_AD_KEY);
      const lastShown = lastShownRaw ? Number(lastShownRaw) : 0;
      if (Number.isFinite(lastShown) && Date.now() - lastShown < APP_OPEN_COOLDOWN_MS) {
        return;
      }
      const ad = AppOpenAd.createForAdRequest(appOpenUnit);
      unsubscribeLoaded = ad.addAdEventListener(AdEventType.LOADED, () => {
        markFullScreenAd();
        void AsyncStorage.setItem(LAST_APP_OPEN_AD_KEY, String(Date.now())).catch(() => {});
        void ad.show().catch((error) => {
          console.warn("App-open ad could not be shown:", error);
        });
      });
      unsubscribeClosed = ad.addAdEventListener(AdEventType.CLOSED, markFullScreenAd);
      unsubscribeError = ad.addAdEventListener(AdEventType.ERROR, (error) => {
        console.warn("App-open ad failed to load:", error);
      });
      ad.load();
    };
    void loadAd().catch((error) =>
      console.error("Could not check app-open ad eligibility:", error)
    );
    return () => {
      unsubscribeLoaded();
      unsubscribeError();
      unsubscribeClosed();
    };
  }, [adsEnabled]);

  return null;
}

// ─── Rewarded button ─────────────────────────────────────────────────────────

export function RewardedAdButton({
  label,
  onReward,
  onUnavailable,
  onDismissed,
  variant = "link",
}: {
  label: string;
  onReward: () => void;
  onUnavailable?: () => void;
  onDismissed?: () => void;
  variant?: "link" | "button";
}) {
  const { adsEnabled, showRewarded } = useAds();
  const { colors } = useTheme();
  const [loading, setLoading] = useState(false);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    []
  );
  if (!adsEnabled || !adUnits.rewarded) return null;

  const handlePress = async () => {
    setLoading(true);
    let rewardFired = false;
    const result = await showRewarded(() => {
      rewardFired = true;
      onReward();
    });
    if (mounted.current) setLoading(false);
    if (result === "earned" && !rewardFired) onReward();
    else if (result === "unavailable") onUnavailable?.();
    else if (result === "dismissed") onDismissed?.();
  };

  if (variant === "button") {
    return (
      <TouchableOpacity
        onPress={() => void handlePress()}
        disabled={loading}
        style={{
          width: "100%",
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          paddingVertical: 13,
          paddingHorizontal: 16,
          borderRadius: 12,
          borderWidth: 1.5,
          borderColor: colors.primary,
          backgroundColor: `${colors.primary}12`,
          opacity: loading ? 0.7 : 1,
        }}
      >
        {loading ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : (
          <Ionicons name="play-circle-outline" size={20} color={colors.primary} />
        )}
        <Text style={{ color: colors.primary, fontSize: 14, fontWeight: "700" }}>
          {loading ? "Loading ad..." : label}
        </Text>
      </TouchableOpacity>
    );
  }

  return (
    <TouchableOpacity
      onPress={() => void handlePress()}
      disabled={loading}
      style={{
        alignSelf: "center",
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        padding: 10,
      }}
    >
      {loading ? <ActivityIndicator size="small" /> : null}
      <Text style={{ color: "#64748B", fontSize: 12, fontWeight: "600" }}>
        {loading ? "Loading ad..." : label}
      </Text>
    </TouchableOpacity>
  );
}
