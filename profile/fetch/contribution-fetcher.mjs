import { GitHubApiError } from './github-client.mjs';
import { CONTRIBUTIONS_QUERY } from './graphql-queries.mjs';

export function resolveContributionRange(contributionYear = 'rolling', now = new Date()) {
  if (contributionYear === 'rolling' || !contributionYear) {
    const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59));
    const from = new Date(to.getTime() - 364 * 24 * 60 * 60 * 1000);
    from.setUTCHours(0, 0, 0, 0);
    return {
      mode: 'rolling-365d',
      from: from.toISOString(),
      to: to.toISOString()
    };
  }

  const yearNum = Number(contributionYear);
  if (!Number.isInteger(yearNum) || yearNum < 2008 || yearNum > 2100) {
    throw new Error(`Invalid contributionYear: ${contributionYear}`);
  }
  return {
    mode: `year-${yearNum}`,
    from: `${yearNum}-01-01T00:00:00.000Z`,
    to: `${yearNum}-12-31T23:59:59.999Z`
  };
}

/**
 * Pure helper to calculate current & longest streaks from sorted daily contribution entries.
 * Streak semantics:
 * - Uses UTC calendar dates (YYYY-MM-DD) returned by GitHub's contributionCalendar.
 * - Current streak counts consecutive days with contributionCount > 0 ending on today (UTC),
 *   or ending on yesterday (UTC) if today currently has 0 contributions.
 */
export function calculateStreaks(days, referenceDateUtc = new Date().toISOString().slice(0, 10)) {
  if (!Array.isArray(days) || days.length === 0) {
    return {
      currentStreak: { count: 0, startDate: null, endDate: null, activeToday: false },
      longestStreak: { count: 0, startDate: null, endDate: null }
    };
  }

  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));

  // Longest streak
  let longest = { count: 0, startDate: null, endDate: null };
  let runCount = 0;
  let runStart = null;
  let prevDate = null;

  for (const day of sorted) {
    const isConsecutive = prevDate
      ? (new Date(`${day.date}T00:00:00Z`) - new Date(`${prevDate}T00:00:00Z`)) === 86400000
      : false;

    if (day.contributionCount > 0) {
      if (runCount === 0 || !isConsecutive) {
        runCount = 1;
        runStart = day.date;
      } else {
        runCount += 1;
      }
      if (runCount > longest.count) {
        longest = { count: runCount, startDate: runStart, endDate: day.date };
      }
    } else {
      runCount = 0;
      runStart = null;
    }
    prevDate = day.date;
  }

  // Current streak
  const dayMap = new Map(sorted.map((d) => [d.date, d.contributionCount]));
  const todayCount = dayMap.get(referenceDateUtc) ?? 0;
  const activeToday = todayCount > 0;

  let cursor = new Date(`${referenceDateUtc}T00:00:00Z`);
  if (!activeToday) {
    // Allow streak to continue from yesterday if today has 0 contributions so far
    cursor = new Date(cursor.getTime() - 86400000);
  }

  let currentCount = 0;
  let currentEnd = null;
  let currentStart = null;

  while (true) {
    const key = cursor.toISOString().slice(0, 10);
    const count = dayMap.get(key);
    if (count && count > 0) {
      if (currentEnd === null) currentEnd = key;
      currentStart = key;
      currentCount += 1;
      cursor = new Date(cursor.getTime() - 86400000);
    } else {
      break;
    }
  }

  return {
    currentStreak: {
      count: currentCount,
      startDate: currentStart,
      endDate: currentEnd,
      activeToday
    },
    longestStreak: longest
  };
}

/**
 * Fetches and normalizes GitHub contribution calendar and streak data.
 */
export async function fetchContributionsData(client, username, { contributionYear = 'rolling', now = new Date() } = {}) {
  const range = resolveContributionRange(contributionYear, now);
  const { data } = await client.query(CONTRIBUTIONS_QUERY, {
    login: username,
    from: range.from,
    to: range.to
  });

  const collection = data?.user?.contributionsCollection;
  const calendar = collection?.contributionCalendar;
  if (!collection || !calendar || !Array.isArray(calendar.weeks)) {
    throw new GitHubApiError('Incomplete contribution calendar in GitHub GraphQL response', {
      code: 'INCOMPLETE_RESPONSE'
    });
  }

  const days = [];
  for (const week of calendar.weeks) {
    if (!Array.isArray(week?.contributionDays)) continue;
    for (const day of week.contributionDays) {
      if (!day?.date) continue;
      days.push({
        date: day.date,
        contributionCount: Number(day.contributionCount ?? 0),
        weekday: Number(day.weekday ?? 0)
      });
    }
  }

  days.sort((a, b) => a.date.localeCompare(b.date));
  const refDate = now.toISOString().slice(0, 10);
  const streaks = calculateStreaks(days, refDate);

  return {
    range,
    totalContributions: Number(calendar.totalContributions ?? 0),
    commitContributions: Number(collection.totalCommitContributions ?? 0),
    pullRequestContributions: Number(collection.totalPullRequestContributions ?? 0),
    issueContributions: Number(collection.totalIssueContributions ?? 0),
    repositoryContributions: Number(collection.totalRepositoryContributions ?? 0),
    restrictedContributions: Number(collection.restrictedContributionsCount ?? 0),
    calendar: days,
    currentStreak: streaks.currentStreak,
    longestStreak: streaks.longestStreak,
    streakSemantics: 'UTC calendar days; current streak includes today if >0, or ends yesterday if today is 0.'
  };
}
