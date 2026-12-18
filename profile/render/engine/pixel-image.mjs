import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { extractRepresentativeColors, mapRgbToShade } from './pixel-colors.mjs';
import { createPixelGrid } from './pixel-grid.mjs';

/**
 * Generates a deterministic 40x40 RGBA test pattern when no avatar image is available.
 */
function createFallbackPortraitBuffer(rows = 40, cols = 40) {
  const buf = Buffer.alloc(rows * cols * 4);
  const cx = (cols - 1) / 2;
  const cy = (rows - 1) / 2;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = (r * cols + c) * 4;
      const dx = (c - cx) / (cols * 0.42);
      const dy = (r - cy) / (rows * 0.45);
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist > 1.0) {
        // Transparent background outside portrait silhouette
        buf[idx] = 0;
        buf[idx + 1] = 0;
        buf[idx + 2] = 0;
        buf[idx + 3] = 0;
        continue;
      }

      // Simple recognizable pixel face test pattern
      const isLeftEye = Math.abs(c - Math.round(cols * 0.36)) <= 1 && Math.abs(r - Math.round(rows * 0.40)) <= 1;
      const isRightEye = Math.abs(c - Math.round(cols * 0.64)) <= 1 && Math.abs(r - Math.round(rows * 0.40)) <= 1;
      const isSmile = r >= Math.round(rows * 0.62) && r <= Math.round(rows * 0.66) &&
        c >= Math.round(cols * 0.38) && c <= Math.round(cols * 0.62);

      let tone = Math.round(215 - dist * 120);
      if (isLeftEye || isRightEye || isSmile) {
        tone = 35;
      }

      buf[idx] = tone;
      buf[idx + 1] = tone;
      buf[idx + 2] = tone;
      buf[idx + 3] = 255;
    }
  }
  return buf;
}

async function resolveAvatarSource(avatarPath, fallbackPath) {
  const candidates = [avatarPath, fallbackPath].filter(Boolean);
  for (const candidate of candidates) {
    const abs = path.resolve(candidate);
    try {
      await fs.access(abs);
      return abs;
    } catch {
      // Try next candidate
    }
  }
  return null;
}

/**
 * Processes the profile portrait into a 40x40 pixel grid mapped to 7 accent shades.
 *
 * @param {object} options
 * @param {string} [options.avatarPath='profile/avatar.jpg']
 * @param {string} [options.fallbackPath='profile/Avathar.jpg']
 * @param {number} [options.rows=40]
 * @param {number} [options.cols=40]
 * @param {number} [options.pixelSize=6]
 * @param {number} [options.gap=1]
 * @param {number} [options.rx=1]
 * @param {number} [options.offsetX=0]
 * @param {number} [options.offsetY=0]
 * @param {string[]} options.shades - 7 accent hex colors
 * @param {string|null} [options.emptyColor=null]
 * @param {number} [options.alphaThreshold=24]
 * @param {boolean} [options.invertLuminance=false]
 */
export async function processAvatarToPixelGrid({
  avatarPath = 'profile/avatar.jpg',
  fallbackPath = 'profile/Avathar.jpg',
  rows = 40,
  cols = 40,
  pixelSize = 6,
  gap = 1,
  rx = 1,
  offsetX = 0,
  offsetY = 0,
  shades,
  emptyColor = null,
  alphaThreshold = 24,
  invertLuminance = false
}) {
  if (!Array.isArray(shades) || shades.length !== 7) {
    throw new Error('processAvatarToPixelGrid requires exactly 7 accent shades');
  }

  const resolvedSource = await resolveAvatarSource(avatarPath, fallbackPath);
  let rgbaBuffer;
  let usedFallbackPattern = false;

  if (resolvedSource) {
    const { data } = await sharp(resolvedSource)
      .rotate()
      .resize(cols, rows, {
        fit: 'cover',
        position: 'attention',
        kernel: sharp.kernel.lanczos3
      })
      .normalize()
      .modulate({ brightness: 1.03, saturation: 1.08 })
      .sharpen({ sigma: 1.1 })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    rgbaBuffer = data;
  } else {
    usedFallbackPattern = true;
    rgbaBuffer = createFallbackPortraitBuffer(rows, cols);
  }

  const representativeColors = extractRepresentativeColors(rgbaBuffer, 7, alphaThreshold);

  const grid = createPixelGrid({
    rows,
    cols,
    pixelSize,
    gap,
    rx,
    offsetX,
    offsetY,
    emptyColor,
    colorResolver: (row, col) => {
      const idx = (row * cols + col) * 4;
      const r = rgbaBuffer[idx];
      const g = rgbaBuffer[idx + 1];
      const b = rgbaBuffer[idx + 2];
      const a = rgbaBuffer[idx + 3];

      if (a < alphaThreshold) {
        return {
          empty: true,
          fill: emptyColor,
          opacity: emptyColor ? 1 : 0,
          shadeIndex: null
        };
      }

      const mapped = mapRgbToShade(r, g, b, shades, invertLuminance);
      return {
        empty: false,
        fill: mapped.color,
        opacity: Number((a / 255).toFixed(3)),
        shadeIndex: mapped.index
      };
    }
  });

  return {
    ...grid,
    sourcePath: resolvedSource,
    usedFallbackPattern,
    representativeColors,
    nonEmptyCount: grid.pixels.filter((p) => !p.empty).length
  };
}
