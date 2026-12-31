import { ClerkProvider } from "@clerk/clerk-expo";
import { tokenCache } from "@clerk/clerk-expo/token-cache";
import { useFonts } from "expo-font";
import { SplashScreen } from "expo-router";
import { useEffect } from "react";
import { Text, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import InitialLayout from "../components/initialLayout";
import { AdMobProvider } from "../components/AdMob";
import { DialogProvider } from "../contexts/DialogContext";
import { SubscriptionProvider } from "../contexts/SubscriptionContext";
import { ThemeProvider } from "../contexts/ThemeContext";

SplashScreen.preventAutoHideAsync();

const CLERK_PUBLISHABLE_KEY = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY;

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    "JetBrainsMono-Medium": require("../assets/fonts/JetBrainsMono-Medium.ttf"),
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) {
    return null;
  }

  // ClerkProvider throws (instant crash on launch) when the key is missing from the build.
  // Show a readable message instead so a misconfigured build is obvious.
  if (!CLERK_PUBLISHABLE_KEY) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24, backgroundColor: "#000000" }}>
        <Text style={{ color: "#fff", fontSize: 18, fontWeight: "700", marginBottom: 8 }}>
          Configuration error
        </Text>
        <Text style={{ color: "rgba(255,255,255,0.85)", textAlign: "center" }}>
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
