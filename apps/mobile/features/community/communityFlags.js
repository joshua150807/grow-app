// EXPO_PUBLIC_* values are inlined when the bundle is built, so this is a per-bundle switch.
// The remote kill switch is the API's COMMUNITY_ENABLED (routes answer 404 when off).
const COMMUNITY_ENABLED = process.env.EXPO_PUBLIC_COMMUNITY_ENABLED === 'true';

export function isCommunityEnabled() {
  return COMMUNITY_ENABLED;
}
