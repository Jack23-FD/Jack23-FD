import { GitHubApiError } from './github-client.mjs';
import { REPOSITORIES_QUERY } from './graphql-queries.mjs';

/**
 * Fetches public repositories with cursor pagination, deduplication, and activity sorting.
 */
export async function fetchRepositoriesData(client, username, {
  repositoryLimit = 100,
  pageSize = 50,
  includeForks = false
} = {}) {
  const seen = new Map();
  let after = null;
  let hasNextPage = true;
  let pagesFetched = 0;

  while (hasNextPage && seen.size < repositoryLimit) {
    const batchSize = Math.min(pageSize, repositoryLimit - seen.size);
    const { data } = await client.query(REPOSITORIES_QUERY, {
      login: username,
      first: batchSize,
      after,
      isFork: includeForks ? null : false
    });

    const repoConn = data?.user?.repositories;
    if (!repoConn || !Array.isArray(repoConn.nodes)) {
      throw new GitHubApiError('Incomplete repositories connection in GitHub GraphQL response', {
        code: 'INCOMPLETE_RESPONSE'
      });
    }

    pagesFetched += 1;

    for (const node of repoConn.nodes) {
      if (!node?.name || !node?.url) continue;
      if (seen.has(node.url)) continue;

      const languageEdges = Array.isArray(node.languages?.edges)
        ? node.languages.edges
            .filter((e) => e?.node?.name && Number(e?.size) > 0)
            .map((e) => ({
              name: e.node.name,
              color: e.node.color ?? null,
              bytes: Number(e.size)
            }))
        : [];

      seen.set(node.url, {
        name: node.name,
        url: node.url,
        description: node.description ?? null,
        primaryLanguage: node.primaryLanguage?.name ?? null,
        primaryLanguageColor: node.primaryLanguage?.color ?? null,
        stars: Number(node.stargazerCount ?? 0),
        forks: Number(node.forkCount ?? 0),
        updatedAt: node.updatedAt ?? null,
        pushedAt: node.pushedAt ?? node.updatedAt ?? null,
        isArchived: Boolean(node.isArchived),
        isFork: Boolean(node.isFork),
        languages: languageEdges
      });
    }

    hasNextPage = Boolean(repoConn.pageInfo?.hasNextPage);
    after = repoConn.pageInfo?.endCursor ?? null;
    if (hasNextPage && !after) {
      break;
    }
  }

  const repositories = Array.from(seen.values()).sort((a, b) => {
    if (b.stars !== a.stars) return b.stars - a.stars;
    const dateA = Date.parse(a.pushedAt || a.updatedAt || 0);
    const dateB = Date.parse(b.pushedAt || b.updatedAt || 0);
    return dateB - dateA;
  });

  const totalStars = repositories.reduce((sum, r) => sum + r.stars, 0);
  const totalForks = repositories.reduce((sum, r) => sum + r.forks, 0);

  return {
    repositories,
    totalStars,
    totalForks,
    pagesFetched
  };
}
