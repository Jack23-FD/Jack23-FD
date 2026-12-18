/**
 * Color utilities, theme palette resolution, and 7-shade luminance mapping.
 */

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function hexToRgb(hex) {
  const clean = String(hex).replace(/^#/, '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return { r, g, b };
  }
  if (clean.length !== 6) {
    throw new Error(`Invalid hex color: ${hex}`);
  }
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16)
  };
}

export function rgbToHex(r, g, b) {
  const toHex = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Relative perceived luminance normalized to [0, 1].
 */
export function getLuminance(r, g, b) {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

/**
 * Maps a normalized luminance value [0, 1] to an index in [0, shadeCount - 1].
 */
export function mapLuminanceToShadeIndex(luma, shadeCount = 7, invert = false) {
  const normalized = clamp(luma, 0, 1);
  const adjusted = invert ? 1 - normalized : normalized;
  return clamp(Math.floor(adjusted * shadeCount), 0, shadeCount - 1);
}

/**
 * Maps an RGB color to one of the configured accent shades.
 */
export function mapRgbToShade(r, g, b, shades, invert = false) {
  if (!Array.isArray(shades) || shades.length === 0) {
    throw new Error('shades must be a non-empty array of hex colors');
  }
  const luma = getLuminance(r, g, b);
  const index = mapLuminanceToShadeIndex(luma, shades.length, invert);
  return {
    index,
    color: shades[index],
    luminance: Number(luma.toFixed(4))
  };
}

/**
 * Deterministically extracts up to `maxColors` representative hex colors
 * from raw RGBA buffer data using quantized color-bucket frequency.
 */
export function extractRepresentativeColors(rgbaBuffer, maxColors = 7, alphaThreshold = 24) {
  const buckets = new Map();
  const step = 32; // 8 levels per channel -> deterministic quantization

  for (let i = 0; i < rgbaBuffer.length; i += 4) {
    const r = rgbaBuffer[i];
    const g = rgbaBuffer[i + 1];
    const b = rgbaBuffer[i + 2];
    const a = rgbaBuffer[i + 3];
    if (a < alphaThreshold) continue;

    const qr = Math.min(255, Math.floor(r / step) * step + step / 2);
    const qg = Math.min(255, Math.floor(g / step) * step + step / 2);
    const qb = Math.min(255, Math.floor(b / step) * step + step / 2);
    const key = `${qr},${qg},${qb}`;

    const entry = buckets.get(key);
    if (entry) {
      entry.count += 1;
      entry.rSum += r;
      entry.gSum += g;
      entry.bSum += b;
    } else {
      buckets.set(key, { count: 1, rSum: r, gSum: g, bSum: b });
    }
  }

  return Array.from(buckets.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, maxColors)
    .map((entry) => ({
      hex: rgbToHex(
        entry.rSum / entry.count,
        entry.gSum / entry.count,
        entry.bSum / entry.count
      ),
      count: entry.count
    }));
}

/**
 * Resolves a named theme from config.json.
 */
export function getThemePalette(config, themeName = 'dark') {
  const theme = config?.themes?.[themeName];
  if (!theme) {
    throw new Error(`Theme "${themeName}" is not defined in profile/config.json`);
  }
  return theme;
}
