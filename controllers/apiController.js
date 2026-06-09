const Api = require('../models/Api');
const Endpoint = require('../models/Endpoint');
const Log = require('../models/Log');
const { success, error, paginated } = require('../utils/sendResponse');
const { slugify, uniqueSlug } = require('../utils/slugify');
const executor = require('./executorController');

const invalidate = (slug, apiId) => {
  if (executor) {
    if (slug && executor.invalidateApiCache) executor.invalidateApiCache(slug);
    if (apiId && executor.invalidateEndpointCache) executor.invalidateEndpointCache(apiId);
  }
};

/**
 * Serialize an Api (or array of Apis) and replace the virtual `baseUrl` (path-only)
 * with the absolute URL derived from the current request's host. This makes the
 * API self-aware of its public URL in any deployment — no hardcoded hosts.
 */
const serializeApi = (apiDoc, req) => {
  if (!apiDoc) return apiDoc;
  const obj = typeof apiDoc.toObject === 'function' ? apiDoc.toObject() : { ...apiDoc };
  if (obj.slug) {
    obj.baseUrl = Api.buildBaseUrl(obj, req);
  }
  return obj;
};

const serializeMany = (docs, req) => {
  if (Array.isArray(docs)) return docs.map((d) => serializeApi(d, req));
  return serializeApi(docs, req);
};

/**
 * @desc    Create new API
 * @route   POST /api/apis
 * @access  Private
 */
exports.createApi = async (req, res, next) => {
  try {
    const { name, description, isPublic, rateLimit, tags, requiresAuth, version } = req.body;

    if (!name) return error(res, 'API name is required', 400);

    let baseSlug = slugify(name);
    if (!baseSlug) baseSlug = 'api';
    let slug = baseSlug;
    let attempt = 0;
    while (await Api.findOne({ slug })) {
      attempt += 1;
      slug = `${baseSlug}-${Math.random().toString(36).substring(2, 7)}`;
      if (attempt > 5) {
        slug = uniqueSlug(name);
        break;
      }
    }

    const api = await Api.create({
      name,
      slug,
      description: description || '',
      owner: req.user._id,
      isPublic: isPublic !== undefined ? isPublic : true,
      requiresAuth: requiresAuth !== undefined ? requiresAuth : false,
      rateLimit: rateLimit || 60,
      tags: Array.isArray(tags) ? tags : [],
      version: version || '1.0.0',
    });

    return success(res, 'API created successfully', serializeApi(api, req), null, 201);
  } catch (err) { next(err); }
};

/**
 * @desc    List all APIs owned by current user
 */
exports.listApis = async (req, res, next) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = Math.min(parseInt(req.query.limit) || 20, 100);
    const skip = (page - 1) * limit;

    const filter = { owner: req.user._id };
    if (req.query.includeDeleted !== 'true') filter.status = { $ne: 'deleted' };
    if (req.query.status && ['active', 'suspended', 'deleted'].includes(req.query.status)) {
      filter.status = req.query.status;
    }
    if (req.query.search) {
      filter.$or = [
        { name: { $regex: req.query.search, $options: 'i' } },
        { description: { $regex: req.query.search, $options: 'i' } },
        { slug: { $regex: req.query.search, $options: 'i' } },
        { tags: { $in: [new RegExp(req.query.search, 'i')] } },
      ];
    }

    const [apis, total] = await Promise.all([
      Api.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      Api.countDocuments(filter),
    ]);

    return paginated(res, 'APIs retrieved successfully', serializeMany(apis, req), page, limit, total);
  } catch (err) { next(err); }
};

/**
 * @desc    Get single API by slug
 */
exports.getApi = async (req, res, next) => {
  try {
    const api = await Api.findOne({ slug: req.params.slug, owner: req.user._id })
      .populate('owner', 'name email');

    if (!api) return error(res, 'API not found', 404);

    const endpoints = await Endpoint.find({ api: api._id }).sort({ createdAt: 1 });
    const apiObj = serializeApi(api, req);

    return success(res, 'API retrieved', { ...apiObj, endpoints });
  } catch (err) { next(err); }
};

/**
 * @desc    Update API metadata
 */
exports.updateApi = async (req, res, next) => {
  try {
    const api = await Api.findOne({ slug: req.params.slug, owner: req.user._id });
    if (!api) return error(res, 'API not found', 404);

    const allowed = ['name', 'description', 'isPublic', 'requiresAuth', 'rateLimit', 'tags', 'version'];
    for (const f of allowed) {
      if (req.body[f] !== undefined) api[f] = req.body[f];
    }
    await api.save();
    invalidate(api.slug, api._id);

    return success(res, 'API updated successfully', serializeApi(api, req));
  } catch (err) { next(err); }
};

/**
 * @desc    Soft delete API
 */
exports.deleteApi = async (req, res, next) => {
  try {
    const api = await Api.findOne({ slug: req.params.slug, owner: req.user._id });
    if (!api) return error(res, 'API not found', 404);

    api.status = 'deleted';
    await api.save();
    invalidate(api.slug, api._id);

    return success(res, 'API deleted successfully', { slug: api.slug, status: api.status });
  } catch (err) { next(err); }
};

/**
 * @desc    Suspend API
 */
exports.suspendApi = async (req, res, next) => {
  try {
    const api = await Api.findOne({ slug: req.params.slug, owner: req.user._id });
    if (!api) return error(res, 'API not found', 404);

    api.status = 'suspended';
    await api.save();
    invalidate(api.slug, api._id);

    return success(res, 'API suspended', serializeApi(api, req));
  } catch (err) { next(err); }
};

/**
 * @desc    Activate suspended API
 */
exports.activateApi = async (req, res, next) => {
  try {
    const api = await Api.findOne({ slug: req.params.slug, owner: req.user._id });
    if (!api) return error(res, 'API not found', 404);

    api.status = 'active';
    await api.save();
    invalidate(api.slug, api._id);

    return success(res, 'API activated', serializeApi(api, req));
  } catch (err) { next(err); }
};

/**
 * @desc    Duplicate API (with all endpoints)
 */
exports.duplicateApi = async (req, res, next) => {
  try {
    const source = await Api.findOne({ slug: req.params.slug, owner: req.user._id });
    if (!source) return error(res, 'API not found', 404);

    let baseSlug = slugify(`${source.name}-copy`);
    if (!baseSlug) baseSlug = 'api-copy';
    let slug = baseSlug;
    let attempt = 0;
    while (await Api.findOne({ slug })) {
      attempt += 1;
      slug = `${baseSlug}-${Math.random().toString(36).substring(2, 7)}`;
      if (attempt > 5) { slug = uniqueSlug(`${source.name}-copy`); break; }
    }

    const newApi = await Api.create({
      name: `${source.name} (Copy)`,
      slug,
      description: source.description,
      owner: req.user._id,
      isPublic: source.isPublic,
      requiresAuth: source.requiresAuth,
      rateLimit: source.rateLimit,
      tags: source.tags,
      version: source.version,
      status: 'active',
    });

    const endpoints = await Endpoint.find({ api: source._id });
    if (endpoints.length) {
      await Endpoint.insertMany(endpoints.map((e) => ({
        api: newApi._id,
        method: e.method,
        path: e.path,
        description: e.description,
        requiresAuth: e.requiresAuth,
        mockResponse: e.mockResponse,
        responseStatus: e.responseStatus,
        responseHeaders: e.responseHeaders,
        isActive: e.isActive,
      })));
    }

    return success(res, 'API duplicated successfully', serializeApi(newApi, req), null, 201);
  } catch (err) { next(err); }
};

/**
 * @desc    Get API usage stats
 */
exports.getApiStats = async (req, res, next) => {
  try {
    const api = await Api.findOne({ slug: req.params.slug, owner: req.user._id });
    if (!api) return error(res, 'API not found', 404);

    const startOfDay = new Date(); startOfDay.setHours(0, 0, 0, 0);

    const [totalRequests, todayRequests, errorCount, avgResponseTimeAgg, topEndpointsAgg, methodBreakdownAgg, last24hBuckets] = await Promise.all([
      Log.countDocuments({ api: api._id }),
      Log.countDocuments({ api: api._id, timestamp: { $gte: startOfDay } }),
      Log.countDocuments({ api: api._id, statusCode: { $gte: 400 } }),
      Log.aggregate([{ $match: { api: api._id } }, { $group: { _id: null, avg: { $avg: '$responseTime' } } }]),
      Log.aggregate([
        { $match: { api: api._id, endpoint: { $ne: null } } },
        { $group: { _id: '$endpoint', count: { $sum: 1 } } },
        { $sort: { count: -1 } }, { $limit: 5 },
        { $lookup: { from: 'endpoints', localField: '_id', foreignField: '_id', as: 'endpoint' } },
        { $unwind: '$endpoint' },
        { $project: { _id: 1, count: 1, method: '$endpoint.method', path: '$endpoint.path' } },
      ]),
      Log.aggregate([{ $match: { api: api._id } }, { $group: { _id: '$method', count: { $sum: 1 } } }]),
      Log.aggregate([
        { $match: { api: api._id, timestamp: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } } },
        { $group: { _id: { $dateToString: { format: '%Y-%m-%d %H:00', date: '$timestamp' } }, count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
    ]);

    return success(res, 'API stats retrieved', {
      totalRequests, todayRequests, errorCount,
      avgResponseTime: avgResponseTimeAgg[0] ? Math.round(avgResponseTimeAgg[0].avg) : 0,
      topEndpoints: topEndpointsAgg,
      methodBreakdown: methodBreakdownAgg,
      last24h: last24hBuckets,
    });
  } catch (err) { next(err); }
};

/**
 * @desc    Get API request logs (paginated)
 */
exports.getApiLogs = async (req, res, next) => {
  try {
    const api = await Api.findOne({ slug: req.params.slug, owner: req.user._id });
    if (!api) return error(res, 'API not found', 404);

    const page = parseInt(req.query.page) || 1;
    const limit = Math.min(parseInt(req.query.limit) || 50, 200);
    const skip = (page - 1) * limit;

    const filter = { api: api._id };
    if (req.query.method) filter.method = req.query.method.toUpperCase();
    if (req.query.statusCode) filter.statusCode = parseInt(req.query.statusCode);
    if (req.query.statusGroup === 'errors') filter.statusCode = { $gte: 400 };
    if (req.query.statusGroup === 'success') filter.statusCode = { $lt: 400 };
    if (req.query.from || req.query.to) {
      filter.timestamp = {};
      if (req.query.from) filter.timestamp.$gte = new Date(req.query.from);
      if (req.query.to) filter.timestamp.$lte = new Date(req.query.to);
    }

    const [logs, total] = await Promise.all([
      Log.find(filter).sort({ timestamp: -1 }).skip(skip).limit(limit),
      Log.countDocuments(filter),
    ]);

    return paginated(res, 'Logs retrieved', logs, page, limit, total);
  } catch (err) { next(err); }
};

/**
 * @desc    Get OpenAPI 3.0 spec for an API
 */
exports.getApiDocs = async (req, res, next) => {
  try {
    const api = await Api.findOne({ slug: req.params.slug, owner: req.user._id });
    if (!api) return error(res, 'API not found', 404);

    const endpoints = await Endpoint.find({ api: api._id });
    const paths = {};
    for (const ep of endpoints) {
      if (!paths[ep.path]) paths[ep.path] = {};
      paths[ep.path][ep.method.toLowerCase()] = {
        summary: ep.description || `${ep.method} ${ep.path}`,
        description: ep.description || '',
        responses: {
          [ep.responseStatus]: {
            description: 'Mock response',
            content: { 'application/json': { schema: { type: 'object' }, example: ep.mockResponse } },
          },
        },
        ...(ep.requiresAuth && { security: [{ ApiKeyAuth: [] }] }),
      };
    }

    const baseUrl = Api.buildBaseUrl(api.toObject(), req);

    return success(res, 'OpenAPI spec generated', {
      openapi: '3.0.3',
      info: {
        title: api.name,
        description: api.description || `API for ${api.name}`,
        version: api.version,
        contact: { name: req.user.name, email: req.user.email },
      },
      servers: [{ url: baseUrl, description: 'Production' }],
      paths,
      components: {
        securitySchemes: { ApiKeyAuth: { type: 'apiKey', in: 'header', name: 'X-API-Key' } },
      },
    });
  } catch (err) { next(err); }
};
