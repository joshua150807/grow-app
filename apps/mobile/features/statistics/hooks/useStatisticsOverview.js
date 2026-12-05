import { getStatisticsOverview } from '../services/statisticsApi';
import { usePeriodStatistics } from './usePeriodStatistics';

/** Statistics overview (Gesamtstatistik) for the selected period. */
export function useStatisticsOverview(initialPeriod) {
  return usePeriodStatistics(getStatisticsOverview, { initialPeriod, logLabel: 'Statistics overview' });
}
