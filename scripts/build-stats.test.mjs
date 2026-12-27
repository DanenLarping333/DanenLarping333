import test from "node:test";
import assert from "node:assert/strict";
import { renderStatsSvg, summarizeUserStats } from "./build-stats.mjs";

test("summarizes owned public repos and renders borderless ledger SVGs safely", () => {
  const sampleUser = {
    repositories: {
      totalCount: 2,
      nodes: [
        {
          stargazerCount: 1,
          languages: { edges: [] },
        },
        {
          stargazerCount: 0,
          languages: {
            edges: [
              { size: 8000, node: { name: "JavaScript" } },
              { size: 2000, node: { name: "Shell <test>" } },
            ],
          },
        },
      ],
    },
    contributionsCollection: {
      contributionCalendar: { totalContributions: 42 },
    },
  };

  const stats = summarizeUserStats(sampleUser, "2026-12-27");
  assert.equal(stats.publicRepos, 2);
  assert.equal(stats.totalStars, 1);
  assert.equal(stats.contributions, 42);
  assert.equal(stats.topLanguages[0].name, "JavaScript");
  assert.equal(stats.topLanguages[0].pct, 80);

  for (const theme of ["dark", "light"]) {
    const svg = renderStatsSvg(stats, theme);
    assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    assert.ok(!svg.includes("<rect"), "ledger layout should not draw card boxes");
    assert.ok(svg.includes("Shell &lt;test&gt; 20%"), "must XML-escape language names");
    assert.ok(svg.includes("Updated 2026-12-27 UTC"));
    assert.ok(!svg.includes("\u2014"), "no em dashes");
  }
});

test("handles zero language bytes with an honest empty state", () => {
  const stats = summarizeUserStats(
    {
      repositories: { totalCount: 1, nodes: [] },
      contributionsCollection: { contributionCalendar: { totalContributions: 0 } },
    },
    "2026-12-27"
  );
  const svg = renderStatsSvg(stats, "dark");
  assert.ok(svg.includes("None yet"));
  assert.ok(svg.includes("No public language data yet"));
});
