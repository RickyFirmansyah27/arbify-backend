import axios from 'axios';
import { Logger } from '../../infrastructure/logger/index.js';

const log = Logger.with('HyperdashGateway');
const GRAPHQL_URL = 'https://api.hyperdash.com/graphql';
const REST_URL = 'https://api.hyperdash.com/api/h/info';

const HEADERS = {
  'content-type': 'application/json',
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36'
};

export const GetTopTraders = async (groupId = 'copytraders') => {
  try {
    const response = await axios.post(GRAPHQL_URL, {
      operationName: 'GetSystemGroupTraders',
      variables: { groupId },
      query: `query GetSystemGroupTraders($groupId: ID!) {
        getSystemGroupTraders(groupId: $groupId) {
          address
          label
          verified
          displayName
          avatar
          twitter
          lastTradeAt
          lastFillAt
          portfolioGraph {
            timestamp
            value
          }
          pnl
          perpsEquity
          winrate
          pnlCohort
          sizeCohort
          totalTrades
          totalLongTrades
          totalShortTrades
          totalWinningTrades
          totalLosingTrades
          sharpe
          drawdown
          copyScore
          tag
          topAssets {
            coin
            volume
            pnl
          }
        }
      }`
    }, { headers: HEADERS, timeout: 8000 });
    return response.data?.data?.getSystemGroupTraders || [];
  } catch (err) {
    log.error(`Gagal mengambil data top traders dari Hyperdash: ${err.message}`);
    return [];
  }
};

export const GetTraderDetail = async (address) => {
  try {
    const response = await axios.post(GRAPHQL_URL, {
      operationName: 'GetTrader',
      variables: { address },
      query: `query GetTrader($address: String!) {
        getTrader(address: $address) {
          address
          displayName
          avatar
          twitter
          pnl
          perpsEquity
          winrate
          winrate7d
          winrate30d
          winrateAllTime
          pnlCohort
          sizeCohort
          totalTrades
          trades7d
          trades30d
          totalLongTrades
          totalShortTrades
          totalWinningTrades
          totalLosingTrades
          sharpe
          sharpe7d
          sharpe30d
          sharpeAllTime
          drawdown
          drawdown7d
          drawdown30d
          drawdownAllTime
          copyScore
          tag
          portfolioGraph {
            timestamp
            value
          }
        }
      }`
    }, { headers: HEADERS, timeout: 8000 });
    return response.data?.data?.getTrader || null;
  } catch (err) {
    log.error(`Gagal mengambil detail trader ${address}: ${err.message}`);
    return null;
  }
};

export const GetTraderDetailedStatsSummary = async (address) => {
  try {
    const response = await axios.post(GRAPHQL_URL, {
      operationName: 'GetTraderDetailedStatsSummary',
      variables: { address },
      query: `query GetTraderDetailedStatsSummary($address: String!) {
        getTraderDetailedStatsSummary(address: $address) {
          tradeCount
          startDate
          endDate
          completedTradePnl {
            pnl
            longPnl
            shortPnl
            fees
            net
          }
          durationStats {
            avgDurationMinutes
            medianDurationMinutes
            q1DurationMinutes
            q3DurationMinutes
          }
          longestWinStreak
        }
      }`
    }, { headers: HEADERS, timeout: 8000 });
    return response.data?.data?.getTraderDetailedStatsSummary || null;
  } catch (err) {
    log.error(`Gagal mengambil stats summary trader ${address}: ${err.message}`);
    return null;
  }
};

export const GetTraderPortfolioState = async (address) => {
  try {
    const response = await axios.post(REST_URL, {
      type: 'portfolioState',
      user: address,
      dex: 'ALL_DEXES'
    }, { headers: HEADERS, timeout: 8000 });
    return response.data || null;
  } catch (err) {
    log.error(`Gagal mengambil portfolioState trader ${address}: ${err.message}`);
    return null;
  }
};

export const GetTraderTrades = async (address, page = 1, pageSize = 40) => {
  try {
    const response = await axios.post(GRAPHQL_URL, {
      operationName: 'GetTraderCompletedTrades',
      variables: { address, page, pageSize },
      query: `query GetTraderCompletedTrades($address: String!, $page: Int, $pageSize: Int) {
        getTraderCompletedTrades(address: $address, page: $page, pageSize: $pageSize) {
          tradeCount
          trades {
            startTime
            endTime
            coin
            direction
            durationMins
            sz
            avgEntryPx
            avgExitPx
            grossPnl
            fundingPnl
            totalFees
            netPnl
          }
        }
      }`
    }, { headers: HEADERS, timeout: 8000 });
    return response.data?.data?.getTraderCompletedTrades || { tradeCount: 0, trades: [] };
  } catch (err) {
    log.error(`Gagal mengambil trades untuk ${address}: ${err.message}`);
    return { tradeCount: 0, trades: [] };
  }
};

export const GetTraderFills = async (address) => {
  try {
    const response = await axios.post(REST_URL, {
      type: 'userFills',
      user: address,
      startTime: 0,
      endTime: Date.now(),
      aggregateByTime: true
    }, { headers: HEADERS, timeout: 8000 });
    return response.data || [];
  } catch (err) {
    log.error(`Gagal mengambil fills untuk ${address}: ${err.message}`);
    return [];
  }
};

export const GetTraderPositions = async (address) => {
  try {
    const response = await axios.post(GRAPHQL_URL, {
      operationName: 'TraderPerpPositionsTooltipPoints',
      variables: { address, timestamps: [Date.now()], limit: 5 },
      query: `query TraderPerpPositionsTooltipPoints($address: String!, $timestamps: [Float!]!, $limit: Int) {
        traderPerpPositionsTooltipPoints(address: $address, timestamps: $timestamps, limit: $limit) {
          requestedTs
          positionsCount
          totalUnrealizedPnl
          positions {
            market
            size
            notionalSize
            entryPrice
            liquidationPrice
            unrealizedPnl
            fundingPnl
          }
        }
      }`
    }, { headers: HEADERS, timeout: 8000 });
    return response.data?.data?.traderPerpPositionsTooltipPoints?.[0] || null;
  } catch (err) {
    log.error(`Gagal mengambil posisi untuk ${address}: ${err.message}`);
    return null;
  }
};

export const GetPnlCalendar = async (address) => {
  try {
    const endDate = new Date().toISOString();
    const startDate = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString();
    const response = await axios.post(GRAPHQL_URL, {
      operationName: 'GetPnlCalendar',
      variables: { walletAddress: address, startDate, endDate },
      query: `query GetPnlCalendar($walletAddress: String!, $startDate: DateTime, $endDate: DateTime) {
        pnlCalendar(
          walletAddress: $walletAddress
          startDate: $startDate
          endDate: $endDate
        ) {
          calendar {
            date
            pnl
            pnlPercent
          }
        }
      }`
    }, { headers: HEADERS, timeout: 8000 });
    return response.data?.data?.pnlCalendar?.calendar || [];
  } catch (err) {
    log.error(`Gagal mengambil PnlCalendar untuk ${address}: ${err.message}`);
    return [];
  }
};

export const GetPortfolio = async (address) => {
  try {
    const response = await axios.post('https://api.hyperliquid.xyz/info', {
      type: 'portfolio',
      user: address
    }, { headers: HEADERS, timeout: 8000 });
    return response.data || null;
  } catch (err) {
    log.error(`Gagal mengambil portfolio dari hyperliquid.xyz untuk ${address}: ${err.message}`);
    return null;
  }
};

export const GetSubAccounts = async (address) => {
  try {
    const response = await axios.post(REST_URL, {
      type: 'subAccounts',
      user: address
    }, { headers: HEADERS, timeout: 8000 });
    return response.data || null;
  } catch (err) {
    log.error(`Gagal mengambil subAccounts untuk ${address}: ${err.message}`);
    return null;
  }
};

export const GetDelegations = async (address) => {
  try {
    const response = await axios.post(REST_URL, {
      type: 'delegations',
      user: address
    }, { headers: HEADERS, timeout: 8000 });
    return response.data || null;
  } catch (err) {
    log.error(`Gagal mengambil delegations untuk ${address}: ${err.message}`);
    return null;
  }
};
