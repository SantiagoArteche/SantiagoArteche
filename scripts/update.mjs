// Refreshes the numbers and images of the profile README.
//   node scripts/update.mjs           fetch from GitHub, then render
//   node scripts/update.mjs --render  only render, from data/stats.json
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { heroSvg, statsSvg, languagesSvg } from "./svg.mjs";

const USER = "SantiagoArteche";
const FIRST_YEAR = 2023; // year of the first pull request
const DATA = "data/stats.json";
const TOKEN = process.env.METRICS_TOKEN;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function search(kind, q, perPage = 1) {
  const url = `https://api.github.com/search/${kind}?per_page=${perPage}&q=${encodeURIComponent(q)}`;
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
const count = async (kind, q) => (await search(kind, q)).total_count;

const created = (range) => count("issues", `type:pr author:${USER} created:${range}`);
const reviewed = (range) =>
  count("issues", `type:pr reviewed-by:${USER} -author:${USER} created:${range}`);

async function collect() {
  const now = new Date();
  const months = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const month = d.toISOString().slice(0, 7);
    months.push({ month, created: await created(month), reviewed: await reviewed(month) });
  }
  const years = [];
  for (let y = now.getUTCFullYear(); y >= FIRST_YEAR; y--)
    years.push({ year: y, created: await created(y), reviewed: await reviewed(y) });

  const since = `>=${months[0].month}-01`;
  const merged = await count("issues", `type:pr author:${USER} is:merged created:${since}`);
  const commits = await count("commits", `author:${USER} author-date:${since}`);

  const repos = await search("repositories", `user:${USER} is:public`, 100);
  const byLanguage = {};
  for (const { language } of repos.items)
    if (language) byLanguage[language] = (byLanguage[language] ?? 0) + 1;
  const languages = Object.entries(byLanguage)
    .map(([name, n]) => ({ name, repos: n }))
    .sort((a, b) => b.repos - a.repos || a.name.localeCompare(b.name));

  return {
    updated: now.toISOString().slice(0, 10),
    merged,
    commits,
    publicRepos: repos.total_count,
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
    writeFileSync(`assets/crossword-${theme}.svg`, heroSvg(theme));
    writeFileSync(`assets/stats-${theme}.svg`, statsSvg(theme, s));
    writeFileSync(`assets/languages-${theme}.svg`, languagesSvg(theme, s));
  }

  const table = (locale, head) => {
    const f = (n) => n.toLocaleString(locale);
    const row = (label, r) => `| ${label} | ${f(r.created)} | ${f(r.reviewed)} |`;
    const sum = { created: total(s.years, "created"), reviewed: total(s.years, "reviewed") };
    return [
      `| ${head.year} | ${head.created} | ${head.reviewed} |`,
      "| :-- | --: | --: |",
      ...s.years.filter((y) => y.created + y.reviewed > 0).map((y) => row(y.year, y)),
      row(`**${head.total}**`, sum),
    ].join("\n");
  };
  const blocks = {
    en: `${table("en-US", { year: "Year", created: "PRs opened", reviewed: "PRs reviewed", total: "Total" })}\n\n<sub>Public and private repositories. Updated on ${s.updated}.</sub>`,
    es: `${table("es-AR", { year: "Año", created: "PRs creadas", reviewed: "PRs revisadas", total: "Total" })}\n\n<sub>Repositorios públicos y privados. Actualizado el ${s.updated.split("-").reverse().join("/")}.</sub>`,
  };
  let readme = readFileSync("README.md", "utf8");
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
