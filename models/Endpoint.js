const mongoose = require('mongoose');

const endpointSchema = new mongoose.Schema(
  {
    api: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Api',
      required: true,
      index: true,
    },
    method: {
      type: String,
      enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      required: [true, 'HTTP method is required'],
    },
    path: {
      type: String,
      required: [true, 'Endpoint path is required'],
      trim: true,
      maxlength: [200, 'Path cannot exceed 200 characters'],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [300, 'Description cannot exceed 300 characters'],
      default: '',
    },
    requiresAuth: {
      type: Boolean,
      default: false,
    },
    mockResponse: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    responseStatus: {
      type: Number,
      default: 200,
      min: [100, 'Status code must be >= 100'],
      max: [599, 'Status code must be <= 599'],
    },
    responseHeaders: {
      type: Map,
      of: String,
      default: { 'Content-Type': 'application/json' },
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    callCount: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true }
);

// Compound index to ensure unique method+path per API
endpointSchema.index({ api: 1, method: 1, path: 1 }, { unique: true });

module.exports = mongoose.model('Endpoint', endpointSchema);
