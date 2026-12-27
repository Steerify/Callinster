import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useTheme } from "../contexts/ThemeContext";

export const ThemeSwitch = () => {
  const { theme, toggleTheme, colors } = useTheme();

  return (
    <TouchableOpacity
      onPress={toggleTheme}
      style={[styles.container, { backgroundColor: colors.surfaceLight }]}
    >
      <View style={styles.iconContainer}>
        <Ionicons
          name={theme === "light" ? "sunny" : "moon"}
          size={16}
          color={theme === "light" ? "#F59E0B" : "#FDE047"}
        />
        <Text style={[styles.text, { color: colors.text }]}>
          {theme === "light" ? "Light" : "Dark"}
        </Text>
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 99,
    minWidth: 86,
  },
  iconContainer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  text: {
    fontSize: 13,
    fontWeight: "600",
  },
});

export default ThemeSwitch;
