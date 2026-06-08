import { describe, it, before, after } from 'node:test';
import { strict as assert } from 'node:assert';
import { setupExchangeMock } from '../helper/exchangeMock.js';
import * as indodaxService from '../../src/service/indodaxService.js';
import * as tokocryptoService from '../../src/service/tokocryptoService.js';
import * as rekuService from '../../src/service/rekuService.js';
import * as pintuService from '../../src/service/pintuService.js';
import * as gateioService from '../../src/service/gateioService.js';

describe('Exchange API Services Tests', () => {
  before(() => {
    setupExchangeMock();
  });

  it('should fetch Indodax tickers and specific coin price', async () => {
    const batch = await indodaxService.FetchIndodaxBatch();
    assert.ok(batch.btc);
    assert.equal(batch.btc.price, 60000 * 16200);
    assert.ok(batch.btc.bid < batch.btc.price);
    assert.ok(batch.btc.ask > batch.btc.price);

    const price = await indodaxService.FetchIndodaxPrice('btc');
    assert.equal(price, 60000 * 16200);
  });

  it('should fetch Tokocrypto tickers and specific coin price', async () => {
    const batch = await tokocryptoService.FetchTokocryptoBatch();
    assert.ok(batch.btc);
    assert.equal(batch.btc.price, 60000);
    assert.ok(batch.btc.bid < batch.btc.price);
    assert.ok(batch.btc.ask > batch.btc.price);

    const price = await tokocryptoService.FetchTokocryptoPrice('btc');
    assert.equal(price, 60000);
  });

  it('should fetch Reku tickers and specific coin price', async () => {
    const batch = await rekuService.FetchRekuBatch();
    assert.ok(batch.btc);
    assert.equal(batch.btc.price, 60000 * 16200);

    const price = await rekuService.FetchRekuPrice('btc');
    assert.equal(price, 60000 * 16200);
  });

  it('should fetch Pintu tickers and specific coin price', async () => {
    const batch = await pintuService.FetchPintuBatch();
    assert.ok(batch.btc);
    assert.equal(batch.btc.price, 60000 * 16200);

    const price = await pintuService.FetchPintuPrice('btc');
    assert.equal(price, 60000 * 16200);
  });

  it('should fetch Gate.io tickers batch', async () => {
    const batch = await gateioService.FetchGateioBatch();
    assert.ok(batch.btc);
    assert.equal(batch.btc.price, 60000);
  });
});
