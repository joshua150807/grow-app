import { Fragment, memo } from 'react';
import { StyleSheet, Text } from 'react-native';

import { COLORS } from '../../../constants/colors';
import { splitMentions } from '../utils/mentions';
import { openProfileByUsername } from '../utils/openProfile';

/**
 * Text pieces with tappable @names (S20). Render inside a parent <Text> so the line wraps
 * like normal text; `onMention` overrides opening the profile.
 */
function MentionText({ text, mentionStyle, onMention }) {
  return splitMentions(text).map((part, index) => (
    part.username ? (
      <Text
        key={index}
        style={[styles.mention, mentionStyle]}
        onPress={() => { if (onMention) onMention(part.username); else void openProfileByUsername(part.username); }}
        accessibilityRole="link"
        accessibilityLabel={`Profil von ${part.username}`}
      >
        {part.text}
      </Text>
    ) : (
      <Fragment key={index}>{part.text}</Fragment>
    )
  ));
}

export default memo(MentionText);

const styles = StyleSheet.create({
  mention: { color: COLORS.softGold, fontWeight: '700' },
});
