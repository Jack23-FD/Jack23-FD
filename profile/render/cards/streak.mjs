import { createPixelGrid, renderPixelGrid } from '../engine/pixel-grid.mjs';
import { pixelBuild, pixelPulse, pixelReveal } from '../engine/pixel-animation.mjs';
import { getThemePalette } from '../engine/pixel-colors.mjs';
import { buildSvgDocument, escapeXml, svgBadge, svgCardFrame, svgText } from '../engine/svg-builder.mjs';
import { formatMetricValue, tryLoadGitHubData } from '../analytics/analytics-utils.mjs';
import { buildContributionCalendarMatrix } from '../analytics/contribution-engine.mjs';
import { extractStreakSummary } from '../analytics/streak-engine.mjs';

/**
 * Generates the Phase 6 Full-Year Contribution Calendar & Streak Card (1280x420).
 */
export async function generateStreakCard(config, themeName = 'dark', { githubData = undefined } = {}) {
  const theme = getThemePalette(config, themeName);
  const shades = theme.accentShades;
  const width = 1280;
  const height = 420;
  const cycleMs = 14000;

  let resolvedData = githubData;
  let unavailableReason = null;
  if (resolvedData === undefined) {
    const loaded = await tryLoadGitHubData(config.github?.cachePath || 'profile/data/github.json');
    resolvedData = loaded.data;
    unavailableReason = loaded.reason;
  }

  const matrix = buildContributionCalendarMatrix(resolvedData);
  const streak = extractStreakSummary(resolvedData);

  const badge = svgBadge({
    x: width - 178,
    y: 20,
    label: matrix.available && streak.available ? 'LIVE CALENDAR' : 'UNAVAILABLE',
    bg: theme.surfaceElevated,
    border: theme.border,
    textColor: theme.accent,
    height: 24,
    paddingX: 12,
    rx: 6,
    fontSize: 10
  });

  const cssBlocks = [];
  const body = [
    svgCardFrame({ width, height, theme, rx: 16 }),
    `<rect x="1" y="1" width="${width - 2}" height="56" rx="15" fill="${escapeXml(theme.surface)}" />`,
    `<rect x="1" y="56" width="${width - 2}" height="1" fill="${escapeXml(theme.border)}" />`,
    svgText({
      x: 28,
      y: 36,
      text: 'CONTRIBUTION CALENDAR & STREAK ANALYTICS',
      fill: theme.textPrimary,
      fontSize: 15,
      fontWeight: 700,
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
    }),
    badge.svg
  ];

  if (!matrix.available || !streak.available) {
    const emptyCal = createPixelGrid({
      rows: 7,
      cols: 52,
      pixelSize: 16,
      gap: 4,
      rx: 2,
      offsetX: 100,
      offsetY: 160,
      defaultColor: theme.emptyPixel
    });
    const emptyAnim = pixelReveal(emptyCal, {
      scopeId: `pv-sk-${themeName}-empty`,
      duration: 1600,
      delayStep: 10,
      lifecycle: 'once'
    });
    cssBlocks.push(emptyAnim.css);

    body.push(
      renderPixelGrid(emptyCal, {
        groupId: `${themeName}-streak-empty`,
        pixelAttributes: (px) => emptyAnim.getPixelAttributes(px)
      }),
      svgText({
        x: width / 2,
        y: 112,
        text: 'CONTRIBUTION DATA UNAVAILABLE — RUN npm run fetch WITH GITHUB_TOKEN',
        fill: theme.accent,
        fontSize: 14,
        fontWeight: 700,
        anchor: 'middle'
      })
    );

    const svg = buildSvgDocument({
      id: `pixelverse-streak-${themeName}`,
      width,
      height,
      title: `Contribution Calendar & Streak (${themeName} theme)`,
      description: 'Contribution calendar unavailable until live GitHub data is fetched.',
      styles: cssBlocks.join('\n'),
      body
    });

    return {
      svg,
      meta: { theme: themeName, width, height, available: false, reason: unavailableReason }
    };
  }

  // Top 3 metric summary boxes
  const longestRange = streak.longestStreak.startDate && streak.longestStreak.endDate
    ? `${streak.longestStreak.startDate} to ${streak.longestStreak.endDate}`
    : 'No streak recorded';

  const summaryBoxes = [
    {
      x: 28,
      w: 380,
      title: 'TOTAL CONTRIBUTIONS',
      value: formatMetricValue(streak.totalContributions),
      sub: matrix.startDate && matrix.endDate ? `${matrix.startDate} to ${matrix.endDate}` : 'Configured range'
    },
    {
      x: 432,
      w: 380,
      title: 'CURRENT STREAK',
      value: `${streak.currentStreak.count} DAYS`,
      sub: streak.currentStreak.startDate ? `Since ${streak.currentStreak.startDate}` : 'No active streak'
    },
    {
      x: 836,
      w: 416,
      title: 'LONGEST STREAK',
      value: `${streak.longestStreak.count} DAYS`,
      sub: longestRange
    }
  ];

  summaryBoxes.forEach((box) => {
    body.push(
      `<rect x="${box.x}" y="74" width="${box.w}" height="74" rx="10" fill="${escapeXml(theme.surface)}" stroke="${escapeXml(theme.border)}" stroke-width="1" />`,
      svgText({
        x: box.x + 16,
        y: 96,
        text: box.title,
        fill: theme.textSecondary,
        fontSize: 11,
        fontWeight: 700,
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
      }),
      svgText({
        x: box.x + 16,
        y: 124,
        text: box.value,
        fill: theme.accent,
        fontSize: 22,
        fontWeight: 700,
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
      }),
      svgText({
        x: box.x + box.w - 16,
        y: 122,
        text: box.sub,
        fill: theme.textSecondary,
        fontSize: 11,
        fontWeight: 500,
        anchor: 'end',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
      })
    );
  });

  // Full-year calendar matrix (7 rows x N weeks)
  const calCols = Math.max(1, matrix.weeks);
  const cellSize = calCols > 53 ? 16 : 17;
  const cellGap = 4;
  const calX = 88;
  const calY = 198;
  const calWidth = calCols * cellSize + Math.max(0, calCols - 1) * cellGap;
  const calHeight = 7 * cellSize + 6 * cellGap;

  // Lookup map (row,col) -> cell
  const cellMap = new Map();
  for (const c of matrix.cells) {
    cellMap.set(`${c.row}:${c.col}`, c);
  }

  const levelColors = themeName === 'light'
    ? [theme.emptyPixel, shades[0], shades[2], shades[4], shades[5]]
    : [theme.emptyPixel, shades[1], shades[3], shades[5], shades[6]];

  const calGrid = createPixelGrid({
    rows: 7,
    cols: calCols,
    pixelSize: cellSize,
    gap: cellGap,
    rx: 3,
    offsetX: calX,
    offsetY: calY,
    colorResolver: (r, c) => {
      const cell = cellMap.get(`${r}:${c}`);
      if (!cell) return { fill: theme.emptyPixel, opacity: 0.3, empty: true };
      return {
        fill: levelColors[cell.level] || theme.emptyPixel,
        opacity: 1,
        empty: cell.count === 0
      };
    }
  });

  const calAnim = pixelBuild(calGrid, {
    scopeId: `pv-sk-${themeName}-cal`,
    duration: cycleMs,
    delay: 150,
    delayStep: 20,
    direction: 'ltr'
  });
  cssBlocks.push(calAnim.css);

  // Longest streak highlight overlay grid
  const streakPixels = matrix.cells.filter((c) => c.inLongestStreak);
  let streakOverlaySvg = '';
  if (streakPixels.length > 0) {
    const highlightClass = `pv-sk-${themeName}-hl`;
    cssBlocks.push(`
.${highlightClass} {
  animation: ${highlightClass}-kf 2600ms ease-in-out infinite;
}
@keyframes ${highlightClass}-kf {
  0%, 100% { stroke-opacity: 0.45; }
  50% { stroke-opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  .${highlightClass} { animation: none !important; stroke-opacity: 0.9 !important; }
}
`.trim());

    const rects = streakPixels.map((c) => {
      const x = calX + c.col * (cellSize + cellGap) - 1;
      const y = calY + c.row * (cellSize + cellGap) - 1;
      return `  <rect class="${highlightClass}" x="${x}" y="${y}" width="${cellSize + 2}" height="${cellSize + 2}" rx="3" fill="none" stroke="${escapeXml(theme.textPrimary)}" stroke-width="1.5" />`;
    });
    streakOverlaySvg = `<g id="${themeName}-streak-highlight">\n${rects.join('\n')}\n</g>`;
  }

  // Horizontal light sweep across calendar
  const sweepClass = `pv-sk-${themeName}-sweep`;
  const sweepClipId = `pv-sk-${themeName}-sweep-clip`;
  const sweepGradId = `pv-sk-${themeName}-sweep-grad`;

  cssBlocks.push(`
.${sweepClass} {
  animation: ${sweepClass}-kf ${cycleMs}ms ease-in-out infinite;
}
@keyframes ${sweepClass}-kf {
  0%, 34% { transform: translateX(-160px); opacity: 0; }
  40% { opacity: 0.7; }
  58% { transform: translateX(${calWidth + 120}px); opacity: 0.7; }
  64%, 100% { transform: translateX(${calWidth + 120}px); opacity: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .${sweepClass} { display: none !important; animation: none !important; }
}
`.trim());

  const defs = `
    <clipPath id="${sweepClipId}">
      <rect x="${calX}" y="${calY}" width="${calWidth}" height="${calHeight}" rx="4" />
    </clipPath>
    <linearGradient id="${sweepGradId}" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${theme.accent}" stop-opacity="0" />
      <stop offset="50%" stop-color="#FFFFFF" stop-opacity="0.4" />
      <stop offset="100%" stop-color="${theme.accent}" stop-opacity="0" />
    </linearGradient>
  `;

  // Weekday labels (Mon, Wed, Fri)
  const weekdayLabels = [
    { row: 1, label: 'MON' },
    { row: 3, label: 'WED' },
    { row: 5, label: 'FRI' }
  ].map((w) => svgText({
    x: 42,
    y: calY + w.row * (cellSize + cellGap) + 12,
    text: w.label,
    fill: theme.textSecondary,
    fontSize: 10,
    fontWeight: 600
  }));

  // Month labels
  const monthSvgs = matrix.monthLabels.map((m) => svgText({
    x: calX + m.weekCol * (cellSize + cellGap),
    y: calY - 10,
    text: m.label,
    fill: theme.textSecondary,
    fontSize: 10,
    fontWeight: 600
  }));

  // Intensity legend
  const legendGrid = createPixelGrid({
    rows: 1,
    cols: 5,
    pixelSize: 11,
    gap: 4,
    rx: 2,
    offsetX: width - 134,
    offsetY: 382,
    colorResolver: (r, c) => ({ fill: levelColors[c], opacity: 1 })
  });
  const legendAnim = pixelPulse(legendGrid, {
    scopeId: `pv-sk-${themeName}-leg`,
    duration: 2400,
    delayStep: 40
  });
  cssBlocks.push(legendAnim.css);

  body.push(
    `<rect x="28" y="164" width="${width - 56}" height="204" rx="12" fill="${escapeXml(theme.surface)}" stroke="${escapeXml(theme.border)}" stroke-width="1" />`,
    ...weekdayLabels,
    ...monthSvgs,
    renderPixelGrid(calGrid, {
      groupId: `${themeName}-streak-calendar`,
      pixelAttributes: (px) => calAnim.getPixelAttributes(px)
    }),
    streakOverlaySvg,
    `<g clip-path="url(#${sweepClipId})">`,
    `  <rect class="${sweepClass}" x="${calX}" y="${calY - 4}" width="140" height="${calHeight + 8}" fill="url(#${sweepGradId})" />`,
    `</g>`,
    svgText({
      x: 28,
      y: 392,
      text: `SEMANTICS: ${streak.semantics}`,
      fill: theme.textSecondary,
      fontSize: 10,
      fontWeight: 500
    }),
    svgText({
      x: width - 144,
      y: 392,
      text: 'LESS',
      fill: theme.textSecondary,
      fontSize: 10,
      fontWeight: 600,
      anchor: 'end'
    }),
    renderPixelGrid(legendGrid, {
      groupId: `${themeName}-streak-legend`,
      pixelAttributes: (px) => legendAnim.getPixelAttributes(px)
    }),
    svgText({
      x: width - 28,
      y: 392,
      text: 'MORE',
      fill: theme.textSecondary,
      fontSize: 10,
      fontWeight: 600,
      anchor: 'end'
    })
  );

  const svg = buildSvgDocument({
    id: `pixelverse-streak-${themeName}`,
    width,
    height,
    title: `Contribution Calendar & Streak (${themeName} theme)`,
    description: `Full-year contribution calendar and streaks (${streak.totalContributions} total, ${streak.longestStreak.count}-day longest streak).`,
    styles: cssBlocks.join('\n'),
    defs,
    body
  });

  return {
    svg,
    meta: {
      theme: themeName,
      width,
      height,
      available: true,
      weeks: matrix.weeks,
      totalContributions: streak.totalContributions,
      reason: unavailableReason
    }
  };
}
