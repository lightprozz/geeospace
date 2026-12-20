// Same trusted write path over HTTP for Appwrite installs without a Functions executor (e.g. Railway).
// Verifies the caller with their Appwrite JWT, then writes with the server key. Env: APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, APPWRITE_API_KEY, ALLOWED_ORIGINS.
import { createServer } from 'node:http';
import { Client, Account } from 'node-appwrite';
import { createService, serverClient, dispatch } from '../core/service.mjs';
import { readBody } from './body.mjs';

const { APPWRITE_ENDPOINT: endpoint, APPWRITE_PROJECT_ID: projectId, APPWRITE_API_KEY: key, PORT = 8080 } = process.env;
const origins = (process.env.ALLOWED_ORIGINS ?? '').split(',').map(s => s.trim()).filter(Boolean);
const service = createService(serverClient({ endpoint, projectId, key }));

const send = (res, status, body, origin) => {
  res.writeHead(status, { 'content-type': 'application/json', ...(origin && { 'access-control-allow-origin': origin, vary: 'Origin', 'access-control-allow-headers': 'content-type,x-appwrite-jwt', 'access-control-allow-methods': 'POST,OPTIONS' }) });
  res.end(JSON.stringify(body));
};

createServer(async (req, res) => {
  const o = req.headers.origin ?? '';
  const origin = origins.some(a => a === o || (a.startsWith('*.') && o.startsWith('https://') && o.endsWith(a.slice(1)))) ? o : null;
  if (req.method === 'OPTIONS') return send(res, 204, {}, origin);
  if (req.method === 'GET' && req.url === '/health') return send(res, 200, { ok: true }, origin);
  if (req.method !== 'POST' || req.url !== '/v1/growth') return send(res, 404, { ok: false }, origin);
  try {
    const body = await readBody(req);
    let userId;
    try {
      userId = (await new Account(new Client().setEndpoint(endpoint).setProject(projectId).setJWT(String(req.headers['x-appwrite-jwt'] ?? ''))).get()).$id;
    } catch { return send(res, 401, { ok: false, code: 'unauthenticated', message: 'Phiên đăng nhập không hợp lệ.' }, origin); }
    const out = await dispatch(service, userId, body);
    send(res, out.status, out.body, origin);
  } catch (e) {
    if (!res.headersSent && !res.destroyed) send(res, e.status ?? 500, { ok: false, code: e.code ?? 'error' }, origin);
  }
}).listen(Number(PORT), () => console.log(`growth gateway on :${PORT}`));
