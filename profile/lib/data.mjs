// Loads fetched GitHub data, or builds clearly-labelled sample data when there is none.
import { readFile } from 'node:fs/promises';
import { rng } from './svg.mjs';

const LEVEL = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };
const DAY = 86400000;
const iso = (d) => d.toISOString().slice(0, 10);

function sampleData(config, today) {
  const rand = rng(config.username + ':sample');
  // 53 weeks ending this week, Sunday-first like GitHub.
  const end = new Date(today);
  const start = new Date(end.getTime() - (52 * 7 + end.getUTCDay()) * DAY);
  const weeks = [];
  let week = [];
  for (let t = start.getTime(); t <= end.getTime(); t += DAY) {
    const d = new Date(t);
    const busy = rand();
    const count = busy < 0.35 ? 0 : Math.floor(rand() * rand() * 14) + 1;
    week.push({ date: iso(d), count });
    if (week.length === 7) {
      weeks.push(week);
      week = [];
    }
  }
  if (week.length) weeks.push(week);
  const days = weeks.flat();
  const max = Math.max(...days.map((d) => d.count));
  for (const d of days) d.level = d.count === 0 ? 0 : Math.min(4, Math.ceil((d.count / max) * 4));
  const langs = {};
  config.projects.forEach((p, i) => (langs[p.language] = (langs[p.language] ?? 0) + (4 - i) * 1000));
  return {
    sample: true,
    stats: { commits: 640, pullRequests: 38, issues: 12, stars: 9, repos: 16, followers: 7 },
    languages: Object.entries(langs)
      .map(([name, size]) => ({ name, size, color: config.languageColors[name] ?? null }))
      .concat([{ name: 'CSS', size: 900, color: null }, { name: 'HTML', size: 500, color: null }])
      .sort((a, b) => b.size - a.size),
    calendar: { weeks, total: days.reduce((s, d) => s + d.count, 0) },
    days,
    projects: {},
    firstYear: Number(days[0].date.slice(0, 4)),
  };
}

export async function loadData(config, file) {
  const today = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z');
  let raw = null;
  try {
    raw = JSON.parse(await readFile(file, 'utf8'));
  } catch {
    raw = null;
  }
  const data = raw
    ? {
        sample: false,
        fetchedAt: raw.fetchedAt,
        stats: raw.stats,
        languages: raw.languages,
        calendar: {
          total: raw.calendar.total,
          weeks: raw.calendar.weeks.map((w) => w.map((d) => ({ date: d.date, count: d.count, level: LEVEL[d.level] ?? 0 }))),
        },
        days: raw.days,
        projects: raw.projects ?? {},
        firstYear: raw.years?.length ? Math.min(...raw.years.map((y) => y.year)) : null,
      }
    : sampleData(config, today);

  data.today = raw ? raw.fetchedAt.slice(0, 10) : iso(today);
  data.streaks = streaks(data.days, data.today);
  data.totalContributions = data.days.reduce((s, d) => s + d.count, 0);
  return data;
}

/** Current and longest streaks (GitHub style: today may still be empty). */
export function streaks(days, todayIso) {
  const list = days.filter((d) => d.date <= todayIso).sort((a, b) => a.date.localeCompare(b.date));
  let longest = { length: 0, start: null, end: null };
  let run = 0;
  let runStart = null;
  let prev = null;
  for (const d of list) {
    const contiguous = prev && Date.parse(d.date) - Date.parse(prev) === DAY;
    if (d.count > 0) {
      if (run > 0 && contiguous) run++;
      else {
        run = 1;
        runStart = d.date;
      }
      if (run > longest.length) longest = { length: run, start: runStart, end: d.date };
    } else run = 0;
    prev = d.date;
  }
  // current: walk back from today (or yesterday if today has nothing yet)
  const byDate = new Map(list.map((d) => [d.date, d.count]));
  let cursor = Date.parse(todayIso);
  if (!(byDate.get(todayIso) > 0)) cursor -= DAY;
  let current = { length: 0, start: null, end: null };
  while (byDate.get(iso(new Date(cursor))) > 0) {
    current.length++;
    current.start = iso(new Date(cursor));
    current.end ??= iso(new Date(cursor));
    cursor -= DAY;
  }
  return { current, longest };
}
