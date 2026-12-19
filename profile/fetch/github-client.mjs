import fs from 'node:fs/promises';
import path from 'node:path';

const DEFAULT_ENDPOINT = 'https://api.github.com/graphql';

/**
 * Loads KEY=VALUE pairs from a local .env file into process.env if not already set.
 * Never logs or returns secret values.
 */
export async function loadDotEnv(envPath = '.env') {
  try {
    const raw = await fs.readFile(path.resolve(envPath), 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  } catch {
    // .env is optional; ignore if absent
  }
}

export class GitHubApiError extends Error {
  constructor(message, { status = null, code = 'GITHUB_API_ERROR', rateLimit = null, details = null } = {}) {
    super(message);
    this.name = 'GitHubApiError';
    this.status = status;
    this.code = code;
    this.rateLimit = rateLimit;
    this.details = details;
  }
}

function extractRateLimit(headers) {
  if (!headers || typeof headers.get !== 'function') return null;
  const remaining = headers.get('x-ratelimit-remaining');
  const limit = headers.get('x-ratelimit-limit');
  const reset = headers.get('x-ratelimit-reset');
  if (remaining === null && limit === null && reset === null) return null;
  return {
    remaining: remaining !== null ? Number(remaining) : null,
    limit: limit !== null ? Number(limit) : null,
    resetAt: reset !== null ? new Date(Number(reset) * 1000).toISOString() : null
  };
}

/**
 * Creates a reusable HTTPS GitHub GraphQL client.
 * Never logs or exposes the authentication token.
 */
export function createGitHubClient({
  token = process.env.GITHUB_TOKEN,
  endpoint = DEFAULT_ENDPOINT,
  timeoutMs = 15000,
  fetchImpl = globalThis.fetch
} = {}) {
  if (!endpoint.startsWith('https://')) {
    throw new GitHubApiError('GitHub GraphQL endpoint must use HTTPS', { code: 'INVALID_ENDPOINT' });
  }
  if (typeof fetchImpl !== 'function') {
    throw new GitHubApiError('Fetch implementation is unavailable', { code: 'NO_FETCH' });
  }

  async function query(graphqlQuery, variables = {}) {
    const authToken = token || process.env.GITHUB_TOKEN;
    if (!authToken || typeof authToken !== 'string' || !authToken.trim()) {
      throw new GitHubApiError(
        'Missing GITHUB_TOKEN environment variable. Set GITHUB_TOKEN in .env or environment.',
        { status: 401, code: 'MISSING_TOKEN' }
      );
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/vnd.github+json',
          'User-Agent': 'PixelVerse-Profile-Generator/1.0',
          'Authorization': `Bearer ${authToken.trim()}`
        },
        body: JSON.stringify({ query: graphqlQuery, variables }),
        signal: controller.signal
      });

      const rateLimit = extractRateLimit(response.headers);

      if (!response.ok) {
        let errorText = '';
        try {
          errorText = await response.text();
        } catch {
          errorText = '';
        }

        if (response.status === 401) {
          throw new GitHubApiError('GitHub API authentication failed (401 Unauthorized). Check GITHUB_TOKEN.', {
            status: 401,
            code: 'INVALID_TOKEN',
            rateLimit
          });
        }
        if (response.status === 403 || response.status === 429 || (rateLimit && rateLimit.remaining === 0)) {
          throw new GitHubApiError(
            `GitHub API rate limit exceeded (HTTP ${response.status})${rateLimit?.resetAt ? `, resets at ${rateLimit.resetAt}` : ''}.`,
            { status: response.status, code: 'RATE_LIMITED', rateLimit }
          );
        }
        throw new GitHubApiError(`GitHub API HTTP error ${response.status}: ${errorText.slice(0, 200)}`, {
          status: response.status,
          code: 'HTTP_ERROR',
          rateLimit
        });
      }

      let payload;
      try {
        payload = await response.json();
      } catch {
        throw new GitHubApiError('GitHub API returned invalid JSON', {
          status: response.status,
          code: 'INVALID_JSON',
          rateLimit
        });
      }

      if (Array.isArray(payload?.errors) && payload.errors.length > 0) {
        const firstMsg = payload.errors.map((e) => e.message).join('; ');
        throw new GitHubApiError(`GitHub GraphQL error: ${firstMsg}`, {
          status: response.status,
          code: 'GRAPHQL_ERROR',
          rateLimit,
          details: payload.errors
        });
      }

      if (!payload || typeof payload !== 'object' || !payload.data) {
        throw new GitHubApiError('GitHub GraphQL response missing data object', {
          status: response.status,
          code: 'INCOMPLETE_RESPONSE',
          rateLimit
        });
      }

      return {
        data: payload.data,
        rateLimit
      };
    } catch (err) {
      if (err instanceof GitHubApiError) {
        throw err;
      }
      if (err?.name === 'AbortError') {
        throw new GitHubApiError(`GitHub API request timed out after ${timeoutMs}ms`, {
          code: 'TIMEOUT'
        });
      }
      throw new GitHubApiError(`GitHub API network error: ${err?.message || 'Unknown error'}`, {
        code: 'NETWORK_ERROR'
      });
    } finally {
      clearTimeout(timer);
    }
  }

  return { query };
}
