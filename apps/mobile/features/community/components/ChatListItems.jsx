import { useRef, useState } from 'react';
import { router } from 'expo-router';

import { canChangeChatState } from '../utils/chatListState';
import ChatActionSheet from './ChatActionSheet';
import ConversationRow from './ConversationRow';
import SwipeableChatRow from './SwipeableChatRow';

/**
 * B3: chat rows with "nach links wischen" (Anpinnen / Archivieren) and "gedrückt halten"
 * (Anpinnen, Stummschalten, Archivieren). `chats` is the useConversations result.
 */
export default function ChatListItems({ conversations, chats, currentUserId }) {
  const [openId, setOpenId] = useState(null);
  const [sheetId, setSheetId] = useState(null);
  // A swipe must not also open the chat (some platforms still deliver the press).
  const swipedAtRef = useRef(0);
  const markSwipe = () => { swipedAtRef.current = Date.now(); };
  const recentlySwiped = () => Date.now() - swipedAtRef.current < 600;
  const sheetConversation = sheetId ? chats.conversations.find((item) => item.id === sheetId) ?? null : null;

  const swipeActions = (conversation) => {
    if (!canChangeChatState(conversation)) return [];
    const pin = conversation.pinned
      ? { key: 'unpin', icon: 'pin-outline', label: 'Lösen', onPress: () => chats.setPinned(conversation.id, false) }
      : { key: 'pin', icon: 'pin', label: 'Anpinnen', onPress: () => chats.setPinned(conversation.id, true) };
    const archive = conversation.archived
      ? { key: 'unarchive', icon: 'arrow-undo-outline', label: 'Zurückholen', tone: 'gold', onPress: () => chats.setArchived(conversation.id, false) }
      : { key: 'archive', icon: 'archive-outline', label: 'Archivieren', tone: 'gold', onPress: () => chats.setArchived(conversation.id, true) };
    return [pin, archive];
  };

  return (
    <>
      {conversations.map((conversation) => (
        <SwipeableChatRow
          key={conversation.id}
          rowId={conversation.id}
          openId={openId}
          onOpen={setOpenId}
          onSwipe={markSwipe}
          actions={swipeActions(conversation)}
        >
          <ConversationRow
            conversation={conversation}
            currentUserId={currentUserId}
            onPress={() => {
              if (recentlySwiped()) return;
              router.push(`/chat/${conversation.id}`);
            }}
            onLongPress={() => {
              if (recentlySwiped()) return;
              setOpenId(null);
              setSheetId(conversation.id);
            }}
          />
        </SwipeableChatRow>
      ))}
      <ChatActionSheet
        conversation={sheetConversation}
        onClose={() => setSheetId(null)}
        onPin={(pinned) => chats.setPinned(sheetConversation.id, pinned)}
        onMute={(option) => chats.setMuted(sheetConversation.id, option)}
        onArchive={(archived) => chats.setArchived(sheetConversation.id, archived)}
      />
    </>
  );
}
