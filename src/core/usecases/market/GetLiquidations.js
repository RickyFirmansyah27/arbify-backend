import { GetLatestLiquidations } from '../../../adapters/gateways/LiquidationGateway.js';
import { ForbiddenError } from '../../../shared/utils/customErrors.js';

export const GetLiquidations = async ({ user, minAmountUsd }) => {
  const userRole = user?.role || 'FREE';

  if (userRole === 'FREE') {
    throw new ForbiddenError('Gagal memuat ticker likuidasi. Fitur ini memerlukan paket langganan minimal tier STARTER.');
  }

  const liquidations = GetLatestLiquidations();
  const minLimit = minAmountUsd ? parseFloat(minAmountUsd) : 1000;
  return liquidations.filter((liq) => liq.amountUsd >= minLimit);
};
