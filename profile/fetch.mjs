// Reads public GitHub data for the profile cards and saves it to profile/data/github.json.
// Needs GITHUB_TOKEN. Without it, prints a message and exits cleanly (render.mjs then uses sample data).
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(await readFile(join(here, 'config.json'), 'utf8'));
const token = process.env.GITHUB_TOKEN;

if (!token) {
  console.log('fetch: GITHUB_TOKEN is not set, skipping. The cards will use sample data.');
  process.exit(0);
}

async function gql(query, variables = {}) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: `bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'profile-cards',
    },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`GitHub API ${res.status}: ${await res.text()}`);
  const json = await res.json();
  if (json.errors) throw new Error(`GitHub API: ${JSON.stringify(json.errors)}`);
  return json.data;
}

const login = config.username;

// 1. Profile, totals, last-year calendar, list of contribution years.
const base = await gql(
  `query($login: String!) {
    user(login: $login) {
      login name createdAt
      followers { totalCount }
      pullRequests { totalCount }
      issues { totalCount }
      contributionsCollection {
        contributionYears
        contributionCalendar {
          totalContributions
          weeks { contributionDays { date contributionCount contributionLevel } }
        }
      }
    }
  }`,
  { login },
);
const user = base.user;
if (!user) throw new Error(`User ${login} not found`);

// 2. Every contribution year: commit totals and daily counts (for all-time streaks and totals).
const years = [];
for (const year of user.contributionsCollection.contributionYears) {
  const from = `${year}-01-01T00:00:00Z`;
  const to = `${year}-12-31T23:59:59Z`;
  const d = await gql(
    `query($login: String!, $from: DateTime!, $to: DateTime!) {
      user(login: $login) {
        contributionsCollection(from: $from, to: $to) {
          totalCommitContributions
          restrictedContributionsCount
          contributionCalendar {
            totalContributions
            weeks { contributionDays { date contributionCount } }
          }
        }
      }
    }`,
    { login, from, to },
  );
  const c = d.user.contributionsCollection;
  years.push({
    year,
    commits: c.totalCommitContributions,
    total: c.contributionCalendar.totalContributions,
    days: c.contributionCalendar.weeks.flatMap((w) =>
      w.contributionDays.map((x) => ({ date: x.date, count: x.contributionCount })),
    ),
  });
}

// 3. Owned public repos (not forks): stars, count, language sizes.
const repos = [];
let after = null;
do {
  const d = await gql(
    `query($login: String!, $after: String) {
      user(login: $login) {
        repositories(first: 100, after: $after, ownerAffiliations: OWNER, privacy: PUBLIC, isFork: false) {
          totalCount
          pageInfo { hasNextPage endCursor }
          nodes {
            nameWithOwner stargazerCount
            languages(first: 20, orderBy: { field: SIZE, direction: DESC }) {
              edges { size node { name color } }
            }
          }
        }
      }
    }`,
    { login, after },
  );
  const r = d.user.repositories;
  repos.push(...r.nodes);
  after = r.pageInfo.hasNextPage ? r.pageInfo.endCursor : null;
} while (after);

const languageMap = new Map();
for (const repo of repos) {
  for (const e of repo.languages.edges) {
    const cur = languageMap.get(e.node.name) ?? { name: e.node.name, color: e.node.color, size: 0 };
    cur.size += e.size;
    languageMap.set(e.node.name, cur);
  }
}

// 4. The featured project repos from config (language and stars).
const projects = {};
for (const p of config.projects) {
  const [owner, name] = p.repo.split('/');
  try {
    const d = await gql(
      `query($owner: String!, $name: String!) {
        repository(owner: $owner, name: $name) {
          description stargazerCount forkCount
          primaryLanguage { name color }
        }
      }`,
      { owner, name },
    );
    const r = d.repository;
    if (r) {
      projects[p.repo] = {
        description: r.description,
        stars: r.stargazerCount,
        forks: r.forkCount,
        language: r.primaryLanguage?.name ?? null,
        languageColor: r.primaryLanguage?.color ?? null,
      };
    }
  } catch (err) {
    console.warn(`fetch: could not read ${p.repo}: ${err.message}`);
  }
}

const data = {
  fetchedAt: new Date().toISOString(),
  user: { login: user.login, name: user.name, createdAt: user.createdAt },
  stats: {
    commits: years.reduce((s, y) => s + y.commits, 0),
    pullRequests: user.pullRequests.totalCount,
    issues: user.issues.totalCount,
    stars: repos.reduce((s, r) => s + r.stargazerCount, 0),
    repos: repos.length,
    followers: user.followers.totalCount,
  },
  languages: [...languageMap.values()].sort((a, b) => b.size - a.size),
  calendar: {
    total: user.contributionsCollection.contributionCalendar.totalContributions,
    weeks: user.contributionsCollection.contributionCalendar.weeks.map((w) =>
      w.contributionDays.map((x) => ({ date: x.date, count: x.contributionCount, level: x.contributionLevel })),
    ),
  },
  years: years.map(({ year, total, commits }) => ({ year, total, commits })),
  days: years.flatMap((y) => y.days).sort((a, b) => a.date.localeCompare(b.date)),
  projects,
};

const out = join(here, 'data', 'github.json');
await mkdir(dirname(out), { recursive: true });
await writeFile(out, JSON.stringify(data, null, 2) + '\n');
console.log(
  `fetch: saved ${out} (${data.stats.commits} commits, ${data.stats.repos} repos, ${data.languages.length} languages, ${data.days.length} days)`,
);
