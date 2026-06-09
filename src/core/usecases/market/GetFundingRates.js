import { GetFundingRates as FetchFundingRates } from '../../../adapters/gateways/FundingGateway.js';
import { ForbiddenError } from '../../../shared/utils/customErrors.js';

export const GetFundingRates = async ({ user }) => {
  const userRole = user?.role || 'FREE';

  if (userRole === 'FREE') {
    throw new ForbiddenError('Gagal memuat scan funding rates. Fitur ini memerlukan paket langganan minimal tier PRO.');
  }
  if (userRole === 'STARTER') {
    throw new ForbiddenError('Gagal memuat scan funding rates. Fitur ini memerlukan paket langganan minimal tier PRO.');
  }

  const rates = await FetchFundingRates();
  return rates;
};
