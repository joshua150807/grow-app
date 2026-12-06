import { useCallback, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';

import ToolStateCard from '../../../components/ui/ToolStateCard';
import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import CommunityTopBar from '../../community/components/CommunityTopBar';
import ErrorBanner from '../../community/components/ErrorBanner';
import PillButton from '../../community/components/PillButton';
import { getCommunityErrorMessage } from '../../community/utils/communityErrors';
import { communityStyles } from '../../community/styles/communityStyles';
import MediaCarousel from '../components/MediaCarousel';
import { getPost, updatePost } from '../services/postApi';
import { MAX_CAPTION_LENGTH, captionRemaining } from '../utils/postDraft';

/** Edit caption and the comments switch of an own post. Images stay as they are. */
export default function EditPostScreen() {
  const { postId } = useLocalSearchParams();
  const [post, setPost] = useState(null);
  const [caption, setCaption] = useState('');
  const [commentsEnabled, setCommentsEnabled] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    getPost(String(postId))
      .then((loaded) => {
        if (!active) return;
        if (!loaded.isOwn) { router.back(); return; }
        setPost(loaded);
        setCaption(loaded.caption);
        setCommentsEnabled(loaded.commentsEnabled);
      })
      .catch((err) => { if (active) setError(getCommunityErrorMessage(err, 'Der Beitrag konnte nicht geladen werden.')); });
    return () => { active = false; };
  }, [postId]);

  const save = useCallback(async () => {
    if (!post || saving) return;
    setSaving(true);
    setError(null);
    try {
      // A flagged caption puts the post back under review; the detail screen shows the banner.
      await updatePost(post.id, { caption: caption.trim(), commentsEnabled });
      router.back();
    } catch (err) {
      setError(getCommunityErrorMessage(err, 'Änderungen konnten nicht gespeichert werden.'));
    } finally {
      setSaving(false);
    }
  }, [caption, commentsEnabled, post, saving]);

  const changed = post && (caption.trim() !== post.caption || commentsEnabled !== post.commentsEnabled);
  const remaining = captionRemaining(caption);

  return (
    <SafeAreaView style={communityStyles.screen} edges={['top', 'bottom']}>
      <CommunityTopBar
        backLabel="Abbrechen"
        onBack={() => router.back()}
        right={<PillButton label="Fertig" busy={saving} disabled={!changed} onPress={save} />}
      />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: sv(40) }}>
          <View style={styles.pad}>
            <Text style={communityStyles.title}>Beitrag bearbeiten</Text>
            <ErrorBanner message={error} />
          </View>
          {!post && !error ? <ToolStateCard icon="image-outline" title="Wird geladen …" /> : null}
          {post ? (
            <>
              <MediaCarousel media={post.media} active={false} />
              <View style={styles.pad}>
                <View style={styles.captionWrap}>
                  <TextInput
                    value={caption}
                    onChangeText={setCaption}
                    placeholder="Bildunterschrift"
                    placeholderTextColor={COLORS.textFaint}
                    style={styles.caption}
                    multiline
                    maxLength={MAX_CAPTION_LENGTH}
                    editable={!saving}
                  />
                  <Text style={[styles.counter, remaining < 100 && styles.counterWarn]}>{remaining}</Text>
                </View>
                <View style={styles.switchRow}>
                  <Text style={[styles.switchTitle, styles.flex]}>Kommentare erlauben</Text>
                  <Switch
                    value={commentsEnabled}
                    onValueChange={setCommentsEnabled}
                    disabled={saving}
                    trackColor={{ true: COLORS.gold, false: COLORS.borderSubtle }}
                  />
                </View>
                <Text style={styles.notice}>Eine geänderte Bildunterschrift wird erneut automatisch geprüft.</Text>
              </View>
            </>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pad: { paddingHorizontal: s(16) },
  captionWrap: {
    borderRadius: s(14), borderWidth: 1, borderColor: COLORS.goldBorder, backgroundColor: COLORS.toolsCardSoft,
    paddingHorizontal: s(12), paddingTop: sv(10), paddingBottom: sv(6), marginTop: sv(14), marginBottom: sv(14),
  },
  caption: { color: COLORS.white, fontSize: sf(15), minHeight: sv(90), textAlignVertical: 'top' },
  counter: { alignSelf: 'flex-end', color: COLORS.textFaint, fontSize: sf(11) },
  counterWarn: { color: COLORS.errorLight },
  switchRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: sv(8) },
  switchTitle: { color: COLORS.textPrimary, fontSize: sf(15), fontWeight: '700' },
  notice: { color: COLORS.textDim, fontSize: sf(12), marginTop: sv(10) },
});
