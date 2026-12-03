import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import PressableScale from '../../../../components/ui/PressableScale';
import { triggerHaptic } from '../../../../lib/haptics';
import { s, sv, sf } from '../../../../constants/layout';
import { DragHandle, expandedCardStyle } from '../../components/DragHandle';

export function GoalItem({ goal, onToggle, onDelete, onEdit, dragProps = null, isDragging = false }) {
  // Open goals in a sortable list: hold to move, hold and release to edit (handled by the list).
  // Completed goals keep the plain hold-to-edit.
  const canDrag = !goal.completed && Boolean(dragProps);
  const handleToggle = () => {
    void triggerHaptic(goal.completed ? 'selection' : 'success');
    onToggle(goal.id, goal.completed);
  };

  return (
    <Pressable
      style={[
        styles.goalCard,
        goal.completed && styles.goalCardDone,
        canDrag && isDragging && expandedCardStyle(s(14)),
      ]}
      onPress={handleToggle}
      {...(canDrag ? dragProps : { onLongPress: () => onEdit?.(goal), delayLongPress: 280 })}
      pressRetentionOffset={{
        top: s(28),
        bottom: s(28),
        left: s(28),
        right: s(28),
      }}
    >
      <View style={styles.goalLeft}>
        <View style={[styles.checkbox, goal.completed && styles.checkboxDone]}>
          {goal.completed && (
            <Ionicons name="checkmark" size={s(13)} color={COLORS.black} />
          )}
        </View>

        <View style={styles.goalTextCol}>
          <Text
            style={[styles.goalTitle, goal.completed && styles.goalTitleDone]}
            numberOfLines={2}
          >
            {goal.name}
          </Text>

          {goal.deadline ? (
            <Text style={[styles.goalDeadline, goal.completed && styles.goalDeadlineDone]}>
              <Ionicons
                name="calendar-outline"
                size={sf(11)}
                color={goal.completed ? COLORS.textDim : COLORS.softGold}
              />
              {'  '}
              {goal.deadline}
            </Text>
          ) : null}
        </View>
      </View>

      {goal.completed && (
        <PressableScale
          style={styles.trashBtn}
          onPress={(event) => {
            event.stopPropagation();
            void triggerHaptic('medium');
            onDelete(goal.id);
          }}
          hitSlop={s(8)}
          activeScale={0.9}
          activeOpacity={0.78}
        >
          <Ionicons name="trash-outline" size={s(16)} color={COLORS.white} />
        </PressableScale>
      )}
      {canDrag && <DragHandle visible={isDragging} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  goalCard: {
    minHeight: sv(74),
    borderRadius: s(14),
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
    backgroundColor: 'rgba(12,10,14,0.74)',
    paddingHorizontal: s(14),
    paddingVertical: sv(12),
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: s(12),
  },
  goalCardDone: {
    backgroundColor: 'rgba(212,175,55,0.10)',
    borderColor: 'rgba(212,175,55,0.28)',
  },
  goalLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(12),
  },
  checkbox: {
    width: s(24),
    height: s(24),
    borderRadius: s(6),
    borderWidth: 1.5,
    borderColor: COLORS.goldBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxDone: {
    backgroundColor: COLORS.gold,
    borderColor: COLORS.gold,
  },
  goalTextCol: {
    flex: 1,
  },
  goalTitle: {
    color: COLORS.white,
    fontSize: sf(15),
    fontWeight: '800',
  },
  goalTitleDone: {
    color: COLORS.textDim,
    textDecorationLine: 'line-through',
  },
  goalDeadline: {
    marginTop: sv(5),
    color: COLORS.softGold,
    fontSize: sf(12),
    fontWeight: '700',
  },
  goalDeadlineDone: {
    color: COLORS.textDim,
  },
  trashBtn: {
    width: s(30),
    height: s(30),
    borderRadius: s(15),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
});
