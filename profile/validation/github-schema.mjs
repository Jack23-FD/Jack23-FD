/**
 * Schema validation helpers for normalized GitHub data (profile/data/github.json).
 */

function isNonNegativeInt(val) {
  return Number.isInteger(val) && val >= 0;
}

function isIsoDate(val) {
  if (typeof val !== 'string' || !val) return false;
  const ts = Date.parse(val);
  return Number.isFinite(ts);
}

function isYmdDate(val) {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val) && Number.isFinite(Date.parse(`${val}T00:00:00Z`));
}

export function validateGitHubPayloadSchema(payload) {
  const errors = [];

  if (!payload || typeof payload !== 'object') {
    return { valid: false, errors: ['Root payload must be an object'] };
  }

  // 1. profile
  const p = payload.profile;
  if (!p || typeof p !== 'object') {
    errors.push('Missing profile object');
  } else {
    if (typeof p.username !== 'string' || !p.username.trim()) errors.push('profile.username must be a non-empty string');
    if (typeof p.name !== 'string' || !p.name.trim()) errors.push('profile.name must be a non-empty string');
    if (p.avatarUrl !== null && typeof p.avatarUrl !== 'string') errors.push('profile.avatarUrl must be string or null');
    if (p.bio !== null && typeof p.bio !== 'string') errors.push('profile.bio must be string or null');
    if (!isNonNegativeInt(p.followers)) errors.push('profile.followers must be a non-negative integer');
    if (!isNonNegativeInt(p.publicRepositories)) errors.push('profile.publicRepositories must be a non-negative integer');
  }

  // 2. statistics
  const s = payload.statistics;
  if (!s || typeof s !== 'object') {
    errors.push('Missing statistics object');
  } else {
    for (const key of ['totalStars', 'totalForks', 'pullRequests', 'issues', 'totalContributions', 'commitContributions']) {
      if (!isNonNegativeInt(s[key])) errors.push(`statistics.${key} must be a non-negative integer`);
    }
  }

  // 3. contributions
  const c = payload.contributions;
  if (!c || typeof c !== 'object') {
    errors.push('Missing contributions object');
  } else {
    if (!Array.isArray(c.calendar)) {
      errors.push('contributions.calendar must be an array');
    } else {
      for (let i = 0; i < c.calendar.length; i++) {
        const day = c.calendar[i];
        if (!isYmdDate(day?.date)) {
          errors.push(`contributions.calendar[${i}].date is invalid`);
          break;
        }
        if (!isNonNegativeInt(day?.contributionCount)) {
          errors.push(`contributions.calendar[${i}].contributionCount must be a non-negative integer`);
          break;
        }
      }
    }

    for (const streakKey of ['currentStreak', 'longestStreak']) {
      const st = c[streakKey];
      if (!st || typeof st !== 'object') {
        errors.push(`contributions.${streakKey} must be an object`);
      } else {
        if (!isNonNegativeInt(st.count)) errors.push(`contributions.${streakKey}.count must be a non-negative integer`);
        if (st.startDate !== null && !isYmdDate(st.startDate)) errors.push(`contributions.${streakKey}.startDate must be YYYY-MM-DD or null`);
        if (st.endDate !== null && !isYmdDate(st.endDate)) errors.push(`contributions.${streakKey}.endDate must be YYYY-MM-DD or null`);
      }
    }
  }

  // 4. repositories
  if (!Array.isArray(payload.repositories)) {
    errors.push('repositories must be an array');
  } else {
    for (let i = 0; i < payload.repositories.length; i++) {
      const repo = payload.repositories[i];
      if (typeof repo?.name !== 'string' || !repo.name) {
        errors.push(`repositories[${i}].name is required`);
        break;
      }
      if (typeof repo?.url !== 'string' || !repo.url.startsWith('https://')) {
        errors.push(`repositories[${i}].url must be an https URL`);
        break;
      }
      if (!isNonNegativeInt(repo?.stars) || !isNonNegativeInt(repo?.forks)) {
        errors.push(`repositories[${i}].stars and forks must be non-negative integers`);
        break;
      }
      if (repo.updatedAt !== null && !isIsoDate(repo.updatedAt)) {
        errors.push(`repositories[${i}].updatedAt must be ISO date or null`);
        break;
      }
    }
  }

  // 5. languages
  if (!Array.isArray(payload.languages)) {
    errors.push('languages must be an array');
  } else if (payload.languages.length > 0) {
    let pctSum = 0;
    for (let i = 0; i < payload.languages.length; i++) {
      const lang = payload.languages[i];
      if (typeof lang?.name !== 'string' || !lang.name) {
        errors.push(`languages[${i}].name is required`);
        break;
      }
      if (!isNonNegativeInt(lang?.bytes)) {
        errors.push(`languages[${i}].bytes must be a non-negative integer`);
        break;
      }
      if (typeof lang?.percentage !== 'number' || !Number.isFinite(lang.percentage) || lang.percentage < 0) {
        errors.push(`languages[${i}].percentage must be a non-negative number`);
        break;
      }
      pctSum += lang.percentage;
    }
    if (Math.abs(pctSum - 100) > 0.2) {
      errors.push(`languages percentages must sum to 100% (got ${pctSum.toFixed(1)}%)`);
    }
  }

  // 6. metadata
  const m = payload.metadata;
  if (!m || typeof m !== 'object') {
    errors.push('Missing metadata object');
  } else {
    if (!isIsoDate(m.fetchedAt)) errors.push('metadata.fetchedAt must be a valid ISO timestamp');
    if (typeof m.username !== 'string' || !m.username.trim()) errors.push('metadata.username is required');
    if (typeof m.dataSource !== 'string' || !m.dataSource.trim()) errors.push('metadata.dataSource is required');
  }

  return {
    valid: errors.length === 0,
    errors
  };
}
