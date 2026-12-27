#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const LOGIN = process.env.GITHUB_USERNAME || "DanenLarping333";
const OUT_DIR = process.env.STATS_OUT_DIR || "dist";

const THEMES = {
  dark: {
    rule: "#30363d",
    fg: "#f0f6fc",
    muted: "#9aa4b2",
  },
  light: {
    rule: "#d0d7de",
    fg: "#1f2328",
    muted: "#57606a",
  },
};

const QUERY = `
query($login: String!) {
  user(login: $login) {
    repositories(first: 100, ownerAffiliations: OWNER, privacy: PUBLIC, isFork: false) {
      totalCount
      nodes {
        stargazerCount
        languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
          edges {
            size
            node {
              name
            }
          }
        }
      }
    }
    contributionsCollection {
      contributionCalendar {
        totalContributions
      }
    }
  }
}
`;

export function escapeXml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function summarizeUserStats(user, updatedDate) {
  const repos = user?.repositories?.nodes || [];
  const publicRepos = user?.repositories?.totalCount ?? repos.length;
  const totalStars = repos.reduce((sum, r) => sum + (r.stargazerCount || 0), 0);
  const contributions =
    user?.contributionsCollection?.contributionCalendar?.totalContributions ?? 0;

  const langBytes = new Map();
  for (const repo of repos) {
    for (const edge of repo.languages?.edges || []) {
      const name = edge?.node?.name;
      const size = edge?.size || 0;
      if (!name || size <= 0) continue;
      langBytes.set(name, (langBytes.get(name) || 0) + size);
    }
  }

  const totalBytes = Array.from(langBytes.values()).reduce((a, b) => a + b, 0);
  const topLanguages = Array.from(langBytes.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([name, bytes]) => ({
      name,
      bytes,
      pct: totalBytes > 0 ? Math.round((bytes / totalBytes) * 1000) / 10 : 0,
    }));

  return {
    login: LOGIN,
    publicRepos,
    totalStars,
    contributions,
    topLanguages,
    updatedDate,
  };
}

export function renderStatsSvg(stats, themeName) {
  const t = THEMES[themeName];
  if (!t) {
    throw new Error(`Unsupported theme: ${themeName}`);
  }

  const primaryLang = stats.topLanguages[0];
  const primaryTitle = primaryLang ? escapeXml(primaryLang.name) : "None yet";
  const primarySub =
    stats.topLanguages.length > 1
      ? stats.topLanguages
          .map((l) => `${escapeXml(l.name)} ${Math.round(l.pct)}%`)
          .join(" / ")
      : primaryLang
        ? `${primaryLang.pct.toFixed(1)}% of public code`
        : "No public language data yet";

  return `<svg xmlns="http://www.w3.org/2000/svg" width="840" height="88" viewBox="0 0 840 88" role="img" aria-labelledby="title desc">
  <title id="title">GitHub Activity Ledger for ${escapeXml(stats.login)}</title>
  <desc id="desc">Public repos: ${stats.publicRepos}. Stars: ${stats.totalStars}. Contributions in last 12 months: ${stats.contributions}. Primary language: ${primaryTitle}.</desc>

  <line x1="0" y1="0.5" x2="840" y2="0.5" stroke="${t.rule}" stroke-width="1" />

  <text x="0" y="34" fill="${t.fg}" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="22" font-weight="600">${stats.publicRepos}</text>
  <text x="0" y="54" fill="${t.muted}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="12">Public repositories</text>

  <line x1="186" y1="14" x2="186" y2="56" stroke="${t.rule}" stroke-width="1" />
  <text x="210" y="34" fill="${t.fg}" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="22" font-weight="600">${stats.totalStars}</text>
  <text x="210" y="54" fill="${t.muted}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="12">Total stars</text>

  <line x1="354" y1="14" x2="354" y2="56" stroke="${t.rule}" stroke-width="1" />
  <text x="378" y="34" fill="${t.fg}" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="22" font-weight="600">${stats.contributions}</text>
  <text x="378" y="54" fill="${t.muted}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="12">Contributions (12m)</text>

  <line x1="564" y1="14" x2="564" y2="56" stroke="${t.rule}" stroke-width="1" />
  <text x="588" y="34" fill="${t.fg}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="20" font-weight="600">${primaryTitle}</text>
  <text x="588" y="54" fill="${t.muted}" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="12">${primarySub}</text>

  <line x1="0" y1="68.5" x2="840" y2="68.5" stroke="${t.rule}" stroke-width="1" />
  <text x="0" y="84" fill="${t.muted}" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="12">Updated ${escapeXml(stats.updatedDate)} UTC</text>
  <text x="840" y="84" text-anchor="end" fill="${t.muted}" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="12">Owned public repos / GitHub GraphQL API</text>
</svg>
`;
}

async function fetchUserData(token, login) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": "DanenLarping333-profile-stats",
    },
    body: JSON.stringify({ query: QUERY, variables: { login } }),
  });

  if (!res.ok) {
    throw new Error(`GitHub GraphQL HTTP ${res.status}`);
  }
  const payload = await res.json();
  if (payload.errors && payload.errors.length > 0) {
    throw new Error(`GitHub GraphQL error: ${payload.errors[0].message}`);
  }
  if (!payload.data?.user) {
    throw new Error(`GitHub user not found: ${login}`);
  }
  return payload.data.user;
}

async function main() {
  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    throw new Error("GITHUB_TOKEN is required");
  }

  const user = await fetchUserData(token, LOGIN);
  const updatedDate = new Date().toISOString().slice(0, 10);
  const stats = summarizeUserStats(user, updatedDate);

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, "stats-dark.svg"), renderStatsSvg(stats, "dark"));
  fs.writeFileSync(path.join(OUT_DIR, "stats-light.svg"), renderStatsSvg(stats, "light"));
  console.log(
    `Generated stats SVGs for ${stats.login} (${stats.publicRepos} repos, ${stats.totalStars} stars, ${stats.contributions} contributions)`
  );
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]).toLowerCase() ===
    path.resolve(fileURLToPath(import.meta.url)).toLowerCase();

if (isDirectRun) {
  main().catch((err) => {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  });
}
