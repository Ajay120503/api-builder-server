const express = require('express');
const router = express.Router();
const { execute, handleExecutorRoot } = require('../controllers/executorController');
const { perApiLimiter } = require('../middleware/rateLimiter');

/**
 * Dynamic API executor.
 * Mounted with .use('/execute', ...) at the app level.
 *
 *   GET/POST/PUT/PATCH/DELETE /execute/:slug/<any-path>  → mock response
 *   GET/POST/PUT/PATCH/DELETE /execute                   → friendly help message
 *
 * The catch-all is implemented by using a wildcard route inside the router
 * mounted at /execute. The router itself only sees paths AFTER /execute.
 */
router.get('/', handleExecutorRoot);
router.post('/', handleExecutorRoot);
router.put('/', handleExecutorRoot);
router.patch('/', handleExecutorRoot);
router.delete('/', handleExecutorRoot);

router.all('/:slug', perApiLimiter, execute);
router.all('/:slug/*', perApiLimiter, execute);

module.exports = router;
