import { GetUserByApiKey } from '../service/dbService.js';
import { BaseResponse } from '../helper/baseResponse.js';
import { Logger } from '../infrastructure/logger/index.js';

const log = Logger.with('B2BAuth');

/**
 * Middleware to enforce B2B API key authentication.
 * Checks header 'x-api-key' or query parameter 'api_key'.
 * Restricts access to premium accounts (PRO and ELITE tiers).
 */
export const requireB2bAuth = async (c, next) => {
  const apiKey = c.req.header('x-api-key') || c.req.query('api_key');
  
  if (!apiKey) {
    return BaseResponse(
      c,
      'Autentikasi B2B gagal. Header x-api-key atau parameter api_key tidak ditemukan.',
      'unauthorized'
    );
  }

  try {
    const user = await GetUserByApiKey(apiKey);
    
    if (!user) {
      return BaseResponse(
        c,
        'API Key tidak valid atau tidak ditemukan.',
        'unauthorized'
      );
    }

    // Role check: Only PRO and ELITE (and owner/admin) have access to B2B feeds
    const role = user.role || 'FREE';
    if (role !== 'PRO' && role !== 'ELITE' && role !== 'owner') {
      return BaseResponse(
        c,
        `Paket langganan Anda (${role}) tidak mengizinkan akses API B2B. Harap upgrade ke tier PRO atau ELITE.`,
        'forbidden'
      );
    }

    // Attach user to context
    c.set('user', user);
    await next();
  } catch (err) {
    log.error(`B2B auth error: ${err.message}`);
    return BaseResponse(
      c,
      'Terjadi kesalahan saat memverifikasi API Key.',
      'internalServerError'
    );
  }
};
