function name(username) {
  return typeof username === 'string' && username ? `@${username}` : 'Jemand';
}

function joinNames(usernames) {
  const names = (Array.isArray(usernames) ? usernames : []).map(name);
  if (names.length <= 1) return names[0] ?? 'jemanden';
  return `${names.slice(0, -1).join(', ')} und ${names[names.length - 1]}`;
}

/** German text for group system messages (membership/title changes). */
export function formatSystemEvent(event, currentUserId) {
  if (!event || typeof event !== 'object') return 'Gruppe aktualisiert';
  const isMe = event.actor_id && event.actor_id === currentUserId;
  const actor = isMe ? 'Du' : name(event.actor_username);
  const has = isMe ? 'hast' : 'hat';
  const targetIds = Array.isArray(event.target_ids) ? event.target_ids : [];
  const title = typeof event.title === 'string' ? event.title : '';

  switch (event.type) {
    case 'group_created':
      return `${actor} ${has} die Gruppe „${title || 'Gruppe'}“ erstellt.`;
    case 'renamed':
      return `${actor} ${has} die Gruppe in „${title}“ umbenannt.`;
    case 'member_added':
      if (!isMe && targetIds.includes(currentUserId)) return `${actor} hat dich hinzugefügt.`;
      return `${actor} ${has} ${joinNames(event.target_usernames)} hinzugefügt.`;
    case 'member_removed':
      return `${actor} ${has} ${joinNames(event.target_usernames)} entfernt.`;
    case 'member_left': {
      const left = `${actor} ${has} die Gruppe verlassen.`;
      if (!event.new_owner_id) return left;
      if (event.new_owner_id === currentUserId) return `${left} Du bist jetzt Admin.`;
      return `${left} ${name(event.new_owner_username)} ist jetzt Admin.`;
    }
    // B2b
    case 'message_pinned':
      return `${actor} ${has} eine Nachricht angepinnt.`;
    case 'admin_added':
      if (!isMe && targetIds.includes(currentUserId)) return `${actor} hat dich zum Admin gemacht.`;
      return `${actor} ${has} ${joinNames(event.target_usernames)} zum Admin gemacht.`;
    case 'admin_removed':
      if (!isMe && targetIds.includes(currentUserId)) return `${actor} hat dir die Admin-Rolle genommen.`;
      return `${actor} ${has} ${joinNames(event.target_usernames)} die Admin-Rolle genommen.`;
    default:
      return 'Gruppe aktualisiert';
  }
}
