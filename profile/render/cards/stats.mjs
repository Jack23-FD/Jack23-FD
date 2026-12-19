import { createPixelGrid, renderPixelGrid } from '../engine/pixel-grid.mjs';
import { pixelBuild, pixelPulse, pixelReveal } from '../engine/pixel-animation.mjs';
import { getThemePalette } from '../engine/pixel-colors.mjs';
import { buildSvgDocument, escapeXml, svgBadge, svgCardFrame, svgText } from '../engine/svg-builder.mjs';
import { tryLoadGitHubData } from '../analytics/analytics-utils.mjs';
import { computeStatisticsMetrics } from '../analytics/statistics-engine.mjs';

/**
 * Generates the Phase 6 GitHub Statistics Card (630x420).
 */
export async function generateStatsCard(config, themeName = 'dark', { githubData = undefined } = {}) {
  const theme = getThemePalette(config, themeName);
  const shades = theme.accentShades;
  const width = 630;
  const height = 420;
  const cycleMs = 14000;

  let resolvedData = githubData;
  let unavailableReason = null;
  if (resolvedData === undefined) {
    const loaded = await tryLoadGitHubData(config.github?.cachePath || 'profile/data/github.json');
    resolvedData = loaded.data;
    unavailableReason = loaded.reason;
  }

  const stats = computeStatisticsMetrics(resolvedData, { maxBlocks: 12 });

  const headerBadge = svgBadge({
    x: width - 142,
    y: 22,
    label: stats.available ? 'LOG SCALE' : 'UNAVAILABLE',
    bg: theme.surfaceElevated,
    border: theme.border,
    textColor: theme.accent,
    height: 22,
    paddingX: 10,
    rx: 6,
    fontSize: 10
  });

  const cssBlocks = [];
  const body = [
    svgCardFrame({ width, height, theme, rx: 16 }),
    `<rect x="1" y="1" width="${width - 2}" height="56" rx="15" fill="${escapeXml(theme.surface)}" />`,
    `<rect x="1" y="56" width="${width - 2}" height="1" fill="${escapeXml(theme.border)}" />`,
    svgText({
      x: 24,
      y: 36,
      text: 'GITHUB DEVELOPER STATISTICS',
      fill: theme.textPrimary,
      fontSize: 14,
      fontWeight: 700,
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
    }),
    headerBadge.svg
  ];

  if (!stats.available) {
    const emptyGrid = createPixelGrid({
      rows: 6,
      cols: 20,
      pixelSize: 12,
      gap: 6,
      rx: 2,
      offsetX: 138,
      offsetY: 130,
      defaultColor: theme.emptyPixel
    });
    const emptyAnim = pixelReveal(emptyGrid, {
      scopeId: `pv-st-${themeName}-empty`,
      duration: 1600,
      delayStep: 12,
      direction: 'ltr',
      lifecycle: 'once'
    });
    cssBlocks.push(emptyAnim.css);

    body.push(
      renderPixelGrid(emptyGrid, {
        groupId: `${themeName}-stats-empty`,
        pixelAttributes: (px) => emptyAnim.getPixelAttributes(px)
      }),
      svgText({
        x: width / 2,
        y: 280,
        text: 'GITHUB DATA UNAVAILABLE',
        fill: theme.accent,
        fontSize: 15,
        fontWeight: 700,
        anchor: 'middle'
      }),
      svgText({
        x: width / 2,
        y: 306,
        text: 'Configure GITHUB_TOKEN and run: npm run fetch',
        fill: theme.textSecondary,
        fontSize: 12,
        fontWeight: 500,
        anchor: 'middle'
      })
    );
  } else {
    const towerCols = 4;
    const towerRows = 12;
    const pxSize = 12;
    const pxGap = 3;
    const towerWidth = towerCols * pxSize + (towerCols - 1) * pxGap; // 57px
    const startX = 48;
    const colSpacing = 114;
    const baseBottomY = 350;
    const towerHeight = towerRows * pxSize + (towerRows - 1) * pxGap; // 177px
    const towerTopY = baseBottomY - towerHeight;

    // Subtle light wave across towers
    const sweepClass = `pv-st-${themeName}-sweep`;
    const sweepGradId = `pv-st-${themeName}-sweep-grad`;
    const sweepClipId = `pv-st-${themeName}-sweep-clip`;

    cssBlocks.push(`
.${sweepClass} {
  animation: ${sweepClass}-kf ${cycleMs}ms ease-in-out infinite;
}
@keyframes ${sweepClass}-kf {
  0%, 35% { transform: translateX(-120px); opacity: 0; }
  42% { opacity: 0.75; }
  58% { transform: translateX(${width + 80}px); opacity: 0.75; }
  64%, 100% { transform: translateX(${width + 80}px); opacity: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .${sweepClass} { display: none !important; animation: none !important; }
}
`.trim());

    const defs = `
      <clipPath id="${sweepClipId}">
        <rect x="24" y="${towerTopY - 10}" width="${width - 48}" height="${towerHeight + 20}" rx="6" />
      </clipPath>
      <linearGradient id="${sweepGradId}" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="${theme.accent}" stop-opacity="0" />
        <stop offset="50%" stop-color="#FFFFFF" stop-opacity="0.35" />
        <stop offset="100%" stop-color="${theme.accent}" stop-opacity="0" />
      </linearGradient>
    `;

    stats.metrics.forEach((metric, idx) => {
      const tx = startX + idx * colSpacing;
      const filledRows = metric.blocks;

      // Tower grid: bottom-up filling
      const towerGrid = createPixelGrid({
        rows: towerRows,
        cols: towerCols,
        pixelSize: pxSize,
        gap: pxGap,
        rx: 2,
        offsetX: tx,
        offsetY: towerTopY,
        colorResolver: (r, c) => {
          const rowFromBottom = towerRows - 1 - r;
          if (rowFromBottom >= filledRows) {
            return { fill: theme.emptyPixel, opacity: 0.35, empty: true };
          }
          const shadeIdx = Math.min(
            shades.length - 1,
            Math.floor((rowFromBottom / Math.max(1, filledRows - 1)) * (shades.length - 1))
          );
          const color = themeName === 'light'
            ? shades[Math.min(shades.length - 1, 2 + Math.floor(shadeIdx * 0.7))]
            : shades[shadeIdx];
          return { fill: color, opacity: 1, empty: false };
        }
      });

      const towerAnim = pixelBuild(towerGrid, {
        scopeId: `pv-st-${themeName}-tw-${idx}`,
        duration: cycleMs,
        delay: 200 + idx * 180,
        delayStep: 35,
        direction: 'btt'
      });
      cssBlocks.push(towerAnim.css);

      // Value label reveal
      const valClass = `pv-st-${themeName}-val-${idx}`;
      cssBlocks.push(`
.${valClass} {
  opacity: 1;
  animation: ${valClass}-kf ${cycleMs}ms ease-out infinite both;
}
@keyframes ${valClass}-kf {
  0%, ${10 + idx * 3}% { opacity: 0; transform: translateY(6px); }
  ${20 + idx * 3}%, 82% { opacity: 1; transform: translateY(0); }
  92%, 100% { opacity: 0; transform: translateY(4px); }
}
@media (prefers-reduced-motion: reduce) {
  .${valClass} { animation: none !important; opacity: 1 !important; transform: none !important; }
}
`.trim());

      const centerX = tx + towerWidth / 2;

      body.push(
        `<rect x="${tx - 6}" y="${towerTopY - 8}" width="${towerWidth + 12}" height="${towerHeight + 16}" rx="8" fill="${escapeXml(theme.surface)}" stroke="${escapeXml(theme.border)}" stroke-width="1" />`,
        renderPixelGrid(towerGrid, {
          groupId: `${themeName}-stats-tower-${metric.id}`,
          pixelAttributes: (px) => towerAnim.getPixelAttributes(px)
        }),
        `<g class="${valClass}">`,
        svgText({
          x: centerX,
          y: towerTopY - 24,
          text: metric.formatted,
          fill: theme.textPrimary,
          fontSize: 20,
          fontWeight: 700,
          anchor: 'middle',
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
        }),
        svgText({
          x: centerX,
          y: baseBottomY + 30,
          text: metric.shortLabel,
          fill: theme.textSecondary,
          fontSize: 11,
          fontWeight: 700,
          anchor: 'middle',
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
        }),
        `</g>`
      );
    });

    // Subtle pulse indicator row at bottom
    const pulseBar = createPixelGrid({
      rows: 1,
      cols: 12,
      pixelSize: 6,
      gap: 4,
      rx: 1,
      offsetX: 24,
      offsetY: 394,
      colorResolver: (r, c) => ({ fill: shades[c % shades.length], opacity: 0.75 })
    });
    const pulseAnim = pixelPulse(pulseBar, {
      scopeId: `pv-st-${themeName}-pulse`,
      duration: 2400,
      delayStep: 40
    });
    cssBlocks.push(pulseAnim.css);

    body.push(
      `<g clip-path="url(#${sweepClipId})">`,
      `  <rect class="${sweepClass}" x="0" y="${towerTopY - 12}" width="110" height="${towerHeight + 24}" fill="url(#${sweepGradId})" />`,
      `</g>`,
      renderPixelGrid(pulseBar, {
        groupId: `${themeName}-stats-pulse`,
        pixelAttributes: (px) => pulseAnim.getPixelAttributes(px)
      }),
      svgText({
        x: width - 24,
        y: 400,
        text: `@${stats.username} • LOGARITHMIC TOWER HEIGHTS`,
        fill: theme.textSecondary,
        fontSize: 10,
        fontWeight: 600,
        anchor: 'end'
      })
    );

    const svg = buildSvgDocument({
      id: `pixelverse-stats-${themeName}`,
      width,
      height,
      title: `GitHub Developer Statistics (${themeName} theme)`,
      description: `Logarithmically scaled pixel towers for ${stats.username}: contributions, repositories, stars, pull requests, and issues.`,
      styles: cssBlocks.join('\n'),
      defs,
      body
    });

    return {
      svg,
      meta: { theme: themeName, width, height, available: true, metrics: stats.metrics, reason: unavailableReason }
    };
  }

  const svg = buildSvgDocument({
    id: `pixelverse-stats-${themeName}`,
    width,
    height,
    title: `GitHub Developer Statistics (${themeName} theme)`,
    description: 'GitHub statistics unavailable until live data is fetched.',
    styles: cssBlocks.join('\n'),
    body
  });

  return {
    svg,
    meta: { theme: themeName, width, height, available: false, metrics: [], reason: unavailableReason }
  };
}
