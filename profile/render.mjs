// Draws every profile card in light and dark into profile/cards/ and writes README.md.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import * as simpleIcons from 'simple-icons';
import subsetFont from 'subset-font';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(DIR, '..');
const OUT = path.join(DIR, 'cards');
const config = JSON.parse(fs.readFileSync(path.join(DIR, 'config.json'), 'utf8'));
const DATA_FILE = path.join(DIR, 'data', 'github.json');
const real = fs.existsSync(DATA_FILE);
const data = real ? JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')) : sampleData();

const THEMES = {
  light: { bg: '#FBF3EC', border: '#EAD3CC', text: '#1E0B0C', sub: '#7A5E5A', sq: ['#F1E2DD', '#F7C6BF', '#F08A80', '#E1141A', '#9A0B10'] },
  dark: { bg: '#140A0B', border: '#2E1A1C', text: '#FBF3EC', sub: '#A98F8B', sq: ['#24100F', '#5A0D12', '#9A1218', '#E1141A', '#FF5A5E'] },
};
const FULL = 1280;
const HALF = 630;
const PERIOD = 12; // seconds per build, hold, clear loop

// ---------- helpers ----------
const f = (n) => +n.toFixed(2);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const sq = (x, y, s, fill, cls = '') => `<rect x="${f(x)}" y="${f(y)}" width="${f(s)}" height="${f(s)}" rx="${f(s * 0.22)}" fill="${fill}"${cls ? ` class="${cls}"` : ''}/>`;
const text = (x, y, size, fill, content, { weight = 400, anchor = 'start', cls = '' } = {}) =>
  `<text x="${f(x)}" y="${f(y)}" font-size="${size}" fill="${fill}"${weight !== 400 ? ` font-weight="${weight}"` : ''}${anchor !== 'start' ? ` text-anchor="${anchor}"` : ''}${cls ? ` class="${cls}"` : ''}>${content}</text>`;

function rng(seedText) {
  let a = parseInt(crypto.createHash('sha1').update(seedText).digest('hex').slice(0, 8), 16);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function wrap(s, max) {
  const lines = [''];
  for (const word of s.split(' ')) {
    const cur = lines[lines.length - 1];
    if (cur && cur.length + 1 + word.length > max) lines.push(word);
    else lines[lines.length - 1] = cur ? `${cur} ${word}` : word;
  }
  return lines;
}

const fmtDate = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const fmtNum = (n) => n.toLocaleString('en-GB');

// Seven shades from empty to full, interpolated along the five-square ramp.
function shades(th) {
  const rgb = th.sq.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
  return Array.from({ length: 7 }, (_, i) => {
    const t = (i / 6) * 4;
    const k = Math.min(3, Math.floor(t));
    const u = t - k;
    return '#' + rgb[k].map((c, j) => Math.round(c + (rgb[k + 1][j] - c) * u).toString(16).padStart(2, '0')).join('').toUpperCase();
  });
}

// ---------- icons ----------
const LINE_ICONS = {
  plug: 'M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0zM12 18v4',
  code: 'M8 6l-6 6 6 6M16 6l6 6-6 6M14 3l-4 18',
  globe: 'M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20zM2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20',
  box: 'M4 4h16v16H4z',
};
const SI_BY_SLUG = new Map(Object.values(simpleIcons).filter((i) => i && i.slug).map((i) => [i.slug, i]));

function icon(name, x, y, size, color) {
  const scale = size / 24;
  if (name.startsWith('line:') || !SI_BY_SLUG.has(name)) {
    const d = LINE_ICONS[name.replace('line:', '')] ?? LINE_ICONS.box;
    return `<path transform="translate(${f(x)} ${f(y)}) scale(${f(scale)})" d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  return `<path transform="translate(${f(x)} ${f(y)}) scale(${f(scale)})" d="${SI_BY_SLUG.get(name).path}" fill="${color}"/>`;
}

// ---------- 5x7 pixel font (lowercase, digits, a few marks) ----------
const PIXEL_FONT = {
  a: '.....,.....,.###.,....#,.####,#...#,.####', b: '#....,#....,#.##.,##..#,#...#,#...#,####.',
  c: '.....,.....,.###.,#....,#....,#...#,.###.', d: '....#,....#,.##.#,#..##,#...#,#...#,.####',
  e: '.....,.....,.###.,#...#,#####,#....,.###.', f: '..##.,.#..#,.#...,###..,.#...,.#...,.#...',
  g: '.....,.####,#...#,#...#,.####,....#,.###.', h: '#....,#....,#.##.,##..#,#...#,#...#,#...#',
  i: '..#..,.....,.##..,..#..,..#..,..#..,.###.', j: '...#.,.....,..##.,...#.,...#.,#..#.,.##..',
  k: '#....,#....,#..#.,#.#..,##...,#.#..,#..#.', l: '.##..,..#..,..#..,..#..,..#..,..#..,.###.',
  m: '.....,.....,##.#.,#.#.#,#.#.#,#...#,#...#', n: '.....,.....,#.##.,##..#,#...#,#...#,#...#',
  o: '.....,.....,.###.,#...#,#...#,#...#,.###.', p: '.....,.....,####.,#...#,####.,#....,#....',
  q: '.....,.....,.##.#,#..##,.####,....#,....#', r: '.....,.....,#.##.,##..#,#....,#....,#....',
  s: '.....,.....,.###.,#....,.###.,....#,####.', t: '.#...,.#...,###..,.#...,.#...,.#..#,..##.',
  u: '.....,.....,#...#,#...#,#...#,#..##,.##.#', v: '.....,.....,#...#,#...#,#...#,.#.#.,..#..',
  w: '.....,.....,#...#,#...#,#.#.#,#.#.#,.#.#.', x: '.....,.....,#...#,.#.#.,..#..,.#.#.,#...#',
  y: '.....,.....,#...#,#...#,.####,....#,.###.', z: '.....,.....,#####,...#.,..#..,.#...,#####',
  0: '.###.,#...#,#..##,#.#.#,##..#,#...#,.###.', 1: '..#..,.##..,..#..,..#..,..#..,..#..,.###.',
  2: '.###.,#...#,....#,...#.,..#..,.#...,#####', 3: '#####,...#.,..#..,...#.,....#,#...#,.###.',
  4: '...#.,..##.,.#.#.,#..#.,#####,...#.,...#.', 5: '#####,#....,####.,....#,....#,#...#,.###.',
  6: '..##.,.#...,#....,####.,#...#,#...#,.###.', 7: '#####,....#,...#.,..#..,.#...,.#...,.#...',
  8: '.###.,#...#,#...#,.###.,#...#,#...#,.###.', 9: '.###.,#...#,#...#,.####,....#,...#.,.##..',
  ' ': '.....,.....,.....,.....,.....,.....,.....', '-': '.....,.....,.....,#####,.....,.....,.....',
  '.': '.....,.....,.....,.....,.....,.##..,.##..', _: '.....,.....,.....,.....,.....,.....,#####',
};

function pixelCells(word) {
  const cells = [];
  [...word.toLowerCase()].forEach((ch, i) => {
    const glyph = PIXEL_FONT[ch];
    if (!glyph) throw new Error(`config.name: the pixel font has no glyph for "${ch}". Use a-z, 0-9, space, - . _`);
    glyph.split(',').forEach((row, r) => [...row].forEach((px, c) => px === '#' && cells.push([i * 6 + c, r])));
  });
  return cells;
}

// ---------- card shell: fonts, animation CSS, frame ----------
const FONT_FILES = {
  400: path.join(ROOT, 'node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2'),
  700: path.join(ROOT, 'node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2'),
};
const fontCache = new Map();
async function fontFace(chars) {
  const key = [...new Set(chars)].sort().join('');
  if (!fontCache.has(key)) {
    let css = '';
    for (const [weight, file] of Object.entries(FONT_FILES)) {
      const buf = await subsetFont(fs.readFileSync(file), key || ' ', { targetFormat: 'woff2' });
      css += `@font-face{font-family:JBM;font-weight:${weight};src:url(data:font/woff2;base64,${buf.toString('base64')}) format('woff2')}`;
    }
    fontCache.set(key, css);
  }
  return fontCache.get(key);
}

const unescape = (s) => s.replace(/&(amp|lt|gt|quot|#39);/g, (m) => ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" })[m]);
const textChars = (body) => [...body.matchAll(/<text[^>]*>([\s\S]*?)<\/text>/g)].map((m) => unescape(m[1].replace(/<[^>]+>/g, ''))).join('');

const KEYFRAMES = `
.p,.x,.dr{transform-box:fill-box;transform-origin:center}
.g{transform-box:fill-box;transform-origin:top}
.p{animation:pop ${PERIOD}s cubic-bezier(.34,1.56,.64,1) infinite both}
.f{animation:fade ${PERIOD}s ease-out infinite both}
.x{animation:flip ${PERIOD}s ease-out infinite both}
.dr{animation:drop ${PERIOD}s cubic-bezier(.34,1.3,.64,1) infinite both}
.g{animation:grow ${PERIOD}s ease-out infinite both}
.sw{animation:sweep ${PERIOD}s ease-in-out infinite both}
@keyframes pop{0%{opacity:0;transform:scale(0)}4%{opacity:1;transform:scale(1)}86%{opacity:1;transform:scale(1);animation-timing-function:ease-in}91%,100%{opacity:0;transform:scale(0)}}
@keyframes fade{0%{opacity:0;transform:translateX(-10px)}4%,86%{opacity:1;transform:none}91%,100%{opacity:0;transform:none}}
@keyframes flip{0%{transform:scaleX(0)}5%,86%{transform:scaleX(1)}91%,100%{transform:scaleX(0)}}
@keyframes drop{0%{opacity:0;transform:translateY(-80px)}5%{opacity:1;transform:none}86%{opacity:1;transform:none;animation-timing-function:ease-in}91%,100%{opacity:0;transform:none}}
@keyframes grow{0%{transform:scaleY(0)}20%,86%{transform:scaleY(1)}91%,100%{transform:scaleY(0)}}
@keyframes sweep{0%,24%{transform:translateX(0)}44%,100%{transform:translateX(1150px)}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}`;

// Animation classes: kind plus a delay class, quantised to 50 ms so cards share few rules.
function animator() {
  const used = new Set();
  const a = (kind, sec) => {
    const q = Math.max(0, Math.round(sec * 20));
    used.add(q);
    return `${kind} d${q}`;
  };
  a.css = () => [...used].sort((x, y) => x - y).map((q) => `.d${q}{animation-delay:${f(q / 20)}s}`).join('');
  return a;
}

async function shell(w, h, th, title, body, a, { sample = false } = {}) {
  const label = sample ? text(w - 28, 36, 18, th.sub, 'Sample data', { anchor: 'end' }) : '';
  const inner = `${body}${label}`;
  const fonts = await fontFace(textChars(inner));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title)}">
<title>${esc(title)}</title>
<style>${fonts}text{font-family:JBM,ui-monospace,Menlo,Consolas,monospace}${KEYFRAMES}${a.css()}</style>
<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="14" fill="${th.bg}" stroke="${th.border}"/>
${inner}
</svg>
`;
}

const heading = (th, label, a, x = 40, y = 54) =>
  `${sq(x, y - 17, 18, th.sq[3], a('p', 0))}${text(x + 30, y, 24, th.text, esc(label), { weight: 700, cls: a('f', 0.1) })}`;

// ---------- cards ----------
async function headerCard(th) {
  const a = animator();
  const sh = shades(th);
  let body = '';

  // Avatar: 48x48 grid, area-averaged and lifted by a gamma curve so the thin arcs survive as mid shades.
  const N = 48, CELL = 7.5, AX = 30, AY = 30;
  const scale = 10;
  const { data: px } = await sharp(path.join(DIR, config.avatar))
    .flatten({ background: '#000000' }).greyscale().resize(N * scale, N * scale, { fit: 'cover' }).raw().toBuffer({ resolveWithObject: true });
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let sum = 0;
      for (let j = 0; j < scale; j++) for (let i = 0; i < scale; i++) sum += px[(y * scale + j) * N * scale + x * scale + i];
      const v = Math.pow(sum / (scale * scale * 255), 0.6);
      const level = v < 0.08 ? 0 : Math.max(1, Math.min(6, Math.round(v * 6)));
      body += sq(AX + x * CELL, AY + y * CELL, CELL - 1.3, sh[level], level ? a('p', ((x + y) / (2 * N - 2)) * 2.2) : '');
    }
  }

  // Name on a contribution grid.
  const COLS = 41, ROWS = 9, G = 20, GX = 430, GY = 40;
  const rand = rng(config.username);
  const cells = pixelCells(config.name);
  if (Math.max(...cells.map(([c]) => c)) + 2 > COLS) throw new Error('config.name is too long for the header grid (6 letters max).');
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const t = rand();
      body += sq(GX + c * G, GY + r * G, G - 4, th.sq[t < 0.65 ? 0 : t < 0.96 ? 1 : 2]);
    }
  }
  const nameRects = cells.map(([c, r]) => sq(GX + (c + 1) * G, GY + (r + 1) * G, G - 4, th.sq[4], a('p', 0.4 + c * 0.07)));
  body += nameRects.join('');
  body += `<defs><linearGradient id="lg" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="0.5" stop-color="#fff" stop-opacity="0.6"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`;
  body += `<clipPath id="nm">${cells.map(([c, r]) => sq(GX + (c + 1) * G, GY + (r + 1) * G, G - 4, '#000')).join('')}</clipPath></defs>`;
  body += `<g clip-path="url(#nm)"><rect x="${GX - 260}" y="${GY}" width="220" height="${ROWS * G}" fill="url(#lg)" class="${a('sw', 0)}"/></g>`;

  body += text(GX, 300, 34, th.text, esc(config.role), { weight: 700, cls: a('f', 1.2) });
  body += sq(GX, 333, 16, th.sq[3], a('p', 1.4)) + text(GX + 28, 348, 24, th.sub, esc(config.location), { cls: a('f', 1.4) });
  body += text(GX, 388, 20, th.sq[4], esc(`@${config.username}`), { cls: a('f', 1.6) });
  return shell(FULL, 420, th, `${config.name}: ${config.role}, ${config.location}`, body, a);
}

async function aboutCard(th) {
  const a = animator();
  const items = config.about;
  const h = 120 + items.length * 60;
  let body = text(40, 56, 22, th.sub, esc('$ git log --graph --oneline'), { cls: a('f', 0) });
  const y0 = 112;
  body += `<rect x="58" y="${y0 - 4}" width="4" height="${(items.length - 1) * 60}" fill="${th.sq[2]}" class="${a('g', 0.2)}"/>`;
  items.forEach((it, i) => {
    const y = y0 + i * 60;
    const t = 0.3 + i * (2 / Math.max(1, items.length - 1));
    const hash = crypto.createHash('sha1').update(it.message).digest('hex').slice(0, 7);
    const head = i === 0 ? `<tspan fill="${th.sub}">(</tspan><tspan fill="${th.sq[3]}" font-weight="700">HEAD -&gt; main</tspan><tspan fill="${th.sub}">)</tspan> ` : '';
    body += sq(51, y - 13, 18, i === 0 ? th.sq[4] : th.sq[3], a('p', t));
    body += text(96, y + 2, 22, th.text, `<tspan fill="${th.sq[4]}">${hash}</tspan> ${head}${esc(it.message)}`, { cls: a('f', t + 0.1) });
    body += text(FULL - 40, y + 2, 20, th.sub, esc(it.date), { anchor: 'end', cls: a('f', t + 0.2) });
  });
  return shell(FULL, h, th, `About: ${items.map((i) => `${i.message} (${i.date})`).join('; ')}`, body, a);
}

async function stackCard(th) {
  const a = animator();
  const PER = 8, GAP = 16, T = (FULL - 80 - GAP * (PER - 1)) / PER;
  const rows = Math.ceil(config.stack.length / PER);
  let body = heading(th, 'stack', a);
  config.stack.forEach((s, i) => {
    const x = 40 + (i % PER) * (T + GAP);
    const y = 84 + Math.floor(i / PER) * (T + GAP);
    body += `<g class="${a('x', 0.2 + i * 0.12)}"><rect x="${f(x)}" y="${y}" width="${f(T)}" height="${f(T)}" rx="12" fill="${th.sq[0]}" stroke="${th.border}"/>`;
    body += icon(s.icon, x + T / 2 - 24, y + 22, 48, th.text);
    body += text(x + T / 2, y + T - 18, 16, th.text, esc(s.name), { anchor: 'middle' }) + '</g>';
  });
  return shell(FULL, 84 + rows * T + (rows - 1) * GAP + 36, th, `Stack: ${config.stack.map((s) => s.name).join(', ')}`, body, a);
}

const STATS = [['commits', 'commits'], ['prs', 'PRs'], ['issues', 'issues'], ['stars', 'stars'], ['repos', 'repos']];
async function statsCard(th) {
  const a = animator();
  const max = Math.max(1, ...STATS.map(([k]) => data[k]));
  const BH = 18, BG = 4, BASE = 330, SLOT = (HALF - 80) / STATS.length, TW = 64;
  let body = heading(th, 'stats', a);
  STATS.forEach(([key, label], t) => {
    const n = data[key];
    const blocks = n > 0 ? 1 + Math.round((8 * Math.log(n + 1)) / Math.log(max + 1)) : 0;
    const x = 40 + t * SLOT + (SLOT - TW) / 2;
    if (!blocks) body += `<rect x="${f(x)}" y="${BASE - BH}" width="${TW}" height="${BH}" rx="4" fill="${th.sq[0]}"/>`;
    for (let k = 0; k < blocks; k++) {
      const shade = th.sq[1 + Math.min(3, Math.floor((k / 9) * 4))];
      body += `<rect x="${f(x)}" y="${BASE - (k + 1) * (BH + BG) + BG}" width="${TW}" height="${BH}" rx="4" fill="${shade}" class="${a('dr', 0.3 + t * 0.25 + k * 0.08)}"/>`;
    }
    const top = BASE - Math.max(1, blocks) * (BH + BG) + BG;
    body += text(x + TW / 2, top - 12, 26, th.text, fmtNum(n), { weight: 700, anchor: 'middle', cls: a('f', 0.5 + t * 0.25 + blocks * 0.08) });
    body += text(x + TW / 2, BASE + 32, 20, th.sub, label, { anchor: 'middle', cls: a('f', 0.2 + t * 0.25) });
  });
  const alt = `Stats${real ? '' : ' (sample data)'}: ${STATS.map(([k, l]) => `${fmtNum(data[k])} ${l}`).join(', ')}`;
  return shell(HALF, 380, th, alt, body, a, { sample: !real });
}

async function languagesCard(th) {
  const a = animator();
  const total = data.languages.reduce((n, l) => n + l.size, 0) || 1;
  // Largest remainder so the 100 squares add up exactly.
  const raw = data.languages.map((l) => ({ name: l.name, exact: (l.size / total) * 100 }));
  raw.forEach((l) => (l.n = Math.floor(l.exact)));
  let left = 100 - raw.reduce((n, l) => n + l.n, 0);
  [...raw].sort((x, y) => (y.exact - y.n) - (x.exact - x.n)).forEach((l) => left-- > 0 && l.n++);
  const shown = raw.filter((l) => l.n > 0).slice(0, 4);
  const other = 100 - shown.reduce((n, l) => n + l.n, 0);
  if (other > 0) shown.push({ name: 'Other', n: other });
  const colors = [th.sq[4], th.sq[3], th.sq[2], th.sq[1], th.sub];

  let body = heading(th, 'languages', a);
  const C = 25, GX = 40, GY = 90;
  let idx = 0;
  shown.forEach((l, li) => {
    for (let k = 0; k < l.n; k++, idx++) body += sq(GX + (idx % 10) * C, GY + Math.floor(idx / 10) * C, C - 4, colors[li], a('p', 0.2 + idx * 0.02));
  });
  shown.forEach((l, li) => {
    const y = GY + 14 + li * 40;
    body += sq(320, y - 16, 18, colors[li], a('p', 0.4 + li * 0.3));
    body += text(350, y, 22, th.text, esc(l.name), { cls: a('f', 0.5 + li * 0.3) });
    body += text(HALF - 40, y, 22, th.sub, `${l.n}%`, { anchor: 'end', cls: a('f', 0.6 + li * 0.3) });
  });
  const alt = `Languages${real ? '' : ' (sample data)'}: ${shown.map((l) => `${l.name} ${l.n}%`).join(', ')}`;
  return shell(HALF, 380, th, alt, body, a, { sample: !real });
}

function streaks(days) {
  let longest = { len: 0 };
  let run = null;
  for (const [d, c] of days) {
    run = c > 0 ? (run ? { start: run.start, end: d, len: run.len + 1 } : { start: d, end: d, len: 1 }) : null;
    if (run && run.len > longest.len) longest = run;
  }
  // Today counts only once it has a contribution, as on GitHub.
  let i = days.length - 1;
  if (i >= 0 && days[i][1] === 0) i--;
  const current = { len: 0, end: days[i]?.[0] };
  for (; i >= 0 && days[i][1] > 0; i--) { current.len++; current.start = days[i][0]; }
  return { longest, current };
}

async function streakCard(th) {
  const a = animator();
  const cal = data.calendar;
  const { longest, current } = streaks(data.days);
  const total = cal.reduce((n, d) => n + d.count, 0);
  const C = 16.5, GX = 40, GY = 104;
  const firstDow = new Date(`${cal[0].date}T00:00:00Z`).getUTCDay();
  const pos = (i) => [Math.floor((i + firstDow) / 7), (i + firstDow) % 7];
  let body = heading(th, 'contributions', a);
  let lastLabel = -9;
  cal.forEach((d, i) => {
    const [col, row] = pos(i);
    body += sq(GX + col * C, GY + row * C, C - 3.5, th.sq[d.level], d.level ? a('p', 0.2 + col * 0.02) : '');
    if (d.date.endsWith('-01') && col - lastLabel >= 3 && col <= 51) {
      lastLabel = col;
      body += text(GX + col * C, GY - 10, 15, th.sub, new Date(`${d.date}T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }));
    }
  });
  // Longest streak lights up one day at a time.
  const inStreak = cal.map((d, i) => [d, i]).filter(([d]) => longest.len && d.date >= longest.start && d.date <= longest.end);
  const step = Math.min(0.12, 2.6 / Math.max(1, inStreak.length));
  inStreak.forEach(([, i], j) => {
    const [col, row] = pos(i);
    body += `<rect x="${f(GX + col * C - 1.5)}" y="${f(GY + row * C - 1.5)}" width="${f(C - 0.5)}" height="${f(C - 0.5)}" rx="3.5" fill="none" stroke="${th.sq[4]}" stroke-width="2" class="${a('p', 1.4 + j * step)}"/>`;
  });

  const range = (s, e) => (s ? `${fmtDate(s)} - ${fmtDate(e)}` : 'no streak yet');
  const blocks = [
    ['Total contributions', fmtNum(total), range(cal[0].date, cal[cal.length - 1].date)],
    ['Current streak', `${current.len} day${current.len === 1 ? '' : 's'}`, current.len ? range(current.start, current.end) : 'no streak yet'],
    ['Longest streak', `${longest.len} day${longest.len === 1 ? '' : 's'}`, longest.len ? range(longest.start, longest.end) : 'no streak yet'],
  ];
  blocks.forEach(([label, value, dates], i) => {
    const x = 960, y = 92 + i * 76;
    body += text(x, y, 17, th.sub, label, { cls: a('f', 0.6 + i * 0.3) });
    body += text(x, y + 30, 28, i === 2 ? th.sq[4] : th.text, esc(value), { weight: 700, cls: a('f', 0.7 + i * 0.3) });
    body += text(x, y + 54, 16, th.sub, esc(dates), { cls: a('f', 0.8 + i * 0.3) });
  });
  const alt = `Contributions${real ? '' : ' (sample data)'}: ${fmtNum(total)} in the last year, current streak ${current.len} day${current.len === 1 ? "" : "s"}, longest streak ${longest.len} day${longest.len === 1 ? "" : "s"}`;
  return shell(FULL, 330, th, alt, body, a, { sample: !real });
}

async function projectsHeadingCard(th) {
  const a = animator();
  const n = config.projects.length;
  const body = heading(th, 'projects', a, 40, 62) + text(FULL - 40, 62, 20, th.sub, `${n} public repo${n === 1 ? '' : 's'}`, { anchor: 'end', cls: a('f', 0.3) });
  return shell(FULL, 100, th, 'Projects', body, a);
}

const LANG_COLORS = { Python: '#3572A5', JavaScript: '#F1E05A', TypeScript: '#3178C6', Rust: '#DEA584', 'C++': '#F34B7D', Luau: '#00A2FF' };
async function projectCard(th, p) {
  const a = animator();
  let body = sq(40, 40, 22, th.sq[3], a('p', 0)) + text(76, 59, 26, th.text, esc(p.name), { weight: 700, cls: a('f', 0.1) });
  wrap(p.description, 45).slice(0, 4).forEach((line, i) => (body += text(40, 104 + i * 28, 20, th.sub, esc(line), { cls: a('f', 0.3 + i * 0.15) })));
  const y = 230;
  body += sq(40, y - 14, 16, LANG_COLORS[p.language] ?? th.sq[3], a('p', 0.8)) + text(66, y, 19, th.text, esc(p.language), { cls: a('f', 0.8) });
  let x = 70 + p.language.length * 11.4 + 20;
  p.tags.forEach((tag, i) => {
    const w = tag.length * 10.8 + 20;
    body += `<g class="${a('f', 1 + i * 0.15)}"><rect x="${f(x)}" y="${y - 19}" width="${f(w)}" height="28" rx="6" fill="${th.sq[0]}" stroke="${th.border}"/>${text(x + w / 2, y, 18, th.sub, esc(tag), { anchor: 'middle' })}</g>`;
    x += w + 10;
  });
  return shell(HALF, 262, th, `${p.name}: ${p.description} (${p.language})`, body, a);
}

async function linkCard(th, link, w) {
  const a = animator();
  const body = `<g class="${a('p', 0.2)}">${icon(link.icon, 30, 30, 40, th.sq[4])}</g>` + text(88, 59, 24, th.text, esc(link.label), { weight: 700, cls: a('f', 0.4) });
  return shell(w, 100, th, link.label, body, a);
}

async function footerCard(th) {
  const a = animator();
  const BAR = 30, X = 40 + 18 * 13.2;
  let body = text(40, 56, 22, th.text, `<tspan fill="${th.sq[4]}">$</tspan> git push origin main`, { cls: a('f', 0) });
  body += text(40, 110, 22, th.sub, 'Writing objects:', { cls: a('f', 0.5) });
  for (let i = 0; i < BAR; i++) body += sq(X + i * 22, 93, 18, th.sq[1 + Math.min(3, Math.floor((i / BAR) * 4))], a('p', 0.6 + i * 0.06));
  body += text(X + BAR * 22 + 12, 110, 22, th.text, '100%', { cls: a('f', 2.5) });
  body += text(40, 164, 22, th.sq[4], 'Everything up-to-date', { weight: 700, cls: a('f', 2.9) });
  return shell(FULL, 200, th, 'git push origin main: Everything up-to-date', body, a);
}

// ---------- sample data (shown with a "Sample data" label) ----------
function sampleData() {
  const rand = rng(`${config.username}-sample`);
  const end = Date.UTC(2026, 11, 12);
  const calendar = [];
  for (let i = 370; i >= 0; i--) {
    const level = (() => { const t = rand(); return t < 0.45 ? 0 : t < 0.7 ? 1 : t < 0.87 ? 2 : t < 0.96 ? 3 : 4; })();
    calendar.push({ date: new Date(end - i * 864e5).toISOString().slice(0, 10), count: level * 3, level });
  }
  for (let i = 300; i < 318; i++) if (!calendar[i].count) Object.assign(calendar[i], { count: 2, level: 1 });
  return {
    commits: 412, prs: 23, issues: 9, stars: 6, repos: 4, followers: 3,
    languages: [{ name: 'TypeScript', size: 48 }, { name: 'Python', size: 27 }, { name: 'JavaScript', size: 21 }, { name: 'CSS', size: 4 }],
    calendar,
    days: calendar.map((d) => [d.date, d.count]),
  };
}

// ---------- write everything ----------
const linkWidth = config.links.length <= 3 ? 32 : 23;
const linkSvgW = config.links.length <= 3 ? 400 : 300;

const cards = [
  { file: 'header', make: headerCard, width: 100 },
  { file: 'about', make: aboutCard, width: 100 },
  { file: 'stack', make: stackCard, width: 100 },
  { file: 'stats', make: statsCard, width: 49, row: 'pair1' },
  { file: 'languages', make: languagesCard, width: 49, row: 'pair1' },
  { file: 'streak', make: streakCard, width: 100 },
  { file: 'projects', make: projectsHeadingCard, width: 100 },
  ...config.projects.map((p, i) => ({ file: `project-${i + 1}`, make: (th) => projectCard(th, p), width: 49, row: `proj${Math.floor(i / 2)}`, href: p.url })),
  ...config.links.map((l, i) => ({ file: `link-${i + 1}`, make: (th) => linkCard(th, l, linkSvgW), width: linkWidth, row: 'links', href: l.url })),
  { file: 'footer', make: footerCard, width: 100 },
];

fs.mkdirSync(OUT, { recursive: true });
for (const old of fs.readdirSync(OUT)) if (old.endsWith('.svg')) fs.rmSync(path.join(OUT, old));
for (const c of cards) {
  for (const [mode, th] of Object.entries(THEMES)) {
    const svg = await c.make(th);
    c.alt ??= svg.match(/<title>([\s\S]*?)<\/title>/)[1];
    fs.writeFileSync(path.join(OUT, `${c.file}-${mode}.svg`), svg);
  }
}

// README: rows of <picture> elements, pairs and link buttons share a line.
const picture = (c) => {
  const img = `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${c.file}-dark.svg"><img src="profile/cards/${c.file}-light.svg" alt="${c.alt}" width="${c.width}%"></picture>`;
  return c.href ? `<a href="${esc(c.href)}">${img}</a>` : img;
};
const rows = [];
for (const c of cards) {
  const last = rows[rows.length - 1];
  if (c.row && last?.row === c.row) last.items.push(c);
  else rows.push({ row: c.row, items: [c] });
}
const readme = `<!-- Generated by profile/render.mjs from profile/config.json. Edit the config, not this file. -->\n<p align="center">\n${rows.map((r) => r.items.map(picture).join('\n')).join('\n<br>\n')}\n</p>\n`;
fs.writeFileSync(path.join(ROOT, 'README.md'), readme);

// Local preview (not committed): every card in both themes at GitHub's README width, inlined as <img> data URIs so it opens anywhere.
const panel = (mode, bg) => `<section style="background:${bg};width:830px;padding:16px;border-radius:8px"><h2 style="color:${mode === 'dark' ? '#e6edf3' : '#1f2328'};font:600 16px system-ui">${mode}</h2><p align="center" style="margin:0">${rows.map((r) => r.items.map((c) => `<img src="data:image/svg+xml;base64,${fs.readFileSync(path.join(OUT, `${c.file}-${mode}.svg`)).toString('base64')}" alt="${c.alt}" width="${c.width}%" style="vertical-align:top">`).join(' ')).join('<br>')}</p></section>`;
fs.writeFileSync(path.join(DIR, 'preview.html'), `<!doctype html><meta charset="utf-8"><title>Profile preview</title><body style="margin:0;padding:24px;background:#888;display:flex;gap:24px;flex-wrap:wrap;align-items:flex-start">${panel('light', '#ffffff')}${panel('dark', '#0d1117')}</body>\n`);

console.log(`Rendered ${cards.length * 2} cards into profile/cards/ (${real ? 'GitHub data' : 'sample data: no profile/data/github.json'}). Wrote README.md.`);
