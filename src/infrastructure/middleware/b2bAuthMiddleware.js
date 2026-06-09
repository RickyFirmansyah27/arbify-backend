import { GetUserByApiKey } from '../database/dbService.js';
import { Logger } from '../logger/index.js';

const log = Logger.with('B2BAuth');

export const requireB2bAuth = async (c, next) => {
  const apiKey = c.req.header('x-api-key') || c.req.query('api_key');

  if (!apiKey) {
    return c.json(
      { success: false, message: 'Autentikasi B2B gagal. Header x-api-key atau parameter api_key tidak ditemukan.' },
      401
    );
  }

  try {
    const user = await GetUserByApiKey(apiKey);

    if (!user) {
      return c.json(
        { success: false, message: 'API Key tidak valid atau tidak ditemukan.' },
        401
      );
    }

    // Role check: Only PRO and ELITE (and owner/admin) have access to B2B feeds
    const role = user.role || 'FREE';
    if (role !== 'PRO' && role !== 'ELITE' && role !== 'owner') {
      return c.json(
        { success: false, message: `Paket langganan Anda (${role}) tidak mengizinkan akses API B2B. Harap upgrade ke tier PRO atau ELITE.` },
        403
      );
    }

    c.set('user', user);
    await next();
  } catch (err) {
    log.error(`B2B auth error: ${err.message}`);
    return c.json(
      { success: false, message: 'Terjadi kesalahan saat memverifikasi API Key.' },
      500
    );
  }
};
