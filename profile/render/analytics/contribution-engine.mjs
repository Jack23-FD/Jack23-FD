const MONTH_NAMES = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/**
 * Maps a daily contribution count to intensity level 0..4 based on maxCount.
 */
export function getIntensityLevel(count, maxCount) {
  if (!count || count <= 0) return 0;
  if (maxCount <= 1) return 4;
  const ratio = count / maxCount;
  if (ratio <= 0.25) return 1;
  if (ratio <= 0.5) return 2;
  if (ratio <= 0.75) return 3;
  return 4;
}

/**
 * Converts github.json contribution calendar into a 7-row (Sun..Sat) x N-week matrix,
 * preserving exact UTC dates, month labels, and longest-streak highlighting.
 */
export function buildContributionCalendarMatrix(githubData) {
  const calendar = githubData?.contributions?.calendar;
  if (!githubData || !Array.isArray(calendar)) {
    return {
      available: false,
      weeks: 0,
      cells: [],
      monthLabels: [],
      maxCount: 0
    };
  }

  if (calendar.length === 0) {
    return {
      available: true,
      weeks: 0,
      cells: [],
      monthLabels: [],
      maxCount: 0
    };
  }

  const sorted = [...calendar].sort((a, b) => a.date.localeCompare(b.date));
  const maxCount = Math.max(0, ...sorted.map((d) => Number(d.contributionCount || 0)));

  const longestStart = githubData.contributions?.longestStreak?.startDate ?? null;
  const longestEnd = githubData.contributions?.longestStreak?.endDate ?? null;

  const firstDate = new Date(`${sorted[0].date}T00:00:00Z`);
  const firstSunday = new Date(firstDate.getTime() - firstDate.getUTCDay() * 86400000);

  const cells = [];
  const monthLabels = [];
  const seenMonths = new Set();

  for (const day of sorted) {
    const dt = new Date(`${day.date}T00:00:00Z`);
    const weekday = dt.getUTCDay(); // 0=Sun..6=Sat
    const diffDays = Math.round((dt.getTime() - firstSunday.getTime()) / 86400000);
    const weekCol = Math.floor(diffDays / 7);
    const count = Math.max(0, Number(day.contributionCount || 0));
    const inLongestStreak = Boolean(
      longestStart && longestEnd && day.date >= longestStart && day.date <= longestEnd && count > 0
    );

    const monthKey = day.date.slice(0, 7);
    if (!seenMonths.has(monthKey) && dt.getUTCDate() <= 7) {
      seenMonths.add(monthKey);
      monthLabels.push({
        weekCol,
        label: MONTH_NAMES[dt.getUTCMonth()]
      });
    }

    cells.push({
      date: day.date,
      row: weekday,
      col: weekCol,
      count,
      level: getIntensityLevel(count, maxCount),
      inLongestStreak
    });
  }

  const weeks = cells.reduce((max, c) => Math.max(max, c.col + 1), 0);

  return {
    available: true,
    weeks,
    cells,
    monthLabels,
    maxCount,
    startDate: sorted[0].date,
    endDate: sorted[sorted.length - 1].date
  };
}
