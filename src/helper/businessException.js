export const BusinessException = {
  successResponse: (data, message) => {
    return {
      statusCode: 200,
      status: true,
      data,
      message
    };
  },

  createdResponse: (message) => {
    return {
      statusCode: 201,
      status: true,
      message
    };
  },

  badRequestResponse: (message, errors) => {
    return {
      statusCode: 400,
      status: false,
      error: message,
      errors
    };
  },

  internalServerErrorResponse: (message = 'Internal server error') => {
    return {
      statusCode: 500,
      status: false,
      error: message
    };
  },

  unauthorizedResponse: (message) => {
    return {
      statusCode: 401,
      status: false,
      error: message
    };
  },

  forbiddenResponse: (message) => {
    return {
      statusCode: 403,
      status: false,
      error: message
    };
  },

  notFoundResponse: (message) => {
    return {
      statusCode: 404,
      status: false,
      error: message
    };
  }
};
