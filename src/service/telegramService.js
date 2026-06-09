import { TelegramGateway } from '../adapters/gateways/TelegramGateway.js';

export const LogVirtualAlert = (username, message) => {
  return TelegramGateway.logVirtualAlert(username, message);
};

export const GetVirtualAlertLogs = (username = null) => {
  return TelegramGateway.getVirtualAlertLogs(username);
};

export const SendTelegramMessage = async (chatId, text) => {
  return TelegramGateway.sendTelegramMessage(chatId, text);
};

export const TriggerAlert = async (userId, message) => {
  return TelegramGateway.triggerAlert(userId, message);
};

export const StartTelegramBotPoller = () => {
  return TelegramGateway.startTelegramBotPoller();
};

export const StopTelegramBotPoller = () => {
  return TelegramGateway.stopTelegramBotPoller();
};

