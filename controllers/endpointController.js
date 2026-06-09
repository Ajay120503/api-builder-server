const Api = require('../models/Api');
const Endpoint = require('../models/Endpoint');
const { success, error, paginated } = require('../utils/sendResponse');
const executor = require('./executorController');

const findApi = async (slug, userId) => {
  return await Api.findOne({ slug, owner: userId });
};

const invalidate = (apiId) => {
  if (executor && executor.invalidateEndpointCache) {
    executor.invalidateEndpointCache(apiId);
  }
};

/**
 * @desc    Add endpoint to API
 * @route   POST /api/apis/:slug/endpoints
 * @access  Private
 */
exports.addEndpoint = async (req, res, next) => {
  try {
    const api = await findApi(req.params.slug, req.user._id);
    if (!api) return error(res, 'API not found', 404);

    const { method, path, description, requiresAuth, mockResponse, responseStatus, responseHeaders } = req.body;
    if (!method || !path) return error(res, 'method and path are required', 400);

    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    const existing = await Endpoint.findOne({ api: api._id, method: method.toUpperCase(), path: cleanPath });
    if (existing) return error(res, 'Endpoint with this method and path already exists', 409);

    let parsedMock = mockResponse;
    if (typeof mockResponse === 'string') {
      try { parsedMock = JSON.parse(mockResponse); }
      catch (e) { return error(res, 'mockResponse must be valid JSON', 400); }
    }

    const endpoint = await Endpoint.create({
      api: api._id,
      method: method.toUpperCase(),
      path: cleanPath,
      description: description || '',
      requiresAuth: requiresAuth !== undefined ? requiresAuth : false,
      mockResponse: parsedMock || {},
      responseStatus: responseStatus || 200,
      responseHeaders: responseHeaders || { 'Content-Type': 'application/json' },
    });

    invalidate(api._id);
    return success(res, 'Endpoint created successfully', endpoint, null, 201);
  } catch (err) { next(err); }
};

/**
 * @desc    List all endpoints for an API
 */
exports.listEndpoints = async (req, res, next) => {
  try {
    const api = await findApi(req.params.slug, req.user._id);
    if (!api) return error(res, 'API not found', 404);

    const page = parseInt(req.query.page) || 1;
    const limit = Math.min(parseInt(req.query.limit) || 100, 500);
    const skip = (page - 1) * limit;

    const filter = { api: api._id };
    if (req.query.method) filter.method = req.query.method.toUpperCase();
    if (req.query.isActive !== undefined) filter.isActive = req.query.isActive === 'true';

    const [endpoints, total] = await Promise.all([
      Endpoint.find(filter).sort({ createdAt: 1 }).skip(skip).limit(limit),
      Endpoint.countDocuments(filter),
    ]);

    return paginated(res, 'Endpoints retrieved', endpoints, page, limit, total);
  } catch (err) { next(err); }
};

/**
 * @desc    Update endpoint
 */
exports.updateEndpoint = async (req, res, next) => {
  try {
    const api = await findApi(req.params.slug, req.user._id);
    if (!api) return error(res, 'API not found', 404);

    const endpoint = await Endpoint.findOne({ _id: req.params.endpointId, api: api._id });
    if (!endpoint) return error(res, 'Endpoint not found', 404);

    const allowed = ['method', 'path', 'description', 'requiresAuth', 'mockResponse', 'responseStatus', 'responseHeaders', 'isActive'];
    for (const f of allowed) {
      if (req.body[f] === undefined) continue;
      if (f === 'method') endpoint[f] = String(req.body[f]).toUpperCase();
      else if (f === 'path') endpoint[f] = req.body[f].startsWith('/') ? req.body[f] : `/${req.body[f]}`;
      else if (f === 'mockResponse' && typeof req.body[f] === 'string') {
        try { endpoint[f] = JSON.parse(req.body[f]); }
        catch (e) { return error(res, 'mockResponse must be valid JSON', 400); }
      } else endpoint[f] = req.body[f];
    }

    await endpoint.save();
    invalidate(api._id);
    return success(res, 'Endpoint updated', endpoint);
  } catch (err) { next(err); }
};

/**
 * @desc    Delete endpoint
 */
exports.deleteEndpoint = async (req, res, next) => {
  try {
    const api = await findApi(req.params.slug, req.user._id);
    if (!api) return error(res, 'API not found', 404);

    const endpoint = await Endpoint.findOneAndDelete({ _id: req.params.endpointId, api: api._id });
    if (!endpoint) return error(res, 'Endpoint not found', 404);

    invalidate(api._id);
    return success(res, 'Endpoint deleted', { id: endpoint._id });
  } catch (err) { next(err); }
};

/**
 * @desc    Toggle endpoint isActive
 */
exports.toggleEndpoint = async (req, res, next) => {
  try {
    const api = await findApi(req.params.slug, req.user._id);
    if (!api) return error(res, 'API not found', 404);

    const endpoint = await Endpoint.findOne({ _id: req.params.endpointId, api: api._id });
    if (!endpoint) return error(res, 'Endpoint not found', 404);

    endpoint.isActive = !endpoint.isActive;
    await endpoint.save();
    invalidate(api._id);

    return success(res, 'Endpoint toggled', { id: endpoint._id, isActive: endpoint.isActive });
  } catch (err) { next(err); }
};

/**
 * @desc    Get single endpoint
 */
exports.getEndpoint = async (req, res, next) => {
  try {
    const api = await findApi(req.params.slug, req.user._id);
    if (!api) return error(res, 'API not found', 404);

    const endpoint = await Endpoint.findOne({ _id: req.params.endpointId, api: api._id });
    if (!endpoint) return error(res, 'Endpoint not found', 404);

    return success(res, 'Endpoint retrieved', endpoint);
  } catch (err) { next(err); }
};
