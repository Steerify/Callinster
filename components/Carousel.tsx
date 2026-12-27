import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef, useState } from "react";
import {
  ImageBackground,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import { useTheme } from "../contexts/ThemeContext";

export type CarouselItem = {
  key: string;
  title: string;
  subtitle: string;
  badge?: string;
  action?: () => void;
  bgColor?: string;
  textColor?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  bgImage?: any;
};

interface CarouselProps {
  data: CarouselItem[];
  intervalMs?: number;
}

export default function Carousel({ data, intervalMs = 5000 }: CarouselProps) {
  const { colors } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const scrollRef = useRef<ScrollView>(null);
  const [current, setCurrent] = useState(0);
  const [cardWidth, setCardWidth] = useState(Math.max(0, windowWidth - 32));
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
      style={cStyles.wrapper}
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
          const newIndex = Math.round(
            e.nativeEvent.contentOffset.x / cardWidth
          );
          if (newIndex >= 0 && newIndex < data.length) {
            setCurrent(newIndex);
          }
        }}
        // flexGrow: 0 — with the New Architecture a horizontal ScrollView otherwise grows to
        // fill the screen height, stretching every banner card.
        style={{ width: cardWidth, flexGrow: 0 }}
      >
        {data.map((item) => {
          const hasImage = Boolean(item.bgImage);
          const titleColor = hasImage ? "#FFFFFF" : item.textColor || "#FFFFFF";
          const subtitleColor = hasImage
            ? "rgba(255,255,255,0.88)"
            : item.textColor
              ? `${item.textColor}CC`
              : "rgba(255,255,255,0.85)";
          const iconColor = hasImage ? "#FFFFFF" : item.textColor || "#FFFFFF";

          const innerContent = (
            <View style={cStyles.cardInner}>
              {item.icon && (
                <View
                  style={[
                    cStyles.iconBox,
                    {
                      backgroundColor: hasImage
                        ? "rgba(255,255,255,0.16)"
                        : `${iconColor}18`,
                      borderColor: hasImage
                        ? "rgba(255,255,255,0.28)"
                        : `${iconColor}30`,
                    },
                  ]}
                >
                  <Ionicons name={item.icon} size={22} color={iconColor} />
                </View>
              )}
              <View style={{ flex: 1 }}>
                {item.badge ? (
                  <View
                    style={[
                      cStyles.badge,
                      {
                        backgroundColor: hasImage
                          ? "rgba(255,255,255,0.18)"
                          : `${iconColor}18`,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        cStyles.badgeText,
                        { color: hasImage ? "#FFFFFF" : iconColor },
                      ]}
                    >
                      {item.badge}
                    </Text>
                  </View>
                ) : null}
                <Text
                  style={[cStyles.title, { color: titleColor }]}
                  numberOfLines={1}
                >
                  {item.title}
                </Text>
                <Text
                  style={[cStyles.subtitle, { color: subtitleColor }]}
                  numberOfLines={2}
                >
                  {item.subtitle}
                </Text>
              </View>
              {item.action ? (
                <View
                  style={[
                    cStyles.actionBtn,
                    {
                      backgroundColor: hasImage
                        ? "rgba(255,255,255,0.22)"
                        : `${iconColor}1A`,
                    },
                  ]}
                >
                  <Ionicons
                    name="arrow-forward"
                    size={16}
                    color={iconColor}
                  />
                </View>
              ) : null}
            </View>
          );

          const Wrapper = item.action ? TouchableOpacity : View;

          if (hasImage) {
            return (
              <Wrapper
                key={item.key}
                activeOpacity={0.9}
                onPress={item.action}
                style={[cStyles.cardShadow, { width: cardWidth }]}
              >
                <ImageBackground
                  source={item.bgImage}
                  style={[cStyles.card, { width: cardWidth }]}
                  imageStyle={{ borderRadius: 20 }}
                  resizeMode="cover"
                >
                  <View style={cStyles.bgOverlay} />
                  {innerContent}
                </ImageBackground>
              </Wrapper>
            );
          }

          return (
            <Wrapper
              key={item.key}
              activeOpacity={0.9}
              onPress={item.action}
              style={[
                cStyles.card,
                cStyles.cardShadow,
                {
                  backgroundColor: item.bgColor || colors.primary,
                  width: cardWidth,
                },
              ]}
            >
              {innerContent}
            </Wrapper>
          );
        })}
      </ScrollView>

      {data.length > 1 && (
        <View style={cStyles.dots}>
          {data.map((_, i) => (
            <TouchableOpacity
              key={i}
              onPress={() => {
                scrollRef.current?.scrollTo({
                  x: i * cardWidth,
                  animated: true,
                });
                setCurrent(i);
              }}
            >
              <View
                style={[
                  cStyles.dot,
                  {
                    backgroundColor:
                      i === current ? colors.primary : colors.border,
                    width: i === current ? 20 : 6,
                  },
                ]}
              />
            </TouchableOpacity>
          ))}
        </View>
      )}
    </View>
  );
}

const cStyles = StyleSheet.create({
  wrapper: { marginHorizontal: 16, marginTop: 10, marginBottom: 12, },
  cardShadow: {
    borderRadius: 20,
    shadowColor: "#091556",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 12,
    elevation: 4,
  },
  card: {
    borderRadius: 20,
    overflow: "hidden",
    minHeight: 106,
    justifyContent: "center",
  },
  cardInner: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 15,
    gap: 12,
  },
  bgOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(8,14,40,0.42)",
    borderRadius: 20,
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    alignSelf: "flex-start",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 99,
    marginBottom: 4,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  title: { fontSize: 15, fontWeight: "700", marginBottom: 3 },
  subtitle: { fontSize: 12.5, lineHeight: 17.5 },
  actionBtn: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
  },
  dots: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    marginTop: 8,
    gap: 5,
  },
  dot: { height: 6, borderRadius: 3 },
});
