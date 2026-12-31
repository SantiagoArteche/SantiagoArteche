// Refreshes the numbers and images of the profile README.
//   node scripts/update.mjs           fetch from GitHub, then render
//   node scripts/update.mjs --render  only render, from data/stats.json
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { PERIOD, heroSvg, statsSvg, languagesSvg } from "./svg.mjs";

const USER = "SantiagoArteche";
const FIRST_YEAR = 2023; // year of the first pull request
const WINDOW = 24; // months kept in data/stats.json
const DATA = "data/stats.json";
const ARCHIVE = "data/archive.json"; // monthly totals from before the move to GitHub
const TOKEN = process.env.METRICS_TOKEN;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function search(kind, q, perPage = 1, page = 1) {
  const url = `https://api.github.com/search/${kind}?per_page=${perPage}&page=${page}&q=${encodeURIComponent(q)}`;
  for (let attempt = 1; ; attempt++) {
    await sleep(2100); // the search API allows 30 requests a minute
    const res = await fetch(url, {
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${TOKEN}`,
      },
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok && !body.incomplete_results) return body;
    if (attempt === 4) throw new Error(`GitHub search failed: HTTP ${res.status}`);
    await sleep(attempt * 15000);
  }
}

const day = (d) => d.toISOString().slice(0, 10);

// Every pull request that matches, one by one. A search returns 1000 results at most,
// so a period with more than that is split in two.
async function pullRequests(q, from, to) {
  const query = `type:pr ${q} created:${day(from)}..${day(to)}`;
  const first = await search("issues", query, 100);
  if (first.total_count > 1000) {
    const middle = new Date((from.getTime() + to.getTime()) / 2);
    const next = new Date(Date.parse(day(middle)) + 86400000);
    return [...(await pullRequests(q, from, middle)), ...(await pullRequests(q, next, to))];
  }
  const items = [...first.items];
  for (let page = 2; items.length < first.total_count; page++) {
    const { items: more } = await search("issues", query, 100, page);
    if (!more.length) throw new Error(`Got ${items.length} of ${first.total_count} results`);
    items.push(...more);
  }
  return items;
}

async function collect() {
  const now = new Date();
  const start = new Date(Date.UTC(FIRST_YEAR, 0, 1));
  const history = new Map();
  for (let d = start; d <= now; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)))
    history.set(day(d).slice(0, 7), { created: 0, merged: 0, reviewed: 0 });

  for (const pr of await pullRequests(`author:${USER}`, start, now)) {
    const month = history.get(pr.created_at.slice(0, 7));
    month.created++;
    if (pr.pull_request.merged_at) month.merged++;
  }
  for (const pr of await pullRequests(`reviewed-by:${USER} -author:${USER}`, start, now))
    history.get(pr.created_at.slice(0, 7)).reviewed++;
  for (const { month, ...totals } of JSON.parse(readFileSync(ARCHIVE, "utf8")).months)
    for (const key in totals) history.get(month)[key] += totals[key];

  const all = [...history].map(([month, totals]) => ({ month, ...totals }));
  const months = all.slice(-WINDOW);
  const years = [];
  for (let year = now.getUTCFullYear(); year >= FIRST_YEAR; year--) {
    const rows = all.filter((m) => m.month.startsWith(`${year}-`));
    years.push({ year, created: total(rows, "created"), reviewed: total(rows, "reviewed") });
  }
  const { total_count: commits } = await search(
    "commits",
    `author:${USER} author-date:>=${months.at(-PERIOD).month}-01`,
  );

  const repos = await search("repositories", `user:${USER} is:public`, 100);
  const byLanguage = {};
  const projects = repos.items.filter((r) => r.name !== USER); // not this repository
  for (const { language } of projects)
    if (language) byLanguage[language] = (byLanguage[language] ?? 0) + 1;
  const languages = Object.entries(byLanguage)
    .map(([name, n]) => ({ name, repos: n }))
    .sort((a, b) => b.repos - a.repos || a.name.localeCompare(b.name));

  return {
    updated: day(now),
    commits,
    publicRepos: projects.length,
    months,
    years,
    languages,
  };
}

const total = (rows, key) => rows.reduce((sum, r) => sum + r[key], 0);

// A token that expired or lost access to private repositories does not fail: it just
// sees less. Stop there instead of publishing numbers that are too low.
function assertNotShrunk(before, after) {
  for (const key of ["created", "reviewed"]) {
    const was = total(before.years, key);
    const is = total(after.years, key);
    if (is < was * 0.95)
      throw new Error(`PRs ${key} fell from ${was} to ${is}. Check what METRICS_TOKEN can access.`);
  }
}

function render(s) {
  mkdirSync("assets", { recursive: true });
  for (const theme of ["light", "dark"]) {
    writeFileSync(`assets/intro-${theme}.svg`, heroSvg(theme));
    writeFileSync(`assets/reviews-${theme}.svg`, statsSvg(theme, s));
    writeFileSync(`assets/languages-${theme}.svg`, languagesSvg(theme, s));
  }

  const table = (locale, head) => {
    const f = (n) => n.toLocaleString(locale);
    const row = (label, r) => `| ${label} | ${f(r.reviewed)} | ${f(r.created)} |`;
    const sum = { created: total(s.years, "created"), reviewed: total(s.years, "reviewed") };
    return [
      `| ${head.year} | ${head.reviewed} | ${head.created} |`,
      "| :-- | --: | --: |",
      ...s.years.filter((y) => y.created + y.reviewed > 0).map((y) => row(y.year, y)),
      row(`**${head.total}**`, sum),
    ].join("\n");
  };
  const blocks = {
    en: `${table("en-US", { year: "Year", created: "PRs opened", reviewed: "PRs reviewed", total: "Total" })}\n\n<sub>Public and private repositories, on GitHub and GitLab. Updated on ${s.updated}.</sub>`,
    es: `${table("es-AR", { year: "Año", created: "PRs creadas", reviewed: "PRs revisadas", total: "Total" })}\n\n<sub>Repositorios públicos y privados, en GitHub y GitLab. Actualizado el ${s.updated.split("-").reverse().join("/")}.</sub>`,
  };
  let readme = readFileSync("README.md", "utf8");
  const reviews = total(s.months.slice(-PERIOD), "reviewed");
  for (const [lang, locale] of [["en", "en-US"], ["es", "es-AR"]]) {
    const pattern = new RegExp(`(<!-- reviews:${lang} -->).*?(<!-- /reviews:${lang} -->)`);
    if (!pattern.test(readme)) throw new Error(`README.md has no reviews:${lang} mark`);
    readme = readme.replace(pattern, (_, open, close) => open + reviews.toLocaleString(locale) + close);
  }
  for (const [lang, text] of Object.entries(blocks)) {
    const pattern = new RegExp(`(<!-- stats:${lang} -->)[\\s\\S]*?(<!-- /stats:${lang} -->)`);
    if (!pattern.test(readme)) throw new Error(`README.md has no stats:${lang} block`);
    readme = readme.replace(pattern, (_, open, close) => `${open}\n\n${text}\n\n${close}`);
  }
  writeFileSync("README.md", readme);
}

const stored = existsSync(DATA) ? JSON.parse(readFileSync(DATA, "utf8")) : null;
if (process.argv.includes("--render")) {
  render(stored);
} else if (!TOKEN) {
  console.log("::notice::METRICS_TOKEN is not set, so the numbers stay as they are.");
} else {
  const fresh = await collect();
  if (stored) assertNotShrunk(stored, fresh);
  render(fresh);
  mkdirSync("data", { recursive: true });
  writeFileSync(DATA, JSON.stringify(fresh, null, 2) + "\n");
}
