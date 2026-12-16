import { formatGoal } from './challengeFormat';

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
    // C3: challenge chat
    case 'challenge_linked': {
      const goal = challengeGoal(event);
      return `Chat zur Challenge „${challengeTitle(event)}“${goal ? `: ${goal}` : ''}.`;
    }
    case 'challenge_joined':
      return isMe ? 'Du machst bei der Challenge mit.' : `${actor} macht bei der Challenge mit.`;
    case 'challenge_started':
      return `🏁 Die Challenge „${challengeTitle(event)}“ startet heute. Viel Erfolg!`;
    case 'challenge_goal':
      return isMe ? '🎉 Du hast das Ziel erreicht!' : `🎉 ${actor} hat das Ziel erreicht!`;
    case 'challenge_summary':
      return formatChallengeSummary(event, currentUserId);
    case 'challenge_ended': {
      const done = Array.isArray(event.completed_usernames) ? event.completed_usernames : [];
      const result = done.length ? `Geschafft: ${joinNames(done)}.` : 'Diesmal hat niemand das Ziel erreicht.';
      const podium = formatPodium(event.podium);
      return `🏁 „${challengeTitle(event)}“ ist vorbei. ${result}${podium ? ` ${podium}` : ''}`;
    }
    case 'challenge_cancelled':
      if (!event.actor_id) return `Die Challenge „${challengeTitle(event)}“ wurde abgesagt.`;
      return isMe ? `Du hast die Challenge „${challengeTitle(event)}“ abgesagt.` : `${actor} hat die Challenge „${challengeTitle(event)}“ abgesagt.`;
    default:
      return 'Gruppe aktualisiert';
  }
}

const MEDALS = { 1: '🥇', 2: '🥈', 3: '🥉' };

/** C4: "🥇 @anna · 🥈 @ben · 🥉 @carl" (tied places share a medal). */
function formatPodium(podium) {
  if (!Array.isArray(podium)) return '';
  return podium
    .filter((entry) => entry && typeof entry.username === 'string' && MEDALS[entry.rank])
    .map((entry) => `${MEDALS[entry.rank]} ${name(entry.username)}`)
    .join(' · ');
}

function challengeTitle(event) {
  return typeof event.challenge_title === 'string' && event.challenge_title ? event.challenge_title : 'Challenge';
}

function challengeGoal(event) {
  if (!event.metric || !event.goal_type || !Number(event.target)) return null;
  const goal = formatGoal({ metric: event.metric, goalType: event.goal_type, target: Number(event.target) });
  const days = Number(event.days);
  return days > 0 ? `${goal}, ${days} Tage` : goal;
}

/** C3: "📊 Tagesstand: Heute geschafft: @anna und @ben. Noch offen: 1." or the top of a total goal. */
function formatChallengeSummary(event) {
  if (Array.isArray(event.standings)) {
    const top = event.standings
      .filter((entry) => entry && typeof entry.username === 'string')
      .map((entry) => `${name(entry.username)} ${Math.max(0, Math.round(Number(entry.percent) || 0))} %`);
    return top.length ? `📊 Tagesstand: ${top.join(' · ')}` : '📊 Tagesstand: Noch keine Werte.';
  }
  const met = Array.isArray(event.met_usernames) ? event.met_usernames : [];
  const open = Math.max(0, Number(event.open_count) || 0);
  const done = met.length ? `Heute geschafft: ${joinNames(met)}.` : 'Heute hat es noch niemand geschafft.';
  return open > 0 ? `📊 Tagesstand: ${done} Noch offen: ${open}.` : `📊 Tagesstand: ${done} Alle haben es geschafft! 💪`;
}

/** C3: system messages that belong to a challenge open it on tap. */
export function getSystemEventChallengeId(event) {
  return event && typeof event.type === 'string' && event.type.startsWith('challenge_') && typeof event.challenge_id === 'string'
    ? event.challenge_id
    : null;
}
