import { BaseResponse } from '../../shared/utils/baseResponse.js';
import { CreateCheckout } from '../../core/usecases/payment/CreateCheckout.js';
import { ProcessMidtransNotification } from '../../core/usecases/payment/ProcessMidtransNotification.js';
import { ProcessDokuNotification } from '../../core/usecases/payment/ProcessDokuNotification.js';
import { GetPaymentStatus } from '../../core/usecases/payment/GetPaymentStatus.js';

export const PaymentController = {
  createCheckout: async (c) => {
    const user = c.get('user');
    const { tier } = await c.req.json();
    const result = await CreateCheckout({ user, tier });
    return BaseResponse(c, result, 'Checkout berhasil dibuat. Silakan selesaikan pembayaran.');
  },

  midtransNotify: async (c) => {
    const notification = await c.req.json();
    const result = await ProcessMidtransNotification({ notification });
    return c.json(result);
  },

  dokuNotify: async (c) => {
    const rawBody = await c.req.text();
    const headersObj = {};
    c.req.raw.headers.forEach((value, key) => {
      headersObj[key.toLowerCase()] = value;
    });
    const path = c.req.path;
    const result = await ProcessDokuNotification({
      headers: headersObj,
      rawBody,
      path,
    });
    return c.json(result);
  },

  getPaymentStatus: async (c) => {
    const user = c.get('user');
    const orderId = c.req.param('orderId');
    const result = await GetPaymentStatus({ user, orderId });
    return BaseResponse(c, result, 'Status order berhasil diambil.');
  },
};
