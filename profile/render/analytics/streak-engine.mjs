import { safeNonNegativeInt } from './analytics-utils.mjs';

/**
 * Prepares streak summary directly from Phase 5 validated github.json
 * without recalculating or inventing inconsistent values.
 */
export function extractStreakSummary(githubData) {
  if (!githubData || !githubData.contributions || !githubData.statistics) {
    return {
      available: false,
      totalContributions: 0,
      currentStreak: { count: 0, startDate: null, endDate: null },
      longestStreak: { count: 0, startDate: null, endDate: null },
      semantics: null
    };
  }

  const cur = githubData.contributions.currentStreak || {};
  const lng = githubData.contributions.longestStreak || {};

  return {
    available: true,
    totalContributions: safeNonNegativeInt(githubData.statistics.totalContributions),
    currentStreak: {
      count: safeNonNegativeInt(cur.count),
      startDate: cur.startDate ?? null,
      endDate: cur.endDate ?? null
    },
    longestStreak: {
      count: safeNonNegativeInt(lng.count),
      startDate: lng.startDate ?? null,
      endDate: lng.endDate ?? null
    },
    semantics: githubData.contributions.streakSemantics || 'UTC calendar days'
  };
}
