import { calculateSlippage } from '../../../adapters/gateways/SlippageGateway.js';
import { GetCachedUSDIDR } from '../../../infrastructure/services/aggregatorService.js';
import { ForbiddenError, ValidationError } from '../../../shared/utils/customErrors.js';

export const CalculateSlippageEstimation = async ({ user, coin, buyExchange, sellExchange, capitalUsd = 10000 }) => {
  const userRole = user?.role || 'FREE';

  if (userRole === 'FREE') {
    throw new ForbiddenError('Gagal menghitung slippage. Fitur ini memerlukan paket langganan minimal tier PRO.');
  }
  if (userRole === 'STARTER') {
    throw new ForbiddenError('Gagal menghitung slippage. Fitur ini memerlukan paket langganan minimal tier PRO.');
  }

  if (!coin) {
    throw new ValidationError('Parameter coin, buyExchange, dan sellExchange wajib dikirim.');
  }
  if (!buyExchange) {
    throw new ValidationError('Parameter coin, buyExchange, dan sellExchange wajib dikirim.');
  }
  if (!sellExchange) {
    throw new ValidationError('Parameter coin, buyExchange, dan sellExchange wajib dikirim.');
  }

  const usdIdrRate = GetCachedUSDIDR();
  const result = await calculateSlippage(coin, buyExchange, sellExchange, capitalUsd, usdIdrRate);

  if (!result.success) {
    throw new ValidationError(result.message);
  }

  return result;
};
