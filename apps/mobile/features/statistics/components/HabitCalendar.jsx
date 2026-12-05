import { StyleSheet, Text, View } from 'react-native';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import { parseDateKey } from '../utils/periodUtils';

const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const STATUS_LABELS = {
  done: 'erledigt',
  missed: 'verpasst',
  open: 'heute offen',
  not_due: 'nicht fällig',
  future: 'noch nicht',
  before_start: 'vor dem Start',
};

function mondayIndex(key) {
  const date = parseDateKey(key);
  if (!date) return 0;
  const day = new Date(Date.UTC(date.year, date.month - 1, date.day, 12)).getUTCDay();
  return day === 0 ? 6 : day - 1;
}

/** Week or month grid of one habit with a dot per day (done, missed, open today, not due). */
export default function HabitCalendar({ days }) {
  if (!Array.isArray(days) || days.length === 0) return null;
  const leading = mondayIndex(days[0].date);
  const cells = [...Array.from({ length: leading }, () => null), ...days];

  return (
    <View style={styles.wrapper}>
      {days.length > 7 ? (
        <View style={styles.row}>
          {WEEKDAYS.map((weekday) => <Text key={weekday} style={styles.weekday}>{weekday}</Text>)}
        </View>
      ) : null}
      <View style={styles.grid}>
        {cells.map((cell, index) => {
          if (!cell) return <View key={`empty-${index}`} style={styles.cell} />;
          const day = parseDateKey(cell.date)?.day;
          return (
            <View
              key={cell.date}
              style={styles.cell}
              accessible
              accessibilityLabel={`${day}.: ${STATUS_LABELS[cell.status] ?? ''}`}
            >
              {days.length <= 7 ? <Text style={styles.inlineWeekday}>{WEEKDAYS[mondayIndex(cell.date)]}</Text> : null}
              <View style={[styles.dot, styles[cell.status] ?? styles.not_due]} />
            </View>
          );
        })}
      </View>
    </View>
  );
}

export function HabitCalendarLegend() {
  return (
    <View style={styles.legend}>
      {['done', 'missed', 'open', 'not_due'].map((status) => (
        <View key={status} style={styles.legendItem}>
          <View style={[styles.legendDot, styles[status]]} />
          <Text style={styles.legendText}>{STATUS_LABELS[status]}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { marginTop: sv(8) },
  row: { flexDirection: 'row' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, alignItems: 'center', paddingVertical: sv(4) },
  weekday: { width: `${100 / 7}%`, textAlign: 'center', color: COLORS.textMuted, fontSize: sf(10.5), marginBottom: sv(3) },
  inlineWeekday: { color: COLORS.textMuted, fontSize: sf(10.5), marginBottom: sv(3) },
  dot: { width: s(14), height: s(14), borderRadius: s(7) },
  done: { backgroundColor: COLORS.gold },
  missed: { borderWidth: 1.5, borderColor: COLORS.error, backgroundColor: 'transparent' },
  open: { borderWidth: 1.5, borderColor: COLORS.gold, backgroundColor: 'transparent' },
  not_due: { backgroundColor: 'rgba(255,255,255,0.08)' },
  future: { backgroundColor: 'transparent', borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)' },
  before_start: { backgroundColor: 'transparent' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: s(12), marginTop: sv(8) },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: s(5) },
  legendDot: { width: s(10), height: s(10), borderRadius: s(5) },
  legendText: { color: COLORS.textMuted, fontSize: sf(11.5) },
});
