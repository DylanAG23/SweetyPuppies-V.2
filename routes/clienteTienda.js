const express = require('express');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');
const { createClientStoreModule } = require('../clientStore');

const router = express.Router();
const { controller } = createClientStoreModule();

router.use(authenticateToken, authorizeRoles('cliente'));

router.get('/', controller.getCatalog);

module.exports = router;
