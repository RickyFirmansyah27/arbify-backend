import { GetLatestLiquidations } from '../../../adapters/gateways/LiquidationGateway.js';
import { ForbiddenError } from '../../../shared/utils/customErrors.js';

export const GetLiquidations = async ({ user }) => {
  const userRole = user?.role || 'FREE';

  if (userRole === 'FREE') {
    throw new ForbiddenError('Gagal memuat ticker likuidasi. Fitur ini memerlukan paket langganan minimal tier PRO.');
  }
  if (userRole === 'STARTER') {
    throw new ForbiddenError('Gagal memuat ticker likuidasi. Fitur ini memerlukan paket langganan minimal tier PRO.');
  }

  const liquidations = GetLatestLiquidations();
  return liquidations;
};
