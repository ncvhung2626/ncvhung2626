// The cards. Each function returns { file, w, h, svg(mode) } pieces assembled by render.mjs.
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { Anim, BUTTON, FULL, HALF, card, esc, prompt, r1, ramp, rng, textWidth, wrap } from './svg.mjs';
import { pixelText } from './pixel-font.mjs';
import { icon } from './icons.mjs';

const fmt = (n) => Number(n).toLocaleString('en-US');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const niceDate = (iso) => (iso ? `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}, ${iso.slice(0, 4)}` : '');
const range = (s) => (s.length ? (s.start === s.end ? niceDate(s.start) : `${niceDate(s.start)} - ${niceDate(s.end)}`) : 'no streak yet');

// =====================================================================
// 1. Header
// =====================================================================
/** Turn the photo into a grid of quantised brightness levels; null = background (sky). */
export async function photoGrid(config, photoPath) {
  const { crop, grid } = config.photo;
  const S = grid * 6;
  const { data } = await sharp(photoPath)
    .extract(crop)
    .resize(S, S, { fit: 'fill' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const cells = [];
  for (let gy = 0; gy < grid; gy++) {
    for (let gx = 0; gx < grid; gx++) {
      let sky = 0;
      let lum = 0;
      let n = 0;
      for (let y = gy * 6; y < gy * 6 + 6; y++) {
        for (let x = gx * 6; x < gx * 6 + 6; x++) {
          const i = (y * S + x) * 3;
          const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
          // plain sky: clearly blue and fairly bright
          if (b > 120 && b - r > 35 && b >= g) sky++;
          else {
            lum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
            n++;
          }
        }
      }
      cells.push(sky > 18 || n === 0 ? null : lum / n);
    }
  }
  // Equalise the person's brightness into 7 levels so the face keeps its detail.
  const sorted = cells.filter((v) => v !== null).sort((a, b) => a - b);
  const q = (v) => {
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (sorted[m] < v) lo = m + 1;
      else hi = m;
    }
    return Math.min(6, Math.floor((lo / sorted.length) * 7));
  };
  return { grid, levels: cells.map((v) => (v === null ? null : q(v))) };
}

export async function header({ config, photo, t }) {
  const w = FULL;
  const h = 420;
  const anim = new Anim(config.animation.cycleSeconds);
  const parts = [];

  // --- photo: 7 shades, flipped per mode so dark stays dark
  const shades7 = ramp(t.strong, 7); // faint -> strong
  const px = 40;
  const py = 30;
  const cell = 360 / photo.grid;
  const size = r1(cell * 0.84);
  photo.levels.forEach((lv, i) => {
    const gx = i % photo.grid;
    const gy = Math.floor(i / photo.grid);
    const fill = lv === null ? t.empty : t.mode === 'light' ? shades7[6 - lv] : shades7[lv];
    const delay = (gx + gy) * 0.026;
    parts.push(
      `<rect class="a pop ${anim.d(delay)}" x="${r1(px + gx * cell)}" y="${r1(py + gy * cell)}" width="${size}" height="${size}" rx="1.6" fill="${fill}"/>`,
    );
  });

  // --- name on a contribution graph
  const x0 = 450;
  const areaW = 790;
  const name = pixelText(config.name);
  const pad = 2;
  const cols = name.width + pad * 2;
  const rows = 9;
  const c = Math.min(16, areaW / cols);
  const s = r1(c * 0.8);
  const gy0 = 92;
  const on = new Set(name.pixels.map((p) => `${p.col + pad},${p.row + 1}`));
  const rand = rng(config.username + ':header');
  const lit = t.accent;
  const levelColors = t.sq;
  // keyframes: random colour -> lit (name) or empty (rest), back to random before the next cycle
  for (let k = 0; k < 5; k++) {
    anim.add(
      `@keyframes on${k}{0%,9%{fill:${levelColors[k]}}12%{fill:${lit}}89%{fill:${lit}}94%,100%{fill:${levelColors[k]}}}` +
        `@keyframes off${k}{0%,9%{fill:${levelColors[k]}}13%{fill:${t.empty}}89%{fill:${t.empty}}94%,100%{fill:${levelColors[k]}}}` +
        `.on${k}{animation-name:on${k}}.off${k}{animation-name:off${k}}`,
    );
  }
  const clip = [];
  for (let col = 0; col < cols; col++) {
    for (let row = 0; row < rows; row++) {
      const k = Math.floor(rand() * rand() * 5);
      const isOn = on.has(`${col},${row}`);
      const x = r1(x0 + col * c);
      const y = r1(gy0 + row * c);
      const delay = (col / cols) * 1.8;
      parts.push(
        `<rect class="a ${isOn ? 'on' : 'off'}${k} ${anim.d(delay)}" x="${x}" y="${y}" width="${s}" height="${s}" rx="2" fill="${isOn ? lit : t.empty}"/>`,
      );
      if (isOn) clip.push(`<rect x="${x}" y="${y}" width="${s}" height="${s}" rx="2"/>`);
    }
  }
  // soft light sweeping across the lit squares
  const gw = cols * c;
  anim.add(
    `@keyframes sweep{0%,24%{transform:translateX(0);opacity:0}26%{opacity:1}44%{transform:translateX(${r1(gw + 260)}px);opacity:1}45%,100%{transform:translateX(${r1(gw + 260)}px);opacity:0}}.sweep{animation:sweep ${anim.cycle}s linear infinite}`,
  );
  parts.push(
    `<defs><linearGradient id="glow" x1="0" x2="1"><stop offset="0" stop-color="#FFFFFF" stop-opacity="0"/><stop offset=".5" stop-color="#FFFFFF" stop-opacity="${t.mode === 'light' ? 0.6 : 0.45}"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/></linearGradient><clipPath id="name">${clip.join('')}</clipPath></defs>`,
    `<g clip-path="url(#name)"><rect class="sweep" x="${x0 - 220}" y="${gy0}" width="200" height="${r1(rows * c)}" fill="url(#glow)" opacity="0"/></g>`,
  );

  // --- labels
  const legendY = r1(gy0 + rows * c + 30);
  parts.push(
    `<text class="a fade ${anim.d(0)}" x="${x0}" y="62" font-size="20" fill="${t.muted}"><tspan fill="${t.accent}" font-weight="700">$</tspan> whoami</text>`,
  );
  const legend = ['Less', ...t.sq.map((col, i) => `<rect x="${x0 + 60 + i * 20}" y="${legendY - 13}" width="14" height="14" rx="2" fill="${col}"/>`), 'More'];
  parts.push(
    `<g class="a fade ${anim.d(0.2)}"><text x="${x0}" y="${legendY}" font-size="15" fill="${t.muted}">Less</text>${legend.slice(1, 6).join('')}<text x="${x0 + 168}" y="${legendY}" font-size="15" fill="${t.muted}">More</text></g>`,
  );
  parts.push(
    `<text class="a rise ${anim.d(1.9)}" x="${x0}" y="${legendY + 72}" font-size="44" font-weight="700" fill="${t.text}">${esc(config.role)}</text>`,
    `<g class="a rise ${anim.d(2.2)}"><rect x="${x0}" y="${legendY + 100}" width="14" height="14" rx="2" fill="${t.accent}"/><text x="${x0 + 26}" y="${legendY + 113}" font-size="22" fill="${t.muted}">${esc(config.location)}  ·  @${esc(config.username)}</text></g>`,
  );

  return card({
    w,
    h,
    t,
    anim,
    title: `${config.name} - ${config.role}`,
    desc: `Pixel portrait of ${config.name} and the name drawn on a contribution graph. ${config.role}, ${config.location}.`,
    body: parts.join('\n'),
  });
}

// =====================================================================
// 2. About: git log --graph
// =====================================================================
export async function about({ config, t }) {
  const anim = new Anim(config.animation.cycleSeconds);
  const items = config.about;
  const lineH = 56;
  const top = 108;
  const h = top + items.length * lineH + 10;
  const w = FULL;
  const parts = [prompt(t, anim, 40, 56, 'git log --graph --oneline --decorate')];
  const gx = 56;
  const firstY = top;
  const lastY = top + (items.length - 1) * lineH;
  const len = lastY - firstY + 1;
  anim.add(
    `@keyframes draw{0%{stroke-dashoffset:${len}}3%{stroke-dashoffset:${len}}${r1(3 + (items.length * 0.45 * 100) / anim.cycle)}%{stroke-dashoffset:0}88%{stroke-dashoffset:0;opacity:1}93%,100%{stroke-dashoffset:0;opacity:0}}.draw{stroke-dasharray:${len};animation:draw ${anim.cycle}s linear infinite both}`,
  );
  if (items.length > 1)
    parts.push(`<path class="draw" d="M${gx} ${firstY} V${lastY}" stroke="${t.sq[3]}" stroke-width="4" fill="none"/>`);
  items.forEach((it, i) => {
    const y = top + i * lineH;
    const hash = createHash('sha1').update(it.message).digest('hex').slice(0, 7);
    const delay = 0.3 + i * 0.45;
    const deco = i === 0 ? `<tspan fill="${t.accent}" font-weight="700">(HEAD -&gt; main)</tspan> ` : '';
    // room between the hash (x=92) and the date column, 13.2px per character at 22px
    const maxChars = Math.floor((1150 - gx - 36) / 13.2) - 8 - (i === 0 ? 15 : 0);
    const msg = it.message.length > maxChars ? it.message.slice(0, maxChars - 1) + '…' : it.message;
    parts.push(
      `<rect class="a pop ${anim.d(delay)}" x="${gx - 9}" y="${y - 9}" width="18" height="18" rx="3" fill="${i === 0 ? t.accent : t.sq[2]}" stroke="${t.card}" stroke-width="3"/>`,
      `<g class="a rise ${anim.d(delay + 0.1)}"><text x="${gx + 36}" y="${y + 8}" font-size="22" fill="${t.text}"><tspan fill="${t.sq[4]}" font-weight="700">${hash}</tspan> ${deco}${esc(msg)}</text>` +
        `<text x="${w - 40}" y="${y + 8}" font-size="20" text-anchor="end" fill="${t.muted}">${esc(it.date)}</text></g>`,
    );
  });
  return card({
    w,
    h,
    t,
    anim,
    title: 'About me, as a git log',
    desc: items.map((it) => `${it.date}: ${it.message}`).join('. '),
    body: parts.join('\n'),
  });
}

// =====================================================================
// 3. Stack
// =====================================================================
export async function stack({ config, t }) {
  const anim = new Anim(config.animation.cycleSeconds);
  const items = config.stack;
  const perRow = 8;
  const tile = 136;
  const gap = 16;
  const top = 88;
  const rows = Math.ceil(items.length / perRow);
  const w = FULL;
  const h = top + rows * (tile + gap) + 24;
  const parts = [prompt(t, anim, 40, 56, 'ls ~/stack')];
  items.forEach((it, i) => {
    const x = 40 + (i % perRow) * (tile + gap);
    const y = top + Math.floor(i / perRow) * (tile + gap);
    const fs = it.name.length > 10 ? 15 : 17;
    parts.push(
      `<g class="a flip ${anim.d(0.2 + i * 0.14)}">` +
        `<rect x="${x}" y="${y}" width="${tile}" height="${tile}" rx="8" fill="${t.empty}" stroke="${t.border}" stroke-width="2"/>` +
        `<rect x="${x + tile - 20}" y="${y + 8}" width="10" height="10" rx="2" fill="${t.sq[1 + (i % 4)]}"/>` +
        icon(it.icon, x + tile / 2 - 26, y + 26, 52, t.text) +
        `<text x="${x + tile / 2}" y="${y + tile - 20}" font-size="${fs}" text-anchor="middle" fill="${t.text}">${esc(it.name)}</text></g>`,
    );
  });
  return card({ w, h, t, anim, title: 'Tech stack', desc: items.map((i) => i.name).join(', '), body: parts.join('\n') });
}

// =====================================================================
// 4. Stats towers (log scale)
// =====================================================================
export async function stats({ config, data, t }) {
  const anim = new Anim(config.animation.cycleSeconds);
  const w = HALF;
  const h = 400;
  const s = data.stats;
  const items = [
    ['commits', s.commits],
    ['PRs', s.pullRequests],
    ['issues', s.issues],
    ['stars', s.stars],
    ['repos', s.repos],
  ];
  const MAXB = 10;
  const max = Math.max(1, ...items.map((i) => i[1]));
  const blocks = (v) => (v <= 0 ? 0 : Math.max(1, Math.round((MAXB * Math.log10(v + 1)) / Math.log10(max + 1))));
  const parts = [prompt(t, anim, 32, 52, 'git stats --all-time')];
  const base = 316;
  const b = 16;
  const g = 3;
  const colW = (w - 64) / items.length;
  items.forEach(([label, v], ci) => {
    const cx = 32 + colW * ci + colW / 2;
    const n = blocks(v);
    const left = cx - (3 * (b + g) - g) / 2;
    for (let row = 0; row < n; row++) {
      const shade = t.strong[Math.min(3, Math.floor((row / MAXB) * 4))];
      for (let k = 0; k < 3; k++) {
        parts.push(
          `<rect class="a drop ${anim.d(0.3 + ci * 0.22 + row * 0.09 + k * 0.02)}" x="${r1(left + k * (b + g))}" y="${base - (row + 1) * (b + g)}" width="${b}" height="${b}" rx="2.5" fill="${shade}"/>`,
        );
      }
    }
    const topY = base - n * (b + g) - 12;
    parts.push(
      `<text class="a rise ${anim.d(0.4 + ci * 0.22 + n * 0.09)}" x="${r1(cx)}" y="${topY}" font-size="24" font-weight="700" text-anchor="middle" fill="${t.text}">${fmt(v)}</text>`,
      `<rect x="${r1(cx - colW / 2 + 8)}" y="${base + 1}" width="${r1(colW - 16)}" height="3" rx="1.5" fill="${t.border}"/>`,
      `<text x="${r1(cx)}" y="${base + 32}" font-size="17" text-anchor="middle" fill="${t.muted}">${label}</text>`,
    );
  });
  parts.push(
    `<text x="${w - 32}" y="${h - 18}" font-size="13" text-anchor="end" fill="${t.muted}">log scale · ${fmt(s.followers)} follower${s.followers === 1 ? '' : 's'}</text>`,
  );
  return card({
    w,
    h,
    t,
    anim,
    sample: data.sample,
    title: 'GitHub stats',
    desc: `${data.sample ? 'Sample data. ' : ''}${items.map(([l, v]) => `${fmt(v)} ${l}`).join(', ')}, ${fmt(s.followers)} followers.`,
    body: parts.join('\n'),
  });
}

// =====================================================================
// 5. Languages: 10x10 grid, 1 square = 1%
// =====================================================================
export function languageShares(langs, top = 5) {
  const total = langs.reduce((s, l) => s + l.size, 0);
  if (!total) return [];
  let list = langs.slice(0, top).map((l) => ({ name: l.name, size: l.size }));
  const rest = langs.slice(top).reduce((s, l) => s + l.size, 0);
  if (rest > 0) list.push({ name: 'Other', size: rest });
  // largest remainder so the squares add up to exactly 100
  const exact = list.map((l) => (l.size / total) * 100);
  const floor = exact.map(Math.floor);
  let left = 100 - floor.reduce((a, b) => a + b, 0);
  exact
    .map((v, i) => [v - floor[i], i])
    .sort((a, b) => b[0] - a[0])
    .forEach(([, i]) => {
      if (left > 0) {
        floor[i]++;
        left--;
      }
    });
  list = list.map((l, i) => ({ ...l, pct: floor[i], exact: exact[i] })).filter((l) => l.pct > 0);
  return list;
}

export async function languages({ config, data, t }) {
  const anim = new Anim(config.animation.cycleSeconds);
  const w = HALF;
  const h = 400;
  const shares = languageShares(data.languages);
  const colors = ramp([...t.strong].reverse(), Math.max(shares.length, 2)); // strong -> faint
  const parts = [prompt(t, anim, 32, 52, 'linguist --breakdown')];
  const cell = 24;
  const gx = 40;
  const gy = 92;
  let idx = 0;
  shares.forEach((l, li) => {
    for (let k = 0; k < l.pct; k++, idx++) {
      const x = gx + (idx % 10) * cell;
      const y = gy + Math.floor(idx / 10) * cell;
      parts.push(`<rect class="a pop ${anim.d(0.2 + idx * 0.022)}" x="${x}" y="${y}" width="20" height="20" rx="3" fill="${colors[li]}"/>`);
    }
  });
  for (; idx < 100; idx++) {
    parts.push(`<rect x="${gx + (idx % 10) * cell}" y="${gy + Math.floor(idx / 10) * cell}" width="20" height="20" rx="3" fill="${t.empty}"/>`);
  }
  const lx = 316;
  shares.forEach((l, li) => {
    const y = 104 + li * 38;
    parts.push(
      `<g class="a rise ${anim.d(0.3 + li * 0.25)}"><rect x="${lx}" y="${y - 2}" width="18" height="18" rx="3" fill="${colors[li]}"/>` +
        `<text x="${lx + 30}" y="${y + 13}" font-size="19" fill="${t.text}">${esc(l.name)}</text>` +
        `<text x="${w - 32}" y="${y + 13}" font-size="19" font-weight="700" text-anchor="end" fill="${t.text}">${l.exact.toFixed(1)}%</text></g>`,
    );
  });
  parts.push(`<text x="${gx}" y="${h - 18}" font-size="13" fill="${t.muted}">1 square = 1% of code in public repos</text>`);
  return card({
    w,
    h,
    t,
    anim,
    sample: data.sample,
    title: 'Most used languages',
    desc: `${data.sample ? 'Sample data. ' : ''}${shares.map((l) => `${l.name} ${l.exact.toFixed(1)}%`).join(', ')}.`,
    body: parts.join('\n'),
  });
}

// =====================================================================
// 6. Streak: the year graph + the longest streak lighting up
// =====================================================================
export async function streak({ config, data, t }) {
  const anim = new Anim(config.animation.cycleSeconds);
  const w = FULL;
  const h = 300;
  const weeks = data.calendar.weeks;
  const cell = 15;
  const sz = 12;
  const gx = 64;
  const gy = 104;
  const parts = [prompt(t, anim, 40, 52, 'git log --since="1 year" | streak')];
  const { longest, current } = data.streaks;
  const inLongest = (d) => longest.length && d.date >= longest.start && d.date <= longest.end;
  const lit = [];
  let lastMonth = -1;
  weeks.forEach((week, wi) => {
    const x = gx + wi * cell;
    week.forEach((d) => {
      const dow = new Date(d.date + 'T00:00:00Z').getUTCDay();
      const y = gy + dow * cell;
      parts.push(`<rect class="a pop ${anim.d(wi * 0.028)}" x="${x}" y="${y}" width="${sz}" height="${sz}" rx="2" fill="${t.sq[d.level]}"/>`);
      if (inLongest(d)) lit.push({ x, y, date: d.date });
    });
    const m = Number(week[0].date.slice(5, 7)) - 1;
    if (m !== lastMonth && wi < weeks.length - 2) {
      if (lastMonth !== -1 || week[0].date.slice(8, 10) <= '07')
        parts.push(`<text x="${x}" y="${gy - 10}" font-size="13" fill="${t.muted}">${MONTHS[m]}</text>`);
      lastMonth = m;
    }
  });
  ['Mon', 'Wed', 'Fri'].forEach((l, i) =>
    parts.push(`<text x="${gx - 8}" y="${gy + (1 + i * 2) * cell + 10}" font-size="12" text-anchor="end" fill="${t.muted}">${l}</text>`),
  );
  const step = lit.length ? Math.min(0.14, 2.6 / lit.length) : 0;
  lit.sort((a, b) => a.date.localeCompare(b.date)).forEach((p, i) => {
    parts.push(
      `<rect class="a pop ${anim.d(1.7 + i * step)}" x="${p.x - 1.5}" y="${p.y - 1.5}" width="${sz + 3}" height="${sz + 3}" rx="3" fill="${t.sq[4]}" stroke="${t.text}" stroke-width="1.5"/>`,
    );
  });
  const graphEnd = gx + weeks.length * cell;
  const legendY = gy + 7 * cell + 34;
  parts.push(
    `<g><text x="${gx}" y="${legendY}" font-size="14" fill="${t.muted}">Less</text>${t.sq
      .map((c, i) => `<rect x="${gx + 46 + i * 18}" y="${legendY - 12}" width="13" height="13" rx="2" fill="${c}"/>`)
      .join('')}<text x="${gx + 46 + 5 * 18 + 6}" y="${legendY}" font-size="14" fill="${t.muted}">More</text>` +
      `<rect x="${gx + 230}" y="${legendY - 13}" width="15" height="15" rx="3" fill="${t.sq[4]}" stroke="${t.text}" stroke-width="1.5"/><text x="${gx + 254}" y="${legendY}" font-size="14" fill="${t.muted}">longest streak</text></g>`,
  );
  // right panel
  const px = Math.max(graphEnd + 40, 900);
  const since = data.firstYear ? `since ${data.firstYear}` : 'all time';
  const blocks = [
    [fmt(data.totalContributions), 'total contributions', since],
    [`${current.length} day${current.length === 1 ? '' : 's'}`, 'current streak', range(current)],
    [`${longest.length} day${longest.length === 1 ? '' : 's'}`, 'longest streak', range(longest)],
  ];
  blocks.forEach(([big, label, sub], i) => {
    const y = 90 + i * 66;
    parts.push(
      `<g class="a rise ${anim.d(0.4 + i * 0.3)}"><rect x="${px}" y="${y - 20}" width="6" height="52" rx="2" fill="${t.sq[2 + i > 4 ? 4 : 2 + i]}"/>` +
        `<text x="${px + 20}" y="${y}" font-size="24" font-weight="700" fill="${t.text}">${esc(big)} <tspan font-size="16" font-weight="400" fill="${t.muted}">${label}</tspan></text>` +
        `<text x="${px + 20}" y="${y + 26}" font-size="15" fill="${t.muted}">${esc(sub)}</text></g>`,
    );
  });
  return card({
    w,
    h,
    t,
    anim,
    sample: data.sample,
    title: 'Contribution streak',
    desc: `${data.sample ? 'Sample data. ' : ''}${fmt(data.totalContributions)} total contributions ${since}. Current streak ${current.length} days (${range(current)}). Longest streak ${longest.length} days (${range(longest)}).`,
    body: parts.join('\n'),
  });
}

// =====================================================================
// 7. Projects
// =====================================================================
export async function projectsHeading({ config, t }) {
  const anim = new Anim(config.animation.cycleSeconds);
  const w = FULL;
  const h = 96;
  const parts = [prompt(t, anim, 40, 58, 'ls ~/projects --pinned', 22)];
  const n = 24;
  for (let i = 0; i < n; i++) {
    const x = w - 40 - (n - i) * 18;
    parts.push(`<rect class="a pop ${anim.d(0.2 + i * 0.05)}" x="${x}" y="40" width="14" height="14" rx="2" fill="${t.sq[1 + ((i * 7) % 4)]}"/>`);
  }
  return card({ w, h, t, anim, title: 'Projects', desc: `${config.projects.length} featured projects`, body: parts.join('\n') });
}

export async function project({ config, data, t, p, index }) {
  const anim = new Anim(config.animation.cycleSeconds);
  const w = HALF;
  const h = 220;
  const live = data.projects?.[p.repo];
  const language = live?.language ?? p.language;
  const langColor = live?.languageColor ?? config.languageColors[language] ?? t.accent;
  const parts = [];
  // a row of squares in the corner that builds in
  for (let i = 0; i < 8; i++) {
    parts.push(`<rect class="a pop ${anim.d(index * 0.15 + i * 0.06)}" x="${w - 40 - (8 - i) * 16}" y="30" width="12" height="12" rx="2" fill="${t.sq[1 + ((i + index) % 4)]}"/>`);
  }
  parts.push(
    `<g class="a rise ${anim.d(0.2 + index * 0.15)}"><rect x="32" y="26" width="20" height="20" rx="4" fill="${t.accent}"/>` +
      `<text x="64" y="44" font-size="24" font-weight="700" fill="${t.text}">${esc(p.name)}</text></g>`,
  );
  // real star count, bottom right, only when there are some
  if (live && live.stars > 0) {
    parts.push(`<text class="a fade ${anim.d(1.1 + index * 0.15)}" x="${w - 32}" y="${h - 30}" font-size="15" text-anchor="end" fill="${t.muted}">${fmt(live.stars)} star${live.stars === 1 ? '' : 's'}</text>`);
  }
  const lines = wrap(p.description, 52, 3);
  lines.forEach((l, i) =>
    parts.push(`<text class="a fade ${anim.d(0.5 + index * 0.15 + i * 0.12)}" x="32" y="${92 + i * 26}" font-size="18" fill="${t.muted}">${esc(l)}</text>`),
  );
  const by = h - 30;
  let tx = 32;
  const footer = [
    `<rect x="${tx}" y="${by - 13}" width="14" height="14" rx="3" fill="${langColor}"/>`,
    `<text x="${tx + 22}" y="${by}" font-size="16" fill="${t.text}">${esc(language)}</text>`,
  ];
  tx += 22 + textWidth(language, 16) + 24;
  for (const tag of p.tags.slice(0, 3)) {
    const tw = textWidth(tag, 14) + 18;
    footer.push(
      `<rect x="${r1(tx)}" y="${by - 18}" width="${r1(tw)}" height="25" rx="4" fill="${t.empty}" stroke="${t.border}"/>`,
      `<text x="${r1(tx + 9)}" y="${by}" font-size="14" fill="${t.muted}">${esc(tag)}</text>`,
    );
    tx += tw + 10;
  }
  parts.push(`<g class="a rise ${anim.d(1 + index * 0.15)}">${footer.join('')}</g>`);
  return card({
    w,
    h,
    t,
    anim,
    title: p.name,
    desc: `${p.description} Language: ${language}. Tags: ${p.tags.join(', ')}.`,
    body: parts.join('\n'),
  });
}

// =====================================================================
// 8. Links
// =====================================================================
export async function link({ config, t, l, index }) {
  const anim = new Anim(config.animation.cycleSeconds);
  const w = BUTTON;
  const h = 96;
  const parts = [
    `<g class="a pop ${anim.d(0.2 + index * 0.18)}"><rect x="22" y="22" width="52" height="52" rx="8" fill="${t.empty}" stroke="${t.border}" stroke-width="2"/>${icon(l.icon, 33, 33, 30, t.accent)}</g>`,
    `<text class="a rise ${anim.d(0.4 + index * 0.18)}" x="92" y="56" font-size="23" font-weight="700" fill="${t.text}">${esc(l.label)}</text>`,
  ];
  for (let i = 0; i < 3; i++)
    parts.push(`<rect class="a pop ${anim.d(0.6 + index * 0.18 + i * 0.08)}" x="${w - 30}" y="${30 + i * 14}" width="10" height="10" rx="2" fill="${t.sq[2 + i]}"/>`);
  return card({ w, h, t, anim, title: l.label, desc: `${l.label}: ${l.url.replace(/^mailto:/, '')}`, body: parts.join('\n') });
}

// =====================================================================
// 9. Footer: git push
// =====================================================================
export async function footer({ config, t }) {
  const anim = new Anim(config.animation.cycleSeconds);
  const w = FULL;
  const h = 210;
  const cmd = 'git push origin main';
  const parts = [];
  const size = 24;
  const cx = 40;
  const cmdW = textWidth('$ ' + cmd, size);
  parts.push(`<text x="${cx}" y="58" font-size="${size}" fill="${t.text}"><tspan fill="${t.accent}" font-weight="700">$</tspan> ${cmd}</text>`);
  // typing: a card-coloured cover slides off the text in steps
  const steps = cmd.length + 2;
  anim.add(
    `@keyframes type{0%{transform:translateX(0)}12%{transform:translateX(${r1(cmdW + 4)}px)}100%{transform:translateX(${r1(cmdW + 4)}px)}}.type{animation:type ${anim.cycle}s steps(${steps},end) infinite both}`,
  );
  parts.push(`<rect class="type" x="${cx - 2}" y="30" width="${r1(cmdW + 30)}" height="40" fill="${t.card}" transform="translate(${r1(cmdW + 4)} 0)"/>`);
  // the cover's resting position (translated) sits past the text, so the finished card shows the text.
  const n = 48;
  const cell = 22;
  const by = 92;
  for (let i = 0; i < n; i++) {
    parts.push(
      `<rect x="${cx + i * cell}" y="${by}" width="18" height="18" rx="3" fill="${t.empty}"/>` +
        `<rect class="a pop ${anim.d(1.6 + i * 0.04)}" x="${cx + i * cell}" y="${by}" width="18" height="18" rx="3" fill="${t.strong[Math.min(3, Math.floor((i / n) * 4))]}"/>`,
    );
  }
  parts.push(
    `<text class="a fade ${anim.d(3.6)}" x="${cx + n * cell + 12}" y="${by + 16}" font-size="18" font-weight="700" fill="${t.text}">100%</text>`,
    `<text class="a rise ${anim.d(3.8)}" x="${cx}" y="${by + 70}" font-size="22" fill="${t.muted}">Everything up-to-date</text>`,
    `<text class="a fade ${anim.d(4)}" x="${w - 40}" y="${by + 70}" font-size="15" text-anchor="end" fill="${t.muted}">thanks for stopping by · ${esc(config.username)}</text>`,
  );
  return card({ w, h, t, anim, title: 'git push origin main', desc: 'git push origin main. Everything up-to-date.', body: parts.join('\n') });
}
