const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const Api = require('../models/Api');
const Log = require('../models/Log');
const { paginated } = require('../utils/sendResponse');

// Top-level logs - all logs across all user's APIs
router.get('/', protect, async (req, res, next) => {
  try {
    const userApis = await Api.find({ owner: req.user._id }).select('_id name slug');
    const apiIds = userApis.map((a) => a._id);

    const page = parseInt(req.query.page) || 1;
    const limit = Math.min(parseInt(req.query.limit) || 50, 200);
    const skip = (page - 1) * limit;

    const filter = { api: { $in: apiIds } };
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
  } catch (err) {
    next(err);
  }
});

// Export logs as CSV
router.get('/export.csv', protect, async (req, res, next) => {
  try {
    const userApis = await Api.find({ owner: req.user._id }).select('_id name slug');
    const apiIds = userApis.map((a) => a._id);
    const apiMap = new Map(userApis.map((a) => [a._id.toString(), a]));

    const filter = { api: { $in: apiIds } };
    if (req.query.from || req.query.to) {
      filter.timestamp = {};
      if (req.query.from) filter.timestamp.$gte = new Date(req.query.from);
      if (req.query.to) filter.timestamp.$lte = new Date(req.query.to);
    }

    const logs = await Log.find(filter).sort({ timestamp: -1 }).limit(10000);

    const header = 'timestamp,method,path,statusCode,responseTime,ip,apiName,apiSlug\n';
    const rows = logs
      .map((l) => {
        const api = apiMap.get(l.api.toString());
        return [
          l.timestamp.toISOString(),
          l.method,
          `"${l.path}"`,
          l.statusCode,
          l.responseTime,
          l.ip,
          api ? api.name : '',
          api ? api.slug : '',
        ].join(',');
      })
      .join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="logs-${Date.now()}.csv"`);
    res.send(header + rows);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
