import crypto from 'node:crypto';
import type express from 'express';
import { config } from '../config';

export function securityHeaders(req: express.Request, res: express.Response, next: express.NextFunction) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=(self), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  if (config.isProd) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; " +
        "script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
        "img-src 'self' data: blob: https://*.tile.openstreetmap.org; " +
        "font-src 'self' data: https://fonts.gstatic.com; " +
        "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://securetoken.googleapis.com https://identitytoolkit.googleapis.com https://nominatim.openstreetmap.org wss:;"
    );
  }
  if (config.allowedOrigins.length > 0) {
    const origin = req.get('origin');
    if (origin && config.allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization,Content-Type,X-Request-Id');
    }
    if (req.method === 'OPTIONS') return res.status(204).end();
  }
  next();
}

export function requestLogger(req: express.Request, res: express.Response, next: express.NextFunction) {
  const reqId = req.get('x-request-id')?.slice(0, 64) || crypto.randomUUID().slice(0, 8);
  res.setHeader('X-Request-Id', reqId);
  const start = Date.now();
  res.on('finish', () => {
    if (req.path.startsWith('/api') || req.path === '/healthz') {
      const durationMs = Date.now() - start;
      console.info(JSON.stringify({
        ts: new Date().toISOString(),
        reqId,
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs,
      }));
    }
  });
  next();
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimiter(req: express.Request, res: express.Response, next: express.NextFunction) {
  if (!req.path.startsWith('/api/')) return next();
  const key = `${req.ip || 'local'}:${req.path.startsWith('/api/ai/') || req.path.startsWith('/api/intelligence/') ? 'ai' : 'api'}`;
  const now = Date.now();
  if (rateBuckets.size > 5000) {
    for (const [k, v] of rateBuckets) {
      if (v.resetAt <= now) rateBuckets.delete(k);
    }
  }
  const limit = key.endsWith(':ai') ? config.rateLimitAi : config.rateLimitDefault;
  const bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    if (rateBuckets.size >= 10_000) {
      return res.status(429).json({ error: 'Rate limit exceeded. Please try again shortly.' });
    }
    rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    res.setHeader('X-RateLimit-Remaining', String(limit - 1));
    return next();
  }
  bucket.count += 1;
  res.setHeader('X-RateLimit-Remaining', String(Math.max(0, limit - bucket.count)));
  if (bucket.count > limit) {
    return res.status(429).json({ error: 'Too many requests. Please try again later.' });
  }
  next();
}
