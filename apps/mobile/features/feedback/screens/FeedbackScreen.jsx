import { logger } from "../../../lib/logger";
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  Text,
  StyleSheet,
  ScrollView,
  View,
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  Keyboard,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { useFocusEffect } from "@react-navigation/native";

import FeedbackHero from "../components/FeedbackHero";
import FeedbackTypeCards from "../components/FeedbackTypeCards";
import FeedbackTextInputCard from "../components/FeedbackTextInputCard";
import FeedbackImportanceSlider from "../components/FeedbackImportanceSlider";
import FeedbackImageUploadCard from "../components/FeedbackImageUploadCard";
import FeedbackInfoCards from "../components/FeedbackInfoCards";
import FeedbackSendButton from "../components/FeedbackSendButton";
import FeedbackSentModal from "../components/FeedbackSentModal";
import ImageLightboxModal from "../../../components/ImageLightboxModal";
import { useFeedbackForm } from "../hooks/useFeedbackForm";
import { COLORS } from "../../../constants/colors";
import { preloadFeedbackImageAssets } from "../../../constants/toolAssets";
import { s, sv, sf } from "../../../constants/layout";
import { useOnboarding } from "../../onboarding/context/OnboardingContext";

const GROW_LOGO_HEADER = require("../../../assets/images/grow_banner_lossless.webp");
const FEEDBACK_TOUR_SCROLL_Y = sv(255);
const FEEDBACK_TOUR_CONTENT_OFFSET = { x: 0, y: FEEDBACK_TOUR_SCROLL_Y };
// Space between the bottom of the text field and the top of the keyboard.
const KEYBOARD_GAP = sv(16);

export default function FeedbackScreen({ showBackButton = false }) {
  const [feedbackAssetsReady, setFeedbackAssetsReady] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(null);
  const scrollRef = useRef(null);
  const scrollYRef = useRef(0);
  const inputCardRef = useRef(null);
  const inputFocusedRef = useRef(false);
  const insets = useSafeAreaInsets();
  const bottomContentPadding = sv(72) + Math.max(insets.bottom, 0);
  const footerSafeStyle =
    Platform.OS === "android"
      ? {
          marginTop: -sv(24),
          marginBottom: sv(24) + Math.max(insets.bottom, 0),
        }
      : { marginBottom: sv(14) + Math.max(insets.bottom, 0) };
  const { isTourActive, currentStep } = useOnboarding();
  const isFeedbackTutorialStep = isTourActive && currentStep?.id === "feedback";
  const shouldHideAndroidTutorialReset =
    Platform.OS === "android" && isTourActive && !isFeedbackTutorialStep;

  useEffect(() => {
    let mounted = true;

    preloadFeedbackImageAssets()
      .catch((err) => {
        logger.warn("Feedback image preloading failed", err);
      })
      .finally(() => {
        if (mounted) {
          setFeedbackAssetsReady(true);
        }
      });

    return () => {
      mounted = false;
    };
  }, []);

  useLayoutEffect(() => {
    if (!feedbackAssetsReady) return;

    // Android zeigt den Scroll-Reset beim Tutorial-Wechsel 8 -> 9 sichtbar als
    // kurzes Hochspringen. Deshalb setzen wir nur dort während des versteckten
    // Moments zurück. iOS bleibt unverändert.
    if (isTourActive) {
      if (isFeedbackTutorialStep) {
        scrollRef.current?.scrollTo({
          y: FEEDBACK_TOUR_SCROLL_Y,
          animated: false,
        });
      } else if (Platform.OS === "android") {
        scrollRef.current?.scrollTo({ y: 0, animated: false });
      }

      return;
    }

    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [feedbackAssetsReady, isFeedbackTutorialStep, isTourActive]);

  useFocusEffect(
    useCallback(() => {
      if (!feedbackAssetsReady || isTourActive) return undefined;

      const frame = requestAnimationFrame(() => {
        scrollRef.current?.scrollTo({ y: 0, animated: false });
      });

      return () => cancelAnimationFrame(frame);
    }, [feedbackAssetsReady, isTourActive]),
  );

  // Scrolls the form so the whole text field sits above the keyboard instead of under it.
  const keepInputAboveKeyboard = useCallback((keyboardTop) => {
    if (!inputFocusedRef.current || !Number.isFinite(keyboardTop)) return;
    inputCardRef.current?.measureInWindow((x, y, width, height) => {
      const overlap = y + height + KEYBOARD_GAP - keyboardTop;
      if (overlap > 0) {
        scrollRef.current?.scrollTo({ y: scrollYRef.current + overlap, animated: true });
      }
    });
  }, []);

  useEffect(() => {
    const subscription = Keyboard.addListener("keyboardDidShow", (event) => {
      keepInputAboveKeyboard(event?.endCoordinates?.screenY);
    });
    return () => subscription.remove();
  }, [keepInputAboveKeyboard]);

  const handleInputFocus = useCallback(() => {
    inputFocusedRef.current = true;
    // Keyboard already open (e.g. switching fields): keyboardDidShow will not fire again.
    const metrics = Keyboard.isVisible?.() ? Keyboard.metrics?.() : null;
    if (metrics) keepInputAboveKeyboard(metrics.screenY);
  }, [keepInputAboveKeyboard]);

  const handleInputBlur = useCallback(() => {
    inputFocusedRef.current = false;
  }, []);

  const {
    selectedType,
    setSelectedType,
    selectedImportance,
    setSelectedImportance,
    text,
    setText,
    selectedImages,
    sending,
    sendError,
    sentInfo,
    dismissSentInfo,
    handlePickImage,
    handleRemoveImage,
    handleSend,
    clearStatus,
  } = useFeedbackForm();

  if (!feedbackAssetsReady) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingWrap}>
          <ActivityIndicator color={COLORS.gold} />
          <Text style={styles.loadingText}>Feedback wird geladen...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.scrollArea}>
      <ScrollView
        ref={scrollRef}
        style={
          shouldHideAndroidTutorialReset
            ? styles.hiddenTutorialContent
            : undefined
        }
        contentOffset={
          isFeedbackTutorialStep ? FEEDBACK_TOUR_CONTENT_OFFSET : undefined
        }
        contentContainerStyle={[
          styles.content,
          { paddingBottom: bottomContentPadding },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
        automaticallyAdjustKeyboardInsets
        onScroll={(event) => {
          scrollYRef.current = event.nativeEvent.contentOffset.y;
        }}
        scrollEventThrottle={16}
      >
        {/* A tap anywhere outside the text field closes the keyboard. */}
        <Pressable onPress={Keyboard.dismiss} accessible={false} style={styles.dismissArea}>
        <View style={styles.headerRow}>
          <Image
            source={GROW_LOGO_HEADER}
            style={styles.logoImage}
            resizeMode="contain"
          />
        </View>

        <FeedbackHero />

        <Text style={styles.sectionTitle}>WAS MÖCHTEST DU FEEDBACK GEBEN?</Text>

        <FeedbackTypeCards
          selectedType={selectedType}
          onSelect={(type) => {
            Keyboard.dismiss();
            setSelectedType(type);
            clearStatus();
          }}
        />

        <Text style={styles.sectionTitle}>WIE KÖNNEN WIR GROW VERBESSERN?</Text>

        <View ref={inputCardRef} collapsable={false}>
          <FeedbackTextInputCard
            value={text}
            onChangeText={(value) => {
              setText(value);
              clearStatus();
            }}
            onFocus={handleInputFocus}
            onBlur={handleInputBlur}
          />
        </View>

        <Text style={styles.sectionTitle}>WIE WICHTIG IST DIR DAS?</Text>
        <Text style={styles.smallDescription}>
          Deine Einschätzung hilft uns zu priorisieren.
        </Text>

        <FeedbackImportanceSlider
          selectedImportance={selectedImportance}
          onSelect={(value) => {
            Keyboard.dismiss();
            setSelectedImportance(value);
            clearStatus();
          }}
        />

        <Text style={styles.sectionTitle}>
          SCREENSHOT HINZUFÜGEN (OPTIONAL)
        </Text>
        <Text style={styles.smallDescription}>
          Ein Bild sagt mehr als 1.000 Worte.
        </Text>

        <FeedbackImageUploadCard
          selectedImages={selectedImages}
          onPickImage={() => { Keyboard.dismiss(); handlePickImage(); }}
          onRemoveImage={handleRemoveImage}
          onOpenImage={setLightboxIndex}
        />

        <FeedbackInfoCards />

        <FeedbackSendButton sending={sending} onPress={() => { Keyboard.dismiss(); handleSend(); }} />

        {sendError && <Text style={styles.errorText}>{sendError}</Text>}

        <Text style={[styles.footerText, footerSafeStyle]}>
          Danke, dass du Grow besser machst. 🙏
        </Text>
        </Pressable>
      </ScrollView>
      {/* Outside the scroll view so it stays in place while the form scrolls. */}
      {showBackButton ? (
        <Pressable
          onPress={() =>
            router.canGoBack() ? router.back() : router.replace("/profile")
          }
          style={({ pressed }) => [
            styles.backButton,
            pressed && styles.backButtonPressed,
          ]}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Zurück"
        >
          <Ionicons name="chevron-back" size={s(26)} color={COLORS.softGold} />
        </Pressable>
      ) : null}
      </View>
      <ImageLightboxModal
        visible={lightboxIndex !== null}
        imageUrls={selectedImages.map((image) => image.uri)}
        initialIndex={lightboxIndex ?? 0}
        onClose={() => setLightboxIndex(null)}
      />
      <FeedbackSentModal
        visible={!!sentInfo}
        pointsAwarded={!!sentInfo?.pointsAwarded}
        onClose={dismissSentInfo}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  dismissArea: {
    flexGrow: 1,
  },
  container: {
    flex: 1,
    backgroundColor: "#000000",
  },
  loadingWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: s(24),
  },
  loadingText: {
    color: COLORS.textDim,
    fontSize: sf(13),
    fontWeight: "600",
    marginTop: sv(12),
    textAlign: "center",
  },
  hiddenTutorialContent: {
    opacity: 0,
  },
  content: {
    paddingHorizontal: s(20),
    paddingTop: 0,
    paddingBottom: 40,
  },
  headerRow: {
    justifyContent: "center",
  },
  scrollArea: {
    flex: 1,
  },
  backButton: {
    position: "absolute",
    left: s(12),
    top: 0,
    height: sv(46),
    width: s(44),
    alignItems: "center",
    justifyContent: "center",
    zIndex: 2,
  },
  backButtonPressed: {
    opacity: 0.7,
  },
  logoImage: {
    alignSelf: "center",
    width: s(185),
    height: sv(42),
    marginTop: sv(4),
  },
  sectionTitle: {
    color: COLORS.white,
    fontSize: sf(13),
    fontWeight: "700",
    letterSpacing: 0.8,
    marginBottom: sv(12),
    marginTop: sv(4),
  },
  smallDescription: {
    color: COLORS.textDim,
    fontSize: sf(12),
    marginBottom: sv(14),
  },
  footerText: {
    textAlign: "center",
    color: COLORS.textSecondary,
    fontSize: sf(12),
  },
  errorText: {
    textAlign: "center",
    color: COLORS.error,
    fontSize: sf(13),
    lineHeight: 18,
    marginBottom: sv(14),
  },
});
