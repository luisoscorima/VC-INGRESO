'use strict';

const http = require('http');
const { WebSocketServer } = require('ws');

const PORT = Number(process.env.PORT || 3001);
const API_BASE = (process.env.API_BASE_URL || 'http://api').replace(/\/$/, '');
const PUBLISH_SECRET = process.env.REALTIME_PUBLISH_SECRET || '';

/** @type {Set<import('ws').WebSocket>} */
const clients = new Set();

async function readBody(req) {
  let body = '';
  req.setEncoding('utf8');
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 4096) throw new Error('invalid payload');
  }
  return JSON.parse(body);
}

async function validateToken(token) {
  if (!token) return false;
  try {
    const res = await fetch(`${API_BASE}/api/v1/auth/realtime`, {
      signal: AbortSignal.timeout(5000),
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return false;
    const session = await res.json();
    return session.expires * 1000 > Date.now() ? session : false;
  } catch {
    return false;
  }
}

function broadcast(pointId) {
  const event = { type: 'access.changed', at: new Date().toISOString() };
  const notice = JSON.stringify(event);
  const staffNotice = JSON.stringify({ ...event, access_point_id: pointId });
  for (const ws of clients) {
    if (ws.readyState === ws.OPEN && ws.expiresAt > Date.now()) {
      ws.send(ws.staff ? staffNotice : notice);
    }
  }
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, clients: clients.size }));
    return;
  }

  if (req.method === 'POST' && req.url === '/publish') {
    if (!PUBLISH_SECRET) return res.writeHead(503).end();
    if (req.headers['x-realtime-secret'] !== PUBLISH_SECRET) {
      return res.writeHead(401).end();
    }
    try {
      const body = await readBody(req);
      broadcast(body.access_point_id ?? null);
      res.writeHead(204);
      res.end();
    } catch (e) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message || 'bad request' }));
    }
    return;
  }

  res.writeHead(404);
  res.end();
});

const wss = new WebSocketServer({ server, maxPayload: 8192 });

wss.on('connection', (ws) => {
  const timeout = setTimeout(() => ws.terminate(), 10000);
  ws.on('error', () => ws.terminate());
  ws.on('close', () => {
    clearTimeout(timeout);
    clients.delete(ws);
  });
  ws.once('message', async (raw) => {
    let token;
    try {
      token = JSON.parse(raw.toString()).token;
    } catch {
      return ws.close(4401, 'unauthorized');
    }
    const session = typeof token === 'string' && await validateToken(token);
    if (!session) {
      return ws.close(4401, 'unauthorized');
    }
    clearTimeout(timeout);
    if (ws.readyState !== ws.OPEN) return;
    ws.staff = session.staff === true;
    ws.expiresAt = session.expires * 1000;
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    clients.add(ws);
    ws.send(JSON.stringify({ type: 'ready' }));
  });
});

// Mantiene el túnel del proxy y descarta conexiones móviles interrumpidas.
setInterval(() => {
  for (const ws of clients) {
    if (!ws.alive) ws.terminate();
    else if (ws.expiresAt <= Date.now()) ws.close(4401, 'expired');
    else {
      ws.alive = false;
      ws.ping();
    }
  }
}, 30000).unref();

server.listen(PORT, () => {
  console.log(`[realtime-ws] listening on ${PORT}, API_BASE=${API_BASE}`);
});
