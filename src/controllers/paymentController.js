import { BaseResponse } from '../helper/baseResponse.js';
import { Logger } from '../infrastructure/logger/index.js';
import { CreateCheckout } from '../core/usecases/payment/CreateCheckout.js';
import { ProcessMidtransNotification } from '../core/usecases/payment/ProcessMidtransNotification.js';
import { ProcessDokuNotification } from '../core/usecases/payment/ProcessDokuNotification.js';
import { GetPaymentStatus } from '../core/usecases/payment/GetPaymentStatus.js';

const log = Logger.with('PaymentController');

const handleUseCaseError = (c, err) => {
  if (err.statusCode === 400) {
    return BaseResponse(c, err.message, 'badRequest');
  }
  if (err.statusCode === 401) {
    return BaseResponse(c, err.message, 'unauthorized');
  }
  if (err.statusCode === 403) {
    return BaseResponse(c, err.message, 'forbidden');
  }
  if (err.statusCode === 404) {
    return BaseResponse(c, err.message, 'notFound');
  }
  return BaseResponse(c, err.message, 'internalServerError');
};

export const PaymentController = {
  createCheckout: async (c) => {
    try {
      const user = c.get('user');
      const { tier } = await c.req.json();
      const result = await CreateCheckout({ user, tier });
      return BaseResponse(c, 'Checkout berhasil dibuat. Silakan selesaikan pembayaran.', 'success', result);
    } catch (err) {
      if (err.statusCode) {
        return handleUseCaseError(c, err);
      }
      log.error(`Checkout error: ${err.message}`);
      return BaseResponse(c, 'Terjadi kesalahan saat memproses checkout. Silakan coba lagi.', 'internalServerError');
    }
  },

  midtransNotify: async (c) => {
    try {
      const notification = await c.req.json();
      const result = await ProcessMidtransNotification({ notification });
      return c.json(result);
    } catch (err) {
      if (err.statusCode) {
        return handleUseCaseError(c, err);
      }
      log.error(`[Midtrans Webhook] Error: ${err.message}`);
      return c.json({ success: false, message: err.message }, 500);
    }
  },

  dokuNotify: async (c) => {
    try {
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
    } catch (err) {
      if (err.statusCode) {
        return handleUseCaseError(c, err);
      }
      log.error(`[DOKU Webhook] Error: ${err.message}`);
      return c.json({ success: false, message: err.message }, 500);
    }
  },

  getPaymentStatus: async (c) => {
    try {
      const user = c.get('user');
      const orderId = c.req.param('orderId');
      const result = await GetPaymentStatus({ user, orderId });
      return BaseResponse(c, 'Status order berhasil diambil.', 'success', result);
    } catch (err) {
      if (err.statusCode) {
        return handleUseCaseError(c, err);
      }
      log.error(`getPaymentStatus error: ${err.message}`);
      return BaseResponse(c, 'Terjadi kesalahan saat mengambil status order.', 'internalServerError');
    }
  },
};
