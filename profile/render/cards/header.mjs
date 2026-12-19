import { createPixelGrid, renderOptimizedPixelGrid, renderPixelGrid } from '../engine/pixel-grid.mjs';
import { processAvatarToPixelGrid } from '../engine/pixel-image.mjs';
import { createPixelTextGrid } from '../engine/pixel-text.mjs';
import { pixelBuild, pixelPulse, pixelReveal } from '../engine/pixel-animation.mjs';
import { getThemePalette } from '../engine/pixel-colors.mjs';
import { buildSvgDocument, escapeXml, svgBadge, svgCardFrame, svgGlassShine, svgText } from '../engine/svg-builder.mjs';

function deterministicNoise(r, c, seed = 99) {
  let h = (r * 374761393 + c * 668265263 + seed * 1442695041) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967295;
}

/**
 * Generates the Phase 3 Pixel Identity Header card (1280x420) for 'dark' or 'light' theme.
 */
export async function generateHeaderCard(config, themeName = 'dark') {
  const theme = getThemePalette(config, themeName);
  const shades = theme.accentShades;
  const {
    username = 'Jack23-FD',
    displayName = 'JAWAHAR',
    role = 'Software Developer Engineer',
    location = 'Coimbatore, India',
    tagline = 'Building scalable applications, one pixel at a time.'
  } = config.profile;

  const width = 1280;
  const height = 420;
  const cycleMs = 14000;

  // 1. Background decorative pixel grid (Animation 1: Background construction)
  const bgGrid = createPixelGrid({
    rows: 11,
    cols: 30,
    pixelSize: 16,
    gap: 14,
    rx: 3,
    offsetX: 416,
    offsetY: 36,
    colorResolver: (r, c) => {
      const n = deterministicNoise(r, c, 7);
      if (n < 0.72) return null;
      return {
        fill: theme.emptyPixel,
        opacity: n > 0.9 ? 0.55 : 0.28
      };
    }
  });
  const bgAnim = pixelReveal(bgGrid, {
    scopeId: `pv-hdr-${themeName}-bg`,
    duration: 900,
    delay: 0,
    delayStep: 14,
    direction: 'ltr',
    lifecycle: 'once'
  });

  // 2. Left Section: 160x160 Portrait Pixel Grid with subtle glow
  const headerRows = config.engine.avatarGrid.headerRows || 160;
  const headerCols = config.engine.avatarGrid.headerCols || 160;
  const portraitShades = themeName === 'light' ? [...shades].reverse() : shades;
  const avatarPixelSize = Number((320 / headerCols).toFixed(2));
  const avatarX = 52;
  const avatarY = 50;

  const avatarGrid = await processAvatarToPixelGrid({
    avatarPath: config.profile.avatarPath,
    fallbackPath: config.profile.avatarFallbackPath,
    rows: headerRows,
    cols: headerCols,
    pixelSize: avatarPixelSize,
    gap: 0,
    rx: 0,
    offsetX: avatarX,
    offsetY: avatarY,
    shades: portraitShades,
    emptyColor: null,
    alphaThreshold: config.engine.avatarGrid.alphaThreshold
  });

  const avatarAnim = renderOptimizedPixelGrid(avatarGrid, {
    groupId: `${themeName}-header-avatar`,
    scopePrefix: `pv-hdr-${themeName}-av`,
    bands: 20,
    duration: 550,
    delay: 80,
    delayStep: 35
  });

  // 3. Right Section: Contribution backdrop + JAWAHAR 5x7 pixel typography
  const nameX = 436;
  const nameY = 64;
  const namePixelSize = 12;
  const nameGap = 3;

  const nameGrid = createPixelTextGrid(displayName, {
    pixelSize: namePixelSize,
    gap: nameGap,
    rx: 2,
    letterSpacing: 1,
    offsetX: nameX,
    offsetY: nameY,
    fill: theme.accent
  });

  // Random-looking contribution grid behind JAWAHAR (Animation 3 base layer)
  const contribGrid = createPixelGrid({
    rows: nameGrid.rows,
    cols: nameGrid.cols,
    pixelSize: namePixelSize,
    gap: nameGap,
    rx: 2,
    offsetX: nameX,
    offsetY: nameY,
    colorResolver: (r, c) => {
      const n = deterministicNoise(r, c, 21);
      if (n < 0.32) {
        return { fill: theme.emptyPixel, opacity: 0.45 };
      }
      if (n < 0.65) {
        return { fill: theme.emptyPixel, opacity: 0.78 };
      }
      const dimShade = themeName === 'light' ? shades[0] : shades[1];
      return { fill: dimShade, opacity: 0.55 };
    }
  });
  const contribAnim = pixelBuild(contribGrid, {
    scopeId: `pv-hdr-${themeName}-contrib`,
    duration: 900,
    delay: 180,
    delayStep: 14,
    direction: 'ltr',
    lifecycle: 'once'
  });

  // Illuminated JAWAHAR pixels (Animation 3 foreground: left-to-right illumination)
  const nameAnim = pixelBuild(nameGrid, {
    scopeId: `pv-hdr-${themeName}-name`,
    duration: 900,
    delay: 600,
    delayStep: 20,
    direction: 'ltr',
    lifecycle: 'once'
  });

  // 4. Small decorative pulsing pixel grid in bottom-right (Animation 6)
  const pulseGrid = createPixelGrid({
    rows: 4,
    cols: 10,
    pixelSize: 10,
    gap: 4,
    rx: 2,
    offsetX: 1096,
    offsetY: 324,
    colorResolver: (r, c) => {
      const n = deterministicNoise(r, c, 55);
      if (n < 0.28) return { fill: theme.emptyPixel, opacity: 0.6 };
      const shadeIdx = Math.min(shades.length - 1, Math.floor(n * shades.length));
      return { fill: shades[shadeIdx], opacity: 0.95 };
    }
  });
  const pulseAnim = pixelPulse(pulseGrid, {
    scopeId: `pv-hdr-${themeName}-pulse`,
    duration: 2400,
    delay: 400,
    delayStep: 30,
    direction: 'center-out'
  });

  // 5. Subtitle & Handle Badge (Animation 5)
  const roleY = 216;
  const locationY = 248;
  const taglineY = 304;

  const handleBadge = svgBadge({
    x: nameX,
    y: 332,
    label: `@${username}`,
    bg: theme.surfaceElevated,
    border: theme.border,
    textColor: theme.accent,
    height: 26,
    paddingX: 12,
    rx: 6,
    fontSize: 12
  });

  const glowFilterId = `pv-hdr-${themeName}-glow`;
  const sweepClipId = `pv-hdr-${themeName}-sweep-clip`;
  const sweepGradId = `pv-hdr-${themeName}-sweep-grad`;
  const sweepClass = `pv-hdr-${themeName}-sweep`;
  const subtitleClass = `pv-hdr-${themeName}-sub`;
  const shine = svgGlassShine({
    scopeId: `pv-hdr-${themeName}-shine`,
    width,
    height,
    rx: 16,
    durationMs: 6500,
    delayMs: 2400,
    opacity: themeName === 'light' ? 0.28 : 0.14
  });

  const customCss = `
.${sweepClass} {
  animation: ${sweepClass}-kf 950ms ease-in-out 1350ms 1 both;
}
@keyframes ${sweepClass}-kf {
  0% { transform: translateX(-160px); opacity: 0; }
  20% { opacity: 0.9; }
  85% { opacity: 0.9; }
  100% { transform: translateX(${nameGrid.width + 120}px); opacity: 0; }
}
.${subtitleClass} {
  opacity: 1;
  animation: ${subtitleClass}-kf 700ms ease-out 750ms 1 both;
}
@keyframes ${subtitleClass}-kf {
  0% { opacity: 0; transform: translateY(6px); }
  100% { opacity: 1; transform: translateY(0); }
}
${shine.css}
@media (prefers-reduced-motion: reduce) {
  .${sweepClass} { display: none !important; animation: none !important; }
  .${subtitleClass} { animation: none !important; opacity: 1 !important; transform: none !important; }
}
`.trim();

  const defs = `
    <filter id="${glowFilterId}" x="-15%" y="-15%" width="130%" height="130%">
      <feGaussianBlur stdDeviation="1.4" result="blur" />
      <feMerge>
        <feMergeNode in="blur" />
        <feMergeNode in="SourceGraphic" />
      </feMerge>
    </filter>
    <clipPath id="${sweepClipId}">
      <rect x="${nameX}" y="${nameY}" width="${nameGrid.width}" height="${nameGrid.height}" rx="4" />
    </clipPath>
    <linearGradient id="${sweepGradId}" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${theme.accent}" stop-opacity="0" />
      <stop offset="50%" stop-color="#FFFFFF" stop-opacity="0.55" />
      <stop offset="100%" stop-color="${theme.accent}" stop-opacity="0" />
    </linearGradient>
    ${shine.defs}
  `;

  const body = [
    svgCardFrame({ width, height, theme, rx: 16 }),
    // Left portrait container
    `<rect x="34" y="32" width="356" height="356" rx="14" fill="${escapeXml(theme.surface)}" stroke="${escapeXml(theme.border)}" stroke-width="1" />`,
    // Ambient background grid
    renderPixelGrid(bgGrid, {
      groupId: `${themeName}-header-bg`,
      omitEmpty: true,
      pixelAttributes: (px) => bgAnim.getPixelAttributes(px)
    }),
    // 160x160 RLE-optimized Portrait with subtle glow
    `<g filter="url(#${glowFilterId})">`,
    avatarAnim.svg,
    `</g>`,
    // Contribution grid + JAWAHAR pixel name
    renderPixelGrid(contribGrid, {
      groupId: `${themeName}-header-contrib`,
      omitEmpty: true,
      pixelAttributes: (px) => contribAnim.getPixelAttributes(px)
    }),
    renderPixelGrid(nameGrid, {
      groupId: `${themeName}-header-name`,
      omitEmpty: true,
      pixelAttributes: (px) => nameAnim.getPixelAttributes(px)
    }),
    // One-time red light sweep clipped to name box
    `<g clip-path="url(#${sweepClipId})">`,
    `  <rect class="${sweepClass}" x="${nameX}" y="${nameY - 6}" width="140" height="${nameGrid.height + 12}" fill="url(#${sweepGradId})" />`,
    `</g>`,
    // Subtitle block (Role, Location, Divider, Tagline, Handle)
    `<g class="${subtitleClass}">`,
    svgText({
      x: nameX,
      y: roleY,
      text: role,
      fill: theme.textPrimary,
      fontSize: 23,
      fontWeight: 700,
      fontFamily: 'ui-sans-serif, system-ui, -apple-system, sans-serif'
    }),
    svgText({
      x: nameX,
      y: locationY,
      text: location,
      fill: theme.textSecondary,
      fontSize: 15,
      fontWeight: 600,
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
    }),
    `<rect x="${nameX}" y="270" width="612" height="1" fill="${escapeXml(theme.border)}" />`,
    svgText({
      x: nameX,
      y: taglineY,
      text: `"${tagline}"`,
      fill: theme.textPrimary,
      fontSize: 15,
      fontWeight: 500,
      fontFamily: 'ui-sans-serif, system-ui, -apple-system, sans-serif'
    }),
    handleBadge.svg,
    `</g>`,
    // Decorative pulsing pixel grid
    renderPixelGrid(pulseGrid, {
      groupId: `${themeName}-header-pulse`,
      omitEmpty: true,
      pixelAttributes: (px) => pulseAnim.getPixelAttributes(px)
    }),
    shine.svg
  ];

  const svg = buildSvgDocument({
    id: `pixelverse-header-${themeName}`,
    width,
    height,
    title: `${displayName} — ${role} (${themeName} theme)`,
    description: `${displayName} (${username}) animated pixel-art GitHub profile header in ${themeName} theme.`,
    styles: [
      bgAnim.css,
      avatarAnim.css,
      contribAnim.css,
      nameAnim.css,
      pulseAnim.css,
      customCss
    ].join('\n'),
    defs,
    body
  });

  return {
    svg,
    meta: {
      theme: themeName,
      width,
      height,
      avatarGridSize: `${avatarGrid.cols}x${avatarGrid.rows}`,
      avatarUsedFallback: avatarGrid.usedFallbackPattern
    }
  };
}
