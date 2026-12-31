// The images of the README, as plain SVG. GitHub shows them in an <img>, so there are
// no scripts, links or web fonts in them.
const W = 840;
const FONT = `-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', Helvetica, Arial, sans-serif`;

const THEMES = {
  light: { bg: "#ffffff", text: "#1f2328", muted: "#59636e", line: "#d1d9e0", blue: "#257de0", orange: "#f47230", aqua: "#00b894", tint: 0.3, cross: 0.62 },
  dark: { bg: "#0d1117", text: "#f0f6fc", muted: "#9198a1", line: "#3d444d", blue: "#338ced", orange: "#e76624", aqua: "#00a888", tint: 0.42, cross: 0.68 },
};

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a, b, t) =>
  "#" + rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t).toString(16).padStart(2, "0")).join("");

const page = (height, title, style, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${height}" width="${W}" height="${height}" role="img" aria-label="${title}">
<title>${title}</title>
<style>text{font-family:${FONT}}${style}</style>
${body}
</svg>
`;

// ---------------------------------------------------------------- crossword

// [word, row, column, direction, ink], in the order in which they are printed.
const WORDS = [
  ["SANTIAGO", 0, 9, "down", "me"],
  ["SOFTWARE", 0, 0, "down", "role"],
  ["DEVELOPER", 0, 3, "down", "role"],
  ["TYPESCRIPT", 3, 0, "across", "stack"],
  ["NODE", 5, 2, "across", "stack"],
  ["AWS", 5, 9, "across", "stack"],
  ["DOCKER", 1, 5, "down", "stack"],
  ["LINUX", 2, 7, "down", "stack"],
  ["MYSQL", 0, 7, "across", "stack"],
  ["REACT", 8, 3, "across", "stack"],
];
const COLUMNS = 12;
const INKS = { me: "orange", role: "blue", stack: "aqua" };

export function heroSvg(theme) {
  const t = THEMES[theme];
  const CELL = 35;
  const X0 = W - COLUMNS * CELL - 4;
  const Y0 = 14;
  const cells = new Map();
  const starts = new Set();

  WORDS.forEach(([word, row, col, dir, kind], w) => {
    starts.add(`${row},${col}`);
    [...word].forEach((letter, i) => {
      const key = dir === "down" ? `${row + i},${col}` : `${row},${col + i}`;
      const cell = cells.get(key) ?? { letter, layers: [] };
      cell.layers.push({ ink: t[INKS[kind]], delay: 0.3 + w * 0.32 + i * 0.05 });
      cells.set(key, cell);
    });
  });

  const order = [...cells.keys()].sort((a, b) => {
    const [r1, c1] = a.split(",").map(Number);
    const [r2, c2] = b.split(",").map(Number);
    return r1 - r2 || c1 - c2;
  });

  let number = 0;
  const grid = order.map((key) => {
    const [r, c] = key.split(",").map(Number);
    const { letter, layers } = cells.get(key);
    const x = X0 + c * CELL;
    const y = Y0 + r * CELL;
    const box = `x="${x + 1.5}" y="${y + 1.5}" width="${CELL - 3}" height="${CELL - 3}" rx="5"`;
    const fills = layers.map(({ ink, delay }, i) => {
      // Where two words cross, their inks mix.
      const fill = i === 0 ? mix(t.bg, ink, t.tint) : mix(t.bg, mix(layers[0].ink, ink, 0.5), t.cross);
      return `<rect class="p" style="animation-delay:${delay.toFixed(2)}s" ${box} fill="${fill}"/>`;
    });
    const label = starts.has(key)
      ? `<text x="${x + 5}" y="${y + 11.5}" font-size="8.5" fill="${t.text}" opacity=".75">${++number}</text>`
      : "";
    return `<rect ${box} fill="none" stroke="${t.line}"/>${fills.join("")}<text class="p" style="animation-delay:${layers[0].delay.toFixed(2)}s" x="${x + CELL / 2}" y="${y + 24.5}" font-size="18" font-weight="700" text-anchor="middle" fill="${t.text}">${letter}</text>${label}`;
  });

  const legend = [["orange", "Me"], ["blue", "What I do"], ["aqua", "What I use"]]
    .map(([ink, text], i) => {
      const x = [2, 62, 164][i];
      return `<rect x="${x}" y="291" width="14" height="14" rx="3" fill="${t[ink]}"/><text x="${x + 21}" y="303" font-size="14" fill="${t.muted}">${text}</text>`;
    })
    .join("");

  const style = `.p{animation:print .35s ease-out both}@keyframes print{from{opacity:0}to{opacity:1}}@media (prefers-reduced-motion:reduce){.p{animation:none}}`;
  return page(343, "Santiago Arteche, software developer focused on backend and devops, as a crossword", style, `<text font-weight="700" fill="${t.text}" font-size="50"><tspan x="0" y="100">Santiago</tspan><tspan x="0" y="154">Arteche</tspan></text>
<text x="1" y="200" font-size="22" fill="${t.text}">Software developer</text>
<text x="1" y="227" font-size="17" fill="${t.text}">Focused on backend and devops</text>
<text x="1" y="253" font-size="16" fill="${t.muted}">Rosario, Argentina</text>
${legend}
${grid.join("\n")}`);
}

// ------------------------------------------------------------------- charts

const fmt = (n) => n.toLocaleString("en-US");
const sum = (rows, key) => rows.reduce((a, r) => a + r[key], 0);
const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");

// A bar with its data end rounded and its base square.
const column = (x, y, w, h, fill) => {
  if (h <= 0) return "";
  const r = Math.min(4, h, w / 2);
  return `<path d="M${x} ${y + h}V${y + r}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}V${y + h}z" fill="${fill}"/>`;
};
const bar = (x, y, w, h, fill) => {
  const r = Math.min(4, w, h / 2);
  return `<path d="M${x} ${y}h${w - r}q${r} 0 ${r} ${r}v${h - 2 * r}q0 ${r} ${-r} ${r}h${r - w}z" fill="${fill}"/>`;
};

// The period of the headline figures, the chart and the sentence in the README.
export const PERIOD = 6;

export function statsSvg(theme, s) {
  const t = THEMES[theme];
  const months = s.months.slice(-PERIOD);
  const opened = sum(months, "created");
  const reviewed = sum(months, "reviewed");
  const merged = sum(months, "merged");
  const figures = [
    [fmt(reviewed), "PRs reviewed"],
    [fmt(opened), "PRs opened"],
    [opened ? `${Math.round((merged / opened) * 100)}%` : "0%", "of my PRs merged"],
    [fmt(s.commits), "commits"],
  ]
    .map(([value, label], i) => `<text x="${i * 212}" y="76" font-size="40" font-weight="700" fill="${t.text}">${value}</text><text x="${i * 212 + 1}" y="101" font-size="16" fill="${t.muted}">${label}</text>`)
    .join("\n");

  const L = 36, TOP = 212, H = 170, BASE = TOP + H;
  const peak = Math.max(1, ...months.flatMap((m) => [m.created, m.reviewed]));
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find((n) => peak / n <= 4) ?? 2000;
  const max = Math.ceil(peak / step) * step;
  const y = (v) => BASE - (v / max) * H;

  let grid = "";
  for (let v = 0; v <= max; v += step)
    grid += `<line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="${t.line}" stroke-width="1"${v ? ' opacity=".55"' : ""}/><text x="${L - 8}" y="${y(v) + 4.5}" font-size="13" text-anchor="end" fill="${t.muted}">${v}</text>`;

  const slot = (W - L) / months.length;
  const BAR = 32;
  const top = {
    reviewed: Math.max(...months.map((m) => m.reviewed)),
    created: Math.max(...months.map((m) => m.created)),
  };
  const labelled = {
    reviewed: months.findIndex((m) => m.reviewed === top.reviewed),
    created: months.findIndex((m) => m.created === top.created),
  };
  const bars = months
    .map((m, i) => {
      const mid = L + slot * (i + 0.5);
      const [year, month] = m.month.split("-");
      const mark = (key, x, fill) =>
        column(x, y(m[key]), BAR, BASE - y(m[key]), fill) +
        (labelled[key] === i && top[key]
          ? `<text x="${x + BAR / 2}" y="${y(m[key]) - 6}" font-size="13" font-weight="600" text-anchor="middle" fill="${t.text}">${m[key]}</text>`
          : "");
      const showYear = i === 0 || month === "01";
      return `${mark("reviewed", mid - BAR - 1, t.blue)}${mark("created", mid + 1, t.orange)}<text x="${mid}" y="${BASE + 20}" font-size="13" text-anchor="middle" fill="${t.muted}">${MONTHS[month - 1]}</text>${showYear ? `<text x="${mid}" y="${BASE + 37}" font-size="13" text-anchor="middle" fill="${t.muted}">${year}</text>` : ""}`;
    })
    .join("\n");

  const legend = `<rect x="0" y="168" width="14" height="14" rx="3" fill="${t.blue}"/><text x="21" y="180" font-size="14" fill="${t.muted}">PRs reviewed</text><rect x="126" y="168" width="14" height="14" rx="3" fill="${t.orange}"/><text x="147" y="180" font-size="14" fill="${t.muted}">PRs opened</text>`;

  return page(424, `Last ${PERIOD} months: ${fmt(reviewed)} pull requests reviewed and ${fmt(opened)} opened`, "", `<text x="0" y="22" font-size="18" font-weight="600" fill="${t.text}">Last ${PERIOD} months</text>
<text x="0" y="148" font-size="18" font-weight="600" fill="${t.text}">Month by month</text>
${figures}
${legend}
${grid}
${bars}`);
}

export function languagesSvg(theme, s) {
  const t = THEMES[theme];
  const rows = s.languages.slice(0, 6);
  const max = Math.max(1, ...rows.map((r) => r.repos));
  const X = 104, ROW = 30, TOP = 44;
  const body = rows
    .map((r, i) => {
      const y = TOP + i * ROW;
      const w = (r.repos / max) * (W - X - 50);
      return `<text x="${X - 12}" y="${y + 15}" font-size="16" text-anchor="end" fill="${t.text}">${r.name}</text>${bar(X, y, w, 20, t.blue)}<text x="${X + w + 9}" y="${y + 15.5}" font-size="16" font-weight="600" fill="${t.text}">${r.repos}</text>`;
    })
    .join("\n");
  return page(TOP + rows.length * ROW, `Main language of my public repositories: ${rows.map((r) => `${r.name} ${r.repos}`).join(", ")}`, "", `<text x="0" y="22" font-size="18" font-weight="600" fill="${t.text}">Main language of my ${s.publicRepos} public repositories</text>
${body}`);
}
