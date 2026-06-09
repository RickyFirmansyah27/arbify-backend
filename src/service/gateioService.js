import { gateioClient, withRetry } from '../infrastructure/config/axiosClient.js';
import { Logger } from '../infrastructure/logger/index.js';

const log = Logger.with('GateioService');

/**
 * All Gate.io SPOT ticker symbols for supported coins.
 * Format: COIN_USDT (Gate.io spot uses underscore separator)
 * Verified against Gate.io spot market listings May 2026.
 */
const GATEIO_SYMBOLS = {
  btc:   'BTC_USDT',
  eth:   'ETH_USDT',
  sol:   'SOL_USDT',
  xrp:   'XRP_USDT',
  ada:   'ADA_USDT',
  doge:  'DOGE_USDT',
  shib:  'SHIB_USDT',
  avax:  'AVAX_USDT',
  dot:   'DOT_USDT',
  link:  'LINK_USDT',
  trx:   'TRX_USDT',
  ltc:   'LTC_USDT',
  near:  'NEAR_USDT',
  bch:   'BCH_USDT',
  uni:   'UNI_USDT',
  apt:   'APT_USDT',
  fil:   'FIL_USDT',
  atom:  'ATOM_USDT',
  vet:   'VET_USDT',
  ldo:   'LDO_USDT',
  arb:   'ARB_USDT',
  op:    'OP_USDT',
  grt:   'GRT_USDT',
  algo:  'ALGO_USDT',
  imx:   'IMX_USDT',
  stx:   'STX_USDT',
  rndr:  'RNDR_USDT',
  inj:   'INJ_USDT',
  theta: 'THETA_USDT',
  egld:  'EGLD_USDT',
  flow:  'FLOW_USDT',
  axs:   'AXS_USDT',
  sand:  'SAND_USDT',  // FIXED: was 'THE-SANDBOX' (wrong)
  mana:  'MANA_USDT',  // FIXED: was 'DECENTRALAND' (wrong)
  chz:   'CHZ_USDT',
  ape:   'APE_USDT',
  aave:  'AAVE_USDT',
  crv:   'CRV_USDT',
  mkr:   'MKR_USDT',
  snx:   'SNX_USDT',
  rune:  'RUNE_USDT',
  wld:   'WLD_USDT',
  sui:   'SUI_USDT',
  tia:   'TIA_USDT',
  sei:   'SEI_USDT',
  jasmy: 'JASMY_USDT',
  gala:  'GALA_USDT',
  ftm:   'FTM_USDT',
  eos:   'EOS_USDT',
};

const COIN_KEYS = Object.keys(GATEIO_SYMBOLS);

// Build a reverse lookup map for fast ticker matching
const symbolToCoin = {};
COIN_KEYS.forEach((coin) => {
  symbolToCoin[GATEIO_SYMBOLS[coin]] = coin;
});

export const FetchGateioBatch = async () => {
  try {
    const response = await withRetry(
      () => {
        return gateioClient.get('/spot/tickers');
      },
      {
        maxRetries: 3,
        baseDelayMs: 1000,
        onRetry: (error) => {
          log.debug(`Gate.io batch tickers retrying | ${error.message}`);
        }
      }
    );

    const list = response.data;
    if (!Array.isArray(list)) {
      return {};
    }

    const out = {};
    list.forEach((item) => {
      const coin = symbolToCoin[item.currency_pair];
      if (coin && item.last && parseFloat(item.last) > 0) {
        out[coin] = {
          price:    parseFloat(item.last),
          bid:      parseFloat(item.highest_bid ?? item.last),
          ask:      parseFloat(item.lowest_ask ?? item.last),
          change24h: parseFloat(item.change_percentage ?? 0),
          volume24h: parseFloat(item.base_volume ?? 0),
          marketCap: 0,
        };
      }
    });

    log.debug(`Gate.io: fetched ${Object.keys(out).length}/${COIN_KEYS.length} coins`);
    return out;
  } catch (error) {
    log.warn(`Failed to fetch Gate.io ticker batch | ${error.message}`);
  }
  return {};
};
