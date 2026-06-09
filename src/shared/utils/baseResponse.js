export const successResponse = (data, message = 'Success') => {
  return {
    success: true,
    message,
    data
  };
};

export const errorResponse = (message = 'An error occurred', statusCode = 500, errors = null) => {
  const payload = {
    success: false,
    message,
    statusCode
  };
  if (errors) {
    payload.errors = errors;
  }
  return payload;
};
