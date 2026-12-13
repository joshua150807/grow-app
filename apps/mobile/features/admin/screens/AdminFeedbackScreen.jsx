import { logger } from "../../../lib/logger";
import { useCallback, useRef, useState } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  Alert,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";

import { COLORS } from "../../../constants/colors";
import { s, sv, sf } from "../../../constants/layout";
import {
  loadAdminFeedbackList,
  deleteAdminFeedback,
  updateAdminFeedback,
} from "../services/adminFeedback";

import AdminFeedbackCard from "../components/AdminFeedbackCard";
import AdminLoadingState from "../components/AdminLoadingState";
import AdminEmptyState from "../components/AdminEmptyState";
import AdminFilterChip from "../components/AdminFilterChip";
import ImageLightboxModal from "../../../components/ImageLightboxModal";
import AdminFloatingBackButton from "../components/AdminFloatingBackButton";

const VIEW_TABS = [
  { key: "technical", label: "Technisch" },
  { key: "design", label: "Design" },
  { key: "archived", label: "Archiv" },
];

const EMPTY_TEXT = {
  technical: {
    icon: "inbox",
    title: "Kein technisches Feedback",
    text: "Neues Feedback landet automatisch hier.",
  },
  design: {
    icon: "pen-tool",
    title: "Kein Design-Feedback",
    text: "Verschiebe Feedback mit „Zu Design“ hierher.",
  },
  archived: {
    icon: "archive",
    title: "Archiv ist leer",
    text: "Archiviere erledigtes Feedback, Lob oder Erinnerungen.",
  },
};

export default function AdminFeedbackScreen() {
  const [view, setView] = useState("technical");
  const [feedbacks, setFeedbacks] = useState([]);
  const [counts, setCounts] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorText, setErrorText] = useState(null);
  const [busyIds, setBusyIds] = useState(() => new Set());
  const [lightbox, setLightbox] = useState({
    urls: [],
    index: 0,
    visible: false,
  });
  const loadRequestIdRef = useRef(0);
  const deletingFeedbackIdsRef = useRef(new Set());
  const busyIdsRef = useRef(new Set());

  const loadFeedbacks = useCallback(async ({ refreshing = false } = {}) => {
    const requestId = loadRequestIdRef.current + 1;
    loadRequestIdRef.current = requestId;

    try {
      if (refreshing) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }

      setErrorText(null);

      const list = await loadAdminFeedbackList({ view, limit: 100 });

      if (loadRequestIdRef.current !== requestId) return;

      setFeedbacks(list.items);
      setCounts(list.counts);
    } catch (error) {
      if (loadRequestIdRef.current !== requestId) return;

      logger.debug("Fehler beim Laden der Admin-Feedbacks:", error?.code ?? error);

      if (error?.status === 403) {
        setErrorText("Kein Zugriff auf diese Feedback-Übersicht.");
      } else {
        setErrorText("Feedbacks konnten nicht geladen werden.");
      }
    } finally {
      if (loadRequestIdRef.current === requestId) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    }
  }, [view]);

  const setBusy = useCallback((id, busy) => {
    if (busy) busyIdsRef.current.add(id);
    else busyIdsRef.current.delete(id);
    setBusyIds(new Set(busyIdsRef.current));
  }, []);

  // Moving or archiving takes the feedback out of the current tab right away.
  const applyTriage = useCallback(async (feedback, changes, targetView) => {
    if (!feedback?.id || busyIdsRef.current.has(feedback.id)) return;
    setBusy(feedback.id, true);

    try {
      await updateAdminFeedback(feedback.id, changes);

      setFeedbacks((current) => current.filter((item) => item.id !== feedback.id));
      setCounts((current) => current && ({
        ...current,
        [view]: Math.max(0, (current[view] ?? 0) - 1),
        [targetView]: (current[targetView] ?? 0) + 1,
      }));
    } catch (error) {
      logger.debug("Fehler beim Sortieren des Feedbacks:", error?.code ?? error);
      Alert.alert("Fehler", "Feedback konnte nicht verschoben werden.");
    } finally {
      setBusy(feedback.id, false);
    }
  }, [setBusy, view]);

  const handleMoveFeedback = useCallback(
    (feedback, category) => applyTriage(feedback, { category }, category),
    [applyTriage],
  );

  const handleArchiveFeedback = useCallback(
    (feedback, archived) =>
      applyTriage(feedback, { archived }, archived ? "archived" : feedback.category),
    [applyTriage],
  );

  const handleDeleteFeedback = useCallback((feedback) => {
    if (!feedback?.id || deletingFeedbackIdsRef.current.has(feedback.id))
      return;

    Alert.alert(
      "Feedback löschen?",
      "Dieses Feedback wird dauerhaft gelöscht. Diese Aktion kann nicht rückgängig gemacht werden.",
      [
        {
          text: "Abbrechen",
          style: "cancel",
        },
        {
          text: "Löschen",
          style: "destructive",
          onPress: async () => {
            if (deletingFeedbackIdsRef.current.has(feedback.id)) return;

            deletingFeedbackIdsRef.current.add(feedback.id);

            try {
              await deleteAdminFeedback(feedback.id, feedback.imagePaths);

              setFeedbacks((prevFeedbacks) =>
                prevFeedbacks.filter((item) => item.id !== feedback.id),
              );
              setCounts((current) => current && ({
                ...current,
                [view]: Math.max(0, (current[view] ?? 0) - 1),
              }));
            } catch (error) {
              logger.debug("Fehler beim Löschen des Feedbacks:", error);

              Alert.alert("Fehler", "Feedback konnte nicht gelöscht werden.");
            } finally {
              deletingFeedbackIdsRef.current.delete(feedback.id);
            }
          },
        },
      ],
    );
  }, [view]);

  useFocusEffect(
    useCallback(() => {
      loadFeedbacks();

      return () => {
        loadRequestIdRef.current += 1;
      };
    }, [loadFeedbacks]),
  );

  const handleSelectView = (nextView) => {
    if (nextView === view) return;
    setFeedbacks([]);
    setView(nextView);
  };

  // Full-screen loader only for the very first load; tab switches keep the header visible.
  if (isLoading && counts === null) {
    return <AdminLoadingState text="Feedbacks werden geladen..." />;
  }

  const emptyText = EMPTY_TEXT[view];

  return (
    <View style={styles.screen}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => loadFeedbacks({ refreshing: true })}
            tintColor={COLORS.softGold}
          />
        }
      >
        <View style={styles.header}>
          <View style={styles.backSpacer} />

          <View style={styles.headerTextBox}>
            <Text style={styles.topLabel}>GROW INTERNAL</Text>
            <Text style={styles.title}>Feedbacks</Text>
            <Text style={styles.subtitle}>
              Neues Feedback landet unter Technisch. Verschiebe es nach Design
              oder archiviere Lob und Erinnerungen.
            </Text>
          </View>
        </View>

        <View style={styles.tabsRow}>
          {VIEW_TABS.map((tab) => (
            <AdminFilterChip
              key={tab.key}
              label={`${tab.label} (${counts?.[tab.key] ?? 0})`}
              active={view === tab.key}
              onPress={() => handleSelectView(tab.key)}
            />
          ))}
        </View>

        {errorText && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{errorText}</Text>

            <Pressable onPress={() => loadFeedbacks()}>
              <Text style={styles.retryText}>Erneut laden</Text>
            </Pressable>
          </View>
        )}

        {!errorText && isLoading && feedbacks.length === 0 && (
          <Text style={styles.loadingText}>Wird geladen …</Text>
        )}

        {!errorText && !isLoading && feedbacks.length === 0 && (
          <AdminEmptyState
            icon={emptyText.icon}
            title={emptyText.title}
            text={emptyText.text}
          />
        )}

        {!errorText &&
          feedbacks.map((feedback) => (
            <AdminFeedbackCard
              key={feedback.id}
              feedback={feedback}
              onDelete={handleDeleteFeedback}
              onMove={handleMoveFeedback}
              onArchive={handleArchiveFeedback}
              busy={busyIds.has(feedback.id)}
              onOpenImage={(urls, index) =>
                setLightbox({ urls, index, visible: true })
              }
            />
          ))}
      </ScrollView>
      <ImageLightboxModal
        visible={lightbox.visible}
        imageUrls={lightbox.urls}
        initialIndex={lightbox.index}
        onClose={() => setLightbox((value) => ({ ...value, visible: false }))}
      />
      <AdminFloatingBackButton />
    </View>
  );
}

const styles = StyleSheet.create({
  // Keeps the header layout; the real back button floats above (AdminFloatingBackButton).
  backSpacer: { width: s(42), height: s(42) },
  screen: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    paddingHorizontal: s(20),
    paddingTop: sv(56),
    paddingBottom: sv(34),
  },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: s(14),
    marginBottom: sv(22),
  },
  backButton: {
    width: s(42),
    height: s(42),
    borderRadius: s(21),
    backgroundColor: "rgba(255,255,255,0.04)",
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTextBox: {
    flex: 1,
  },
  topLabel: {
    color: COLORS.softGold,
    fontSize: sf(11),
    fontWeight: "800",
    letterSpacing: 1.3,
    marginBottom: sv(4),
  },
  title: {
    color: COLORS.white,
    fontSize: sf(28),
    fontWeight: "900",
  },
  subtitle: {
    color: COLORS.textSecondary,
    fontSize: sf(14),
    lineHeight: sf(20),
    marginTop: sv(6),
  },
  tabsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: s(8),
    marginBottom: sv(18),
  },
  loadingText: {
    color: COLORS.textSecondary,
    fontSize: sf(14),
    textAlign: "center",
    marginTop: sv(20),
  },
  errorBox: {
    borderRadius: s(16),
    backgroundColor: "rgba(255,80,80,0.08)",
    borderWidth: 1,
    borderColor: "rgba(255,80,80,0.25)",
    padding: s(14),
    marginBottom: sv(18),
  },
  errorText: {
    color: COLORS.white,
    fontSize: sf(14),
    marginBottom: sv(8),
  },
  retryText: {
    color: COLORS.softGold,
    fontSize: sf(14),
    fontWeight: "800",
  },
});
