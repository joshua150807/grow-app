/**
 * What the follow button on a profile or in a list shows and does.
 * `followsYou` turns "Folgen" into "Zurückfolgen".
 */
export function getFollowAction(status, { followsYou = false } = {}) {
  switch (status) {
    case 'accepted':
      return { key: 'unfollow', label: 'Gefolgt', icon: 'checkmark', variant: 'secondary' };
    case 'pending':
      return { key: 'unfollow', label: 'Angefragt', icon: 'time-outline', variant: 'secondary' };
    default:
      return { key: 'follow', label: followsYou ? 'Zurückfolgen' : 'Folgen', icon: 'person-add-outline', variant: 'primary' };
  }
}

/** Optimistic profile update after a follow action; counts change only for accepted follows. */
export function applyFollowResult(profile, previousStatus, nextStatus) {
  if (!profile) return profile;
  const delta = (nextStatus === 'accepted' ? 1 : 0) - (previousStatus === 'accepted' ? 1 : 0);
  const followStatus = nextStatus;
  return {
    ...profile,
    followStatus,
    canViewContent: profile.isSelf || (!profile.blockedByMe && (!profile.isPrivate || followStatus === 'accepted')),
    counts: { ...profile.counts, followers: Math.max(0, profile.counts.followers + delta) },
  };
}

/** Confirmation text before unfollowing; null when no confirmation is needed. */
export function getUnfollowConfirmation(status, { username, isPrivate }) {
  if (status === 'pending') return null;
  if (status !== 'accepted') return null;
  return isPrivate
    ? `Das Profil von @${username} ist privat. Wenn du entfolgst, musst du erneut anfragen, um Beiträge und Stories zu sehen.`
    : `Du folgst @${username} dann nicht mehr.`;
}

export function formatCount(value) {
  const number = Math.max(0, Number(value) || 0);
  if (number >= 1_000_000) return `${(number / 1_000_000).toLocaleString('de-DE', { maximumFractionDigits: 1 })} Mio.`;
  if (number >= 10_000) return `${(number / 1_000).toLocaleString('de-DE', { maximumFractionDigits: 1 })} Tsd.`;
  return number.toLocaleString('de-DE');
}
