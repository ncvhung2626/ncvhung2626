// Shared SVG helpers: theme, colour ramps, delay classes, font embedding, card shell.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import subsetFont from 'subset-font';

const require = createRequire(import.meta.url);

export const FULL = 1280;
export const HALF = 630;
export const BUTTON = 296;
export const FONT = 'JBM, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
export const CHAR = 0.6; // JetBrains Mono advance width, in em

export const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const textWidth = (s, size) => String(s).length * size * CHAR;
export const r1 = (n) => Math.round(n * 100) / 100;

// ---------- colour ----------
const hex2rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgb2hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
export function mix(a, b, t) {
  const A = hex2rgb(a);
  const B = hex2rgb(b);
  return rgb2hex(A.map((v, i) => v + (B[i] - v) * t));
}
/** n evenly spaced colours along a piecewise-linear ramp of stops. */
export function ramp(stops, n) {
  if (n === 1) return [stops[stops.length - 1]];
  const out = [];
  for (let i = 0; i < n; i++) {
    const p = (i / (n - 1)) * (stops.length - 1);
    const k = Math.min(Math.floor(p), stops.length - 2);
    out.push(mix(stops[k], stops[k + 1], p - k));
  }
  return out;
}

export function theme(config, mode) {
  const c = config.colors[mode];
  const sq = c.squares;
  return {
    mode,
    ...c,
    sq,
    empty: sq[0],
    accent: sq[3],
    // non-empty shades, ordered from "faint" to "strong" for this mode
    strong: sq.slice(1),
  };
}

// ---------- seeded random ----------
export function rng(seedText) {
  let h = 1779033703 ^ seedText.length;
  for (let i = 0; i < seedText.length; i++) {
    h = Math.imul(h ^ seedText.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- animation ----------
/**
 * Every card loops on one cycle. Elements get a keyframe class (pop, fade, ...) plus a delay class.
 * fill-mode "both" keeps an element at its first keyframe (hidden) until its delay has passed,
 * so the card builds in a ripple; the un-animated state is always the finished card.
 */
export class Anim {
  constructor(cycle) {
    this.cycle = cycle;
    this.delays = new Map();
    this.extra = [];
  }
  /** class name for a delay in seconds (rounded to 10 ms) */
  d(seconds) {
    const cs = Math.max(0, Math.round(seconds * 100));
    const name = `d${cs}`;
    this.delays.set(name, cs);
    return name;
  }
  add(css) {
    this.extra.push(css);
  }
  css() {
    const T = this.cycle;
    const delays = [...this.delays.entries()]
      .sort((a, b) => a[1] - b[1])
      .map(([n, cs]) => `.${n}{animation-delay:${cs / 100}s}`)
      .join('');
    return `
.a{transform-box:fill-box;transform-origin:center;animation-duration:${T}s;animation-iteration-count:infinite;animation-fill-mode:both;animation-timing-function:ease-out}
.pop{animation-name:pop}.fade{animation-name:fade}.rise{animation-name:rise}.drop{animation-name:drop}.flip{animation-name:flip}
@keyframes pop{0%{opacity:0;transform:scale(0)}3%{opacity:1;transform:scale(1.3)}5%{transform:scale(1)}88%{opacity:1;transform:scale(1)}93%{opacity:0;transform:scale(.3)}100%{opacity:0;transform:scale(0)}}
@keyframes fade{0%{opacity:0}5%{opacity:1}88%{opacity:1}93%{opacity:0}100%{opacity:0}}
@keyframes rise{0%{opacity:0;transform:translateY(12px)}5%{opacity:1;transform:translateY(0)}88%{opacity:1;transform:translateY(0)}93%{opacity:0;transform:translateY(-6px)}100%{opacity:0}}
@keyframes drop{0%{opacity:0;transform:translateY(-70px)}4%{opacity:1;transform:translateY(0)}5%{transform:translateY(-3px)}6%{transform:translateY(0)}88%{opacity:1;transform:translateY(0)}93%{opacity:0;transform:translateY(0)}100%{opacity:0}}
@keyframes flip{0%{opacity:0;transform:scaleX(0)}2%{opacity:1}5%{transform:scaleX(1)}88%{opacity:1;transform:scaleX(1)}93%{opacity:0;transform:scaleX(0)}100%{opacity:0;transform:scaleX(0)}}
${this.extra.join('\n')}
${delays}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}`;
  }
}

// ---------- font ----------
const fontFiles = {
  400: require.resolve('@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2'),
  700: require.resolve('@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2'),
};
const fontCache = {};
async function fontBuffer(weight) {
  fontCache[weight] ??= await readFile(fontFiles[weight]);
  return fontCache[weight];
}
const unescape = (s) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

/** Collect the characters used by <text> elements, split by weight. */
function usedText(body) {
  const sets = { 400: new Set(), 700: new Set() };
  const re = /<text\b([^>]*)>([\s\S]*?)<\/text>/g;
  let m;
  while ((m = re.exec(body))) {
    const outerBold = /font-weight="700"/.test(m[1]);
    // tspans may switch weight
    const inner = m[2];
    const parts = inner.split(/(<tspan\b[^>]*>[\s\S]*?<\/tspan>)/);
    for (const part of parts) {
      const t = /^<tspan\b([^>]*)>([\s\S]*?)<\/tspan>$/.exec(part);
      const bold = t ? (/font-weight="700"/.test(t[1]) ? true : /font-weight="400"/.test(t[1]) ? false : outerBold) : outerBold;
      const txt = unescape((t ? t[2] : part).replace(/<[^>]+>/g, ''));
      for (const ch of txt) sets[bold ? 700 : 400].add(ch);
    }
  }
  return sets;
}

async function fontFaces(body) {
  const sets = usedText(body);
  let css = '';
  for (const w of [400, 700]) {
    if (!sets[w].size) continue;
    const sub = await subsetFont(await fontBuffer(w), [...sets[w]].join(''), { targetFormat: 'woff2' });
    css += `@font-face{font-family:JBM;font-weight:${w};src:url(data:font/woff2;base64,${sub.toString('base64')}) format("woff2")}`;
  }
  return css;
}

// ---------- shell ----------
export async function card({ w, h, t, anim, title, desc, body, sample = false }) {
  const sampleTag = sample
    ? `<g class="a fade ${anim.d(0)}"><rect x="${w - 150}" y="18" width="128" height="28" rx="4" fill="none" stroke="${t.muted}" stroke-dasharray="4 3"/><text x="${w - 86}" y="37" font-size="15" text-anchor="middle" fill="${t.muted}">Sample data</text></g>`
    : '';
  const inner = `<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="10" fill="${t.card}" stroke="${t.border}" stroke-width="2"/>${body}${sampleTag}`;
  const fonts = await fontFaces(inner);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-labelledby="t d" font-family="${FONT}">
<title id="t">${esc(title)}</title>
<desc id="d">${esc(desc)}</desc>
<style>${fonts}
text{font-family:${FONT}}${anim.css()}</style>
${inner}
</svg>
`;
}

/** Terminal-style title: three little squares and a prompt line. */
export function prompt(t, anim, x, y, cmd, size = 20) {
  const sq = [t.sq[2], t.sq[3], t.sq[4]]
    .map((c, i) => `<rect class="a pop ${anim.d(i * 0.08)}" x="${x + i * 18}" y="${y - 12}" width="12" height="12" rx="2" fill="${c}"/>`)
    .join('');
  return `${sq}<text class="a fade ${anim.d(0.2)}" x="${x + 66}" y="${y}" font-size="${size}" fill="${t.muted}"><tspan fill="${t.accent}" font-weight="700">$</tspan> ${esc(cmd)}</text>`;
}

/** Wrap text to a max number of characters per line. */
export function wrap(text, maxChars, maxLines) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    if (!cur) cur = w;
    else if ((cur + ' ' + w).length <= maxChars) cur += ' ' + w;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    let last = kept[maxLines - 1];
    while (last.length + 1 > maxChars) last = last.slice(0, -1);
    kept[maxLines - 1] = last.replace(/[\s,.;:]+$/, '') + '…';
    return kept;
  }
  return lines;
}
