const User = require('../models/User');
const Api = require('../models/Api');
const Log = require('../models/Log');
const ApiKey = require('../models/ApiKey');
const Endpoint = require('../models/Endpoint');
const { success, error, paginated } = require('../utils/sendResponse');

/**
 * @desc    List all users (admin)
 * @route   GET /api/admin/users
 * @access  Admin
 */
exports.listUsers = async (req, res, next) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = Math.min(parseInt(req.query.limit) || 50, 200);
    const skip = (page - 1) * limit;

    const filter = {};
    if (req.query.role) filter.role = req.query.role;
    if (req.query.plan) filter.plan = req.query.plan;
    if (req.query.isActive !== undefined) filter.isActive = req.query.isActive === 'true';
    if (req.query.search) {
      filter.$or = [
        { name: { $regex: req.query.search, $options: 'i' } },
        { email: { $regex: req.query.search, $options: 'i' } },
      ];
    }

    const [users, total] = await Promise.all([
      User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      User.countDocuments(filter),
    ]);

    return paginated(res, 'Users retrieved', users, page, limit, total);
  } catch (err) {
    next(err);
  }
};

/**
 * @desc    Ban a user
 * @route   PATCH /api/admin/users/:id/ban
 * @access  Admin
 */
exports.banUser = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return error(res, 'User not found', 404);

    if (user._id.toString() === req.user._id.toString()) {
      return error(res, 'You cannot ban yourself', 400);
    }

    user.isActive = !user.isActive; // toggle
    await user.save();

    return success(res, `User ${user.isActive ? 'unbanned' : 'banned'}`, {
      id: user._id,
      isActive: user.isActive,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * @desc    Update user (admin)
 * @route   PATCH /api/admin/users/:id
 * @access  Admin
 */
exports.updateUser = async (req, res, next) => {
  try {
    const { role, plan } = req.body;
    const update = {};
    if (role && ['user', 'admin'].includes(role)) update.role = role;
    if (plan && ['free', 'pro', 'enterprise'].includes(plan)) update.plan = plan;

    const user = await User.findByIdAndUpdate(req.params.id, update, { new: true, runValidators: true });
    if (!user) return error(res, 'User not found', 404);

    return success(res, 'User updated', user);
  } catch (err) {
    next(err);
  }
};

/**
 * @desc    Delete user (admin)
 * @route   DELETE /api/admin/users/:id
 * @access  Admin
 */
exports.deleteUser = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return error(res, 'User not found', 404);
    if (user._id.toString() === req.user._id.toString()) {
      return error(res, 'You cannot delete yourself', 400);
    }

    // Cascade: delete APIs, endpoints, keys, logs
    const userApis = await Api.find({ owner: user._id });
    const apiIds = userApis.map((a) => a._id);
    await Promise.all([
      Endpoint.deleteMany({ api: { $in: apiIds } }),
      ApiKey.deleteMany({ owner: user._id }),
      Log.deleteMany({ api: { $in: apiIds } }),
      Api.deleteMany({ owner: user._id }),
    ]);
    await user.deleteOne();

    return success(res, 'User and all related data deleted', { id: req.params.id });
  } catch (err) {
    next(err);
  }
};

/**
 * @desc    List all APIs (admin)
 * @route   GET /api/admin/apis
 * @access  Admin
 */
exports.listAllApis = async (req, res, next) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = Math.min(parseInt(req.query.limit) || 50, 200);
    const skip = (page - 1) * limit;

    const filter = {};
    if (req.query.status) filter.status = req.query.status;
    if (req.query.owner) filter.owner = req.query.owner;
    if (req.query.search) {
      filter.$or = [
        { name: { $regex: req.query.search, $options: 'i' } },
        { slug: { $regex: req.query.search, $options: 'i' } },
      ];
    }

    const [apis, total] = await Promise.all([
      Api.find(filter)
        .populate('owner', 'name email')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      Api.countDocuments(filter),
    ]);

    return paginated(res, 'All APIs retrieved', apis, page, limit, total);
  } catch (err) {
    next(err);
  }
};

/**
 * @desc    Platform-wide stats
 * @route   GET /api/admin/stats
 * @access  Admin
 */
exports.platformStats = async (req, res, next) => {
  try {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const [
      totalUsers,
      activeUsers,
      totalApis,
      activeApis,
      totalKeys,
      activeKeys,
      totalLogs,
      todayLogs,
      errorLogs,
      requestsPerDay,
      topApis,
    ] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ isActive: true }),
      Api.countDocuments(),
      Api.countDocuments({ status: 'active' }),
      ApiKey.countDocuments(),
      ApiKey.countDocuments({ isActive: true }),
      Log.countDocuments(),
      Log.countDocuments({ timestamp: { $gte: startOfDay } }),
      Log.countDocuments({ statusCode: { $gte: 500 } }),
      Log.aggregate([
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$timestamp' } },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: -1 } },
        { $limit: 14 },
      ]),
      Log.aggregate([
        { $group: { _id: '$api', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 10 },
        {
          $lookup: {
            from: 'apis',
            localField: '_id',
            foreignField: '_id',
            as: 'api',
          },
        },
        { $unwind: '$api' },
        {
          $project: {
            count: 1,
            apiName: '$api.name',
            slug: '$api.slug',
            owner: '$api.owner',
          },
        },
        {
          $lookup: {
            from: 'users',
            localField: 'owner',
            foreignField: '_id',
            as: 'owner',
          },
        },
        { $unwind: { path: '$owner', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            count: 1,
            apiName: 1,
            slug: 1,
            ownerEmail: '$owner.email',
          },
        },
      ]),
    ]);

    return success(res, 'Platform stats retrieved', {
      users: { total: totalUsers, active: activeUsers },
      apis: { total: totalApis, active: activeApis },
      keys: { total: totalKeys, active: activeKeys },
      logs: { total: totalLogs, today: todayLogs, errors: errorLogs },
      requestsPerDay: requestsPerDay.reverse(),
      topApis,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * @desc    Purge logs older than N days
 * @route   DELETE /api/admin/logs
 * @access  Admin
 */
exports.purgeLogs = async (req, res, next) => {
  try {
    const days = parseInt(req.query.days) || 30;
    if (days < 1) return error(res, 'days must be >= 1', 400);

    const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const result = await Log.deleteMany({ timestamp: { $lt: cutoff } });

    return success(res, `Purged ${result.deletedCount} logs older than ${days} days`, {
      deleted: result.deletedCount,
      cutoffDate: cutoff,
    });
  } catch (err) {
    next(err);
  }
};
