export const gmailOnly = async (c, next) => {
  try {
    const body = await c.req.json().catch(() => { return null; });
    if (!body) {
      return c.json({ success: false, message: 'Format request tidak valid.' }, 400);
    }

    c.set('parsedBody', body);

    const { email } = body;
    if (!email) {
      return c.json({ success: false, message: 'Email wajib diisi.' }, 400);
    }

    const emailStr = String(email).trim().toLowerCase();

    const gmailRegex = /^[a-zA-Z0-9._%+-]+@(gmail\.com|googlemail\.com)$/;
    if (!gmailRegex.test(emailStr)) {
      return c.json(
        { success: false, message: 'Registrasi hanya diperbolehkan menggunakan akun Google Mail (@gmail.com).' },
        400
      );
    }

    await next();
  } catch (err) {
    return c.json({ success: false, message: 'Gagal memproses validasi email.' }, 500);
  }
};
