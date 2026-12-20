import { forwardRef, useCallback, useImperativeHandle, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import { getStoryTray } from '../services/storyApi';
import { setStoryQueue, trayQueue } from '../utils/storyQueue';
import StoryRing from './StoryRing';
import StarField from '../../community/components/ui/StarField';
import NoteBubble from '../../community/components/NoteBubble';
import NoteEditSheet from '../../community/components/NoteEditSheet';
import NoteViewSheet from '../../community/components/NoteViewSheet';
import ReportSheet from '../../community/components/ReportSheet';
import { getNotes, setNoteLike } from '../../community/services/noteApi';
import { mergeTrayEntries, setNoteLiked } from '../../community/utils/noteTray';
import { logger } from '../../../lib/logger';

const AVATAR = s(62);
const RING = AVATAR + s(8);
// B7: room above the avatars for note bubbles of up to two lines. The bubble hangs from the top
// edge of the ring (its little dots touch the ring), so one-line notes sit close to the avatar.
const NOTE_SPACE = sv(42);
const NOTE_OVERLAP = s(6);

// "Dein Moment" without an own story: starry circle with a gold "+" (community redesign).
function AddMomentCircle({ onPress, onLongPress }) {
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      hitSlop={s(4)}
      accessibilityRole="button"
      accessibilityLabel="Moment erstellen"
      style={({ pressed }) => [styles.addCircle, pressed && { opacity: 0.8 }]}
    >
      <StarField width={RING} height={RING} seed="moment" density={1.4} />
      <Ionicons name="add" size={s(38)} color={COLORS.gold} />
    </Pressable>
  );
}

/**
 * Story row above the feed (S10): your own story first (or "+" to post one), then accounts you
 * follow, unseen first. Loads on `ref.reload()` together with the feed.
 * B7 (`showNotes`, chats tab only, like on Instagram): note bubbles above the avatars; friends
 * with a note but no story join the row. `showStories={false}` keeps only the notes (Social off).
 */
function StoryTray({ me, horizontalInset = 0, bleed = true, showNotes = false, showStories = true }, ref) {
  const [items, setItems] = useState([]);
  const [notes, setNotes] = useState({ mine: null, notes: [] });
  const [editOpen, setEditOpen] = useState(false);
  const [openNoteUserId, setOpenNoteUserId] = useState(null);
  const [reportTarget, setReportTarget] = useState(null);

  const load = useCallback(async () => {
    const [stories, noteList] = await Promise.allSettled([
      showStories ? getStoryTray() : Promise.resolve([]),
      showNotes ? getNotes() : Promise.resolve(null),
    ]);
    // The feed and chat list show their own errors; an empty row is fine here.
    if (stories.status === 'fulfilled') setItems(stories.value);
    if (noteList.status === 'fulfilled' && noteList.value) setNotes(noteList.value);
    if (noteList.status === 'rejected') logger.debug('[Notes] Load failed:', noteList.reason?.code ?? 'UNKNOWN');
  }, [showNotes, showStories]);

  useImperativeHandle(ref, () => ({ reload: load }), [load]);

  const own = items.find((item) => item.isOwn);
  const entries = useMemo(
    () => (showNotes ? mergeTrayEntries(items, notes.notes) : items.filter((item) => !item.isOwn).map((item) => ({
      key: item.author.id,
      user: { id: item.author.id, username: item.author.username, avatarUrl: item.author.avatarUrl },
      story: item,
      note: null,
    }))),
    [items, notes.notes, showNotes],
  );
  const openEntry = openNoteUserId ? entries.find((entry) => entry.key === openNoteUserId && entry.note) ?? null : null;
  const myNote = notes.mine;

  // S17e: the viewer swipes through the row in this order.
  const openUser = (userId) => {
    const queue = setStoryQueue(trayQueue(items));
    router.push({ pathname: '/social/stories/[userId]', params: { userId, queue } });
  };

  const toggleLike = async (note, liked) => {
    setNotes((current) => ({ ...current, notes: setNoteLiked(current.notes, note.id, liked) }));
    try {
      await setNoteLike(note.id, liked);
    } catch (error) {
      setNotes((current) => ({ ...current, notes: setNoteLiked(current.notes, note.id, !liked) }));
      if (error?.code === 'NOTE_NOT_FOUND') {
        setOpenNoteUserId(null);
        void load();
      }
    }
  };

  const ownAvatarUser = myNote?.user ?? me ?? null;

  return (
    <>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={bleed ? { marginHorizontal: -horizontalInset } : null}
        contentContainerStyle={[styles.row, { paddingHorizontal: horizontalInset }]}
      >
        <View style={[styles.item, showNotes && styles.itemWithNote]}>
          <View style={styles.avatarSlot}>
          {own ? (
            <StoryRing
              uri={own.author.avatarUrl ?? me?.avatarUrl ?? null}
              username={own.author.username ?? me?.username ?? ''}
              size={AVATAR}
              state={own.hasUnseen ? 'unseen' : 'seen'}
              closeFriends={own.closeFriends === true}
              onPress={() => openUser(own.author.id)}
              onLongPress={() => router.push('/social/create-story')}
              accessibilityLabel="Deinen Moment ansehen"
            />
          ) : showStories ? (
            <AddMomentCircle
              onPress={() => router.push('/social/create-story')}
              onLongPress={() => router.push('/social/create-story')}
            />
          ) : (
            <StoryRing
              uri={ownAvatarUser?.avatarUrl ?? null}
              username={ownAvatarUser?.username ?? ''}
              size={AVATAR}
              state="none"
              onPress={() => setEditOpen(true)}
              accessibilityLabel="Deine Notiz"
            />
          )}
          {showNotes ? (
            <View style={styles.noteSlot} pointerEvents="box-none">
              <NoteBubble
                text={myNote?.text}
                placeholder={!myNote}
                onPress={() => setEditOpen(true)}
                accessibilityLabel={myNote ? `Deine Notiz: ${myNote.text}` : 'Notiz hinzufügen'}
              />
            </View>
          ) : null}
          </View>
          <Text style={styles.name} numberOfLines={1}>{showStories ? 'Dein Moment' : 'Deine Notiz'}</Text>
        </View>
        {entries.map((entry) => {
          const unseen = entry.story?.hasUnseen === true;
          return (
            <View key={entry.key} style={[styles.item, showNotes && styles.itemWithNote]}>
              <View style={styles.avatarSlot}>
              <StoryRing
                uri={entry.user.avatarUrl}
                username={entry.user.username}
                size={AVATAR}
                state={entry.story ? (unseen ? 'unseen' : 'seen') : 'none'}
                closeFriends={entry.story?.closeFriends === true}
                onPress={entry.story ? () => openUser(entry.user.id) : () => setOpenNoteUserId(entry.user.id)}
                preview
                accessibilityLabel={entry.story ? `Story von ${entry.user.username}` : `Notiz von ${entry.user.username}`}
              />
              {entry.note ? (
                <View style={styles.noteSlot} pointerEvents="box-none">
                  <NoteBubble
                    text={entry.note.text}
                    onPress={() => setOpenNoteUserId(entry.user.id)}
                    accessibilityLabel={`Notiz von ${entry.user.username}: ${entry.note.text}`}
                  />
                </View>
              ) : null}
              </View>
              <Text style={[styles.name, entry.story && !unseen && styles.seen]} numberOfLines={1}>{entry.user.username}</Text>
            </View>
          );
        })}
      </ScrollView>
      {showNotes ? (
        <>
          <NoteEditSheet
            visible={editOpen}
            note={myNote}
            me={me}
            onClose={() => setEditOpen(false)}
            onSaved={(saved) => setNotes((current) => ({ ...current, mine: saved }))}
          />
          <NoteViewSheet
            entry={openEntry}
            onClose={() => setOpenNoteUserId(null)}
            onToggleLike={toggleLike}
            onOpenStory={(entry) => {
              setOpenNoteUserId(null);
              openUser(entry.user.id);
            }}
            onReport={(entry) => {
              setOpenNoteUserId(null);
              setReportTarget({ type: 'note', id: entry.note.id, userId: entry.user.id, username: entry.user.username });
            }}
          />
          <ReportSheet target={reportTarget} onClose={() => setReportTarget(null)} onBlocked={() => void load()} />
        </>
      ) : null}
    </>
  );
}

export default forwardRef(StoryTray);

const styles = StyleSheet.create({
  row: { paddingVertical: sv(8), gap: s(10) },
  item: { alignItems: 'center', width: s(82) },
  itemWithNote: { paddingTop: NOTE_SPACE },
  avatarSlot: { width: RING, height: RING, alignItems: 'center', justifyContent: 'center' },
  noteSlot: {
    position: 'absolute',
    bottom: RING - NOTE_OVERLAP,
    left: -s(12),
    right: -s(12),
    alignItems: 'center',
    zIndex: 2,
  },
  name: { color: '#EDE7F0', fontSize: sf(13), marginTop: sv(8), maxWidth: s(82) },
  seen: { color: '#A39CA8' },
  addCircle: {
    width: RING,
    height: RING,
    borderRadius: RING / 2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(231,201,138,0.7)',
  },
});
