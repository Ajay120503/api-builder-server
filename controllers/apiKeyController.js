const ApiKey = require('../models/ApiKey');
const Api = require('../models/Api');
const { success, error, paginated } = require('../utils/sendResponse');
const { generateApiKey, hashKey } = require('../utils/generateKey');

/**
 * @desc    Generate new API key
 * @route   POST /api/keys
 * @access  Private
 */
exports.createApiKey = async (req, res, next) => {
  try {
    const { name, apiId, permissions, expiresAt } = req.body;

    if (!name || !apiId) return error(res, 'name and apiId are required', 400);

    // Verify the API belongs to user
    const api = await Api.findOne({ _id: apiId, owner: req.user._id });
    if (!api) return error(res, 'API not found or you do not have access', 404);

    const key = generateApiKey();
    const keyHash = hashKey(key);

    const apiKey = await ApiKey.create({
      key, // store once, useful for hash-based lookups; will not be returned later
      keyHash,
      name,
      owner: req.user._id,
      api: api._id,
      permissions: Array.isArray(permissions) && permissions.length > 0
        ? permissions.filter((p) => ['read', 'write', 'admin'].includes(p))
        : ['read'],
      expiresAt: expiresAt ? new Date(expiresAt) : null,
    });

    return success(
      res,
      'API key created. Save this key — it will not be shown again!',
      {
        id: apiKey._id,
        name: apiKey.name,
        key, // Returned ONLY ONCE
        permissions: apiKey.permissions,
        api: apiKey.api,
        expiresAt: apiKey.expiresAt,
        isActive: apiKey.isActive,
        createdAt: apiKey.createdAt,
      },
      null,
      201
    );
  } catch (err) {
    next(err);
  }
};

/**
 * @desc    List all API keys for current user
 * @route   GET /api/keys
 * @access  Private
 */
exports.listApiKeys = async (req, res, next) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = Math.min(parseInt(req.query.limit) || 50, 200);
    const skip = (page - 1) * limit;

    const filter = { owner: req.user._id };
    if (req.query.apiId) filter.api = req.query.apiId;
    if (req.query.isActive !== undefined) filter.isActive = req.query.isActive === 'true';

    const [keys, total] = await Promise.all([
      ApiKey.find(filter)
        .select('-key -keyHash')
        .populate('api', 'name slug status')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      ApiKey.countDocuments(filter),
    ]);

    return paginated(res, 'API keys retrieved', keys, page, limit, total);
  } catch (err) {
    next(err);
  }
};

/**
 * @desc    Revoke API key
 * @route   DELETE /api/keys/:id
 * @access  Private
 */
exports.revokeApiKey = async (req, res, next) => {
  try {
    const apiKey = await ApiKey.findOne({ _id: req.params.id, owner: req.user._id });
    if (!apiKey) return error(res, 'API key not found', 404);

    apiKey.isActive = false;
    await apiKey.save();

    return success(res, 'API key revoked', { id: apiKey._id, isActive: false });
  } catch (err) {
    next(err);
  }
};

/**
 * @desc    Rotate API key (generate new value, invalidate old)
 * @route   PATCH /api/keys/:id/rotate
 * @access  Private
 */
exports.rotateApiKey = async (req, res, next) => {
  try {
    const apiKey = await ApiKey.findOne({ _id: req.params.id, owner: req.user._id });
    if (!apiKey) return error(res, 'API key not found', 404);

    const newKey = generateApiKey();
    const newHash = hashKey(newKey);

    apiKey.key = newKey;
    apiKey.keyHash = newHash;
    apiKey.usageCount = 0;
    apiKey.lastUsed = null;
    apiKey.isActive = true;
    await apiKey.save();

    return success(
      res,
      'API key rotated. Save the new key — it will not be shown again!',
      {
        id: apiKey._id,
        name: apiKey.name,
        key: newKey,
        permissions: apiKey.permissions,
        api: apiKey.api,
        expiresAt: apiKey.expiresAt,
      }
    );
  } catch (err) {
    next(err);
  }
};

/**
 * @desc    Get single API key
 * @route   GET /api/keys/:id
 * @access  Private
 */
exports.getApiKey = async (req, res, next) => {
  try {
    const apiKey = await ApiKey.findOne({ _id: req.params.id, owner: req.user._id })
      .select('-key -keyHash')
      .populate('api', 'name slug status');
    if (!apiKey) return error(res, 'API key not found', 404);
    return success(res, 'API key retrieved', apiKey);
  } catch (err) {
    next(err);
  }
};
