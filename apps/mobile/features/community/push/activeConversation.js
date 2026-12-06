// The chat currently on screen; pushes for it are not shown as banners.
let activeConversationId = null;

export function setActiveConversationId(conversationId) {
  activeConversationId = conversationId || null;
}

export function clearActiveConversationId(conversationId) {
  if (!conversationId || activeConversationId === conversationId) activeConversationId = null;
}

export function getActiveConversationId() {
  return activeConversationId;
}
