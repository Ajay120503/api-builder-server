const Api = require('../models/Api');
const Endpoint = require('../models/Endpoint');
const Log = require('../models/Log');
const ApiKey = require('../models/ApiKey');
const { hashKey } = require('../utils/generateKey');

/* ------------------------------------------------------------------ *
 *  In-memory cache for high-throughput execution
 *  - apiCache: slug → { api, ts }
 *  - endpointCache: apiId+method+path → { endpoint, ts }
 *  TTL: 30s for APIs, 60s for endpoints. Auto-invalidated on writes
 *  via cache invalidation hooks in the API/Endpoint controllers
 *  (see apiController.exportCache + endpointController.exportCache).
 * ------------------------------------------------------------------ */
const API_TTL = 30 * 1000;
const ENDPOINT_TTL = 60 * 1000;
const apiCache = new Map();
const endpointCache = new Map();

const getCachedApi = async (slug) => {
  const key = `api:${slug}`;
  const now = Date.now();
  const hit = apiCache.get(key);
  if (hit && now - hit.ts < API_TTL) return hit.api;

  const api = await Api.findOne({ slug }).select('slug status requiresAuth rateLimit baseUrl _id owner').lean();
  apiCache.set(key, { api: api || null, ts: now });
  return api;
};

const getCachedEndpoint = async (apiId, method, path) => {
  const key = `ep:${apiId}:${method}:${path}`;
  const now = Date.now();
  const hit = endpointCache.get(key);
  if (hit && now - hit.ts < ENDPOINT_TTL) return hit.endpoint;

  const endpoint = await Endpoint.findOne({
    api: apiId,
    method,
    path,
    isActive: true,
  })
    .select('mockResponse responseStatus responseHeaders requiresAuth _id callCount')
    .lean();
  endpointCache.set(key, { endpoint: endpoint || null, ts: now });
  return endpoint;
};

const invalidateApiCache = (slug) => {
  if (slug) {
    apiCache.delete(`api:${slug}`);
  } else {
    apiCache.clear();
  }
};
const invalidateEndpointCache = (apiId) => {
  for (const k of endpointCache.keys()) {
    if (k.startsWith(`ep:${apiId}:`)) endpointCache.delete(k);
  }
};
const invalidateAllEndpointCache = () => endpointCache.clear();

/* Expose helpers for other controllers to call on save/delete */
exports.invalidateApiCache = invalidateApiCache;
exports.invalidateEndpointCache = invalidateEndpointCache;
exports.invalidateAllCaches = () => {
  apiCache.clear();
  endpointCache.clear();
};

/* ------------------------------------------------------------------ *
 *  GET/POST/PUT/PATCH/DELETE /execute   → friendly help message
 * ------------------------------------------------------------------ */
exports.handleExecutorRoot = (req, res) => {
  res.status(200).json({
    success: true,
    message: 'API Creator — Dynamic Executor',
    usage: 'Send a request to /execute/<api-slug>/<endpoint-path>',
    example: '/execute/products-api/products',
    authNote: 'If the API requires auth, send X-API-Key header',
  });
};

/* ------------------------------------------------------------------ *
 *  Main executor
 * ------------------------------------------------------------------ */
exports.execute = async (req, res) => {
  const startTime = Date.now();
  const { slug } = req.params;
  // Wildcard path captured by router at /execute/:slug/*
  const fullPath = '/' + (req.params[0] || '').replace(/^\/+/, '');
  const cleanPath = fullPath === '/' ? '/' : fullPath.replace(/\/$/, '') || '/';
  const method = req.method.toUpperCase();
  const ip = (req.headers['x-forwarded-for']?.split(',')[0].trim()) || req.ip || req.connection?.remoteAddress || '';
  const userAgent = req.headers['user-agent'] || '';

  let apiDoc = null;
  let endpointDoc = null;
  let apiKeyDoc = null;
  let statusCode = 404;
  let responseBody = null;

  try {
    // 1. Look up the API (cached)
    apiDoc = await getCachedApi(slug);
    if (!apiDoc) {
      statusCode = 404;
      responseBody = { success: false, message: `API with slug '${slug}' not found` };
    } else if (apiDoc.status !== 'active') {
      statusCode = 403;
      responseBody = { success: false, message: `API is currently ${apiDoc.status}` };
    } else {
      // 2. Optional API key
      const providedKey = req.headers['x-api-key'] || req.query.api_key;
      if (providedKey) {
        const keyHash = hashKey(providedKey);
        apiKeyDoc = await ApiKey.findOne({
          keyHash,
          isActive: true,
          api: apiDoc._id,
        })
          .select('_id api permissions expiresAt')
          .lean();
        if (apiKeyDoc && apiKeyDoc.expiresAt && new Date(apiKeyDoc.expiresAt) < new Date()) {
          apiKeyDoc = null;
        }
      }

      if (apiDoc.requiresAuth && !apiKeyDoc) {
        statusCode = 401;
        responseBody = { success: false, message: 'API key required. Provide X-API-Key header.' };
      } else {
        // 3. Match endpoint (cached)
        endpointDoc = await getCachedEndpoint(apiDoc._id, method, cleanPath);
        if (!endpointDoc) {
          statusCode = 404;
          responseBody = {
            success: false,
            message: `No active endpoint matches ${method} ${cleanPath} for API '${slug}'`,
          };
        } else if (endpointDoc.requiresAuth && !apiKeyDoc) {
          statusCode = 401;
          responseBody = { success: false, message: 'This endpoint requires an API key' };
        } else {
          // 4. Apply headers + send response (synchronous — fastest path)
          const headers = endpointDoc.responseHeaders;
          if (headers && typeof headers === 'object') {
            for (const [k, v] of Object.entries(headers)) {
              res.setHeader(k, v);
            }
          } else {
            res.setHeader('Content-Type', 'application/json');
          }
          res.setHeader('X-API-Slug', slug);
          res.setHeader('X-Endpoint-Id', endpointDoc._id.toString());

          statusCode = endpointDoc.responseStatus || 200;
          responseBody = endpointDoc.mockResponse;
        }
      }
    }
  } catch (err) {
    statusCode = 500;
    responseBody = { success: false, message: 'Internal executor error' };
  }

  // 5. Send the response FIRST
  res.status(statusCode).json(responseBody);

  // 6. Fire-and-forget async logging & counter updates (non-blocking)
  const responseTime = Date.now() - startTime;
  if (apiDoc) {
    Log.create({
      api: apiDoc._id,
      endpoint: endpointDoc ? endpointDoc._id : null,
      method,
      path: cleanPath,
      statusCode,
      responseTime,
      ip,
      userAgent,
      apiKey: apiKeyDoc ? apiKeyDoc._id : null,
      timestamp: new Date(),
    }).catch(() => {});

    // Increment counters (no await)
    Api.updateOne({ _id: apiDoc._id }, { $inc: { totalRequests: 1 }, $set: { lastRequestAt: new Date() } }).catch(() => {});
    if (endpointDoc) {
      Endpoint.updateOne({ _id: endpointDoc._id }, { $inc: { callCount: 1 } }).catch(() => {});
    }
    if (apiKeyDoc) {
      ApiKey.updateOne({ _id: apiKeyDoc._id }, { $inc: { usageCount: 1 }, $set: { lastUsed: new Date() } }).catch(() => {});
    }
  }
};
