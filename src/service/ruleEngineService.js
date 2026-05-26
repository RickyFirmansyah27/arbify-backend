import { GetHistoricalKlines, GetTicksForBacktest } from './dbService.js';
import { Logger } from '../helper/logger.js';

const log = Logger.with('RuleEngine');

const EXCHANGE_FEE = {
  binance: 0.001,     // 0.10%
  bybit: 0.001,       // 0.10%
  gateio: 0.002,      // 0.20%
  tokocrypto: 0.001,  // 0.10%
  indodax: 0.003,     // 0.30%
  reku: 0.002,        // 0.20%
  pintu: 0.0029,      // 0.29%
};

const LOCAL_EXCHANGES = new Set(['tokocrypto', 'indodax', 'reku', 'pintu']);

const evaluators = {
  PRICE_ABOVE: (kline, index, klines, rule) => {
    if (kline.close_price >= rule.threshold) {
      return {
        triggered: true,
        message: `${rule.symbol.toUpperCase()} close price $${kline.close_price} is above threshold $${rule.threshold}`
      };
    }
    return { triggered: false };
  },

  PRICE_BELOW: (kline, index, klines, rule) => {
    if (kline.close_price <= rule.threshold) {
      return {
        triggered: true,
        message: `${rule.symbol.toUpperCase()} close price $${kline.close_price} is below threshold $${rule.threshold}`
      };
    }
    return { triggered: false };
  },

  PRICE_DROP_PERCENT: (kline, index, klines, rule) => {
    const window = rule.time_window_hours || 1;
    if (index < window) {
      return { triggered: false };
    }
    const prevKline = klines[index - window];
    const prevClose = prevKline.close_price;
    const currentClose = kline.close_price;
    const drop = ((prevClose - currentClose) / prevClose) * 100;

    if (drop >= rule.threshold) {
      return {
        triggered: true,
        message: `${rule.symbol.toUpperCase()} dropped by ${drop.toFixed(2)}% (from $${prevClose} to $${currentClose}) in ${window} hour(s) (threshold: ${rule.threshold}%)`
      };
    }
    return { triggered: false };
  },

  PRICE_RISE_PERCENT: (kline, index, klines, rule) => {
    const window = rule.time_window_hours || 1;
    if (index < window) {
      return { triggered: false };
    }
    const prevKline = klines[index - window];
    const prevClose = prevKline.close_price;
    const currentClose = kline.close_price;
    const rise = ((currentClose - prevClose) / prevClose) * 100;

    if (rise >= rule.threshold) {
      return {
        triggered: true,
        message: `${rule.symbol.toUpperCase()} rose by ${rise.toFixed(2)}% (from $${prevClose} to $${currentClose}) in ${window} hour(s) (threshold: ${rule.threshold}%)`
      };
    }
    return { triggered: false };
  },

  SPREAD_ABOVE: (tick, index, ticks, rule) => {
    if (tick.spread_percentage >= rule.threshold) {
      return {
        triggered: true,
        message: `Spread ${tick.spread_percentage.toFixed(3)}% between ${tick.best_buy_provider.toUpperCase()} and ${tick.best_sell_provider.toUpperCase()} is above threshold ${rule.threshold}%`
      };
    }
    return { triggered: false };
  }
};

export const RunBacktest = async (rule, fromIso, toIso) => {
  log.info(`Running backtest for rule "${rule.name}" (${rule.rule_type}) from ${fromIso} to ${toIso}`);

  if (rule.rule_type === 'SPREAD_ABOVE') {
    const ticks = await GetTicksForBacktest(rule.symbol, fromIso, toIso);
    log.info(`Fetched ${ticks.length} historical ticks for spread simulation.`);

    const evaluator = evaluators.SPREAD_ABOVE;
    const triggers = [];
    let totalTriggers = 0;
    
    // Financial simulation params
    const initialCapital = 1000; // $1,000 USD allocation per trade
    let totalNetPnl = 0;
    let totalFees = 0;
    let profitableTrades = 0;
    let unprofitableTrades = 0;

    for (let i = 0; i < ticks.length; i++) {
      const tick = ticks[i];
      const result = evaluator(tick, i, ticks, rule);

      if (result.triggered) {
        totalTriggers++;
        
        // Fee and Tax Simulator (PMK-68 and BI-FAST support)
        const buyEx = tick.best_buy_provider;
        const sellEx = tick.best_sell_provider;
        const isLocal = LOCAL_EXCHANGES.has(buyEx) || LOCAL_EXCHANGES.has(sellEx);

        const buyFee = initialCapital * (EXCHANGE_FEE[buyEx] ?? 0.001);
        const sellFee = initialCapital * (EXCHANGE_FEE[sellEx] ?? 0.001);
        
        // PMK-68: 0.21% tax applied on transaction value if using local exchange
        const tax = isLocal ? initialCapital * 0.0021 * 2 : 0; 
        
        // BI-FAST: Rp 2,500 (~$0.16) if local transfer route, else network transfer fee ($1.5)
        const transferFee = isLocal ? (2500 / 16150) : 1.5;

        const grossProfit = initialCapital * (tick.spread_percentage / 100);
        const netProfit = grossProfit - buyFee - sellFee - tax - transferFee;

        totalNetPnl += netProfit;
        totalFees += (buyFee + sellFee + tax + transferFee);

        if (netProfit > 0) {
          profitableTrades++;
        } else {
          unprofitableTrades++;
        }

        triggers.push({
          timestamp: tick.timestamp,
          open: tick.best_buy_price,
          high: tick.best_sell_price,
          low: tick.best_buy_price,
          close: tick.best_sell_price,
          volume: tick.spread,
          message: `Buy ${buyEx.toUpperCase()} ($${tick.best_buy_price.toFixed(2)}) → Sell ${sellEx.toUpperCase()} ($${tick.best_sell_price.toFixed(2)}) | Net PnL: $${netProfit.toFixed(2)} (Spread: +${tick.spread_percentage.toFixed(3)}%)`,
          buy_exchange: buyEx,
          sell_exchange: sellEx,
          buy_price: tick.best_buy_price,
          sell_price: tick.best_sell_price,
          spread_pct: tick.spread_percentage,
          net_profit_usd: netProfit
        });
      }
    }

    return {
      rule_id: rule.id,
      rule_name: rule.name,
      rule_type: rule.rule_type,
      symbol: rule.symbol,
      total_candles_evaluated: ticks.length,
      total_triggers: totalTriggers,
      initial_capital: initialCapital,
      final_capital: initialCapital + totalNetPnl,
      total_net_pnl_usd: totalNetPnl,
      roi_percentage: (totalNetPnl / initialCapital) * 100,
      total_fees_usd: totalFees,
      win_rate_percentage: totalTriggers > 0 ? (profitableTrades / totalTriggers) * 100 : 0,
      profitable_trades_count: profitableTrades,
      unprofitable_trades_count: unprofitableTrades,
      triggers
    };
  } else {
    // Standard price rules evaluation (PRICE_ABOVE, PRICE_BELOW, etc.)
    const fromTimeMs = new Date(fromIso).getTime();
    const toTimeMs = new Date(toIso).getTime();
    const klines = await GetHistoricalKlines(rule.symbol, fromTimeMs, toTimeMs);
    log.info(`Fetched ${klines.length} historical klines for simulation.`);

    const evaluator = evaluators[rule.rule_type];
    if (!evaluator) {
      throw new Error(`Unsupported rule type: ${rule.rule_type}`);
    }

    const triggers = [];
    let totalTriggers = 0;

    for (let i = 0; i < klines.length; i++) {
      const kline = klines[i];
      const result = evaluator(kline, i, klines, rule);

      if (result.triggered) {
        totalTriggers++;
        triggers.push({
          timestamp: new Date(Number(kline.open_time)).toISOString(),
          open: kline.open_price,
          high: kline.high_price,
          low: kline.low_price,
          close: kline.close_price,
          volume: kline.volume,
          message: result.message
        });
      }
    }

    return {
      rule_id: rule.id,
      rule_name: rule.name,
      rule_type: rule.rule_type,
      symbol: rule.symbol,
      total_candles_evaluated: klines.length,
      total_triggers: totalTriggers,
      initial_capital: 1000,
      final_capital: 1000,
      total_net_pnl_usd: 0,
      roi_percentage: 0,
      total_fees_usd: 0,
      win_rate_percentage: 0,
      profitable_trades_count: 0,
      unprofitable_trades_count: 0,
      triggers
    };
  }
};

export const RegisterRuleStrategy = (ruleType, evaluationFn) => {
  evaluators[ruleType] = evaluationFn;
  log.info(`Registered custom rule strategy: ${ruleType}`);
};
