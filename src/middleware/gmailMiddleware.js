import { BaseResponse } from '../helper/baseResponse.js';

/**
 * Middleware to restrict email field to only Google Mail domains (@gmail.com or @googlemail.com)
 */
export const gmailOnly = async (c, next) => {
  try {
    const body = await c.req.json().catch(() => null);
    if (!body) {
      return BaseResponse(c, 'Format request tidak valid.', 'badRequest');
    }

    // Attach parsed body to context so next handlers can retrieve it without calling c.req.json() again
    c.set('parsedBody', body);

    const { email } = body;
    if (!email) {
      return BaseResponse(c, 'Email wajib diisi.', 'badRequest');
    }

    const emailStr = String(email).trim().toLowerCase();

    // Regex checking standard Gmail address
    const gmailRegex = /^[a-zA-Z0-9._%+-]+@(gmail\.com|googlemail\.com)$/;
    if (!gmailRegex.test(emailStr)) {
      return BaseResponse(
        c,
        'Registrasi hanya diperbolehkan menggunakan akun Google Mail (@gmail.com).',
        'badRequest'
      );
    }

    await next();
  } catch (err) {
    return BaseResponse(c, 'Gagal memproses validasi email.', 'internalServerError');
  }
};
