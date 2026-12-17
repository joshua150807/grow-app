import { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import { logger } from '../../../lib/logger';
import { pickerNeedsBase64 } from '../../social/services/mediaUpload';
import { MAX_VIDEO_SECONDS, uploadMedia } from '../../social/services/videoUpload';
import AdminEmptyState from '../components/AdminEmptyState';
import AdminErrorState from '../components/AdminErrorState';
import AdminFilterChip from '../components/AdminFilterChip';
import AdminFloatingBackButton from '../components/AdminFloatingBackButton';
import AdminLoadingState from '../components/AdminLoadingState';
import {
  buildCampaignPayload,
  campaignActions,
  campaignStatusLabel,
  createAdCampaign,
  formatGermanDate,
  loadAdCampaignStats,
  loadAdCampaigns,
  updateAdCampaign,
} from '../services/adminAdCampaigns';

const FILTERS = [
  { id: 'all', label: 'Alle' },
  { id: 'active', label: 'Live' },
  { id: 'draft', label: 'Entwürfe' },
  { id: 'paused', label: 'Pausiert' },
  { id: 'ended', label: 'Beendet' },
];

function emptyForm() {
  const start = new Date();
  const end = new Date(start.getTime() + 30 * 24 * 60 * 60 * 1000);
  return {
    advertiserName: '',
    title: '',
    body: '',
    ctaLabel: 'Mehr erfahren',
    ctaUrl: 'https://',
    startsAt: formatGermanDate(start),
    endsAt: formatGermanDate(end),
    priority: '0',
    maxImpressions: '',
    mediaUploadId: null,
    mediaPreview: null,
  };
}

function errorMessage(error, fallback) {
  const code = error?.code ?? error?.payload?.error?.code;
  if (code === 'FORBIDDEN' || code === 'UNAUTHORIZED') return 'Kein Zugriff. Nur Admins und CEO dürfen Kampagnen verwalten.';
  if (code === 'NOT_FOUND' || code === 'AD_CAMPAIGN_NOT_FOUND') return 'Nicht gefunden. Ist das Backend schon auf dem neuesten Stand?';
  if (code === 'AD_MEDIA_INVALID') return 'Das Medium ist nicht nutzbar. Lade ein neues Video oder Bild hoch.';
  if (code === 'VALIDATION_ERROR') return 'Bitte prüfe die Eingaben.';
  return error?.message && error.name === 'MediaUploadError' ? error.message : fallback;
}

function Field({ label, value, onChangeText, placeholder, multiline = false, keyboardType = 'default', maxLength }) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={COLORS.textFaint}
        multiline={multiline}
        keyboardType={keyboardType}
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={maxLength}
        style={[styles.input, multiline && styles.inputMultiline]}
      />
    </View>
  );
}

function CampaignCard({ campaign, onChangeStatus, busy }) {
  const [stats, setStats] = useState(null);
  const [statsLoading, setStatsLoading] = useState(false);

  async function toggleStats() {
    if (stats) {
      setStats(null);
      return;
    }
    setStatsLoading(true);
    try {
      setStats(await loadAdCampaignStats(campaign.id));
    } catch (error) {
      Alert.alert('Statistik', errorMessage(error, 'Statistik konnte nicht geladen werden.'));
    } finally {
      setStatsLoading(false);
    }
  }

  const preview = campaign.media?.thumbUrl ?? (campaign.media?.kind === 'image' ? campaign.media.url : null);

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        {preview ? <Image source={{ uri: preview }} style={styles.thumb} /> : (
          <View style={[styles.thumb, styles.thumbEmpty]}>
            <Ionicons name={campaign.media ? 'videocam-outline' : 'image-outline'} size={s(20)} color={COLORS.textFaint} />
          </View>
        )}
        <View style={styles.cardHeaderText}>
          <Text style={styles.cardAdvertiser}>{campaign.advertiserName}</Text>
          <Text style={styles.cardTitle} numberOfLines={2}>{campaign.title}</Text>
          <Text style={[styles.statusPill, campaign.status === 'active' && styles.statusPillLive]}>{campaignStatusLabel(campaign.status)}</Text>
        </View>
      </View>
      {campaign.body ? <Text style={styles.cardBody}>{campaign.body}</Text> : null}
      <Text style={styles.cardMeta}>
        {formatGermanDate(campaign.startsAt)} – {formatGermanDate(campaign.endsAt)} · Priorität {campaign.priority}
        {campaign.maxImpressions ? ` · max. ${campaign.maxImpressions} Einblendungen` : ''}
      </Text>
      <Text style={styles.cardMeta}>
        {campaign.impressions} Einblendungen · {campaign.clicks} Klicks · CTR {(campaign.ctr * 100).toFixed(1)} %
      </Text>
      <Text style={styles.cardLink} onPress={() => Linking.openURL(campaign.ctaUrl).catch(() => {})} numberOfLines={1}>
        „{campaign.ctaLabel}“ → {campaign.ctaUrl}
      </Text>

      <View style={styles.actions}>
        {campaignActions(campaign.status).map((action) => (
          <Pressable
            key={action.status}
            accessibilityRole="button"
            disabled={busy}
            onPress={() => onChangeStatus(campaign, action.status)}
            style={({ pressed }) => [styles.actionButton, action.status === 'active' && styles.actionPrimary, busy && styles.disabled, pressed && styles.pressed]}
          >
            <Text style={[styles.actionText, action.status === 'active' && styles.actionPrimaryText]}>{action.label}</Text>
          </Pressable>
        ))}
        <Pressable accessibilityRole="button" onPress={toggleStats} style={({ pressed }) => [styles.actionButton, pressed && styles.pressed]}>
          {statsLoading ? <ActivityIndicator color={COLORS.gold} /> : <Text style={styles.actionText}>{stats ? 'Statistik zu' : 'Statistik'}</Text>}
        </Pressable>
      </View>

      {stats ? (
        <View style={styles.stats}>
          {stats.length === 0 ? <Text style={styles.cardMeta}>Noch keine Daten.</Text> : stats.map((day) => (
            <Text key={day.day} style={styles.statsRow}>{formatGermanDate(day.day)}: {day.impressions} Einblendungen, {day.clicks} Klicks</Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export default function AdminAdCampaignsScreen() {
  const [campaigns, setCampaigns] = useState([]);
  const [filter, setFilter] = useState('all');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorText, setErrorText] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [uploadStep, setUploadStep] = useState(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const requestRef = useRef(0);

  const load = useCallback(async ({ refreshing = false } = {}) => {
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    if (refreshing) setIsRefreshing(true);
    try {
      const list = await loadAdCampaigns();
      if (requestId !== requestRef.current) return;
      setCampaigns(list);
      setErrorText(null);
    } catch (error) {
      logger.debug('Kampagnen nicht ladbar:', error);
      if (requestId === requestRef.current) setErrorText(errorMessage(error, 'Kampagnen konnten nicht geladen werden.'));
    } finally {
      if (requestId === requestRef.current) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    }
  }, []);

  useFocusEffect(useCallback(() => {
    void load();
    return () => { requestRef.current += 1; };
  }, [load]));

  const visible = useMemo(
    () => (filter === 'all' ? campaigns : campaigns.filter((campaign) => campaign.status === filter)),
    [campaigns, filter],
  );

  function setField(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function pickMedia() {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Berechtigung nötig', 'Bitte erlaube den Zugriff auf deine Fotos und Videos.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        videoMaxDuration: MAX_VIDEO_SECONDS.post,
        quality: 1,
        base64: pickerNeedsBase64(),
        exif: false,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      setUploadStep('upload');
      const upload = await uploadMedia(asset, { purpose: 'post', onStep: setUploadStep });
      setForm((current) => ({ ...current, mediaUploadId: upload.id, mediaPreview: asset.type === 'video' ? null : asset.uri, mediaKind: asset.type === 'video' ? 'video' : 'image' }));
    } catch (error) {
      Alert.alert('Upload fehlgeschlagen', errorMessage(error, 'Das Medium konnte nicht hochgeladen werden.'));
    } finally {
      setUploadStep(null);
    }
  }

  async function saveDraft() {
    const { payload, error } = buildCampaignPayload(form);
    if (error) {
      Alert.alert('Kampagne', error);
      return;
    }
    setSaving(true);
    try {
      await createAdCampaign(payload);
      setForm(emptyForm());
      setShowForm(false);
      await load();
      Alert.alert('Entwurf gespeichert', 'Prüfe die Kampagne und schalte sie dann live.');
    } catch (err) {
      Alert.alert('Kampagne', errorMessage(err, 'Kampagne konnte nicht gespeichert werden.'));
    } finally {
      setSaving(false);
    }
  }

  function changeStatus(campaign, status) {
    const apply = async () => {
      setBusyId(campaign.id);
      try {
        const updated = await updateAdCampaign(campaign.id, { status });
        if (updated) setCampaigns((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      } catch (error) {
        Alert.alert('Kampagne', errorMessage(error, 'Status konnte nicht geändert werden.'));
      } finally {
        setBusyId(null);
      }
    };
    if (status === 'active' && campaign.status === 'draft') {
      Alert.alert(
        'Live schalten?',
        'Bitte vorher prüfen: Inhalt passt zu Grow (kein Alkohol, Glücksspiel, sexualisierte Inhalte, Heilversprechen), '
          + 'Link funktioniert, Werbepartner und Zeitraum stimmen. Die Kampagne erscheint danach im Feed als „Gesponsert“.',
        [{ text: 'Abbrechen', style: 'cancel' }, { text: 'Live schalten', onPress: apply }],
      );
      return;
    }
    if (status === 'ended') {
      Alert.alert('Kampagne beenden?', 'Beendete Kampagnen lassen sich nicht wieder starten.', [
        { text: 'Abbrechen', style: 'cancel' },
        { text: 'Beenden', style: 'destructive', onPress: apply },
      ]);
      return;
    }
    void apply();
  }

  if (isLoading) return <AdminLoadingState text="Kampagnen werden geladen..." />;

  return (
    <View style={styles.screen}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={() => load({ refreshing: true })} tintColor={COLORS.softGold} />}
      >
        <View style={styles.header}>
          <Text style={styles.topLabel}>GROW INTERNAL</Text>
          <Text style={styles.title}>Sponsor-Kampagnen</Text>
          <Text style={styles.subtitle}>Eigene Werbe-Seeds (z. B. ESN). Sie haben Vorrang vor AdMob.</Text>
        </View>

        {errorText ? <AdminErrorState message={errorText} /> : null}

        <Pressable
          accessibilityRole="button"
          onPress={() => setShowForm((open) => !open)}
          style={({ pressed }) => [styles.newButton, pressed && styles.pressed]}
        >
          <Ionicons name={showForm ? 'close' : 'add'} size={s(18)} color={COLORS.black} />
          <Text style={styles.newButtonText}>{showForm ? 'Formular schließen' : 'Neue Kampagne'}</Text>
        </Pressable>

        {showForm ? (
          <View style={styles.card}>
            <Field label="Werbepartner" value={form.advertiserName} onChangeText={(v) => setField('advertiserName', v)} placeholder="ESN" maxLength={80} />
            <Field label="Titel" value={form.title} onChangeText={(v) => setField('title', v)} placeholder="Protein für dein Training" maxLength={120} />
            <Field label="Text (optional)" value={form.body} onChangeText={(v) => setField('body', v)} multiline maxLength={300} />
            <Field label="Button-Text" value={form.ctaLabel} onChangeText={(v) => setField('ctaLabel', v)} maxLength={30} />
            <Field label="Link (https)" value={form.ctaUrl} onChangeText={(v) => setField('ctaUrl', v)} keyboardType="url" maxLength={500} />
            <View style={styles.row}>
              <View style={styles.rowItem}><Field label="Start (TT.MM.JJJJ)" value={form.startsAt} onChangeText={(v) => setField('startsAt', v)} /></View>
              <View style={styles.rowItem}><Field label="Ende (TT.MM.JJJJ)" value={form.endsAt} onChangeText={(v) => setField('endsAt', v)} /></View>
            </View>
            <View style={styles.row}>
              <View style={styles.rowItem}><Field label="Priorität (0–100)" value={form.priority} onChangeText={(v) => setField('priority', v)} keyboardType="number-pad" /></View>
              <View style={styles.rowItem}><Field label="Max. Einblendungen" value={form.maxImpressions} onChangeText={(v) => setField('maxImpressions', v)} keyboardType="number-pad" placeholder="unbegrenzt" /></View>
            </View>

            <Pressable
              accessibilityRole="button"
              onPress={pickMedia}
              disabled={Boolean(uploadStep)}
              style={({ pressed }) => [styles.mediaButton, pressed && styles.pressed]}
            >
              {form.mediaPreview ? <Image source={{ uri: form.mediaPreview }} style={styles.mediaPreview} /> : null}
              {uploadStep ? <ActivityIndicator color={COLORS.gold} /> : (
                <Text style={styles.mediaButtonText}>
                  {form.mediaUploadId ? `${form.mediaKind === 'video' ? 'Video' : 'Bild'} hochgeladen · ändern` : 'Video oder Bild hochladen (9:16, max. 60 s)'}
                </Text>
              )}
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={saveDraft}
              disabled={saving || Boolean(uploadStep)}
              style={({ pressed }) => [styles.saveButton, (saving || uploadStep) && styles.disabled, pressed && styles.pressed]}
            >
              {saving ? <ActivityIndicator color={COLORS.black} /> : <Text style={styles.saveButtonText}>Als Entwurf speichern</Text>}
            </Pressable>
          </View>
        ) : null}

        <View style={styles.filters}>
          {FILTERS.map((item) => (
            <AdminFilterChip key={item.id} label={item.label} active={filter === item.id} onPress={() => setFilter(item.id)} />
          ))}
        </View>

        {visible.length === 0 && !errorText ? (
          <AdminEmptyState icon="volume-x" title="Keine Kampagnen" text="Lege eine neue Kampagne an. Ohne aktive Kampagne füllt AdMob die Werbeplätze." />
        ) : visible.map((campaign) => (
          <CampaignCard key={campaign.id} campaign={campaign} busy={busyId === campaign.id} onChangeStatus={changeStatus} />
        ))}
      </ScrollView>
      <AdminFloatingBackButton />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  content: { paddingHorizontal: s(18), paddingTop: sv(70), paddingBottom: sv(60) },
  header: { marginBottom: sv(16), paddingLeft: s(50) },
  topLabel: { color: COLORS.mutedGold, fontSize: sf(11), fontWeight: '900', letterSpacing: 1.4 },
  title: { marginTop: sv(4), color: COLORS.paleGold, fontSize: sf(24), fontWeight: '900' },
  subtitle: { marginTop: sv(4), color: COLORS.textDim, fontSize: sf(12) },
  newButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minHeight: sv(46), marginBottom: sv(14), borderRadius: s(14), backgroundColor: COLORS.warmGold },
  newButtonText: { marginLeft: s(6), color: COLORS.black, fontSize: sf(13), fontWeight: '900' },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: s(8), marginBottom: sv(12) },
  card: { padding: s(14), marginBottom: sv(12), borderRadius: s(18), borderWidth: 1, borderColor: COLORS.goldBorder, backgroundColor: COLORS.darkCard },
  cardHeader: { flexDirection: 'row' },
  cardHeaderText: { flex: 1, marginLeft: s(12) },
  thumb: { width: s(54), height: s(96), borderRadius: s(10), backgroundColor: COLORS.backgroundDeep },
  thumbEmpty: { alignItems: 'center', justifyContent: 'center' },
  cardAdvertiser: { color: COLORS.mutedGold, fontSize: sf(11), fontWeight: '800' },
  cardTitle: { marginTop: sv(2), color: COLORS.softGold, fontSize: sf(15), fontWeight: '800' },
  statusPill: { alignSelf: 'flex-start', marginTop: sv(6), paddingHorizontal: s(8), paddingVertical: sv(2), borderRadius: s(8), overflow: 'hidden', backgroundColor: COLORS.darkCard3, color: COLORS.textSecondary, fontSize: sf(11), fontWeight: '800' },
  statusPillLive: { backgroundColor: 'rgba(92,201,139,0.18)', color: COLORS.closeFriends },
  cardBody: { marginTop: sv(10), color: COLORS.textSecondary, fontSize: sf(12.5), lineHeight: sf(18) },
  cardMeta: { marginTop: sv(6), color: COLORS.textDim, fontSize: sf(11.5) },
  cardLink: { marginTop: sv(6), color: COLORS.gold, fontSize: sf(11.5), textDecorationLine: 'underline' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: s(8), marginTop: sv(12) },
  actionButton: { minHeight: sv(36), paddingHorizontal: s(12), alignItems: 'center', justifyContent: 'center', borderRadius: s(10), borderWidth: 1, borderColor: COLORS.goldBorderLight },
  actionPrimary: { backgroundColor: COLORS.warmGold, borderColor: COLORS.warmGold },
  actionText: { color: COLORS.softGold, fontSize: sf(12), fontWeight: '800' },
  actionPrimaryText: { color: COLORS.black },
  stats: { marginTop: sv(10), paddingTop: sv(6), borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: COLORS.borderSubtle },
  statsRow: { marginTop: sv(4), color: COLORS.textSecondary, fontSize: sf(11.5) },
  field: { marginBottom: sv(10) },
  fieldLabel: { marginBottom: sv(4), color: COLORS.mutedGold, fontSize: sf(11), fontWeight: '800' },
  input: { minHeight: sv(44), paddingHorizontal: s(12), borderRadius: s(12), borderWidth: 1, borderColor: COLORS.borderMid, backgroundColor: COLORS.backgroundDeep, color: COLORS.textPrimary, fontSize: sf(13.5) },
  inputMultiline: { minHeight: sv(80), paddingTop: sv(10), textAlignVertical: 'top' },
  row: { flexDirection: 'row', gap: s(10) },
  rowItem: { flex: 1 },
  mediaButton: { minHeight: sv(52), marginTop: sv(4), alignItems: 'center', justifyContent: 'center', borderRadius: s(12), borderWidth: 1, borderStyle: 'dashed', borderColor: COLORS.goldBorderLight, padding: s(10) },
  mediaButtonText: { color: COLORS.softGold, fontSize: sf(12.5), fontWeight: '700', textAlign: 'center' },
  mediaPreview: { width: s(60), height: s(106), borderRadius: s(8), marginBottom: sv(8) },
  saveButton: { minHeight: sv(48), marginTop: sv(12), alignItems: 'center', justifyContent: 'center', borderRadius: s(14), backgroundColor: COLORS.warmGold },
  saveButtonText: { color: COLORS.black, fontSize: sf(13), fontWeight: '900' },
  disabled: { opacity: 0.48 },
  pressed: { opacity: 0.76 },
});
