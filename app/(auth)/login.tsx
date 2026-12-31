import { useSSO } from "@clerk/clerk-expo";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  ImageBackground,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { HIT, ON_ART, RADIUS, SPACE, TYPE } from "../../constants/theme";
import { useDialog } from "../../contexts/DialogContext";

// Required by Clerk's useSSO so the OAuth browser session can hand control back to the app.
WebBrowser.maybeCompleteAuthSession();

const backgroundImage = require("../../assets/images/CallinsterBg.png");

const phrases = [
  "5 people to call each day.",
  "Stay close to the people who matter.",
  "Never lose track of an old friend.",
  "Reminders, without the guilt.",
  "A quick hello goes a long way.",
];

export default function Login() {
  const { startSSOFlow } = useSSO();
  const { showDialog } = useDialog();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [displayedText, setDisplayedText] = useState("");
  const [phraseIndex, setPhraseIndex] = useState(0);
  const [charIndex, setCharIndex] = useState(0);
  const [signingIn, setSigningIn] = useState(false);

  const slideAnim = useRef(new Animated.Value(-80)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout>;
    const currentPhrase = phrases[phraseIndex];

    if (charIndex === 0) {
      slideAnim.setValue(-60);
      fadeAnim.setValue(0);
      Animated.parallel([
        Animated.spring(slideAnim, {
          toValue: 0,
          speed: 12,
          bounciness: 8,
          useNativeDriver: true,
        }),
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 500,
          useNativeDriver: true,
        }),
      ]).start();
    }

    if (charIndex < currentPhrase.length) {
      timeout = setTimeout(() => {
        setDisplayedText((prev) => prev + currentPhrase[charIndex]);
        setCharIndex((prev) => prev + 1);
      }, 42);
    } else {
      timeout = setTimeout(() => {
        setDisplayedText("");
        setCharIndex(0);
        setPhraseIndex((prev) => (prev + 1) % phrases.length);
      }, 2200);
    }

    return () => clearTimeout(timeout);
  }, [charIndex, phraseIndex, fadeAnim, slideAnim]);

  const handleGoogleSignIn = async () => {
    if (signingIn) return;
    setSigningIn(true);
    try {
      const { createdSessionId, setActive, signUp, authSessionResult } =
        await startSSOFlow({ strategy: "oauth_google" });

      if (createdSessionId && setActive) {
        await setActive({ session: createdSessionId });
        router.replace("/(tabs)");
        return;
      }

      // User closed the Google window: not an error.
      if (authSessionResult?.type === "cancel" || authSessionResult?.type === "dismiss") {
        return;
      }

      // Clerk needs more info than Google provided (e.g. a required field in the dashboard).
      if (signUp?.status === "missing_requirements") {
        const missing = [...(signUp.missingFields ?? []), ...(signUp.unverifiedFields ?? [])];
        showDialog({
          title: "Sign-up incomplete",
          message:
            `Your account needs: ${missing.join(", ") || "additional details"}. ` +
            "Turn these off as required fields in the Clerk dashboard, or contact support.",
          tone: "warning",
        });
        return;
      }

      showDialog({
        title: "Sign-in not completed",
        message: "Google sign-in did not finish. Please try again.",
        tone: "warning",
      });
    } catch (error: any) {
      console.error("Error during Google Sign-In:", error);
      // Surface Clerk's real reason so failures can be diagnosed from a screenshot.
      const clerkMessage =
        error?.errors?.[0]?.longMessage || error?.errors?.[0]?.message || error?.message;
      showDialog({
        title: "Couldn't sign in",
        message: clerkMessage
          ? `${clerkMessage}`
          : "Check your connection and try again.",
        tone: "error",
      });
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <ImageBackground
      source={backgroundImage}
      style={styles.container}
      resizeMode="cover"
    >
      <View style={styles.overlay} />

      <View
        style={[styles.panel, { paddingBottom: Math.max(insets.bottom, SPACE.lg) + SPACE.sm }]}
      >
        <Animated.Text
          style={[
            TYPE.headline,
            styles.phrase,
            { transform: [{ translateX: slideAnim }], opacity: fadeAnim },
          ]}
        >
          {displayedText}
          <Text style={styles.cursor}>|</Text>
        </Animated.Text>

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: signingIn, busy: signingIn }}
          style={({ pressed }) => [
            styles.googleButton,
            (pressed || signingIn) && { opacity: 0.8 },
          ]}
          onPress={handleGoogleSignIn}
          disabled={signingIn}
        >
          {signingIn ? (
            <ActivityIndicator color={ON_ART.buttonText} />
          ) : (
            <Ionicons name="logo-google" size={20} color={ON_ART.buttonText} />
          )}
          <Text style={[TYPE.bodyStrong, { color: ON_ART.buttonText }]}>
            {signingIn ? "Signing in…" : "Continue with Google"}
          </Text>
        </Pressable>

        <Text style={[TYPE.caption, styles.terms]}>
          By continuing, you agree to our Terms and Privacy Policy.
        </Text>
      </View>
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "flex-end" },
  // Same tint as before, so the artwork and logo keep their look.
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(9,14,38,0.28)",
  },
  panel: { width: "100%", paddingHorizontal: SPACE.xl, gap: SPACE.lg },
  phrase: { color: ON_ART.text, textAlign: "center", minHeight: 48 },
  cursor: { color: ON_ART.textSecondary, fontWeight: "300" },
  googleButton: {
    minHeight: HIT + 4,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: SPACE.md,
    borderRadius: RADIUS.md,
    backgroundColor: ON_ART.button,
  },
  terms: { color: ON_ART.textSecondary, textAlign: "center" },
});
