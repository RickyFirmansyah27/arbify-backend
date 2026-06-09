import { CheckIntegrationsHealth as CheckHealth } from '../../../service/aggregatorService.js';

export const CheckIntegrationsHealth = async () => {
  const data = await CheckHealth();
  return data;
};
