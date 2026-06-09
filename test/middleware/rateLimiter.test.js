import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { Hono } from 'hono';

// Force environment to production for rate limit testing
process.env.NODE_ENV = 'production';

import { rateLimiter, inMemoryRateLimiter } from '../../src/infrastructure/middleware/rateLimiter.js';

describe('Rate Limiter Tests', () => {
  it('should enforce rate limits and use in-memory store fallback', async () => {
    const app = new Hono();
    const limiter = rateLimiter(2, 60000);
    app.use('*', limiter);
    app.get('/test-limit', (c) => c.text('ok'));

    const headers = { 'x-forwarded-for': '192.168.123.123' };

    // Request 1 -> OK
    const res1 = await app.request('/test-limit', { headers });
    assert.equal(res1.status, 200);

    // Request 2 -> OK
    const res2 = await app.request('/test-limit', { headers });
    assert.equal(res2.status, 200);

    // Request 3 -> rate limited (429)
    const res3 = await app.request('/test-limit', { headers });
    assert.equal(res3.status, 429);
    const body = await res3.json();
    assert.equal(body.success, false);
    assert.equal(body.statusCode, 429);
  });

  it('should enforce rate limits using inMemoryRateLimiter without Redis', async () => {
    const app = new Hono();
    const limiter = inMemoryRateLimiter(2, 60000);
    app.use('*', limiter);
    app.get('/test-inmemory', (c) => c.text('ok'));

    const headers = { 'x-forwarded-for': '192.168.200.200' };

    // Request 1 -> OK
    const res1 = await app.request('/test-inmemory', { headers });
    assert.equal(res1.status, 200);

    // Request 2 -> OK
    const res2 = await app.request('/test-inmemory', { headers });
    assert.equal(res2.status, 200);

    // Request 3 -> rate limited (429)
    const res3 = await app.request('/test-inmemory', { headers });
    assert.equal(res3.status, 429);
    const body = await res3.json();
    assert.equal(body.success, false);
    assert.equal(body.statusCode, 429);
  });
});
