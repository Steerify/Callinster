import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { ON_ART, SPACE, TYPE } from "../constants/theme";
import { useTheme } from "../contexts/ThemeContext";
import { Artwork } from "./ui";

export type CarouselItem = {
  key: string;
  title: string;
  subtitle: string;
  /** Artwork behind the text. */
  bgImage: number;
  badge?: string;
  action?: () => void;
};

interface CarouselProps {
  data: CarouselItem[];
  intervalMs?: number;
}

export default function Carousel({ data, intervalMs = 7000 }: CarouselProps) {
  const { colors } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const scrollRef = useRef<ScrollView>(null);
  const [current, setCurrent] = useState(0);
  const [cardWidth, setCardWidth] = useState(Math.max(0, windowWidth - SPACE.lg * 2));
  const currentRef = useRef(0);

  useEffect(() => {
    currentRef.current = current;
  }, [current]);

  useEffect(() => {
    if (data.length <= 1) return;
    const interval = setInterval(() => {
      const next = (currentRef.current + 1) % data.length;
      scrollRef.current?.scrollTo({ x: next * cardWidth, animated: true });
      setCurrent(next);
    }, intervalMs);
    return () => clearInterval(interval);
  }, [cardWidth, data.length, intervalMs]);

  if (data.length === 0) return null;

  return (
    <View
      style={styles.wrapper}
      onLayout={(event) => {
        const measuredWidth = event.nativeEvent.layout.width;
        if (measuredWidth > 0 && measuredWidth !== cardWidth) {
          setCardWidth(measuredWidth);
        }
      }}
    >
      <ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onMomentumScrollEnd={(e) => {
          const newIndex = Math.round(e.nativeEvent.contentOffset.x / cardWidth);
          if (newIndex >= 0 && newIndex < data.length) {
            setCurrent(newIndex);
          }
        }}
        // flexGrow: 0 — with the New Architecture a horizontal ScrollView otherwise grows to
        // fill the screen height, stretching every banner card.
        style={{ width: cardWidth, flexGrow: 0 }}
      >
        {data.map((item) => (
          <Pressable
            key={item.key}
            disabled={!item.action}
            onPress={item.action}
            accessibilityRole={item.action ? "button" : "text"}
            style={{ width: cardWidth }}
          >
            <Artwork source={item.bgImage} style={styles.card}>
              <View style={styles.text}>
                {item.badge ? (
                  <Text style={[TYPE.label, { color: ON_ART.textSecondary }]} numberOfLines={1}>
                    {item.badge}
                  </Text>
                ) : null}
                <Text style={[TYPE.title, { color: ON_ART.text }]} numberOfLines={2}>
                  {item.title}
                </Text>
                <Text style={[TYPE.footnote, { color: ON_ART.textSecondary }]} numberOfLines={2}>
                  {item.subtitle}
                </Text>
              </View>
              {item.action ? (
                <Ionicons name="chevron-forward" size={18} color={ON_ART.textSecondary} />
              ) : null}
            </Artwork>
          </Pressable>
        ))}
      </ScrollView>

      {data.length > 1 ? (
        <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no">
          {data.map((item, i) => (
            <View
              key={item.key}
              style={[
                styles.dot,
                { backgroundColor: i === current ? colors.textSecondary : colors.divider },
              ]}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { marginBottom: SPACE.xl },
  card: {
    height: 136,
    flexDirection: "row",
    alignItems: "flex-end",
    gap: SPACE.md,
    padding: SPACE.lg,
  },
  text: { flex: 1, gap: SPACE.xs },
  dots: {
    flexDirection: "row",
    justifyContent: "center",
    marginTop: SPACE.sm,
    gap: 6,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
});
