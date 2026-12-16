import { useCallback, useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { router, useFocusEffect, useNavigation } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import { preloadProfileStatsImageAssets } from '../../../constants/toolAssets';
import ProfilePremiumCanvas from '../components/ProfilePremiumCanvas';
import { useProfile } from '../hooks/useProfile';
import { useProfileAvatar } from '../hooks/useProfileAvatar';
import { applyConfirmedProfileResponse } from '../context/ProfileContext';
import {
  buildProfileChanges,
  createProfileEditDraft,
  getVisibleProfileBio,
  validateProfileBio,
  validateProfileUsername,
} from '../profileEdit';
import { isProfileApiV1Enabled, updateMyProfileV1 } from '../services/profiles';
import MyProfileSocialView from '../../social/screens/MyProfileSocialView';
import { refreshGrowPointsOnFocus } from '../../gamification/services/growPointsRefresh';
import { useSocialAvailability } from '../../social/socialAvailability';

const MOCK_GROW_COINS = 0;
const DEFAULT_STATISTICS_PERIOD = 'day';
const TAB_BAR_HEIGHT = sv(68);
const TAB_BAR_DEFAULT_BOTTOM = 1;
const SAMSUNG_LARGE_NAV_INSET_THRESHOLD = 32;
const IS_SAMSUNG_ANDROID =
  Platform.OS === 'android'
  && String(Platform.constants?.Manufacturer ?? '').toLowerCase() === 'samsung';

function getProfileSaveErrorMessage(error) {
  switch (error?.code) {
    case 'USERNAME_TAKEN':
      return 'Dieser Benutzername ist bereits vergeben.';
    case 'PROFILE_NOT_FOUND':
      return 'Dein Profil konnte nicht gefunden werden.';
    case 'UNAUTHORIZED':
    case 'PROFILE_API_SESSION_ERROR':
    case 'PROFILE_API_SESSION_MISSING':
      return 'Deine Sitzung ist nicht mehr gültig. Bitte melde dich erneut an.';
    case 'PROFILE_API_NETWORK_ERROR':
      return 'Verbindung zum Server fehlgeschlagen.';
    case 'VALIDATION_ERROR':
      return 'Bitte prüfe Benutzername und Bio.';
    default:
      return 'Profil konnte nicht aktualisiert werden.';
  }
}

function formatNumber(value) {
  return Math.max(0, Number(value ?? 0) || 0).toLocaleString('de-DE');
}

function ProfileEditModal({
  visible,
  username,
  bio,
  isSaving,
  saveError,
  isV1Enabled,
  canChangeAvatar,
  onChangeAvatar,
  onEditShowcase,
  onClose,
  onDraftChange,
  onSave,
}) {
  const insets = useSafeAreaInsets();
  const initialDraft = createProfileEditDraft(username, bio);
  const [usernameDraft, setUsernameDraft] = useState(initialDraft.username);
  const [bioDraft, setBioDraft] = useState(initialDraft.bio);
  const wasVisibleRef = useRef(false);
  const normalizedUsername = usernameDraft.trim().toLowerCase();
  const usernameError = validateProfileUsername(usernameDraft);
  const bioError = validateProfileBio(bioDraft);
  const changes = buildProfileChanges({ usernameDraft, bioDraft, username, bio });
  const hasChanges = Object.keys(changes).length > 0;
  const canSave = isV1Enabled && !usernameError && !bioError && hasChanges && !isSaving;
  const message = usernameError || saveError || `Zielwert: ${normalizedUsername}`;

  useEffect(() => {
    if (visible && !wasVisibleRef.current) {
      const nextDraft = createProfileEditDraft(username, bio);
      setUsernameDraft(nextDraft.username);
      setBioDraft(nextDraft.bio);
    }
    wasVisibleRef.current = visible;
  }, [bio, username, visible]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : sv(18)}
        style={styles.modalRoot}
      >
        <Pressable style={styles.modalBackdrop} onPress={onClose} />
        <View style={[styles.editSheet, { paddingBottom: Math.max(insets.bottom + sv(16), sv(28)) }]}>
          <ScrollView
            bounces={false}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.editSheetContent}
          >
            <View style={styles.editHandle} />
            <Text style={styles.editTitle}>Profil bearbeiten</Text>
            <Text style={styles.editSubtitle}>Passe dein Profilbild, deinen Benutzernamen und deinen Leitsatz an.</Text>

            {canChangeAvatar ? (
              <Pressable
                onPress={onChangeAvatar}
                accessibilityRole="button"
                style={({ pressed }) => [styles.avatarChangeButton, pressed && styles.pressed]}
              >
                <Ionicons name="camera-outline" size={s(18)} color={COLORS.softGold} />
                <Text style={styles.avatarChangeText}>Profilbild ändern</Text>
              </Pressable>
            ) : null}

            {onEditShowcase ? (
              <Pressable
                onPress={onEditShowcase}
                accessibilityRole="button"
                style={({ pressed }) => [styles.showcaseButton, pressed && styles.pressed]}
              >
                <Ionicons name="trophy-outline" size={s(18)} color={COLORS.softGold} />
                <View style={styles.showcaseText}>
                  <Text style={styles.avatarChangeText}>Ziel, Erfolge & Top 5</Text>
                  <Text style={styles.showcaseHint}>Wähle aus, was auf deinem Profil als Karte erscheint.</Text>
                </View>
                <Ionicons name="chevron-forward" size={s(18)} color={COLORS.textDim} />
              </Pressable>
            ) : null}

            <Text style={styles.inputLabel}>Username</Text>
            <TextInput
              value={usernameDraft}
              onChangeText={(value) => { setUsernameDraft(value); onDraftChange?.(); }}
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={30}
              returnKeyType="done"
              placeholder="username"
              placeholderTextColor={COLORS.textFaint}
              style={[styles.usernameInput, Boolean(usernameError) && styles.usernameInputError]}
            />
            <View style={styles.editMetaRow}>
              <Text style={[styles.editHint, Boolean(usernameError || saveError) && styles.editError]}>
                {message}
              </Text>
              <Text style={styles.charCount}>{normalizedUsername.length}/30</Text>
            </View>

            <Text style={styles.inputLabel}>Bio / Leitsatz</Text>
            <TextInput
              value={bioDraft}
              onChangeText={(value) => { setBioDraft(value); onDraftChange?.(); }}
              autoCapitalize="sentences"
              autoCorrect
              maxLength={100}
              multiline
              numberOfLines={3}
              placeholder="Erzähle kurz etwas über dich"
              placeholderTextColor={COLORS.textFaint}
              style={[styles.usernameInput, styles.bioInput, Boolean(bioError) && styles.usernameInputError]}
            />
            <View style={styles.editMetaRow}>
              <Text style={[styles.editHint, Boolean(bioError) && styles.editError]}>
                {bioError || 'Maximal 100 Zeichen.'}
              </Text>
              <Text style={styles.charCount}>{bioDraft.length}/100</Text>
            </View>

            <View style={styles.editActions}>
              <Pressable onPress={onClose} style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}>
                <Text style={styles.secondaryButtonText}>Schließen</Text>
              </Pressable>
              <Pressable
                disabled={!canSave}
                onPress={() => onSave(changes)}
                accessibilityState={{ disabled: !canSave }}
                style={[styles.saveButton, !canSave && styles.saveButtonDisabled, canSave && styles.saveButtonPrepared]}
              >
                <Text style={styles.saveButtonText}>{isSaving ? 'Speichern...' : 'Speichern'}</Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { id: profileId, username, bio, avatarUrl, growPoints, reloadProfile, applyProfile } = useProfile();
  // Social-Profil (follows, later posts/stories) replaces the canvas while the API has it switched on.
  const socialAvailable = useSocialAvailability() === true;
  const navigation = useNavigation();
  // The period applies to the three tool icons and the full statistics. It survives going back from the
  // statistics screens and starts at "Heute" again whenever the profile tab is opened.
  const [statisticsPeriod, setStatisticsPeriod] = useState(DEFAULT_STATISTICS_PERIOD);
  const [editVisible, setEditVisible] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileSaveError, setProfileSaveError] = useState('');
  const [avatarImageFailed, setAvatarImageFailed] = useState(false);
  const isMountedRef = useRef(true);
  const profileSaveInProgressRef = useRef(false);
  const avatarReloadAttemptedRef = useRef(false);
  const hasFocusedProfileRef = useRef(false);
  const profileApiV1Enabled = isProfileApiV1Enabled();
  const {
    hasConfirmedAvatarReset,
    isAvatarEditingEnabled,
    isResettingAvatar,
    isUpdatingAvatar,
    showAvatarActions,
  } = useProfileAvatar({ avatarUrl, reloadProfile, applyProfile });
  const hasRemoteAvatar = profileApiV1Enabled
    && typeof avatarUrl === 'string'
    && avatarUrl.trim().length > 0
    && !avatarImageFailed
    && !hasConfirmedAvatarReset
    && !isResettingAvatar;

  useEffect(() => {
    isMountedRef.current = true;
    return () => { isMountedRef.current = false; };
  }, []);
  useEffect(() => { setAvatarImageFailed(false); }, [avatarUrl]);
  useEffect(() => { preloadProfileStatsImageAssets().catch(() => {}); }, []);
  useEffect(() => {
    const tabNavigation = navigation.getParent?.();
    if (!tabNavigation?.addListener) return undefined;
    return tabNavigation.addListener('tabPress', () => setStatisticsPeriod(DEFAULT_STATISTICS_PERIOD));
  }, [navigation]);

  const openStatistics = useCallback(() => {
    router.push({ pathname: '/profile/statistics', params: { period: statisticsPeriod } });
  }, [statisticsPeriod]);
  const openToolStatistics = useCallback((tool) => {
    router.push({ pathname: '/profile/statistics/[tool]', params: { tool, period: statisticsPeriod } });
  }, [statisticsPeriod]);

  useFocusEffect(useCallback(() => {
    avatarReloadAttemptedRef.current = false;
    if (!hasFocusedProfileRef.current) {
      hasFocusedProfileRef.current = true;
    } else if (profileApiV1Enabled) {
      // Throttled (see growPointsRefresh.js): awards already refresh the balance right away.
      refreshGrowPointsOnFocus();
    }
  }, [profileApiV1Enabled]));

  const handleAvatarImageError = useCallback(() => {
    setAvatarImageFailed(true);
    if (!profileApiV1Enabled || avatarReloadAttemptedRef.current) return;
    avatarReloadAttemptedRef.current = true;
    reloadProfile?.().catch(() => {});
  }, [profileApiV1Enabled, reloadProfile]);

  async function handleProfileSave(changes) {
    if (!profileApiV1Enabled || profileSaveInProgressRef.current) return;
    profileSaveInProgressRef.current = true;
    setProfileSaveError('');
    setIsSavingProfile(true);
    try {
      const confirmedProfile = await updateMyProfileV1(changes);
      applyConfirmedProfileResponse(confirmedProfile, applyProfile, reloadProfile);
      if (!isMountedRef.current) return;
      setProfileSaveError('');
      setEditVisible(false);
    } catch (error) {
      if (isMountedRef.current) setProfileSaveError(getProfileSaveErrorMessage(error));
    } finally {
      profileSaveInProgressRef.current = false;
      if (isMountedRef.current) setIsSavingProfile(false);
    }
  }

  function handleEditClose() {
    if (isSavingProfile) return;
    setProfileSaveError('');
    setEditVisible(false);
  }

  // The camera/library picker must not open on top of the closing edit sheet (iOS cannot
  // present it over a dismissing modal), so the sheet closes first.
  function handleEditShowcase() {
    if (isSavingProfile) return;
    setEditVisible(false);
    setTimeout(() => { if (isMountedRef.current) router.push('/profile/showcase'); }, 250);
  }

  function handleChangeAvatarFromEdit() {
    if (isSavingProfile) return;
    setEditVisible(false);
    setTimeout(() => { if (isMountedRef.current) showAvatarActions(); }, 400);
  }

  const tabBarBottom = IS_SAMSUNG_ANDROID && insets.bottom > SAMSUNG_LARGE_NAV_INSET_THRESHOLD
    ? insets.bottom
    : TAB_BAR_DEFAULT_BOTTOM;
  const bottomNavReserve = TAB_BAR_HEIGHT + tabBarBottom;

  return (
    <View style={styles.screen}>
      {socialAvailable ? (
        <MyProfileSocialView
          userId={profileId}
          username={username}
          bio={getVisibleProfileBio(bio)}
          avatarUrl={avatarUrl}
          hasRemoteAvatar={hasRemoteAvatar}
          isAvatarEditingEnabled={isAvatarEditingEnabled}
          isUpdatingAvatar={isUpdatingAvatar}
          onAvatarPress={showAvatarActions}
          onAvatarError={handleAvatarImageError}
          growPoints={formatNumber(growPoints)}
          topPadding={Math.max(insets.top, sv(4))}
          bottomPadding={bottomNavReserve + sv(8)}
          onEditProfile={() => { setProfileSaveError(''); setEditVisible(true); }}
          onSettingsPress={() => router.push('/profile-settings')}
          onOpenStatistics={openStatistics}
          onFeedbackPress={() => router.push('/profile/feedback')}
        />
      ) : (
      <ProfilePremiumCanvas
        availableWidth={width}
        topPadding={Math.max(insets.top, sv(4))}
        bottomPadding={bottomNavReserve + sv(8)}
        username={username}
        bio={getVisibleProfileBio(bio)}
        avatarUrl={avatarUrl}
        hasRemoteAvatar={hasRemoteAvatar}
        isAvatarEditingEnabled={isAvatarEditingEnabled}
        isUpdatingAvatar={isUpdatingAvatar}
        onAvatarPress={showAvatarActions}
        onAvatarError={handleAvatarImageError}
        growPoints={formatNumber(growPoints)}
        growCoins={formatNumber(MOCK_GROW_COINS)}
        statisticsPeriod={statisticsPeriod}
        onStatisticsPeriodChange={setStatisticsPeriod}
        onOpenStatistics={openStatistics}
        onOpenToolStatistics={openToolStatistics}
        onEditProfile={() => { setProfileSaveError(''); setEditVisible(true); }}
        onSettingsPress={() => router.push('/profile-settings')}
        onFeedbackPress={() => router.push('/profile/feedback')}
      />
      )}
      <ProfileEditModal
        visible={editVisible}
        username={username}
        bio={bio}
        isSaving={isSavingProfile}
        saveError={profileSaveError}
        isV1Enabled={profileApiV1Enabled}
        canChangeAvatar={isAvatarEditingEnabled && !isUpdatingAvatar}
        onChangeAvatar={handleChangeAvatarFromEdit}
        onEditShowcase={socialAvailable ? handleEditShowcase : undefined}
        onClose={handleEditClose}
        onDraftChange={() => { if (profileSaveError) setProfileSaveError(''); }}
        onSave={handleProfileSave}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  modalRoot: { flex: 1, justifyContent: 'flex-end' },
  avatarChangeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: s(8),
    marginTop: sv(14),
    paddingHorizontal: s(14),
    paddingVertical: sv(10),
    borderRadius: s(14),
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
  },
  avatarChangeText: { color: COLORS.softGold, fontSize: sf(14), fontWeight: '800' },
  showcaseButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(10),
    marginTop: sv(12),
    paddingHorizontal: s(14),
    paddingVertical: sv(11),
    borderRadius: s(14),
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
  },
  showcaseText: { flex: 1 },
  showcaseHint: { color: COLORS.textDim, fontSize: sf(11.5), marginTop: sv(2) },
  modalBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.62)' },
  editSheet: {
    maxHeight: '76%',
    borderTopLeftRadius: s(28),
    borderTopRightRadius: s(28),
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: COLORS.goldBorder,
    backgroundColor: COLORS.darkCard,
  },
  editSheetContent: { paddingHorizontal: s(22), paddingTop: sv(12) },
  editHandle: {
    alignSelf: 'center',
    width: s(48),
    height: sv(4),
    borderRadius: s(999),
    backgroundColor: COLORS.goldBorderLight,
    marginBottom: sv(18),
  },
  editTitle: { color: COLORS.paleGold, fontSize: sf(23), fontWeight: '900' },
  editSubtitle: { marginTop: sv(5), color: COLORS.textDim, fontSize: sf(12), lineHeight: sf(17) },
  inputLabel: { marginTop: sv(20), marginBottom: sv(8), color: COLORS.softGold, fontSize: sf(12), fontWeight: '800' },
  usernameInput: {
    minHeight: sv(50),
    borderRadius: s(16),
    borderWidth: 1,
    borderColor: COLORS.borderMid,
    backgroundColor: COLORS.backgroundDeep,
    paddingHorizontal: s(15),
    color: COLORS.textPrimary,
    fontSize: sf(15),
  },
  usernameInputError: { borderColor: COLORS.error },
  bioInput: { minHeight: sv(92), paddingTop: sv(13), textAlignVertical: 'top' },
  editMetaRow: { flexDirection: 'row', justifyContent: 'space-between', gap: s(12), marginTop: sv(7) },
  editHint: { flex: 1, color: COLORS.textFaint, fontSize: sf(10.5) },
  editError: { color: COLORS.errorLight },
  charCount: { color: COLORS.textFaint, fontSize: sf(10.5) },
  editActions: { flexDirection: 'row', gap: s(10), marginTop: sv(24) },
  secondaryButton: {
    flex: 1,
    minHeight: sv(48),
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: s(16),
    borderWidth: 1,
    borderColor: COLORS.borderMid,
  },
  secondaryButtonText: { color: COLORS.textSecondary, fontSize: sf(13), fontWeight: '800' },
  saveButton: {
    flex: 1,
    minHeight: sv(48),
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: s(16),
    borderWidth: 1,
    borderColor: COLORS.goldBorderLight,
    backgroundColor: COLORS.dimGold,
  },
  saveButtonPrepared: { backgroundColor: COLORS.warmGold },
  saveButtonDisabled: { opacity: 0.38 },
  saveButtonText: { color: COLORS.black, fontSize: sf(13), fontWeight: '900' },
  pressed: { opacity: 0.78, transform: [{ scale: 0.98 }] },
});
