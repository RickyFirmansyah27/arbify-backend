import axios from 'axios';
import { Logger } from '../infrastructure/logger/index.js';
import { GetUserById } from './dbService.js';

const log = Logger.with('TelegramService');

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || null;

// Virtual alert log store to display alerts in-app (max 50 logs)
const virtualAlertLogs = [];

// For long polling offset tracking
let lastUpdateId = 0;
let pollerIntervalId = null;

export const LogVirtualAlert = (username, message) => {
  const alert = {
    id: 'alert_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
    username,
    message,
    timestamp: new Date().toISOString()
  };

  virtualAlertLogs.unshift(alert);

  if (virtualAlertLogs.length > 50) {
    virtualAlertLogs.pop();
  }

  log.info(`[Virtual Alert] User: ${username} | ${message}`);
  return alert;
};

export const GetVirtualAlertLogs = (username = null) => {
  if (username) {
    return virtualAlertLogs.filter(a => a.username === username);
  }
  return virtualAlertLogs;
};

/**
 * Send real Telegram message via Telegram Bot API
 */
export const SendTelegramMessage = async (chatId, text) => {
  if (!BOT_TOKEN) {
    log.debug(`Skipping real Telegram send (token not set). ChatId: ${chatId} | Message: ${text}`);
    return false;
  }

  try {
    const url = `https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`;
    const response = await axios.post(url, {
      chat_id: chatId,
      text: text,
      parse_mode: 'HTML'
    }, {
      timeout: 5000
    });

    if (response.data?.ok) {
      log.info(`Telegram message sent successfully to ChatId: ${chatId}`);
      return true;
    }
    return false;
  } catch (err) {
    log.error(`Failed to send Telegram message: ${err.message}`);
    return false;
  }
};

/**
 * General function to trigger an alert.
 * Saves a virtual log in the dashboard AND attempts real Telegram dispatch if configured.
 */
export const TriggerAlert = async (userId, message) => {
  try {
    const user = await GetUserById(userId);
    if (!user) return false;

    // 1. Save virtual log
    LogVirtualAlert(user.username, message);

    // 2. Dispatch real message if tier matches and Chat ID is linked
    const allowedTiers = ['PRO', 'ELITE'];
    if (allowedTiers.includes(user.role)) {
      if (user.telegram_chat_id && BOT_TOKEN) {
        // Format to HTML for nice bold/italic text
        const formatted = `<b>⚡ QRYPTO ALERT SYSTEM ⚡</b>\n\n${message}`;
        await SendTelegramMessage(user.telegram_chat_id, formatted);
      }
    } else {
      log.debug(`Skip real Telegram dispatch: user role ${user.role} does not support alerts (PRO/ELITE required).`);
    }

    return true;
  } catch (err) {
    log.error(`TriggerAlert error: ${err.message}`);
    return false;
  }
};

/**
 * Basic Telegram Bot long poller to handle "/start" or chat registrations.
 */
export const StartTelegramBotPoller = () => {
  if (!BOT_TOKEN) {
    log.info('Telegram Bot Token not configured. Long poller skipped (Virtual logs only).');
    return;
  }

  log.info('Starting Telegram Bot Long Poller...');
  
  const pollUpdates = async () => {
    try {
      const url = `https://api.telegram.org/bot${BOT_TOKEN}/getUpdates`;
      const response = await axios.get(url, {
        params: {
          offset: lastUpdateId + 1,
          timeout: 5
        },
        timeout: 10000
      });

      const updates = response.data?.result;
      if (Array.isArray(updates) && updates.length > 0) {
        for (const update of updates) {
          lastUpdateId = update.update_id;
          const msg = update.message;
          if (!msg || !msg.text) continue;

          const text = msg.text.trim();
          const chatId = msg.chat.id;
          const firstName = msg.from?.first_name || 'User';

          if (text.startsWith('/start')) {
            const reply = `Halo <b>${firstName}</b>! Selamat datang di Arbify Notifier.\n\n` +
                          `Telegram Chat ID Anda adalah: <code>${chatId}</code>\n\n` +
                          `Salin nomor ID di atas dan masukkan ke halaman <b>Akun Saya</b> di web dashboard Arbify untuk mengaktifkan notifikasi alert real-time.`;

            await SendTelegramMessage(chatId, reply);
          }
        }
      }
    } catch (err) {
      log.debug(`Telegram poller tick warning: ${err.message}`);
    }
  };

  // Run immediately, then every 8 seconds
  pollUpdates();
  pollerIntervalId = setInterval(pollUpdates, 8000);
};

export const StopTelegramBotPoller = () => {
  if (pollerIntervalId) {
    clearInterval(pollerIntervalId);
    pollerIntervalId = null;
    log.info('Telegram Bot Long Poller stopped.');
  }
};
