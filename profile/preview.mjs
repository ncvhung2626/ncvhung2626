// Local preview: serves the repo and shows README.md's cards in light and dark side by side,
// at GitHub's README width. Run: node profile/preview.mjs  ->  http://localhost:4173
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT || 4173);
const TYPES = { '.svg': 'image/svg+xml', '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg' };

async function page() {
  const readme = await readFile(join(root, 'README.md'), 'utf8');
  const body = readme.replace(/<!--[\s\S]*?-->/g, '');
  // Pick the light or dark source of each <picture>, like GitHub does with prefers-color-scheme.
  const pick = (mode) =>
    body.replace(/<picture>[\s\S]*?srcset="([^"]+)"[\s\S]*?<img src="([^"]+)"([^>]*)><\/picture>/g, (_, dark, light, attrs) =>
      `<img src="/${mode === 'dark' ? dark : light}"${attrs}>`,
    );
  return `<!doctype html><html><head><meta charset="utf-8"><title>Profile cards preview</title>
<style>
body{margin:0;font:14px -apple-system,Segoe UI,sans-serif;background:#888}
.bar{padding:10px 16px;background:#222;color:#eee}
.wrap{display:flex;gap:24px;padding:24px;justify-content:center;flex-wrap:wrap}
.col{width:830px;padding:24px;border-radius:6px;box-sizing:content-box}
.light{background:#fff;border:1px solid #d0d7de}.dark{background:#0d1117;border:1px solid #30363d}
.col h3{margin:0 0 12px;font-weight:600}.light h3{color:#1f2328}.dark h3{color:#e6edf3}
.col p{margin:0 0 8px}.col img{vertical-align:top}
</style></head><body>
<div class="bar">README preview at GitHub's README width (830px). Cards loop every few seconds. Reload after <code>npm run render</code>.</div>
<div class="wrap">
<div class="col light"><h3>Light</h3>${pick('light')}</div>
<div class="col dark"><h3>Dark</h3>${pick('dark')}</div>
</div></body></html>`;
}

createServer(async (req, res) => {
  try {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (url === '/' || url === '/index.html') {
      res.writeHead(200, { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-store' });
      return res.end(await page());
    }
    const file = normalize(join(root, url));
    if (!file.startsWith(root) || !/[\\/]profile[\\/](cards|assets)[\\/]/.test(file)) throw new Error('not allowed');
    const buf = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(buf);
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
}).listen(PORT, '127.0.0.1', () => console.log(`preview: http://localhost:${PORT}`));
