import { useCallback, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import ToolStateCard from '../../../components/ui/ToolStateCard';
import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import ErrorBanner from '../components/ErrorBanner';
import FriendPicker from '../components/FriendPicker';
import SegmentedControl from '../components/SegmentedControl';
import GoldButton from '../components/ui/GoldButton';
import SectionHeader from '../components/ui/SectionHeader';
import TitleBar from '../components/ui/TitleBar';
import { useFriendList } from '../hooks/useFriendList';
import { useMountedRef } from '../hooks/useMountedRef';
import { createChallenge } from '../services/challengeApi';
import { createAdminChallenge } from '../../admin/services/adminChallenges';
import { communityStyles } from '../styles/communityStyles';
import {
  CHALLENGE_METRICS,
  DURATION_OPTIONS,
  MAX_CHALLENGE_PEOPLE,
  TARGET_PRESETS,
  TARGET_RANGES,
  MAX_OFFICIAL_START_DELAY_DAYS,
  challengeRewardPoints,
  defaultTarget,
  formatGoal,
  formatMetricValue,
  formatShortDate,
  getMetric,
  localDate,
  startOptions,
  weekdayLabel,
  stepTarget,
  suggestTitle,
} from '../utils/challengeFormat';
import { getCommunityErrorMessage } from '../utils/communityErrors';

const MAX_INVITEES = MAX_CHALLENGE_PEOPLE - 1;

function Chip({ label, selected, onPress, accessibilityLabel }) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, selected && styles.chipSelected]}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={accessibilityLabel ?? label}
    >
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </Pressable>
  );
}

function StepButton({ icon, onPress, disabled, label }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={s(6)} style={[styles.stepButton, disabled && styles.stepButtonDisabled]} accessibilityRole="button" accessibilityLabel={label}>
      <Ionicons name={icon} size={s(20)} color={COLORS.gold} />
    </Pressable>
  );
}

const ADMIN_START_PRESETS = [
  { offset: 0, label: 'Heute' },
  { offset: 1, label: 'Morgen' },
  { offset: 7, label: 'In 1 Woche' },
  { offset: 14, label: 'In 2 Wochen' },
  { offset: 30, label: 'In 30 Tagen' },
];

/**
 * C2 private challenge with friends; C4 `admin`: a Grow challenge for everybody from the admin
 * dashboard (start up to 60 days ahead, no invitations, Grow Points fixed by duration).
 */
export default function ChallengeCreateScreen({ admin = false }) {
  const mountedRef = useMountedRef();
  const { friends, loading, error: loadError, reload } = useFriendList({ enabled: !admin });
  const [metric, setMetric] = useState('steps');
  const [goalType, setGoalType] = useState('daily');
  const [target, setTarget] = useState(() => defaultTarget('steps', 'daily'));
  const [days, setDays] = useState(7);
  const starts = useMemo(() => startOptions(), []);
  const [start, setStart] = useState('today');
  const [startOffset, setStartOffset] = useState(1);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [ranking, setRanking] = useState(true);
  const [selected, setSelected] = useState(() => new Set());
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState(null);

  const chooseMetric = (next) => {
    setMetric(next);
    setTarget(defaultTarget(next, goalType));
  };
  const chooseGoalType = (next) => {
    setGoalType(next);
    setTarget(defaultTarget(metric, next));
  };

  const toggle = useCallback((id) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else if (next.size < MAX_INVITEES) next.add(id);
      return next;
    });
  }, []);

  const [min, max] = TARGET_RANGES[metric][goalType];
  const placeholder = suggestTitle({ metric, goalType, target, days });
  const startOption = starts.find((option) => option.key === start) ?? starts[0];
  const adminStart = localDate(startOffset);
  const rewardPoints = challengeRewardPoints(days);

  const handleCreate = useCallback(async () => {
    if (creating) return;
    setCreating(true);
    setError(null);
    try {
      if (admin) {
        await createAdminChallenge({
          title: (title.trim() || placeholder).slice(0, 60),
          description: description.trim(),
          metric,
          goalType,
          target,
          days,
          startsOn: adminStart,
          rankingEnabled: ranking,
        });
        if (mountedRef.current) router.back();
        return;
      }
      const challenge = await createChallenge({
        title: (title.trim() || placeholder).slice(0, 60),
        description: description.trim(),
        metric,
        goalType,
        target,
        days,
        startsOn: startOption.date,
        rankingEnabled: ranking,
        inviteUserIds: [...selected],
      });
      if (mountedRef.current) router.replace(`/community/challenge/${challenge.id}`);
    } catch (err) {
      const message = admin && err?.code === 'CHALLENGE_START_INVALID'
        ? `Der Start muss innerhalb der nächsten ${MAX_OFFICIAL_START_DELAY_DAYS} Tage liegen.`
        : getCommunityErrorMessage(err, 'Challenge konnte nicht erstellt werden.');
      if (mountedRef.current) setError(message);
    } finally {
      if (mountedRef.current) setCreating(false);
    }
  }, [admin, adminStart, creating, days, description, goalType, metric, mountedRef, placeholder, ranking, selected, startOption, target, title]);

  return (
    <SafeAreaView style={communityStyles.screen} edges={['top']}>
      <TitleBar title={admin ? 'Grow-Challenge' : 'Neue Challenge'} onBack={() => router.back()} />
      <KeyboardAvoidingView style={communityStyles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={communityStyles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <SectionHeader title="Was zählt?" />
          <View style={styles.metrics}>
            {CHALLENGE_METRICS.map((item) => {
              const active = item.key === metric;
              return (
                <Pressable
                  key={item.key}
                  onPress={() => chooseMetric(item.key)}
                  style={[styles.metric, active && styles.metricActive]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={item.label}
                >
                  <Ionicons name={item.icon} size={s(26)} color={active ? COLORS.gold : COLORS.textDim} />
                  <Text style={[styles.metricLabel, active && styles.metricLabelActive]}>{item.label}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.hint}>{getMetric(metric).hint}. Der Fortschritt kommt automatisch aus Grow.</Text>

          <SectionHeader title="Ziel" />
          <SegmentedControl
            size="sm"
            value={goalType}
            onChange={chooseGoalType}
            segments={[{ key: 'daily', label: 'Jeden Tag' }, { key: 'total', label: 'Insgesamt' }]}
          />
          <View style={styles.stepper}>
            <StepButton icon="remove" label="Weniger" disabled={target <= min} onPress={() => setTarget(stepTarget(metric, goalType, target, -1))} />
            <View style={styles.stepValue}>
              <Text style={styles.targetValue}>{formatMetricValue(metric, target, { short: true })}</Text>
              <Text style={styles.targetUnit}>{formatGoal({ metric, goalType, target }).replace(formatMetricValue(metric, target, { short: true }), '').trim()}</Text>
            </View>
            <StepButton icon="add" label="Mehr" disabled={target >= max} onPress={() => setTarget(stepTarget(metric, goalType, target, 1))} />
          </View>
          <View style={styles.chips}>
            {TARGET_PRESETS[metric][goalType].map((value) => (
              <Chip key={value} label={formatMetricValue(metric, value, { short: true })} selected={value === target} onPress={() => setTarget(value)} />
            ))}
          </View>

          <SectionHeader title="Dauer" />
          <View style={styles.chips}>
            {DURATION_OPTIONS.map((value) => (
              <Chip key={value} label={`${value} Tage`} selected={value === days} onPress={() => setDays(value)} />
            ))}
          </View>
          <Text style={styles.subLabel}>Start</Text>
          {admin ? (
            <>
              <View style={styles.stepper}>
                <StepButton icon="remove" label="Früher" disabled={startOffset <= 0} onPress={() => setStartOffset((value) => Math.max(0, value - 1))} />
                <View style={styles.stepValue}>
                  <Text style={styles.startValue}>{weekdayLabel(adminStart)}, {formatShortDate(adminStart)}</Text>
                  <Text style={styles.targetUnit}>{startOffset === 0 ? 'heute' : startOffset === 1 ? 'morgen' : `in ${startOffset} Tagen`}</Text>
                </View>
                <StepButton icon="add" label="Später" disabled={startOffset >= MAX_OFFICIAL_START_DELAY_DAYS} onPress={() => setStartOffset((value) => Math.min(MAX_OFFICIAL_START_DELAY_DAYS, value + 1))} />
              </View>
              <View style={styles.chips}>
                {ADMIN_START_PRESETS.map((option) => (
                  <Chip key={option.offset} label={option.label} selected={option.offset === startOffset} onPress={() => setStartOffset(option.offset)} />
                ))}
              </View>
            </>
          ) : (
            <View style={styles.chips}>
              {starts.map((option) => (
                <Chip key={option.key} label={option.label} selected={option.key === start} onPress={() => setStart(option.key)} />
              ))}
            </View>
          )}

          <SectionHeader title="Name" />
          <View style={styles.inputWrap}>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder={placeholder}
              placeholderTextColor={COLORS.textFaint}
              maxLength={60}
              style={styles.input}
              accessibilityLabel="Name der Challenge"
            />
          </View>
          <View style={styles.inputWrap}>
            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder="Worum geht es? (optional)"
              placeholderTextColor={COLORS.textFaint}
              maxLength={300}
              multiline
              style={[styles.input, styles.descriptionInput]}
              accessibilityLabel="Beschreibung der Challenge"
            />
          </View>

          <View style={styles.switchRow}>
            <View style={styles.switchText}>
              <Text style={styles.switchLabel}>Rangliste</Text>
              <Text style={styles.switchHint}>{ranking ? 'Platz 1, 2, 3 nach Fortschritt' : 'Nur wer das Ziel erreicht, ohne Plätze'}</Text>
            </View>
            <Switch
              value={ranking}
              onValueChange={setRanking}
              trackColor={{ false: COLORS.borderMid, true: COLORS.mutedGold }}
              thumbColor={ranking ? COLORS.gold : '#d8d2dc'}
              accessibilityLabel="Rangliste"
            />
          </View>

          {admin ? (
            <View style={styles.reward}>
              <Ionicons name="trophy" size={s(22)} color={COLORS.gold} />
              <View style={styles.switchText}>
                <Text style={styles.rewardTitle}>{rewardPoints} Grow Points</Text>
                <Text style={styles.switchHint}>Fest: 7 pro Tag für alle, die das Ziel schaffen. Keine Bonuspunkte für Plätze.</Text>
              </View>
            </View>
          ) : null}

          {admin ? null : <SectionHeader title="Freunde einladen" count={selected.size} />}
          {admin ? null : loading ? (
            <ToolStateCard loading title="Freunde werden geladen" />
          ) : loadError ? (
            <ToolStateCard tone="error" icon="alert-circle-outline" title={loadError} actionLabel="Erneut versuchen" onAction={reload} />
          ) : friends.length === 0 ? (
            <Text style={styles.hint}>Du kannst die Challenge auch erst allein starten und später Freunde einladen.</Text>
          ) : (
            <FriendPicker friends={friends} selectedIds={selected} onToggle={toggle} max={MAX_INVITEES} />
          )}

          <ErrorBanner message={error} onDismiss={() => setError(null)} />
          <Text style={styles.summary}>
            {formatGoal({ metric, goalType, target })} · {days} Tage · Start {admin ? formatShortDate(adminStart) : startOption.key === 'today' ? 'heute' : startOption.label}
          </Text>
          <GoldButton
            label={creating ? 'Wird erstellt …' : admin ? 'Grow-Challenge anlegen' : selected.size > 0 ? `Starten und ${selected.size} einladen` : 'Challenge starten'}
            icon="flag"
            onPress={handleCreate}
            busy={creating}
            style={styles.create}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  metrics: { flexDirection: 'row', gap: s(10) },
  metric: {
    flex: 1, alignItems: 'center', paddingVertical: sv(14), borderRadius: s(16), gap: sv(6),
    borderWidth: 1, borderColor: COLORS.toolsCardBorder, backgroundColor: COLORS.toolsCard,
  },
  metricActive: { borderColor: COLORS.gold, backgroundColor: 'rgba(231,201,138,0.10)' },
  metricLabel: { color: COLORS.textDim, fontSize: sf(13.5), fontWeight: '700' },
  metricLabelActive: { color: COLORS.softGold },
  hint: { color: COLORS.textDim, fontSize: sf(12.5), lineHeight: sf(18), marginTop: sv(8) },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: sv(14) },
  stepButton: {
    width: s(46), height: s(46), borderRadius: s(23), alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: COLORS.goldBorderLight, backgroundColor: 'rgba(231,201,138,0.06)',
  },
  stepButtonDisabled: { opacity: 0.35 },
  stepValue: { alignItems: 'center', flex: 1 },
  targetValue: { color: COLORS.textPrimary, fontSize: sf(32), fontWeight: '900' },
  targetUnit: { color: COLORS.textDim, fontSize: sf(13), marginTop: sv(1) },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: s(8), marginTop: sv(12) },
  chip: {
    paddingHorizontal: s(14), paddingVertical: sv(8), borderRadius: s(16),
    borderWidth: 1, borderColor: COLORS.borderMid, backgroundColor: COLORS.toolsCard,
  },
  chipSelected: { borderColor: COLORS.gold, backgroundColor: 'rgba(231,201,138,0.14)' },
  chipText: { color: COLORS.textSecondary, fontSize: sf(14), fontWeight: '600' },
  chipTextSelected: { color: COLORS.softGold, fontWeight: '800' },
  subLabel: { color: COLORS.textSecondary, fontSize: sf(14), fontWeight: '700', marginTop: sv(16) },
  inputWrap: {
    borderRadius: s(18), borderWidth: 1, borderColor: 'rgba(196,170,214,0.24)', backgroundColor: '#130E18',
    paddingHorizontal: s(16), marginBottom: sv(10),
  },
  input: { color: COLORS.white, fontSize: sf(16), paddingVertical: sv(12), ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : null) },
  descriptionInput: { minHeight: sv(56), textAlignVertical: 'top' },
  switchRow: {
    flexDirection: 'row', alignItems: 'center', gap: s(12), marginTop: sv(6),
    padding: s(14), borderRadius: s(16), borderWidth: 1, borderColor: COLORS.toolsCardBorder, backgroundColor: COLORS.toolsCard,
  },
  switchText: { flex: 1 },
  switchLabel: { color: COLORS.textPrimary, fontSize: sf(15), fontWeight: '700' },
  switchHint: { color: COLORS.textDim, fontSize: sf(12.5), marginTop: sv(2) },
  startValue: { color: COLORS.textPrimary, fontSize: sf(22), fontWeight: '900' },
  reward: {
    flexDirection: 'row', alignItems: 'center', gap: s(12), marginTop: sv(12),
    padding: s(14), borderRadius: s(16), borderWidth: 1, borderColor: COLORS.goldBorder, backgroundColor: 'rgba(231,201,138,0.08)',
  },
  rewardTitle: { color: COLORS.softGold, fontSize: sf(16), fontWeight: '900' },
  summary: { color: COLORS.textDim, fontSize: sf(13), textAlign: 'center', marginTop: sv(20) },
  create: { marginTop: sv(10) },
});
