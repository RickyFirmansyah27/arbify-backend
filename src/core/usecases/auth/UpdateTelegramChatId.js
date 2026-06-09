import { UpdateUserTelegramChatId as DbUpdateTelegramChatId } from '../../../infrastructure/database/dbService.js';

export const UpdateTelegramChatId = async ({ userId, telegram_chat_id }) => {
  await DbUpdateTelegramChatId(userId, telegram_chat_id || null);
  return { telegram_chat_id };
};
