import { LogAffiliateClick as DbLogAffiliateClick } from '../../../infrastructure/database/dbService.js';

export const LogAffiliateClick = async ({ userId, exchange, coin }) => {
  await DbLogAffiliateClick(userId, exchange, coin);
  return { success: true };
};
