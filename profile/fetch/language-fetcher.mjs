/**
 * Aggregates language byte sizes across accessible repositories
 * and normalizes percentages to sum to exactly 100% (using largest-remainder rounding).
 */
export function aggregateLanguages(repositories, { languageDisplayLimit = 8 } = {}) {
  const totals = new Map();

  for (const repo of repositories || []) {
    for (const lang of repo.languages || []) {
      if (!lang?.name || !Number.isFinite(lang.bytes) || lang.bytes <= 0) continue;
      const existing = totals.get(lang.name);
      if (existing) {
        existing.bytes += lang.bytes;
        if (!existing.color && lang.color) existing.color = lang.color;
      } else {
        totals.set(lang.name, {
          name: lang.name,
          color: lang.color ?? null,
          bytes: lang.bytes
        });
      }
    }
  }

  const sorted = Array.from(totals.values()).sort((a, b) => b.bytes - a.bytes);
  const totalBytes = sorted.reduce((sum, item) => sum + item.bytes, 0);

  if (totalBytes === 0 || sorted.length === 0) {
    return { totalBytes: 0, languages: [] };
  }

  let grouped = sorted;
  if (languageDisplayLimit > 1 && sorted.length > languageDisplayLimit) {
    const head = sorted.slice(0, languageDisplayLimit - 1);
    const tailBytes = sorted.slice(languageDisplayLimit - 1).reduce((s, x) => s + x.bytes, 0);
    grouped = [
      ...head,
      { name: 'Other', color: '#8b949e', bytes: tailBytes }
    ];
  }

  // Largest-remainder rounding to 1 decimal place (1000 tenths = 100.0%)
  const exactTenths = grouped.map((item) => (item.bytes / totalBytes) * 1000);
  const floored = exactTenths.map((v) => Math.floor(v));
  let remainder = 1000 - floored.reduce((s, v) => s + v, 0);

  const remainders = exactTenths
    .map((v, idx) => ({ idx, frac: v - floored[idx] }))
    .sort((a, b) => b.frac - a.frac);

  for (let i = 0; i < remainder; i++) {
    floored[remainders[i % remainders.length].idx] += 1;
  }

  const languages = grouped.map((item, idx) => ({
    name: item.name,
    color: item.color,
    bytes: item.bytes,
    percentage: Number((floored[idx] / 10).toFixed(1))
  }));

  return {
    totalBytes,
    languages
  };
}
