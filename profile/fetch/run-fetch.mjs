import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGitHubClient, loadDotEnv } from './github-client.mjs';
import { fetchProfileData } from './profile-fetcher.mjs';
import { fetchContributionsData } from './contribution-fetcher.mjs';
import { fetchRepositoriesData } from './repository-fetcher.mjs';
import { aggregateLanguages } from './language-fetcher.mjs';
import { loadValidatedCache, writeValidatedCache } from '../validation/data-validator.mjs';

export async function runGitHubFetch({
  configPath = 'profile/config.json',
  client = null,
  now = new Date()
} = {}) {
  await loadDotEnv();
  const config = JSON.parse(await fs.readFile(path.resolve(configPath), 'utf8'));
  const ghCfg = config.github || {};
  const username = ghCfg.username || config.profile?.username;
  if (!username) {
    throw new Error('GitHub username is not configured in profile/config.json');
  }

  const cachePath = ghCfg.cachePath || 'profile/data/github.json';
  const apiClient = client || createGitHubClient({
    timeoutMs: ghCfg.timeoutMs || 15000
  });

  try {
    const [profileRes, contribRes, repoRes] = await Promise.all([
      fetchProfileData(apiClient, username),
      fetchContributionsData(apiClient, username, {
        contributionYear: ghCfg.contributionYear || 'rolling',
        now
      }),
      fetchRepositoriesData(apiClient, username, {
        repositoryLimit: ghCfg.repositoryLimit || 100,
        pageSize: ghCfg.repositoryPageSize || 50,
        includeForks: Boolean(ghCfg.includeForks)
      })
    ]);

    const langRes = aggregateLanguages(repoRes.repositories, {
      languageDisplayLimit: ghCfg.languageDisplayLimit || 8
    });

    const normalized = {
      profile: profileRes.profile,
      statistics: {
        totalStars: repoRes.totalStars,
        totalForks: repoRes.totalForks,
        pullRequests: profileRes.activity.pullRequests,
        issues: profileRes.activity.issues,
        totalContributions: contribRes.totalContributions,
        commitContributions: contribRes.commitContributions,
        pullRequestContributions: contribRes.pullRequestContributions,
        issueContributions: contribRes.issueContributions,
        repositoryContributions: contribRes.repositoryContributions,
        totalLanguageBytes: langRes.totalBytes
      },
      contributions: {
        range: contribRes.range,
        calendar: contribRes.calendar,
        currentStreak: contribRes.currentStreak,
        longestStreak: contribRes.longestStreak,
        streakSemantics: contribRes.streakSemantics
      },
      repositories: repoRes.repositories,
      languages: langRes.languages,
      metadata: {
        fetchedAt: now.toISOString(),
        username,
        dataSource: 'GitHub GraphQL API (public account data)',
        pagesFetched: repoRes.pagesFetched,
        rateLimit: profileRes.rateLimit || null
      }
    };

    const writtenPath = await writeValidatedCache(cachePath, normalized);
    return {
      success: true,
      writtenPath,
      data: normalized
    };
  } catch (err) {
    // Preserve previous valid cache if it exists
    let hasValidCache = false;
    try {
      await loadValidatedCache(cachePath);
      hasValidCache = true;
    } catch {
      hasValidCache = false;
    }

    err.cachePreserved = hasValidCache;
    err.cachePath = cachePath;
    throw err;
  }
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isDirectRun) {
  runGitHubFetch()
    .then(({ writtenPath, data }) => {
      console.log('PixelVerse GitHub Data Fetch Complete:');
      console.log(`  - Saved: ${path.relative(process.cwd(), writtenPath).replace(/\\/g, '/')}`);
      console.log(`  - User: ${data.profile.username} (${data.profile.followers} followers, ${data.profile.publicRepositories} public repos)`);
      console.log(`  - Repositories fetched: ${data.repositories.length} (${data.statistics.totalStars} stars, ${data.statistics.totalForks} forks)`);
      console.log(`  - Contributions: ${data.statistics.totalContributions} total, ${data.statistics.commitContributions} commits`);
      console.log(`  - Streaks: current=${data.contributions.currentStreak.count}d, longest=${data.contributions.longestStreak.count}d`);
      console.log(`  - Languages: ${data.languages.map((l) => `${l.name} ${l.percentage}%`).join(', ') || 'None'}`);
    })
    .catch((err) => {
      console.error(`GitHub fetch failed: ${err.message}`);
      if (err.cachePreserved) {
        console.error(`Previous valid cache at ${err.cachePath} was preserved.`);
      } else {
        console.error(`No valid cache exists at ${err.cachePath}.`);
      }
      process.exit(1);
    });
}
