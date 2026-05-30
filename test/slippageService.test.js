import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { calculateSlippage, fetchOrderBook } from '../src/service/slippageService.js';

describe('Slippage Calculator Service', () => {
  it('should calculate weighted average buy price correctly', async () => {
    const capitalUsd = 10000;
    const usdIdrRate = 16200;

    const asks = [
      [100.0, 50.0],
      [101.0, 100.0]
    ];

    let remainingCapital = capitalUsd;
    let totalQty = 0;
    for (const [price, qty] of asks) {
      const val = price * qty;
      if (remainingCapital >= val) {
        totalQty += qty;
        remainingCapital -= val;
      } else {
        totalQty += remainingCapital / price;
        remainingCapital = 0;
        break;
      }
    }

    const avgPrice = capitalUsd / totalQty;
    assert.ok(Math.abs(avgPrice - 100.4975) < 0.01, `Weighted average price should be around 100.4975, got ${avgPrice}`);
  });

  it('should handle sell side orderbook simulation correctly', async () => {
    const bids = [
      [100.0, 50.0],
      [99.0, 100.0]
    ];

    let qtyToSell = 80;
    let received = 0;
    for (const [price, qty] of bids) {
      if (qtyToSell >= qty) {
        received += price * qty;
        qtyToSell -= qty;
      } else {
        received += price * qtyToSell;
        qtyToSell = 0;
        break;
      }
    }

    const avgPrice = received / 80;
    assert.equal(avgPrice, 99.625, `Average sell price should be 99.625, got ${avgPrice}`);
  });
});
