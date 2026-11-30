/** Primary action for a user row/profile, based on the relationship from the API. */
export function getRelationshipAction(relationship) {
  switch (relationship) {
    case 'friends':
      return { key: 'friends', label: 'Befreundet', icon: 'checkmark-circle', disabled: true };
    case 'outgoing_pending':
      return { key: 'cancel', label: 'Angefragt', icon: 'time-outline', disabled: false };
    case 'incoming_pending':
      return { key: 'accept', label: 'Annehmen', icon: 'person-add', disabled: false };
    default:
      return { key: 'add', label: 'Hinzufügen', icon: 'person-add-outline', disabled: false };
  }
}

/** Optimistic relationship after an action succeeded. */
export function applyRelationshipResult(user, actionKey, result = {}) {
  switch (actionKey) {
    case 'add':
      return {
        ...user,
        relationship: result.status === 'accepted' ? 'friends' : 'outgoing_pending',
        friendshipId: result.id ?? user.friendshipId ?? null,
      };
    case 'accept':
      return { ...user, relationship: 'friends' };
    case 'cancel':
    case 'decline':
    case 'remove':
      return { ...user, relationship: 'none', friendshipId: null };
    default:
      return user;
  }
}
