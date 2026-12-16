import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s, sv, sf } from '../../../../constants/layout';
import PressableScale from '../../../../components/ui/PressableScale';
import { triggerHaptic } from '../../../../lib/haptics';
import { DragHandle, expandedCardStyle } from '../../components/DragHandle';

// Deleting is destructive, so the trash button always asks once before calling onDelete.
export function confirmHabitDelete(habit, onDelete, alert = (...args) => Alert.alert(...args)) {
  if (!habit?.id || typeof onDelete !== 'function') return;
  void triggerHaptic('medium');
  const name = typeof habit.name === 'string' && habit.name.trim() ? `„${habit.name.trim()}“` : 'diese Gewohnheit';
  alert(
    'Gewohnheit löschen?',
    `Willst du ${name} wirklich löschen?`,
    [
      { text: 'Abbrechen', style: 'cancel' },
      { text: 'Löschen', style: 'destructive', onPress: () => onDelete(habit.id) },
    ],
  );
}

export function HabitItem({
  habit,
  selectedDay,
  done,
  onToggle,
  onDelete,
  onEdit,
  onOpenLinkedTool,
  showActions = true,
  dragProps = null,
  isEditing = false,
  locked = false,
}) {
  // Holding the card or the check starts moving the habit (only open habits in a sortable list).
  const canDrag = !done && Boolean(dragProps);
  const hasLinkedTool = Boolean(habit.linked_tool_route && habit.linked_tool_title);

  // A locked habit (a future day) can't be ticked yet; the tap still reaches onToggle so the
  // screen can explain why, and an already ticked one can still be un-ticked.
  const isLocked = locked && !done;

  const handleToggle = () => {
    void triggerHaptic(done || isLocked ? 'selection' : 'light');
    onToggle(habit.id);
  };

  return (
    <View
      style={[
        styles.habitCard,
        hasLinkedTool ? styles.habitCardWithLinkedTool : styles.habitCardWithoutLinkedTool,
        done && styles.habitCardDone,
        canDrag && isEditing && expandedCardStyle(s(14)),
      ]}
    >
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={handleToggle}
        {...(canDrag ? dragProps : null)}
      />

      <View
        pointerEvents="box-none"
        style={[
          styles.habitMainRow,
          hasLinkedTool ? styles.habitMainRowWithLinkedTool : styles.habitMainRowWithoutLinkedTool,
        ]}
      >
        <View
          pointerEvents="box-none"
          style={[
            styles.habitLeft,
            hasLinkedTool ? styles.habitLeftWithLinkedTool : styles.habitLeftWithoutLinkedTool,
          ]}
        >
          <PressableScale
            style={styles.checkboxTapArea}
            activeScale={0.92}
            activeOpacity={0.86}
            onPress={handleToggle}
            {...(canDrag ? dragProps : null)}
            hitSlop={{ top: s(10), bottom: s(10), left: s(10), right: s(10) }}
            pressRetentionOffset={{ top: s(24), bottom: s(24), left: s(24), right: s(24) }}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: !!done }}
          >
            <View pointerEvents="none" style={[styles.checkbox, done && styles.checkboxDone, isLocked && styles.checkboxLocked]}>
              {done && (
                <Ionicons name="checkmark" size={s(13)} color={COLORS.black} />
              )}
              {isLocked && (
                <Ionicons name="lock-closed" size={s(11)} color={COLORS.textDim} />
              )}
            </View>
          </PressableScale>

          <View pointerEvents="box-none" style={styles.habitTextWrap}>
            <View pointerEvents="none" style={styles.habitTitlePressable}>
              <Text
                style={[styles.habitTitle, done && styles.habitTitleDone]}
                numberOfLines={2}
              >
                {habit.name}
              </Text>
            </View>

            {hasLinkedTool && (
              <Pressable
                style={styles.linkedToolButton}
                onPress={(event) => {
                  event.stopPropagation();
                  onOpenLinkedTool?.(habit);
                }}
                hitSlop={s(6)}
              >
                <Ionicons name="link-outline" size={s(13)} color={COLORS.gold} />
                <Text style={styles.linkedToolText} numberOfLines={1}>
                  {habit.linked_tool_title} öffnen
                </Text>
              </Pressable>
            )}
          </View>
        </View>

        <View pointerEvents="box-none" style={styles.habitRight}>
          <View pointerEvents="none" style={styles.habitDayDots}>
            {habit.days.map((day) => (
              <View
                key={day}
                style={[
                  styles.dayDot,
                  day === selectedDay && styles.dayDotActive,
                ]}
              />
            ))}
          </View>

          {showActions && <View pointerEvents="box-none" style={styles.actionRow}>
            <PressableScale
              style={styles.actionBtn}
              activeScale={0.92}
              activeOpacity={0.84}
              onPress={() => onEdit?.(habit)}
              hitSlop={s(8)}
            >
              <Ionicons name="create-outline" size={s(17)} color={COLORS.gold} />
            </PressableScale>

            <PressableScale
              style={styles.trashBtn}
              activeScale={0.92}
              activeOpacity={0.82}
              onPress={() => confirmHabitDelete(habit, onDelete)}
              hitSlop={s(8)}
              accessibilityRole="button"
              accessibilityLabel="Gewohnheit löschen"
            >
              <Ionicons name="trash-outline" size={s(16)} color={COLORS.white} />
            </PressableScale>
          </View>}
        </View>
      </View>
      {canDrag && <DragHandle visible={isEditing} />}
    </View>
  );
}

const styles = StyleSheet.create({
  habitCard: {
    minHeight: sv(70),
    borderRadius: s(14),
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
    backgroundColor: 'rgba(10,10,12,0.72)',
    paddingHorizontal: s(14),
    paddingVertical: sv(12),
  },
  habitCardWithoutLinkedTool: {
    justifyContent: 'center',
  },
  habitCardWithLinkedTool: {
    justifyContent: 'center',
    minHeight: sv(88),
  },
  habitCardDone: {
    backgroundColor: 'rgba(212,175,55,0.08)',
    borderColor: 'rgba(212,175,55,0.28)',
  },
  habitMainRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: s(12),
  },
  habitMainRowWithoutLinkedTool: {
    alignItems: 'center',
  },
  habitMainRowWithLinkedTool: {
    alignItems: 'flex-start',
  },
  habitLeft: {
    flex: 1,
    flexDirection: 'row',
    gap: s(12),
  },
  habitLeftWithoutLinkedTool: {
    alignItems: 'center',
  },
  habitLeftWithLinkedTool: {
    alignItems: 'flex-start',
  },
  checkboxTapArea: {
    width: s(44),
    height: s(44),
    marginVertical: sv(-10),
    marginRight: s(-7),
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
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
  checkboxLocked: {
    opacity: 0.6,
  },
  habitTextWrap: {
    flex: 1,
  },
  habitTitlePressable: {
    borderRadius: s(10),
    paddingVertical: sv(3),
  },
  habitTitlePressed: {
    opacity: 0.72,
  },
  habitTitle: {
    color: COLORS.white,
    fontSize: sf(15),
    fontWeight: '800',
  },
  habitTitleDone: {
    color: COLORS.textDim,
    textDecorationLine: 'line-through',
  },
  linkedToolButton: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(5),
    marginTop: sv(7),
    paddingHorizontal: s(9),
    paddingVertical: sv(5),
    borderRadius: s(999),
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.32)',
    backgroundColor: 'rgba(212,175,55,0.08)',
  },
  linkedToolText: {
    maxWidth: s(160),
    color: COLORS.softGold,
    fontSize: sf(11),
    fontWeight: '800',
  },
  habitRight: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: sv(8),
  },
  habitDayDots: {
    flexDirection: 'row',
    gap: s(4),
  },
  dayDot: {
    width: s(5),
    height: s(5),
    borderRadius: s(999),
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  dayDotActive: {
    backgroundColor: COLORS.gold,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(8),
  },
  actionBtn: {
    width: s(28),
    height: s(28),
    borderRadius: s(14),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(212,175,55,0.10)',
  },
  trashBtn: {
    width: s(28),
    height: s(28),
    borderRadius: s(14),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
});
