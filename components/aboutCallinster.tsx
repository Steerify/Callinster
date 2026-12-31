import React, { useRef, useState } from "react";
import {
  FlatList,
  Modal,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ARTWORK, SPACE, TYPE } from "../constants/theme";
import { useTheme } from "../contexts/ThemeContext";
import { Artwork, Button, Header, IconButton } from "./ui";

interface CallinsterCarouselProps {
  visible: boolean;
  onClose: () => void;
}

const SLIDES = [
  {
    id: "1",
    title: "Five people a day",
    description: "Callinster picks five of your contacts each day, so you don't have to decide who to call.",
    banner: ARTWORK.hero,
  },
  {
    id: "2",
    title: "Everyone gets a turn",
    description: "Nobody comes up again until the rest of your contacts have. Keep your closest people in Favorites and VIPs.",
    banner: ARTWORK.motivation,
  },
  {
    id: "3",
    title: "Reminders that fit the day",
    description: "Set your mood and Callinster adjusts its reminders. It also knows Christmas, Mother's Day and other occasions.",
    banner: ARTWORK.seasonal,
  },
  {
    id: "4",
    title: "Call or message from one place",
    description: "Use Phone, WhatsApp, Telegram and other apps, schedule calls, and see which reminders you missed.",
    banner: ARTWORK.pro,
  },
];

const CallinsterCarousel: React.FC<CallinsterCarouselProps> = ({ visible, onClose }) => {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [currentIndex, setCurrentIndex] = useState(0);
  const carouselRef = useRef<FlatList>(null);
  const isLast = currentIndex === SLIDES.length - 1;

  const scrollTo = (index: number) => {
    if (index < 0 || index >= SLIDES.length) return;
    carouselRef.current?.scrollToIndex({ index, animated: true });
    setCurrentIndex(index);
  };

  return (
    <Modal
      animationType="slide"
      transparent={false}
      visible={visible}
      onShow={() => setCurrentIndex(0)}
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.container,
          {
            backgroundColor: colors.background,
            paddingTop: insets.top,
            paddingBottom: Math.max(insets.bottom, SPACE.lg),
          },
        ]}
      >
        <Header
          title="About Callinster"
          trailing={<IconButton icon="close" onPress={onClose} accessibilityLabel="Close" />}
        />

        <FlatList
          ref={carouselRef}
          data={SLIDES}
          keyExtractor={(item) => item.id}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
          onMomentumScrollEnd={(e) => {
            setCurrentIndex(Math.round(e.nativeEvent.contentOffset.x / Math.max(width, 1)));
          }}
          renderItem={({ item }) => (
            <View style={[styles.slide, { width }]}>
              <Artwork source={item.banner} style={styles.artwork} />
              <Text style={[TYPE.display, { color: colors.text }]}>{item.title}</Text>
              <Text style={[TYPE.body, { color: colors.textSecondary }]}>{item.description}</Text>
            </View>
          )}
        />

        <View style={styles.dots}>
          {SLIDES.map((slide, index) => (
            <View
              key={slide.id}
              style={[
                styles.dot,
                { backgroundColor: index === currentIndex ? colors.textSecondary : colors.divider },
              ]}
            />
          ))}
        </View>

        <View style={styles.footer}>
          <Button
            label={isLast ? "Done" : "Next"}
            onPress={() => (isLast ? onClose() : scrollTo(currentIndex + 1))}
          />
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  slide: { paddingHorizontal: SPACE.lg, paddingTop: SPACE.sm, gap: SPACE.md },
  artwork: { height: 220, marginBottom: SPACE.md },
  dots: { flexDirection: "row", justifyContent: "center", gap: 6, marginVertical: SPACE.xl },
  dot: { width: 6, height: 6, borderRadius: 3 },
  footer: { paddingHorizontal: SPACE.lg },
});

export default CallinsterCarousel;
