import crypto from 'crypto';
import { UpdateUserRole, UpdateUserApiKey, UpdateOrderStatus, GetUserById } from '../../../service/dbService.js';
import { sendUpgradeConfirmationEmail } from '../../../service/emailService.js';

export const processSuccessfulPayment = async (order, orderId) => {
  await UpdateUserRole(order.user_id, order.tier);

  if (order.tier === 'ELITE') {
    const apiKey = 'qr_' + crypto.randomBytes(16).toString('hex');
    await UpdateUserApiKey(order.user_id, apiKey);
  }

  await UpdateOrderStatus(orderId, 'settled');

  GetUserById(order.user_id)
    .then((user) => {
      if (user) {
        if (user.email) {
          sendUpgradeConfirmationEmail({
            email: user.email,
            username: order.username,
            tier: order.tier,
            orderId,
          }).catch(() => {});
        }
      }
    })
    .catch(() => {});
};
