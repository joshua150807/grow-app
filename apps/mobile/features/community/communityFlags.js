// Community is part of every build since the first full release. The emergency switch is the
// API's COMMUNITY_ENABLED: with it off, every community route answers 404 and the app shows
// "Community ist gerade nicht verfügbar".
export function isCommunityEnabled() {
  return true;
}
