const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/apiController');
const endpointCtrl = require('../controllers/endpointController');
const { protect } = require('../middleware/auth');

// API CRUD
router.post('/', protect, ctrl.createApi);
router.get('/', protect, ctrl.listApis);
router.get('/:slug', protect, ctrl.getApi);
router.put('/:slug', protect, ctrl.updateApi);
router.delete('/:slug', protect, ctrl.deleteApi);
router.patch('/:slug/suspend', protect, ctrl.suspendApi);
router.patch('/:slug/activate', protect, ctrl.activateApi);
router.post('/:slug/duplicate', protect, ctrl.duplicateApi);
router.get('/:slug/stats', protect, ctrl.getApiStats);
router.get('/:slug/logs', protect, ctrl.getApiLogs);
router.get('/:slug/docs', protect, ctrl.getApiDocs);

// Endpoints nested under API
router.post('/:slug/endpoints', protect, endpointCtrl.addEndpoint);
router.get('/:slug/endpoints', protect, endpointCtrl.listEndpoints);
router.get('/:slug/endpoints/:endpointId', protect, endpointCtrl.getEndpoint);
router.put('/:slug/endpoints/:endpointId', protect, endpointCtrl.updateEndpoint);
router.delete('/:slug/endpoints/:endpointId', protect, endpointCtrl.deleteEndpoint);
router.patch('/:slug/endpoints/:endpointId/toggle', protect, endpointCtrl.toggleEndpoint);

module.exports = router;
