import { Logger } from '../infrastructure/logger/index.js';

const log = Logger.with('Error Handler');

export const ErrorHandler = (err, c) => {
  const statusCode = err.statusCode || err.status || 500;
  const message = err.message || 'Internal Server Error';

  log.error(`[${statusCode}] ${message}`, err);

  return c.json(
    {
      success: false,
      statusCode,
      message,
      error: message,
    },
    statusCode
  );
};
