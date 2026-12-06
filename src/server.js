const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');

const { DrawStore } = require('./store');
const { AdminAuth, RateLimiter, getClientIp } = require('./auth');
const { generateDraw, hashCode, normalizeCode, validateDrawFeasibility } = require('./draw');

const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  });
  res.end(body);
}

function sendFile(res, filePath) {
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(PUBLIC_DIR + path.sep) && resolved !== PUBLIC_DIR) {
    sendJson(res, 403, { error: 'Brak dostępu.' });
    return;
  }

  fs.readFile(resolved, (err, content) => {
    if (err) {
      sendJson(res, 404, { error: 'Nie znaleziono pliku.' });
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
    });
    res.end(content);
  });
}

function readJsonBody(req, maxBytes = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

function createApp(options = {}) {
  const dataDir = options.dataDir || process.env.DATA_DIR || path.resolve(__dirname, '..', 'data');
  const store = new DrawStore(dataDir);
  const auth = new AdminAuth();
  const loginLimiter = new RateLimiter(10, 15 * 60 * 1000);
  const revealLimiter = new RateLimiter(30, 15 * 60 * 1000);

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const pathname = url.pathname;
      const method = req.method || 'GET';

      // Healthcheck for Docker / Unraid / Cloudflare
      if (method === 'GET' && pathname === '/health') {
        sendJson(res, 200, { status: 'ok' });
        return;
      }

      // Page routes
      if (method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
        sendFile(res, path.join(PUBLIC_DIR, 'index.html'));
        return;
      }
      if (method === 'GET' && (pathname === '/admin' || pathname === '/admin/' || pathname === '/admin.html')) {
        sendFile(res, path.join(PUBLIC_DIR, 'admin.html'));
        return;
      }

      // Public API
      if (method === 'GET' && pathname === '/api/public') {
        sendJson(res, 200, store.getPublicInfo());
        return;
      }

      if (method === 'POST' && pathname === '/api/reveal') {
        const ip = getClientIp(req);
        const rate = revealLimiter.check(`reveal:${ip}`);
        if (!rate.allowed) {
          sendJson(res, 429, {
            error: `Za dużo prób. Spróbuj ponownie za ${rate.retryAfterSec} s.`,
          });
          return;
        }

        const body = await readJsonBody(req);
        const normalized = normalizeCode(body.code);
        if (!normalized || normalized.length < 4) {
          sendJson(res, 400, { error: 'Wpisz swoje prywatne hasło otrzymane od organizatora.' });
          return;
        }

        const info = store.getPublicInfo();
        if (!info.hasDraw) {
          sendJson(res, 404, {
            error: 'Losowanie jeszcze się nie odbyło. Poproś organizatora o zatwierdzenie losowania.',
          });
          return;
        }

        const result = store.revealByCodeHash(hashCode(normalized));
        if (!result) {
          sendJson(res, 404, {
            error: 'Nie znaleziono takiego hasła. Sprawdź dokładnie znaki i spróbuj ponownie.',
          });
          return;
        }

        sendJson(res, 200, result);
        return;
      }

      // Admin authentication API
      if (method === 'GET' && pathname === '/api/admin/session') {
        const authenticated = auth.isAuthenticated(req);
        sendJson(res, 200, {
          authenticated,
          usingDefaultPassword: auth.usingDefaultPassword,
        });
        return;
      }

      if (method === 'POST' && pathname === '/api/admin/login') {
        const ip = getClientIp(req);
        const rate = loginLimiter.check(`login:${ip}`);
        if (!rate.allowed) {
          sendJson(res, 429, {
            error: `Zbyt wiele nieudanych prób logowania. Odczekaj ${rate.retryAfterSec} s.`,
          });
          return;
        }

        const body = await readJsonBody(req);
        if (!auth.verifyPassword(body.password)) {
          sendJson(res, 401, { error: 'Nieprawidłowe hasło administratora.' });
          return;
        }

        const token = auth.createSessionToken();
        sendJson(
          res,
          200,
          { authenticated: true, usingDefaultPassword: auth.usingDefaultPassword },
          { 'Set-Cookie': auth.buildSetCookieHeader(req, token) }
        );
        return;
      }

      if (method === 'POST' && pathname === '/api/admin/logout') {
        sendJson(
          res,
          200,
          { authenticated: false },
          { 'Set-Cookie': auth.buildClearCookieHeader(req) }
        );
        return;
      }

      // Protected Admin API routes
      if (pathname.startsWith('/api/admin/')) {
        if (!auth.isAuthenticated(req)) {
          sendJson(res, 401, { error: 'Sesja wygasła lub brak autoryzacji.' });
          return;
        }

        if (method === 'GET' && pathname === '/api/admin/state') {
          const includePairs = url.searchParams.get('includePairs') === '1';
          const feasibility = validateDrawFeasibility(store.state.participants, store.state.households);
          sendJson(res, 200, {
            ...store.getAdminState(includePairs),
            feasibility,
            usingDefaultPassword: auth.usingDefaultPassword,
          });
          return;
        }

        if (method === 'PUT' && pathname === '/api/admin/settings') {
          const body = await readJsonBody(req);
          const settings = store.updateSettings(body);
          sendJson(res, 200, { settings });
          return;
        }

        if (method === 'POST' && pathname === '/api/admin/households') {
          const body = await readJsonBody(req);
          const household = store.addHousehold(body.name);
          sendJson(res, 201, { household });
          return;
        }

        if (method === 'DELETE' && pathname.startsWith('/api/admin/households/')) {
          const id = decodeURIComponent(pathname.slice('/api/admin/households/'.length));
          store.deleteHousehold(id);
          sendJson(res, 200, { ok: true });
          return;
        }

        if (method === 'POST' && pathname === '/api/admin/participants') {
          const body = await readJsonBody(req);
          const participant = store.addParticipant(body.name, body.householdId || null);
          sendJson(res, 201, { participant });
          return;
        }

        if (method === 'PATCH' && pathname.startsWith('/api/admin/participants/')) {
          const id = decodeURIComponent(pathname.slice('/api/admin/participants/'.length));
          const body = await readJsonBody(req);
          const participant = store.updateParticipant(id, body);
          sendJson(res, 200, { participant });
          return;
        }

        if (method === 'DELETE' && pathname.startsWith('/api/admin/participants/')) {
          const id = decodeURIComponent(pathname.slice('/api/admin/participants/'.length));
          store.deleteParticipant(id);
          sendJson(res, 200, { ok: true });
          return;
        }

        if (method === 'POST' && pathname === '/api/admin/draw') {
          const assignments = generateDraw(store.state.participants, store.state.households);
          store.setDraw(assignments);
          sendJson(res, 200, store.getAdminState(false));
          return;
        }

        if (method === 'DELETE' && pathname === '/api/admin/draw') {
          store.clearDraw();
          sendJson(res, 200, { ok: true });
          return;
        }

        sendJson(res, 404, { error: 'Nieznany punkt końcowy API.' });
        return;
      }

      // Static assets from /public
      if (method === 'GET') {
        const safeRel = pathname.replace(/^\/+/, '');
        if (!safeRel || safeRel.includes('..')) {
          sendJson(res, 404, { error: 'Nie znaleziono strony.' });
          return;
        }
        sendFile(res, path.join(PUBLIC_DIR, safeRel));
        return;
      }

      sendJson(res, 405, { error: 'Niedozwolona metoda HTTP.' });
    } catch (err) {
      if (err && err.message === 'INVALID_JSON') {
        sendJson(res, 400, { error: 'Nieprawidłowy format danych JSON.' });
        return;
      }
      if (err && err.message === 'PAYLOAD_TOO_LARGE') {
        sendJson(res, 413, { error: 'Przesłane dane są zbyt duże.' });
        return;
      }
      if (err && err.message) {
        sendJson(res, 400, { error: err.message });
        return;
      }
      sendJson(res, 500, { error: 'Wystąpił wewnętrzny błąd serwera.' });
    }
  });

  return { server, store, auth };
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || '0.0.0.0';
  const { server, auth } = createApp();
  server.listen(port, host, () => {
    console.log(`Świąteczne losowanie działa na http://${host}:${port}`);
    if (auth.usingDefaultPassword) {
      console.warn(
        'UWAGA: Używane jest domyślne hasło admina ("swieta2026"). Ustaw zmienną środowiskową ADMIN_PASSWORD przed udostępnieniem przez Cloudflare!'
      );
    }
  });
}

module.exports = { createApp };
