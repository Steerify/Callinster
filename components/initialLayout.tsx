import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuth, useUser } from "@clerk/clerk-expo";
import { Stack, useRouter, useSegments } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Modal, Text, TouchableOpacity, View } from "react-native";
import GiveawayModal from "./GiveawayModal";
import { useSubscription } from "../contexts/SubscriptionContext";
import { useTheme } from "../contexts/ThemeContext";
import type { SubscriptionTier } from "../types/callinster";
import Loader from "./Loader";

export default function InitialLayout() {
  const { isLoaded, isSignedIn } = useAuth();
  const { user } = useUser();
  const segments = useSegments();
  const router = useRouter();
  const { colors } = useTheme();
  const { getGiveawayStatus, claimGiveaway, declineGiveaway } = useSubscription();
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
      Alert.alert("Onboarding unavailable", "Callinster could not load your welcome guide.");
    }
  }, []);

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

  const completeOnboarding = async () => {
    try {
      await AsyncStorage.setItem("@callinster/onboarding_complete", "true");
      setShowOnboarding(false);
    } catch (error) {
      console.error("Could not save onboarding status:", error);
      Alert.alert("Could not save", "Please try again to finish the welcome guide.");
    }
  };

  if (!isLoaded) return <Loader style={{ flex: 1 }} />;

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
      <Modal visible={showOnboarding} transparent animationType="fade">
        <View style={{ flex: 1, justifyContent: "center", padding: 24, backgroundColor: "rgba(0,0,0,0.65)" }}>
          <View style={{ borderRadius: 22, padding: 24, backgroundColor: colors.surface }}>
            <Text style={{ color: colors.primary, fontSize: 12, fontWeight: "800", letterSpacing: 1 }}>
              WELCOME TO CALLINSTER
            </Text>
            <Text style={{ color: colors.text, fontSize: 23, fontWeight: "800", marginTop: 8 }}>
              Stay close, your way
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 15, lineHeight: 23, marginTop: 16 }}>
              - Search your contacts for free{"\n"}
              - Swipe left to mark VIP; swipe right to remove{"\n"}
              - Expand a contact to schedule a call{"\n"}
              - Open Notifications to review reminders and manage VIPs
            </Text>
            <TouchableOpacity
              onPress={() => void completeOnboarding()}
              style={{ marginTop: 22, padding: 14, borderRadius: 12, backgroundColor: colors.primary }}
            >
              <Text style={{ color: "#fff", fontWeight: "700", textAlign: "center" }}>Get started</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </>
  );
}
