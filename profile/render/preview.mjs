import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { runBuild } from './build.mjs';
import { runValidation } from './validate.mjs';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8'
};

async function loadConfig() {
  const raw = await fs.readFile(path.resolve('profile/config.json'), 'utf8');
  return JSON.parse(raw);
}

async function startPreviewServer() {
  const config = await loadConfig();
  const host = config.preview?.host || '127.0.0.1';
  const port = Number(process.env.PORT || config.preview?.port || 4173);

  // Ensure cards are built before serving
  await runBuild();

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, `http://${host}:${port}`);
      const pathname = url.pathname;

      if (pathname === '/api/validate' && req.method === 'GET') {
        const report = await runValidation();
        res.writeHead(200, { 'Content-Type': MIME_TYPES['.json'] });
        res.end(JSON.stringify(report));
        return;
      }

      if (pathname === '/api/rebuild' && req.method === 'POST') {
        const buildResults = await runBuild();
        const validation = await runValidation();
        res.writeHead(200, { 'Content-Type': MIME_TYPES['.json'] });
        res.end(JSON.stringify({ buildResults, validation }));
        return;
      }

      if (pathname === '/' || pathname === '/index.html') {
        const html = await fs.readFile(path.resolve('profile/preview/index.html'), 'utf8');
        res.writeHead(200, { 'Content-Type': MIME_TYPES['.html'] });
        res.end(html);
        return;
      }

      if (pathname.startsWith('/cards/')) {
        const safeRel = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
        const filePath = path.resolve(path.join('profile', safeRel));
        const cardsRoot = path.resolve('profile/cards');
        if (!filePath.startsWith(cardsRoot)) {
          res.writeHead(403);
          res.end('Forbidden');
          return;
        }
        const content = await fs.readFile(filePath, 'utf8');
        res.writeHead(200, { 'Content-Type': MIME_TYPES['.svg'] });
        res.end(content);
        return;
      }

      res.writeHead(404);
      res.end('Not Found');
    } catch (err) {
      res.writeHead(500, { 'Content-Type': MIME_TYPES['.json'] });
      res.end(JSON.stringify({ error: err.message }));
    }
  });

  server.listen(port, host, () => {
    console.log(`PixelVerse preview server running at http://${host}:${port}`);
  });
}

startPreviewServer().catch((err) => {
  console.error('Preview server failed:', err);
  process.exit(1);
});
