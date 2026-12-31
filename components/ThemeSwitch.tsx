import React from "react";
import { useTheme } from "../contexts/ThemeContext";
import { IconButton } from "./ui";

export const ThemeSwitch = ({ color }: { color?: string }) => {
  const { isDark, toggleTheme } = useTheme();
  return (
    <IconButton
      icon={isDark ? "sunny-outline" : "moon-outline"}
      color={color}
      onPress={toggleTheme}
      accessibilityLabel={isDark ? "Switch to light mode" : "Switch to dark mode"}
    />
  );
};

export default ThemeSwitch;
