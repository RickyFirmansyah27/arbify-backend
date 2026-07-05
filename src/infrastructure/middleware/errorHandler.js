import { Logger } from '../logger/index.js';

const log = Logger.with('Error Handler');

export const ErrorHandler = (err, c) => {
  const statusCode = err.statusCode || err.status || 500;
  let message = err.message || 'Internal Server Error';

  const isProd = process.env.NODE_ENV === 'production';

  // Genericize 5xx in production — never leak internal details
  if (isProd && statusCode >= 500) {
    message = 'Internal Server Error';
  }

  const isClientError = statusCode >= 400 && statusCode < 500;

  if (isClientError && isProd) {
    log.error(`[${statusCode}] ${message}`); // Log without err object (no stack trace)
  } else {
    log.error(`[${statusCode}] ${message}`, err); // Stack trace visible for 5xx / non-prod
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
