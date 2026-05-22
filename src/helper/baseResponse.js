import { BusinessException } from './businessException.js';

const EXCEPTION_MAP = {
  success: (msg, res) => BusinessException.successResponse(res, msg),
  created: (msg) => BusinessException.createdResponse(msg),
  badRequest: (msg, err) => BusinessException.badRequestResponse(msg, err),
  unauthorized: (msg) => BusinessException.unauthorizedResponse(msg),
  forbidden: (msg) => BusinessException.forbiddenResponse(msg),
  notFound: (msg) => BusinessException.notFoundResponse(msg),
  internalServerError: (msg) => BusinessException.internalServerErrorResponse(msg)
};

export const BaseResponse = (c, message, type, result = null, errors = null) => {
  const handler = EXCEPTION_MAP[type] || EXCEPTION_MAP.success;
  const responseData = handler(message, result, errors);

  return c.json(responseData, responseData.statusCode);
};
