const express = require('express');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');
const { createClientOrdersModule } = require('../clientOrders');

const router = express.Router();
const { controller } = createClientOrdersModule();

router.use(authenticateToken, authorizeRoles('cliente'));

router.get('/resumen', controller.getSummary);
router.post('/', controller.createOrder);

module.exports = router;
