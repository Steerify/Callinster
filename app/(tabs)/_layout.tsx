import { Ionicons } from "@expo/vector-icons";
import { BottomTabBar } from "@react-navigation/bottom-tabs";
import { Tabs } from "expo-router";
import { Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AdMobBanner } from "../../components/AdMob";
import { HAIRLINE, SPACE } from "../../constants/theme";
import { useTheme } from "../../contexts/ThemeContext";

const TABS: {
  name: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon: keyof typeof Ionicons.glyphMap;
}[] = [
  { name: "index", label: "Home", icon: "home-outline", activeIcon: "home" },
  { name: "notifications", label: "Favorites", icon: "heart-outline", activeIcon: "heart" },
  { name: "profile", label: "Profile", icon: "person-outline", activeIcon: "person" },
];

// Use expo-router's <Tabs> so the screens are real routes (/(tabs), /(tabs)/profile, …)
// instead of a detached navigator that expo-router doesn't know about.
export default function TabLayout() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, Platform.OS === "android" ? SPACE.sm : SPACE.lg);

  return (
    <Tabs
      tabBar={(props) => (
        <View style={{ backgroundColor: colors.surface }}>
          <AdMobBanner />
          <BottomTabBar {...props} />
        </View>
      )}
      screenOptions={{
        headerShown: false,
        tabBarShowLabel: true,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarLabelStyle: { fontSize: 11, fontWeight: "500" },
        tabBarStyle: {
          height: 54 + bottomInset,
          backgroundColor: colors.surface,
          borderTopWidth: HAIRLINE,
          borderTopColor: colors.divider,
          paddingBottom: bottomInset,
          paddingTop: SPACE.xs,
          elevation: 0,
          shadowOpacity: 0,
        },
      }}
    >
      {TABS.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            tabBarLabel: tab.label,
            tabBarIcon: ({ color, focused }) => (
              <Ionicons name={focused ? tab.activeIcon : tab.icon} size={22} color={color} />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
