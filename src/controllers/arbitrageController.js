import { BaseResponse } from '../helper/baseResponse.js';
import { Logger } from '../infrastructure/logger/index.js';
import { CalculateArbitrageMatrix } from '../core/usecases/arbitrage/CalculateArbitrageMatrix.js';
import { GetTopOpportunities } from '../core/usecases/arbitrage/GetTopOpportunities.js';

const log = Logger.with('ArbitrageController');

const handleUseCaseError = (c, err) => {
  if (err.statusCode === 400) {
    return BaseResponse(c, err.message, 'badRequest');
  }
  if (err.statusCode === 401) {
    return BaseResponse(c, err.message, 'unauthorized');
  }
  if (err.statusCode === 403) {
    return BaseResponse(c, err.message, 'forbidden');
  }
  if (err.statusCode === 404) {
    return BaseResponse(c, err.message, 'notFound');
  }
  return BaseResponse(c, err.message, 'internalServerError');
};

export const ArbitrageController = {
  getMatrix: async (c) => {
    try {
      const user = c.get('user') || { id: null, role: 'FREE' };
      const coin = c.req.query('coin');
      const minSpread = parseFloat(c.req.query('minSpread') || '0');
      const limit = parseInt(c.req.query('limit') || '100', 10);
      const clientIp = c.req.header('x-forwarded-for') || c.req.header('x-real-ip') || '127.0.0.1';

      const result = await CalculateArbitrageMatrix({
        user,
        clientIp,
        coin,
        minSpread,
        limit,
      });

      return BaseResponse(c, 'Arbitrage matrix retrieved successfully', 'success', result);
    } catch (err) {
      if (err.statusCode) {
        if (err.statusCode === 429) {
          return c.json({
            success: false,
            statusCode: 429,
            message: err.message,
          }, 429);
        }
        return handleUseCaseError(c, err);
      }
      log.error(`getMatrix error: ${err.message}`);
      return BaseResponse(c, 'Failed to compute arbitrage matrix', 'internalServerError');
    }
  },

  getOpportunities: async (c) => {
    try {
      const user = c.get('user') || { id: null, role: 'FREE' };
      const coin = c.req.query('coin');
      const limit = parseInt(c.req.query('limit') || '20', 10);
      const localOnly = c.req.query('localOnly') === 'true';

      const result = await GetTopOpportunities({
        user,
        coin,
        limit,
        localOnly,
      });

      return BaseResponse(c, 'Top arbitrage opportunities retrieved', 'success', result);
    } catch (err) {
      if (err.statusCode) {
        return handleUseCaseError(c, err);
      }
      log.error(`getOpportunities error: ${err.message}`);
      return BaseResponse(c, 'Failed to retrieve opportunities', 'internalServerError');
    }
  },
};
