// Reads public GitHub data for the profile cards into profile/data/github.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(fs.readFileSync(path.join(DIR, 'config.json'), 'utf8'));
const token = process.env.GITHUB_TOKEN;

if (!token) {
  console.log('No GITHUB_TOKEN set: skipping the fetch. The cards will use sample data.');
  process.exit(0);
}

// With a token, any failure must exit non-zero so the workflow never overwrites real cards with sample ones.
async function gql(query, variables) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'profile-cards' },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`GitHub API ${res.status}: ${await res.text()}`);
  const json = await res.json();
  if (json.errors) throw new Error(`GitHub API errors: ${JSON.stringify(json.errors)}`);
  return json.data;
}

const LEVELS = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };

// shortcut: reads the first 100 public repos only, add pagination past 100 repos.
const { user } = await gql(`query($login: String!) {
  user(login: $login) {
    createdAt
    followers { totalCount }
    pullRequests { totalCount }
    issues { totalCount }
    repositories(ownerAffiliations: OWNER, privacy: PUBLIC, first: 100) {
      totalCount
      nodes {
        isFork
        stargazerCount
        languages(first: 20, orderBy: { field: SIZE, direction: DESC }) { edges { size node { name color } } }
      }
    }
    contributionsCollection {
      contributionCalendar { weeks { contributionDays { date contributionCount contributionLevel } } }
    }
  }
}`, { login: config.username });

if (!user) throw new Error(`GitHub user ${config.username} not found`);

// Commits and streak days for every year since the account was made (the API allows one year per query).
const now = new Date();
let commits = 0;
const days = new Map();
for (let y = new Date(user.createdAt).getUTCFullYear(); y <= now.getUTCFullYear(); y++) {
  const to = y === now.getUTCFullYear() ? now.toISOString() : `${y}-12-31T23:59:59Z`;
  const data = await gql(`query($login: String!, $from: DateTime!, $to: DateTime!) {
    user(login: $login) {
      contributionsCollection(from: $from, to: $to) {
        totalCommitContributions
        contributionCalendar { weeks { contributionDays { date contributionCount } } }
      }
    }
  }`, { login: config.username, from: `${y}-01-01T00:00:00Z`, to });
  const c = data.user.contributionsCollection;
  commits += c.totalCommitContributions;
  for (const w of c.contributionCalendar.weeks) for (const d of w.contributionDays) days.set(d.date, d.contributionCount);
}

const repos = user.repositories.nodes;
const languages = new Map();
for (const repo of repos.filter((r) => !r.isFork)) {
  for (const { size, node } of repo.languages.edges) {
    const l = languages.get(node.name) ?? { name: node.name, color: node.color, size: 0 };
    l.size += size;
    languages.set(node.name, l);
  }
}

const out = {
  fetchedAt: now.toISOString(),
  commits,
  prs: user.pullRequests.totalCount,
  issues: user.issues.totalCount,
  stars: repos.filter((r) => !r.isFork).reduce((n, r) => n + r.stargazerCount, 0),
  repos: user.repositories.totalCount,
  followers: user.followers.totalCount,
  languages: [...languages.values()].sort((a, b) => b.size - a.size),
  calendar: user.contributionsCollection.contributionCalendar.weeks.flatMap((w) =>
    w.contributionDays.map((d) => ({ date: d.date, count: d.contributionCount, level: LEVELS[d.contributionLevel] ?? 0 }))),
  days: [...days.entries()].sort(([a], [b]) => a.localeCompare(b)),
};

fs.mkdirSync(path.join(DIR, 'data'), { recursive: true });
fs.writeFileSync(path.join(DIR, 'data', 'github.json'), JSON.stringify(out, null, 2));
console.log(`Saved profile/data/github.json: ${out.commits} commits, ${out.repos} repos, ${out.calendar.length} calendar days.`);
