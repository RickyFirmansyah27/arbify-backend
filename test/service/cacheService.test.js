import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { Hono } from 'hono';
import { cacheMiddleware } from '../../src/infrastructure/middleware/cacheMiddleware.js';

describe('Cache Middleware Tests', () => {
  it('should cache JSON responses and respect TTL', async () => {
    const app = new Hono();
    let callCount = 0;

    app.get('/test-cache', cacheMiddleware(1000), (c) => {
      callCount++;
      return c.json({ count: callCount });
    });

    // First request
    const res1 = await app.request('/test-cache');
    const body1 = await res1.json();
    assert.equal(body1.count, 1);
    assert.equal(callCount, 1);

    // Second request (should hit cache)
    const res2 = await app.request('/test-cache');
    const body2 = await res2.json();
    assert.equal(body2.count, 1);
    assert.equal(callCount, 1); // callCount should still be 1

    // Wait for TTL (1000ms) to expire
    await new Promise((resolve) => setTimeout(resolve, 1100));

    // Third request (should expire and call handler again)
    const res3 = await app.request('/test-cache');
    const body3 = await res3.json();
    assert.equal(body3.count, 2);
    assert.equal(callCount, 2);
  });
});
