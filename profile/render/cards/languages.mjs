import { createPixelGrid, renderPixelGrid } from '../engine/pixel-grid.mjs';
import { pixelBuild, pixelPulse, pixelReveal } from '../engine/pixel-animation.mjs';
import { getThemePalette } from '../engine/pixel-colors.mjs';
import { buildSvgDocument, escapeXml, svgBadge, svgCardFrame, svgGlassShine, svgText } from '../engine/svg-builder.mjs';
import { tryLoadGitHubData } from '../analytics/analytics-utils.mjs';
import { computeLanguageDistribution } from '../analytics/language-engine.mjs';

/**
 * Generates the Phase 6 Programming Language Distribution Card (630x420).
 * Uses a 10x10 (100-square) grid where each square represents 1% of detected language bytes.
 */
export async function generateLanguagesCard(config, themeName = 'dark', { githubData = undefined } = {}) {
  const theme = getThemePalette(config, themeName);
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

  const langDist = computeLanguageDistribution(resolvedData, {
    maxLegendItems: config.github?.languageDisplayLimit || 8
  });

  const badge = svgBadge({
    x: width - 148,
    y: 22,
    label: langDist.available && langDist.languages.length > 0 ? '100 SQUARES' : 'NO DATA',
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
      text: 'LANGUAGE DISTRIBUTION (BYTE SHARE)',
      fill: theme.textPrimary,
      fontSize: 14,
      fontWeight: 700,
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
    }),
    badge.svg
  ];

  if (!langDist.available || langDist.languages.length === 0) {
    const emptyGrid = createPixelGrid({
      rows: 10,
      cols: 10,
      pixelSize: 22,
      gap: 4,
      rx: 3,
      offsetX: 34,
      offsetY: 88,
      defaultColor: theme.emptyPixel
    });
    const emptyAnim = pixelReveal(emptyGrid, {
      scopeId: `pv-lg-${themeName}-empty`,
      duration: 1400,
      delayStep: 20,
      lifecycle: 'once'
    });
    cssBlocks.push(emptyAnim.css);

    body.push(
      renderPixelGrid(emptyGrid, {
        groupId: `${themeName}-languages-empty`,
        pixelAttributes: (px) => emptyAnim.getPixelAttributes(px)
      }),
      svgText({
        x: 336,
        y: 196,
        text: langDist.available ? 'NO LANGUAGE BYTES DETECTED' : 'GITHUB DATA UNAVAILABLE',
        fill: theme.accent,
        fontSize: 14,
        fontWeight: 700
      }),
      svgText({
        x: 336,
        y: 222,
        text: 'Run npm run fetch with GITHUB_TOKEN',
        fill: theme.textSecondary,
        fontSize: 12,
        fontWeight: 500
      })
    );
  } else {
    // 10x10 square grid (256x256px)
    const grid = createPixelGrid({
      rows: 10,
      cols: 10,
      pixelSize: 22,
      gap: 4,
      rx: 3,
      offsetX: 34,
      offsetY: 92,
      colorResolver: (r, c, idx) => {
        const sq = langDist.squares[idx];
        return sq ? { fill: sq.color, opacity: 1 } : { fill: theme.emptyPixel, opacity: 0.5 };
      }
    });

    const gridAnim = pixelBuild(grid, {
      scopeId: `pv-lg-${themeName}-grid`,
      duration: 900,
      delay: 120,
      delayStep: 28,
      direction: 'ltr',
      lifecycle: 'once'
    });
    cssBlocks.push(gridAnim.css);

    // Legend on the right side
    const legendX = 330;
    const legendY = 98;
    const rowStep = 32;

    const legendItems = langDist.languages.map((lang, idx) => {
      const ly = legendY + idx * rowStep;
      const cls = `pv-lg-${themeName}-leg-${idx}`;
      const legDelayMs = 280 + idx * 80;

      cssBlocks.push(`
.${cls} {
  opacity: 1;
  animation: ${cls}-kf 500ms ease-out ${legDelayMs}ms 1 both;
}
@keyframes ${cls}-kf {
  0% { opacity: 0; transform: translateX(8px); }
  100% { opacity: 1; transform: translateX(0); }
}
@media (prefers-reduced-motion: reduce) {
  .${cls} { animation: none !important; opacity: 1 !important; transform: none !important; }
}
`.trim());

      return [
        `<g class="${cls}">`,
        `  <rect x="${legendX}" y="${ly}" width="268" height="24" rx="6" fill="${escapeXml(theme.surface)}" stroke="${escapeXml(theme.border)}" stroke-width="1" />`,
        `  <rect x="${legendX + 8}" y="${ly + 6}" width="12" height="12" rx="2" fill="${escapeXml(lang.color)}" />`,
        svgText({
          x: legendX + 28,
          y: ly + 16,
          text: lang.name,
          fill: theme.textPrimary,
          fontSize: 12,
          fontWeight: 600,
          fontFamily: 'ui-sans-serif, system-ui, -apple-system, sans-serif'
        }),
        svgText({
          x: legendX + 258,
          y: ly + 16,
          text: `${lang.percentage.toFixed(1)}% (${lang.squares})`,
          fill: theme.textSecondary,
          fontSize: 11,
          fontWeight: 600,
          anchor: 'end',
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
        }),
        `</g>`
      ].join('\n');
    });

    // Subtle pulse bar at bottom
    const pulseGrid = createPixelGrid({
      rows: 1,
      cols: Math.min(8, langDist.languages.length),
      pixelSize: 8,
      gap: 4,
      rx: 2,
      offsetX: 34,
      offsetY: 386,
      colorResolver: (r, c) => ({ fill: langDist.languages[c].color, opacity: 0.9 })
    });
    const pulseAnim = pixelPulse(pulseGrid, {
      scopeId: `pv-lg-${themeName}-pulse`,
      duration: 2400,
      delayStep: 45
    });
    cssBlocks.push(pulseAnim.css);

    const shine = svgGlassShine({
      scopeId: `pv-lg-${themeName}-shine`,
      width,
      height,
      rx: 16,
      durationMs: 6500,
      delayMs: 1800,
      opacity: themeName === 'light' ? 0.28 : 0.14
    });
    cssBlocks.push(shine.css);

    body.push(
      `<rect x="24" y="82" width="276" height="276" rx="10" fill="${escapeXml(theme.surface)}" stroke="${escapeXml(theme.border)}" stroke-width="1" />`,
      renderPixelGrid(grid, {
        groupId: `${themeName}-languages-grid`,
        pixelAttributes: (px) => gridAnim.getPixelAttributes(px)
      }),
      ...legendItems,
      renderPixelGrid(pulseGrid, {
        groupId: `${themeName}-languages-pulse`,
        pixelAttributes: (px) => pulseAnim.getPixelAttributes(px)
      }),
      svgText({
        x: width - 24,
        y: 394,
        text: '1 SQUARE = 1% OF DETECTED REPOSITORY BYTES',
        fill: theme.textSecondary,
        fontSize: 10,
        fontWeight: 600,
        anchor: 'end'
      }),
      shine.svg
    );

    const svg = buildSvgDocument({
      id: `pixelverse-languages-${themeName}`,
      width,
      height,
      title: `Programming Language Distribution (${themeName} theme)`,
      description: '10x10 (100-square) language byte distribution from GitHub repositories.',
      styles: cssBlocks.join('\n'),
      defs: shine.defs,
      body
    });

    return {
      svg,
      meta: {
        theme: themeName,
        width,
        height,
        available: langDist.available,
        languageCount: langDist.languages.length,
        squareSum: langDist.squares.length,
        reason: unavailableReason
      }
    };
  }

  const svg = buildSvgDocument({
    id: `pixelverse-languages-${themeName}`,
    width,
    height,
    title: `Programming Language Distribution (${themeName} theme)`,
    description: '10x10 (100-square) language byte distribution from GitHub repositories.',
    styles: cssBlocks.join('\n'),
    body
  });

  return {
    svg,
    meta: {
      theme: themeName,
      width,
      height,
      available: langDist.available,
      languageCount: langDist.languages.length,
      squareSum: langDist.squares.length,
      reason: unavailableReason
    }
  };
}
