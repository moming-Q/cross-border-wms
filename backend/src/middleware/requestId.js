import crypto from 'node:crypto';
import { todayYmdCN } from '../utils/money.js';

export function requestIdMiddleware(req, res, next) {
  const incoming = req.headers['x-request-id'];
  const ymd = todayYmdCN().replace(/-/g, '');
  const reqId =
    typeof incoming === 'string' && incoming.trim()
      ? incoming.trim().slice(0, 64)
      : `req-${ymd}-${crypto.randomBytes(4).toString('hex')}`;

  req.requestId = reqId;
  res.setHeader('X-Request-Id', reqId);

  const startedAt = Date.now();
  res.on('finish', () => {
    if (process.env.SUPPRESS_HTTP_LOG === '1') return;
    const ms = Date.now() - startedAt;
    const role = req.user?.role || 'ANON';
    const username = req.user?.username || '-';
    console.log(
      `[${reqId}] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${ms}ms) user=${username}(${role})`
    );
  });

  next();
}
