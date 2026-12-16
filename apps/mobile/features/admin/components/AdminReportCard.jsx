import { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { getReportReasonLabel, REPORT_TARGET_LABELS } from '../../community/utils/reportReasons';

const STATUS_LABELS = {
  open: 'Offen',
  reviewed: 'Geprüft',
  actioned: 'Maßnahme ergriffen',
  dismissed: 'Abgelehnt',
};

function formatDate(value) {
  const parsed = value ? Date.parse(value.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00')) : NaN;
  if (!Number.isFinite(parsed)) return '';
  return new Date(parsed).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function snapshotText(report) {
  const snapshot = report.snapshot ?? {};
  if (report.targetType === 'message') {
    if (snapshot.kind === 'video_share') return 'Geteiltes Video';
    if (snapshot.kind === 'voice') return 'Sprachnachricht';
    if (snapshot.kind === 'image') {
      const count = Array.isArray(snapshot.image_upload_ids) ? snapshot.image_upload_ids.length : 0;
      const label = count > 1 ? `${count} Fotos` : 'Foto';
      return snapshot.body ? `${label}: „${snapshot.body}“` : `${label} ohne Text`;
    }
    return snapshot.body ? `„${snapshot.body}“` : 'Kein Text gespeichert';
  }
  if (report.targetType === 'post') {
    const place = typeof snapshot.location === 'string' && snapshot.location ? ` · Standort: ${snapshot.location}` : '';
    return (snapshot.caption ? `Beitrag: „${snapshot.caption}“` : `Beitrag ohne Text · ${snapshot.media_count ?? '?'} Bild(er)`) + place;
  }
  if (report.targetType === 'comment') {
    return snapshot.body ? `Kommentar: „${snapshot.body}“` : 'Kommentar';
  }
  if (report.targetType === 'story') return 'Story';
  if (report.targetType === 'note') return snapshot.note_body ? `Notiz: „${snapshot.note_body}“` : 'Notiz';
  if (report.targetType === 'challenge') {
    return `Challenge „${snapshot.title ?? ''}“${snapshot.description ? ` · ${snapshot.description}` : ''}`;
  }
  if (report.targetType === 'conversation') {
    return snapshot.type === 'group' ? `Gruppe „${snapshot.title ?? ''}“ · ${snapshot.member_count ?? '?'} Mitglieder` : 'Direktchat';
  }
  return snapshot.bio ? `Bio: ${snapshot.bio}` : 'Profil';
}

function formatSeconds(value) {
  const total = Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** B5: admins can listen to a reported voice message. */
function ReportVoicePlayer({ url }) {
  const player = useAudioPlayer(url);
  const status = useAudioPlayerStatus(player);
  const toggle = async () => {
    if (status.playing) {
      player.pause();
      return;
    }
    try {
      await setAudioModeAsync({ playsInSilentMode: true });
    } catch {
      // ignore
    }
    if (status.didJustFinish || (status.duration && status.currentTime >= status.duration)) await player.seekTo(0);
    player.play();
  };
  return (
    <Pressable onPress={toggle} style={styles.voice} accessibilityRole="button" accessibilityLabel={status.playing ? 'Pause' : 'Sprachnachricht anhören'}>
      <Feather name={status.playing ? 'pause' : 'play'} size={s(18)} color={COLORS.gold} />
      <Text style={styles.voiceText}>
        Sprachnachricht anhören · {formatSeconds(status.currentTime)} / {formatSeconds(status.duration)}
      </Text>
    </Pressable>
  );
}

export default function AdminReportCard({ report, busy, onAction }) {
  const open = report.status === 'open';
  const canDeleteMessage = report.targetType === 'message' && !report.snapshot?.deleted;
  const suspended = Boolean(report.targetUserSuspendedUntil);
  const [revealed, setRevealed] = useState(false);
  const socialTarget = ['post', 'comment', 'story', 'note', 'challenge'].includes(report.targetType);
  const canRemoveContent = socialTarget && report.resolutionAction !== 'remove_content';

  return (
    <View style={styles.card}>
      <View style={styles.topRow}>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{REPORT_TARGET_LABELS[report.targetType] ?? report.targetType}</Text>
        </View>
        <Text style={styles.reason}>{getReportReasonLabel(report.reason)}</Text>
        <Text style={styles.date}>{formatDate(report.createdAt)}</Text>
      </View>

      <Text style={styles.snapshot}>{snapshotText(report)}</Text>
      {report.previewUrls?.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.previews}>
          {report.previewUrls.map((url) => (
            // Blurred until tapped, as in the AI review queue: reported images may be explicit.
            <Pressable key={url} onPress={() => setRevealed((value) => !value)} accessibilityRole="button" accessibilityLabel="Vorschau zeigen">
              <Image source={{ uri: url }} style={styles.preview} blurRadius={revealed ? 0 : 18} />
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      {report.audioUrl ? <ReportVoicePlayer url={report.audioUrl} /> : null}
      {report.note ? <Text style={styles.note}>Notiz: {report.note}</Text> : null}

      <View style={styles.meta}>
        <Text style={styles.metaText}>Gemeldet von @{report.reporter?.username ?? 'gelöscht'}</Text>
        {report.targetUser ? (
          <Text style={styles.metaText}>
            Betrifft @{report.targetUser.username ?? 'gelöscht'} · {report.targetUserOpenReports} offene Meldung{report.targetUserOpenReports === 1 ? '' : 'en'}
            {suspended ? ' · gesperrt' : ''}
          </Text>
        ) : null}
        {!open ? (
          <Text style={styles.metaText}>Status: {STATUS_LABELS[report.status] ?? report.status}</Text>
        ) : null}
      </View>

      <View style={styles.actions}>
        {open ? (
          <ActionButton label="Ablehnen" icon="x" onPress={() => onAction(report, 'dismiss')} disabled={busy} />
        ) : null}
        {open ? (
          <ActionButton label="Erledigt" icon="check" onPress={() => onAction(report, 'reviewed')} disabled={busy} />
        ) : null}
        {canRemoveContent ? (
          <ActionButton label={report.targetType === 'challenge' ? 'Challenge absagen' : 'Inhalt entfernen'} icon="trash-2" danger onPress={() => onAction(report, 'remove_content')} disabled={busy} />
        ) : null}
        {canDeleteMessage ? (
          <ActionButton label="Nachricht löschen" icon="trash-2" danger onPress={() => onAction(report, 'delete_message')} disabled={busy} />
        ) : null}
        {report.targetUser && !suspended ? (
          <ActionButton label="Sperren" icon="slash" danger onPress={() => onAction(report, 'suspend_user')} disabled={busy} />
        ) : null}
        {report.targetUser && suspended ? (
          <ActionButton label="Sperre aufheben" icon="unlock" onPress={() => onAction(report, 'lift_suspension')} disabled={busy} />
        ) : null}
      </View>
    </View>
  );
}

function ActionButton({ label, icon, danger = false, onPress, disabled }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [styles.actionButton, danger && styles.actionDanger, (pressed || disabled) && styles.actionPressed]}
      accessibilityRole="button"
    >
      <Feather name={icon} size={s(14)} color={danger ? COLORS.errorLight : COLORS.softGold} />
      <Text style={[styles.actionText, danger && styles.actionTextDanger]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  voice: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    marginTop: sv(8),
    paddingHorizontal: s(12),
    paddingVertical: sv(8),
    borderRadius: s(12),
    borderWidth: 1,
    borderColor: 'rgba(231,201,138,0.4)',
  },
  voiceText: { color: COLORS.white, fontSize: sf(13), marginLeft: s(8) },
  card: {
    borderRadius: s(20),
    backgroundColor: 'rgba(255,255,255,0.045)',
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
    padding: s(16),
    marginBottom: sv(14),
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: sv(10),
  },
  badge: {
    borderRadius: s(999),
    backgroundColor: 'rgba(231,201,138,0.12)',
    paddingHorizontal: s(10),
    paddingVertical: sv(4),
    marginRight: s(8),
  },
  badgeText: {
    color: COLORS.softGold,
    fontSize: sf(11),
    fontWeight: '800',
  },
  reason: {
    flex: 1,
    color: COLORS.white,
    fontSize: sf(14),
    fontWeight: '800',
  },
  date: {
    color: COLORS.textDim,
    fontSize: sf(12),
  },
  previews: { marginTop: sv(8) },
  preview: { width: s(72), height: s(90), borderRadius: s(8), marginRight: s(6), backgroundColor: COLORS.darkCard },
  snapshot: {
    color: COLORS.white,
    fontSize: sf(15),
    lineHeight: sf(21),
  },
  note: {
    color: COLORS.textSecondary,
    fontSize: sf(13),
    marginTop: sv(6),
  },
  meta: {
    marginTop: sv(10),
    gap: sv(3),
  },
  metaText: {
    color: COLORS.textDim,
    fontSize: sf(12),
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: s(8),
    marginTop: sv(12),
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(6),
    borderRadius: s(999),
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
    paddingHorizontal: s(12),
    paddingVertical: sv(8),
  },
  actionDanger: {
    borderColor: 'rgba(255,122,122,0.35)',
  },
  actionPressed: {
    opacity: 0.6,
  },
  actionText: {
    color: COLORS.softGold,
    fontSize: sf(13),
    fontWeight: '700',
  },
  actionTextDanger: {
    color: COLORS.errorLight,
  },
});
