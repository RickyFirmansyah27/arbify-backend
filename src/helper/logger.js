import winston from 'winston';

const INTERNAL_KEYS = new Set(['level', 'splat', 'Symbol(level)', 'Symbol(splat)']);

const formatLog = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY/MM/DD HH:mm:ss' }),
  winston.format.errors({ stack: true }),
  winston.format.printf(({ timestamp, level, message, label, ...rest }) => {
    const lvlText = level.toUpperCase();
    const lblText = label ? ` [${label}]` : '';
    
    const errDetail = rest.error ? ` | Error: ${rest.error}` : '';
    const stack = rest.stack;
    const stackDetail = stack ? `\n${stack}` : '';
    
    return `${timestamp} ${lvlText}${lblText} - ${message}${errDetail}${stackDetail}`;
  })
);

const winstonLogger = winston.createLogger({
  level: 'debug',
  format: formatLog,
  transports: [
    new winston.transports.Console()
  ]
});

const createLogger = (label) => ({
  info: (message, meta = {}) => winstonLogger.info(message, { label, ...meta }),
  error: (message, error, meta = {}) => {
    const errorDetails = {
      error: error?.message || error,
      stack: error?.stack
    };
    winstonLogger.error(message, { label, ...errorDetails, ...meta });
  },
  warn: (message, meta = {}) => winstonLogger.warn(message, { label, ...meta }),
  debug: (message, meta = {}) => winstonLogger.debug(message, { label, ...meta }),
  http: (message, meta = {}) => winstonLogger.info(message, { label, ...meta })
});

export const Logger = {
  ...createLogger(),
  with: createLogger
};
