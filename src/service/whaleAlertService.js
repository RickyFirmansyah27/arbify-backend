import axios from 'axios';
import { Logger } from '../helper/logger.js';
import { InsertWhaleAlert, GetUsersForAlerts, CheckWhaleAlertExists, DeleteOldWhaleAlerts } from './dbService.js';
import { TriggerAlert } from './telegramService.js';

const log = Logger.with('WhaleAlertService');

// Parse the special CSV alert format from whale-alert.io/data.json
const parseWhaleAlertString = (str) => {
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

// Fetch and process whale alerts from whale-alert.io endpoint
export const FetchWhaleAlerts = async () => {
  try {
    const url = 'https://whale-alert.io/data.json?alerts=9&prices=BTC';
    const response = await axios.get(url, {
      headers: {
        'Accept': '*/*',
        'Referer': 'https://whale-alert.io/',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36'
      },
      timeout: 10000
    });

    const alerts = response.data?.alerts;
    if (!Array.isArray(alerts)) {
      log.debug('No alerts array returned in whale-alert response.');
      return;
    }

    let insertedCount = 0;
    const premiumUsers = await GetUsersForAlerts();

    for (const alertStr of alerts) {
      const parsed = parseWhaleAlertString(alertStr);
      if (!parsed) continue;

      // Check if it already exists in our database
      const exists = await CheckWhaleAlertExists(parsed.transaction_url, parsed.timestamp, parsed.amount_usd);
      if (!exists) {
        // Insert into database
        await InsertWhaleAlert(parsed);
        insertedCount++;

        // Trigger telegram notifications for premium users (PRO/ELITE)
        if (premiumUsers.length > 0) {
          const alertMsg = `🐳 <b>WHALE ALERT DETECTED</b> 🐳\n\n` +
                           `💰 Jumlah Koin: <b>${parsed.amount_coin}</b>\n` +
                           `💵 Nilai USD: <b>${parsed.amount_usd}</b>\n` +
                           `🔄 Aliran: <b>${parsed.description.trim()}</b>\n\n` +
                           `🔗 <a href="${parsed.transaction_url}">Detail Transaksi (Blockchain)</a>`;

          for (const user of premiumUsers) {
            await TriggerAlert(user.id, alertMsg);
          }
        }
      }
    }

    if (insertedCount > 0) {
      log.info(`Fetched ${alerts.length} whale alerts, saved ${insertedCount} new alerts to database.`);
    }

    // Cleanup old alerts (> 7 days) to limit database growth
    await DeleteOldWhaleAlerts(7 * 24 * 60 * 60);

  } catch (err) {
    log.error(`Failed to fetch whale alerts: ${err.message}`);
  }
};

let whalePollerInterval = null;

export const StartWhaleAlertPoller = () => {
  log.info('Starting Whale Alert Poller (interval: 2m)...');
  
  // Run once immediately, then every 2 minutes
  FetchWhaleAlerts();
  whalePollerInterval = setInterval(FetchWhaleAlerts, 2 * 60 * 1000);
};

export const StopWhaleAlertPoller = () => {
  if (whalePollerInterval) {
    clearInterval(whalePollerInterval);
    whalePollerInterval = null;
    log.info('Whale Alert Poller stopped.');
  }
};
