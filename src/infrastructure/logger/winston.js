import winston from 'winston';

const formatLog = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY/MM/DD HH:mm:ss' }),
  winston.format.errors({ stack: true }),
  winston.format.printf(({ timestamp, level, message, label, ...rest }) => {
    const lvlText = level.toUpperCase();
    let lblText = '';
    if (label) {
      lblText = ` [${label}]`;
    }

    let errDetail = '';
    if (rest.error) {
      errDetail = ` | Error: ${rest.error}`;
    }
    const stack = rest.stack;
    let stackDetail = '';
    if (stack) {
      stackDetail = `\n${stack}`;
    }

    return `${timestamp} ${lvlText}${lblText} - ${message}${errDetail}${stackDetail}`;
  })
);

const winstonLogger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: formatLog,
  transports: [
    new winston.transports.Console()
  ]
});

const createLoggerInstance = (label) => {
  return {
    info: (message, meta = {}) => {
      winstonLogger.info(message, { label, ...meta });
    },
    error: (message, error, meta = {}) => {
      const errorDetails = {
        error: error?.message || error,
        stack: error?.stack
      };
      winstonLogger.error(message, { label, ...errorDetails, ...meta });
    },
    warn: (message, meta = {}) => {
      winstonLogger.warn(message, { label, ...meta });
    },
    debug: (message, meta = {}) => {
      winstonLogger.debug(message, { label, ...meta });
    },
    http: (message, meta = {}) => {
      winstonLogger.info(message, { label, ...meta });
    }
  };
};

export const Logger = {
  ...createLoggerInstance(),
  with: createLoggerInstance
};
