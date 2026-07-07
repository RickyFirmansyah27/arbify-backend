import crypto from 'crypto';
import { ForbiddenError, ValidationError } from '../../../shared/utils/customErrors.js';
import { UpdateUserRole as DbUpdateUserRole, UpdateUserApiKey } from '../../../infrastructure/database/dbService.js';

export const UpgradeUserRole = async ({ user, role }) => {
  if (user.role !== 'owner' && user.role !== 'admin') {
    throw new ForbiddenError('Akses ditolak. Silakan upgrade melalui halaman Pricing & Plans.');
  }

  const validRoles = ['FREE', 'STARTER', 'PRO', 'ELITE'];
  if (!validRoles.includes(role)) {
    throw new ValidationError('Role tidak valid.');
  }

  await DbUpdateUserRole(user.id, role);

  let apiKey = user.api_key;
  if (role === 'ELITE') {
    if (!apiKey) {
      apiKey = 'qr_' + crypto.randomBytes(16).toString('hex');
      await UpdateUserApiKey(user.id, apiKey);
    }
  }
  if (role !== 'ELITE') {
    if (apiKey) {
      await UpdateUserApiKey(user.id, null);
      apiKey = null;
    }
  }

  return { role, api_key: apiKey };
};
