import { useAuth, useUser } from "@clerk/clerk-expo";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Stack, useRouter, useSegments } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useDialog } from "../contexts/DialogContext";
import { useSubscription } from "../contexts/SubscriptionContext";
import type { SubscriptionTier } from "../types/callinster";
import GiveawayModal from "./GiveawayModal";
import Loader from "./Loader";
import OnboardingFlow from "./OnboardingFlow";

export default function InitialLayout() {
  const { isLoaded, isSignedIn } = useAuth();
  const { user } = useUser();
  const segments = useSegments();
  const router = useRouter();
  const { getGiveawayStatus, claimGiveaway, declineGiveaway } = useSubscription();
  const { showDialog } = useDialog();
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showGiveaway, setShowGiveaway] = useState(false);
  const [giveawayBusy, setGiveawayBusy] = useState(false);
  const [giveawayError, setGiveawayError] = useState<string | null>(null);
  const checkedGiveawayUserId = useRef<string | null>(null);

  useEffect(() => {
    if (!isLoaded) return;
    const inAuthScreen = segments[0] === "(auth)";

    if (!isSignedIn && !inAuthScreen) router.replace("/(auth)/login");
    else if (isSignedIn && inAuthScreen) router.replace("/(tabs)");
  }, [isLoaded, isSignedIn, segments, router]);

  const showWelcomeIfNeeded = useCallback(async () => {
    try {
      const completed = await AsyncStorage.getItem("@callinster/onboarding_complete");
      if (!completed) setShowOnboarding(true);
    } catch (error) {
      console.error("Could not load onboarding status:", error);
      showDialog({
        title: "Onboarding unavailable",
        message: "Callinster could not load your welcome guide.",
        tone: "warning",
      });
    }
  }, [showDialog]);

  useEffect(() => {
    const userId = user?.id;
    if (
      !isLoaded ||
      !isSignedIn ||
      !userId ||
      segments[0] !== "(tabs)" ||
      checkedGiveawayUserId.current === userId
    ) return;
    checkedGiveawayUserId.current = userId;
    let active = true;
    void (async () => {
      let isEligible = false;
      try {
        isEligible = (await getGiveawayStatus()).status === "eligible";
      } catch (error) {
        console.error("Could not check new-user giveaway:", error);
      }
      if (!active) return;
      if (isEligible) setShowGiveaway(true);
      else await showWelcomeIfNeeded();
    })();
    return () => {
      active = false;
    };
  }, [getGiveawayStatus, isLoaded, isSignedIn, segments, showWelcomeIfNeeded, user?.id]);

  const finishGiveawayPrompt = async () => {
    setShowGiveaway(false);
    await showWelcomeIfNeeded();
  };

  const handleClaimGiveaway = async (
    tier: Exclude<SubscriptionTier, "basic">
  ) => {
    setGiveawayBusy(true);
    setGiveawayError(null);
    try {
      await claimGiveaway(tier);
      await finishGiveawayPrompt();
    } catch (error) {
      console.error("Could not claim new-user giveaway:", error);
      setGiveawayError(error instanceof Error ? error.message : "Could not claim the free plan.");
    } finally {
      setGiveawayBusy(false);
    }
  };

  const handleDeclineGiveaway = async () => {
    setGiveawayBusy(true);
    setGiveawayError(null);
    try {
      await declineGiveaway();
      await finishGiveawayPrompt();
    } catch (error) {
      console.error("Could not save giveaway choice:", error);
      setGiveawayError(error instanceof Error ? error.message : "Could not save your choice.");
    } finally {
      setGiveawayBusy(false);
    }
  };

  const completeOnboarding = () => {
    setShowOnboarding(false);
  };

  if (!isLoaded) return <Loader showBranding />;

  const firstName = user?.firstName || user?.fullName?.split(" ")[0] || undefined;

  return (
    <>
      <Stack screenOptions={{ headerShown: false }} />
      <GiveawayModal
        visible={showGiveaway}
        busy={giveawayBusy}
        error={giveawayError}
        onClose={() => void finishGiveawayPrompt()}
        onClaim={(tier) => void handleClaimGiveaway(tier)}
        onDecline={() => void handleDeclineGiveaway()}
      />
      <OnboardingFlow
        visible={showOnboarding}
        userFirstName={firstName}
        mode="first-run"
        onComplete={completeOnboarding}
      />
    </>
  );
}
