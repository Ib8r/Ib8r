// Draws every card twice (light + dark) into profile/cards/ and writes README.md
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import * as si from 'simple-icons';
import subsetFont from 'subset-font';

const root = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(root, '..');
const cfg = JSON.parse(fs.readFileSync(path.join(root, 'config.json'), 'utf8'));
const outDir = path.join(root, 'cards');
fs.mkdirSync(outDir, { recursive: true });

const PAL = {
  light: { mode: 'light', card: '#FBF3EC', border: '#EAD3CC', text: '#1E0B0C', sec: '#7A5E5A', sq: ['#F1E2DD', '#F7C6BF', '#F08A80', '#E1141A', '#9A0B10'] },
  dark: { mode: 'dark', card: '#140A0B', border: '#2E1A1C', text: '#FBF3EC', sec: '#A98F8B', sq: ['#24100F', '#5A0D12', '#9A1218', '#E1141A', '#FF5A5E'] }
};

// ---------- helpers ----------
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const mix = (a, b, t) => {
  const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const A = p(a), B = p(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
};
const rng = seed => () => {
  seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const hash7 = s => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16).padStart(8, '0').slice(0, 7); };
const wrap = (s, n) => { const out = []; let line = ''; for (const w of String(s).split(/\s+/)) { if ((line + ' ' + w).trim().length > n) { out.push(line); line = w; } else line = (line + ' ' + w).trim(); } if (line) out.push(line); return out; };
const trunc = (s, n) => (String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s));
const fmt = n => Number(n).toLocaleString('en-US');
const fmtDate = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

// 5x7 pixel font
const FONT = {
  A: [14,17,17,31,17,17,17], B: [30,17,17,30,17,17,30], C: [14,17,16,16,16,17,14], D: [30,17,17,17,17,17,30],
  E: [31,16,16,30,16,16,31], F: [31,16,16,30,16,16,16], G: [14,17,16,23,17,17,15], H: [17,17,17,31,17,17,17],
  I: [14,4,4,4,4,4,14], J: [7,2,2,2,2,18,12], K: [17,18,20,24,20,18,17], L: [16,16,16,16,16,16,31],
  M: [17,27,21,21,17,17,17], N: [17,17,25,21,19,17,17], O: [14,17,17,17,17,17,14], P: [30,17,17,30,16,16,16],
  Q: [14,17,17,17,21,18,13], R: [30,17,17,30,20,18,17], S: [15,16,16,14,1,1,30], T: [31,4,4,4,4,4,4],
  U: [17,17,17,17,17,17,14], V: [17,17,17,17,17,10,4], W: [17,17,17,21,21,21,10], X: [17,17,10,4,10,17,17],
  Y: [17,17,10,4,4,4,4], Z: [31,1,2,4,8,16,31],
  0: [14,17,19,21,25,17,14], 1: [4,12,4,4,4,4,14], 2: [14,17,1,2,4,8,31], 3: [31,2,4,2,1,17,14],
  4: [2,6,10,18,31,2,2], 5: [31,16,30,1,1,17,14], 6: [6,8,16,30,17,17,14], 7: [31,1,2,4,8,8,8],
  8: [14,17,17,14,17,17,14], 9: [14,17,17,15,1,2,12],
  '.': [0,0,0,0,0,12,12], '-': [0,0,0,31,0,0,0], '_': [0,0,0,0,0,0,31], ' ': [0,0,0,0,0,0,0]
};

// font (subset per card)
const fontBuf = fs.readFileSync(path.join(repo, 'node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-500-normal.woff'));
const fontCache = new Map();
async function fontB64(chars) {
  const key = [...new Set(chars + ' ')].sort().join('');
  if (!fontCache.has(key)) fontCache.set(key, (await subsetFont(fontBuf, key, { targetFormat: 'woff2' })).toString('base64'));
  return fontCache.get(key);
}

// logos
const icons = Object.values(si).filter(i => i && i.slug && i.path);
const norm = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const findIcon = n => icons.find(i => i.slug === norm(n) || norm(i.title) === norm(n));
const FALLBACK = 'M8.5 7 3 12l5.5 5 1.1-1.2L5.4 12l4.2-3.8zM15.5 7l-1.1 1.2L18.6 12l-4.2 3.8 1.1 1.2L21 12zM13.2 5 9.6 19h1.7L14.9 5z';
const logoPath = (x, y, size, name, fill) => {
  const ic = findIcon(name);
  return `<path transform="translate(${x} ${y}) scale(${size / 24})" d="${ic ? ic.path : FALLBACK}" fill="${fill}"/>`;
};

// ---------- data ----------
let sample = false;
let data;
const dp = path.join(root, 'data/github.json');
if (fs.existsSync(dp)) data = JSON.parse(fs.readFileSync(dp, 'utf8'));
else {
  sample = true;
  const r = rng(42), days = [];
  const end = new Date(); end.setUTCHours(0, 0, 0, 0);
  for (let i = 364; i >= 0; i--) {
    const d = new Date(end - i * 864e5);
    const on = r() < 0.55;
    days.push({ date: d.toISOString().slice(0, 10), count: on ? Math.floor(r() * 9) + 1 : 0 });
  }
  data = {
    totals: { commits: 640, prs: 48, issues: 21, stars: 36, repos: 18, followers: 25 },
    languages: [{ name: 'JavaScript', size: 480 }, { name: 'TypeScript', size: 300 }, { name: 'CSS', size: 110 }, { name: 'HTML', size: 70 }, { name: 'Python', size: 40 }],
    days
  };
}

function streaks(days) {
  let best = { len: 0, start: 0, end: -1 }, cur = 0, st = 0;
  days.forEach((d, i) => {
    if (d.count > 0) { if (cur === 0) st = i; cur++; if (cur > best.len) best = { len: cur, start: st, end: i }; } else cur = 0;
  });
  let i = days.length - 1; if (i >= 0 && days[i].count === 0) i--;
  let c = 0; while (i >= 0 && days[i].count > 0) { c++; i--; }
  return { best, current: c };
}

async function avatarGrid() {
  const p = path.join(root, 'avatar.jpg');
  if (!fs.existsSync(p)) {
    const g = new Uint8Array(1600).fill(255);
    for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) {
      const dx = x - 19.5, dy = y - 16;
      if (Math.hypot(dx, dy) < 11 || (y > 29 && Math.hypot(dx, y - 46) < 18)) g[y * 40 + x] = 110;
    }
    return g;
  }
  const buf = await sharp(p).rotate().removeAlpha().resize(40, 40, { fit: 'cover', position: 'attention' }).greyscale().raw().toBuffer();
  return new Uint8Array(buf);
}

// ---------- card factory ----------
const FROM = { pop: 'transform:scale(0)', flip: 'transform:scaleX(0)', drop: 'transform:translateY(-50px)', grow: 'transform:scaleY(0)', growt: 'transform:scaleY(0)', fade: '' };

function card(w, h, pal, label, T = 12) {
  const used = new Set(); const parts = []; let extra = ''; let defs = '';
  const c = {
    pal,
    add: s => parts.push(s),
    defs: s => { defs += s; },
    css: s => { extra += s; },
    cls(frac, kind = 'pop') {
      const b = Math.max(0, Math.min(35, Math.round(frac * 35)));
      used.add(`${kind}_${b}`);
      return `a ${kind} ${kind}_${b}`;
    },
    sq(x, y, s, fill, frac, kind = 'pop', extraAttr = '') {
      parts.push(`<rect class="${c.cls(frac, kind)}" x="${x}" y="${y}" width="${s}" height="${s}" rx="2" fill="${fill}" ${extraAttr}/>`);
    },
    group(frac, kind, inner) { parts.push(`<g class="${c.cls(frac, kind)}">${inner}</g>`); },
    text(x, y, str, { size = 22, fill = pal.text, anchor = 'start', frac = null, kind = 'fade' } = {}) {
      parts.push(`<text ${frac == null ? '' : `class="${c.cls(frac, kind)}" `}x="${x}" y="${y}" font-size="${size}" fill="${fill}" text-anchor="${anchor}">${esc(str)}</text>`);
    },
    async build(name, usesData = false) {
      if (usesData && sample) c.text(w - 24, h - 16, 'Sample data', { size: 14, fill: pal.sec, anchor: 'end' });
      const body = parts.join('');
      const chars = [...body.matchAll(/>([^<]+)</g)].map(m => m[1]).join('');
      const b64 = await fontB64(chars);
      let css = `.a{transform-box:fill-box;transform-origin:center;animation-duration:${T}s;animation-iteration-count:infinite;animation-fill-mode:both;animation-timing-function:ease-out}.grow{transform-origin:50% 100%}.growt{transform-origin:50% 0}`;
      for (const key of used) {
        const kind = key.replace(/_\d+$/, ''), b = +key.match(/_(\d+)$/)[1];
        const s = b * 2, e = s + 4;
        css += `.${key}{animation-name:${key}}@keyframes ${key}{0%,${s}%{opacity:0;${FROM[kind]}}${e}%,88%{opacity:1;transform:none}92%,100%{opacity:0}}`;
      }
      css += extra + `@media (prefers-reduced-motion:reduce){.a,.sweep{animation:none!important}.a{opacity:1!important;transform:none!important}}`;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}"><title>${esc(label)}</title><defs>${defs}</defs><style>@font-face{font-family:JB;src:url(data:font/woff2;base64,${b64}) format('woff2')}text{font-family:JB,ui-monospace,monospace}${css}</style><rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="18" fill="${pal.card}" stroke="${pal.border}"/>${body}</svg>`;
      fs.writeFileSync(path.join(outDir, `${name}-${pal.mode}.svg`), svg);
    }
  };
  return c;
}

// ---------- cards ----------
async function header(pal) {
  const c = card(1280, 420, pal, `${cfg.username} profile header`);
  const grid = await avatarGrid();
  const shades = [pal.sq[0], ...[0, 1, 2, 3, 4, 5].map(i => mix(pal.sq[1], pal.sq[4], i / 5))];
  // stretch the contrast of the face pixels, then flip the shades in dark mode so it still reads as a face
  const fg = [...grid].filter(l => l < 228).sort((a, b) => a - b);
  const lo = fg[Math.floor(fg.length * 0.03)] ?? 0, hi = fg[Math.floor(fg.length * 0.9)] ?? 227;
  for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) {
    const l = grid[y * 40 + x];
    let idx = 0;
    if (l < 228) {
      let t = Math.max(0, Math.min(1, (hi - l) / Math.max(1, hi - lo))); // 1 = darkest
      if (pal.mode === 'dark') t = 1 - t;
      idx = 1 + Math.min(5, Math.floor(t * 5.99));
    }
    c.sq(30 + x * 9, 30 + y * 9, 8, shades[idx], ((x + y) / 78) * 0.5);
  }
  const name = String(cfg.name).toUpperCase().slice(0, 8);
  const cols = name.length * 6 - 1;
  const p = Math.min(24, Math.floor(800 / cols)), cs = p - 3, gx = 430, gy = 90;
  const r = rng(7); const lit = [];
  for (let col = 0; col < cols; col++) for (let row = 0; row < 7; row++) {
    const g = FONT[name[Math.floor(col / 6)]] || FONT[' '], ci = col % 6;
    const on = ci < 5 && ((g[row] >> (4 - ci)) & 1);
    if (on) lit.push([col, row]);
    else {
      const v = r(); const lv = v < 0.5 ? 0 : v < 0.75 ? 1 : 2;
      c.sq(gx + col * p, gy + row * p, cs, pal.sq[lv], (col / cols) * 0.2);
    }
  }
  for (const [col, row] of lit) c.sq(gx + col * p, gy + row * p, cs, pal.sq[3], 0.25 + (col / cols) * 0.3);
  const gw = cols * p;
  c.defs(`<clipPath id="nm">${lit.map(([col, row]) => `<rect x="${gx + col * p}" y="${gy + row * p}" width="${cs}" height="${cs}" rx="2"/>`).join('')}</clipPath><linearGradient id="sw"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".6"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`);
  c.css(`.sweep{animation:sweep 12s infinite ease-in-out}@keyframes sweep{0%,55%{transform:translateX(-160px)}85%,100%{transform:translateX(${gw + 60}px)}}`);
  c.add(`<g clip-path="url(#nm)"><rect class="sweep" x="${gx}" y="${gy}" width="140" height="${7 * p}" fill="url(#sw)"/></g>`);
  let y = gy + 7 * p + 60;
  wrap(cfg.role, 46).forEach(line => { c.text(gx, y, line, { size: 26, frac: 0.5, kind: 'fade' }); y += 36; });
  c.text(gx, y + 6, cfg.location, { size: 20, fill: pal.sec, frac: 0.55 });
  return c;
}

function about(pal) {
  const items = cfg.about, top = 80, rowH = 62, h = top + items.length * rowH + 20;
  const c = card(1280, h, pal, 'About me as a git log');
  c.text(40, 46, '$ git log --graph --oneline', { size: 20, fill: pal.sec });
  const gx = 64;
  c.add(`<rect class="${c.cls(0.05, 'growt')}" x="${gx - 1.5}" y="${top}" width="3" height="${(items.length - 1) * rowH}" fill="${pal.sq[2]}"/>`);
  items.forEach((it, i) => {
    const cy = top + i * rowH, f = 0.05 + i * 0.08;
    c.group(f, 'pop', `<circle cx="${gx}" cy="${cy}" r="9" fill="${pal.sq[3]}"/>`);
    c.text(100, cy + 7, hash7(it.msg + it.date), { size: 21, fill: pal.sq[3], frac: f });
    let mx = 210;
    if (i === 0) { c.text(210, cy + 7, '(HEAD -> main)', { size: 21, fill: pal.sq[4], frac: f }); mx = 440; }
    c.text(mx, cy + 7, trunc(it.msg, 52), { size: 21, frac: f });
    c.text(1240, cy + 7, it.date, { size: 19, fill: pal.sec, anchor: 'end', frac: f });
  });
  return c;
}

function stack(pal) {
  const items = cfg.stack, per = 8, tile = 130, gap = 14;
  const rows = Math.ceil(items.length / per), h = 90 + rows * (tile + gap) + 10;
  const c = card(1280, h, pal, 'My stack');
  c.text(40, 48, '$ ls stack/', { size: 20, fill: pal.sec });
  const sx = (1280 - (per * tile + (per - 1) * gap)) / 2;
  items.forEach((n, i) => {
    const x = sx + (i % per) * (tile + gap), y = 76 + Math.floor(i / per) * (tile + gap);
    const inner = `<rect x="${x}" y="${y}" width="${tile}" height="${tile}" rx="14" fill="${pal.sq[0]}" stroke="${pal.border}"/>${logoPath(x + (tile - 48) / 2, y + 22, 48, n, pal.text)}<text x="${x + tile / 2}" y="${y + tile - 18}" font-size="15" fill="${pal.sec}" text-anchor="middle">${esc(trunc(n, 13))}</text>`;
    c.group((i / items.length) * 0.6, 'flip', inner);
  });
  return c;
}

function stats(pal) {
  const c = card(630, 420, pal, 'GitHub stats');
  const t = data.totals;
  c.text(40, 48, '$ git stats', { size: 20, fill: pal.sec });
  const items = [['commits', t.commits], ['PRs', t.prs], ['issues', t.issues], ['stars', t.stars], ['repos', t.repos]];
  const base = 340, pitch = 112, tw = 70, sx = (630 - (4 * pitch + tw)) / 2;
  items.forEach(([label, v], i) => {
    const n = v > 0 ? Math.min(12, Math.max(1, Math.round(Math.log10(v + 1) * 3))) : 0;
    const x = sx + i * pitch;
    for (let j = 0; j < n; j++) c.sq(x, base - (j + 1) * 20, tw, pal.sq[Math.min(4, 1 + Math.floor(j / 3))], 0.05 + i * 0.06 + j * 0.03, 'drop');
    c.text(x + tw / 2, base - n * 20 - 14, fmt(v), { size: 24, anchor: 'middle', frac: 0.05 + i * 0.06 + n * 0.03 });
    c.text(x + tw / 2, base + 34, label, { size: 16, fill: pal.sec, anchor: 'middle' });
  });
  return c;
}

function languages(pal) {
  const c = card(630, 420, pal, 'Top languages');
  c.text(40, 48, '$ git languages', { size: 20, fill: pal.sec });
  let list = data.languages.slice(0, 5);
  const rest = data.languages.slice(5).reduce((s, l) => s + l.size, 0);
  if (rest > 0) list.push({ name: 'Other', size: rest });
  const total = list.reduce((s, l) => s + l.size, 0) || 1;
  const raw = list.map(l => (l.size / total) * 100);
  const cnt = raw.map(Math.floor);
  let left = 100 - cnt.reduce((a, b) => a + b, 0);
  raw.map((v, i) => [v - Math.floor(v), i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { cnt[i]++; left--; } });
  const colors = [pal.sq[4], pal.sq[3], pal.sq[2], pal.sq[1], pal.sec, pal.border];
  let k = 0;
  cnt.forEach((n, li) => { for (let j = 0; j < n; j++, k++) c.sq(40 + (k % 10) * 28, 84 + Math.floor(k / 10) * 28, 24, colors[li], (k / 100) * 0.5); });
  list.forEach((l, i) => {
    c.sq(350, 110 + i * 46, 18, colors[i], 0.55 + i * 0.03);
    c.text(382, 125 + i * 46, `${trunc(l.name, 12)} ${cnt[i]}%`, { size: 19, frac: 0.55 + i * 0.03 });
  });
  return c;
}

function streak(pal) {
  const c = card(1280, 300, pal, 'Contribution streak');
  const days = data.days, n = days.length;
  c.text(40, 46, '$ git streak', { size: 20, fill: pal.sec });
  const w0 = new Date(days[0].date + 'T00:00:00Z').getUTCDay();
  const max = Math.max(1, ...days.map(d => d.count));
  const pos = i => ({ col: Math.floor((w0 + i) / 7), row: (w0 + i) % 7 });
  const cols = Math.ceil((w0 + n) / 7), pitch = 16, gx = 40, gy = 80;
  days.forEach((d, i) => {
    const { col, row } = pos(i);
    const lv = d.count === 0 ? 0 : Math.max(1, Math.min(4, Math.ceil((d.count / max) * 4)));
    c.sq(gx + col * pitch, gy + row * pitch, 13, pal.sq[lv], (col / cols) * 0.3);
  });
  const s = streaks(days), b = s.best;
  for (let i = b.start; i <= b.end && b.len > 0; i++) {
    const { col, row } = pos(i);
    c.sq(gx + col * pitch, gy + row * pitch, 13, pal.sq[4], 0.35 + ((i - b.start) / Math.max(1, b.len)) * 0.35, 'pop', `stroke="${pal.text}" stroke-width="1.5"`);
  }
  const total = days.reduce((a, d) => a + d.count, 0), X = 940;
  c.text(X, 90, fmt(total), { size: 40, fill: pal.sq[4] });
  c.text(X, 116, 'contributions, last year', { size: 16, fill: pal.sec });
  c.text(X, 175, `${s.current} days`, { size: 40, fill: pal.sq[4] });
  c.text(X, 201, 'current streak', { size: 16, fill: pal.sec });
  c.text(X, 260, `${b.len} days`, { size: 40, fill: pal.sq[4] });
  c.text(X, 286, b.len ? `longest streak, ${fmtDate(days[b.start].date)} - ${fmtDate(days[b.end].date)}` : 'longest streak', { size: 16, fill: pal.sec });
  return c;
}

function projectsTitle(pal) {
  const c = card(1280, 110, pal, 'Projects');
  c.text(40, 66, '$ ls projects/', { size: 30, frac: 0, kind: 'fade' });
  return c;
}

function project(pal, p, i) {
  const c = card(630, 210, pal, `Project ${p.name}`);
  c.text(36, 54, trunc(p.name, 28), { size: 28, fill: pal.sq[4], frac: 0.05 + i * 0.03 });
  wrap(p.desc, 40).slice(0, 3).forEach((l, j) => c.text(36, 92 + j * 26, l, { size: 18, fill: pal.sec, frac: 0.15 }));
  c.sq(36, 150, 14, pal.sq[3], 0.25);
  c.text(60, 163, p.lang, { size: 17, frac: 0.25 });
  c.text(36, 190, (p.tags || []).map(t => `[${t}]`).join(' '), { size: 15, fill: pal.sq[3], frac: 0.35 });
  return c;
}

function linkBtn(pal, l, i) {
  const c = card(300, 110, pal, l.label);
  c.add(`<rect x="8" y="8" width="284" height="94" rx="14" fill="none" stroke="${pal.sq[3]}" stroke-width="2"/>`);
  c.group(0.05 + i * 0.06, 'pop', logoPath(34, 31, 48, l.icon || l.label, pal.sq[4]));
  c.text(100, 66, trunc(l.label, 11), { size: 24, frac: 0.1 + i * 0.06 });
  return c;
}

function footer(pal) {
  const c = card(1280, 190, pal, 'git push origin main');
  c.text(40, 56, '$ git push origin main', { size: 26, frac: 0 });
  for (let i = 0; i < 40; i++) c.sq(60 + i * 29, 84, 22, pal.sq[3], 0.1 + (i / 40) * 0.35);
  c.text(40, 160, 'Everything up-to-date', { size: 24, fill: pal.sq[4], frac: 0.6 });
  return c;
}

// ---------- build ----------
const names = ['header', 'about', 'stack', 'stats', 'languages', 'streak', 'projects-title', 'footer'];
for (const pal of [PAL.light, PAL.dark]) {
  await (await header(pal)).build('header');
  await about(pal).build('about');
  if (cfg.stack?.length) await stack(pal).build('stack');
  await stats(pal).build('stats', true);
  await languages(pal).build('languages', true);
  await streak(pal).build('streak', true);
  if (cfg.projects?.length) {
    await projectsTitle(pal).build('projects-title');
    for (const [i, p] of cfg.projects.slice(0, 4).entries()) await project(pal, p, i).build(`project-${i}`);
  }
  for (const [i, l] of cfg.links.slice(0, 4).entries()) await linkBtn(pal, l, i).build(`link-${i}`);
  await footer(pal).build('footer');
}

// ---------- README + preview ----------
function layout(img) {
  const half = (a, b) => `<p align="center">${a} ${b}</p>`;
  const pr = cfg.projects.slice(0, 4);
  const lk = cfg.links.slice(0, 4);
  const projImg = i => `<a href="${esc(pr[i].url)}">${img(`project-${i}`, '49%', pr[i].name)}</a>`;
  const out = [
    `<p align="center">${img('header', '100%', `${cfg.username} profile header`)}</p>`,
    `<p align="center">${img('about', '100%', 'About me as a git log')}</p>`,
    ...(cfg.stack?.length ? [`<p align="center">${img('stack', '100%', 'My stack')}</p>`] : []),
    half(img('stats', '49%', 'GitHub stats'), img('languages', '49%', 'Top languages')),
    `<p align="center">${img('streak', '100%', 'Contribution streak')}</p>`
  ];
  if (pr.length) {
    out.push(`<p align="center">${img('projects-title', '100%', 'Projects')}</p>`);
    for (let i = 0; i < pr.length; i += 2) out.push(half(projImg(i), pr[i + 1] ? projImg(i + 1) : ''));
  }
  out.push(`<p align="center">${lk.map((l, i) => `<a href="${esc(l.url)}">${img(`link-${i}`, '23%', l.label)}</a>`).join(' ')}</p>`);
  out.push(`<p align="center">${img('footer', '100%', 'git push origin main, everything up-to-date')}</p>`);
  return out.join('\n');
}
const picture = (n, w, alt) => `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${n}-dark.svg"><img src="profile/cards/${n}-light.svg" alt="${esc(alt)}" width="${w}"></picture>`;
fs.writeFileSync(path.join(repo, 'README.md'), layout(picture) + '\n');

const plain = mode => (n, w, alt) => `<img src="cards/${n}-${mode}.svg" alt="${esc(alt)}" width="${w}">`;
fs.writeFileSync(path.join(root, 'preview.html'), `<!doctype html><meta charset="utf-8"><title>Preview</title><style>body{margin:0;font:14px sans-serif}section{padding:24px 0}.wrap{width:888px;margin:0 auto}.light{background:#fff;color:#000}.dark{background:#0d1117;color:#fff}p{margin:6px 0}img{vertical-align:top}</style>
<section class="light"><div class="wrap"><h3>Light</h3>${layout(plain('light'))}</div></section>
<section class="dark"><div class="wrap"><h3>Dark</h3>${layout(plain('dark'))}</div></section>`);

console.log(`Done. ${sample ? 'Used SAMPLE data. ' : ''}Cards in profile/cards/, preview at profile/preview.html`);
