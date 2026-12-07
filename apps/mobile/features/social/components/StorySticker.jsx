import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { sf } from '../../../constants/layout';
import { pollPercentages } from '../utils/storyState';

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

const shadow = { textShadowColor: 'rgba(0,0,0,0.55)', textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 6 };

const styles = StyleSheet.create({
  timeDigital: { color: COLORS.white, fontWeight: '900', letterSpacing: 1, fontVariant: ['tabular-nums'], ...shadow },
  timePill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(0,0,0,0.55)' },
  timePillText: { color: COLORS.white, fontWeight: '800', fontVariant: ['tabular-nums'] },
  mention: { backgroundColor: COLORS.white },
  mentionText: { color: COLORS.gold, fontWeight: '900', letterSpacing: 0.4 },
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
});
