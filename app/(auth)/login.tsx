import { useSSO } from "@clerk/clerk-expo";
import { FontAwesome5 } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Dimensions,
  ImageBackground,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

// Required by Clerk's useSSO so the OAuth browser session can hand control back to the app.
WebBrowser.maybeCompleteAuthSession();

const backgroundImage = require("../../assets/images/CallinsterBg.png");
const { height } = Dimensions.get("window");

const phrases = [
  "Think Smart, Grow Your Horizon.",
  "Forge Connections, Fuel Success.",
  "Unlock Your Contacts, Own Your Network.",
  "Engage Boldly, Prosper Wildly.",
  "Rise Higher, Network Stronger.",
  "Your Circle, Your Fortune.",
  "Genuine Links, Real Growth.",
  "Connect Deep, Expand Wide.",
  "One Tap, Infinite Paths.",
  "Contacts That Truly Matter.",
  "From Hello to Hero.",
  "Network Today, Win Tomorrow.",
];

export default function Login() {
  const { startSSOFlow } = useSSO();
  const router = useRouter();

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
        Alert.alert(
          "Sign-Up Incomplete",
          `Your account needs: ${missing.join(", ") || "additional details"}. ` +
            "Turn these off as required fields in the Clerk dashboard, or contact support."
        );
        return;
      }

      Alert.alert("Sign-In Not Completed", "Google sign-in did not finish. Please try again.");
    } catch (error: any) {
      console.error("Error during Google Sign-In:", error);
      // Surface Clerk's real reason so failures can be diagnosed from a screenshot.
      const clerkMessage =
        error?.errors?.[0]?.longMessage || error?.errors?.[0]?.message || error?.message;
      Alert.alert(
        "Sign-In Unavailable",
        clerkMessage
          ? `Could not complete Google Sign-In:\n${clerkMessage}`
          : "Could not complete Google Sign-In. Please check your connection and try again."
      );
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

      <View style={styles.loginContainer}>
        <View style={styles.brandSection} />

        <View style={styles.loginSection}>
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
                size={19}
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
    backgroundColor: "rgba(9,18,62,0.42)",
  },
  loginContainer: { flex: 1 },
  brandSection: { marginTop: height * 0.12 },
  appName: {
    fontSize: 17,
    fontWeight: "600",
    fontFamily: "JetBrainsMono-Medium",
    color: "#ffffff",
    letterSpacing: 0.4,
    textAlign: "center",
    marginBottom: 8,
    paddingHorizontal: 20,
    lineHeight: 26,
    textShadowColor: "rgba(124,58,237,0.65)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 8,
  },
  cursor: {
    color: "#c090f1",
    fontWeight: "200",
  },
  loginSection: {
    flex: 1,
    width: "100%",
    paddingHorizontal: 24,
    paddingBottom: 68,
    alignItems: "center",
    justifyContent: "flex-end",
  },
  googleButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#ffffff",
    paddingVertical: 16,
    paddingHorizontal: 28,
    borderRadius: 18,
    marginBottom: 18,
    marginTop: 36,
    width: "100%",
    maxWidth: 320,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.2,
    shadowRadius: 16,
    elevation: 6,
  },
  googleButtonText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#091556",
    letterSpacing: 0.3,
  },
  termsText: {
    textAlign: "center",
    fontSize: 12,
    color: "rgba(255,255,255,0.7)",
    maxWidth: 280,
    lineHeight: 18,
  },
});
