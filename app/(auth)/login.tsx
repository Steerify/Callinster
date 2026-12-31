import { useSSO } from "@clerk/clerk-expo";
import { FontAwesome5, Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  ImageBackground,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useDialog } from "../../contexts/DialogContext";

// Required by Clerk's useSSO so the OAuth browser session can hand control back to the app.
WebBrowser.maybeCompleteAuthSession();

const backgroundImage = require("../../assets/images/CallinsterBg.png");

const phrases = [
  "5 people to call each day.",
  "Stay close without the overwhelm.",
  "Small check-ins build lasting bonds.",
  "Never lose touch with who matters.",
  "Gentle reminders, zero guilt.",
  "Your inner circle, always top of mind.",
  "A quick hello means more than you think.",
  "Keep friendships warm, effortlessly.",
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
          title: "Sign-Up Incomplete",
          message:
            `Your account needs: ${missing.join(", ") || "additional details"}. ` +
            "Turn these off as required fields in the Clerk dashboard, or contact support.",
          tone: "warning",
        });
        return;
      }

      showDialog({
        title: "Sign-In Not Completed",
        message: "Google sign-in did not finish. Please try again.",
        tone: "warning",
      });
    } catch (error: any) {
      console.error("Error during Google Sign-In:", error);
      // Surface Clerk's real reason so failures can be diagnosed from a screenshot.
      const clerkMessage =
        error?.errors?.[0]?.longMessage || error?.errors?.[0]?.message || error?.message;
      showDialog({
        title: "Sign-In Unavailable",
        message: clerkMessage
          ? `Could not complete Google Sign-In:\n${clerkMessage}`
          : "Could not complete Google Sign-In. Please check your connection and try again.",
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
        style={[
          styles.loginSection,
          { paddingBottom: Math.max(insets.bottom, 20) + 18 },
        ]}
      >
        <View style={styles.featurePills}>
          {[
            { icon: "people-outline" as const, label: "5 a Day" },
            { icon: "notifications-outline" as const, label: "Smart Reminders" },
            { icon: "shield-checkmark-outline" as const, label: "Private" },
          ].map((pill) => (
            <View key={pill.label} style={styles.featurePill}>
              <Ionicons name={pill.icon} size={12.5} color="rgba(226,232,240,0.9)" />
              <Text style={styles.featurePillText}>{pill.label}</Text>
            </View>
          ))}
        </View>

        <View style={styles.glassPanel}>
          <Animated.Text
            style={[
              styles.appName,
              {
                transform: [{ translateX: slideAnim }],
                opacity: fadeAnim,
              },
            ]}
          >
            {displayedText}
            <Text style={styles.cursor}>|</Text>
          </Animated.Text>

          <TouchableOpacity
            style={[styles.googleButton, signingIn && { opacity: 0.75 }]}
            onPress={handleGoogleSignIn}
            disabled={signingIn}
            activeOpacity={0.85}
          >
            {signingIn ? (
              <ActivityIndicator color="#091556" style={{ marginRight: 10 }} />
            ) : (
              <FontAwesome5
                name="google"
                size={17}
                color="#1877F3"
                style={{ marginRight: 10 }}
              />
            )}
            <Text style={styles.googleButtonText}>
              {signingIn ? "Signing in..." : "Continue with Google"}
            </Text>
          </TouchableOpacity>

          <Text style={styles.termsText}>
            By continuing, you agree to our Terms and Privacy Policy
          </Text>
        </View>
      </View>
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(9,14,38,0.28)",
  },
  loginSection: {
    flex: 1,
    width: "100%",
    paddingHorizontal: 20,
    alignItems: "center",
    justifyContent: "flex-end",
  },
  featurePills: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 8,
    marginBottom: 14,
  },
  featurePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 99,
    backgroundColor: "rgba(9,14,38,0.48)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.22)",
  },
  featurePillText: {
    color: "rgba(248,250,252,0.92)",
    fontSize: 11.5,
    fontWeight: "600",
    letterSpacing: 0.1,
  },
  glassPanel: {
    width: "100%",
    backgroundColor: "rgba(9,14,38,0.62)",
    borderRadius: 24,
    paddingHorizontal: 20,
    paddingVertical: 22,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.18)",
    alignItems: "center",
  },
  appName: {
    fontSize: 15.5,
    fontWeight: "500",
    fontFamily: "JetBrainsMono-Medium",
    color: "#F8FAFC",
    letterSpacing: 0.2,
    textAlign: "center",
    marginBottom: 20,
    minHeight: 46,
    lineHeight: 23,
  },
  cursor: {
    color: "#c090f1",
    fontWeight: "200",
  },
  googleButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#ffffff",
    paddingVertical: 15,
    paddingHorizontal: 24,
    borderRadius: 14,
    marginBottom: 14,
    width: "100%",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 14,
    elevation: 5,
  },
  googleButtonText: {
    fontSize: 15.5,
    fontWeight: "700",
    color: "#091556",
    letterSpacing: 0.2,
  },
  termsText: {
    textAlign: "center",
    fontSize: 11.5,
    color: "rgba(226,232,240,0.68)",
    maxWidth: 270,
    lineHeight: 16.5,
  },
});
