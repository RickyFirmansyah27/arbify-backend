import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { ErrorHandler } from '../../src/infrastructure/middleware/errorHandler.js';
import { BaseResponse } from '../../src/shared/utils/baseResponse.js';
import { httpLogger } from '../../src/infrastructure/middleware/httpLogger.js';

describe('Middleware Tests', () => {
  it('should enforce CORS and secure headers', async () => {
    const app = new Hono();
    app.use('*', secureHeaders());
    app.use('*', cors({ origin: '*' }));
    
    app.get('/test', (c) => c.text('ok'));

    const res = await app.request('/test');
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('X-Frame-Options'), 'SAMEORIGIN');
    assert.equal(res.headers.get('Access-Control-Allow-Origin'), '*');
  });

  it('should catch errors with ErrorHandler middleware', async () => {
    const app = new Hono();
    app.onError(ErrorHandler);
    
    app.get('/error', () => {
      throw new Error('Test internal server error');
    });

    const res = await app.request('/error');
    assert.equal(res.status, 500);
    const body = await res.json();
    assert.equal(body.success, false);
    assert.ok(body.message.toLowerCase().includes('error'));
  });

  it('should log request and response times via httpLogger', async () => {
    const app = new Hono();
    app.use('*', httpLogger);
    app.get('/test-log', (c) => c.text('ok'));
    const res = await app.request('/test-log');
    assert.equal(res.status, 200);
  });
});
