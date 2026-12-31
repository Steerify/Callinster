import { Ionicons } from "@expo/vector-icons";
import React, { useRef, useState } from "react";
import {
  Animated,
  FlatList,
  ImageBackground,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import { COLORS } from "../constants/theme";
import { useTheme } from "../contexts/ThemeContext";

interface CallinsterCarouselProps {
  visible: boolean;
  onClose: () => void;
}

const SLIDES = [
  {
    id: "1",
    title: "Welcome to Callinster",
    description:
      "Your intelligent contact curation system that helps you nurture valuable connections effortlessly without endless scrolling.",
    icon: "sparkles" as const,
    banner: require("../assets/images/banners/banner-hero.png"),
  },
  {
    id: "2",
    title: "Smart Non-Repeating Rotation",
    description:
      "Callinster rotates through your circle so contacts are not repeated until everyone has had a turn. Save your closest people to Favorites and VIPs for free.",
    icon: "sync-circle" as const,
    banner: require("../assets/images/banners/banner-motivation.png"),
  },
  {
    id: "3",
    title: "Mood & Holiday Aware",
    description:
      "Nudges adapt to your mood and special occasions like Christmas so you reach out to family and friends at the moments that matter.",
    icon: "heart-circle" as const,
    banner: require("../assets/images/banners/banner-seasonal.png"),
  },
  {
    id: "4",
    title: "Track Every Connection",
    description:
      "Connect via Phone, WhatsApp, WhatsApp Business, Telegram, and social apps, schedule reminders, and see attended vs missed nudges.",
    icon: "trophy" as const,
    banner: require("../assets/images/banners/banner-elite.png"),
  },
];

const CallinsterCarousel: React.FC<CallinsterCarouselProps> = ({
  visible,
  onClose,
}) => {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const scrollX = useRef(new Animated.Value(0)).current;
  const [currentIndex, setCurrentIndex] = useState(0);
  const carouselRef = useRef<FlatList>(null);

  const renderItem = ({ item }: { item: (typeof SLIDES)[number] }) => (
    <View
      style={[
        styles.slide,
        {
          width: Math.max(0, width - 40),
          backgroundColor: colors.surface,
          borderColor: colors.border,
        },
      ]}
    >
      <ImageBackground
        source={item.banner}
        style={styles.bannerBox}
        imageStyle={{ borderRadius: 18 }}
        resizeMode="cover"
      >
        <View style={styles.bannerOverlay} />
        <View style={styles.bannerIconWrap}>
          <Ionicons name={item.icon} size={42} color="#FFFFFF" />
        </View>
      </ImageBackground>
      <Text style={[styles.title, { color: colors.text }]}>{item.title}</Text>
      <Text style={[styles.description, { color: colors.textSecondary }]}>
        {item.description}
      </Text>
    </View>
  );

  const scrollTo = (index: number) => {
    if (carouselRef.current && index >= 0 && index < SLIDES.length) {
      carouselRef.current.scrollToIndex({ index, animated: true });
      setCurrentIndex(index);
    }
  };

  return (
    <Modal
      animationType="slide"
      transparent={false}
      visible={visible}
      onRequestClose={onClose}
    >
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
          <Text style={[styles.headerTitle, { color: colors.text }]}>
            About Callinster
          </Text>
          <TouchableOpacity onPress={onClose} style={styles.headerClose}>
            <Ionicons name="close" size={22} color={colors.subtext} />
          </TouchableOpacity>
          <View style={styles.headerDivider} />
        </View>

        <FlatList
          ref={carouselRef}
          data={SLIDES}
          renderItem={renderItem}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          getItemLayout={(_, index) => ({
            length: width,
            offset: width * index,
            index,
          })}
          onScroll={Animated.event(
            [{ nativeEvent: { contentOffset: { x: scrollX } } }],
            { useNativeDriver: false }
          )}
          onMomentumScrollEnd={(e) => {
            const index = Math.round(e.nativeEvent.contentOffset.x / Math.max(width, 1));
            setCurrentIndex(index);
          }}
          keyExtractor={(item) => item.id}
        />

        <View style={styles.dotsContainer}>
          {SLIDES.map((_, index) => (
            <View
              key={index}
              style={[
                styles.dot,
                {
                  width: index === currentIndex ? 22 : 8,
                  backgroundColor:
                    index === currentIndex ? colors.primary : colors.border,
                },
              ]}
            />
          ))}
        </View>

        <View style={styles.footer}>
          <TouchableOpacity
            style={[styles.navButton, { backgroundColor: colors.surfaceLight }]}
            onPress={() => scrollTo(currentIndex - 1)}
            disabled={currentIndex === 0}
          >
            <Ionicons
              name="chevron-back"
              size={22}
              color={currentIndex === 0 ? colors.placeholder : colors.primary}
            />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.ctaButton, { backgroundColor: colors.primary }]}
            onPress={() => {
              if (currentIndex === SLIDES.length - 1) onClose();
              else scrollTo(currentIndex + 1);
            }}
          >
            <Text style={[styles.ctaText, { color: colors.buttonText }]}>
              {currentIndex === SLIDES.length - 1 ? "Get Started" : "Next"}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.navButton, { backgroundColor: colors.surfaceLight }]}
            onPress={() => scrollTo(currentIndex + 1)}
            disabled={currentIndex === SLIDES.length - 1}
          >
            <Ionicons
              name="chevron-forward"
              size={22}
              color={
                currentIndex === SLIDES.length - 1
                  ? colors.placeholder
                  : colors.primary
              }
            />
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, paddingBottom: 28 },
  header: {
    paddingTop: 52,
    paddingBottom: 16,
    paddingHorizontal: 20,
    borderBottomWidth: 1,
  },
  headerTitle: { fontSize: 20, fontWeight: "800", textAlign: "center" },
  headerClose: { position: "absolute", right: 18, top: 50, padding: 4 },
  headerDivider: {
    height: 3,
    width: 40,
    backgroundColor: COLORS.secondary,
    alignSelf: "center",
    marginTop: 8,
    borderRadius: 2,
  },
  slide: {
    marginHorizontal: 20,
    marginVertical: 20,
    padding: 22,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  bannerBox: {
    width: "100%",
    height: 170,
    borderRadius: 18,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 24,
  },
  bannerOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(9,14,38,0.34)",
  },
  bannerIconWrap: {
    width: 78,
    height: 78,
    borderRadius: 24,
    backgroundColor: "rgba(255,255,255,0.18)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontSize: 22,
    fontWeight: "800",
    marginBottom: 12,
    textAlign: "center",
  },
  description: {
    fontSize: 15,
    textAlign: "center",
    lineHeight: 23,
    paddingHorizontal: 8,
  },
  dotsContainer: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 20,
    gap: 6,
  },
  dot: { height: 8, borderRadius: 4 },
  footer: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
  },
  navButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: "center",
    alignItems: "center",
  },
  ctaButton: {
    flex: 1,
    marginHorizontal: 16,
    paddingVertical: 15,
    borderRadius: 16,
    justifyContent: "center",
    alignItems: "center",
  },
  ctaText: { fontSize: 16, fontWeight: "700" },
});

export default CallinsterCarousel;
