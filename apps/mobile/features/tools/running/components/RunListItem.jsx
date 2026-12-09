import { memo } from 'react';
import { Text, View } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s } from '../../../../constants/layout';
import { styles } from '../styles/runningStyles';
import { formatDistanceKm, formatDuration, formatPace, formatRunDate } from '../utils/runFormat';

function RunListItem({ run }) {
  const source = run.sourceAppName || (run.source === 'apple_health' ? 'Apple Health' : 'Health Connect');
  return (
    <View style={styles.runItem}>
      <View style={styles.runIcon}>
        <MaterialCommunityIcons name="run" size={s(20)} color={COLORS.gold} />
      </View>
      <View style={styles.runBody}>
        <View style={styles.runHeaderRow}>
          <Text style={styles.runDate}>{formatRunDate(run.startedAt)}</Text>
          <Text style={styles.runSource} numberOfLines={1}>{source}</Text>
        </View>
        <View style={styles.runStatsRow}>
          <View style={styles.runStat}>
            <Text style={styles.runStatValue}>{formatDistanceKm(run.distanceMeters)}</Text>
            <Text style={styles.runStatLabel}>Distanz</Text>
          </View>
          <View style={styles.runStat}>
            <Text style={styles.runStatValue}>{formatDuration(run.durationSeconds)}</Text>
            <Text style={styles.runStatLabel}>Zeit</Text>
          </View>
          <View style={styles.runStat}>
            <Text style={styles.runStatValue}>{formatPace(run.paceSecondsPerKm)}</Text>
            <Text style={styles.runStatLabel}>Pace</Text>
          </View>
        </View>
        {run.trainingDayName || run.trainingUnitName ? (
          <View style={styles.runBadge}>
            <Ionicons name="checkmark-circle" size={s(13)} color={COLORS.mutedGold} />
            <Text style={styles.runBadgeText} numberOfLines={1}>{run.trainingDayName || run.trainingUnitName}</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

export default memo(RunListItem);
