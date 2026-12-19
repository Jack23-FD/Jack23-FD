/**
 * Reusable GitHub GraphQL queries for public account data.
 */

export const PROFILE_QUERY = `
query PixelVerseProfile($login: String!) {
  user(login: $login) {
    login
    name
    avatarUrl
    bio
    url
    followers {
      totalCount
    }
    repositories(privacy: PUBLIC, ownerAffiliations: OWNER) {
      totalCount
    }
    pullRequests {
      totalCount
    }
    issues {
      totalCount
    }
  }
}
`;

export const CONTRIBUTIONS_QUERY = `
query PixelVerseContributions($login: String!, $from: DateTime!, $to: DateTime!) {
  user(login: $login) {
    contributionsCollection(from: $from, to: $to) {
      totalCommitContributions
      totalPullRequestContributions
      totalIssueContributions
      totalRepositoryContributions
      restrictedContributionsCount
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            contributionCount
            weekday
          }
        }
      }
    }
  }
}
`;

export const REPOSITORIES_QUERY = `
query PixelVerseRepositories($login: String!, $first: Int!, $after: String, $isFork: Boolean) {
  user(login: $login) {
    repositories(
      first: $first
      after: $after
      privacy: PUBLIC
      isFork: $isFork
      ownerAffiliations: OWNER
      orderBy: { field: UPDATED_AT, direction: DESC }
    ) {
      totalCount
      pageInfo {
        hasNextPage
        endCursor
      }
      nodes {
        name
        url
        description
        stargazerCount
        forkCount
        updatedAt
        pushedAt
        isArchived
        isFork
        primaryLanguage {
          name
          color
        }
        languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
          totalSize
          edges {
            size
            node {
              name
              color
            }
          }
        }
      }
    }
  }
}
`;
