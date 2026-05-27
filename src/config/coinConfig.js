/**
 * @fileoverview Shared coin configuration for all exchange services.
 *
 * Single source of truth for exchange symbol mappings.
 * Consumed by: aggregatorService.js, historicalService.js
 *
 * ⚠️ EXCHANGE AVAILABILITY NOTES:
 * - Bybit: SPOT perpetual linear pairs — most USDT-margined coins available
 * - Gate.io: SPOT tickers format = COIN_USDT (verified)
 * - Tokocrypto: USDT pairs (mirrors Binance listing, not all coins)
 * - Indodax: IDR pairs — not all coins listed (e.g. FLOW, EGLD, etc. not available)
 * - Reku: IDR pairs — smaller selection than Indodax
 * - Pintu: IDR pairs — selection limited to major + selected altcoins (NO MATIC/POL)
 *
 * NOTE: MATIC removed — rebranded to POL on most exchanges, symbol inconsistency
 * causes phantom data. Indodax/Pintu list it as MATIC (IDR) but Bybit/Binance use
 * POL. Excluded to avoid fake spreads.
 */

/** @type {Record<string, { binance: string, bybit: string, gateio: string }>} */
export const coinConfig = {
  btc:   { binance: 'BTCUSDT',   bybit: 'BTCUSDT',   gateio: 'BTC_USDT' },
  eth:   { binance: 'ETHUSDT',   bybit: 'ETHUSDT',   gateio: 'ETH_USDT' },
  bnb:   { binance: 'BNBUSDT',   bybit: 'BNBUSDT',   gateio: 'BNB_USDT' },
  sol:   { binance: 'SOLUSDT',   bybit: 'SOLUSDT',   gateio: 'SOL_USDT' },
  xrp:   { binance: 'XRPUSDT',   bybit: 'XRPUSDT',   gateio: 'XRP_USDT' },
  ada:   { binance: 'ADAUSDT',   bybit: 'ADAUSDT',   gateio: 'ADA_USDT' },
  doge:  { binance: 'DOGEUSDT',  bybit: 'DOGEUSDT',  gateio: 'DOGE_USDT' },
  shib:  { binance: 'SHIBUSDT',  bybit: 'SHIBUSDT',  gateio: 'SHIB_USDT' },
  avax:  { binance: 'AVAXUSDT',  bybit: 'AVAXUSDT',  gateio: 'AVAX_USDT' },
  dot:   { binance: 'DOTUSDT',   bybit: 'DOTUSDT',   gateio: 'DOT_USDT' },
  link:  { binance: 'LINKUSDT',  bybit: 'LINKUSDT',  gateio: 'LINK_USDT' },
  trx:   { binance: 'TRXUSDT',   bybit: 'TRXUSDT',   gateio: 'TRX_USDT' },
  ltc:   { binance: 'LTCUSDT',   bybit: 'LTCUSDT',   gateio: 'LTC_USDT' },
  near:  { binance: 'NEARUSDT',  bybit: 'NEARUSDT',  gateio: 'NEAR_USDT' },
  bch:   { binance: 'BCHUSDT',   bybit: 'BCHUSDT',   gateio: 'BCH_USDT' },
  uni:   { binance: 'UNIUSDT',   bybit: 'UNIUSDT',   gateio: 'UNI_USDT' },
  apt:   { binance: 'APTUSDT',   bybit: 'APTUSDT',   gateio: 'APT_USDT' },
  fil:   { binance: 'FILUSDT',   bybit: 'FILUSDT',   gateio: 'FIL_USDT' },
  atom:  { binance: 'ATOMUSDT',  bybit: 'ATOMUSDT',  gateio: 'ATOM_USDT' },
  vet:   { binance: 'VETUSDT',   bybit: 'VETUSDT',   gateio: 'VET_USDT' },
  ldo:   { binance: 'LDOUSDT',   bybit: 'LDOUSDT',   gateio: 'LDO_USDT' },
  arb:   { binance: 'ARBUSDT',   bybit: 'ARBUSDT',   gateio: 'ARB_USDT' },
  op:    { binance: 'OPUSDT',    bybit: 'OPUSDT',    gateio: 'OP_USDT' },
  grt:   { binance: 'GRTUSDT',   bybit: 'GRTUSDT',   gateio: 'GRT_USDT' },
  algo:  { binance: 'ALGOUSDT',  bybit: 'ALGOUSDT',  gateio: 'ALGO_USDT' },
  imx:   { binance: 'IMXUSDT',   bybit: 'IMXUSDT',   gateio: 'IMX_USDT' },
  stx:   { binance: 'STXUSDT',   bybit: 'STXUSDT',   gateio: 'STX_USDT' },
  rndr:  { binance: 'RNDRUSDT',  bybit: 'RNDRUSDT',  gateio: 'RNDR_USDT' },
  inj:   { binance: 'INJUSDT',   bybit: 'INJUSDT',   gateio: 'INJ_USDT' },
  theta: { binance: 'THETAUSDT', bybit: 'THETAUSDT', gateio: 'THETA_USDT' },
  egld:  { binance: 'EGLDUSDT',  bybit: 'EGLDUSDT',  gateio: 'EGLD_USDT' },
  flow:  { binance: 'FLOWUSDT',  bybit: 'FLOWUSDT',  gateio: 'FLOW_USDT' },
  axs:   { binance: 'AXSUSDT',   bybit: 'AXSUSDT',   gateio: 'AXS_USDT' },
  sand:  { binance: 'SANDUSDT',  bybit: 'SANDUSDT',  gateio: 'SAND_USDT' },
  mana:  { binance: 'MANAUSDT',  bybit: 'MANAUSDT',  gateio: 'MANA_USDT' },
  chz:   { binance: 'CHZUSDT',   bybit: 'CHZUSDT',   gateio: 'CHZ_USDT' },
  ape:   { binance: 'APEUSDT',   bybit: 'APEUSDT',   gateio: 'APE_USDT' },
  aave:  { binance: 'AAVEUSDT',  bybit: 'AAVEUSDT',  gateio: 'AAVE_USDT' },
  crv:   { binance: 'CRVUSDT',   bybit: 'CRVUSDT',   gateio: 'CRV_USDT' },
  mkr:   { binance: 'MKRUSDT',   bybit: 'MKRUSDT',   gateio: 'MKR_USDT' },
  snx:   { binance: 'SNXUSDT',   bybit: 'SNXUSDT',   gateio: 'SNX_USDT' },
  rune:  { binance: 'RUNEUSDT',  bybit: 'RUNEUSDT',  gateio: 'RUNE_USDT' },
  wld:   { binance: 'WLDUSDT',   bybit: 'WLDUSDT',   gateio: 'WLD_USDT' },
  sui:   { binance: 'SUIUSDT',   bybit: 'SUIUSDT',   gateio: 'SUI_USDT' },
  tia:   { binance: 'TIAUSDT',   bybit: 'TIAUSDT',   gateio: 'TIA_USDT' },
  sei:   { binance: 'SEIUSDT',   bybit: 'SEIUSDT',   gateio: 'SEI_USDT' },
  jasmy: { binance: 'JASMYUSDT', bybit: 'JASMYUSDT', gateio: 'JASMY_USDT' },
  gala:  { binance: 'GALAUSDT',  bybit: 'GALAUSDT',  gateio: 'GALA_USDT' },
  ftm:   { binance: 'FTMUSDT',   bybit: 'FTMUSDT',   gateio: 'FTM_USDT' },
  eos:   { binance: 'EOSUSDT',   bybit: 'EOSUSDT',   gateio: 'EOS_USDT' },
};

/** All coin short keys (e.g. ['btc', 'eth', ...]) */
export const COIN_KEYS = Object.keys(coinConfig);
