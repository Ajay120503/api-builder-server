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
    baseUrl: {
      type: String,
      default: '',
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
  { timestamps: true }
);

// Generate baseUrl before save
apiSchema.pre('save', function (next) {
  if (this.isNew && !this.baseUrl) {
    const baseDomain = process.env.BASE_DOMAIN || 'http://localhost:5000';
    this.baseUrl = `${baseDomain}/execute/${this.slug}`;
  }
  next();
});

// Index for search
apiSchema.index({ name: 'text', description: 'text', tags: 'text' });

module.exports = mongoose.model('Api', apiSchema);
