import { Ionicons } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import { Platform, StyleSheet, View } from "react-native";
import { COLORS } from "../../constants/theme";
import { useTheme } from "../../contexts/ThemeContext";

// Use expo-router's <Tabs> so the screens are real routes (/(tabs), /(tabs)/profile, …)
// instead of a detached navigator that expo-router doesn't know about.
export default function TabLayout() {
  const { colors } = useTheme();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarShowLabel: true,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.subtext,
        tabBarLabelStyle: {
          fontSize: 10.5,
          fontWeight: "600",
          marginBottom: Platform.OS === "android" ? 4 : 0,
        },
        tabBarStyle: {
          height: Platform.OS === "android" ? 64 : 80,
          backgroundColor: colors.tabBar,
          borderTopWidth: 1,
          borderTopColor: colors.tabBarBorder,
          paddingBottom: Platform.OS === "android" ? 8 : 24,
          paddingTop: 6,
          elevation: 12,
          shadowColor: "#091556",
          shadowOffset: { width: 0, height: -2 },
          shadowOpacity: 0.1,
          shadowRadius: 10,
        },
        tabBarIconStyle: {
          marginTop: 2,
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
