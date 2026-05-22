import { GetHistoricalKlines } from './dbService.js';
import { Logger } from '../helper/logger.js';

const log = Logger.with('RuleEngine');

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
  }
};

export const RunBacktest = async (rule, fromIso, toIso) => {
  const fromTimeMs = new Date(fromIso).getTime();
  const toTimeMs = new Date(toIso).getTime();

  log.info(`Running backtest for rule "${rule.name}" (${rule.rule_type}) from ${fromIso} to ${toIso}`);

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
    triggers
  };
};

export const RegisterRuleStrategy = (ruleType, evaluationFn) => {
  evaluators[ruleType] = evaluationFn;
  log.info(`Registered custom rule strategy: ${ruleType}`);
};
