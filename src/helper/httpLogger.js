import { Logger } from './logger.js';
const log = Logger;

export const httpLogger = async (c, next) => {
  const start = performance.now();
  
  let urlClean = c.req.url;
  try {
    const parsedUrl = new URL(c.req.url);
    urlClean = parsedUrl.pathname + parsedUrl.search;
  } catch (err) {}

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
