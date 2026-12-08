import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { validateDesignPayload, validateOrderPayload } from './public/src/validation.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

const MAX_BODY_BYTES = 2 * 1024 * 1024;

function sendJson(res, statusCode, data) {
  const payload = JSON.stringify(data, null, 2);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

async function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let totalBytes = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Request payload too large.'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(Object.assign(new Error('Invalid JSON body.'), { statusCode: 400 }));
      }
    });
    req.on('error', (err) => reject(err));
  });
}

async function ensureJsonFile(filePath) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  try {
    await fs.access(filePath);
  } catch {
    await fs.writeFile(filePath, '[]', 'utf8');
  }
}

async function loadJsonArray(filePath) {
  await ensureJsonFile(filePath);
  const raw = await fs.readFile(filePath, 'utf8');
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function saveJsonArray(filePath, rows) {
  await ensureJsonFile(filePath);
  const tmpFile = `${filePath}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(tmpFile, JSON.stringify(rows, null, 2), 'utf8');
  await fs.rename(tmpFile, filePath);
}

function generateRef(prefix = 'KIT') {
  const randomCode = crypto.randomBytes(3).toString('hex').toUpperCase();
  const year = new Date().getFullYear();
  return `${prefix}-${year}-${randomCode}`;
}

export function createRequestHandler(options = {}) {
  const publicDir = path.resolve(options.publicDir || path.join(__dirname, 'public'));
  const dataDir = path.resolve(options.dataDir || path.join(__dirname, 'data'));
  const ordersFilePath = path.join(dataDir, 'orders.json');
  const designsFilePath = path.join(dataDir, 'designs.json');

  // Serialize writes so concurrent requests never clobber JSON stores.
  let writeQueue = Promise.resolve();

  return async (req, res) => {
    try {
      const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const pathname = decodeURIComponent(reqUrl.pathname);

      if (pathname === '/api/health' && req.method === 'GET') {
        return sendJson(res, 200, { ok: true, service: 'atelier-pitch-jersey-studio' });
      }

      if (pathname === '/api/orders' && req.method === 'GET') {
        const orders = await loadJsonArray(ordersFilePath);
        return sendJson(res, 200, { orders });
      }

      if (pathname === '/api/orders' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const validation = validateOrderPayload(body);
        if (!validation.valid) {
          return sendJson(res, 400, {
            error: 'Validation failed',
            details: validation.errors,
          });
        }

        const totalUnits = validation.sanitized.items.reduce(
          (acc, item) => acc + item.quantity,
          0
        );

        const orderRecord = {
          id: generateRef('KIT'),
          createdAt: new Date().toISOString(),
          status: 'received',
          totalUnits,
          ...validation.sanitized,
        };

        writeQueue = writeQueue.then(async () => {
          const existing = await loadJsonArray(ordersFilePath);
          existing.unshift(orderRecord);
          await saveJsonArray(ordersFilePath, existing.slice(0, 200));
        });
        await writeQueue;

        return sendJson(res, 201, { order: orderRecord });
      }

      if (pathname.startsWith('/api/orders/') && req.method === 'GET') {
        const id = pathname.slice('/api/orders/'.length).trim();
        const orders = await loadJsonArray(ordersFilePath);
        const match = orders.find((o) => o.id === id);
        if (!match) {
          return sendJson(res, 404, { error: 'Order not found' });
        }
        return sendJson(res, 200, { order: match });
      }

      if (pathname === '/api/designs' && req.method === 'GET') {
        const designs = await loadJsonArray(designsFilePath);
        return sendJson(res, 200, { designs });
      }

      if (pathname === '/api/designs' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const validation = validateDesignPayload(body);
        if (!validation.valid) {
          return sendJson(res, 400, {
            error: 'Validation failed',
            details: validation.errors,
          });
        }

        const designRecord = {
          id: generateRef('DSN'),
          createdAt: new Date().toISOString(),
          ...validation.sanitized,
        };

        writeQueue = writeQueue.then(async () => {
          const existing = await loadJsonArray(designsFilePath);
          existing.unshift(designRecord);
          await saveJsonArray(designsFilePath, existing.slice(0, 100));
        });
        await writeQueue;

        return sendJson(res, 201, { design: designRecord });
      }

      if (pathname.startsWith('/api/designs/') && req.method === 'DELETE') {
        const id = pathname.slice('/api/designs/'.length).trim();
        let removed = false;
        writeQueue = writeQueue.then(async () => {
          const existing = await loadJsonArray(designsFilePath);
          const next = existing.filter((d) => d.id !== id);
          removed = next.length !== existing.length;
          if (removed) {
            await saveJsonArray(designsFilePath, next);
          }
        });
        await writeQueue;
        if (!removed) {
          return sendJson(res, 404, { error: 'Design structure not found' });
        }
        return sendJson(res, 200, { deleted: id });
      }

      if (pathname.startsWith('/api/')) {
        return sendJson(res, 404, { error: 'API route not found' });
      }

      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('Method Not Allowed');
      }

      const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const resolvedPath = path.resolve(publicDir, relPath);

      if (resolvedPath !== publicDir && !resolvedPath.startsWith(publicDir + path.sep)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('Forbidden');
      }

      let fileToRead = resolvedPath;
      let stat;
      try {
        stat = await fs.stat(fileToRead);
        if (stat.isDirectory()) {
          fileToRead = path.join(fileToRead, 'index.html');
          stat = await fs.stat(fileToRead);
        }
      } catch {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('Not Found');
      }

      const ext = path.extname(fileToRead).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      const content = await fs.readFile(fileToRead);

      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Length': content.length,
        'Cache-Control': 'no-cache, must-revalidate',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
      });
      if (req.method === 'HEAD') {
        return res.end();
      }
      return res.end(content);
    } catch (err) {
      const status = err?.statusCode || 500;
      return sendJson(res, status, { error: err?.message || 'Internal Server Error' });
    }
  };
}

export function createAppServer(options = {}) {
  return http.createServer(createRequestHandler(options));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const startPort = Number(process.env.PORT || 3456);
  const host = process.env.HOST || '127.0.0.1';

  const startListening = (port, attemptsLeft = 10) => {
    const server = createAppServer();
    server.on('error', async (err) => {
      if (err && err.code === 'EADDRINUSE') {
        try {
          const probe = await fetch(`http://${host}:${port}/api/health`);
          if (probe.ok) {
            const data = await probe.json().catch(() => null);
            if (data?.service === 'atelier-pitch-jersey-studio') {
              console.log(`Atelier Pitch Jersey Studio is already running at http://${host}:${port}`);
              return;
            }
          }
        } catch {
          // Port owned by something else; try next port
        }
        if (attemptsLeft > 0) {
          startListening(port + 1, attemptsLeft - 1);
          return;
        }
      }
      console.error(err);
      process.exitCode = 1;
    });

    server.listen(port, host, () => {
      console.log(`Atelier Pitch Jersey Studio running at http://${host}:${port}`);
    });
  };

  startListening(startPort);
}
