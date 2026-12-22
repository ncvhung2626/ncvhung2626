// Local fallback for when you have no GITHUB_TOKEN: builds profile/data/github.json from public,
// unauthenticated sources (REST API, search API, and your public contributions calendar).
// The workflow uses fetch.mjs (GraphQL + token); numbers can differ a little:
// here "commits" is the commit search count (public, default branches) instead of commit contributions.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(await readFile(join(here, 'config.json'), 'utf8'));
const login = config.username;
const headers = { 'User-Agent': 'profile-cards', Accept: 'application/vnd.github+json' };

async function api(path) {
  const res = await fetch(`https://api.github.com${path}`, { headers });
  if (!res.ok) throw new Error(`GET ${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

const LEVELS = ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE'];

/** Parse github.com/users/<login>/contributions into weeks of { date, count, level }. */
async function calendar(query = '') {
  const res = await fetch(`https://github.com/users/${login}/contributions${query}`, { headers: { 'User-Agent': 'profile-cards' } });
  if (!res.ok) throw new Error(`contributions page: ${res.status}`);
  const html = await res.text();
  const counts = new Map();
  for (const m of html.matchAll(/<tool-tip\b[^>]*\bfor="([^"]+)"[^>]*>\s*([^<]*)</g)) {
    const n = /^(\d[\d,]*) contribution/.exec(m[2].trim());
    counts.set(m[1], n ? Number(n[1].replace(/,/g, '')) : 0);
  }
  const cols = new Map();
  for (const m of html.matchAll(/<td\b[^>]*>/g)) {
    const tag = m[0];
    const date = /data-date="([^"]+)"/.exec(tag)?.[1];
    const id = /\bid="(contribution-day-component-(\d+)-(\d+))"/.exec(tag);
    if (!date || !id) continue;
    const level = Number(/data-level="(\d)"/.exec(tag)?.[1] ?? 0);
    const col = Number(id[3]);
    if (!cols.has(col)) cols.set(col, []);
    cols.get(col).push({ date, count: counts.get(id[1]) ?? 0, level: LEVELS[level] });
  }
  return [...cols.entries()].sort((a, b) => a[0] - b[0]).map(([, days]) => days.sort((a, b) => a.date.localeCompare(b.date)));
}

const user = await api(`/users/${login}`);
const allRepos = await api(`/users/${login}/repos?type=owner&per_page=100`);
const repos = allRepos.filter((r) => !r.fork);

const languageMap = new Map();
for (const r of repos) {
  const langs = await api(`/repos/${r.full_name}/languages`);
  for (const [name, size] of Object.entries(langs)) {
    const cur = languageMap.get(name) ?? { name, color: config.languageColors[name] ?? null, size: 0 };
    cur.size += size;
    languageMap.set(name, cur);
  }
}

const search = async (kind, q) => (await api(`/search/${kind}?q=${encodeURIComponent(q)}&per_page=1`)).total_count;
const pullRequests = await search('issues', `author:${login} type:pr`);
const issues = await search('issues', `author:${login} type:issue`);
const commits = await search('commits', `author:${login}`);

const lastYear = await calendar();
const startYear = Number(user.created_at.slice(0, 4));
const thisYear = new Date().getUTCFullYear();
const years = [];
const days = new Map();
for (let y = startYear; y <= thisYear; y++) {
  const weeks = await calendar(`?from=${y}-01-01&to=${y}-12-31`);
  const list = weeks.flat().filter((d) => d.date.startsWith(String(y)));
  for (const d of list) days.set(d.date, d.count);
  years.push({ year: y, total: list.reduce((s, d) => s + d.count, 0), commits: null });
}

const projects = {};
for (const p of config.projects) {
  try {
    const r = await api(`/repos/${p.repo}`);
    projects[p.repo] = {
      description: r.description,
      stars: r.stargazers_count,
      forks: r.forks_count,
      language: r.language,
      languageColor: r.language ? (config.languageColors[r.language] ?? null) : null,
    };
  } catch (err) {
    console.warn(`fetch-public: could not read ${p.repo}: ${err.message}`);
  }
}

const data = {
  fetchedAt: new Date().toISOString(),
  source: 'public',
  user: { login: user.login, name: user.name, createdAt: user.created_at },
  stats: {
    commits,
    pullRequests,
    issues,
    stars: repos.reduce((s, r) => s + r.stargazers_count, 0),
    repos: repos.length,
    followers: user.followers,
  },
  languages: [...languageMap.values()].sort((a, b) => b.size - a.size),
  calendar: { total: lastYear.flat().reduce((s, d) => s + d.count, 0), weeks: lastYear },
  years,
  days: [...days.entries()].map(([date, count]) => ({ date, count })).sort((a, b) => a.date.localeCompare(b.date)),
  projects,
};

const out = join(here, 'data', 'github.json');
await mkdir(dirname(out), { recursive: true });
await writeFile(out, JSON.stringify(data, null, 2) + '\n');
console.log(
  `fetch-public: saved ${out}\n  ${commits} commits, ${pullRequests} PRs, ${issues} issues, ${data.stats.stars} stars, ${repos.length} repos, ${user.followers} followers\n  ${data.calendar.total} contributions in the last year, ${data.days.reduce((s, d) => s + d.count, 0)} all time; languages: ${data.languages.map((l) => l.name).join(', ')}`,
);
