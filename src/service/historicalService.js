import { binanceClient, bybitClient, gateioClient, withRetry } from '../config/axiosClient.js';
import { Logger } from '../helper/logger.js';
import { InsertTick, InsertHistoricalKline, CountHistoricalKlines } from './dbService.js';
import _ from 'lodash';

const log = Logger.with('HistoricalSync');

const coinConfig = {
  btc: { binance: 'BTCUSDT', bybit: 'BTCUSDT', gateio: 'BTC_USDT', coingecko: 'bitcoin' },
  eth: { binance: 'ETHUSDT', bybit: 'ETHUSDT', gateio: 'ETH_USDT', coingecko: 'ethereum' },
  sol: { binance: 'SOLUSDT', bybit: 'SOLUSDT', gateio: 'SOL_USDT', coingecko: 'solana' },
  xrp: { binance: 'XRPUSDT', bybit: 'XRPUSDT', gateio: 'XRP_USDT', coingecko: 'ripple' },
  ada: { binance: 'ADAUSDT', bybit: 'ADAUSDT', gateio: 'ADA_USDT', coingecko: 'cardano' },
  doge: { binance: 'DOGEUSDT', bybit: 'DOGEUSDT', gateio: 'DOGE_USDT', coingecko: 'dogecoin' },
  shib: { binance: 'SHIBUSDT', bybit: 'SHIBUSDT', gateio: 'SHIB_USDT', coingecko: 'shiba-inu' },
  avax: { binance: 'AVAXUSDT', bybit: 'AVAXUSDT', gateio: 'AVAX_USDT', coingecko: 'avalanche-2' },
  dot: { binance: 'DOTUSDT', bybit: 'DOTUSDT', gateio: 'DOT_USDT', coingecko: 'polkadot' },
  link: { binance: 'LINKUSDT', bybit: 'LINKUSDT', gateio: 'LINK_USDT', coingecko: 'chainlink' },
  trx: { binance: 'TRXUSDT', bybit: 'TRXUSDT', gateio: 'TRX_USDT', coingecko: 'tron' },
  matic: { binance: 'MATICUSDT', bybit: 'MATICUSDT', gateio: 'MATIC_USDT', coingecko: 'matic-network' },
  ltc: { binance: 'LTCUSDT', bybit: 'LTCUSDT', gateio: 'LTC_USDT', coingecko: 'litecoin' },
  near: { binance: 'NEARUSDT', bybit: 'NEARUSDT', gateio: 'NEAR_USDT', coingecko: 'near' },
  bch: { binance: 'BCHUSDT', bybit: 'BCHUSDT', gateio: 'BCH_USDT', coingecko: 'bitcoin-cash' },
  uni: { binance: 'UNIUSDT', bybit: 'UNIUSDT', gateio: 'UNI_USDT', coingecko: 'uniswap' },
  apt: { binance: 'APTUSDT', bybit: 'APTUSDT', gateio: 'APT_USDT', coingecko: 'aptos' },
  fil: { binance: 'FILUSDT', bybit: 'FILUSDT', gateio: 'FIL_USDT', coingecko: 'filecoin' },
  atom: { binance: 'ATOMUSDT', bybit: 'ATOMUSDT', gateio: 'ATOM_USDT', coingecko: 'cosmos' },
  vet: { binance: 'VETUSDT', bybit: 'VETUSDT', gateio: 'VET_USDT', coingecko: 'vechain' },
  ldo: { binance: 'LDOUSDT', bybit: 'LDOUSDT', gateio: 'LDO_USDT', coingecko: 'lido-finance' },
  arb: { binance: 'ARBUSDT', bybit: 'ARBUSDT', gateio: 'ARB_USDT', coingecko: 'arbitrum' },
  op: { binance: 'OPUSDT', bybit: 'OPUSDT', gateio: 'OP_USDT', coingecko: 'optimism' },
  grt: { binance: 'GRTUSDT', bybit: 'GRTUSDT', gateio: 'GRT_USDT', coingecko: 'the-graph' },
  algo: { binance: 'ALGOUSDT', bybit: 'ALGOUSDT', gateio: 'ALGO_USDT', coingecko: 'algorand' },
  imx: { binance: 'IMXUSDT', bybit: 'IMXUSDT', gateio: 'IMX_USDT', coingecko: 'immutable-x' },
  stx: { binance: 'STXUSDT', bybit: 'STXUSDT', gateio: 'STX_USDT', coingecko: 'blockstack' },
  rndr: { binance: 'RNDRUSDT', bybit: 'RNDRUSDT', gateio: 'RNDR_USDT', coingecko: 'render-token' },
  inj: { binance: 'INJUSDT', bybit: 'INJUSDT', gateio: 'INJ_USDT', coingecko: 'injective-protocol' },
  theta: { binance: 'THETAUSDT', bybit: 'THETAUSDT', gateio: 'THETA_USDT', coingecko: 'theta-token' },
  egld: { binance: 'EGLDUSDT', bybit: 'EGLDUSDT', gateio: 'EGLD_USDT', coingecko: 'elrond-erd-2' },
  flow: { binance: 'FLOWUSDT', bybit: 'FLOWUSDT', gateio: 'FLOW_USDT', coingecko: 'flow' },
  axs: { binance: 'AXSUSDT', bybit: 'AXSUSDT', gateio: 'AXS_USDT', coingecko: 'axie-infinity' },
  sand: { binance: 'SANDUSDT', bybit: 'SANDUSDT', gateio: 'THE-SANDBOX', coingecko: 'the-sandbox' },
  mana: { binance: 'MANAUSDT', bybit: 'MANAUSDT', gateio: 'DECENTRALAND', coingecko: 'decentraland' },
  chz: { binance: 'CHZUSDT', bybit: 'CHZUSDT', gateio: 'CHZ_USDT', coingecko: 'chiliz' },
  ape: { binance: 'APEUSDT', bybit: 'APEUSDT', gateio: 'APE_USDT', coingecko: 'apecoin' },
  aave: { binance: 'AAVEUSDT', bybit: 'AAVEUSDT', gateio: 'AAVE_USDT', coingecko: 'aave' },
  crv: { binance: 'CRVUSDT', bybit: 'CRVUSDT', gateio: 'CRV_USDT', coingecko: 'curve-dao-token' },
  mkr: { binance: 'MKRUSDT', bybit: 'MKRUSDT', gateio: 'MKR_USDT', coingecko: 'maker' },
  snx: { binance: 'SNXUSDT', bybit: 'SNXUSDT', gateio: 'SNX_USDT', coingecko: 'havven' },
  rune: { binance: 'RUNEUSDT', bybit: 'RUNEUSDT', gateio: 'RUNE_USDT', coingecko: 'thorchain' },
  wld: { binance: 'WLDUSDT', bybit: 'WLDUSDT', gateio: 'WLD_USDT', coingecko: 'worldcoin-org' },
  sui: { binance: 'SUIUSDT', bybit: 'SUIUSDT', gateio: 'SUI_USDT', coingecko: 'sui' },
  tia: { binance: 'TIAUSDT', bybit: 'TIAUSDT', gateio: 'TIA_USDT', coingecko: 'celestia' },
  sei: { binance: 'SEIUSDT', bybit: 'SEIUSDT', gateio: 'SEI_USDT', coingecko: 'sei-network' },
  jasmy: { binance: 'JASMYUSDT', bybit: 'JASMYUSDT', gateio: 'JASMY_USDT', coingecko: 'jasmycoin' },
  gala: { binance: 'GALAUSDT', bybit: 'GALAUSDT', gateio: 'GALA_USDT', coingecko: 'gala' },
  ftm: { binance: 'FTMUSDT', bybit: 'FTMUSDT', gateio: 'FTM_USDT', coingecko: 'fantom' },
  eos: { binance: 'EOSUSDT', bybit: 'EOSUSDT', gateio: 'EOS_USDT', coingecko: 'eos' }
};

const COIN_KEYS = _.keys(coinConfig);

const roundToHourISO = (isoOrMs) => {
  const d = new Date(isoOrMs);
  d.setMinutes(0, 0, 0);
  d.setMilliseconds(0);
  return d.toISOString();
};

// ─── Source fetchers ─────────────────────────────────────────────────────────
const FetchBinanceHistory = async (symbol, limit = 48) => {
  try {
    const response = await withRetry(
      () => {
        return binanceClient.get('/klines', {
          params: { symbol: symbol.toUpperCase(), interval: '1h', limit }
        });
      },
      {
        maxRetries: 3,
        baseDelayMs: 1000,
        onRetry: (error) => {
          log.debug(`Binance history retrying for ${symbol} | ${error.message}`);
        }
      }
    );

    if (!Array.isArray(response.data)) {
      return [];
    }

    return response.data.map((k) => ({
      timestamp: new Date(k[0]).toISOString(),
      price: parseFloat(k[4]),
    }));
  } catch (error) {
    log.warn(`Failed to fetch Binance historical data for ${symbol} | ${error.message}`);
  }
  return [];
};
const FetchBybitHistory = async (symbol, limit = 48) => {
  try {
    const response = await withRetry(
      () => {
        return bybitClient.get('/market/kline', {
          params: { category: 'linear', symbol: symbol.toUpperCase(), interval: '60', limit }
        });
      },
      {
        maxRetries: 3,
        baseDelayMs: 1000,
        onRetry: (error) => {
          log.debug(`Bybit history retrying for ${symbol} | ${error.message}`);
        }
      }
    );

    const list = response.data?.result?.list;
    if (!Array.isArray(list)) {
      return [];
    }

    return list.map((k) => ({
      timestamp: new Date(Number(k[0])).toISOString(),
      price: parseFloat(k[4]), // Close price
    }));
  } catch (error) {
    log.warn(`Failed to fetch Bybit historical data for ${symbol} | ${error.message}`);
  }
  return [];
};
const FetchGateioHistory = async (symbol, limit = 48) => {
  try {
    const response = await withRetry(
      () => {
        return gateioClient.get('/spot/candlesticks', {
          params: { currency_pair: symbol.toUpperCase(), limit, interval: '1h' }
        });
      },
      {
        maxRetries: 3,
        baseDelayMs: 1000,
        onRetry: (error) => {
          log.debug(`Gate.io history retrying for ${symbol} | ${error.message}`);
        }
      }
    );

    if (!Array.isArray(response.data)) {
      return [];
    }

    return response.data.map((k) => ({
      timestamp: new Date(Number(k[0]) * 1000).toISOString(),
      price: parseFloat(k[2]), // Close price
    }));
  } catch (error) {
    log.warn(`Failed to fetch Gate.io historical data for ${symbol} | ${error.message}`);
  }
  return [];
};

// ─── Main aggregator ──────────────────────────────────────────────────────────

export const SyncHistoricalData = async () => {
  log.info('Starting historical data synchronization from all sources...');

  let totalSaved = 0;

  for (const coin of COIN_KEYS) {
    const cfg = coinConfig[coin];
    log.info(`Syncing history for ${coin.toUpperCase()}...`);

    const [binanceData, coincapData, coingeckoData] = await Promise.all([
      FetchBinanceHistory(cfg.binance, 48),
      FetchBybitHistory(cfg.bybit, 48),
      FetchGateioHistory(cfg.gateio, 48)
    ]);

     const merged = {};
    const sources = [
      { data: binanceData, name: 'binance' },
      { data: coincapData, name: 'bybit' },
      { data: coingeckoData, name: 'gateio' }
    ];

    sources.forEach(({ data, name }) => {
      data.forEach((d) => {
        const hr = roundToHourISO(d.timestamp);
        merged[hr] ??= {};
        merged[hr][name] = d.price;
      });
    });

    for (const [timestamp, prices] of Object.entries(merged)) {
      const activePrices = ['binance', 'bybit', 'gateio']
        .map((provider) => ({ provider, price: prices[provider] }))
        .filter((p) => typeof p.price === 'number' && !isNaN(p.price));

      if (activePrices.length === 0) {
        continue;
      }

      activePrices.sort((a, b) => a.price - b.price);
      const bestBuy = activePrices[0];
      const bestSell = activePrices[activePrices.length - 1];
      const spread = bestSell.price - bestBuy.price;
      const spreadPercentage = bestBuy.price > 0 ? (spread / bestBuy.price) * 100 : 0;

      const tick = {
        timestamp,
        symbol: coin + 'usdt',
        binance_price: prices.binance ?? null,
        bybit_price: prices.bybit ?? null,
        gateio_price: prices.gateio ?? null,
        best_buy_price: bestBuy.price,
        best_buy_provider: bestBuy.provider,
        best_sell_price: bestSell.price,
        best_sell_provider: bestSell.provider,
        spread,
        spread_percentage: spreadPercentage
      };

      try {
        await InsertTick(tick);
        totalSaved++;
      } catch (err) {
        log.warn(`Failed to insert historical tick for ${coin} at ${timestamp}: ${err.message}`);
      }
    }
  }

  log.info(`Historical data synchronization complete. Upserted ${totalSaved} records into database.`);
};

export const SyncHistoricalKlines = async () => {
  log.info('Checking 30-day historical klines...');

  for (const coin of COIN_KEYS) {
    const cfg = coinConfig[coin];
    const binanceSymbol = cfg.binance; // e.g. BTCUSDT
    const currentCount = await CountHistoricalKlines(binanceSymbol);

    log.info(`Symbol ${binanceSymbol} has ${currentCount} historical klines in DB.`);

    if (Number(currentCount) >= 700) {
      log.info(`Historical klines for ${binanceSymbol} are already populated. Skipping sync.`);
      continue;
    }

    log.info(`Syncing 30 days of historical 1h klines for ${binanceSymbol} from Binance...`);

    try {
      const response = await withRetry(
        () => {
          return binanceClient.get('/klines', {
            params: { symbol: binanceSymbol, interval: '1h', limit: 720 }
          });
        },
        {
          maxRetries: 3,
          baseDelayMs: 1000,
          onRetry: (error) => {
            log.debug(`Binance historical klines retrying for ${binanceSymbol} | ${error.message}`);
          }
        }
      );

      if (!Array.isArray(response.data)) {
        log.warn(`Invalid response format from Binance klines for ${binanceSymbol}`);
        continue;
      }

      let inserted = 0;
      for (const k of response.data) {
        const openTime = k[0];
        const openPrice = parseFloat(k[1]);
        const highPrice = parseFloat(k[2]);
        const lowPrice = parseFloat(k[3]);
        const closePrice = parseFloat(k[4]);
        const volume = parseFloat(k[5]);
        const closeTime = k[6];

        try {
          await InsertHistoricalKline(binanceSymbol, openTime, openPrice, highPrice, lowPrice, closePrice, volume, closeTime);
          inserted++;
        } catch (err) {
          log.warn(`Failed to insert historical kline for ${binanceSymbol} at ${openTime}: ${err.message}`);
        }
      }

      log.info(`Successfully synced ${inserted} historical klines for ${binanceSymbol}.`);
    } catch (error) {
      log.error(`Failed to sync 30-day historical klines for ${binanceSymbol} | ${error.message}`);
    }
  }
};
