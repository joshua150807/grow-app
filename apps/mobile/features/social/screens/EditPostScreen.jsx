import { useCallback, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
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
import MentionSuggestionList from '../components/MentionSuggestionList';
import TagPeopleSheet from '../components/TagPeopleSheet';
import PostLocationRow from '../components/PostLocationRow';
import { samePlace } from '../utils/places';
import { useMentionSuggestions } from '../hooks/useMentionSuggestions';
import { getPost, updatePost } from '../services/postApi';
import { fromPostTags, tagSummary, toApiTags } from '../utils/postTags';
import { MAX_CAPTION_LENGTH, captionRemaining } from '../utils/postDraft';

/** Edit caption, tagged people (S20), the place (S22e) and the comments switch of an own post. Images stay as they are. */
export default function EditPostScreen() {
  const { postId } = useLocalSearchParams();
  const [post, setPost] = useState(null);
  const [caption, setCaption] = useState('');
  const [commentsEnabled, setCommentsEnabled] = useState(true);
  const [tags, setTags] = useState([]);
  const [location, setLocation] = useState(null);
  const [tagging, setTagging] = useState(false);
  const [selection, setSelection] = useState(undefined);
  const [forcedSelection, setForcedSelection] = useState(undefined);
  const mention = useMentionSuggestions(caption, selection);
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
        setTags(fromPostTags(loaded));
        setLocation(loaded.location);
      })
      .catch((err) => { if (active) setError(getCommunityErrorMessage(err, 'Der Beitrag konnte nicht geladen werden.')); });
    return () => { active = false; };
  }, [postId]);

  const tagKey = (list) => JSON.stringify(list.map((tag) => [tag.key, tag.userId, tag.x, tag.y]));
  const tagsChanged = Boolean(post) && tagKey(tags) !== tagKey(fromPostTags(post));
  const locationChanged = Boolean(post) && !samePlace(location, post.location);

  const save = useCallback(async () => {
    if (!post || saving) return;
    setSaving(true);
    setError(null);
    try {
      // A flagged caption puts the post back under review; the detail screen shows the banner.
      await updatePost(post.id, {
        caption: caption.trim(),
        commentsEnabled,
        ...(tagsChanged ? { tags: toApiTags(tags, post.media.map((item) => item.id)) } : {}),
        // Only sent when changed: older APIs do not know the field.
        ...(locationChanged ? { location } : {}),
      });
      router.back();
    } catch (err) {
      setError(getCommunityErrorMessage(err, 'Änderungen konnten nicht gespeichert werden.'));
    } finally {
      setSaving(false);
    }
  }, [caption, commentsEnabled, location, locationChanged, post, saving, tags, tagsChanged]); // eslint-disable-line react-hooks/exhaustive-deps

  const changed = post && (caption.trim() !== post.caption || commentsEnabled !== post.commentsEnabled || tagsChanged || locationChanged);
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
                    selection={forcedSelection}
                    onSelectionChange={(event) => { setSelection(event.nativeEvent.selection); setForcedSelection(undefined); }}
                    placeholder="Bildunterschrift"
                    placeholderTextColor={COLORS.textFaint}
                    style={styles.caption}
                    multiline
                    maxLength={MAX_CAPTION_LENGTH}
                    editable={!saving}
                  />
                  <Text style={[styles.counter, remaining < 100 && styles.counterWarn]}>{remaining}</Text>
                </View>
                <MentionSuggestionList
                  suggestions={mention.suggestions}
                  style={styles.suggestions}
                  onPick={(user) => {
                    const next = mention.pick(user);
                    setCaption(next.text);
                    setSelection({ start: next.cursor, end: next.cursor });
                    setForcedSelection({ start: next.cursor, end: next.cursor });
                  }}
                />
                <Pressable
                  onPress={() => setTagging(true)}
                  disabled={saving}
                  style={({ pressed }) => [styles.tagRow, pressed && { opacity: 0.7 }]}
                  accessibilityRole="button"
                  accessibilityLabel="Personen markieren"
                >
                  <Ionicons name="person-add-outline" size={s(19)} color={COLORS.softGold} />
                  <View style={styles.flex}>
                    <Text style={styles.switchTitle}>Personen markieren</Text>
                    {tags.length ? <Text style={styles.tagHint} numberOfLines={1}>{tagSummary(tags)}</Text> : null}
                  </View>
                  <Ionicons name="chevron-forward" size={s(16)} color={COLORS.textFaint} />
                </Pressable>
                <PostLocationRow value={location} onChange={setLocation} disabled={saving} />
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
      {post ? (
        <TagPeopleSheet
          visible={tagging}
          photos={post.media.map((item) => ({ key: item.id, uri: item.url ?? item.thumbUrl, isVideo: item.kind === 'video', width: item.width, height: item.height }))}
          tags={tags}
          onClose={() => setTagging(false)}
          onDone={(next) => { setTags(next); setTagging(false); }}
        />
      ) : null}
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
  suggestions: { marginTop: -sv(8), marginBottom: sv(12), borderRadius: s(12) },
  tagRow: {
    flexDirection: 'row', alignItems: 'center', gap: s(10), paddingVertical: sv(12),
    borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: COLORS.borderSubtle, marginBottom: sv(6),
  },
  tagHint: { color: COLORS.textDim, fontSize: sf(12), marginTop: sv(2) },
  notice: { color: COLORS.textDim, fontSize: sf(12), marginTop: sv(10) },
});
