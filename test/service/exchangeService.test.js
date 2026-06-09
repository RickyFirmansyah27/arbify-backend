import { describe, it, before, after } from 'node:test';
import { strict as assert } from 'node:assert';
import { setupExchangeMock } from '../helper/exchangeMock.js';
import * as indodaxService from '../../src/adapters/gateways/Cex/IndodaxGateway.js';
import * as tokocryptoService from '../../src/adapters/gateways/Cex/TokocryptoGateway.js';
import * as rekuService from '../../src/adapters/gateways/Cex/RekuGateway.js';
import * as pintuService from '../../src/adapters/gateways/Cex/PintuGateway.js';
import * as gateioService from '../../src/adapters/gateways/Cex/GateioGateway.js';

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
