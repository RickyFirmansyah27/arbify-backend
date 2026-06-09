import crypto from 'crypto';
import { ForbiddenError } from '../../../shared/utils/customErrors.js';
import { UpdateUserApiKey } from '../../../infrastructure/database/dbService.js';

export const GenerateApiKey = async ({ userId, userRole }) => {
  if (userRole !== 'ELITE') {
    throw new ForbiddenError('Fitur API Key hanya tersedia untuk tier ELITE.');
  }

  const apiKey = 'qr_' + crypto.randomBytes(16).toString('hex');
  await UpdateUserApiKey(userId, apiKey);
  return { api_key: apiKey };
};
