const express = require('express');
const router = express.Router();
const auth = require('../controllers/authController');
const { protect } = require('../middleware/auth');
const { authLimiter } = require('../middleware/rateLimiter');

router.post('/register', authLimiter, auth.register);
router.post('/login', authLimiter, auth.login);
router.post('/logout', protect, auth.logout);
router.get('/me', protect, auth.getMe);
router.post('/refresh', auth.refreshToken);
router.post('/change-password', protect, auth.changePassword);
router.patch('/profile', protect, auth.updateProfile);

module.exports = router;
