import { createPixelGrid, renderPixelGrid } from '../engine/pixel-grid.mjs';
import { processAvatarToPixelGrid } from '../engine/pixel-image.mjs';
import { createPixelTextGrid } from '../engine/pixel-text.mjs';
import { applyAnimationPreset } from '../engine/animation-presets.mjs';
import { getThemePalette } from '../engine/pixel-colors.mjs';
import { buildSvgDocument, svgBadge, svgCardFrame, svgText } from '../engine/svg-builder.mjs';

/**
 * Generates the Phase 2 engine-test SVG card for a given theme ('dark' | 'light').
 */
export async function generateEngineTestCard(config, themeName = 'dark') {
  const theme = getThemePalette(config, themeName);
  const shades = theme.accentShades;

  const cardWidth = 840;
  const cardHeight = 460;
  const pad = 28;

  // 1. Pixel Typography: JAWAHAR
  const titleGrid = createPixelTextGrid('JAWAHAR', {
    pixelSize: 4,
    gap: 1,
    rx: 1,
    letterSpacing: 1,
    offsetX: pad,
    offsetY: pad + 4,
    fill: theme.accent
  });
  const titleAnim = applyAnimationPreset('revealLtr', titleGrid, {
    scopeId: `pv-${themeName}-title`,
    duration: 800,
    delayStep: 14
  });

  const badge = svgBadge({
    x: cardWidth - pad - 110,
    y: pad + 6,
    label: `${themeName.toUpperCase()} THEME`,
    bg: theme.surfaceElevated,
    border: theme.border,
    textColor: theme.textPrimary
  });

  const subtitle = svgText({
    x: pad,
    y: pad + titleGrid.height + 24,
    text: 'PIXELVERSE ENGINE TEST — 40x40 PORTRAIT, 5x7 TYPOGRAPHY & 12x12 ANIMATION SUITE',
    fill: theme.textSecondary,
    fontSize: 11,
    fontWeight: 600
  });

  // 2. Processed Avatar Grid (driven by config.engine.avatarGrid)
  const avatarX = pad;
  const avatarY = 104;
  const portraitShades = themeName === 'light' ? [...shades].reverse() : shades;
  const avatarPixelSize = Number((240 / config.engine.avatarGrid.cols).toFixed(2));
  const avatarGrid = await processAvatarToPixelGrid({
    avatarPath: config.profile.avatarPath,
    fallbackPath: config.profile.avatarFallbackPath,
    rows: config.engine.avatarGrid.rows,
    cols: config.engine.avatarGrid.cols,
    pixelSize: avatarPixelSize,
    gap: 0,
    rx: 0,
    offsetX: avatarX,
    offsetY: avatarY,
    shades: portraitShades,
    emptyColor: null,
    alphaThreshold: config.engine.avatarGrid.alphaThreshold
  });
  const avatarAnim = applyAnimationPreset('revealLtr', avatarGrid, {
    scopeId: `pv-${themeName}-avatar`,
    duration: 1000,
    delayStep: 6
  });

  const avatarCaption = svgText({
    x: avatarX,
    y: avatarY + avatarGrid.height + 20,
    text: `${avatarGrid.cols}x${avatarGrid.rows} AVATAR (${avatarGrid.usedFallbackPattern ? 'TEST PATTERN' : 'SHARP'})`,
    fill: theme.textSecondary,
    fontSize: 10,
    fontWeight: 600
  });

  // 3. Four 12x12 Pixel Grids: Reveal, Horizontal Wave, Dissolve, Static Completed
  const panelStartX = avatarX + avatarGrid.width + 36;
  const panelStartY = 104;
  const cellW = 12 * 10 + 11 * 2; // 142px
  const colGap = 40;
  const rowGap = 44;

  const make12x12ColorResolver = () => (r, c) => {
    const ring = Math.min(r, c, 11 - r, 11 - c);
    const shadeIdx = Math.min(shades.length - 1, ring + ((r + c) % 2));
    return shades[shadeIdx];
  };

  const panels = [
    {
      id: 'reveal',
      label: '12x12 PIXEL REVEAL',
      col: 0,
      row: 0,
      preset: 'revealLoop',
      opts: { scopeId: `pv-${themeName}-reveal` }
    },
    {
      id: 'wave',
      label: '12x12 HORIZONTAL WAVE',
      col: 1,
      row: 0,
      preset: 'waveHorizontal',
      opts: { scopeId: `pv-${themeName}-wave` }
    },
    {
      id: 'dissolve',
      label: '12x12 DISSOLVE',
      col: 0,
      row: 1,
      preset: 'dissolveMatrix',
      opts: { scopeId: `pv-${themeName}-dissolve` }
    },
    {
      id: 'static',
      label: '12x12 STATIC STATE',
      col: 1,
      row: 1,
      preset: null,
      opts: null
    }
  ];

  const panelSvgs = [];
  const cssBlocks = [titleAnim.css, avatarAnim.css];

  for (const panel of panels) {
    const gx = panelStartX + panel.col * (cellW + colGap);
    const gy = panelStartY + panel.row * (cellW + rowGap);

    const grid = createPixelGrid({
      rows: 12,
      cols: 12,
      pixelSize: 10,
      gap: 2,
      rx: 2,
      offsetX: gx,
      offsetY: gy,
      colorResolver: make12x12ColorResolver()
    });

    let anim = null;
    if (panel.preset) {
      anim = applyAnimationPreset(panel.preset, grid, panel.opts);
      cssBlocks.push(anim.css);
    }

    const labelSvg = svgText({
      x: gx,
      y: gy + grid.height + 18,
      text: panel.label,
      fill: theme.textSecondary,
      fontSize: 10,
      fontWeight: 600
    });

    const gridSvg = renderPixelGrid(grid, {
      groupId: `${themeName}-${panel.id}-grid`,
      groupClass: 'pv-test-grid',
      pixelAttributes: anim ? (px) => anim.getPixelAttributes(px) : null
    });

    panelSvgs.push(gridSvg, labelSvg);
  }

  // 4. Right-hand strip for remaining presets: Pulse, Flip, Build
  const extraX = panelStartX + 2 * cellW + 2 * colGap - 8;
  const extraPresets = [
    { id: 'pulse', label: 'PULSE', preset: 'pulseCenter', row: 0 },
    { id: 'flip', label: 'FLIP', preset: 'flipDiagonal', row: 1 },
    { id: 'build', label: 'BUILD', preset: 'buildLifecycle', row: 2 }
  ];

  for (const item of extraPresets) {
    const gy = panelStartY + item.row * 102;
    const miniGrid = createPixelGrid({
      rows: 6,
      cols: 6,
      pixelSize: 10,
      gap: 2,
      rx: 2,
      offsetX: extraX,
      offsetY: gy,
      colorResolver: (r, c) => shades[(r + c) % shades.length]
    });
    const anim = applyAnimationPreset(item.preset, miniGrid, {
      scopeId: `pv-${themeName}-${item.id}`
    });
    cssBlocks.push(anim.css);

    panelSvgs.push(
      renderPixelGrid(miniGrid, {
        groupId: `${themeName}-${item.id}-grid`,
        pixelAttributes: (px) => anim.getPixelAttributes(px)
      }),
      svgText({
        x: extraX,
        y: gy + miniGrid.height + 16,
        text: item.label,
        fill: theme.textSecondary,
        fontSize: 10,
        fontWeight: 600
      })
    );
  }

  const body = [
    svgCardFrame({ width: cardWidth, height: cardHeight, theme, rx: 12 }),
    `<rect x="${pad}" y="86" width="${cardWidth - pad * 2}" height="1" fill="${theme.border}" />`,
    renderPixelGrid(titleGrid, {
      groupId: `${themeName}-title-grid`,
      omitEmpty: true,
      pixelAttributes: (px) => titleAnim.getPixelAttributes(px)
    }),
    badge.svg,
    subtitle,
    renderPixelGrid(avatarGrid, {
      groupId: `${themeName}-avatar-grid`,
      omitEmpty: true,
      pixelAttributes: (px) => avatarAnim.getPixelAttributes(px)
    }),
    avatarCaption,
    ...panelSvgs
  ];

  const svg = buildSvgDocument({
    id: `pixelverse-engine-test-${themeName}`,
    width: cardWidth,
    height: cardHeight,
    title: `PixelVerse Engine Test (${themeName} theme)`,
    description: '12x12 pixel grid, pixel reveal, horizontal wave, dissolve, completed static state, 40x40 portrait, and 5x7 typography.',
    styles: cssBlocks.join('\n'),
    body
  });

  return {
    svg,
    meta: {
      theme: themeName,
      width: cardWidth,
      height: cardHeight,
      avatarGridSize: `${avatarGrid.cols}x${avatarGrid.rows}`,
      avatarUsedFallback: avatarGrid.usedFallbackPattern,
      representativeColors: avatarGrid.representativeColors
    }
  };
}
