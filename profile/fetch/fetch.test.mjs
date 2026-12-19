import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { createGitHubClient, GitHubApiError } from './github-client.mjs';
import { fetchProfileData } from './profile-fetcher.mjs';
import { fetchContributionsData, calculateStreaks } from './contribution-fetcher.mjs';
import { fetchRepositoriesData } from './repository-fetcher.mjs';
import { aggregateLanguages } from './language-fetcher.mjs';
import { validateGitHubData, writeValidatedCache, loadValidatedCache } from '../validation/data-validator.mjs';
import { runGitHubFetch } from './run-fetch.mjs';

/**
 * TEST FIXTURES ONLY — clearly isolated from production profile/data/github.json.
 */
function makeResponse({ status = 200, jsonData = null, headers = {} } = {}) {
  const hdrMap = new Map(Object.entries(headers));
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (k) => hdrMap.get(k.toLowerCase()) ?? null },
    async json() {
      return jsonData;
    },
    async text() {
      return JSON.stringify(jsonData ?? {});
    }
  };
}

test('1. Successful API response & full normalization (fixture)', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pv-fetch-ok-'));
  const cacheFile = path.join(tmpDir, 'github.json');
  const configFile = path.join(tmpDir, 'config.json');

  await fs.writeFile(configFile, JSON.stringify({
    github: {
      username: 'Jack23-FD',
      contributionYear: 'rolling',
      repositoryLimit: 100,
      repositoryPageSize: 50,
      languageDisplayLimit: 8,
      cachePath: cacheFile
    }
  }));

  const mockFetch = async (_url, opts) => {
    const body = JSON.parse(opts.body);
    if (body.query.includes('PixelVerseProfile')) {
      return makeResponse({
        jsonData: {
          data: {
            user: {
              login: 'Jack23-FD',
              name: 'JAWAHAR',
              avatarUrl: 'https://avatars.githubusercontent.com/u/1?v=4',
              bio: 'Software Developer Engineer',
              url: 'https://github.com/Jack23-FD',
              followers: { totalCount: 12 },
              repositories: { totalCount: 2 },
              pullRequests: { totalCount: 5 },
              issues: { totalCount: 3 }
            }
          }
        }
      });
    }
    if (body.query.includes('PixelVerseContributions')) {
      return makeResponse({
        jsonData: {
          data: {
            user: {
              contributionsCollection: {
                totalCommitContributions: 20,
                totalPullRequestContributions: 3,
                totalIssueContributions: 2,
                totalRepositoryContributions: 1,
                restrictedContributionsCount: 0,
                contributionCalendar: {
                  totalContributions: 26,
                  weeks: [
                    {
                      contributionDays: [
                        { date: '2026-12-16', contributionCount: 2, weekday: 3 },
                        { date: '2026-12-17', contributionCount: 4, weekday: 4 },
                        { date: '2026-12-18', contributionCount: 3, weekday: 5 }
                      ]
                    }
                  ]
                }
              }
            }
          }
        }
      });
    }
    return makeResponse({
      jsonData: {
        data: {
          user: {
            repositories: {
              totalCount: 2,
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [
                {
                  name: 'app-one',
                  url: 'https://github.com/Jack23-FD/app-one',
                  description: 'Java backend',
                  stargazerCount: 4,
                  forkCount: 1,
                  updatedAt: '2026-12-18T10:00:00Z',
                  pushedAt: '2026-12-18T10:00:00Z',
                  isArchived: false,
                  isFork: false,
                  primaryLanguage: { name: 'Java', color: '#b07219' },
                  languages: {
                    totalSize: 1000,
                    edges: [{ size: 700, node: { name: 'Java', color: '#b07219' } }, { size: 300, node: { name: 'SQL', color: '#e38c00' } }]
                  }
                }
              ]
            }
          }
        }
      }
    });
  };

  const client = createGitHubClient({ token: 'fixture-token', fetchImpl: mockFetch });
  const res = await runGitHubFetch({
    configPath: configFile,
    client,
    now: new Date('2026-12-18T12:00:00Z')
  });

  assert.equal(res.success, true);
  assert.equal(res.data.profile.username, 'Jack23-FD');
  assert.equal(res.data.statistics.totalStars, 4);
  assert.equal(res.data.contributions.currentStreak.count, 3);
  assert.equal(res.data.contributions.longestStreak.count, 3);
  assert.equal(res.data.languages[0].percentage + res.data.languages[1].percentage, 100);

  const loaded = await loadValidatedCache(cacheFile);
  assert.equal(loaded.profile.username, 'Jack23-FD');
});

test('2. Invalid token returns INVALID_TOKEN (401)', async () => {
  const client = createGitHubClient({
    token: 'bad-token',
    fetchImpl: async () => makeResponse({ status: 401, jsonData: { message: 'Bad credentials' } })
  });

  await assert.rejects(
    () => fetchProfileData(client, 'Jack23-FD'),
    (err) => err instanceof GitHubApiError && err.code === 'INVALID_TOKEN' && err.status === 401
  );
});

test('3. Rate limit response returns RATE_LIMITED', async () => {
  const client = createGitHubClient({
    token: 'fixture-token',
    fetchImpl: async () => makeResponse({
      status: 403,
      headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-limit': '5000', 'x-ratelimit-reset': '1800000000' },
      jsonData: { message: 'API rate limit exceeded' }
    })
  });

  await assert.rejects(
    () => fetchProfileData(client, 'Jack23-FD'),
    (err) => err instanceof GitHubApiError && err.code === 'RATE_LIMITED'
  );
});

test('4. Network failure returns NETWORK_ERROR', async () => {
  const client = createGitHubClient({
    token: 'fixture-token',
    fetchImpl: async () => {
      throw new Error('ECONNRESET');
    }
  });

  await assert.rejects(
    () => fetchProfileData(client, 'Jack23-FD'),
    (err) => err instanceof GitHubApiError && err.code === 'NETWORK_ERROR'
  );
});

test('5. Missing repository language and description handled cleanly', async () => {
  const client = createGitHubClient({
    token: 'fixture-token',
    fetchImpl: async () => makeResponse({
      jsonData: {
        data: {
          user: {
            repositories: {
              totalCount: 1,
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [
                {
                  name: 'docs-only',
                  url: 'https://github.com/Jack23-FD/docs-only',
                  description: null,
                  stargazerCount: 0,
                  forkCount: 0,
                  updatedAt: '2026-12-10T00:00:00Z',
                  pushedAt: '2026-12-10T00:00:00Z',
                  isArchived: false,
                  isFork: false,
                  primaryLanguage: null,
                  languages: { totalSize: 0, edges: [] }
                }
              ]
            }
          }
        }
      }
    })
  });

  const repoRes = await fetchRepositoriesData(client, 'Jack23-FD');
  assert.equal(repoRes.repositories.length, 1);
  assert.equal(repoRes.repositories[0].description, null);
  assert.equal(repoRes.repositories[0].primaryLanguage, null);

  const langRes = aggregateLanguages(repoRes.repositories);
  assert.equal(langRes.totalBytes, 0);
  assert.deepEqual(langRes.languages, []);
});

test('6. Empty contribution data yields 0 streaks cleanly', async () => {
  const streaks = calculateStreaks([], '2026-12-18');
  assert.equal(streaks.currentStreak.count, 0);
  assert.equal(streaks.longestStreak.count, 0);
  assert.equal(streaks.longestStreak.startDate, null);

  const client = createGitHubClient({
    token: 'fixture-token',
    fetchImpl: async () => makeResponse({
      jsonData: {
        data: {
          user: {
            contributionsCollection: {
              totalCommitContributions: 0,
              totalPullRequestContributions: 0,
              totalIssueContributions: 0,
              totalRepositoryContributions: 0,
              restrictedContributionsCount: 0,
              contributionCalendar: { totalContributions: 0, weeks: [] }
            }
          }
        }
      }
    })
  });

  const contrib = await fetchContributionsData(client, 'Jack23-FD', { now: new Date('2026-12-18T12:00:00Z') });
  assert.equal(contrib.totalContributions, 0);
  assert.equal(contrib.calendar.length, 0);
});

test('7. Pagination fetches multiple pages and deduplicates repositories', async () => {
  let call = 0;
  const client = createGitHubClient({
    token: 'fixture-token',
    fetchImpl: async () => {
      call += 1;
      if (call === 1) {
        return makeResponse({
          jsonData: {
            data: {
              user: {
                repositories: {
                  totalCount: 2,
                  pageInfo: { hasNextPage: true, endCursor: 'cursor-1' },
                  nodes: [
                    {
                      name: 'repo-a',
                      url: 'https://github.com/Jack23-FD/repo-a',
                      description: 'A',
                      stargazerCount: 1,
                      forkCount: 0,
                      updatedAt: '2026-12-15T00:00:00Z',
                      pushedAt: '2026-12-15T00:00:00Z',
                      primaryLanguage: { name: 'TypeScript', color: '#3178c6' },
                      languages: { edges: [] }
                    }
                  ]
                }
              }
            }
          }
        });
      }
      return makeResponse({
        jsonData: {
          data: {
            user: {
              repositories: {
                totalCount: 2,
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  {
                    name: 'repo-a', // duplicate across pages
                    url: 'https://github.com/Jack23-FD/repo-a',
                    description: 'A',
                    stargazerCount: 1,
                    forkCount: 0,
                    updatedAt: '2026-12-15T00:00:00Z',
                    pushedAt: '2026-12-15T00:00:00Z',
                    primaryLanguage: { name: 'TypeScript', color: '#3178c6' },
                    languages: { edges: [] }
                  },
                  {
                    name: 'repo-b',
                    url: 'https://github.com/Jack23-FD/repo-b',
                    description: 'B',
                    stargazerCount: 5,
                    forkCount: 2,
                    updatedAt: '2026-12-16T00:00:00Z',
                    pushedAt: '2026-12-16T00:00:00Z',
                    primaryLanguage: { name: 'JavaScript', color: '#f1e05a' },
                    languages: { edges: [] }
                  }
                ]
              }
            }
          }
        }
      });
    }
  });

  const res = await fetchRepositoriesData(client, 'Jack23-FD', { pageSize: 1, repositoryLimit: 10 });
  assert.equal(res.pagesFetched, 2);
  assert.equal(res.repositories.length, 2);
  assert.equal(res.repositories[0].name, 'repo-b'); // sorted by stars desc
});

test('8. Incomplete GraphQL response is rejected', async () => {
  const client = createGitHubClient({
    token: 'fixture-token',
    fetchImpl: async () => makeResponse({ jsonData: { data: { user: null } } })
  });

  await assert.rejects(
    () => fetchProfileData(client, 'Jack23-FD'),
    (err) => err instanceof GitHubApiError && err.code === 'INCOMPLETE_RESPONSE'
  );
});

test('9. Cache preservation: invalid update does not overwrite valid cached github.json', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pv-cache-'));
  const cacheFile = path.join(tmpDir, 'github.json');

  const validPayload = {
    profile: {
      username: 'Jack23-FD',
      name: 'JAWAHAR',
      avatarUrl: null,
      bio: null,
      followers: 10,
      publicRepositories: 5
    },
    statistics: {
      totalStars: 3,
      totalForks: 1,
      pullRequests: 2,
      issues: 1,
      totalContributions: 15,
      commitContributions: 12
    },
    contributions: {
      calendar: [{ date: '2026-12-18', contributionCount: 2, weekday: 5 }],
      currentStreak: { count: 1, startDate: '2026-12-18', endDate: '2026-12-18' },
      longestStreak: { count: 1, startDate: '2026-12-18', endDate: '2026-12-18' }
    },
    repositories: [],
    languages: [],
    metadata: {
      fetchedAt: '2026-12-18T12:00:00.000Z',
      username: 'Jack23-FD',
      dataSource: 'GitHub GraphQL API'
    }
  };

  await writeValidatedCache(cacheFile, validPayload);

  // Attempt invalid write
  await assert.rejects(
    () => writeValidatedCache(cacheFile, { profile: null }),
    /Refusing to overwrite cache/
  );

  // Verify original cache is intact
  const stillValid = await loadValidatedCache(cacheFile);
  assert.equal(stillValid.statistics.totalStars, 3);
  assert.equal(validateGitHubData(stillValid).valid, true);
});
