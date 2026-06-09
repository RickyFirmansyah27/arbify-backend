import axios from 'axios';
import { Logger } from '../infrastructure/logger/index.js';

const log = Logger.with('WhaleAlertService');

// Parse the special CSV alert format from whale-alert.io/data.json
export const parseWhaleAlertString = (str) => {
  const cleanStr = str.replace(/\\"/g, '"');
  const match = cleanStr.match(/^(\d+),([^,]*),"([^"]+)","([^"]+)","([^"]+)",(https?:\/\/\S+)$/);
  if (match) {
    return {
      timestamp: parseInt(match[1], 10),
      emojis: match[2],
      amount_coin: match[3],
      amount_usd: match[4],
      description: match[5],
      transaction_url: match[6]
    };
  }
  
  // Fallback simple CSV parsing
  const parts = cleanStr.split(',');
  if (parts.length >= 6) {
    return {
      timestamp: parseInt(parts[0], 10),
      emojis: parts[1],
      amount_coin: parts[2].replace(/"/g, ''),
      amount_usd: parts[3].replace(/"/g, ''),
      description: parts[4].replace(/"/g, ''),
      transaction_url: parts[parts.length - 1]
    };
  }
  return null;
};

/**
 * Fetch Whale Alerts live from whale-alert.io using browser-like headers
 * matching the user's successful Postman/browser request.
 * @returns {Promise<Array>} List of parsed whale alerts
 */
export const FetchWhaleAlertsLive = async () => {
  const url = 'https://whale-alert.io/data.json?alerts=9&prices=BTC&hodl=bitcoin%2CBTC&potential_profit=bitcoin%2CBTC&average_buy_price=bitcoin%2CBTC&realized_profit=bitcoin%2CBTC&volume=bitcoin%2CBTC&news=true';
  
  try {
    const response = await axios.get(url, {
      headers: {
        'accept': '*/*',
        'accept-language': 'en-US,en;q=0.9,id;q=0.8,ar;q=0.7,zh-CN;q=0.6,zh;q=0.5,hi;q=0.4',
        'cookie': '_csrf=MTc3OTg4MTY1NHxJbU5tVEVoUlMwaHVVR1JhYUhGelRIQlNaVFJCZHpCRmFESmFTWEJHYUdReEwzQm1ZVlpSZGtwU05FRTlJZ289fM-vDLnHy6xkRuJhik9f3Hz73o_S3dJIc0QGxYb0DyIW',
        'referer': 'https://whale-alert.io/',
        'sec-ch-ua': '"Opera GX";v="131", "Not.A/Brand";v="8", "Chromium";v="147"',
        'sec-ch-ua-mobile': '?0',
        'sec-ch-ua-platform': '"Windows"',
        'sec-fetch-dest': 'empty',
        'sec-fetch-mode': 'cors',
        'sec-fetch-site': 'same-origin',
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36 OPR/131.0.0.0',
        'x-requested-with': 'XMLHttpRequest'
      },
      timeout: 10000
    });

    const alerts = response.data?.alerts;
    if (!Array.isArray(alerts)) {
      log.debug('No alerts array returned in whale-alert response.');
      return [];
    }

    const parsedAlerts = [];
    for (const alertStr of alerts) {
      const parsed = parseWhaleAlertString(alertStr);
      if (parsed) {
        parsedAlerts.push({
          // Generate a deterministic and unique id based on timestamp + amount_usd
          id: 'whale_' + parsed.timestamp + '_' + parsed.amount_usd.replace(/[^a-zA-Z0-9]/g, ''),
          ...parsed
        });
      }
    }

    return parsedAlerts;
  } catch (err) {
    log.error(`Failed to fetch whale alerts live: ${err.message}`);
    throw err;
  }
};
