import crypto from 'node:crypto';
import { createPixelGrid, renderPixelGrid } from '../engine/pixel-grid.mjs';
import { pixelBuild, pixelReveal, pixelWave } from '../engine/pixel-animation.mjs';
import { getThemePalette } from '../engine/pixel-colors.mjs';
import { buildSvgDocument, escapeXml, svgBadge, svgCardFrame, svgGlassShine, svgText } from '../engine/svg-builder.mjs';

/**
 * Generates a stable 7-character hex hash from milestone content.
 */
export function generateStableShortHash(milestone) {
  const seed = `${milestone.id}|${milestone.message}|${milestone.branch || 'main'}`;
  return crypto.createHash('sha256').update(seed).digest('hex').slice(0, 7);
}

function deterministicNoise(r, c, seed = 17) {
  let h = (r * 374761393 + c * 668265263 + seed * 1442695041) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967295;
}

/**
 * Generates the Phase 4 Developer About & Git History Card (1280x420)
 * for 'dark' or 'light' theme.
 */
export async function generateAboutCard(config, themeName = 'dark') {
  const theme = getThemePalette(config, themeName);
  const shades = theme.accentShades;
  const about = config.about || {};
  const terminalPrompt = about.terminalPrompt || 'jawahar@pixelverse:~$ git log --graph --oneline';
  const terminalStatus = about.terminalStatus || 'MAIN ACTIVE';
  const description = about.description || '';
  const milestones = Array.isArray(about.milestones) ? about.milestones.slice(0, 5) : [];

  const width = 1280;
  const height = 420;
  const cycleMs = 14000;

  // 1. Subtle ambient pixel particles in background
  const particleGrid = createPixelGrid({
    rows: 10,
    cols: 28,
    pixelSize: 10,
    gap: 16,
    rx: 2,
    offsetX: 540,
    offsetY: 112,
    colorResolver: (r, c) => {
      const n = deterministicNoise(r, c, 31);
      if (n < 0.80) return null;
      return {
        fill: theme.emptyPixel,
        opacity: n > 0.92 ? 0.55 : 0.3
      };
    }
  });
  const particleAnim = pixelReveal(particleGrid, {
    scopeId: `pv-abt-${themeName}-particles`,
    duration: 900,
    delay: 0,
    delayStep: 12,
    direction: 'ltr',
    lifecycle: 'once'
  });

  // 2. Pixel-based vertical Git branch line (top to bottom)
  const branchX = 56;
  const branchY = 132;
  const branchGrid = createPixelGrid({
    rows: 40,
    cols: 1,
    pixelSize: 4,
    gap: 2,
    rx: 1,
    offsetX: branchX,
    offsetY: branchY,
    colorResolver: (r) => {
      const shadeIdx = themeName === 'light' ? 4 : 5;
      return {
        fill: shades[shadeIdx],
        opacity: r % 2 === 0 ? 0.95 : 0.72
      };
    }
  });
  const branchBuildAnim = pixelBuild(branchGrid, {
    scopeId: `pv-abt-${themeName}-branch`,
    duration: 900,
    delay: 150,
    delayStep: 14,
    direction: 'ttb',
    lifecycle: 'once'
  });

  // Subtle branch wave overlay (Animation 7)
  const waveGrid = createPixelGrid({
    rows: 40,
    cols: 1,
    pixelSize: 4,
    gap: 2,
    rx: 1,
    offsetX: branchX,
    offsetY: branchY,
    colorResolver: () => ({ fill: theme.accent, opacity: 0.45 })
  });
  const branchWaveAnim = pixelWave(waveGrid, {
    scopeId: `pv-abt-${themeName}-wave`,
    duration: 2400,
    delay: 600,
    delayStep: 32,
    direction: 'ttb'
  });

  // 3. Terminal status badge & header
  const statusBadge = svgBadge({
    x: width - 148,
    y: 22,
    label: terminalStatus,
    bg: theme.surfaceElevated,
    border: theme.border,
    textColor: theme.accent,
    height: 24,
    paddingX: 12,
    rx: 6,
    fontSize: 11
  });

  const glowFilterId = `pv-abt-${themeName}-glow`;
  const rowStartY = 142;
  const rowStepY = 54;

  const rowBlocks = [];
  const cssBlocks = [
    particleAnim.css,
    branchBuildAnim.css,
    branchWaveAnim.css
  ];

  const hashes = [];

  milestones.forEach((m, idx) => {
    const ry = rowStartY + idx * rowStepY;
    const shortHash = generateStableShortHash(m);
    hashes.push(shortHash);

    const isHead = idx === 0;
    const rowDelay = 650 + idx * 360;

    // 3x3 pixel commit marker centered on branchX
    const markerGrid = createPixelGrid({
      rows: 3,
      cols: 3,
      pixelSize: 4,
      gap: 1,
      rx: 1,
      offsetX: branchX - 5,
      offsetY: ry - 11,
      colorResolver: (r, c) => {
        const isCenter = r === 1 && c === 1;
        return {
          fill: isHead
            ? (isCenter ? '#FFFFFF' : theme.accent)
            : (isCenter ? theme.accent : shades[themeName === 'light' ? 3 : 4]),
          opacity: 1
        };
      }
    });
    const markerAnim = pixelBuild(markerGrid, {
      scopeId: `pv-abt-${themeName}-mk-${idx}`,
      duration: 600,
      delay: rowDelay,
      delayStep: 25,
      direction: 'center-out',
      lifecycle: 'once'
    });
    cssBlocks.push(markerAnim.css);

    // 3x1 horizontal pixel branch connector
    const connGrid = createPixelGrid({
      rows: 1,
      cols: 4,
      pixelSize: 3,
      gap: 2,
      rx: 1,
      offsetX: branchX + 14,
      offsetY: ry - 6,
      defaultColor: theme.border
    });
    const connAnim = pixelBuild(connGrid, {
      scopeId: `pv-abt-${themeName}-cn-${idx}`,
      duration: 500,
      delay: rowDelay + 60,
      delayStep: 20,
      direction: 'ltr',
      lifecycle: 'once'
    });
    cssBlocks.push(connAnim.css);

    // Row text reveal class (once on initial load)
    const rowClass = `pv-abt-${themeName}-row-${idx}`;
    const textDelayMs = rowDelay + 120;

    cssBlocks.push(`
.${rowClass} {
  opacity: 1;
  animation: ${rowClass}-kf 550ms ease-out ${textDelayMs}ms 1 both;
}
@keyframes ${rowClass}-kf {
  0% { opacity: 0; transform: translateX(-8px); }
  100% { opacity: 1; transform: translateX(0); }
}
@media (prefers-reduced-motion: reduce) {
  .${rowClass} { animation: none !important; opacity: 1 !important; transform: none !important; }
}
`.trim());

    const hashX = 94;
    let msgX = 178;

    let headBadgeSvg = '';
    if (isHead) {
      const headBadge = svgBadge({
        x: msgX,
        y: ry - 16,
        label: `HEAD -> ${m.branch || 'main'}`,
        bg: theme.surfaceElevated,
        border: theme.accent,
        textColor: theme.accent,
        height: 22,
        paddingX: 10,
        rx: 5,
        fontSize: 11
      });
      headBadgeSvg = `<g class="pv-abt-${themeName}-head-glow">${headBadge.svg}</g>`;
      msgX += headBadge.width + 12;
    }

    const catBadge = svgBadge({
      x: 1044,
      y: ry - 16,
      label: m.category || 'DEV',
      bg: theme.surface,
      border: theme.border,
      textColor: theme.textSecondary,
      height: 22,
      paddingX: 10,
      rx: 5,
      fontSize: 10
    });

    rowBlocks.push(
      `<g filter="url(#${glowFilterId})">`,
      renderPixelGrid(markerGrid, {
        groupId: `${themeName}-about-marker-${idx}`,
        pixelAttributes: (px) => markerAnim.getPixelAttributes(px)
      }),
      `</g>`,
      renderPixelGrid(connGrid, {
        groupId: `${themeName}-about-conn-${idx}`,
        pixelAttributes: (px) => connAnim.getPixelAttributes(px)
      }),
      `<g class="${rowClass}">`,
      // Subtle row container highlight for readability
      `<rect x="82" y="${ry - 24}" width="1162" height="40" rx="8" fill="${escapeXml(theme.surface)}" fill-opacity="${isHead ? '0.92' : '0.55'}" stroke="${escapeXml(isHead ? theme.border : 'transparent')}" stroke-width="1" />`,
      svgText({
        x: hashX,
        y: ry,
        text: shortHash,
        fill: theme.accent,
        fontSize: 13,
        fontWeight: 700,
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
      }),
      headBadgeSvg,
      svgText({
        x: msgX,
        y: ry,
        text: m.message,
        fill: theme.textPrimary,
        fontSize: 14,
        fontWeight: isHead ? 600 : 500,
        fontFamily: 'ui-sans-serif, system-ui, -apple-system, sans-serif'
      }),
      catBadge.svg,
      svgText({
        x: 1228,
        y: ry,
        text: m.date || 'Active',
        fill: theme.textSecondary,
        fontSize: 12,
        fontWeight: 600,
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
        anchor: 'end'
      }),
      `</g>`
    );
  });

  // HEAD indicator subtle glow animation (Animation 6)
  const headGlowClass = `pv-abt-${themeName}-head-glow`;
  cssBlocks.push(`
.${headGlowClass} {
  animation: ${headGlowClass}-kf 2400ms ease-in-out infinite;
}
@keyframes ${headGlowClass}-kf {
  0%, 100% { opacity: 0.88; }
  50% { opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  .${headGlowClass} { animation: none !important; opacity: 1 !important; }
}
`.trim());

  const shine = svgGlassShine({
    scopeId: `pv-abt-${themeName}-shine`,
    width,
    height,
    rx: 16,
    durationMs: 6500,
    delayMs: 2200,
    opacity: themeName === 'light' ? 0.28 : 0.14
  });
  cssBlocks.push(shine.css);

  const defs = `
    <filter id="${glowFilterId}" x="-35%" y="-35%" width="170%" height="170%">
      <feGaussianBlur stdDeviation="2.0" result="blur" />
      <feMerge>
        <feMergeNode in="blur" />
        <feMergeNode in="SourceGraphic" />
      </feMerge>
    </filter>
    ${shine.defs}
  `;

  const body = [
    svgCardFrame({ width, height, theme, rx: 16 }),
    // Terminal top bar
    `<rect x="1" y="1" width="${width - 2}" height="56" rx="15" fill="${escapeXml(theme.surface)}" />`,
    `<rect x="1" y="56" width="${width - 2}" height="1" fill="${escapeXml(theme.border)}" />`,
    svgText({
      x: 34,
      y: 39,
      text: terminalPrompt,
      fill: theme.textPrimary,
      fontSize: 15,
      fontWeight: 700,
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
    }),
    statusBadge.svg,
    // Professional description line
    svgText({
      x: 34,
      y: 88,
      text: description,
      fill: theme.textSecondary,
      fontSize: 13.5,
      fontWeight: 500,
      fontFamily: 'ui-sans-serif, system-ui, -apple-system, sans-serif'
    }),
    `<rect x="34" y="106" width="${width - 68}" height="1" fill="${escapeXml(theme.border)}" fill-opacity="0.6" />`,
    // Ambient background pixel particles
    renderPixelGrid(particleGrid, {
      groupId: `${themeName}-about-particles`,
      omitEmpty: true,
      pixelAttributes: (px) => particleAnim.getPixelAttributes(px)
    }),
    // Vertical glowing branch line + wave
    `<g filter="url(#${glowFilterId})">`,
    renderPixelGrid(branchGrid, {
      groupId: `${themeName}-about-branch`,
      pixelAttributes: (px) => branchBuildAnim.getPixelAttributes(px)
    }),
    renderPixelGrid(waveGrid, {
      groupId: `${themeName}-about-wave`,
      pixelAttributes: (px) => branchWaveAnim.getPixelAttributes(px)
    }),
    `</g>`,
    // Milestone commit rows
    ...rowBlocks,
    shine.svg
  ];

  const svg = buildSvgDocument({
    id: `pixelverse-about-${themeName}`,
    width,
    height,
    title: `JAWAHAR — Developer About & Git History (${themeName} theme)`,
    description: `Terminal-style Git history showing developer milestones for ${config.profile.username}.`,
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
      milestoneCount: milestones.length,
      hashes
    }
  };
}
