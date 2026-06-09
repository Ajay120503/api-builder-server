const mongoose = require('mongoose');

const apiSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'API name is required'],
      trim: true,
      maxlength: [100, 'API name cannot exceed 100 characters'],
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    description: {
      type: String,
      trim: true,
      maxlength: [500, 'Description cannot exceed 500 characters'],
      default: '',
    },
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['active', 'suspended', 'deleted'],
      default: 'active',
      index: true,
    },
    version: {
      type: String,
      default: '1.0.0',
    },
    isPublic: {
      type: Boolean,
      default: true,
    },
    requiresAuth: {
      type: Boolean,
      default: false,
    },
    tags: {
      type: [String],
      default: [],
    },
    rateLimit: {
      type: Number,
      default: 60,
      min: [1, 'Rate limit must be at least 1'],
      max: [100000, 'Rate limit cannot exceed 100000'],
    },
    totalRequests: {
      type: Number,
      default: 0,
    },
    lastRequestAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

/**
 * Virtual: returns the executor path (host-agnostic).
 * Use this to build the public URL on the client using `window.location.origin`.
 */
apiSchema.virtual('baseUrl').get(function () {
  return `/execute/${this.slug}`;
});

/**
 * Helper: given a request object, build the full absolute baseUrl.
 * Falls back to BASE_DOMAIN env var (for non-HTTP contexts like seed scripts).
 */
apiSchema.statics.buildBaseUrl = function (api, req) {
  if (req && req.protocol && req.get) {
    return `${req.protocol}://${req.get('host')}/execute/${api.slug}`;
  }
  const base = process.env.BASE_DOMAIN || process.env.SERVER_URL || '';
  if (base) {
    return `${base.replace(/\/$/, '')}/execute/${api.slug}`;
  }
  return `/execute/${api.slug}`;
};

// Text index for search
apiSchema.index({ name: 'text', description: 'text', tags: 'text' });

module.exports = mongoose.model('Api', apiSchema);
