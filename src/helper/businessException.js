export const BusinessException = {
  successResponse: (data, message) => {
    return {
      statusCode: 200,
      status: true,
      success: true,
      data,
      message
    };
  },

  createdResponse: (message) => {
    return {
      statusCode: 201,
      status: true,
      success: true,
      message
    };
  },

  badRequestResponse: (message, errors) => {
    return {
      statusCode: 400,
      status: false,
      success: false,
      error: message,
      errors
    };
  },

  internalServerErrorResponse: (message = 'Internal server error') => {
    return {
      statusCode: 500,
      status: false,
      success: false,
      error: message
    };
  },

  unauthorizedResponse: (message) => {
    return {
      statusCode: 401,
      status: false,
      success: false,
      error: message
    };
  },

  forbiddenResponse: (message) => {
    return {
      statusCode: 403,
      status: false,
      success: false,
      error: message
    };
  },

  notFoundResponse: (message) => {
    return {
      statusCode: 404,
      status: false,
      success: false,
      error: message
    };
  }
};
