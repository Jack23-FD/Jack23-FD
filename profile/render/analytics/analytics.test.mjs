import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';

import { logScaleBlocks, largestRemainderAllocate } from './analytics-utils.mjs';
import { computeStatisticsMetrics } from './statistics-engine.mjs';
import { computeLanguageDistribution } from './language-engine.mjs';
import { buildContributionCalendarMatrix, getIntensityLevel } from './contribution-engine.mjs';
import { extractStreakSummary } from './streak-engine.mjs';
import { generateStatsCard } from '../cards/stats.mjs';
import { generateLanguagesCard } from '../cards/languages.mjs';
import { generateStreakCard } from '../cards/streak.mjs';

function makeFixtureData(overrides = {}) {
  return {
    profile: {
      username: 'Jack23-FD',
      name: 'JAWAHAR',
      followers: 15,
      publicRepositories: 12
    },
    statistics: {
      totalStars: 8,
      totalForks: 3,
      pullRequests: 14,
      issues: 6,
      totalContributions: 320,
      commitContributions: 280
    },
    contributions: {
      calendar: [
        { date: '2024-02-28', contributionCount: 2, weekday: 3 },
        { date: '2024-02-29', contributionCount: 6, weekday: 4 }, // leap day
        { date: '2024-03-01', contributionCount: 4, weekday: 5 },
        { date: '2024-03-03', contributionCount: 1, weekday: 0 }  // missing 2024-03-02
      ],
      currentStreak: { count: 1, startDate: '2024-03-03', endDate: '2024-03-03' },
      longestStreak: { count: 3, startDate: '2024-02-28', endDate: '2024-03-01' },
      streakSemantics: 'UTC calendar days'
    },
    languages: [
      { name: 'Java', color: '#b07219', bytes: 50000 },
      { name: 'TypeScript', color: '#3178c6', bytes: 30000 },
      { name: 'JavaScript', color: '#f1e05a', bytes: 19700 },
      { name: 'Shell', color: '#89e051', bytes: 300 } // small language 0.3%
    ],
    metadata: {
      fetchedAt: '2026-12-18T12:00:00.000Z',
      username: 'Jack23-FD',
      dataSource: 'Fixture'
    },
    ...overrides
  };
}

test('Statistics: valid numbers, zero values, missing values, large values & log scaling', () => {
  assert.equal(logScaleBlocks(0, 1000, 12), 0);
  assert.ok(logScaleBlocks(2, 10000, 12) >= 1, 'Small non-zero value stays visible');
  assert.equal(logScaleBlocks(10000, 10000, 12), 12);

  const missing = computeStatisticsMetrics(null);
  assert.equal(missing.available, false);

  const zeroData = computeStatisticsMetrics(makeFixtureData({
    profile: { username: 'Jack23-FD', publicRepositories: 0 },
    statistics: { totalContributions: 0, totalStars: 0, pullRequests: 0, issues: 0 }
  }));
  assert.equal(zeroData.available, true);
  assert.ok(zeroData.metrics.every((m) => m.value === 0 && m.blocks === 0));

  const largeData = computeStatisticsMetrics(makeFixtureData({
    statistics: { totalContributions: 125000, totalStars: 4, pullRequests: 10, issues: 2 }
  }));
  assert.equal(largeData.metrics[0].formatted, '125,000');
  assert.equal(largeData.metrics[0].blocks, 12);
});

test('Languages: largest-remainder allocation sums to exactly 100 squares & preserves small languages', () => {
  const empty = computeLanguageDistribution({ languages: [] });
  assert.equal(empty.available, true);
  assert.equal(empty.squares.length, 0);

  const dist = computeLanguageDistribution(makeFixtureData());
  assert.equal(dist.squares.length, 100);
  const sumSquares = dist.languages.reduce((s, l) => s + l.squares, 0);
  assert.equal(sumSquares, 100);

  const shell = dist.languages.find((l) => l.name === 'Shell');
  assert.ok(shell && shell.squares >= 1, 'Small language (0.3%) is preserved with >= 1 square');

  const alloc = largestRemainderAllocate([
    { name: 'A', bytes: 1 },
    { name: 'B', bytes: 1 },
    { name: 'C', bytes: 1 }
  ], 100);
  assert.equal(alloc.reduce((s, x) => s + x.squares, 0), 100);
});

test('Contributions: leap years, weekday positioning, missing days, and intensities', () => {
  assert.equal(getIntensityLevel(0, 10), 0);
  assert.equal(getIntensityLevel(2, 10), 1);
  assert.equal(getIntensityLevel(5, 10), 2);
  assert.equal(getIntensityLevel(7, 10), 3);
  assert.equal(getIntensityLevel(10, 10), 4);

  const matrix = buildContributionCalendarMatrix(makeFixtureData());
  assert.equal(matrix.available, true);
  assert.equal(matrix.cells.length, 4);

  const leapDay = matrix.cells.find((c) => c.date === '2024-02-29');
  assert.ok(leapDay);
  assert.equal(leapDay.row, 4); // Thursday
  assert.equal(leapDay.inLongestStreak, true);

  const mar3 = matrix.cells.find((c) => c.date === '2024-03-03');
  assert.equal(mar3.row, 0); // Sunday
  assert.equal(mar3.col, 1); // Next week column after missing Saturday
});

test('Streak: zero streak, current/longest streak, and date range', () => {
  const zero = extractStreakSummary(makeFixtureData({
    statistics: { totalContributions: 0 },
    contributions: {
      currentStreak: { count: 0, startDate: null, endDate: null },
      longestStreak: { count: 0, startDate: null, endDate: null }
    }
  }));
  assert.equal(zero.currentStreak.count, 0);
  assert.equal(zero.longestStreak.count, 0);

  const valid = extractStreakSummary(makeFixtureData());
  assert.equal(valid.totalContributions, 320);
  assert.equal(valid.currentStreak.count, 1);
  assert.equal(valid.longestStreak.count, 3);
  assert.equal(valid.longestStreak.startDate, '2024-02-28');
  assert.equal(valid.longestStreak.endDate, '2024-03-01');
});

test('SVG cards: valid XML, dimensions, reduced-motion, and unavailable fallback', async () => {
  const config = JSON.parse(await fs.readFile(path.resolve('profile/config.json'), 'utf8'));
  const fixture = makeFixtureData();

  for (const themeName of ['dark', 'light']) {
    const st = await generateStatsCard(config, themeName, { githubData: fixture });
    assert.ok(st.svg.includes('viewBox="0 0 630 420"'));
    assert.ok(st.svg.includes('prefers-reduced-motion'));
    assert.ok(st.svg.includes('320'));

    const lg = await generateLanguagesCard(config, themeName, { githubData: fixture });
    assert.ok(lg.svg.includes('viewBox="0 0 630 420"'));
    assert.ok(lg.svg.includes('Java'));

    const sk = await generateStreakCard(config, themeName, { githubData: fixture });
    assert.ok(sk.svg.includes('viewBox="0 0 1280 420"'));
    assert.ok(sk.svg.includes('2024-02-28 to 2024-03-01'));

    // Unavailable state (null data) must not invent numbers
    const stMissing = await generateStatsCard(config, themeName, { githubData: null });
    assert.equal(stMissing.meta.available, false);
    assert.ok(stMissing.svg.includes('GITHUB DATA UNAVAILABLE'));
  }
});
