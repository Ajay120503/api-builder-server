const rateLimit = require('express-rate-limit');
const { success, error } = require('../utils/sendResponse');

/**
 * Global rate limiter
 */
const globalLimiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  max: parseInt(process.env.RATE_LIMIT_MAX) || 100,
  message: {
    success: false,
    message: 'Too many requests from this IP, please try again later.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Auth routes limiter - more strict
 */
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  message: {
    success: false,
    message: 'Too many authentication attempts, please try again later.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * In-memory sliding window rate limiter factory for per-API limits
 */
class SlidingWindowLimiter {
  constructor() {
    this.windows = new Map();
    // Cleanup every 5 minutes
    setInterval(() => this.cleanup(), 5 * 60 * 1000).unref();
  }

  check(identifier, limit, windowMs = 60 * 1000) {
    const now = Date.now();
    const windowStart = now - windowMs;

    if (!this.windows.has(identifier)) {
      this.windows.set(identifier, []);
    }

    const timestamps = this.windows.get(identifier);
    // Remove old timestamps
    while (timestamps.length && timestamps[0] < windowStart) {
      timestamps.shift();
    }

    if (timestamps.length >= limit) {
      return {
        allowed: false,
        remaining: 0,
        resetAt: timestamps[0] + windowMs,
        retryAfter: Math.ceil((timestamps[0] + windowMs - now) / 1000),
      };
    }

    timestamps.push(now);
    return {
      allowed: true,
      remaining: limit - timestamps.length,
      resetAt: now + windowMs,
    };
  }

  cleanup() {
    const now = Date.now();
    for (const [key, timestamps] of this.windows.entries()) {
      while (timestamps.length && timestamps[0] < now - 60 * 60 * 1000) {
        timestamps.shift();
      }
      if (timestamps.length === 0) {
        this.windows.delete(key);
      }
    }
  }
}

const slidingLimiter = new SlidingWindowLimiter();

/**
 * Per-API rate limit middleware
 * Must come after API is resolved (req.apiContext.api is set)
 */
const perApiLimiter = (req, res, next) => {
  if (!req.apiContext || !req.apiContext.api) {
    return next();
  }
  const apiId = req.apiContext.api._id.toString();
  const limit = req.apiContext.api.rateLimit || 60;

  // Use IP + API key as identifier
  const ip = req.ip || req.headers['x-forwarded-for'] || 'unknown';
  const identifier = `${apiId}:${ip}`;

  const result = slidingLimiter.check(identifier, limit, 60 * 1000);

  res.set('X-RateLimit-Limit', limit);
  res.set('X-RateLimit-Remaining', Math.max(0, result.remaining));

  if (!result.allowed) {
    res.set('Retry-After', result.retryAfter);
    return res.status(429).json({
      success: false,
      message: `Rate limit exceeded. Try again in ${result.retryAfter} seconds.`,
    });
  }

  next();
};

module.exports = {
  globalLimiter,
  authLimiter,
  perApiLimiter,
  slidingLimiter,
};
