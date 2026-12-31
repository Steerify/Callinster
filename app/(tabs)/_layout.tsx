import { Ionicons } from "@expo/vector-icons";
import { BottomTabBar } from "@react-navigation/bottom-tabs";
import { Tabs } from "expo-router";
import { Platform, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AdMobBanner } from "../../components/AdMob";
import { COLORS } from "../../constants/theme";
import { useTheme } from "../../contexts/ThemeContext";

// Use expo-router's <Tabs> so the screens are real routes (/(tabs), /(tabs)/profile, …)
// instead of a detached navigator that expo-router doesn't know about.
export default function TabLayout() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, Platform.OS === "android" ? 8 : 18);

  return (
    <Tabs
      tabBar={(props) => (
        <View style={{ backgroundColor: colors.background }}>
          <AdMobBanner />
          <BottomTabBar {...props} />
        </View>
      )}
      screenOptions={{
        headerShown: false,
        tabBarShowLabel: true,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.subtext,
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: "600",
          letterSpacing: 0.1,
          marginBottom: 2,
        },
        tabBarStyle: {
          height: 58 + bottomInset,
          backgroundColor: colors.tabBar,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: colors.tabBarBorder,
          paddingBottom: bottomInset,
          paddingTop: 6,
          elevation: 8,
          shadowColor: "#091556",
          shadowOffset: { width: 0, height: -2 },
          shadowOpacity: 0.06,
          shadowRadius: 8,
        },
        tabBarIconStyle: {
          marginTop: 1,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          tabBarLabel: "Home",
          tabBarIcon: ({ color, focused }) => (
            <View
              style={[
                styles.iconWrap,
                focused && { backgroundColor: colors.tintPrimary },
              ]}
            >
              <Ionicons
                name={focused ? "home" : "home-outline"}
                size={21}
                color={color}
              />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="notifications"
        options={{
          tabBarLabel: "Favorites",
          tabBarIcon: ({ focused }) => (
            <View
              style={[styles.iconWrap, focused && styles.iconWrapHeart]}
            >
              <Ionicons
                name={focused ? "heart" : "heart-outline"}
                size={21}
                color={focused ? COLORS.heart : colors.subtext}
              />
            </View>
          ),
          tabBarActiveTintColor: COLORS.heart,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          tabBarLabel: "Profile",
          tabBarIcon: ({ color, focused }) => (
            <View
              style={[
                styles.iconWrap,
                focused && { backgroundColor: colors.tintPrimary },
              ]}
            >
              <Ionicons
                name={focused ? "person" : "person-outline"}
                size={21}
                color={color}
              />
            </View>
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  iconWrap: {
    width: 38,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
  },
  iconWrapHeart: {
    backgroundColor: "rgba(255,94,126,0.14)",
  },
});
