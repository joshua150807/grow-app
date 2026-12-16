// Deep-Work-Sync ist standardmäßig an: nur synchronisierte Sessions erreichen das Backend
// und bringen Grow Points. `EXPO_PUBLIC_DEEP_WORK_SYNC_ENABLED=false` bleibt als Notschalter.
export function isDeepWorkSyncEnabled() {
  return process.env.EXPO_PUBLIC_DEEP_WORK_SYNC_ENABLED !== 'false';
}
