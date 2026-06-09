import { BaseResponse } from '../../helper/baseResponse.js';

export const gmailOnly = async (c, next) => {
  try {
    const body = await c.req.json().catch(() => { return null; });
    if (!body) {
      return BaseResponse(c, 'Format request tidak valid.', 'badRequest');
    }

    c.set('parsedBody', body);

    const { email } = body;
    if (!email) {
      return BaseResponse(c, 'Email wajib diisi.', 'badRequest');
    }

    const emailStr = String(email).trim().toLowerCase();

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
