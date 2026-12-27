import React, { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";

type LoaderProps = {
  size?: "small" | "large" | number;
  colors?: string[];
  intervalSpeed?: number;
  style?: object;
};

export default function Loader({
  size = 60,
  colors = ["#5B76FF", "#7C3AED", "#00C89E"],
  intervalSpeed = 900,
  style = {},
}: LoaderProps) {
  const [colorIndex, setColorIndex] = useState(0);

  useEffect(() => {
    if (colors.length <= 1) return;
    const timer = setInterval(() => {
      setColorIndex((prev) => (prev + 1) % colors.length);
    }, intervalSpeed);
    return () => clearInterval(timer);
  }, [colors.length, intervalSpeed]);

  return (
    <View style={[{ justifyContent: "center", alignItems: "center" }, style]}>
      <ActivityIndicator size={size} color={colors[colorIndex] || "#5B76FF"} />
    </View>
  );
}
