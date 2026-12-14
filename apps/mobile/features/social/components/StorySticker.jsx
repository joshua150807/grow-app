import { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { sf } from '../../../constants/layout';
import { countdownParts, linkHost, pollPercentages } from '../utils/storyState';

/**
 * S17b stickers (time, @mention, poll, question). Sizes follow the story box, so a sticker looks
 * the same in the editor and in the viewer on every screen.
 *
 * `interaction` exists only in the viewer: { poll, question, isOwn, onVote, onAnswer, onMention, onOpenResults }.
 * Without it (editor, highlights preview) the stickers are plain pictures.
 */
export default function StorySticker({ overlay, boxWidth, interaction = null }) {
  const unit = Math.max(1, boxWidth / 100);
  switch (overlay.type) {
    case 'time': return <TimeSticker overlay={overlay} unit={unit} />;
    case 'mention': return <MentionSticker overlay={overlay} unit={unit} interaction={interaction} />;
    case 'poll': return <PollSticker overlay={overlay} unit={unit} interaction={interaction} />;
    case 'question': return <QuestionSticker overlay={overlay} unit={unit} interaction={interaction} />;
    // S22b
    case 'hashtag': return <PillSticker icon={null} text={`#${overlay.tag}`} unit={unit} />;
    case 'location': return <LocationSticker overlay={overlay} unit={unit} interaction={interaction} />;
    case 'link': return <LinkSticker overlay={overlay} unit={unit} interaction={interaction} />;
    case 'countdown': return <CountdownSticker overlay={overlay} unit={unit} />;
    case 'quiz': return <QuizSticker overlay={overlay} unit={unit} interaction={interaction} />;
    case 'slider': return <SliderSticker overlay={overlay} unit={unit} interaction={interaction} />;
    default: return null;
  }
}

function TimeSticker({ overlay, unit }) {
  if (overlay.style === 'pill') {
    return (
      <View style={[styles.timePill, { paddingHorizontal: unit * 3.5, paddingVertical: unit * 1.6, borderRadius: unit * 6 }]}>
        <Ionicons name="time-outline" size={sf(unit * 5)} color={COLORS.white} />
        <Text style={[styles.timePillText, { fontSize: sf(unit * 5.5) }]}>{overlay.label}</Text>
      </View>
    );
  }
  return <Text style={[styles.timeDigital, { fontSize: sf(unit * 13) }]}>{overlay.label}</Text>;
}

function MentionSticker({ overlay, unit, interaction }) {
  const content = (
    <View style={[styles.mention, { paddingHorizontal: unit * 3.5, paddingVertical: unit * 1.8, borderRadius: unit * 2.5 }]}>
      <Text style={[styles.mentionText, { fontSize: sf(unit * 6) }]} numberOfLines={1}>@{overlay.username.toUpperCase()}</Text>
    </View>
  );
  if (!interaction?.onMention) return content;
  return (
    <Pressable onPress={() => interaction.onMention(overlay.userId, overlay.username)} accessibilityRole="link" accessibilityLabel={`Profil von @${overlay.username} öffnen`}>
      {content}
    </Pressable>
  );
}

function PollSticker({ overlay, unit, interaction }) {
  const state = interaction?.poll ?? null;
  const results = interaction?.isOwn ? state?.results ?? null : null;
  const myVote = state?.myVote ?? null;
  const canVote = Boolean(interaction?.onVote) && !interaction?.isOwn && myVote === null && interaction?.active !== false;
  const percentages = results ? pollPercentages(results.counts) : null;
  const width = unit * 70;

  const card = (
    <View style={[styles.card, { width, borderRadius: unit * 4, padding: unit * 3.5 }]}>
      {overlay.question ? (
        <Text style={[styles.pollQuestion, { fontSize: sf(unit * 5.2), marginBottom: unit * 2.5 }]}>{overlay.question}</Text>
      ) : null}
      {overlay.options.map((option, index) => {
        const chosen = myVote === index;
        const percent = percentages?.[index] ?? null;
        const row = (
          <View style={[styles.pollOption, chosen && styles.pollOptionChosen, { borderRadius: unit * 2.5, paddingVertical: unit * 2.4, paddingHorizontal: unit * 3, marginTop: index ? unit * 1.8 : 0 }]}>
            {percent !== null ? <View style={[styles.pollBar, { width: `${percent}%`, borderRadius: unit * 2.5 }]} /> : null}
            <Text style={[styles.pollOptionText, chosen && styles.pollOptionTextChosen, { fontSize: sf(unit * 4.6) }]} numberOfLines={1}>{option}</Text>
            {percent !== null ? <Text style={[styles.pollPercent, { fontSize: sf(unit * 4.2) }]}>{percent}%</Text> : null}
            {chosen ? <Ionicons name="checkmark-circle" size={sf(unit * 5)} color={COLORS.background} /> : null}
          </View>
        );
        if (!canVote) return <View key={`${index}-${option}`}>{row}</View>;
        return (
          <Pressable
            key={`${index}-${option}`}
            onPress={() => interaction.onVote(index)}
            style={({ pressed }) => pressed && styles.pressed}
            accessibilityRole="button"
            accessibilityLabel={`Für „${option}“ abstimmen`}
          >
            {row}
          </Pressable>
        );
      })}
      {results ? (
        <Text style={[styles.cardFooter, { fontSize: sf(unit * 3.6), marginTop: unit * 2.2 }]}>
          {results.total === 1 ? '1 Stimme' : `${results.total} Stimmen`} · Ergebnisse ansehen
        </Text>
      ) : myVote !== null ? (
        <Text style={[styles.cardFooter, { fontSize: sf(unit * 3.6), marginTop: unit * 2.2 }]}>Abgestimmt ✓</Text>
      ) : null}
    </View>
  );
  if (results && interaction?.onOpenResults) {
    return (
      <Pressable onPress={() => interaction.onOpenResults('poll')} accessibilityRole="button" accessibilityLabel="Umfrage-Ergebnisse ansehen">
        {card}
      </Pressable>
    );
  }
  return card;
}

function QuestionSticker({ overlay, unit, interaction }) {
  const state = interaction?.question ?? null;
  const isOwn = interaction?.isOwn === true;
  const canAnswer = Boolean(interaction?.onAnswer) && !isOwn && state?.canAnswer === true;
  const answered = !isOwn && (state?.myAnswerCount ?? 0) > 0;
  const width = unit * 70;

  let footer = 'Antwort eingeben …';
  if (isOwn && state) footer = state.answerCount === 1 ? '1 Antwort ansehen' : `${state.answerCount ?? 0} Antworten ansehen`;
  else if (answered && !canAnswer) footer = 'Antwort gesendet ✓';

  const card = (
    <View style={[styles.card, { width, borderRadius: unit * 4, overflow: 'hidden' }]}>
      <View style={[styles.questionHead, { padding: unit * 3.5 }]}>
        <Text style={[styles.questionPrompt, { fontSize: sf(unit * 5.2) }]}>{overlay.prompt}</Text>
      </View>
      <View style={[styles.questionInput, { margin: unit * 3, borderRadius: unit * 2.5, paddingVertical: unit * 2.6, paddingHorizontal: unit * 3 }]}>
        <Text style={[styles.questionInputText, (isOwn || answered) && styles.questionInputStrong, { fontSize: sf(unit * 4.2) }]}>
          {footer}
        </Text>
      </View>
    </View>
  );
  if (isOwn && interaction?.onOpenResults) {
    return (
      <Pressable onPress={() => interaction.onOpenResults('answers')} accessibilityRole="button" accessibilityLabel="Antworten ansehen">
        {card}
      </Pressable>
    );
  }
  if (canAnswer) {
    return (
      <Pressable onPress={() => interaction.onAnswer(overlay.prompt)} accessibilityRole="button" accessibilityLabel={`Frage beantworten: ${overlay.prompt}`}>
        {card}
      </Pressable>
    );
  }
  return card;
}

/** S22b: white pill with gold text (hashtag, location, link). */
function PillSticker({ icon, text, unit }) {
  return (
    <View style={[styles.pill, { paddingHorizontal: unit * 3.5, paddingVertical: unit * 1.8, borderRadius: unit * 2.5, gap: unit * 1.2 }]}>
      {icon ? <Ionicons name={icon} size={sf(unit * 5.4)} color={GOLD_INK} /> : null}
      <Text style={[styles.pillText, { fontSize: sf(unit * 5.6) }]} numberOfLines={1}>{text}</Text>
    </View>
  );
}

function LocationSticker({ overlay, unit, interaction }) {
  const content = <PillSticker icon="location-sharp" text={overlay.name.toUpperCase()} unit={unit} />;
  if (!interaction?.onLocation) return content;
  return (
    <Pressable onPress={() => interaction.onLocation(overlay)} accessibilityRole="button" accessibilityLabel={`Standort ${overlay.name}${overlay.locality ? `, ${overlay.locality}` : ''}`}>
      {content}
    </Pressable>
  );
}

function LinkSticker({ overlay, unit, interaction }) {
  const host = linkHost(overlay.url);
  const content = <PillSticker icon="link" text={(overlay.label || host).toUpperCase()} unit={unit} />;
  if (!interaction?.onLink) return content;
  return (
    <Pressable onPress={() => interaction.onLink(overlay.url)} accessibilityRole="link" accessibilityLabel={`Link öffnen: ${host}`}>
      {content}
    </Pressable>
  );
}

/** Ticks once a minute while the countdown is on screen. */
function useMinuteClock() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

function CountdownSticker({ overlay, unit }) {
  const now = useMinuteClock();
  const parts = countdownParts(overlay.endsAt, now);
  const cells = parts ? [[parts.days, 'Tage'], [parts.hours, 'Std.'], [parts.minutes, 'Min.']] : null;
  return (
    <View style={[styles.card, { width: unit * 66, borderRadius: unit * 4, padding: unit * 3.5 }]}>
      <Text style={[styles.countdownTitle, { fontSize: sf(unit * 5) }]} numberOfLines={2}>{overlay.title}</Text>
      {cells ? (
        <View style={[styles.countdownRow, { marginTop: unit * 2.5, gap: unit * 2 }]}>
          {cells.map(([value, label]) => (
            <View key={label} style={[styles.countdownCell, { borderRadius: unit * 2, paddingVertical: unit * 1.6 }]}>
              <Text style={[styles.countdownValue, { fontSize: sf(unit * 8) }]}>{String(value).padStart(2, '0')}</Text>
              <Text style={[styles.countdownLabel, { fontSize: sf(unit * 3.2) }]}>{label}</Text>
            </View>
          ))}
        </View>
      ) : (
        <Text style={[styles.countdownDone, { fontSize: sf(unit * 5), marginTop: unit * 2 }]}>Beendet</Text>
      )}
    </View>
  );
}

const LETTERS = ['A', 'B', 'C', 'D'];

function QuizSticker({ overlay, unit, interaction }) {
  const state = interaction?.quiz ?? null;
  const isOwn = interaction?.isOwn === true;
  const myAnswer = isOwn ? null : state?.myAnswer ?? null;
  // Editor: the layer knows the answer. Viewer: only after answering (or as the author).
  const correct = interaction ? state?.correct ?? overlay.correct ?? null : overlay.correct;
  const reveal = !interaction || isOwn || myAnswer !== null;
  const canAnswer = Boolean(interaction?.onQuiz) && !isOwn && myAnswer === null && interaction?.active !== false;
  const percentages = isOwn && state?.results ? pollPercentages(state.results.counts) : null;

  const card = (
    <View style={[styles.card, { width: unit * 70, borderRadius: unit * 4, overflow: 'hidden' }]}>
      <View style={[styles.quizHead, { padding: unit * 3.2 }]}>
        <Text style={[styles.quizQuestion, { fontSize: sf(unit * 5.2) }]}>{overlay.question || 'Quiz'}</Text>
      </View>
      <View style={{ padding: unit * 3 }}>
        {overlay.options.map((option, index) => {
          const right = reveal && correct === index;
          const wrong = reveal && myAnswer === index && correct !== index;
          const row = (
            <View style={[styles.quizOption, right && styles.quizRight, wrong && styles.quizWrong, { borderRadius: unit * 6, padding: unit * 1.6, marginTop: index ? unit * 1.8 : 0, gap: unit * 2 }]}>
              <View style={[styles.quizLetter, (right || wrong) && styles.quizLetterOn, { width: unit * 7, height: unit * 7, borderRadius: unit * 3.5 }]}>
                {right ? <Ionicons name="checkmark" size={sf(unit * 4.6)} color={COLORS.closeFriends} />
                  : wrong ? <Ionicons name="close" size={sf(unit * 4.6)} color="#E5484D" />
                    : <Text style={[styles.quizLetterText, { fontSize: sf(unit * 3.8) }]}>{LETTERS[index]}</Text>}
              </View>
              <Text style={[styles.quizOptionText, (right || wrong) && styles.quizOptionTextOn, { fontSize: sf(unit * 4.6) }]} numberOfLines={1}>{option}</Text>
              {percentages ? <Text style={[styles.quizPercent, right && styles.quizOptionTextOn, { fontSize: sf(unit * 4) }]}>{percentages[index]}%</Text> : null}
            </View>
          );
          if (!canAnswer) return <View key={`${index}-${option}`}>{row}</View>;
          return (
            <Pressable key={`${index}-${option}`} onPress={() => interaction.onQuiz(index)} style={({ pressed }) => pressed && styles.pressed} accessibilityRole="button" accessibilityLabel={`Antwort ${LETTERS[index]}: ${option}`}>
              {row}
            </Pressable>
          );
        })}
        {isOwn && state?.results ? (
          <Text style={[styles.cardFooter, { fontSize: sf(unit * 3.6), marginTop: unit * 2.2 }]}>
            {state.results.total === 1 ? '1 Antwort' : `${state.results.total} Antworten`} · Ergebnisse ansehen
          </Text>
        ) : null}
      </View>
    </View>
  );
  if (isOwn && interaction?.onOpenResults) {
    return <Pressable onPress={() => interaction.onOpenResults('quiz')} accessibilityRole="button" accessibilityLabel="Quiz-Ergebnisse ansehen">{card}</Pressable>;
  }
  return card;
}

function SliderSticker({ overlay, unit, interaction }) {
  const state = interaction?.slider ?? null;
  const isOwn = interaction?.isOwn === true;
  const answered = !isOwn && state?.myValue !== null && state?.myValue !== undefined;
  const canSlide = Boolean(interaction?.onSlide) && !isOwn && !answered && interaction?.active !== false;
  const [drag, setDrag] = useState(null);
  const trackWidth = unit * 58;
  const latest = useRef({ canSlide, trackWidth, interaction });
  latest.current = { canSlide, trackWidth, interaction };

  const responder = useMemo(() => {
    const valueAt = (x) => Math.round(Math.min(1, Math.max(0, x / latest.current.trackWidth)) * 100);
    return PanResponder.create({
      onStartShouldSetPanResponder: () => latest.current.canSlide,
      onMoveShouldSetPanResponder: () => latest.current.canSlide,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (event) => {
        latest.current.interaction?.onSlideStart?.();
        setDrag(valueAt(event.nativeEvent.locationX));
      },
      onPanResponderMove: (event) => setDrag(valueAt(event.nativeEvent.locationX)),
      onPanResponderRelease: (event) => {
        const value = valueAt(event.nativeEvent.locationX);
        setDrag(null);
        latest.current.interaction?.onSlide?.(value);
      },
      onPanResponderTerminate: () => {
        setDrag(null);
        latest.current.interaction?.onSlideCancel?.();
      },
    });
  }, []);

  const value = drag ?? (answered ? state.myValue : isOwn ? state?.average ?? 0 : 0);
  const average = (answered || isOwn) && state?.average !== null && state?.average !== undefined ? state.average : null;
  const emojiSize = sf(unit * (drag !== null ? 10 + drag / 14 : 9));

  const card = (
    <View style={[styles.card, { width: unit * 70, borderRadius: unit * 4, padding: unit * 4 }]}>
      {overlay.question ? <Text style={[styles.pollQuestion, { fontSize: sf(unit * 5.2), marginBottom: unit * 3 }]}>{overlay.question}</Text> : null}
      <View
        style={[styles.sliderTrackArea, { width: trackWidth, height: unit * 12 }]}
        {...(canSlide ? responder.panHandlers : {})}
        accessibilityRole={canSlide ? 'adjustable' : undefined}
        accessibilityLabel={canSlide ? 'Emoji-Regler, zum Antworten ziehen' : undefined}
      >
        <View pointerEvents="none" style={[styles.sliderTrack, { height: unit * 2.2, borderRadius: unit * 1.1 }]}>
          <View style={[styles.sliderFill, { width: `${value}%`, borderRadius: unit * 1.1 }]} />
        </View>
        {average !== null ? (
          <View pointerEvents="none" style={[styles.sliderAverage, { left: `${average}%`, width: unit * 5, height: unit * 5, borderRadius: unit * 2.5, marginLeft: -unit * 2.5, marginTop: -unit * 2.5 }]} />
        ) : null}
        <Text pointerEvents="none" style={[styles.sliderEmoji, { left: `${value}%`, fontSize: emojiSize, lineHeight: emojiSize * 1.25, marginLeft: -emojiSize * 0.6, marginTop: -emojiSize * 0.65 }]}>{overlay.emoji}</Text>
      </View>
      {isOwn && state ? (
        <Text style={[styles.cardFooter, { fontSize: sf(unit * 3.6), marginTop: unit * 2 }]}>
          {state.count === 1 ? '1 Antwort' : `${state.count ?? 0} Antworten`}{average !== null && state.count ? ` · Ø ${average} %` : ''} · Ansehen
        </Text>
      ) : answered ? (
        <Text style={[styles.cardFooter, { fontSize: sf(unit * 3.6), marginTop: unit * 2 }]}>Durchschnitt {average ?? state.myValue} %</Text>
      ) : null}
    </View>
  );
  if (isOwn && interaction?.onOpenResults) {
    return <Pressable onPress={() => interaction.onOpenResults('slider')} accessibilityRole="button" accessibilityLabel="Regler-Antworten ansehen">{card}</Pressable>;
  }
  return card;
}

/**
 * S22h: gold for text and icons on white stickers. The light brand gold (#E7C98A) has only about
 * 1.6:1 contrast on white, so @, place, link and hashtag stickers looked like empty white boxes;
 * this darker gold has about 5:1.
 */
export const GOLD_INK = '#8A6A2E';

const shadow = { textShadowColor: 'rgba(0,0,0,0.55)', textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 6 };

const styles = StyleSheet.create({
  timeDigital: { color: COLORS.white, fontWeight: '900', letterSpacing: 1, fontVariant: ['tabular-nums'], ...shadow },
  timePill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(0,0,0,0.55)' },
  timePillText: { color: COLORS.white, fontWeight: '800', fontVariant: ['tabular-nums'] },
  mention: { backgroundColor: COLORS.white },
  mentionText: { color: GOLD_INK, fontWeight: '900', letterSpacing: 0.4 },
  card: { backgroundColor: COLORS.white, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 4 },
  pollQuestion: { color: '#111111', fontWeight: '900', textAlign: 'center' },
  pollOption: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#F1F1F1', overflow: 'hidden' },
  pollOptionChosen: { backgroundColor: COLORS.gold },
  pollBar: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: 'rgba(231,201,138,0.55)' },
  pollOptionText: { flex: 1, color: '#111111', fontWeight: '800', textAlign: 'center' },
  pollOptionTextChosen: { color: COLORS.background },
  pollPercent: { color: '#111111', fontWeight: '900' },
  cardFooter: { color: '#6B6B6B', fontWeight: '700', textAlign: 'center' },
  questionHead: { backgroundColor: COLORS.gold },
  questionPrompt: { color: COLORS.background, fontWeight: '900', textAlign: 'center' },
  questionInput: { backgroundColor: '#F1F1F1' },
  questionInputText: { color: '#8A8A8A', fontWeight: '600', textAlign: 'center' },
  questionInputStrong: { color: '#111111', fontWeight: '800' },
  pressed: { opacity: 0.75 },
  pill: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.white },
  pillText: { color: GOLD_INK, fontWeight: '900', letterSpacing: 0.4, flexShrink: 1 },
  countdownTitle: { color: '#111111', fontWeight: '900', textAlign: 'center' },
  countdownRow: { flexDirection: 'row' },
  countdownCell: { flex: 1, alignItems: 'center', backgroundColor: '#F1F1F1' },
  countdownValue: { color: '#111111', fontWeight: '900', fontVariant: ['tabular-nums'] },
  countdownLabel: { color: '#6B6B6B', fontWeight: '700' },
  countdownDone: { color: GOLD_INK, fontWeight: '900', textAlign: 'center' },
  quizHead: { backgroundColor: '#1B1B1D' },
  quizQuestion: { color: COLORS.white, fontWeight: '900', textAlign: 'center' },
  quizOption: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.white, borderWidth: 1, borderColor: '#DADADA' },
  quizRight: { backgroundColor: COLORS.closeFriends, borderColor: COLORS.closeFriends },
  quizWrong: { backgroundColor: '#E5484D', borderColor: '#E5484D' },
  quizLetter: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#DADADA' },
  quizLetterOn: { backgroundColor: COLORS.white, borderColor: COLORS.white },
  quizLetterText: { color: '#6B6B6B', fontWeight: '800' },
  quizOptionText: { flex: 1, color: '#111111', fontWeight: '800' },
  quizOptionTextOn: { color: COLORS.white },
  quizPercent: { color: '#111111', fontWeight: '900' },
  sliderTrackArea: { alignSelf: 'center', justifyContent: 'center' },
  sliderTrack: { backgroundColor: '#E6E6E6', overflow: 'hidden' },
  sliderFill: { height: '100%', backgroundColor: COLORS.gold },
  sliderAverage: { position: 'absolute', top: '50%', backgroundColor: COLORS.white, borderWidth: 2, borderColor: COLORS.gold },
  sliderEmoji: { position: 'absolute', top: '50%' },
});
