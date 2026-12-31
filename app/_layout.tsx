import { ClerkProvider } from "@clerk/clerk-expo";
import { tokenCache } from "@clerk/clerk-expo/token-cache";
import { SplashScreen } from "expo-router";
import { useEffect } from "react";
import { Text, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import InitialLayout from "../components/initialLayout";
import { AdMobProvider } from "../components/AdMob";
import { DARK_COLORS, SPACE, TYPE } from "../constants/theme";
import { DialogProvider } from "../contexts/DialogContext";
import { SubscriptionProvider } from "../contexts/SubscriptionContext";
import { ThemeProvider } from "../contexts/ThemeContext";

SplashScreen.preventAutoHideAsync();

const CLERK_PUBLISHABLE_KEY = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY;

export default function RootLayout() {
  useEffect(() => {
    SplashScreen.hideAsync();
  }, []);

  // ClerkProvider throws (instant crash on launch) when the key is missing from the build.
  // Show a readable message instead so a misconfigured build is obvious.
  if (!CLERK_PUBLISHABLE_KEY) {
    return (
      <View
        style={{
          flex: 1,
          justifyContent: "center",
          gap: SPACE.sm,
          padding: SPACE.xxl,
          backgroundColor: DARK_COLORS.background,
        }}
      >
        <Text style={[TYPE.title, { color: DARK_COLORS.text }]}>Configuration error</Text>
        <Text style={[TYPE.body, { color: DARK_COLORS.textSecondary }]}>
          This build is missing EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY, so sign-in cannot start.
        </Text>
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ClerkProvider
        publishableKey={CLERK_PUBLISHABLE_KEY}
        tokenCache={tokenCache}
      >
        <SafeAreaProvider>
          <ThemeProvider>
            <DialogProvider>
              <SubscriptionProvider>
                <AdMobProvider>
                  <InitialLayout />
                </AdMobProvider>
              </SubscriptionProvider>
            </DialogProvider>
          </ThemeProvider>
        </SafeAreaProvider>
      </ClerkProvider>
    </GestureHandlerRootView>
  );
}
