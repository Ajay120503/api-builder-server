/**
 * Standardized API response helper
 */
const sendResponse = (res, statusCode, success, message, data = null, meta = null) => {
  const response = { success, message };
  if (data !== null) response.data = data;
  if (meta !== null) response.meta = meta;
  return res.status(statusCode).json(response);
};

const success = (res, message, data = null, meta = null, statusCode = 200) => {
  return sendResponse(res, statusCode, true, message, data, meta);
};

const error = (res, message, statusCode = 400, errors = null) => {
  return sendResponse(res, statusCode, false, message, errors);
};

const paginated = (res, message, data, page, limit, total) => {
  return sendResponse(res, 200, true, message, data, {
    page: parseInt(page),
    limit: parseInt(limit),
    total,
    pages: Math.ceil(total / limit),
  });
};

module.exports = { sendResponse, success, error, paginated };
