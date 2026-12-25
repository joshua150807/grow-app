import { logger } from '../../../../lib/logger';
import { tools } from '../../../../data/tools';
import { ApiError, requestApiV1 } from '../../../../services/apiClient';
import { supabase } from '../../../../services/supabaseClient';
import { findTrackedForPath } from '../utils/trackedPaths';

const MIN_DURATION_SECONDS = 2;
const MAX_DURATION_SECONDS = 6 * 60 * 60;

/** Tool or app area (feed, community, social, mentor) for a route; null when it is not tracked. */
export function getTrackedToolForPath(pathname) {
  return findTrackedForPath(pathname, tools);
}

/**
 * Old APIs (before the admin analytics V2) have no event endpoint: then the event goes straight
 * into tool_usage_events like before (RLS: own rows only).
 */
async function insertDirectly(event) {
  const { data: { user } = {}, error: userError } = await supabase.auth.getUser();
  if (userError || !user?.id) return;
  const { error } = await supabase.from('tool_usage_events').insert({ user_id: user.id, ...event });
  if (error) logger.debug('[ToolAnalytics] direct event failed:', error);
}

async function sendEvent(tool, eventType, durationSeconds = 0) {
  const body = eventType === 'duration'
    ? { event_type: 'duration', tool_id: tool.id, duration_seconds: durationSeconds }
    : { event_type: 'open', tool_id: tool.id };
  try {
    await requestApiV1('/v1/analytics/tool-events', { method: 'POST', body });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      await insertDirectly({ tool_id: tool.id, tool_title: tool.title ?? tool.id, event_type: eventType, duration_seconds: durationSeconds });
      return;
    }
    logger.debug(`[ToolAnalytics] ${eventType} event failed:`, error);
  }
}

export async function trackToolOpen(tool) {
  if (!tool?.id) return;
  try {
    await sendEvent(tool, 'open');
  } catch (error) {
    logger.debug('[ToolAnalytics] open event failed:', error);
  }
}

export async function trackToolDuration(tool, durationSeconds) {
  const seconds = Math.min(MAX_DURATION_SECONDS, Math.round(Number(durationSeconds ?? 0)));
  if (!tool?.id || !Number.isFinite(seconds) || seconds < MIN_DURATION_SECONDS) return;
  try {
    await sendEvent(tool, 'duration', seconds);
  } catch (error) {
    logger.debug('[ToolAnalytics] duration event failed:', error);
  }
}
