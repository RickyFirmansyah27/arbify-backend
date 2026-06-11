import { GetTopTraders, GetTraderDetail, GetTraderTrades, GetTraderPositions, GetTraderDetailedStatsSummary, GetTraderPortfolioState, GetPnlCalendar, GetPortfolio, GetSubAccounts, GetDelegations } from '../gateways/HyperdashGateway.js';
import { UpdateUserHyperliquidFollowing } from '../../infrastructure/database/dbService.js';
import { BaseResponse } from '../../shared/utils/baseResponse.js';

export const HyperliquidController = {
  getTopTraders: async (c) => {
    const groupId = c.req.query('groupId') || 'copytraders';
    const data = await GetTopTraders(groupId);
    return BaseResponse(c, data, 'Successfully retrieved Hyperliquid top traders');
  },

  getTraderDetail: async (c) => {
    const address = c.req.param('address');
    const [detail, summary, portfolioState, pnlCalendar, portfolio, subAccounts, delegations] = await Promise.all([
      GetTraderDetail(address),
      GetTraderDetailedStatsSummary(address),
      GetTraderPortfolioState(address),
      GetPnlCalendar(address),
      GetPortfolio(address),
      GetSubAccounts(address),
      GetDelegations(address)
    ]);
    if (!detail) {
      return c.json({ success: false, message: 'Trader not found' }, 404);
    }
    return BaseResponse(c, {
      ...detail,
      summary,
      portfolioState,
      pnlCalendar,
      portfolio,
      subAccounts,
      delegations
    }, 'Successfully retrieved trader detail');
  },

  getTraderTrades: async (c) => {
    const address = c.req.param('address');
    const page = Math.max(1, parseInt(c.req.query('page') || '1', 10));
    const pageSize = Math.min(100, Math.max(1, parseInt(c.req.query('pageSize') || '40', 10)));
    const data = await GetTraderTrades(address, page, pageSize);
    return BaseResponse(c, data, 'Successfully retrieved trader trades');
  },

  getTraderPositions: async (c) => {
    const address = c.req.param('address');
    const data = await GetTraderPositions(address);
    if (!data) {
      return c.json({ success: false, message: 'Trader positions not found' }, 404);
    }
    return BaseResponse(c, data, 'Successfully retrieved trader positions');
  },

  toggleFollow: async (c) => {
    const user = c.get('user');
    const { following } = await c.req.json();
    await UpdateUserHyperliquidFollowing(user.id, following);
    return BaseResponse(c, { hyperliquid_following: following }, 'Status follow Hyperliquid berhasil diperbarui');
  }
};
