const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');

/**
 * Generate a random API key with a prefix
 * Format: ak_<32 random hex chars>
 */
const generateApiKey = () => {
  const randomPart = crypto.randomBytes(24).toString('hex');
  return `ak_${randomPart}`;
};

/**
 * Hash a key with SHA-256
 */
const hashKey = (key) => {
  return crypto.createHash('sha256').update(key).digest('hex');
};

/**
 * Generate a UUID v4
 */
const generateUUID = () => {
  return uuidv4();
};

/**
 * Generate a random token
 */
const generateToken = (bytes = 32) => {
  return crypto.randomBytes(bytes).toString('hex');
};

module.exports = {
  generateApiKey,
  hashKey,
  generateUUID,
  generateToken,
};
