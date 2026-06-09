const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/adminController');
const { protect, authorize } = require('../middleware/auth');

router.use(protect, authorize('admin'));

router.get('/users', ctrl.listUsers);
router.patch('/users/:id', ctrl.updateUser);
router.patch('/users/:id/ban', ctrl.banUser);
router.delete('/users/:id', ctrl.deleteUser);
router.get('/apis', ctrl.listAllApis);
router.get('/stats', ctrl.platformStats);
router.delete('/logs', ctrl.purgeLogs);

module.exports = router;
