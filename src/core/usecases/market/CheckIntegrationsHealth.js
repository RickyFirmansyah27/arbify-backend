import { CheckIntegrationsHealth as CheckHealth } from '../../../infrastructure/services/aggregatorService.js';

export const CheckIntegrationsHealth = async () => {
  const data = await CheckHealth();
  return data;
};
