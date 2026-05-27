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

/** @type {Record<string, { binance: string, bybit: string, gateio: string, coingecko?: string }>} */
export const coinConfig = {
  btc:   { binance: 'BTCUSDT',   bybit: 'BTCUSDT',   gateio: 'BTC_USDT',   coingecko: 'bitcoin' },
  eth:   { binance: 'ETHUSDT',   bybit: 'ETHUSDT',   gateio: 'ETH_USDT',   coingecko: 'ethereum' },
  bnb:   { binance: 'BNBUSDT',   bybit: 'BNBUSDT',   gateio: 'BNB_USDT',   coingecko: 'binancecoin' },
  sol:   { binance: 'SOLUSDT',   bybit: 'SOLUSDT',   gateio: 'SOL_USDT',   coingecko: 'solana' },
  xrp:   { binance: 'XRPUSDT',   bybit: 'XRPUSDT',   gateio: 'XRP_USDT',   coingecko: 'ripple' },
  ada:   { binance: 'ADAUSDT',   bybit: 'ADAUSDT',   gateio: 'ADA_USDT',   coingecko: 'cardano' },
  doge:  { binance: 'DOGEUSDT',  bybit: 'DOGEUSDT',  gateio: 'DOGE_USDT',  coingecko: 'dogecoin' },
  shib:  { binance: 'SHIBUSDT',  bybit: 'SHIBUSDT',  gateio: 'SHIB_USDT',  coingecko: 'shiba-inu' },
  avax:  { binance: 'AVAXUSDT',  bybit: 'AVAXUSDT',  gateio: 'AVAX_USDT',  coingecko: 'avalanche-2' },
  dot:   { binance: 'DOTUSDT',   bybit: 'DOTUSDT',   gateio: 'DOT_USDT',   coingecko: 'polkadot' },
  link:  { binance: 'LINKUSDT',  bybit: 'LINKUSDT',  gateio: 'LINK_USDT',  coingecko: 'chainlink' },
  trx:   { binance: 'TRXUSDT',   bybit: 'TRXUSDT',   gateio: 'TRX_USDT',   coingecko: 'tron' },
  ltc:   { binance: 'LTCUSDT',   bybit: 'LTCUSDT',   gateio: 'LTC_USDT',   coingecko: 'litecoin' },
  near:  { binance: 'NEARUSDT',  bybit: 'NEARUSDT',  gateio: 'NEAR_USDT',  coingecko: 'near' },
  bch:   { binance: 'BCHUSDT',   bybit: 'BCHUSDT',   gateio: 'BCH_USDT',   coingecko: 'bitcoin-cash' },
  uni:   { binance: 'UNIUSDT',   bybit: 'UNIUSDT',   gateio: 'UNI_USDT',   coingecko: 'uniswap' },
  apt:   { binance: 'APTUSDT',   bybit: 'APTUSDT',   gateio: 'APT_USDT',   coingecko: 'aptos' },
  fil:   { binance: 'FILUSDT',   bybit: 'FILUSDT',   gateio: 'FIL_USDT',   coingecko: 'filecoin' },
  atom:  { binance: 'ATOMUSDT',  bybit: 'ATOMUSDT',  gateio: 'ATOM_USDT',  coingecko: 'cosmos' },
  vet:   { binance: 'VETUSDT',   bybit: 'VETUSDT',   gateio: 'VET_USDT',   coingecko: 'vechain' },
  ldo:   { binance: 'LDOUSDT',   bybit: 'LDOUSDT',   gateio: 'LDO_USDT',   coingecko: 'lido-finance' },
  arb:   { binance: 'ARBUSDT',   bybit: 'ARBUSDT',   gateio: 'ARB_USDT',   coingecko: 'arbitrum' },
  op:    { binance: 'OPUSDT',    bybit: 'OPUSDT',    gateio: 'OP_USDT',    coingecko: 'optimism' },
  grt:   { binance: 'GRTUSDT',   bybit: 'GRTUSDT',   gateio: 'GRT_USDT',   coingecko: 'the-graph' },
  algo:  { binance: 'ALGOUSDT',  bybit: 'ALGOUSDT',  gateio: 'ALGO_USDT',  coingecko: 'algorand' },
  imx:   { binance: 'IMXUSDT',   bybit: 'IMXUSDT',   gateio: 'IMX_USDT',   coingecko: 'immutable-x' },
  stx:   { binance: 'STXUSDT',   bybit: 'STXUSDT',   gateio: 'STX_USDT',   coingecko: 'blockstack' },
  rndr:  { binance: 'RNDRUSDT',  bybit: 'RNDRUSDT',  gateio: 'RNDR_USDT',  coingecko: 'render-token' },
  inj:   { binance: 'INJUSDT',   bybit: 'INJUSDT',   gateio: 'INJ_USDT',   coingecko: 'injective-protocol' },
  theta: { binance: 'THETAUSDT', bybit: 'THETAUSDT', gateio: 'THETA_USDT', coingecko: 'theta-token' },
  egld:  { binance: 'EGLDUSDT',  bybit: 'EGLDUSDT',  gateio: 'EGLD_USDT',  coingecko: 'elrond-erd-2' },
  flow:  { binance: 'FLOWUSDT',  bybit: 'FLOWUSDT',  gateio: 'FLOW_USDT',  coingecko: 'flow' },
  axs:   { binance: 'AXSUSDT',   bybit: 'AXSUSDT',   gateio: 'AXS_USDT',   coingecko: 'axie-infinity' },
  // FIXED: Gate.io uses standard COIN_USDT format for these (was wrong: 'THE-SANDBOX', 'DECENTRALAND')
  sand:  { binance: 'SANDUSDT',  bybit: 'SANDUSDT',  gateio: 'SAND_USDT',  coingecko: 'the-sandbox' },
  mana:  { binance: 'MANAUSDT',  bybit: 'MANAUSDT',  gateio: 'MANA_USDT',  coingecko: 'decentraland' },
  chz:   { binance: 'CHZUSDT',   bybit: 'CHZUSDT',   gateio: 'CHZ_USDT',   coingecko: 'chiliz' },
  ape:   { binance: 'APEUSDT',   bybit: 'APEUSDT',   gateio: 'APE_USDT',   coingecko: 'apecoin' },
  aave:  { binance: 'AAVEUSDT',  bybit: 'AAVEUSDT',  gateio: 'AAVE_USDT',  coingecko: 'aave' },
  crv:   { binance: 'CRVUSDT',   bybit: 'CRVUSDT',   gateio: 'CRV_USDT',   coingecko: 'curve-dao-token' },
  mkr:   { binance: 'MKRUSDT',   bybit: 'MKRUSDT',   gateio: 'MKR_USDT',   coingecko: 'maker' },
  snx:   { binance: 'SNXUSDT',   bybit: 'SNXUSDT',   gateio: 'SNX_USDT',   coingecko: 'havven' },
  rune:  { binance: 'RUNEUSDT',  bybit: 'RUNEUSDT',  gateio: 'RUNE_USDT',  coingecko: 'thorchain' },
  wld:   { binance: 'WLDUSDT',   bybit: 'WLDUSDT',   gateio: 'WLD_USDT',   coingecko: 'worldcoin-org' },
  sui:   { binance: 'SUIUSDT',   bybit: 'SUIUSDT',   gateio: 'SUI_USDT',   coingecko: 'sui' },
  tia:   { binance: 'TIAUSDT',   bybit: 'TIAUSDT',   gateio: 'TIA_USDT',   coingecko: 'celestia' },
  sei:   { binance: 'SEIUSDT',   bybit: 'SEIUSDT',   gateio: 'SEI_USDT',   coingecko: 'sei-network' },
  jasmy: { binance: 'JASMYUSDT', bybit: 'JASMYUSDT', gateio: 'JASMY_USDT', coingecko: 'jasmycoin' },
  gala:  { binance: 'GALAUSDT',  bybit: 'GALAUSDT',  gateio: 'GALA_USDT',  coingecko: 'gala' },
  ftm:   { binance: 'FTMUSDT',   bybit: 'FTMUSDT',   gateio: 'FTM_USDT',   coingecko: 'fantom' },
  eos:   { binance: 'EOSUSDT',   bybit: 'EOSUSDT',   gateio: 'EOS_USDT',   coingecko: 'eos' },
};

/** All coin short keys (e.g. ['btc', 'eth', ...]) */
export const COIN_KEYS = Object.keys(coinConfig);
