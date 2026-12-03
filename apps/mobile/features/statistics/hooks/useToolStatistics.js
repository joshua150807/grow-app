import { useCallback } from 'react';

import { getToolStatistics } from '../services/statisticsApi';
import { usePeriodStatistics } from './usePeriodStatistics';

/** Detail statistics of one tool, starting with the period and anchor the user came from. */
export function useToolStatistics(tool, { initialPeriod, initialAnchor }) {
  const loader = useCallback(({ period, anchor }) => getToolStatistics({ tool, period, anchor }), [tool]);
  return usePeriodStatistics(loader, { initialPeriod, initialAnchor, logLabel: `Statistics ${tool}` });
}
