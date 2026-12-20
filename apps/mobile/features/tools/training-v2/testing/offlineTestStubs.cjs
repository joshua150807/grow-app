// Neutraler Ersatz für die Offline-Anbindung (OFF-5): immer online, kein Cache,
// leere Outbox. Tests, die das Offline-Verhalten prüfen, geben eigene Mocks mit.
const offlineStub = {
  OFFLINE_WRITE_MESSAGE: 'Du bist offline.',
  isTrainingV2Offline: () => false,
  reportTrainingV2WriteBlocked() {},
  isTrainingV2TransportError: () => false,
  readTrainingV2StoredOwnerId: async () => null,
  trainingV2Fetch: (...args) => global.fetch(...args),
  rememberTrainingV2Read() {},
  recallTrainingV2Read: () => undefined,
  getTrainingV2Outbox: async () => [],
  removeTrainingV2OutboxEntry: async () => [],
  scheduleTrainingV2OutboxRetry: async () => [],
  markTrainingV2OutboxTerminal: async () => [],
  subscribeTrainingV2Outbox: () => () => {},
  enqueueTrainingV2Session: async () => [],
};
const pendingSessionsStub = {
  useTrainingV2PendingSessions: () => ({ sessions: [], removeSession: async () => {} }),
};
const DEFAULT_MOCKS = [
  [/(^|\/)trainingV2Offline(\.js)?$/, offlineStub],
  [/(^|\/)useTrainingV2PendingSessions(\.js)?$/, pendingSessionsStub],
  // Layout-only wrapper (fixed back header): renders its children, like a plain View.
  [/(^|\/)TrainingV2FixedHeader(\.jsx)?$/, { TrainingV2FixedHeader: 'TrainingV2FixedHeader' }],
  [/(^|\/)TrainingV2CategoryTabs(\.jsx)?$/, { TrainingV2CategoryTabs: 'TrainingV2CategoryTabs' }],
];


function defaultMockFor(request) {
  const match = DEFAULT_MOCKS.find(([pattern]) => pattern.test(request));
  return match ? match[1] : undefined;
}

module.exports = { offlineStub, pendingSessionsStub, defaultMockFor };
