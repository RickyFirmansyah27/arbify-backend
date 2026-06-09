import { Logger } from '../infrastructure/logger/index.js';

const log = Logger;

export const httpLogger = async (c, next) => {
  const start = performance.now();

  const url = c.req.url;
  const urlClean = url.includes('://') ? new URL(url).pathname + new URL(url).search : url;

  log.http(`Request | ${c.req.method} ${urlClean}`);

  try {
    await next();
  } catch (err) {
    log.error(`Error occurred: ${err.message}`, err);
    throw err;
  }

  const durationInMs = performance.now() - start;
  log.http(`Response | ${c.req.method} ${urlClean} | Status: ${c.res.status} | ${durationInMs.toFixed(2)} ms`);
};
