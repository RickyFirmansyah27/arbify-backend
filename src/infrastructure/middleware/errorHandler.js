import { Logger } from '../logger/index.js';

const log = Logger.with('Error Handler');

export const ErrorHandler = (err, c) => {
  const statusCode = err.statusCode || err.status || 500;
  const message = err.message || 'Internal Server Error';

  // Sembunyikan stack trace untuk error client-side (4xx) di produksi
  const isClientError = statusCode >= 400 && statusCode < 500;
  const isProd = process.env.NODE_ENV === 'production';

  if (isClientError && isProd) {
    log.error(`[${statusCode}] ${message}`); // Log tanpa err object (tanpa stack trace)
  } else {
    log.error(`[${statusCode}] ${message}`, err); // Tetap tampilkan stack trace untuk error 5xx
  }

  return c.json(
    {
      success: false,
      statusCode,
      message,
    },
    statusCode
  );
};
