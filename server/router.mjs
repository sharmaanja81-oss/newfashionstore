import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { config } from './config.mjs';
import { getSessionUser, verifyCsrf, parseCookies } from './auth.mjs';

const mimeTypes = {
  '.html': 'text/html; charset=UTF-8',
  '.js': 'text/javascript; charset=UTF-8',
  '.mjs': 'text/javascript; charset=UTF-8',
  '.css': 'text/css; charset=UTF-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf'
};

export class Router {
  constructor() {
    this.routes = [];
  }

  add(method, pattern, ...handlers) {
    // Convert path pattern to regex (e.g. /api/products/:id -> regex with named groups)
    const paramNames = [];
    const regexPath = pattern.replace(/:([a-zA-Z0-9_]+)/g, (_, name) => {
      paramNames.push(name);
      return '([^/]+)';
    });
    const regex = new RegExp(`^${regexPath}$`);
    this.routes.push({
      method: method.toUpperCase(),
      pattern,
      regex,
      paramNames,
      handlers
    });
  }

  get(pattern, ...handlers) { this.add('GET', pattern, ...handlers); }
  post(pattern, ...handlers) { this.add('POST', pattern, ...handlers); }
  put(pattern, ...handlers) { this.add('PUT', pattern, ...handlers); }
  patch(pattern, ...handlers) { this.add('PATCH', pattern, ...handlers); }
  delete(pattern, ...handlers) { this.add('DELETE', pattern, ...handlers); }

  async handle(req, res) {
    // 1. Add Security Headers
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdnjs.cloudflare.com https://fonts.googleapis.com https://fonts.gstatic.com https://res.cloudinary.com https://cdn.jsdelivr.net https://anjalifirst.app.n8n.cloud data: blob:; img-src 'self' https://res.cloudinary.com https: data: blob:; connect-src 'self' https://anjalifirst.app.n8n.cloud https://cdn.jsdelivr.net;"
    );

    // 2. Helper methods on response
    res.json = (data, statusCode = 200) => {
      res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=UTF-8' });
      res.end(JSON.stringify(data));
    };

    res.success = (data, statusCode = 200) => {
      res.json({ ok: true, success: true, data }, statusCode);
    };

    res.error = (message, statusCode = 400) => {
      res.json({ ok: false, success: false, error: message }, statusCode);
    };

    // 3. Parse URL and Query Params
    const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    req.pathname = urlObj.pathname;
    req.query = Object.fromEntries(urlObj.searchParams.entries());

    // 4. Attach authenticated user session if present
    req.user = await getSessionUser(req);
    req.cookies = parseCookies(req.headers.cookie);

    // 5. Match API Route
    for (const route of this.routes) {
      if (route.method !== req.method.toUpperCase()) continue;
      const match = req.pathname.match(route.regex);
      if (match) {
        req.params = {};
        route.paramNames.forEach((name, i) => {
          req.params[name] = decodeURIComponent(match[i + 1]);
        });

        // CSRF check on state-changing API calls
        if (!verifyCsrf(req)) {
          return res.error('CSRF validation failed: Invalid Origin/Referer', 403);
        }

        // Parse Request Body if needed
        try {
          if (['POST', 'PUT', 'PATCH'].includes(req.method.toUpperCase())) {
            req.body = await parseRequestBody(req);
          } else {
            req.body = {};
          }
        } catch (err) {
          return res.error('Invalid request body: ' + err.message, 400);
        }

        // Execute handlers pipeline
        try {
          for (const handler of route.handlers) {
            let nextCalled = false;
            const next = () => { nextCalled = true; };
            await handler(req, res, next);
            if (!nextCalled) break;
          }
        } catch (err) {
          console.error(`[API Error] ${req.method} ${req.pathname}:`, err);
          return res.error(err.message || 'Internal Server Error', 500);
        }
        return;
      }
    }

    // 6. If not an API route, serve static frontend files
    if (req.method === 'GET' || req.method === 'HEAD') {
      serveStaticFile(req, res);
    } else {
      res.error('Route not found', 404);
    }
  }
}

/**
 * Robust zero-dependency Request Body Parser (JSON + Multipart)
 */
async function parseRequestBody(req) {
  return new Promise((resolve, reject) => {
    const contentType = req.headers['content-type'] || '';
    const chunks = [];
    let totalSize = 0;
    const maxSize = 10 * 1024 * 1024; // 10MB max for images

    req.on('data', (chunk) => {
      totalSize += chunk.length;
      if (totalSize > maxSize) {
        reject(new Error('Payload too large'));
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      const buffer = Buffer.concat(chunks);
      if (buffer.length === 0) return resolve({});

      // JSON parser
      if (contentType.includes('application/json')) {
        try {
          return resolve(JSON.parse(buffer.toString('utf8')));
        } catch (e) {
          return reject(new Error('Malformed JSON payload'));
        }
      }

      // Multipart / form-data parser (for file uploads)
      if (contentType.includes('multipart/form-data')) {
        const boundaryMatch = contentType.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
        if (!boundaryMatch) return resolve({});
        const boundary = boundaryMatch[1] || boundaryMatch[2];
        const parsed = parseMultipartBuffer(buffer, boundary);
        return resolve(parsed);
      }

      // Form URL-encoded
      if (contentType.includes('application/x-www-form-urlencoded')) {
        const params = new URLSearchParams(buffer.toString('utf8'));
        return resolve(Object.fromEntries(params.entries()));
      }

      resolve({ raw: buffer });
    });

    req.on('error', reject);
  });
}

/**
 * Zero-dependency pure buffer multipart parser
 */
function parseMultipartBuffer(buffer, boundary) {
  const boundaryBuf = Buffer.from(`--${boundary}`);
  const result = {};
  let start = 0;

  while (start < buffer.length) {
    const bIndex = buffer.indexOf(boundaryBuf, start);
    if (bIndex === -1) break;

    const nextBoundary = buffer.indexOf(boundaryBuf, bIndex + boundaryBuf.length);
    if (nextBoundary === -1) break;

    const partBuffer = buffer.slice(bIndex + boundaryBuf.length, nextBoundary);
    start = nextBoundary;

    const headerEnd = partBuffer.indexOf(Buffer.from('\r\n\r\n'));
    if (headerEnd === -1) continue;

    const headerStr = partBuffer.slice(0, headerEnd).toString('utf8');
    let bodyBuffer = partBuffer.slice(headerEnd + 4);
    // strip trailing \r\n
    if (bodyBuffer.length >= 2 && bodyBuffer[bodyBuffer.length - 2] === 13 && bodyBuffer[bodyBuffer.length - 1] === 10) {
      bodyBuffer = bodyBuffer.slice(0, bodyBuffer.length - 2);
    }

    const nameMatch = headerStr.match(/name="([^"]+)"/i);
    if (!nameMatch) continue;
    const fieldName = nameMatch[1];

    const filenameMatch = headerStr.match(/filename="([^"]+)"/i);
    if (filenameMatch) {
      const filename = filenameMatch[1];
      const mimeMatch = headerStr.match(/Content-Type:\s*([^\r\n]+)/i);
      result[fieldName] = {
        filename,
        mimeType: mimeMatch ? mimeMatch[1].trim() : 'application/octet-stream',
        data: bodyBuffer
      };
    } else {
      result[fieldName] = bodyBuffer.toString('utf8');
    }
  }

  return result;
}

/**
 * Safe Static File Server with Path Traversal Protection & Cache Control
 */
function serveStaticFile(req, res) {
  let reqPath = decodeURIComponent(req.pathname);
  if (reqPath === '/' || reqPath === '') reqPath = '/index.html';

  // Sanitize path (prevent directory traversal)
  const safePath = path.normalize(reqPath).replace(/^(\.\.[\/\\])+/, '');
  let filePath = path.join(config.rootDir, safePath);

  // If path is directory, look for index.html
  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, 'index.html');
  }

  // Prevent serving files outside rootDir
  if (!filePath.startsWith(config.rootDir)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    return res.end('Access Denied');
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      if (err.code === 'ENOENT') {
        const notFoundPath = path.join(config.rootDir, '404.html');
        if (fs.existsSync(notFoundPath)) {
          res.writeHead(404, { 'Content-Type': 'text/html; charset=UTF-8' });
          return res.end(fs.readFileSync(notFoundPath));
        }
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        return res.end('404 Not Found');
      }
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      return res.end('Server Error');
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = mimeTypes[ext] || 'application/octet-stream';

    // Caching: images, fonts, static assets cache for 1 hour; html no-cache
    let cacheControl = 'no-cache';
    if (['.jpg', '.jpeg', '.png', '.webp', '.svg', '.woff2', '.ttf'].includes(ext)) {
      cacheControl = 'public, max-age=3600';
    }

    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': cacheControl
    });
    res.end(data);
  });
}
