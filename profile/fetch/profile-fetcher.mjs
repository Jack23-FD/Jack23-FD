import { GitHubApiError } from './github-client.mjs';
import { PROFILE_QUERY } from './graphql-queries.mjs';

/**
 * Fetches and normalizes public GitHub profile and activity counts.
 */
export async function fetchProfileData(client, username) {
  const { data, rateLimit } = await client.query(PROFILE_QUERY, { login: username });
  const user = data?.user;

  if (!user || !user.login) {
    throw new GitHubApiError(`GitHub user "${username}" not found or response incomplete`, {
      code: 'INCOMPLETE_RESPONSE'
    });
  }

  return {
    profile: {
      username: user.login,
      name: user.name ?? user.login,
      avatarUrl: user.avatarUrl ?? null,
      bio: user.bio ?? null,
      url: user.url ?? `https://github.com/${user.login}`,
      followers: Number(user.followers?.totalCount ?? 0),
      publicRepositories: Number(user.repositories?.totalCount ?? 0)
    },
    activity: {
      pullRequests: Number(user.pullRequests?.totalCount ?? 0),
      issues: Number(user.issues?.totalCount ?? 0)
    },
    rateLimit
  };
}
