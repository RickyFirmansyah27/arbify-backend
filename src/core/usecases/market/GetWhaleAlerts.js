import _ from 'lodash';
import { FetchWhaleAlertsLive } from '../../../adapters/gateways/WhaleAlertGateway.js';

export const GetWhaleAlerts = async ({ user }) => {
  const userRole = user?.role || 'FREE';
  let alerts = await FetchWhaleAlertsLive();

  if (userRole === 'FREE') {
    const tenMinutesAgo = Math.floor((Date.now() - 10 * 60 * 1000) / 1000);
    alerts = _.filter(alerts, (a) => {
      return a.timestamp <= tenMinutesAgo;
    });
  }

  return alerts;
};
