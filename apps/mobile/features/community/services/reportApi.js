import { requestApiV1 } from '../../../services/apiClient';

export function reportContent({ targetType, targetId, reason, note }) {
  return requestApiV1('/v1/reports', {
    method: 'POST',
    body: {
      target_type: targetType,
      target_id: targetId,
      reason,
      ...(note ? { note } : {}),
    },
  }, (payload) => ({ id: payload?.report?.id ?? null }));
}
