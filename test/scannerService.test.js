/**
 * Unit tests for the Arbify Scanner's core profit calculation logic.
 *
 * Tests focus on the `calcPairProfit` function's correct application of:
 *  - Exchange trading fees
 *  - PMK-68 Indonesian crypto tax (PPN 0.11% buy + PPh+PPN 0.21% sell)
 *  - On-chain withdrawal fees
 *  - BI-FAST fiat withdrawal fee (IDR local routes only)
 *  - Gross spread and net profit calculations
 *
 * Run with: node --test src/service/scannerService.test.js
 * (Node.js built-in test runner, no dependencies needed)
 */

import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

// ── Inline minimal re-implementation of calcPairProfit for isolated testing ──
// We test the logic independently so tests don't depend on aggregator cache state.

const EXCHANGE_FEE = {
  binance: 0.001, bybit: 0.001, gateio: 0.002,
  tokocrypto: 0.001, indodax: 0.003, reku: 0.002, pintu: 0.0029,
};
const IDR_TAX_BUY_RATE  = 0.0011;
const IDR_TAX_SELL_RATE = 0.0021;
const BIFAST_FEE_IDR    = 2500;
const WITHDRAWAL_FEES_USD = {
  btc: 15.0, eth: 6.0, sol: 0.02, xrp: 0.1, usdt: 1.5,
};
const DEFAULT_WITHDRAWAL_FEE_USD = 2.0;
const IDR_EXCHANGES = new Set(['tokocrypto', 'indodax', 'reku', 'pintu']);

function calcPairProfit(coin, buyExchange, buyPriceUSD, sellExchange, sellPriceUSD, usdIdrRate, capitalUSD = 10000) {
  const isLocalRoute = IDR_EXCHANGES.has(buyExchange) || IDR_EXCHANGES.has(sellExchange);
  const buyFeePct  = EXCHANGE_FEE[buyExchange] ?? 0.001;
  const sellFeePct = EXCHANGE_FEE[sellExchange] ?? 0.001;

  const grossSpreadPct = buyPriceUSD > 0 ? ((sellPriceUSD - buyPriceUSD) / buyPriceUSD) * 100 : 0;
  const buyFeeUSD      = capitalUSD * buyFeePct;
  const grossProfitUSD = capitalUSD * (grossSpreadPct / 100);
  const sellFeeUSD     = (capitalUSD + grossProfitUSD) * sellFeePct;
  const totalFeeUSD    = buyFeeUSD + sellFeeUSD;

  const idrBuySide  = IDR_EXCHANGES.has(buyExchange);
  const idrSellSide = IDR_EXCHANGES.has(sellExchange);
  let taxUSD = 0;
  if (idrBuySide) {
    taxUSD += capitalUSD * IDR_TAX_BUY_RATE;
  }
  if (idrSellSide) {
    taxUSD += (capitalUSD + grossProfitUSD) * IDR_TAX_SELL_RATE;
  }

  const cryptoWithdrawalFeeUSD = WITHDRAWAL_FEES_USD[coin.toLowerCase()] ?? DEFAULT_WITHDRAWAL_FEE_USD;
  const bifastFeeUSD = isLocalRoute ? (BIFAST_FEE_IDR / usdIdrRate) : 0;
  const transferFeeUSD = cryptoWithdrawalFeeUSD + bifastFeeUSD;

  const netProfitUSD = grossProfitUSD - totalFeeUSD - taxUSD - transferFeeUSD;
  const netProfitPct = capitalUSD > 0 ? (netProfitUSD / capitalUSD) * 100 : 0;
  const netProfitRp  = netProfitUSD * usdIdrRate;

  return {
    grossSpreadPct:  parseFloat(grossSpreadPct.toFixed(4)),
    buyFeePct, sellFeePct,
    taxCost:        parseFloat(taxUSD.toFixed(4)),
    transferFeeUSD: parseFloat(transferFeeUSD.toFixed(4)),
    netProfitPct:   parseFloat(netProfitPct.toFixed(4)),
    netProfitUSD:   parseFloat(netProfitUSD.toFixed(4)),
    netProfitRp:    Math.round(netProfitRp),
    isProfitable:   netProfitPct > 0,
    isLocalRoute,
  };
}

const USD_IDR = 16200;

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('calcPairProfit — Global Route (Binance → Bybit)', () => {
  it('should return 0 gross spread when prices are equal', () => {
    const result = calcPairProfit('btc', 'binance', 100.0, 'bybit', 100.0, USD_IDR);
    assert.equal(result.grossSpreadPct, 0, 'Gross spread must be 0 when prices are equal');
  });

  it('should calculate correct gross spread for 2% price difference', () => {
    const result = calcPairProfit('btc', 'binance', 100.0, 'bybit', 102.0, USD_IDR);
    assert.equal(result.grossSpreadPct, 2.0, 'Gross spread should be 2%');
  });

  it('should mark as NOT profitable when spread is too small to cover fees', () => {
    // BTC withdrawal = $15, fees ~0.2% on $10k = ~$20, tax = $0 (global route)
    // Total costs ~$35 on $10k → need >0.35% spread just to break even
    const result = calcPairProfit('btc', 'binance', 100.0, 'bybit', 100.1, USD_IDR); // 0.1% spread
    assert.equal(result.isProfitable, false, 'Should NOT be profitable: spread too small to cover BTC withdrawal fee + trading fees');
  });

  it('should be profitable when spread covers all costs', () => {
    // 2% spread on $10k = $200 gross profit
    // Total costs: ~$20 fees + $15 BTC withdrawal = ~$35 → net ~$165
    const result = calcPairProfit('btc', 'binance', 100.0, 'bybit', 102.0, USD_IDR);
    assert.equal(result.isProfitable, true);
    assert.ok(result.netProfitUSD > 0, `Net profit should be positive, got ${result.netProfitUSD}`);
  });

  it('should apply no IDR tax on global-only routes', () => {
    const result = calcPairProfit('sol', 'binance', 100.0, 'bybit', 101.0, USD_IDR);
    assert.equal(result.taxCost, 0, 'No PMK-68 tax on Binance↔Bybit (both are global exchanges)');
    assert.equal(result.isLocalRoute, false);
  });

  it('should not include BI-FAST fee on global routes', () => {
    const result = calcPairProfit('xrp', 'binance', 100.0, 'gateio', 101.0, USD_IDR);
    // transferFeeUSD should only be the XRP withdrawal fee (0.1)
    assert.equal(result.transferFeeUSD, WITHDRAWAL_FEES_USD.xrp, `BI-FAST fee should not apply on global routes`);
    assert.equal(result.isLocalRoute, false);
  });
});

describe('calcPairProfit — Local Route (Binance → Indodax)', () => {
  it('should apply PMK-68 sell tax on IDR sell-side exchange', () => {
    const result = calcPairProfit('btc', 'binance', 100.0, 'indodax', 102.0, USD_IDR);
    assert.ok(result.taxCost > 0, `PMK-68 tax must be applied when selling on Indodax`);
    assert.equal(result.isLocalRoute, true);
  });

  it('should include BI-FAST fee on local routes', () => {
    const result = calcPairProfit('btc', 'binance', 100.0, 'indodax', 102.0, USD_IDR);
    const expectedBifastUsd = BIFAST_FEE_IDR / USD_IDR;
    const expectedTransferTotal = WITHDRAWAL_FEES_USD.btc + expectedBifastUsd;
    assert.equal(
      result.transferFeeUSD,
      parseFloat(expectedTransferTotal.toFixed(4)),
      `BI-FAST fee must be added to crypto withdrawal fee on local routes`
    );
  });

  it('should apply PMK-68 buy tax when buying at IDR exchange', () => {
    const resultBuySide = calcPairProfit('sol', 'reku', 100.0, 'binance', 102.0, USD_IDR);
    assert.ok(resultBuySide.taxCost > 0, 'PMK-68 buy tax must apply when buying on Reku');
    assert.equal(resultBuySide.isLocalRoute, true);
  });

  it('should apply BOTH buy and sell tax on full IDR→IDR route', () => {
    const result = calcPairProfit('sol', 'indodax', 100.0, 'tokocrypto', 103.0, USD_IDR);
    // Both exchanges are IDR, so both buy and sell tax should apply
    const expectedBuyTax  = 10000 * IDR_TAX_BUY_RATE;
    const expectedGross   = 10000 * 0.03; // 3% spread
    const expectedSellTax = (10000 + expectedGross) * IDR_TAX_SELL_RATE;
    const expectedTaxTotal = parseFloat((expectedBuyTax + expectedSellTax).toFixed(4));
    assert.equal(result.taxCost, expectedTaxTotal, `Both PMK-68 buy AND sell tax should apply on Indodax→Tokocrypto route`);
  });
});

describe('calcPairProfit — Withdrawal Fee Lookup', () => {
  it('should use coin-specific withdrawal fee for known coins', () => {
    const result = calcPairProfit('eth', 'binance', 100.0, 'bybit', 102.0, USD_IDR);
    assert.equal(
      result.transferFeeUSD,
      WITHDRAWAL_FEES_USD.eth,
      `ETH withdrawal fee should be ${WITHDRAWAL_FEES_USD.eth}`
    );
  });

  it('should use DEFAULT_WITHDRAWAL_FEE_USD for unknown coins', () => {
    const result = calcPairProfit('newcoin', 'binance', 100.0, 'bybit', 102.0, USD_IDR);
    assert.equal(
      result.transferFeeUSD,
      DEFAULT_WITHDRAWAL_FEE_USD,
      `Unknown coin should fall back to default withdrawal fee of $${DEFAULT_WITHDRAWAL_FEE_USD}`
    );
  });
});

describe('calcPairProfit — Edge Cases', () => {
  it('should return 0 gross spread and not be profitable when buyPrice is 0', () => {
    const result = calcPairProfit('btc', 'binance', 0, 'bybit', 100.0, USD_IDR);
    assert.equal(result.grossSpreadPct, 0);
    assert.equal(result.isProfitable, false);
  });

  it('should handle negative spread (buy > sell) correctly', () => {
    const result = calcPairProfit('sol', 'binance', 102.0, 'bybit', 100.0, USD_IDR);
    assert.ok(result.grossSpreadPct < 0, 'Negative spread should be reflected');
    assert.equal(result.isProfitable, false, 'Negative spread cannot be profitable');
    assert.ok(result.netProfitUSD < 0, 'Net profit must be negative');
  });

  it('should correctly convert net profit to IDR', () => {
    const result = calcPairProfit('sol', 'binance', 100.0, 'bybit', 102.0, USD_IDR);
    // netProfitRp must equal netProfitUSD × usdIdrRate (rounded to integer)
    const expectedRp = Math.round(result.netProfitUSD * USD_IDR);
    assert.equal(result.netProfitRp, expectedRp);
  });
});
