#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const LOGIN = process.env.GITHUB_USERNAME || "DanenLarping333";
const OUT_DIR = process.env.STATS_OUT_DIR || "dist";

const THEMES = {
  dark: {
    bg: "#11161d",
    border: "#30363d",
    divider: "#21262d",
    fg: "#f0f6fc",
    muted: "#9aa4b2",
    track: "#21262d",
    segments: ["#e6edf3", "#8b949e", "#6e7681", "#484f58"],
  },
  light: {
    bg: "#f6f8fa",
    border: "#d0d7de",
    divider: "#d8dee4",
    fg: "#1f2328",
    muted: "#57606a",
    track: "#d8dee4",
    segments: ["#1f2328", "#424a53", "#6e7781", "#8c959f"],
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
    .slice(0, 4)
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

  const barX = 456;
  const barY = 58;
  const barW = 356;
  const barH = 10;
  const gap = 2;

  const langs = stats.topLanguages;
  const pctSum = langs.reduce((sum, l) => sum + l.pct, 0);

  let barMarkup = `<rect x="${barX}" y="${barY}" width="${barW}" height="${barH}" rx="3" fill="${t.track}" />`;
  let langListMarkup = `<text x="${barX}" y="96" fill="${t.muted}" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="12">No public language data yet.</text>`;

  if (langs.length > 0 && pctSum > 0) {
    const usableW = Math.max(0, barW - gap * (langs.length - 1));
    let cursorX = barX;
    const segments = langs.map((lang, idx) => {
      const isLast = idx === langs.length - 1;
      const remaining = Math.max(0, barX + barW - cursorX);
      const rawWidth = isLast
        ? remaining
        : Math.max(4, Math.round((lang.pct / pctSum) * usableW));
      const width = Math.min(rawWidth, remaining);
      const fill = t.segments[idx % t.segments.length];
      const seg = `<rect x="${cursorX}" y="${barY}" width="${width}" height="${barH}" rx="2" fill="${fill}" />`;
      cursorX += width + gap;
      return seg;
    });
    barMarkup = segments.join("\n  ");

    langListMarkup = langs
      .map((lang, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const x = barX + col * 184;
        const y = 96 + row * 26;
        const fill = t.segments[idx % t.segments.length];
        return [
          `<rect x="${x}" y="${y - 9}" width="8" height="8" rx="1.5" fill="${fill}" />`,
          `<text x="${x + 15}" y="${y}" fill="${t.fg}" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="12">${escapeXml(lang.name)}</text>`,
          `<text x="${x + 168}" y="${y}" text-anchor="end" fill="${t.muted}" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="12">${lang.pct.toFixed(1)}%</text>`,
        ].join("\n  ");
      })
      .join("\n  ");
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="840" height="168" viewBox="0 0 840 168" role="img" aria-labelledby="title desc">
  <title id="title">GitHub Stats for ${escapeXml(stats.login)}</title>
  <desc id="desc">Public repositories: ${stats.publicRepos}. Total stars: ${stats.totalStars}. Contributions in last 12 months: ${stats.contributions}.</desc>

  <rect x="0.5" y="0.5" width="411" height="167" rx="8" fill="${t.bg}" stroke="${t.border}" />
  <text x="24" y="34" fill="${t.fg}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="13" font-weight="600">GitHub activity (public)</text>
  <line x1="24" y1="46" x2="388" y2="46" stroke="${t.divider}" stroke-width="1" />

  <text x="24" y="74" fill="${t.muted}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="13">Public repositories</text>
  <text x="388" y="74" text-anchor="end" fill="${t.fg}" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="14" font-weight="600">${stats.publicRepos}</text>

  <text x="24" y="102" fill="${t.muted}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="13">Total stars</text>
  <text x="388" y="102" text-anchor="end" fill="${t.fg}" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="14" font-weight="600">${stats.totalStars}</text>

  <text x="24" y="130" fill="${t.muted}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="13">Contributions (last 12m)</text>
  <text x="388" y="130" text-anchor="end" fill="${t.fg}" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="14" font-weight="600">${stats.contributions}</text>

  <text x="24" y="154" fill="${t.muted}" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="12">Updated ${escapeXml(stats.updatedDate)} UTC</text>

  <rect x="428.5" y="0.5" width="411" height="167" rx="8" fill="${t.bg}" stroke="${t.border}" />
  <text x="456" y="34" fill="${t.fg}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="13" font-weight="600">Languages (owned public repos)</text>
  <line x1="456" y1="46" x2="812" y2="46" stroke="${t.divider}" stroke-width="1" />

  ${barMarkup}
  ${langListMarkup}

  <text x="456" y="154" fill="${t.muted}" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="12">Source: GitHub GraphQL API</text>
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
