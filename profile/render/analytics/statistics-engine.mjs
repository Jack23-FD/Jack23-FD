import { formatMetricValue, logScaleBlocks, safeNonNegativeInt } from './analytics-utils.mjs';

/**
 * Normalizes the 5 core GitHub developer metrics from github.json.
 * Logarithmic scaling only affects visual tower height (`blocks`);
 * `value` and `formatted` always reflect the exact underlying metric.
 */
export function computeStatisticsMetrics(githubData, { maxBlocks = 12 } = {}) {
  if (!githubData || !githubData.profile || !githubData.statistics) {
    return {
      available: false,
      username: null,
      fetchedAt: null,
      metrics: []
    };
  }

  const rawMetrics = [
    {
      id: 'contributions',
      label: 'CONTRIBUTIONS',
      shortLabel: 'CONTRIB',
      value: safeNonNegativeInt(githubData.statistics.totalContributions)
    },
    {
      id: 'repositories',
      label: 'REPOSITORIES',
      shortLabel: 'REPOS',
      value: safeNonNegativeInt(githubData.profile.publicRepositories)
    },
    {
      id: 'stars',
      label: 'TOTAL STARS',
      shortLabel: 'STARS',
      value: safeNonNegativeInt(githubData.statistics.totalStars)
    },
    {
      id: 'pullRequests',
      label: 'PULL REQUESTS',
      shortLabel: 'PRS',
      value: safeNonNegativeInt(githubData.statistics.pullRequests)
    },
    {
      id: 'issues',
      label: 'ISSUES',
      shortLabel: 'ISSUES',
      value: safeNonNegativeInt(githubData.statistics.issues)
    }
  ];

  const maxValue = Math.max(1, ...rawMetrics.map((m) => m.value));

  const metrics = rawMetrics.map((m) => ({
    ...m,
    formatted: formatMetricValue(m.value),
    blocks: logScaleBlocks(m.value, maxValue, maxBlocks),
    maxBlocks
  }));

  return {
    available: true,
    username: githubData.profile.username,
    fetchedAt: githubData.metadata?.fetchedAt ?? null,
    maxValue,
    metrics
  };
}
