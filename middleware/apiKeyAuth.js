const ApiKey = require('../models/ApiKey');
const { hashKey } = require('../utils/generateKey');

/**
 * Authenticate requests using X-API-Key header
 * Validates the key against the ApiKey collection
 * Attaches req.apiContext = { apiKey, api, owner }
 */
const apiKeyAuth = async (req, res, next) => {
  try {
    const key = req.headers['x-api-key'] || req.query.api_key;

    if (!key) {
      return res.status(401).json({
        success: false,
        message: 'API key is required. Provide it in the X-API-Key header.',
      });
    }

    const keyHash = hashKey(key);
    const apiKey = await ApiKey.findOne({ keyHash, isActive: true })
      .populate('api')
      .populate('owner', 'name email plan isActive');

    if (!apiKey) {
      return res.status(401).json({
        success: false,
        message: 'Invalid or revoked API key.',
      });
    }

    // Check expiration
    if (apiKey.expiresAt && new Date(apiKey.expiresAt) < new Date()) {
      return res.status(401).json({
        success: false,
        message: 'API key has expired.',
      });
    }

    // Check if owner is active
    if (!apiKey.owner || !apiKey.owner.isActive) {
      return res.status(403).json({
        success: false,
        message: 'API owner account is deactivated.',
      });
    }

    // Check if API is active
    if (!apiKey.api || apiKey.api.status !== 'active') {
      return res.status(403).json({
        success: false,
        message: `API is currently ${apiKey.api ? apiKey.api.status : 'unavailable'}.`,
      });
    }

    // Update usage (non-blocking)
    apiKey.usageCount += 1;
    apiKey.lastUsed = new Date();
    apiKey.save().catch((err) => console.error('Failed to update API key usage:', err));

    req.apiContext = {
      apiKey: apiKey._id,
      api: apiKey.api,
      owner: apiKey.owner,
      permissions: apiKey.permissions,
    };

    next();
  } catch (err) {
    console.error('apiKeyAuth error:', err);
    return res.status(500).json({
      success: false,
      message: 'Error validating API key.',
    });
  }
};

module.exports = apiKeyAuth;
