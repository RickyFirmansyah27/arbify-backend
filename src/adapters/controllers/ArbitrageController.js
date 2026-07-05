import { BaseResponse } from '../../shared/utils/baseResponse.js';
import { CalculateArbitrageMatrix } from '../../core/usecases/arbitrage/CalculateArbitrageMatrix.js';
import { GetTopOpportunities } from '../../core/usecases/arbitrage/GetTopOpportunities.js';

const extractClientIp = (c) =>
  c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ||
  c.req.header('x-real-ip') ||
  '127.0.0.1';

export const ArbitrageController = {
  getMatrix: async (c) => {
    const user = c.get('user') || { id: null, role: 'FREE' };
    const coin = c.req.query('coin');
    const minSpread = parseFloat(c.req.query('minSpread') || '0');
    const limit = parseInt(c.req.query('limit') || '100', 10);
    const clientIp = extractClientIp(c);

    const result = await CalculateArbitrageMatrix({
      user,
      clientIp,
      coin,
      minSpread,
      limit,
    });

    return BaseResponse(c, result, 'Arbitrage matrix retrieved successfully');
  },

  getOpportunities: async (c) => {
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

    return BaseResponse(c, result, 'Top arbitrage opportunities retrieved');
  },
};
