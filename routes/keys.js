const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/apiKeyController');
const { protect } = require('../middleware/auth');

router.post('/', protect, ctrl.createApiKey);
router.get('/', protect, ctrl.listApiKeys);
router.get('/:id', protect, ctrl.getApiKey);
router.delete('/:id', protect, ctrl.revokeApiKey);
router.patch('/:id/rotate', protect, ctrl.rotateApiKey);

module.exports = router;
