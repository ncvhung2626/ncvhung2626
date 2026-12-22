// Checks every card: well-formed SVG (parsed and rasterised by librsvg via sharp) and GitHub-safe
// (no scripts, no event handlers, no outside files). Writes PNG snapshots to profile/data/png/.
import { mkdir, readFile, readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const here = dirname(fileURLToPath(import.meta.url));
const dir = join(here, 'cards');
const pngDir = join(here, 'data', 'png');
await mkdir(pngDir, { recursive: true });

const files = (await readdir(dir)).filter((f) => f.endsWith('.svg')).sort();
let failed = 0;
for (const f of files) {
  const svg = await readFile(join(dir, f), 'utf8');
  const problems = [];
  if (!/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(svg)) problems.push('does not start with <svg xmlns=...>');
  if (/<script/i.test(svg)) problems.push('contains <script>');
  if (/\son[a-z]+\s*=/i.test(svg)) problems.push('contains an event handler attribute');
  if (/:hover/.test(svg)) problems.push('uses :hover');
  for (const m of svg.matchAll(/(?:href|src)\s*=\s*"([^"]*)"/g)) if (!m[1].startsWith('#') && !m[1].startsWith('data:')) problems.push(`outside reference ${m[1]}`);
  for (const m of svg.matchAll(/url\(([^)]*)\)/g)) if (!/^["']?(#|data:)/.test(m[1])) problems.push(`outside url(${m[1].slice(0, 40)})`);
  if (!/<title[ >]/.test(svg)) problems.push('missing <title>');
  if (!/prefers-reduced-motion/.test(svg)) problems.push('missing reduced-motion rule');
  if (!/@font-face/.test(svg)) problems.push('missing embedded font');
  // tag balance (cheap well-formedness check on top of librsvg)
  const open = (svg.match(/<[a-zA-Z][^>]*>/g) || []).filter((t) => !t.endsWith('/>')).length;
  const close = (svg.match(/<\/[a-zA-Z]+>/g) || []).length;
  if (open !== close) problems.push(`unbalanced tags (${open} open, ${close} close)`);
  try {
    const info = await sharp(Buffer.from(svg)).png().toFile(join(pngDir, f.replace(/\.svg$/, '.png')));
    if (!info.width) problems.push('rendered empty');
  } catch (err) {
    problems.push(`does not parse: ${err.message}`);
  }
  const kb = (Buffer.byteLength(svg) / 1024).toFixed(0);
  if (problems.length) {
    failed++;
    console.log(`FAIL ${f} (${kb} KB)\n  - ${problems.join('\n  - ')}`);
  } else console.log(`ok   ${f} (${kb} KB)`);
}
console.log(`\n${files.length - failed}/${files.length} cards valid`);
if (failed) process.exit(1);
