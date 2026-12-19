import { largestRemainderAllocate } from './analytics-utils.mjs';

const FALLBACK_LANG_COLORS = [
  '#E1141A',
  '#FF6B6B',
  '#F59E0B',
  '#3B82F6',
  '#10B981',
  '#8B5CF6',
  '#EC4899',
  '#64748B'
];

/**
 * Converts repository language byte statistics from github.json into
 * normalized percentages and an exact 100-square (10x10) allocation.
 */
export function computeLanguageDistribution(githubData, { maxLegendItems = 8 } = {}) {
  if (!githubData || !Array.isArray(githubData.languages)) {
    return {
      available: false,
      totalBytes: 0,
      languages: [],
      squares: []
    };
  }

  const validLangs = githubData.languages
    .filter((l) => l && typeof l.name === 'string' && Number(l.bytes) > 0)
    .map((l, idx) => ({
      name: l.name,
      bytes: Math.round(Number(l.bytes)),
      color: l.color || FALLBACK_LANG_COLORS[idx % FALLBACK_LANG_COLORS.length]
    }));

  if (validLangs.length === 0) {
    return {
      available: true,
      totalBytes: 0,
      languages: [],
      squares: []
    };
  }

  const totalBytes = validLangs.reduce((s, l) => s + l.bytes, 0);
  const trimmed = validLangs.slice(0, maxLegendItems);
  const allocated = largestRemainderAllocate(trimmed, 100);

  // Build 100-element square map (10x10)
  const squares = [];
  allocated.forEach((lang, langIdx) => {
    for (let i = 0; i < lang.squares; i++) {
      squares.push({
        index: squares.length,
        language: lang.name,
        color: lang.color,
        langIndex: langIdx
      });
    }
  });

  return {
    available: true,
    totalBytes,
    languages: allocated,
    squares
  };
}
