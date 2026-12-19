import { loadValidatedCache } from '../../validation/data-validator.mjs';

/**
 * Safely loads validated GitHub data from cache without fabricating values.
 */
export async function tryLoadGitHubData(cachePath = 'profile/data/github.json') {
  try {
    const data = await loadValidatedCache(cachePath);
    return { available: true, data, reason: null };
  } catch (err) {
    return {
      available: false,
      data: null,
      reason: err?.message || 'GitHub data cache unavailable'
    };
  }
}

export function safeNonNegativeInt(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n);
}

export function formatMetricValue(value) {
  const n = safeNonNegativeInt(value);
  return n.toLocaleString('en-US');
}

/**
 * Logarithmic visual scaling for tower heights (0..maxBlocks).
 * Preserves visibility of smaller non-zero metrics while keeping 0 at 0.
 */
export function logScaleBlocks(value, maxValue, maxBlocks = 12) {
  const v = safeNonNegativeInt(value);
  const m = Math.max(1, safeNonNegativeInt(maxValue));
  if (v === 0) return 0;

  const ratio = Math.log10(v + 1) / Math.log10(m + 1);
  return Math.min(maxBlocks, Math.max(1, Math.round(ratio * maxBlocks)));
}

/**
 * Allocates exactly `totalSlots` (default 100) integer squares using
 * largest-remainder allocation, ensuring small non-zero items get >= 1 slot when possible.
 */
export function largestRemainderAllocate(items, totalSlots = 100) {
  if (!Array.isArray(items) || items.length === 0) return [];
  const totalBytes = items.reduce((s, x) => s + Math.max(0, Number(x.bytes || 0)), 0);
  if (totalBytes <= 0) return [];

  const exact = items.map((x) => (Math.max(0, Number(x.bytes || 0)) / totalBytes) * totalSlots);
  const counts = exact.map((v) => Math.floor(v));

  // Ensure small non-zero languages are not lost when total items <= totalSlots
  if (items.length <= totalSlots) {
    for (let i = 0; i < items.length; i++) {
      if (items[i].bytes > 0 && counts[i] === 0) {
        counts[i] = 1;
      }
    }
  }

  let currentSum = counts.reduce((s, c) => s + c, 0);

  if (currentSum < totalSlots) {
    const remainders = exact
      .map((v, idx) => ({ idx, frac: v - Math.floor(v) }))
      .sort((a, b) => b.frac - a.frac);
    let rIdx = 0;
    while (currentSum < totalSlots) {
      counts[remainders[rIdx % remainders.length].idx] += 1;
      currentSum += 1;
      rIdx += 1;
    }
  } else if (currentSum > totalSlots) {
    // Trim from largest allocations if minimum-1 guarantee pushed sum above totalSlots
    const bySize = counts
      .map((c, idx) => ({ idx, c }))
      .sort((a, b) => b.c - a.c);
    let sIdx = 0;
    while (currentSum > totalSlots) {
      const target = bySize[sIdx % bySize.length].idx;
      if (counts[target] > 1) {
        counts[target] -= 1;
        currentSum -= 1;
      }
      sIdx += 1;
    }
  }

  return items.map((item, idx) => ({
    ...item,
    squares: counts[idx],
    percentage: Number(((exact[idx] / totalSlots) * 100).toFixed(1))
  }));
}
