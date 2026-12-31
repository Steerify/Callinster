import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuth, useUser } from "@clerk/clerk-expo";
import * as Crypto from "expo-crypto";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { AppState, Linking, Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";
import {
  getAvailablePurchases as queryAvailablePurchases,
  Purchase,
  useIAP,
} from "expo-iap";
import {
  BillingCycle,
  GiveawayStatus,
  SubscriptionState,
  SubscriptionTier,
} from "../types/callinster";

const SUBSCRIPTION_STORAGE_KEY = "@callinster/subscription";
const PLAY_PURCHASE_STORAGE_KEY = "callinster.google-play.purchase";
const ELITE_EXEMPT_EMAIL = "okechukwupeter10@gmail.com";
const BILLING_API_URL = process.env.EXPO_PUBLIC_BILLING_API_URL?.replace(/\/+$/, "");

/**
 * Which checkout sells paid plans. Android defaults to Google Play Billing
 * (which includes Google Pay, cards, and Play balance) unless
 * EXPO_PUBLIC_PAYMENT_PROVIDER=paystack is explicitly set.
 */
export type PaymentProvider = "paystack" | "google-play";
export const PAYMENT_PROVIDER: PaymentProvider =
  process.env.EXPO_PUBLIC_PAYMENT_PROVIDER === "paystack"
    ? "paystack"
    : Platform.OS === "android" || process.env.EXPO_PUBLIC_PAYMENT_PROVIDER === "google-play"
      ? "google-play"
      : "paystack";
const PAYSTACK_PENDING_KEY = "@callinster/paystack-pending";
const PAYSTACK_RETURN_URL = "callinster://paystack";
const PAYSTACK_STILL_PROCESSING = new Set(["ongoing", "pending", "processing", "queued"]);
const PENDING_RETRY_WINDOW_MS = 60 * 60 * 1000;
const BILLING_TIMEOUT_MS = 20_000;

type Entitlement = {
  active: boolean;
  tier: SubscriptionTier;
  billingCycle: BillingCycle;
  expiresAt: string | null;
};
type PaystackPlan = {
  tier: Exclude<SubscriptionTier, "basic">;
  billingCycle: BillingCycle;
  displayPrice: string;
};
type BillingApiError = Error & { status?: number };

function parseEntitlement(payload: unknown): Entitlement {
  if (
    !payload ||
    typeof payload !== "object" ||
    !("active" in payload) ||
    typeof payload.active !== "boolean" ||
    !("tier" in payload) ||
    !["basic", "premium", "elite"].includes(String(payload.tier)) ||
    !("billingCycle" in payload) ||
    !["monthly", "yearly"].includes(String(payload.billingCycle)) ||
    !("expiresAt" in payload) ||
    !(
      payload.expiresAt === null ||
      (typeof payload.expiresAt === "string" &&
        Number.isFinite(Date.parse(payload.expiresAt)))
    )
  ) {
    throw new Error("The billing service returned an invalid response.");
  }
  const { active, tier, billingCycle, expiresAt } = payload as Entitlement;
  return { active, tier, billingCycle, expiresAt };
}

function isPaystackPlan(value: unknown): value is PaystackPlan {
  return (
    Boolean(value) &&
    typeof value === "object" &&
    ["premium", "elite"].includes(String((value as PaystackPlan).tier)) &&
    ["monthly", "yearly"].includes(String((value as PaystackPlan).billingCycle)) &&
    typeof (value as PaystackPlan).displayPrice === "string"
  );
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const PRODUCT_IDS: Record<Exclude<SubscriptionTier, "basic">, Record<BillingCycle, string>> = {
  premium: {
    monthly: "callinster_premium_monthly",
    yearly: "callinster_premium_yearly",
  },
  elite: {
    monthly: "callinster_elite_monthly",
    yearly: "callinster_elite_yearly",
  },
};
const ALL_PRODUCT_IDS = Object.values(PRODUCT_IDS).flatMap(Object.values);
const TIER_RANK: Record<SubscriptionTier, number> = {
  basic: 0,
  premium: 1,
  elite: 2,
};
const DISABLED_GIVEAWAY: GiveawayStatus = {
  status: "disabled",
  tier: null,
  expiresAt: null,
};

/** Keep plan-wide overrides disabled; paid access must come from verified billing. */
export const ALL_FEATURES_FREE_OVERRIDE = false;

const DEFAULT_SUBSCRIPTION: SubscriptionState = {
  tier: "basic",
  billingCycle: "monthly",
  isTrial: false,
  trialUsed: false,
  startedAt: null,
  expiresAt: null,
};

interface SubscriptionContextProps {
  tier: SubscriptionTier;
  billingCycle: BillingCycle;
  isTrial: boolean;
  trialUsed: boolean;
  expiresAt: string | null;
  loading: boolean;
  deletesLimit: number;
  canUseSearch: boolean;
  canUseFavorites: boolean;
  isAdFree: boolean;
  isEliteExempt: boolean;
  allFeaturesFree: boolean;
  billingError: string | null;
  billingMessage: string | null;
  isProcessingPurchase: boolean;
  giveawayStatus: GiveawayStatus;
  paymentProvider: PaymentProvider;
  paymentsConfigured: boolean;
  getPlanPrice: (tier: SubscriptionTier, cycle: BillingCycle) => string | null;
  getGiveawayStatus: () => Promise<GiveawayStatus>;
  claimGiveaway: (tier: Exclude<SubscriptionTier, "basic">) => Promise<void>;
  declineGiveaway: () => Promise<void>;
  purchasePlan: (tier: Exclude<SubscriptionTier, "basic">, cycle: BillingCycle) => Promise<void>;
  refreshProducts: () => Promise<void>;
  manageSubscription: () => Promise<void>;
  restoreSubscription: () => Promise<SubscriptionTier>;
}

const SubscriptionContext = createContext<SubscriptionContextProps>({
  tier: "basic",
  billingCycle: "monthly",
  isTrial: false,
  trialUsed: false,
  expiresAt: null,
  loading: false,
  deletesLimit: ALL_FEATURES_FREE_OVERRIDE ? Infinity : 10,
  canUseSearch: true,
  canUseFavorites: true,
  isAdFree: ALL_FEATURES_FREE_OVERRIDE,
  isEliteExempt: false,
  allFeaturesFree: ALL_FEATURES_FREE_OVERRIDE,
  billingError: null,
  billingMessage: null,
  isProcessingPurchase: false,
  giveawayStatus: DISABLED_GIVEAWAY,
  paymentProvider: PAYMENT_PROVIDER,
  paymentsConfigured: Boolean(BILLING_API_URL),
  getPlanPrice: () => null,
  getGiveawayStatus: async () => DISABLED_GIVEAWAY,
  claimGiveaway: async () => { },
  declineGiveaway: async () => { },
  purchasePlan: async () => { },
  refreshProducts: async () => { },
  manageSubscription: async () => { },
  restoreSubscription: async () => "basic",
});

export const useSubscription = () => useContext(SubscriptionContext);

export const SubscriptionProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { isLoaded: clerkLoaded, user } = useUser();
  const isEliteExempt =
    clerkLoaded &&
    Boolean(
      user?.emailAddresses.some(
        (email) =>
          email.emailAddress.toLowerCase() === ELITE_EXEMPT_EMAIL &&
          email.verification?.status === "verified"
      )
    );
  const [state, setState] = useState<SubscriptionState>(DEFAULT_SUBSCRIPTION);
  const [loading, setLoading] = useState(true);
  const [billingError, setBillingError] = useState<string | null>(null);
  const [billingMessage, setBillingMessage] = useState<string | null>(null);
  const [isProcessingPurchase, setIsProcessingPurchase] = useState(false);
  const [giveawayStatus, setGiveawayStatus] = useState<GiveawayStatus>(DISABLED_GIVEAWAY);
  const [pendingPurchase, setPendingPurchase] = useState<Purchase | null>(null);
  const [paystackPlans, setPaystackPlans] = useState<PaystackPlan[]>([]);
  const processingTokens = useRef<Set<string>>(new Set());
  const paystackCheckoutOpen = useRef(false);
  const { getToken } = useAuth();

  const {
    connected,
    subscriptions,
    fetchProducts,
    requestPurchase,
    finishTransaction,
    restorePurchases,
  } = useIAP({
    onPurchaseSuccess: setPendingPurchase,
    onPurchaseError: (error) => {
      if (PAYMENT_PROVIDER === "google-play" && error.code !== "user-cancelled") {
        setBillingError(error.message || "Google Play could not complete the purchase.");
      }
      setIsProcessingPurchase(false);
    },
    onError: (error) => {
      if (PAYMENT_PROVIDER !== "google-play") return;
      console.error("Google Play Billing error:", error);
      setBillingError(error.message);
    },
  });

  const persistCycle = useCallback(async (billingCycle: BillingCycle) => {
    try {
      await AsyncStorage.setItem(
        SUBSCRIPTION_STORAGE_KEY,
        JSON.stringify({ ...DEFAULT_SUBSCRIPTION, billingCycle })
      );
    } catch (error) {
      console.error("Failed to persist billing preference:", error);
    }
  }, []);

  const getClerkToken = useCallback(async () => {
    const token = await getToken();
    if (!token) throw new Error("Sign in again before checking your subscription.");
    return token;
  }, [getToken]);

  /** Calls the Callinster billing API and returns the parsed JSON body. */
  const callBillingApi = useCallback(async (
    path: string,
    options: { method?: "GET" | "POST"; body?: unknown; auth?: boolean } = {}
  ): Promise<unknown> => {
    if (!BILLING_API_URL) throw new Error("Payments are not set up in this version of the app yet.");
    const headers: Record<string, string> = {};
    if (options.auth !== false) headers.Authorization = `Bearer ${await getClerkToken()}`;
    if (options.body !== undefined) headers["Content-Type"] = "application/json";
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), BILLING_TIMEOUT_MS);
    let response: Response;
    try {
      response = await fetch(`${BILLING_API_URL}${path}`, {
        method: options.method ?? "GET",
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });
    } catch {
      throw new Error("Could not reach the payment service. Check your connection and try again.");
    } finally {
      clearTimeout(timer);
    }
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const message =
        payload && typeof payload === "object" && "error" in payload &&
        typeof payload.error === "string"
          ? payload.error
          : `The payment service returned an error (HTTP ${response.status}).`;
      const error: BillingApiError = new Error(message);
      error.status = response.status;
      throw error;
    }
    return payload;
  }, [getClerkToken]);

  const loadPaystackPlans = useCallback(async () => {
    if (PAYMENT_PROVIDER !== "paystack" || !BILLING_API_URL) return;
    try {
      const payload = await callBillingApi("/v1/paystack/plans", { auth: false });
      const plans =
        payload && typeof payload === "object" && "plans" in payload && Array.isArray(payload.plans)
          ? payload.plans.filter(isPaystackPlan)
          : [];
      setPaystackPlans(plans);
    } catch (error) {
      console.error("Could not load Paystack plans:", error);
    }
  }, [callBillingApi]);

  useEffect(() => {
    void loadPaystackPlans();
  }, [loadPaystackPlans]);

  const verifyPaystackReference = useCallback(async (reference: string) => {
    const payload = await callBillingApi("/v1/paystack/verify", {
      method: "POST",
      body: { reference },
    });
    const paymentStatus =
      payload && typeof payload === "object" && "paymentStatus" in payload &&
      typeof payload.paymentStatus === "string"
        ? payload.paymentStatus
        : "unknown";
    return { entitlement: parseEntitlement(payload), paymentStatus };
  }, [callBillingApi]);

  /**
   * Returns the account's Paystack plan. A checkout that was interrupted (app
   * closed, bank transfer still clearing) is confirmed here on the next launch.
   */
  const loadPaystackEntitlement = useCallback(async (): Promise<Entitlement | null> => {
    if (PAYMENT_PROVIDER !== "paystack" || !BILLING_API_URL) return null;
    if (!paystackCheckoutOpen.current) {
      const raw = await AsyncStorage.getItem(PAYSTACK_PENDING_KEY);
      const pending = raw ? (JSON.parse(raw) as { reference?: string; createdAt?: number }) : null;
      if (pending?.reference) {
        try {
          const { entitlement, paymentStatus } = await verifyPaystackReference(pending.reference);
          const age = Date.now() - (pending.createdAt ?? 0);
          if (
            paymentStatus === "success" ||
            (!PAYSTACK_STILL_PROCESSING.has(paymentStatus) && age > PENDING_RETRY_WINDOW_MS) ||
            age > 2 * 24 * PENDING_RETRY_WINDOW_MS
          ) {
            await AsyncStorage.removeItem(PAYSTACK_PENDING_KEY);
          }
          return entitlement;
        } catch (error) {
          const status = (error as BillingApiError).status;
          if (status && status >= 400 && status < 500) {
            await AsyncStorage.removeItem(PAYSTACK_PENDING_KEY);
          }
          console.error("Could not confirm pending Paystack payment:", error);
        }
      }
    }
    return parseEntitlement(await callBillingApi("/v1/paystack/entitlement"));
  }, [callBillingApi, verifyPaystackReference]);

  const getGiveawayStatus = useCallback(async (): Promise<GiveawayStatus> => {
    if (!BILLING_API_URL) {
      setGiveawayStatus(DISABLED_GIVEAWAY);
      return DISABLED_GIVEAWAY;
    }
    const clerkToken = await getClerkToken();
    const response = await fetch(`${BILLING_API_URL}/v1/giveaway/status`, {
      headers: { Authorization: `Bearer ${clerkToken}` },
    });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const message =
        payload && typeof payload === "object" && "error" in payload &&
        typeof payload.error === "string"
          ? payload.error
          : `Could not check the giveaway (HTTP ${response.status}).`;
      throw new Error(message);
    }
    if (
      !payload ||
      typeof payload !== "object" ||
      !("status" in payload) ||
      !["disabled", "eligible", "claimed", "declined", "expired", "ineligible", "ended"].includes(String(payload.status)) ||
      !("tier" in payload) ||
      !(
        payload.tier === null ||
        payload.tier === "premium" ||
        payload.tier === "elite"
      ) ||
      !("expiresAt" in payload) ||
      !(
        payload.expiresAt === null ||
        (typeof payload.expiresAt === "string" &&
          Number.isFinite(Date.parse(payload.expiresAt)))
      ) ||
      (payload.status === "claimed" &&
        (payload.tier === null || payload.expiresAt === null))
    ) {
      throw new Error("The giveaway service returned an invalid response.");
    }
    const status = payload as GiveawayStatus;
    setGiveawayStatus(status);
    return status;
  }, [getClerkToken]);

  const claimGiveaway = useCallback(async (
    tier: Exclude<SubscriptionTier, "basic">
  ) => {
    if (!BILLING_API_URL) throw new Error("The giveaway service is not configured for this build.");
    const clerkToken = await getClerkToken();
    const response = await fetch(`${BILLING_API_URL}/v1/giveaway/claim`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${clerkToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ tier }),
    });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const message =
        payload && typeof payload === "object" && "error" in payload &&
        typeof payload.error === "string"
          ? payload.error
          : `Could not claim the giveaway (HTTP ${response.status}).`;
      throw new Error(message);
    }
    if (
      !payload ||
      typeof payload !== "object" ||
      !("status" in payload) ||
      payload.status !== "claimed" ||
      !("tier" in payload) ||
      (payload.tier !== "premium" && payload.tier !== "elite") ||
      !("expiresAt" in payload) ||
      typeof payload.expiresAt !== "string" ||
      !Number.isFinite(Date.parse(payload.expiresAt))
    ) {
      throw new Error("The giveaway service returned an invalid claim.");
    }
    const status = payload as GiveawayStatus;
    if (!status.tier || !status.expiresAt) {
      throw new Error("The giveaway service returned an incomplete claim.");
    }
    setGiveawayStatus(status);
    setState({
      ...DEFAULT_SUBSCRIPTION,
      tier: status.tier,
      isTrial: true,
      trialUsed: true,
      startedAt: new Date().toISOString(),
      expiresAt: status.expiresAt,
    });
    await persistCycle("monthly");
  }, [getClerkToken, persistCycle]);

  const declineGiveaway = useCallback(async () => {
    if (!BILLING_API_URL) throw new Error("The giveaway service is not configured for this build.");
    const clerkToken = await getClerkToken();
    const response = await fetch(`${BILLING_API_URL}/v1/giveaway/decline`, {
      method: "POST",
      headers: { Authorization: `Bearer ${clerkToken}` },
    });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const message =
        payload && typeof payload === "object" && "error" in payload &&
        typeof payload.error === "string"
          ? payload.error
          : `Could not update the giveaway choice (HTTP ${response.status}).`;
      throw new Error(message);
    }
    setGiveawayStatus({
      status: "declined",
      tier: null,
      expiresAt: null,
    });
  }, [getClerkToken]);

  const getObfuscatedAccountId = useCallback(async () => {
    if (!user?.id) throw new Error("Sign in before purchasing a subscription.");
    return Crypto.digestStringAsync(
      Crypto.CryptoDigestAlgorithm.SHA256,
      user.id,
      { encoding: Crypto.CryptoEncoding.HEX }
    );
  }, [user?.id]);

  const verifyPurchaseToken = useCallback(async (purchaseToken: string) => {
    if (!BILLING_API_URL) {
      throw new Error("Billing verification is not configured for this build.");
    }
    const clerkToken = await getClerkToken();
    const response = await fetch(`${BILLING_API_URL}/v1/google-play/verify`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${clerkToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ purchaseToken }),
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      if (response.status === 403) {
        await SecureStore.deleteItemAsync(PLAY_PURCHASE_STORAGE_KEY);
      }
      const message =
        payload && typeof payload.error === "string"
          ? payload.error
          : `Purchase verification failed (HTTP ${response.status}).`;
      throw new Error(message);
    }
    return parseEntitlement(await response.json());
  }, [getClerkToken]);

  const saveVerifiedEntitlement = useCallback(async (
    entitlement: Entitlement,
    purchaseToken?: string
  ) => {
    const verifiedTier = entitlement.active ? entitlement.tier : "basic";
    const next: SubscriptionState = {
      ...DEFAULT_SUBSCRIPTION,
      tier: isEliteExempt ? "elite" : verifiedTier,
      billingCycle: entitlement.billingCycle,
      expiresAt: entitlement.active ? entitlement.expiresAt : null,
      startedAt: entitlement.active ? new Date().toISOString() : null,
    };
    setState(next);
    await persistCycle(entitlement.billingCycle);
    if (purchaseToken && entitlement.active) {
      await SecureStore.setItemAsync(PLAY_PURCHASE_STORAGE_KEY, purchaseToken);
    } else if (!entitlement.active) {
      await SecureStore.deleteItemAsync(PLAY_PURCHASE_STORAGE_KEY);
    }
    return next;
  }, [isEliteExempt, persistCycle]);

  const loadSubscription = useCallback(async (): Promise<SubscriptionState> => {
    if (!clerkLoaded) return DEFAULT_SUBSCRIPTION;
    try {
      const raw = await AsyncStorage.getItem(SUBSCRIPTION_STORAGE_KEY);
      const saved = raw ? JSON.parse(raw) as Partial<SubscriptionState> : {};
      const billingCycle: BillingCycle =
        saved.billingCycle === "yearly" ? "yearly" : "monthly";
      if (isEliteExempt) {
        const exemptState = {
          ...DEFAULT_SUBSCRIPTION,
          tier: "elite" as const,
          billingCycle,
        };
        setState(exemptState);
        await persistCycle(billingCycle);
        return exemptState;
      }

      const basicState = { ...DEFAULT_SUBSCRIPTION, billingCycle };
      let verifiedState = basicState;
      const token = await SecureStore.getItemAsync(PLAY_PURCHASE_STORAGE_KEY);
      if (token) {
        try {
          const verified = await verifyPurchaseToken(token);
          verifiedState = await saveVerifiedEntitlement(verified, token);
        } catch (error) {
          console.error("Could not refresh Google Play entitlement:", error);
          setBillingError(
            error instanceof Error ? error.message : "Could not verify subscription."
          );
        }
      }

      if (user?.id) {
        try {
          const paystack = await loadPaystackEntitlement();
          if (paystack?.active && paystack.expiresAt) {
            const paystackExpiry = Date.parse(paystack.expiresAt);
            const currentExpiry = verifiedState.expiresAt ? Date.parse(verifiedState.expiresAt) : 0;
            if (
              TIER_RANK[paystack.tier] > TIER_RANK[verifiedState.tier] ||
              (paystack.tier === verifiedState.tier && paystackExpiry > currentExpiry)
            ) {
              verifiedState = {
                ...DEFAULT_SUBSCRIPTION,
                tier: paystack.tier,
                billingCycle: paystack.billingCycle,
                expiresAt: paystack.expiresAt,
              };
              await persistCycle(paystack.billingCycle);
              setBillingError(null);
            }
          }
        } catch (error) {
          console.error("Could not refresh Paystack entitlement:", error);
        }
      }

      if (user?.id) {
        try {
          const giveaway = await getGiveawayStatus();
          if (
            giveaway.status === "claimed" &&
            giveaway.tier &&
            giveaway.expiresAt &&
            Date.parse(giveaway.expiresAt) > Date.now()
          ) {
            const giveawayExpiry = Date.parse(giveaway.expiresAt);
            const currentExpiry = verifiedState.expiresAt
              ? Date.parse(verifiedState.expiresAt)
              : 0;
            const campaignIsBetter =
              TIER_RANK[giveaway.tier] > TIER_RANK[verifiedState.tier] ||
              (giveaway.tier === verifiedState.tier && giveawayExpiry > currentExpiry);
            if (campaignIsBetter) {
              const campaignState: SubscriptionState = {
                ...DEFAULT_SUBSCRIPTION,
                tier: giveaway.tier,
                isTrial: true,
                trialUsed: true,
                expiresAt: giveaway.expiresAt,
              };
              setBillingError(null);
              setState(campaignState);
              await persistCycle(campaignState.billingCycle);
              return campaignState;
            }
          }
        } catch (error) {
          console.error("Could not refresh giveaway entitlement:", error);
        }
      }

      setState(verifiedState);
      return verifiedState;
    } catch (error) {
      console.error("Failed to load subscription:", error);
      setBillingError(error instanceof Error ? error.message : "Could not verify subscription.");
      const basicState = isEliteExempt
        ? { ...DEFAULT_SUBSCRIPTION, tier: "elite" as const }
        : DEFAULT_SUBSCRIPTION;
      setState(basicState);
      return basicState;
    } finally {
      setLoading(false);
    }
  }, [
    clerkLoaded,
    isEliteExempt,
    persistCycle,
    saveVerifiedEntitlement,
    getGiveawayStatus,
    loadPaystackEntitlement,
    user?.id,
    verifyPurchaseToken,
  ]);

  useEffect(() => {
    if (clerkLoaded) void loadSubscription();
  }, [clerkLoaded, loadSubscription]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (status) => {
      if (status !== "active") return;
      void loadSubscription();
      if (PAYMENT_PROVIDER === "paystack" && paystackPlans.length === 0) void loadPaystackPlans();
    });
    return () => sub.remove();
  }, [loadSubscription, loadPaystackPlans, paystackPlans.length]);

  useEffect(() => {
    if (!state.expiresAt) return;
    const maxTimeout = 2_147_000_000;
    const expiresAt = state.expiresAt;
    let timer: ReturnType<typeof setTimeout>;
    const checkExpiry = () => {
      const msLeft = new Date(expiresAt).getTime() - Date.now();
      if (msLeft <= 0) {
        void loadSubscription();
        return;
      }
      timer = setTimeout(checkExpiry, Math.min(msLeft + 1000, maxTimeout));
    };
    timer = setTimeout(
      checkExpiry,
      Math.min(Math.max(new Date(expiresAt).getTime() - Date.now(), 0) + 1000, maxTimeout)
    );
    return () => clearTimeout(timer);
  }, [state.expiresAt, loadSubscription]);

  const refreshProducts = useCallback(async () => {
    if (PAYMENT_PROVIDER !== "google-play" || !connected || Platform.OS !== "android") return;
    try {
      await fetchProducts({ skus: ALL_PRODUCT_IDS, type: "subs" });
      setBillingError(null);
    } catch (error) {
      console.error("Could not load Google Play subscription products:", error);
      setBillingError("Plans could not be loaded from Google Play. Please try again later.");
    }
  }, [connected, fetchProducts]);

  useEffect(() => {
    void refreshProducts();
  }, [refreshProducts]);

  useEffect(() => {
    if (!pendingPurchase) return;
    if (pendingPurchase.purchaseState !== "purchased") {
      setBillingMessage(
        pendingPurchase.purchaseState === "pending"
          ? "Google Play is still processing your payment."
          : "Google Play has not confirmed this purchase yet."
      );
      setIsProcessingPurchase(false);
      setPendingPurchase(null);
      return;
    }
    const purchaseToken = pendingPurchase.purchaseToken;
    if (!purchaseToken || processingTokens.current.has(purchaseToken)) return;
    processingTokens.current.add(purchaseToken);
    setIsProcessingPurchase(true);
    setBillingError(null);
    setBillingMessage("Verifying your purchase with Google Play…");
    void (async () => {
      try {
        const verified = await verifyPurchaseToken(purchaseToken);
        await saveVerifiedEntitlement(verified, purchaseToken);
        await finishTransaction({ purchase: pendingPurchase, isConsumable: false });
        setBillingMessage(verified.active ? "Subscription verified and activated." : "No active subscription was found.");
      } catch (error) {
        console.error("Could not verify Google Play purchase:", error);
        setBillingError(error instanceof Error ? error.message : "Purchase verification failed.");
        setBillingMessage(null);
      } finally {
        setIsProcessingPurchase(false);
        setPendingPurchase(null);
        processingTokens.current.delete(purchaseToken);
      }
    })();
  }, [finishTransaction, pendingPurchase, saveVerifiedEntitlement, verifyPurchaseToken]);

  const purchasePlan = useCallback(async (
    tier: Exclude<SubscriptionTier, "basic">,
    cycle: BillingCycle
  ) => {
    if (isEliteExempt) return;
    if (PAYMENT_PROVIDER === "paystack") {
      if (paystackCheckoutOpen.current) return;
      paystackCheckoutOpen.current = true;
      setBillingError(null);
      setBillingMessage("Opening secure Paystack checkout…");
      setIsProcessingPurchase(true);
      try {
        const payload = await callBillingApi("/v1/paystack/initialize", {
          method: "POST",
          body: { tier, billingCycle: cycle },
        });
        const authorizationUrl =
          payload && typeof payload === "object" && "authorizationUrl" in payload
            ? String(payload.authorizationUrl)
            : "";
        const reference =
          payload && typeof payload === "object" && "reference" in payload
            ? String(payload.reference)
            : "";
        if (!authorizationUrl.startsWith("https://") || !reference) {
          throw new Error("Paystack did not return a checkout link. Please try again.");
        }
        await AsyncStorage.setItem(
          PAYSTACK_PENDING_KEY,
          JSON.stringify({ reference, createdAt: Date.now() })
        );

        // Card details are entered on Paystack's own page, never in the app.
        const result = await WebBrowser.openAuthSessionAsync(authorizationUrl, PAYSTACK_RETURN_URL);
        const cancelled = result.type === "success" && /[?&]cancelled=1\b/.test(result.url);

        setBillingMessage("Confirming your payment with Paystack…");
        const { entitlement, paymentStatus } = await verifyPaystackReference(reference);
        if (paymentStatus === "success") {
          await AsyncStorage.removeItem(PAYSTACK_PENDING_KEY);
          paystackCheckoutOpen.current = false;
          await loadSubscription();
          setBillingMessage(`${capitalize(entitlement.tier)} is now active. Thank you!`);
        } else if (PAYSTACK_STILL_PROCESSING.has(paymentStatus)) {
          setBillingMessage(
            "Paystack is still confirming your payment. Your plan switches on as soon as it clears."
          );
        } else {
          await AsyncStorage.removeItem(PAYSTACK_PENDING_KEY);
          setBillingMessage(
            cancelled || result.type !== "success"
              ? "Checkout closed. You have not been charged."
              : "The payment was not completed. You have not been charged."
          );
        }
      } catch (error) {
        setBillingMessage(null);
        throw error;
      } finally {
        paystackCheckoutOpen.current = false;
        setIsProcessingPurchase(false);
      }
      return;
    }
    if (Platform.OS !== "android") {
      throw new Error("Google Play subscriptions are available in the Android app.");
    }
    if (!BILLING_API_URL) {
      throw new Error("Billing verification is not configured for this build (EXPO_PUBLIC_BILLING_API_URL is missing).");
    }
    if (!connected) throw new Error("Google Play Billing is not connected yet. Try again shortly.");
    const productId = PRODUCT_IDS[tier][cycle];
    let product = subscriptions.find((item) => item.id === productId);
    if (!product) {
      try {
        const fetched = await fetchProducts({ skus: ALL_PRODUCT_IDS, type: "subs" });
        if (Array.isArray(fetched)) {
          product = fetched.find((item) => item.id === productId);
        }
      } catch {
        // Fall through to the availability check below.
      }
    }
    const offer = product?.subscriptionOffers?.find((item) => item.offerTokenAndroid);
    if (!offer?.offerTokenAndroid) {
      throw new Error(
        "This plan is not available in Google Play yet. Make sure the app is installed from Play Console Internal Testing and the subscription product is active."
      );
    }
    const obfuscatedAccountId = await getObfuscatedAccountId();
    setBillingError(null);
    setBillingMessage(null);
    setIsProcessingPurchase(true);
    try {
      await requestPurchase({
        type: "subs",
        request: {
          google: {
            skus: [productId],
            obfuscatedAccountId,
            subscriptionOffers: [{ sku: productId, offerToken: offer.offerTokenAndroid }],
          },
        },
      });
    } catch (error) {
      setIsProcessingPurchase(false);
      throw error;
    }
  }, [
    callBillingApi,
    connected,
    fetchProducts,
    getObfuscatedAccountId,
    isEliteExempt,
    loadSubscription,
    requestPurchase,
    subscriptions,
    verifyPaystackReference,
  ]);

  const manageSubscription = useCallback(async () => {
    if (PAYMENT_PROVIDER === "paystack") {
      const payload = await callBillingApi("/v1/paystack/manage-link", { method: "POST" });
      const link =
        payload && typeof payload === "object" && "link" in payload ? String(payload.link) : "";
      if (!link.startsWith("https://")) {
        throw new Error("Paystack did not return a management link. Please try again.");
      }
      // Paystack's page lets the subscriber update their card or cancel renewal.
      await WebBrowser.openBrowserAsync(link);
      await loadSubscription();
      return;
    }
    if (Platform.OS !== "android") {
      throw new Error("Google Play subscription management is available in the Android app.");
    }
    await Linking.openURL("https://play.google.com/store/account/subscriptions?package=com.callinster");
  }, [callBillingApi, loadSubscription]);

  const restoreSubscription = useCallback(async () => {
    if (isEliteExempt) return "elite";
    if (PAYMENT_PROVIDER === "paystack") {
      setBillingError(null);
      setBillingMessage("Checking your subscription…");
      const restored = await loadSubscription();
      setBillingMessage(
        restored.tier === "basic"
          ? "No active subscription was found for this account."
          : `${capitalize(restored.tier)} is active on this account.`
      );
      return restored.tier;
    }
    if (Platform.OS !== "android") {
      throw new Error("Google Play purchase restoration is available in the Android app.");
    }
    if (!connected) throw new Error("Google Play Billing is not connected yet. Try again shortly.");
    setBillingError(null);
    setBillingMessage("Checking purchases with Google Play…");
    try {
      await restorePurchases();
      const purchases = await queryAvailablePurchases();
      const tokens = Array.from(new Set(
        purchases
          .flatMap((purchase) =>
            purchase.store === "google" && purchase.purchaseToken
              ? [purchase.purchaseToken]
              : []
          )
      ));
      const verified = await Promise.all(tokens.map(async (token) => ({
        token,
        entitlement: await verifyPurchaseToken(token),
      })));
      const active = verified
        .filter((item) => item.entitlement.active)
        .sort((a, b) => TIER_RANK[b.entitlement.tier] - TIER_RANK[a.entitlement.tier])[0];
      if (active) {
        await saveVerifiedEntitlement(active.entitlement, active.token);
        setBillingMessage("Your Google Play subscription has been restored.");
        const restored = await loadSubscription();
        return restored.tier;
      }
      await SecureStore.deleteItemAsync(PLAY_PURCHASE_STORAGE_KEY);
      const restored = await loadSubscription();
      setBillingMessage(
        restored.tier === "basic"
          ? "No active Google Play subscription was found."
          : "Your free giveaway access has been restored."
      );
      return restored.tier;
    } catch (error) {
      console.error("Could not restore Google Play subscription:", error);
      const message = error instanceof Error ? error.message : "Could not restore your subscription.";
      setBillingError(message);
      setBillingMessage(null);
      throw error;
    }
  }, [
    connected,
    isEliteExempt,
    loadSubscription,
    restorePurchases,
    saveVerifiedEntitlement,
    verifyPurchaseToken,
  ]);

  const getPlanPrice = useCallback((tier: SubscriptionTier, cycle: BillingCycle) => {
    if (tier === "basic") return "Free";
    if (PAYMENT_PROVIDER === "paystack") {
      return paystackPlans.find((plan) => plan.tier === tier && plan.billingCycle === cycle)
        ?.displayPrice ?? null;
    }
    const product = subscriptions.find((item) => item.id === PRODUCT_IDS[tier][cycle]);
    return product?.displayPrice ??
      product?.subscriptionOffers?.[0]?.displayPrice ??
      null;
  }, [paystackPlans, subscriptions]);

  const effectiveTier = isEliteExempt ? "elite" : state.tier;
  const isPro = effectiveTier !== "basic";
  // Generous free model: all core features (including Favorites & search) are free.
  // Free users get 10 deletes/day (+ rewarded ads for bonus deletes); Pro unlocks
  // ad-free usage and unlimited deletes. Both legacy "premium" and "elite" map to Pro.
  const deletesLimit = ALL_FEATURES_FREE_OVERRIDE || isPro ? Infinity : 10;

  return (
    <SubscriptionContext.Provider
      value={{
        tier: effectiveTier,
        billingCycle: state.billingCycle,
        isTrial: state.isTrial,
        trialUsed: state.trialUsed,
        expiresAt: state.expiresAt,
        loading,
        deletesLimit,
        canUseSearch: true,
        canUseFavorites: true,
        isAdFree: isPro,
        isEliteExempt,
        allFeaturesFree: ALL_FEATURES_FREE_OVERRIDE,
        billingError,
        billingMessage,
        isProcessingPurchase,
        giveawayStatus,
        paymentProvider: PAYMENT_PROVIDER,
        paymentsConfigured: Boolean(BILLING_API_URL),
        getPlanPrice,
        getGiveawayStatus,
        claimGiveaway,
        declineGiveaway,
        purchasePlan,
        refreshProducts,
        manageSubscription,
        restoreSubscription,
      }}
    >
      {children}
    </SubscriptionContext.Provider>
  );
};

export default SubscriptionProvider;
