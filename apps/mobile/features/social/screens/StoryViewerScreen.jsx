import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  Image,
  KeyboardAvoidingView,
  Linking,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useNavigation } from '@react-navigation/native';
import * as Haptics from 'expo-haptics';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import ReportSheet from '../../community/components/ReportSheet';
import UserAvatar from '../../community/components/UserAvatar';
import { createClientMessageId } from '../../community/services/clientMessageId';
import { getCommunityErrorMessage } from '../../community/utils/communityErrors';
import PostVideo from '../components/PostVideo';
import StoryOverlayLayer from '../components/StoryOverlayLayer';
import { toggleMusicMuted, useClipPlayback, useMusicPlayerState } from '../services/musicPlayer';
import { formatRelativeTime } from '../services/postNormalizers';
import { savePhotoFromView, saveVideo } from '../services/saveStory';
import { canSave } from '../utils/nativeCapabilities';
import {
  STORY_REACTIONS,
  answerQuestion,
  deleteStory,
  getHighlight,
  getUserStories,
  likeStory,
  markStoryViewed,
  replyToStory,
  unlikeStory,
  updateHighlight,
  votePoll,
  answerQuiz,
  voteSlider,
} from '../services/storyApi';
import {
  MAX_ANSWER_LENGTH,
  MAX_REPLY_LENGTH,
  firstUnseenIndex,
  linkHost,
  prefetchUrls,
  stepIndex,
  storyDurationMs,
  storyMediaReady,
} from '../utils/storyState';
import { mapsUrl } from '../utils/places';
import { getStoryQueue, neighborUser, swipeAxis, swipeResult } from '../utils/storyQueue';
import { viewersParams } from '../utils/storyViewersTabs';
import { openOwnProfileFromStack } from '../utils/ownProfileNavigation';

/**
 * Story viewer (S10, S13): a user's active stories (`userId`) or a highlight (`highlightId`).
 * Tap right/left to skip, hold to pause. Authors see viewers and likes and can delete; others can
 * like (S18a, only the author sees it), react with a quick emoji or reply (both land in the direct
 * chat with a story preview; non-friends land as a message request, S18b) or report.
 * S17b: polls, question stickers and @ stickers can be tapped (results and answers: author only).
 * S17e: opened from the story row, swiping left/right (or running past the last/first story) moves
 * to the next/previous person; swiping down closes.
 */
export default function StoryViewerScreen() {
  const params = useLocalSearchParams();
  const navigation = useNavigation();
  const openOwnProfile = () => openOwnProfileFromStack(navigation, () => router.push('/(tabs)/profile'));
  const routeUserId = typeof params.userId === 'string' ? params.userId : null;
  const highlightId = typeof params.highlightId === 'string' ? params.highlightId : null;
  const queueToken = typeof params.queue === 'string' ? params.queue : null;
  const [queue] = useState(() => (highlightId ? [] : getStoryQueue(queueToken, routeUserId)));
  const [userId, setUserId] = useState(routeUserId);
  const [dragging, setDragging] = useState(false);
  const drag = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const directionRef = useRef(1);
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const [stories, setStories] = useState(null);
  const [highlight, setHighlight] = useState(null);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState(null);
  const [paused, setPaused] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const captureRef = useRef(null);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const [reportTarget, setReportTarget] = useState(null);
  const [replyFocused, setReplyFocused] = useState(false);
  const [notice, setNotice] = useState(null);
  const [answerDraft, setAnswerDraft] = useState(null);
  const [answering, setAnswering] = useState(false);
  // S22h: id of the photo story whose picture has loaded (its timer waits for it).
  const [loadedId, setLoadedId] = useState(null);
  const noticeOpacity = useRef(new Animated.Value(0)).current;
  const progress = useRef(new Animated.Value(0)).current;
  const progressValue = useRef(0);
  const viewedRef = useRef(new Set());

  const boxWidth = Math.min(screenWidth, (screenHeight - sv(150)) * (9 / 16));
  const boxHeight = boxWidth * (16 / 9);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (highlightId) {
          const detail = await getHighlight(highlightId);
          if (cancelled) return;
          setHighlight(detail.highlight);
          setStories(detail.stories);
          setIndex(0);
        } else if (userId) {
          const result = await getUserStories(userId);
          if (cancelled) return;
          // Stories can expire while the row is open: skip that person in the same direction.
          const skipTo = result.stories.length === 0 ? neighborUser(queue, userId, directionRef.current) : null;
          if (skipTo) { setUserId(skipTo); return; }
          setStories(result.stories);
          setIndex(firstUnseenIndex(result.stories));
        }
      } catch (err) {
        if (!cancelled) setError(getCommunityErrorMessage(err, 'Die Story konnte nicht geladen werden.'));
      }
    })();
    return () => { cancelled = true; };
  }, [highlightId, queue, userId]);

  useEffect(() => {
    const id = progress.addListener(({ value }) => { progressValue.current = value; });
    return () => progress.removeListener(id);
  }, [progress]);

  const story = stories?.[index] ?? null;

  const resetProgress = useCallback(() => {
    progress.setValue(0);
    progressValue.current = 0;
  }, [progress]);

  /** Next/previous person in the row; past the last one closes, before the first one restarts. */
  const switchUser = useCallback((direction) => {
    const target = neighborUser(queue, userId, direction);
    if (!target) {
      if (direction > 0) router.back();
      else resetProgress();
      return false;
    }
    directionRef.current = direction < 0 ? -1 : 1;
    resetProgress();
    setStories(null);
    setError(null);
    setIndex(0);
    setReply('');
    setPaused(false);
    setUserId(target);
    return true;
  }, [queue, resetProgress, userId]);

  const go = useCallback((direction) => {
    if (!stories) return;
    const next = stepIndex(index, direction, stories.length);
    if (next < 0) { switchUser(-1); return; }
    if (next >= stories.length) { switchUser(1); return; }
    resetProgress();
    setIndex(next);
  }, [index, resetProgress, stories, switchUser]);

  // S17e: swipe between people (only with a row order) and swipe down to close.
  const gesture = useRef({ axis: null });
  const swipeState = useRef({});
  swipeState.current = { queue, userId, replyFocused: replyFocused || Boolean(answerDraft), reportTarget, screenWidth, screenHeight, switchUser };
  const panResponder = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_event, { dx, dy }) => {
      const { replyFocused: typing, reportTarget: reporting } = swipeState.current;
      if (typing || reporting) return false;
      const axis = swipeAxis(dx, dy);
      if (!axis) return false;
      gesture.current.axis = axis;
      return true;
    },
    onPanResponderGrant: () => setDragging(true),
    onPanResponderMove: (_event, { dx, dy }) => {
      const { queue: order, userId: current } = swipeState.current;
      if (gesture.current.axis === 'horizontal') {
        // Rubber band at either end of the row.
        const hasTarget = Boolean(neighborUser(order, current, dx < 0 ? 1 : -1));
        drag.setValue({ x: hasTarget ? dx : dx / 4, y: 0 });
      } else {
        drag.setValue({ x: 0, y: Math.max(0, dy) });
      }
    },
    onPanResponderRelease: (_event, state) => {
      const { queue: order, userId: current, screenWidth: width, screenHeight: height, switchUser: move } = swipeState.current;
      const axis = gesture.current.axis;
      gesture.current.axis = null;
      const result = swipeResult(axis, state, width, height);
      const snapBack = () => Animated.spring(drag, { toValue: { x: 0, y: 0 }, useNativeDriver: true, bounciness: 4 })
        .start(() => setDragging(false));
      if (result === 'close') {
        Animated.timing(drag, { toValue: { x: 0, y: height }, duration: 180, useNativeDriver: true }).start(() => router.back());
        return;
      }
      const direction = result === 'next' ? 1 : -1;
      if (result && neighborUser(order, current, direction)) {
        Animated.timing(drag, { toValue: { x: -direction * width, y: 0 }, duration: 180, useNativeDriver: true }).start(() => {
          move(direction);
          drag.setValue({ x: 0, y: 0 });
          setDragging(false);
        });
        return;
      }
      snapBack();
    },
    onPanResponderTerminate: () => {
      gesture.current.axis = null;
      Animated.spring(drag, { toValue: { x: 0, y: 0 }, useNativeDriver: true }).start(() => setDragging(false));
    },
  })).current;

  const dragStyle = {
    transform: [
      { translateX: drag.x },
      { translateY: drag.y },
      { scale: drag.y.interpolate({ inputRange: [0, screenHeight], outputRange: [1, 0.7], extrapolate: 'clamp' }) },
    ],
    opacity: drag.y.interpolate({ inputRange: [0, screenHeight * 0.6], outputRange: [1, 0.4], extrapolate: 'clamp' }),
  };

  // Mark as seen once shown (not for own stories or held ones).
  useEffect(() => {
    if (!story || story.isOwn || story.status !== 'published' || !story.isActive || viewedRef.current.has(story.id)) return;
    viewedRef.current.add(story.id);
    void markStoryViewed(story.id).catch(() => null);
  }, [story]);

  // S22h: the next stories load in the background, so they show at once.
  useEffect(() => {
    for (const url of prefetchUrls(stories, index)) void Image.prefetch(url).catch(() => null);
  }, [index, stories]);

  // S22h: a picture that never loads must not stop the row: go on after a few seconds.
  useEffect(() => {
    if (!story || storyMediaReady(story, loadedId)) return undefined;
    const timer = setTimeout(() => setLoadedId(story.id), 8000);
    return () => clearTimeout(timer);
  }, [loadedId, story]);
  const mediaReady = storyMediaReady(story, loadedId);
  // S17c: the story's song plays with it (the video stays silent then).
  const music = story?.overlays?.find((overlay) => overlay.type === 'music') ?? null;
  const musicState = useMusicPlayerState();
  useClipPlayback(story?.id ?? null, music, Boolean(music) && mediaReady && !paused && !dragging && !reportTarget && !answerDraft, 'story');

  // Progress bar drives the timing; it stops while paused and resumes where it stopped.
  // S22h: it also waits until the picture is there.
  useEffect(() => {
    if (!story || !mediaReady || paused || dragging || reportTarget || answerDraft) return undefined;
    const total = storyDurationMs(story);
    const remaining = Math.max(0, total * (1 - progressValue.current));
    const animation = Animated.timing(progress, { toValue: 1, duration: remaining, easing: Easing.linear, useNativeDriver: false });
    animation.start(({ finished }) => { if (finished) go(1); });
    return () => animation.stop();
  }, [answerDraft, dragging, go, mediaReady, paused, progress, reportTarget, story]);

  const onPressBox = useCallback((event) => {
    if (paused) return;
    go(event.nativeEvent.locationX < boxWidth / 3 ? -1 : 1);
  }, [boxWidth, go, paused]);

  const remove = useCallback(() => {
    if (!story) return;
    setPaused(true);
    Alert.alert('Story löschen?', 'Die Story verschwindet sofort, auch aus Highlights.', [
      { text: 'Abbrechen', style: 'cancel', onPress: () => setPaused(false) },
      {
        text: 'Löschen',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteStory(story.id);
            const rest = stories.filter((item) => item.id !== story.id);
            if (rest.length === 0) { router.back(); return; }
            resetProgress();
            setStories(rest);
            setIndex((value) => Math.min(value, rest.length - 1));
          } catch (err) {
            Alert.alert('Fehler', getCommunityErrorMessage(err, 'Die Story konnte nicht gelöscht werden.'));
          } finally {
            setPaused(false);
          }
        },
      },
    ]);
  }, [resetProgress, stories, story]);

  // S17b-2: own stories only. Photos with all layers, videos as the original file (no layers).
  const saveToDevice = useCallback(async (resume) => {
    if (!story?.media?.url) { resume(); return; }
    try {
      if (story.media.kind === 'video') {
        await saveVideo(story.media.url, { storyId: story.id });
      } else {
        setCapturing(true);
        await new Promise((done) => setTimeout(done, 60));
        await savePhotoFromView(captureRef);
      }
      Alert.alert('Gespeichert', story.media.kind === 'video' ? 'Das Video ist in deinen Fotos (ohne Ebenen).' : 'In deinen Fotos gespeichert.', [{ text: 'OK', onPress: resume }], { onDismiss: resume });
    } catch (err) {
      Alert.alert('Nicht gespeichert', err?.code ? err.message : 'Die Story konnte nicht gespeichert werden.', [{ text: 'OK', onPress: resume }], { onDismiss: resume });
    } finally {
      setCapturing(false);
    }
  }, [story]);

  const openMenu = useCallback(() => {
    if (!story) return;
    setPaused(true);
    const resume = () => setPaused(false);
    if (story.isOwn) {
      const options = [
        { text: 'Zu Highlight hinzufügen', onPress: () => { resume(); router.push({ pathname: '/social/stories/archive', params: { preselect: story.id } }); } },
        ...(highlight ? [{
          text: 'Als Titelbild verwenden',
          onPress: async () => {
            resume();
            try { await updateHighlight(highlight.id, { coverStoryId: story.id }); } catch (err) {
              Alert.alert('Fehler', getCommunityErrorMessage(err, 'Das Titelbild konnte nicht gesetzt werden.'));
            }
          },
        }, {
          text: 'Aus Highlight entfernen',
          onPress: async () => {
            resume();
            try {
              await updateHighlight(highlight.id, { removeStoryIds: [story.id] });
              const rest = stories.filter((item) => item.id !== story.id);
              if (rest.length === 0) { router.back(); return; }
              setStories(rest);
              setIndex((value) => Math.min(value, rest.length - 1));
            } catch (err) {
              Alert.alert('Fehler', getCommunityErrorMessage(err, 'Die Story konnte nicht entfernt werden.'));
            }
          },
        }] : []),
        ...(story.media?.url && canSave(story.media.kind === 'video' ? 'video' : 'image')
          ? [{ text: 'Auf dem Gerät speichern', onPress: () => { void saveToDevice(resume); } }] : []),
        { text: 'Story löschen', style: 'destructive', onPress: remove },
        { text: 'Abbrechen', style: 'cancel', onPress: resume },
      ];
      Alert.alert('Story', undefined, options);
      return;
    }
    Alert.alert('Story', undefined, [
      { text: 'Melden', style: 'destructive', onPress: () => { setPaused(false); setReportTarget({ type: 'story', id: story.id, userId: story.author.id, username: story.author.username }); } },
      { text: 'Abbrechen', style: 'cancel', onPress: resume },
    ]);
  }, [highlight, remove, saveToDevice, stories, story]);

  // Short confirmation on the story instead of a dialog, so watching goes on.
  const showNotice = useCallback((text) => {
    setNotice(text);
    noticeOpacity.setValue(1);
    Animated.timing(noticeOpacity, { toValue: 0, duration: 400, delay: 1300, useNativeDriver: true }).start();
  }, [noticeOpacity]);

  const send = useCallback(async (body, { reaction = false } = {}) => {
    if (!story || !body || sending) return;
    setSending(true);
    try {
      await replyToStory(story.id, { body, clientMessageId: createClientMessageId() });
      if (!reaction) setReply('');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => null);
      showNotice(reaction ? `${body} gesendet` : 'Gesendet');
    } catch (err) {
      Alert.alert('Nicht gesendet', getCommunityErrorMessage(err, 'Die Antwort konnte nicht gesendet werden.'));
    } finally {
      setSending(false);
      setReplyFocused(false);
      setPaused(false);
    }
  }, [sending, showNotice, story]);

  const sendReply = useCallback(() => send(reply.trim()), [reply, send]);

  // S17b: sticker interaction. Changes only touch this story in the local list.
  const patchStory = useCallback((storyId, patch) => {
    setStories((items) => items?.map((item) => (item.id === storyId ? { ...item, ...patch(item) } : item)) ?? items);
  }, []);

  const vote = useCallback(async (option) => {
    if (!story?.poll || story.poll.myVote !== null) return;
    const storyId = story.id;
    patchStory(storyId, (item) => ({ poll: { ...item.poll, myVote: option } }));
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => null);
    try {
      await votePoll(storyId, option);
    } catch (err) {
      if (err?.code === 'ALREADY_VOTED') return;
      patchStory(storyId, (item) => ({ poll: { ...item.poll, myVote: null } }));
      Alert.alert('Nicht abgestimmt', getCommunityErrorMessage(err, 'Deine Stimme konnte nicht gespeichert werden.'));
    }
  }, [patchStory, story]);

  // S22b: quiz (the right answer comes back with the answer) and emoji slider.
  const quizAnswer = useCallback(async (option) => {
    if (!story?.quiz || story.quiz.myAnswer !== null) return;
    const storyId = story.id;
    patchStory(storyId, (item) => ({ quiz: { ...item.quiz, myAnswer: option } }));
    try {
      const result = await answerQuiz(storyId, option);
      patchStory(storyId, (item) => ({
        quiz: { ...item.quiz, myAnswer: result.myAnswer, correct: result.correct },
        overlays: item.overlays.map((layer) => (layer.type === 'quiz' ? { ...layer, correct: result.correct } : layer)),
      }));
      void Haptics.notificationAsync(result.correct === option ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error).catch(() => null);
    } catch (err) {
      if (err?.code === 'ALREADY_VOTED') return;
      patchStory(storyId, (item) => ({ quiz: { ...item.quiz, myAnswer: null } }));
      Alert.alert('Nicht gespeichert', getCommunityErrorMessage(err, 'Deine Antwort konnte nicht gespeichert werden.'));
    }
  }, [patchStory, story]);

  const slide = useCallback(async (value) => {
    setPaused(false);
    if (!story?.slider || story.slider.myValue !== null) return;
    const storyId = story.id;
    patchStory(storyId, (item) => ({ slider: { ...item.slider, myValue: value } }));
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => null);
    try {
      const result = await voteSlider(storyId, value);
      patchStory(storyId, (item) => ({ slider: { ...item.slider, myValue: result.myValue, average: result.average } }));
    } catch (err) {
      if (err?.code === 'ALREADY_VOTED') return;
      patchStory(storyId, (item) => ({ slider: { ...item.slider, myValue: null } }));
      Alert.alert('Nicht gespeichert', getCommunityErrorMessage(err, 'Deine Antwort konnte nicht gespeichert werden.'));
    }
  }, [patchStory, story]);

  /** S22b: links leave the app only after a question that shows the domain. */
  const openLink = useCallback((url) => {
    const host = linkHost(url);
    if (!host) return;
    setPaused(true);
    Alert.alert('Link öffnen?', `Du verlässt Grow und öffnest ${host}. Öffne nur Links, denen du vertraust.`, [
      { text: 'Abbrechen', style: 'cancel', onPress: () => setPaused(false) },
      {
        text: 'Öffnen',
        onPress: () => {
          setPaused(false);
          Linking.openURL(url).catch(() => Alert.alert('Link nicht geöffnet', 'Der Link konnte nicht geöffnet werden.'));
        },
      },
      ...(story && !story.isOwn ? [{
        text: 'Story melden',
        style: 'destructive',
        onPress: () => { setPaused(false); setReportTarget({ type: 'story', id: story.id, userId: story.author.id, username: story.author.username }); },
      }] : []),
    ], { cancelable: true, onDismiss: () => setPaused(false) });
  }, [story]);

  /** S22b: a place opens the maps app with its name (no position is stored). */
  const openLocation = useCallback((place) => {
    Linking.openURL(mapsUrl(place, Platform.OS)).catch(() => null);
  }, []);

  const sendAnswer = useCallback(async () => {
    const body = answerDraft?.text.trim();
    if (!story || !body || answering) return;
    const storyId = story.id;
    setAnswering(true);
    try {
      const result = await answerQuestion(storyId, body);
      patchStory(storyId, (item) => {
        const myAnswerCount = (item.question?.myAnswerCount ?? 0) + 1;
        return { question: { ...item.question, myAnswerCount, canAnswer: myAnswerCount < 3 } };
      });
      setAnswerDraft(null);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => null);
      showNotice(result.status === 'pending_review' ? 'Antwort wird geprüft' : 'Antwort gesendet');
    } catch (err) {
      if (err?.code === 'ANSWER_LIMIT') {
        patchStory(storyId, (item) => ({ question: { ...item.question, canAnswer: false } }));
        setAnswerDraft(null);
      }
      Alert.alert('Nicht gesendet', getCommunityErrorMessage(err, 'Deine Antwort konnte nicht gesendet werden.'));
    } finally {
      setAnswering(false);
    }
  }, [answerDraft, answering, patchStory, showNotice, story]);

  const stickerInteraction = story ? {
    poll: story.poll,
    question: story.question,
    isOwn: story.isOwn,
    active: story.isActive && story.status === 'published',
    onVote: vote,
    quiz: story.quiz,
    slider: story.slider,
    onQuiz: quizAnswer,
    onSlide: slide,
    onSlideStart: () => setPaused(true),
    onSlideCancel: () => setPaused(false),
    onLink: openLink,
    onLocation: openLocation,
    onAnswer: (prompt) => setAnswerDraft({ prompt, text: '' }),
    onMention: (mentionedId) => router.push(`/user/${mentionedId}`),
    onOpenResults: (tab) => router.push({ pathname: '/social/stories/viewers/[storyId]', params: viewersParams(story, tab) }),
  } : null;

  const toggleLike = useCallback(async () => {
    if (!story) return;
    const liked = !story.likedByMe;
    const setLiked = (value) => setStories((items) => items?.map((item) => (item.id === story.id ? { ...item, likedByMe: value } : item)) ?? items);
    setLiked(liked);
    if (liked) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => null);
    try {
      await (liked ? likeStory(story.id) : unlikeStory(story.id));
    } catch (err) {
      setLiked(!liked);
      Alert.alert('Fehler', getCommunityErrorMessage(err, 'Das hat nicht geklappt. Bitte versuch es erneut.'));
    }
  }, [story]);

  if (error || (stories && stories.length === 0)) {
    return (
      <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
        <Pressable onPress={() => router.back()} style={styles.closeOnly} hitSlop={s(10)} accessibilityRole="button" accessibilityLabel="Schließen">
          <Ionicons name="close" size={s(28)} color={COLORS.white} />
        </Pressable>
        <View style={styles.centerFill}>
          <Text style={styles.message}>{error ?? 'Hier gibt es gerade keine Story.'}</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!story) {
    return (
      <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
        <View style={styles.centerFill}><ActivityIndicator color={COLORS.softGold} /></View>
      </SafeAreaView>
    );
  }

  const canReply = !story.isOwn && story.isActive && story.status === 'published' && story.canReply !== false;

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Animated.View style={[styles.centerFill, dragStyle]} {...panResponder.panHandlers}>
          <Pressable
            onPress={onPressBox}
            onLongPress={() => setPaused(true)}
            onPressOut={() => { if (paused && !reply) setPaused(false); }}
            delayLongPress={220}
            style={[styles.box, { width: boxWidth, height: boxHeight }]}
            accessibilityRole="button"
            accessibilityLabel="Weiter. Gedrückt halten zum Pausieren."
          >
            <View ref={captureRef} collapsable={false} style={{ width: boxWidth, height: boxHeight }}>
            {story.media.kind === 'video' ? (
              <PostVideo
                key={story.id}
                media={{ url: story.media.url, thumbUrl: story.media.thumbUrl }}
                width={boxWidth}
                height={boxHeight}
                playing={!paused && !dragging && !reportTarget && !answerDraft}
                loop={false}
                onEnd={() => go(1)}
                silent={Boolean(music)}
              />
            ) : story.media.url ? (
              <>
                {/* S22h: the small preview shows at once, the full picture fades in over it. */}
                {story.media.thumbUrl && story.media.thumbUrl !== story.media.url && !mediaReady ? (
                  <Image source={{ uri: story.media.thumbUrl }} style={[StyleSheet.absoluteFill, styles.fullImage]} resizeMode="contain" blurRadius={6} />
                ) : null}
                <Image
                  key={story.id}
                  source={{ uri: story.media.url }}
                  style={[styles.fullImage, { width: boxWidth, height: boxHeight }]}
                  resizeMode="contain"
                  fadeDuration={0}
                  onLoad={() => setLoadedId(story.id)}
                  onError={() => setLoadedId(story.id)}
                />
                {!mediaReady ? (
                  <View pointerEvents="none" style={styles.mediaLoading}><ActivityIndicator color={COLORS.white} /></View>
                ) : null}
              </>
            ) : null}
            <StoryOverlayLayer overlays={story.overlays} width={boxWidth} height={boxHeight} interaction={capturing ? null : stickerInteraction} still={capturing} />
            </View>

            {notice ? (
              <Animated.View pointerEvents="none" style={[styles.notice, { opacity: noticeOpacity }]}>
                <Text style={styles.noticeText}>{notice}</Text>
              </Animated.View>
            ) : null}

            <View style={styles.header} pointerEvents="box-none">
              <View style={styles.bars}>
                {stories.map((item, itemIndex) => (
                  <View key={item.id} style={styles.barTrack}>
                    {itemIndex < index ? <View style={[styles.barFill, { width: '100%' }]} /> : null}
                    {itemIndex === index ? (
                      <Animated.View style={[styles.barFill, { width: progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }]} />
                    ) : null}
                  </View>
                ))}
              </View>
              <View style={styles.authorRow}>
                <Pressable
                  style={styles.author}
                  onPress={() => (story.isOwn ? openOwnProfile() : router.push(`/user/${story.author.id}`))}
                  accessibilityRole="button"
                >
                  <UserAvatar uri={story.author.avatarUrl} username={story.author.username} size={s(32)} />
                  <Text style={styles.username} numberOfLines={1}>{highlight ? highlight.title : story.author.username}</Text>
                  <Text style={styles.time}>{formatRelativeTime(story.createdAt)}</Text>
                  {story.audience === 'close_friends' ? (
                    <View style={styles.closeFriendsBadge} accessibilityLabel="Nur für enge Freunde">
                      <Ionicons name="star" size={s(10)} color={COLORS.white} />
                      <Text style={styles.closeFriendsText}>Enge Freunde</Text>
                    </View>
                  ) : null}
                </Pressable>
                {music ? (
                  <Pressable
                    onPress={() => toggleMusicMuted('story')}
                    hitSlop={s(10)}
                    style={styles.headerButton}
                    accessibilityRole="button"
                    accessibilityLabel={musicState.muted.story ? 'Musik einschalten' : 'Musik ausschalten'}
                  >
                    <Ionicons name={musicState.muted.story ? 'volume-mute' : 'volume-high'} size={s(20)} color={COLORS.white} />
                  </Pressable>
                ) : null}
                <Pressable onPress={openMenu} hitSlop={s(10)} style={styles.headerButton} accessibilityRole="button" accessibilityLabel="Optionen">
                  <Ionicons name="ellipsis-horizontal" size={s(22)} color={COLORS.white} />
                </Pressable>
                <Pressable onPress={() => router.back()} hitSlop={s(10)} style={styles.headerButton} accessibilityRole="button" accessibilityLabel="Schließen">
                  <Ionicons name="close" size={s(26)} color={COLORS.white} />
                </Pressable>
              </View>
              {story.status === 'pending_review' ? (
                <View style={styles.pending}><Text style={styles.pendingText}>Wird geprüft – nur du siehst diese Story</Text></View>
              ) : null}
            </View>
          </Pressable>
        </Animated.View>

        {canReply && replyFocused && !reply.trim() ? (
          <View style={styles.reactions} accessibilityLabel="Schnelle Reaktionen">
            {STORY_REACTIONS.map((emoji) => (
              <Pressable
                key={emoji}
                onPress={() => send(emoji, { reaction: true })}
                disabled={sending}
                style={({ pressed }) => [styles.reaction, pressed && styles.reactionPressed]}
                accessibilityRole="button"
                accessibilityLabel={`Mit ${emoji} reagieren`}
              >
                <Text style={styles.reactionText}>{emoji}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        <View style={styles.footer}>
          {story.isOwn ? (
            <Pressable
              style={styles.viewers}
              onPress={() => router.push({ pathname: '/social/stories/viewers/[storyId]', params: viewersParams(story) })}
              accessibilityRole="button"
              accessibilityLabel={`Gesehen von ${story.viewCount ?? 0}, ${story.likeCount ?? 0} Likes`}
            >
              <Ionicons name="eye-outline" size={s(18)} color={COLORS.white} />
              <Text style={styles.viewersText}>{story.viewCount ?? 0}</Text>
              {story.likeCount ? (
                <>
                  <Ionicons name="heart" size={s(16)} color={COLORS.errorLight} style={styles.likeIcon} />
                  <Text style={styles.viewersText}>{story.likeCount}</Text>
                </>
              ) : null}
            </Pressable>
          ) : canReply ? (
            <View style={styles.replyRow}>
              <TextInput
                value={reply}
                onChangeText={setReply}
                onFocus={() => { setPaused(true); setReplyFocused(true); }}
                onBlur={() => { setReplyFocused(false); if (!reply.trim()) setPaused(false); }}
                placeholder={`Antworten an ${story.author.username} …`}
                placeholderTextColor="rgba(255,255,255,0.55)"
                style={styles.replyInput}
                maxLength={MAX_REPLY_LENGTH}
                returnKeyType="send"
                onSubmitEditing={sendReply}
              />
              {reply.trim() ? (
                <Pressable onPress={sendReply} disabled={sending} hitSlop={s(8)} accessibilityRole="button" accessibilityLabel="Antwort senden">
                  {sending ? <ActivityIndicator color={COLORS.white} /> : <Ionicons name="paper-plane" size={s(22)} color={COLORS.gold} />}
                </Pressable>
              ) : (
                <Pressable
                  onPress={toggleLike}
                  hitSlop={s(8)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: story.likedByMe }}
                  accessibilityLabel={story.likedByMe ? 'Gefällt mir nicht mehr' : 'Gefällt mir'}
                >
                  <Ionicons name={story.likedByMe ? 'heart' : 'heart-outline'} size={s(26)} color={story.likedByMe ? COLORS.errorLight : COLORS.white} />
                </Pressable>
              )}
            </View>
          ) : <View style={styles.footerSpacer} />}
        </View>
        {answerDraft ? (
          <View style={styles.answerSheet}>
            <Text style={styles.answerPrompt} numberOfLines={3}>{answerDraft.prompt}</Text>
            <View style={styles.replyRow}>
              <TextInput
                value={answerDraft.text}
                onChangeText={(text) => setAnswerDraft((draft) => (draft ? { ...draft, text } : draft))}
                autoFocus
                placeholder="Deine Antwort …"
                placeholderTextColor="rgba(255,255,255,0.55)"
                style={styles.replyInput}
                maxLength={MAX_ANSWER_LENGTH}
                returnKeyType="send"
                onSubmitEditing={sendAnswer}
              />
              <Pressable onPress={sendAnswer} disabled={answering || !answerDraft.text.trim()} hitSlop={s(8)} accessibilityRole="button" accessibilityLabel="Antwort senden">
                {answering ? <ActivityIndicator color={COLORS.white} /> : <Ionicons name="paper-plane" size={s(22)} color={answerDraft.text.trim() ? COLORS.gold : 'rgba(255,255,255,0.4)'} />}
              </Pressable>
            </View>
            <View style={styles.answerFooter}>
              <Text style={styles.answerHint}>Nur {story.author.username} sieht deine Antwort.</Text>
              <Pressable onPress={() => setAnswerDraft(null)} hitSlop={s(8)} accessibilityRole="button">
                <Text style={styles.answerCancel}>Abbrechen</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </KeyboardAvoidingView>
      <ReportSheet target={reportTarget} onClose={() => setReportTarget(null)} onBlocked={() => router.back()} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  mediaLoading: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  // Pictures are never cropped: the whole image is shown, the rest is filled black.
  fullImage: { backgroundColor: '#000' },
  screen: { flex: 1, backgroundColor: COLORS.black },
  flex: { flex: 1 },
  centerFill: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  closeOnly: { padding: s(14), alignSelf: 'flex-end' },
  message: { color: COLORS.textSecondary, fontSize: sf(14), textAlign: 'center', paddingHorizontal: s(24) },
  box: { borderRadius: s(14), overflow: 'hidden', backgroundColor: COLORS.nearBlack },
  header: { position: 'absolute', top: 0, left: 0, right: 0, paddingTop: sv(8), paddingHorizontal: s(8) },
  bars: { flexDirection: 'row', gap: s(3) },
  barTrack: { flex: 1, height: 2.5, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.35)', overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: COLORS.white },
  authorRow: { flexDirection: 'row', alignItems: 'center', marginTop: sv(10) },
  author: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: s(8) },
  username: { color: COLORS.white, fontSize: sf(14), fontWeight: '800', flexShrink: 1, textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 3 },
  time: { color: 'rgba(255,255,255,0.75)', fontSize: sf(12) },
  closeFriendsBadge: { flexDirection: 'row', alignItems: 'center', gap: s(3), backgroundColor: COLORS.closeFriends, borderRadius: s(10), paddingHorizontal: s(6), paddingVertical: s(2) },
  closeFriendsText: { color: COLORS.white, fontSize: sf(11), fontWeight: '700' },
  headerButton: { paddingHorizontal: s(6) },
  pending: { alignSelf: 'flex-start', marginTop: sv(8), backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: s(10), paddingHorizontal: s(10), paddingVertical: sv(4) },
  pendingText: { color: COLORS.softGold, fontSize: sf(12), fontWeight: '700' },
  footer: { paddingHorizontal: s(14), paddingVertical: sv(10), minHeight: sv(60), justifyContent: 'center' },
  footerSpacer: { height: sv(40) },
  viewers: { flexDirection: 'row', alignItems: 'center', gap: s(6), alignSelf: 'flex-start', padding: s(6) },
  viewersText: { color: COLORS.white, fontSize: sf(14), fontWeight: '800' },
  replyRow: { flexDirection: 'row', alignItems: 'center', gap: s(10) },
  likeIcon: { marginLeft: s(10) },
  reactions: {
    flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: s(6),
    paddingHorizontal: s(14), paddingTop: sv(6),
  },
  reaction: { width: s(52), height: s(52), alignItems: 'center', justifyContent: 'center', borderRadius: s(26) },
  reactionPressed: { backgroundColor: 'rgba(255,255,255,0.15)', transform: [{ scale: 1.15 }] },
  reactionText: { fontSize: sf(32) },
  notice: {
    position: 'absolute', alignSelf: 'center', top: '45%', backgroundColor: 'rgba(0,0,0,0.65)',
    borderRadius: s(18), paddingHorizontal: s(16), paddingVertical: sv(8),
  },
  noticeText: { color: COLORS.white, fontSize: sf(15), fontWeight: '800' },
  answerSheet: {
    position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: COLORS.darkCard2,
    borderTopLeftRadius: s(18), borderTopRightRadius: s(18), padding: s(16), paddingBottom: sv(20), gap: sv(10),
  },
  answerPrompt: { color: COLORS.white, fontSize: sf(16), fontWeight: '900' },
  answerFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  answerHint: { color: COLORS.textDim, fontSize: sf(12), flex: 1 },
  answerCancel: { color: COLORS.softGold, fontSize: sf(13), fontWeight: '800' },
  replyInput: {
    flex: 1, color: COLORS.white, fontSize: sf(14), borderWidth: 1, borderColor: 'rgba(255,255,255,0.4)', borderRadius: s(22),
    paddingHorizontal: s(16), paddingVertical: Platform.OS === 'ios' ? sv(11) : sv(7),
  },
});
