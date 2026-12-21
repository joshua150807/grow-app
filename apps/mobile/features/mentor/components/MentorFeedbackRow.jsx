import { Ionicons } from '@expo/vector-icons';
import React, { memo } from 'react';
import { Pressable, Text, View } from 'react-native';

import { COLORS } from '../../../constants/colors';
import { MENTOR_FEEDBACK_REASONS } from '../services/mentorNormalizers';
import { mentorStyles as styles } from '../styles/mentorStyles';

/**
 * P4c: thumbs up/down under a stored mentor reply. Tapping the active thumb again removes
 * the rating. After a thumbs down the user can pick an optional reason (fixed list).
 */
function MentorFeedbackRow({ messageId, feedback, pending, onChange }) {
  const rating = feedback?.rating ?? null;
  const reason = feedback?.reason ?? null;

  const rate = (next) => {
    if (pending) return;
    onChange(messageId, { rating: rating === next ? null : next, reason: null });
  };
  const pickReason = (next) => {
    if (pending) return;
    onChange(messageId, { rating: 'down', reason: reason === next ? null : next });
  };

  return (
    <View style={styles.feedbackWrap}>
      <View style={styles.feedbackRow}>
        <Pressable
          onPress={() => rate('up')}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Hilfreiche Antwort"
          accessibilityState={{ selected: rating === 'up', disabled: pending }}
          style={styles.feedbackButton}
        >
          <Ionicons
            name={rating === 'up' ? 'thumbs-up' : 'thumbs-up-outline'}
            size={15}
            color={rating === 'up' ? COLORS.softGold : COLORS.textFaint}
          />
        </Pressable>
        <Pressable
          onPress={() => rate('down')}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Antwort nicht hilfreich"
          accessibilityState={{ selected: rating === 'down', disabled: pending }}
          style={styles.feedbackButton}
        >
          <Ionicons
            name={rating === 'down' ? 'thumbs-down' : 'thumbs-down-outline'}
            size={15}
            color={rating === 'down' ? COLORS.softGold : COLORS.textFaint}
          />
        </Pressable>
        {rating ? <Text style={styles.feedbackThanks}>Danke für dein Feedback</Text> : null}
      </View>
      {rating === 'down' ? (
        <View style={styles.feedbackReasons}>
          {MENTOR_FEEDBACK_REASONS.map((option) => (
            <Pressable
              key={option.value}
              onPress={() => pickReason(option.value)}
              accessibilityRole="button"
              accessibilityState={{ selected: reason === option.value, disabled: pending }}
              style={[styles.feedbackChip, reason === option.value && styles.feedbackChipActive]}
            >
              <Text style={[styles.feedbackChipText, reason === option.value && styles.feedbackChipTextActive]}>
                {option.label}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export default memo(MentorFeedbackRow);
